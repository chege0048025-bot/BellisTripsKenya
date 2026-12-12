import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { emitRealtimeEvent } from '../realtime.ts';
import {
  checkAuthLockout,
  clearFailedAuthAttempts,
  decryptSensitiveValue,
  encryptSensitiveValue,
  generateApplicationReference,
  generateDeliveryOtp,
  generateId,
  generateRiderCode,
  hashDeliveryOtp,
  hasPermission,
  isAuthorizedAdminEmail,
  maskSensitiveId,
  normalizeKenyanPhone,
  recordFailedAuthAttempt,
  sanitizeText,
  timingSafeEqualStrings,
  validateEmail,
} from '../security.ts';
import { EGERTON_HOSTELS, PRIMARY_ADMIN_EMAIL } from '../types.ts';
import type {
  AuthUser,
  OrderStatus,
  RiderAccountStatus,
  RiderApplicationStatus,
  RiderDeliveryStatus,
  RiderDocumentType,
  RiderIncidentCategory,
} from '../types.ts';
import { ServiceError, createNotification, issuePendingOrderReward, writeAuditLog } from './rewards.ts';

export const RIDER_UPLOAD_DIR = path.resolve(process.cwd(), 'data', 'rider_uploads');
const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const VALID_DOC_TYPES: RiderDocumentType[] = [
  'PROFILE_PHOTO',
  'NATIONAL_ID',
  'DRIVING_LICENCE',
  'STUDENT_ID',
  'SUPPORTING_DOC',
];

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export interface RiderSettings {
  recruitmentOpen: boolean;
  reviewTimeline: string;
  basePayInsideCampus: number;
  basePayNjokerioAhero: number;
  basePayTatton: number;
  offCampusSharePercent: number;
  offerTimeoutSeconds: number;
  minAge: number;
  requiredDocsNote: string;
  eligibilityNote: string;
  whatsappEnabled: boolean;
  fcmEnabled: boolean;
  webPushEnabled: boolean;
}

export function getRiderSettings(db: DatabaseSync): RiderSettings {
  const rows = db
    .prepare(`SELECT key, value FROM app_settings WHERE key LIKE 'rider_%'`)
    .all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));

  const num = (key: string, def: number, min: number, max: number) => {
    const n = Number(map.get(key));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
  };

  return {
    recruitmentOpen: map.get('rider_recruitment_open') !== 'false',
    reviewTimeline: map.get('rider_review_timeline') || '24–48 hours',
    basePayInsideCampus: num('rider_base_pay_inside_campus', 30, 10, 500),
    basePayNjokerioAhero: num('rider_base_pay_njokerio_ahero', 40, 10, 500),
    basePayTatton: num('rider_base_pay_tatton', 50, 10, 500),
    offCampusSharePercent: num('rider_off_campus_share_percent', 75, 20, 95),
    offerTimeoutSeconds: num('rider_offer_timeout_seconds', 180, 30, 900),
    minAge: num('rider_min_age', 18, 16, 25),
    requiredDocsNote:
      map.get('rider_required_docs_note') ||
      'Profile photo required; National ID / Passport (18+); valid Driving Licence for motorcycle riders; optional Student ID for campus zone priority.',
    eligibilityNote:
      map.get('rider_eligibility_note') ||
      'Open to Egerton university, college, TVET students and responsible community youth aged 18+.',
    whatsappEnabled: map.get('rider_notifications_whatsapp_enabled') === 'true',
    fcmEnabled: map.get('rider_notifications_fcm_enabled') === 'true',
    webPushEnabled: map.get('rider_notifications_web_push_enabled') !== 'false',
  };
}

export function writeRiderAudit(
  db: DatabaseSync,
  params: {
    actorId: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetId: string;
    details: Record<string, unknown>;
    suspicious?: boolean;
  }
): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO rider_audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, suspicious_flag, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    generateId('raud'),
    params.actorId,
    params.actorRole,
    params.action,
    params.targetType,
    params.targetId,
    JSON.stringify(params.details),
    params.suspicious ? 1 : 0,
    now
  );

  writeAuditLog(db, params);
}

