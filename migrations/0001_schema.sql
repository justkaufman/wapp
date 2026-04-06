-- TIER 1
CREATE TABLE IF NOT EXISTS states (
  id                TEXT PRIMARY KEY,
  slug              TEXT NOT NULL,
  name              TEXT NOT NULL,
  description       TEXT,
  playground_count  INTEGER DEFAULT 0
);

-- TIER 2
CREATE TABLE IF NOT EXISTS cities (
  id                TEXT PRIMARY KEY,
  slug              TEXT NOT NULL,
  name              TEXT NOT NULL,
  state_id          TEXT NOT NULL REFERENCES states(id),
  description       TEXT,
  playground_count  INTEGER DEFAULT 0,
  lat               REAL,
  lng               REAL,
  population        INTEGER
);

-- TIER 3: Leaf pages
CREATE TABLE IF NOT EXISTS playgrounds (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT,
  address       TEXT,
  city_id       TEXT NOT NULL REFERENCES cities(id),
  lat           REAL NOT NULL,
  lng           REAL NOT NULL,
  rating        REAL DEFAULT 0,
  review_count  INTEGER DEFAULT 0,
  age_range     TEXT,
  hours         TEXT,
  phone         TEXT,
  website       TEXT,
  photos        TEXT,
  source        TEXT DEFAULT 'osm',
  status        TEXT DEFAULT 'draft',
  last_verified TEXT,
  created_at    TEXT DEFAULT (datetime('now')),
  updated_at    TEXT DEFAULT (datetime('now'))
);

-- TIER 1 + cross-link
CREATE TABLE IF NOT EXISTS features (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  icon        TEXT
);

-- Junction
CREATE TABLE IF NOT EXISTS playground_features (
  playground_id TEXT NOT NULL REFERENCES playgrounds(id),
  feature_id    TEXT NOT NULL REFERENCES features(id),
  PRIMARY KEY (playground_id, feature_id)
);

-- Age ranges
CREATE TABLE IF NOT EXISTS age_ranges (
  id    TEXT PRIMARY KEY,
  slug  TEXT NOT NULL,
  name  TEXT NOT NULL,
  min   INTEGER,
  max   INTEGER
);

-- Editorial
CREATE TABLE IF NOT EXISTS guides (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL,
  title       TEXT NOT NULL,
  body        TEXT NOT NULL,
  state_id    TEXT REFERENCES states(id),
  city_id     TEXT REFERENCES cities(id),
  guide_type  TEXT,
  published   INTEGER DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now'))
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_playgrounds_city ON playgrounds(city_id);
CREATE INDEX IF NOT EXISTS idx_playgrounds_status ON playgrounds(status);
CREATE INDEX IF NOT EXISTS idx_playgrounds_lat_lng ON playgrounds(lat, lng);
CREATE INDEX IF NOT EXISTS idx_cities_state ON cities(state_id);
CREATE INDEX IF NOT EXISTS idx_cities_slug ON cities(slug);
CREATE INDEX IF NOT EXISTS idx_states_slug ON states(slug);
CREATE INDEX IF NOT EXISTS idx_features_slug ON features(slug);
CREATE INDEX IF NOT EXISTS idx_playground_features_feature ON playground_features(feature_id);
CREATE INDEX IF NOT EXISTS idx_playground_features_playground ON playground_features(playground_id);

-- Seed features
INSERT OR IGNORE INTO features VALUES
  ('splash-pad', 'splash-pad', 'Splash Pad', 'Water play area with sprinklers, jets, and spray features', '💦'),
  ('inclusive', 'inclusive', 'Inclusive', 'Accessible equipment designed for children of all abilities', '♿'),
  ('nature-play', 'nature-play', 'Nature Play', 'Natural elements like logs, boulders, sand, and water features', '🌿'),
  ('dog-friendly', 'dog-friendly', 'Dog Friendly', 'Dogs allowed on leash in the playground area', '🐕'),
  ('covered', 'covered', 'Covered', 'Shade structures or covered areas to protect from sun and rain', '⛱️'),
  ('restrooms', 'restrooms', 'Restrooms', 'Public restroom facilities nearby', '🚻'),
  ('parking', 'parking', 'Free Parking', 'Free parking available nearby', '🅿️'),
  ('swings', 'swings', 'Swings', 'Swing sets including baby swings and accessible swings', '🪀'),
  ('slides', 'slides', 'Slides', 'Slides of various sizes and types', '🛝'),
  ('climbing', 'climbing', 'Climbing Structures', 'Climbing walls, nets, or structures', '🧗'),
  ('sandbox', 'sandbox', 'Sandbox', 'Sand play area', '⛱️'),
  ('basketball', 'basketball', 'Basketball Court', 'Basketball court or hoops nearby', '🏀'),
  ('picnic', 'picnic', 'Picnic Tables', 'Picnic tables and areas for outdoor dining', '🧺'),
  ('security', 'security', 'Fenced', 'Fully fenced perimeter for safety', '🔒'),
  ('fitness', 'fitness', 'Fitness Equipment', 'Adult fitness equipment nearby', '💪');

-- Seed age ranges
INSERT OR IGNORE INTO age_ranges VALUES
  ('toddler', 'toddler', 'Toddler (1–3)', 1, 3),
  ('preschool', 'preschool', 'Preschool (3–5)', 3, 5),
  ('school-age', 'school-age', 'School Age (5–12)', 5, 12),
  ('teen', 'teen', 'Teen (12+)', 12, 99),
  ('all-ages', 'all-ages', 'All Ages', 0, 99);
