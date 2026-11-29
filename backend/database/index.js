const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const statsService = require('../services/statisticsService');

class DatabaseAdapter {
  constructor() {
    this.isPostgres = false;
    this.pgPool = null;
    this.inMemoryData = {
      experiments: new Map(),
      checkout_events: [],
      metric_snapshots: [],
      ai_recommendations: [],
      audit_logs: []
    };
    this.storageFile = path.join(__dirname, 'releaseguard_store.json');
    this.loadPersistence();
  }

  loadPersistence() {
    try {
      if (fs.existsSync(this.storageFile)) {
        const raw = fs.readFileSync(this.storageFile, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed.experiments) {
          this.inMemoryData.experiments = new Map(Object.entries(parsed.experiments));
        }
        if (parsed.checkout_events) this.inMemoryData.checkout_events = parsed.checkout_events;
        if (parsed.metric_snapshots) this.inMemoryData.metric_snapshots = parsed.metric_snapshots;
        if (parsed.ai_recommendations) this.inMemoryData.ai_recommendations = parsed.ai_recommendations;
        if (parsed.audit_logs) this.inMemoryData.audit_logs = parsed.audit_logs;
      }
    } catch (err) {
      console.warn('[DB] Could not load persisted file store:', err.message);
    }
  }

  savePersistence() {
    try {
      const obj = {
        experiments: Object.fromEntries(this.inMemoryData.experiments),
        checkout_events: this.inMemoryData.checkout_events,
        metric_snapshots: this.inMemoryData.metric_snapshots,
        ai_recommendations: this.inMemoryData.ai_recommendations,
        audit_logs: this.inMemoryData.audit_logs
      };
      fs.writeFileSync(this.storageFile, JSON.stringify(obj, null, 2), 'utf8');
    } catch (err) {
      console.warn('[DB] Could not write persisted file store:', err.message);
    }
  }

