/**
 * PlaygroundFinder Update Worker
 *
 * Monthly cron worker that refreshes playground data from Google Places API.
 * Updates ratings, review counts, hours, and status.
 *
 * Schedule: 0 3 1 * * (3 AM UTC on the 1st of each month)
 */

interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  GOOGLE_PLACES_API_KEY: string;
  ANTHROPIC_API_KEY: string;
}

interface PlaceDetails {
  result?: {
    name?: string;
    formatted_address?: string;
    formatted_phone_number?: string;
    website?: string;
    opening_hours?: {
      weekday_text?: string[];
    };
    rating?: number;
    user_ratings_total?: number;
    permanently_closed?: boolean;
    business_status?: string;
    photos?: Array<{ photo_reference: string }>;
  };
  status: string;
}

interface PlacesSearchResult {
  results?: Array<{
    place_id: string;
    name: string;
    rating?: number;
    user_ratings_total?: number;
  }>;
  status: string;
}

async function findPlaceId(
  apiKey: string,
  name: string,
  lat: number,
  lng: number
): Promise<string | null> {
  const url = `https://maps.googleapis.com/maps/api/place/nearbysearch/json?location=${lat},${lng}&radius=200&type=park&keyword=${encodeURIComponent(name)}&key=${apiKey}`;

  const resp = await fetch(url);
  if (!resp.ok) return null;

  const data: PlacesSearchResult = await resp.json();
  if (data.status !== 'OK' || !data.results?.length) return null;

  return data.results[0].place_id ?? null;
}

async function getPlaceDetails(apiKey: string, placeId: string): Promise<PlaceDetails | null> {
  const fields = 'name,formatted_address,formatted_phone_number,website,opening_hours,rating,user_ratings_total,permanently_closed,business_status,photos';
  const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=${fields}&key=${apiKey}`;

  const resp = await fetch(url);
  if (!resp.ok) return null;

  return resp.json();
}

async function downloadPhoto(
  apiKey: string,
  photoReference: string,
  media: R2Bucket,
  playgroundId: string,
  index: number
): Promise<string | null> {
  const url = `https://maps.googleapis.com/maps/api/place/photo?maxwidth=800&photo_reference=${photoReference}&key=${apiKey}`;
  const resp = await fetch(url);
  if (!resp.ok) return null;

  const key = `playgrounds/${playgroundId}/photo-${index}.jpg`;
  await media.put(key, resp.body, {
    httpMetadata: { contentType: 'image/jpeg' },
  });
  return key;
}

export default {
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    console.log('Update worker starting, cron:', event.cron);

    const batchSize = 50;
    const today = new Date().toISOString().slice(0, 10);
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    // Get playgrounds needing update (verified > 30 days ago or never)
    const { results: toUpdate } = await env.DB
      .prepare(
        `SELECT id, name, lat, lng, photos FROM playgrounds
         WHERE status = 'published'
         AND (last_verified IS NULL OR last_verified < ?)
         ORDER BY last_verified ASC NULLS FIRST
         LIMIT ?`
      )
      .bind(cutoff, batchSize)
      .all<{ id: string; name: string; lat: number; lng: number; photos: string | null }>();

    console.log(`Updating ${toUpdate.length} playgrounds`);

    for (const playground of toUpdate) {
      try {
        // Find the place ID from Google
        const placeId = await findPlaceId(
          env.GOOGLE_PLACES_API_KEY,
          playground.name,
          playground.lat,
          playground.lng
        );

        if (!placeId) {
          // Just update last_verified timestamp
          await env.DB
            .prepare('UPDATE playgrounds SET last_verified = ? WHERE id = ?')
            .bind(today, playground.id)
            .run();
          continue;
        }

        const details = await getPlaceDetails(env.GOOGLE_PLACES_API_KEY, placeId);
        if (!details?.result) {
          await env.DB
            .prepare('UPDATE playgrounds SET last_verified = ? WHERE id = ?')
            .bind(today, playground.id)
            .run();
          continue;
        }

        const result = details.result;
        const isPermanentlyClosed =
          result.permanently_closed === true ||
          result.business_status === 'PERMANENTLY_CLOSED';

        // Download photos if we don't have any yet
        let photoKeys: string[] = [];
        if (!playground.photos && result.photos?.length) {
          const photoPromises = result.photos
            .slice(0, 3)
            .map((photo, idx) =>
              downloadPhoto(env.GOOGLE_PLACES_API_KEY, photo.photo_reference, env.MEDIA, playground.id, idx)
            );
          const downloaded = await Promise.allSettled(photoPromises);
          photoKeys = downloaded
            .filter((r): r is PromiseFulfilledResult<string | null> => r.status === 'fulfilled')
            .map((r) => r.value)
            .filter((k): k is string => k !== null);
        }

        // Build hours string
        let hours: string | null = null;
        if (result.opening_hours?.weekday_text?.length) {
          hours = result.opening_hours.weekday_text.join('; ');
        }

        await env.DB
          .prepare(
            `UPDATE playgrounds SET
              rating = COALESCE(?, rating),
              review_count = COALESCE(?, review_count),
              phone = COALESCE(?, phone),
              website = COALESCE(?, website),
              hours = COALESCE(?, hours),
              photos = CASE WHEN ? IS NOT NULL THEN ? ELSE photos END,
              status = CASE WHEN ? = 1 THEN 'archived' ELSE status END,
              last_verified = ?,
              updated_at = ?
            WHERE id = ?`
          )
          .bind(
            result.rating ?? null,
            result.user_ratings_total ?? null,
            result.formatted_phone_number ?? null,
            result.website ?? null,
            hours,
            photoKeys.length > 0 ? JSON.stringify(photoKeys) : null,
            photoKeys.length > 0 ? JSON.stringify(photoKeys) : null,
            isPermanentlyClosed ? 1 : 0,
            today,
            today,
            playground.id
          )
          .run();

        if (isPermanentlyClosed) {
          console.log(`Archived closed playground: ${playground.name} (${playground.id})`);
        }

        // Rate limit: 10 QPS for Places API
        await new Promise((r) => setTimeout(r, 100));
      } catch (err) {
        console.error(`Error updating playground ${playground.id}:`, err);
      }
    }

    console.log('Update worker complete');
  },

  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/trigger/update') {
      return new Response(JSON.stringify({ status: 'Update worker triggered manually' }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('PlaygroundFinder Update Worker', { status: 200 });
  },
};
