export interface Playground {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  address: string | null;
  city_id: string;
  lat: number;
  lng: number;
  rating: number;
  review_count: number;
  age_range: string | null;
  hours: string | null;
  phone: string | null;
  website: string | null;
  photos: string | null; // JSON array
  source: string;
  status: string;
  last_verified: string | null;
  created_at: string;
  updated_at: string;
}

export interface City {
  id: string;
  slug: string;
  name: string;
  state_id: string;
  description: string | null;
  playground_count: number;
  lat: number | null;
  lng: number | null;
  population: number | null;
}

export interface State {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  playground_count: number;
}

export interface Feature {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
}

export interface AgeRange {
  id: string;
  slug: string;
  name: string;
  min: number | null;
  max: number | null;
}

export interface Guide {
  id: string;
  slug: string;
  title: string;
  body: string;
  state_id: string | null;
  city_id: string | null;
  guide_type: string | null;
  published: number;
  created_at: string;
}

export interface PlaygroundWithCity extends Playground {
  city_name: string;
  city_slug: string;
  state_id: string;
  state_slug: string;
  state_name: string;
}

export interface CityWithState extends City {
  state_slug: string;
  state_name: string;
}

export interface PlaygroundFeatureCount {
  feature_id: string;
  feature_name: string;
  feature_slug: string;
  feature_icon: string | null;
  count: number;
}

export interface StateFeatureCount {
  state_id: string;
  state_slug: string;
  state_name: string;
  count: number;
}
