# JIB — Cloudflare Pages pilot

This configuration prepares the Vite customer/web application for Cloudflare Pages. It does not deploy the site, change DNS, or modify Supabase or Vercel.

## Cloudflare Pages settings

Create a **Pages** project and connect the GitHub repository `hatimsawad/jib-platform`.

- Production branch: keep the current production branch unchanged until the pilot is reviewed. For this isolated pilot, select `chore/cloudflare-pages-pilot` as the deployment branch if Cloudflare allows a branch-specific preview; do not promote it to production.
- Framework preset: **Vite**
- Root directory: `/`
- Build command: `npm run build`
- Build output directory: `dist`
- Environment variable: `NODE_VERSION=22`

The repository's `package.json` specifies Node.js 22.x and `vite.config.js` builds a static site into `dist`. The `wrangler.toml` file records the Pages output directory for Wrangler-based workflows.

## Required application environment

Before testing the deployed preview, add only the same public client-side environment variables already used by the existing web build, using their existing names and values from the approved source. Never put Supabase service-role keys, database passwords, or other server secrets in Pages build variables exposed to browser code. Do not invent missing values.

## Pilot validation checklist

1. Confirm the Pages preview build completes.
2. Open the preview at mobile width (390 × 844) and desktop width (1440 px).
3. Test customer, merchant, courier, and JIB Manager routes and refresh nested routes directly.
4. Verify authentication callbacks, Supabase connectivity, image loading, and order flows in the preview.
5. Compare the customer UI against the saved JIB reference screens.
6. Confirm no test data, fake stores, or unapproved catalog items appear.
7. Keep production DNS and the current production deployment unchanged until the user explicitly approves cutover.

## Rollback

Disable or delete only the pilot Pages project if its preview is faulty. Do not change the existing Vercel project, production DNS, Supabase projects, or repository production branch as part of this pilot.
