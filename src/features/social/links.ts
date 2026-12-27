export type SharedTarget = { kind: 'drive' | 'vehicle'; id: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const prefix = 'https://noxastreetapp.com/open#';

export function sharedTarget(kind: unknown, id: unknown): SharedTarget | null {
  if ((kind !== 'vehicle' && kind !== 'drive') || typeof id !== 'string' || !uuid.test(id)) return null;
  return { kind, id: id.toLowerCase() };
}

export function linkFor(kind: SharedTarget['kind'], id: string) {
  const target = sharedTarget(kind, id);
  return target ? prefix + kind + '/' + target.id : null;
}

export function stickerId(raw: string) {
  const start = prefix + 'vehicle/';
  return raw.startsWith(start) ? sharedTarget('vehicle', raw.slice(start.length))?.id ?? null : null;
}

// A cold start may require login or setup. Keep only a short-lived target in memory.
// The normal tab guard runs before the map can consume it. Access is checked again by the server.
let pending: { target: SharedTarget; expires: number } | null = null;
export function queueLink(target: SharedTarget | null) {
  pending = target ? { target, expires: Date.now() + 10 * 60_000 } : null;
}
export function takeLink() {
  const next = pending;
  pending = null;
  return next && next.expires > Date.now() ? next.target : null;
}
