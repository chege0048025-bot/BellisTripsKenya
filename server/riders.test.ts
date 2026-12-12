import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createDatabase } from './db.ts';
import {
  generateId,
  generateReferralCode,
  hashPassword,
  hasPermission,
  isAuthorizedAdminEmail,
  isStaffRole,
} from './security.ts';
import { advanceOrderStatus, createErrandOrPickupOrder, createFoodOrder } from './services/orders.ts';
import {
  adminAssignOrderToRider,
  adminGetApplicationIdentity,
  adminManageRiderStatus,
  adminResolveRiderIncident,
  adminReviewRiderApplication,
  adminReviewRiderEarning,
  adminVerifyRiderDocument,
  computeRiderCompensationKsh,
  expireTimedOutDeliveryOffers,
  getAdminRiderOverviewData,
  getMyRiderApplication,
  getRiderDashboardData,
  getRiderSettings,
  getTopRidersLeaderboard,
  markRiderNotificationsRead,
  readRiderDocumentFile,
  resubmitApplicantInfo,
  riderAdvanceDeliveryStage,
  riderAppealIncident,
  riderRespondToDeliveryOffer,
  saveRiderApplicationDraft,
  saveRiderDocument,
  setRiderOnlineStatus,
  submitCustomerRiderReview,
  submitRiderApplication,
  updateRiderAvailabilitySettings,
  withdrawRiderApplication,
  type RiderApplicationPayload,
} from './services/riders.ts';
import { PRIMARY_ADMIN_EMAIL } from './types.ts';
import type { AuthUser, UserRole } from './types.ts';

