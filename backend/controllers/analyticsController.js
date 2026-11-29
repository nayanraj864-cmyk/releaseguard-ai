const db = require('../database');
const flagsmithService = require('../services/flagsmithService');

class AnalyticsController {
  /**
   * Returns complete experiment stats, conversion rate, error rate, and response times
   * Supports ?dataSource=all|organic|sandbox|synthetic
   * GET /api/v1/analytics/summary
   */
  async getSummary(req, res) {
    try {
      const dataSource = req.query.dataSource || 'all';
      const { startDate, endDate } = req.query;
      const summary = await db.getEventsSummary(dataSource, { startDate, endDate });
      const flagsmithStatus = await flagsmithService.testConnection();

      return res.json({
        success: true,
        data: {
          summary,
          flagsmith: flagsmithStatus,
          timestamp: new Date().toISOString()
        }
      });
    } catch (err) {
      console.error('[AnalyticsController.getSummary] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Failed to retrieve analytics summary'
      });
    }
  }

  /**
   * Returns paginated, filtered, searchable telemetry events
   * GET /api/v1/analytics/events
   */
  async getEvents(req, res) {
    try {
      const { page, pageSize, search, variant, status, dataSource, startDate, endDate } = req.query;
      const result = await db.getPaginatedEvents({
        page,
        pageSize,
        search,
        variant,
        status,
        dataSource,
        startDate,
        endDate
      });

      return res.json({
        success: true,
        data: result
      });
    } catch (err) {
      console.error('[AnalyticsController.getEvents] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Failed to retrieve telemetry events'
      });
    }
  }

  /**
   * Exports filtered telemetry events as RFC-4180 CSV
   * GET /api/v1/analytics/export-csv
   */
  async exportCsv(req, res) {
    try {
      const { search, variant, status, dataSource, startDate, endDate } = req.query;
      const rows = await db.getFilteredEvents({ search, variant, status, dataSource, startDate, endDate });
      const escape = (v) => {
        const s = v === null || v === undefined ? '' : String(v);
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const headers = ['id', 'created_at', 'user_identity', 'assigned_variant', 'status', 'latency_ms', 'cart_total_cents', 'traffic_source', 'is_synthetic'];
      const lines = [headers.join(',')];
      for (const r of rows) {
        lines.push(headers.map(h => escape(r[h])).join(','));
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="releaseguard-telemetry.csv"');
      return res.send(lines.join('\n'));
    } catch (err) {
      console.error('[AnalyticsController.exportCsv] Error:', err);
      return res.status(500).json({ success: false, error: 'Failed to export CSV' });
    }
  }

  /**
   * Resets checkout telemetry events ONLY. Never deletes governance audit history.
   * Requires operator authentication passcode and explicit confirmation text.
   * POST /api/v1/analytics/reset
   */
  async resetEvents(req, res) {
    try {
      const { actor, authPasscode, confirmText } = req.body || {};
      const expectedPasscode = process.env.ADMIN_RESET_TOKEN;

      if (!expectedPasscode) {
        return res.status(503).json({
          success: false,
          error: 'Server misconfiguration: ADMIN_RESET_TOKEN is not configured.'
        });
      }

      if (!actor || !String(actor).trim()) {
        return res.status(400).json({
          success: false,
          error: 'Operator identity (actor) is required to reset telemetry.'
        });
      }

      if (!authPasscode || authPasscode !== expectedPasscode) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Invalid operator authorization passcode.'
        });
      }

      if (confirmText !== 'RESET_TELEMETRY') {
        return res.status(400).json({
          success: false,
          error: 'Confirmation failed: Type RESET_TELEMETRY exactly to confirm.'
        });
      }

      // Only clears checkout_events; audit_logs and ai_recommendations are strictly preserved
      await db.clearEvents();
      await db.insertAuditLog({
        id: `audit_reset_${Date.now()}`,
        action: 'EVENTS_PURGED',
        actor: String(actor).trim(),
        details: {
          message: 'Authenticated operator reset checkout telemetry events (governance audit history preserved)'
        },
        previous_state: { telemetry: 'populated' },
        new_state: { telemetry: 'cleared', audit_history: 'preserved' },
        created_at: new Date().toISOString()
      });

      return res.json({
        success: true,
        message: 'Checkout telemetry events have been reset. Governance audit history remains intact.'
      });
    } catch (err) {
      console.error('[AnalyticsController.resetEvents] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Failed to reset events'
      });
    }
  }

  /**
   * Returns immutable audit logs of all governance, rollback, and admin actions
   * GET /api/v1/analytics/audit-logs
   */
  async getAuditLogs(req, res) {
    try {
      const logs = await db.query('SELECT * FROM audit_logs ORDER BY created_at DESC');
      return res.json({
        success: true,
        data: logs.rows
      });
    } catch (err) {
      console.error('[AnalyticsController.getAuditLogs] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Failed to retrieve audit logs'
      });
    }
  }
}

module.exports = new AnalyticsController();
