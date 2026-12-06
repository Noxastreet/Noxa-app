# NOXA December release gate — iOS first, Android next

Target: submit iOS 1.0 to App Review by 13 December 2026, contingent on the gates below. Apple approval is a separate event. No new feature scope.

## Evidence at preparation
- Candidate app source: 6d5cd68782226c57a40b4ce1028fedf1122b1934, all seven audit/capacity stages, PR #428. Quality runs 47638775011 and 47635902679 succeeded.
- Candidate build-only workflow added in d416525bba0d18c6dea0b67eff0770fd626a07db. A workflow file is not proof of an EAS build or upload; record the actual workflow run, EAS build ID, signed IPA build number, EAS submission ID, Apple processing state and both beta group assignments.
- Current production Supabase was Free and staging INACTIVE at last verified audit. Offline 200-driver simulation passed; real mixed-load backend and device acceptance still outstanding.
- Earlier rejection was build 89: photo usage purpose, privacy/consent, age rating and blocking. See October remediation. Its manual-only Quick Drive instructions are outdated for the December candidate.
- No production App Review submission, App Store metadata edits, plan purchases, production migrations or public release are implied by this document.

## P0 — Internal and External TestFlight
- [ ] Verify signed IPA matches bundle com.karaketidis.noxa and App Store Connect app 6811355257; record actual version/build number and source SHA. Validate native photo/background permission strings.
- [ ] Upload exact IPA once, wait for Apple processing. Assign the same processed build to existing Internal group and existing External group. Do not select an untested build for production review. External beta may require Beta App Review.
- [ ] A and B on separate physical phones: sign-in, onboarding, profile, garage, photo picker/gallery, navigation, localization EN/RU/EL, events/crews. Verify iPad layout because supportsTablet is true.
- [ ] Quick Drive with opt-in unchecked: joining/creating alone does not share; local navigation remains usable. With opt-in checked, only after active verified membership and OS permission, show sharing indicator after publication. Refusal or expired intent does not auto-share. Manual Share remains available.
- [ ] Background/screen lock, poor GPS, network loss/reconnect, stop without leaving, leave, host end, block/unblock, sign-out, switch account, long waiting (>10 min) and cold restart. No outsider may receive exact location. Test stale markers and cleanup.
- [ ] Test 200 real authenticated synthetic connections on isolated staging, with dense public map plus 25 eight-person groups. Measure quotas, delivery delay, database latency, RLS isolation, battery and native FPS. See NOXA_200_DRIVER_CAPACITY_GATE.md. No production stress. Do not promise capacity or purchase plans without measurement.
- [ ] Check crash logs, regressions, permissions and privacy. Fix P0 failures, rebuild once if necessary.

## P0 — App Store Connect checklist
- [ ] Current 18+ rating, privacy nutrition label (including actual photo and precise location collection), privacy/support URLs, account deletion, reporting/blocking and UGC moderation, current screenshots, review contact and test credentials for two accounts.
- [ ] Open the public policy from a real device; this review environment could not confirm the live page. No assumptions about current published copy.
- [ ] Confirm DSA trader status and encryption answers match actual implementation, not stale metadata.
- [ ] Confirm current App Review requirements and native device acceptance. Select exact approved build and submit for review only after gates; release manually after approval if desired.

### Draft App Review Notes — not submitted; verify on the actual binary before use

NOXA is an 18+ car and motorcycle community app. A user can choose photos for a profile, garage vehicle, post, crew or event. Location is optional and separate from account sign-in. Personal Live Drive requires a deliberate audience choice and consent; Ghost/Stop ends the session. In Quick Drive (Drive Together), creating a room and accepting an invitation alone do not share GPS. A separate optional unchecked control permits automatic sharing for that specific trip once it is active and the required system permissions are granted. A visible indicator informs the user when sharing begins. Users can stop sharing while staying in the trip. Planned Group Drive retains its separate manual sharing screen. Only authorized active participants can receive the group location. Users may refuse or revoke consent and use non-location features.

Reviewers can use two test accounts supplied in App Store Connect to create a trip, accept the invitation, compare opt-in and opt-out, start, stop and finish a trip. Report/block a driver from their profile safety menu; manage blocked users in Settings > Privacy & Safety. Privacy Policy: https://noxastreetapp.com/privacy.

Do not commit passwords or send unverified claims. Prior rejection required clear optional consent; explain the explicit per-trip checkbox and confirm native behavior before submitting.

## P1 — Android immediately after iOS submission, not after approval
- [ ] Verify Play Console account type, creation date and verification status. New personal accounts created after 13 Nov 2023 generally need 12 continuously opted-in closed testers for 14 days before applying for production access.
- [ ] Build native Android preview for real device QA; check effective target API against current Play requirement (do not infer from Expo version). Existing application ID com.karaketidis.noxa. Build signed AAB with store profile after fixes. Check versionCode, signing and Play App Signing.
- [ ] Google sign-in, GPS/background service, permission refusal, navigation, photo selection, notification channels, hardware back, edge-to-edge, small screens and low-memory device. Verify actual Android behavior before production.
- [ ] Background location declaration with prominent disclosure, explicit consent before runtime permission, reviewer video on Android device showing core feature and refusal path; fill Data Safety, deletion URL, content rating, app access, screenshots, store text and required tester evidence.
- [ ] Internal testing then closed testing as applicable. Request production access only after required gates.

Official guidance (checked 6 Dec 2026):
- https://developer.apple.com/app-store/review/guidelines/
- https://support.google.com/googleplay/android-developer/answer/9799150
- https://support.google.com/googleplay/android-developer/answer/14151465
