# ReleaseGuard AI — Architecture, API & Database Reference

## 1. Data Flow
1. **Flag Evaluation:** Client requests `GET /api/v1/checkout/variant?identity=<id>` $\rightarrow$ `@flagsmith/nodejs` evaluates `new_checkout` (`classic` 50% / `express` 50%, deterministic per identity).
2. **Telemetry Capture:** Checkout Sandbox (`traffic_source: "sandbox"`), Chaos Simulator (`traffic_source: "synthetic"`, `is_synthetic: true`), or Production clients (`traffic_source: "organic"`) submit `POST /api/v1/checkout/event` $\rightarrow$ persisted to PostgreSQL (`checkout_events`).
3. **Statistical Engine:** `statisticsService.js` computes Wilson 95% CIs, Two-Proportion Z-Test (`α = 0.05`), Sample Ratio Mismatch Chi-Square (`α = 0.001`), and Experiment Health Score (`0–100`).
4. **AI Safety Officer:** `POST /api/v1/governance/evaluate` sends scoped telemetry to Google Gemini (`gemini-flash-lite-latest`, 8s bounded timeout with statistical fallback) and stores a `PENDING` recommendation.
5. **Human-Gated Rollback:** Operator authenticates via `POST /api/v1/governance/approve` (`GOVERNANCE_APPROVAL_TOKEN`) $\rightarrow$ Flagsmith Management API `PATCH` disables `new_checkout` in Development (`121481`) $\rightarrow$ immutable record written to `audit_logs`.

## 2. REST API Endpoints (`/api/v1`)
| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Backend, DB mode, & Flagsmith status |
| `GET` | `/api/v1/checkout/variant` | Public | Flagsmith identity variant evaluation |
| `POST` | `/api/v1/checkout/event` | Public | Record checkout telemetry event |
| `POST` | `/api/v1/simulator/generate` | Public | Generate labeled synthetic traffic (`1–200`) |
| `GET` | `/api/v1/analytics/summary` | Public | Scoped KPIs, CIs, Z-Test, SRM, Health Score, Trends |
| `GET` | `/api/v1/analytics/events` | Public | Paginated/searchable/filterable events (`10/20/50`) |
| `GET` | `/api/v1/analytics/export-csv` | Public | RFC-4180 CSV export of filtered telemetry |
| `GET` | `/api/v1/analytics/audit-logs` | Public | Immutable governance & rollback audit trail |
| `POST` | `/api/v1/analytics/reset` | `ADMIN_RESET_TOKEN` | Clears `checkout_events` only (audit preserved) |
| `POST` | `/api/v1/governance/evaluate` | Public | Runs scoped Gemini AI risk assessment |
| `GET` | `/api/v1/governance/recommendations` | Public | Lists stored AI recommendations |
| `POST` | `/api/v1/governance/approve` | `GOVERNANCE_APPROVAL_TOKEN` | Single-use human approval/rejection + Flagsmith rollback |
| `GET` | `/api/v1/governance/incident-report` | Public | Downloadable incident report (`?format=md\|json`) |

## 3. PostgreSQL Schema (`backend/database/schema.sql`)
- `experiments`: Feature experiment metadata (`exp_new_checkout_2026`).
- `checkout_events`: Immutable checkout telemetry with `is_synthetic` & `traffic_source`.
- `ai_recommendations`: Gemini assessments, statistical evidence, and approval status.
- `audit_logs`: Append-only compliance ledger of rollbacks, rejections, and resets.
