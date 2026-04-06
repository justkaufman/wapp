import type {
  Playground,
  PlaygroundWithCity,
  City,
  CityWithState,
  State,
  Feature,
  AgeRange,
  Guide,
  PlaygroundFeatureCount,
  StateFeatureCount,
} from './types';

// ─── Playground Queries ────────────────────────────────────────────────────

export async function getPlayground(
  db: D1Database,
  stateSlug: string,
  citySlug: string,
  playgroundSlug: string,
): Promise<PlaygroundWithCity | null> {
  try {
    const result = await db
      .prepare(
        `SELECT p.*, c.name as city_name, c.slug as city_slug, c.state_id,
                s.slug as state_slug, s.name as state_name
         FROM playgrounds p
         JOIN cities c ON p.city_id = c.id
         JOIN states s ON c.state_id = s.id
         WHERE s.slug = ? AND c.slug = ? AND p.slug = ?
         LIMIT 1`,
      )
      .bind(stateSlug, citySlug, playgroundSlug)
      .first<PlaygroundWithCity>();
    return result ?? null;
  } catch (err) {
    console.error('getPlayground error:', err);
    return null;
  }
}

export async function getPlaygroundsByCity(
  db: D1Database,
  cityId: string,
  status = 'published',
): Promise<Playground[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT * FROM playgrounds WHERE city_id = ? AND status = ?
         ORDER BY rating DESC, name ASC`,
      )
      .bind(cityId, status)
      .all<Playground>();
    return results;
  } catch (err) {
    console.error('getPlaygroundsByCity error:', err);
    return [];
  }
}

export async function getNearbyPlaygrounds(
  db: D1Database,
  lat: number,
  lng: number,
  cityId: string,
  limit = 3,
): Promise<Playground[]> {
  try {
    // Approximate distance using Pythagorean distance (fine for nearby)
    const { results } = await db
      .prepare(
        `SELECT *,
           ((lat - ?) * (lat - ?) + (lng - ?) * (lng - ?)) as dist_sq
         FROM playgrounds
         WHERE city_id = ? AND status = 'published'
         ORDER BY dist_sq ASC
         LIMIT ?`,
      )
      .bind(lat, lat, lng, lng, cityId, limit + 1)
      .all<Playground & { dist_sq: number }>();
    // Exclude exact match (dist_sq = 0)
    return results.filter((p) => p.dist_sq > 0).slice(0, limit);
  } catch (err) {
    console.error('getNearbyPlaygrounds error:', err);
    return [];
  }
}

// ─── City Queries ──────────────────────────────────────────────────────────

export async function getCity(
  db: D1Database,
  stateSlug: string,
  citySlug: string,
): Promise<CityWithState | null> {
  try {
    const result = await db
      .prepare(
        `SELECT c.*, s.slug as state_slug, s.name as state_name
         FROM cities c
         JOIN states s ON c.state_id = s.id
         WHERE s.slug = ? AND c.slug = ?
         LIMIT 1`,
      )
      .bind(stateSlug, citySlug)
      .first<CityWithState>();
    return result ?? null;
  } catch (err) {
    console.error('getCity error:', err);
    return null;
  }
}

export async function getCitiesByState(db: D1Database, stateId: string): Promise<City[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT * FROM cities WHERE state_id = ?
         ORDER BY playground_count DESC, name ASC`,
      )
      .bind(stateId)
      .all<City>();
    return results;
  } catch (err) {
    console.error('getCitiesByState error:', err);
    return [];
  }
}

