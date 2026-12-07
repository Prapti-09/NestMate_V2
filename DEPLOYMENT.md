# Deploying NestMate 2.0 Live from GitHub

> **Important Note on GitHub Hosting**: GitHub Pages only serves static HTML/CSS/JS files and cannot run a NestJS backend, Socket.IO WebSocket server, or MySQL 8.0 database. To make NestMate 2.0 live from your GitHub repository, push this code to GitHub and connect the repository to a full-stack host (such as **Render**, **Railway**, **Fly.io**, or a **Docker VPS**).

## 1. Push Repository to GitHub

From `nestmate-v2/`:

```bash
git status
git add .
git commit -m "feat: implement NestMate 2.0 full-stack platform"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/nestmate-v2.git
git push -u origin main
```

Every push to `main` or pull request automatically runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) against a live MySQL 8.0 service container.

## 2. Option A — Deploy via Render Blueprint (`render.yaml`) + Managed MySQL

1. Provision a managed MySQL 8.0 database (e.g., **Aiven for MySQL**, **Railway MySQL**, or **DigitalOcean Managed MySQL**) and note its `DATABASE_URL` (`mysql://user:pass@host:3306/nestmate_v2?sslaccept=strict`).
2. In Render, click **New → Blueprint**, select your GitHub repository `nestmate-v2`, and Render will read `render.yaml` to create:
   - `nestmate-v2-api` (NestJS + Prisma + Socket.IO)
   - `nestmate-v2-web` (Next.js)
3. Set the required secret environment variables in Render Dashboard:
   - `DATABASE_URL`: your managed MySQL 8.0 URL
   - `SESSION_SECRET` & `CSRF_SECRET`: auto-generated or 64-char hex strings
   - `COOKIE_SECURE=true`
   - `TRUST_PROXY=true`
   - `CORS_ORIGINS`: your live Web URL (e.g. `https://nestmate-v2-web.onrender.com`)
   - `APP_URL` & `NEXT_PUBLIC_API_URL` & `NEXT_PUBLIC_SOCKET_URL`: matching live HTTPS URLs
   - `STORAGE_DRIVER=s3` + S3 bucket credentials (recommended for persistent uploads in production!)
   - `EMAIL_DRIVER=smtp` + SMTP credentials
4. Once `nestmate-v2-api` deploys, open a one-off shell in Render and run:
   ```bash
   SUPER_ADMIN_EMAIL=admin@yourdomain.com npm run seed:admin:prod
   ```
   Save the generated one-time Super Admin password immediately, sign in, and rotate it. **Do NOT run `seed:demo` in production** unless launching a dedicated demo sandbox.

## 3. Option B — Deploy via Docker Compose on any VPS (AWS EC2 / DigitalOcean / Hetzner)

1. Clone your GitHub repo on the server and create `.env` from `.env.example` with production secrets (`NODE_ENV=production`, `COOKIE_SECURE=true`, `ALLOW_DEMO_SEED=false`).
2. Start services:
   ```bash
   docker compose up -d --build
   ```
3. Run migrations & Super Admin seed inside the API container:
   ```bash
   docker compose exec api npm run seed:admin
   ```
4. Place Caddy or Nginx in front for HTTPS TLS termination.

## 4. Pre-Launch Owner Sign-Off Checklist (Appendix B)

Before opening to real students and owners publicly:
- [ ] Confirm exact Kaggle dataset licences or keep `docs/data/dataset-manifest.json` datasets completely excluded (default).
- [ ] Confirm production map/geocoding provider terms (`MAP_DRIVER`).
- [ ] Confirm managed MySQL backups & restore drill completed (`docs/operations/runbook.md`).
- [ ] Confirm S3 private/public bucket separation & SMTP transactional email provider.
- [ ] Review Indian privacy / DPDP Act & marketplace legal obligations with counsel.
