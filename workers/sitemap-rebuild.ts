/**
 * PlaygroundFinder Sitemap Rebuild Worker
 *
 * Nightly cron worker that regenerates XML sitemaps and stores them in R2.
 * Serves sitemaps via R2 public URL.
 *
 * Schedule: 0 1 * * * (1 AM UTC daily)
 */

interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  GOOGLE_PLACES_API_KEY: string;
  ANTHROPIC_API_KEY: string;
}

const SITE_URL = 'https://playgroundfinder.com';

const US_STATES: Array<{ name: string; slug: string; id: string }> = [
  { name: 'Alabama', slug: 'alabama', id: 'AL' },
  { name: 'Alaska', slug: 'alaska', id: 'AK' },
  { name: 'Arizona', slug: 'arizona', id: 'AZ' },
  { name: 'Arkansas', slug: 'arkansas', id: 'AR' },
  { name: 'California', slug: 'california', id: 'CA' },
  { name: 'Colorado', slug: 'colorado', id: 'CO' },
  { name: 'Connecticut', slug: 'connecticut', id: 'CT' },
  { name: 'Delaware', slug: 'delaware', id: 'DE' },
  { name: 'Florida', slug: 'florida', id: 'FL' },
  { name: 'Georgia', slug: 'georgia', id: 'GA' },
  { name: 'Hawaii', slug: 'hawaii', id: 'HI' },
  { name: 'Idaho', slug: 'idaho', id: 'ID' },
  { name: 'Illinois', slug: 'illinois', id: 'IL' },
  { name: 'Indiana', slug: 'indiana', id: 'IN' },
  { name: 'Iowa', slug: 'iowa', id: 'IA' },
  { name: 'Kansas', slug: 'kansas', id: 'KS' },
  { name: 'Kentucky', slug: 'kentucky', id: 'KY' },
  { name: 'Louisiana', slug: 'louisiana', id: 'LA' },
  { name: 'Maine', slug: 'maine', id: 'ME' },
  { name: 'Maryland', slug: 'maryland', id: 'MD' },
  { name: 'Massachusetts', slug: 'massachusetts', id: 'MA' },
  { name: 'Michigan', slug: 'michigan', id: 'MI' },
  { name: 'Minnesota', slug: 'minnesota', id: 'MN' },
  { name: 'Mississippi', slug: 'mississippi', id: 'MS' },
  { name: 'Missouri', slug: 'missouri', id: 'MO' },
  { name: 'Montana', slug: 'montana', id: 'MT' },
  { name: 'Nebraska', slug: 'nebraska', id: 'NE' },
  { name: 'Nevada', slug: 'nevada', id: 'NV' },
  { name: 'New Hampshire', slug: 'new-hampshire', id: 'NH' },
  { name: 'New Jersey', slug: 'new-jersey', id: 'NJ' },
  { name: 'New Mexico', slug: 'new-mexico', id: 'NM' },
  { name: 'New York', slug: 'new-york', id: 'NY' },
  { name: 'North Carolina', slug: 'north-carolina', id: 'NC' },
  { name: 'North Dakota', slug: 'north-dakota', id: 'ND' },
  { name: 'Ohio', slug: 'ohio', id: 'OH' },
  { name: 'Oklahoma', slug: 'oklahoma', id: 'OK' },
  { name: 'Oregon', slug: 'oregon', id: 'OR' },
  { name: 'Pennsylvania', slug: 'pennsylvania', id: 'PA' },
  { name: 'Rhode Island', slug: 'rhode-island', id: 'RI' },
  { name: 'South Carolina', slug: 'south-carolina', id: 'SC' },
  { name: 'South Dakota', slug: 'south-dakota', id: 'SD' },
  { name: 'Tennessee', slug: 'tennessee', id: 'TN' },
  { name: 'Texas', slug: 'texas', id: 'TX' },
  { name: 'Utah', slug: 'utah', id: 'UT' },
  { name: 'Vermont', slug: 'vermont', id: 'VT' },
  { name: 'Virginia', slug: 'virginia', id: 'VA' },
  { name: 'Washington', slug: 'washington', id: 'WA' },
  { name: 'West Virginia', slug: 'west-virginia', id: 'WV' },
  { name: 'Wisconsin', slug: 'wisconsin', id: 'WI' },
  { name: 'Wyoming', slug: 'wyoming', id: 'WY' },
];

function xmlEscape(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildSitemap(urls: Array<{ loc: string; lastmod?: string; priority?: string; changefreq?: string }>): string {
  const urlEntries = urls.map(({ loc, lastmod, priority, changefreq }) =>
    `  <url>
    <loc>${xmlEscape(loc)}</loc>
    ${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}
    ${changefreq ? `<changefreq>${changefreq}</changefreq>` : ''}
    ${priority ? `<priority>${priority}</priority>` : ''}
  </url>`
  ).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlEntries}
</urlset>`;
}

function buildSitemapIndex(sitemaps: Array<{ loc: string; lastmod: string }>): string {
  const entries = sitemaps.map(({ loc, lastmod }) =>
    `  <sitemap>
    <loc>${xmlEscape(loc)}</loc>
    <lastmod>${lastmod}</lastmod>
  </sitemap>`
  ).join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</sitemapindex>`;
}

