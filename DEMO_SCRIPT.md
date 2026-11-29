# 🎬 ReleaseGuard AI — 2m 30s Competition Demo Script
**WeMakeDevs Flagsmith Toggle Wars Hackathon**  
**Team:** `warrior` | **Primary Track:** Track 1 (Test Something Real) | **Secondary Track:** Track 2 (AI Agents & Feature Flags)

---

### [0:00 – 0:20] 1. Problem Statement
- **Screen:** Landing view (`Judge Demo Mode`), pointing to the top status banner (`new_checkout` — `Live in Development`, `50% Classic / 50% Express`).
- **Narration:**
  *"Shipping a new checkout flow directly to 100% of shoppers is risky—one payment timeout or latency spike can tank conversion before anyone notices. Staging can't catch real payment gateway degradation, so we test safely in production using Flagsmith."*

### [0:20 – 0:45] 2. Live Flagsmith Routing & 3. Classic vs Express Checkout
- **Screen:** Click **Step 1: Test Live 50/50 Flagsmith Routing**, then briefly switch to **Checkout Sandbox** to resolve an identity and show Classic vs Express UI.
- **Narration:**
  *"ReleaseGuard AI evaluates the `new_checkout` multivariate flag via the official `@flagsmith/nodejs` SDK, deterministically routing 50% of identities to Classic Control and 50% to Express 1-Click Treatment. In our 1,000-identity benchmark, Flagsmith delivered a 50.4% / 49.6% split with 100% deterministic consistency. Manual sandbox tests are tagged `Manual Test (Sandbox)` so they never pollute production metrics."*

### [0:45 – 1:10] 4. Synthetic Payment Failure Injection & 5. Statistical Anomaly Detection
- **Screen:** Click **Step 2: Inject Payment Failures (35% Spike)**, then open **Analytics & Rollback**.
- **Narration:**
  *"Let's inject 30 synthetic sessions with a 35% Express payment timeout spike—strictly tagged `is_synthetic: true`. In Analytics & Rollback, we can scope metrics across All, Organic, or Synthetic sessions. Our statistical engine computes 95% Wilson Score confidence intervals shown as error bars, separates Conversion Z-Test p-values from Sample Ratio Mismatch Chi-Square p-values, and tracks exact latency deltas."*

### [1:10 – 1:45] 6. Live Gemini Recommendation & 7. Human-Approved Rollback
- **Screen:** Click **Analyze Metrics with Gemini AI** (or Step 3 in Judge Demo Mode), show the `Google Gemini — Live AI` (`gemini-flash-lite-latest`) badge and `ROLLBACK_RECOMMENDED` (`CRITICAL`), then enter the operator passcode to authorize rollback.
- **Narration:**
  *"Our Gemini Safety Advisor analyzes the scoped telemetry in roughly one second and issues `ROLLBACK_RECOMMENDED` with `CRITICAL` risk. Crucially, the AI cannot touch feature flags unilaterally: the backend enforces an authenticated operator passcode, single-use recommendation IDs, and a strict guard restricting mutations to the approved Development environment."*

### [1:45 – 2:10] 8. Safe Classic Fallback & 9. Immutable Audit History
- **Screen:** Click **Verify Safe Classic Fallback** (Step 5) and scroll to the **Immutable Rollback & Governance Audit History** panel in Analytics & Rollback.
- **Narration:**
  *"Once approved, ReleaseGuard calls the Flagsmith Management API to disable `new_checkout`. Every newly arriving customer seamlessly falls back to Classic checkout with zero downtime, while the approval, actor, and state transition are permanently recorded in our immutable audit ledger."*

### [2:10 – 2:30] 10. Project Impact
- **Screen:** Full dashboard overview.
- **Narration:**
  *"ReleaseGuard AI turns feature flags into an active revenue guardrail: Flagsmith provides the deterministic experimentation and rollback control plane, frequentist statistics prevent false positives, and human-gated Gemini AI catches anomalies in seconds. Thank you!"*
