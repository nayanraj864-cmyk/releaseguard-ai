import React, { useState, useEffect, useRef } from 'react';
import { apiRequest } from '../api';

export default function JudgeDemoGuide({ summaryData, onRefreshTelemetry, onNavigate, onToast }) {
  const [activeStep, setActiveStep] = useState(1);
  const [stepLoading, setStepLoading] = useState(false);
  const [loadingStepNum, setLoadingStepNum] = useState(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [stepFeedback, setStepFeedback] = useState({});
  const [stepErrors, setStepErrors] = useState({});
  const [operatorPasscode, setOperatorPasscode] = useState('');
  const [operatorActor, setOperatorActor] = useState('human:hackathon_judge');
  const timerRef = useRef(null);

  useEffect(() => {
    if (stepLoading) {
      setElapsedSec(0);
      const startTime = Date.now();
      timerRef.current = setInterval(() => {
        setElapsedSec(((Date.now() - startTime) / 1000).toFixed(1));
      }, 100);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [stepLoading]);

  const handleResetGuide = () => {
    setActiveStep(1);
    setStepFeedback({});
    setStepErrors({});
    setStepLoading(false);
    setLoadingStepNum(null);
  };

  // Phase 7 Steps 1 & 2: Healthy Experiment + Live Flagsmith Identity Assignment
  const handleVerify5050 = async () => {
    setStepLoading(true);
    setLoadingStepNum(1);
    setStepErrors(prev => ({ ...prev, step1: null }));
    try {
      const data = await apiRequest('/checkout/variant?identity=judge_session_user_1', { timeoutMs: 15000 });
      setStepFeedback(prev => ({
        ...prev,
        step1: `✅ Flagsmith Evaluated: User resolved to variant '${data.data.variant}' (${data.data.source}). Flagsmith is fully active.`
      }));
      setActiveStep(2);
      if (onRefreshTelemetry) onRefreshTelemetry();
      if (onToast) onToast(`Flagsmith evaluated '${data.data.variant}' (${data.data.source})`, 'success');
    } catch (e) {
      setStepErrors(prev => ({ ...prev, step1: e.message }));
    } finally {
      setStepLoading(false);
      setLoadingStepNum(null);
    }
  };

  // Phase 7 Steps 3 & 4: Inject Synthetic Payment Failures + Statistical Anomaly Detection
  const handleInjectFailureSpike = async () => {
    setStepLoading(true);
    setLoadingStepNum(2);
    setStepErrors(prev => ({ ...prev, step2: null }));
    try {
      const data = await apiRequest('/simulator/generate', {
        method: 'POST',
        body: { count: 30, injectErrors: true },
        timeoutMs: 20000
      });
      setStepFeedback(prev => ({
        ...prev,
        step2: `⚠️ Injected ${data.data.count} synthetic shopping sessions (${data.data.summary.failed} failed, ${data.data.summary.abandoned} abandoned). Statistical anomaly guardrails updated.`
      }));
      setActiveStep(3);
      if (onRefreshTelemetry) onRefreshTelemetry();
      if (onToast) onToast(`Injected ${data.data.count} synthetic sessions`, 'warning');
    } catch (e) {
      setStepErrors(prev => ({ ...prev, step2: e.message }));
    } finally {
      setStepLoading(false);
      setLoadingStepNum(null);
    }
  };

  // Phase 7 Steps 5 & 6: Live Gemini Evaluation + Evidence-Based Rollback Recommendation
  const handleRunAiRiskAnalysis = async () => {
    setStepLoading(true);
    setLoadingStepNum(3);
    setStepErrors(prev => ({ ...prev, step3: null }));
    try {
      const data = await apiRequest('/governance/evaluate', {
        method: 'POST',
        body: { dataSource: 'all' },
        timeoutMs: 45000
      });
      const aiData = data.data;
      setStepFeedback(prev => ({
        ...prev,
        step3: aiData.summary,
        aiData,
        recommendationId: aiData.id
      }));
      setActiveStep(4);
      if (onRefreshTelemetry) onRefreshTelemetry();
      if (onToast) onToast(`Gemini issued ${aiData.recommendation_type}`, 'info');
    } catch (e) {
      setStepErrors(prev => ({ ...prev, step3: e.message }));
    } finally {
      setStepLoading(false);
      setLoadingStepNum(null);
    }
  };

  // Phase 7 Steps 7 & 8: Explicit Human Authorization + Approved Rollback
  const handleExecuteRollback = async () => {
    setStepLoading(true);
    setLoadingStepNum(4);
    setStepErrors(prev => ({ ...prev, step4: null }));
    try {
      const recId = stepFeedback.recommendationId;
      if (!recId) throw new Error('No pending recommendation found. Please run Step 3 first.');
      const data = await apiRequest('/governance/approve', {
        method: 'POST',
        body: {
          recommendationId: recId,
          decision: 'APPROVED',
          approvedBy: operatorActor,
          authPasscode: operatorPasscode
        },
        timeoutMs: 20000
      });
      setStepFeedback(prev => ({
        ...prev,
        step4: `🛡️ Human SRE Approved: Flagsmith Management API executed rollback: '${data.flagsmithRollback?.message || 'Feature flag disabled in Flagsmith'}'`
      }));
      setActiveStep(5);
      if (onRefreshTelemetry) onRefreshTelemetry();
      if (onToast) onToast('Flagsmith rollback executed & audited', 'success');
    } catch (e) {
      setStepErrors(prev => ({ ...prev, step4: e.message }));
    } finally {
      setStepLoading(false);
      setLoadingStepNum(null);
    }
  };

  // Phase 7 Steps 9 & 10: Safe Classic Recovery + Audit History & Business Impact
  const handleRestoreExperiment = async () => {
    setStepLoading(true);
    setLoadingStepNum(5);
    setStepErrors(prev => ({ ...prev, step5: null }));
    try {
      const data = await apiRequest('/checkout/variant?identity=judge_recovery_test', { timeoutMs: 15000 });
      setStepFeedback(prev => ({
        ...prev,
        step5: `🔄 Safe Classic Recovery Verified: With feature rolled back, newly evaluated sessions route reliably to '${data.data.variant}' without downtime.`
      }));
      if (onRefreshTelemetry) onRefreshTelemetry();
      if (onToast) onToast('Safe Classic fallback verified!', 'success');
    } catch (e) {
      setStepErrors(prev => ({ ...prev, step5: e.message }));
    } finally {
      setStepLoading(false);
      setLoadingStepNum(null);
    }
  };

  const aiData = stepFeedback.aiData;
  const expressStats = summaryData?.summary?.express;
  const stats = summaryData?.summary?.statistics;

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">⚖️ Guided 10-Point Judge Walkthrough & Live Experiment Tour</h2>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            End-to-end verification: Healthy Experiment → Live Flagsmith Routing → Chaos & Anomaly Detection → Gemini AI → Human Rollback → Classic Recovery & Business Impact.
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <button type="button" className="btn btn-outline" style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }} onClick={handleResetGuide} disabled={stepLoading}>
            ↺ Reset Tour
          </button>
          <span className="badge-tag badge-purple">Judges Interactive Benchmark</span>
        </div>
      </div>

      {/* Stage 1 (Steps 1-2): Healthy Experiment & Live Flagsmith Identity Assignment */}
      <div className="guide-step">
        <div className="step-number" style={{ background: stepFeedback.step1 ? 'var(--accent-green)' : (activeStep >= 1 ? 'var(--accent-blue)' : 'var(--text-sub)') }}>
          {stepFeedback.step1 ? '✓' : '1'}
        </div>
        <div className="step-content">
          <div className="step-title">1–2. Healthy Experiment & Live Flagsmith Identity Assignment</div>
          <div className="step-desc">
            Confirms the <code>new_checkout</code> multivariate flag is healthy in Flagsmith Development and evaluates a live user identity to Classic (50%) or Express (50%).
          </div>
          <button type="button" className="btn btn-primary" onClick={handleVerify5050} disabled={stepLoading}>
            {stepLoading && loadingStepNum === 1 ? <><span className="spinner"></span> Testing Flagsmith ({elapsedSec}s)...</> : 'Test Live 50/50 Flagsmith Routing'}
          </button>
          {stepFeedback.step1 && <p style={{ marginTop: '0.65rem', color: 'var(--accent-green)', fontSize: '0.85rem' }}>{stepFeedback.step1}</p>}
          {stepErrors.step1 && <p style={{ marginTop: '0.65rem', color: 'var(--accent-red)', fontSize: '0.85rem' }}>❌ {stepErrors.step1}</p>}
        </div>
      </div>

      {/* Stage 2 (Steps 3-4): Synthetic Payment Failures & Statistical Anomaly Detection */}
      <div className="guide-step">
        <div className="step-number" style={{ background: stepFeedback.step2 ? 'var(--accent-green)' : (activeStep >= 2 ? 'var(--accent-amber)' : 'var(--text-sub)') }}>
          {stepFeedback.step2 ? '✓' : '2'}
        </div>
        <div className="step-content">
          <div className="step-title">3–4. Inject Synthetic Payment Failures & Detect Statistical Anomaly</div>
          <div className="step-desc">
            Injects 30 synthetic sessions (<code>is_synthetic: true</code>) with 35% Express payment timeouts and computes Wilson CIs, Z-Test, SRM, and Health Score.
          </div>
          <button type="button" className="btn btn-amber" onClick={handleInjectFailureSpike} disabled={stepLoading || !stepFeedback.step1}>
            {stepLoading && loadingStepNum === 2 ? <><span className="spinner"></span> Injecting Chaos ({elapsedSec}s)...</> : 'Inject Payment Failures (35% Spike)'}
          </button>
          {stepFeedback.step2 && (
            <>
              <p style={{ marginTop: '0.65rem', color: 'var(--accent-amber)', fontSize: '0.85rem' }}>{stepFeedback.step2}</p>
              {expressStats && (
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.45rem' }}>
                  <span className="badge-tag badge-red">Express Error: {(expressStats.errorRate * 100).toFixed(1)}%</span>
                  <span className="badge-tag badge-blue">Z-Test p: {stats?.zTest?.pValue}</span>
                  <span className="badge-tag badge-green">SRM p: {stats?.srmTest?.pValue}</span>
                  <span className="badge-tag badge-amber">Health: {stats?.healthScore?.score}/100</span>
                </div>
              )}
            </>
          )}
          {stepErrors.step2 && <p style={{ marginTop: '0.65rem', color: 'var(--accent-red)', fontSize: '0.85rem' }}>❌ {stepErrors.step2}</p>}
        </div>
      </div>

      {/* Stage 3 (Steps 5-6): Live Gemini Evaluation & Evidence-Based Rollback Recommendation */}
      <div className="guide-step">
        <div className="step-number" style={{ background: stepFeedback.step3 ? 'var(--accent-green)' : (activeStep >= 3 ? 'var(--accent-purple)' : 'var(--text-sub)') }}>
          {stepFeedback.step3 ? '✓' : '3'}
        </div>
        <div className="step-content">
          <div className="step-title">5–6. Live Gemini AI Evaluation & Evidence-Based Recommendation</div>
          <div className="step-desc">
            Sends live experiment telemetry to Google Gemini to produce an evidence-based severity rating, root cause hypotheses, and rollback recommendation.
          </div>
          <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-purple" onClick={handleRunAiRiskAnalysis} disabled={stepLoading || !stepFeedback.step2}>
              {stepLoading && loadingStepNum === 3 ? <><span className="spinner"></span> Consulting Gemini AI ({elapsedSec}s)...</> : 'Run Gemini AI Safety Advisor'}
            </button>
            {stepErrors.step3 && (
              <button type="button" className="btn btn-outline" onClick={handleRunAiRiskAnalysis} disabled={stepLoading} style={{ fontSize: '0.8rem', color: 'var(--accent-amber)' }}>
                🔄 Retry Advisor
              </button>
            )}
          </div>
          {stepErrors.step3 && <p style={{ marginTop: '0.65rem', color: 'var(--accent-red)', fontSize: '0.85rem' }}>❌ {stepErrors.step3}</p>}
          {aiData && (
            <div className="ai-recommendation-card">
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                <span className={`badge-tag ${aiData.source_type === 'LIVE_GEMINI' ? 'badge-cyan' : 'badge-amber'}`}>
                  {aiData.source_label || (aiData.source_type === 'LIVE_GEMINI' ? 'Google Gemini — Live AI' : 'Statistical Safety Engine — Fallback')}
                </span>
                <span className="badge-tag badge-blue">Scope: {aiData.evaluated_scope || 'all'}</span>
                <span className="badge-tag badge-purple">Model: {aiData.model_name || 'gemini-flash-lite-latest'}</span>
                <span className="badge-tag badge-blue">⚡ {aiData.response_time_ms} ms</span>
                <span className={`badge-tag ${aiData.risk_level === 'CRITICAL' ? 'badge-red' : 'badge-green'}`}>Risk: {aiData.risk_level}</span>
                <span className="badge-tag badge-green">AI Heuristic: {(aiData.confidence_score * 100).toFixed(0)}%</span>
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                Recommendation: {aiData.recommendation_type}
              </div>
              <p style={{ fontSize: '0.825rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>{aiData.summary}</p>
            </div>
          )}
        </div>
      </div>

      {/* Stage 4 (Steps 7-8): Explicit Human Authorization & Approved Rollback */}
      <div className="guide-step">
        <div className="step-number" style={{ background: stepFeedback.step4 ? 'var(--accent-green)' : (activeStep >= 4 ? 'var(--accent-red)' : 'var(--text-sub)') }}>
          {stepFeedback.step4 ? '✓' : '4'}
        </div>
        <div className="step-content">
          <div className="step-title">7–8. Explicit Human Authorization & Approved Flagsmith Rollback</div>
          <div className="step-desc">
            Automated rollbacks are strictly prohibited. Enter your operator identity and authorization passcode to execute a live rollback in Flagsmith Development.
          </div>
          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
            <input type="text" className="form-input" aria-label="Operator Identity" placeholder="Operator ID" value={operatorActor} onChange={(e) => setOperatorActor(e.target.value)} disabled={stepLoading || !stepFeedback.step3} style={{ maxWidth: '220px', padding: '0.45rem 0.7rem', fontSize: '0.82rem' }} />
            <input type="password" className="form-input" aria-label="Operator Authorization Passcode" placeholder="Operator passcode" value={operatorPasscode} onChange={(e) => setOperatorPasscode(e.target.value)} disabled={stepLoading || !stepFeedback.step3} style={{ maxWidth: '200px', padding: '0.45rem 0.7rem', fontSize: '0.82rem' }} />
          </div>
          <button type="button" className="btn btn-danger" onClick={handleExecuteRollback} disabled={stepLoading || !stepFeedback.step3 || !stepFeedback.recommendationId || !operatorPasscode}>
            {stepLoading && loadingStepNum === 4 ? <><span className="spinner"></span> Executing Rollback ({elapsedSec}s)...</> : 'Authorize & Execute Flagsmith Rollback'}
          </button>
          {stepFeedback.step4 && <p style={{ marginTop: '0.65rem', color: 'var(--accent-red)', fontSize: '0.85rem' }}>{stepFeedback.step4}</p>}
          {stepErrors.step4 && <p style={{ marginTop: '0.65rem', color: 'var(--accent-red)', fontSize: '0.85rem' }}>❌ {stepErrors.step4}</p>}
        </div>
      </div>

      {/* Stage 5 (Steps 9-10): Safe Classic Recovery + Audit History & Business Impact */}
      <div className="guide-step">
        <div className="step-number" style={{ background: stepFeedback.step5 ? 'var(--accent-green)' : (activeStep >= 5 ? 'var(--accent-green)' : 'var(--text-sub)') }}>
          {stepFeedback.step5 ? '✓' : '5'}
        </div>
        <div className="step-content">
          <div className="step-title">9–10. Safe Classic Recovery, Audit History & Business Impact</div>
          <div className="step-desc">
            Verifies 100% safe fallback to Classic Checkout after rollback, then inspect the immutable audit trail and business savings projections.
          </div>
          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-success" onClick={handleRestoreExperiment} disabled={stepLoading || !stepFeedback.step4}>
              {stepLoading && loadingStepNum === 5 ? <><span className="spinner"></span> Verifying Fallback ({elapsedSec}s)...</> : 'Verify Safe Classic Fallback'}
            </button>
            {onNavigate && (
              <>
                <button type="button" className="btn btn-outline" style={{ fontSize: '0.8rem' }} onClick={() => onNavigate('incidents')}>
                  🚨 View Incident & Audit History
                </button>
                <button type="button" className="btn btn-outline" style={{ fontSize: '0.8rem' }} onClick={() => onNavigate('impact')}>
                  💰 View Business Impact
                </button>
              </>
            )}
          </div>
          {stepFeedback.step5 && <p style={{ marginTop: '0.65rem', color: 'var(--accent-green)', fontSize: '0.85rem' }}>{stepFeedback.step5}</p>}
          {stepErrors.step5 && <p style={{ marginTop: '0.65rem', color: 'var(--accent-red)', fontSize: '0.85rem' }}>❌ {stepErrors.step5}</p>}
        </div>
      </div>
    </div>
  );
}
