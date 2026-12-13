# NOXA Cinematic Design System · December pilot

Design review draft for the December candidate, linked to #412 and #442. Keep Build 96 typography, geometry and controls. Extend the existing theme, Mapbox and Reanimated stack. The first journey is choosing a destination or friend, driving together, then revisiting a saved drive in Garage.

## NOXA Experience

| Surface | User action and hierarchy | States and exit |
| --- | --- | --- |
| Home, decisions D17–D24 | Tap a friend or event. Frame the selected pin against the 3D city, then use its existing contextual action. A stranger keeps the wider city framing. | No new camera motion on refresh, manual pan, navigation or a missing pin. Dismiss the card or recenter. Keep existing map load, offline and permission states. |
| Drive Together, wave 8 | Read actual lobby occupancy. Only the host starts a ready room. Navigation guidance remains visible from the first frame. Show route progress only when known. | Preserve waiting, GPS loss, rerouting and failure. Arrival marks a destination, never ends the room. Keep Leave and End distinct. |
| Garage, wave 5 | Open the primary vehicle. Use its owner-selected paint and image for a single light reveal, then show the model, year and existing specifications. | Failed or missing media retains the fallback. Preserve Add, Edit, private image handling, retry and Back. |
| Saved drives | From Garage open completed group drives and select one for its summary. | Show loading, offline retry and an honest empty state. Use the existing account list. Exclude unsaved quick drives. Never infer the vehicle from today's primary choice. |

## NOXA Performance

Use native camera easing, native zoom expressions for route weight and finite UI-thread reveals. No JS frame loop, additional map, background polling, new location reader or stored GPS history. System Reduce Motion should settle directly. The muted driving basemap retains road labels.

Before merge compare the same build configuration against the December base on a small Android and an iPhone. Capture model, OS, commit and recordings. Repeat with large text, motion disabled and GPS denied.

1. Select two pins rapidly, pan while approaching, reopen the sheet, receive a location update, then recenter. Check that the last intent wins, the selected pin remains readable and turn guidance wins over exploration.
2. With two consenting accounts test lobby, join, host start, loss of GPS, recovery, arrival, leave/end and network failure. Check that no progress is invented, peers reflect real updates and sharing choices stay intact.
3. Switch primary vehicle, try dark, bright, absent and expired images, long model names, private covers and empty or failed history. Open a completed summary and go back. Verify English, Greek and Russian.
4. Compare frame times, dropped frames, memory, battery and thermal state under identical brightness, network and route conditions during ten minutes of exploration and twenty minutes of navigation. Record cold and warm runs. Investigate sustained regressions before enabling the changes in a release.

## Later decisions

Per-vehicle history needs an explicit vehicle choice at trip time and a retention decision. True 3D car presentation needs matching models and a fallback for unsupported trims. Do not save an ephemeral room or use a fictional vehicle model. Extend motion to other screens only after this pilot has native evidence.

## Cinematic Map · second review

Home/Map, D17–D24 and D30–D31. A tap should locate a person or event in the space between the header and the card. The next action stays in the existing card. Measure the actual preview before issuing one native command. Reserve room for a driver's loaded details and avoid moving the camera on each realtime refresh.

Closing a preview returns to the original city view across consecutive selections. Manual camera input, navigation, a drive panel or leaving Home discards that return. A late route response may populate the route card but cannot override a more recent gesture. Show the planned path with a directional color transition only in preview. Keep the active guidance line solid and high contrast. No route means no line. Preserve existing loading, GPS, retry, offline and empty states.

Check small and large devices with long translated labels, motion disabled and GPS denied. Rotate the map, open two different pins and close the second. Repeat with a pan before closing and while a route is loading. Check the preview and active guidance against the same street geometry. Test route changes with a lost network connection and a stale fix.

## Garage showroom · third review

Wave 5, Garage and Vehicle. Open the owner's primary vehicle first. Tap its artwork to see the existing detail page. Swipe horizontally or choose a named vehicle to change the preview. Only the dedicated Make primary action writes a selection. The selected ID stays stable when the collection reorders. If it disappears, return to the current primary or first available vehicle. Keep selection scoped to the signed-in owner.

