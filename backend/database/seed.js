const db = require('./index');

async function seed() {
  console.log('[Seed] Initializing seed data for ReleaseGuard AI...');
  await db.init();

  const seedAudit = {
    id: `audit_seed_${Date.now()}`,
    action: 'SYSTEM_INITIALIZATION',
    actor: 'system:seed',
    details: { message: 'Database initialized with standard schema and experiment configuration' },
    previous_state: null,
    new_state: { feature_flag: 'new_checkout', status: 'running' },
    created_at: new Date().toISOString()
  };

  await db.insertAuditLog(seedAudit);
  console.log('[Seed] Database seeded successfully.');
  process.exit(0);
}

seed().catch(err => {
  console.error('[Seed] Error running seed:', err);
  process.exit(1);
});
