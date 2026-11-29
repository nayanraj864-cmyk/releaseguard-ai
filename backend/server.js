require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const db = require('./database');
const flagsmithService = require('./services/flagsmithService');
const apiRoutes = require('./routes/api');

const app = express();
const PORT = process.env.PORT || 5001;

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// CORS restricted to configured origins
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://127.0.0.1:5173,http://localhost:5173')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Allow same-origin / server-to-server / CLI requests with no Origin header, or whitelisted origins
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`CORS blocked origin: ${origin}`));
  },
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '100kb' }));

// Lightweight in-memory sliding-window rate limiter
function createRateLimiter({ windowMs, maxRequests, name }) {
  const hits = new Map();
  return (req, res, next) => {
    const key = `${req.ip || 'unknown'}:${name}`;
    const now = Date.now();
    const timestamps = (hits.get(key) || []).filter(ts => now - ts < windowMs);
    if (timestamps.length >= maxRequests) {
      return res.status(429).json({
        success: false,
        error: `Rate limit exceeded for ${name}. Please retry shortly.`
      });
    }
    timestamps.push(now);
    hits.set(key, timestamps);
    next();
  };
}

const generalLimiter = createRateLimiter({ windowMs: 60 * 1000, maxRequests: 180, name: 'api' });
const sensitiveLimiter = createRateLimiter({ windowMs: 60 * 1000, maxRequests: 25, name: 'sensitive' });

app.use('/api/v1', generalLimiter);
app.use('/api/v1/governance', sensitiveLimiter);
app.use('/api/v1/analytics/reset', sensitiveLimiter);

// API Versioning: /api/v1
app.use('/api/v1', apiRoutes);

// Health check endpoint (never exposes secrets)
app.get('/health', async (req, res) => {
  const flagsmith = await flagsmithService.testConnection().catch(() => ({ connected: false }));
  res.json({
    status: 'healthy',
    service: 'ReleaseGuard AI Backend',
    version: '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    flagsmithEnvironment: process.env.FLAGSMITH_ENVIRONMENT_NAME || 'Development',
    databaseMode: db.isPostgres ? 'postgresql' : 'embedded_acid_store',
    flagsmithConnected: Boolean(flagsmith.connected),
    timestamp: new Date().toISOString()
  });
});

// Serve built frontend in production if dist exists
const distPath = path.resolve(__dirname, '../frontend/dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api/')) {
      return res.sendFile(path.join(distPath, 'index.html'));
    }
    next();
  });
}

async function startServer() {
  await db.init();
  app.listen(PORT, () => {
    console.log(`[ReleaseGuard AI Server] Running on http://localhost:${PORT}`);
    console.log(`[ReleaseGuard AI Server] API routes available at http://localhost:${PORT}/api/v1`);
  });
}

startServer().catch(err => {
  console.error('[ReleaseGuard AI Server] Failed to initialize:', err);
  process.exit(1);
});