Use one large photo with a readable caption and explicit visibility. The three light settings affect only the current showroom, never stored photos, permissions or primary status. A missing or expired photo gets a type-specific fallback. Keep each transition finite and respect reduced motion. Show only saved specifications on expansion, with an owner edit route. Keep the existing loading, error, retry, add-first and history paths.

Verify English, Russian and Greek on compact Android and iPhone with long model names and large type. Exercise one and many vehicles, vertical scrolling during horizontal selection, primary reorder, deletion, user change, failed private cover, interrupted image loads, editing a blank vehicle, back navigation and motion disabled. Compare frame time and memory after twenty changes. Check signed photos do not enter persistent cache.

## Drive Together · fourth review

Wave 8, group journeys on the map. The lobby shows the destination, the host first and joined drivers. Count pending invitations separately. Keep the header and the expanded Leave, Cancel or End control accessible while the content scrolls. A guest waits for the host. A host needs a destination and another driver. The existing server rules and sharing choices stay in force.

A visible lobby followed by verified active membership in the same room triggers a short light reveal in the existing navigation panel. Navigation, voice and GPS warnings remain available immediately. Do not replay the departure on restore, reroute, reconciliation or app resume. A local arrival changes the guidance and status only. The server may end a quick drive on final arrival. Distinguish that confirmation and host End from guest Leave, lobby cancellation or loss of access. If the room disappears first, only a confirmation for the same room may refine its visible notice. Never create history for a quick drive.

A saved summary uses the server outcome, localised time, participant roles and planned distance and duration. Omit the finish accent for cancelled and expired drives. Unknown values stay unknown.

Before merging, test two signed-in phones in English, Greek and Russian, including 320-point layouts and large type. Compare two and eight joined drivers, missing avatars, pending invites, offline start, duplicate Start, denied location, revoked access, reconnect, single and final arrival, concurrent End, Leave and a late reply after opening another room. Verify no obscured turn guidance, no repeated cues with reduced motion, no additional GPS readers or subscriptions, and no new quick-drive history. Check the planned summary via Garage. Compare frame time, battery and thermals with the pilot baseline.

## Premium Interface · fifth review

The bottom bar and segmented controls use a single moving selection surface per row. The selected icon, text weight, underline and accessibility state remain explicit with movement disabled. Use native layout and the existing step duration. Keep the map stationary and preserve the existing tab order. Selection feedback is reserved for an accepted change. Hidden buttons, a prevented tab event and repeated selections must stay quiet. A deliberate reselect of Discover before membership loads still records the driver's filter choice.

Keep the add action in Crews, Events and Garage reachable with the same accessible name on compact screens. Give the subtitle the available width. Let long sections wrap to two columns or a list at large text sizes. Keep field focus, errors and password visibility distinguishable, including with a screen reader. Allow settings values to move below their labels and preserve the separation of sensitive actions.

Before merge check iPhone and Android at default and large text sizes in English, Greek and Russian. Switch tabs rapidly, rotate, open and dismiss the keyboard, return from active navigation and cancel a press by scrolling. Verify actual haptics with device feedback enabled and disabled. Check VoiceOver or TalkBack selection, focus return, privacy preview, add actions, password toggle, settings and language changes. Confirm navigation remains immediate under Reduce Motion and that input content, caret and error text stay visible.

## NOXA Performance · sixth review

The public marker animation clock runs only while accepted peer updates are pending. A stationary fix or reduced motion completes in one tick. Hidden group views skip interpolation and keep current membership. On return, use the latest positions immediately. Keep GPS, consent, expiry, navigation and sharing independent of visual timers.

Run `npm run verify:home-map-performance`. After a warm frame, the offline comparison with b8b63aa moves seven private participants among 200 public markers for 300 frames. New driver GeoJSON point objects fell from 60,000 to 2,100 with identical output. With no pending movement the public animation timer schedules zero ticks per minute, previously 600. Arrays, native source serialization and rendering still have costs. These measurements cover JavaScript work only.

Before merge compare the same route and display settings on iPhone and Android with the parent version. Record frame times, memory after repeated joins and leaves, battery delta and thermal state for a stationary map and a moving group. Switch tabs, lock and resume, change the filter, remove a participant and revoke sharing. Check selection and labels, confirm private markers replace public duplicates, and verify background navigation and arrival continue without replaying old marker movement.