export async function getNearbyCities(
  db: D1Database,
  lat: number,
  lng: number,
  stateId: string,
  limit = 5,
): Promise<City[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT *,
           ((lat - ?) * (lat - ?) + (lng - ?) * (lng - ?)) as dist_sq
         FROM cities
         WHERE state_id = ? AND lat IS NOT NULL AND lng IS NOT NULL
         ORDER BY dist_sq ASC
         LIMIT ?`,
      )
      .bind(lat, lat, lng, lng, stateId, limit + 1)
      .all<City & { dist_sq: number }>();
    return results.filter((c) => c.dist_sq > 0).slice(0, limit);
  } catch (err) {
    console.error('getNearbyCities error:', err);
    return [];
  }
}

// ─── State Queries ─────────────────────────────────────────────────────────

export async function getState(db: D1Database, stateSlug: string): Promise<State | null> {
  try {
    const result = await db
      .prepare(`SELECT * FROM states WHERE slug = ? LIMIT 1`)
      .bind(stateSlug)
      .first<State>();
    return result ?? null;
  } catch (err) {
    console.error('getState error:', err);
    return null;
  }
}

export async function getAllStates(db: D1Database): Promise<State[]> {
  try {
    const { results } = await db
      .prepare(`SELECT * FROM states ORDER BY name ASC`)
      .all<State>();
    return results;
  } catch (err) {
    console.error('getAllStates error:', err);
    return [];
  }
}

// ─── Feature Queries ───────────────────────────────────────────────────────

export async function getFeature(db: D1Database, slug: string): Promise<Feature | null> {
  try {
    const result = await db
      .prepare(`SELECT * FROM features WHERE slug = ? LIMIT 1`)
      .bind(slug)
      .first<Feature>();
    return result ?? null;
  } catch (err) {
    console.error('getFeature error:', err);
    return null;
  }
}

export async function getAllFeatures(db: D1Database): Promise<Feature[]> {
  try {
    const { results } = await db
      .prepare(`SELECT * FROM features ORDER BY name ASC`)
      .all<Feature>();
    return results;
  } catch (err) {
    console.error('getAllFeatures error:', err);
    return [];
  }
}

export async function getPlaygroundsByFeature(
  db: D1Database,
  featureId: string,
  cityId?: string,
): Promise<PlaygroundWithCity[]> {
  try {
    let query = `SELECT p.*, c.name as city_name, c.slug as city_slug, c.state_id,
                        s.slug as state_slug, s.name as state_name
                 FROM playgrounds p
                 JOIN playground_features pf ON p.id = pf.playground_id
                 JOIN cities c ON p.city_id = c.id
                 JOIN states s ON c.state_id = s.id
                 WHERE pf.feature_id = ? AND p.status = 'published'`;
    const bindings: unknown[] = [featureId];
    if (cityId) {
      query += ` AND p.city_id = ?`;
      bindings.push(cityId);
    }
    query += ` ORDER BY p.rating DESC, p.name ASC`;

    const stmt = db.prepare(query);
    const { results } = await stmt.bind(...bindings).all<PlaygroundWithCity>();
    return results;
  } catch (err) {
    console.error('getPlaygroundsByFeature error:', err);
    return [];
  }
}

export async function getPlaygroundsByAgeRange(
  db: D1Database,
  ageRangeId: string,
  cityId?: string,
): Promise<PlaygroundWithCity[]> {
  try {
    let query = `SELECT p.*, c.name as city_name, c.slug as city_slug, c.state_id,
                        s.slug as state_slug, s.name as state_name
                 FROM playgrounds p
                 JOIN cities c ON p.city_id = c.id
                 JOIN states s ON c.state_id = s.id
                 WHERE p.age_range LIKE ? AND p.status = 'published'`;
    const bindings: unknown[] = [`%${ageRangeId}%`];
    if (cityId) {
      query += ` AND p.city_id = ?`;
      bindings.push(cityId);
    }
    query += ` ORDER BY p.rating DESC, p.name ASC`;

    const stmt = db.prepare(query);
    const { results } = await stmt.bind(...bindings).all<PlaygroundWithCity>();
    return results;
  } catch (err) {
    console.error('getPlaygroundsByAgeRange error:', err);
    return [];
  }
}

export async function getFeaturesForPlayground(
  db: D1Database,
  playgroundId: string,
): Promise<Feature[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT f.* FROM features f
         JOIN playground_features pf ON f.id = pf.feature_id
         WHERE pf.playground_id = ?
         ORDER BY f.name ASC`,
      )
      .bind(playgroundId)
      .all<Feature>();
    return results;
  } catch (err) {
    console.error('getFeaturesForPlayground error:', err);
    return [];
  }
}

