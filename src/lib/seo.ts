import type { Playground, PlaygroundWithCity, City, CityWithState, State, Feature, AgeRange, Guide } from './types';

const SITE_URL = 'https://playgroundfinder.com';

// ─── Title Helpers ─────────────────────────────────────────────────────────

export function playgroundTitle(name: string, city: string, state: string): string {
  return `${name} – Playground in ${city}, ${state} | PlaygroundFinder`;
}

export function cityTitle(city: string, state: string, count: number): string {
  return `${count} Playgrounds in ${city}, ${state} | PlaygroundFinder`;
}

export function stateTitle(state: string, count: number, cityCount: number): string {
  return `${count} Playgrounds in ${cityCount} Cities in ${state} | PlaygroundFinder`;
}

export function featureTitle(feature: Feature): string {
  return `${feature.name} Playgrounds Across the US | PlaygroundFinder`;
}

export function filterTitle(
  filterType: 'feature' | 'age',
  filterName: string,
  city?: string,
  state?: string,
): string {
  if (city && state) {
    return `${filterName} Playgrounds in ${city}, ${state} | PlaygroundFinder`;
  }
  if (state) {
    return `${filterName} Playgrounds in ${state} | PlaygroundFinder`;
  }
  return `${filterName} Playgrounds | PlaygroundFinder`;
}

// ─── Description Helpers ───────────────────────────────────────────────────

export function playgroundDescription(
  playground: Playground,
  city: string,
  state: string,
): string {
  if (playground.description) {
    return playground.description.slice(0, 155);
  }
  const rating = playground.rating > 0 ? ` Rated ${playground.rating.toFixed(1)}/5.` : '';
  return `${playground.name} is a playground in ${city}, ${state}.${rating} Find hours, photos, features, and directions.`;
}

export function cityDescription(city: string, state: string, count: number): string {
  return `Find all ${count} playgrounds in ${city}, ${state}. Browse by feature, age range, and more. Free, family-friendly outdoor play for all ages.`;
}

export function stateDescription(state: string, count: number, cityCount: number): string {
  return `Discover ${count} playgrounds across ${cityCount} cities in ${state}. Find splash pads, inclusive playgrounds, nature play areas, and more.`;
}

export function featureDescription(feature: Feature): string {
  if (feature.description) {
    return `Find ${feature.name.toLowerCase()} playgrounds near you. ${feature.description}`;
  }
  return `Browse playgrounds with ${feature.name.toLowerCase()} features across the United States.`;
}

export function filterDescription(
  filterType: 'feature' | 'age',
  filterName: string,
  count: number,
  city?: string,
  state?: string,
): string {
  const location = city && state ? `${city}, ${state}` : state || 'the US';
  return `Browse ${count} ${filterName.toLowerCase()} playground${count !== 1 ? 's' : ''} in ${location}. Family-friendly outdoor play for every child.`;
}

// ─── Canonical URL Helpers ─────────────────────────────────────────────────

export function playgroundUrl(stateSlug: string, citySlug: string, playgroundSlug: string): string {
  return `${SITE_URL}/${stateSlug}/${citySlug}/${playgroundSlug}`;
}

export function cityUrl(stateSlug: string, citySlug: string): string {
  return `${SITE_URL}/${stateSlug}/${citySlug}`;
}

export function stateUrl(stateSlug: string): string {
  return `${SITE_URL}/${stateSlug}`;
}

export function featureUrl(featureSlug: string): string {
  return `${SITE_URL}/features/${featureSlug}`;
}

// ─── JSON-LD Schemas ───────────────────────────────────────────────────────

export function playgroundJsonLd(
  playground: PlaygroundWithCity,
  features: Feature[],
): object {
  const photos: string[] = [];
  if (playground.photos) {
    try {
      const parsed = JSON.parse(playground.photos);
      if (Array.isArray(parsed)) {
        photos.push(...parsed.map((k: string) =>
          k.startsWith('http') ? k : `https://r2.playgroundfinder.com/${k}`
        ));
      }
    } catch { /* ignore */ }
  }

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Park',
    name: playground.name,
    description: playground.description ?? undefined,
    url: playgroundUrl(playground.state_slug, playground.city_slug, playground.slug),
    geo: {
      '@type': 'GeoCoordinates',
      latitude: playground.lat,
      longitude: playground.lng,
    },
    address: playground.address ? {
      '@type': 'PostalAddress',
      streetAddress: playground.address,
      addressLocality: playground.city_name,
      addressRegion: playground.state_name,
      addressCountry: 'US',
    } : undefined,
    amenityFeature: features.map((f) => ({
      '@type': 'LocationFeatureSpecification',
      name: f.name,
      value: true,
    })),
  };

  if (playground.rating > 0 && playground.review_count > 0) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: playground.rating.toFixed(1),
      reviewCount: playground.review_count,
      bestRating: 5,
      worstRating: 1,
    };
  }

  if (playground.hours) {
    schema.openingHours = playground.hours;
  }

  if (photos.length > 0) {
    schema.image = photos;
  }

  return schema;
}

export function cityJsonLd(
  city: CityWithState,
  playgrounds: Playground[],
): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `Playgrounds in ${city.name}, ${city.state_name}`,
    description: cityDescription(city.name, city.state_name, playgrounds.length),
    url: cityUrl(city.state_slug, city.slug),
    numberOfItems: playgrounds.length,
    itemListElement: playgrounds.slice(0, 10).map((p, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      url: playgroundUrl(city.state_slug, city.slug, p.slug),
      name: p.name,
    })),
  };
}

export function stateJsonLd(
  state: State,
  cities: City[],
): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `Playgrounds in ${state.name}`,
    description: stateDescription(state.name, state.playground_count, cities.length),
    url: stateUrl(state.slug),
    numberOfItems: cities.length,
    itemListElement: cities.slice(0, 10).map((c, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      url: cityUrl(state.slug, c.slug),
      name: c.name,
    })),
  };
}

export function breadcrumbJsonLd(
  items: Array<{ label: string; href?: string }>,
): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.label,
      ...(item.href ? { item: item.href.startsWith('http') ? item.href : `${SITE_URL}${item.href}` } : {}),
    })),
  };
}
