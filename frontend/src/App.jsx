import React, { useState, useEffect, useCallback } from 'react';
import { apiRequest } from './api';
import CheckoutSandbox from './components/CheckoutSandbox';
import TrafficSimulator from './components/TrafficSimulator';
import AnalyticsDashboard from './components/AnalyticsDashboard';
import JudgeDemoGuide from './components/JudgeDemoGuide';
import IncidentIntelligence from './components/IncidentIntelligence';
import BusinessImpactAndRollout from './components/BusinessImpactAndRollout';

export default function App() {
  const [activeTab, setActiveTab] = useState('demo');
  const [summaryData, setSummaryData] = useState(null);
  const [analyticsSourceFilter, setAnalyticsSourceFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [globalError, setGlobalError] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [themeMode, setThemeMode] = useState(() => {
    try {
      return localStorage.getItem('releaseguard_theme') || 'dark';
    } catch {
      return 'dark';
    }
  });

  useEffect(() => {
    const applyTheme = (mode) => {
      const resolved = mode === 'system'
        ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
        : mode;
      document.documentElement.setAttribute('data-theme', resolved === 'light' ? 'light' : 'dark');
    };
    applyTheme(themeMode);
    try {
      localStorage.setItem('releaseguard_theme', themeMode);
    } catch {}

    if (themeMode === 'system' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: light)');
      const listener = () => applyTheme('system');
      mq.addEventListener('change', listener);
      return () => mq.removeEventListener('change', listener);
    }
  }, [themeMode]);

  const addToast = useCallback((message, type = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts(prev => [...prev.slice(-3), { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  }, []);

  const fetchAnalytics = useCallback(async (sourceOverride) => {
    const targetSource = sourceOverride !== undefined ? sourceOverride : analyticsSourceFilter;
    try {
      const data = await apiRequest(`/analytics/summary?dataSource=${encodeURIComponent(targetSource)}`);
      if (data && data.success) {
        setSummaryData(data.data);
        setGlobalError(null);
      }
    } catch (err) {
      console.error('Failed to fetch analytics:', err);
      setGlobalError(err.message);
    } finally {
      setLoading(false);
    }
  }, [analyticsSourceFilter]);

  const handleDataSourceChange = async (newSource) => {
    setAnalyticsSourceFilter(newSource);
    await fetchAnalytics(newSource);
  };

  useEffect(() => {
    fetchAnalytics(analyticsSourceFilter);
    const interval = setInterval(() => fetchAnalytics(analyticsSourceFilter), 8000);
    return () => clearInterval(interval);
  }, [analyticsSourceFilter, fetchAnalytics]);

  const healthScore = summaryData?.summary?.statistics?.healthScore;

  return (
    <div className="app-container">
      {/* Top Header */}
      <header className="navbar">
        <div className="logo-section">
          <div className="logo-badge">RG</div>
          <div>
            <div className="logo-title">ReleaseGuard AI</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Flagsmith Toggle Wars Hackathon • Team Warrior
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <div className="segmented-bar" role="group" aria-label="Color theme switcher">
            <button
              type="button"
              className={`segmented-btn ${themeMode === 'dark' ? 'active' : ''}`}
              onClick={() => setThemeMode('dark')}
              aria-pressed={themeMode === 'dark'}
              style={{ padding: '0.3rem 0.55rem', fontSize: '0.75rem' }}
            >
              🌙 Dark
            </button>
            <button
              type="button"
              className={`segmented-btn ${themeMode === 'light' ? 'active' : ''}`}
              onClick={() => setThemeMode('light')}
              aria-pressed={themeMode === 'light'}
              style={{ padding: '0.3rem 0.55rem', fontSize: '0.75rem' }}
            >
              ☀️ Light
            </button>
            <button
              type="button"
              className={`segmented-btn ${themeMode === 'system' ? 'active' : ''}`}
              onClick={() => setThemeMode('system')}
              aria-pressed={themeMode === 'system'}
              style={{ padding: '0.3rem 0.55rem', fontSize: '0.75rem' }}
            >
              🖥️ System
            </button>
          </div>
          {healthScore && (
            <span className={`badge-tag ${
              healthScore.grade === 'CRITICAL' ? 'badge-red' :
              (healthScore.grade === 'DEGRADED' ? 'badge-amber' : 'badge-green')
            }`}>
              Health: {healthScore.score}/100 ({healthScore.grade})
            </span>
          )}
          {summaryData?.flagsmith?.connected ? (
            <span className="badge-tag badge-green">Flagsmith Live</span>
          ) : (
            <span className="badge-tag badge-amber">Connecting...</span>
          )}
        </div>
      </header>

      {/* Enterprise Sidebar + Main Workspace */}
      <div className="workspace-shell">
        <aside className="sidebar" aria-label="Primary Navigation">
          <div className="sidebar-section-label">Walkthrough</div>
          <button
            type="button"
            className={`sidebar-btn ${activeTab === 'demo' ? 'active' : ''}`}
            onClick={() => setActiveTab('demo')}
          >
            ⚖️ Judge Demo Mode
          </button>

          <div className="sidebar-section-label">Intelligence</div>
          <button
            type="button"
            className={`sidebar-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            📊 Analytics & Rollback
          </button>
          <button
            type="button"
            className={`sidebar-btn ${activeTab === 'incidents' ? 'active' : ''}`}
            onClick={() => setActiveTab('incidents')}
          >
            🚨 AI Incident Center
          </button>
          <button
            type="button"
            className={`sidebar-btn ${activeTab === 'impact' ? 'active' : ''}`}
            onClick={() => setActiveTab('impact')}
          >
            💰 Business Impact & Rollout
          </button>

          <div className="sidebar-section-label">Experimentation</div>
          <button
            type="button"
            className={`sidebar-btn ${activeTab === 'sandbox' ? 'active' : ''}`}
            onClick={() => setActiveTab('sandbox')}
          >
            🛒 Checkout Sandbox
          </button>
          <button
            type="button"
            className={`sidebar-btn ${activeTab === 'simulator' ? 'active' : ''}`}
            onClick={() => setActiveTab('simulator')}
          >
            🧪 Chaos Simulator
          </button>
        </aside>

        <main className="main-content">
          {globalError && (
            <div style={{
              padding: '0.75rem 1rem',
              backgroundColor: 'rgba(239, 68, 68, 0.2)',
              border: '1px solid var(--accent-red)',
              borderRadius: '6px',
              color: 'var(--accent-red)',
              marginBottom: '1rem',
              fontSize: '0.85rem'
            }}>
              ⚠️ Backend Connection Warning: {globalError}
            </div>
          )}

          {/* Status Banner */}
          <section className="status-banner">
            <div className="status-item">
              <span className="status-label">Flagsmith Feature Flag</span>
              <span className="status-val">
                <code>new_checkout</code>
                <span className="badge-tag badge-green">Live in Development</span>
              </span>
            </div>

            <div className="status-item">
              <span className="status-label">Variant Allocation</span>
              <span className="status-val">
                <span className="badge-tag badge-blue">Classic (50%)</span>
                <span className="badge-tag badge-amber">Express (50%)</span>
              </span>
            </div>

            <div className="status-item">
              <span className="status-label">Flagsmith Connectivity</span>
              <span className="status-val">
                {summaryData?.flagsmith?.connected ? (
                  <span className="badge-tag badge-green">SDK + Management API Connected</span>
                ) : (
                  <span className="badge-tag badge-amber">Connecting...</span>
                )}
              </span>
            </div>

            <div className="status-item">
              <span className="status-label">Target Tracks</span>
              <span className="status-val">
                <span className="badge-tag badge-blue">Track 1: Real Testing</span>
                <span className="badge-tag badge-purple">Track 2: AI Safety Officer</span>
              </span>
            </div>
          </section>

          {loading && !summaryData ? (
            <div className="grid-2">
              <div className="card skeleton" style={{ height: 180 }} />
              <div className="card skeleton" style={{ height: 180 }} />
            </div>
          ) : (
            <>
              {activeTab === 'demo' && (
                <JudgeDemoGuide
                  summaryData={summaryData}
                  onRefreshTelemetry={() => fetchAnalytics(analyticsSourceFilter)}
                  onNavigate={setActiveTab}
                  onToast={addToast}
                />
              )}

              {activeTab === 'dashboard' && (
                <AnalyticsDashboard
                  summaryData={summaryData}
                  dataSourceFilter={analyticsSourceFilter}
                  onDataSourceChange={handleDataSourceChange}
                  onRefresh={() => fetchAnalytics(analyticsSourceFilter)}
                />
              )}

              {activeTab === 'incidents' && (
                <IncidentIntelligence
                  summaryData={summaryData}
                  onRefresh={() => fetchAnalytics(analyticsSourceFilter)}
                  onToast={addToast}
                />
              )}

              {activeTab === 'impact' && (
                <BusinessImpactAndRollout summaryData={summaryData} />
              )}

              {activeTab === 'sandbox' && (
                <CheckoutSandbox onCheckoutCompleted={() => fetchAnalytics(analyticsSourceFilter)} />
              )}

              {activeTab === 'simulator' && (
                <TrafficSimulator onTrafficGenerated={() => fetchAnalytics(analyticsSourceFilter)} />
              )}
            </>
          )}
        </main>
      </div>

      {/* Toast Notification Stack */}
      <div className="toast-container" aria-live="polite">
        {toasts.map(t => (
          <div key={t.id} className={`toast-item toast-${t.type}`}>
            <span>{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts(prev => prev.filter(item => item.id !== t.id))}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.9rem' }}
              aria-label="Dismiss notification"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
