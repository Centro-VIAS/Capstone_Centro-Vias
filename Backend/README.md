# Backend

This directory contains server-side source code for Centro VIAS.

Cloudflare Pages expects the deployed Functions directory at the repository root. The source functions remain organized under `Backend/functions`; `scripts/prepare-pages.js` copies them to the root `functions` directory for local development and deployment.

```text
Backend/
├── functions/
│   ├── _lib/
│   ├── api/
│   └── _middleware.js
├── migrations/
│   ├── 0001_create_reviews.sql
│   ├── 0002_create_comments.sql
│   ├── 0003_create_site_content.sql
│   └── 0004_create_wishlist_products.sql
├── workers/
│   └── wishlist-sync.mjs
├── wrangler.wishlist.toml
└── README.md
```

Run `npm run prepare:pages` before a manual Pages preview or build. The generated root `functions/` directory is ignored by Git.

Public comments use the Cloudflare D1 database `centroviasdb` through the
`DB` binding. The local Pages script binds that database locally and applies
migrations from `Backend/migrations`; migration `0002` creates the comments
and submitter-tracking tables for local development. In production, bind the
existing D1 database to the Pages project with variable name `DB`. The deployed
database already has the `comments` table, so apply only the
`comment_submissions` table and index statements from migration `0002` in the
D1 console. Do not apply the legacy reviews migration to it.

Comments are scoped by `page_slug`, stored as pending, and shown publicly only
after an administrator approves them. Per-IP submission limits use an HMAC of
the client IP, not the raw address, stored in the separate
`comment_submissions` table. Administrators can edit or remove approved
homepage comments from the dashboard; those changes update the D1 records used
by the public page.

The admin content editor stores shared site settings and page copy in the
`site_content` table created by migration `0003`. For the existing production
database, run the `CREATE TABLE site_content` statement from that migration in
the D1 console. The public pages read saved text and links from D1 and apply
them without a site rebuild. Image uploads and team profiles keep their
existing GitHub-backed publishing workflow.

## Amazon wishlist synchronization

The donation page reads up to four products from the existing `centroviasdb`
D1 database. A separate scheduled Worker requests the public guest-view product
endpoint for registry `39VQICK40TPQM` every six hours, follows its page tokens
when fewer than four eligible products have been found, and filters products
using Amazon's `qtyPurchased` and `qtyRequested` values. Rows without a
recognizable purchase count are not treated as purchased. Duplicate items
returned on adjacent pages are ignored while retaining their first-seen order.

The guest-view endpoint currently supplies purchase quantities, product names,
images, and optional prices without credentials. It is an undocumented Amazon
endpoint and may change or become unavailable. A failed or invalid response
does not update D1, so the public page continues to show the last successful
snapshot.

Apply the table migration and deploy the cron Worker with Wrangler:

```powershell
npx wrangler d1 migrations apply centroviasdb --remote --config Backend/wrangler.wishlist.toml
npx wrangler deploy --config Backend/wrangler.wishlist.toml
```

The Worker uses the existing `DB` binding and requires no Amazon API key or
scraper credential. The first snapshot is written at the next six-hour cron
run; subsequent successful runs replace it atomically.
