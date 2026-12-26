#!/usr/bin/env node
// Scan source hex constants and test candidate domains over a wide seed-index superset.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mixSeed } from '../stat-sentinel/rng.mjs';

const ROOT = join(import.meta.dirname, '..');
function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'evidence' && e.name !== 'test') walk(p, out); }
    else if (e.name.endsWith('.mjs')) out.push(p);
  }
  return out;
}
export function collectPriorSeedSuperset(indexSuperset = 12000, excludeDomains = new Set()) {
  const domains = new Set();
  for (const p of walk(ROOT)) {
    const text = readFileSync(p, 'utf8');
    for (const m of text.matchAll(/0x[0-9a-fA-F]{8}/g)) domains.add(Number.parseInt(m[0], 16) >>> 0);
  }
  for (const d of [0xa619e4a1,0xa619e4a2,0xb72af5b1,0xb72af5b2,0xc83b06c1,0xc83b06c2,0xc83b06c3]) domains.add(d);
  const prior = new Set();
  for (const d of domains) {
    if (excludeDomains.has(d)) continue;
    for (let i = 0; i < indexSuperset; i++) prior.add(mixSeed(d, i));
  }
  return { prior, domains };
}
export function auditCandidateDomains(specs, { indexSuperset = 12000 } = {}) {
  const { prior, domains } = collectPriorSeedSuperset(indexSuperset, new Set(specs.map((x) => x.domain)));
  let overlap = 0;
  const hits = [];
  const seen = new Map();
  let internalOverlap = 0;
  for (const { domain, size } of specs) {
    for (let i = 0; i < size; i++) {
      const seed = mixSeed(domain, i);
      if (prior.has(seed)) { overlap++; if (hits.length < 20) hits.push({ domain: domain.toString(16), index: i, seed: seed.toString(16) }); }
      if (seen.has(seed)) internalOverlap++;
      else seen.set(seed, `${domain.toString(16)}:${i}`);
    }
  }
  return {
    sourceDomainConstants: domains.size, indexSupersetPerDomain: indexSuperset, priorSeedSuperset: prior.size,
    candidates: specs.map((x) => ({ domain: `0x${x.domain.toString(16)}`, size: x.size })),
    overlap, internalOverlap, hits,
  };
}

function main() {
  const domains = process.argv.slice(2).map((s) => Number.parseInt(s.startsWith('0x') ? s : `0x${s}`, 16) >>> 0);
  if (domains.length === 0) throw new Error('usage: audit-fresh-domains.mjs 0xDOMAIN ...');
  const result = auditCandidateDomains(domains.map((domain) => ({ domain, size: 12000 })));
  console.log(JSON.stringify(result, null, 2));
  if (result.overlap || result.internalOverlap) process.exitCode = 2;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
