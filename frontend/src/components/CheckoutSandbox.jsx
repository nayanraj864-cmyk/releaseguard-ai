import React, { useState } from 'react';
import { apiRequest } from '../api';

export default function CheckoutSandbox({ onCheckoutCompleted }) {
  const [identity, setIdentity] = useState(`user_${Math.floor(1000 + Math.random() * 9000)}`);
  const [assignedVariant, setAssignedVariant] = useState(null);
  const [evaluationInfo, setEvaluationInfo] = useState(null);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [checkoutStatus, setCheckoutStatus] = useState(null);
  const [cart] = useState({
    item: 'Flagsmith Enterprise Feature Flag Pro',
    price: 49.00,
    cents: 4900
  });

  const handleEvaluateVariant = async () => {
    setLoading(true);
    setCheckoutStatus(null);
    setErrorMessage(null);
    try {
      const data = await apiRequest(`/checkout/variant?identity=${encodeURIComponent(identity)}`);
      if (data.success) {
        setAssignedVariant(data.data.variant);
        setEvaluationInfo(data.data);
      }
    } catch (err) {
      console.error('Failed to get variant:', err);
      setErrorMessage(err.message);
      setAssignedVariant('classic');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteOrder = async (forceFail = false) => {
    setLoading(true);
    setErrorMessage(null);
    const startTime = performance.now();
    try {
      const artificialDelay = assignedVariant === 'express' ? 300 : 700;
      await new Promise(r => setTimeout(r, artificialDelay));
      const latencyMs = Math.round(performance.now() - startTime);

      const status = forceFail ? 'failed' : 'completed';
      const failReason = forceFail ? 'Simulation: Payment processing declined by issuer' : null;

      const result = await apiRequest('/checkout/event', {
        method: 'POST',
        body: {
          identity,
          variant: assignedVariant,
          status,
          cartTotalCents: cart.cents,
          orderItemsCount: 1,
          latencyMs,
          errorMessage: failReason,
          isSynthetic: false,
          trafficSource: 'sandbox'
        }
      });

      if (result.success) {
        setCheckoutStatus(status);
        if (onCheckoutCompleted) onCheckoutCompleted();
      }
    } catch (err) {
      console.error('Checkout error:', err);
      setErrorMessage(err.message);
      setCheckoutStatus('failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">🛒 Live Checkout Experience Sandbox</h2>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <span className="badge-tag badge-cyan">Manual Test (Sandbox)</span>
          <span className="badge-tag badge-blue">Interactive Test Bench</span>
        </div>
      </div>

      <p style={{ color: 'var(--text-muted)', marginBottom: '1.25rem', fontSize: '0.85rem' }}>
        This interactive sandbox demonstrates real-time user variant routing. When a user identity is submitted,
        Flagsmith evaluates whether to serve the <strong>Classic Checkout (Control)</strong> or the <strong>Express Checkout (Treatment)</strong>.
      </p>

      {/* User Identity Selector */}
      <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'flex-end', marginBottom: '1.25rem' }}>
        <div style={{ flex: 1 }}>
          <label className="form-label">User Identity (Flagsmith Distinct ID)</label>
          <input
            type="text"
            className="form-input"
            value={identity}
            onChange={(e) => {
              setIdentity(e.target.value);
              setAssignedVariant(null);
              setEvaluationInfo(null);
              setErrorMessage(null);
            }}
            placeholder="e.g. user_4482"
          />
        </div>
        <button
          className="btn btn-primary"
          onClick={handleEvaluateVariant}
          disabled={loading}
        >
          {loading ? 'Evaluating...' : 'Resolve Flagsmith Variant'}
        </button>
        <button
          className="btn btn-outline"
          onClick={() => {
            const nextId = `user_${Math.floor(1000 + Math.random() * 9000)}`;
            setIdentity(nextId);
            setAssignedVariant(null);
            setEvaluationInfo(null);
            setCheckoutStatus(null);
            setErrorMessage(null);
          }}
        >
          🎲 Random User
        </button>
      </div>

      {errorMessage && (
        <div style={{ padding: '0.75rem', backgroundColor: 'rgba(239, 68, 68, 0.15)', border: '1px solid var(--accent-red)', borderRadius: '6px', color: 'var(--accent-red)', marginBottom: '1rem', fontSize: '0.85rem' }}>
          ❌ {errorMessage}
        </div>
      )}

      {/* Variant Evaluation Result */}
      {evaluationInfo && (
        <div style={{
          backgroundColor: 'rgba(0,0,0,0.3)',
          border: '1px solid var(--border-color)',
          borderRadius: '6px',
          padding: '0.85rem 1rem',
          marginBottom: '1.25rem',
          fontSize: '0.825rem'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
            <span><strong>Target Feature:</strong> <code>{evaluationInfo.feature}</code></span>
            <span>
              <strong>Evaluated Variant:</strong>{' '}
              <span className={`badge-tag ${evaluationInfo.variant === 'express' ? 'badge-amber' : 'badge-blue'}`}>
                {evaluationInfo.variant.toUpperCase()}
              </span>
            </span>
          </div>
          <div style={{ color: 'var(--text-muted)' }}>
            <strong>Routing Reason:</strong> {evaluationInfo.reason} ({evaluationInfo.source})
          </div>
        </div>
      )}

      {/* Checkout Variant Experience */}
      {assignedVariant ? (
        <div style={{
          border: `2px solid ${assignedVariant === 'express' ? 'var(--accent-amber)' : 'var(--accent-blue)'}`,
          borderRadius: '8px',
          padding: '1.25rem',
          backgroundColor: 'var(--bg-secondary)'
        }}>
          {assignedVariant === 'express' ? (
            /* EXPRESS CHECKOUT VARIANT */
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
                <h3 style={{ color: 'var(--accent-amber)', fontSize: '1rem' }}>⚡ 1-Click Express Checkout (Treatment)</h3>
                <span className="badge-tag badge-amber">50% Weighting Target</span>
              </div>
              <p style={{ fontSize: '0.825rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                Streamlined, low-friction checkout interface. Automatically fills saved tokenized payment credentials to boost conversion velocity.
              </p>

              <div style={{
                backgroundColor: 'rgba(255, 255, 255, 0.03)',
                padding: '0.85rem',
                borderRadius: '6px',
                marginBottom: '1.25rem'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem', fontSize: '0.9rem' }}>
                  <span>{cart.item}</span>
                  <strong>${cart.price.toFixed(2)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                  <span>Express One-Touch Processing</span>
                  <span style={{ color: 'var(--accent-green)' }}>FREE</span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.85rem' }}>
                <button
                  className="btn btn-amber"
                  style={{ flex: 1, padding: '0.75rem' }}
                  onClick={() => handleCompleteOrder(false)}
                  disabled={loading}
                >
                  ⚡ Pay Now (${cart.price.toFixed(2)})
                </button>
                <button
                  className="btn btn-outline"
                  style={{ borderColor: 'var(--accent-red)', color: 'var(--accent-red)' }}
                  onClick={() => handleCompleteOrder(true)}
                  disabled={loading}
                  title="Force a synthetic failure to test error rate guardrails"
                >
                  Simulate Failure
                </button>
              </div>
            </div>
          ) : (
            /* CLASSIC CHECKOUT VARIANT */
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
                <h3 style={{ color: 'var(--accent-blue)', fontSize: '1rem' }}>📋 Multi-Step Classic Checkout (Control / Fallback)</h3>
                <span className="badge-tag badge-blue">Baseline Fallback</span>
              </div>
              <p style={{ fontSize: '0.825rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
                Traditional multi-step checkout form. When feature flag is disabled or unreachable, traffic strictly falls back to this flow.
              </p>

              <div className="grid-2" style={{ marginBottom: '0.85rem' }}>
                <div>
                  <label className="form-label">Full Name</label>
                  <input type="text" className="form-input" defaultValue="Alex Developer" readOnly />
                </div>
                <div>
                  <label className="form-label">Card Number</label>
                  <input type="text" className="form-input" defaultValue="•••• •••• •••• 4242" readOnly />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.85rem' }}>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1, padding: '0.75rem' }}
                  onClick={() => handleCompleteOrder(false)}
                  disabled={loading}
                >
                  Complete Standard Order (${cart.price.toFixed(2)})
                </button>
                <button
                  className="btn btn-outline"
                  style={{ borderColor: 'var(--accent-red)', color: 'var(--accent-red)' }}
                  onClick={() => handleCompleteOrder(true)}
                  disabled={loading}
                >
                  Simulate Failure
                </button>
              </div>
            </div>
          )}

          {checkoutStatus && (
            <div style={{
              marginTop: '1.25rem',
              padding: '0.85rem',
              borderRadius: '6px',
              backgroundColor: checkoutStatus === 'completed' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
              border: `1px solid ${checkoutStatus === 'completed' ? 'var(--accent-green)' : 'var(--accent-red)'}`,
              color: checkoutStatus === 'completed' ? 'var(--accent-green)' : 'var(--accent-red)',
              fontSize: '0.85rem'
            }}>
              {checkoutStatus === 'completed' ? (
                <span>✅ Checkout completed successfully! Conversion event recorded for variant <strong>{assignedVariant}</strong>.</span>
              ) : (
                <span>❌ Checkout failed! Failure event logged to experiment monitor.</span>
              )}
            </div>
          )}
        </div>
      ) : (
        <div style={{
          textAlign: 'center',
          padding: '2.5rem',
          border: '1px dashed var(--border-color)',
          borderRadius: '8px',
          color: 'var(--text-muted)',
          fontSize: '0.875rem'
        }}>
          Click <strong>"Resolve Flagsmith Variant"</strong> above to evaluate the feature flag for this user identity.
        </div>
      )}
    </div>
  );
}
