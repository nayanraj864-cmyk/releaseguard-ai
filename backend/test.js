/**
 * Comprehensive Test Suite for ReleaseGuard AI
 * Tests:
 * 1. Flagsmith deterministic identity assignment (consistency test)
 * 2. Disabled/unavailable flag fallback to classic checkout
 * 3. Synthetic traffic tagging integrity
 * 4. AI anomaly detection & human approval governance flow
 */

const assert = require('assert');
const flagsmithService = require('./services/flagsmithService');
const geminiAdvisorService = require('./services/geminiService');
const db = require('./database');

async function runTestSuite() {
  console.log('========================================');
  console.log('🚀 Running ReleaseGuard AI Test Suite');
  console.log('========================================\n');

  // Test 1: Consistent Identity Assignment
  console.log('[Test 1] Testing consistent user identity variant assignment...');
  const testIdentity1 = 'user_stable_alice_123';
  const eval1_run1 = await flagsmithService.getVariantForIdentity(testIdentity1);
  const eval1_run2 = await flagsmithService.getVariantForIdentity(testIdentity1);
  assert.strictEqual(eval1_run1.variant, eval1_run2.variant, 'Variant assignment must be deterministic for identical user');
  console.log(`✅ Passed: User '${testIdentity1}' consistently assigned to '${eval1_run1.variant}'.`);

  // Test 2: Safe Fallback
  console.log('\n[Test 2] Testing safe classic fallback when identity is missing or unconfigured...');
  const fallbackEval = await flagsmithService.getVariantForIdentity(null);
  assert.strictEqual(fallbackEval.variant, 'classic', 'Fallback must always default to classic checkout');
  console.log('✅ Passed: Safely fell back to classic variant.');

  // Test 3: Synthetic Data Labeling
  console.log('\n[Test 3] Verifying synthetic data labeling integrity...');
  await db.init();
  const testSyntheticEvent = {
    id: `test_evt_${Date.now()}`,
    experiment_id: 'exp_new_checkout_2026',
    user_identity: 'sim_test_user',
    assigned_variant: 'express',
    status: 'failed',
    cart_total_cents: 4900,
    order_items_count: 1,
    latency_ms: 320,
    error_message: 'Synthetic simulated error',
    is_synthetic: true, // MUST BE TRUE
    created_at: new Date().toISOString()
  };
  const saved = await db.insertCheckoutEvent(testSyntheticEvent);
  assert.strictEqual(saved.is_synthetic, true, 'is_synthetic flag must be strictly preserved');
  console.log('✅ Passed: Synthetic event explicitly marked with is_synthetic: true.');

  // Test 4: AI Anomaly Detection & Rollback Recommendation
  console.log('\n[Test 4] Testing AI Release Advisor anomaly detection...');
  const highErrorSummary = {
    totalEvents: 50,
    classic: { total: 25, completed: 24, conversionRate: 0.96, errorRate: 0.04, avgLatencyMs: 650, failed: 1 },
    express: { total: 25, completed: 14, conversionRate: 0.56, errorRate: 0.36, avgLatencyMs: 820, failed: 9 }
  };
  const aiDecision = await geminiAdvisorService.analyzeMetrics(highErrorSummary);
  assert.strictEqual(aiDecision.recommendation_type, 'ROLLBACK_RECOMMENDED', 'Should recommend rollback on high error rates');
  assert.strictEqual(aiDecision.risk_level, 'CRITICAL', 'Risk level must be CRITICAL');
  console.log(`✅ Passed: AI correctly triggered '${aiDecision.recommendation_type}' with risk '${aiDecision.risk_level}'.`);

  console.log('\n========================================');
  console.log('🎉 ALL TESTS PASSED SUCCESSFULLY (4/4)');
  console.log('========================================');
}

runTestSuite().catch(err => {
  console.error('\n❌ Test Suite Failed:', err);
  process.exit(1);
});
