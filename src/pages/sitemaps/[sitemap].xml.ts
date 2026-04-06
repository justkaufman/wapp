import type { APIRoute } from 'astro';
import {
  getAllStates,
  getAllFeatures,
  getAllPublishedSlugs,
  getCitiesByState,
} from '../../lib/db';

const SITE_URL = 'https://playgroundfinder.com';

function xmlEscape(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function url(loc: string, lastmod?: string, priority?: string, changefreq?: string): string {
  return `  <url>
    <loc>${xmlEscape(loc)}</loc>
    ${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}
    ${changefreq ? `<changefreq>${changefreq}</changefreq>` : ''}
    ${priority ? `<priority>${priority}</priority>` : ''}
  </url>`;
}

function sitemapXml(urls: string[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>`;
}

function sitemapIndexXml(sitemaps: string[]): string {
  const today = new Date().toISOString().slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemaps.map((s) => `  <sitemap>\n    <loc>${xmlEscape(s)}</loc>\n    <lastmod>${today}</lastmod>\n  </sitemap>`).join('\n')}
</sitemapindex>`;
}

export const GET: APIRoute = async ({ params, locals }) => {
  const db = (locals as App.Locals).runtime.env.DB;
  const { sitemap } = params;

  if (!sitemap) {
    return new Response('Not found', { status: 404 });
  }

  try {
    // Sitemap index
    if (sitemap === 'index') {
      const states = await getAllStates(db);
      const sitemapUrls = [
        `${SITE_URL}/sitemaps/states.xml`,
        `${SITE_URL}/sitemaps/features.xml`,
        ...states.map((s) => `${SITE_URL}/sitemaps/playgrounds-${s.slug}.xml`),
        ...states.map((s) => `${SITE_URL}/sitemaps/cities-${s.slug}.xml`),
        ...states.map((s) => `${SITE_URL}/sitemaps/filters-${s.slug}.xml`),
      ];
      return new Response(sitemapIndexXml(sitemapUrls), {
        headers: { 'Content-Type': 'application/xml; charset=utf-8' },
      });
    }

    // States sitemap
    if (sitemap === 'states') {
      const states = await getAllStates(db);
      const urls = [
        url(`${SITE_URL}/`, undefined, '1.0', 'daily'),
        url(`${SITE_URL}/playgrounds`, undefined, '0.9', 'weekly'),
        url(`${SITE_URL}/features`, undefined, '0.9', 'weekly'),
        url(`${SITE_URL}/about`, undefined, '0.5', 'monthly'),
        url(`${SITE_URL}/privacy`, undefined, '0.3', 'yearly'),
        url(`${SITE_URL}/contact`, undefined, '0.5', 'monthly'),
        ...states.map((s) => url(`${SITE_URL}/${s.slug}`, undefined, '0.8', 'weekly')),
      ];
      return new Response(sitemapXml(urls), {
        headers: { 'Content-Type': 'application/xml; charset=utf-8' },
      });
    }

    // Features sitemap
    if (sitemap === 'features') {
      const features = await getAllFeatures(db);
      const urls = features.map((f) =>
        url(`${SITE_URL}/features/${f.slug}`, undefined, '0.7', 'weekly')
      );
      return new Response(sitemapXml(urls), {
        headers: { 'Content-Type': 'application/xml; charset=utf-8' },
      });
    }

    // Playgrounds per state: playgrounds-{state}
    const playgroundsMatch = sitemap.match(/^playgrounds-(.+)$/);
    if (playgroundsMatch) {
      const stateSlug = playgroundsMatch[1];
      const slugs = await getAllPublishedSlugs(db);
      const stateSlugs = slugs.filter((s) => s.stateSlug === stateSlug);
      const urls = stateSlugs.map(({ stateSlug: ss, citySlug, playgroundSlug }) =>
        url(`${SITE_URL}/${ss}/${citySlug}/${playgroundSlug}`, undefined, '0.6', 'monthly')
      );
      if (urls.length === 0) {
        return new Response(sitemapXml([]), {
          headers: { 'Content-Type': 'application/xml; charset=utf-8' },
        });
      }
      return new Response(sitemapXml(urls), {
        headers: { 'Content-Type': 'application/xml; charset=utf-8' },
      });
    }

    // Cities per state: cities-{state}
    const citiesMatch = sitemap.match(/^cities-(.+)$/);
    if (citiesMatch) {
      const stateSlug = citiesMatch[1];
      const states = await getAllStates(db);
      const state = states.find((s) => s.slug === stateSlug);
      if (!state) return new Response('Not found', { status: 404 });
      const cities = await getCitiesByState(db, state.id);
      const urls = cities
        .filter((c) => c.playground_count >= 2)
        .map((c) => url(`${SITE_URL}/${stateSlug}/${c.slug}`, undefined, '0.7', 'weekly'));
      return new Response(sitemapXml(urls), {
        headers: { 'Content-Type': 'application/xml; charset=utf-8' },
      });
    }

    // Filter pages per state: filters-{state}
    const filtersMatch = sitemap.match(/^filters-(.+)$/);
    if (filtersMatch) {
      const stateSlug = filtersMatch[1];
      const features = await getAllFeatures(db);
      const states = await getAllStates(db);
      const state = states.find((s) => s.slug === stateSlug);
      if (!state) return new Response('Not found', { status: 404 });
      const cities = await getCitiesByState(db, state.id);
      const activeCities = cities.filter((c) => c.playground_count >= 2);
      const ageRangeSlugs = ['toddler', 'preschool', 'school-age', 'teen', 'all-ages'];

      const urls: string[] = [
        // State-level feature filters
        ...features.map((f) =>
          url(`${SITE_URL}/${stateSlug}/features/${f.slug}`, undefined, '0.5', 'monthly')
        ),
        // State-level age filters
        ...ageRangeSlugs.map((a) =>
          url(`${SITE_URL}/${stateSlug}/ages/${a}`, undefined, '0.5', 'monthly')
        ),
        // City-level feature filters
        ...activeCities.flatMap((c) =>
          features.map((f) =>
            url(`${SITE_URL}/${stateSlug}/${c.slug}/features/${f.slug}`, undefined, '0.4', 'monthly')
          )
        ),
        // City-level age filters
        ...activeCities.flatMap((c) =>
          ageRangeSlugs.map((a) =>
            url(`${SITE_URL}/${stateSlug}/${c.slug}/ages/${a}`, undefined, '0.4', 'monthly')
          )
        ),
      ];
      return new Response(sitemapXml(urls), {
        headers: { 'Content-Type': 'application/xml; charset=utf-8' },
      });
    }

    return new Response('Not found', { status: 404 });
  } catch (err) {
    console.error('Sitemap error:', err);
    return new Response('Internal error', { status: 500 });
  }
};
