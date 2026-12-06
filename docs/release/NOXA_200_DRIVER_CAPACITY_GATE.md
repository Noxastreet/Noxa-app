# 200-driver capacity gate

## Scope and known trade-off
Home Map continues to display up to 200 authorized nearby drivers. Only eight selected/trusted/nearby peers use the fast private Broadcast stream; other visible drivers use the existing 15-second database snapshot. Public Broadcast sends at most once every five seconds per foreground publisher. This does not change Group Drive GPS, navigation progress, visibility or server-side RLS.

Dense public-map model: 200 publishers / 5 seconds * (1 send + 8 average receives) = 360 events/s (previous configuration: 8,100 events/s). This is an upper-bound fan-out model under uniform full subscription occupancy, not a measured total backend rate. Group locations, navigation progress, joins, reads and other realtime traffic are excluded. At 360 events/s, public map alone exceeds the standard Free throughput quota. Pro capacity still requires mixed-load measurement. No plan upgrade is authorized by this change.

## Required isolated staging run
Do not use the production project. The existing Noxa Group Drive Staging project was INACTIVE at review. Restore a dedicated test environment before executing real traffic; no user data or real GPS coordinates.

Use 200 distinct synthetic authenticated accounts and 200 actual client connections, not a service-role shortcut. Ramp 20 -> 50 -> 100 -> 200, then hold each plateau, with at least 15 minutes at 200. Exercise sparse and dense public-map traffic, 25 simultaneous eight-driver rooms, mixed public/group usage, reconnect bursts, visibility changes, key rotation, stop/leave, and denied permissions. Collect message rates, connection and join counts, database CPU and RPC latency/error rates, realtime delivery latency (p50/p95/p99), and stale/drop/reconnect rates. Verify RLS isolation using adversarial cross-room subscriptions. Use actual iOS and Android devices to measure map responsiveness, frame times, memory, battery and marker age; CI runtime simulation is not an FPS test.

Proposed acceptance gates: no privacy leaks, no lost room membership/leave transitions, no quota-induced disconnects, no unbounded reconnects; p95 realtime delivery under 2s excluding sampling cadence, p95 database/RPC latency under 500ms, failure rate under 1%, and sustained load below 70% of measured/configured quotas with headroom. These are engineering targets, not verified results. If mixed workload fails, reduce public fan-out or choose a scalable transport before increasing paid limits.

## Reproducible CI
Run `node scripts/test-map-load-200.mjs` after installing the repository dependencies. This exercises the actual production parsing, reducer, interpolation and peer selection functions with synthetic traffic and checks the public fan-out model. CI pass is necessary, not sufficient for the real staging gate.
