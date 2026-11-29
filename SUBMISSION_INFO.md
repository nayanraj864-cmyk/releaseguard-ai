# 📋 WeMakeDevs Flagsmith Toggle Wars Hackathon — Final Submission Package

**Project Title:** ReleaseGuard AI  
**Team Name:** `warrior` | **Organization:** `Warrior Labs`  
**Primary Track:** Track 1 — Test Something Real  
**Secondary Track:** Track 2 — AI Agents & Feature Flags  
**Submission Deadline:** November 29, 2026 at 8:00 PM IST

**🌐 Live Demo:** https://releaseguard-ai.onrender.com  
**📂 GitHub:** https://github.com/nayanraj864-cmyk/releaseguard-ai  
**🗄️ Database:** Render free-tier PostgreSQL — expires December 29, 2026 (auto-fallback to embedded ACID store after expiry)

---

### 1. Short Description
> *"Enterprise feature experimentation and AI safety platform uniting live Flagsmith A/B routing, frequentist statistical guardrails, Google Gemini incident intelligence, and human-gated rollback."*

---

### 2. Track 1 Submission: Test Something Real
- **Real Feature Flagging:** Uses `@flagsmith/nodejs` local evaluation against `new_checkout` (`classic` 50% / `express` 50%) in Flagsmith Development (`Project ID: 56786`, `Environment ID: 121481`), verified across 1,000 unique synthetic identities (504 Classic / 496 Express, 100% deterministic).
- **Statistical Rigor:** Computes 95% Wilson Score Confidence Intervals (rendered as Recharts error bars), Two-Proportion Z-Test (`α = 0.05`), Sample Ratio Mismatch Chi-Square (`α = 0.001`), Experiment Health Score (`0–100`), Historical Trends, CSV Export, and Date-Range/Source filtering (`Organic`, `Sandbox`, `Synthetic`).

### 3. Track 2 Submission: AI Agents & Feature Flags
- **Live Gemini Safety Officer:** Evaluates scoped experiment telemetry via `gemini-flash-lite-latest` (~1s latency, bounded 8s deadline + deterministic statistical fallback) to output severity, root cause hypotheses, mitigation, and `ROLLBACK_RECOMMENDED` / `CONTINUE_MONITORING`.
- **Human-in-the-Loop Governance:** AI cannot mutate flags unilaterally. Rollbacks require authenticated operator passcode (`GOVERNANCE_APPROVAL_TOKEN`), single-use recommendation IDs with concurrent mutex protection, strict Development-only (`121481`) & feature (`307374`) isolation, and immutable PostgreSQL audit logging.

---

### 4. Known Limitations & Transparency
- **Native Flagsmith Experimentation:** Flagsmith's managed warehouse connection on our Development environment is in `status: "pending_connection"` (`experiments/count: 0`). Identity traits dispatched to `/api/v1/identities/` are user attributes, not native Flagsmith Experimentation conversion metrics. All statistical analytics are computed by ReleaseGuard AI's verified PostgreSQL telemetry engine.
- **Financial & Rollout Projections:** Business Impact (AOV revenue at risk, daily savings) and Progressive Rollout (`5%–100%`) values are read-only estimates derived from observed/synthetic experiment data.
- **AI Confidence Scores:** Displayed explicitly as model-reported (uncalibrated) confidence alongside calibrated frequentist confidence intervals.

---

### 5. Future Roadmap
1. Connect a dedicated warehouse (ClickHouse / PostgreSQL warehouse sync) to activate Flagsmith native `$flag_exposure` conversion charts.
2. Multi-flag experiment scheduling and Slack/PagerDuty incident webhook alerts.
3. Role-based SSO (OIDC) for operator approvals.

---

### 6. Likely Judge Q&A
- **Q: Why is Flagsmith indispensable here?**  
  *A: Without Flagsmith, ReleaseGuard AI cannot partition user traffic, evaluate deterministic identity variants, or execute remote Management API rollbacks.*
- **Q: Can Gemini accidentally turn off Production?**  
  *A: No. Gemini only writes a `PENDING` recommendation. Execution requires an authenticated operator passcode, and `assertNonProductionEnvironment()` blocks any environment except Development (`121481`).*
- **Q: How do you prevent misleading conclusions on small samples?**  
  *A: We use Wilson Score intervals instead of Wald intervals, display an insufficient-data warning below 30 sessions/variant, and run SRM Chi-Square (`p < 0.001`) to detect bucketing skew.*
