# Cloudflare Deployment

## Project preference

1. `shootar.pages.dev`
2. `playshootar.pages.dev` fallback

Do not claim availability before deployment succeeds.

## Environment

`APP_BASE_URL=https://<actual-deployed-domain>`

## Frontend

Cloudflare Pages.

## API

Workers or Pages Functions.

## Realtime

Durable Objects or another authoritative realtime service.

## Persistence

D1 or PostgreSQL-compatible backend as architecture permits.

## SPA

`/room/*` must fall back to `/index.html`.

Keep `/api/*` server routes separate.

## Deployment verification

- home
- direct room URL
- room refresh
- room creation
- room join
- revoke
- regenerate
- expired invite
- invalid invite
- realtime connection
- camera/AR pages
