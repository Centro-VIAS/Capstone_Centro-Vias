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
│   └── 0002_create_comments.sql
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
`comment_submissions` table.
