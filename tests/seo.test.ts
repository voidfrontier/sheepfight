import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLACEHOLDER_ORIGIN, renderIndex, robotsTxt, sitemapXml } from '../worker/seo';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ORIGIN = 'https://game.test';

describe('seo', () => {
  it('index.html has the essential tags', () => {
    for (const needle of [
      '<title>',
      'name="description"',
      'rel="canonical"',
      'hreflang="id"',
      'property="og:image"',
      'og:image:width" content="1200"',
      'name="twitter:card" content="summary_large_image"',
      '"@type": "VideoGame"',
      '<h1>',
    ]) {
      expect(html, needle).toContain(needle);
    }
    // JSON-LD must be valid JSON
    const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1];
    expect(JSON.parse(ld).name).toBe('Herd Havoc');
  });

  it('swaps in the real origin', () => {
    const out = renderIndex(html, ORIGIN, 'en');
    expect(out).not.toContain(PLACEHOLDER_ORIGIN);
    expect(out).toContain(`<meta property="og:image" content="${ORIGIN}/og-image.png" />`);
    expect(out).toContain(`<link rel="canonical" href="${ORIGIN}/" />`);
  });

  it('serves Indonesian metadata on ?lang=id', () => {
    const out = renderIndex(html, ORIGIN, 'id');
    expect(out).toContain('<html lang="id">');
    expect(out).toMatch(/<title>[^<]*Adu Dorong/);
    expect(out).toMatch(/name="description" content="Herd Havoc adalah/);
    expect(out).toContain(`<link rel="canonical" href="${ORIGIN}/?lang=id" />`);
    expect(out).toContain('<meta property="og:locale" content="id_ID" />');
    // every Indonesian swap must have matched something: no English title left
    expect(out).not.toContain('Free Browser Game</title>');
  });

  it('builds robots.txt and sitemap.xml', () => {
    expect(robotsTxt(ORIGIN)).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    const xml = sitemapXml(ORIGIN, '2026-12-07');
    expect(xml).toContain(`<loc>${ORIGIN}/</loc>`);
    expect(xml).toContain('hreflang="id"');
  });
});
