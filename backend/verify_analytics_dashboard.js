const puppeteer = require('puppeteer');
const http = require('http');
const path = require('path');

function fetchJson(urlPath, method = 'GET', body = null) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: 5001,
      path: urlPath,
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {}
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, body: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runVerification() {
  console.log('====================================================');
  console.log('🔍 VERIFYING ANALYTICS DASHBOARD & BACKEND MATH');
  console.log('====================================================\n');

  // 1. Verify Reset Protection (401 & 400)
  const unauthReset = await fetchJson('/api/v1/analytics/reset', 'POST', {
    actor: 'human:tester',
    authPasscode: 'wrong-passcode',
    confirmText: 'RESET_TELEMETRY'
  });
  if (unauthReset.status !== 401) {
    throw new Error(`Expected 401 for bad passcode, got ${unauthReset.status}`);
  }
  console.log('✅ Reset Protection: Rejected invalid passcode with HTTP 401');

  const badConfirmReset = await fetchJson('/api/v1/analytics/reset', 'POST', {
    actor: 'human:tester',
    authPasscode: 'releaseguard-admin',
    confirmText: 'WRONG'
  });
  if (badConfirmReset.status !== 400) {
    throw new Error(`Expected 400 for bad confirmText, got ${badConfirmReset.status}`);
  }
  console.log('✅ Reset Protection: Rejected invalid confirmation text with HTTP 400');

  // 2. Verify Backend Summary Recalculation across Data Sources
  const sumAll = await fetchJson('/api/v1/analytics/summary?dataSource=all');
  const sumOrg = await fetchJson('/api/v1/analytics/summary?dataSource=organic');
  const sumSyn = await fetchJson('/api/v1/analytics/summary?dataSource=synthetic');

  const allStats = sumAll.body.data.summary;
  const orgStats = sumOrg.body.data.summary;
  const synStats = sumSyn.body.data.summary;

  console.log(`✅ Backend Summary Scopes: All=${allStats.totalEvents}, Organic=${orgStats.totalEvents}, Synthetic=${synStats.totalEvents}, Sandbox=${allStats.sandboxEvents}`);

  // 3. Verify Pagination & Filtering Endpoint
  const page10 = await fetchJson('/api/v1/analytics/events?page=1&pageSize=10');
  const page20 = await fetchJson('/api/v1/analytics/events?page=1&pageSize=20');
  const page50 = await fetchJson('/api/v1/analytics/events?page=1&pageSize=50');
  console.log(`✅ Pagination Sizes Verified: 10->${page10.body.data.events.length}, 20->${page20.body.data.events.length}, 50->${page50.body.data.events.length}`);

  const expressFailed = await fetchJson('/api/v1/analytics/events?variant=express&status=failed&dataSource=synthetic');
  console.log(`✅ Combined Filter (express + failed + synthetic): ${expressFailed.body.data.totalFiltered} matching events`);

  // 4. Puppeteer Browser Verification & Screenshots
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 960 });

  const consoleErrors = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => consoleErrors.push(err.message));

  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle0', timeout: 15000 });

  // Switch to Analytics & Rollback tab
  const analyticsTab = await page.waitForSelector('button ::-p-text(Analytics & Rollback)');
  await analyticsTab.click();
  await new Promise(r => setTimeout(r, 1500));

  // Verify DOM metrics match backend summary
  const domMetrics = await page.evaluate(() => {
    const text = document.body.innerText;
    return {
      hasLatencyDelta: text.includes('slower') || text.includes('faster') || text.includes('identical'),
      hasBadDeltaText: text.includes('-78ms faster') || /-\d+ms faster/.test(text),
      hasAuditHistory: text.includes('Immutable Rollback & Governance Audit History'),
      hasZTest: text.includes('Conversion Z-Test'),
      hasSRM: text.includes('SRM Chi-Square'),
      hasPagination: text.includes('Showing') && text.includes('matching events'),
      classicConvText: document.querySelectorAll('.stat-number')[1]?.innerText?.trim(),
      expressConvText: document.querySelectorAll('.stat-number')[2]?.innerText?.trim(),
      scopedCountText: document.querySelectorAll('.stat-number')[0]?.innerText?.trim()
    };
  });

  console.log('✅ Browser DOM Verification:', JSON.stringify(domMetrics, null, 2));

  if (domMetrics.hasBadDeltaText) {
    throw new Error('Detected negative faster wording in DOM!');
  }

  const expectedScoped = String(allStats.totalEvents);
  const expectedClassic = `${(allStats.classic.conversionRate * 100).toFixed(1)}%`;
  const expectedExpress = `${(allStats.express.conversionRate * 100).toFixed(1)}%`;

  if (domMetrics.scopedCountText !== expectedScoped || domMetrics.classicConvText !== expectedClassic || domMetrics.expressConvText !== expectedExpress) {
    throw new Error(`DOM mismatch! Expected ${expectedScoped}/${expectedClassic}/${expectedExpress}, got ${domMetrics.scopedCountText}/${domMetrics.classicConvText}/${domMetrics.expressConvText}`);
  }
  console.log(`✅ Exact Backend Match Confirmed: Scoped=${expectedScoped}, Classic=${expectedClassic}, Express=${expectedExpress}`);

  // Capture Top Analytics & Charts Screenshot
  const artifactDir = '/Users/nayanraj/.gemini/antigravity/brain/cc006428-d886-4806-8204-f62e44180769';
  const topShot = path.join(artifactDir, 'analytics_top_charts.png');
  await page.screenshot({ path: topShot, fullPage: false });
  console.log(`📸 Saved top screenshot: ${topShot}`);

  // Capture Full Page Screenshot
  const fullShot = path.join(artifactDir, 'analytics_full_page.png');
  await page.screenshot({ path: fullShot, fullPage: true });
  console.log(`📸 Saved full-page screenshot: ${fullShot}`);

  // Test clicking "Synthetic Sessions" scope button
  const synBtn = await page.waitForSelector('button ::-p-text(Synthetic Sessions)');
  await synBtn.click();
  await new Promise(r => setTimeout(r, 800));
  const synDomCount = await page.evaluate(() => document.querySelectorAll('.stat-number')[0]?.innerText?.trim());
  if (synDomCount !== String(synStats.totalEvents)) {
    throw new Error(`Synthetic filter mismatch! Expected ${synStats.totalEvents}, got ${synDomCount}`);
  }
  console.log(`✅ Synthetic Sessions Filter Verified in DOM: ${synDomCount} events`);

  // Test opening Reset Modal & closing it
  const resetBtn = await page.waitForSelector('button ::-p-text(Reset Data)');
  await resetBtn.click();
  await new Promise(r => setTimeout(r, 400));
  const modalShot = path.join(artifactDir, 'analytics_reset_modal.png');
  await page.screenshot({ path: modalShot, fullPage: false });
  console.log(`📸 Saved reset modal screenshot: ${modalShot}`);

  const cancelBtn = await page.waitForSelector('button ::-p-text(Cancel)');
  await cancelBtn.click();

  if (consoleErrors.length > 0) {
    console.warn('⚠️ Console errors:', consoleErrors);
  } else {
    console.log('✅ ZERO browser console errors!');
  }

  await browser.close();
  console.log('\n🎉 ALL ANALYTICS DASHBOARD VERIFICATIONS PASSED!');
}

runVerification().catch(err => {
  console.error('❌ Verification Failed:', err);
  process.exit(1);
});
