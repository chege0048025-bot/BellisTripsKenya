import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Eye,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import type {
  OrderRecord,
  RiderApplication,
  RiderApplicationStatus,
  RiderDelivery,
  RiderEarningTransaction,
  RiderIncident,
  RiderProfile,
  RiderSettings,
  TopRiderLeaderboardEntry,
} from '../types/bellis';
import { AuthorizedDocPreview } from './AuthorizedDocPreview';
import { TopRidersLeaderboard } from './TopRidersLeaderboard';

interface AdminRiderOverviewResponse {
  settings: RiderSettings;
  applications: RiderApplication[];
  adminNotes: Array<{
    id: string;
    application_id: string | null;
    rider_id: string | null;
    author_name: string;
    note: string;
    created_at: string;
  }>;
  overdueCount: number;
  riders: RiderProfile[];
  topRiders?: TopRiderLeaderboardEntry[];
  incidents: RiderIncident[];
  earningsTransactions: RiderEarningTransaction[];
  recentDeliveries: RiderDelivery[];
  analytics: {
    totalApplications: number;
    draftCount: number;
    applicationsThisWeek: number;
    approvedCount: number;
    rejectedCount: number;
    approvalRate: number;
    rejectionRate: number;
    conversionRate: number;
    byInstitution: Array<{ label: string; count: number }>;
    byCampus: Array<{ label: string; count: number }>;
    byZone: Array<{ label: string; count: number }>;
    byTransport: Array<{ label: string; count: number }>;
  };
  auditLogs?: Array<{
    id: string;
    actor_role: string;
    action: string;
    target_type: string;
    target_id: string;
    suspicious_flag: boolean;
    created_at: string;
  }>;
}

interface AdminRiderManagementProps {
  orders: OrderRecord[];
  realtimeRefreshTick: number;
  onRefreshOrders: () => void;
}

