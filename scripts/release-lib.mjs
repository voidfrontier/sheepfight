// Pure helpers for scripts/release.mjs (kept separate so they can be unit tested).

export function bumpVersion(version, bump) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!m) throw new Error(`Unsupported version "${version}"`);
  let [major, minor, patch] = m.slice(1).map(Number);
  if (bump === 'major') [major, minor, patch] = [major + 1, 0, 0];
  else if (bump === 'minor') [minor, patch] = [minor + 1, 0];
  else if (bump === 'patch') patch += 1;
  else throw new Error(`Bump must be major, minor or patch, got "${bump}"`);
  return `${major}.${minor}.${patch}`;
}

/** Move the Unreleased notes under a new version heading and leave an empty Unreleased section on top. */
export function cutChangelog(md, version, date) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => /^##\s+\[?Unreleased\]?/i.test(l));
  if (start < 0) throw new Error('CHANGELOG.md has no "## [Unreleased]" section');
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l) && !/^###/.test(l));
  if (end < 0) end = lines.length;
  const body = lines.slice(start + 1, end);
  if (!body.some((l) => /^\s*[-*]\s+\S/.test(l))) {
    throw new Error('Nothing to release: add notes under "## [Unreleased]" in CHANGELOG.md first');
  }
  if (lines.some((l) => new RegExp(`^##\\s+\\[?${version.replace(/\./g, '\\.')}\\]?`).test(l))) {
    throw new Error(`CHANGELOG.md already has a ${version} section`);
  }
  const trimmed = body.join('\n').trim();
  return [...lines.slice(0, start), '## [Unreleased]', '', `## [${version}] - ${date}`, '', trimmed, '', ...lines.slice(end)].join('\n');
}

/** Release notes for one version (used for the GitHub Release body). */
export function notesFor(md, version) {
  const lines = md.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^##\\s+\\[?${version.replace(/\./g, '\\.')}\\]?`).test(l));
  if (start < 0) return '';
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l) && !/^###/.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join('\n').trim();
}
