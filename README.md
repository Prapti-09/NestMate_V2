# NestMate 2.0

Mumbai-first student accommodation marketplace and independent-living ecosystem.

- **Marketplace**: Discover approved PGs, private rooms, and complete apartments offered directly by individual owners across configured Mumbai & MMR localities.
- **Mutual Booking Lifecycle**: Separates `RentalRequest` → `ProposedTerms` → `Booking` → `Tenancy`, with MySQL row-level locking (`FOR UPDATE`) to prevent overlapping confirmed bookings.
- **NestLedger**: Tracks offline rent dues (with idempotent monthly generation), student payment evidence vs owner-verified receipts, security deposit ledgers, shared property utility bills, and strictly private student expenses.
- **NestAssist**: Directory of external independent-living service providers with transparent external fulfilment disclosures.
- **Single Super Admin Console**: Manual owner verification, manual property listing moderation, complaint triage, review moderation, and immutable audit logs.

## Repository Structure

```text
nestmate-v2/
├── apps/
│   ├── web/                  # Next.js 14 + TypeScript + Tailwind CSS frontend
│   └── api/                  # NestJS + TypeScript modular monolith (/api/v1) + Socket.IO
├── packages/
│   └── shared/               # Shared Zod schemas, enums, MMR localities, money/date helpers
├── prisma/
│   ├── schema.prisma         # 49-entity MySQL 8.0 relational schema
│   └── migrations/           # Versioned SQL migrations
├── infrastructure/docker/    # Production Dockerfiles for API & Web
├── docs/
│   ├── architecture/         # V1 isolation audit, ERD & workflow diagrams
│   ├── api/                  # REST API contracts
│   ├── data/                 # Dataset provenance manifest (Kaggle archives blocked for public)
│   └── operations/           # Super Admin provisioning, backup/restore & rollback runbook
├── .github/workflows/ci.yml  # GitHub Actions CI (MySQL 8.0, migrate, lint, typecheck, test, build)
├── docker-compose.yml        # Local full-stack Docker environment
├── render.yaml               # One-click GitHub-connected Render Blueprint
├── DEPLOYMENT.md             # Live GitHub + cloud deployment guide
└── .env.example              # Safe environment variable template
```

## Quick Start (Local Development)

1. Copy `.env.example` to `.env` and set your MySQL 8.0 `DATABASE_URL` and strong `SESSION_SECRET` / `CSRF_SECRET`.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Generate Prisma client and run migrations:
   ```bash
   npm run prisma:generate
   npx prisma migrate deploy --schema=prisma/schema.prisma
   ```
4. Provision the single Super Admin, amenities, and NestAssist defaults:
   ```bash
   npm run seed:admin
   ```
5. (Development/Staging only) Seed clearly labelled isolated demo inventory (`isDemo=true`):
   ```bash
   ALLOW_DEMO_SEED=true npm run seed:demo
   ```
6. Start API (`http://localhost:4000/api/v1`) and Web (`http://localhost:3000`):
   ```bash
   npm run dev:api
   npm run dev:web
   ```

Or run the full stack via Docker:
```bash
docker compose up --build
```

## Verification Gates

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
