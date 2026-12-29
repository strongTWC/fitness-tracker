# Supabase

- `migrations/` รันตามลำดับเลข ใน SQL Editor ของโปรเจกต์ Supabase
- `tests/` ทดสอบ RLS บน PostgreSQL ท้องถิ่น ไฟล์ `shim_*.sql` จำลอง schema `auth` และ `storage` ของ Supabase เท่านั้น ไม่ใช่ migration จริง

ลำดับการรันทดสอบ (บนฐานข้อมูลทดสอบว่าง):
1. `tests/shim_auth.sql` (จำลอง schema auth และ role anon/authenticated)
2. `migrations/0001_init.sql`
3. `tests/shim_storage.sql`
4. `migrations/0002_profile_avatar.sql`
5. `migrations/0003_own_data_only.sql`
6. `migrations/0004_ai_data_foundation.sql`
7. `tests/rls.test.sql`, `tests/avatar.test.sql` และ `tests/groups.test.sql`


## Phase 1 — Round schema reconciliation (0005–0006)

`0005_group_management.sql` already exists in source but was not installed on
production at the read-only audit. The app's group-management controls remain
disabled unless both the build flag and the server capability are enabled.
`0006_group_round_start.sql` records the private, group-specific round cutoff
already present in production. It creates it on a clean database, or validates
and retains an existing compatible table and all its rows. It restores the
same existing leaderboard contract: members only, three returned columns,
zero-score members included, Thailand calendar boundaries, and an optional
cutoff for each group/month. It does not seed any actual round, private group
ID, member, score, or check-in, and it does not add an owner reset RPC.

### Local QA only

On a **new disposable** PostgreSQL database (never the production URL), run
the existing steps 1–6 above, followed by:

1. `migrations/0005_group_management.sql`
2. `migrations/0006_group_round_start.sql`
3. `tests/rls.test.sql`, `tests/avatar.test.sql`, `tests/groups.test.sql`
4. `tests/rounds.fixture.sql` (synthetic users/groups/check-ins)
5. `tests/rounds.test.sql` (assertions; rolls back its own operations)
6. Reapply **only 0006** and rerun `tests/rounds.test.sql` to check data
   preservation and repeatability. `0005` is a one-time migration.

Use `psql -v ON_ERROR_STOP=1 -f <file>` for each file. Set a connection to the
disposable database explicitly; test fixtures never belong in production.
For the live-drift upgrade simulation, use an independent disposable database:
apply 0001–0004, recreate the audited manual round schema, seed the fixture
and capture the pre-existing rows; then apply 0005 and 0006 and compare the
rows before/after. Reject incompatible pre-existing columns, constraints or
policies instead of altering them silently.

### Production release gate (not part of the current PR)

- Obtain explicit Owner approval for migration execution, separately from
  merge approval. Take a recoverable backup of the actual database and
  record the exact migration history, table shape, RPC definitions and grants.
- Compare actual live schema and RPC definitions to the audited versions.
  Stop if any conflicting change exists; the guard is not a substitute for
  release preflight. Run in a quiet window, with the lock/statement timeouts
  defined in 0006, never run destructive reset or baseline migrations against live.
- Apply 0005 only if its four functions are absent, then 0006. Record the
  actual applied migrations through the supported Supabase migration workflow.
  Do not mark unexecuted or unverified migrations as applied.
- Verify authenticated member/outsider access, no direct round-table access,
  existing round cutoff(s) and aggregate/personal scores unchanged; do not
  create test check-ins for real users. Reconcile operational data separately.
- No automatic change to the build flag `VITE_GROUP_MANAGEMENT_ENABLED`.
  Enabling group-management UI is a separate approval. 0005 can delete only
  owned groups with exact name confirmation; a deliberate group deletion also
  cascades its own cutoff rows via 0006 but does not delete personal check-ins.
- If preflight or execution fails, stop and inspect; 0006 is transactional.
  Recovery for a successfully committed migration requires an approved
  restoration plan, not dropping the round table (which would lose cutoffs).

A schema-only replay is not a backup of the production database: the current
live round cutoff and separately approved active gym rows are operational data
and must be retained by backup/restore. None of that private or operational
data is written by this migration. No scoring, monthly-goal, anti-cheat,
avatar, group transfer or account-delete behavior is changed in Phase 1.


## Phase 2 — Fair Play (0007; default OFF)

See [the approved design and test matrix](../docs/phase-2-fair-play.md).
The migration adds the private shared check-in implementation, a versioned
check-in RPC and read-only status RPC. It retains the old RPC until activation;
the new client's fallback is only for an explicitly missing v2 RPC, never a
validation error. Existing points, visits, round cutoffs and score calculations
are not updated. Successful later visits on the same Bangkok date are logged
with 0 base/bonus points once the rule is active.

### Testing
- Apply the existing baseline/test shim sequence and 0005–0006 on a **new
  disposable database**. Seed `tests/rounds.fixture.sql` before 0007 and compare
  check-in data fingerprints before/after migration.
- Apply `migrations/0007_fair_play.sql`. Its `fair_play_starts_at` setting is
  a JSON null (OFF); an unexpected existing setting or private schema aborts
  the migration instead of enabling unknown configuration.
- Run the existing RLS, avatar, groups and round tests and then
  `tests/fair_play.test.sql`. All test fixtures are synthetic; the fair-play
  tests roll back. Before the separate concurrency test use a new disposable
  native PostgreSQL database named `fitcheck_fairplay_test` with 0001–0007
  installed (never production). The concurrency fixture persists only in that
  disposable database and both its RPC transactions commit to prove locking.
- `tests/fair_play_concurrency.mjs` uses pg@8.16.3; install/copy the script
  in an isolated test folder rather than adding a production dependency.
  Set `FITCHECK_TEST_HOST=127.0.0.1` (or `FITCHECK_TEST_SOCKET=/tmp/...`),
  `FITCHECK_TEST_PORT`, and `FITCHECK_TEST_USER`; remote hosts are refused.
- Run `node --test tests/*.test.mjs`, `npm run build` and
  `npx --no-install tsc --noEmit`. Native concurrency proof uses separate
  READ COMMITTED sessions, as the REST API does; the server day is derived
  from a timestamp captured after the lock, not from browser time.

### Release / rollback gates (not approved yet)
1. Merge approval is separate from database migration approval. Use the
   supported migration workflow for 0007 only and log it; do not push/replay
   0001–0006. Verify recoverable backup, actual migration history, baseline
   RPC and app_settings before applying. Keep the start setting null.
2. Deploy the compatible new frontend while Fair Play remains OFF; verify
   both legacy and v2 RPCs plus real signed-in desktop/iOS GPS in multiple
   gyms. Status, error and daily-cap copy must reflect server behavior.
3. Obtain a separate approval for exact future Bangkok midnight activation
   date. Only an authorized admin may set the start value to an ISO timestamp
   with time zone (e.g. midnight in +07:00, not a date-only value). The old
   RPC rejects check-ins after that instant, so confirm updated clients
   before enabling. No automatic activation or competition reset.
4. Confirm daily cap and existing group/personal counts thereafter. If a
   rollback is required, stop and agree a remediation plan before changing
   the setting: turning the feature OFF restores legacy awarding for future
   calls, and doing that during a day could permit extra points. Never
   delete or recompute actual check-ins.

GPS quality is browser-reported, not tamper-proof. No raw GPS telemetry is
stored. This is not proof that a user exercised, and does not add tracking,
check-out or device fingerprinting.
