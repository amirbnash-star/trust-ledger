import { expect } from 'vitest';

/** Deep comparison where numbers may differ by at most `tol`. Reports the path of the first mismatch. */
export function expectClose(actual: unknown, expected: unknown, tol = 1e-9, path = '$'): void {
  if (typeof expected === 'number' && typeof actual === 'number') {
    if (Number.isNaN(expected)) { expect(Number.isNaN(actual), path).toBe(true); return; }
    expect(Math.abs(actual - expected), `${path}: ${actual} vs ${expected}`).toBeLessThanOrEqual(tol);
    return;
  }
  if (expected === null || typeof expected !== 'object') {
    expect(actual, path).toEqual(expected);
    return;
  }
  if (Array.isArray(expected)) {
    expect(Array.isArray(actual), path).toBe(true);
    const a = actual as unknown[];
    expect(a.length, `${path}.length`).toBe(expected.length);
    expected.forEach((e, i) => expectClose(a[i], e, tol, `${path}[${i}]`));
    return;
  }
  expect(actual !== null && typeof actual === 'object', path).toBe(true);
  const a = actual as Record<string, unknown>, e = expected as Record<string, unknown>;
  const defined = (o: Record<string, unknown>) => Object.keys(o).filter((k) => o[k] !== undefined).sort();
  expect(defined(a), `${path} keys`).toEqual(defined(e));
  for (const k of defined(e)) expectClose(a[k], e[k], tol, `${path}.${k}`);
}
