#!/usr/bin/env node
// Print the CHANGELOG.md notes for one version: node scripts/release-notes.mjs 1.2.3
import { readFileSync } from 'node:fs';
import { notesFor } from './release-lib.mjs';

const md = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
process.stdout.write(notesFor(md, process.argv[2]) + '\n');
