const db = require('../database');
const flagsmithService = require('../services/flagsmithService');

class CheckoutController {
  /**
   * Evaluates and returns variant for given user identity
   * GET /api/v1/checkout/variant?identity=user_123
   */
  async getVariant(req, res) {
    try {
      const identity = req.query.identity || `guest_${Date.now()}`;
      const evaluation = await flagsmithService.getVariantForIdentity(identity);
      return res.json({
        success: true,
        data: evaluation
      });
    } catch (err) {
      console.error('[CheckoutController.getVariant] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Failed to evaluate checkout variant',
        fallback: 'classic'
      });
    }
  }

  /**
   * Submits a checkout attempt (started, completed, failed, abandoned)
   * POST /api/v1/checkout/event
   */
  async recordEvent(req, res) {
    try {
      const {
        identity,
        variant,
        status, // 'completed', 'failed', 'abandoned'
        cartTotalCents,
        orderItemsCount,
        latencyMs,
        errorMessage,
        isSynthetic,
        trafficSource
      } = req.body;

      if (!identity || !variant || !status) {
        return res.status(400).json({
          success: false,
          error: 'Missing required event fields: identity, variant, and status are mandatory'
        });
      }

      if (String(identity).length > 128) {
        return res.status(400).json({
          success: false,
          error: 'Identity must not exceed 128 characters'
        });
      }

      const validStatuses = ['completed', 'failed', 'abandoned'];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          error: 'Invalid status: must be completed, failed, or abandoned'
        });
      }

      // Safe fallback validation: variant must be either 'classic' or 'express'
      const normalizedVariant = (variant === 'express') ? 'express' : 'classic';
      const resolvedSource = Boolean(isSynthetic)
        ? 'synthetic'
        : (trafficSource === 'sandbox' ? 'sandbox' : 'organic');

      const eventRecord = {
        id: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        experiment_id: 'exp_new_checkout_2026',
        user_identity: identity,
        assigned_variant: normalizedVariant,
        status,
        cart_total_cents: parseInt(cartTotalCents || 4900, 10),
        order_items_count: parseInt(orderItemsCount || 1, 10),
        latency_ms: parseInt(latencyMs || 0, 10),
        error_message: errorMessage || null,
        is_synthetic: Boolean(isSynthetic),
        traffic_source: resolvedSource,
        created_at: new Date().toISOString()
      };

      const saved = await db.insertCheckoutEvent(eventRecord);

      // Track conversion event in Flagsmith for real experimentation metrics
      if (status === 'completed') {
        await flagsmithService.recordExperimentEvent(identity, 'checkout_completed', eventRecord.cart_total_cents);
      } else if (status === 'failed') {
        await flagsmithService.recordExperimentEvent(identity, 'checkout_failed', 0);
      }

      return res.status(201).json({
        success: true,
        message: 'Checkout event recorded successfully',
        data: saved
      });
    } catch (err) {
      console.error('[CheckoutController.recordEvent] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Internal server error while saving checkout event'
      });
    }
  }
}

module.exports = new CheckoutController();