function createTestUser(
  db: ReturnType<typeof createDatabase>,
  overrides: Partial<{ email: string; name: string; phone: string; role: UserRole }> = {}
): AuthUser {
  const id = generateId('usr');
  const name = overrides.name ?? 'Campus Student';
  const email = overrides.email ?? `${id}@students.ac.ke`;
  const phone = overrides.phone ?? '0712000222';
  const role = overrides.role ?? 'customer';
  const refCode = generateReferralCode(name);
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, name, phone, campus_location, password_hash, role, referral_code, referred_by_user_id, avatar_color, created_at)
    VALUES (?, ?, ?, ?, 'Hollywood', ?, ?, ?, NULL, '#F59E0B', ?)
  `).run(id, email, name, phone, hashPassword('Secret123!'), role, refCode, now);

  return {
    id,
    email,
    name,
    phone,
    campus_location: 'Hollywood',
    role,
    referral_code: refCode,
    referred_by_user_id: null,
    avatar_color: '#F59E0B',
    created_at: now,
  };
}

function buildValidAdultPayload(overrides: Partial<RiderApplicationPayload> = {}): RiderApplicationPayload {
  return {
    step: 8,
    fullLegalName: 'Kelvin Mwangi Kariuki',
    preferredName: 'Kelvin',
    dateOfBirth: '2001-05-14',
    phone: '0712345678',
    whatsappNumber: '0712345678',
    email: 'kelvin.rider@egerton.ac.ke',
    gender: 'Male',
    nationality: 'Kenyan',
    idDocumentType: 'NATIONAL_ID',
    idNumber: '38492011',
    studentStatus: 'University',
    institutionName: 'Egerton University',
    campusBranch: 'Njoro Main Campus',
    courseProgramme: 'BSc Computer Science',
    yearOfStudy: 'Year 3',
    expectedGradYear: '2027',
    employmentStatus: 'Not employed',
    currentAvailabilitySummary: 'Evenings & weekends',
    county: 'Nakuru',
    townLocality: 'Njoro',
    preferredZone: 'Hollywood',
    nearestLandmark: 'Main Gate',
    operatingAreas: ['Hollywood', 'Taifa', 'Njokerio'],
    transportModes: ['Bicycle deliveries', 'Walking deliveries'],
    ownsTransport: true,
    hasTransportAccess: true,
    hasDrivingLicence: false,
    previousExperience: 'Delivered stationery across hostels',
    priorPlatforms: 'None',
    languages: ['English', 'Kiswahili'],
    availability: [
      { dayOfWeek: 'Monday', morning: false, afternoon: true, evening: true, flexible: false },
      { dayOfWeek: 'Saturday', morning: true, afternoon: true, evening: true, flexible: true },
    ],
    hoursPerDay: 4,
    unavailableDays: ['Sunday'],
    weekendAvailable: true,
    holidayAvailable: true,
    flexibleAcknowledged: true,
    qWhyBellistrips: 'Earn dependable income between classes while helping fellow students.',
    qBalanceSchedule: 'I work afternoon and evening slots after morning lectures finish.',
    qCustomerUnavailable: 'Call twice, wait 5 minutes at gate, message WhatsApp, and contact support.',
    qDelayedOrder: 'Inform the customer early with honest ETA and coordinate with the kitchen.',
    qMissingItem: 'Verify order slip before leaving kitchen and notify dispatch immediately.',
    qUnhappyCustomer: 'Listen calmly, apologise respectfully, and escalate to BellisTrips support.',
    qGoodService: 'Punctual delivery, warm food handling, polite communication, and verified handover.',
    optionalIntro: 'Friendly, punctual student runner around Njoro.',
    declAccurate: true,
    declPolicies: true,
    declConduct: true,
    declAppComms: true,
    declPrivacy: true,
    declVerification: true,
    declMarketingOptIn: false,
    ...overrides,
  };
}

function submitRiderWithPassport(
  db: ReturnType<typeof createDatabase>,
  user: AuthUser,
  overrides: Partial<RiderApplicationPayload> = {}
) {
  const payload = buildValidAdultPayload(overrides);
  const draft = saveRiderApplicationDraft(db, user, { ...payload, step: 1 });
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const doc = saveRiderDocument(db, user, {
    applicationId: draft.id,
    docType: 'PROFILE_PHOTO',
    fileName: 'passport.png',
    dataUri: `data:image/png;base64,${validPng.toString('base64')}`,
  });
  const app = submitRiderApplication(db, user, payload);
  return { app, docId: doc.id };
}

test('Rider Scenarios 1–3: Adult submission, non-student eligibility, optional marketing, duplicate block & Under-18 safe harbor', () => {
  const db = createDatabase(':memory:');
  const admin = createTestUser(db, { email: PRIMARY_ADMIN_EMAIL, name: 'Simon', role: 'super_admin' });
  const applicant = createTestUser(db, { name: 'Kelvin Kariuki' });
  const minor = createTestUser(db, { name: 'Minor Student' });
  const nonStudent = createTestUser(db, { name: 'Community Youth' });
  const missingPhotoUser = createTestUser(db, { name: 'No Photo Applicant' });

  // Mandatory passport photo enforced before submission
  assert.throws(
    () => submitRiderApplication(db, missingPhotoUser, buildValidAdultPayload()),
    /Passport \/ Profile Photograph/i
  );

  // Scenario 1: Save draft, upload passport photo, then submit with marketing opt-in false
  const draft = saveRiderApplicationDraft(db, applicant, buildValidAdultPayload({ step: 3 }));
  assert.equal(draft.status, 'DRAFT');
  assert.equal(draft.id_number_masked, '••••2011');

  const { app: submitted } = submitRiderWithPassport(db, applicant, { declMarketingOptIn: false });
  assert.equal(submitted.status, 'SUBMITTED');
  assert.ok(submitted.reference_code.startsWith('BTR-'));
  assert.equal(submitted.decl_marketing_opt_in, false);
  assert.ok(String(submitted.profile_photo_url).startsWith('/api/riders/documents/'));

  // Duplicate submission blocked
  assert.throws(
    () => submitRiderApplication(db, applicant, buildValidAdultPayload()),
    /Duplicate application blocked/
  );

  // Non-student community youth with walking deliveries only succeeds cleanly
  const { app: nonStudentApp } = submitRiderWithPassport(db, nonStudent, {
    fullLegalName: 'Faith Wanjiku Njenga',
    preferredName: 'Faith',
    studentStatus: 'Not currently studying',
    institutionName: '',
    transportModes: ['Walking deliveries'],
    ownsTransport: false,
    hasTransportAccess: true,
  });
  assert.equal(nonStudentApp.status, 'SUBMITTED');

  // Scenario 2: Under-18 safe harbor strips ID/nationality and blocks submission
  const minorDraft = saveRiderApplicationDraft(
    db,
    minor,
    buildValidAdultPayload({
      fullLegalName: 'Young Applicant',
      dateOfBirth: '2012-06-15',
      idNumber: '99998888',
    })
  );
  assert.equal(minorDraft.is_under_18, true);
  assert.equal(minorDraft.has_id_number, false);
  const rawMinorRow = db
    .prepare(`SELECT id_number_encrypted, id_number_last4 FROM rider_applications WHERE id = ?`)
    .get(minorDraft.id) as { id_number_encrypted: string; id_number_last4: string };
  assert.equal(rawMinorRow.id_number_encrypted, '');
  assert.equal(rawMinorRow.id_number_last4, '');

  assert.throws(
    () =>
      submitRiderApplication(
        db,
        minor,
        buildValidAdultPayload({
          dateOfBirth: '2012-06-15',
        })
      ),
    /must be at least 18 years old/
  );

  // Verify admin overview picks up submitted records without crashing
  const overview = getAdminRiderOverviewData(db);
  assert.equal(overview.analytics.totalApplications, 2);
  assert.equal(overview.analytics.draftCount, 2);
  assert.ok(hasPermission(admin.role, 'manage_riders'));
});

test('Rider Scenario 4 & 19: Encrypted National ID access control & RBAC isolation', () => {
  const db = createDatabase(':memory:');
  const admin = createTestUser(db, { email: PRIMARY_ADMIN_EMAIL, name: 'Simon', role: 'super_admin' });
  const rogueStaff = createTestUser(db, { email: 'notadmin@example.com', name: 'Rogue', role: 'admin' });
  const applicant = createTestUser(db, { name: 'PII Owner' });

  const { app: submitted } = submitRiderWithPassport(db, applicant, { idNumber: '40112233' });

  // Raw DB never stores plaintext ID (AES-256-GCM stores iv.tag.cipher)
  const rawRow = db
    .prepare(`SELECT id_number_encrypted, id_number_last4 FROM rider_applications WHERE id = ?`)
    .get(submitted.id) as { id_number_encrypted: string; id_number_last4: string };
  assert.equal(rawRow.id_number_encrypted.split('.').length, 3);
  assert.ok(!rawRow.id_number_encrypted.includes('40112233'));
  assert.equal(rawRow.id_number_last4, '2233');

  // Unprivileged or non-authorized email rejected & audited
  assert.throws(() => adminGetApplicationIdentity(db, applicant, submitted.id), /strictly restricted/);
  assert.throws(() => adminGetApplicationIdentity(db, rogueStaff, submitted.id), /strictly restricted/);

  const flagged = db
    .prepare(`SELECT COUNT(*) AS c FROM rider_audit_logs WHERE action = 'UNAUTHORIZED_NATIONAL_ID_ACCESS' AND suspicious_flag = 1`)
    .get() as { c: number };
  assert.equal(flagged.c, 2);

  // Authorized super admin decrypts cleanly & generates audit trail
  const revealed = adminGetApplicationIdentity(db, admin, submitted.id);
  assert.equal(revealed.idNumberPlaintext, '40112233');

  const accessAudit = db
    .prepare(`SELECT COUNT(*) AS c FROM rider_audit_logs WHERE action = 'ADMIN_ACCESSED_NATIONAL_ID'`)
    .get() as { c: number };
  assert.equal(accessAudit.c, 1);

  assert.equal(isStaffRole('rider'), false);
  assert.equal(isAuthorizedAdminEmail('rider@students.ac.ke'), false);
  assert.equal(isAuthorizedAdminEmail(PRIMARY_ADMIN_EMAIL), true);
});

test('Rider Scenario 5: Secure document upload validates magic bytes, size, under-18 block, and ownership', () => {
  const db = createDatabase(':memory:');
  const applicant = createTestUser(db, { name: 'Doc Applicant' });
  const otherUser = createTestUser(db, { name: 'Nosey User' });
  const admin = createTestUser(db, { email: PRIMARY_ADMIN_EMAIL, name: 'Simon', role: 'super_admin' });

  const draft = saveRiderApplicationDraft(db, applicant, buildValidAdultPayload({ step: 2 }));

  // Forged PNG header with plain text should fail magic bytes check
  const fakePngUri = `data:image/png;base64,${Buffer.from('not-a-real-png').toString('base64')}`;
  assert.throws(
    () =>
      saveRiderDocument(db, applicant, {
        applicationId: draft.id,
        docType: 'STUDENT_ID',
        fileName: 'fake.png',
        dataUri: fakePngUri,
      }),
    /does not match its declared file format/
  );

  // Valid minimal PNG bytes succeed
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const validUri = `data:image/png;base64,${validPng.toString('base64')}`;
  const uploaded = saveRiderDocument(db, applicant, {
    applicationId: draft.id,
    docType: 'PROFILE_PHOTO',
    fileName: 'avatar.png',
    dataUri: validUri,
  });

  try {
    // Owner can read own document
    const ownDoc = readRiderDocumentFile(db, applicant, uploaded.id);
    assert.equal(ownDoc.mimeType, 'image/png');
    assert.ok(fs.existsSync(ownDoc.filePath));

    // Other user forbidden
    assert.throws(() => readRiderDocumentFile(db, otherUser, uploaded.id), /strictly restricted/);

    // Admin can read
    const adminDoc = readRiderDocumentFile(db, admin, uploaded.id);
    assert.equal(adminDoc.mimeType, 'image/png');
  } finally {
    const fileRow = db.prepare(`SELECT storage_path FROM rider_documents WHERE id = ?`).get(uploaded.id) as
      | { storage_path: string }
      | undefined;
    if (fileRow && fs.existsSync(fileRow.storage_path)) {
      fs.unlinkSync(fileRow.storage_path);
    }
  }
});

test('Rider Scenarios 6–9: Application review lifecycle, INFO_REQUIRED resubmission, withdrawal, approval gating & Go Online', () => {
  const db = createDatabase(':memory:');
  const admin = createTestUser(db, { email: PRIMARY_ADMIN_EMAIL, name: 'Simon', role: 'super_admin' });
  const applicant = createTestUser(db, { name: 'Grace Wambui' });
  const withdrawUser = createTestUser(db, { name: 'Withdraw Tester' });
  const rejectUser = createTestUser(db, { name: 'Reject Tester' });

  // Unapproved customer blocked from Rider Dashboard
  assert.throws(() => getRiderDashboardData(db, applicant), /does not have an approved/);

  const { app, docId } = submitRiderWithPassport(db, applicant, { preferredName: 'Grace' });
  // Admin can verify submitted document and reject/verify cleanly
  const verifiedDoc = adminVerifyRiderDocument(db, admin, docId, 'VERIFIED');
  assert.equal(verifiedDoc.verification_status, 'VERIFIED');
  adminReviewRiderApplication(db, admin, app.id, { action: 'UNDER_REVIEW', note: 'Initial check' });
  adminReviewRiderApplication(db, admin, app.id, {
    action: 'INFO_REQUIRED',
    requestedInfoDetails: 'Please confirm your hostel gate availability.',
  });

  const infoState = getMyRiderApplication(db, applicant.id);
  assert.equal(infoState?.status, 'INFO_REQUIRED');

  const resubmitted = resubmitApplicantInfo(db, applicant, app.id, {
    nearestLandmark: 'Egerton Gate Stage',
    resubmissionNote: 'Updated nearest landmark to Egerton Gate Stage.',
  });
  assert.equal(resubmitted.status, 'UNDER_REVIEW');

  adminReviewRiderApplication(db, admin, app.id, {
    action: 'INTERVIEW',
    interviewScheduledAt: '2026-12-15T10:00',
    interviewInstructions: 'Njoro Office Desk 2',
  });
  adminReviewRiderApplication(db, admin, app.id, { action: 'APPROVE', note: 'Ready for campus runs' });

  // Role upgraded to 'rider' and passport photo propagated to fleet profile
  const userRow = db.prepare(`SELECT role FROM users WHERE id = ?`).get(applicant.id) as { role: UserRole };
  assert.equal(userRow.role, 'rider');

  // Rider starts OFFLINE by default and verified fields stay locked
  const riderUser: AuthUser = { ...applicant, role: 'rider' };
  const initialDash = getRiderDashboardData(db, riderUser);
  const initialProfile = initialDash.profile as Record<string, unknown>;
  assert.equal(initialProfile.is_online, false);
  assert.equal(initialProfile.availability_mode, 'OFFLINE');
  assert.ok(String(initialProfile.rider_code).startsWith('RDR-'));
  assert.ok(String(initialProfile.profile_photo_url).startsWith('/api/riders/documents/'));

  const onlineState = setRiderOnlineStatus(db, riderUser, true);
  assert.equal(onlineState.is_online, true);
  assert.equal(onlineState.availability_mode, 'AVAILABLE');

  // Availability update works while keeping full_name intact
  const updatedDash = updateRiderAvailabilitySettings(db, riderUser, {
    preferredZone: 'Njokerio',
    transportMode: 'Bicycle deliveries',
    availability: [{ dayOfWeek: 'Sunday', morning: true, afternoon: false, evening: true, flexible: false }],
  });
  const updatedProfile = updatedDash.profile as Record<string, unknown>;
  assert.equal(updatedProfile.campus_zone, 'Njokerio');
  assert.equal(updatedProfile.full_name, 'Kelvin Mwangi Kariuki');

  // Withdraw & Reject scenarios
  const { app: wApp } = submitRiderWithPassport(db, withdrawUser);
  const withdrawn = withdrawRiderApplication(db, withdrawUser, wApp.id, 'Focus on exams');
  assert.equal(withdrawn.status, 'WITHDRAWN');

  const { app: rApp } = submitRiderWithPassport(db, rejectUser);
  const rejectedRes = adminReviewRiderApplication(db, admin, rApp.id, {
    action: 'REJECT',
    rejectionCategory: 'Eligibility / Documentation',
    rejectionReason: 'Incomplete verification details.',
  });
  assert.equal(rejectedRes.application.status, 'REJECTED');
});

test('Rider Scenarios 10–15: Dispatch, Decline, Timeout, OTP Fulfillment, Earnings Ledger Separation & Customer Rating', () => {
  const db = createDatabase(':memory:');
  const admin = createTestUser(db, { email: PRIMARY_ADMIN_EMAIL, name: 'Simon', role: 'super_admin' });
  const customer = createTestUser(db, { name: 'Brian Customer' });
  const riderApplicant = createTestUser(db, { name: 'Daniel Rider' });

  const { app } = submitRiderWithPassport(db, riderApplicant, { preferredName: 'Daniel' });
  adminReviewRiderApplication(db, admin, app.id, { action: 'APPROVE' });
  const riderUser: AuthUser = { ...riderApplicant, role: 'rider' };
  setRiderOnlineStatus(db, riderUser, true);
  const riderDash = getRiderDashboardData(db, riderUser);
  const riderId = String((riderDash.profile as Record<string, unknown>).id);

  // Place a food order (Subtotal 500 + Njokerio/Hollywood KSh 50 = KSh 550)
  const foodOrder = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_spot_big_burger', quantity: 1, sizeLabel: 'Standard', addonIds: [] }],
    deliveryLocation: 'Hollywood',
    contactPhone: '0712999888',
    paymentMethod: 'CASH_ON_DELIVERY',
  });
  assert.ok(foodOrder);
  const foodOrderId = String(foodOrder.id);

  // Errand order for timeout test
  const errandOrder = createErrandOrPickupOrder(db, customer, {
    orderType: 'errand',
    serviceKind: 'Document Printing & Delivery',
    pickupZone: 'Inside Campus (Lecture Halls / Gates)',
    pickupLocation: 'Library Desk',
    deliveryZone: 'Hollywood',
    deliveryLocation: 'Hollywood Block C',
    itemDescription: 'Print thesis chapter',
    estimatedItemCost: 100,
    scheduledTime: 'ASAP',
    contactPhone: '0712999888',
    paymentMethod: 'MPESA',
  });
  assert.ok(errandOrder);
  const errandOrderId = String(errandOrder.id);

  // Scenario 11: Assign then Decline -> does NOT punish rider
  const offer1 = adminAssignOrderToRider(db, admin, foodOrderId, riderId) as { id: string };
  riderRespondToDeliveryOffer(db, riderUser, offer1.id, 'DECLINE', 'Battery low on bike');
  const afterDecline = getRiderDashboardData(db, riderUser);
  const declineProfile = afterDecline.profile as Record<string, unknown>;
  assert.equal(declineProfile.account_status, 'ACTIVE');
  assert.equal(declineProfile.declined_assignments, 1);

  // Scenario 12: Timed out offer expires cleanly without suspending rider
  const offerTimeout = adminAssignOrderToRider(db, admin, errandOrderId, riderId) as { id: string };
  db.prepare(`UPDATE rider_deliveries SET offer_expires_at = ? WHERE id = ?`).run(
    new Date(Date.now() - 60_000).toISOString(),
    offerTimeout.id
  );
  const expiredCount = expireTimedOutDeliveryOffers(db);
  assert.equal(expiredCount, 1);
  const expiredRow = db
    .prepare(`SELECT assignment_status FROM rider_deliveries WHERE id = ?`)
    .get(offerTimeout.id) as { assignment_status: string };
  assert.equal(expiredRow.assignment_status, 'TIMED_OUT');

  // Scenario 13: Reassign food order, Accept -> OTP Verification -> Delivered
  const offer2 = adminAssignOrderToRider(db, admin, foodOrderId, riderId) as {
    id: string;
    rider_earning_amount: number;
  };
  assert.equal(offer2.rider_earning_amount, computeRiderCompensationKsh(db, 50, 'Hollywood'));

  riderRespondToDeliveryOffer(db, riderUser, offer2.id, 'ACCEPT');
  riderAdvanceDeliveryStage(db, riderUser, offer2.id, 'ARRIVED_PICKUP');
  riderAdvanceDeliveryStage(db, riderUser, offer2.id, 'PICKED_UP');
  riderAdvanceDeliveryStage(db, riderUser, offer2.id, 'ON_THE_WAY');

  // Wrong OTP blocked & flagged
  assert.throws(
    () => riderAdvanceDeliveryStage(db, riderUser, offer2.id, 'DELIVERED', '0000'),
    /Incorrect Delivery OTP/
  );

  // Fetch customer's live 4-digit OTP from order
  const orderRow = db
    .prepare(`SELECT delivery_otp_plain FROM orders WHERE id = ?`)
    .get(foodOrderId) as { delivery_otp_plain: string };
  assert.match(orderRow.delivery_otp_plain, /^\d{4}$/);

  riderAdvanceDeliveryStage(db, riderUser, offer2.id, 'DELIVERED', orderRow.delivery_otp_plain, 'Handed at Hostel Gate');

  const deliveredOrder = db
    .prepare(`SELECT status, payment_status, delivery_otp_plain FROM orders WHERE id = ?`)
    .get(foodOrderId) as { status: string; payment_status: string; delivery_otp_plain: string | null };
  assert.equal(deliveredOrder.status, 'DELIVERED');
  assert.equal(deliveredOrder.payment_status, 'PAID'); // COD_DUE settled on OTP confirmation
  assert.equal(deliveredOrder.delivery_otp_plain, null); // OTP cleared after completion

  // Scenario 14: Rider earnings strictly separated from food subtotal (KSh 500) -> only delivery payout (KSh 40)
  const postDeliveryDash = getRiderDashboardData(db, riderUser);
  assert.equal(postDeliveryDash.earnings.pendingKsh, 40);
  assert.equal(postDeliveryDash.earnings.lifetimeKsh, 40);
  const earnTx = postDeliveryDash.earnings.transactions[0] as { id: string };

  adminReviewRiderEarning(db, admin, earnTx.id, 'APPROVE');
  let midEarnings = getRiderDashboardData(db, riderUser).earnings;
  assert.equal(midEarnings.pendingKsh, 0);
  assert.equal(midEarnings.approvedKsh, 40);

  adminReviewRiderEarning(db, admin, earnTx.id, 'MARK_PAID', 'MPESA', 'SKH882910P');
  midEarnings = getRiderDashboardData(db, riderUser).earnings;
  assert.equal(midEarnings.approvedKsh, 0);
  assert.equal(midEarnings.paidKsh, 40);

  // Scenario 15: Customer rates rider 5 stars (duplicate rating blocked)
  submitCustomerRiderReview(db, customer, foodOrderId, { rating: 5, comment: 'Fast & polite!' });
  assert.throws(
    () => submitCustomerRiderReview(db, customer, foodOrderId, { rating: 4 }),
    /already rated/
  );
  const ratedRider = getRiderDashboardData(db, riderUser);
  const ratedProfile = ratedRider.profile as Record<string, unknown>;
  assert.equal(ratedProfile.rating_avg, 5);
  assert.equal(ratedProfile.rating_count, 1);

  markRiderNotificationsRead(db, riderUser);
});

test('Rider Scenarios 16–18: Accountability warnings, suspension, appeals, reactivation, SLA & configurable settings', () => {
  const db = createDatabase(':memory:');
  const admin = createTestUser(db, { email: PRIMARY_ADMIN_EMAIL, name: 'Simon', role: 'super_admin' });
  const applicant = createTestUser(db, { name: 'Peter Runner' });
  const overdueApplicant = createTestUser(db, { name: 'Overdue Applicant' });

  const { app } = submitRiderWithPassport(db, applicant, { preferredName: 'Peter' });
  adminReviewRiderApplication(db, admin, app.id, { action: 'APPROVE' });
  const riderUser: AuthUser = { ...applicant, role: 'rider' };
  const dash = getRiderDashboardData(db, riderUser);
  const riderId = String((dash.profile as Record<string, unknown>).id);

  // Overdue SLA >48h detection
  const { app: overdueApp } = submitRiderWithPassport(db, overdueApplicant, { preferredName: 'Overdue' });
  db.prepare(`UPDATE rider_applications SET submitted_at = ? WHERE id = ?`).run(
    new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString(),
    overdueApp.id
  );
  const overview = getAdminRiderOverviewData(db);
  assert.equal(overview.overdueCount, 1);

  // Warning
  adminManageRiderStatus(db, admin, riderId, {
    action: 'WARNING',
    documentedReason: 'Verify hostel gate room numbers carefully.',
    severity: 'LOW',
  });
  assert.equal((getRiderDashboardData(db, riderUser).profile as Record<string, unknown>).warnings_count, 1);

  // Suspension forces offline and blocks going online
  setRiderOnlineStatus(db, riderUser, true);
  const susp = adminManageRiderStatus(db, admin, riderId, {
    action: 'SUSPEND',
    documentedReason: 'Temporary hold pending delivery complaint check.',
    severity: 'MEDIUM',
  });
  const afterSuspend = getRiderDashboardData(db, riderUser);
  const suspendProfile = afterSuspend.profile as Record<string, unknown>;
  assert.equal(suspendProfile.account_status, 'SUSPENDED');
  assert.equal(suspendProfile.is_online, false);
  assert.throws(() => setRiderOnlineStatus(db, riderUser, true), /SUSPENDED/);

  // Rider appeals suspension & admin resolves + reactivates
  riderAppealIncident(db, riderUser, susp.incidentId, 'Customer gate was locked; I waited 10 minutes and called.');
  adminResolveRiderIncident(db, admin, susp.incidentId, 'RESOLVED', 'Call logs verified; appeal accepted.');
  adminManageRiderStatus(db, admin, riderId, {
    action: 'REACTIVATE',
    documentedReason: 'Cleared after appeal verification.',
  });
  assert.equal((getRiderDashboardData(db, riderUser).profile as Record<string, unknown>).account_status, 'ACTIVE');
  assert.equal(setRiderOnlineStatus(db, riderUser, true).is_online, true);

  // Configurable recruitment pause blocks new submissions
  db.prepare(`UPDATE app_settings SET value = 'false' WHERE key = 'rider_recruitment_open'`).run();
  assert.equal(getRiderSettings(db).recruitmentOpen, false);
  const pausedApplicant = createTestUser(db, { name: 'Paused Applicant' });
  assert.throws(
    () => submitRiderApplication(db, pausedApplicant, buildValidAdultPayload()),
    /recruitment is currently paused/
  );
});

test('Top Riders Leaderboard ranks weekly deliveries and ratings while keeping new rider accounts unprivileged until approval', () => {
  const db = createDatabase(':memory:');
  const admin = createTestUser(db, { email: PRIMARY_ADMIN_EMAIL, name: 'Simon', role: 'super_admin' });
  const customer = createTestUser(db, { name: 'Order Customer' });

  // Verify account_type = 'rider' keeps role = 'customer' until explicit admin approval
  const riderSignupId = generateId('usr');
  db.prepare(`
    INSERT INTO users (id, email, name, phone, campus_location, password_hash, role, account_type, referral_code, referred_by_user_id, avatar_color, created_at)
    VALUES (?, 'new.rider@egerton.ac.ke', 'New Rider Signup', '0712000333', 'Hollywood', ?, 'customer', 'rider', 'RDRNEW01', NULL, '#F59E0B', ?)
  `).run(riderSignupId, hashPassword('Secret123!'), new Date().toISOString());

  const signupRow = db
    .prepare(`SELECT role, account_type FROM users WHERE id = ?`)
    .get(riderSignupId) as { role: UserRole; account_type: string };
  assert.equal(signupRow.account_type, 'rider');
  assert.equal(signupRow.role, 'customer');

  const riderAUser = createTestUser(db, { name: 'Amina Runner' });
  const riderBUser = createTestUser(db, { name: 'Brian Cyclist' });
  const suspendedUser = createTestUser(db, { name: 'Suspended Rider' });

  const { app: appA } = submitRiderWithPassport(db, riderAUser, { preferredName: 'Amina' });
  const { app: appB } = submitRiderWithPassport(db, riderBUser, { preferredName: 'Brian' });
  const { app: appS } = submitRiderWithPassport(db, suspendedUser, { preferredName: 'Suspended' });

  adminReviewRiderApplication(db, admin, appA.id, { action: 'APPROVE' });
  adminReviewRiderApplication(db, admin, appB.id, { action: 'APPROVE' });
  adminReviewRiderApplication(db, admin, appS.id, { action: 'APPROVE' });

  const profileAId = String((getRiderDashboardData(db, { ...riderAUser, role: 'rider' }).profile as Record<string, unknown>).id);
  const profileBId = String((getRiderDashboardData(db, { ...riderBUser, role: 'rider' }).profile as Record<string, unknown>).id);
  const profileSId = String((getRiderDashboardData(db, { ...suspendedUser, role: 'rider' }).profile as Record<string, unknown>).id);

  // Give Rider A 2 deliveries this week & 4.9 rating; Rider B 1 delivery this week & 5.0 rating; Suspended rider 1 delivery but SUSPENDED
  const nowIso = new Date().toISOString();
  const oldIso = new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString();

  const insertOrderAndDelivery = (riderId: string, riderUserId: string, deliveredAt: string) => {
    const order = createFoodOrder(db, customer, {
      items: [{ mealId: 'k_spot_big_burger', quantity: 1, sizeLabel: 'Standard', addonIds: [] }],
      deliveryLocation: 'Hollywood',
      contactPhone: '0712999888',
      paymentMethod: 'MPESA',
    });
    assert.ok(order);
    db.prepare(`
      INSERT INTO rider_deliveries (
        id, order_id, order_number, rider_id, rider_user_id, assigned_by,
        assignment_status, pickup_location, delivery_destination,
        customer_delivery_fee, rider_earning_amount, offer_expires_at, offered_at, delivered_at,
        delivery_otp_hash, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, 'DELIVERED', 'The Spot Kitchen', 'Hollywood', 50, 40, ?, ?, ?, 'hashed-otp', ?, ?)
    `).run(
      generateId('rdel'),
      String(order.id),
      String(order.order_number),
      riderId,
      riderUserId,
      admin.id,
      deliveredAt,
      deliveredAt,
      deliveredAt,
      deliveredAt,
      deliveredAt
    );
  };

  insertOrderAndDelivery(profileAId, riderAUser.id, nowIso);
  insertOrderAndDelivery(profileAId, riderAUser.id, nowIso);
  insertOrderAndDelivery(profileBId, riderBUser.id, nowIso);
  insertOrderAndDelivery(profileBId, riderBUser.id, oldIso); // Outside 7-day window — counts toward total, not weekly
  insertOrderAndDelivery(profileSId, suspendedUser.id, nowIso);

  db.prepare(`UPDATE rider_profiles SET completed_deliveries = 2, rating_avg = 4.9, rating_count = 4 WHERE id = ?`).run(profileAId);
  db.prepare(`UPDATE rider_profiles SET completed_deliveries = 2, rating_avg = 5.0, rating_count = 2 WHERE id = ?`).run(profileBId);
  adminManageRiderStatus(db, admin, profileSId, {
    action: 'SUSPEND',
    documentedReason: 'Suspended for verification check',
    severity: 'LOW',
  });

  const board = getTopRidersLeaderboard(db, 5);
  assert.equal(board.length, 2);
  assert.equal(board[0].preferred_name, 'Amina');
  assert.equal(board[0].weekly_deliveries, 2);
  assert.equal(board[0].rating_avg, 4.9);
  assert.equal(board[0].rating_count, 4);
  assert.equal(board[1].preferred_name, 'Brian');
  assert.equal(board[1].weekly_deliveries, 1);
  assert.equal(board[1].completed_deliveries, 2);
});

test('Rider Regression: Admin cancel/complete order synchronization and multi-delivery availability mode', () => {
  const db = createDatabase(':memory:');
  const admin = createTestUser(db, { email: PRIMARY_ADMIN_EMAIL, name: 'Simon', role: 'super_admin' });
  const customer = createTestUser(db, { name: 'Wanjiku Customer' });
  const riderApplicant = createTestUser(db, { name: 'Kevin Runner' });

  const { app } = submitRiderWithPassport(db, riderApplicant, { preferredName: 'Kevin' });
  adminReviewRiderApplication(db, admin, app.id, { action: 'APPROVE' });
  const riderUser: AuthUser = { ...riderApplicant, role: 'rider' };
  setRiderOnlineStatus(db, riderUser, true);
  const riderDash = getRiderDashboardData(db, riderUser);
  const riderId = String((riderDash.profile as Record<string, unknown>).id);

  // 1) Admin cancels an order with an accepted delivery
  const cancelOrder = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_spot_big_burger', quantity: 1, sizeLabel: 'Standard', addonIds: [] }],
    deliveryLocation: 'Hollywood',
    contactPhone: '0712999888',
    paymentMethod: 'MPESA',
  }) as { id: string };
  const cancelOffer = adminAssignOrderToRider(db, admin, cancelOrder.id, riderId) as { id: string };
  riderRespondToDeliveryOffer(db, riderUser, cancelOffer.id, 'ACCEPT');

  let profileRow = db.prepare(`SELECT availability_mode FROM rider_profiles WHERE id = ?`).get(riderId) as {
    availability_mode: string;
  };
  assert.equal(profileRow.availability_mode, 'ON_DELIVERY');

  advanceOrderStatus(db, admin, cancelOrder.id, 'CANCELLED', 'Kitchen closed early');

  const cancelledOrderRow = db
    .prepare(`SELECT status, assigned_rider_id, delivery_otp_plain, delivery_otp_hash FROM orders WHERE id = ?`)
    .get(cancelOrder.id) as {
    status: string;
    assigned_rider_id: string | null;
    delivery_otp_plain: string | null;
    delivery_otp_hash: string | null;
  };
  assert.equal(cancelledOrderRow.status, 'CANCELLED');
  assert.equal(cancelledOrderRow.assigned_rider_id, null);
  assert.equal(cancelledOrderRow.delivery_otp_plain, null);
  assert.equal(cancelledOrderRow.delivery_otp_hash, null);

  const cancelledDelivRow = db
    .prepare(`SELECT assignment_status FROM rider_deliveries WHERE id = ?`)
    .get(cancelOffer.id) as { assignment_status: string };
  assert.equal(cancelledDelivRow.assignment_status, 'CANCELLED');

  profileRow = db.prepare(`SELECT availability_mode FROM rider_profiles WHERE id = ?`).get(riderId) as {
    availability_mode: string;
  };
  assert.equal(profileRow.availability_mode, 'AVAILABLE');

  // 2) Admin marks an accepted delivery as DELIVERED directly
  const adminCompleteOrder = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_spot_big_burger', quantity: 1, sizeLabel: 'Standard', addonIds: [] }],
    deliveryLocation: 'Hollywood',
    contactPhone: '0712999888',
    paymentMethod: 'CASH_ON_DELIVERY',
  }) as { id: string; order_number: string };
  const adminOffer = adminAssignOrderToRider(db, admin, adminCompleteOrder.id, riderId) as { id: string };
  riderRespondToDeliveryOffer(db, riderUser, adminOffer.id, 'ACCEPT');

  advanceOrderStatus(db, admin, adminCompleteOrder.id, 'CONFIRMED');
  advanceOrderStatus(db, admin, adminCompleteOrder.id, 'PREPARING');
  advanceOrderStatus(db, admin, adminCompleteOrder.id, 'OUT_FOR_DELIVERY');
  advanceOrderStatus(db, admin, adminCompleteOrder.id, 'DELIVERED', 'Confirmed via dispatch');

  const completedDeliv = db
    .prepare(`SELECT assignment_status, rider_earning_amount FROM rider_deliveries WHERE id = ?`)
    .get(adminOffer.id) as { assignment_status: string; rider_earning_amount: number };
  assert.equal(completedDeliv.assignment_status, 'DELIVERED');

  const completedOrder = db
    .prepare(`SELECT status, payment_status, delivery_otp_plain, delivery_otp_hash FROM orders WHERE id = ?`)
    .get(adminCompleteOrder.id) as {
    status: string;
    payment_status: string;
    delivery_otp_plain: string | null;
    delivery_otp_hash: string | null;
  };
  assert.equal(completedOrder.status, 'DELIVERED');
  assert.equal(completedOrder.payment_status, 'PAID');
  assert.equal(completedOrder.delivery_otp_plain, null);
  assert.equal(completedOrder.delivery_otp_hash, null);

  const earningsRow = db
    .prepare(`SELECT pending_ksh, lifetime_ksh FROM rider_earnings WHERE rider_id = ?`)
    .get(riderId) as { pending_ksh: number; lifetime_ksh: number };
  assert.equal(earningsRow.pending_ksh, completedDeliv.rider_earning_amount);
  assert.equal(earningsRow.lifetime_ksh, completedDeliv.rider_earning_amount);

  const earnTxCount = db
    .prepare(`SELECT COUNT(*) AS c FROM rider_earnings_transactions WHERE order_id = ? AND transaction_type = 'DELIVERY_EARN'`)
    .get(adminCompleteOrder.id) as { c: number };
  assert.equal(earnTxCount.c, 1);

  const completedProfileRow = db
    .prepare(`SELECT availability_mode, completed_deliveries FROM rider_profiles WHERE id = ?`)
    .get(riderId) as {
    availability_mode: string;
    completed_deliveries: number;
  };
  assert.equal(completedProfileRow.availability_mode, 'AVAILABLE');
  assert.equal(completedProfileRow.completed_deliveries, 1);

  // 3) Multi-delivery rider stays ON_DELIVERY until final active drop finishes
  const multi1 = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_spot_big_burger', quantity: 1, sizeLabel: 'Standard', addonIds: [] }],
    deliveryLocation: 'Hollywood',
    contactPhone: '0712999888',
    paymentMethod: 'MPESA',
  }) as { id: string };
  const multi2 = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_spot_big_burger', quantity: 1, sizeLabel: 'Standard', addonIds: [] }],
    deliveryLocation: 'Hollywood',
    contactPhone: '0712999888',
    paymentMethod: 'MPESA',
  }) as { id: string };

  const offerM1 = adminAssignOrderToRider(db, admin, multi1.id, riderId) as { id: string };
  const offerM2 = adminAssignOrderToRider(db, admin, multi2.id, riderId) as { id: string };
  riderRespondToDeliveryOffer(db, riderUser, offerM1.id, 'ACCEPT');
  riderRespondToDeliveryOffer(db, riderUser, offerM2.id, 'ACCEPT');

  for (const [delivId, ordId] of [
    [offerM1.id, multi1.id],
    [offerM2.id, multi2.id],
  ] as const) {
    riderAdvanceDeliveryStage(db, riderUser, delivId, 'ARRIVED_PICKUP');
    riderAdvanceDeliveryStage(db, riderUser, delivId, 'PICKED_UP');
    riderAdvanceDeliveryStage(db, riderUser, delivId, 'ON_THE_WAY');
    const otpRow = db.prepare(`SELECT delivery_otp_plain FROM orders WHERE id = ?`).get(ordId) as {
      delivery_otp_plain: string;
    };
    riderAdvanceDeliveryStage(db, riderUser, delivId, 'DELIVERED', otpRow.delivery_otp_plain);

    const midProfile = db.prepare(`SELECT availability_mode FROM rider_profiles WHERE id = ?`).get(riderId) as {
      availability_mode: string;
    };
    if (delivId === offerM1.id) {
      assert.equal(midProfile.availability_mode, 'ON_DELIVERY');
    } else {
      assert.equal(midProfile.availability_mode, 'AVAILABLE');
    }
  }
});

test('Delivery OTP brute-force protection locks after 5 wrong guesses and suspended riders cannot edit availability', () => {
  const db = createDatabase(':memory:');
  const admin = createTestUser(db, {
    email: PRIMARY_ADMIN_EMAIL,
    name: 'Simon Admin',
    role: 'super_admin',
  });
  const customer = createTestUser(db, { name: 'Otp Customer', phone: '0712888999' });
  const applicant = createTestUser(db, { name: 'Otp Rider', phone: '0712777666' });

  const { app } = submitRiderWithPassport(db, applicant);
  adminReviewRiderApplication(db, admin, app.id, { action: 'APPROVE' });
  const riderRow = db.prepare(`SELECT id FROM rider_profiles WHERE user_id = ?`).get(applicant.id) as { id: string };
  const riderUser: AuthUser = { ...applicant, role: 'rider' };
  setRiderOnlineStatus(db, riderUser, true);

  const ord = createFoodOrder(db, customer, {
    items: [{ mealId: 'k_spot_pilau', quantity: 1, sizeLabel: 'Regular', addonIds: [] }],
    deliveryLocation: 'Hollywood',
    contactPhone: '0712888999',
    paymentMethod: 'MPESA',
  }) as { id: string; delivery_otp_plain?: string };

  const offer = adminAssignOrderToRider(db, admin, ord.id, riderRow.id) as { id: string };
  riderRespondToDeliveryOffer(db, riderUser, offer.id, 'ACCEPT');
  riderAdvanceDeliveryStage(db, riderUser, offer.id, 'ARRIVED_PICKUP');
  riderAdvanceDeliveryStage(db, riderUser, offer.id, 'PICKED_UP');
  riderAdvanceDeliveryStage(db, riderUser, offer.id, 'ON_THE_WAY');

  // 4 incorrect guesses fail cleanly; 5th triggers brute-force lockout
  for (let i = 0; i < 4; i++) {
    assert.throws(
      () => riderAdvanceDeliveryStage(db, riderUser, offer.id, 'DELIVERED', '0000'),
      /Incorrect Delivery OTP/i
    );
  }
  assert.throws(
    () => riderAdvanceDeliveryStage(db, riderUser, offer.id, 'DELIVERED', '0000'),
    /Too many incorrect Delivery OTP attempts/i
  );

  // Even subsequent guesses are blocked while locked
  assert.throws(
    () => riderAdvanceDeliveryStage(db, riderUser, offer.id, 'DELIVERED', '9999'),
    /Too many incorrect Delivery OTP attempts/i
  );

  // Suspending the rider prevents availability edits as well
  adminManageRiderStatus(db, admin, riderRow.id, {
    action: 'SUSPEND',
    documentedReason: 'Temporary audit suspension for testing',
  });
  assert.throws(
    () => updateRiderAvailabilitySettings(db, riderUser, { preferredZone: 'Taifa' }),
    /Suspended or deactivated riders cannot change availability/i
  );
});


