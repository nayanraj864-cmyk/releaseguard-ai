import React, { useState, useEffect, useCallback } from 'react';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, ErrorBar
} from 'recharts';
import { apiRequest } from '../api';

function InfoTooltip({ label, text }) {
  return (
    <span className="info-tooltip-wrap">
      <button
        type="button"
        className="info-tooltip-btn"
        aria-label={label}
      >
        ?
      </button>
      <span className="info-tooltip-pop" role="tooltip">
        {text}
      </span>
    </span>
  );
}

function CustomRateTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div style={{
      backgroundColor: 'var(--tooltip-bg)',
      border: '1px solid var(--tooltip-border)',
      borderRadius: '6px',
      padding: '0.65rem 0.85rem',
      fontSize: '0.8rem',
      color: 'var(--tooltip-text)',
      boxShadow: 'var(--shadow-lg)'
    }}>
      <div style={{ fontWeight: 700, marginBottom: '0.35rem', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.25rem' }}>
        {label}
      </div>
      {payload.map((entry) => {
        const ciKey = `${entry.dataKey}Bounds`;
        const bounds = entry.payload?.[ciKey];
        const countKey = `${entry.dataKey}Count`;
        const countLabel = entry.payload?.[countKey];
        return (
          <div key={entry.dataKey} style={{ marginBottom: '0.25rem', color: entry.color }}>
            <strong>{entry.name}:</strong> {entry.value}%
            {bounds && (
              <span style={{ color: '#94a3b8', marginLeft: '0.35rem' }}>
                (95% CI: [{bounds[0]}% – {bounds[1]}%])
              </span>
            )}
            {countLabel && (
              <span style={{ color: '#64748b', marginLeft: '0.35rem' }}>
                [{countLabel}]
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function CustomLatencyTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div style={{
      backgroundColor: 'var(--tooltip-bg)',
      border: '1px solid var(--tooltip-border)',
      borderRadius: '6px',
      padding: '0.65rem 0.85rem',
      fontSize: '0.8rem',
      color: 'var(--tooltip-text)',
      boxShadow: 'var(--shadow-lg)'
    }}>
      <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>{label}</div>
      {payload.map((entry) => (
        <div key={entry.dataKey} style={{ color: entry.color, marginBottom: '0.2rem' }}>
          <strong>{entry.name}:</strong> {entry.value} ms
        </div>
      ))}
    </div>
  );
}

function formatLatencyDelta(classic, express) {
  if (!classic || !express || classic.total === 0 || express.total === 0) {
    return { text: 'Insufficient data in both variants to compute latency delta', color: 'var(--text-muted)' };
  }
  const diff = express.avgLatencyMs - classic.avgLatencyMs;
  if (diff > 0) {
    const pct = classic.avgLatencyMs > 0 ? ((diff / classic.avgLatencyMs) * 100).toFixed(2) : '0.00';
    return {
      text: `Express is ${diff}ms slower (${pct}%) than Classic baseline`,
      color: 'var(--accent-red)'
    };
  }
  if (diff < 0) {
    const absDiff = Math.abs(diff);
    const pct = classic.avgLatencyMs > 0 ? ((absDiff / classic.avgLatencyMs) * 100).toFixed(2) : '0.00';
    return {
      text: `Express is ${absDiff}ms faster (${pct}%) than Classic baseline`,
      color: 'var(--accent-green)'
    };
  }
  return {
    text: `Express and Classic have identical average latency (${classic.avgLatencyMs}ms)`,
    color: 'var(--text-muted)'
  };
}

function renderSourceBadge(trafficSource, isSynthetic) {
  const src = trafficSource || (isSynthetic ? 'synthetic' : 'organic');
  if (src === 'synthetic') {
    return <span className="badge-tag badge-purple">Synthetic (Sim)</span>;
  }
  if (src === 'sandbox') {
    return <span className="badge-tag badge-cyan">Manual Test (Sandbox)</span>;
  }
  return <span className="badge-tag badge-green">Organic (Production)</span>;
}

export default function AnalyticsDashboard({
  summaryData,
  dataSourceFilter = 'all',
  onDataSourceChange,
  onRefresh
}) {
  const [evaluatingAi, setEvaluatingAi] = useState(false);
  const [currentRec, setCurrentRec] = useState(null);
  const [aiError, setAiError] = useState(null);
  const [approvalActionLoading, setApprovalActionLoading] = useState(false);

  // Paginated & filtered telemetry state
  const [eventsData, setEventsData] = useState({
    events: [],
    totalFiltered: 0,
    page: 1,
    pageSize: 10,
    totalPages: 1
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [variantFilter, setVariantFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [tableSourceFilter, setTableSourceFilter] = useState('all');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [eventsLoading, setEventsLoading] = useState(false);

  // Audit history state
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);

  // Authenticated Reset Modal state
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetActor, setResetActor] = useState('human:lead_sre');
  const [resetPasscode, setResetPasscode] = useState('');
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetError, setResetError] = useState(null);
  const [resetLoading, setResetLoading] = useState(false);

  // Authenticated Rollback Approval Modal state
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [approvalActor, setApprovalActor] = useState('human:lead_sre');
  const [approvalPasscode, setApprovalPasscode] = useState('');
  const [approvalError, setApprovalError] = useState(null);

  const fetchEventsTable = useCallback(async () => {
    setEventsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(currentPage),
        pageSize: String(pageSize),
        search: searchQuery,
        variant: variantFilter,
        status: statusFilter,
        dataSource: tableSourceFilter
      });
      if (startDateFilter) params.set('startDate', new Date(startDateFilter).toISOString());
      if (endDateFilter) params.set('endDate', new Date(endDateFilter + 'T23:59:59.999Z').toISOString());
      const res = await apiRequest(`/analytics/events?${params.toString()}`);
      if (res && res.success) {
        setEventsData(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch paginated events:', err);
    } finally {
      setEventsLoading(false);
    }
  }, [currentPage, pageSize, searchQuery, variantFilter, statusFilter, tableSourceFilter, startDateFilter, endDateFilter]);

  const fetchAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    try {
      const res = await apiRequest('/analytics/audit-logs');
      if (res && res.success) {
        setAuditLogs(res.data || []);
      }
    } catch (err) {
      console.error('Failed to fetch audit logs:', err);
    } finally {
      setAuditLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEventsTable();
  }, [fetchEventsTable, summaryData]);

  useEffect(() => {
    fetchAuditLogs();
  }, [fetchAuditLogs, summaryData]);

  if (!summaryData) {
    return (
      <div>
        <div className="grid-4">
          <div className="card skeleton" style={{ height: 120 }} />
          <div className="card skeleton" style={{ height: 120 }} />
          <div className="card skeleton" style={{ height: 120 }} />
          <div className="card skeleton" style={{ height: 120 }} />
        </div>
        <div className="grid-2">
          <div className="card skeleton" style={{ height: 280 }} />
          <div className="card skeleton" style={{ height: 280 }} />
        </div>
      </div>
    );
  }

  const {
    classic,
    express,
    totalEvents,
    syntheticEvents,
    organicEvents,
    sandboxEvents = 0,
    counts = {},
    statistics
  } = summaryData.summary;

  const toPct = (val) => Number(((val || 0) * 100).toFixed(1));
  const classicConvPct = toPct(classic.conversionRate);
  const expressConvPct = toPct(express.conversionRate);
  const classicConvLower = toPct(classic.conversionCI?.lower);
  const classicConvUpper = toPct(classic.conversionCI?.upper);
  const expressConvLower = toPct(express.conversionCI?.lower);
  const expressConvUpper = toPct(express.conversionCI?.upper);

  const classicErrPct = toPct(classic.errorRate);
  const expressErrPct = toPct(express.errorRate);
  const classicErrLower = toPct(classic.errorCI?.lower);
  const classicErrUpper = toPct(classic.errorCI?.upper);
  const expressErrLower = toPct(express.errorCI?.lower);
  const expressErrUpper = toPct(express.errorCI?.upper);

  // Chart data with Wilson 95% CI ErrorBar arrays [minus, plus]
  const conversionComparisonData = [
    {
      name: 'Conversion Rate',
      Classic: classicConvPct,
      Express: expressConvPct,
      ClassicCI: [
        Math.max(0, Number((classicConvPct - classicConvLower).toFixed(1))),
        Math.max(0, Number((classicConvUpper - classicConvPct).toFixed(1)))
      ],
      ExpressCI: [
        Math.max(0, Number((expressConvPct - expressConvLower).toFixed(1))),
        Math.max(0, Number((expressConvUpper - expressConvPct).toFixed(1)))
      ],
      ClassicBounds: [classicConvLower, classicConvUpper],
      ExpressBounds: [expressConvLower, expressConvUpper],
      ClassicCount: `${classic.completed}/${classic.total}`,
      ExpressCount: `${express.completed}/${express.total}`
    },
    {
      name: 'Error Rate',
      Classic: classicErrPct,
      Express: expressErrPct,
      ClassicCI: [
        Math.max(0, Number((classicErrPct - classicErrLower).toFixed(1))),
        Math.max(0, Number((classicErrUpper - classicErrPct).toFixed(1)))
      ],
      ExpressCI: [
        Math.max(0, Number((expressErrPct - expressErrLower).toFixed(1))),
        Math.max(0, Number((expressErrUpper - expressErrPct).toFixed(1)))
      ],
      ClassicBounds: [classicErrLower, classicErrUpper],
      ExpressBounds: [expressErrLower, expressErrUpper],
      ClassicCount: `${classic.failed}/${classic.total}`,
      ExpressCount: `${express.failed}/${express.total}`
    }
  ];

  const latencyComparisonData = [
    {
      name: 'Avg Checkout Latency',
      Classic: classic.avgLatencyMs,
      Express: express.avgLatencyMs
    }
  ];

  const latencyDelta = formatLatencyDelta(classic, express);

  const handleEvaluateAi = async () => {
    setEvaluatingAi(true);
    setAiError(null);
    try {
      const data = await apiRequest('/governance/evaluate', {
        method: 'POST',
        body: { dataSource: dataSourceFilter },
        timeoutMs: 45000
      });
      if (data.success) {
        setCurrentRec(data.data);
      }
    } catch (err) {
      console.error('Failed to trigger AI evaluation:', err);
      setAiError(err.message);
    } finally {
      setEvaluatingAi(false);
    }
  };

  const handleHumanDecision = async (decision, passcode = null, actorName = 'human:lead_sre') => {
    if (!currentRec) return;
    setApprovalActionLoading(true);
    setApprovalError(null);
    try {
      const data = await apiRequest('/governance/approve', {
        method: 'POST',
        body: {
          recommendationId: currentRec.id,
          decision,
          approvedBy: actorName,
          authPasscode: passcode
        },
        timeoutMs: 20000
      });
      if (data.success) {
        setCurrentRec(prev => ({ ...prev, approval_status: decision, approved_by: actorName }));
        setShowApprovalModal(false);
        setApprovalPasscode('');
        if (onRefresh) await onRefresh();
        await fetchAuditLogs();
      }
    } catch (err) {
      console.error('Approval failed:', err);
      if (decision === 'APPROVED') {
        setApprovalError(err.message);
      } else {
        setAiError(err.message);
      }
    } finally {
      setApprovalActionLoading(false);
    }
  };

  const handleAuthenticatedReset = async (e) => {
    e.preventDefault();
    setResetLoading(true);
    setResetError(null);
    try {
      const res = await apiRequest('/analytics/reset', {
        method: 'POST',
        body: {
          actor: resetActor,
          authPasscode: resetPasscode,
          confirmText: resetConfirmText
        }
      });
      if (res.success) {
        setShowResetModal(false);
        setResetPasscode('');
        setResetConfirmText('');
        setCurrentPage(1);
        if (onRefresh) await onRefresh();
        await fetchEventsTable();
        await fetchAuditLogs();
      }
    } catch (err) {
      setResetError(err.message);
    } finally {
      setResetLoading(false);
    }
  };

  const handleRefreshAll = async () => {
    if (onRefresh) await onRefresh();
    await fetchEventsTable();
    await fetchAuditLogs();
  };

  const startItem = eventsData.totalFiltered === 0 ? 0 : (eventsData.page - 1) * eventsData.pageSize + 1;
  const endItem = Math.min(eventsData.page * eventsData.pageSize, eventsData.totalFiltered);

  return (
    <div>
      {/* Analytics Data Source Scope Filter */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '0.75rem',
        marginBottom: '1.25rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>
            Analytics Scope:
          </span>
          <div className="segmented-bar" role="group" aria-label="Analytics data source filter">
            <button
              type="button"
              className={`segmented-btn ${dataSourceFilter === 'all' ? 'active' : ''}`}
              onClick={() => onDataSourceChange && onDataSourceChange('all')}
            >
              All Sessions ({counts.all ?? totalEvents})
            </button>
            <button
              type="button"
              className={`segmented-btn ${dataSourceFilter === 'organic' ? 'active' : ''}`}
              onClick={() => onDataSourceChange && onDataSourceChange('organic')}
            >
              Organic Sessions ({counts.organic ?? organicEvents})
            </button>
            <button
              type="button"
              className={`segmented-btn ${dataSourceFilter === 'synthetic' ? 'active' : ''}`}
              onClick={() => onDataSourceChange && onDataSourceChange('synthetic')}
            >
              Synthetic Sessions ({counts.synthetic ?? syntheticEvents})
            </button>
          </div>
          {sandboxEvents > 0 && (
            <span className="badge-tag badge-cyan">
              Manual Sandbox Tests: {sandboxEvents} (excluded from Organic)
            </span>
          )}
        </div>

        <button
          type="button"
          className="btn btn-outline"
          style={{ fontSize: '0.78rem', padding: '0.4rem 0.8rem' }}
          onClick={handleRefreshAll}
        >
          🔄 Refresh Telemetry
        </button>
      </div>

      {/* Experiment Health Score & Sample Size / Insufficient-Data Banner */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '0.75rem',
        padding: '0.75rem 1rem',
        marginBottom: '1.25rem',
        borderRadius: '8px',
        backgroundColor: statistics?.hasSufficientData ? 'rgba(16, 185, 129, 0.08)' : 'rgba(245, 158, 11, 0.1)',
        border: `1px solid ${statistics?.hasSufficientData ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.35)'}`,
        fontSize: '0.82rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <span className={`badge-tag ${
            statistics?.healthScore?.grade === 'CRITICAL' ? 'badge-red' :
            (statistics?.healthScore?.grade === 'DEGRADED' ? 'badge-amber' : 'badge-green')
          }`}>
            Health Score: {statistics?.healthScore?.score ?? 100}/100 ({statistics?.healthScore?.grade || 'HEALTHY'})
          </span>
          <span className="badge-tag badge-blue">
            Absolute Uplift: {(statistics?.zTest?.absoluteUpliftPct ?? 0) >= 0 ? '+' : ''}{statistics?.zTest?.absoluteUpliftPct ?? 0}%
            {' '}({(statistics?.zTest?.relativeUpliftPct ?? 0) >= 0 ? '+' : ''}{statistics?.zTest?.relativeUpliftPct ?? 0}% rel)
          </span>
          <span style={{ color: 'var(--text-muted)' }}>
            Sample Size: Classic <strong>{classic.total}</strong> / Express <strong>{express.total}</strong> (min {statistics?.minimumSampleSizePerVariant || 30}/variant recommended)
          </span>
        </div>
        {!statistics?.hasSufficientData && (
          <span style={{ color: 'var(--accent-amber)', fontWeight: 600 }}>
            ⚠️ Insufficient Sample Size Warning: Collect ≥30 sessions per variant for high-power inference.
          </span>
        )}
      </div>

      {/* Top Statistical Telemetry Stat Cards */}
      <div className="grid-4">
        <div className="card">
          <div className="card-header">
            <span className="card-title">Scoped Sessions</span>
            <span className="badge-tag badge-blue" style={{ textTransform: 'capitalize' }}>
              {dataSourceFilter}
            </span>
          </div>
          <div className="stat-box">
            <div className="stat-number">{totalEvents}</div>
            <div className="stat-sub">
              {organicEvents} organic • {sandboxEvents} sandbox • {syntheticEvents} synthetic
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <span className="card-title">
              Classic (Control)
              <InfoTooltip
                label="Classic 95% Wilson CI explanation"
                text="Wilson Score 95% Confidence Interval gives reliable upper and lower bounds for conversion rate, even on small sample sizes."
              />
            </span>
            <span className="badge-tag badge-blue">Baseline</span>
          </div>
          <div className="stat-box">
            <div className="stat-number" style={{ color: 'var(--accent-blue)' }}>
              {classicConvPct.toFixed(1)}%
            </div>
            <div className="stat-sub">
              95% CI: [{classicConvLower.toFixed(1)}%, {classicConvUpper.toFixed(1)}%] • {classic.completed}/{classic.total}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <span className="card-title">Express (Treatment)</span>
            <span className={`badge-tag ${express.errorRate > 0.1 ? 'badge-red' : 'badge-amber'}`}>
              {express.errorRate > 0.1 ? '⚠️ Anomaly Detected' : '50% Allocation'}
            </span>
          </div>
          <div className="stat-box">
            <div className="stat-number" style={{ color: express.errorRate > 0.1 ? 'var(--accent-red)' : 'var(--accent-amber)' }}>
              {expressConvPct.toFixed(1)}%
            </div>
            <div className="stat-sub">
              Error Rate:{' '}
              <strong style={{ color: express.errorRate > 0.1 ? 'var(--accent-red)' : 'var(--accent-green)' }}>
                {expressErrPct.toFixed(1)}%
              </strong>{' '}
              (95% CI: [{expressErrLower.toFixed(1)}%, {expressErrUpper.toFixed(1)}%])
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <span className="card-title">Statistical Rigor</span>
            <span className={`badge-tag ${statistics?.srmTest?.srmDetected ? 'badge-red' : 'badge-green'}`}>
              {statistics?.srmTest?.srmDetected ? 'SRM Alert' : 'SRM Clean'}
            </span>
          </div>
          <div className="stat-box" style={{ gap: '0.45rem' }}>
            <div style={{ fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--text-muted)' }}>
                Conversion Z-Test
                <InfoTooltip
                  label="Conversion Z-Test p-value explanation"
                  text="Two-proportion Z-test compares Classic vs Express conversion rates. p < 0.05 indicates a statistically significant difference."
                />
              </span>
              <strong style={{ color: statistics?.zTest?.isSignificant ? 'var(--accent-green)' : 'var(--text-main)' }}>
                p = {statistics?.zTest?.pValue ?? '1.0000'}
              </strong>
            </div>

            <div style={{ fontSize: '0.82rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: 'var(--text-muted)' }}>
                SRM Chi-Square
                <InfoTooltip
                  label="Sample Ratio Mismatch p-value explanation"
                  text="Chi-Square test checks whether observed traffic matches the expected 50/50 Flagsmith split. p < 0.001 signals a bucketing or telemetry bug."
                />
              </span>
              <strong style={{ color: statistics?.srmTest?.srmDetected ? 'var(--accent-red)' : 'var(--accent-green)' }}>
                p = {statistics?.srmTest?.pValue ?? '1.0000'}
              </strong>
            </div>

            <div className="stat-sub" style={{ fontSize: '0.72rem' }}>
              {statistics?.zTest?.isSignificant ? 'Significant conversion delta (α=0.05)' : 'Conversion delta not yet significant (α=0.05)'}
            </div>
          </div>
        </div>
      </div>

      {/* Visual Analytics Charts */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              📊 Conversion & Error Rates (95% Wilson CI)
              <InfoTooltip
                label="Error bars explanation"
                text="Vertical error bars represent the 95% Wilson Score Confidence Interval around each observed rate."
              />
            </h3>
            <span className="badge-tag badge-blue">With Error Bars</span>
          </div>
          <div style={{ height: 270, width: '100%' }}>
            <ResponsiveContainer>
              <BarChart data={conversionComparisonData} margin={{ top: 16, right: 24, left: 8, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="name" stroke="var(--chart-axis)" />
                <YAxis stroke="var(--chart-axis)" unit="%" width={52} domain={[0, 100]} />
                <Tooltip content={<CustomRateTooltip />} />
                <Legend />
                <Bar dataKey="Classic" fill="#3b82f6" radius={[4, 4, 0, 0]}>
                  <ErrorBar dataKey="ClassicCI" width={5} strokeWidth={2} stroke="#93c5fd" direction="y" />
                </Bar>
                <Bar dataKey="Express" fill="#f59e0b" radius={[4, 4, 0, 0]}>
                  <ErrorBar dataKey="ExpressCI" width={5} strokeWidth={2} stroke="#fcd34d" direction="y" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem', textAlign: 'center' }}>
            Classic 95% CI: [{classicConvLower.toFixed(1)}% – {classicConvUpper.toFixed(1)}%] | Express 95% CI: [{expressConvLower.toFixed(1)}% – {expressConvUpper.toFixed(1)}%]
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              ⏱️ Latency & Checkout Velocity (ms)
              <InfoTooltip
                label="Latency speed delta explanation"
                text="Compares mean checkout processing latency in milliseconds between Classic (Blue) and Express (Amber)."
              />
            </h3>
            <span className={`badge-tag ${express.avgLatencyMs > classic.avgLatencyMs ? 'badge-red' : 'badge-green'}`}>
              Speed Delta
            </span>
          </div>
          <div style={{ height: 270, width: '100%' }}>
            <ResponsiveContainer>
              <BarChart data={latencyComparisonData} margin={{ top: 16, right: 24, left: 16, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="name" stroke="var(--chart-axis)" />
                <YAxis stroke="var(--chart-axis)" unit="ms" width={68} />
                <Tooltip content={<CustomLatencyTooltip />} />
                <Legend />
                <Bar dataKey="Classic" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Express" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div style={{ fontSize: '0.8rem', fontWeight: 600, color: latencyDelta.color, marginTop: '0.5rem', textAlign: 'center' }}>
            {latencyDelta.text}
          </div>
        </div>
      </div>

      {/* Historical Trends & Experiment Duration + Methodology */}
      <div className="grid-2" style={{ marginBottom: '1.5rem' }}>
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">📈 Historical Conversion & Error Trends</h3>
            <span className="badge-tag badge-blue">
              Duration: {summaryData.summary.experimentDuration?.durationLabel || 'N/A'}
            </span>
          </div>
          {summaryData.summary.historicalTrends && summaryData.summary.historicalTrends.length > 0 ? (
            <div style={{ height: 220, width: '100%' }}>
              <ResponsiveContainer>
                <LineChart data={summaryData.summary.historicalTrends} margin={{ top: 10, right: 20, left: 6, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                  <XAxis dataKey="timeBucket" stroke="var(--chart-axis)" />
                  <YAxis stroke="var(--chart-axis)" unit="%" width={48} domain={[0, 100]} />
                  <Tooltip contentStyle={{ backgroundColor: 'var(--tooltip-bg)', borderColor: 'var(--tooltip-border)', color: 'var(--tooltip-text)' }} />
                  <Legend />
                  <Line type="monotone" dataKey="classicConvPct" name="Classic Conv %" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="expressConvPct" name="Express Conv %" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="expressErrPct" name="Express Error %" stroke="#ef4444" strokeWidth={2} strokeDasharray="4 4" dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
              No historical trend buckets available for the current filter scope.
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">📐 Statistical Methodology & Health Score Formula</h3>
            <span className="badge-tag badge-purple">Audit Reference</span>
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.55, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div>
              <strong>• 95% Wilson Score CI:</strong> Asymmetric binomial interval stable on small samples and extreme rates.
            </div>
            <div>
              <strong>• Two-Proportion Z-Test (α = 0.05):</strong> Tests H₀: p_express = p_classic. Minimum 30 sessions/variant is a power heuristic and does not guarantee significance.
            </div>
            <div>
              <strong>• Sample Ratio Mismatch (α = 0.001):</strong> Chi-Square test validating Flagsmith 50/50 bucketing integrity.
            </div>
            <div>
              <strong>• Health Score (0–100):</strong> Starts at 100; deducts −45 if Express error &gt; 15% (−20 if &gt; 5%), −25 if SRM detected, −15 if latency regression &gt; 150ms, −15 if conversion drop &gt; 10%. Grades: ≥80 Healthy, 55–79 Degraded, &lt;55 Critical.
            </div>
          </div>
        </div>
      </div>

      {/* AI Release Advisor & Human-in-the-Loop Governance Box */}
      <div className="card" style={{ marginBottom: '1.75rem', border: '1px solid var(--accent-purple)' }}>
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <h3 className="card-title">🤖 Track 2: ReleaseGuard AI Safety Officer</h3>
            <span className="badge-tag badge-purple">Human-in-the-Loop Governance</span>
          </div>
          <button
            type="button"
            className="btn btn-purple"
            onClick={handleEvaluateAi}
            disabled={evaluatingAi}
          >
            {evaluatingAi ? <><span className="spinner"></span> Analyzing with Gemini...</> : 'Analyze Metrics with Gemini AI'}
          </button>
        </div>

        {aiError && (
          <p style={{ color: 'var(--accent-red)', fontSize: '0.85rem', marginBottom: '0.75rem' }}>
            ❌ {aiError}
          </p>
        )}

        {currentRec ? (
          <div style={{ backgroundColor: 'rgba(0,0,0,0.3)', padding: '1.25rem', borderRadius: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <span style={{ fontSize: '1.05rem', fontWeight: 700, color: currentRec.risk_level === 'CRITICAL' ? 'var(--accent-red)' : 'var(--accent-green)' }}>
                {currentRec.recommendation_type.replace(/_/g, ' ')}
              </span>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className={`badge-tag ${currentRec.source_type === 'STATISTICAL_FALLBACK' ? 'badge-amber' : 'badge-cyan'}`}>
                  {currentRec.source_label || 'Google Gemini — Live AI'}
                </span>
                <span className="badge-tag badge-blue" style={{ textTransform: 'capitalize' }}>
                  Scope: {currentRec.evaluated_scope || dataSourceFilter}
                </span>
                {currentRec.model_name && (
                  <span className="badge-tag badge-purple">{currentRec.model_name}</span>
                )}
                <span className={`badge-tag ${currentRec.risk_level === 'CRITICAL' ? 'badge-red' : 'badge-green'}`}>
                  Risk: {currentRec.risk_level} (AI Heuristic: {(currentRec.confidence_score * 100).toFixed(0)}%)
                </span>
              </div>
            </div>

            <p style={{ marginBottom: '0.65rem', fontSize: '0.9rem' }}>{currentRec.summary}</p>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.825rem', marginBottom: '1.25rem' }}>
              <strong>Technical Reasoning:</strong> {currentRec.detailed_reasoning}
            </p>

            {/* Human Gate */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              paddingTop: '1rem',
              borderTop: '1px solid var(--border-color)'
            }}>
              <span style={{ fontSize: '0.825rem', color: 'var(--text-muted)' }}>
                <strong>Governance Status:</strong> {currentRec.approval_status}{' '}
                {currentRec.approved_by && `(Authorized by ${currentRec.approved_by})`}
              </span>

              {currentRec.approval_status === 'PENDING' ? (
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => {
                      setApprovalError(null);
                      setShowApprovalModal(true);
                    }}
                    disabled={approvalActionLoading}
                  >
                    🛡️ Authenticate & Execute Flagsmith Rollback
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => handleHumanDecision('REJECTED')}
                    disabled={approvalActionLoading}
                  >
                    Dismiss Recommendation
                  </button>
                </div>
              ) : (
                <span className={`badge-tag ${currentRec.approval_status === 'APPROVED' ? 'badge-green' : 'badge-amber'}`}>
                  Decision Recorded: {currentRec.approval_status}
                </span>
              )}
            </div>
          </div>
        ) : (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
            Click <strong>"Analyze Metrics with Gemini AI"</strong> to have the AI agent evaluate variance and issue a decision.
            The AI is strictly gated by human approval before any flag update is executed.
          </p>
        )}
      </div>

      {/* Dedicated Rollback & Governance Audit History Panel */}
      <div className="card" style={{ marginBottom: '1.75rem' }}>
        <div className="card-header">
          <div>
            <h3 className="card-title">🛡️ Immutable Rollback & Governance Audit History</h3>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Append-only compliance ledger of human approvals, Flagsmith rollbacks, and administrative actions. Preserved across telemetry resets.
            </div>
          </div>
          <span className="badge-tag badge-green">{auditLogs.length} Audit Records</span>
        </div>

        <div className="table-responsive">
          <table className="custom-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Action</th>
                <th>Actor</th>
                <th>State Transition</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLoading && auditLogs.length === 0 ? (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem' }}>
                    Loading governance audit history...
                  </td>
                </tr>
              ) : auditLogs.length > 0 ? (
                auditLogs.slice(0, 15).map((log) => (
                  <tr key={log.id}>
                    <td>{new Date(log.created_at).toLocaleString()}</td>
                    <td>
                      <span className={`badge-tag ${
                        log.action?.includes('APPROVED') ? 'badge-red' :
                        log.action?.includes('REJECTED') ? 'badge-amber' : 'badge-blue'
                      }`}>
                        {log.action}
                      </span>
                    </td>
                    <td><code>{log.actor}</code></td>
                    <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {log.previous_state || log.new_state ? (
                        <>
                          {log.previous_state?.status || log.previous_state?.telemetry || 'initial'} →{' '}
                          <strong style={{ color: 'var(--text-main)' }}>
                            {log.new_state?.status || log.new_state?.telemetry || 'recorded'}
                          </strong>
                        </>
                      ) : (
                        <span>Not recorded (legacy test entry)</span>
                      )}
                    </td>
                    <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)', maxWidth: '340px' }}>
                      {log.details?.flagsmithRollback?.message ||
                        log.details?.message ||
                        log.details?.rationale ||
                        (log.details?.recommendationId ? `Recommendation ID: ${log.details.recommendationId}` : 'Recorded')}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem' }}>
                    No governance or rollback audit records yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Paginated & Filterable Immutable Event Log */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">📜 Immutable Checkout Telemetry Events</h3>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Searchable, filterable event log distinguishing production, sandbox test, and synthetic traffic.
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline"
              style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem' }}
              onClick={() => {
                const params = new URLSearchParams({
                  search: searchQuery,
                  variant: variantFilter,
                  status: statusFilter,
                  dataSource: tableSourceFilter
                });
                if (startDateFilter) params.set('startDate', new Date(startDateFilter).toISOString());
                if (endDateFilter) params.set('endDate', new Date(endDateFilter + 'T23:59:59.999Z').toISOString());
                window.open(`/api/v1/analytics/export-csv?${params.toString()}`, '_blank', 'noopener,noreferrer');
              }}
            >
              📥 Export CSV
            </button>
            <button
              type="button"
              className="btn btn-outline"
              style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem' }}
              onClick={handleRefreshAll}
            >
              🔄 Refresh
            </button>
            <button
              type="button"
              className="btn btn-outline"
              style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem', borderColor: 'var(--accent-red)', color: 'var(--accent-red)' }}
              onClick={() => {
                setResetError(null);
                setShowResetModal(true);
              }}
            >
              🔒 Reset Data
            </button>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="filter-toolbar">
          <input
            type="text"
            className="form-input"
            placeholder="Search by user identity..."
            aria-label="Search by user identity"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            style={{ flex: '1 1 200px' }}
          />

          <select
            className="form-select"
            aria-label="Filter by variant"
            value={variantFilter}
            onChange={(e) => {
              setVariantFilter(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="all">All Variants</option>
            <option value="classic">Classic</option>
            <option value="express">Express</option>
          </select>

          <select
            className="form-select"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
            <option value="abandoned">Abandoned</option>
          </select>

          <select
            className="form-select"
            aria-label="Filter by data source"
            value={tableSourceFilter}
            onChange={(e) => {
              setTableSourceFilter(e.target.value);
              setCurrentPage(1);
            }}
          >
            <option value="all">All Sources</option>
            <option value="organic">Organic (Production)</option>
            <option value="sandbox">Manual Test (Sandbox)</option>
            <option value="synthetic">Synthetic (Sim)</option>
          </select>

          <select
            className="form-select"
            aria-label="Rows per page"
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
          >
            <option value={10}>10 rows / page</option>
            <option value={20}>20 rows / page</option>
            <option value={50}>50 rows / page</option>
          </select>

          <input
            type="date"
            className="form-input"
            aria-label="Filter start date"
            value={startDateFilter}
            onChange={(e) => {
              setStartDateFilter(e.target.value);
              setCurrentPage(1);
            }}
            style={{ width: 'auto' }}
          />
          <input
            type="date"
            className="form-input"
            aria-label="Filter end date"
            value={endDateFilter}
            onChange={(e) => {
              setEndDateFilter(e.target.value);
              setCurrentPage(1);
            }}
            style={{ width: 'auto' }}
          />
        </div>

        <div className="table-responsive">
          <table className="custom-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Identity (Flagsmith)</th>
                <th>Assigned Variant</th>
                <th>Status</th>
                <th>Latency</th>
                <th>Cart Total</th>
                <th>Data Source</th>
              </tr>
            </thead>
            <tbody>
              {eventsLoading && eventsData.events.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                    Loading telemetry events...
                  </td>
                </tr>
              ) : eventsData.events.length > 0 ? (
                eventsData.events.map(evt => (
                  <tr key={evt.id}>
                    <td>{new Date(evt.created_at).toLocaleTimeString()}</td>
                    <td><code>{evt.user_identity}</code></td>
                    <td>
                      <span className={`badge-tag ${evt.assigned_variant === 'express' ? 'badge-amber' : 'badge-blue'}`}>
                        {evt.assigned_variant}
                      </span>
                    </td>
                    <td>
                      <span className={`badge-tag ${evt.status === 'completed' ? 'badge-green' : (evt.status === 'failed' ? 'badge-red' : 'badge-amber')}`}>
                        {evt.status}
                      </span>
                    </td>
                    <td>{evt.latency_ms} ms</td>
                    <td>${(evt.cart_total_cents / 100).toFixed(2)}</td>
                    <td>{renderSourceBadge(evt.traffic_source, evt.is_synthetic)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                    No telemetry events match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="pagination-bar">
          <div>
            Showing <strong>{startItem}</strong>–<strong>{endItem}</strong> of <strong>{eventsData.totalFiltered}</strong> matching events
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button
              type="button"
              className="btn btn-outline"
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.7rem' }}
              disabled={eventsData.page <= 1}
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            >
              ← Previous
            </button>
            <span>
              Page <strong>{eventsData.page}</strong> of <strong>{eventsData.totalPages}</strong>
            </span>
            <button
              type="button"
              className="btn btn-outline"
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.7rem' }}
              disabled={eventsData.page >= eventsData.totalPages}
              onClick={() => setCurrentPage(p => Math.min(eventsData.totalPages, p + 1))}
            >
              Next →
            </button>
          </div>
        </div>
      </div>

      {/* Authenticated Rollback Approval Modal */}
      {showApprovalModal && currentRec && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="approval-modal-title">
          <div className="modal-dialog">
            <h3 id="approval-modal-title" style={{ marginBottom: '0.5rem', color: 'var(--accent-red)' }}>
              🛡️ Authorize Flagsmith Rollback
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1rem', lineHeight: 1.4 }}>
              Enter your operator credentials to approve <code>{currentRec.id}</code> and disable{' '}
              <code>new_checkout</code> in Flagsmith <strong>Development</strong>.
            </p>

            <form onSubmit={(e) => {
              e.preventDefault();
              handleHumanDecision('APPROVED', approvalPasscode, approvalActor);
            }}>
              <div className="form-group">
                <label className="form-label" htmlFor="approval-actor">Operator Identity</label>
                <input
                  id="approval-actor"
                  type="text"
                  className="form-input"
                  value={approvalActor}
                  onChange={(e) => setApprovalActor(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="approval-passcode">Authorization Passcode</label>
                <input
                  id="approval-passcode"
                  type="password"
                  className="form-input"
                  placeholder="Enter operator passcode"
                  value={approvalPasscode}
                  onChange={(e) => setApprovalPasscode(e.target.value)}
                  required
                />
              </div>

              {approvalError && (
                <p style={{ color: 'var(--accent-red)', fontSize: '0.8rem', marginBottom: '0.85rem' }}>
                  ❌ {approvalError}
                </p>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowApprovalModal(false)}
                  disabled={approvalActionLoading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-danger"
                  disabled={approvalActionLoading}
                >
                  {approvalActionLoading ? 'Executing Rollback...' : 'Confirm & Execute Rollback'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Authenticated Reset Data Confirmation Modal */}
      {showResetModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="reset-modal-title">
          <div className="modal-dialog">
            <h3 id="reset-modal-title" style={{ marginBottom: '0.5rem', color: 'var(--accent-red)' }}>
              🔒 Protected Telemetry Reset
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1rem', lineHeight: 1.4 }}>
              This clears checkout telemetry events for a fresh benchmark run.{' '}
              <strong>Governance & Rollback Audit History is immutable and will never be deleted.</strong>
            </p>

            <form onSubmit={handleAuthenticatedReset}>
              <div className="form-group">
                <label className="form-label" htmlFor="reset-actor">Operator Identity</label>
                <input
                  id="reset-actor"
                  type="text"
                  className="form-input"
                  value={resetActor}
                  onChange={(e) => setResetActor(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reset-passcode">Authorization Passcode</label>
                <input
                  id="reset-passcode"
                  type="password"
                  className="form-input"
                  placeholder="Enter operator passcode"
                  value={resetPasscode}
                  onChange={(e) => setResetPasscode(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="reset-confirm">
                  Type <code>RESET_TELEMETRY</code> to confirm
                </label>
                <input
                  id="reset-confirm"
                  type="text"
                  className="form-input"
                  placeholder="RESET_TELEMETRY"
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  required
                />
              </div>

              {resetError && (
                <p style={{ color: 'var(--accent-red)', fontSize: '0.8rem', marginBottom: '0.85rem' }}>
                  ❌ {resetError}
                </p>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowResetModal(false)}
                  disabled={resetLoading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-danger"
                  disabled={resetLoading}
                >
                  {resetLoading ? 'Verifying...' : 'Confirm Telemetry Reset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
