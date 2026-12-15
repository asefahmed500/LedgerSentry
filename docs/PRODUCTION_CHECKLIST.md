# Production Deployment Checklist

Operational requirements for running LedgerSentry outside a developer machine.

## Configuration

- [ ] `DATABASE_URL` points at a backed-up PostgreSQL instance (connection pooling recommended).
- [ ] `AUTH_SECRET` is set to a random 32+ byte value. The app refuses to sign sessions in
      production without it (`openssl rand -base64 32`).
- [ ] `ZHIPU_API_KEY` is set with a quota appropriate to expected document volume.
- [ ] `ZHIPU_MODEL` / `ZHIPU_VISION_MODEL` are pinned to models that are actually available on the key.
- [ ] `AGENT_CONFIDENCE_THRESHOLD` is agreed with the finance team (default 75).
- [ ] `NODE_ENV=production` so the session cookie gets `Secure` and the dev secret fallback is off.
- [ ] No `.env` is committed; secrets come from the deployment platform.

## Build and release

- [ ] `npm ci`
- [ ] `npx prisma migrate deploy` (never `migrate dev`, never `db push` in production)
- [ ] `npx prisma generate`
- [ ] `npm run build`
- [ ] `npm start` behind TLS (HTTPS is required for Secure cookies).
- [ ] Rollback plan: previous build artifact + forward-only migration note. Migrations in this
      repository are additive; a downgrade requires an explicit SQL plan.

## Storage

- [ ] `storage/uploads/` is on a persistent volume with backups. It holds private business documents;
      losing it loses invoice scans and PO PDFs even though the DB rows remain.
- [ ] The process has write access to `storage/uploads/` only (not the public folder).
- [ ] Existing deployments migrating from older versions run `npx tsx scripts/migrate-uploads.ts`
      once to move `public/uploads` and rewrite DB paths.

## Database

- [ ] Automated backups + tested restore.
- [ ] Disk/connection limits monitored (the workspace uses a pg pool; other apps on the same server
      can exhaust `max_connections`).
- [ ] One-time legacy repair after upgrading: `npx tsx scripts/repair-review-items.ts`.
- [ ] Seed (`npm run db:seed`) is only for demo/dev environments — it deletes workspace data.

## Runtime health

- [ ] `/api/health` polled by the platform (200 healthy, 503 unhealthy).
- [ ] Logs collected (structured JSON lines: `ts`, `level`, `event`, fields).
- [ ] Alerts on repeated `*_agent_failed`, `baseline_*_failed`, `*_upload_failed` events and on
      health 503.
- [ ] Long agent requests: the platform timeout must allow up to 300 s, or move runs to a queue.
- [ ] Reverse proxy body limit ≥ 20 MB for PO PDF uploads.

## Security

- [ ] HTTPS only; HSTS at the proxy.
- [ ] Session cookie is `httpOnly`, `SameSite=Lax`, `Secure` in production.
- [ ] Rate limiting is in-process: for multi-instance deployments, replace the store with Redis
      (same `rateLimit()` interface) or add a gateway limiter.
- [ ] AI data boundary reviewed: document text and tool outputs are sent to the Z.AI API when agent
      or vision OCR runs execute. Disable agent runs for documents that may not leave the network.
- [ ] Only the intended operators can reach `/dashboard` (it is a shared workspace, one role).
- [ ] Dependencies reviewed (`npm audit`) before release.

## First-run smoke test in production

- [ ] Health endpoint 200.
- [ ] Register/sign in, open every dashboard page.
- [ ] Upload one invoice image and one PO PDF; confirm they are only reachable while signed in.
- [ ] Run the baseline on both modules.
- [ ] Run one agent reconciliation and one compliance review with the production key.
- [ ] Approve one review item; confirm the underlying verdict shows `approved` and an alias is
      learned when a payment was linked.
- [ ] Export one trajectory JSON.
