const db = require('../database');
const flagsmithService = require('../services/flagsmithService');

class SimulatorController {
  constructor() {
    this.isSimulating = false;
    this.timer = null;
  }

  /**
   * Generates a batch of synthetic traffic to stress-test variants
   * POST /api/v1/simulator/generate
   */
  async generateTraffic(req, res) {
    try {
      const parsedCount = parseInt(req.body.count || 20, 10);
      const count = Number.isNaN(parsedCount) ? 20 : Math.min(Math.max(parsedCount, 1), 200);
      const injectErrors = Boolean(req.body.injectErrors); // Used to demonstrate anomaly detection and rollback
      const errorRateTreatment = injectErrors ? 0.35 : 0.02; // 35% error rate on express to trigger guardrail

      const generatedEvents = [];

      for (let i = 0; i < count; i++) {
        const syntheticUserId = `sim_user_${Date.now()}_${i}`;
        const evalResult = await flagsmithService.getVariantForIdentity(syntheticUserId);
        const variant = evalResult.variant;

        let status = 'completed';
        let latencyMs = 0;
        let errorMessage = null;

        if (variant === 'express') {
          // Express checkout: Faster (250-600ms) but if injectErrors is true, triggers anomalies
          latencyMs = injectErrors ? Math.floor(Math.random() * 800 + 400) : Math.floor(Math.random() * 300 + 150);
          if (Math.random() < errorRateTreatment) {
            status = 'failed';
            errorMessage = 'Payment Gateway Timeout: Express checkout failed to serialize session token';
          } else if (Math.random() < 0.08) {
            status = 'abandoned';
          }
        } else {
          // Classic checkout: Stable (450-950ms), very low error rate (1%)
          latencyMs = Math.floor(Math.random() * 500 + 400);
          if (Math.random() < 0.015) {
            status = 'failed';
            errorMessage = 'Credit card verification expired';
          } else if (Math.random() < 0.15) {
            status = 'abandoned';
          }
        }

        const event = {
          id: `sim_evt_${Date.now()}_${i}`,
          experiment_id: 'exp_new_checkout_2026',
          user_identity: syntheticUserId,
          assigned_variant: variant,
          status,
          cart_total_cents: Math.floor(Math.random() * 8000 + 1900),
          order_items_count: Math.floor(Math.random() * 4 + 1),
          latency_ms: latencyMs,
          error_message: errorMessage,
          is_synthetic: true, // MANDATORY: clearly marked as synthetic data
          created_at: new Date(Date.now() - Math.floor(Math.random() * 3600000)).toISOString()
        };

        await db.insertCheckoutEvent(event);
        generatedEvents.push(event);
      }

      return res.json({
        success: true,
        message: `Generated ${count} synthetic events successfully`,
        data: {
          count: generatedEvents.length,
          injectErrors,
          summary: {
            classic: generatedEvents.filter(e => e.assigned_variant === 'classic').length,
            express: generatedEvents.filter(e => e.assigned_variant === 'express').length,
            completed: generatedEvents.filter(e => e.status === 'completed').length,
            failed: generatedEvents.filter(e => e.status === 'failed').length,
            abandoned: generatedEvents.filter(e => e.status === 'abandoned').length
          }
        }
      });
    } catch (err) {
      console.error('[SimulatorController.generateTraffic] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Failed to generate synthetic traffic'
      });
    }
  }
}

module.exports = new SimulatorController();
