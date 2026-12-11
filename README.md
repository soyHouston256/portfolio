# Houston / maxflow.ink

Bilingual Astro portfolio: Spanish at /, English at /en/. The terminal is a static profile presentation, not an input or shell. Every project remains accessible through regular links. No client-side framework is required.

## Content and design
- Authoritative personal/project data: src/data/cv.es.json and cv.en.json. Keep both locales aligned; never invent accomplishments or availability.
- Portfolio, Hero and Projects components define the page. global.css provides the graphite, turquoise and lavender design with an explicit light theme.
- Dark is the initial art direction; the accessible theme toggle persists the visitor’s choice. Content and navigation also work without JavaScript.
- Pichanga has no demo link while unavailable. Do not add Expert, Simulacro, Finanzas or Devhaus without explicit approval.
- Abstract project artwork is decorative CSS, not a screenshot of the actual product.

## Blog
- Spanish-only section at /blog/ (index) and /blog/<slug>/ (post), built with Astro content collections (`src/content/blog/`, schema in `src/content/config.ts`).
- New post = new `.md`/`.mdx` file in `src/content/blog/`; copy `_TEMPLATE.mdx` (files starting with `_` are not published). `draft: true` hides a post outside `npm run dev`.
- Markdown extras: ```mermaid fences render client-side as SVG with the site theme (`src/scripts/mermaid.ts`), `> [!TIP]` / `[!LEARN]` / `[!WARNING]` / `[!NOTE]` callouts (`src/plugins/`), Shiki light/dark code and an automatic table of contents from `##`/`###`.
- Interactive step-by-step diagrams: `<FlowDiagram spec={...} />` (`src/components/blog/flow/`), specs in `src/components/blog/diagrams/`.
- Never publish account IDs, ARNs, endpoints, IPs, secrets or personal data; diagrams describe patterns, not real resources.

## Development

documentation commands:

    npm ci
    npm run dev
    npm run build   # Astro check + static build
    npm run preview

## Production

The portfolio alone is served by nginx on the existing traefik-public Docker network. Do not restart or modify shared Traefik for portfolio changes. Compose configuration remains at /opt/n8n/portfolio/docker-compose.yml.

Before deploying, preserve the running image with a rollback tag and copy Dockerfile/Compose outside this repository. Build and inspect before replacing the service:

    docker compose build --build-arg VCS_REF=$(git rev-parse HEAD) portfolio
    docker compose up -d --no-deps --no-build portfolio

The image OCI revision label and public /version.txt must match the deployed Git SHA. Verify trusted HTTPS, both locales, all 11 cards, mobile widths 390/320, desktop, light/dark, keyboard navigation, reduced motion and no browser console errors. Existing external sites may enforce bot restrictions; do not rewrite authoritative URLs solely for a blocked automated probe.

Rollback: retag the preserved image as portfolio-portfolio and recreate only the portfolio service with --no-build. No DNS changes are needed.
