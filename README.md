# ReleaseGuard AI 🛡️
> **Safe Feature Release & Experimentation Platform with Live Flagsmith Integration, Statistical Rigor & Human-in-the-Loop AI Governance**

Built for the **WeMakeDevs Flagsmith Toggle Wars Hackathon**  
**Team:** `warrior`  
**Primary Track:** Track 1 (Test Something Real)  
**Secondary Track:** Track 2 (AI Agents and Feature Flags)

**🌐 Live Demo:** https://releaseguard-ai.onrender.com  
**📂 GitHub:** https://github.com/nayanraj864-cmyk/releaseguard-ai

> ⚠️ **Database Note:** The Render free-tier PostgreSQL database (`releaseguard-db`) is scheduled to expire on **December 29, 2026**. After expiry the application will automatically fall back to the embedded ACID store.

---

## 🎯 Executive Summary

Releasing a checkout redesign directly to 100% of users creates immediate revenue risk if payment latency spikes or gateway errors occur. **ReleaseGuard AI** pairs live **Flagsmith** multivariate experimentation with **frequentist statistical guardrails** and a **Google Gemini Safety Advisor** gated by **authenticated human-in-the-loop rollback**.

---

## 🏗️ System Architecture

```
┌──────────────────────────┐        ┌──────────────────────────────────┐
│  React 19 + Vite UI      │        │  Express.js API (/api/v1)        │
│  (Vanilla CSS, Recharts) │───────▶│  • CORS + Rate Limiter           │
│  • Judge Demo Mode       │  HTTP  │  • Flagsmith SDK (Local Eval)    │
│  • Analytics & Rollback  │        │  • Statistical Engine (Wilson CI,│
│  • Checkout Sandbox      │        │    Two-Proportion Z-Test, SRM)   │
│  • Chaos Simulator       │        │  • Gemini Advisor + 8s Fallback  │
└──────────────────────────┘        │  • Operator-Gated Rollback       │
                                    └──────────┬──────────────┬────────┘
                                               │              │
                        ┌──────────────────────▼──┐        ┌──▼────────────────────┐
                        │  Flagsmith Cloud        │        │  PostgreSQL / Local   │
                        │  • SDK Eval (50/50)     │        │  ACID Persistence     │
                        │  • Edge Identities API  │        │  • checkout_events    │
                        │  • Management API PATCH │        │  • ai_recommendations │
                        └─────────────────────────┘        │  • audit_logs         │
                                                           └───────────────────────┘
```

---

## 🔬 Live Flagsmith Integration & Verification

Benchmarked against the Flagsmith **Development** environment (`Organisation: Warrior Labs`, `Project: ReleaseGuard AI`, `Project ID: 56786`, `Environment ID: 121481`):

1. **1,000-User Live SDK Benchmark** ([`backend/benchmark_1000.js`](backend/benchmark_1000.js)):
   - **Classic (Control):** 504 (50.40%)
   - **Express (Treatment):** 496 (49.60%)
   - **Origin:** `flagsmith_remote_live: 1000` (100% evaluated via `@flagsmith/nodejs`)
   - **Deterministic Consistency:** 10/10 repeated evaluations returned identical assignments.
2. **Programmatic Rollback & Restoration** (Management API `PATCH` with Feature Versioning v2):
   - Verified `enabled: false` rollback routes 100% of newly evaluated users to `classic`.
   - Verified restoration back to `enabled: true` (50/50 `classic`/`express`).
   - **Production Guard:** Automated mutations are strictly blocked if `FLAGSMITH_ENVIRONMENT_NAME` references Production.
3. **Telemetry & Trait Dispatch Boundary:**
   - `recordExperimentEvent` dispatches user traits (`event_checkout_completed`, `experiment_checkout_converted`) to Flagsmith Edge `/api/v1/identities/`. Note that Flagsmith identity traits store user attributes and are distinct from native Flagsmith Experimentation conversion charts (which require a connected analytics/conversion integration). ReleaseGuard AI computes full conversion, error rate, confidence interval, and SRM statistics directly from persisted telemetry.

---

## 🔐 Security & Governance Controls

