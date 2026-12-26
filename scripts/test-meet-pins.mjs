import assert from "node:assert/strict";
import { parseMeetPins } from "../src/features/mapbox/meetPins.ts";
const row = { slug: "demo-meet", title: "Test", titleEl: "Δοκιμή", type: "moto_meet",
  venue: "Test venue", latitude: 37.93565, longitude: 23.65901, proof: "https://mapcarta.com/W270899239",
  startsAt: "2026-12-25T10:00:00Z", endsAt: "2026-12-30T12:00:00Z" };
const pins = (...events) => parseMeetPins({version: 1, events}, "el-GR", Date.parse("2026-12-26T10:00:00Z"));
assert.equal(pins(row,row).length,1);
assert.equal(pins(row)[0].title,row.titleEl);
assert.equal(pins(row)[0].category,"meet");
for (const patch of [{latitude:null},{longitude:NaN},{slug:"../bad"},{proof:"https://mapcarta.com.fake/W123"},{endsAt:row.startsAt}])
  assert.deepEqual(pins({...row,...patch}),[]);
assert.deepEqual(parseMeetPins({version:1,events:[row]},"en",Date.parse(row.endsAt)),[]);
console.log("Mobile Meets checks passed");
