import { defineConfig } from 'astro/config';

// Static Astro build of the Chiranthan Realty site (migration, not redesign).
export default defineConfig({
  site: 'https://chiranthanrealty.venthancs.com',
  trailingSlash: 'always',
  build: { format: 'directory' },
});