- **Zero Secrets in Repository:** `.env` is excluded via `.gitignore`; `.env.example` contains placeholder values only.
- **Authenticated Administrative Actions:** Both `POST /api/v1/governance/approve` (live Flagsmith rollback) and `POST /api/v1/analytics/reset` require an operator identity and authorization passcode (`GOVERNANCE_APPROVAL_TOKEN` / `ADMIN_RESET_TOKEN`).
- **Single-Use Recommendations:** Approval IDs must exist in the database and be in `PENDING` state (`404` on unknown IDs, `409 Conflict` on reuse).
- **Immutable Audit Ledger:** `audit_logs` has no update/delete endpoints and is preserved across telemetry resets.
- **Network Hardening:** Origin-restricted CORS (`ALLOWED_ORIGINS`), security headers (`nosniff`, `DENY`), and sliding-window rate limiting on `/api/v1` and sensitive endpoints.

---

## 🚀 Quick Start & Production Deployment

### 1. Environment Variables
Copy `.env.example` to `.env` and populate your credentials:
```bash
cp .env.example .env
```
Required keys:
- `FLAGSMITH_ENVIRONMENT_KEY`, `FLAGSMITH_CLIENT_KEY`, `FLAGSMITH_ADMIN_API_KEY`, `FLAGSMITH_PROJECT_ID`, `FLAGSMITH_ENVIRONMENT_ID`, `FLAGSMITH_ENVIRONMENT_NAME=Development`
- `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-flash-lite-latest`
- `ADMIN_RESET_TOKEN`, `GOVERNANCE_APPROVAL_TOKEN`, `ALLOWED_ORIGINS`
- `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` (falls back to embedded ACID store if PostgreSQL is not running)

### 2. Development Mode
```bash
cd backend && npm install && npm run dev
cd frontend && npm install && npm run dev
```

### 3. Production Build & Single-Service Cloud Deployment (Render)
A ready-to-use [`render.yaml`](render.yaml) Blueprint is included for single-service deployment (Express API + built React static bundle + managed PostgreSQL):
```bash
# Build frontend static bundle & install dependencies
npm run build

# Start Express server serving API (/api/v1) + static frontend/dist
npm start
```
Verify health endpoint: `GET /health` returns database mode (`postgresql` or `embedded_acid_store`), Flagsmith connectivity, and environment status without exposing secrets.

---

## 📸 Verified Application Screenshots

- **Analytics & Rollback Charts (95% Wilson CI Error Bars, Latency Delta, Z-Test & SRM):** [`docs/screenshots/analytics_top_charts.png`](docs/screenshots/analytics_top_charts.png)
- **Full Dashboard with Immutable Audit History & Paginated Telemetry:** [`docs/screenshots/analytics_full_page.png`](docs/screenshots/analytics_full_page.png)
- **Operator-Authenticated Telemetry Reset Modal:** [`docs/screenshots/analytics_reset_modal.png`](docs/screenshots/analytics_reset_modal.png)

---

## 📚 Additional Documentation
- **Architecture, API & PostgreSQL Schema:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- **Security Policy & Credential Rotation:** [`SECURITY.md`](SECURITY.md)
- **Contributing Guide:** [`CONTRIBUTING.md`](CONTRIBUTING.md)
- **2m 30s Demo Script:** [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md)
- **Hackathon Submission Package:** [`SUBMISSION_INFO.md`](SUBMISSION_INFO.md)
- **CI Workflow:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml)

---

## 📄 License
Licensed under the [MIT License](LICENSE).

### 4. Test Suites
```bash
cd backend
node test.js                    # Unit & statistics tests
node test_integration.js        # Integration suite (7/7)
node test_browser_e2e.js        # Puppeteer E2E suite (7/7)
node benchmark_1000.js          # Live 1,000-identity Flagsmith benchmark
node benchmark_ai_5x.js         # 5x Gemini advisor latency benchmark
```

---

## ⚖️ Data Classification & Transparency
ReleaseGuard AI segregates all traffic into three explicit sources:
- **Organic (Production):** Genuine user checkout events (`traffic_source: "organic"`, `is_synthetic: false`)
- **Manual Test (Sandbox):** Interactive Checkout Sandbox sessions (`traffic_source: "sandbox"`)
- **Synthetic (Sim):** Chaos Simulator traffic (`traffic_source: "synthetic"`, `is_synthetic: true`)

AI-generated confidence scores are explicitly labeled as **uncalibrated AI heuristic confidence**, separate from frequentist **95% Wilson Score Confidence Intervals**, **Two-Proportion Z-Tests**, and **Sample Ratio Mismatch (SRM) Chi-Square Tests**.