export async function getFeaturesByCity(
  db: D1Database,
  cityId: string,
): Promise<PlaygroundFeatureCount[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT f.id as feature_id, f.name as feature_name, f.slug as feature_slug,
                f.icon as feature_icon, COUNT(pf.playground_id) as count
         FROM features f
         JOIN playground_features pf ON f.id = pf.feature_id
         JOIN playgrounds p ON pf.playground_id = p.id
         WHERE p.city_id = ? AND p.status = 'published'
         GROUP BY f.id
         ORDER BY count DESC`,
      )
      .bind(cityId)
      .all<PlaygroundFeatureCount>();
    return results;
  } catch (err) {
    console.error('getFeaturesByCity error:', err);
    return [];
  }
}

export async function getCityFeatureCount(
  db: D1Database,
  cityId: string,
  featureId: string,
): Promise<number> {
  try {
    const result = await db
      .prepare(
        `SELECT COUNT(*) as count FROM playgrounds p
         JOIN playground_features pf ON p.id = pf.playground_id
         WHERE p.city_id = ? AND pf.feature_id = ? AND p.status = 'published'`,
      )
      .bind(cityId, featureId)
      .first<{ count: number }>();
    return result?.count ?? 0;
  } catch (err) {
    console.error('getCityFeatureCount error:', err);
    return 0;
  }
}

export async function getFeatureStateCount(
  db: D1Database,
  featureId: string,
): Promise<StateFeatureCount[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT s.id as state_id, s.slug as state_slug, s.name as state_name,
                COUNT(p.id) as count
         FROM states s
         JOIN cities c ON c.state_id = s.id
         JOIN playgrounds p ON p.city_id = c.id
         JOIN playground_features pf ON pf.playground_id = p.id
         WHERE pf.feature_id = ? AND p.status = 'published'
         GROUP BY s.id
         ORDER BY count DESC`,
      )
      .bind(featureId)
      .all<StateFeatureCount>();
    return results;
  } catch (err) {
    console.error('getFeatureStateCount error:', err);
    return [];
  }
}

// ─── Age Range Queries ─────────────────────────────────────────────────────

export async function getAgeRange(db: D1Database, slug: string): Promise<AgeRange | null> {
  try {
    const result = await db
      .prepare(`SELECT * FROM age_ranges WHERE slug = ? LIMIT 1`)
      .bind(slug)
      .first<AgeRange>();
    return result ?? null;
  } catch (err) {
    console.error('getAgeRange error:', err);
    return null;
  }
}

export async function getAllAgeRanges(db: D1Database): Promise<AgeRange[]> {
  try {
    const { results } = await db
      .prepare(`SELECT * FROM age_ranges ORDER BY min ASC`)
      .all<AgeRange>();
    return results;
  } catch (err) {
    console.error('getAllAgeRanges error:', err);
    return [];
  }
}

// ─── Guide Queries ─────────────────────────────────────────────────────────

export async function getGuide(db: D1Database, slug: string): Promise<Guide | null> {
  try {
    const result = await db
      .prepare(`SELECT * FROM guides WHERE slug = ? AND published = 1 LIMIT 1`)
      .bind(slug)
      .first<Guide>();
    return result ?? null;
  } catch (err) {
    console.error('getGuide error:', err);
    return null;
  }
}

export async function getGuidesByCity(db: D1Database, cityId: string): Promise<Guide[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT * FROM guides WHERE city_id = ? AND published = 1 ORDER BY created_at DESC`,
      )
      .bind(cityId)
      .all<Guide>();
    return results;
  } catch (err) {
    console.error('getGuidesByCity error:', err);
    return [];
  }
}

export async function getGuidesByState(db: D1Database, stateId: string): Promise<Guide[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT * FROM guides WHERE state_id = ? AND published = 1 ORDER BY created_at DESC`,
      )
      .bind(stateId)
      .all<Guide>();
    return results;
  } catch (err) {
    console.error('getGuidesByState error:', err);
    return [];
  }
}

// ─── Aggregate / Dashboard Queries ────────────────────────────────────────

export async function getTopRatedPlaygroundsByState(
  db: D1Database,
  stateId: string,
  limit = 5,
): Promise<PlaygroundWithCity[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT p.*, c.name as city_name, c.slug as city_slug, c.state_id,
                s.slug as state_slug, s.name as state_name
         FROM playgrounds p
         JOIN cities c ON p.city_id = c.id
         JOIN states s ON c.state_id = s.id
         WHERE c.state_id = ? AND p.status = 'published'
         ORDER BY p.rating DESC, p.review_count DESC
         LIMIT ?`,
      )
      .bind(stateId, limit)
      .all<PlaygroundWithCity>();
    return results;
  } catch (err) {
    console.error('getTopRatedPlaygroundsByState error:', err);
    return [];
  }
}

export async function getTopRatedPlaygrounds(
  db: D1Database,
  limit = 10,
): Promise<PlaygroundWithCity[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT p.*, c.name as city_name, c.slug as city_slug, c.state_id,
                s.slug as state_slug, s.name as state_name
         FROM playgrounds p
         JOIN cities c ON p.city_id = c.id
         JOIN states s ON c.state_id = s.id
         WHERE p.status = 'published'
         ORDER BY p.rating DESC, p.review_count DESC
         LIMIT ?`,
      )
      .bind(limit)
      .all<PlaygroundWithCity>();
    return results;
  } catch (err) {
    console.error('getTopRatedPlaygrounds error:', err);
    return [];
  }
}

