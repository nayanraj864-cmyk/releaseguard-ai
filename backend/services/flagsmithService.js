/**
 * Flagsmith Service
 * Manages feature flag evaluation, multivariate assignment, experiment metrics, and Admin API rollback.
 * Official Flagsmith SDK + Verified Management API with Environment Feature Versioning v2 support.
 */

const { Flagsmith } = require('flagsmith-nodejs');

class FlagsmithService {
  constructor() {
    this.client = null;
    this.environmentKey = process.env.FLAGSMITH_ENVIRONMENT_KEY || '';
    this.clientKey = process.env.FLAGSMITH_CLIENT_KEY || '';
    this.apiUrl = process.env.FLAGSMITH_API_URL || 'https://edge.api.flagsmith.com/api/v1/';
    this.adminApiKey = process.env.FLAGSMITH_ADMIN_API_KEY || '';
    this.featureKey = process.env.FLAGSMITH_FEATURE_KEY || 'new_checkout';
    this.featureId = 307374; // ReleaseGuard AI 'new_checkout' feature ID
    this.controlValue = process.env.FLAGSMITH_CONTROL_VALUE || 'classic';
    this.treatmentValue = process.env.FLAGSMITH_TREATMENT_VALUE || 'express';

    this.init();
  }

  init() {
    if (this.environmentKey && !this.environmentKey.includes('your_flagsmith')) {
      try {
        this.client = new Flagsmith({
          environmentKey: this.environmentKey,
          apiUrl: this.apiUrl,
          enableLocalEvaluation: true,
          environmentRefreshIntervalSeconds: 60,
          requestTimeoutMs: 3500
        });
        console.log('[Flagsmith] Initialized with official local evaluation engine');
      } catch (err) {
        console.warn('[Flagsmith] Could not initialize SDK:', err.message);
        this.client = null;
      }
    } else {
      console.log('[Flagsmith] Running in local simulation mode (awaiting live credentials in .env)');
    }
  }

  isLive() {
    return Boolean(this.client && this.environmentKey && !this.environmentKey.includes('your_flagsmith'));
  }

  async getVariantForIdentity(identity, traits = {}) {
    const fallbackResponse = {
      feature: this.featureKey,
      identity: identity || 'anonymous',
      enabled: false,
      variant: this.controlValue,
      source: 'safe_fallback',
      reason: 'Flagsmith unavailable or unconfigured'
    };

    if (!identity) return fallbackResponse;

    if (this.isLive()) {
      try {
        const flags = await this.client.getIdentityFlags(identity, traits);
        const isFeatureEnabled = flags.isFeatureEnabled(this.featureKey);

        if (!isFeatureEnabled) {
          return {
            feature: this.featureKey,
            identity,
            enabled: false,
            variant: this.controlValue,
            source: 'flagsmith_remote_live',
            reason: `Feature '${this.featureKey}' is disabled in Flagsmith. Falling back to classic checkout.`
          };
        }

        const featureValue = flags.getFeatureValue(this.featureKey);
        const resolvedVariant = (featureValue === this.treatmentValue) ? this.treatmentValue : this.controlValue;

        return {
          feature: this.featureKey,
          identity,
          enabled: true,
          variant: resolvedVariant,
          source: 'flagsmith_remote_live',
          reason: `Resolved via Flagsmith SDK evaluation (Value: ${featureValue})`
        };
      } catch (err) {
        console.error(`[Flagsmith] Error evaluating flags for ${identity}:`, err.message);
        return {
          ...fallbackResponse,
          reason: `Flagsmith API evaluation error: ${err.message}`
        };
      }
    }

    return fallbackResponse;
  }

