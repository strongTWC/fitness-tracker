# Phase 2 Fair Play — QA evidence

Scope: feature branch only. No network calls to production Supabase, no real
check-ins, no production settings, no merge/deploy requested. All DB rows
and accounts used in tests were synthetic.

## Verified execution

| Check | Result |
|---|---|
| JS unit/regression | PASS — 30/30 (25 existing + 5 Fair Play) |
| Vite build and TypeScript | PASS — production-mode build and tsc --noEmit |
| PostgreSQL 17.5 (PGlite) | PASS — clean baseline, 0007, existing RLS/avatar/groups/round suites, Fair Play suite |
| Native PostgreSQL 17.12 | PASS — clean database, 0001–0007, existing RLS/avatar/groups/round tests, new Fair Play tests |
| Historical migration integrity | PASS — 7 synthetic pre-0007 round fixture rows and fingerprint identical before/after |
| Concurrent actual DB sessions | PASS — FP04; second session observed waiting on per-user advisory lock; two different valid visits committed, 2 rows, one scoring award, 20 PTS total |
| Default OFF, scheduled future activation, legacy gate | PASS — SQL tests; legacy requests work pre-activation and fail explicitly once active |
| GPS accuracy and auth boundaries | PASS — SQL rejection for null, zero, negative, NaN, infinity, >100 m; 100 m accepted when within active gym radius. RLS/ACL and private helper denied to clients. |
| UI fallback / freshness logic | PASS — JS tests; exact missing RPC fallback only, no fallback for network/validation/auth errors |
| Bangkok midnight | PASS for timestamp boundary and server-calendar expressions; actual wall-clock midnight crossing in production is UNVERIFIED |
| Mock signed-in browser UI | PASS — headless Chromium 158, 390px and 1440px: +20 first visit; +0 subsequent visit; weak/stale GPS retry; correct rules text; no page/JS console errors. All API requests mocked. |
| Real device / GPS | UNVERIFIED — real iOS Safari and indoor GPS require field testing; screenshot capture timed out in the headless environment, so no screenshots are claimed. |

## Release judgement
GO for code review on feature branch only. NO-GO for actual Fair Play
activation until the compatible frontend is deployed and real signed-in browser
and GPS QA are verified, exact future Bangkok midnight is approved, and
backup/production preflight passes. Existing round scores must be preserved.
If rollout is interrupted, keep `fair_play_starts_at` null; do not reset or
recalculate historical visits or turn off an already-active cap mid-day without
a separate remediation decision.

Notes: native tests used temporary PostgreSQL 17.12 on loopback only,
stopped afterward. Supabase CLI 3.8.0 could not load its Linux binary in
this environment, so the source follows this repository's numbered migration
convention; no CLI migration was executed against remote.