async function dispatchOptionalExternalNotification(params: {
  whatsappEnabled: boolean;
  fcmEnabled: boolean;
  recipientPhone?: string;
  title: string;
  message: string;
}): Promise<{ channel: 'IN_APP' | 'WHATSAPP' | 'FCM'; status: string }> {
  // WhatsApp Business Cloud API (strictly when token + phone ID are configured on server)
  const waToken = process.env.WHATSAPP_BUSINESS_TOKEN?.trim();
  const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (params.whatsappEnabled && waToken && waPhoneId && params.recipientPhone) {
    try {
      const normalized = params.recipientPhone.startsWith('0')
        ? `254${params.recipientPhone.slice(1)}`
        : params.recipientPhone.replace(/^\+/, '');
      const resp = await fetch(`https://graph.facebook.com/v19.0/${waPhoneId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${waToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: normalized,
          type: 'text',
          text: { body: `BellisTrips Rider Update: ${params.title} — ${params.message}` },
        }),
      });
      if (resp.ok) {
        return { channel: 'WHATSAPP', status: 'SENT' };
      }
    } catch {
      // Non-fatal external delivery error; in-app notification already persisted safely
    }
  }

  // Legacy Firebase Cloud Messaging (only used if server key is later supplied)
  const fcmKey = process.env.FCM_SERVER_KEY?.trim();
  if (params.fcmEnabled && fcmKey) {
    return { channel: 'FCM', status: 'QUEUED' };
  }

  return { channel: 'IN_APP', status: 'SENT' };
}

export function sendRiderNotification(
  db: DatabaseSync,
  params: {
    recipientUserId: string | null;
    recipientRole: 'APPLICANT' | 'RIDER' | 'ADMIN';
    category: string;
    title: string;
    message: string;
    linkTab?: string;
    linkRefId?: string;
    recipientPhone?: string;
  }
): void {
  const id = generateId('rntf');
  const now = new Date().toISOString();
  const settings = getRiderSettings(db);

  db.prepare(`
    INSERT INTO rider_notifications (
      id, recipient_user_id, recipient_role, category, title, message,
      channel, delivery_status, link_tab, link_ref_id, is_read, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'IN_APP', 'SENT', ?, ?, 0, ?)
  `).run(
    id,
    params.recipientUserId,
    params.recipientRole,
    params.category,
    params.title,
    params.message,
    params.linkTab ?? null,
    params.linkRefId ?? null,
    now
  );

  // Determine target BellisTrips notification user(s)
  let targetUserId = params.recipientUserId;
  if (targetUserId === null && params.recipientRole === 'ADMIN') {
    const primaryAdmin = db
      .prepare(`SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1`)
      .get(PRIMARY_ADMIN_EMAIL) as { id: string } | undefined;
    if (primaryAdmin) {
      targetUserId = primaryAdmin.id;
    }
  }

  if (targetUserId) {
    createNotification(db, {
      userId: targetUserId,
      category: 'RIDER',
      title: params.title,
      message: params.message,
      linkTab: params.linkTab ?? (params.recipientRole === 'ADMIN' ? 'admin' : 'riders'),
      linkRefId: params.linkRefId ?? id,
    });
  }

  emitRealtimeEvent(
    params.recipientRole === 'ADMIN' ? 'admins' : { userId: params.recipientUserId },
    'rider:updated',
    {
      notificationId: id,
      recipientRole: params.recipientRole,
      category: params.category,
      title: params.title,
      linkRefId: params.linkRefId ?? null,
    }
  );

  // Fire optional external notification strictly AFTER SQLite commit
  if ((settings.whatsappEnabled || settings.fcmEnabled) && params.recipientPhone) {
    void dispatchOptionalExternalNotification({
      whatsappEnabled: settings.whatsappEnabled,
      fcmEnabled: settings.fcmEnabled,
      recipientPhone: params.recipientPhone,
      title: params.title,
      message: params.message,
    });
  }
}

function calculateAgeFromDob(dobString: string): number | null {
  const trimmed = dobString.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const dob = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const m = today.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}

function verifyMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 4) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (mimeType === 'application/pdf') {
    return buf.subarray(0, 4).toString('ascii') === '%PDF';
  }
  return false;
}

export function saveRiderDocument(
  db: DatabaseSync,
  user: AuthUser,
  payload: {
    applicationId: string;
    docType: RiderDocumentType;
    fileName: string;
    dataUri: string;
    expiresAt?: string | null;
  }
) {
  if (!VALID_DOC_TYPES.includes(payload.docType)) {
    throw new ServiceError(400, 'Unsupported document category.');
  }

  const appRow = db
    .prepare(`SELECT id, user_id, status, is_under_18 FROM rider_applications WHERE id = ?`)
    .get(payload.applicationId) as
    | { id: string; user_id: string; status: RiderApplicationStatus; is_under_18: number }
    | undefined;

  if (!appRow) {
    throw new ServiceError(404, 'Rider application not found.');
  }
  if (appRow.user_id !== user.id) {
    throw new ServiceError(403, 'You can only upload documents to your own application.');
  }
  if (!['DRAFT', 'INFO_REQUIRED'].includes(appRow.status)) {
    throw new ServiceError(
      409,
      'Documents on submitted or approved applications cannot be replaced without an administrator review request.'
    );
  }
  if (appRow.is_under_18 && (payload.docType === 'NATIONAL_ID' || payload.docType === 'DRIVING_LICENCE')) {
    throw new ServiceError(403, 'Sensitive identity documents are not collected for applicants under 18.');
  }

  const dataUri = typeof payload.dataUri === 'string' ? payload.dataUri.trim() : '';
  const match = /^data:(image\/jpeg|image\/png|image\/webp|application\/pdf);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUri);
  if (!match) {
    throw new ServiceError(400, 'Only JPG, PNG, WebP, or PDF documents up to 2 MB are supported.');
  }

  const mimeType = match[1].toLowerCase();
  const base64Body = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    throw new ServiceError(400, 'File size must be between 1 byte and 2 MB.');
  }
  if (!verifyMagicBytes(buffer, mimeType)) {
    writeRiderAudit(db, {
      actorId: user.id,
      actorRole: user.role,
      action: 'INVALID_DOCUMENT_MAGIC_BYTES',
      targetType: 'rider_application',
      targetId: appRow.id,
      details: { claimedMime: mimeType, docType: payload.docType },
      suspicious: true,
    });
    throw new ServiceError(400, 'Uploaded file content does not match its declared file format.');
  }

  fs.mkdirSync(RIDER_UPLOAD_DIR, { recursive: true });
  const docId = generateId('rdoc');
  const ext = ALLOWED_MIME_EXT[mimeType] || 'bin';
  const filePath = path.resolve(RIDER_UPLOAD_DIR, `${docId}.${ext}`);
  if (!filePath.startsWith(RIDER_UPLOAD_DIR + path.sep)) {
    throw new ServiceError(400, 'Invalid storage path.');
  }

  fs.writeFileSync(filePath, buffer);
  const safeName = sanitizeText(payload.fileName, 120).replace(/[^a-zA-Z0-9._-]/g, '_') || `${payload.docType.toLowerCase()}.${ext}`;
  const now = new Date().toISOString();
  const expiresAt = sanitizeText(payload.expiresAt ?? '', 30) || null;

  // Replace previous document of same docType for this application cleanly
  const oldDocs = db
    .prepare(`SELECT id, storage_path FROM rider_documents WHERE application_id = ? AND doc_type = ?`)
    .all(appRow.id, payload.docType) as Array<{ id: string; storage_path: string }>;
  for (const old of oldDocs) {
    const resolvedOld = path.resolve(old.storage_path);
    if (resolvedOld.startsWith(RIDER_UPLOAD_DIR + path.sep) && fs.existsSync(resolvedOld)) {
      try {
        fs.unlinkSync(resolvedOld);
      } catch {
        // ignore stale file deletion errors
      }
    }
    db.prepare(`DELETE FROM rider_documents WHERE id = ?`).run(old.id);
  }

  db.prepare(`
    INSERT INTO rider_documents (
      id, application_id, user_id, doc_type, file_name, mime_type,
      file_size, storage_path, verification_status, expires_at, uploaded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
  `).run(docId, appRow.id, user.id, payload.docType, safeName, mimeType, buffer.length, filePath, expiresAt, now);

  if (payload.docType === 'PROFILE_PHOTO') {
    db.prepare(`UPDATE rider_applications SET profile_photo_url = ?, updated_at = ? WHERE id = ?`).run(
      `/api/riders/documents/${docId}`,
      now,
      appRow.id
    );
  }

  writeRiderAudit(db, {
    actorId: user.id,
    actorRole: user.role,
    action: 'RIDER_DOCUMENT_UPLOADED',
    targetType: 'rider_document',
    targetId: docId,
    details: { applicationId: appRow.id, docType: payload.docType, fileSize: buffer.length },
  });

  return {
    id: docId,
    doc_type: payload.docType,
    file_name: safeName,
    mime_type: mimeType,
    file_size: buffer.length,
    verification_status: 'PENDING',
    expires_at: expiresAt,
    uploaded_at: now,
    downloadUrl: `/api/riders/documents/${docId}`,
  };
}

export function readRiderDocumentFile(
  db: DatabaseSync,
  actor: AuthUser,
  docId: string
): { filePath: string; mimeType: string; fileName: string } {
  const doc = db.prepare(`SELECT * FROM rider_documents WHERE id = ?`).get(docId) as
    | {
        id: string;
        application_id: string;
        user_id: string;
        doc_type: string;
        file_name: string;
        mime_type: string;
        storage_path: string;
      }
    | undefined;

  if (!doc) {
    throw new ServiceError(404, 'Document not found.');
  }

  const isOwner = doc.user_id === actor.id;
  const isSuperAdmin = isAuthorizedAdminEmail(actor.email) && hasPermission(actor.role, 'manage_riders');

  // Strict privacy: sensitive documents (National ID, Driving Licence) ONLY accessible by document owner or authorized super admin!
  if (!isOwner && !isSuperAdmin) {
    writeRiderAudit(db, {
      actorId: actor.id,
      actorRole: actor.role,
      action: 'UNAUTHORIZED_DOCUMENT_ACCESS',
      targetType: 'rider_document',
      targetId: doc.id,
      details: { docType: doc.doc_type, ownerId: doc.user_id },
      suspicious: true,
    });
    throw new ServiceError(403, 'Access to rider identification documents is strictly restricted.');
  }

  if (isSuperAdmin && !isOwner) {
    writeRiderAudit(db, {
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_VIEWED_RIDER_DOCUMENT',
      targetType: 'rider_document',
      targetId: doc.id,
      details: { docType: doc.doc_type, applicationId: doc.application_id },
    });
  }

  const resolvedPath = path.resolve(doc.storage_path);
  if (!resolvedPath.startsWith(RIDER_UPLOAD_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    throw new ServiceError(404, 'Document binary no longer exists on disk.');
  }

  return { filePath: resolvedPath, mimeType: doc.mime_type, fileName: doc.file_name };
}

function formatApplicationRow(
  db: DatabaseSync,
  row: Record<string, unknown>,
  options: { includeAnswers?: boolean; maskSensitive?: boolean } = {}
) {
  const appId = String(row.id);
  const availRows = db
    .prepare(`SELECT * FROM rider_availability WHERE application_id = ?`)
    .all(appId) as Array<Record<string, unknown>>;

  const docs = db
    .prepare(
      `SELECT id, application_id, user_id, doc_type, file_name, mime_type, file_size, verification_status, expires_at, uploaded_at
       FROM rider_documents WHERE application_id = ? ORDER BY uploaded_at DESC`
    )
    .all(appId) as Array<Record<string, unknown>>;

  const last4 = String(row.id_number_last4 || '');

  const passportDoc = docs.find((d) => String(d.doc_type) === 'PROFILE_PHOTO');
  const resolvedProfilePhotoUrl =
    String(row.profile_photo_url || '').trim() ||
    (passportDoc ? `/api/riders/documents/${String(passportDoc.id)}` : '');

  return {
    id: appId,
    reference_code: String(row.reference_code),
    user_id: String(row.user_id),
    status: String(row.status) as RiderApplicationStatus,
    application_step: Number(row.application_step || 1),
    full_legal_name: String(row.full_legal_name || ''),
    preferred_name: String(row.preferred_name || ''),
    date_of_birth: String(row.date_of_birth || ''),
    is_under_18: Boolean(row.is_under_18),
    phone: String(row.phone || ''),
    whatsapp_number: String(row.whatsapp_number || ''),
    email: String(row.email || ''),
    gender: String(row.gender || ''),
    profile_photo_url: resolvedProfilePhotoUrl,
    nationality: String(row.nationality || ''),
    id_document_type: String(row.id_document_type || 'NATIONAL_ID'),
    id_number_masked: maskSensitiveId(last4),
    has_id_number: Boolean(row.id_number_encrypted),
    student_status: String(row.student_status || ''),
    institution_name: String(row.institution_name || ''),
    campus_branch: String(row.campus_branch || ''),
    course_programme: String(row.course_programme || ''),
    year_of_study: String(row.year_of_study || ''),
    expected_grad_year: String(row.expected_grad_year || ''),
    employment_status: String(row.employment_status || ''),
    current_availability_summary: String(row.current_availability_summary || ''),
    county: String(row.county || ''),
    town_locality: String(row.town_locality || ''),
    preferred_zone: String(row.preferred_zone || ''),
    nearest_landmark: String(row.nearest_landmark || ''),
    operating_areas: safeJsonParse<string[]>(row.operating_areas_json, []),
    map_pin_lat: row.map_pin_lat !== null && row.map_pin_lat !== undefined ? Number(row.map_pin_lat) : null,
    map_pin_lng: row.map_pin_lng !== null && row.map_pin_lng !== undefined ? Number(row.map_pin_lng) : null,
    map_pin_label: String(row.map_pin_label || ''),
    transport_modes: safeJsonParse<string[]>(row.transport_modes_json, []),
    owns_transport: Boolean(row.owns_transport),
    has_transport_access: Boolean(row.has_transport_access),
    has_driving_licence: Boolean(row.has_driving_licence),
    previous_experience: String(row.previous_experience || ''),
    prior_platforms: String(row.prior_platforms || ''),
    languages: safeJsonParse<string[]>(row.languages_json, []),
    hours_per_day: Number(row.hours_per_day || 4),
    unavailable_days: safeJsonParse<string[]>(row.unavailable_days_json, []),
    weekend_available: Boolean(row.weekend_available),
    holiday_available: Boolean(row.holiday_available),
    flexible_acknowledged: Boolean(row.flexible_acknowledged),
    ...(options.includeAnswers !== false
      ? {
          q_why_bellistrips: String(row.q_why_bellistrips || ''),
          q_balance_schedule: String(row.q_balance_schedule || ''),
          q_customer_unavailable: String(row.q_customer_unavailable || ''),
          q_delayed_order: String(row.q_delayed_order || ''),
          q_missing_item: String(row.q_missing_item || ''),
          q_unhappy_customer: String(row.q_unhappy_customer || ''),
          q_good_service: String(row.q_good_service || ''),
          optional_intro: String(row.optional_intro || ''),
        }
      : {}),
    decl_accurate: Boolean(row.decl_accurate),
    decl_policies: Boolean(row.decl_policies),
    decl_conduct: Boolean(row.decl_conduct),
    decl_app_comms: Boolean(row.decl_app_comms),
    decl_privacy: Boolean(row.decl_privacy),
    decl_verification: Boolean(row.decl_verification),
    decl_marketing_opt_in: Boolean(row.decl_marketing_opt_in),
    reviewer_id: row.reviewer_id ? String(row.reviewer_id) : null,
    review_notes: options.maskSensitive ? '' : String(row.review_notes || ''),
    requested_info_details: String(row.requested_info_details || ''),
    interview_instructions: String(row.interview_instructions || ''),
    interview_scheduled_at: row.interview_scheduled_at ? String(row.interview_scheduled_at) : null,
    rejection_category: String(row.rejection_category || ''),
    rejection_reason: String(row.rejection_reason || ''),
    applicant_resubmission_note: String(row.applicant_resubmission_note || ''),
    history: safeJsonParse<Array<{ status: string; timestamp: string; note?: string; actor?: string }>>(
      row.history_json,
      []
    ),
    availability: availRows.map((a) => ({
      day_of_week: String(a.day_of_week),
      morning: Boolean(a.morning),
      afternoon: Boolean(a.afternoon),
      evening: Boolean(a.evening),
      flexible: Boolean(a.flexible),
    })),
    documents: docs.map((d) => ({
      id: String(d.id),
      doc_type: String(d.doc_type),
      file_name: String(d.file_name),
      mime_type: String(d.mime_type),
      file_size: Number(d.file_size),
      verification_status: String(d.verification_status),
      expires_at: d.expires_at ? String(d.expires_at) : null,
      uploaded_at: String(d.uploaded_at),
      downloadUrl: `/api/riders/documents/${d.id}`,
    })),
    submitted_at: row.submitted_at ? String(row.submitted_at) : null,
    decision_at: row.decision_at ? String(row.decision_at) : null,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function getMyRiderApplication(db: DatabaseSync, userId: string) {
  const row = db
    .prepare(
      `SELECT * FROM rider_applications
       WHERE user_id = ?
       ORDER BY CASE status WHEN 'WITHDRAWN' THEN 2 ELSE 1 END, updated_at DESC
       LIMIT 1`
    )
    .get(userId) as Record<string, unknown> | undefined;

  if (!row) return null;
  return formatApplicationRow(db, row, { maskSensitive: true });
}

export interface RiderApplicationPayload {
  step?: number;
  fullLegalName?: string;
  preferredName?: string;
  dateOfBirth?: string;
  phone?: string;
  whatsappNumber?: string;
  email?: string;
  gender?: string;
  profilePhotoUrl?: string;
  nationality?: string;
  idDocumentType?: string;
  idNumber?: string;
  studentStatus?: string;
  institutionName?: string;
  campusBranch?: string;
  courseProgramme?: string;
  yearOfStudy?: string;
  expectedGradYear?: string;
  employmentStatus?: string;
  currentAvailabilitySummary?: string;
  county?: string;
  townLocality?: string;
  preferredZone?: string;
  nearestLandmark?: string;
  operatingAreas?: string[];
  mapPinLat?: number | null;
  mapPinLng?: number | null;
  mapPinLabel?: string;
  transportModes?: string[];
  ownsTransport?: boolean;
  hasTransportAccess?: boolean;
  hasDrivingLicence?: boolean;
  previousExperience?: string;
  priorPlatforms?: string;
  languages?: string[];
  availability?: Array<{
    dayOfWeek: string;
    morning: boolean;
    afternoon: boolean;
    evening: boolean;
    flexible: boolean;
  }>;
  hoursPerDay?: number;
  unavailableDays?: string[];
  weekendAvailable?: boolean;
  holidayAvailable?: boolean;
  flexibleAcknowledged?: boolean;
  qWhyBellistrips?: string;
  qBalanceSchedule?: string;
  qCustomerUnavailable?: string;
  qDelayedOrder?: string;
  qMissingItem?: string;
  qUnhappyCustomer?: string;
  qGoodService?: string;
  optionalIntro?: string;
  declAccurate?: boolean;
  declPolicies?: boolean;
  declConduct?: boolean;
  declAppComms?: boolean;
  declPrivacy?: boolean;
  declVerification?: boolean;
  declMarketingOptIn?: boolean;
}

function upsertAvailabilityRows(
  db: DatabaseSync,
  applicationId: string,
  riderId: string | null,
  slots: RiderApplicationPayload['availability']
) {
  if (!Array.isArray(slots)) return;
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO rider_availability (id, application_id, rider_id, day_of_week, morning, afternoon, evening, flexible, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(application_id, day_of_week) DO UPDATE SET
      rider_id = COALESCE(excluded.rider_id, rider_availability.rider_id),
      morning = excluded.morning,
      afternoon = excluded.afternoon,
      evening = excluded.evening,
      flexible = excluded.flexible,
      updated_at = excluded.updated_at
  `);

  for (const day of DAYS_OF_WEEK) {
    const match = slots.find((s) => s.dayOfWeek === day);
    if (match) {
      stmt.run(
        generateId('rav'),
        applicationId,
        riderId,
        day,
        match.morning ? 1 : 0,
        match.afternoon ? 1 : 0,
        match.evening ? 1 : 0,
        match.flexible ? 1 : 0,
        now
      );
    }
  }
}

export function saveRiderApplicationDraft(
  db: DatabaseSync,
  user: AuthUser,
  payload: RiderApplicationPayload
) {
  const settings = getRiderSettings(db);
  const existing = db
    .prepare(
      `SELECT * FROM rider_applications
       WHERE user_id = ? AND status != 'WITHDRAWN'
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(user.id) as Record<string, unknown> | undefined;

  if (existing && !['DRAFT', 'INFO_REQUIRED', 'REJECTED'].includes(String(existing.status))) {
    throw new ServiceError(
      409,
      'You already have an active or approved application. Track your progress or wait for review.'
    );
  }

  // If previously rejected, allow fresh draft only via new record or reuse if still DRAFT/INFO_REQUIRED
  const reuseId =
    existing && ['DRAFT', 'INFO_REQUIRED'].includes(String(existing.status)) ? String(existing.id) : null;

  const now = new Date().toISOString();
  const dob = sanitizeText(payload.dateOfBirth ?? existing?.date_of_birth ?? '', 20);
  const computedAge = dob ? calculateAgeFromDob(dob) : null;
  const isUnder18 = computedAge !== null && computedAge < settings.minAge;

  // Under-18 safe-harbor: strip sensitive national ID collection completely
  let encryptedId = String(existing?.id_number_encrypted ?? '');
  let idLast4 = String(existing?.id_number_last4 ?? '');
  if (isUnder18) {
    encryptedId = '';
    idLast4 = '';
  } else if (typeof payload.idNumber === 'string' && payload.idNumber.trim().length >= 4) {
    const cleanId = sanitizeText(payload.idNumber, 40).replace(/\s+/g, '');
    encryptedId = encryptSensitiveValue(cleanId);
    idLast4 = cleanId.slice(-4);
  }

  const operatingAreas = Array.isArray(payload.operatingAreas)
    ? payload.operatingAreas.map((a) => sanitizeText(a, 60)).filter(Boolean).slice(0, 15)
    : safeJsonParse<string[]>(existing?.operating_areas_json, [EGERTON_HOSTELS[0]]);

  const transportModes = Array.isArray(payload.transportModes)
    ? payload.transportModes.map((m) => sanitizeText(m, 50)).filter(Boolean).slice(0, 6)
    : safeJsonParse<string[]>(existing?.transport_modes_json, ['Walking deliveries']);

  const languages = Array.isArray(payload.languages)
    ? payload.languages.map((l) => sanitizeText(l, 40)).filter(Boolean).slice(0, 10)
    : safeJsonParse<string[]>(existing?.languages_json, ['English', 'Kiswahili']);

  const unavailableDays = Array.isArray(payload.unavailableDays)
    ? payload.unavailableDays.map((d) => sanitizeText(d, 20)).filter(Boolean).slice(0, 7)
    : safeJsonParse<string[]>(existing?.unavailable_days_json, []);

  const stepNum = Math.min(8, Math.max(1, Math.round(Number(payload.step ?? existing?.application_step ?? 1))));
  const hoursPerDay = Math.min(16, Math.max(1, Math.round(Number(payload.hoursPerDay ?? existing?.hours_per_day ?? 4))));

  const rawPhone = sanitizeText(payload.phone ?? existing?.phone ?? user.phone, 24);
  const phone = normalizeKenyanPhone(rawPhone) ?? rawPhone;
  const rawWa = sanitizeText(payload.whatsappNumber ?? existing?.whatsapp_number ?? phone, 24);
  const whatsappNumber = normalizeKenyanPhone(rawWa) ?? rawWa;

  if (reuseId) {
    db.prepare(`
      UPDATE rider_applications SET
        application_step = ?,
        full_legal_name = ?,
        preferred_name = ?,
        date_of_birth = ?,
        is_under_18 = ?,
        phone = ?,
        whatsapp_number = ?,
        email = ?,
        gender = ?,
        profile_photo_url = ?,
        nationality = ?,
        id_document_type = ?,
        id_number_encrypted = ?,
        id_number_last4 = ?,
        student_status = ?,
        institution_name = ?,
        campus_branch = ?,
        course_programme = ?,
        year_of_study = ?,
        expected_grad_year = ?,
        employment_status = ?,
        current_availability_summary = ?,
        county = ?,
        town_locality = ?,
        preferred_zone = ?,
        nearest_landmark = ?,
        operating_areas_json = ?,
        map_pin_lat = ?,
        map_pin_lng = ?,
        map_pin_label = ?,
        transport_modes_json = ?,
        owns_transport = ?,
        has_transport_access = ?,
        has_driving_licence = ?,
        previous_experience = ?,
        prior_platforms = ?,
        languages_json = ?,
        hours_per_day = ?,
        unavailable_days_json = ?,
        weekend_available = ?,
        holiday_available = ?,
        flexible_acknowledged = ?,
        q_why_bellistrips = ?,
        q_balance_schedule = ?,
        q_customer_unavailable = ?,
        q_delayed_order = ?,
        q_missing_item = ?,
        q_unhappy_customer = ?,
        q_good_service = ?,
        optional_intro = ?,
        decl_accurate = ?,
        decl_policies = ?,
        decl_conduct = ?,
        decl_app_comms = ?,
        decl_privacy = ?,
        decl_verification = ?,
        decl_marketing_opt_in = ?,
        updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(
      stepNum,
      sanitizeText(payload.fullLegalName ?? existing?.full_legal_name ?? user.name, 100),
      sanitizeText(payload.preferredName ?? existing?.preferred_name ?? user.name.split(' ')[0], 60),
      dob,
      isUnder18 ? 1 : 0,
      phone,
      whatsappNumber,
      sanitizeText(payload.email ?? existing?.email ?? user.email, 120),
      sanitizeText(payload.gender ?? existing?.gender ?? '', 30),
      sanitizeText(payload.profilePhotoUrl ?? existing?.profile_photo_url ?? '', 240),
      isUnder18 ? '' : sanitizeText(payload.nationality ?? existing?.nationality ?? 'Kenyan', 60),
      sanitizeText(payload.idDocumentType ?? existing?.id_document_type ?? 'NATIONAL_ID', 40),
      encryptedId,
      idLast4,
      sanitizeText(payload.studentStatus ?? existing?.student_status ?? 'University', 60),
      sanitizeText(payload.institutionName ?? existing?.institution_name ?? '', 120),
      sanitizeText(payload.campusBranch ?? existing?.campus_branch ?? '', 100),
      sanitizeText(payload.courseProgramme ?? existing?.course_programme ?? '', 120),
      sanitizeText(payload.yearOfStudy ?? existing?.year_of_study ?? '', 30),
      sanitizeText(payload.expectedGradYear ?? existing?.expected_grad_year ?? '', 16),
      sanitizeText(payload.employmentStatus ?? existing?.employment_status ?? 'Not employed', 60),
      sanitizeText(payload.currentAvailabilitySummary ?? existing?.current_availability_summary ?? '', 160),
      sanitizeText(payload.county ?? existing?.county ?? 'Nakuru', 60),
      sanitizeText(payload.townLocality ?? existing?.town_locality ?? 'Njoro', 80),
      sanitizeText(payload.preferredZone ?? existing?.preferred_zone ?? user.campus_location, 80),
      sanitizeText(payload.nearestLandmark ?? existing?.nearest_landmark ?? '', 120),
      JSON.stringify(operatingAreas),
      payload.mapPinLat ?? (existing?.map_pin_lat !== null ? Number(existing?.map_pin_lat) : null),
      payload.mapPinLng ?? (existing?.map_pin_lng !== null ? Number(existing?.map_pin_lng) : null),
      sanitizeText(payload.mapPinLabel ?? existing?.map_pin_label ?? '', 120),
      JSON.stringify(transportModes),
      payload.ownsTransport !== undefined ? (payload.ownsTransport ? 1 : 0) : Number(existing?.owns_transport ?? 0),
      payload.hasTransportAccess !== undefined
        ? payload.hasTransportAccess
          ? 1
          : 0
        : Number(existing?.has_transport_access ?? 1),
      payload.hasDrivingLicence !== undefined
        ? payload.hasDrivingLicence
          ? 1
          : 0
        : Number(existing?.has_driving_licence ?? 0),
      sanitizeText(payload.previousExperience ?? existing?.previous_experience ?? '', 400),
      sanitizeText(payload.priorPlatforms ?? existing?.prior_platforms ?? '', 140),
      JSON.stringify(languages),
      hoursPerDay,
      JSON.stringify(unavailableDays),
      payload.weekendAvailable !== undefined
        ? payload.weekendAvailable
          ? 1
          : 0
        : Number(existing?.weekend_available ?? 1),
      payload.holidayAvailable !== undefined
        ? payload.holidayAvailable
          ? 1
          : 0
        : Number(existing?.holiday_available ?? 1),
      payload.flexibleAcknowledged !== undefined
        ? payload.flexibleAcknowledged
          ? 1
          : 0
        : Number(existing?.flexible_acknowledged ?? 1),
      sanitizeText(payload.qWhyBellistrips ?? existing?.q_why_bellistrips ?? '', 600),
      sanitizeText(payload.qBalanceSchedule ?? existing?.q_balance_schedule ?? '', 600),
      sanitizeText(payload.qCustomerUnavailable ?? existing?.q_customer_unavailable ?? '', 600),
      sanitizeText(payload.qDelayedOrder ?? existing?.q_delayed_order ?? '', 600),
      sanitizeText(payload.qMissingItem ?? existing?.q_missing_item ?? '', 600),
      sanitizeText(payload.qUnhappyCustomer ?? existing?.q_unhappy_customer ?? '', 600),
      sanitizeText(payload.qGoodService ?? existing?.q_good_service ?? '', 600),
      sanitizeText(payload.optionalIntro ?? existing?.optional_intro ?? '', 600),
      payload.declAccurate !== undefined ? (payload.declAccurate ? 1 : 0) : Number(existing?.decl_accurate ?? 0),
      payload.declPolicies !== undefined ? (payload.declPolicies ? 1 : 0) : Number(existing?.decl_policies ?? 0),
      payload.declConduct !== undefined ? (payload.declConduct ? 1 : 0) : Number(existing?.decl_conduct ?? 0),
      payload.declAppComms !== undefined ? (payload.declAppComms ? 1 : 0) : Number(existing?.decl_app_comms ?? 0),
      payload.declPrivacy !== undefined ? (payload.declPrivacy ? 1 : 0) : Number(existing?.decl_privacy ?? 0),
      payload.declVerification !== undefined
        ? payload.declVerification
          ? 1
          : 0
        : Number(existing?.decl_verification ?? 0),
      payload.declMarketingOptIn !== undefined
        ? payload.declMarketingOptIn
          ? 1
          : 0
        : Number(existing?.decl_marketing_opt_in ?? 0),
      now,
      reuseId,
      user.id
    );

    upsertAvailabilityRows(db, reuseId, null, payload.availability);
    const updated = db.prepare(`SELECT * FROM rider_applications WHERE id = ?`).get(reuseId) as Record<string, unknown>;
    return formatApplicationRow(db, updated, { maskSensitive: true });
  }

  const appId = generateId('rapp');
  const referenceCode = generateApplicationReference();
  const initialHistory = [{ status: 'DRAFT', timestamp: now, note: 'Application started', actor: user.name }];

  db.prepare(`
    INSERT INTO rider_applications (
      id, reference_code, user_id, status, application_step,
      full_legal_name, preferred_name, date_of_birth, is_under_18, phone, whatsapp_number, email, gender,
      profile_photo_url, nationality, id_document_type, id_number_encrypted, id_number_last4,
      student_status, institution_name, campus_branch, course_programme, year_of_study, expected_grad_year,
      employment_status, current_availability_summary,
      county, town_locality, preferred_zone, nearest_landmark, operating_areas_json, map_pin_lat, map_pin_lng, map_pin_label,
      transport_modes_json, owns_transport, has_transport_access, has_driving_licence, previous_experience, prior_platforms, languages_json,
      hours_per_day, unavailable_days_json, weekend_available, holiday_available, flexible_acknowledged,
      q_why_bellistrips, q_balance_schedule, q_customer_unavailable, q_delayed_order, q_missing_item, q_unhappy_customer, q_good_service, optional_intro,
      decl_accurate, decl_policies, decl_conduct, decl_app_comms, decl_privacy, decl_verification, decl_marketing_opt_in,
      history_json, created_at, updated_at
    ) VALUES (
      ?, ?, ?, 'DRAFT', ?,
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?
    )
  `).run(
    appId,
    referenceCode,
    user.id,
    stepNum,
    sanitizeText(payload.fullLegalName ?? user.name, 100),
    sanitizeText(payload.preferredName ?? user.name.split(' ')[0], 60),
    dob,
    isUnder18 ? 1 : 0,
    phone,
    whatsappNumber,
    sanitizeText(payload.email ?? user.email, 120),
    sanitizeText(payload.gender ?? '', 30),
    sanitizeText(payload.profilePhotoUrl ?? '', 240),
    isUnder18 ? '' : sanitizeText(payload.nationality ?? 'Kenyan', 60),
    sanitizeText(payload.idDocumentType ?? 'NATIONAL_ID', 40),
    encryptedId,
    idLast4,
    sanitizeText(payload.studentStatus ?? 'University', 60),
    sanitizeText(payload.institutionName ?? '', 120),
    sanitizeText(payload.campusBranch ?? '', 100),
    sanitizeText(payload.courseProgramme ?? '', 120),
    sanitizeText(payload.yearOfStudy ?? '', 30),
    sanitizeText(payload.expectedGradYear ?? '', 16),
    sanitizeText(payload.employmentStatus ?? 'Not employed', 60),
    sanitizeText(payload.currentAvailabilitySummary ?? '', 160),
    sanitizeText(payload.county ?? 'Nakuru', 60),
    sanitizeText(payload.townLocality ?? 'Njoro', 80),
    sanitizeText(payload.preferredZone ?? user.campus_location, 80),
    sanitizeText(payload.nearestLandmark ?? '', 120),
    JSON.stringify(operatingAreas),
    payload.mapPinLat ?? null,
    payload.mapPinLng ?? null,
    sanitizeText(payload.mapPinLabel ?? '', 120),
    JSON.stringify(transportModes),
    payload.ownsTransport ? 1 : 0,
    payload.hasTransportAccess !== false ? 1 : 0,
    payload.hasDrivingLicence ? 1 : 0,
    sanitizeText(payload.previousExperience ?? '', 400),
    sanitizeText(payload.priorPlatforms ?? '', 140),
    JSON.stringify(languages),
    hoursPerDay,
    JSON.stringify(unavailableDays),
    payload.weekendAvailable !== false ? 1 : 0,
    payload.holidayAvailable !== false ? 1 : 0,
    payload.flexibleAcknowledged !== false ? 1 : 0,
    sanitizeText(payload.qWhyBellistrips ?? '', 600),
    sanitizeText(payload.qBalanceSchedule ?? '', 600),
    sanitizeText(payload.qCustomerUnavailable ?? '', 600),
    sanitizeText(payload.qDelayedOrder ?? '', 600),
    sanitizeText(payload.qMissingItem ?? '', 600),
    sanitizeText(payload.qUnhappyCustomer ?? '', 600),
    sanitizeText(payload.qGoodService ?? '', 600),
    sanitizeText(payload.optionalIntro ?? '', 600),
    payload.declAccurate ? 1 : 0,
    payload.declPolicies ? 1 : 0,
    payload.declConduct ? 1 : 0,
    payload.declAppComms ? 1 : 0,
    payload.declPrivacy ? 1 : 0,
    payload.declVerification ? 1 : 0,
    payload.declMarketingOptIn ? 1 : 0,
    JSON.stringify(initialHistory),
    now,
    now
  );

  upsertAvailabilityRows(db, appId, null, payload.availability);
  const created = db.prepare(`SELECT * FROM rider_applications WHERE id = ?`).get(appId) as Record<string, unknown>;
  return formatApplicationRow(db, created, { maskSensitive: true });
}

export function submitRiderApplication(
  db: DatabaseSync,
  user: AuthUser,
  payload: RiderApplicationPayload
) {
  const settings = getRiderSettings(db);
  if (!settings.recruitmentOpen) {
    throw new ServiceError(403, 'Rider recruitment is currently paused. Please check back soon.');
  }

  // Duplicate prevention check BEFORE saving
  const activeExisting = db
    .prepare(
      `SELECT id, reference_code, status FROM rider_applications
       WHERE user_id = ? AND status IN ('SUBMITTED', 'UNDER_REVIEW', 'INTERVIEW', 'APPROVED')
       LIMIT 1`
    )
    .get(user.id) as { id: string; reference_code: string; status: string } | undefined;

  if (activeExisting) {
    throw new ServiceError(
      409,
      `Duplicate application blocked: application ${activeExisting.reference_code} is already ${activeExisting.status}.`
    );
  }

  // Save/update draft fields first
  const saved = saveRiderApplicationDraft(db, user, { ...payload, step: 8 });

  // Strict server-side field validation across steps 1–7
  if (saved.full_legal_name.length < 3 || saved.preferred_name.length < 2) {
    throw new ServiceError(400, 'Please enter your full legal name and preferred name.');
  }
  const age = calculateAgeFromDob(saved.date_of_birth);
  if (age === null) {
    throw new ServiceError(400, 'Please provide a valid date of birth (YYYY-MM-DD).');
  }
  if (age < settings.minAge) {
    throw new ServiceError(
      403,
      `You must be at least ${settings.minAge} years old to work as a BellisTrips delivery rider. Please return once you meet the legal age requirement.`
    );
  }
  if (!normalizeKenyanPhone(saved.phone)) {
    throw new ServiceError(400, 'Please enter a valid Kenyan mobile phone number.');
  }
  if (!normalizeKenyanPhone(saved.whatsapp_number || saved.phone)) {
    throw new ServiceError(400, 'Please enter a valid WhatsApp phone number.');
  }
  if (saved.email && !validateEmail(saved.email)) {
    throw new ServiceError(400, 'Please provide a valid email address or leave it blank.');
  }
  const hasPassportPhoto = saved.documents.some((d) => d.doc_type === 'PROFILE_PHOTO');
  if (!hasPassportPhoto) {
    throw new ServiceError(
      400,
      'Please capture or upload your clear Passport / Profile Photograph before submitting.'
    );
  }
  if (!saved.has_id_number && saved.documents.every((d) => d.doc_type !== 'NATIONAL_ID')) {
    throw new ServiceError(400, 'Please provide your National ID / Passport details or upload an ID document.');
  }
  if (!saved.county || !saved.town_locality || !saved.preferred_zone) {
    throw new ServiceError(400, 'Please complete your residential county, town, and preferred delivery zone.');
  }
  if (!saved.transport_modes.length) {
    throw new ServiceError(400, 'Please select at least one delivery transport method (e.g. Walking, Bicycle, Motorcycle).');
  }
  const usesMotorcycle = saved.transport_modes.some((m) => m.toLowerCase().includes('motorcycle'));
  if (usesMotorcycle && !saved.has_driving_licence) {
    throw new ServiceError(400, 'Motorcycle deliveries require a valid driving licence.');
  }

  const questions = [
    saved.q_why_bellistrips,
    saved.q_balance_schedule,
    saved.q_customer_unavailable,
    saved.q_delayed_order,
    saved.q_missing_item,
    saved.q_unhappy_customer,
    saved.q_good_service,
  ];
  if (questions.some((q) => (q ?? '').trim().length < 8)) {
    throw new ServiceError(400, 'Please answer all 7 experience & customer care questions in Step 6.');
  }

  // Note: decl_marketing_opt_in is explicitly optional! Only the 6 core declarations are required.
  if (
    !saved.decl_accurate ||
    !saved.decl_policies ||
    !saved.decl_conduct ||
    !saved.decl_app_comms ||
    !saved.decl_privacy ||
    !saved.decl_verification
  ) {
    throw new ServiceError(400, 'Please accept all required accuracy, conduct, policy, and verification declarations.');
  }

  const now = new Date().toISOString();
  const nextHistory = [
    ...saved.history,
    {
      status: 'SUBMITTED',
      timestamp: now,
      note: 'Application submitted for BellisTrips recruitment review',
      actor: saved.preferred_name,
    },
  ];

  db.prepare(`
    UPDATE rider_applications
    SET status = 'SUBMITTED', submitted_at = COALESCE(submitted_at, ?), history_json = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(now, JSON.stringify(nextHistory), now, saved.id, user.id);

  writeRiderAudit(db, {
    actorId: user.id,
    actorRole: user.role,
    action: 'RIDER_APPLICATION_SUBMITTED',
    targetType: 'rider_application',
    targetId: saved.id,
    details: { referenceCode: saved.reference_code, preferredZone: saved.preferred_zone },
  });

  sendRiderNotification(db, {
    recipientUserId: user.id,
    recipientRole: 'APPLICANT',
    category: 'RIDER_APPLICATION',
    title: `Application ${saved.reference_code} received`,
    message: `Thank you for applying to become a BellisTrips rider! Expected review timeline: ${settings.reviewTimeline}.`,
    linkTab: 'riders',
    linkRefId: saved.id,
    recipientPhone: saved.phone,
  });

  sendRiderNotification(db, {
    recipientUserId: null,
    recipientRole: 'ADMIN',
    category: 'RIDER_APPLICATION',
    title: `New Rider Application: ${saved.preferred_name} (${saved.reference_code})`,
    message: `Zone: ${saved.preferred_zone} · Transport: ${saved.transport_modes.join(', ')}`,
    linkTab: 'admin',
    linkRefId: saved.id,
  });

  const finalRow = db.prepare(`SELECT * FROM rider_applications WHERE id = ?`).get(saved.id) as Record<string, unknown>;
  return formatApplicationRow(db, finalRow, { maskSensitive: true });
}

export function resubmitApplicantInfo(
  db: DatabaseSync,
  user: AuthUser,
  appId: string,
  payload: RiderApplicationPayload & { resubmissionNote?: string }
) {
  const existing = db
    .prepare(`SELECT * FROM rider_applications WHERE id = ?`)
    .get(appId) as Record<string, unknown> | undefined;

  if (!existing) throw new ServiceError(404, 'Application not found.');
  if (String(existing.user_id) !== user.id) {
    throw new ServiceError(403, 'You can only update your own application.');
  }
  if (String(existing.status) !== 'INFO_REQUIRED') {
    throw new ServiceError(
      409,
      'Additional edits are only unlocked when recruitment requests missing information (status: Additional Information Required).'
    );
  }

  const note = sanitizeText(payload.resubmissionNote ?? '', 400);
  if (note.length < 3) {
    throw new ServiceError(400, 'Please include a short note explaining the updated information.');
  }

  saveRiderApplicationDraft(db, user, { ...payload, step: 8 });

  const now = new Date().toISOString();
  const prevHistory = safeJsonParse<Array<{ status: string; timestamp: string; note?: string; actor?: string }>>(
    existing.history_json,
    []
  );
  prevHistory.push({
    status: 'UNDER_REVIEW',
    timestamp: now,
    note: `Applicant submitted requested details: ${note}`,
    actor: String(existing.preferred_name || user.name),
  });

  db.prepare(`
    UPDATE rider_applications
    SET status = 'UNDER_REVIEW', applicant_resubmission_note = ?, history_json = ?, updated_at = ?
    WHERE id = ?
  `).run(note, JSON.stringify(prevHistory), now, appId);

  writeRiderAudit(db, {
    actorId: user.id,
    actorRole: user.role,
    action: 'RIDER_INFO_RESUBMITTED',
    targetType: 'rider_application',
    targetId: appId,
    details: { note },
  });

  sendRiderNotification(db, {
    recipientUserId: null,
    recipientRole: 'ADMIN',
    category: 'RIDER_APPLICATION',
    title: `Updated info submitted for ${existing.reference_code}`,
    message: `${existing.preferred_name || user.name} responded: ${note}`,
    linkTab: 'admin',
    linkRefId: appId,
  });

  const updated = db.prepare(`SELECT * FROM rider_applications WHERE id = ?`).get(appId) as Record<string, unknown>;
  return formatApplicationRow(db, updated, { maskSensitive: true });
}

export function withdrawRiderApplication(db: DatabaseSync, user: AuthUser, appId: string, reason?: string) {
  const existing = db.prepare(`SELECT * FROM rider_applications WHERE id = ?`).get(appId) as Record<string, unknown> | undefined;
  if (!existing) throw new ServiceError(404, 'Application not found.');
  if (String(existing.user_id) !== user.id) {
    throw new ServiceError(403, 'You can only withdraw your own application.');
  }
  const status = String(existing.status) as RiderApplicationStatus;
  if (['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(status)) {
    throw new ServiceError(409, `Cannot withdraw an application that is already ${status}.`);
  }

  const now = new Date().toISOString();
  const cleanReason = sanitizeText(reason ?? '', 240) || 'Withdrawn by applicant';
  const prevHistory = safeJsonParse<Array<{ status: string; timestamp: string; note?: string; actor?: string }>>(
    existing.history_json,
    []
  );
  prevHistory.push({
    status: 'WITHDRAWN',
    timestamp: now,
    note: cleanReason,
    actor: String(existing.preferred_name || user.name),
  });

  db.prepare(`
    UPDATE rider_applications SET status = 'WITHDRAWN', history_json = ?, updated_at = ? WHERE id = ?
  `).run(JSON.stringify(prevHistory), now, appId);

  writeRiderAudit(db, {
    actorId: user.id,
    actorRole: user.role,
    action: 'RIDER_APPLICATION_WITHDRAWN',
    targetType: 'rider_application',
    targetId: appId,
    details: { reason: cleanReason },
  });

  if (status !== 'DRAFT') {
    sendRiderNotification(db, {
      recipientUserId: null,
      recipientRole: 'ADMIN',
      category: 'RIDER_APPLICATION',
      title: `Application ${existing.reference_code} withdrawn`,
      message: `${existing.preferred_name || user.name} withdrew their rider application (${cleanReason}).`,
      linkTab: 'admin',
      linkRefId: appId,
    });
  }

  const updated = db.prepare(`SELECT * FROM rider_applications WHERE id = ?`).get(appId) as Record<string, unknown>;
  return formatApplicationRow(db, updated, { maskSensitive: true });
}

export function adminReviewRiderApplication(
  db: DatabaseSync,
  adminUser: AuthUser,
  appId: string,
  payload: {
    action: 'UNDER_REVIEW' | 'INFO_REQUIRED' | 'INTERVIEW' | 'APPROVE' | 'REJECT' | 'ADD_NOTE';
    note?: string;
    requestedInfoDetails?: string;
    interviewInstructions?: string;
    interviewScheduledAt?: string;
    rejectionCategory?: string;
    rejectionReason?: string;
  }
) {
  if (!isAuthorizedAdminEmail(adminUser.email) || !hasPermission(adminUser.role, 'manage_riders')) {
    throw new ServiceError(403, 'Unauthorized: administrator rider management permission required.');
  }

  const appRow = db.prepare(`SELECT * FROM rider_applications WHERE id = ?`).get(appId) as Record<string, unknown> | undefined;
  if (!appRow) throw new ServiceError(404, 'Rider application not found.');

  const now = new Date().toISOString();
  const applicantUserId = String(appRow.user_id);
  const refCode = String(appRow.reference_code);
  const currentStatus = String(appRow.status) as RiderApplicationStatus;

  if (payload.action === 'ADD_NOTE') {
    const note = sanitizeText(payload.note ?? '', 500);
    if (note.length < 2) throw new ServiceError(400, 'Please enter a note.');
    db.prepare(`
      INSERT INTO rider_admin_notes (id, application_id, rider_id, author_id, author_name, note, created_at)
      VALUES (?, ?, NULL, ?, ?, ?, ?)
    `).run(generateId('rnote'), appId, adminUser.id, adminUser.name, note, now);

    writeRiderAudit(db, {
      actorId: adminUser.id,
      actorRole: adminUser.role,
      action: 'RIDER_APP_NOTE_ADDED',
      targetType: 'rider_application',
      targetId: appId,
      details: { refCode },
    });

    return { ok: true, application: formatApplicationRow(db, appRow) };
  }

  if (currentStatus === 'DRAFT' || currentStatus === 'WITHDRAWN') {
    throw new ServiceError(409, `Cannot review an application in ${currentStatus} state.`);
  }

  const history = safeJsonParse<Array<{ status: string; timestamp: string; note?: string; actor?: string }>>(
    appRow.history_json,
    []
  );

  if (payload.action === 'UNDER_REVIEW') {
    history.push({ status: 'UNDER_REVIEW', timestamp: now, note: sanitizeText(payload.note ?? 'Placed under review', 200), actor: adminUser.name });
    db.prepare(`UPDATE rider_applications SET status = 'UNDER_REVIEW', reviewer_id = ?, history_json = ?, updated_at = ? WHERE id = ?`).run(
      adminUser.id,
      JSON.stringify(history),
      now,
      appId
    );
    sendRiderNotification(db, {
      recipientUserId: applicantUserId,
      recipientRole: 'APPLICANT',
      category: 'RIDER_APPLICATION',
      title: `Application ${refCode} is under review`,
      message: 'Our campus recruitment team is currently reviewing your rider application.',
      linkTab: 'riders',
      linkRefId: appId,
      recipientPhone: String(appRow.phone),
    });
  } else if (payload.action === 'INFO_REQUIRED') {
    const details = sanitizeText(payload.requestedInfoDetails ?? '', 500);
    if (details.length < 5) throw new ServiceError(400, 'Please specify what additional information or document is required.');
    history.push({ status: 'INFO_REQUIRED', timestamp: now, note: details, actor: adminUser.name });
    db.prepare(`
      UPDATE rider_applications
      SET status = 'INFO_REQUIRED', reviewer_id = ?, requested_info_details = ?, history_json = ?, updated_at = ?
      WHERE id = ?
    `).run(adminUser.id, details, JSON.stringify(history), now, appId);

    sendRiderNotification(db, {
      recipientUserId: applicantUserId,
      recipientRole: 'APPLICANT',
      category: 'RIDER_APPLICATION',
      title: `Action needed on application ${refCode}`,
      message: `More information requested: ${details}`,
      linkTab: 'riders',
      linkRefId: appId,
      recipientPhone: String(appRow.phone),
    });
  } else if (payload.action === 'INTERVIEW') {
    const instructions = sanitizeText(payload.interviewInstructions ?? '', 500);
    if (instructions.length < 5) throw new ServiceError(400, 'Please enter verification or interview instructions.');
    const scheduledAt = sanitizeText(payload.interviewScheduledAt ?? '', 60) || null;
    history.push({ status: 'INTERVIEW', timestamp: now, note: instructions, actor: adminUser.name });
    db.prepare(`
      UPDATE rider_applications
      SET status = 'INTERVIEW', reviewer_id = ?, interview_instructions = ?, interview_scheduled_at = ?, history_json = ?, updated_at = ?
      WHERE id = ?
    `).run(adminUser.id, instructions, scheduledAt, JSON.stringify(history), now, appId);

    sendRiderNotification(db, {
      recipientUserId: applicantUserId,
      recipientRole: 'APPLICANT',
      category: 'RIDER_APPLICATION',
      title: `Verification / Interview scheduled (${refCode})`,
      message: instructions,
      linkTab: 'riders',
      linkRefId: appId,
      recipientPhone: String(appRow.phone),
    });
  } else if (payload.action === 'REJECT') {
    const category = sanitizeText(payload.rejectionCategory ?? '', 80) || 'Eligibility / Fit';
    const reason = sanitizeText(payload.rejectionReason ?? '', 500);
    if (reason.length < 5) throw new ServiceError(400, 'Please provide a clear rejection reason (at least 5 characters).');
    history.push({ status: 'REJECTED', timestamp: now, note: `${category}: ${reason}`, actor: adminUser.name });
    db.prepare(`
      UPDATE rider_applications
      SET status = 'REJECTED', reviewer_id = ?, rejection_category = ?, rejection_reason = ?, decision_at = ?, history_json = ?, updated_at = ?
      WHERE id = ?
    `).run(adminUser.id, category, reason, now, JSON.stringify(history), now, appId);

    sendRiderNotification(db, {
      recipientUserId: applicantUserId,
      recipientRole: 'APPLICANT',
      category: 'RIDER_APPLICATION',
      title: `Application ${refCode} update`,
      message: `Your rider application was not approved (${category}): ${reason}`,
      linkTab: 'riders',
      linkRefId: appId,
      recipientPhone: String(appRow.phone),
    });
  } else if (payload.action === 'APPROVE') {
    if (Boolean(appRow.is_under_18)) {
      throw new ServiceError(403, 'Cannot approve an applicant flagged under minimum legal age.');
    }

    db.exec('BEGIN IMMEDIATE;');
    try {
      const reviewNote = sanitizeText(payload.note ?? '', 300) || 'Approved for BellisTrips campus fleet';
      history.push({ status: 'APPROVED', timestamp: now, note: reviewNote, actor: adminUser.name });

      db.prepare(`
        UPDATE rider_applications
        SET status = 'APPROVED', reviewer_id = ?, review_notes = ?, decision_at = ?, history_json = ?, updated_at = ?
        WHERE id = ?
      `).run(adminUser.id, reviewNote, now, JSON.stringify(history), now, appId);

      // Mark documents as VERIFIED
      db.prepare(`UPDATE rider_documents SET verification_status = 'VERIFIED' WHERE application_id = ?`).run(appId);

      const passportDoc = db
        .prepare(
          `SELECT id FROM rider_documents WHERE application_id = ? AND doc_type = 'PROFILE_PHOTO' ORDER BY uploaded_at DESC LIMIT 1`
        )
        .get(appId) as { id: string } | undefined;
      const resolvedPhotoUrl =
        String(appRow.profile_photo_url || '').trim() ||
        (passportDoc ? `/api/riders/documents/${passportDoc.id}` : '');

      const transportModes = safeJsonParse<string[]>(appRow.transport_modes_json, ['Walking']);
      const existingProfile = db
        .prepare(`SELECT id FROM rider_profiles WHERE user_id = ?`)
        .get(applicantUserId) as { id: string } | undefined;

      const riderId = existingProfile?.id ?? generateId('rdr');
      if (!existingProfile) {
        const riderCode = generateRiderCode();
        // IMPORTANT: Approval NEVER automatically puts rider ONLINE (is_online = 0, availability_mode = 'OFFLINE')
        db.prepare(`
          INSERT INTO rider_profiles (
            id, rider_code, user_id, application_id, preferred_name, full_name, phone, whatsapp_number,
            profile_photo_url, campus_zone, transport_mode, account_status, verification_status,
            is_online, availability_mode, approved_by, approved_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 'VERIFIED', 0, 'OFFLINE', ?, ?, ?, ?)
        `).run(
          riderId,
          riderCode,
          applicantUserId,
          appId,
          String(appRow.preferred_name || appRow.full_legal_name),
          String(appRow.full_legal_name),
          String(appRow.phone),
          String(appRow.whatsapp_number || appRow.phone),
          resolvedPhotoUrl,
          String(appRow.preferred_zone || 'Hollywood'),
          transportModes[0] || 'Walking deliveries',
          adminUser.id,
          now,
          now,
          now
        );

        db.prepare(`
          INSERT OR IGNORE INTO rider_earnings (rider_id, pending_ksh, approved_ksh, paid_ksh, lifetime_ksh, updated_at)
          VALUES (?, 0, 0, 0, 0, ?)
        `).run(riderId, now);
      } else {
        db.prepare(`
          UPDATE rider_profiles
          SET account_status = 'ACTIVE',
              verification_status = 'VERIFIED',
              profile_photo_url = COALESCE(NULLIF(?, ''), profile_photo_url),
              is_online = 0,
              availability_mode = 'OFFLINE',
              updated_at = ?
          WHERE id = ?
        `).run(resolvedPhotoUrl, now, riderId);
      }

      db.prepare(`UPDATE rider_availability SET rider_id = ? WHERE application_id = ?`).run(riderId, appId);

      // Grant operational 'rider' role to non-primary-admin user
      const applicantUser = db.prepare(`SELECT email FROM users WHERE id = ?`).get(applicantUserId) as
        | { email: string }
        | undefined;
      if (applicantUser && !isAuthorizedAdminEmail(applicantUser.email)) {
        db.prepare(`UPDATE users SET role = 'rider' WHERE id = ?`).run(applicantUserId);
      }

      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    sendRiderNotification(db, {
      recipientUserId: applicantUserId,
      recipientRole: 'APPLICANT',
      category: 'RIDER_APPROVED',
      title: `Congratulations! Application ${refCode} Approved`,
      message:
        'Your Rider Dashboard is now unlocked. Switch Online whenever ready. Official delivery fees use ONLY EQUITY BANK Account: 290404 or Lipa na M-Pesa Paybill 247247, Acc No: 290404.',
      linkTab: 'rider_dashboard',
      linkRefId: appId,
      recipientPhone: String(appRow.phone),
    });
  }

  writeRiderAudit(db, {
    actorId: adminUser.id,
    actorRole: adminUser.role,
    action: `RIDER_APP_${payload.action}`,
    targetType: 'rider_application',
    targetId: appId,
    details: { refCode },
  });

  const refreshed = db.prepare(`SELECT * FROM rider_applications WHERE id = ?`).get(appId) as Record<string, unknown>;
  return { ok: true, application: formatApplicationRow(db, refreshed) };
}

export function expireTimedOutDeliveryOffers(db: DatabaseSync): number {
  const now = new Date().toISOString();
  const expired = db
    .prepare(
      `SELECT d.id, d.order_id, d.order_number, d.rider_id, d.rider_user_id, d.timeline_json, r.preferred_name
       FROM rider_deliveries d
       JOIN rider_profiles r ON r.id = d.rider_id
       WHERE d.assignment_status = 'OFFERED' AND d.offer_expires_at < ?`
    )
    .all(now) as Array<{
      id: string;
      order_id: string;
      order_number: string;
      rider_id: string;
      rider_user_id: string;
      timeline_json: string;
      preferred_name: string;
    }>;

  if (expired.length === 0) return 0;

  for (const row of expired) {
    const timeline = safeJsonParse<Array<{ status: string; timestamp: string; note?: string }>>(row.timeline_json, []);
    timeline.push({
      status: 'TIMED_OUT',
      timestamp: now,
      note: 'Delivery offer expired before acceptance — returned for admin reassignment',
    });

    db.prepare(`
      UPDATE rider_deliveries
      SET assignment_status = 'TIMED_OUT', responded_at = ?, decline_reason = 'Offer timed out', timeline_json = ?, updated_at = ?
      WHERE id = ? AND assignment_status = 'OFFERED'
    `).run(now, JSON.stringify(timeline), now, row.id);

    db.prepare(
      `UPDATE orders SET assigned_rider_id = NULL, delivery_otp_plain = NULL, delivery_otp_hash = NULL, updated_at = ? WHERE id = ?`
    ).run(now, row.order_id);

    sendRiderNotification(db, {
      recipientUserId: null,
      recipientRole: 'ADMIN',
      category: 'RIDER_REASSIGN',
      title: `Reassign Order ${row.order_number} (Offer Timed Out)`,
      message: `${row.preferred_name} did not respond within the assignment window. Select another online rider.`,
      linkTab: 'admin',
      linkRefId: row.order_id,
    });

    emitRealtimeEvent({ userId: row.rider_user_id }, 'rider:updated', {
      deliveryId: row.id,
      status: 'TIMED_OUT',
    });
  }

  return expired.length;
}

export function computeRiderCompensationKsh(
  db: DatabaseSync,
  customerDeliveryFee: number,
  destination: string
): number {
  const settings = getRiderSettings(db);
  const fee = Math.max(0, Math.round(Number(customerDeliveryFee) || 0));
  const destLower = destination.toLowerCase();

  if (fee <= 40 && !destLower.includes('outside campus')) {
    return settings.basePayInsideCampus;
  }
  if (destLower.includes('tatton') || fee === 65) {
    return settings.basePayTatton;
  }
  if (fee <= 55) {
    return settings.basePayNjokerioAhero;
  }
  // Off-campus / multi-stop routes use configured rider delivery-fee share percentage (never product subtotal!)
  return Math.max(settings.basePayInsideCampus, Math.round((fee * settings.offCampusSharePercent) / 100));
}

export function adminAssignOrderToRider(
  db: DatabaseSync,
  adminUser: AuthUser,
  orderId: string,
  riderId: string
) {
  if (!isAuthorizedAdminEmail(adminUser.email) || !hasPermission(adminUser.role, 'manage_riders')) {
    throw new ServiceError(403, 'Unauthorized: administrator rider dispatch permission required.');
  }

  expireTimedOutDeliveryOffers(db);

  const order = db
    .prepare(
      `SELECT o.*, k.name AS kitchen_name, k.location_detail AS kitchen_location
       FROM orders o
       LEFT JOIN kitchens k ON k.id = o.kitchen_id
       WHERE o.id = ?`
    )
    .get(orderId) as Record<string, unknown> | undefined;

  if (!order) throw new ServiceError(404, 'Order not found.');
  const orderStatus = String(order.status) as OrderStatus;
  if (['DELIVERED', 'CANCELLED'].includes(orderStatus)) {
    throw new ServiceError(409, `Cannot assign a rider to an order that is already ${orderStatus}.`);
  }

  const rider = db.prepare(`SELECT * FROM rider_profiles WHERE id = ?`).get(riderId) as Record<string, unknown> | undefined;
  if (!rider) throw new ServiceError(404, 'Rider profile not found.');
  if (String(rider.account_status) !== 'ACTIVE') {
    throw new ServiceError(409, `Rider ${rider.preferred_name} is currently ${rider.account_status} and cannot receive deliveries.`);
  }

  const existingDelivery = db
    .prepare(`SELECT id, assignment_status FROM rider_deliveries WHERE order_id = ?`)
    .get(orderId) as { id: string; assignment_status: RiderDeliveryStatus } | undefined;

  if (existingDelivery && !['DECLINED', 'TIMED_OUT', 'CANCELLED'].includes(existingDelivery.assignment_status)) {
    throw new ServiceError(409, `Order ${order.order_number} already has an active rider assignment (${existingDelivery.assignment_status}).`);
  }

  const settings = getRiderSettings(db);
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresIso = new Date(now.getTime() + settings.offerTimeoutSeconds * 1000).toISOString();

  const errandDetails = safeJsonParse<{ pickupLocation?: string; distanceKm?: number | null } | null>(
    order.errand_details_json,
    null
  );
  const pickupLocation =
    errandDetails?.pickupLocation ||
    (order.kitchen_name ? `${order.kitchen_name} (${order.kitchen_location || 'Egerton Gate'})` : 'Egerton Kitchen Partner');
  const destination = String(order.delivery_location);
  const distanceKm = errandDetails?.distanceKm ?? null;
  const customerFee = Number(order.delivery_fee || 0);
  const riderEarning = computeRiderCompensationKsh(db, customerFee, destination);

  const deliveryId = generateId('rdel');
  const otpPlain = generateDeliveryOtp();
  const otpHash = hashDeliveryOtp(otpPlain, deliveryId);
  const timeline = [
    {
      status: 'OFFERED',
      timestamp: nowIso,
      note: `Assigned to ${rider.preferred_name} (${rider.rider_code}). Payout: KSh ${riderEarning}.`,
    },
  ];

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (existingDelivery) {
      db.prepare(`DELETE FROM rider_deliveries WHERE id = ?`).run(existingDelivery.id);
    }

    db.prepare(`
      INSERT INTO rider_deliveries (
        id, order_id, order_number, rider_id, rider_user_id, assigned_by, assignment_status,
        pickup_location, delivery_destination, distance_km, customer_delivery_fee, rider_earning_amount,
        offer_expires_at, offered_at, delivery_otp_hash, timeline_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'OFFERED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      deliveryId,
      orderId,
      String(order.order_number),
      riderId,
      String(rider.user_id),
      adminUser.id,
      pickupLocation,
      destination,
      distanceKm,
      customerFee,
      riderEarning,
      expiresIso,
      nowIso,
      otpHash,
      JSON.stringify(timeline),
      nowIso,
      nowIso
    );

    db.prepare(`
      UPDATE orders
      SET assigned_rider_id = ?, delivery_otp_plain = ?, delivery_otp_hash = ?, updated_at = ?
      WHERE id = ?
    `).run(riderId, otpPlain, otpHash, nowIso, orderId);

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  writeRiderAudit(db, {
    actorId: adminUser.id,
    actorRole: adminUser.role,
    action: 'ORDER_ASSIGNED_TO_RIDER',
    targetType: 'rider_delivery',
    targetId: deliveryId,
    details: { orderId, orderNumber: order.order_number, riderId, riderEarning },
  });

  sendRiderNotification(db, {
    recipientUserId: String(rider.user_id),
    recipientRole: 'RIDER',
    category: 'RIDER_DELIVERY',
    title: `New Delivery Request: ${order.order_number} (KSh ${riderEarning})`,
    message: `Pickup: ${pickupLocation} → Drop: ${destination}. Accept within ${Math.round(settings.offerTimeoutSeconds / 60)} min.`,
    linkTab: 'rider_dashboard',
    linkRefId: deliveryId,
    recipientPhone: String(rider.phone),
  });

  emitRealtimeEvent('admins', 'order:updated', {
    orderId,
    orderNumber: order.order_number,
    assignedRiderId: riderId,
  });
  emitRealtimeEvent('admins', 'rider:updated', {
    orderId,
    riderId,
    deliveryId,
    status: 'OFFERED',
  });
  emitRealtimeEvent({ userId: String(order.user_id) }, 'order:updated', {
    orderId,
    orderNumber: order.order_number,
    assignedRiderId: riderId,
  });

  return db.prepare(`SELECT * FROM rider_deliveries WHERE id = ?`).get(deliveryId);
}

export function getRiderProfileByUserId(db: DatabaseSync, userId: string) {
  return db.prepare(`SELECT * FROM rider_profiles WHERE user_id = ?`).get(userId) as Record<string, unknown> | undefined;
}

export function getRiderEarningsSummary(db: DatabaseSync, riderId: string) {
  const summary = db.prepare(`SELECT * FROM rider_earnings WHERE rider_id = ?`).get(riderId) as
    | { pending_ksh: number; approved_ksh: number; paid_ksh: number; lifetime_ksh: number; updated_at: string }
    | undefined;

  const now = new Date();
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const periodRow = db
    .prepare(
      `SELECT
        COALESCE(SUM(CASE WHEN created_at >= ? AND transaction_type != 'PAYOUT' AND status != 'REVERSED' THEN amount_ksh ELSE 0 END), 0) AS today_ksh,
        COALESCE(SUM(CASE WHEN created_at >= ? AND transaction_type != 'PAYOUT' AND status != 'REVERSED' THEN amount_ksh ELSE 0 END), 0) AS weekly_ksh,
        COALESCE(SUM(CASE WHEN created_at >= ? AND transaction_type != 'PAYOUT' AND status != 'REVERSED' THEN amount_ksh ELSE 0 END), 0) AS monthly_ksh,
        COALESCE(SUM(CASE WHEN created_at >= ? AND transaction_type = 'DELIVERY_EARN' AND status != 'REVERSED' THEN 1 ELSE 0 END), 0) AS today_deliveries
       FROM rider_earnings_transactions
       WHERE rider_id = ?`
    )
    .get(startOfDay, weekAgo, monthAgo, startOfDay, riderId) as {
    today_ksh: number;
    weekly_ksh: number;
    monthly_ksh: number;
    today_deliveries: number;
  };

  const transactions = db
    .prepare(
      `SELECT t.*, d.order_number, d.pickup_location, d.delivery_destination
       FROM rider_earnings_transactions t
       LEFT JOIN rider_deliveries d ON d.id = t.delivery_id
       WHERE t.rider_id = ?
       ORDER BY t.created_at DESC
       LIMIT 80`
    )
    .all(riderId);

  return {
    pendingKsh: Number(summary?.pending_ksh ?? 0),
    approvedKsh: Number(summary?.approved_ksh ?? 0),
    paidKsh: Number(summary?.paid_ksh ?? 0),
    lifetimeKsh: Number(summary?.lifetime_ksh ?? 0),
    todayKsh: Number(periodRow.today_ksh),
    weeklyKsh: Number(periodRow.weekly_ksh),
    monthlyKsh: Number(periodRow.monthly_ksh),
    todayDeliveries: Number(periodRow.today_deliveries),
    transactions,
  };
}

export function getRiderDashboardData(db: DatabaseSync, user: AuthUser) {
  expireTimedOutDeliveryOffers(db);

  const profileRow = getRiderProfileByUserId(db, user.id);
  if (!profileRow) {
    throw new ServiceError(403, 'Your account does not have an approved BellisTrips Rider profile.');
  }

  const riderId = String(profileRow.id);
  const deliveries = db
    .prepare(
      `SELECT
        d.id, d.order_id, d.order_number, d.rider_id, d.assignment_status,
        d.pickup_location, d.delivery_destination, d.distance_km,
        d.customer_delivery_fee, d.rider_earning_amount,
        d.offer_expires_at, d.offered_at, d.responded_at, d.decline_reason,
        d.arrived_pickup_at, d.picked_up_at, d.on_the_way_at, d.delivered_at,
        d.proof_note, d.timeline_json, d.created_at,
        o.order_type, o.items_json, o.errand_details_json, o.contact_phone AS customer_phone,
        o.payment_method, o.payment_status, u.name AS customer_name
       FROM rider_deliveries d
       JOIN orders o ON o.id = d.order_id
       JOIN users u ON u.id = o.user_id
       WHERE d.rider_id = ?
       ORDER BY d.created_at DESC
       LIMIT 60`
    )
    .all(riderId) as Array<Record<string, unknown>>;

  const formattedDeliveries = deliveries.map((d) => ({
    id: String(d.id),
    order_id: String(d.order_id),
    order_number: String(d.order_number),
    assignment_status: String(d.assignment_status) as RiderDeliveryStatus,
    pickup_location: String(d.pickup_location),
    delivery_destination: String(d.delivery_destination),
    distance_km: d.distance_km !== null ? Number(d.distance_km) : null,
    customer_delivery_fee: Number(d.customer_delivery_fee),
    rider_earning_amount: Number(d.rider_earning_amount),
    offer_expires_at: String(d.offer_expires_at),
    offered_at: String(d.offered_at),
    responded_at: d.responded_at ? String(d.responded_at) : null,
    decline_reason: String(d.decline_reason || ''),
    arrived_pickup_at: d.arrived_pickup_at ? String(d.arrived_pickup_at) : null,
    picked_up_at: d.picked_up_at ? String(d.picked_up_at) : null,
    on_the_way_at: d.on_the_way_at ? String(d.on_the_way_at) : null,
    delivered_at: d.delivered_at ? String(d.delivered_at) : null,
    proof_note: String(d.proof_note || ''),
    timeline: safeJsonParse<Array<{ status: string; timestamp: string; note?: string }>>(d.timeline_json, []),
    order_type: String(d.order_type),
    items: safeJsonParse<Array<{ mealName: string; quantity: number; sizeLabel: string; kitchenName: string }>>(
      d.items_json,
      []
    ),
    errand_details: safeJsonParse<Record<string, unknown> | null>(d.errand_details_json, null),
    customer_name: String(d.customer_name || 'Customer'),
    customer_phone: String(d.customer_phone || ''),
    payment_method: String(d.payment_method || ''),
    payment_status: String(d.payment_status || ''),
  }));

  const earnings = getRiderEarningsSummary(db, riderId);
  const reviews = db
    .prepare(`SELECT * FROM rider_reviews WHERE rider_id = ? ORDER BY created_at DESC LIMIT 30`)
    .all(riderId);
  const incidents = db
    .prepare(`SELECT * FROM rider_incidents WHERE rider_id = ? ORDER BY created_at DESC LIMIT 30`)
    .all(riderId);
  const notifications = db
    .prepare(
      `SELECT * FROM rider_notifications
       WHERE recipient_user_id = ?
       ORDER BY created_at DESC LIMIT 50`
    )
    .all(user.id);
  const availability = db
    .prepare(`SELECT * FROM rider_availability WHERE application_id = ?`)
    .all(String(profileRow.application_id)) as Array<Record<string, unknown>>;

  const totalResponses = Number(profileRow.accepted_assignments || 0) + Number(profileRow.declined_assignments || 0);
  const completionRate =
    Number(profileRow.accepted_assignments || 0) > 0
      ? Math.min(100, Math.round((Number(profileRow.completed_deliveries || 0) / Number(profileRow.accepted_assignments)) * 100))
      : 100;
  const punctualityRate =
    Number(profileRow.total_timed_deliveries || 0) > 0
      ? Math.round((Number(profileRow.on_time_deliveries || 0) / Number(profileRow.total_timed_deliveries)) * 100)
      : 100;

  const fallbackDoc = !String(profileRow.profile_photo_url || '').trim()
    ? (db
        .prepare(
          `SELECT id FROM rider_documents WHERE user_id = ? AND doc_type = 'PROFILE_PHOTO' ORDER BY uploaded_at DESC LIMIT 1`
        )
        .get(user.id) as { id: string } | undefined)
    : undefined;
  const resolvedProfilePhotoUrl =
    String(profileRow.profile_photo_url || '').trim() ||
    (fallbackDoc ? `/api/riders/documents/${fallbackDoc.id}` : '');

  return {
    profile: {
      ...profileRow,
      profile_photo_url: resolvedProfilePhotoUrl,
      is_online: Boolean(profileRow.is_online),
      completion_rate: completionRate,
      punctuality_rate: punctualityRate,
      acceptance_rate:
        totalResponses > 0
          ? Math.round((Number(profileRow.accepted_assignments || 0) / totalResponses) * 100)
          : 100,
    },
    settings: getRiderSettings(db),
    deliveries: formattedDeliveries,
    earnings,
    reviews,
    incidents,
    notifications,
    availability: availability.map((a) => ({
      day_of_week: String(a.day_of_week),
      morning: Boolean(a.morning),
      afternoon: Boolean(a.afternoon),
      evening: Boolean(a.evening),
      flexible: Boolean(a.flexible),
    })),
  };
}

export function setRiderOnlineStatus(db: DatabaseSync, user: AuthUser, isOnline: boolean) {
  const rider = getRiderProfileByUserId(db, user.id);
  if (!rider) throw new ServiceError(403, 'Approved rider profile required.');
  if (String(rider.account_status) !== 'ACTIVE') {
    throw new ServiceError(
      403,
      `Your rider account is currently ${rider.account_status}${rider.suspension_reason ? ` (${rider.suspension_reason})` : ''}. You cannot go online.`
    );
  }

  const now = new Date().toISOString();
  const hasActive = db
    .prepare(
      `SELECT id FROM rider_deliveries
       WHERE rider_id = ? AND assignment_status IN ('ACCEPTED', 'ARRIVED_PICKUP', 'PICKED_UP', 'ON_THE_WAY')
       LIMIT 1`
    )
    .get(String(rider.id));

  const availabilityMode = !isOnline ? 'OFFLINE' : hasActive ? 'ON_DELIVERY' : 'AVAILABLE';

  db.prepare(`
    UPDATE rider_profiles
    SET is_online = ?, availability_mode = ?, last_online_at = CASE WHEN ? = 1 THEN ? ELSE last_online_at END, updated_at = ?
    WHERE id = ?
  `).run(isOnline ? 1 : 0, availabilityMode, isOnline ? 1 : 0, now, now, String(rider.id));

  emitRealtimeEvent('admins', 'rider:updated', {
    riderId: rider.id,
    isOnline,
    availabilityMode,
  });

  return { is_online: isOnline, availability_mode: availabilityMode };
}

export function riderRespondToDeliveryOffer(
  db: DatabaseSync,
  user: AuthUser,
  deliveryId: string,
  action: 'ACCEPT' | 'DECLINE',
  declineReason?: string
) {
  expireTimedOutDeliveryOffers(db);

  const rider = getRiderProfileByUserId(db, user.id);
  if (!rider) throw new ServiceError(403, 'Approved rider profile required.');
  if (String(rider.account_status) !== 'ACTIVE') {
    throw new ServiceError(403, 'Suspended or deactivated riders cannot accept deliveries.');
  }

  const delivery = db.prepare(`SELECT * FROM rider_deliveries WHERE id = ?`).get(deliveryId) as Record<string, unknown> | undefined;
  if (!delivery) throw new ServiceError(404, 'Delivery request not found.');
  if (String(delivery.rider_id) !== String(rider.id)) {
    throw new ServiceError(403, 'You may only respond to deliveries assigned to you.');
  }
  if (String(delivery.assignment_status) !== 'OFFERED') {
    throw new ServiceError(409, `Delivery request is no longer awaiting response (${delivery.assignment_status}).`);
  }

  const now = new Date().toISOString();
  const timeline = safeJsonParse<Array<{ status: string; timestamp: string; note?: string }>>(delivery.timeline_json, []);

  if (action === 'ACCEPT') {
    timeline.push({
      status: 'ACCEPTED',
      timestamp: now,
      note: `${rider.preferred_name} accepted the delivery`,
    });

    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(`
        UPDATE rider_deliveries
        SET assignment_status = 'ACCEPTED', responded_at = ?, timeline_json = ?, updated_at = ?
        WHERE id = ?
      `).run(now, JSON.stringify(timeline), now, deliveryId);

      db.prepare(`
        UPDATE rider_profiles
        SET accepted_assignments = accepted_assignments + 1, availability_mode = 'ON_DELIVERY', updated_at = ?
        WHERE id = ?
      `).run(now, String(rider.id));
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    sendRiderNotification(db, {
      recipientUserId: null,
      recipientRole: 'ADMIN',
      category: 'RIDER_DELIVERY',
      title: `Rider ${rider.preferred_name} accepted ${delivery.order_number}`,
      message: 'Rider is heading to pickup.',
      linkTab: 'admin',
      linkRefId: String(delivery.order_id),
    });
  } else {
    const cleanReason = sanitizeText(declineReason ?? '', 240) || 'Rider unavailable';
    timeline.push({
      status: 'DECLINED',
      timestamp: now,
      note: `Declined: ${cleanReason}`,
    });

    // Note: Declining is tracked transparently without automatic punishment per platform policy
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.prepare(`
        UPDATE rider_deliveries
        SET assignment_status = 'DECLINED', responded_at = ?, decline_reason = ?, timeline_json = ?, updated_at = ?
        WHERE id = ?
      `).run(now, cleanReason, JSON.stringify(timeline), now, deliveryId);

      db.prepare(`
        UPDATE rider_profiles
        SET declined_assignments = declined_assignments + 1, updated_at = ?
        WHERE id = ?
      `).run(now, String(rider.id));

      db.prepare(
        `UPDATE orders SET assigned_rider_id = NULL, delivery_otp_plain = NULL, delivery_otp_hash = NULL, updated_at = ? WHERE id = ?`
      ).run(now, String(delivery.order_id));
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    sendRiderNotification(db, {
      recipientUserId: null,
      recipientRole: 'ADMIN',
      category: 'RIDER_REASSIGN',
      title: `Reassign Order ${delivery.order_number} (${rider.preferred_name} declined)`,
      message: `Reason: ${cleanReason}. Ready for reassignment.`,
      linkTab: 'admin',
      linkRefId: String(delivery.order_id),
    });
  }

  const linkedOrder = db
    .prepare(`SELECT user_id FROM orders WHERE id = ?`)
    .get(String(delivery.order_id)) as { user_id: string } | undefined;
  emitRealtimeEvent({ userId: user.id }, 'rider:updated', {
    deliveryId,
    action,
  });
  emitRealtimeEvent('admins', 'rider:updated', {
    deliveryId,
    action,
    orderId: delivery.order_id,
  });
  emitRealtimeEvent('admins', 'order:updated', {
    orderId: delivery.order_id,
    orderNumber: delivery.order_number,
  });
  if (linkedOrder) {
    emitRealtimeEvent({ userId: linkedOrder.user_id }, 'order:updated', {
      orderId: delivery.order_id,
      orderNumber: delivery.order_number,
    });
  }

  return db.prepare(`SELECT * FROM rider_deliveries WHERE id = ?`).get(deliveryId);
}

const VALID_RIDER_STAGE_TRANSITIONS: Record<string, string[]> = {
  ACCEPTED: ['ARRIVED_PICKUP'],
  ARRIVED_PICKUP: ['PICKED_UP'],
  PICKED_UP: ['ON_THE_WAY'],
  ON_THE_WAY: ['DELIVERED'],
};

export function riderAdvanceDeliveryStage(
  db: DatabaseSync,
  user: AuthUser,
  deliveryId: string,
  nextStage: 'ARRIVED_PICKUP' | 'PICKED_UP' | 'ON_THE_WAY' | 'DELIVERED',
  otpCode?: string,
  proofNote?: string
) {
  const rider = getRiderProfileByUserId(db, user.id);
  if (!rider) throw new ServiceError(403, 'Approved rider profile required.');
  if (String(rider.account_status) !== 'ACTIVE') {
    throw new ServiceError(403, 'Suspended or deactivated riders cannot execute deliveries.');
  }

  const delivery = db.prepare(`SELECT * FROM rider_deliveries WHERE id = ?`).get(deliveryId) as Record<string, unknown> | undefined;
  if (!delivery) throw new ServiceError(404, 'Delivery assignment not found.');
  if (String(delivery.rider_id) !== String(rider.id)) {
    throw new ServiceError(403, 'Unauthorized delivery access.');
  }

  const currentStage = String(delivery.assignment_status);
  const allowedNext = VALID_RIDER_STAGE_TRANSITIONS[currentStage] ?? [];
  if (!allowedNext.includes(nextStage)) {
    throw new ServiceError(409, `Cannot advance delivery from ${currentStage} to ${nextStage}.`);
  }

  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(String(delivery.order_id)) as Record<string, unknown> | undefined;
  if (!order) throw new ServiceError(404, 'Linked order not found.');

  const now = new Date().toISOString();
  const timeline = safeJsonParse<Array<{ status: string; timestamp: string; note?: string }>>(delivery.timeline_json, []);

  if (nextStage === 'DELIVERED') {
    const otpLockKey = `deliv_otp:${String(rider.id)}:${deliveryId}`;
    const otpLock = checkAuthLockout(otpLockKey);
    if (otpLock.locked) {
      throw new ServiceError(
        429,
        `Too many incorrect Delivery OTP attempts. Wait ${otpLock.retryAfterSec}s before trying again.`
      );
    }

    const cleanOtp = sanitizeText(otpCode ?? '', 10);
    if (!/^\d{4}$/.test(cleanOtp)) {
      throw new ServiceError(400, 'Please enter the 4-digit customer Delivery OTP to confirm drop-off.');
    }
    const candidateHash = hashDeliveryOtp(cleanOtp, deliveryId);
    if (!timingSafeEqualStrings(candidateHash, String(delivery.delivery_otp_hash))) {
      const fail = recordFailedAuthAttempt(otpLockKey);
      writeRiderAudit(db, {
        actorId: user.id,
        actorRole: user.role,
        action: fail.justLocked ? 'DELIVERY_OTP_LOCKED' : 'INVALID_DELIVERY_OTP_ATTEMPT',
        targetType: 'rider_delivery',
        targetId: deliveryId,
        details: { orderNumber: delivery.order_number, failures: fail.failures },
        suspicious: true,
      });
      if (fail.justLocked) {
        const waitSec = Math.max(1, Math.ceil((fail.lockedUntil - Date.now()) / 1000));
        throw new ServiceError(
          429,
          `Too many incorrect Delivery OTP attempts. Locked for ${waitSec}s — please verify the code directly with the customer.`
        );
      }
      throw new ServiceError(400, 'Incorrect Delivery OTP. Ask the customer for their 4-digit BellisTrips delivery code.');
    }
    clearFailedAuthAttempts(otpLockKey);
  }

  const stageLabelMap: Record<string, string> = {
    ARRIVED_PICKUP: `Rider arrived at pickup (${delivery.pickup_location})`,
    PICKED_UP: 'Order collected by rider',
    ON_THE_WAY: `On the way to ${delivery.delivery_destination}`,
    DELIVERED: 'Delivered & confirmed via customer OTP',
  };
  timeline.push({ status: nextStage, timestamp: now, note: stageLabelMap[nextStage] });

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      UPDATE rider_deliveries SET
        assignment_status = ?,
        arrived_pickup_at = CASE WHEN ? = 'ARRIVED_PICKUP' THEN ? ELSE arrived_pickup_at END,
        picked_up_at = CASE WHEN ? = 'PICKED_UP' THEN ? ELSE picked_up_at END,
        on_the_way_at = CASE WHEN ? = 'ON_THE_WAY' THEN ? ELSE on_the_way_at END,
        delivered_at = CASE WHEN ? = 'DELIVERED' THEN ? ELSE delivered_at END,
        proof_note = CASE WHEN ? != '' THEN ? ELSE proof_note END,
        timeline_json = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      nextStage,
      nextStage,
      now,
      nextStage,
      now,
      nextStage,
      now,
      nextStage,
      now,
      sanitizeText(proofNote ?? '', 240),
      sanitizeText(proofNote ?? '', 240),
      JSON.stringify(timeline),
      now,
      deliveryId
    );

    const orderHistory = safeJsonParse<Array<{ status: string; timestamp: string; note?: string }>>(
      order.status_history_json,
      []
    );

    if (nextStage === 'ON_THE_WAY') {
      orderHistory.push({
        status: 'OUT_FOR_DELIVERY',
        timestamp: now,
        note: `Rider ${rider.preferred_name} is on the way to ${delivery.delivery_destination}`,
      });
      db.prepare(`UPDATE orders SET status = 'OUT_FOR_DELIVERY', status_history_json = ?, updated_at = ? WHERE id = ?`).run(
        JSON.stringify(orderHistory),
        now,
        String(order.id)
      );
    } else if (nextStage === 'DELIVERED') {
      orderHistory.push({
        status: 'DELIVERED',
        timestamp: now,
        note: `Confirmed via Delivery OTP by rider ${rider.preferred_name}`,
      });
      // Riders never mark arbitrary M-Pesa payments verified; only settle COD_DUE on confirmed drop-off
      const nextPay = String(order.payment_status) === 'COD_DUE' ? 'PAID' : String(order.payment_status);
      db.prepare(`
        UPDATE orders
        SET status = 'DELIVERED', payment_status = ?, delivery_otp_plain = NULL, status_history_json = ?, updated_at = ?
        WHERE id = ?
      `).run(nextPay, JSON.stringify(orderHistory), now, String(order.id));

      // Punctuality tracking (within 45 mins of assignment)
      const offeredMs = new Date(String(delivery.offered_at)).getTime();
      const isOnTime = !Number.isNaN(offeredMs) && Date.now() - offeredMs <= 45 * 60 * 1000;
      const otherActiveDelivery = db
        .prepare(
          `SELECT id FROM rider_deliveries
           WHERE rider_id = ? AND id != ?
             AND assignment_status IN ('ACCEPTED', 'ARRIVED_PICKUP', 'PICKED_UP', 'ON_THE_WAY')
           LIMIT 1`
        )
        .get(String(rider.id), deliveryId);
      const newMode = !Boolean(rider.is_online)
        ? 'OFFLINE'
        : otherActiveDelivery
          ? 'ON_DELIVERY'
          : 'AVAILABLE';

      db.prepare(`
        UPDATE rider_profiles
        SET completed_deliveries = completed_deliveries + 1,
            on_time_deliveries = on_time_deliveries + ?,
            total_timed_deliveries = total_timed_deliveries + 1,
            availability_mode = ?,
            updated_at = ?
        WHERE id = ?
      `).run(isOnTime ? 1 : 0, newMode, now, String(rider.id));

      // Create auditable rider earning ledger entry (PENDING approval -> APPROVED -> PAID)
      const earningAmt = Number(delivery.rider_earning_amount);
      const earnRef = `EARN-${String(delivery.order_number).replace(/[^A-Z0-9]/gi, '')}`;
      const earnRes = db.prepare(`
        INSERT OR IGNORE INTO rider_earnings_transactions (
          id, reference_code, rider_id, delivery_id, order_id, transaction_type,
          amount_ksh, status, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, 'DELIVERY_EARN', ?, 'PENDING', ?, ?)
      `).run(
        generateId('retx'),
        earnRef,
        String(rider.id),
        deliveryId,
        String(order.id),
        earningAmt,
        `Delivery payout for ${delivery.order_number} (${delivery.pickup_location} → ${delivery.delivery_destination})`,
        now
      );

      if (earnRes.changes > 0) {
        db.prepare(`
          INSERT INTO rider_earnings (rider_id, pending_ksh, approved_ksh, paid_ksh, lifetime_ksh, updated_at)
          VALUES (?, ?, 0, 0, ?, ?)
          ON CONFLICT(rider_id) DO UPDATE SET
            pending_ksh = pending_ksh + excluded.pending_ksh,
            lifetime_ksh = lifetime_ksh + excluded.lifetime_ksh,
            updated_at = excluded.updated_at
        `).run(String(rider.id), earningAmt, earningAmt, now);
      }
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  writeRiderAudit(db, {
    actorId: user.id,
    actorRole: user.role,
    action: `RIDER_DELIVERY_${nextStage}`,
    targetType: 'rider_delivery',
    targetId: deliveryId,
    details: { orderId: order.id, orderNumber: delivery.order_number },
  });

  if (nextStage === 'ON_THE_WAY') {
    createNotification(db, {
      userId: String(order.user_id),
      category: 'ORDER',
      title: 'Your rider is on the way!',
      message: `${rider.preferred_name} is heading to ${delivery.delivery_destination} with ${delivery.order_number}.`,
      linkTab: 'orders',
      linkRefId: String(order.id),
    });
  } else if (nextStage === 'DELIVERED') {
    issuePendingOrderReward(db, String(order.id));
    createNotification(db, {
      userId: String(order.user_id),
      category: 'ORDER',
      title: 'Delivery confirmed!',
      message: `Order ${delivery.order_number} was delivered cleanly. You can now rate your rider in Orders.`,
      linkTab: 'orders',
      linkRefId: String(order.id),
    });
    sendRiderNotification(db, {
      recipientUserId: user.id,
      recipientRole: 'RIDER',
      category: 'RIDER_EARNING',
      title: `Delivery confirmed · +KSh ${delivery.rider_earning_amount}`,
      message: `${delivery.order_number} completed. KSh ${delivery.rider_earning_amount} added to your pending earnings ledger.`,
      linkTab: 'rider_dashboard',
      linkRefId: deliveryId,
    });
  }

  emitRealtimeEvent('admins', 'order:updated', {
    orderId: order.id,
    orderNumber: delivery.order_number,
    status: nextStage === 'ON_THE_WAY' ? 'OUT_FOR_DELIVERY' : nextStage === 'DELIVERED' ? 'DELIVERED' : order.status,
  });
  emitRealtimeEvent({ userId: String(order.user_id) }, 'order:updated', {
    orderId: order.id,
    orderNumber: delivery.order_number,
    status: nextStage === 'ON_THE_WAY' ? 'OUT_FOR_DELIVERY' : nextStage === 'DELIVERED' ? 'DELIVERED' : order.status,
  });
  emitRealtimeEvent('admins', 'rider:updated', {
    deliveryId,
    riderId: rider.id,
    stage: nextStage,
  });
  emitRealtimeEvent({ userId: user.id }, 'rider:updated', {
    deliveryId,
    stage: nextStage,
  });

  return db.prepare(`SELECT * FROM rider_deliveries WHERE id = ?`).get(deliveryId);
}

export function adminManageRiderStatus(
  db: DatabaseSync,
  adminUser: AuthUser,
  riderId: string,
  payload: {
    action: 'WARNING' | 'PERFORMANCE_REVIEW' | 'SUSPEND' | 'REACTIVATE' | 'DEACTIVATE' | 'INCIDENT' | 'DOCUMENT_REMINDER';
    title?: string;
    documentedReason: string;
    severity?: 'LOW' | 'MEDIUM' | 'HIGH';
    suspendedUntil?: string | null;
  }
) {
  if (!isAuthorizedAdminEmail(adminUser.email) || !hasPermission(adminUser.role, 'manage_riders')) {
    throw new ServiceError(403, 'Unauthorized.');
  }

  const rider = db.prepare(`SELECT * FROM rider_profiles WHERE id = ?`).get(riderId) as Record<string, unknown> | undefined;
  if (!rider) throw new ServiceError(404, 'Rider not found.');

  const reason = sanitizeText(payload.documentedReason, 500);
  if (reason.length < 5) {
    throw new ServiceError(400, 'A documented reason (at least 5 characters) is mandatory for rider performance or status actions.');
  }

  const now = new Date().toISOString();
  const categoryMap: Record<string, RiderIncidentCategory> = {
    WARNING: 'WARNING',
    PERFORMANCE_REVIEW: 'PERFORMANCE_REVIEW',
    SUSPEND: 'SUSPENSION',
    REACTIVATE: 'REACTIVATION',
    DEACTIVATE: 'DEACTIVATION',
    INCIDENT: 'INCIDENT',
    DOCUMENT_REMINDER: 'PERFORMANCE_REVIEW',
  };
  const category = categoryMap[payload.action];
  const title =
    sanitizeText(payload.title ?? '', 120) ||
    `${category.replace(/_/g, ' ')}: ${rider.preferred_name}`;

  const incId = generateId('rinc');

  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      INSERT INTO rider_incidents (
        id, rider_id, delivery_id, reported_by, category, severity, title, description,
        documented_reason, status, created_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
    `).run(
      incId,
      riderId,
      adminUser.id,
      category,
      payload.severity ?? 'MEDIUM',
      title,
      reason,
      reason,
      now
    );

    if (payload.action === 'WARNING') {
      db.prepare(`UPDATE rider_profiles SET warnings_count = warnings_count + 1, updated_at = ? WHERE id = ?`).run(
        now,
        riderId
      );
    } else if (payload.action === 'SUSPEND') {
      db.prepare(`
        UPDATE rider_profiles
        SET account_status = 'SUSPENDED', is_online = 0, availability_mode = 'OFFLINE',
            suspension_reason = ?, suspended_until = ?, updated_at = ?
        WHERE id = ?
      `).run(reason, sanitizeText(payload.suspendedUntil ?? '', 40) || null, now, riderId);
    } else if (payload.action === 'DEACTIVATE') {
      db.prepare(`
        UPDATE rider_profiles
        SET account_status = 'DEACTIVATED', is_online = 0, availability_mode = 'OFFLINE',
            suspension_reason = ?, updated_at = ?
        WHERE id = ?
      `).run(reason, now, riderId);
    } else if (payload.action === 'REACTIVATE') {
      db.prepare(`
        UPDATE rider_profiles
        SET account_status = 'ACTIVE', suspension_reason = '', suspended_until = NULL, updated_at = ?
        WHERE id = ?
      `).run(now, riderId);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  writeRiderAudit(db, {
    actorId: adminUser.id,
    actorRole: adminUser.role,
    action: `RIDER_${payload.action}`,
    targetType: 'rider_profile',
    targetId: riderId,
    details: { incidentId: incId, reason },
  });

  sendRiderNotification(db, {
    recipientUserId: String(rider.user_id),
    recipientRole: 'RIDER',
    category: 'RIDER_ACCOUNT',
    title:
      payload.action === 'SUSPEND'
        ? 'Rider account temporarily suspended'
        : payload.action === 'DEACTIVATE'
          ? 'Rider account deactivated'
          : payload.action === 'REACTIVATE'
            ? 'Rider account reactivated!'
            : title,
    message: reason,
    linkTab: 'rider_dashboard',
    linkRefId: incId,
    recipientPhone: String(rider.phone),
  });

  return { ok: true, incidentId: incId };
}

export function riderAppealIncident(db: DatabaseSync, user: AuthUser, incidentId: string, appealText: string) {
  const rider = getRiderProfileByUserId(db, user.id);
  if (!rider) throw new ServiceError(403, 'Rider profile required.');
  const inc = db.prepare(`SELECT * FROM rider_incidents WHERE id = ?`).get(incidentId) as Record<string, unknown> | undefined;
  if (!inc) throw new ServiceError(404, 'Record not found.');
  if (String(inc.rider_id) !== String(rider.id)) throw new ServiceError(403, 'Unauthorized.');

  const clean = sanitizeText(appealText, 600);
  if (clean.length < 5) throw new ServiceError(400, 'Please explain your appeal or response (at least 5 characters).');

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE rider_incidents SET status = 'APPEALED', rider_appeal_text = ?, appealed_at = ? WHERE id = ?
  `).run(clean, now, incidentId);

  sendRiderNotification(db, {
    recipientUserId: null,
    recipientRole: 'ADMIN',
    category: 'RIDER_APPEAL',
    title: `Rider appeal from ${rider.preferred_name}`,
    message: `${inc.title}: ${clean}`,
    linkTab: 'admin',
    linkRefId: incidentId,
  });

  return { ok: true };
}

export function adminReviewRiderEarning(
  db: DatabaseSync,
  adminUser: AuthUser,
  txId: string,
  action: 'APPROVE' | 'MARK_PAID',
  paymentMethod?: string,
  paymentReference?: string
) {
  if (!isAuthorizedAdminEmail(adminUser.email) || !hasPermission(adminUser.role, 'manage_riders')) {
    throw new ServiceError(403, 'Unauthorized.');
  }

  const tx = db
    .prepare(`SELECT * FROM rider_earnings_transactions WHERE id = ?`)
    .get(txId) as Record<string, unknown> | undefined;
  if (!tx) throw new ServiceError(404, 'Earning ledger transaction not found.');

  const riderId = String(tx.rider_id);
  const amount = Number(tx.amount_ksh);
  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE;');
  try {
    if (action === 'APPROVE') {
      if (String(tx.status) !== 'PENDING') {
        throw new ServiceError(409, 'Only PENDING rider earnings can be approved.');
      }
      db.prepare(`
        UPDATE rider_earnings_transactions SET status = 'APPROVED', approved_by = ?, approved_at = ? WHERE id = ?
      `).run(adminUser.id, now, txId);
      db.prepare(`
        UPDATE rider_earnings
        SET pending_ksh = MAX(0, pending_ksh - ?), approved_ksh = approved_ksh + ?, updated_at = ?
        WHERE rider_id = ?
      `).run(amount, amount, now, riderId);
    } else {
      const currentStatus = String(tx.status);
      if (currentStatus !== 'APPROVED' && currentStatus !== 'PENDING') {
        throw new ServiceError(409, 'Transaction is already paid or reversed.');
      }
      const payRef = sanitizeText(paymentReference ?? '', 80);
      if (payRef.length < 3) {
        throw new ServiceError(400, 'Please enter the M-Pesa or bank payment reference.');
      }
      const method = sanitizeText(paymentMethod ?? 'MPESA', 30) || 'MPESA';
      db.prepare(`
        UPDATE rider_earnings_transactions
        SET status = 'PAID', payment_method = ?, payment_reference = ?,
            approved_by = COALESCE(approved_by, ?), approved_at = COALESCE(approved_at, ?), paid_at = ?
        WHERE id = ?
      `).run(method, payRef, adminUser.id, now, now, txId);

      if (currentStatus === 'PENDING') {
        db.prepare(`
          UPDATE rider_earnings
          SET pending_ksh = MAX(0, pending_ksh - ?), paid_ksh = paid_ksh + ?, updated_at = ?
          WHERE rider_id = ?
        `).run(amount, amount, now, riderId);
      } else {
        db.prepare(`
          UPDATE rider_earnings
          SET approved_ksh = MAX(0, approved_ksh - ?), paid_ksh = paid_ksh + ?, updated_at = ?
          WHERE rider_id = ?
        `).run(amount, amount, now, riderId);
      }
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const rider = db.prepare(`SELECT user_id, phone FROM rider_profiles WHERE id = ?`).get(riderId) as
    | { user_id: string; phone: string }
    | undefined;

  if (rider) {
    sendRiderNotification(db, {
      recipientUserId: rider.user_id,
      recipientRole: 'RIDER',
      category: 'RIDER_EARNING',
      title: action === 'MARK_PAID' ? `Payout sent: KSh ${amount}` : `Earnings approved: KSh ${amount}`,
      message:
        action === 'MARK_PAID'
          ? `Reference ${paymentReference} settled via ${paymentMethod || 'MPESA'}.`
          : `Ledger entry ${tx.reference_code} verified and approved for payout.`,
      linkTab: 'rider_dashboard',
      linkRefId: txId,
      recipientPhone: rider.phone,
    });
  }

  writeRiderAudit(db, {
    actorId: adminUser.id,
    actorRole: adminUser.role,
    action: `RIDER_EARNING_${action}`,
    targetType: 'rider_earnings_transaction',
    targetId: txId,
    details: { riderId, amount, paymentReference: paymentReference ?? null },
  });

  return { ok: true };
}

export function submitCustomerRiderReview(
  db: DatabaseSync,
  customer: AuthUser,
  orderId: string,
  payload: { rating: number; punctualityRating?: number; comment?: string }
) {
  const delivery = db
    .prepare(
      `SELECT d.id, d.rider_id, d.assignment_status, o.user_id, o.order_number
       FROM rider_deliveries d
       JOIN orders o ON o.id = d.order_id
       WHERE d.order_id = ?`
    )
    .get(orderId) as
    | { id: string; rider_id: string; assignment_status: string; user_id: string; order_number: string }
    | undefined;

  if (!delivery) throw new ServiceError(404, 'No rider delivery record found for this order.');
  if (delivery.user_id !== customer.id) throw new ServiceError(403, 'You can only rate deliveries for your own orders.');
  if (delivery.assignment_status !== 'DELIVERED') {
    throw new ServiceError(409, 'You can rate your rider once the delivery is completed.');
  }

  const rating = Math.min(5, Math.max(1, Math.round(Number(payload.rating))));
  const punctuality = Math.min(5, Math.max(1, Math.round(Number(payload.punctualityRating ?? rating))));
  const comment = sanitizeText(payload.comment ?? '', 260);

  const existing = db.prepare(`SELECT id FROM rider_reviews WHERE delivery_id = ?`).get(delivery.id);
  if (existing) throw new ServiceError(409, 'You have already rated the rider for this delivery.');

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE;');
  try {
    db.prepare(`
      INSERT INTO rider_reviews (id, rider_id, delivery_id, order_id, customer_id, customer_name, rating, punctuality_rating, comment, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(generateId('rrev'), delivery.rider_id, delivery.id, orderId, customer.id, customer.name, rating, punctuality, comment, now);

    const agg = db
      .prepare(`SELECT AVG(rating) AS avg_r, COUNT(*) AS cnt FROM rider_reviews WHERE rider_id = ?`)
      .get(delivery.rider_id) as { avg_r: number; cnt: number };

    db.prepare(`UPDATE rider_profiles SET rating_avg = ?, rating_count = ?, updated_at = ? WHERE id = ?`).run(
      Number(Number(agg.avg_r || 5).toFixed(2)),
      Number(agg.cnt || 0),
      now,
      delivery.rider_id
    );
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return { ok: true };
}

export interface TopRiderLeaderboardItem {
  id: string;
  rider_code: string;
  preferred_name: string;
  campus_zone: string;
  transport_mode: string;
  weekly_deliveries: number;
  completed_deliveries: number;
  rating_avg: number;
  rating_count: number;
  punctuality_rate: number;
  is_online: boolean;
}

export function getTopRidersLeaderboard(db: DatabaseSync, limit = 8): TopRiderLeaderboardItem[] {
  const weekAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const safeLimit = Math.min(25, Math.max(1, Math.round(limit)));

  const rows = db
    .prepare(
      `SELECT
        rp.id,
        rp.rider_code,
        rp.preferred_name,
        rp.campus_zone,
        rp.transport_mode,
        rp.completed_deliveries,
        rp.rating_avg,
        rp.rating_count,
        rp.on_time_deliveries,
        rp.total_timed_deliveries,
        rp.is_online,
        COUNT(d.id) AS weekly_deliveries
      FROM rider_profiles rp
      LEFT JOIN rider_deliveries d
        ON d.rider_id = rp.id
       AND d.assignment_status = 'DELIVERED'
       AND d.delivered_at >= ?
      WHERE rp.account_status = 'ACTIVE'
      GROUP BY rp.id
      ORDER BY weekly_deliveries DESC, rp.rating_avg DESC, rp.rating_count DESC, rp.completed_deliveries DESC
      LIMIT ?`
    )
    .all(weekAgoIso, safeLimit) as Array<Record<string, unknown>>;

  return rows.map((r) => {
    const timed = Number(r.total_timed_deliveries || 0);
    const onTime = Number(r.on_time_deliveries || 0);
    return {
      id: String(r.id),
      rider_code: String(r.rider_code),
      preferred_name: String(r.preferred_name),
      campus_zone: String(r.campus_zone || 'Egerton Campus'),
      transport_mode: String(r.transport_mode || 'Campus Runner'),
      weekly_deliveries: Number(r.weekly_deliveries || 0),
      completed_deliveries: Number(r.completed_deliveries || 0),
      rating_avg: Number(Number(r.rating_avg || 5).toFixed(2)),
      rating_count: Number(r.rating_count || 0),
      punctuality_rate: timed > 0 ? Math.round((onTime / timed) * 100) : 100,
      is_online: Boolean(r.is_online),
    };
  });
}

export function getAdminRiderOverviewData(db: DatabaseSync) {
  expireTimedOutDeliveryOffers(db);
  const settings = getRiderSettings(db);

  const appsRaw = db
    .prepare(`SELECT * FROM rider_applications ORDER BY updated_at DESC LIMIT 200`)
    .all() as Array<Record<string, unknown>>;
  const applications = appsRaw.map((row) => formatApplicationRow(db, row));

  const notes = db
    .prepare(`SELECT * FROM rider_admin_notes ORDER BY created_at DESC LIMIT 200`)
    .all() as Array<Record<string, unknown>>;

  const ridersRaw = db
    .prepare(
      `SELECT r.*,
        COALESCE(
          NULLIF(r.profile_photo_url, ''),
          (SELECT '/api/riders/documents/' || rd.id FROM rider_documents rd WHERE rd.user_id = r.user_id AND rd.doc_type = 'PROFILE_PHOTO' ORDER BY rd.uploaded_at DESC LIMIT 1),
          ''
        ) AS profile_photo_url,
        COALESCE(e.pending_ksh, 0) AS pending_ksh,
        COALESCE(e.approved_ksh, 0) AS approved_ksh,
        COALESCE(e.paid_ksh, 0) AS paid_ksh,
        COALESCE(e.lifetime_ksh, 0) AS lifetime_ksh,
        (SELECT COUNT(*) FROM rider_deliveries d WHERE d.rider_id = r.id AND d.assignment_status IN ('OFFERED','ACCEPTED','ARRIVED_PICKUP','PICKED_UP','ON_THE_WAY')) AS active_deliveries_count
       FROM rider_profiles r
       LEFT JOIN rider_earnings e ON e.rider_id = r.id
       ORDER BY r.is_online DESC, r.completed_deliveries DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const incidents = db
    .prepare(
      `SELECT i.*, r.preferred_name AS rider_name, r.rider_code
       FROM rider_incidents i
       JOIN rider_profiles r ON r.id = i.rider_id
       ORDER BY i.created_at DESC
       LIMIT 80`
    )
    .all();

  const earningsTransactions = db
    .prepare(
      `SELECT t.*, r.preferred_name AS rider_name, r.rider_code, d.order_number
       FROM rider_earnings_transactions t
       JOIN rider_profiles r ON r.id = t.rider_id
       LEFT JOIN rider_deliveries d ON d.id = t.delivery_id
       ORDER BY t.created_at DESC
       LIMIT 100`
    )
    .all();

  const recentDeliveries = db
    .prepare(
      `SELECT d.*, r.preferred_name AS rider_name, r.rider_code
       FROM rider_deliveries d
       JOIN rider_profiles r ON r.id = d.rider_id
       ORDER BY d.created_at DESC
       LIMIT 80`
    )
    .all() as Array<Record<string, unknown>>;

  // SLA Alert: Flag applications pending > 48 hours
  const slaCutoffIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
  const overdueApplications = applications.filter(
    (a) => ['SUBMITTED', 'UNDER_REVIEW'].includes(a.status) && (a.submitted_at || a.created_at) < slaCutoffIso
  );

  // Real Recruitment Analytics computed strictly from DB records
  const weekCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const nonDraftApps = applications.filter((a) => a.status !== 'DRAFT');
  const approvedCount = nonDraftApps.filter((a) => a.status === 'APPROVED').length;
  const rejectedCount = nonDraftApps.filter((a) => a.status === 'REJECTED').length;
  const decidedCount = approvedCount + rejectedCount;

  const groupBy = (items: string[]) => {
    const map = new Map<string, number>();
    for (const item of items) {
      const k = item.trim() || 'Unspecified';
      map.set(k, (map.get(k) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);
  };

  const analytics = {
    totalApplications: nonDraftApps.length,
    draftCount: applications.filter((a) => a.status === 'DRAFT').length,
    applicationsThisWeek: nonDraftApps.filter((a) => (a.submitted_at || a.created_at) >= weekCutoff).length,
    approvedCount,
    rejectedCount,
    approvalRate: decidedCount > 0 ? Math.round((approvedCount / decidedCount) * 100) : 0,
    rejectionRate: decidedCount > 0 ? Math.round((rejectedCount / decidedCount) * 100) : 0,
    conversionRate: nonDraftApps.length > 0 ? Math.round((approvedCount / nonDraftApps.length) * 100) : 0,
    byInstitution: groupBy(nonDraftApps.map((a) => a.institution_name || a.student_status)),
    byCampus: groupBy(nonDraftApps.map((a) => a.campus_branch || a.town_locality)),
    byZone: groupBy(nonDraftApps.map((a) => a.preferred_zone)),
    byTransport: groupBy(nonDraftApps.flatMap((a) => (a.transport_modes.length ? a.transport_modes : ['Walking']))),
  };

  const riderAuditLogs = db
    .prepare(`SELECT * FROM rider_audit_logs ORDER BY created_at DESC LIMIT 80`)
    .all() as Array<Record<string, unknown>>;

  return {
    settings,
    applications,
    adminNotes: notes,
    overdueCount: overdueApplications.length,
    riders: ridersRaw.map((r) => ({ ...r, is_online: Boolean(r.is_online) })),
    topRiders: getTopRidersLeaderboard(db, 10),
    incidents,
    earningsTransactions,
    recentDeliveries,
    analytics,
    auditLogs: riderAuditLogs.map((l) => ({
      ...l,
      suspicious_flag: Boolean(l.suspicious_flag),
      details: safeJsonParse<Record<string, unknown>>(l.details_json, {}),
    })),
  };
}

export function adminGetApplicationIdentity(
  db: DatabaseSync,
  adminUser: AuthUser,
  appId: string
): {
  applicationId: string;
  referenceCode: string;
  idDocumentType: string;
  idNumberPlaintext: string;
  nationality: string;
  dateOfBirth: string;
} {
  if (!isAuthorizedAdminEmail(adminUser.email) || !hasPermission(adminUser.role, 'manage_riders')) {
    writeRiderAudit(db, {
      actorId: adminUser.id,
      actorRole: adminUser.role,
      action: 'UNAUTHORIZED_NATIONAL_ID_ACCESS',
      targetType: 'rider_application',
      targetId: appId,
      details: {},
      suspicious: true,
    });
    throw new ServiceError(403, 'Access to rider identification numbers is strictly restricted to the authorized administrator.');
  }

  const row = db
    .prepare(
      `SELECT id, reference_code, id_document_type, id_number_encrypted, nationality, date_of_birth, is_under_18
       FROM rider_applications WHERE id = ?`
    )
    .get(appId) as
    | {
        id: string;
        reference_code: string;
        id_document_type: string;
        id_number_encrypted: string;
        nationality: string;
        date_of_birth: string;
        is_under_18: number;
      }
    | undefined;

  if (!row) throw new ServiceError(404, 'Rider application not found.');

  writeRiderAudit(db, {
    actorId: adminUser.id,
    actorRole: adminUser.role,
    action: 'ADMIN_ACCESSED_NATIONAL_ID',
    targetType: 'rider_application',
    targetId: appId,
    details: { referenceCode: row.reference_code },
  });

  return {
    applicationId: row.id,
    referenceCode: row.reference_code,
    idDocumentType: row.id_document_type || 'NATIONAL_ID',
    idNumberPlaintext: row.is_under_18 ? 'Restricted (Under 18)' : decryptSensitiveValue(row.id_number_encrypted) || 'Not provided',
    nationality: row.nationality || '',
    dateOfBirth: row.date_of_birth || '',
  };
}

export function adminResolveRiderIncident(
  db: DatabaseSync,
  adminUser: AuthUser,
  incidentId: string,
  status: 'RESOLVED' | 'DISMISSED',
  resolutionNotes: string
) {
  if (!isAuthorizedAdminEmail(adminUser.email) || !hasPermission(adminUser.role, 'manage_riders')) {
    throw new ServiceError(403, 'Unauthorized.');
  }

  const inc = db.prepare(`SELECT * FROM rider_incidents WHERE id = ?`).get(incidentId) as Record<string, unknown> | undefined;
  if (!inc) throw new ServiceError(404, 'Incident record not found.');

  const cleanNotes = sanitizeText(resolutionNotes, 500);
  if (cleanNotes.length < 4) {
    throw new ServiceError(400, 'Please provide resolution notes (at least 4 characters).');
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE rider_incidents
    SET status = ?, resolution_notes = ?, resolved_by = ?, resolved_at = ?
    WHERE id = ?
  `).run(status, cleanNotes, adminUser.id, now, incidentId);

  const rider = db.prepare(`SELECT user_id, phone FROM rider_profiles WHERE id = ?`).get(String(inc.rider_id)) as
    | { user_id: string; phone: string }
    | undefined;

  writeRiderAudit(db, {
    actorId: adminUser.id,
    actorRole: adminUser.role,
    action: `RIDER_INCIDENT_${status}`,
    targetType: 'rider_incident',
    targetId: incidentId,
    details: { riderId: inc.rider_id, resolutionNotes: cleanNotes },
  });

  if (rider) {
    sendRiderNotification(db, {
      recipientUserId: rider.user_id,
      recipientRole: 'RIDER',
      category: 'RIDER_ACCOUNT',
      title: `Appeal / notice ${status.toLowerCase()}: ${inc.title}`,
      message: cleanNotes,
      linkTab: 'rider_dashboard',
      linkRefId: incidentId,
      recipientPhone: rider.phone,
    });
  }

  return { ok: true };
}

export function markRiderNotificationsRead(db: DatabaseSync, user: AuthUser): void {
  db.prepare(`UPDATE rider_notifications SET is_read = 1 WHERE recipient_user_id = ?`).run(user.id);
}

export function updateRiderAvailabilitySettings(
  db: DatabaseSync,
  user: AuthUser,
  payload: {
    preferredZone?: string;
    transportMode?: string;
    availability?: RiderApplicationPayload['availability'];
  }
) {
  const rider = getRiderProfileByUserId(db, user.id);
  if (!rider) throw new ServiceError(403, 'Approved rider profile required.');
  if (String(rider.account_status) !== 'ACTIVE') {
    throw new ServiceError(403, 'Suspended or deactivated riders cannot change availability settings.');
  }

  const now = new Date().toISOString();
  const nextZone = sanitizeText(payload.preferredZone ?? rider.campus_zone, 80) || String(rider.campus_zone);
  const nextTransport = sanitizeText(payload.transportMode ?? rider.transport_mode, 60) || String(rider.transport_mode);

  // Only preferred campus zone, transport mode, and weekly slots are editable post-approval.
  // Verified identity (full_name, national ID, verification_status) stays strictly locked!
  db.prepare(`
    UPDATE rider_profiles
    SET campus_zone = ?, transport_mode = ?, updated_at = ?
    WHERE id = ?
  `).run(nextZone, nextTransport, now, String(rider.id));

  if (Array.isArray(payload.availability)) {
    upsertAvailabilityRows(db, String(rider.application_id), String(rider.id), payload.availability);
  }

  writeRiderAudit(db, {
    actorId: user.id,
    actorRole: user.role,
    action: 'RIDER_AVAILABILITY_UPDATED',
    targetType: 'rider_profile',
    targetId: String(rider.id),
    details: { preferredZone: nextZone, transportMode: nextTransport },
  });

  return getRiderDashboardData(db, user);
}

export function adminVerifyRiderDocument(
  db: DatabaseSync,
  adminUser: AuthUser,
  docId: string,
  status: 'VERIFIED' | 'REJECTED',
  reason?: string
) {
  if (!isAuthorizedAdminEmail(adminUser.email) || !hasPermission(adminUser.role, 'manage_riders')) {
    throw new ServiceError(403, 'Unauthorized: administrator rider document verification required.');
  }

  const doc = db
    .prepare(`SELECT id, application_id, user_id, doc_type, file_name FROM rider_documents WHERE id = ?`)
    .get(docId) as
    | { id: string; application_id: string; user_id: string; doc_type: string; file_name: string }
    | undefined;

  if (!doc) {
    throw new ServiceError(404, 'Uploaded rider document not found.');
  }

  const nextStatus = status === 'REJECTED' ? 'REJECTED' : 'VERIFIED';
  const cleanReason = sanitizeText(reason ?? '', 260);
  db.prepare(`UPDATE rider_documents SET verification_status = ? WHERE id = ?`).run(nextStatus, docId);

  writeRiderAudit(db, {
    actorId: adminUser.id,
    actorRole: adminUser.role,
    action: `RIDER_DOCUMENT_${nextStatus}`,
    targetType: 'rider_document',
    targetId: docId,
    details: { docType: doc.doc_type, applicationId: doc.application_id, reason: cleanReason },
  });

  const label = doc.doc_type.replace(/_/g, ' ');
  sendRiderNotification(db, {
    recipientUserId: doc.user_id,
    recipientRole: 'APPLICANT',
    category: 'RIDER_APPLICATION',
    title:
      nextStatus === 'VERIFIED'
        ? `Document verified: ${label}`
        : `Document re-upload needed: ${label}`,
    message:
      nextStatus === 'VERIFIED'
        ? `Your ${label} (${doc.file_name}) passed administrator verification.`
        : `Your ${label} was flagged for re-upload${cleanReason ? `: ${cleanReason}` : '. Please upload a clearer scan or photo.'}`,
    linkTab: 'riders',
    linkRefId: doc.application_id,
  });

  return { ok: true, id: docId, verification_status: nextStatus };
}