async function storeInR2(bucket: R2Bucket, key: string, content: string): Promise<void> {
  await bucket.put(key, content, {
    httpMetadata: {
      contentType: 'application/xml',
      cacheControl: 'public, max-age=3600',
    },
  });
}

export default {
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    console.log('Sitemap rebuild worker starting');
    const today = new Date().toISOString().slice(0, 10);

    const sitemapList: Array<{ loc: string; lastmod: string }> = [];

    // 1. States sitemap
    const { results: states } = await env.DB
      .prepare('SELECT id, slug, name FROM states ORDER BY name ASC')
      .all<{ id: string; slug: string; name: string }>();

    const statesUrls = [
      { loc: `${SITE_URL}/`, lastmod: today, priority: '1.0', changefreq: 'daily' },
      { loc: `${SITE_URL}/playgrounds`, lastmod: today, priority: '0.9', changefreq: 'weekly' },
      { loc: `${SITE_URL}/features`, lastmod: today, priority: '0.9', changefreq: 'weekly' },
      { loc: `${SITE_URL}/about`, lastmod: today, priority: '0.5', changefreq: 'monthly' },
      { loc: `${SITE_URL}/privacy`, lastmod: today, priority: '0.3', changefreq: 'yearly' },
      { loc: `${SITE_URL}/contact`, lastmod: today, priority: '0.5', changefreq: 'monthly' },
      ...states.map((s) => ({
        loc: `${SITE_URL}/${s.slug}`,
        lastmod: today,
        priority: '0.8',
        changefreq: 'weekly',
      })),
    ];
    await storeInR2(env.MEDIA, 'sitemaps/states.xml', buildSitemap(statesUrls));
    sitemapList.push({ loc: `${SITE_URL}/sitemaps/states.xml`, lastmod: today });

    // 2. Features sitemap
    const { results: features } = await env.DB
      .prepare('SELECT slug FROM features ORDER BY name ASC')
      .all<{ slug: string }>();

    const featuresUrls = features.map((f) => ({
      loc: `${SITE_URL}/features/${f.slug}`,
      lastmod: today,
      priority: '0.7',
      changefreq: 'weekly',
    }));
    await storeInR2(env.MEDIA, 'sitemaps/features.xml', buildSitemap(featuresUrls));
    sitemapList.push({ loc: `${SITE_URL}/sitemaps/features.xml`, lastmod: today });

    // 3. Per-state sitemaps
    for (const state of states) {
      // Playgrounds
      const { results: playgrounds } = await env.DB
        .prepare(
          `SELECT p.slug, p.updated_at, c.slug as city_slug
           FROM playgrounds p
           JOIN cities c ON p.city_id = c.id
           WHERE c.state_id = ? AND p.status = 'published'`
        )
        .bind(state.id)
        .all<{ slug: string; updated_at: string; city_slug: string }>();

      if (playgrounds.length > 0) {
        const pgUrls = playgrounds.map((p) => ({
          loc: `${SITE_URL}/${state.slug}/${p.city_slug}/${p.slug}`,
          lastmod: p.updated_at?.slice(0, 10) ?? today,
          priority: '0.6',
          changefreq: 'monthly',
        }));
        await storeInR2(env.MEDIA, `sitemaps/playgrounds-${state.slug}.xml`, buildSitemap(pgUrls));
        sitemapList.push({ loc: `${SITE_URL}/sitemaps/playgrounds-${state.slug}.xml`, lastmod: today });
      }

      // Cities
      const { results: cities } = await env.DB
        .prepare('SELECT slug FROM cities WHERE state_id = ? AND playground_count >= 2')
        .bind(state.id)
        .all<{ slug: string }>();

      if (cities.length > 0) {
        const cityUrls = cities.map((c) => ({
          loc: `${SITE_URL}/${state.slug}/${c.slug}`,
          lastmod: today,
          priority: '0.7',
          changefreq: 'weekly',
        }));
        await storeInR2(env.MEDIA, `sitemaps/cities-${state.slug}.xml`, buildSitemap(cityUrls));
        sitemapList.push({ loc: `${SITE_URL}/sitemaps/cities-${state.slug}.xml`, lastmod: today });
      }
    }

    // 4. Sitemap index
    const indexXml = buildSitemapIndex(sitemapList);
    await storeInR2(env.MEDIA, 'sitemaps/index.xml', indexXml);

    console.log(`Sitemap rebuild complete: ${sitemapList.length} sitemaps stored in R2`);
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // Serve sitemaps from R2
    if (url.pathname.startsWith('/sitemaps/')) {
      const key = url.pathname.slice(1); // Remove leading /
      const object = await env.MEDIA.get(key);
      if (!object) return new Response('Not found', { status: 404 });

      return new Response(object.body, {
        headers: {
          'Content-Type': 'application/xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }

    if (url.pathname === '/trigger/sitemap-rebuild') {
      return new Response(JSON.stringify({ status: 'Sitemap rebuild triggered' }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response('PlaygroundFinder Sitemap Worker', { status: 200 });
  },
};
