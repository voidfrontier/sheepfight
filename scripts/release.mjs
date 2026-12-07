#!/usr/bin/env node
// Cut a release: bump package.json and turn the "## [Unreleased]" section of
// CHANGELOG.md into "## [x.y.z] - YYYY-MM-DD".
//
//   node scripts/release.mjs patch|minor|major [--date YYYY-MM-DD]
//
// Prints the new version on stdout. Fails if Unreleased has no entries, so a
// release always ships notes for the in-game What's New screen.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bumpVersion, cutChangelog } from './release-lib.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const [bump, ...rest] = process.argv.slice(2);
const dateIdx = rest.indexOf('--date');
const date = dateIdx >= 0 ? rest[dateIdx + 1] : new Date().toISOString().slice(0, 10);

const pkgPath = root + 'package.json';
const lockPath = root + 'package-lock.json';
const clPath = root + 'CHANGELOG.md';

const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const next = bumpVersion(pkg.version, bump);
const changelog = cutChangelog(readFileSync(clPath, 'utf8'), next, date);

pkg.version = next;
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
try {
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  lock.version = next;
  if (lock.packages?.['']) lock.packages[''].version = next;
  writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n');
} catch {
  /* no lockfile */
}
writeFileSync(clPath, changelog);
process.stdout.write(next + '\n');
