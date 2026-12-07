// Parses CHANGELOG.md (Keep a Changelog style) into entries for the in-game
// "What's New" screen. Bullets may carry an Indonesian translation on an
// indented "- id:" line right below them.

export interface ChangeItem {
  en: string;
  id?: string;
}
export interface ChangeSection {
  title: string;
  items: ChangeItem[];
}
export interface Release {
  version: string;
  date?: string;
  sections: ChangeSection[];
}

export function parseChangelog(md: string): Release[] {
  const releases: Release[] = [];
  let rel: Release | null = null;
  let sec: ChangeSection | null = null;
  let item: ChangeItem | null = null;
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const h2 = line.match(/^##\s+\[?([^\]\s]+)\]?(?:\s*-\s*(\S+))?/);
    if (h2 && !line.startsWith('###')) {
      if (h2[1].toLowerCase() === 'unreleased') {
        rel = null;
        sec = null;
        item = null;
        continue;
      }
      rel = { version: h2[1], date: h2[2], sections: [] };
      releases.push(rel);
      sec = null;
      item = null;
      continue;
    }
    if (!rel) continue;
    const h3 = line.match(/^###\s+(.+)/);
    if (h3) {
      sec = { title: h3[1].trim(), items: [] };
      rel.sections.push(sec);
      item = null;
      continue;
    }
    const tr = line.match(/^\s{2,}[-*]\s+id:\s*(.+)/i);
    if (tr && item) {
      item.id = tr[1].trim();
      continue;
    }
    const bullet = line.match(/^[-*]\s+(.+)/);
    if (bullet) {
      if (!sec) {
        sec = { title: 'Changed', items: [] };
        rel.sections.push(sec);
      }
      item = { en: bullet[1].trim() };
      sec.items.push(item);
      continue;
    }
    // continuation of a wrapped bullet
    if (item && /^\s{2,}\S/.test(line) && !tr) item.en += ' ' + line.trim();
  }
  return releases;
}

const SECTION_ID: Record<string, string> = {
  added: 'Baru',
  changed: 'Diubah',
  fixed: 'Diperbaiki',
  removed: 'Dihapus',
  deprecated: 'Usang',
  security: 'Keamanan',
};

export function sectionTitle(title: string, lang: 'en' | 'id') {
  return lang === 'id' ? (SECTION_ID[title.toLowerCase()] ?? title) : title;
}

/** Turn **bold** and `code` into safe HTML. */
export function inlineMd(text: string): string {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
}

/** Compare dotted versions numerically. */
export function versionGt(a: string, b: string): boolean {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0);
  }
  return false;
}
