# NestMate 2.0 Operations Runbook

## 1. Initial Super Admin Provisioning
- Never commit an admin password to source control.
- Run `npm run seed:admin` in the target environment.
- If `SUPER_ADMIN_PASSWORD` is unset, the script generates a cryptographic one-time password, sets `mustChangePassword = true` and `mfaRecommended = true`, and logs an `AUDIT_LOG` event (`SUPER_ADMIN_PROVISIONED`).
- Immediately sign in and rotate the password via `/forgot-password` / `/reset-password` or an authorised admin rotation flow.

## 2. Database Migrations & Rollback
- Forward migrations: `npx prisma migrate deploy --schema=prisma/schema.prisma`
- Never run `prisma migrate reset` or `prisma db push --force-reset` against staging or production.
- Before applying migrations in production:
  1. Take a consistent MySQL snapshot (`mysqldump --single-transaction --routines --triggers nestmate_v2 > backup_$(date +%F_%H%M).sql`).
  2. Apply migration (`prisma migrate deploy`).
  3. Verify `/api/v1/health`.
  4. On failure, restore the pre-migration snapshot and redeploy the previous container tag.

## 3. Backup & Restore Verification Drill
```bash
# Backup
mysqldump -h <HOST> -u <USER> -p --single-transaction nestmate_v2 > nestmate_v2_backup.sql

# Restore into clean verification database
mysql -h <HOST> -u <USER> -p -e "CREATE DATABASE IF NOT EXISTS nestmate_v2_restore_check;"
mysql -h <HOST> -u <USER> -p nestmate_v2_restore_check < nestmate_v2_backup.sql
```
- **Target RPO**: ≤ 15 minutes (automated point-in-time managed MySQL snapshots).
- **Target RTO**: ≤ 60 minutes.

## 4. Health & Monitoring
- Liveness/DB check endpoint: `GET /api/v1/health` (verifies MySQL connectivity via `SELECT 1`).
- Structured exception logs emitted via `AppErrorFilter`.
