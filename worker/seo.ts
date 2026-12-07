// SEO helpers for the Worker. Kept free of Cloudflare-only APIs so the unit
// tests can import them.

export const PLACEHOLDER_ORIGIN = 'https://herd-havoc.example';

/** English strings in index.html and their Indonesian versions for /?lang=id. */
const ID_TEXT: [string, string][] = [
  ['<html lang="en">', '<html lang="id">'],
  [
    '<title>Herd Havoc: Barnyard Lane-Push Brawl | Free Browser Game</title>',
    '<title>Herd Havoc: Game Adu Dorong Hewan Ternak | Main Gratis di Browser</title>',
  ],
  [
    'content="Herd Havoc is a free, chaotic barnyard lane-push battle game. Send critters down 5 lanes, out-push your rival and break their barn. Play vs bot, 2 players on one screen, or online. No download."',
    'content="Herd Havoc adalah game adu dorong hewan ternak yang heboh dan gratis. Kirim hewan ke 5 jalur, dorong lawan, dan jebol kandangnya. Main lawan bot, 2 pemain satu layar, atau online. Tanpa unduh."',
  ],
  ['content="Herd Havoc: Barnyard Lane-Push Brawl"', 'content="Herd Havoc: Game Adu Dorong Hewan Ternak"'],
  [
    'content="Send critters down 5 lanes, out-push your rival and break their barn. Free in your browser: vs bot, 2 players on one screen, or online."',
    'content="Kirim hewan ke 5 jalur, dorong lawan, dan jebol kandangnya. Gratis di browser: lawan bot, 2 pemain satu layar, atau online."',
  ],
  ['<meta property="og:locale" content="en_US" />', '<meta property="og:locale" content="id_ID" />'],
  ['<meta property="og:locale:alternate" content="id_ID" />', '<meta property="og:locale:alternate" content="en_US" />'],
  [`<link rel="canonical" href="${PLACEHOLDER_ORIGIN}/" />`, `<link rel="canonical" href="${PLACEHOLDER_ORIGIN}/?lang=id" />`],
  [`<meta property="og:url" content="${PLACEHOLDER_ORIGIN}/" />`, `<meta property="og:url" content="${PLACEHOLDER_ORIGIN}/?lang=id" />`],
];

/** Personalise the static index.html for the request: real origin, and Indonesian text for ?lang=id. */
export function renderIndex(html: string, origin: string, lang: 'en' | 'id'): string {
  let out = html;
  if (lang === 'id') for (const [en, id] of ID_TEXT) out = out.split(en).join(id);
  return out.split(PLACEHOLDER_ORIGIN).join(origin);
}

export function robotsTxt(origin: string): string {
  return `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`;
}

export function sitemapXml(origin: string, lastmod: string): string {
  const alt = `<xhtml:link rel="alternate" hreflang="en" href="${origin}/"/><xhtml:link rel="alternate" hreflang="id" href="${origin}/?lang=id"/><xhtml:link rel="alternate" hreflang="x-default" href="${origin}/"/>`;
  const url = (loc: string) => `  <url><loc>${loc}</loc><lastmod>${lastmod}</lastmod>${alt}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${url(`${origin}/`)}
${url(`${origin}/?lang=id`.replace('&', '&amp;'))}
</urlset>
`;
}
