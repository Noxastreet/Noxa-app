# Notification delivery release gate

## Deployment sequence
1. Run Quality CI (including `scripts/test-push-delivery.mjs`) on the exact candidate.
2. In isolated staging, deploy the revised push-device function before exposing the new master remote-push toggle to test clients. Old push-device code forces push_enabled=true. Verify disabled master and category choices survive registration, sign-in, and returning from device settings. Do not deploy to production or submit binaries until the acceptance gates pass.
3. Deploy revised push-notification in staging. Existing notification enqueue and webhook authentication stay unchanged.

## Physical device acceptance
Use two synthetic accounts and real iOS/Android test builds. Verify permissions, new followers, crew and Drive Together invitations, foreground/background/terminated app, tap routing, read badge, repeated registration, preference changes, and sign-out/account switch. The global remote-push setting is account-wide; local scheduled event reminders are intentionally separate and labeled in settings.
High transport priority is reserved for time-sensitive Drive Together invites; it is not a guarantee of delivery.

## Receipt diagnostics
The existing webhook-secret-authenticated push-notification function now supports POST body `{"action":"check_receipts","notification_id":"<notification UUID>"}`. Use the existing secured webhook secret server-side; never expose or log it in the app. No claim, re-send or database mutation occurs. Result counts: checked, accepted_by_provider, rejected, unavailable. Check roughly 15 minutes after send and before the 24-hour Expo receipt retention limit. Provider acceptance is not handset delivery. See https://docs.expo.dev/push-notifications/sending-notifications/ .
Old ticket IDs do not identify their associated device reliably. Do not disable devices or retry on aggregate receipts. Automatic receipt reconciliation, durable ticket-to-device association and scheduled retry remain separate work; do not imply they are implemented.

## Event invitation follow-up
Current notification kind constraint does not permit event_invite. Existing event RLS distinguishes public, owner and crew-member access. Add a dedicated staged migration and an authenticated invitation flow; never repurpose event_chat_message or silently add attendance.
Start with public upcoming events, host-selected eligible drivers, no self-invites or blocked pairs, server-side deduplication and bounded invitation volume. For private crew events preserve existing membership checks; do not expand visibility implicitly. Recipients must explicitly choose whether to attend; use existing attendance/capacity enforcement. Route the invitation to the event with actionable response and respect the events preference. Include duplicate, expired/cancelled event, blocked pair, unauthorized sender, capacity, and cross-account RLS tests.
No event-invitation feature or production schema changes are included in this patch.
