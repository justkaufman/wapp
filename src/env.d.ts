/// <reference types="astro/client" />
/// <reference types="@cloudflare/workers-types" />

interface Window {
  adsbygoogle: unknown[];
}

type PFEnv = {
  DB: D1Database;
  MEDIA: R2Bucket;
  GOOGLE_PLACES_API_KEY: string;
  ANTHROPIC_API_KEY: string;
  ADSENSE_CLIENT: string;
  ADSENSE_SLOT_MID: string;
  ADSENSE_SLOT_BOTTOM: string;
  SITE_URL: string;
};

declare namespace App {
  interface Locals {
    runtime: {
      env: PFEnv;
    };
  }
}