export const AdminRiderManagement: React.FC<AdminRiderManagementProps> = ({
  orders,
  realtimeRefreshTick,
  onRefreshOrders,
}) => {
  const [subTab, setSubTab] = useState<'applications' | 'fleet' | 'analytics' | 'settings'>(
    'applications'
  );
  const [data, setData] = useState<AdminRiderOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Selected application review drawer state
  const [selectedApp, setSelectedApp] = useState<RiderApplication | null>(null);
  const [revealedId, setRevealedId] = useState<{
    applicationId: string;
    idNumberPlaintext: string;
    idDocumentType: string;
  } | null>(null);
  const [reviewAction, setReviewAction] = useState<
    'UNDER_REVIEW' | 'INFO_REQUIRED' | 'INTERVIEW' | 'APPROVE' | 'REJECT' | 'ADD_NOTE'
  >('UNDER_REVIEW');
  const [reviewText, setReviewText] = useState('');
  const [interviewScheduledAt, setInterviewScheduledAt] = useState('');
  const [rejectionCategory, setRejectionCategory] = useState('Eligibility / Documentation');
  const [busyAppAction, setBusyAppAction] = useState(false);
  const [docRejectReasonById, setDocRejectReasonById] = useState<Record<string, string>>({});
  const [docRejectOpenId, setDocRejectOpenId] = useState<string | null>(null);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);

  // Dispatch assign state
  const [assignOrderId, setAssignOrderId] = useState('');
  const [assignRiderId, setAssignRiderId] = useState('');
  const [busyFleet, setBusyFleet] = useState(false);

  // Earning payout mark state
  const [payRefByTx, setPayRefByTx] = useState<Record<string, string>>({});

  // Rider accountability modal/panel state
  const [manageRiderId, setManageRiderId] = useState<string | null>(null);
  const [manageAction, setManageAction] = useState<
    'WARNING' | 'PERFORMANCE_REVIEW' | 'SUSPEND' | 'REACTIVATE' | 'DEACTIVATE' | 'DOCUMENT_REMINDER'
  >('WARNING');
  const [manageReason, setManageReason] = useState('');
  const [resolveNoteByInc, setResolveNoteByInc] = useState<Record<string, string>>({});

  // Local settings edit buffer
  const [settingsDraft, setSettingsDraft] = useState<RiderSettings | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminRiderOverviewResponse>('/api/admin/riders/overview');
      setData(res);
      setSettingsDraft((prev) => prev ?? res.settings);
      setSelectedApp((prev) =>
        prev ? res.applications.find((a) => a.id === prev.id) ?? prev : null
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to load Rider Management data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, realtimeRefreshTick]);

  const handleRevealIdentity = async (appId: string) => {
    setFeedback(null);
    try {
      const res = await apiRequest<{
        applicationId: string;
        idNumberPlaintext: string;
        idDocumentType: string;
      }>(`/api/admin/riders/applications/${appId}/identity`);
      setRevealedId(res);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to decrypt identity number.');
    }
  };

  const handleSubmitAppReview = async () => {
    if (!selectedApp) return;
    setBusyAppAction(true);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/riders/applications/${selectedApp.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          action: reviewAction,
          note: reviewText,
          requestedInfoDetails: reviewAction === 'INFO_REQUIRED' ? reviewText : undefined,
          interviewInstructions: reviewAction === 'INTERVIEW' ? reviewText : undefined,
          interviewScheduledAt:
            reviewAction === 'INTERVIEW' && interviewScheduledAt ? interviewScheduledAt : undefined,
          rejectionCategory: reviewAction === 'REJECT' ? rejectionCategory : undefined,
          rejectionReason: reviewAction === 'REJECT' ? reviewText : undefined,
        }),
      });
      setReviewText('');
      setFeedback(`Updated application ${selectedApp.reference_code} (${reviewAction}).`);
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to execute application action.');
    } finally {
      setBusyAppAction(false);
    }
  };

  const handleVerifyDocument = async (
    docId: string,
    status: 'VERIFIED' | 'REJECTED',
    reason?: string
  ) => {
    setBusyDocId(docId);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/riders/documents/${docId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ status, reason }),
      });
      setDocRejectOpenId(null);
      setDocRejectReasonById((prev) => {
        const next = { ...prev };
        delete next[docId];
        return next;
      });
      setFeedback(`Document marked ${status}.`);
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to update document status.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleAssignOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignOrderId || !assignRiderId) return;
    setBusyFleet(true);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/riders/orders/${assignOrderId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ riderId: assignRiderId }),
      });
      setFeedback('Delivery offer dispatched to rider with OTP verification enabled.');
      setAssignOrderId('');
      await Promise.all([loadData(), Promise.resolve(onRefreshOrders())]);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to assign rider.');
    } finally {
      setBusyFleet(false);
    }
  };

  const handleReviewEarning = async (txId: string, action: 'APPROVE' | 'MARK_PAID') => {
    setBusyFleet(true);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/riders/earnings/${txId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          paymentMethod: 'MPESA',
          paymentReference: action === 'MARK_PAID' ? payRefByTx[txId] || '' : undefined,
        }),
      });
      setFeedback(
        action === 'MARK_PAID'
          ? 'Rider payout marked PAID with reference.'
          : 'Rider earning verified & APPROVED.'
      );
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to review rider earning.');
    } finally {
      setBusyFleet(false);
    }
  };

  const handleManageRider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manageRiderId) return;
    setBusyFleet(true);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/riders/${manageRiderId}/manage`, {
        method: 'POST',
        body: JSON.stringify({
          action: manageAction,
          documentedReason: manageReason,
        }),
      });
      setManageReason('');
      setManageRiderId(null);
      setFeedback(`Rider accountability action (${manageAction}) saved cleanly.`);
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to execute rider status action.');
    } finally {
      setBusyFleet(false);
    }
  };

  const handleResolveIncident = async (
    incidentId: string,
    status: 'RESOLVED' | 'DISMISSED'
  ) => {
    setBusyFleet(true);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/riders/incidents/${incidentId}/resolve`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          resolutionNotes: resolveNoteByInc[incidentId] || `Reviewed and ${status.toLowerCase()}`,
        }),
      });
      setFeedback(`Incident ${status.toLowerCase()} cleanly.`);
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update incident.');
    } finally {
      setBusyFleet(false);
    }
  };

  const handleSaveSettingKey = async (key: string, value: string) => {
    setFeedback(null);
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ key, value }),
      });
      setFeedback(`Saved rider setting: ${key}`);
      await loadData();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to save rider setting.');
    }
  };

  if (loading && !data) {
    return (
      <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-8 text-center text-xs text-stone-400">
        Loading Rider Management Workspace...
      </div>
    );
  }

  if (!data) return null;

  const filteredApps = data.applications.filter((app) => {
    if (statusFilter !== 'ALL' && app.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hay = `${app.reference_code} ${app.full_legal_name} ${app.preferred_name} ${app.phone} ${app.preferred_zone}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dispatchableOrders = orders.filter(
    (o) => !['DELIVERED', 'CANCELLED'].includes(o.status) && !o.assigned_rider
  );
  const activeRiders = data.riders.filter((r) => r.account_status === 'ACTIVE');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-white">
            RIDER &amp; RUNNER MANAGEMENT
          </h2>
          <p className="text-xs text-stone-400">
            Review applicants, dispatch orders with Delivery OTP verification, approve payouts, and monitor fleet metrics.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#181614] px-3.5 text-xs font-semibold text-stone-200 hover:border-amber-500/40 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
          Refresh Riders
        </button>
      </div>

      {data.overdueCount > 0 && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
          <span>
            <strong>SLA Alert:</strong> {data.overdueCount} rider application(s) have waited longer than 48 hours for review.
          </span>
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
        {(
          [
            ['applications', ClipboardList, `A. Applications (${data.applications.length})`],
            ['fleet', Truck, `B. Active Riders & Dispatch (${data.riders.length})`],
            ['analytics', BarChart3, 'C. Recruitment Analytics'],
            ['settings', Settings, 'D. Rider Settings'],
          ] as Array<[typeof subTab, React.ComponentType<{ className?: string }>, string]>
        ).map(([id, Icon, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex min-h-[40px] items-center gap-2 rounded-xl px-4 text-xs font-bold cursor-pointer whitespace-nowrap ${
              subTab === id
                ? 'bg-amber-500 text-[#12100E]'
                : 'border border-white/10 bg-[#181614] text-stone-300 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* TAB A: APPLICATIONS + REVIEW DRAWER */}
      {subTab === 'applications' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className={`${selectedApp ? 'lg:col-span-6' : 'lg:col-span-12'} space-y-4`}>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, ref, phone, zone..."
                className="min-h-[40px] flex-1 min-w-[200px] rounded-xl border border-white/10 bg-[#181614] px-3.5 text-xs text-white focus:outline-none"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="min-h-[40px] rounded-xl border border-white/10 bg-[#181614] px-3 text-xs text-white focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                {(
                  [
                    'SUBMITTED',
                    'UNDER_REVIEW',
                    'INFO_REQUIRED',
                    'INTERVIEW',
                    'APPROVED',
                    'REJECTED',
                    'DRAFT',
                    'WITHDRAWN',
                  ] as RiderApplicationStatus[]
                ).map((st) => (
                  <option key={st} value={st}>
                    {st.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>

            {filteredApps.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#181614] p-8 text-center text-xs text-stone-400">
                No rider applications match this filter yet.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredApps.map((app) => {
                  const hasPassport = Boolean(
                    app.profile_photo_url ||
                      app.documents.some((d) => d.doc_type === 'PROFILE_PHOTO')
                  );
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => {
                        setSelectedApp(app);
                        setRevealedId(null);
                      }}
                      className={`w-full rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                        selectedApp?.id === app.id
                          ? 'border-amber-500 bg-[#1F1A14]'
                          : 'border-white/[0.08] bg-[#181614] hover:border-white/25'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <AuthorizedDocPreview
                            docUrl={
                              app.profile_photo_url ||
                              app.documents.find((d) => d.doc_type === 'PROFILE_PHOTO')
                                ?.downloadUrl ||
                              ''
                            }
                            variant="avatar"
                            alt={app.preferred_name}
                            className="h-11 w-11 rounded-xl shrink-0 border border-white/10"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[11px] font-bold text-amber-400">
                                {app.reference_code}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  hasPassport
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-red-500/15 text-red-300'
                                }`}
                              >
                                {hasPassport ? 'Passport ✓' : 'No Passport'}
                              </span>
                            </div>
                            <h3 className="text-sm font-bold text-white truncate">
                              {app.full_legal_name}{' '}
                              <span className="text-stone-400 font-normal">({app.preferred_name})</span>
                            </h3>
                          </div>
                        </div>
                        <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold text-amber-300 shrink-0">
                          {app.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="mt-2 text-xs text-stone-400">
                        {app.preferred_zone} · {app.transport_modes.join(', ')} · {app.phone}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {selectedApp && (
            <div className="lg:col-span-6 rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-5 h-fit">
              <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3">
                <div>
                  <span className="font-mono text-xs font-bold text-amber-400">
                    {selectedApp.reference_code}
                  </span>
                  <h3 className="font-display text-lg font-extrabold text-white">
                    {selectedApp.full_legal_name}
                  </h3>
                  <p className="text-xs text-stone-400">
                    {selectedApp.student_status} · {selectedApp.institution_name || 'Community Applicant'} · Zone: {selectedApp.preferred_zone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedApp(null)}
                  className="rounded-lg border border-white/10 p-1.5 text-stone-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Audited Super Admin National ID Reveal */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-amber-400" />
                    ID Verification ({selectedApp.id_document_type})
                  </span>
                  {selectedApp.has_id_number && (
                    <button
                      type="button"
                      onClick={() => handleRevealIdentity(selectedApp.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-300 cursor-pointer"
                    >
                      <Eye className="h-3 w-3" />
                      Reveal Audited ID
                    </button>
                  )}
                </div>
                <p className="font-mono text-stone-300">
                  {revealedId?.applicationId === selectedApp.id
                    ? `${revealedId.idDocumentType}: ${revealedId.idNumberPlaintext} (Logged in Audit Trail)`
                    : `Masked: ${selectedApp.id_number_masked}`}
                </p>
                <p className="text-stone-400">
                  DOB: {selectedApp.date_of_birth || '—'} · Under-18 Flag: {selectedApp.is_under_18 ? 'YES (Blocked)' : 'No'}
                </p>
              </div>

              {/* Passport Photo Spotlight */}
              {(() => {
                const passportDoc = selectedApp.documents.find((d) => d.doc_type === 'PROFILE_PHOTO');
                const passportUrl = selectedApp.profile_photo_url || passportDoc?.downloadUrl || '';
                return (
                  <div className="rounded-2xl border border-amber-500/25 bg-[#12100E] p-3.5 flex items-center gap-4">
                    <AuthorizedDocPreview
                      docUrl={passportUrl}
                      variant="thumb"
                      alt={`${selectedApp.preferred_name} Passport Photo`}
                      className="h-20 w-20 rounded-2xl shrink-0 border border-white/15"
                    />
                    <div className="min-w-0 flex-1 space-y-1 text-xs">
                      <p className="font-bold text-white flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                        Applicant Passport Photo
                      </p>
                      <p className="text-stone-400">
                        {passportUrl
                          ? `On file (${passportDoc?.verification_status ?? 'PENDING'}) — Inspect below or verify document.`
                          : 'No passport photo uploaded yet.'}
                      </p>
                    </div>
                  </div>
                );
              })()}

              {/* Uploaded Docs */}
              {selectedApp.documents.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold text-stone-300">Submitted Verification Documents</p>
                  {selectedApp.documents.map((d) => (
                    <div key={d.id} className="space-y-1.5">
                      <AuthorizedDocPreview
                        docUrl={d.downloadUrl}
                        fileName={`${d.doc_type.replace(/_/g, ' ')} · ${d.file_name}`}
                        mimeType={d.mime_type}
                        verificationStatus={d.verification_status}
                      />
                      <div className="flex flex-wrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={busyDocId === d.id || d.verification_status === 'VERIFIED'}
                          onClick={() => handleVerifyDocument(d.id, 'VERIFIED')}
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-45 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          Verify ✓
                        </button>
                        <button
                          type="button"
                          disabled={busyDocId === d.id}
                          onClick={() =>
                            setDocRejectOpenId(docRejectOpenId === d.id ? null : d.id)
                          }
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/15 px-2.5 text-[11px] font-bold text-red-300 hover:bg-red-500/25 disabled:opacity-45 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                          Reject ✗
                        </button>
                      </div>
                      {docRejectOpenId === d.id && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-500/30 bg-[#12100E] p-2.5">
                          <input
                            type="text"
                            value={docRejectReasonById[d.id] ?? ''}
                            onChange={(e) =>
                              setDocRejectReasonById((prev) => ({
                                ...prev,
                                [d.id]: e.target.value,
                              }))
                            }
                            placeholder="Reason (e.g. Blurry scan, upload clear photo)..."
                            className="flex-1 min-w-[180px] min-h-[32px] rounded-lg border border-white/10 bg-[#181614] px-2.5 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={busyDocId === d.id}
                            onClick={() =>
                              handleVerifyDocument(
                                d.id,
                                'REJECTED',
                                docRejectReasonById[d.id]?.trim() ||
                                  'Document unclear — please re-upload a clear scan'
                              )
                            }
                            className="min-h-[32px] rounded-lg bg-red-500 px-3 text-[11px] font-bold text-white cursor-pointer"
                          >
                            Confirm Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Scenario Q&A Answers */}
              <div className="space-y-2 text-xs max-h-60 overflow-y-auto pr-1">
                <p className="font-bold text-stone-300">Scenario Responses</p>
                {[
                  ['Why BellisTrips', selectedApp.q_why_bellistrips],
                  ['Balance with studies', selectedApp.q_balance_schedule],
                  ['Customer unavailable', selectedApp.q_customer_unavailable],
                  ['Delayed order', selectedApp.q_delayed_order],
                  ['Missing item', selectedApp.q_missing_item],
                  ['Unhappy customer', selectedApp.q_unhappy_customer],
                  ['Good service meaning', selectedApp.q_good_service],
                ].map(([q, ans]) => (
                  <div key={q} className="rounded-xl bg-[#12100E] p-2.5">
                    <p className="font-semibold text-amber-300">{q}</p>
                    <p className="mt-0.5 text-stone-300">{ans || '—'}</p>
                  </div>
                ))}
              </div>

              {/* Admin Review Decision Box */}
              <div className="rounded-2xl border border-amber-500/30 bg-[#12100E] p-4 space-y-3 text-xs">
                <p className="font-bold text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-amber-400" />
                  Administrative Action
                </p>

                <select
                  value={reviewAction}
                  onChange={(e) => setReviewAction(e.target.value as typeof reviewAction)}
                  className="w-full min-h-[40px] rounded-xl border border-white/10 bg-[#181614] px-3 text-xs text-white focus:outline-none"
                >
                  <option value="UNDER_REVIEW">Mark Under Review</option>
                  <option value="INFO_REQUIRED">Request Additional Information / Docs</option>
                  <option value="INTERVIEW">Schedule Verification / Interview</option>
                  <option value="APPROVE">Approve Rider &amp; Unlock Rider Dashboard</option>
                  <option value="REJECT">Reject Application (Reason Required)</option>
                  <option value="ADD_NOTE">Add Internal Admin Note Only</option>
                </select>

                {reviewAction === 'INTERVIEW' && (
                  <input
                    type="datetime-local"
                    value={interviewScheduledAt}
                    onChange={(e) => setInterviewScheduledAt(e.target.value)}
                    className="w-full min-h-[40px] rounded-xl border border-white/10 bg-[#181614] px-3 text-xs text-white focus:outline-none"
                  />
                )}

                {reviewAction === 'REJECT' && (
                  <input
                    type="text"
                    value={rejectionCategory}
                    onChange={(e) => setRejectionCategory(e.target.value)}
                    placeholder="Rejection category"
                    className="w-full min-h-[40px] rounded-xl border border-white/10 bg-[#181614] px-3 text-xs text-white focus:outline-none"
                  />
                )}

                <textarea
                  rows={2}
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  placeholder={
                    reviewAction === 'INFO_REQUIRED'
                      ? 'Specify exactly what document or information the applicant must submit...'
                      : reviewAction === 'INTERVIEW'
                        ? 'Verification venue, time, and what documents to carry...'
                        : reviewAction === 'REJECT'
                          ? 'Clear rejection reason (at least 5 characters)...'
                          : 'Optional review note...'
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#181614] p-2.5 text-xs text-white focus:outline-none"
                />

                <button
                  type="button"
                  disabled={busyAppAction}
                  onClick={handleSubmitAppReview}
                  className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 font-extrabold text-[#12100E] cursor-pointer disabled:opacity-50"
                >
                  {busyAppAction ? 'Processing...' : `Execute ${reviewAction.replace(/_/g, ' ')}`}
                </button>
              </div>

              {/* Internal Notes for this Application */}
              {data.adminNotes.filter((n) => n.application_id === selectedApp.id).length > 0 && (
                <div className="space-y-1.5 text-xs">
                  <p className="font-bold text-stone-400">Internal Admin Notes</p>
                  {data.adminNotes
                    .filter((n) => n.application_id === selectedApp.id)
                    .map((n) => (
                      <div key={n.id} className="rounded-xl bg-[#12100E] p-2.5">
                        <p className="text-stone-200">{n.note}</p>
                        <p className="text-[10px] text-stone-500">
                          {n.author_name} · {new Date(n.created_at).toLocaleString()}
                        </p>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB B: ACTIVE RIDERS, DISPATCH & LEDGER PAYOUTS */}
      {subTab === 'fleet' && (
        <div className="space-y-6">
          <TopRidersLeaderboard riders={data.topRiders ?? []} variant="admin" />

          {/* Manual Order / Errand Dispatch Panel */}
          <form
            onSubmit={handleAssignOrder}
            className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4"
          >
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Send className="h-4 w-4 text-amber-400" />
              Dispatch Unassigned Order / Errand to Rider
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <select
                value={assignOrderId}
                onChange={(e) => setAssignOrderId(e.target.value)}
                className="min-h-[42px] rounded-xl border border-white/10 bg-[#12100E] px-3 text-white focus:outline-none"
              >
                <option value="">Select unassigned order ({dispatchableOrders.length})...</option>
                {dispatchableOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.order_number} · {o.order_type} → {o.delivery_location} (Fee KSh {o.delivery_fee})
                  </option>
                ))}
              </select>
              <select
                value={assignRiderId}
                onChange={(e) => setAssignRiderId(e.target.value)}
                className="min-h-[42px] rounded-xl border border-white/10 bg-[#12100E] px-3 text-white focus:outline-none"
              >
                <option value="">Select active rider ({activeRiders.length})...</option>
                {activeRiders.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.preferred_name} ({r.rider_code}) · {r.is_online ? 'ONLINE' : 'OFFLINE'} · {r.campus_zone}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busyFleet || !assignOrderId || !assignRiderId}
                className="min-h-[42px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 font-extrabold text-[#12100E] cursor-pointer disabled:opacity-45"
              >
                Dispatch Offer (4-Digit OTP)
              </button>
            </div>
          </form>

          {/* Approved Fleet Directory */}
          <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Users className="h-4 w-4 text-amber-400" />
              Rider Fleet ({data.riders.length})
            </h3>
            {data.riders.length === 0 ? (
              <p className="text-xs text-stone-400">No approved riders yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                {data.riders.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <AuthorizedDocPreview
                          docUrl={r.profile_photo_url || ''}
                          variant="avatar"
                          alt={r.preferred_name}
                          className="h-12 w-12 rounded-xl shrink-0 border border-white/10"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white text-sm truncate">
                              {r.preferred_name}
                            </span>
                            <span className="font-mono text-[11px] text-amber-400 shrink-0">
                              {r.rider_code}
                            </span>
                          </div>
                          <p className="text-stone-400 truncate">
                            {r.campus_zone} · {r.transport_mode} · {r.phone}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                          r.account_status !== 'ACTIVE'
                            ? 'bg-red-500/20 text-red-300'
                            : r.is_online
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-stone-700/40 text-stone-300'
                        }`}
                      >
                        {r.account_status !== 'ACTIVE'
                          ? r.account_status
                          : r.is_online
                            ? 'ONLINE'
                            : 'OFFLINE'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#181614] p-2.5 text-[11px] tabular-nums">
                      <div>
                        <p className="text-stone-400">Drops</p>
                        <p className="font-bold text-white">{r.completed_deliveries}</p>
                      </div>
                      <div>
                        <p className="text-stone-400">Rating</p>
                        <p className="font-bold text-amber-300">
                          {Number(r.rating_avg || 5).toFixed(1)} ★
                        </p>
                      </div>
                      <div>
                        <p className="text-stone-400">Earned (Paid)</p>
                        <p className="font-bold text-emerald-300">
                          KSh {r.lifetime_ksh ?? 0} ({r.paid_ksh ?? 0})
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setManageRiderId(manageRiderId === r.id ? null : r.id);
                        setManageReason('');
                      }}
                      className="text-[11px] font-bold text-amber-400 hover:underline cursor-pointer"
                    >
                      Manage Status / Warning / Suspension
                    </button>

                    {manageRiderId === r.id && (
                      <form
                        onSubmit={handleManageRider}
                        className="rounded-xl border border-amber-500/30 bg-[#181614] p-3 space-y-2"
                      >
                        <select
                          value={manageAction}
                          onChange={(e) =>
                            setManageAction(e.target.value as typeof manageAction)
                          }
                          className="w-full min-h-[36px] rounded-lg border border-white/10 bg-[#12100E] px-2.5 text-xs text-white"
                        >
                          <option value="WARNING">Issue Formal Warning</option>
                          <option value="PERFORMANCE_REVIEW">Log Performance Review</option>
                          <option value="DOCUMENT_REMINDER">Send Document Expiry Reminder</option>
                          <option value="SUSPEND">Temporarily Suspend Rider</option>
                          <option value="REACTIVATE">Reactivate Rider</option>
                          <option value="DEACTIVATE">Permanently Deactivate Rider</option>
                        </select>
                        <input
                          type="text"
                          value={manageReason}
                          onChange={(e) => setManageReason(e.target.value)}
                          placeholder="Documented reason (mandatory)..."
                          className="w-full min-h-[36px] rounded-lg border border-white/10 bg-[#12100E] px-2.5 text-xs text-white"
                        />
                        <button
                          type="submit"
                          disabled={busyFleet}
                          className="min-h-[34px] rounded-lg bg-amber-500 px-3 text-xs font-bold text-[#12100E] cursor-pointer"
                        >
                          Apply Action
                        </button>
                      </form>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Rider Earnings Payout Ledger */}
          <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Wallet className="h-4 w-4 text-amber-400" />
              Rider Earnings Approval &amp; Payouts
            </h3>
            {data.earningsTransactions.length === 0 ? (
              <p className="text-xs text-stone-400">No rider delivery payouts recorded yet.</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {data.earningsTransactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5"
                  >
                    <div>
                      <p className="font-bold text-white">
                        {tx.rider_name} ({tx.rider_code}) ·{' '}
                        <span className="font-mono text-amber-400">{tx.reference_code}</span> · KSh{' '}
                        {tx.amount_ksh}
                      </p>
                      <p className="text-stone-400">
                        {tx.notes} · Status:{' '}
                        <strong className="text-stone-200">{tx.status}</strong>
                        {tx.payment_reference ? ` · Ref: ${tx.payment_reference}` : ''}
                      </p>
                    </div>
                    {tx.status !== 'PAID' && tx.status !== 'REVERSED' && (
                      <div className="flex flex-wrap items-center gap-2">
                        {tx.status === 'PENDING' && (
                          <button
                            type="button"
                            disabled={busyFleet}
                            onClick={() => handleReviewEarning(tx.id, 'APPROVE')}
                            className="min-h-[34px] rounded-lg border border-blue-500/35 bg-blue-500/15 px-3 font-bold text-blue-200 cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        <input
                          type="text"
                          value={payRefByTx[tx.id] || ''}
                          onChange={(e) =>
                            setPayRefByTx((prev) => ({ ...prev, [tx.id]: e.target.value }))
                          }
                          placeholder="M-Pesa Ref"
                          className="min-h-[34px] w-28 rounded-lg border border-white/10 bg-[#181614] px-2.5 font-mono text-xs text-white"
                        />
                        <button
                          type="button"
                          disabled={busyFleet}
                          onClick={() => handleReviewEarning(tx.id, 'MARK_PAID')}
                          className="min-h-[34px] rounded-lg bg-emerald-500 px-3 font-bold text-[#0E0D0C] cursor-pointer"
                        >
                          Mark Paid
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Rider Incidents & Appeals Resolution */}
          {data.incidents.length > 0 && (
            <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-400" />
                Rider Warnings, Suspensions &amp; Appeals ({data.incidents.length})
              </h3>
              <div className="space-y-2.5 text-xs">
                {data.incidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-white">
                        {inc.rider_name} ({inc.rider_code}) — {inc.title}
                      </p>
                      <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        {inc.status}
                      </span>
                    </div>
                    <p className="text-stone-300">{inc.documented_reason}</p>
                    {inc.rider_appeal_text && (
                      <p className="rounded-xl bg-[#181614] p-2.5 text-amber-200">
                        <strong>Rider Appeal:</strong> {inc.rider_appeal_text}
                      </p>
                    )}
                    {inc.status === 'APPEALED' && (
                      <div className="flex flex-wrap gap-2">
                        <input
                          type="text"
                          value={resolveNoteByInc[inc.id] || ''}
                          onChange={(e) =>
                            setResolveNoteByInc((prev) => ({
                              ...prev,
                              [inc.id]: e.target.value,
                            }))
                          }
                          placeholder="Resolution decision notes..."
                          className="min-h-[36px] flex-1 min-w-[180px] rounded-lg border border-white/10 bg-[#181614] px-3 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleResolveIncident(inc.id, 'RESOLVED')}
                          className="min-h-[36px] rounded-lg bg-emerald-500 px-3 font-bold text-[#0E0D0C] cursor-pointer"
                        >
                          Resolve Appeal
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolveIncident(inc.id, 'DISMISSED')}
                          className="min-h-[36px] rounded-lg border border-white/15 px-3 text-stone-200 cursor-pointer"
                        >
                          Dismiss Notice
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB C: REAL RECRUITMENT ANALYTICS */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              ['Submitted Applications', String(data.analytics.totalApplications)],
              ['Applications This Week', String(data.analytics.applicationsThisWeek)],
              ['Approval Rate', `${data.analytics.approvalRate}%`],
              ['Rejection / Drafts', `${data.analytics.rejectionRate}% / ${data.analytics.draftCount}`],
            ].map(([label, val]) => (
              <div
                key={label}
                className="rounded-2xl border border-white/[0.08] bg-[#181614] p-4"
              >
                <p className="text-[11px] text-stone-400">{label}</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-white tabular-nums">
                  {val}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {(
              [
                ['By Delivery Zone', data.analytics.byZone],
                ['By Transport Capability', data.analytics.byTransport],
                ['By Institution / Student Status', data.analytics.byInstitution],
                ['By Campus / Locality', data.analytics.byCampus],
              ] as Array<[string, Array<{ label: string; count: number }>]>
            ).map(([title, rows]) => (
              <div
                key={title}
                className="rounded-2xl border border-white/[0.08] bg-[#181614] p-5 space-y-3"
              >
                <p className="font-display text-sm font-bold text-white">{title}</p>
                {rows.length === 0 ? (
                  <p className="text-stone-400">No submissions recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {rows.slice(0, 6).map((item) => (
                      <div key={item.label} className="flex items-center justify-between gap-2">
                        <span className="text-stone-300 truncate">{item.label}</span>
                        <span className="font-mono font-bold text-amber-400 tabular-nums">
                          {item.count}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB D: ADMIN-CONFIGURABLE RIDER SETTINGS */}
      {subTab === 'settings' && settingsDraft && (
        <div className="rounded-3xl border border-white/[0.08] bg-[#181614] p-6 space-y-5 text-xs">
          <h3 className="font-display text-base font-bold text-white">
            Recruitment, Compensation &amp; Notification Settings
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SettingRow
              label="Rider Recruitment Status"
              control={
                <button
                  type="button"
                  onClick={() =>
                    handleSaveSettingKey(
                      'rider_recruitment_open',
                      settingsDraft.recruitmentOpen ? 'false' : 'true'
                    )
                  }
                  className={`min-h-[38px] rounded-xl px-4 font-bold cursor-pointer ${
                    data.settings.recruitmentOpen
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                      : 'bg-red-500/20 text-red-300 border border-red-500/35'
                  }`}
                >
                  {data.settings.recruitmentOpen ? 'OPEN FOR APPLICATIONS' : 'PAUSED'}
                </button>
              }
            />
            <SettingRow
              label="Expected Review Timeline"
              control={
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={settingsDraft.reviewTimeline}
                    onChange={(e) =>
                      setSettingsDraft({ ...settingsDraft, reviewTimeline: e.target.value })
                    }
                    className="min-h-[38px] flex-1 rounded-xl border border-white/10 bg-[#12100E] px-3 text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveSettingKey('rider_review_timeline', settingsDraft.reviewTimeline)
                    }
                    className="min-h-[38px] rounded-xl bg-amber-500 px-3 font-bold text-[#12100E] cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              }
            />
            <SettingRow
              label="Inside Campus Base Rider Payout (KSh)"
              control={
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={settingsDraft.basePayInsideCampus}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        basePayInsideCampus: Number(e.target.value),
                      })
                    }
                    className="min-h-[38px] w-28 rounded-xl border border-white/10 bg-[#12100E] px-3 text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveSettingKey(
                        'rider_base_pay_inside_campus',
                        String(settingsDraft.basePayInsideCampus)
                      )
                    }
                    className="min-h-[38px] rounded-xl bg-amber-500 px-3 font-bold text-[#12100E] cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              }
            />
            <SettingRow
              label="Njokerio / Ahero Rider Payout (KSh)"
              control={
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={settingsDraft.basePayNjokerioAhero}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        basePayNjokerioAhero: Number(e.target.value),
                      })
                    }
                    className="min-h-[38px] w-28 rounded-xl border border-white/10 bg-[#12100E] px-3 text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveSettingKey(
                        'rider_base_pay_njokerio_ahero',
                        String(settingsDraft.basePayNjokerioAhero)
                      )
                    }
                    className="min-h-[38px] rounded-xl bg-amber-500 px-3 font-bold text-[#12100E] cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              }
            />
            <SettingRow
              label="Tatton Rider Payout (KSh)"
              control={
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={settingsDraft.basePayTatton}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        basePayTatton: Number(e.target.value),
                      })
                    }
                    className="min-h-[38px] w-28 rounded-xl border border-white/10 bg-[#12100E] px-3 text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveSettingKey(
                        'rider_base_pay_tatton',
                        String(settingsDraft.basePayTatton)
                      )
                    }
                    className="min-h-[38px] rounded-xl bg-amber-500 px-3 font-bold text-[#12100E] cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              }
            />
            <SettingRow
              label="Offer Countdown Window (Seconds)"
              control={
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={settingsDraft.offerTimeoutSeconds}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        offerTimeoutSeconds: Number(e.target.value),
                      })
                    }
                    className="min-h-[38px] w-28 rounded-xl border border-white/10 bg-[#12100E] px-3 text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveSettingKey(
                        'rider_offer_timeout_seconds',
                        String(settingsDraft.offerTimeoutSeconds)
                      )
                    }
                    className="min-h-[38px] rounded-xl bg-amber-500 px-3 font-bold text-[#12100E] cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <SettingRow
              label="WhatsApp Business Notification Channel (Optional)"
              control={
                <button
                  type="button"
                  onClick={() =>
                    handleSaveSettingKey(
                      'rider_notifications_whatsapp_enabled',
                      data.settings.whatsappEnabled ? 'false' : 'true'
                    )
                  }
                  className="min-h-[36px] rounded-xl border border-white/15 bg-[#12100E] px-4 font-bold text-stone-200 cursor-pointer"
                >
                  {data.settings.whatsappEnabled ? 'Enabled (Uses WHATSAPP_BUSINESS_TOKEN)' : 'Disabled'}
                </button>
              }
            />
            <SettingRow
              label="Native Web Push (VAPID · Zero FCM Key Needed)"
              control={
                <button
                  type="button"
                  onClick={() =>
                    handleSaveSettingKey(
                      'rider_notifications_web_push_enabled',
                      data.settings.webPushEnabled !== false ? 'false' : 'true'
                    )
                  }
                  className={`min-h-[36px] rounded-xl border px-4 font-bold cursor-pointer ${
                    data.settings.webPushEnabled !== false
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-white/15 bg-[#12100E] text-stone-300'
                  }`}
                >
                  {data.settings.webPushEnabled !== false
                    ? 'Active (Auto-VAPID + Service Worker)'
                    : 'Paused'}
                </button>
              }
            />
          </div>
        </div>
      )}
    </div>
  );
};

function SettingRow({ label, control }: { label: string; control: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5 space-y-2">
      <p className="font-semibold text-stone-300">{label}</p>
      <div>{control}</div>
    </div>
  );
}
