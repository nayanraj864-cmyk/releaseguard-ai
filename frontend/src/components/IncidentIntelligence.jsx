import React, { useState, useEffect, useCallback } from 'react';
import { apiRequest } from '../api';

export default function IncidentIntelligence({ summaryData, onRefresh, onToast }) {
  const [evaluatingAi, setEvaluatingAi] = useState(false);
  const [currentRec, setCurrentRec] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadingData, setLoadingData] = useState(true);

  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [approvalActor, setApprovalActor] = useState('human:lead_sre');
  const [approvalPasscode, setApprovalPasscode] = useState('');
  const [approvalError, setApprovalError] = useState(null);
  const [approvalLoading, setApprovalLoading] = useState(false);

  const loadGovernanceData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [recsRes, auditRes] = await Promise.all([
        apiRequest('/governance/recommendations'),
        apiRequest('/analytics/audit-logs')
      ]);
      if (recsRes?.success && recsRes.data?.length > 0 && !currentRec) {
        setCurrentRec(recsRes.data[0]);
      }
      if (auditRes?.success) {
        setAuditLogs(auditRes.data || []);
      }
    } catch (err) {
      console.error('Failed to load incident intelligence:', err);
    } finally {
      setLoadingData(false);
    }
  }, [currentRec]);

  useEffect(() => {
    loadGovernanceData();
  }, [loadGovernanceData]);

  const handleRunEvaluation = async () => {
    setEvaluatingAi(true);
    try {
      const res = await apiRequest('/governance/evaluate', {
        method: 'POST',
        body: { dataSource: 'all' },
        timeoutMs: 45000
      });
      if (res.success) {
        setCurrentRec(res.data);
        if (onToast) onToast(`AI Assessment generated via ${res.data.source_label}`, 'info');
      }
    } catch (err) {
      if (onToast) onToast(err.message, 'error');
    } finally {
      setEvaluatingAi(false);
    }
  };

  const handleDecision = async (decision) => {
    if (!currentRec) return;
    setApprovalLoading(true);
    setApprovalError(null);
    try {
      const res = await apiRequest('/governance/approve', {
        method: 'POST',
        body: {
          recommendationId: currentRec.id,
          decision,
          approvedBy: approvalActor,
          authPasscode: approvalPasscode
        },
        timeoutMs: 20000
      });
      if (res.success) {
        setCurrentRec(prev => ({ ...prev, approval_status: decision, approved_by: approvalActor }));
        setShowApprovalModal(false);
        setApprovalPasscode('');
        await loadGovernanceData();
        if (onRefresh) await onRefresh();
        if (onToast) onToast(`Recommendation ${decision} & recorded in audit ledger`, 'success');
      }
    } catch (err) {
      setApprovalError(err.message);
      if (onToast) onToast(err.message, 'error');
    } finally {
      setApprovalLoading(false);
    }
  };

  const handleDownloadReport = (format) => {
    window.open(`/api/v1/governance/incident-report?format=${format}`, '_blank', 'noopener,noreferrer');
    if (onToast) onToast(`Downloading Incident Report (.${format})`, 'success');
  };

  const healthScore = summaryData?.summary?.statistics?.healthScore;
  const expressErr = summaryData?.summary?.express?.errorRate || 0;
  const severity = currentRec?.risk_level || (expressErr > 0.15 ? 'CRITICAL' : (expressErr > 0.05 ? 'HIGH' : 'LOW'));

  return (
    <div>
      {/* Severity Header Card */}
      <div className="card" style={{ marginBottom: '1.5rem', borderColor: severity === 'CRITICAL' ? 'var(--accent-red)' : 'var(--border-color)' }}>
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <h2 className="card-title">🚨 AI Incident Intelligence & Rollback Control</h2>
            <span className={`badge-tag ${severity === 'CRITICAL' ? 'badge-red' : (severity === 'HIGH' ? 'badge-amber' : 'badge-green')}`}>
              Incident Severity: {severity}
            </span>
            {healthScore && (
              <span className={`badge-tag ${healthScore.grade === 'CRITICAL' ? 'badge-red' : (healthScore.grade === 'DEGRADED' ? 'badge-amber' : 'badge-green')}`}>
                Health Score: {healthScore.score}/100 ({healthScore.grade})
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline" style={{ fontSize: '0.78rem' }} onClick={() => handleDownloadReport('md')}>
              📄 Report (.md)
            </button>
            <button type="button" className="btn btn-outline" style={{ fontSize: '0.78rem' }} onClick={() => handleDownloadReport('json')}>
              📋 Report (.json)
            </button>
            <button type="button" className="btn btn-purple" onClick={handleRunEvaluation} disabled={evaluatingAi}>
              {evaluatingAi ? <><span className="spinner"></span> Running Gemini Analysis...</> : 'Run Live Gemini Incident Analysis'}
            </button>
          </div>
        </div>

        {/* Evidence-based Gemini Assessment */}
        {currentRec ? (
          <div style={{ backgroundColor: 'rgba(15, 23, 42, 0.7)', padding: '1.25rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
              <span className={`badge-tag ${currentRec.source_type === 'STATISTICAL_FALLBACK' ? 'badge-amber' : 'badge-cyan'}`}>
                {currentRec.source_label || (currentRec.source_type === 'STATISTICAL_FALLBACK' ? 'Statistical Safety Engine — Fallback' : 'Google Gemini — Live AI')}
              </span>
              <span className="badge-tag badge-purple">{currentRec.model_name || 'gemini-flash-lite-latest'}</span>
              <span className="badge-tag badge-blue">Scope: {currentRec.evaluated_scope || 'all'}</span>
              <span className="badge-tag badge-green">Model-Reported Confidence (Uncalibrated): {(currentRec.confidence_score * 100).toFixed(0)}%</span>
            </div>

            <h3 style={{ fontSize: '1.05rem', marginBottom: '0.45rem', color: severity === 'CRITICAL' ? 'var(--accent-red)' : 'var(--text-main)' }}>
              {currentRec.recommendation_type?.replace(/_/g, ' ')}
            </h3>
            <p style={{ fontSize: '0.88rem', marginBottom: '0.75rem' }}>{currentRec.summary}</p>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              <strong>Technical Reasoning:</strong> {currentRec.detailed_reasoning}
            </p>

            {Array.isArray(currentRec.root_cause_hypotheses) && currentRec.root_cause_hypotheses.length > 0 && (
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-main)', marginBottom: '0.35rem' }}>
                  Root Cause Hypotheses:
                </div>
                <ul style={{ paddingLeft: '1.25rem', fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
                  {currentRec.root_cause_hypotheses.map((h, i) => <li key={i}>{h}</li>)}
                </ul>
              </div>
            )}

            {currentRec.recommended_mitigation && (
              <div style={{ fontSize: '0.82rem', padding: '0.65rem 0.85rem', backgroundColor: 'rgba(59, 130, 246, 0.1)', borderRadius: '6px', marginBottom: '1rem' }}>
                <strong>Recommended Mitigation:</strong> {currentRec.recommended_mitigation}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Approval Status: <strong>{currentRec.approval_status}</strong>
                {currentRec.approved_by ? ` (${currentRec.approved_by})` : ''}
              </span>
              {currentRec.approval_status === 'PENDING' ? (
                <div style={{ display: 'flex', gap: '0.65rem' }}>
                  <button type="button" className="btn btn-danger" onClick={() => { setApprovalError(null); setShowApprovalModal(true); }}>
                    🛡️ Authorize Flagsmith Rollback
                  </button>
                </div>
              ) : (
                <span className={`badge-tag ${currentRec.approval_status === 'APPROVED' ? 'badge-green' : 'badge-amber'}`}>
                  Resolved: {currentRec.approval_status}
                </span>
              )}
            </div>
          </div>
        ) : (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            No AI incident assessment generated yet. Click <strong>Run Live Gemini Incident Analysis</strong> to inspect current experiment telemetry.
          </p>
        )}
      </div>

      {/* Incident Timeline + Audit History */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">🕒 AI Incident Lifecycle Timeline</h3>
            <span className="badge-tag badge-blue">Real-Time State</span>
          </div>
          <div className="incident-timeline">
            <div className="timeline-item">
              <span className="timeline-dot" style={{ backgroundColor: expressErr > 0.1 ? 'var(--accent-red)' : 'var(--accent-green)' }} />
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>1. Telemetry Monitoring</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Express error rate: {(expressErr * 100).toFixed(1)}% ({summaryData?.summary?.express?.failed || 0} failed)
                </div>
              </div>
            </div>
            <div className="timeline-item">
              <span className="timeline-dot" style={{ backgroundColor: currentRec ? 'var(--accent-purple)' : 'var(--text-sub)' }} />
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>2. Gemini AI Incident Assessment</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  {currentRec ? `${currentRec.recommendation_type} (${currentRec.source_type || 'LIVE_GEMINI'})` : 'Pending AI evaluation'}
                </div>
              </div>
            </div>
            <div className="timeline-item">
              <span className="timeline-dot" style={{ backgroundColor: currentRec?.approval_status === 'APPROVED' ? 'var(--accent-green)' : 'var(--accent-amber)' }} />
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>3. Human-in-the-Loop Authorization</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  {currentRec?.approval_status === 'APPROVED' ? `Authorized by ${currentRec.approved_by}` : 'Strictly gated by operator passcode'}
                </div>
              </div>
            </div>
            <div className="timeline-item">
              <span className="timeline-dot" style={{ backgroundColor: auditLogs.some(l => l.action === 'RECOMMENDATION_APPROVED') ? 'var(--accent-green)' : 'var(--text-sub)' }} />
              <div>
                <div style={{ fontSize: '0.85rem', fontWeight: 600 }}>4. Flagsmith Rollback & Classic Recovery</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Development environment `new_checkout` audited in PostgreSQL ledger
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">📜 Recent Governance Audit Trail</h3>
            <span className="badge-tag badge-green">{auditLogs.length} Records</span>
          </div>
          {loadingData ? (
            <div className="skeleton" style={{ height: 140 }} />
          ) : (
            <div className="table-responsive">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Action</th>
                    <th>Actor</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.slice(0, 6).map(log => (
                    <tr key={log.id}>
                      <td>{new Date(log.created_at).toLocaleTimeString()}</td>
                      <td>
                        <span className={`badge-tag ${log.action?.includes('APPROVED') ? 'badge-red' : 'badge-blue'}`}>
                          {log.action}
                        </span>
                      </td>
                      <td><code>{log.actor}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {showApprovalModal && currentRec && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="incident-approval-title">
          <div className="modal-dialog">
            <h3 id="incident-approval-title" style={{ marginBottom: '0.5rem', color: 'var(--accent-red)' }}>
              🛡️ Authorize Flagsmith Rollback
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              Approve <code>{currentRec.id}</code> to disable <code>new_checkout</code> in Flagsmith Development.
            </p>
            <form onSubmit={(e) => { e.preventDefault(); handleDecision('APPROVED'); }}>
              <div className="form-group">
                <label className="form-label" htmlFor="inc-actor">Operator Identity</label>
                <input id="inc-actor" type="text" className="form-input" value={approvalActor} onChange={e => setApprovalActor(e.target.value)} required />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="inc-pass">Authorization Passcode</label>
                <input id="inc-pass" type="password" className="form-input" placeholder="Enter GOVERNANCE_APPROVAL_TOKEN" value={approvalPasscode} onChange={e => setApprovalPasscode(e.target.value)} required />
              </div>
              {approvalError && <p style={{ color: 'var(--accent-red)', fontSize: '0.8rem', marginBottom: '0.75rem' }}>❌ {approvalError}</p>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowApprovalModal(false)} disabled={approvalLoading}>Cancel</button>
                <button type="submit" className="btn btn-danger" disabled={approvalLoading}>{approvalLoading ? 'Executing...' : 'Confirm Rollback'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
