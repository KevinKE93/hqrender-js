# Publish the HQRender.js studio

[Cloudflare (`hqrender.laoke.ai`)](https://hqrender.laoke.ai/) is the canonical site.
[GitHub Pages](https://kevinke93.github.io/hqrender-js/) serves the same static build under `/hqrender-js/`.
Keep internal asset and navigation URLs relative so both mounts stay zero-404. Leave the GitHub Pages custom domain field empty so both hosts remain independently reachable while `canonical` consolidates SEO to `https://hqrender.laoke.ai/`.

## Build and verify locally

Use Node.js 22+ from the repository root:

```sh
npm ci
npm run build:demo
npm run build:site
node test/site.cjs
```

`npm run build:site` requires **no headless browser** in CI or Cloudflare Workers Builds because it reuses the checked-in `site/og-cover.png`. Pass `--cover` (`npm run build:site -- --cover`) whenever you want to re-render the 1200 × 630 WebGL cover with Playwright.

## Deploy to Cloudflare Workers (`hqrender.laoke.ai`)

[wrangler.jsonc](../wrangler.jsonc) uses Cloudflare Workers Static Assets with custom domain `hqrender.laoke.ai`.

- **Recommended (GitHub auto-deploy via Cloudflare Workers Builds)**:
  1. In Cloudflare Dashboard → **Workers & Pages → Create → Workers → Connect to Git**, select `KevinKE93/hqrender-js` (`main`).
  2. Build command: `npm run build:site`
  3. Deploy command: `npx wrangler deploy`
  4. Cloudflare binds `hqrender.laoke.ai` automatically from `wrangler.jsonc` (`routes[].custom_domain: true`).
- **Manual CLI deploy** (from a machine authenticated with `cf` / `wrangler`):
  ```sh
  npm run build:site
  npx --yes wrangler@4.177.0 deploy --dry-run
  npx --yes wrangler@4.177.0 deploy
  ```

## Deploy to GitHub Pages (`kevinke93.github.io/hqrender-js/`)

- **Branch deploy (`gh-pages`, active by default)**: publish `dist/site/` to the `gh-pages` branch (includes `.nojekyll`) with Pages source set to `gh-pages / (root)`.
- **Optional GitHub Actions CI**: copy [github-pages.workflow.yml](github-pages.workflow.yml) to `.github/workflows/pages.yml` (requires a token with `workflow` scope or adding the file in the GitHub UI), switch **Settings → Pages → Build and deployment** to **GitHub Actions**, and optionally set `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and variable `HQRENDER_CLOUDFLARE=true` to trigger both hosts from Actions.

## Verify after deploy

Open both URLs and confirm HTTP 200 on `/`, `/integrations.html` (or `/integrations` on Cloudflare), `/studio.html`, `/llms.txt`, `/robots.txt`, `/sitemap.xml`, and `/og-cover.png` (1200 × 630). Verify `<link rel="canonical" href="https://hqrender.laoke.ai/">` on both hosts and confirm dropping a local GLB triggers zero network uploads.
