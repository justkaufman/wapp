/**
 * PlaygroundFinder Discovery Worker
 *
 * Scheduled cron worker that discovers new playgrounds via OSM Overpass API
 * and writes draft records to D1.
 *
 * Schedule: 0 2 * * * (2 AM UTC daily)
 * Manual trigger: GET /trigger/discovery?state=texas
 */

interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  GOOGLE_PLACES_API_KEY: string;
  ANTHROPIC_API_KEY: string;
}

interface OsmNode {
  type: 'node';
  id: number;
  lat: number;
  lon: number;
  tags: Record<string, string>;
}

interface OsmResponse {
  elements: OsmNode[];
}

interface NominatimResult {
  address: {
    city?: string;
    town?: string;
    village?: string;
    county?: string;
    state?: string;
    country_code?: string;
  };
  display_name: string;
}

// US states: name → slug + id mapping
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

function toSlug(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function osmTagsToFeatureIds(tags: Record<string, string>): string[] {
  const features: string[] = [];
  if (tags['playground:features'] === 'splash_pad' || tags['water_play'] === 'yes') {
    features.push('splash-pad');
  }
  if (tags['wheelchair'] === 'yes' || tags['access'] === 'yes') {
    features.push('inclusive');
  }
  if (tags['natural_surface'] === 'yes') {
    features.push('nature-play');
  }
  if (tags['dogs'] === 'yes') {
    features.push('dog-friendly');
  }
  if (tags['covered'] === 'yes') {
    features.push('covered');
  }
  if (tags['toilets'] === 'yes' || tags['toilets:nearby'] === 'yes') {
    features.push('restrooms');
  }
  if (tags['parking'] === 'yes') {
    features.push('parking');
  }
  if (tags['playground:swing'] === 'yes') {
    features.push('swings');
  }
  if (tags['playground:slide'] === 'yes') {
    features.push('slides');
  }
  if (tags['playground:climbingframe'] === 'yes') {
    features.push('climbing');
  }
  return features;
}

async function queryOsmState(stateAdminRelId: string): Promise<OsmNode[]> {
  const query = `[out:json][timeout:120];
area(${stateAdminRelId})->.state;
node["leisure"="playground"](area.state);
out body;`;
  const resp = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: query,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  if (!resp.ok) throw new Error(`OSM Overpass error: ${resp.status}`);
  const data: OsmResponse = await resp.json();
  return data.elements.filter((e) => e.type === 'node');
}

async function reverseGeocode(lat: number, lon: number): Promise<NominatimResult | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&addressdetails=1`;
  const resp = await fetch(url, {
    headers: {
      'User-Agent': 'PlaygroundFinder/1.0 (hello@playgroundfinder.com)',
      'Accept-Language': 'en-US,en',
    },
  });
  if (!resp.ok) return null;
  return resp.json();
}

async function getOrCreateState(db: D1Database, stateName: string): Promise<string | null> {
  const info = US_STATES.find(
    (s) => s.name.toLowerCase() === stateName.toLowerCase()
  );
  if (!info) return null;

  // Check if state exists
  const existing = await db
    .prepare('SELECT id FROM states WHERE id = ?')
    .bind(info.id)
    .first<{ id: string }>();

  if (existing) return info.id;

  // Create state
  await db
    .prepare('INSERT OR IGNORE INTO states (id, slug, name) VALUES (?, ?, ?)')
    .bind(info.id, info.slug, info.name)
    .run();

  return info.id;
}

async function getOrCreateCity(
  db: D1Database,
  cityName: string,
  stateId: string,
  lat: number | null,
  lng: number | null
): Promise<string | null> {
  const citySlug = toSlug(cityName);
  const cityId = `${stateId}-${citySlug}`;

  const existing = await db
    .prepare('SELECT id FROM cities WHERE id = ?')
    .bind(cityId)
    .first<{ id: string }>();

  if (existing) return cityId;

  await db
    .prepare(
      'INSERT OR IGNORE INTO cities (id, slug, name, state_id, lat, lng) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .bind(cityId, citySlug, cityName, stateId, lat, lng)
    .run();

  return cityId;
}

async function processState(db: D1Database, stateName: string, osmNodes: OsmNode[]): Promise<{ created: number; skipped: number }> {
  let created = 0;
  let skipped = 0;

  const stateId = await getOrCreateState(db, stateName);
  if (!stateId) {
    console.log(`Unknown state: ${stateName}`);
    return { created, skipped };
  }

  // Get existing playgrounds in this state for deduplication
  const { results: existingPlaygrounds } = await db
    .prepare(
      `SELECT p.lat, p.lng FROM playgrounds p
       JOIN cities c ON p.city_id = c.id
       WHERE c.state_id = ?`
    )
    .bind(stateId)
    .all<{ lat: number; lng: number }>();

  for (const node of osmNodes) {
    // Check if playground already exists within 100m
    const isDuplicate = existingPlaygrounds.some(
      (ep) => haversineMeters(node.lat, node.lon, ep.lat, ep.lng) < 100
    );

    if (isDuplicate) {
      skipped++;
      continue;
    }

    // Reverse geocode to get city
    let geocodeResult: NominatimResult | null = null;
    try {
      geocodeResult = await reverseGeocode(node.lat, node.lon);
    } catch (err) {
      console.warn(`Geocoding failed for node ${node.id}:`, err);
    }

    // Extract city name
    const cityName =
      geocodeResult?.address?.city ??
      geocodeResult?.address?.town ??
      geocodeResult?.address?.village ??
      geocodeResult?.address?.county ??
      'Unknown';

    // Skip if not in the US
    if (geocodeResult && geocodeResult.address?.country_code !== 'us') {
      skipped++;
      continue;
    }

    const cityId = await getOrCreateCity(db, cityName, stateId, node.lat, node.lon);
    if (!cityId) {
      skipped++;
      continue;
    }

    const citySlug = toSlug(cityName);
    const pgName = node.tags?.name ?? `Playground in ${cityName}`;
    const pgSlug = toSlug(pgName);
    const pgId = `${stateId}-${citySlug}-${pgSlug}-${node.id}`;
    const featureIds = osmTagsToFeatureIds(node.tags ?? {});

    // Insert playground
    await db
      .prepare(
        `INSERT OR IGNORE INTO playgrounds
         (id, slug, name, city_id, lat, lng, source, status)
         VALUES (?, ?, ?, ?, ?, ?, 'osm', 'draft')`
      )
      .bind(pgId, pgSlug, pgName, cityId, node.lat, node.lon)
      .run();

    // Insert feature associations
    for (const featureId of featureIds) {
      await db
        .prepare(
          'INSERT OR IGNORE INTO playground_features (playground_id, feature_id) VALUES (?, ?)'
        )
        .bind(pgId, featureId)
        .run();
    }

    // Track for deduplication within this batch
    existingPlaygrounds.push({ lat: node.lat, lng: node.lon });
    created++;

    // Rate limiting: small delay every 10 requests
    if (created % 10 === 0) {
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  return { created, skipped };
}

export default {
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    console.log('Discovery worker starting, cron:', event.cron);

    // Determine which 2 states to process today (rotate through all 50)
    const dayOfYear = Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 0)) / 86400000);
    const stateIdx = (dayOfYear * 2) % 50;
    const statesToProcess = [
      US_STATES[stateIdx % 50],
      US_STATES[(stateIdx + 1) % 50],
    ];

    for (const stateInfo of statesToProcess) {
      console.log(`Processing state: ${stateInfo.name}`);
      try {
        // Overpass area IDs for US states (simplified - in production use actual relation IDs)
        // For a real implementation, query the area by name
        const query = `[out:json][timeout:120];
area["name"="${stateInfo.name}"]["admin_level"="4"]->.state;
node["leisure"="playground"](area.state);
out body;`;

        const resp = await fetch('https://overpass-api.de/api/interpreter', {
          method: 'POST',
          body: `data=${encodeURIComponent(query)}`,
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        });

        if (!resp.ok) {
          console.error(`OSM query failed for ${stateInfo.name}: ${resp.status}`);
          continue;
        }

        const data: OsmResponse = await resp.json();
        const nodes = data.elements.filter((e) => e.type === 'node');
        console.log(`Found ${nodes.length} OSM nodes for ${stateInfo.name}`);

        const result = await processState(env.DB, stateInfo.name, nodes);
        console.log(`${stateInfo.name}: created=${result.created}, skipped=${result.skipped}`);

        // Update state playground count
        await env.DB
          .prepare(
            `UPDATE states SET playground_count = (
              SELECT COUNT(p.id) FROM playgrounds p
              JOIN cities c ON p.city_id = c.id
              WHERE c.state_id = ? AND p.status = 'published'
            ) WHERE id = ?`
          )
          .bind(stateInfo.id, stateInfo.id)
          .run();
      } catch (err) {
        console.error(`Error processing ${stateInfo.name}:`, err);
      }
    }

    console.log('Discovery worker complete');
  },

  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/trigger/discovery') {
      const stateParam = url.searchParams.get('state');
      const stateInfo = stateParam
        ? US_STATES.find(
            (s) => s.slug === stateParam || s.name.toLowerCase() === stateParam.toLowerCase()
          )
        : US_STATES[0];

      if (!stateInfo) {
        return new Response('Unknown state', { status: 400 });
      }

      ctx.waitUntil(
        (async () => {
          const query = `[out:json][timeout:120];
area["name"="${stateInfo.name}"]["admin_level"="4"]->.state;
node["leisure"="playground"](area.state);
out body;`;

          const resp = await fetch('https://overpass-api.de/api/interpreter', {
            method: 'POST',
            body: `data=${encodeURIComponent(query)}`,
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          });

          if (resp.ok) {
            const data: OsmResponse = await resp.json();
            const nodes = data.elements.filter((e) => e.type === 'node');
            const result = await processState(env.DB, stateInfo.name, nodes);
            console.log(`Manual trigger: ${stateInfo.name} created=${result.created}, skipped=${result.skipped}`);
          }
        })()
      );

      return new Response(
        JSON.stringify({ status: 'triggered', state: stateInfo.name }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    }

    return new Response('PlaygroundFinder Discovery Worker', { status: 200 });
  },
};
