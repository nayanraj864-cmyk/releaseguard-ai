import React, { useState } from 'react';
import { apiRequest } from '../api';

export default function TrafficSimulator({ onTrafficGenerated }) {
  const [count, setCount] = useState(25);
  const [injectErrors, setInjectErrors] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [lastBatchResult, setLastBatchResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const handleGenerate = async () => {
    setIsSimulating(true);
    setLastBatchResult(null);
    setErrorMessage(null);
    try {
      const data = await apiRequest('/simulator/generate', {
        method: 'POST',
        body: {
          count: parseInt(count, 10),
          injectErrors
        }
      });
      if (data.success) {
        setLastBatchResult(data.data);
        if (onTrafficGenerated) onTrafficGenerated();
      }
    } catch (err) {
      console.error('Traffic simulation error:', err);
      setErrorMessage(err.message);
    } finally {
      setIsSimulating(false);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">🧪 Synthetic Traffic Generator & Chaos Injector</h2>
        <span className="badge-tag badge-purple">
          Clearly Labelled Synthetic Data
        </span>
      </div>

      <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
        To thoroughly test Flagsmith A/B variant assignment and AI guardrails without waiting for organic user traffic,
        this generator injects synthetic sessions. All generated rows are strictly marked with <code>is_synthetic: true</code>.
      </p>

      {errorMessage && (
        <div style={{ padding: '0.75rem', backgroundColor: 'rgba(239, 68, 68, 0.15)', border: '1px solid var(--accent-red)', borderRadius: '6px', color: 'var(--accent-red)', marginBottom: '1rem', fontSize: '0.85rem' }}>
          ❌ {errorMessage}
        </div>
      )}

      <div className="grid-2" style={{ marginBottom: '1.25rem' }}>
        <div className="form-group">
          <label className="form-label">Batch Size (10 - 100 sessions)</label>
          <input
            type="number"
            min="5"
            max="150"
            className="form-input"
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label className="form-label">Chaos / Error Injection (Track 1 & 2 Demo)</label>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            padding: '0.65rem 0.85rem',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            borderRadius: '6px'
          }}>
            <input
              type="checkbox"
              id="injectErrorCheckbox"
              checked={injectErrors}
              onChange={(e) => setInjectErrors(e.target.checked)}
              style={{ width: '1.2rem', height: '1.2rem', cursor: 'pointer' }}
            />
            <label htmlFor="injectErrorCheckbox" style={{ fontSize: '0.85rem', cursor: 'pointer' }}>
              Inject 35% Payment Timeouts in Express Variant
            </label>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
        <button
          className={`btn ${injectErrors ? 'btn-danger' : 'btn-primary'}`}
          onClick={handleGenerate}
          disabled={isSimulating}
          style={{ minWidth: '200px' }}
        >
          {isSimulating ? 'Simulating Traffic...' : (injectErrors ? '⚠️ Simulate Anomalous Traffic' : '🚀 Simulate Normal Traffic')}
        </button>
        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          {injectErrors
            ? 'Triggers elevated error rates to demonstrate ReleaseGuard AI rollback recommendation.'
            : 'Simulates balanced 50/50 synthetic shopping behavior (tagged is_synthetic: true).'}
        </span>
      </div>

      {lastBatchResult && (
        <div style={{
          marginTop: '1.25rem',
          padding: '1rem',
          backgroundColor: 'rgba(0,0,0,0.25)',
          borderRadius: '6px',
          border: '1px solid var(--border-color)',
          fontSize: '0.85rem'
        }}>
          <strong>Simulation Completed:</strong> {lastBatchResult.count} synthetic events processed.
          <div style={{ display: 'flex', gap: '1.5rem', marginTop: '0.5rem', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
            <span>Classic: <strong>{lastBatchResult.summary.classic}</strong></span>
            <span>Express: <strong>{lastBatchResult.summary.express}</strong></span>
            <span style={{ color: 'var(--accent-green)' }}>Completed: <strong>{lastBatchResult.summary.completed}</strong></span>
            <span style={{ color: 'var(--accent-amber)' }}>Abandoned: <strong>{lastBatchResult.summary.abandoned ?? 0}</strong></span>
            <span style={{ color: lastBatchResult.summary.failed > 0 ? 'var(--accent-red)' : 'var(--text-muted)' }}>
              Failed: <strong>{lastBatchResult.summary.failed}</strong>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
