# December pre-release audit — 11 December 2026

This branch builds on the migration-history reconciliation (b4e8620), not on an independently rebuilt mobile candidate.

## Changes
- Group Drive re-invitation, expired/old draft handling, request/subscription isolation and localized errors.
- Private vehicle covers: separate non-public bucket, owner- and vehicle-linked read policy, deletion-only metadata visibility, signed display URLs, cleanup confirmation and safe handling of an unconfirmed privacy rollback.
- Account-deletion cleanup includes the private bucket.
- React hook dependencies, notification retry behavior, navigation live-activity scalars and translated alerts. TypeScript and ESLint pass (0 errors, 0 warnings).
- The isolated PGlite storage test simulates the Storage operation context and confirms that other users cannot read or delete an unlinked object. It does not replace a real Storage API test.
- Regression contracts now check the translated search dependency and the shared two-bucket cleanup helper without dropping ownership or confirmed-deletion requirements.

## Production inspection (read only)
NOXA production healthy at inspection; staging inactive. Zero public tables without RLS and zero public SECURITY DEFINER functions executable by anon. All 52 public SECURITY DEFINER functions executable by authenticated have explicit search_path; 51 reference auth.uid(), the remaining noxa_is_crew_public returns only a boolean indicating whether a crew is public (false for missing/private). This is a privilege inventory and limited source inspection, not proof of correct authorization of every RPC. Security advisor warnings concerning privileged authenticated RPCs, extension placement and leaked password protection remain. No private vehicle rows with public-bucket URLs were found in the inspection. Both new migration versions 20261211001414 and 20261211001753 are absent from production; the private bucket is not yet deployed. The production storage.allow_only_operation helper exists. Its actual API behavior must be verified before distribution.

## Release gate
Do not distribute a client from this branch until its exact source passes GitHub Quality, the new migrations and account-delete function have been staged and verified, real Storage upload/read/delete and public/private transitions are tested, old-client compatibility is established, and the required physical road, multi-device and notification checks pass. No production changes, paid upgrades, main merge, or store upload were made during this audit. Preserve the existing immutable build candidate and recheck free build quota before creating another binary.

## Follow-up — public-to-private cleanup
Production storage policy inspection found no SELECT policy for the existing public vehicle-images bucket. The pending migration now grants owner-scoped metadata access only during storage.object.delete_many for that bucket as well. Supabase Storage permissions documentation confirms that remove() requires SELECT and DELETE and identifies the operation name. Expanded local PGlite test covers the old public object deletion, no public-bucket listing, and cross-owner denial. This is not a real hosted Storage API test; production remains unchanged.

## Compatibility gate
Read-only production count: 15 vehicles, zero private rows. The new constraint prevents legacy clients from setting a photographed vehicle private with a public cover or exposing a private reference. Ordinary public vehicles and private vehicles without covers continue to work. Legacy clients must update for photo visibility changes; their private photo display is not compatible with private:// references. This is a deliberate fail-closed behavior, not full old-client feature parity. The isolated test now exercises both directions of actual byte copying, legacy update rejection, and cross-owner references. Do not deploy before the new tests pass. Previous free quota log (December 10): Android 12 remaining before previous build, iOS 0. No new builds authorized until current quota is verified.

## Production follow-up · 13 December 2026

Supersedes the pending deployment notes above. The combined mobile source is d5c4083101efee00c77be53111b44c549d744aaa (#465). Keep its binary identity unchanged. This follow-up only aligns migration names, QA references and the deployment record.

- The original invitation function and participant trigger matched the bodies in the earlier phase 1 and manual lobby migrations. Both definitions were restored successfully in an isolated database and the new versions reapplied. All 37 quick-flow checks passed.
- A local transaction rollback restored the prior storage schema counts. All 17 storage scenarios passed after reapplication. The unchanged Storage API fixture and SQL had passed in isolated CI run 48910398059.
- Production recorded pre_release_audit_fixes at 20261213170000 and private_vehicle_image_storage at 20261213170051. Only the timestamps changed relative to the original files. The hosted statements include additional read-only preconditions and transaction-local timeouts before the exact SQL. Do not replay these migrations. Map versions separately for any other environment.
- Verified both function bodies, no anonymous execution, authenticated invocation of the response RPC only, a non-public bucket, five authenticated policies, a validated visibility constraint and 15 vehicle records before and after deployment. No existing files were moved. The live delete-account v5 source and import map match the candidate, with JWT verification enabled. The only change from v4 adds the private bucket to cleanup.
- If a regression appears, stop distribution. The prior invitation and participant definitions are individually recoverable from 20261210231412 and 20260819080201 respectively. Restore only reviewed functions and their permissions in a forward migration. Preserve private objects, access restrictions and cleanup for any existing references. Never revert to public photo URLs. Do not replay historical migrations or restore v4 with unhandled private objects.
- Production user flows, signed-device behavior and store eligibility require independent checks. No real account deletion was performed.
