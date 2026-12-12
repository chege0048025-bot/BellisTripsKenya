import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bike,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Footprints,
  GraduationCap,
  Lock,
  MapPin,
  MessageSquare,
  Save,
  ShieldAlert,
  ShieldCheck,
  Upload,
  User,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { EGERTON_HOSTELS } from '../types/bellis';
import type {
  AuthUser,
  RiderApplication,
  RiderAvailabilitySlot,
  RiderDocumentType,
  RiderSettings,
} from '../types/bellis';
import { AuthorizedDocPreview } from './AuthorizedDocPreview';
import { VerifiedPaymentAlert } from './VerifiedPaymentAlert';

interface RiderApplicationFormProps {
  user: AuthUser;
  campusZones: string[];
  settings: RiderSettings;
  existingApplication: RiderApplication | null;
  resubmitMode?: boolean;
  onSaved: (app: RiderApplication) => void;
  onSubmitted: (app: RiderApplication) => void;
  onOpenTracker: () => void;
}

const STEPS = [
  { num: 1, label: 'Personal', icon: User },
  { num: 2, label: 'Education', icon: GraduationCap },
  { num: 3, label: 'Zones', icon: MapPin },
  { num: 4, label: 'Transport', icon: Bike },
  { num: 5, label: 'Schedule', icon: Clock },
  { num: 6, label: 'Experience', icon: MessageSquare },
  { num: 7, label: 'Declarations', icon: ShieldCheck },
  { num: 8, label: 'Review', icon: ClipboardCheck },
] as const;

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
const TRANSPORT_OPTIONS = [
  'Walking deliveries',
  'Bicycle deliveries',
  'Motorcycle deliveries (licensed & insured)',
  'Other approved transport',
] as const;
const LANGUAGE_OPTIONS = ['English', 'Kiswahili', 'Kikuyu', 'Kalenjin', 'Luhya', 'Luo', 'Kamba'] as const;

function defaultAvailability(): RiderAvailabilitySlot[] {
  return DAYS.map((day) => ({
    day_of_week: day,
    morning: false,
    afternoon: day !== 'Sunday',
    evening: day !== 'Sunday',
    flexible: true,
  }));
}

function calculateAge(dobStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobStr.trim())) return null;
  const dob = new Date(`${dobStr.trim()}T00:00:00Z`);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1;
  return age;
}