export async function getTopStatesByPlaygroundCount(
  db: D1Database,
  limit = 10,
): Promise<State[]> {
  try {
    const { results } = await db
      .prepare(`SELECT * FROM states ORDER BY playground_count DESC LIMIT ?`)
      .bind(limit)
      .all<State>();
    return results;
  } catch (err) {
    console.error('getTopStatesByPlaygroundCount error:', err);
    return [];
  }
}

export async function getAllPublishedPlaygroundsByState(
  db: D1Database,
  stateSlug: string,
): Promise<PlaygroundWithCity[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT p.*, c.name as city_name, c.slug as city_slug, c.state_id,
                s.slug as state_slug, s.name as state_name
         FROM playgrounds p
         JOIN cities c ON p.city_id = c.id
         JOIN states s ON c.state_id = s.id
         WHERE s.slug = ? AND p.status = 'published'
         ORDER BY p.name ASC`,
      )
      .bind(stateSlug)
      .all<PlaygroundWithCity>();
    return results;
  } catch (err) {
    console.error('getAllPublishedPlaygroundsByState error:', err);
    return [];
  }
}

export async function getFeaturesByState(
  db: D1Database,
  stateId: string,
): Promise<PlaygroundFeatureCount[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT f.id as feature_id, f.name as feature_name, f.slug as feature_slug,
                f.icon as feature_icon, COUNT(pf.playground_id) as count
         FROM features f
         JOIN playground_features pf ON f.id = pf.feature_id
         JOIN playgrounds p ON pf.playground_id = p.id
         JOIN cities c ON p.city_id = c.id
         WHERE c.state_id = ? AND p.status = 'published'
         GROUP BY f.id
         ORDER BY count DESC`,
      )
      .bind(stateId)
      .all<PlaygroundFeatureCount>();
    return results;
  } catch (err) {
    console.error('getFeaturesByState error:', err);
    return [];
  }
}

export async function getCitiesWithFeature(
  db: D1Database,
  stateId: string,
  featureId: string,
): Promise<(City & { feature_count: number })[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT c.*, COUNT(p.id) as feature_count
         FROM cities c
         JOIN playgrounds p ON p.city_id = c.id
         JOIN playground_features pf ON pf.playground_id = p.id
         WHERE c.state_id = ? AND pf.feature_id = ? AND p.status = 'published'
         GROUP BY c.id
         ORDER BY feature_count DESC`,
      )
      .bind(stateId, featureId)
      .all<City & { feature_count: number }>();
    return results;
  } catch (err) {
    console.error('getCitiesWithFeature error:', err);
    return [];
  }
}

export async function getCitiesWithAgeRange(
  db: D1Database,
  stateId: string,
  ageRangeSlug: string,
): Promise<(City & { age_count: number })[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT c.*, COUNT(p.id) as age_count
         FROM cities c
         JOIN playgrounds p ON p.city_id = c.id
         WHERE c.state_id = ? AND p.age_range LIKE ? AND p.status = 'published'
         GROUP BY c.id
         ORDER BY age_count DESC`,
      )
      .bind(stateId, `%${ageRangeSlug}%`)
      .all<City & { age_count: number }>();
    return results;
  } catch (err) {
    console.error('getCitiesWithAgeRange error:', err);
    return [];
  }
}

// ─── Sitemap Queries ───────────────────────────────────────────────────────

export async function getAllPublishedSlugs(
  db: D1Database,
): Promise<{ stateSlug: string; citySlug: string; playgroundSlug: string }[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT s.slug as stateSlug, c.slug as citySlug, p.slug as playgroundSlug
         FROM playgrounds p
         JOIN cities c ON p.city_id = c.id
         JOIN states s ON c.state_id = s.id
         WHERE p.status = 'published'`,
      )
      .all<{ stateSlug: string; citySlug: string; playgroundSlug: string }>();
    return results;
  } catch (err) {
    console.error('getAllPublishedSlugs error:', err);
    return [];
  }
}

export async function getPlaygroundsLastUpdated(
  db: D1Database,
  limit = 100,
): Promise<{ last_verified: string | null; id: string }[]> {
  try {
    const { results } = await db
      .prepare(
        `SELECT id, last_verified FROM playgrounds
         WHERE status = 'published'
         ORDER BY last_verified ASC NULLS FIRST
         LIMIT ?`,
      )
      .bind(limit)
      .all<{ last_verified: string | null; id: string }>();
    return results;
  } catch (err) {
    console.error('getPlaygroundsLastUpdated error:', err);
    return [];
  }
}
