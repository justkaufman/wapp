#!/usr/bin/env tsx
/**
 * PlaygroundFinder Seed Script
 *
 * Queries OSM Overpass API for US playgrounds, reverse geocodes them,
 * and outputs SQL INSERT statements to stdout.
 *
 * Usage:
 *   npx tsx scripts/seed.ts                    # All states
 *   npx tsx scripts/seed.ts --state "South Carolina"   # Single state
 *
 * Output:
 *   SQL to stdout (pipe to wrangler d1 execute)
 *   JSON to data/seed.json
 */

import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ─── Types ─────────────────────────────────────────────────────────────────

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
}

interface StateRecord {
  id: string;
  slug: string;
  name: string;
}

interface CityRecord {
  id: string;
  slug: string;
  name: string;
  state_id: string;
}

interface PlaygroundRecord {
  id: string;
  slug: string;
  name: string;
  city_id: string;
  lat: number;
  lng: number;
  age_range?: string;
  source: string;
  features: string[];
}

// ─── State Definitions ──────────────────────────────────────────────────────

const US_STATES: StateRecord[] = [
  { id: 'AL', slug: 'alabama', name: 'Alabama' },
  { id: 'AK', slug: 'alaska', name: 'Alaska' },
  { id: 'AZ', slug: 'arizona', name: 'Arizona' },
  { id: 'AR', slug: 'arkansas', name: 'Arkansas' },
  { id: 'CA', slug: 'california', name: 'California' },
  { id: 'CO', slug: 'colorado', name: 'Colorado' },
  { id: 'CT', slug: 'connecticut', name: 'Connecticut' },
  { id: 'DE', slug: 'delaware', name: 'Delaware' },
  { id: 'FL', slug: 'florida', name: 'Florida' },
  { id: 'GA', slug: 'georgia', name: 'Georgia' },
  { id: 'HI', slug: 'hawaii', name: 'Hawaii' },
  { id: 'ID', slug: 'idaho', name: 'Idaho' },
  { id: 'IL', slug: 'illinois', name: 'Illinois' },
  { id: 'IN', slug: 'indiana', name: 'Indiana' },
  { id: 'IA', slug: 'iowa', name: 'Iowa' },
  { id: 'KS', slug: 'kansas', name: 'Kansas' },
  { id: 'KY', slug: 'kentucky', name: 'Kentucky' },
  { id: 'LA', slug: 'louisiana', name: 'Louisiana' },
  { id: 'ME', slug: 'maine', name: 'Maine' },
  { id: 'MD', slug: 'maryland', name: 'Maryland' },
  { id: 'MA', slug: 'massachusetts', name: 'Massachusetts' },
  { id: 'MI', slug: 'michigan', name: 'Michigan' },
  { id: 'MN', slug: 'minnesota', name: 'Minnesota' },
  { id: 'MS', slug: 'mississippi', name: 'Mississippi' },
  { id: 'MO', slug: 'missouri', name: 'Missouri' },
  { id: 'MT', slug: 'montana', name: 'Montana' },
  { id: 'NE', slug: 'nebraska', name: 'Nebraska' },
  { id: 'NV', slug: 'nevada', name: 'Nevada' },
  { id: 'NH', slug: 'new-hampshire', name: 'New Hampshire' },
  { id: 'NJ', slug: 'new-jersey', name: 'New Jersey' },
  { id: 'NM', slug: 'new-mexico', name: 'New Mexico' },
  { id: 'NY', slug: 'new-york', name: 'New York' },
  { id: 'NC', slug: 'north-carolina', name: 'North Carolina' },
  { id: 'ND', slug: 'north-dakota', name: 'North Dakota' },
  { id: 'OH', slug: 'ohio', name: 'Ohio' },
  { id: 'OK', slug: 'oklahoma', name: 'Oklahoma' },
  { id: 'OR', slug: 'oregon', name: 'Oregon' },
  { id: 'PA', slug: 'pennsylvania', name: 'Pennsylvania' },
  { id: 'RI', slug: 'rhode-island', name: 'Rhode Island' },
  { id: 'SC', slug: 'south-carolina', name: 'South Carolina' },
  { id: 'SD', slug: 'south-dakota', name: 'South Dakota' },
  { id: 'TN', slug: 'tennessee', name: 'Tennessee' },
  { id: 'TX', slug: 'texas', name: 'Texas' },
  { id: 'UT', slug: 'utah', name: 'Utah' },
  { id: 'VT', slug: 'vermont', name: 'Vermont' },
  { id: 'VA', slug: 'virginia', name: 'Virginia' },
  { id: 'WA', slug: 'washington', name: 'Washington' },
  { id: 'WV', slug: 'west-virginia', name: 'West Virginia' },
  { id: 'WI', slug: 'wisconsin', name: 'Wisconsin' },
  { id: 'WY', slug: 'wyoming', name: 'Wyoming' },
];