function readFileAsDataUri(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export const RiderApplicationForm: React.FC<RiderApplicationFormProps> = ({
  user,
  campusZones,
  settings,
  existingApplication,
  resubmitMode = false,
  onSaved,
  onSubmitted,
  onOpenTracker,
}) => {
  const canEditExisting =
    existingApplication &&
    (existingApplication.status === 'DRAFT' ||
      (resubmitMode && existingApplication.status === 'INFO_REQUIRED'));

  const initial = canEditExisting ? existingApplication : null;

  const [step, setStep] = useState<number>(initial?.application_step || 1);
  const [appId, setAppId] = useState<string | null>(initial?.id ?? null);
  const [docs, setDocs] = useState(initial?.documents ?? []);
  const [submittedApp, setSubmittedApp] = useState<RiderApplication | null>(null);

  // Step 1
  const [fullLegalName, setFullLegalName] = useState(initial?.full_legal_name || user.name);
  const [preferredName, setPreferredName] = useState(
    initial?.preferred_name || user.name.split(' ')[0] || ''
  );
  const [dateOfBirth, setDateOfBirth] = useState(initial?.date_of_birth || '');
  const [phone, setPhone] = useState(initial?.phone || user.phone);
  const [whatsappNumber, setWhatsappNumber] = useState(initial?.whatsapp_number || user.phone);
  const [nationality, setNationality] = useState(initial?.nationality || 'Kenyan');
  const [idDocumentType, setIdDocumentType] = useState(initial?.id_document_type || 'NATIONAL_ID');
  const [idNumber, setIdNumber] = useState('');
  const [hasStoredId, setHasStoredId] = useState(Boolean(initial?.has_id_number));
  const [storedIdMasked, setStoredIdMasked] = useState(initial?.id_number_masked || '');

  // Step 2
  const [studentStatus, setStudentStatus] = useState(initial?.student_status || 'University');
  const [institutionName, setInstitutionName] = useState(
    initial?.institution_name || 'Egerton University'
  );
  const [campusBranch, setCampusBranch] = useState(initial?.campus_branch || 'Njoro Main Campus');
  const [employmentStatus, setEmploymentStatus] = useState(
    initial?.employment_status || 'Not currently employed'
  );
  const [currentAvailabilitySummary, setCurrentAvailabilitySummary] = useState(
    initial?.current_availability_summary || 'Available between classes and evenings'
  );

  // Step 3
  const [county, setCounty] = useState(initial?.county || 'Nakuru');
  const [townLocality, setTownLocality] = useState(initial?.town_locality || 'Njoro');
  const [preferredZone, setPreferredZone] = useState(
    initial?.preferred_zone || user.campus_location || EGERTON_HOSTELS[0]
  );
  const [nearestLandmark, setNearestLandmark] = useState(initial?.nearest_landmark || '');
  const [operatingAreas, setOperatingAreas] = useState<string[]>(
    initial?.operating_areas?.length ? initial.operating_areas : [user.campus_location || 'Hollywood']
  );

  // Step 4
  const [transportModes, setTransportModes] = useState<string[]>(
    initial?.transport_modes?.length ? initial.transport_modes : ['Walking deliveries']
  );
  const [ownsTransport, setOwnsTransport] = useState(Boolean(initial?.owns_transport));
  const [hasTransportAccess, setHasTransportAccess] = useState(
    initial ? Boolean(initial.has_transport_access) : true
  );
  const [hasDrivingLicence, setHasDrivingLicence] = useState(
    Boolean(initial?.has_driving_licence)
  );
  const [languages, setLanguages] = useState<string[]>(
    initial?.languages?.length ? initial.languages : ['English', 'Kiswahili']
  );

  // Step 5
  const [availability, setAvailability] = useState<RiderAvailabilitySlot[]>(
    initial?.availability?.length ? initial.availability : defaultAvailability()
  );
  const [hoursPerDay, setHoursPerDay] = useState<number>(initial?.hours_per_day || 4);
  const [unavailableDays, setUnavailableDays] = useState<string[]>(initial?.unavailable_days || []);
  const [weekendAvailable, setWeekendAvailable] = useState(
    initial ? Boolean(initial.weekend_available) : true
  );
  const [holidayAvailable, setHolidayAvailable] = useState(
    initial ? Boolean(initial.holiday_available) : true
  );
  const [flexibleAcknowledged, setFlexibleAcknowledged] = useState(
    initial ? Boolean(initial.flexible_acknowledged) : true
  );

  // Step 6
  const [qWhyBellistrips, setQWhyBellistrips] = useState(initial?.q_why_bellistrips || '');
  const [qBalanceSchedule, setQBalanceSchedule] = useState(initial?.q_balance_schedule || '');
  const [qCustomerUnavailable, setQCustomerUnavailable] = useState(
    initial?.q_customer_unavailable || ''
  );
  const [qDelayedOrder, setQDelayedOrder] = useState(initial?.q_delayed_order || '');
  const [qMissingItem, setQMissingItem] = useState(initial?.q_missing_item || '');
  const [qUnhappyCustomer, setQUnhappyCustomer] = useState(initial?.q_unhappy_customer || '');
  const [qGoodService, setQGoodService] = useState(initial?.q_good_service || '');

  // Step 7
  const [declAccurate, setDeclAccurate] = useState(Boolean(initial?.decl_accurate));
  const [declPolicies, setDeclPolicies] = useState(Boolean(initial?.decl_policies));
  const [declConduct, setDeclConduct] = useState(Boolean(initial?.decl_conduct));
  const [declAppComms, setDeclAppComms] = useState(Boolean(initial?.decl_app_comms));
  const [declPrivacy, setDeclPrivacy] = useState(Boolean(initial?.decl_privacy));
  const [declVerification, setDeclVerification] = useState(Boolean(initial?.decl_verification));
  const [resubmissionNote, setResubmissionNote] = useState('');

  const [saving, setSaving] = useState(false);
  const [uploadingType, setUploadingType] = useState<RiderDocumentType | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (canEditExisting && existingApplication) {
      setAppId(existingApplication.id);
      setDocs(existingApplication.documents);
      setHasStoredId(Boolean(existingApplication.has_id_number));
      setStoredIdMasked(existingApplication.id_number_masked);
    }
  }, [canEditExisting, existingApplication]);

  const computedAge = dateOfBirth ? calculateAge(dateOfBirth) : null;
  const isUnder18 = computedAge !== null && computedAge < settings.minAge;
  const usesMotorcycle = transportModes.some((m) => m.toLowerCase().includes('motorcycle'));

  const buildPayload = (targetStep = step) => ({
    step: targetStep,
    fullLegalName,
    preferredName,
    dateOfBirth,
    phone,
    whatsappNumber,
    email: user.email,
    gender: '',
    nationality: isUnder18 ? '' : nationality,
    idDocumentType,
    ...(idNumber.trim().length >= 4 && !isUnder18 ? { idNumber: idNumber.trim() } : {}),
    studentStatus,
    institutionName,
    campusBranch,
    courseProgramme: '',
    yearOfStudy: '',
    expectedGradYear: '',
    employmentStatus,
    currentAvailabilitySummary,
    county,
    townLocality,
    preferredZone,
    nearestLandmark,
    operatingAreas,
    mapPinLat: null,
    mapPinLng: null,
    mapPinLabel: '',
    transportModes,
    ownsTransport,
    hasTransportAccess,
    hasDrivingLicence,
    previousExperience: '',
    priorPlatforms: '',
    languages,
    availability: availability.map((a) => ({
      dayOfWeek: a.day_of_week,
      morning: a.morning,
      afternoon: a.afternoon,
      evening: a.evening,
      flexible: a.flexible,
    })),
    hoursPerDay,
    unavailableDays,
    weekendAvailable,
    holidayAvailable,
    flexibleAcknowledged,
    qWhyBellistrips,
    qBalanceSchedule,
    qCustomerUnavailable,
    qDelayedOrder,
    qMissingItem,
    qUnhappyCustomer,
    qGoodService,
    optionalIntro: '',
    declAccurate,
    declPolicies,
    declConduct,
    declAppComms,
    declPrivacy,
    declVerification,
    declMarketingOptIn: false,
  });

  const handleSaveDraft = async (nextStep?: number): Promise<RiderApplication | null> => {
    setSaving(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const targetStep = nextStep ?? step;
      const res = await apiRequest<{ application: RiderApplication }>(
        '/api/riders/application/draft',
        {
          method: 'PUT',
          body: JSON.stringify(buildPayload(targetStep)),
        }
      );
      setAppId(res.application.id);
      setDocs(res.application.documents);
      setHasStoredId(res.application.has_id_number);
      setStoredIdMasked(res.application.id_number_masked);
      setIdNumber('');
      onSaved(res.application);
      setStatusMsg(`Draft saved (Ref: ${res.application.reference_code})`);
      return res.application;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save draft.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleUploadDoc = async (docType: RiderDocumentType, file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('Please select a file smaller than 2 MB.');
      return;
    }

    setUploadingType(docType);
    try {
      let currentAppId = appId;
      if (!currentAppId) {
        const saved = await handleSaveDraft(step);
        if (!saved) {
          setUploadingType(null);
          return;
        }
        currentAppId = saved.id;
      }

      const dataUri = await readFileAsDataUri(file);
      const res = await apiRequest<{
        document: {
          id: string;
          doc_type: RiderDocumentType;
          file_name: string;
          mime_type: string;
          file_size: number;
          verification_status: string;
          expires_at: string | null;
          uploaded_at: string;
          downloadUrl: string;
        };
      }>('/api/riders/documents', {
        method: 'POST',
        body: JSON.stringify({
          applicationId: currentAppId,
          docType,
          fileName: file.name,
          dataUri,
        }),
      });

      setDocs((prev) => [
        res.document,
        ...prev.filter((d) => d.doc_type !== docType),
      ]);
      setStatusMsg(`${file.name} uploaded securely.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Document upload failed.');
    } finally {
      setUploadingType(null);
    }
  };

  const handleNextStep = async () => {
    setErrorMsg(null);
    if (step === 1) {
      if (fullLegalName.trim().length < 3 || preferredName.trim().length < 2) {
        setErrorMsg('Enter your full legal name and preferred name.');
        return;
      }
      if (!dateOfBirth) {
        setErrorMsg('Please enter your date of birth.');
        return;
      }
      if (!docByType('PROFILE_PHOTO')) {
        setErrorMsg('Passport / Profile Photograph is required. Capture a selfie or upload your clear passport photo.');
        return;
      }
    }
    const target = Math.min(8, step + 1);
    setStep(target);
    await handleSaveDraft(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFinalSubmit = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (isUnder18) {
      setErrorMsg(
        `Applicants must be at least ${settings.minAge} years old to become a BellisTrips rider.`
      );
      return;
    }
    if (!docByType('PROFILE_PHOTO')) {
      setErrorMsg('Your Passport / Profile Photograph is mandatory. Please capture or upload it before submitting.');
      setStep(1);
      return;
    }

    setSaving(true);
    try {
      if (resubmitMode && appId) {
        const res = await apiRequest<{ application: RiderApplication }>(
          `/api/riders/application/${appId}/resubmit`,
          {
            method: 'POST',
            body: JSON.stringify({ ...buildPayload(8), resubmissionNote }),
          }
        );
        setSubmittedApp(res.application);
        onSubmitted(res.application);
      } else {
        const res = await apiRequest<{ application: RiderApplication }>(
          '/api/riders/application/submit',
          {
            method: 'POST',
            body: JSON.stringify(buildPayload(8)),
          }
        );
        setSubmittedApp(res.application);
        onSubmitted(res.application);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit application.');
    } finally {
      setSaving(false);
    }
  };

  if (submittedApp) {
    return (
      <div className="rounded-3xl border border-emerald-500/35 bg-[#181614] p-6 sm:p-10 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
          <CheckCircle2 className="h-9 w-9" />
        </div>
        <h2 className="mt-5 font-display text-2xl font-extrabold text-white sm:text-3xl">
          APPLICATION SUBMITTED SUCCESSFULLY!
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm text-stone-300 leading-relaxed">
          Thank you, <strong className="text-white">{submittedApp.preferred_name}</strong>. Your
          BellisTrips Rider application is now in queue for review ({settings.reviewTimeline}).
        </p>

        <div className="mx-auto mt-6 max-w-md rounded-2xl border border-white/[0.08] bg-[#12100E] p-5 text-left space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-stone-400">Application Reference</span>
            <span className="font-mono text-sm font-bold text-amber-400">
              {submittedApp.reference_code}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-stone-400">Current Status</span>
            <span className="rounded-md bg-amber-500/15 px-2.5 py-0.5 font-bold text-amber-300">
              {submittedApp.status.replace(/_/g, ' ')}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-stone-400">Preferred Zone</span>
            <span className="text-stone-200 font-semibold">{submittedApp.preferred_zone}</span>
          </div>
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onOpenTracker}
            className="min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 text-sm font-extrabold text-[#12100E] cursor-pointer"
          >
            Track Application Progress
          </button>
        </div>
      </div>
    );
  }

  const toggleItem = (list: string[], setter: (v: string[]) => void, value: string) => {
    if (list.includes(value)) {
      setter(list.filter((i) => i !== value));
    } else {
      setter([...list, value]);
    }
  };

  const toggleAvailabilityCell = (
    day: string,
    field: 'morning' | 'afternoon' | 'evening' | 'flexible'
  ) => {
    setAvailability((prev) =>
      prev.map((row) =>
        row.day_of_week === day ? { ...row, [field]: !row[field] } : row
      )
    );
  };

  const docByType = (docType: RiderDocumentType) => docs.find((d) => d.doc_type === docType);

  return (
    <div className="space-y-6">
      {resubmitMode && existingApplication?.requested_info_details && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-100 space-y-1.5">
          <p className="font-bold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" />
            Administrator Requested Additional Information
          </p>
          <p>{existingApplication.requested_info_details}</p>
        </div>
      )}

      {/* Progress Indicator */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#181614] p-4">
        <div className="flex items-center justify-between text-xs mb-3">
          <span className="font-bold text-white">
            Step {step} of 8 — {STEPS[step - 1].label}
          </span>
          <span className="text-stone-400 tabular-nums">{Math.round((step / 8) * 100)}% complete</span>
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const active = s.num === step;
            const done = s.num < step;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => setStep(s.num)}
                className={`flex flex-col items-center gap-1 rounded-xl px-1.5 py-2 text-[10px] font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-[#12100E]'
                    : done
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                      : 'bg-[#12100E] text-stone-400 border border-white/[0.06] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate max-w-full">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {isUnder18 && (
        <div className="rounded-2xl border border-red-500/35 bg-red-500/10 p-4 text-xs text-red-200 space-y-1.5">
          <p className="font-bold text-red-300 flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4" />
            Age Eligibility Notice (Under {settings.minAge})
          </p>
          <p className="leading-relaxed">
            BellisTrips delivery riders must be at least {settings.minAge} years old to comply with
            Kenyan labour and transport safety laws. Sensitive ID fields have been disabled and
            submission is paused until you meet the minimum age requirement.
          </p>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-200">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-200">
          {statusMsg}
        </div>
      )}

      {/* Main Step Card */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-7 space-y-5">
        {step === 1 && (
          <>
            <div>
              <h2 className="font-display text-xl font-extrabold text-white">
                Step 1 · Personal Information
              </h2>
              <p className="mt-1 text-xs text-stone-400">
                Sensitive identity details are encrypted server-side and strictly hidden from riders
                and general staff.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Full Legal Name *
                </label>
                <input
                  type="text"
                  value={fullLegalName}
                  onChange={(e) => setFullLegalName(e.target.value)}
                  placeholder="As shown on your National ID"
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:border-amber-500/50 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Preferred Name *
                </label>
                <input
                  type="text"
                  value={preferredName}
                  onChange={(e) => setPreferredName(e.target.value)}
                  placeholder="First or preferred name shown to customers"
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:border-amber-500/50 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Date of Birth *
                </label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:border-amber-500/50 focus:outline-none"
                />
              </div>
              {!isUnder18 && (
                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                    Nationality *
                  </label>
                  <input
                    type="text"
                    value={nationality}
                    onChange={(e) => setNationality(e.target.value)}
                    placeholder="Kenyan"
                    className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:border-amber-500/50 focus:outline-none"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="07XX XXX XXX"
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:border-amber-500/50 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  WhatsApp Number *
                </label>
                <input
                  type="tel"
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="07XX XXX XXX"
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:border-amber-500/50 focus:outline-none"
                />
              </div>
            </div>

            {!isUnder18 && (
              <div className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-amber-400" />
                    Encrypted Identity Verification (18+ Only)
                  </p>
                  {hasStoredId && (
                    <span className="text-[11px] font-mono text-emerald-400">
                      On file: {storedIdMasked}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                      ID Document Type
                    </label>
                    <select
                      value={idDocumentType}
                      onChange={(e) => setIdDocumentType(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#181614] px-3 text-sm text-white focus:outline-none"
                    >
                      <option value="NATIONAL_ID">Kenya National ID</option>
                      <option value="PASSPORT">Passport</option>
                      <option value="ALIEN_ID">Alien / Refugee ID</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                      ID / Document Number {hasStoredId ? '(Leave blank to keep stored)' : '*'}
                    </label>
                    <input
                      type="text"
                      value={idNumber}
                      onChange={(e) => setIdNumber(e.target.value)}
                      placeholder={hasStoredId ? storedIdMasked : 'Enter ID number'}
                      className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#181614] px-3.5 text-sm text-white font-mono focus:border-amber-500/50 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-stone-200">
                      Identity &amp; Passport Photo Uploads (Camera Scan or PDF up to 2 MB)
                    </p>
                    <span className="text-[11px] text-amber-300 font-semibold">
                      Passport Photo is strictly required &amp; visible to Admin
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    <DocumentUploadBox
                      label="Rider Passport Photograph (Clear face, required)"
                      hint="Use your front camera or upload a clear passport photo so Admin can verify your identity."
                      required
                      docType="PROFILE_PHOTO"
                      accept="image/jpeg,image/png,image/webp"
                      captureMode="user"
                      existing={docByType('PROFILE_PHOTO')}
                      uploading={uploadingType === 'PROFILE_PHOTO'}
                      onUpload={handleUploadDoc}
                    />
                    <DocumentUploadBox
                      label="National ID / Passport Scan (Photo or PDF)"
                      hint="Snap a clear scan of your ID front or upload a scanned PDF file."
                      docType="NATIONAL_ID"
                      accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
                      captureMode="environment"
                      allowPdf
                      existing={docByType('NATIONAL_ID')}
                      uploading={uploadingType === 'NATIONAL_ID'}
                      onUpload={handleUploadDoc}
                    />
                  </div>
                </div>
              </div>
            )}

            {isUnder18 && (
              <div className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-4">
                <DocumentUploadBox
                  label="Profile Photograph (Clear face, required)"
                  hint="Capture a clear portrait photo."
                  required
                  docType="PROFILE_PHOTO"
                  accept="image/jpeg,image/png,image/webp"
                  captureMode="user"
                  existing={docByType('PROFILE_PHOTO')}
                  uploading={uploadingType === 'PROFILE_PHOTO'}
                  onUpload={handleUploadDoc}
                />
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <h2 className="font-display text-xl font-extrabold text-white">
                Step 2 · Education &amp; Campus Information
              </h2>
              <p className="mt-1 text-xs text-stone-400">
                Both students and responsible non-student youth in our campus community are welcome to apply.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Are you currently a student? *
                </label>
                <select
                  value={studentStatus}
                  onChange={(e) => setStudentStatus(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:outline-none"
                >
                  <option value="University">University</option>
                  <option value="College">College</option>
                  <option value="TVET">TVET / Polytechnic</option>
                  <option value="High school (if legally eligible)">
                    High school (if legally eligible 18+)
                  </option>
                  <option value="Not currently studying">Not currently studying</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Current Employment Status
                </label>
                <select
                  value={employmentStatus}
                  onChange={(e) => setEmploymentStatus(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:outline-none"
                >
                  <option value="Not currently employed">Not currently employed</option>
                  <option value="Part-time / Freelance">Part-time / Freelance</option>
                  <option value="Self-employed / Hustling">Self-employed / Small business</option>
                  <option value="Full-time employed">Full-time employed</option>
                </select>
              </div>

              {studentStatus !== 'Not currently studying' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                      Institution Name
                    </label>
                    <input
                      type="text"
                      value={institutionName}
                      onChange={(e) => setInstitutionName(e.target.value)}
                      placeholder="e.g. Egerton University"
                      className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                      Campus or Branch
                    </label>
                    <input
                      type="text"
                      value={campusBranch}
                      onChange={(e) => setCampusBranch(e.target.value)}
                      placeholder="e.g. Njoro Main Campus"
                      className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  What is your current availability?
                </label>
                <input
                  type="text"
                  value={currentAvailabilitySummary}
                  onChange={(e) => setCurrentAvailabilitySummary(e.target.value)}
                  placeholder="e.g. Lunch breaks, evenings after 4 PM, and weekends"
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:outline-none"
                />
              </div>

              {studentStatus !== 'Not currently studying' && (
                <div className="sm:col-span-2">
                  <DocumentUploadBox
                    label="Student ID Scan (Optional — boosts campus hostel priority)"
                    hint="Capture a quick photo of your student card or attach a PDF scan."
                    docType="STUDENT_ID"
                    accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
                    captureMode="environment"
                    allowPdf
                    existing={docByType('STUDENT_ID')}
                    uploading={uploadingType === 'STUDENT_ID'}
                    onUpload={handleUploadDoc}
                  />
                </div>
              )}
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div>
              <h2 className="font-display text-xl font-extrabold text-white">
                Step 3 · Residential &amp; Delivery Location
              </h2>
              <p className="mt-1 text-xs text-stone-400">
                Tell us where you reside and which campus hostels or surrounding estates you know best.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">County *</label>
                <input
                  type="text"
                  value={county}
                  onChange={(e) => setCounty(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Town or Locality *
                </label>
                <input
                  type="text"
                  value={townLocality}
                  onChange={(e) => setTownLocality(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Primary Delivery Zone *
                </label>
                <select
                  value={preferredZone}
                  onChange={(e) => setPreferredZone(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:outline-none"
                >
                  {campusZones.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Nearest Landmark *
                </label>
                <input
                  type="text"
                  value={nearestLandmark}
                  onChange={(e) => setNearestLandmark(e.target.value)}
                  placeholder="e.g. Egerton Main Gate, Njokerio Stage"
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-stone-300 mb-2">
                Preferred Operating Areas (Select all zones you can comfortably cover)
              </p>
              <div className="flex flex-wrap gap-2">
                {[...EGERTON_HOSTELS, 'Njokerio', 'Ahero', 'Main Gate', 'Off-Campus'].map((zone) => {
                  const selected = operatingAreas.includes(zone);
                  return (
                    <button
                      key={zone}
                      type="button"
                      onClick={() => toggleItem(operatingAreas, setOperatingAreas, zone)}
                      className={`min-h-[36px] rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                          : 'border-white/10 bg-[#12100E] text-stone-300 hover:border-white/25'
                      }`}
                    >
                      {selected ? `✓ ${zone}` : zone}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <div>
              <h2 className="font-display text-xl font-extrabold text-white">
                Step 4 · Delivery Capabilities &amp; Transport
              </h2>
              <p className="mt-1 text-xs text-stone-400">
                Walking runners, cyclists, and licensed motorcyclists all power BellisTrips campus deliveries.
              </p>
            </div>

            <div>
              <p className="text-xs font-semibold text-stone-300 mb-2">
                What type of deliveries can you handle? *
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {TRANSPORT_OPTIONS.map((mode) => {
                  const selected = transportModes.includes(mode);
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => toggleItem(transportModes, setTransportModes, mode)}
                      className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left text-xs font-semibold transition-all cursor-pointer ${
                        selected
                          ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                          : 'border-white/10 bg-[#12100E] text-stone-300 hover:border-white/25'
                      }`}
                    >
                      {mode.includes('Walking') ? (
                        <Footprints className="h-4 w-4 text-amber-400 shrink-0" />
                      ) : (
                        <Bike className="h-4 w-4 text-amber-400 shrink-0" />
                      )}
                      <span>{mode}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#12100E] p-3 text-xs text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ownsTransport}
                  onChange={(e) => setOwnsTransport(e.target.checked)}
                  className="accent-amber-500 h-4 w-4"
                />
                <span>I own my transport</span>
              </label>
              <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#12100E] p-3 text-xs text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasTransportAccess}
                  onChange={(e) => setHasTransportAccess(e.target.checked)}
                  className="accent-amber-500 h-4 w-4"
                />
                <span>I have reliable transport access</span>
              </label>
              <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#12100E] p-3 text-xs text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hasDrivingLicence}
                  onChange={(e) => setHasDrivingLicence(e.target.checked)}
                  className="accent-amber-500 h-4 w-4"
                />
                <span>I hold a valid driving licence</span>
              </label>
            </div>

            {!isUnder18 && (hasDrivingLicence || usesMotorcycle) && (
              <DocumentUploadBox
                label="Valid Driving Licence Scan (Required for motorcycle riders)"
                hint="Take a clear scan photo or upload a PDF of your driving licence."
                required={usesMotorcycle}
                docType="DRIVING_LICENCE"
                accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
                captureMode="environment"
                allowPdf
                existing={docByType('DRIVING_LICENCE')}
                uploading={uploadingType === 'DRIVING_LICENCE'}
                onUpload={handleUploadDoc}
              />
            )}

            <div>
              <p className="text-xs font-semibold text-stone-300 mb-2">
                Languages you comfortably speak *
              </p>
              <div className="flex flex-wrap gap-1.5">
                {LANGUAGE_OPTIONS.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => toggleItem(languages, setLanguages, lang)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      languages.includes(lang)
                        ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                        : 'border-white/10 bg-[#12100E] text-stone-400'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {step === 5 && (
          <>
            <div>
              <h2 className="font-display text-xl font-extrabold text-white">
                Step 5 · Weekly Availability
              </h2>
              <p className="mt-1 text-xs text-stone-400">
                BellisTrips offers flexible campus shifts around lectures. Sharing availability helps dispatch plan coverage and is not a guarantee of fixed delivery volume.
              </p>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#12100E]">
              <table className="w-full min-w-[460px] text-left text-xs">
                <thead className="border-b border-white/[0.08] text-stone-400">
                  <tr>
                    <th className="p-3">Day</th>
                    <th className="p-3 text-center">Morning</th>
                    <th className="p-3 text-center">Afternoon</th>
                    <th className="p-3 text-center">Evening</th>
                    <th className="p-3 text-center">Flexible</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {availability.map((slot) => (
                    <tr key={slot.day_of_week}>
                      <td className="p-3 font-semibold text-white">{slot.day_of_week}</td>
                      {(['morning', 'afternoon', 'evening', 'flexible'] as const).map((period) => (
                        <td key={period} className="p-2 text-center">
                          <button
                            type="button"
                            onClick={() => toggleAvailabilityCell(slot.day_of_week, period)}
                            className={`inline-flex h-8 w-12 items-center justify-center rounded-lg border text-xs font-bold cursor-pointer ${
                              slot[period]
                                ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                                : 'border-white/10 bg-[#181614] text-stone-500'
                            }`}
                          >
                            {slot[period] ? <Check className="h-3.5 w-3.5" /> : '—'}
                          </button>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Hours you can reasonably dedicate per day
                </label>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={hoursPerDay}
                  onChange={(e) => setHoursPerDay(Math.max(1, Math.min(16, Number(e.target.value) || 1)))}
                  className="w-full min-h-[44px] rounded-xl border border-white/10 bg-[#12100E] px-3.5 text-sm text-white font-mono focus:outline-none"
                />
              </div>
              <div>
                <p className="text-xs font-semibold text-stone-300 mb-2">
                  Which days are you normally unavailable?
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleItem(unavailableDays, setUnavailableDays, d)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                        unavailableDays.includes(d)
                          ? 'border-red-500/40 bg-red-500/15 text-red-300'
                          : 'border-white/10 bg-[#12100E] text-stone-400'
                      }`}
                    >
                      {d.slice(0, 3)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#12100E] p-3 text-xs text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={weekendAvailable}
                  onChange={(e) => setWeekendAvailable(e.target.checked)}
                  className="accent-amber-500 h-4 w-4"
                />
                <span>I can work during weekends</span>
              </label>
              <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#12100E] p-3 text-xs text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={holidayAvailable}
                  onChange={(e) => setHolidayAvailable(e.target.checked)}
                  className="accent-amber-500 h-4 w-4"
                />
                <span>Available during university holidays</span>
              </label>
            </div>
          </>
        )}

        {step === 6 && (
          <>
            <div>
              <h2 className="font-display text-xl font-extrabold text-white">
                Step 6 · Experience &amp; Customer Care Scenarios
              </h2>
              <p className="mt-1 text-xs text-stone-400">
                We evaluate mindset, reliability, and empathy fairly — prior courier employment is not required.
              </p>
            </div>

            <div className="space-y-4">
              {[
                {
                  label: '1. Why would you like to become a BellisTrips rider? *',
                  value: qWhyBellistrips,
                  setter: setQWhyBellistrips,
                },
                {
                  label: '2. How would you balance deliveries with your studies or other responsibilities? *',
                  value: qBalanceSchedule,
                  setter: setQBalanceSchedule,
                },
                {
                  label: '3. What would you do if a customer is unavailable when you arrive? *',
                  value: qCustomerUnavailable,
                  setter: setQCustomerUnavailable,
                },
                {
                  label: '4. How would you handle a delayed order? *',
                  value: qDelayedOrder,
                  setter: setQDelayedOrder,
                },
                {
                  label: '5. What would you do if you discovered an item was missing? *',
                  value: qMissingItem,
                  setter: setQMissingItem,
                },
                {
                  label: '6. How would you respond to an unhappy customer? *',
                  value: qUnhappyCustomer,
                  setter: setQUnhappyCustomer,
                },
                {
                  label: '7. What does good customer service mean to you? *',
                  value: qGoodService,
                  setter: setQGoodService,
                },
              ].map((q) => (
                <div key={q.label}>
                  <label className="block text-xs font-semibold text-stone-200 mb-1.5">
                    {q.label}
                  </label>
                  <textarea
                    rows={2}
                    value={q.value}
                    onChange={(e) => q.setter(e.target.value)}
                    placeholder="Write at least a sentence sharing your practical approach..."
                    className="w-full rounded-xl border border-white/10 bg-[#12100E] p-3 text-xs text-white focus:border-amber-500/50 focus:outline-none"
                  />
                </div>
              ))}

            </div>
          </>
        )}

        {step === 7 && (
          <>
            <div>
              <h2 className="font-display text-xl font-extrabold text-white">
                Step 7 · Requirements &amp; Declarations
              </h2>
              <p className="mt-1 text-xs text-stone-400">
                Please review and confirm the required operational standards below.
              </p>
            </div>

            <div className="space-y-3">
              {[
                {
                  checked: declAccurate,
                  set: setDeclAccurate,
                  label: 'I confirm that all information provided in this application is accurate and truthful. *',
                },
                {
                  checked: declPolicies,
                  set: setDeclPolicies,
                  label: 'I agree to follow BellisTrips campus delivery, OTP handoff, and hygiene policies. *',
                },
                {
                  checked: declConduct,
                  set: setDeclConduct,
                  label: 'I agree to maintain respectful, honest, and professional conduct with customers and kitchens. *',
                },
                {
                  checked: declAppComms,
                  set: setDeclAppComms,
                  label: 'I consent to receive application-status updates and dispatch notifications. *',
                },
                {
                  checked: declPrivacy,
                  set: setDeclPrivacy,
                  label: 'I acknowledge the BellisTrips Privacy Notice for applicant identity and contact data. *',
                },
                {
                  checked: declVerification,
                  set: setDeclVerification,
                  label: 'I consent to appropriate identity and document verification checks prior to approval. *',
                },
              ].map((item) => (
                <label
                  key={item.label}
                  className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[#12100E] p-3.5 text-xs text-stone-200 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.set(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-amber-500 shrink-0"
                  />
                  <span>{item.label}</span>
                </label>
              ))}

              <label className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-[#141210] p-3.5 text-xs text-stone-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={flexibleAcknowledged}
                  onChange={(e) => setFlexibleAcknowledged(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-amber-500 shrink-0"
                />
                <span>
                  I understand BellisTrips offers flexible delivery opportunities and does not guarantee fixed minimum shift hours.
                </span>
              </label>
            </div>
          </>
        )}

        {step === 8 && (
          <>
            <div>
              <h2 className="font-display text-xl font-extrabold text-white">
                Step 8 · Complete Application Summary &amp; Submit
              </h2>
              <p className="mt-1 text-xs text-stone-400">
                Review your details or jump back to edit any step before submitting.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <SummaryCard
                title="Personal & Contact"
                onEdit={() => setStep(1)}
                rows={[
                  ['Legal Name', fullLegalName || '—'],
                  ['Preferred Name', preferredName || '—'],
                  ['DOB', dateOfBirth || '—'],
                  ['Phone / WhatsApp', `${phone} / ${whatsappNumber}`],
                  ['ID Verification', isUnder18 ? 'Restricted (Under 18)' : hasStoredId ? storedIdMasked : idNumber ? `Ends ${idNumber.slice(-4)}` : 'Pending entry'],
                ]}
              />
              <SummaryCard
                title="Education & Campus"
                onEdit={() => setStep(2)}
                rows={[
                  ['Student Status', studentStatus],
                  ['Institution', institutionName || 'N/A'],
                  ['Campus / Branch', campusBranch || 'N/A'],
                  ['Employment', employmentStatus],
                ]}
              />
              <SummaryCard
                title="Residence & Delivery Zones"
                onEdit={() => setStep(3)}
                rows={[
                  ['County / Town', `${county}, ${townLocality}`],
                  ['Primary Zone', preferredZone],
                  ['Nearest Landmark', nearestLandmark || '—'],
                  ['Operating Areas', operatingAreas.join(', ') || '—'],
                ]}
              />
              <SummaryCard
                title="Transport & Availability"
                onEdit={() => setStep(4)}
                rows={[
                  ['Transport Modes', transportModes.join(', ')],
                  ['Driving Licence', hasDrivingLicence ? 'Yes' : 'No'],
                  ['Hours / Day', `${hoursPerDay} hrs · Weekend: ${weekendAvailable ? 'Yes' : 'No'}`],
                  ['Languages', languages.join(', ')],
                ]}
              />
            </div>

            {/* Document Readiness & Upload Checklist */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-white">
                  Verification Document Status ({docs.length} uploaded)
                </p>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-[11px] font-bold text-amber-400 hover:underline cursor-pointer"
                >
                  Edit Passport / ID Uploads
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  {
                    type: 'PROFILE_PHOTO' as const,
                    label: 'Passport Photograph',
                    required: true,
                  },
                  {
                    type: 'NATIONAL_ID' as const,
                    label: 'National ID / Passport Scan',
                    required: !hasStoredId && !idNumber.trim(),
                  },
                  ...(hasDrivingLicence || usesMotorcycle
                    ? [{ type: 'DRIVING_LICENCE' as const, label: 'Driving Licence Scan', required: usesMotorcycle }]
                    : []),
                  ...(studentStatus !== 'Not currently studying'
                    ? [{ type: 'STUDENT_ID' as const, label: 'Student ID Scan', required: false }]
                    : []),
                ].map((item) => {
                  const found = docByType(item.type);
                  return (
                    <div
                      key={item.type}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                        found
                          ? 'border-emerald-500/35 bg-emerald-500/10'
                          : item.required
                            ? 'border-red-500/40 bg-red-500/10'
                            : 'border-white/10 bg-[#181614]'
                      }`}
                    >
                      <span className="font-semibold text-stone-200">
                        {item.label}
                        {item.required ? ' *' : ''}
                      </span>
                      <span
                        className={`text-[11px] font-bold ${
                          found
                            ? 'text-emerald-300'
                            : item.required
                              ? 'text-red-300'
                              : 'text-stone-400'
                        }`}
                      >
                        {found ? 'Uploaded ✓' : item.required ? 'Required' : 'Optional'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <DocumentUploadBox
                label="Supporting Document (Optional — Good Conduct / Reference PDF or Photo)"
                hint="Attach any additional supporting scan or PDF certificate if you have one."
                docType="SUPPORTING_DOC"
                accept="image/jpeg,image/png,image/webp,application/pdf,.pdf"
                captureMode="environment"
                allowPdf
                existing={docByType('SUPPORTING_DOC')}
                uploading={uploadingType === 'SUPPORTING_DOC'}
                onUpload={handleUploadDoc}
              />

              {docs.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  {docs.map((doc) => (
                    <AuthorizedDocPreview
                      key={doc.id}
                      docUrl={doc.downloadUrl}
                      fileName={`${doc.doc_type.replace(/_/g, ' ')} · ${doc.file_name}`}
                      mimeType={doc.mime_type}
                      verificationStatus={doc.verification_status}
                    />
                  ))}
                </div>
              )}
            </div>

            <VerifiedPaymentAlert audience="rider" compact />

            {resubmitMode && (
              <div>
                <label className="block text-xs font-semibold text-amber-300 mb-1.5">
                  Response Note to Recruitment Admin *
                </label>
                <textarea
                  rows={2}
                  value={resubmissionNote}
                  onChange={(e) => setResubmissionNote(e.target.value)}
                  placeholder="Describe the updated information or document you just provided..."
                  className="w-full rounded-xl border border-amber-500/40 bg-[#12100E] p-3 text-xs text-white focus:outline-none"
                />
              </div>
            )}
          </>
        )}

        {/* Navigation Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-5">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#12100E] px-4 text-xs font-bold text-stone-200 hover:border-white/25 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveDraft()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#12100E] px-4 text-xs font-semibold text-stone-300 hover:border-amber-500/40 disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5 text-amber-400" />
              Save Draft
            </button>
          </div>

          {step < 8 ? (
            <button
              type="button"
              disabled={saving}
              onClick={handleNextStep}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 text-xs font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 cursor-pointer"
            >
              <span>Save &amp; Continue</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving || isUnder18}
              onClick={handleFinalSubmit}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-400 px-6 text-xs font-extrabold text-[#0E0D0C] hover:brightness-105 disabled:opacity-45 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                {saving
                  ? 'Submitting...'
                  : resubmitMode
                    ? 'Submit Updated Information'
                    : 'Submit Rider Application'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

function DocumentUploadBox({
  label,
  hint,
  required = false,
  docType,
  accept,
  captureMode = 'environment',
  allowPdf = false,
  existing,
  uploading,
  onUpload,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  docType: RiderDocumentType;
  accept: string;
  captureMode?: 'user' | 'environment';
  allowPdf?: boolean;
  existing?: {
    id: string;
    file_name: string;
    mime_type: string;
    file_size?: number;
    uploaded_at?: string;
    verification_status?: string;
    downloadUrl: string;
  };
  uploading: boolean;
  onUpload: (docType: RiderDocumentType, file: File | null) => void;
}) {
  const isUploaded = Boolean(existing);

  return (
    <div
      className={`rounded-2xl border p-3.5 space-y-3 transition-colors ${
        isUploaded
          ? 'border-emerald-500/35 bg-[#111914]'
          : required
            ? 'border-amber-500/35 bg-[#161310]'
            : 'border-white/10 bg-[#12100E]'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-white">{label}</span>
            <span
              className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide whitespace-nowrap ${
                isUploaded
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                  : required
                    ? 'bg-red-500/15 text-red-300 border border-red-500/35'
                    : 'bg-white/[0.06] text-stone-400 border border-white/10'
              }`}
            >
              {uploading
                ? 'Uploading...'
                : isUploaded
                  ? 'Uploaded ✓'
                  : required
                    ? 'Not Uploaded (Required)'
                    : 'Not Uploaded (Optional)'}
            </span>
          </div>
          {hint && <p className="text-[11px] text-stone-400 leading-snug">{hint}</p>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 text-[11px] font-extrabold cursor-pointer whitespace-nowrap transition-opacity ${
            uploading ? 'opacity-60 pointer-events-none' : ''
          } bg-gradient-to-r from-amber-500 to-orange-500 text-[#12100E] hover:brightness-105`}
        >
          <Camera className="h-3.5 w-3.5" />
          <span>{uploading ? 'Uploading...' : isUploaded ? 'Retake / Scan Photo' : 'Capture / Scan Photo'}</span>
          <input
            type="file"
            accept="image/*"
            capture={captureMode}
            disabled={uploading}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              e.target.value = '';
              onUpload(docType, file);
            }}
          />
        </label>

        <label
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#1B1815] px-3 text-[11px] font-bold text-stone-200 hover:border-amber-500/45 cursor-pointer whitespace-nowrap ${
            uploading ? 'opacity-60 pointer-events-none' : ''
          }`}
        >
          {allowPdf ? <FileText className="h-3.5 w-3.5 text-amber-400" /> : <Upload className="h-3.5 w-3.5 text-amber-400" />}
          <span>{allowPdf ? 'Upload Photo or PDF' : 'Choose Image File'}</span>
          <input
            type="file"
            accept={accept}
            disabled={uploading}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              e.target.value = '';
              onUpload(docType, file);
            }}
          />
        </label>
      </div>

      {existing && (
        <div className="space-y-1">
          <AuthorizedDocPreview
            docUrl={existing.downloadUrl}
            fileName={existing.file_name}
            mimeType={existing.mime_type}
            verificationStatus={existing.verification_status}
          />
          {existing.file_size !== undefined && (
            <p className="text-[10px] text-emerald-300/80 tabular-nums">
              Saved on server ({Math.max(1, Math.round(existing.file_size / 1024))} KB)
              {existing.uploaded_at
                ? ` · ${new Date(existing.uploaded_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                : ''}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  title,
  onEdit,
  rows,
}: {
  title: string;
  onEdit: () => void;
  rows: Array<[string, string]>;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-4 space-y-2">
      <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
        <p className="font-bold text-white">{title}</p>
        <button
          type="button"
          onClick={onEdit}
          className="text-[11px] font-bold text-amber-400 hover:underline cursor-pointer"
        >
          Edit
        </button>
      </div>
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-start justify-between gap-3">
          <span className="text-stone-400 shrink-0">{k}</span>
          <span className="text-right font-medium text-stone-200 break-words">{v}</span>
        </div>
      ))}
    </div>
  );
}
