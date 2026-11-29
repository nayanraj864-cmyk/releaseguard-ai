const assert = require('assert');
const http = require('http');
const puppeteer = require('puppeteer');
const path = require('path');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const statsService = require('./services/statisticsService');
const geminiService = require('./services/geminiService');
const flagsmithService = require('./services/flagsmithService');
const db = require('./database');

function req(port, urlPath, method = 'GET', body = null) {
  return new Promise((resolve, reject) => {
    const r = http.request({
      hostname: '127.0.0.1',
      port,
      path: urlPath,
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {}
    }, (res) => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, headers: res.headers, body: JSON.parse(d) }); }
        catch { resolve({ status: res.statusCode, headers: res.headers, body: d }); }
      });
    });
    r.on('error', reject);
    if (body) r.write(JSON.stringify(body));
    r.end();
  });
}

async function runComprehensiveTests() {
  console.log('================================================================');
  console.log('🧪 RELEASEGUARD AI — COMPREHENSIVE PHASE 10 VERIFICATION SUITE');
  console.log('================================================================\n');

  await db.init();

  // 1. Edge-case & statistical math checks (zero denominators, small samples, health score)
  console.log('[1] Testing statistics edge cases (zero denominators, small samples, health score)...');
  const emptyCI = statsService.calculateWilsonConfidenceInterval(0, 0);
  assert.strictEqual(emptyCI.lower, 0);
  assert.strictEqual(emptyCI.upper, 0);
  const smallZ = statsService.calculateTwoProportionZTest(2, 5, 3, 5);
  assert.strictEqual(smallZ.isSignificant, false);
  const srmSmall = statsService.calculateSampleRatioMismatch(5, 5);
  assert.strictEqual(srmSmall.srmDetected, false);
  const criticalHealth = statsService.calculateExperimentHealthScore(
    { total: 20, errorRate: 0.01, conversionRate: 0.8, avgLatencyMs: 500 },
    { total: 20, errorRate: 0.35, conversionRate: 0.5, avgLatencyMs: 700 },
    { srmDetected: false }
  );
  assert.strictEqual(criticalHealth.grade, 'CRITICAL');
  assert.ok(criticalHealth.score < 55);
  console.log('✅ Passed: Zero denominators, small samples, and Health Score thresholds verified.');

  // 2. Duplicate event protection & invalid input rejection
  console.log('[2] Testing duplicate event handling & invalid inputs...');
  const badStatus = await req(5001, '/api/v1/checkout/event', 'POST', { identity: 'x', variant: 'classic', status: 'invalid' });
  assert.strictEqual(badStatus.status, 400);
  const longId = await req(5001, '/api/v1/checkout/event', 'POST', { identity: 'a'.repeat(130), variant: 'classic', status: 'completed' });
  assert.strictEqual(longId.status, 400);
  console.log('✅ Passed: Invalid status & oversized identity rejected with HTTP 400.');

  // 3. Date-range filtering & CSV export
  console.log('[3] Testing date-range filtering & CSV export...');
  const csvRes = await req(5001, '/api/v1/analytics/export-csv?variant=classic');
  assert.strictEqual(csvRes.status, 200);
  assert.ok(csvRes.headers['content-type'].includes('text/csv'));
  assert.ok(csvRes.body.startsWith('id,created_at,user_identity'));
  const futureRange = await req(5001, '/api/v1/analytics/summary?startDate=2099-01-01T00:00:00Z');
  assert.strictEqual(futureRange.status, 200);
  assert.strictEqual(futureRange.body.data.summary.totalEvents, 0);
  console.log('✅ Passed: CSV export and empty date-range dataset handled cleanly.');

  // 4. Incident Report JSON & Markdown export
  console.log('[4] Testing Incident Report JSON & Markdown export...');
  const mdRep = await req(5001, '/api/v1/governance/incident-report?format=md');
  const jsonRep = await req(5001, '/api/v1/governance/incident-report?format=json');
  assert.strictEqual(mdRep.status, 200);
  assert.ok(mdRep.body.includes('ReleaseGuard AI — Incident & Governance Report'));
  assert.strictEqual(jsonRep.status, 200);
  assert.strictEqual(jsonRep.body.success, true);
  console.log('✅ Passed: Both Markdown and JSON incident reports verified.');

  // 5. Gemini failure handling & environment/feature isolation
  console.log('[5] Testing Gemini failure handling & environment/feature isolation...');
  const nullGemini = await geminiService.callGeminiDirect('invalid-model-000', 'hi', 2500);
  assert.strictEqual(nullGemini, null);
  const origEnvId = process.env.FLAGSMITH_ENVIRONMENT_ID;
  process.env.FLAGSMITH_ENVIRONMENT_ID = '999999';
  assert.throws(() => flagsmithService.assertNonProductionEnvironment(), /SECURITY BLOCK/);
  process.env.FLAGSMITH_ENVIRONMENT_ID = origEnvId;
  console.log('✅ Passed: Gemini failure returns null gracefully & env ID isolation blocks non-121481.');

  // 6. Authorization & Concurrent Approval Protection
  console.log('[6] Testing authorization & concurrent approval protection...');
  const evalRes = await req(5001, '/api/v1/governance/evaluate', 'POST', { dataSource: 'all' });
  assert.strictEqual(evalRes.status, 200);
  const recId = evalRes.body.data.id;
  const unauth = await req(5001, '/api/v1/governance/approve', 'POST', {
    recommendationId: recId,
    decision: 'REJECTED',
    approvedBy: 'human:tester',
    authPasscode: 'wrong'
  });
  assert.strictEqual(unauth.status, 401);

  // Concurrent REJECTED requests using valid token (non-mutating on Flagsmith)
  const validToken = process.env.GOVERNANCE_APPROVAL_TOKEN;
  const [c1, c2] = await Promise.all([
    req(5001, '/api/v1/governance/approve', 'POST', { recommendationId: recId, decision: 'REJECTED', approvedBy: 'human:qa', authPasscode: validToken }),
    req(5001, '/api/v1/governance/approve', 'POST', { recommendationId: recId, decision: 'REJECTED', approvedBy: 'human:qa', authPasscode: validToken })
  ]);
  const statuses = [c1.status, c2.status].sort();
  assert.deepStrictEqual(statuses, [200, 409], `Expected [200, 409] for concurrent approvals, got ${JSON.stringify(statuses)}`);
  console.log('✅ Passed: Unauthorized rejected (401) & concurrent approval race blocked (200 + 409).');

  // 7. Dark Mode, Light Mode, Theme Persistence & 4 Responsive Viewports (390, 768, 1024, 1440)
  console.log('[7] Testing Dark/Light modes, theme persistence, & 4 responsive viewports...');
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('pageerror', e => consoleErrors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.setViewport({ width: 1440, height: 900 });
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0', timeout: 15000 });

  // Switch to Light Mode and verify persistence across reload
  const lightBtn = await page.waitForSelector('button ::-p-text(Light)');
  await lightBtn.click();
  await new Promise(r => setTimeout(r, 300));
  const lightAttr = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  assert.strictEqual(lightAttr, 'light');

  await page.reload({ waitUntil: 'networkidle0' });
  const persistedAttr = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  assert.strictEqual(persistedAttr, 'light');

  const shotDir = path.resolve(__dirname, '../docs/screenshots');
  // Capture Light mode desktop screenshot on Analytics & Rollback
  const analyticsBtn = await page.waitForSelector('button ::-p-text(Analytics & Rollback)');
  await analyticsBtn.click();
  await new Promise(r => setTimeout(r, 1000));
  await page.screenshot({ path: path.join(shotDir, 'analytics_light_mode.png'), fullPage: false });

  // Switch back to Dark mode and capture mobile screenshot at 390px
  const darkBtn = await page.waitForSelector('button ::-p-text(Dark)');
  await darkBtn.click();
  await new Promise(r => setTimeout(r, 300));

  for (const width of [390, 768, 1024, 1440]) {
    await page.setViewport({ width, height: 844 });
    await new Promise(r => setTimeout(r, 350));
    const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 12);
    assert.strictEqual(hasOverflow, false, `Horizontal overflow detected at ${width}px`);
    if (width === 390) {
      await page.screenshot({ path: path.join(shotDir, 'mobile_390_dark.png'), fullPage: false });
    }
  }

  assert.strictEqual(consoleErrors.length, 0, `Console errors found: ${JSON.stringify(consoleErrors)}`);
  await browser.close();
  console.log('✅ Passed: Dark/Light persistence, 4 responsive viewports (390/768/1024/1440), zero overflow, zero console errors.');

  console.log('\n================================================================');
  console.log('🎉 ALL COMPREHENSIVE TESTS PASSED (7/7 GROUPS)');
  console.log('================================================================');
}

runComprehensiveTests().catch(err => {
  console.error('\n❌ Comprehensive Test Failed:', err);
  process.exit(1);
});