// ─── Helpers ────────────────────────────────────────────────────────────────

function toSlug(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function sqlStr(val: string | null): string {
  if (val === null) return 'NULL';
  return `'${val.replace(/'/g, "''")}'`;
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

function tagsToAgeRange(tags: Record<string, string>): string | null {
  const minAge = parseInt(tags['playground:min_age'] ?? tags['min_age'] ?? '');
  const maxAge = parseInt(tags['playground:max_age'] ?? tags['max_age'] ?? '');

  if (!isNaN(minAge) && !isNaN(maxAge)) {
    if (minAge <= 1 && maxAge <= 3) return 'toddler';
    if (minAge <= 3 && maxAge <= 5) return 'preschool';
    if (minAge >= 5 && maxAge <= 12) return 'school-age';
    if (minAge >= 12) return 'teen';
    if (minAge === 0 && maxAge >= 99) return 'all-ages';
  }

  return null;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function reverseGeocode(
  lat: number,
  lon: number,
  cache: Map<string, NominatimResult>
): Promise<NominatimResult | null> {
  // Round to 2 decimal places for cache key (city-level precision)
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (cache.has(cacheKey)) {
    return cache.get(cacheKey)!;
  }

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&addressdetails=1&zoom=10`;
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'PlaygroundFinder/1.0 (hello@playgroundfinder.com)',
        'Accept-Language': 'en-US,en',
      },
    });

    if (!resp.ok) return null;

    const result: NominatimResult = await resp.json();
    cache.set(cacheKey, result);
    return result;
  } catch (err) {
    process.stderr.write(`Nominatim error for ${lat},${lon}: ${err}\n`);
    return null;
  }
}

async function queryOsm(stateName: string): Promise<OsmNode[]> {
  const query = `[out:json][timeout:300];
area["name"="${stateName}"]["admin_level"="4"]["ISO3166-2"~"US-"]->.state;
node["leisure"="playground"](area.state);
out body;`;

  process.stderr.write(`Querying OSM Overpass for ${stateName}...\n`);

  const resp = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: `data=${encodeURIComponent(query)}`,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });

  if (!resp.ok) {
    throw new Error(`OSM Overpass error: ${resp.status} ${await resp.text()}`);
  }

  const data: OsmResponse = await resp.json();
  return data.elements.filter((e) => e.type === 'node');
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const stateArgIdx = args.indexOf('--state');
  const targetStateName = stateArgIdx >= 0 ? args[stateArgIdx + 1] : null;

  const statesToProcess = targetStateName
    ? US_STATES.filter(
        (s) =>
          s.name.toLowerCase() === targetStateName.toLowerCase() ||
          s.slug === targetStateName.toLowerCase()
      )
    : US_STATES;

  if (statesToProcess.length === 0) {
    process.stderr.write(`Unknown state: ${targetStateName}\n`);
    process.exit(1);
  }

  process.stderr.write(`Processing ${statesToProcess.length} state(s)\n`);

  const nominatimCache = new Map<string, NominatimResult>();
  const states: StateRecord[] = [];
  const cities: Map<string, CityRecord> = new Map();
  const playgrounds: PlaygroundRecord[] = [];
  const slugCounts: Map<string, number> = new Map();

  const sqlLines: string[] = [
    '-- PlaygroundFinder Seed Data',
    '-- Generated: ' + new Date().toISOString(),
    '',
    'BEGIN TRANSACTION;',
    '',
  ];

  for (const stateInfo of statesToProcess) {
    process.stderr.write(`\nProcessing ${stateInfo.name}...\n`);

    let nodes: OsmNode[] = [];
    try {
      nodes = await queryOsm(stateInfo.name);
      process.stderr.write(`Found ${nodes.length} OSM nodes\n`);
    } catch (err) {
      process.stderr.write(`OSM query failed: ${err}\n`);
      continue;
    }

    // Ensure state record
    states.push(stateInfo);
    sqlLines.push(
      `INSERT OR IGNORE INTO states (id, slug, name) VALUES (${sqlStr(stateInfo.id)}, ${sqlStr(stateInfo.slug)}, ${sqlStr(stateInfo.name)});`
    );

    // Process each node
    let count = 0;
    for (const node of nodes) {
      // Rate limit nominatim: 1 req/sec
      if (count > 0 && count % 1 === 0) {
        await sleep(1100);
      }

      const geo = await reverseGeocode(node.lat, node.lon, nominatimCache);

      // Skip non-US
      if (geo?.address?.country_code && geo.address.country_code !== 'us') {
        continue;
      }

      const cityName =
        geo?.address?.city ??
        geo?.address?.town ??
        geo?.address?.village ??
        geo?.address?.county ??
        'Unknown';

      const citySlug = toSlug(cityName);
      const cityId = `${stateInfo.id}-${citySlug}`;

      // Create city record if new
      if (!cities.has(cityId)) {
        const cityRecord: CityRecord = {
          id: cityId,
          slug: citySlug,
          name: cityName,
          state_id: stateInfo.id,
        };
        cities.set(cityId, cityRecord);
        sqlLines.push(
          `INSERT OR IGNORE INTO cities (id, slug, name, state_id, lat, lng) VALUES (${sqlStr(cityId)}, ${sqlStr(citySlug)}, ${sqlStr(cityName)}, ${sqlStr(stateInfo.id)}, ${node.lat}, ${node.lon});`
        );
      }

      // Build playground record
      const pgName = node.tags?.name ?? `Playground in ${cityName}`;
      const baseSlug = toSlug(pgName);
      const slugKey = `${cityId}/${baseSlug}`;
      const slugCount = (slugCounts.get(slugKey) ?? 0) + 1;
      slugCounts.set(slugKey, slugCount);
      const pgSlug = slugCount > 1 ? `${baseSlug}-${slugCount}` : baseSlug;
      const pgId = `${stateInfo.id}-${citySlug}-${pgSlug}`.slice(0, 100);
      const featureIds = osmTagsToFeatureIds(node.tags ?? {});
      const ageRange = tagsToAgeRange(node.tags ?? {});

      playgrounds.push({
        id: pgId,
        slug: pgSlug,
        name: pgName,
        city_id: cityId,
        lat: node.lat,
        lng: node.lon,
        age_range: ageRange ?? undefined,
        source: 'osm',
        features: featureIds,
      });

      sqlLines.push(
        `INSERT OR IGNORE INTO playgrounds (id, slug, name, city_id, lat, lng, age_range, source, status) VALUES (${sqlStr(pgId)}, ${sqlStr(pgSlug)}, ${sqlStr(pgName)}, ${sqlStr(cityId)}, ${node.lat}, ${node.lon}, ${sqlStr(ageRange)}, 'osm', 'draft');`
      );

      for (const featureId of featureIds) {
        sqlLines.push(
          `INSERT OR IGNORE INTO playground_features (playground_id, feature_id) VALUES (${sqlStr(pgId)}, ${sqlStr(featureId)});`
        );
      }

      count++;
      if (count % 100 === 0) {
        process.stderr.write(`  Processed ${count}/${nodes.length} nodes...\n`);
      }
    }

    process.stderr.write(`${stateInfo.name}: ${count} playgrounds processed\n`);

    // Update counts
    sqlLines.push(
      `UPDATE cities SET playground_count = (SELECT COUNT(*) FROM playgrounds WHERE city_id = cities.id) WHERE state_id = ${sqlStr(stateInfo.id)};`
    );
    sqlLines.push(
      `UPDATE states SET playground_count = (SELECT COUNT(p.id) FROM playgrounds p JOIN cities c ON p.city_id = c.id WHERE c.state_id = states.id) WHERE id = ${sqlStr(stateInfo.id)};`
    );
  }

  sqlLines.push('', 'COMMIT;', '');

  // Output SQL to stdout
  process.stdout.write(sqlLines.join('\n'));

  // Write JSON to data/
  const dataDir = path.join(__dirname, '..', 'data');
  await fs.mkdir(dataDir, { recursive: true });
  const seedData = { states, cities: Array.from(cities.values()), playgrounds };
  await fs.writeFile(
    path.join(dataDir, 'seed.json'),
    JSON.stringify(seedData, null, 2)
  );

  process.stderr.write(`\nDone! ${playgrounds.length} playgrounds written.\n`);
  process.stderr.write(`JSON written to data/seed.json\n`);
}

main().catch((err) => {
  process.stderr.write(`Fatal error: ${err}\n`);
  process.exit(1);
});
