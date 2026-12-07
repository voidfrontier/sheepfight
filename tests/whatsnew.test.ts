import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inlineMd, parseChangelog, versionGt } from '../src/ui/whatsnew';

const md = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

describe('changelog', () => {
  it('parses releases, sections and translations', () => {
    const r = parseChangelog(`# Changelog\n\n## [Unreleased]\n- wip\n\n## [1.2.0] - 2027-01-01\n### Fixed\n- Bug\n  - id: Kutu\n- Other\n\n## [1.1.0] - 2026-12-31\n### Added\n- Thing\n`);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ version: '1.2.0', date: '2027-01-01' });
    expect(r[0].sections[0].items).toEqual([{ en: 'Bug', id: 'Kutu' }, { en: 'Other' }]);
  });

  it('top release in CHANGELOG.md matches package.json version', () => {
    const [top] = parseChangelog(md);
    expect(top.version).toBe(pkg.version);
    expect(top.sections.length).toBeGreaterThan(0);
    for (const s of top.sections) for (const i of s.items) expect(i.id, `missing id: translation for "${i.en}"`).toBeTruthy();
  });

  it('escapes html', () => {
    expect(inlineMd('<b>x</b> **y**')).toBe('&lt;b&gt;x&lt;/b&gt; <b>y</b>');
  });

  it('compares versions', () => {
    expect(versionGt('0.10.0', '0.9.9')).toBe(true);
    expect(versionGt('0.1.0', '0.1.0')).toBe(false);
  });
});
