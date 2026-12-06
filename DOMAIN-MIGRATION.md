# Domain migration: maxflow.ink → soyhouston.com

## Scope and preflight (2026-12-06)

Started from clean commit 464ec86a01fc59515c743177dc82146f6ae115cc. Preserve terminal/git-log design, both locales, all 11 selected projects and all contact/social/project URLs. Only personal website URL and portfolio brand change.

Both authoritative servers (dns1/dns2.registrar-servers.com), Cloudflare 1.1.1.1 and Google 8.8.8.8 returned A 45.67.221.162 for soyhouston.com, www.soyhouston.com, maxflow.ink and www.maxflow.ink; no AAAA/CNAME/CAA conflicts. This matches the VPS eth0 IPv4. No DNS or mail records were changed.

## Safe activation

1. Back up route and running image. Add only the four exact hostnames to the portfolio router, keeping old content working.
2. Verify trusted HTTPS on all hosts before enabling any migration redirects. Initial new-host default certificate was replaced by Let's Encrypt automatically through existing resolver.
3. Build/check the portfolio with new site URL; verify canonical, hreflang, OG, JSON-LD, sitemap and robots. Recreate only portfolio with a revision-labelled image.
4. Install exact-host permanent redirect routes for maxflow.ink, www.maxflow.ink and www.soyhouston.com to https://soyhouston.com, preserving the captured path/query. Never use a wildcard host rule. Shared HTTP→HTTPS redirection may add one hop.
5. Test ES /, EN /en/, /en normalization, assets, encoded path/query, fragments in browser, mobile and desktop. Compare unrelated route checksums and Traefik start timestamp.

## SEO owner follow-up

Following [Google Search Central site-move guidance](https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes): keep design/content unchanged during the domain move; preserve one-to-one URL mapping; use permanent redirects and self-canonicals/new hreflang. Production stays indexable.

Owner must verify old/new properties in Search Console, submit Change of Address for the moved portfolio host variants only (not project/admin/API subdomains), submit https://soyhouston.com/sitemap-index.xml, and monitor indexing, crawl errors and traffic for several weeks. Search Console operations are NOT performed by this deployment. Keep old domain registration, DNS, TLS and redirects for at least one year after activation (through 2027-12-06), preferably indefinitely. Update profile/backlink URLs selectively; never rewrite genuine project/email URLs.

## Rollback

Backup directory: /opt/n8n/portfolio-migration-backups/20261206. Original route: portfolio.yml. Original image: portfolio-portfolio:before-soyhouston-20261206. routes.sha256 and traefik-started.txt record shared infrastructure baseline.

Restore original route first (removes migration redirects), retag original image as portfolio-portfolio:latest, then run `docker compose up -d --no-deps --no-build portfolio` from /opt/n8n/portfolio. Restore source via a scoped revert if required; do not reset unrelated work. Do not restart Traefik or change DNS/mail. Browser-cached permanent redirects can persist after rollback; keep the new host available if a post-launch rollback is necessary.

## Verified deployment evidence

- Application commit deployed and published: `951aa3e888e9b6230db37ceab102f49360dd073b`; `/version.txt` and container OCI revision match. Subsequent documentation-only commits do not change this application image.
- `npm run build`: 38 files, zero errors/warnings/hints. Docker build succeeded; only portfolio recreated.
- Trusted Let's Encrypt certificate SAN includes all four hosts; curl verification result 0. Canonical / and /en/ return 200. /en normalizes to /en/.
- Actual Traefik permanent responses: GET returns 301; HEAD returns 308. HTTPS aliases redirect once to canonical; HTTP aliases have two hops via the existing shared HTTPS upgrade. No loops. `/a%20b?x=a%2Fb&x=two` is preserved literally in Location. Old HTTP `/me.webp?source=old` reaches canonical asset with 200.
- Canonical, reciprocal ES/EN/x-default hreflang, OG URLs/images, Person JSON-LD, robots sitemap and both sitemap URLs use soyhouston.com. No noindex.
- Browser Chromium at 1440, 390 and 320 px: both locales, 11 project cards each, no horizontal overflow, no page errors. Screenshots in backup directory. Browser migration retains query and #projects fragment, landing at the project section.
- Deep equality against pre-migration CV JSON passes after changing only basics.url: contacts, socials, projects and employment unchanged.
- All 23 unrelated dynamic route checksums unchanged. Traefik start timestamp remains `2026-10-18T15:27:37.161793062Z`. algorithm.maxflow.ink, links.maxflow.ink and openclaw.maxflow.ink remain HTTP 200. No DNS/mail records modified.

Live route is `/opt/n8n/traefik/dynamic/portfolio.yml`; its versioned reference is `deploy/portfolio.traefik.yml`. No DNS action remains. Search Console owner steps above are still pending.
