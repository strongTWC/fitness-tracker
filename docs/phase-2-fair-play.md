# FitCheck Phase 2 — Fair Play (proposal / not implemented)

Status: **Draft for Tong's approval of business rules**. Base: PR #55, `466c999e7bdf095e4cf9130e4f401b4ab0d0fefa`. This is a feature-branch design, not a migration or deployment. No live user data in this document.

## Verified baseline (source + Phase 1 production QA)
- `check_in(text,double precision,double precision)` is callable by authenticated users; validates active gym and actual server-calculated distance against the configured 150 m radius. Client reports latitude/longitude.
- `checkins_one_per_gym_per_day` enforces one entry per **user/gym/Bangkok day**, not one scoring visit per day. Each accepted visit currently awards 20 base points.
- Streak bonus +10 is claimed once per account after 3 distinct consecutive Bangkok dates (`profiles.first_bonus_claimed`).
- App obtains a high-accuracy position but sends only coordinates to RPC, not reported accuracy. Its location request can use a cached result up to 10 seconds old.
- Group/personal leaderboard sums stored points + bonus. Migration 0006 preserves each group round cutoff. Preserve those contracts and all previous rows.

## Proposed rules — approval gate before implementation / activation
| Case | Proposed behavior |
|---|---|
| First eligible visit of a Bangkok day | +20 base PTS |
| Another eligible visit, different gym, same day | Log visit, +0 PTS; not a failure |
| Repeat at same gym/day | Existing duplicate rejection |
| First three consecutive dates | Retain existing lifetime +10 streak eligibility; never award twice |
| Midnight ICT | Day resets at 00:00 Asia/Bangkok, independently of browser timezone |
| Prior history and active round | No recalculation, updates, deletion or reset; announce new scoring effective date |
| Location | Verified gym within server-configured 150 m radius; proposed reported accuracy >0 and ≤100 m; fresh GPS request (maximumAge=0); retry on weak or denied position |
| Anti-spoof | Client coordinates and accuracy are not trusted proof of presence; this is quality validation and score-abuse reduction, not a GPS spoofing guarantee |

Recommended activation: next agreed Bangkok calendar day or next competition round, not retroactively and not midway through a day. Confirm with Tong before any live rollout. Same cap applies across all groups and personal points; a visit can still appear in history/calendar even at 0 PTS. No additional check-out or payment service.

## Physical model / implementation contract
- Keep `checkins`, existing gym/day uniqueness, user/time index, point constraints and existing leaderboards. Do not add an everything-is-a-string table or denormalized scoreboard.
- Guard every scoring write path through a common private server function. Per-user transaction-level advisory lock before the daily eligibility query; use one server timestamp captured after lock, derive Bangkok date from it and insert the same timestamp. This prevents simultaneous visits in different gyms from both earning the daily award, including around midnight.
- Use bounded date predicates `created_at >= start AND created_at < end` on existing user/time index instead of applying date casts in the index predicate query. A legitimate first scoring visit gets 20; later accepted visits insert points=0, bonus=0. Bonus check stays atomic and is evaluated for a scoring visit only. Existing data with historical multi-gym awards remains valid.
- Design a versioned RPC `check_in_v2(p_gym_id, p_lat, p_lng, p_accuracy_m)` with same response fields + optional daily-limit reason. Validate missing, non-finite, negative, excessive or invalid reported accuracy and coordinates server-side, and return precise, Thai-friendly error keys. Never persist raw location or reported accuracy for this phase.
- Old client compatibility: additive RPC + safe default configuration before enabling the rule; legacy and v2 must route through a common core. At the approved activation, legacy clients must not bypass new GPS checks or award cap: reject with explicit update-required message or block scoring; use feature gate verified before activation. Do not silently fallback after a genuine validation error. Staged rollout and exact activation strategy must be tested before production.
- All SECURITY DEFINER writes validate `auth.uid()`, set empty search_path, qualify relations and revoke unintended PUBLIC/anon EXECUTE; keep private core uncallable by clients and RLS/direct-write denial intact. Do not expose raw coordinates, admin keys or more profile data.
- Keep user-facing UI consistent: show `วันนี้รับคะแนนครบแล้ว ยังบันทึกการเข้ายิมได้` for a successful +0 visit and `ตำแหน่งไม่แม่นยำ ลองเปิด Precise Location แล้วขอพิกัดใหม่` on quality failure. Update the rules sheet only when feature is active.

## Acceptance tests (disposable local PostgreSQL + UI, synthetic data only)
| ID | Scenario | Expected |
|---|---|---|
| FP01 | First visit, valid coords, 30 m reported accuracy | 20 PTS, one row |
| FP02 | Second different gym same ICT day | 0 PTS, second row, no extra bonus |
| FP03 | Same gym/day retry | Already checked in, no new row |
| FP04 | Concurrent two-gym requests | exactly one 20 PTS award; both valid rows |
| FP05 | Requests at 23:59:59 and 00:00 ICT | two scoring days |
| FP06 | Browser time zone different from Bangkok | same server day result |
| FP07 | Three consecutive days with several gyms | one lifetime +10 bonus only, no duplicate streak |
| FP08 | Current history contains multiple earlier awards | hashes and stored historical rows unchanged |
| FP09 | New rule before vs after approved effective time | consistent legacy/new behavior; no mid-day split |
| FP10 | Null, NaN, infinity, ≤0 or >100 m accuracy | rejected under active rule, no writes |
| FP11 | 100 m accuracy vs >100 m | boundary accepted/rejected respectively if distance valid |
| FP12 | Gym outside radius, inactive, nonexistent | rejected, no points |
| FP13 | Fresh GPS denied/timeout/weak indoors | visible retry, no false success |
| FP14 | Anonymous or user direct insert/update | denied; no score forged |
| FP15 | Legacy RPC after activation | cannot bypass cap or quality gate |
| FP16 | v2 unavailable before migration | safe legacy behavior before activation; no fallback on validation errors |
| FP17 | Member/outsider leaderboard and group cutoffs | existing member-only contract, round remains intact |
| FP18 | Activity history + Calendar + Leaderboard | multiple valid entries displayed; only actual stored PTS summed |
| FP19 | Migration with real-like fixture and rollback rehearsal | existing rows/score hashes unchanged; no tests against production |
| FP20 | Mobile/Safari and Desktop Chrome | Thai errors, accessible controls, no console error; real GPS test separately |

## Release gates
1. Approve rules, then implement on feature branch and submit test evidence. No merge or production schema modification.
2. Review migration/source, regression and rollback approach locally; confirm compatible feature rollout.
3. Before explicit production activation, repeat verified backup and preflight; preserve all checkins, cutoff and points. No reset, no bulk backfill, no change to group management UI flag.
4. Separate approval for merge, production migration/feature gate, activation date and rollout.

### Outstanding choices
- Daily visits after cap: recommend preserve log at 0 instead of rejecting visit.
- GPS: recommend 100 m quality threshold initially; field-test indoor locations before final activation.
- Bonus: retain once-per-lifetime until explicitly approved otherwise.
- Rule start: propose next agreed round/date; no existing-round reset.

## Scope exclusions
No account/profile deletion behavior, ownership transfer, new avatar access, monthly goals, group management activation, device fingerprinting, tracking actual movement, paid map service or automated monitoring. Future impossible-travel checks must not falsely penalize genuine visits and require separate privacy/design approval.
