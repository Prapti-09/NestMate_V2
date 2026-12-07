import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { INestApplication } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import * as crypto from 'node:crypto';
import request from 'supertest';
import { EmailAdapter } from '../adapters/email.adapter';
import { createConfiguredApp } from '../main';
import { PrismaService } from '../prisma/prisma.service';

// Minimal valid 1x1 PNG bytes for file upload validation
const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAP5FD6X2l1mNAAAAAElFTkSuQmCC',
  'base64',
);

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

interface TestSession {
  agent: ReturnType<typeof request.agent>;
  csrfToken: string;
  userId: string;
  email: string;
}

let app: INestApplication;
let prisma: PrismaService;
let emailAdapter: EmailAdapter;

function extractOtpFromOutbox(email: string): string {
  const matches = emailAdapter.outbox.filter((m) => m.to === email);
  const last = matches[matches.length - 1];
  assert.ok(last, `Expected verification email in outbox for ${email}`);
  const m = last.text.match(/\b(\d{6})\b/);
  assert.ok(m, `Expected 6-digit OTP in email text for ${email}`);
  return m[1];
}

async function registerAndVerifyUser(params: {
  role: 'STUDENT' | 'OWNER';
  fullName: string;
  phone: string;
}): Promise<TestSession> {
  const email = `test.${params.role.toLowerCase()}.${crypto.randomBytes(4).toString('hex')}@nestmate-test.local`;
  const password = 'Password123!';
  const agent = request.agent(app.getHttpServer());

  const regRes = await agent
    .post('/api/v1/auth/register')
    .send({
      email,
      phone: params.phone,
      fullName: params.fullName,
      password,
      role: params.role,
    })
    .expect(201);

  const csrfToken = regRes.body.csrfToken as string;
  const userId = regRes.body.user.id as string;

  const emailCode = extractOtpFromOutbox(email);
  await agent
    .post('/api/v1/auth/verify-email')
    .set('X-CSRF-Token', csrfToken)
    .send({ code: emailCode })
    .expect(200);

  await agent
    .post('/api/v1/auth/request-phone-code')
    .set('X-CSRF-Token', csrfToken)
    .expect(200);

  const phoneCode = extractOtpFromOutbox(params.phone);
  await agent
    .post('/api/v1/auth/verify-phone')
    .set('X-CSRF-Token', csrfToken)
    .send({ code: phoneCode })
    .expect(200);

  return { agent, csrfToken, userId, email };
}

before(async () => {
  const configured = await createConfiguredApp();
  app = configured.app;
  await app.init();
  prisma = app.get(PrismaService);
  emailAdapter = app.get(EmailAdapter);
});

after(async () => {
  await app?.close();
});

