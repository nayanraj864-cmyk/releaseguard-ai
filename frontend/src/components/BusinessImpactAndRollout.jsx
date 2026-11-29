import React, { useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend
} from 'recharts';

const ROLLOUT_STAGES = [5, 10, 25, 50, 75, 100];

export default function BusinessImpactAndRollout({ summaryData }) {
  const [aovDollars, setAovDollars] = useState(68);
  const [dailySessions, setDailySessions] = useState(10000);
  const [selectedStagePct, setSelectedStagePct] = useState(50);

  if (!summaryData) {
    return (
      <div className="grid-2">
        <div className="card skeleton" style={{ height: 220 }} />
        <div className="card skeleton" style={{ height: 220 }} />
      </div>
    );
  }

  const { classic, express, totalEvents, syntheticEvents } = summaryData.summary;

  // Transparent Financial Impact Calculations
  const observedFailedExpress = express.failed || 0;
  const observedRevenueAtRisk = observedFailedExpress * Number(aovDollars || 0);
  const excessErrorRate = Math.max(0, (express.errorRate || 0) - (classic.errorRate || 0));
  const dailyExpressSessionsAt50 = Number(dailySessions || 0) * 0.5;
  const projectedDailyFailedTx = Math.round(dailyExpressSessionsAt50 * excessErrorRate);
  const estimatedDailyPotentialLoss = projectedDailyFailedTx * Number(aovDollars || 0);
  const potentialSavingsFromRollback = estimatedDailyPotentialLoss;

  // Progressive Rollout Simulator Calculations (5% -> 100%)
  const stageProjections = ROLLOUT_STAGES.map((pct) => {
    const treatmentShare = pct / 100;
    const controlShare = 1 - treatmentShare;
    const weightedErrorRate = (classic.errorRate * controlShare) + (express.errorRate * treatmentShare);
    const weightedConvRate = (classic.conversionRate * controlShare) + (express.conversionRate * treatmentShare);
    const affectedUsersPerDay = Math.round(Number(dailySessions || 0) * treatmentShare);
    const projectedFailuresPer1k = Math.round(weightedErrorRate * 1000);
    const projectedDailyLoss = Math.round(affectedUsersPerDay * excessErrorRate * Number(aovDollars || 0));
    const conversionDeltaPct = Number(((weightedConvRate - classic.conversionRate) * 100).toFixed(2));

    let health = 'SAFE';
    let recommendation = 'PROMOTE';
    if (weightedErrorRate > 0.12) {
      health = 'CRITICAL';
      recommendation = 'ROLLBACK';
    } else if (weightedErrorRate > 0.05 || conversionDeltaPct < -2) {
      health = 'CAUTION';
      recommendation = 'HOLD';
    }

    return {
      stage: `${pct}%`,
      pct,
      affectedUsersPerDay,
      conversionDeltaPct,
      weightedErrorPct: Number((weightedErrorRate * 100).toFixed(2)),
      weightedConvPct: Number((weightedConvRate * 100).toFixed(2)),
      projectedFailuresPer1k,
      projectedDailyLoss,
      health,
      recommendation
    };
  });

  const activeStage = stageProjections.find(s => s.pct === selectedStagePct) || stageProjections[3];

  return (
    <div>
      {/* Transparency Notice */}
      <div style={{
        padding: '0.75rem 1rem',
        backgroundColor: 'rgba(139, 92, 246, 0.12)',
        border: '1px solid rgba(139, 92, 246, 0.35)',
        borderRadius: '8px',
        marginBottom: '1.25rem',
        fontSize: '0.82rem',
        color: 'var(--text-main)'
      }}>
        <strong>Estimate & Simulation Disclosure:</strong> All financial projections and progressive rollout stages below are{' '}
        <strong>estimates calculated from observed telemetry</strong> ({totalEvents} total sessions, including {syntheticEvents} synthetic sessions).
        All rollout stages are strictly read-only simulations — no Flagsmith feature flags are modified.
      </div>

      {/* Phase 6: Business Impact Calculator */}
      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div className="card-header">
          <div>
            <h2 className="card-title">💰 Business Impact & Revenue-at-Risk Calculator</h2>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Transparent financial impact estimation using observed Express vs Classic error rates.
            </div>
          </div>
          <span className="badge-tag badge-purple">Synthetic-Aware Estimate</span>
        </div>

        <div className="grid-2" style={{ marginBottom: '1.25rem' }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="aov-input">Average Order Value (AOV in USD)</label>
            <input
              id="aov-input"
              type="number"
              min="1"
              max="5000"
              className="form-input"
              value={aovDollars}
              onChange={(e) => setAovDollars(Math.max(1, Number(e.target.value) || 0))}
            />
          </div>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="daily-sessions-input">Projected Daily Checkout Sessions</label>
            <input
              id="daily-sessions-input"
              type="number"
              min="100"
              max="1000000"
              step="500"
              className="form-input"
              value={dailySessions}
              onChange={(e) => setDailySessions(Math.max(100, Number(e.target.value) || 0))}
            />
          </div>
        </div>

        <div className="grid-4" style={{ marginBottom: '1rem' }}>
          <div className="card" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <div className="status-label">Failed Express Tx (Observed)</div>
            <div className="stat-number" style={{ color: observedFailedExpress > 0 ? 'var(--accent-red)' : 'var(--accent-green)', marginTop: '0.35rem' }}>
              {observedFailedExpress}
            </div>
            <div className="stat-sub">Out of {express.total} Express sessions</div>
          </div>

          <div className="card" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <div className="status-label">Observed Revenue at Risk</div>
            <div className="stat-number" style={{ color: 'var(--accent-amber)', marginTop: '0.35rem' }}>
              ${observedRevenueAtRisk.toLocaleString()}
            </div>
            <div className="stat-sub">{observedFailedExpress} failed × ${aovDollars} AOV</div>
          </div>

          <div className="card" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <div className="status-label">Est. Daily Loss (50% Split)</div>
            <div className="stat-number" style={{ color: 'var(--accent-red)', marginTop: '0.35rem' }}>
              ${estimatedDailyPotentialLoss.toLocaleString()}
            </div>
            <div className="stat-sub">~{projectedDailyFailedTx.toLocaleString()} excess failures/day</div>
          </div>

          <div className="card" style={{ backgroundColor: 'var(--bg-secondary)' }}>
            <div className="status-label">Est. Daily Rollback Savings</div>
            <div className="stat-number" style={{ color: 'var(--accent-green)', marginTop: '0.35rem' }}>
              ${potentialSavingsFromRollback.toLocaleString()}
            </div>
            <div className="stat-sub">By routing 100% to Classic</div>
          </div>
        </div>

        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', padding: '0.65rem 0.85rem', backgroundColor: 'var(--bg-subtle)', borderRadius: '6px' }}>
          <strong>Formulas:</strong> Excess Error Rate = max(0, {(express.errorRate * 100).toFixed(1)}% − {(classic.errorRate * 100).toFixed(1)}%) ={' '}
          <strong>{(excessErrorRate * 100).toFixed(1)}%</strong> | Daily Loss = ({dailySessions.toLocaleString()} × 50% Express) × {(excessErrorRate * 100).toFixed(1)}% × ${aovDollars}.
        </div>
      </div>

      {/* Phase 7: Progressive Rollout Simulator */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">🎚️ Progressive Rollout Risk Simulator (5% → 100%)</h2>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Click any rollout stage to inspect projected user impact and Promote / Hold / Rollback guidance.
            </div>
          </div>
          <span className="badge-tag badge-amber">Simulated Rollout — Non-Mutating</span>
        </div>

        <div className="rollout-grid" style={{ marginBottom: '1.25rem' }}>
          {stageProjections.map((s) => {
            const isSelected = s.pct === selectedStagePct;
            return (
              <button
                key={s.stage}
                type="button"
                onClick={() => setSelectedStagePct(s.pct)}
                className="rollout-card"
                style={{
                  textAlign: 'left',
                  cursor: 'pointer',
                  borderColor: isSelected ? 'var(--accent-blue)' : 'var(--border-color)',
                  boxShadow: isSelected ? '0 0 0 2px rgba(59, 130, 246, 0.25)' : 'none'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                  <strong style={{ fontSize: '1.05rem', color: 'var(--text-main)' }}>{s.stage} Express</strong>
                  <span className={`badge-tag ${
                    s.health === 'CRITICAL' ? 'badge-red' : (s.health === 'CAUTION' ? 'badge-amber' : 'badge-green')
                  }`}>
                    {s.recommendation}
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Affected Users/Day: <strong style={{ color: 'var(--text-main)' }}>{s.affectedUsersPerDay.toLocaleString()}</strong>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Weighted Error: <strong style={{ color: 'var(--text-main)' }}>{s.weightedErrorPct}%</strong>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Est. Daily Loss: <strong style={{ color: s.projectedDailyLoss > 0 ? 'var(--accent-red)' : 'var(--accent-green)' }}>${s.projectedDailyLoss.toLocaleString()}</strong>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Stage Inspector */}
        <div style={{
          padding: '0.9rem 1.1rem',
          backgroundColor: 'var(--bg-subtle)',
          border: '1px solid var(--border-color)',
          borderRadius: '8px',
          marginBottom: '1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
          fontSize: '0.84rem'
        }}>
          <div>
            <strong>Selected Stage: {activeStage.stage} Express</strong> —{' '}
            {activeStage.affectedUsersPerDay.toLocaleString()} users/day •{' '}
            Conversion Impact: <strong>{activeStage.conversionDeltaPct >= 0 ? '+' : ''}{activeStage.conversionDeltaPct}%</strong> •{' '}
            Failures/1k: <strong>{activeStage.projectedFailuresPer1k}</strong>
          </div>
          <span className={`badge-tag ${
            activeStage.recommendation === 'ROLLBACK' ? 'badge-red' : (activeStage.recommendation === 'HOLD' ? 'badge-amber' : 'badge-green')
          }`}>
            Stage Guidance: {activeStage.recommendation} ({activeStage.health})
          </span>
        </div>

        <div style={{ height: 240, width: '100%' }}>
          <ResponsiveContainer>
            <BarChart data={stageProjections} margin={{ top: 12, right: 24, left: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
              <XAxis dataKey="stage" stroke="var(--chart-axis)" />
              <YAxis stroke="var(--chart-axis)" unit="%" width={52} />
              <Tooltip contentStyle={{ backgroundColor: 'var(--tooltip-bg)', borderColor: 'var(--tooltip-border)', color: 'var(--tooltip-text)' }} />
              <Legend />
              <Bar dataKey="weightedConvPct" name="Projected Conversion %" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="weightedErrorPct" name="Projected Error %" fill="#f59e0b" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
