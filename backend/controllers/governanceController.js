const db = require('../database');
const flagsmithService = require('../services/flagsmithService');
const geminiAdvisorService = require('../services/geminiService');

// In-memory mutex set to prevent concurrent approval/rejection race conditions
const inFlightRecommendationIds = new Set();

class GovernanceController {
  /**
   * Evaluates metrics and generates an AI recommendation using Gemini
   * Supports scoped evaluation via body/query ?dataSource=all|organic|sandbox|synthetic
   * POST /api/v1/governance/evaluate
   */
  async evaluateMetrics(req, res) {
    try {
      const requestedScope = req.body?.dataSource || req.query?.dataSource || 'all';
      const validScopes = ['all', 'organic', 'sandbox', 'synthetic'];
      const dataSource = validScopes.includes(requestedScope) ? requestedScope : 'all';

      const summary = await db.getEventsSummary(dataSource);
      const aiAnalysis = await geminiAdvisorService.analyzeMetrics(summary);

      const rec = {
        id: `rec_${Date.now()}`,
        experiment_id: 'exp_new_checkout_2026',
        evaluated_scope: dataSource,
        recommendation_type: aiAnalysis.recommendation_type,
        risk_level: aiAnalysis.risk_level,
        confidence_score: aiAnalysis.confidence_score,
        statistical_evidence: {
          classicErrorRate: summary.classic.errorRate,
          expressErrorRate: summary.express.errorRate,
          classicConversionRate: summary.classic.conversionRate,
          expressConversionRate: summary.express.conversionRate,
          zTestPValue: summary.statistics?.zTest?.pValue ?? 1,
          srmPValue: summary.statistics?.srmTest?.pValue ?? 1,
          healthScore: summary.statistics?.healthScore?.score ?? 100
        },
        summary: aiAnalysis.summary,
        detailed_reasoning: aiAnalysis.detailed_reasoning,
        root_cause_hypotheses: aiAnalysis.root_cause_hypotheses || [],
        recommended_mitigation: aiAnalysis.recommended_mitigation || '',
        suggested_action: aiAnalysis.suggested_action,
        approval_status: 'PENDING',
        source_type: aiAnalysis.source_type || 'LIVE_GEMINI',
        source_label: aiAnalysis.source_label || 'Google Gemini — Live AI',
        model_name: aiAnalysis.model_name || 'gemini-flash-lite-latest',
        response_time_ms: aiAnalysis.response_time_ms || 0,
        created_at: new Date().toISOString()
      };

      await db.insertAiRecommendation(rec);

      return res.json({
        success: true,
        data: rec
      });
    } catch (err) {
      console.error('[GovernanceController.evaluateMetrics] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Failed to run AI evaluation'
      });
    }
  }

  /**
   * Retrieves all recommendations
   * GET /api/v1/governance/recommendations
   */
  async getRecommendations(req, res) {
    try {
      const recs = await db.query('SELECT * FROM ai_recommendations');
      return res.json({
        success: true,
        data: recs.rows
      });
    } catch (err) {
      console.error('[GovernanceController.getRecommendations] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Failed to retrieve recommendations'
      });
    }
  }

  /**
   * Human Approval Gateway: Executes or rejects an AI recommendation
   * POST /api/v1/governance/approve
   * Enforces:
   * 1. Recommendation must exist and be PENDING (no ID reuse)
   * 2. Operator authorization passcode required for APPROVED Flagsmith mutations
   */
  async approveRecommendation(req, res) {
    try {
      const { recommendationId, decision, approvedBy, authPasscode } = req.body || {};

      if (!recommendationId || !['APPROVED', 'REJECTED'].includes(decision)) {
        return res.status(400).json({
          success: false,
          error: 'Missing recommendationId or invalid decision (must be APPROVED or REJECTED)'
        });
      }

      if (!approvedBy || !String(approvedBy).trim()) {
        return res.status(400).json({
          success: false,
          error: 'Authenticated operator identity (approvedBy) is required.'
        });
      }

      // Enforce operator passcode for all governance approval/rejection mutations (fail-closed)
      const expectedToken = process.env.GOVERNANCE_APPROVAL_TOKEN;
      if (!expectedToken) {
        return res.status(503).json({
          success: false,
          error: 'Server misconfiguration: GOVERNANCE_APPROVAL_TOKEN is not configured.'
        });
      }
      if (!authPasscode || authPasscode !== expectedToken) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: Valid operator authorization passcode is required for governance actions.'
        });
      }

      // Concurrent approval race-condition guard
      if (inFlightRecommendationIds.has(recommendationId)) {
        return res.status(409).json({
          success: false,
          error: `Recommendation '${recommendationId}' is currently being processed by another request.`
        });
      }
      inFlightRecommendationIds.add(recommendationId);

      try {
        // Fetch recommendation from database (PG or embedded store)
        let existingRec = null;
        if (db.isPostgres && db.pgPool) {
          const qRes = await db.pgPool.query('SELECT * FROM ai_recommendations WHERE id = $1', [recommendationId]);
          existingRec = qRes.rows[0] || null;
        } else if (db.inMemoryData?.ai_recommendations) {
          existingRec = db.inMemoryData.ai_recommendations.find(r => r.id === recommendationId) || null;
        }

        if (!existingRec) {
          return res.status(404).json({
            success: false,
            error: `Recommendation '${recommendationId}' not found. Fabricated or unknown approval IDs are rejected.`
          });
        }

        if (existingRec.approval_status !== 'PENDING') {
          return res.status(409).json({
            success: false,
            error: `Recommendation '${recommendationId}' has already been resolved with status '${existingRec.approval_status}'. Approval IDs cannot be reused.`
          });
        }

        const actor = String(approvedBy).trim();
        let rollbackResult = null;

        if (decision === 'APPROVED') {
          rollbackResult = await flagsmithService.executeRollbackInFlagsmith();
        }

        const updated = await db.updateAiRecommendationStatus(
          recommendationId,
          decision,
          actor,
          decision === 'APPROVED' ? new Date().toISOString() : null
        );

        await db.insertAuditLog({
          id: `audit_gov_${Date.now()}`,
          action: `RECOMMENDATION_${decision}`,
          actor,
          details: {
            recommendationId,
            decision,
            authVerified: true,
            evaluatedScope: existingRec.evaluated_scope || 'all',
            flagsmithRollback: rollbackResult,
            rationale: 'Human-in-the-loop governance verified action before execution'
          },
          previous_state: { status: 'PENDING' },
          new_state: { status: decision, flagsmithStatus: rollbackResult ? rollbackResult.status : 'N/A' },
          created_at: new Date().toISOString()
        });

        return res.json({
          success: true,
          message: `Recommendation ${decision.toLowerCase()} by ${actor}. Flagsmith rollback: ${rollbackResult ? rollbackResult.message : 'N/A'}`,
          data: updated,
          flagsmithRollback: rollbackResult
        });
      } finally {
        inFlightRecommendationIds.delete(recommendationId);
      }
    } catch (err) {
      console.error('[GovernanceController.approveRecommendation] Error:', err);
      return res.status(500).json({
        success: false,
        error: 'Failed to process recommendation approval'
      });
    }
  }
  /**
   * Generates a downloadable Incident Report (JSON or Markdown) from actual DB records
   * GET /api/v1/governance/incident-report?format=md|json
   */
  async getIncidentReport(req, res) {
    try {
      const format = req.query.format === 'md' ? 'md' : 'json';
      const summary = await db.getEventsSummary('all');
      const recsRes = await db.query('SELECT * FROM ai_recommendations ORDER BY created_at DESC');
      const auditRes = await db.query('SELECT * FROM audit_logs ORDER BY created_at DESC');

      const latestRec = recsRes.rows[0] || null;
      const latestAudit = auditRes.rows[0] || null;

      if (format === 'md') {
        const md = [
          `# ReleaseGuard AI — Incident & Governance Report`,
          `**Generated:** ${new Date().toISOString()}`,
          `**Flagsmith Feature:** \`new_checkout\` (Development Environment)`,
          ``,
          `## 1. Experiment Telemetry Summary`,
          `- **Total Events:** ${summary.totalEvents} (${summary.organicEvents} organic, ${summary.sandboxEvents} sandbox, ${summary.syntheticEvents} synthetic)`,
          `- **Classic (Control):** ${(summary.classic.conversionRate * 100).toFixed(1)}% conversion (${summary.classic.completed}/${summary.classic.total}), ${(summary.classic.errorRate * 100).toFixed(1)}% error rate, ${summary.classic.avgLatencyMs}ms avg latency`,
          `- **Express (Treatment):** ${(summary.express.conversionRate * 100).toFixed(1)}% conversion (${summary.express.completed}/${summary.express.total}), ${(summary.express.errorRate * 100).toFixed(1)}% error rate, ${summary.express.avgLatencyMs}ms avg latency`,
          `- **Experiment Health Score:** ${summary.statistics.healthScore?.score}/100 (${summary.statistics.healthScore?.grade})`,
          `- **Conversion Z-Test p-value:** ${summary.statistics.zTest.pValue} | **SRM p-value:** ${summary.statistics.srmTest.pValue}`,
          ``,
          `## 2. Latest AI Assessment`,
          latestRec ? [
            `- **Recommendation ID:** \`${latestRec.id}\``,
            `- **Source:** ${latestRec.source_type || 'LIVE_GEMINI'} (${latestRec.model_name || 'gemini-flash-lite-latest'})`,
            `- **Severity / Risk:** ${latestRec.risk_level} — \`${latestRec.recommendation_type}\``,
            `- **Approval Status:** ${latestRec.approval_status}${latestRec.approved_by ? ` by ${latestRec.approved_by}` : ''}`,
            `- **Summary:** ${latestRec.summary}`,
            `- **Technical Reasoning:** ${latestRec.detailed_reasoning}`
          ].join('\n') : '_No AI recommendation recorded yet._',
          ``,
          `## 3. Latest Governance Audit Entry`,
          latestAudit ? `- **${latestAudit.action}** by \`${latestAudit.actor}\` at ${latestAudit.created_at}` : '_No audit entries recorded._'
        ].join('\n');

        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="releaseguard-incident-report.md"');
        return res.send(md);
      }

      return res.json({
        success: true,
        generatedAt: new Date().toISOString(),
        telemetry: summary,
        latestRecommendation: latestRec,
        recentAuditLogs: auditRes.rows.slice(0, 10)
      });
    } catch (err) {
      console.error('[GovernanceController.getIncidentReport] Error:', err);
      return res.status(500).json({ success: false, error: 'Failed to generate incident report' });
    }
  }
}

module.exports = new GovernanceController();