test('NestMate 2.0 release-blocking acceptance suite', async () => {
  // Ensure amenities exist
  const wifi = await prisma.amenity.findUnique({ where: { code: 'wifi' } });
  assert.ok(wifi, 'Default amenities must be seeded');

  // Create a dedicated test Super Admin session without touching production creds
  const adminEmail = `test.admin.${crypto.randomBytes(4).toString('hex')}@nestmate-test.local`;
  const adminPassword = 'AdminPassword123!';
  const adminUser = await prisma.user.create({
    data: {
      email: adminEmail,
      fullName: 'Test Super Admin',
      passwordHash: await argon2.hash(adminPassword, { type: argon2.argon2id }),
      role: UserRole.ADMIN,
      emailVerifiedAt: new Date(),
      phoneVerifiedAt: new Date(),
    },
  });

  const adminAgent = request.agent(app.getHttpServer());
  const adminLogin = await adminAgent
    .post('/api/v1/auth/login')
    .send({ email: adminEmail, password: adminPassword })
    .expect(200);
  const adminCsrf = adminLogin.body.csrfToken as string;

  // Register Student 1, Student 2, Owner 1, Owner 2
  const student1 = await registerAndVerifyUser({
    role: 'STUDENT',
    fullName: 'Riya Sharma',
    phone: `+9198${crypto.randomInt(10000000, 99999999)}`,
  });
  const student2 = await registerAndVerifyUser({
    role: 'STUDENT',
    fullName: 'Kabir Mehta',
    phone: `+9197${crypto.randomInt(10000000, 99999999)}`,
  });
  const owner1 = await registerAndVerifyUser({
    role: 'OWNER',
    fullName: 'Suresh Desai',
    phone: `+9196${crypto.randomInt(10000000, 99999999)}`,
  });
  const owner2 = await registerAndVerifyUser({
    role: 'OWNER',
    fullName: 'Meera Joshi',
    phone: `+9195${crypto.randomInt(10000000, 99999999)}`,
  });

  // Acceptance 1: Student cannot access owner or admin routes
  await student1.agent.get('/api/v1/owner/overview').expect(403);
  await student1.agent.get('/api/v1/admin/analytics').expect(403);

  // Acceptance 4: Owner with incomplete verification cannot submit/publish a listing
  const propRes = await owner1.agent
    .post('/api/v1/owner/properties')
    .set('X-CSRF-Token', owner1.csrfToken)
    .send({
      title: 'Powai Student Residency Unit 1',
      description:
        'Clean, well-lit student PG near IIT Powai main gate with quiet study corners.',
      propertyType: 'PG',
      rentalOfferType: 'ROOM_WISE',
      locality: 'Powai',
      pinCode: '400076',
      addressLine: 'B-204 Lakeview Heights, Powai, Mumbai',
      furnishing: 'FULLY_FURNISHED',
      minimumStayMonths: 3,
      amenityCodes: ['wifi'],
    })
    .expect(201);
  const propertyId = propRes.body.id as string;

  const roomRes = await owner1.agent
    .post(`/api/v1/owner/properties/${propertyId}/rooms`)
    .set('X-CSRF-Token', owner1.csrfToken)
    .send({
      name: 'Room 101 Single',
      isWholePropertyUnit: false,
      occupancyType: 'SINGLE',
      capacity: 1,
      monthlyRentInr: 18000,
      securityDepositInr: 36000,
      furnishing: 'FULLY_FURNISHED',
    })
    .expect(201);
  const roomId = roomRes.body.id as string;

  // Attempt submit BEFORE admin owner verification -> 403
  await owner1.agent
    .post(`/api/v1/owner/properties/${propertyId}/submit`)
    .set('X-CSRF-Token', owner1.csrfToken)
    .send({})
    .expect(403);

  // Upload private identity + ownership proof documents
  const idDocRes = await owner1.agent
    .post('/api/v1/owners/me/verification-documents')
    .set('X-CSRF-Token', owner1.csrfToken)
    .field('documentType', 'IDENTITY_PROOF')
    .attach('file', VALID_PDF, 'aadhaar-masked.pdf')
    .expect(201);
  const privateDocId = idDocRes.body.id as string;

  await owner1.agent
    .post('/api/v1/owners/me/verification-documents')
    .set('X-CSRF-Token', owner1.csrfToken)
    .field('documentType', 'OWNERSHIP_PROOF')
    .attach('file', VALID_PNG, 'society-noc.png')
    .expect(201);

  // Acceptance 15: Private documents cannot be accessed by unauthorised users
  await student1.agent
    .get(`/api/v1/files/private/verification-document/${privateDocId}`)
    .expect(403);
  await owner2.agent
    .get(`/api/v1/files/private/verification-document/${privateDocId}`)
    .expect(403);
  await adminAgent
    .get(`/api/v1/files/private/verification-document/${privateDocId}`)
    .expect(200);

  // Submit owner verification and approve by Admin
  const ownerVerifRes = await owner1.agent
    .post('/api/v1/owners/me/submit-verification')
    .set('X-CSRF-Token', owner1.csrfToken)
    .send({ note: 'All verification documents attached' })
    .expect(201);
  const ownerVerifId = ownerVerifRes.body.id as string;

  await adminAgent
    .post(`/api/v1/admin/verifications/owners/${ownerVerifId}/decision`)
    .set('X-CSRF-Token', adminCsrf)
    .send({
      decision: 'VERIFIED',
      reason: 'Identity and ownership documents reviewed',
    })
    .expect(201);

  // Acceptance 2: Owner2 cannot modify Owner1's property
  await owner2.agent
    .patch(`/api/v1/owner/properties/${propertyId}`)
    .set('X-CSRF-Token', owner2.csrfToken)
    .send({ title: 'Hijacked Title' })
    .expect(404);

  // Submit property for review (now owner is verified)
  await owner1.agent
    .post(`/api/v1/owner/properties/${propertyId}/submit`)
    .set('X-CSRF-Token', owner1.csrfToken)
    .send({})
    .expect(201);

  // Acceptance 5: Listing remains hidden from public search until manual admin approval
  const preApproveSearch = await request(app.getHttpServer())
    .get('/api/v1/properties?locality=Powai')
    .expect(200);
  assert.equal(
    preApproveSearch.body.items.some((p: { id: string }) => p.id === propertyId),
    false,
  );

  // Acceptance 6: Reject listing -> displays reason -> resubmit -> Admin approves
  await adminAgent
    .post(`/api/v1/admin/listings/${propertyId}/decision`)
    .set('X-CSRF-Token', adminCsrf)
    .send({
      decision: 'REJECTED',
      reason: 'Please upload at least one room photo before publishing',
    })
    .expect(201);

  const ownerPropsAfterReject = await owner1.agent
    .get('/api/v1/owner/properties')
    .expect(200);
  const rejectedProp = ownerPropsAfterReject.body.find(
    (p: { id: string }) => p.id === propertyId,
  );
  assert.equal(rejectedProp.status, 'REJECTED');
  assert.match(rejectedProp.lastDecisionReason, /room photo/i);

  await owner1.agent
    .post(`/api/v1/owner/properties/${propertyId}/images`)
    .set('X-CSRF-Token', owner1.csrfToken)
    .attach('file', VALID_PNG, 'room101.png')
    .expect(201);

  await owner1.agent
    .post(`/api/v1/owner/properties/${propertyId}/submit`)
    .set('X-CSRF-Token', owner1.csrfToken)
    .send({ note: 'Photo added, resubmitting' })
    .expect(201);

  await adminAgent
    .post(`/api/v1/admin/listings/${propertyId}/decision`)
    .set('X-CSRF-Token', adminCsrf)
    .send({
      decision: 'APPROVED',
      reason: 'Verified owner, room details, and photo reviewed',
    })
    .expect(201);

  const postApproveSearch = await request(app.getHttpServer())
    .get('/api/v1/properties?locality=Powai')
    .expect(200);
  assert.equal(
    postApproveSearch.body.items.some((p: { id: string }) => p.id === propertyId),
    true,
  );

  // Acceptance 7: Demo listing is visibly labelled and cannot create a real booking
  const demoListRes = await request(app.getHttpServer())
    .get('/api/v1/properties?demoOnly=true')
    .expect(200);
  if (demoListRes.body.items.length > 0) {
    const demoProp = demoListRes.body.items[0];
    assert.match(demoProp.demoLabel, /Sample listing/i);
    const demoRoomsRes = await request(app.getHttpServer())
      .get(`/api/v1/properties/${demoProp.id}/rooms`)
      .expect(200);
    await student1.agent
      .post(`/api/v1/rooms/${demoRoomsRes.body[0].id}/requests`)
      .set('X-CSRF-Token', student1.csrfToken)
      .send({
        moveInDate: '2027-01-01',
        moveOutDate: '2027-06-01',
        expectedMonths: 5,
      })
      .expect(403);
  }

  // Two students request the SAME room for overlapping dates
  const req1Res = await student1.agent
    .post(`/api/v1/rooms/${roomId}/requests`)
    .set('X-CSRF-Token', student1.csrfToken)
    .send({
      moveInDate: '2027-01-01',
      moveOutDate: '2027-04-01',
      expectedMonths: 3,
      studentMessage: 'Looking for 3-month spring internship stay',
    })
    .expect(201);
  const req1Id = req1Res.body.id as string;
  const req1TermsId = req1Res.body.proposedTerms[0].id as string;

  const req2Res = await student2.agent
    .post(`/api/v1/rooms/${roomId}/requests`)
    .set('X-CSRF-Token', student2.csrfToken)
    .send({
      moveInDate: '2027-02-01',
      moveOutDate: '2027-05-01',
      expectedMonths: 3,
      studentMessage: 'Overlapping semester stay',
    })
    .expect(201);
  const req2Id = req2Res.body.id as string;
  const req2TermsId = req2Res.body.proposedTerms[0].id as string;

  // Acceptance 3: Admin CANNOT accept or reject rental requests
  await adminAgent
    .post(`/api/v1/owner/requests/${req1Id}/accept`)
    .set('X-CSRF-Token', adminCsrf)
    .send({})
    .expect(403);
  await adminAgent
    .post(`/api/v1/owner/requests/${req1Id}/reject`)
    .set('X-CSRF-Token', adminCsrf)
    .send({ reason: 'Admin should not decide' })
    .expect(403);

  // Acceptance 9: Owner acceptance alone does NOT create a booking
  await owner1.agent
    .post(`/api/v1/owner/requests/${req1Id}/accept`)
    .set('X-CSRF-Token', owner1.csrfToken)
    .send({})
    .expect(201);
  await owner1.agent
    .post(`/api/v1/owner/requests/${req2Id}/accept`)
    .set('X-CSRF-Token', owner1.csrfToken)
    .send({})
    .expect(201);

  const bookingsBeforeConfirm = await prisma.booking.count({ where: { roomId } });
  assert.equal(bookingsBeforeConfirm, 0);

  // Acceptance 8: Concurrent mutual confirmations for the same room -> only ONE succeeds!
  const [confirm1, confirm2] = await Promise.all([
    student1.agent
      .post(`/api/v1/requests/${req1Id}/confirm-terms`)
      .set('X-CSRF-Token', student1.csrfToken)
      .send({ termsId: req1TermsId, agreed: true }),
    student2.agent
      .post(`/api/v1/requests/${req2Id}/confirm-terms`)
      .set('X-CSRF-Token', student2.csrfToken)
      .send({ termsId: req2TermsId, agreed: true }),
  ]);

  const statuses = [confirm1.status, confirm2.status].sort();
  assert.deepEqual(statuses, [201, 409]);

  const winner = confirm1.status === 201 ? student1 : student2;
  const loser = confirm1.status === 201 ? student2 : student1;
  const winnerBody = confirm1.status === 201 ? confirm1.body : confirm2.body;
  const tenancyId = winnerBody.tenancy.id as string;

  // Acceptance 10: Rent dues generated idempotently (retries do not duplicate)
  const duesFirst = await winner.agent
    .post(`/api/v1/tenancies/${tenancyId}/rent-dues/generate`)
    .set('X-CSRF-Token', winner.csrfToken)
    .expect(201);
  const duesSecond = await winner.agent
    .post(`/api/v1/tenancies/${tenancyId}/rent-dues/generate`)
    .set('X-CSRF-Token', winner.csrfToken)
    .expect(201);
  assert.equal(duesFirst.body.length, 3);
  assert.equal(duesSecond.body.length, 3);
  const firstDueId = duesFirst.body[0].id as string;

  // Acceptance 11: Payment evidence upload does NOT automatically mark due as paid
  const evRes = await winner.agent
    .post(`/api/v1/rent-dues/${firstDueId}/payment-evidence`)
    .set('X-CSRF-Token', winner.csrfToken)
    .field('amountInr', '18000')
    .field('paymentDate', '2027-01-05')
    .field('methodLabel', 'UPI')
    .field('referenceNumber', 'UTR123456')
    .attach('file', VALID_PNG, 'upi-receipt.png')
    .expect(201);
  assert.equal(evRes.body.status, 'RECORDED_UNVERIFIED');

  const ledgerBeforeVerify = await winner.agent
    .get(`/api/v1/tenancies/${tenancyId}/ledger`)
    .expect(200);
  const dueBefore = ledgerBeforeVerify.body.rentDues.find(
    (d: { id: string }) => d.id === firstDueId,
  );
  assert.equal(Number(dueBefore.paidAmountInr), 0);
  assert.equal(dueBefore.status, 'DUE');

  // Owner verifies payment -> now due updates to PAID
  await owner1.agent
    .post(`/api/v1/rent-payments/${evRes.body.id}/verify`)
    .set('X-CSRF-Token', owner1.csrfToken)
    .send({ decision: 'VERIFY' })
    .expect(201);

  const ledgerAfterVerify = await winner.agent
    .get(`/api/v1/tenancies/${tenancyId}/ledger`)
    .expect(200);
  const dueAfter = ledgerAfterVerify.body.rentDues.find(
    (d: { id: string }) => d.id === firstDueId,
  );
  assert.equal(dueAfter.status, 'PAID');
  assert.equal(Number(dueAfter.paidAmountInr), 18000);

  // Acceptance 12: Financial visibility isolation & private expenses privacy
  await loser.agent
    .get(`/api/v1/tenancies/${tenancyId}/ledger`)
    .expect(403);
  await winner.agent
    .post('/api/v1/students/me/expenses')
    .set('X-CSRF-Token', winner.csrfToken)
    .send({
      title: 'Private Tiffin Subscription',
      category: 'Groceries',
      amountInr: 3200,
      expenseDate: '2027-01-10',
    })
    .expect(201);
  await owner1.agent.get('/api/v1/students/me/expenses').expect(403);
  const loserExpenses = await loser.agent
    .get('/api/v1/students/me/expenses')
    .expect(200);
  assert.equal(loserExpenses.body.items.length, 0);

  // Acceptance 13: Move-in & Move-out preserve booking, tenancy, and financial history
  await owner1.agent
    .post(`/api/v1/tenancies/${tenancyId}/move-in`)
    .set('X-CSRF-Token', owner1.csrfToken)
    .expect(201);
  await owner1.agent
    .post(`/api/v1/tenancies/${tenancyId}/move-out`)
    .set('X-CSRF-Token', owner1.csrfToken)
    .expect(201);

  const preservedTenancy = await winner.agent
    .get(`/api/v1/tenancies/${tenancyId}`)
    .expect(200);
  assert.equal(preservedTenancy.body.status, 'COMPLETED');
  assert.equal(preservedTenancy.body.booking.status, 'COMPLETED');

  // Completed tenancy review allowed once
  await winner.agent
    .post('/api/v1/reviews')
    .set('X-CSRF-Token', winner.csrfToken)
    .send({
      tenancyId,
      rating: 5,
      title: 'Clean stay and clear ledger',
      comment: 'Smooth mutual booking and transparent monthly rent records.',
    })
    .expect(201);
  await winner.agent
    .post('/api/v1/reviews')
    .set('X-CSRF-Token', winner.csrfToken)
    .send({
      tenancyId,
      rating: 4,
      title: 'Duplicate attempt',
      comment: 'Should be rejected by unique tenancy review constraint.',
    })
    .expect(409);

  // Acceptance 14: Complaints & admin actions are recorded in audit logs
  const cmpRes = await student2.agent
    .post('/api/v1/complaints')
    .set('X-CSRF-Token', student2.csrfToken)
    .send({
      category: 'MISLEADING_DETAILS',
      subjectType: 'PROPERTY',
      subjectId: propertyId,
      title: 'Checking complaint audit flow',
      description: 'Detailed description verifying moderation and audit logging.',
    })
    .expect(201);

  await adminAgent
    .post(`/api/v1/admin/complaints/${cmpRes.body.id}/decision`)
    .set('X-CSRF-Token', adminCsrf)
    .send({
      status: 'RESOLVED',
      adminNote: 'Reviewed listing details and confirmed accuracy',
      resolutionSummary: 'No discrepancy found.',
    })
    .expect(201);

  const auditLogsRes = await adminAgent
    .get('/api/v1/admin/audit-logs?limit=50')
    .expect(200);
  assert.equal(
    auditLogsRes.body.some(
      (a: { action: string }) => a.action === 'COMPLAINT_UPDATED',
    ),
    true,
  );
  assert.equal(
    auditLogsRes.body.some(
      (a: { action: string }) => a.action === 'BOOKING_MUTUALLY_CONFIRMED',
    ),
    true,
  );

  // Clean up test admin created above
  await prisma.session.deleteMany({ where: { userId: adminUser.id } });
});
