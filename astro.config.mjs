import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  output: 'server',
  adapter: cloudflare({
    platformProxy: {
      enabled: true,
    },
  }),
  site: process.env.SITE_URL || 'https://playgroundfinder.com',
  vite: {
    define: {
      'process.env.SITE_URL': JSON.stringify(process.env.SITE_URL || 'https://playgroundfinder.com'),
    },
  },
});
