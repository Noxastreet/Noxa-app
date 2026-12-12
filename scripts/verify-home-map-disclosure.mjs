import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const root = process.cwd();
const compatPath = 'src/features/mapbox/MapboxLiveMapCompat.tsx';
const homePath = 'app/(tabs)/index.tsx';
const failures = [];

for (const file of [compatPath, homePath]) {
  if (!fs.existsSync(path.join(root, file))) failures.push(`missing ${file}`);
}

function source(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

if (!failures.length) {
  const compat = source(compatPath);
  const home = source(homePath);

  const requiredCompat = [
    ['Home progressive-disclosure scope missing', /mapFilter === "all"[\s\S]*!props\.isRouteMode/],
    ['map marker avatar preservation missing', /avatar_url: driver\.avatar_url/],
    ['stranger vehicle masking missing', /vehicle_label: null/],
    ['stranger label masking missing', /label: "NOXA driver"/],
    ['driver marker must hand off directly to canonical card', /onDriverPress=\{props\.onDriverPress\}/],
  ];
  for (const [label, pattern] of requiredCompat) {
    if (!pattern.test(compat)) failures.push(label);
  }

  if (/selectedDriverId/.test(compat) || /View profile|Close driver preview/.test(compat)) {
    failures.push('Legacy duplicate driver preview must not remain inside MapboxLiveMapCompat');
  }
  const mapRuntime = source('src/features/mapbox/MapboxLiveMap.tsx');
  if (!/formatDriverDistance/.test(mapRuntime) || !/driverDistancePill/.test(mapRuntime) || !/allowOverlapWithPuck/.test(mapRuntime)) {
    failures.push('Driver map markers must keep profile-photo overlap and compact distance treatment');
  }
  if (!/!selectedDriverId \|\| !selectedDriver\?\.is_relevant/.test(home)
    || !/displayName: "NOXA driver"/.test(home)
    || !/isRelevant=\{Boolean\(selectedDriver\.is_relevant\)\}/.test(home)) {
    failures.push('Canonical MapDriverCard must receive masked stranger identity and explicit relevance state');
  }

  // Build 96 uses a single count/status label, but the location distinction must remain explicit.
  if (!/driverLocation\s*\?\s*t\("\{count\} nearby",\s*\{ count: String\(nearbyDrivers\.length\) \}\)\s*:\s*t\("\{count\} active",\s*\{ count: String\(nearbyDrivers\.length\) \}\)/.test(home)
    || !/activeDriversRequestState === "loading" \? t\("Finding drivers…"\)[\s\S]{0,160}activeDriversRequestState === "error" \? t\("Drivers unavailable"\)/.test(home)) {
    failures.push('Home Living Pulse must not label all active drivers as nearby when own location is unknown');
  }
  if (!/myDriverIds\.has\(driver\.user_id\)/.test(home)) {
    failures.push('Home trusted-driver relationship signal is missing');
  }

  if (!/mapFocusedRef\.current = true;[\s\S]{0,120}void loadMyDriverIds\(\);/.test(home)) {
    failures.push('Map focus must refresh trusted-driver relationships');
  }
  if (!/Promise\.all\(\[loadMyDriverIds\(\), refreshActiveDrivers\(\)\]\)/.test(home)) {
    failures.push('Map foreground resume must refresh trusted-driver relationships');
  }
  if (!/\.eq\("is_public", true\)[\s\S]{0,80}\.eq\("is_primary", true\)/.test(home)) {
    failures.push('Trusted driver preview must load only public primary vehicles');
  }
  const relationshipErrorStart = home.indexOf('if (relationshipError) {');
  const relationshipErrorEnd = home.indexOf('const outgoing = new Set(', relationshipErrorStart);
  const relationshipErrorBlock = home.slice(relationshipErrorStart, relationshipErrorEnd);
  if (relationshipErrorStart < 0 || !relationshipErrorBlock.includes('return;') || relationshipErrorBlock.includes('setMyDriverIds')) {
    failures.push('Transient relationship failures must preserve the previous trusted-driver set');
  }
}

if (failures.length) {
  console.error('Home / Map progressive disclosure verification failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log('Home / Map progressive disclosure contract: PASS');
