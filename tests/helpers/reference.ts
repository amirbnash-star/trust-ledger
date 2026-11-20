/* Loads the prototype's plain-JS files from reference/ so tests can use them as the oracle.
 * They are CommonJS scripts; the package is ESM, so evaluate them with a tiny module shim. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

function load<T>(name: string): T {
  const path = fileURLToPath(new URL('../../reference/' + name, import.meta.url));
  const src = readFileSync(path, 'utf8');
  const mod = { exports: {} as unknown };
  new Function('module', 'exports', 'TextEncoder', src)(mod, mod.exports, TextEncoder);
  return mod.exports as T;
}

// The reference is untyped plain JS.
type Any = any;

export const TL = load<Any>('trust-ledger-core.js');
export const refSeed = load<Any>('example-seed.js');
export const refPubmed = load<Any>('example-pubmed-results.js');
