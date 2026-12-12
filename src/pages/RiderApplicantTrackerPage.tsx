import React, { useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  Lock,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { AuthorizedDocPreview } from '../components/AuthorizedDocPreview';
import { VerifiedPaymentAlert } from '../components/VerifiedPaymentAlert';
import type { RiderApplication, RiderApplicationStatus, RiderSettings } from '../types/bellis';

interface RiderApplicantTrackerPageProps {
  application: RiderApplication;
  settings: RiderSettings;
  isApprovedRider: boolean;
  onApplicationUpdated: (app: RiderApplication) => void;
  onContinueDraft: () => void;
  onResubmitInfo: () => void;
  onOpenRiderDashboard: () => void;
  onStartNewApplication: () => void;
}

const STATUS_META: Record<
  RiderApplicationStatus,
  { label: string; style: string; summary: string }
> = {
  DRAFT: {
    label: 'Draft Saved',
    style: 'border-stone-500/30 bg-stone-500/15 text-stone-200',
    summary: 'Your rider application draft is saved. Finish all steps and submit for review.',
  },
  SUBMITTED: {
    label: 'Submitted',
    style: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
    summary: 'Application received! Our recruitment team will start reviewing your profile shortly.',
  },
  UNDER_REVIEW: {
    label: 'Under Review',
    style: 'border-blue-500/35 bg-blue-500/15 text-blue-300',
    summary: 'A campus recruitment administrator is reviewing your answers and verification documents.',
  },
  INFO_REQUIRED: {
    label: 'Additional Info Required',
    style: 'border-orange-500/40 bg-orange-500/15 text-orange-200',
    summary: 'Please review the recruitment note below and submit the requested details or document.',
  },
  INTERVIEW: {
    label: 'Interview / Verification Scheduled',
    style: 'border-purple-500/35 bg-purple-500/15 text-purple-200',
    summary: 'Check your verification or interview instructions below.',
  },
  APPROVED: {
    label: 'Approved',
    style: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    summary: 'Welcome to the BellisTrips fleet! Open your Rider Dashboard whenever you are ready to go online.',
  },
  REJECTED: {
    label: 'Rejected',
    style: 'border-red-500/35 bg-red-500/15 text-red-200',
    summary: 'See the decision feedback below. You may start a fresh application if circumstances change.',
  },
  WITHDRAWN: {
    label: 'Withdrawn',
    style: 'border-stone-600/40 bg-stone-700/20 text-stone-400',
    summary: 'You withdrew this application.',
  },
};

export const RiderApplicantTrackerPage: React.FC<RiderApplicantTrackerPageProps> = ({
  application,
  settings,
  isApprovedRider,
  onApplicationUpdated,
  onContinueDraft,
  onResubmitInfo,
  onOpenRiderDashboard,
  onStartNewApplication,
}) => {
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const meta = STATUS_META[application.status] ?? STATUS_META.SUBMITTED;
  const canWithdraw = !['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(application.status);
  const isLockedApproved = application.status === 'APPROVED';

  const handleWithdraw = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ application: RiderApplication }>(
        `/api/riders/application/${application.id}/withdraw`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: withdrawReason || 'Withdrawn by applicant' }),
        }
      );
      onApplicationUpdated(res.application);
      setConfirmWithdraw(false);
      setFeedback('Application withdrawn.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to withdraw application.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Status Overview Banner */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <p className="font-mono text-xs font-bold text-amber-400">
              REF · {application.reference_code}
            </p>
            <h2 className="font-display text-2xl font-extrabold text-white">
              {application.full_legal_name}
            </h2>
            <p className="text-xs text-stone-400">
              Preferred Zone: <strong className="text-stone-200">{application.preferred_zone}</strong> · Review SLA: {settings.reviewTimeline}
            </p>
          </div>

          <span className={`rounded-xl border px-3.5 py-2 text-xs font-bold ${meta.style}`}>
            {meta.label}
          </span>
        </div>

        <p className="text-sm text-stone-300 leading-relaxed">{meta.summary}</p>

        {/* Conditional Action Callouts */}
        {application.status === 'INFO_REQUIRED' && (
          <div className="rounded-2xl border border-orange-500/35 bg-orange-500/10 p-4 space-y-3">
            <p className="text-xs font-bold text-orange-200 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-orange-400" />
              Requested Information from Recruitment Team
            </p>
            <p className="text-xs text-stone-200 leading-relaxed">
              {application.requested_info_details}
            </p>
            <button
              type="button"
              onClick={onResubmitInfo}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-amber-500 px-5 text-xs font-extrabold text-[#12100E] cursor-pointer"
            >
              <Edit3 className="h-4 w-4" />
              Provide Requested Info &amp; Resubmit
            </button>
          </div>
        )}

        {application.status === 'INTERVIEW' && (
          <div className="rounded-2xl border border-purple-500/35 bg-purple-500/10 p-4 space-y-2 text-xs">
            <p className="font-bold text-purple-200 flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-purple-300" />
              Verification &amp; Interview Instructions
            </p>
            {application.interview_scheduled_at && (
              <p className="text-purple-100 font-semibold">
                Scheduled: {new Date(application.interview_scheduled_at).toLocaleString()}
              </p>
            )}
            <p className="text-stone-200 leading-relaxed">{application.interview_instructions}</p>
          </div>
        )}

        {application.status === 'REJECTED' && (
          <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 space-y-2 text-xs">
            <p className="font-bold text-red-300">
              Decision Category: {application.rejection_category || 'Application Review'}
            </p>
            <p className="text-stone-200">{application.rejection_reason}</p>
            <button
              type="button"
              onClick={onStartNewApplication}
              className="mt-2 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#12100E] px-4 text-xs font-bold text-white cursor-pointer"
            >
              Start Fresh Application
            </button>
          </div>
        )}

        {isLockedApproved && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 text-xs">
              <p className="font-bold text-emerald-300 flex items-center gap-1.5">
                <Lock className="h-4 w-4" />
                Verified Identity &amp; Eligibility Locked
              </p>
              <p className="text-stone-300">
                Your approved profile is verified. Switch into your operational Rider Dashboard to set availability or go Online.
              </p>
            </div>
            {isApprovedRider && (
              <button
                type="button"
                onClick={onOpenRiderDashboard}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-400 px-5 text-xs font-extrabold text-[#0E0D0C] cursor-pointer whitespace-nowrap"
              >
                <Truck className="h-4 w-4" />
                Open Rider Dashboard
              </button>
            )}
          </div>
        )}

        {feedback && (
          <div className="rounded-xl border border-white/10 bg-[#12100E] px-4 py-2.5 text-xs text-stone-200">
            {feedback}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          {application.status === 'DRAFT' && (
            <button
              type="button"
              onClick={onContinueDraft}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 text-xs font-extrabold text-[#12100E] cursor-pointer"
            >
              <Edit3 className="h-4 w-4" />
              Continue Draft Application
            </button>
          )}
          {application.status === 'WITHDRAWN' && (
            <button
              type="button"
              onClick={onStartNewApplication}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-5 text-xs font-extrabold text-[#12100E] cursor-pointer"
            >
              Apply Again
            </button>
          )}
          {canWithdraw && !confirmWithdraw && (
            <button
              type="button"
              onClick={() => setConfirmWithdraw(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-4 text-xs font-semibold text-red-300 hover:bg-red-500/20 cursor-pointer"
            >
              <XCircle className="h-4 w-4" />
              Withdraw Application
            </button>
          )}
        </div>

        {confirmWithdraw && (
          <div className="rounded-2xl border border-red-500/35 bg-[#12100E] p-4 space-y-3 text-xs">
            <p className="font-bold text-red-300">Confirm withdrawing application {application.reference_code}?</p>
            <input
              type="text"
              value={withdrawReason}
              onChange={(e) => setWithdrawReason(e.target.value)}
              placeholder="Optional reason (e.g. exam schedule changed)"
              className="w-full min-h-[40px] rounded-xl border border-white/10 bg-[#181614] px-3 text-xs text-white focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleWithdraw}
                className="min-h-[38px] rounded-xl bg-red-500 px-4 font-bold text-white cursor-pointer"
              >
                {busy ? 'Withdrawing...' : 'Yes, Withdraw'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmWithdraw(false)}
                className="min-h-[38px] rounded-xl border border-white/10 px-4 text-stone-300 cursor-pointer"
              >
                Keep Application
              </button>
            </div>
          </div>
        )}
      </div>

      <VerifiedPaymentAlert audience="rider" compact />

      {/* Submitted Snapshot & Timeline */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3">
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Clock className="h-4 w-4 text-amber-400" />
            Application Timeline
          </h3>
          <div className="space-y-2.5 text-xs">
            {application.history.map((h, i) => (
              <div
                key={`${h.status}-${i}`}
                className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#12100E] p-3"
              >
                <div>
                  <p className="font-bold text-white flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                    {h.status.replace(/_/g, ' ')}
                  </p>
                  {h.note && <p className="mt-1 text-stone-300">{h.note}</p>}
                  {h.actor && <p className="mt-0.5 text-[11px] text-stone-500">By {h.actor}</p>}
                </div>
                <span className="text-[11px] text-stone-500 shrink-0 tabular-nums">
                  {new Date(h.timestamp).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-amber-400" />
            Application Profile Snapshot
          </h3>
          <div className="space-y-2 text-xs">
            {[
              ['Phone / WhatsApp', `${application.phone} / ${application.whatsapp_number}`],
              ['Student / Work', `${application.student_status} · ${application.institution_name || application.employment_status}`],
              ['Transport', application.transport_modes.join(', ') || 'Walking'],
              ['ID on file', application.has_id_number ? application.id_number_masked : 'Not stored'],
              ['Operating Areas', application.operating_areas.join(', ') || application.preferred_zone],
            ].map(([k, v]) => (
              <div
                key={k}
                className="flex items-start justify-between gap-3 rounded-xl border border-white/[0.05] bg-[#12100E] px-3 py-2"
              >
                <span className="text-stone-400">{k}</span>
                <span className="text-right font-medium text-stone-200">{v}</span>
              </div>
            ))}
          </div>

          {application.documents.length > 0 && (
            <div className="space-y-2 pt-2">
              <p className="text-xs font-bold text-stone-300 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                Submitted Documents
              </p>
              {application.documents.map((d) => (
                <AuthorizedDocPreview
                  key={d.id}
                  docUrl={d.downloadUrl}
                  fileName={`${d.doc_type.replace(/_/g, ' ')} (${d.verification_status})`}
                  mimeType={d.mime_type}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
