# Security Policy — ReleaseGuard AI

## Security Controls
- **No Unauthenticated Mutations:** `POST /api/v1/governance/approve` and `POST /api/v1/analytics/reset` require independent 32-byte operator tokens (`GOVERNANCE_APPROVAL_TOKEN` and `ADMIN_RESET_TOKEN`) and fail closed (`503`/`401`) if unconfigured or invalid.
- **Single-Use & Concurrency-Safe Approvals:** Recommendation IDs are verified against the database (`404` if unknown, `409` if already resolved) and guarded by an in-memory mutex against concurrent replay races.
- **Strict Environment & Feature Isolation:** Flagsmith Management API mutations are blocked (`SECURITY BLOCK`) unless `FLAGSMITH_ENVIRONMENT_NAME` is non-production, `FLAGSMITH_ENVIRONMENT_ID === '121481'`, and `featureId === 307374`.
- **Immutable Audit Ledger:** Governance actions (`audit_logs`) have no update or delete APIs and are preserved across telemetry resets.
- **Network Hardening:** Origin-restricted CORS (`ALLOWED_ORIGINS`), sliding-window rate limiting, 100KB JSON body limits, and `X-Content-Type-Options: nosniff` / `X-Frame-Options: DENY` headers.

## Credential Rotation Procedure
If any credential is exposed in logs, screenshots, or transcripts:
1. **Flagsmith SDK Key (`FLAGSMITH_ENVIRONMENT_KEY`):** Create a new server-side key in Flagsmith Environment Settings -> Keys, update `.env` / Render env vars, restart and verify `GET /health`, then revoke the old key.
2. **Flagsmith Management API Key (`FLAGSMITH_ADMIN_API_KEY`):** Create a new Service Account token, update `.env`, verify read-only `GET`, then revoke the old token.
3. **Google Gemini API Key (`GEMINI_API_KEY`):** Generate a new key in Google AI Studio, update `.env`, verify `/api/v1/governance/evaluate`, then delete the old key.
4. **Operator Tokens (`ADMIN_RESET_TOKEN`, `GOVERNANCE_APPROVAL_TOKEN`):** Rotate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