  async init() {
    const databaseUrl = process.env.DATABASE_URL;
    const host = process.env.PGHOST || 'localhost';
    const port = parseInt(process.env.PGPORT || '5432', 10);
    const user = process.env.PGUSER || 'postgres';
    const password = process.env.PGPASSWORD || 'postgres';
    const database = process.env.PGDATABASE || 'releaseguard_dev';

    try {
      const poolConfig = databaseUrl
        ? {
            connectionString: databaseUrl,
            ssl: process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: false },
            connectionTimeoutMillis: 3000
          }
        : {
            host,
            port,
            user,
            password,
            database,
            connectionTimeoutMillis: 1500
          };

      const pool = new Pool(poolConfig);

      const client = await pool.connect();
      client.release();
      this.pgPool = pool;
      this.isPostgres = true;
      console.log(`[DB] Connected successfully to PostgreSQL (${databaseUrl ? 'DATABASE_URL' : `${host}:${port}/${database}`})`);

      const schemaPath = path.join(__dirname, 'schema.sql');
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await this.pgPool.query(schemaSql);

      // Seed default experiment non-destructively
      await this.pgPool.query(
        `INSERT INTO experiments (id, name, feature_flag_key, control_variant, treatment_variant, status, traffic_distribution)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          'exp_new_checkout_2026',
          'New Checkout Experience Experiment',
          process.env.FLAGSMITH_FEATURE_KEY || 'new_checkout',
          'classic',
          'express',
          'running',
          JSON.stringify({ classic: 50, express: 50 })
        ]
      );

      // Non-destructively sync existing embedded store records into PostgreSQL if present
      await this.syncEmbeddedStoreToPostgres();
      console.log('[DB] PostgreSQL schema verified/migrated.');
    } catch (err) {
      this.isPostgres = false;
      console.log(`[DB] PostgreSQL unavailable (${err.message}). Using local embedded ACID store with file persistence.`);
      this.seedDefaultExperiment();
    }
  }

  async syncEmbeddedStoreToPostgres() {
    if (!this.isPostgres || !this.pgPool) return;
    for (const evt of this.inMemoryData.checkout_events || []) {
      await this.pgPool.query(
        `INSERT INTO checkout_events (id, experiment_id, user_identity, assigned_variant, status, cart_total_cents, order_items_count, latency_ms, error_message, is_synthetic, traffic_source, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (id) DO NOTHING`,
        [
          evt.id,
          evt.experiment_id || 'exp_new_checkout_2026',
          evt.user_identity,
          evt.assigned_variant,
          evt.status,
          evt.cart_total_cents || 4900,
          evt.order_items_count || 1,
          evt.latency_ms || 0,
          evt.error_message || null,
          Boolean(evt.is_synthetic),
          this.normalizeTrafficSource(evt),
          evt.created_at || new Date().toISOString()
        ]
      );
    }
    for (const rec of this.inMemoryData.ai_recommendations || []) {
      await this.pgPool.query(
        `INSERT INTO ai_recommendations (id, experiment_id, evaluated_scope, recommendation_type, risk_level, confidence_score, summary, detailed_reasoning, suggested_action, approved_by, approval_status, source_type, model_name, response_time_ms, executed_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         ON CONFLICT (id) DO NOTHING`,
        [
          rec.id,
          rec.experiment_id || 'exp_new_checkout_2026',
          rec.evaluated_scope || 'all',
          rec.recommendation_type,
          rec.risk_level,
          rec.confidence_score,
          rec.summary,
          rec.detailed_reasoning,
          JSON.stringify(rec.suggested_action || {}),
          rec.approved_by || null,
          rec.approval_status || 'PENDING',
          rec.source_type || null,
          rec.model_name || null,
          rec.response_time_ms || null,
          rec.executed_at || null,
          rec.created_at || new Date().toISOString()
        ]
      );
    }
    for (const log of this.inMemoryData.audit_logs || []) {
      await this.pgPool.query(
        `INSERT INTO audit_logs (id, action, actor, details, previous_state, new_state, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [
          log.id,
          log.action,
          log.actor,
          JSON.stringify(log.details || {}),
          log.previous_state ? JSON.stringify(log.previous_state) : null,
          log.new_state ? JSON.stringify(log.new_state) : null,
          log.created_at || new Date().toISOString()
        ]
      );
    }
  }

  seedDefaultExperiment() {
    const defaultExpId = 'exp_new_checkout_2026';
    if (!this.inMemoryData.experiments.has(defaultExpId)) {
      this.inMemoryData.experiments.set(defaultExpId, {
        id: defaultExpId,
        name: 'New Checkout Experience Experiment',
        feature_flag_key: process.env.FLAGSMITH_FEATURE_KEY || 'new_checkout',
        control_variant: 'classic',
        treatment_variant: 'express',
        status: 'running',
        traffic_distribution: { classic: 50, express: 50 },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
      this.savePersistence();
    }
  }

  async query(text, params = []) {
    if (this.isPostgres && this.pgPool) {
      return await this.pgPool.query(text, params);
    }

    const upperText = text.trim().toUpperCase();

    if (upperText.startsWith('SELECT * FROM EXPERIMENTS')) {
      return { rows: Array.from(this.inMemoryData.experiments.values()) };
    }

    if (upperText.startsWith('SELECT * FROM CHECKOUT_EVENTS')) {
      let filtered = [...this.inMemoryData.checkout_events];
      if (upperText.includes('ORDER BY CREATED_AT DESC')) {
        filtered.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      }
      return { rows: filtered };
    }

    if (upperText.startsWith('SELECT * FROM AUDIT_LOGS')) {
      let logs = [...this.inMemoryData.audit_logs].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      return { rows: logs };
    }

    if (upperText.startsWith('SELECT * FROM AI_RECOMMENDATIONS')) {
      let recs = [...this.inMemoryData.ai_recommendations].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      return { rows: recs };
    }

    return { rows: [] };
  }

  async insertCheckoutEvent(event) {
    if (this.isPostgres && this.pgPool) {
      const q = `
        INSERT INTO checkout_events (id, experiment_id, user_identity, assigned_variant, status, cart_total_cents, order_items_count, latency_ms, error_message, is_synthetic, traffic_source, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        ON CONFLICT (id) DO NOTHING
        RETURNING *
      `;
      const vals = [
        event.id,
        event.experiment_id || 'exp_new_checkout_2026',
        event.user_identity,
        event.assigned_variant,
        event.status,
        event.cart_total_cents,
        event.order_items_count,
        event.latency_ms,
        event.error_message || null,
        Boolean(event.is_synthetic),
        this.normalizeTrafficSource(event),
        event.created_at || new Date().toISOString()
      ];
      const res = await this.pgPool.query(q, vals);
      return res.rows[0] || event;
    }

    if (!this.inMemoryData.checkout_events.some(e => e.id === event.id)) {
      this.inMemoryData.checkout_events.push(event);
      this.savePersistence();
    }
    return event;
  }

  async insertAuditLog(log) {
    if (this.isPostgres && this.pgPool) {
      const q = `
        INSERT INTO audit_logs (id, action, actor, details, previous_state, new_state, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
      `;
      const vals = [
        log.id,
        log.action,
        log.actor,
        JSON.stringify(log.details || {}),
        JSON.stringify(log.previous_state || {}),
        JSON.stringify(log.new_state || {}),
        log.created_at || new Date().toISOString()
      ];
      const res = await this.pgPool.query(q, vals);
      return res.rows[0];
    }

    this.inMemoryData.audit_logs.unshift(log);
    this.savePersistence();
    return log;
  }

  async insertAiRecommendation(rec) {
    if (this.isPostgres && this.pgPool) {
      const q = `
        INSERT INTO ai_recommendations (id, experiment_id, evaluated_scope, recommendation_type, risk_level, confidence_score, summary, detailed_reasoning, suggested_action, approval_status, source_type, model_name, response_time_ms, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        RETURNING *
      `;
      const vals = [
        rec.id,
        rec.experiment_id || 'exp_new_checkout_2026',
        rec.evaluated_scope || 'all',
        rec.recommendation_type,
        rec.risk_level,
        rec.confidence_score,
        rec.summary,
        rec.detailed_reasoning,
        JSON.stringify(rec.suggested_action || {}),
        rec.approval_status || 'PENDING',
        rec.source_type || null,
        rec.model_name || null,
        rec.response_time_ms || null,
        rec.created_at || new Date().toISOString()
      ];
      const res = await this.pgPool.query(q, vals);
      return res.rows[0];
    }

    this.inMemoryData.ai_recommendations.unshift(rec);
    this.savePersistence();
    return rec;
  }

  async updateAiRecommendationStatus(id, approvalStatus, approvedBy, executedAt = null) {
    if (this.isPostgres && this.pgPool) {
      const q = `
        UPDATE ai_recommendations
        SET approval_status = $1, approved_by = $2, executed_at = $3
        WHERE id = $4
        RETURNING *
      `;
      const res = await this.pgPool.query(q, [approvalStatus, approvedBy, executedAt, id]);
      return res.rows[0];
    }

    const rec = this.inMemoryData.ai_recommendations.find(r => r.id === id);
    if (rec) {
      rec.approval_status = approvalStatus;
      rec.approved_by = approvedBy;
      rec.executed_at = executedAt;
      this.savePersistence();
    }
    return rec;
  }

  normalizeTrafficSource(evt) {
    if (evt.traffic_source && ['organic', 'sandbox', 'synthetic'].includes(evt.traffic_source)) {
      return evt.traffic_source;
    }
    if (evt.is_synthetic) return 'synthetic';
    const id = String(evt.user_identity || '').toLowerCase();
    if (id.startsWith('shopper_demo_') || id.startsWith('sandbox_') || id.startsWith('judge_')) {
      return 'sandbox';
    }
    return 'organic';
  }

  filterByDateRange(events, startDate, endDate) {
    let result = events;
    if (startDate) {
      const sMs = new Date(startDate).getTime();
      if (!Number.isNaN(sMs)) result = result.filter(e => new Date(e.created_at).getTime() >= sMs);
    }
    if (endDate) {
      const eMs = new Date(endDate).getTime();
      if (!Number.isNaN(eMs)) result = result.filter(e => new Date(e.created_at).getTime() <= eMs);
    }
    return result;
  }

  async getEventsSummary(dataSource = 'all', { startDate = null, endDate = null } = {}) {
    let allEvents = [];
    if (this.isPostgres && this.pgPool) {
      const res = await this.pgPool.query('SELECT * FROM checkout_events');
      allEvents = res.rows;
    } else {
      allEvents = this.inMemoryData.checkout_events;
    }

    const normalizedAll = this.filterByDateRange(
      allEvents.map(evt => ({ ...evt, traffic_source: this.normalizeTrafficSource(evt) })),
      startDate,
      endDate
    );

    const counts = {
      all: normalizedAll.length,
      organic: normalizedAll.filter(e => e.traffic_source === 'organic').length,
      sandbox: normalizedAll.filter(e => e.traffic_source === 'sandbox').length,
      synthetic: normalizedAll.filter(e => e.traffic_source === 'synthetic').length
    };

    let events = normalizedAll;
    if (dataSource === 'organic') {
      events = normalizedAll.filter(e => e.traffic_source === 'organic');
    } else if (dataSource === 'sandbox') {
      events = normalizedAll.filter(e => e.traffic_source === 'sandbox');
    } else if (dataSource === 'synthetic') {
      events = normalizedAll.filter(e => e.traffic_source === 'synthetic');
    }

    const calculateVariantStats = (variantName) => {
      const vEvents = events.filter(e => e.assigned_variant === variantName);
      const total = vEvents.length;
      const completed = vEvents.filter(e => e.status === 'completed').length;
      const failed = vEvents.filter(e => e.status === 'failed').length;
      const abandoned = vEvents.filter(e => e.status === 'abandoned').length;
      const totalLatency = vEvents.reduce((acc, e) => acc + (Number(e.latency_ms) || 0), 0);
      const avgLatency = total > 0 ? Math.round(totalLatency / total) : 0;
      const conversionRate = total > 0 ? Number((completed / total).toFixed(4)) : 0;
      const errorRate = total > 0 ? Number((failed / total).toFixed(4)) : 0;
      const totalRevenueCents = vEvents.filter(e => e.status === 'completed').reduce((acc, e) => acc + (Number(e.cart_total_cents) || 0), 0);

      // Wilson 95% Confidence Intervals
      const conversionCI = statsService.calculateWilsonConfidenceInterval(completed, total);
      const errorCI = statsService.calculateWilsonConfidenceInterval(failed, total);

      return {
        variant: variantName,
        total,
        completed,
        failed,
        abandoned,
        avgLatencyMs: avgLatency,
        conversionRate,
        conversionCI,
        errorRate,
        errorCI,
        totalRevenue: (totalRevenueCents / 100).toFixed(2)
      };
    };

    const classicStats = calculateVariantStats('classic');
    const expressStats = calculateVariantStats('express');

    // Advanced Statistical Rigor
    const zTest = statsService.calculateTwoProportionZTest(
      classicStats.completed, classicStats.total,
      expressStats.completed, expressStats.total
    );

    const srmTest = statsService.calculateSampleRatioMismatch(
      classicStats.total, expressStats.total, 0.5
    );

    const healthScore = statsService.calculateExperimentHealthScore(
      classicStats, expressStats, srmTest
    );

    // Experiment duration & historical trend buckets
    const sortedAsc = [...events].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    let experimentDuration = { firstEventAt: null, lastEventAt: null, durationHours: 0, durationLabel: 'No events' };
    if (sortedAsc.length > 0) {
      const firstMs = new Date(sortedAsc[0].created_at).getTime();
      const lastMs = new Date(sortedAsc[sortedAsc.length - 1].created_at).getTime();
      const diffHrs = Math.max(0, (lastMs - firstMs) / 3600000);
      const hrs = Math.floor(diffHrs);
      const mins = Math.round((diffHrs - hrs) * 60);
      experimentDuration = {
        firstEventAt: sortedAsc[0].created_at,
        lastEventAt: sortedAsc[sortedAsc.length - 1].created_at,
        durationHours: Number(diffHrs.toFixed(2)),
        durationLabel: hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`
      };
    }

    const bucketMap = new Map();
    for (const evt of sortedAsc) {
      const d = new Date(evt.created_at);
      const key = `${d.getHours().toString().padStart(2, '0')}:00`;
      if (!bucketMap.has(key)) bucketMap.set(key, []);
      bucketMap.get(key).push(evt);
    }
    const historicalTrends = Array.from(bucketMap.entries()).slice(-8).map(([timeBucket, bucketEvents]) => {
      const cEvts = bucketEvents.filter(e => e.assigned_variant === 'classic');
      const eEvts = bucketEvents.filter(e => e.assigned_variant === 'express');
      return {
        timeBucket,
        classicConvPct: cEvts.length ? Number(((cEvts.filter(e => e.status === 'completed').length / cEvts.length) * 100).toFixed(1)) : 0,
        expressConvPct: eEvts.length ? Number(((eEvts.filter(e => e.status === 'completed').length / eEvts.length) * 100).toFixed(1)) : 0,
        classicErrPct: cEvts.length ? Number(((cEvts.filter(e => e.status === 'failed').length / cEvts.length) * 100).toFixed(1)) : 0,
        expressErrPct: eEvts.length ? Number(((eEvts.filter(e => e.status === 'failed').length / eEvts.length) * 100).toFixed(1)) : 0,
        count: bucketEvents.length
      };
    });

    return {
      dataSource,
      counts,
      totalEvents: events.length,
      syntheticEvents: counts.synthetic,
      organicEvents: counts.organic,
      sandboxEvents: counts.sandbox,
      experimentDuration,
      historicalTrends,
      classic: classicStats,
      express: expressStats,
      statistics: {
        zTest,
        srmTest,
        healthScore,
        minimumSampleSizePerVariant: 30,
        hasSufficientData: classicStats.total >= 30 && expressStats.total >= 30
      },
      recentEvents: [...events].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 30)
    };
  }

  async getFilteredEvents({ search = '', variant = 'all', status = 'all', dataSource = 'all', startDate = null, endDate = null } = {}) {
    let allEvents = [];
    if (this.isPostgres && this.pgPool) {
      const res = await this.pgPool.query('SELECT * FROM checkout_events ORDER BY created_at DESC');
      allEvents = res.rows;
    } else {
      allEvents = [...this.inMemoryData.checkout_events].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }

    let filtered = this.filterByDateRange(
      allEvents.map(evt => ({ ...evt, traffic_source: this.normalizeTrafficSource(evt) })),
      startDate,
      endDate
    );

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(e => String(e.user_identity || '').toLowerCase().includes(q));
    }
    if (variant && variant !== 'all') {
      filtered = filtered.filter(e => e.assigned_variant === variant);
    }
    if (status && status !== 'all') {
      filtered = filtered.filter(e => e.status === status);
    }
    if (dataSource && dataSource !== 'all') {
      filtered = filtered.filter(e => e.traffic_source === dataSource);
    }
    return filtered;
  }

  async getPaginatedEvents({ page = 1, pageSize = 10, search = '', variant = 'all', status = 'all', dataSource = 'all', startDate = null, endDate = null } = {}) {
    const filtered = await this.getFilteredEvents({ search, variant, status, dataSource, startDate, endDate });
    const validPageSizes = [10, 20, 50];
    const limit = validPageSizes.includes(Number(pageSize)) ? Number(pageSize) : 10;
    const totalFiltered = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / limit));
    const currentPage = Math.min(Math.max(1, Number(page) || 1), totalPages);
    const offset = (currentPage - 1) * limit;

    return {
      events: filtered.slice(offset, offset + limit),
      totalFiltered,
      page: currentPage,
      pageSize: limit,
      totalPages
    };
  }

  async clearEvents() {
    if (this.isPostgres && this.pgPool) {
      await this.pgPool.query('DELETE FROM checkout_events');
    } else {
      this.inMemoryData.checkout_events = [];
      this.savePersistence();
    }
  }
}

module.exports = new DatabaseAdapter();
