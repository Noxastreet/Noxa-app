// Retain the previous snapshot only for exactly equal ordered values.
// Never hide changes in membership, order, freshness or authorization metadata.
export function retainEqualSnapshot<T>(
  previous: T[],
  next: T[],
  equal: (a: T, b: T) => boolean,
): T[] {
  return previous.length === next.length && previous.every((row, i) => equal(row, next[i]))
    ? previous
    : next;
}

type ScalarRow = Record<string, string | number | boolean | null | undefined>;

export function equalScalarRows(a: ScalarRow, b: ScalarRow): boolean {
  if (a === b) return true;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length
    && keys.every(key => Object.prototype.hasOwnProperty.call(b, key) && Object.is(a[key], b[key]));
}