  async recordExperimentEvent(identity, eventName, value = 1) {
    const targetKey = this.clientKey || this.environmentKey;
    if (!targetKey) return { recorded: false, reason: 'No Flagsmith key' };

    try {
      const response = await fetch(`${this.apiUrl}identities/`, {
        method: 'POST',
        headers: {
          'X-Environment-Key': targetKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          identifier: identity,
          traits: [
            {
              trait_key: `event_${eventName}`,
              trait_value: `${eventName}_at_${Date.now()}`
            },
            {
              trait_key: 'experiment_checkout_converted',
              trait_value: value > 0 ? true : false
            }
          ]
        })
      });
      return { recorded: response.ok, status: response.status };
    } catch (err) {
      return { recorded: false, error: err.message };
    }
  }

  /**
   * Fetches current live feature state from Flagsmith Management API
   */
  async getLiveFeatureConfiguration() {
    if (!this.adminApiKey || !this.clientKey) {
      return { success: false, reason: 'Missing Admin API key or client key' };
    }
    try {
      this.assertNonProductionEnvironment();
      const url = `https://api.flagsmith.com/api/__future__/environments/${this.clientKey}/features/${this.featureId}/`;
      const res = await fetch(url, {
        headers: { 'Authorization': `Api-Key ${this.adminApiKey}` }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return { success: true, data };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  /**
   * Safety guard: strictly blocks Management API mutations against Production environments
   * and restricts mutations to the exact approved Development environment ID (121481)
   * and approved feature ID (307374).
   */
  assertNonProductionEnvironment() {
    const envName = (process.env.FLAGSMITH_ENVIRONMENT_NAME || 'Development').toLowerCase();
    if (envName.includes('prod')) {
      throw new Error('SECURITY BLOCK: Automated mutations against Production environments are strictly prohibited.');
    }
    const configuredEnvId = String(process.env.FLAGSMITH_ENVIRONMENT_ID || '').trim();
    const approvedDevEnvId = '121481';
    if (configuredEnvId !== approvedDevEnvId) {
      throw new Error(`SECURITY BLOCK: Rollback operations are strictly restricted to the approved Development environment ID (${approvedDevEnvId}), got '${configuredEnvId || 'unset'}'.`);
    }
    if (Number(this.featureId) !== 307374) {
      throw new Error(`SECURITY BLOCK: Rollback operations are strictly restricted to approved feature ID 307374, got '${this.featureId}'.`);
    }
  }

  /**
   * Disables feature flag in Flagsmith (Rollback to Classic 100%)
   */
  async executeRollbackInFlagsmith() {
    if (!this.adminApiKey) {
      return { executed: false, message: 'No FLAGSMITH_ADMIN_API_KEY configured' };
    }

    try {
      this.assertNonProductionEnvironment();
      const url = `https://api.flagsmith.com/api/__future__/environments/${this.clientKey}/features/${this.featureId}/`;
      const patchRes = await fetch(url, {
        method: 'PATCH',
        headers: {
          'Authorization': `Api-Key ${this.adminApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          environment_default: {
            enabled: false
          }
        })
      });

      if (!patchRes.ok) {
        const errText = await patchRes.text();
        throw new Error(`Flagsmith returned HTTP ${patchRes.status}: ${errText}`);
      }

      // Refresh SDK cache immediately
      if (this.client && this.client.getEnvironmentFlags) {
        await this.client.getEnvironmentFlags();
      }

      return {
        executed: true,
        status: patchRes.status,
        message: `Successfully executed rollback: '${this.featureKey}' is now DISABLED in Flagsmith Development environment.`
      };
    } catch (err) {
      console.error('[Flagsmith] Rollback execution error:', err.message);
      return {
        executed: false,
        error: err.message,
        message: `Failed to rollback in Flagsmith API: ${err.message}`
      };
    }
  }

  /**
   * Restores feature flag in Flagsmith (Enabled with 50/50 split)
   */
  async restoreExperimentInFlagsmith() {
    if (!this.adminApiKey) {
      return { executed: false, message: 'No FLAGSMITH_ADMIN_API_KEY configured' };
    }

    try {
      this.assertNonProductionEnvironment();
      const url = `https://api.flagsmith.com/api/__future__/environments/${this.clientKey}/features/${this.featureId}/`;
      const patchRes = await fetch(url, {
        method: 'PATCH',
        headers: {
          'Authorization': `Api-Key ${this.adminApiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          environment_default: {
            enabled: true,
            value: {
              type: 'string',
              value: 'classic'
            },
            variants: [
              {
                id: 38230, // 'express' variant ID
                weight: 50
              }
            ]
          }
        })
      });

      if (!patchRes.ok) {
        const errText = await patchRes.text();
        throw new Error(`Flagsmith returned HTTP ${patchRes.status}: ${errText}`);
      }

      if (this.client && this.client.getEnvironmentFlags) {
        await this.client.getEnvironmentFlags();
      }

      return {
        executed: true,
        status: patchRes.status,
        message: `Successfully restored '${this.featureKey}' to ENABLED with 50/50 classic/express allocation.`
      };
    } catch (err) {
      console.error('[Flagsmith] Restoration error:', err.message);
      return {
        executed: false,
        error: err.message,
        message: `Failed to restore in Flagsmith API: ${err.message}`
      };
    }
  }

  async testConnection() {
    if (!this.isLive()) {
      return { connected: false, status: 'UNCONFIGURED', isLive: false };
    }
    try {
      const flags = await this.client.getEnvironmentFlags();
      const hasFeature = Object.prototype.hasOwnProperty.call(flags.flags || {}, this.featureKey);
      return {
        connected: true,
        status: 'CONNECTED',
        isLive: true,
        apiUrl: this.apiUrl,
        featureKey: this.featureKey,
        featureExistsInEnvironment: hasFeature,
        featureState: hasFeature ? {
          enabled: flags.isFeatureEnabled(this.featureKey),
          value: flags.getFeatureValue(this.featureKey)
        } : null
      };
    } catch (err) {
      return { connected: false, status: 'ERROR', error: err.message };
    }
  }
}

module.exports = new FlagsmithService();
