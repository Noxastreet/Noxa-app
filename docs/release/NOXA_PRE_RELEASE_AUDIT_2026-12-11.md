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
