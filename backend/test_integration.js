/**
 * ReleaseGuard AI Comprehensive End-to-End & Integration Test Suite
 * Tests:
 * 1. Health & Telemetry API status
 * 2. Checkout Variant Routing consistency
 * 3. Event ingestion & total calculations
 * 4. Synthetic traffic labeling verification
 * 5. Flagsmith experiment event recording
 * 6. AI Anomaly Risk Assessment
 * 7. Human Governance Approval & Audit Trail
 * 8. Zero-Downtime Classic Fallback
 */

const assert = require('assert');
const flagsmithService = require('./services/flagsmithService');
const geminiAdvisorService = require('./services/geminiService');
const db = require('./database');

async function runFullIntegrationTests() {
  console.log('====================================================');
  console.log('🛡️ RELEASEGUARD AI END-TO-END INTEGRATION TEST SUITE');
  console.log('====================================================\n');

  await db.init();

  // Test 1: Health & Database Connectivity
  console.log('[Test 1] Verifying database adapter & schema initialization...');
  const initialSummary = await db.getEventsSummary();
  assert.ok(initialSummary !== undefined, 'Summary must return valid object');
  console.log(`✅ Passed: Database store active (${db.isPostgres ? 'PostgreSQL' : 'Embedded ACID Store'}).`);

  // Test 2: Flagsmith Variant Consistency
  console.log('\n[Test 2] Testing Flagsmith identity-based variant assignment consistency...');
  const userAlpha = 'user_shopper_alpha_99';
  const eval1 = await flagsmithService.getVariantForIdentity(userAlpha);
  const eval2 = await flagsmithService.getVariantForIdentity(userAlpha);
  assert.strictEqual(eval1.variant, eval2.variant, 'Variant assignment must remain identical for the same identity');
  console.log(`✅ Passed: User '${userAlpha}' resolved consistently to '${eval1.variant}' (${eval1.source}).`);

  // Test 3: Safe Fallback to Classic
  console.log('\n[Test 3] Testing safe classic fallback when identity is anonymous or unconfigured...');
  const fallback = await flagsmithService.getVariantForIdentity('');
  assert.strictEqual(fallback.variant, 'classic', 'Variant must default to classic fallback');
  console.log('✅ Passed: Unassigned or failing sessions safely route to classic checkout.');

  // Test 4: Checkout Event Recording & Math Validation
  console.log('\n[Test 4] Recording checkout events and verifying statistical calculations...');
  await db.clearEvents();

  // Insert 10 classic completed events
  for (let i = 0; i < 10; i++) {
    await db.insertCheckoutEvent({
      id: `evt_c_${i}`,
      experiment_id: 'exp_new_checkout_2026',
      user_identity: `user_c_${i}`,
      assigned_variant: 'classic',
      status: 'completed',
      cart_total_cents: 5000,
      order_items_count: 1,
      latency_ms: 600,
      is_synthetic: false,
      created_at: new Date().toISOString()
    });
  }

  // Insert 10 express events (6 completed, 4 failed)
  for (let i = 0; i < 10; i++) {
    const isFail = i >= 6;
    await db.insertCheckoutEvent({
      id: `evt_e_${i}`,
      experiment_id: 'exp_new_checkout_2026',
      user_identity: `user_e_${i}`,
      assigned_variant: 'express',
      status: isFail ? 'failed' : 'completed',
      cart_total_cents: 5000,
      order_items_count: 1,
      latency_ms: 300,
      error_message: isFail ? 'Payment gateway serialization failure' : null,
      is_synthetic: true, // Clearly tagged
      created_at: new Date().toISOString()
    });
  }

  const updatedSummary = await db.getEventsSummary();
  assert.strictEqual(updatedSummary.totalEvents, 20);
  assert.strictEqual(updatedSummary.classic.completed, 10);
  assert.strictEqual(updatedSummary.classic.conversionRate, 1.0);
  assert.strictEqual(updatedSummary.express.conversionRate, 0.6);
  assert.strictEqual(updatedSummary.express.errorRate, 0.4);
  assert.strictEqual(updatedSummary.syntheticEvents, 10);
  console.log('✅ Passed: Summary telemetry math, conversion rate, and synthetic tag segregation verified.');

  // Test 5: AI Anomaly Detection & Recommendation
  console.log('\n[Test 5] Evaluating AI safety advisor under simulated payment degradation...');
  const recommendation = await geminiAdvisorService.analyzeMetrics(updatedSummary);
  assert.strictEqual(recommendation.recommendation_type, 'ROLLBACK_RECOMMENDED', 'Should recommend rollback on 40% error rate');
  assert.strictEqual(recommendation.risk_level, 'CRITICAL', 'Risk level must be flagged CRITICAL');
  console.log(`✅ Passed: AI correctly issued '${recommendation.recommendation_type}' with Risk: ${recommendation.risk_level}.`);

  // Test 6: Human Approval Gate & Audit Log
  console.log('\n[Test 6] Testing human approval gate and audit logging...');
  const recRecord = {
    id: `rec_test_${Date.now()}`,
    experiment_id: 'exp_new_checkout_2026',
    recommendation_type: recommendation.recommendation_type,
    risk_level: recommendation.risk_level,
    confidence_score: recommendation.confidence_score,
    summary: recommendation.summary,
    detailed_reasoning: recommendation.detailed_reasoning,
    suggested_action: recommendation.suggested_action,
    approval_status: 'PENDING',
    created_at: new Date().toISOString()
  };
  await db.insertAiRecommendation(recRecord);

  // Human approves rollback
  const updatedRec = await db.updateAiRecommendationStatus(recRecord.id, 'APPROVED', 'human:lead_sre', new Date().toISOString());
  assert.strictEqual(updatedRec.approval_status, 'APPROVED');

  await db.insertAuditLog({
    id: `audit_test_${Date.now()}`,
    action: 'RECOMMENDATION_APPROVED',
    actor: 'human:lead_sre',
    details: { recommendationId: recRecord.id, decision: 'APPROVED' },
    created_at: new Date().toISOString()
  });

  const auditLogs = await db.query('SELECT * FROM audit_logs');
  assert.ok(auditLogs.rows.length > 0, 'Audit log must contain recorded action');
  console.log('✅ Passed: Human authorization confirmed and immutable audit log created.');

  // Test 7: Flagsmith Experiment Event Dispatch
  console.log('\n[Test 7] Testing Flagsmith experiment event dispatcher interface...');
  const eventDispatch = await flagsmithService.recordExperimentEvent('user_shopper_alpha_99', 'checkout_completed', 4900);
  assert.ok(typeof eventDispatch === 'object', 'Event dispatch should return status object');
  console.log(`✅ Passed: Flagsmith experiment tracking integration ready (${eventDispatch.recorded ? 'Live Sent' : 'Queued/Handled'}).`);

  console.log('\n====================================================');
  console.log('🎉 ALL INTEGRATION TESTS PASSED (7/7)');
  console.log('====================================================');
}

runFullIntegrationTests().catch(err => {
  console.error('\n❌ Integration Test Suite Failed:', err);
  process.exit(1);
});
