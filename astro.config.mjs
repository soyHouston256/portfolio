import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import mdx from '@astrojs/mdx';
import remarkMermaid from './src/plugins/remark-mermaid.mjs';
import remarkCallouts from './src/plugins/remark-callouts.mjs';

// Normalize the base so `import.meta.env.BASE_URL` always ends with a slash.
// This makes string-concatenated public/ asset paths
// (`import.meta.env.BASE_URL + 'me.webp'`) correct whether BASE_PATH is set as
// `/portfolio` or `/portfolio/`.
const rawBase = process.env.BASE_PATH || '/';
const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

export default defineConfig({
  // `site` and `base` are env-driven so the same codebase builds for both
  // deploy targets:
  //   - soyhouston.com (Docker/nginx): defaults below — root build.
  //   - GitHub Pages subpath: BASE_PATH=/portfolio SITE_URL=https://soyhouston256.github.io
  site: process.env.SITE_URL || 'https://soyhouston.com',
  base,
  i18n: {
    defaultLocale: 'es',
    locales: ['es', 'en'],
    routing: {
      prefixDefaultLocale: false,
    },
  },
  markdown: {
    // Blog: ```mermaid fences are drawn client-side; `> [!TIP]` blocks become callouts.
    remarkPlugins: [remarkMermaid, remarkCallouts],
    // Dual Shiki themes: global.css switches to the dark palette under [data-theme=dark].
    shikiConfig: {
      themes: { light: 'github-light', dark: 'github-dark-dimmed' },
      wrap: false,
    },
  },
  integrations: [sitemap(), mdx()],
});
