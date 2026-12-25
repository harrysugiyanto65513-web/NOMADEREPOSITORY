# NOMADEN License Manager — deployment setup

## Target infrastructure

- Railway: NestJS API and admin web page.
- Supabase: dedicated PostgreSQL database for this service.
- Railway-generated `*.up.railway.app` domain initially; Cloudflare custom domain can be added later.

Keep the license-manager database separate from the existing NOMADEN application database until the new service has been verified.

## 1. Create Supabase project

1. Open https://supabase.com/dashboard and create a new project named `nomaden-license-db`.
2. Choose a strong database password and save it in a password manager.
3. Wait until the database is ready.
4. Open **Connect** and choose **Session pooler**.
5. Copy the full PostgreSQL URI. Keep port `5432`; use the exact host and username shown by Supabase.
6. Ensure the connection uses SSL, e.g. `sslmode=require`.
7. Do not put this URI in the Lua script, frontend JavaScript, GitHub, or a public issue.

For Railway, start with the Supabase Session Pooler because it is reachable over IPv4. Supabase documents direct connections as IPv6 by default unless the IPv4 add-on is enabled; Session Pooler is the IPv4-compatible option.

## 2. Create Railway project and service

1. Open https://railway.com and create a new project.
2. Choose **Deploy from GitHub repo** and select `harrysugiyanto65513-web/NOMADEREPOSITORY`.
3. Select branch `feature/nomaden-license-manager`, not `main`.
4. Set the service root directory to `/`.
5. Set the build command to `npx prisma generate && npm run build`.
6. Set the start command to `npm start`. The current start script runs `prisma migrate deploy` before starting NestJS.
7. Add Railway Variables before the first deployment:
   - `DATABASE_URL`: Supabase Session Pooler URI.
   - `JWT_SECRET`: a unique random secret, at least 32 random bytes.
   - `NODE_ENV`: `production`.
   - `PORT`: let Railway inject this automatically; do not hardcode it in Railway.
   - Existing integrations such as `GEMINI_API_KEY` only if those existing features need them.
8. Generate a Railway domain from **Settings → Networking → Generate Domain**.
9. Set the healthcheck path to `/health`.

Do not create a Railway PostgreSQL service for this setup; Supabase is the selected database.

## 3. First deployment checks

1. Wait for the Railway deployment to become active.
2. Open `https://YOUR-RAILWAY-DOMAIN/health`. It should return JSON with `"status":"ok"`.
3. Open `https://YOUR-RAILWAY-DOMAIN/admin/`.
4. Confirm the login page loads.

The dashboard login uses the NOMADEN `User` table created by the existing Prisma migrations. After the first Railway deploy completes migrations, create the first administrator from a trusted local checkout:

1. Run `npm ci`.
2. Copy `.env.example` to `.env` and fill in the Supabase `DATABASE_URL` and a strong `JWT_SECRET`.
3. Run `node prisma/create-admin.mjs`; it prompts for username, full name, and password and stores only a bcrypt hash.
4. Remove the local `.env` file when finished.

Do not run `npx prisma db seed`: the legacy seed has been disabled to prevent a predictable default admin password. Do not expose a public admin-registration endpoint.

## 4. Cloudflare later

No domain is required for the initial test. Once a domain is purchased:

1. Add the domain to Cloudflare and change its registrar nameservers as Cloudflare instructs.
2. Add the custom domain in Railway Networking and copy the exact CNAME and TXT verification records Railway displays.
3. Create those DNS records in Cloudflare.
4. Follow Railway's current Cloudflare SSL/TLS guidance. Railway currently documents **Full** mode for proxied Cloudflare domains; verify the current domain setup instructions before changing SSL settings.

## 5. Secrets and database handling

- Keep `DATABASE_URL` and `JWT_SECRET` only in Railway Variables (and an ignored local `.env` file).
- Never store Supabase service-role keys or database credentials in browser JavaScript or Lua.
- Prisma connects from the NestJS server directly to PostgreSQL; do not expose license tables through public Supabase Data API policies.
- Back up the database before production migrations.
- Test create, activate, one-device conflict, challenge verification, revoke, and unbind in staging first.

## Local environment

Copy `.env.example` to `.env` for local work and fill in real values locally. The real `.env` file is ignored by Git.
