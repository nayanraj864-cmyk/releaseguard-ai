-- ReleaseGuard AI Database Schema Migration v1.0.0
-- Supports both PostgreSQL and SQLite dialect compatibility

-- 1. Experiments Table: Tracks the feature flags being evaluated
CREATE TABLE IF NOT EXISTS experiments (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    feature_flag_key VARCHAR(128) NOT NULL,
    control_variant VARCHAR(64) NOT NULL DEFAULT 'classic',
    treatment_variant VARCHAR(64) NOT NULL DEFAULT 'express',
    status VARCHAR(32) NOT NULL DEFAULT 'running', -- running, paused, rolled_back, promoted
    traffic_distribution JSON DEFAULT '{"classic": 50, "express": 50}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 2. Checkout Events Table: Immutable log of user checkout attempts, variants, and completion status
CREATE TABLE IF NOT EXISTS checkout_events (
    id VARCHAR(64) PRIMARY KEY,
    experiment_id VARCHAR(64) REFERENCES experiments(id) ON DELETE CASCADE,
    user_identity VARCHAR(128) NOT NULL,
    assigned_variant VARCHAR(64) NOT NULL, -- 'classic' or 'express'
    status VARCHAR(32) NOT NULL,           -- 'started', 'completed', 'abandoned', 'failed'
    cart_total_cents INTEGER NOT NULL,
    order_items_count INTEGER NOT NULL DEFAULT 1,
    latency_ms INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    is_synthetic BOOLEAN DEFAULT FALSE,    -- Clearly marks simulated data
    traffic_source VARCHAR(32) DEFAULT 'organic', -- 'organic', 'sandbox', 'synthetic'
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE checkout_events ADD COLUMN IF NOT EXISTS traffic_source VARCHAR(32) DEFAULT 'organic';

CREATE INDEX IF NOT EXISTS idx_checkout_events_variant ON checkout_events(assigned_variant);
CREATE INDEX IF NOT EXISTS idx_checkout_events_status ON checkout_events(status);
CREATE INDEX IF NOT EXISTS idx_checkout_events_created ON checkout_events(created_at);

-- 3. Metric Snapshots: Aggregated performance metrics over time intervals
CREATE TABLE IF NOT EXISTS metric_snapshots (
    id VARCHAR(64) PRIMARY KEY,
    experiment_id VARCHAR(64) REFERENCES experiments(id) ON DELETE CASCADE,
    variant VARCHAR(64) NOT NULL,
    period_start TIMESTAMP WITH TIME ZONE NOT NULL,
    total_checkouts INTEGER NOT NULL DEFAULT 0,
    completed_checkouts INTEGER NOT NULL DEFAULT 0,
    conversion_rate NUMERIC(5, 4) NOT NULL DEFAULT 0.0000,
    error_count INTEGER NOT NULL DEFAULT 0,
    error_rate NUMERIC(5, 4) NOT NULL DEFAULT 0.0000,
    avg_latency_ms NUMERIC(8, 2) NOT NULL DEFAULT 0.00,
    p95_latency_ms NUMERIC(8, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. AI Recommendations Table: Stores Gemini AI assessments and decisions
CREATE TABLE IF NOT EXISTS ai_recommendations (
    id VARCHAR(64) PRIMARY KEY,
    experiment_id VARCHAR(64) REFERENCES experiments(id) ON DELETE CASCADE,
    evaluated_scope VARCHAR(32) DEFAULT 'all',
    recommendation_type VARCHAR(64) NOT NULL, -- 'ROLLBACK_RECOMMENDED', 'CONTINUE_MONITORING', 'PROMOTE_TREATMENT'
    risk_level VARCHAR(32) NOT NULL,          -- 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL'
    confidence_score NUMERIC(3, 2) NOT NULL,  -- 0.00 to 1.00
    summary TEXT NOT NULL,
    detailed_reasoning TEXT NOT NULL,
    suggested_action JSON NOT NULL,
    approved_by VARCHAR(128),                 -- Human who approved/declined
    approval_status VARCHAR(32) DEFAULT 'PENDING', -- 'PENDING', 'APPROVED', 'REJECTED'
    source_type VARCHAR(64),
    model_name VARCHAR(64),
    response_time_ms INTEGER,
    executed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE ai_recommendations ADD COLUMN IF NOT EXISTS evaluated_scope VARCHAR(32) DEFAULT 'all';
ALTER TABLE ai_recommendations ADD COLUMN IF NOT EXISTS source_type VARCHAR(64);
ALTER TABLE ai_recommendations ADD COLUMN IF NOT EXISTS model_name VARCHAR(64);
ALTER TABLE ai_recommendations ADD COLUMN IF NOT EXISTS response_time_ms INTEGER;

-- 5. Audit Logs Table: Strict audit trail of all feature flag modifications and human approvals
CREATE TABLE IF NOT EXISTS audit_logs (
    id VARCHAR(64) PRIMARY KEY,
    action VARCHAR(64) NOT NULL,              -- e.g. 'ROLLBACK_TRIGGERED', 'TRAFFIC_SHIFTED', 'FLAG_DISABLED'
    actor VARCHAR(128) NOT NULL,               -- e.g. 'human:admin', 'ai:gemini-advisor'
    details JSON NOT NULL,
    previous_state JSON,
    new_state JSON,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
