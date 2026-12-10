# Unified December NOXA test candidate

Stage 6: consolidate the source, not a public release. The source baseline is 83a70790e7c8ac1dd2796a332995ec04290fc90d (PR #455, Quality CI 48667619028 success). It is 577 commits ahead of main and zero behind at review; the notification candidate (#440), notification fixes (#439), December integration (#428), road-test fixes (#432) and all stages #451–455 are ancestors. The separate historical loopback QA branch #433 is not an ancestor; its measurement is recorded in the capacity gate, not required in the mobile binary. Keep stacked branches intact; do not merge main blindly or automatically submit any app.

## Critical incompatibility: backend must precede distribution
Read-only production schema inspection found no quick_manual_start column or noxa_create_quick_lobby_with_destination / noxa_start_quick_lobby RPC. New clients require these. The release includes 20261210231412_quick_lobby_manual_start.sql (local database regression previously passed). Staging is INACTIVE. Do not distribute new clients until the migration is validated on an isolated environment with production-compatible schema and old/new clients, then explicitly roll out the additive migration and verify RPC access, room starts and privacy. Old clients retain legacy first-join behavior for old rooms; old guests may not recover a manual waiting room until its host starts. Confirm mixed-version behavior.

Production migration history contains 60 entries; repository contains 61 migration files. All 60 existing migration names match, but 9 have different timestamp versions. Only the new manual-lobby migration name is absent. Matching names do not prove identical SQL. Do not blindly run db push, repair migration history, or replay historical files. Reconcile checksums/schema and explicitly validate the one pending migration. Also verify the deployed drive-route/event-route functions against the candidate (endpoint/routing checks), notification delivery and event invite scope before tester distribution. The event invitation SQL candidate outside migrations is not a shipped feature.

## Build and distribution
- One exact source branch for both platforms. Automatic Quality checks must pass for the exact build SHA. Existing production signing and application IDs retained. No paid upgrade, no auto-submit and no public release.
- The one-shot workflow checks actual Expo account usage and refuses to queue when plan is not confirmed Free, quota is exhausted/unrecognized, or an active/successful build already exists for exact SHA. It verifies platform/source/version and signed archive. No binary artifacts uploaded to public GitHub; retrieve approved EAS build via authenticated account when ready.
- Last known Android versionCode 9; iOS build 110. EAS assigns increasing versions. Prior iOS free quota exhaustion and Apple Team ID credentials warning remain possible blockers; check live build logs. Do not claim a binary exists until verified.
- Release gates still pending: hosted staging, RLS/privileged RPC advisor warnings, real road tests and 2–8 actual devices, actual notification delivery, artwork rights/coverage, full QA (stage 7), store review and owner approval (stage 8). Public-map 200-user mixed load not established; see NOXA_200_DRIVER_CAPACITY_GATE.md.

Production remains unchanged by this stage. No store upload until separate test-distribution gate passes.


## Backend remediation — 11 December 2026
Production now has the exact manual-lobby schema/function bodies from the candidate. A single guarded migration was applied (recorded by Supabase as 20261210231412), with a 3s lock timeout, 30s statement timeout and an active-quick-room precondition. All seven existing open rooms remained and no old room was converted to manual start. Both new RPCs are authenticated-only, direct client writes to drive_sessions/participants remain forbidden. Route functions drive-route v6 and event-route v11 deployed from exact candidate source; anonymous POST probes returned 401. Push functions were already current. Full candidate Quality CI 48669352030 passed. Local 36 lobby, 14 provider and 8 geometry checks passed again. Hosted staging restore failed because the account already has two active free projects. Actual authenticated device and hosted load tests remain outstanding.

### Migration history reconciliation
Production now records all 61 migration names. The ten differing timestamp prefixes are aligned in this follow-up branch to production's actual versions, with the original SQL files preserved. Eight historical SQL bodies were byte-for-byte identical after trimming, the ninth differed only in leading comments; the new manual-start migration's recorded SQL includes the additional operational preflight wrapper. The underlying SQL is identical. No remote history repair or historical replay performed. The runtime mobile source is unchanged relative to fc591ca21952702b4586a9fae9a95dcd7a9152e4; the already-running binary workflow remains tied to that immutable commit. Do not repeat db push without comparing the target environment's actual history. Other environments may need their own mapping review.

- 20260916173000_fix_crew_create_returning_rls.sql → 20260916150413_fix_crew_create_returning_rls.sql
- 20260918213000_remove_event_attendance_history.sql → 20260918210642_remove_event_attendance_history.sql
- 20260927174500_drive_together_active_cancel_guard.sql → 20260927173821_drive_together_active_cancel_guard.sql
- 20260928130000_drive_together_shared_destination.sql → 20260928154656_drive_together_shared_destination.sql
- 20260928155000_drive_together_destination_indexes.sql → 20260928154826_drive_together_destination_indexes.sql
- 20260929103000_quick_connect_friends.sql → 20260929013254_quick_connect_friends.sql
- 20261001114500_drive_together_invitation_copy.sql → 20261001090028_drive_together_invitation_copy.sql
- 20261001115500_guard_quick_drive_arrival.sql → 20261001090038_guard_quick_drive_arrival.sql
- 20261007112000_add_private_driver_broadcast.sql → 20261007085016_add_private_driver_broadcast.sql
- 20261210200734_quick_lobby_manual_start.sql → 20261210231412_quick_lobby_manual_start.sql
