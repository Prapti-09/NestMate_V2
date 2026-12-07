# NestMate 2.0 REST API Reference (`/api/v1`)

All endpoints return consistent JSON errors:
```json
{
  "error": { "code": "ERROR_CODE", "message": "Human readable message", "details": [] },
  "timestamp": "2026-12-01T00:00:00.000Z",
  "path": "/api/v1/..."
}
```

Mutating authenticated requests (`POST`, `PATCH`, `PUT`, `DELETE`) require:
- Valid `HttpOnly` session cookie (`nm_session`)
- Matching `X-CSRF-Token` header returned by `/auth/login`, `/auth/register`, or `/auth/me`.

## Endpoints by Domain

### Auth & Verification
- `POST /auth/register` — Register `STUDENT` or `OWNER` (`ADMIN` forbidden)
- `POST /auth/login` — Authenticate and set session cookie
- `POST /auth/logout` — Revoke current session
- `GET /auth/me` — Current user, profile, and `csrfToken`
- `POST /auth/request-email-code`, `POST /auth/verify-email`
- `POST /auth/request-phone-code`, `POST /auth/verify-phone`
- `POST /auth/forgot-password`, `POST /auth/reset-password`

### Discovery & Properties
- `GET /localities` — Configured Mumbai & MMR localities
- `GET /amenities` — Amenity catalog
- `GET /properties` — Search approved public listings (`includeDemo=true` optional; isolated)
- `GET /properties/:id` & `GET /properties/:id/rooms`
- `GET/POST/DELETE /saved-properties` (Student)
- `GET /owner/overview` — Real non-demo aggregates for authenticated owner
- `GET/POST /owner/properties`, `PATCH /owner/properties/:id`, `POST /owner/properties/:id/submit`, `POST /owner/properties/:id/archive`, `POST /owner/properties/:id/images`
- `POST /owner/properties/:id/rooms`, `PATCH /owner/rooms/:roomId`, `POST /owner/rooms/:roomId/blockouts`

### Rental Lifecycle & Tenancies
- `POST /rooms/:roomId/requests` (Student; blocked on unapproved or demo listings)
- `GET /students/me/requests`, `POST /requests/:id/withdraw`, `POST /requests/:id/respond-info`, `POST /requests/:id/confirm-terms`
- `GET /owner/requests`, `POST /owner/requests/:id/review`, `POST /owner/requests/:id/request-info`, `POST /owner/requests/:id/propose-terms`, `POST /owner/requests/:id/accept`, `POST /owner/requests/:id/reject`
- `GET /students/me/tenancies`, `GET /owner/tenancies`, `GET /tenancies/:id`
- `POST /tenancies/:id/move-in`, `POST /tenancies/:id/move-out`
- `POST /tenancies/:id/cancellations`, `POST /cancellations/:id/respond`, `POST /tenancies/:id/extensions`, `POST /tenancies/:id/documents`

### NestLedger
- `GET /tenancies/:id/ledger`, `POST /tenancies/:id/rent-dues/generate`
- `POST /rent-dues/:id/payment-evidence` (Student; creates `RECORDED_UNVERIFIED`)
- `POST /rent-payments/:id/verify` (Owner; `VERIFY` | `DISPUTE` | `REJECT`)
- `PATCH /rent-dues/:id/adjust` (Owner; audit-logged)
- `POST /tenancies/:id/deposit/transactions` (Owner)
- `GET/POST /owner/bills` (Owner)
- `GET/POST/DELETE /students/me/expenses` (Student private only)

### Messaging, Notifications, Community & NestAssist
- `GET/POST /conversations`, `GET/POST /conversations/:id/messages`, `POST /conversations/:id/read`, `POST /conversations/:id/block`, `POST /messages/:id/report`
- `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all`, `PATCH /notifications/preferences`
- `POST /complaints`, `GET /complaints/me`, `POST /complaints/:id/evidence`
- `POST /reviews`, `GET /properties/:id/reviews`, `POST /reviews/:id/report`
- `GET /services/categories`, `GET /services`, `POST /services/links/:id/click`

### Private Files & Admin
- `GET /files/private/{verification-document|payment-evidence|tenancy-document|complaint-evidence}/:id`
- `GET /admin/analytics`, `GET /admin/verifications/owners`, `POST /admin/verifications/owners/:id/decision`
- `GET /admin/listings`, `POST /admin/listings/:id/decision`
- `GET /admin/complaints`, `POST /admin/complaints/:id/decision`
- `GET /admin/users`, `POST /admin/users/:id/status`
- `GET /admin/reviews`, `POST /admin/reviews/:id/moderate`
- `GET /admin/audit-logs`, `GET /admin/settings`, `PATCH /admin/settings/:key`
- `GET /admin/services`, `POST/PATCH /admin/services/categories`, `POST/PATCH /admin/services/listings`
