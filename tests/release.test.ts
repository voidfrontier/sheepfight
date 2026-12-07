import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module
import { bumpVersion, cutChangelog, notesFor } from '../scripts/release-lib.mjs';
import { parseChangelog } from '../src/ui/whatsnew';

const md = `# Changelog

## [Unreleased]

### Added
- New thing
  - id: Hal baru

## [0.1.0] - 2026-12-07

### Added
- First
`;

describe('release', () => {
  it('bumps versions', () => {
    expect(bumpVersion('0.1.0', 'patch')).toBe('0.1.1');
    expect(bumpVersion('0.1.9', 'minor')).toBe('0.2.0');
    expect(bumpVersion('0.9.3', 'major')).toBe('1.0.0');
    expect(() => bumpVersion('0.1.0', 'huge')).toThrow();
  });

  it('cuts the Unreleased section into a version', () => {
    const out = cutChangelog(md, '0.2.0', '2026-12-08');
    const [top, prev] = parseChangelog(out);
    expect(top).toMatchObject({ version: '0.2.0', date: '2026-12-08' });
    expect(top.sections[0].items).toEqual([{ en: 'New thing', id: 'Hal baru' }]);
    expect(prev.version).toBe('0.1.0');
    expect(out).toMatch(/## \[Unreleased\]\n\n## \[0\.2\.0\]/);
    expect(notesFor(out, '0.2.0')).toContain('New thing');
  });

  it('refuses an empty release', () => {
    const empty = cutChangelog(md, '0.2.0', '2026-12-08');
    expect(() => cutChangelog(empty, '0.3.0', '2026-12-09')).toThrow(/Nothing to release/);
  });
});
