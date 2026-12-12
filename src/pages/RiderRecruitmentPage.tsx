import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Bike,
  CheckCircle2,
  ChevronDown,
  Clock,
  Footprints,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  Truck,
  Wallet,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { RiderApplicationForm } from '../components/RiderApplicationForm';
import { TopRidersLeaderboard } from '../components/TopRidersLeaderboard';
import { VerifiedPaymentAlert } from '../components/VerifiedPaymentAlert';
import type {
  AuthUser,
  RiderApplication,
  RiderSettings,
  TopRiderLeaderboardEntry,
} from '../types/bellis';
import { RiderApplicantTrackerPage } from './RiderApplicantTrackerPage';

interface RiderRecruitmentPageProps {
  user: AuthUser | null;
  campusZones: string[];
  refreshTick: number;
  onRequireAuth: () => void;
  onOpenRiderDashboard: () => void;
}

const DEFAULT_SETTINGS: RiderSettings = {
  recruitmentOpen: true,
  reviewTimeline: '24–48 hours',
  basePayInsideCampus: 30,
  basePayNjokerioAhero: 40,
  basePayTatton: 50,
  offCampusSharePercent: 75,
  offerTimeoutSeconds: 180,
  minAge: 18,
  requiredDocsNote:
    'Profile photo required; National ID / Passport (18+); valid Driving Licence for motorcycle riders; optional Student ID for campus zone priority.',
  eligibilityNote:
    'Open to Egerton university, college, TVET students and responsible community youth aged 18+.',
  whatsappEnabled: false,
  fcmEnabled: false,
};

const FAQS = [
  {
    q: 'Do I need a motorcycle to deliver for BellisTrips?',
    a: 'No! Walking runners and cyclists handle a huge share of inside-campus hostel & lecture-hall deliveries around Egerton. Licensed motorcycles and other approved transport handle longer Njokerio, Ahero, and off-campus trips.',
  },
  {
    q: 'Can I apply if I am not currently a university student?',
    a: 'Yes. While many BellisTrips riders are Egerton students earning between lectures, responsible community youth aged 18+ who know Njoro, Njokerio, and Tatton are warmly welcome to apply.',
  },
  {
    q: 'How do rider payouts work and are they separate from food totals?',
    a: 'Every completed delivery credits a clear, auditable rider delivery payout directly to your Rider Earnings Ledger based on delivery distance and zone — completely separate from meal prices.',
  },
  {
    q: 'Does choosing my weekly availability lock me into fixed shifts?',
    a: 'No. Your weekly availability selector helps our campus dispatch know when you usually deliver. You remain in full control using the Online/Offline toggle inside your Rider Dashboard.',
  },
];

export const RiderRecruitmentPage: React.FC<RiderRecruitmentPageProps> = ({
  user,
  campusZones,
  refreshTick,
  onRequireAuth,
  onOpenRiderDashboard,
}) => {
  const [view, setView] = useState<'overview' | 'apply' | 'tracker'>('overview');
  const [resubmitMode, setResubmitMode] = useState(false);
  const [settings, setSettings] = useState<RiderSettings>(DEFAULT_SETTINGS);
  const [topRiders, setTopRiders] = useState<TopRiderLeaderboardEntry[]>([]);
  const [application, setApplication] = useState<RiderApplication | null>(null);
  const [isApprovedRider, setIsApprovedRider] = useState(false);
  const [loading, setLoading] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  const loadRecruitmentState = useCallback(async () => {
    setLoading(true);
    try {
      const pub = await apiRequest<{
        settings: RiderSettings;
        topRiders?: TopRiderLeaderboardEntry[];
      }>('/api/riders/recruitment-info');
      setSettings(pub.settings);
      setTopRiders(pub.topRiders ?? []);
      if (user) {
        const me = await apiRequest<{
          application: RiderApplication | null;
          isApprovedRider: boolean;
          settings: RiderSettings;
        }>('/api/riders/application/me');
        setApplication(me.application);
        setIsApprovedRider(me.isApprovedRider);
        setSettings(me.settings);
      } else {
        setApplication(null);
        setIsApprovedRider(false);
      }
    } catch {
      // Keep graceful defaults
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadRecruitmentState();
  }, [loadRecruitmentState, refreshTick]);

  const handleApplyClick = () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    if (application && ['SUBMITTED', 'UNDER_REVIEW', 'INTERVIEW', 'APPROVED'].includes(application.status)) {
      setView('tracker');
      return;
    }
    setResubmitMode(application?.status === 'INFO_REQUIRED');
    setView('apply');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12 space-y-8">
      {/* Top Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setView('overview')}
            className={`min-h-[40px] rounded-xl px-4 text-xs font-bold cursor-pointer ${
              view === 'overview'
                ? 'bg-amber-500 text-[#12100E]'
                : 'border border-white/10 bg-[#181614] text-stone-300 hover:text-white'
            }`}
          >
            Recruitment Overview
          </button>
          <button
            type="button"
            onClick={handleApplyClick}
            className={`min-h-[40px] rounded-xl px-4 text-xs font-bold cursor-pointer ${
              view === 'apply'
                ? 'bg-amber-500 text-[#12100E]'
                : 'border border-white/10 bg-[#181614] text-stone-300 hover:text-white'
            }`}
          >
            {application?.status === 'DRAFT' ? 'Continue Application' : 'Apply as a Rider'}
          </button>
          {user && application && (
            <button
              type="button"
              onClick={() => setView('tracker')}
              className={`min-h-[40px] rounded-xl px-4 text-xs font-bold cursor-pointer ${
                view === 'tracker'
                  ? 'bg-amber-500 text-[#12100E]'
                  : 'border border-white/10 bg-[#181614] text-stone-300 hover:text-white'
              }`}
            >
              Track Application ({application.status.replace(/_/g, ' ')})
            </button>
          )}
        </div>

        {isApprovedRider && (
          <button
            type="button"
            onClick={onOpenRiderDashboard}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-400 px-4 text-xs font-extrabold text-[#0E0D0C] cursor-pointer whitespace-nowrap"
          >
            <Truck className="h-4 w-4" />
            Open Rider Dashboard
          </button>
        )}
      </div>

      {view === 'overview' && (
        <>
          {/* Hero Recruitment Section */}
          <section className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#161412]">
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <p className="font-mono text-xs font-bold uppercase tracking-widest text-amber-400">
                    BellisTrips Campus Fleet · Egerton &amp; Njoro
                  </p>
                  <h1 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-5xl leading-[1.08]">
                    BECOME A BELLISTRIPS RIDER
                  </h1>
                  <p className="text-base font-semibold text-amber-300 sm:text-lg">
                    &ldquo;Earn while you study. Deliver with purpose. Be part of the BellisTrips
                    movement.&rdquo;
                  </p>
                  <p className="text-sm text-stone-300 leading-relaxed max-w-xl">
                    Join our growing community of campus delivery riders and runners. Enjoy
                    flexible opportunities, earn from deliveries and gain valuable work experience
                    while serving your campus and community.
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    {settings.recruitmentOpen ? (
                      <button
                        type="button"
                        onClick={handleApplyClick}
                        className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-6 text-sm font-extrabold text-[#12100E] shadow-lg shadow-amber-500/20 hover:brightness-105 cursor-pointer"
                      >
                        <span>
                          {application?.status === 'DRAFT'
                            ? 'Resume Rider Application'
                            : application && application.status !== 'WITHDRAWN' && application.status !== 'REJECTED'
                              ? 'View My Application'
                              : 'Apply as a Rider'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    ) : (
                      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-200">
                        Recruitment applications are temporarily paused. Check back soon.
                      </div>
                    )}

                    {user && application && (
                      <button
                        type="button"
                        onClick={() => setView('tracker')}
                        className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-white/15 bg-[#1E1B18] px-5 text-xs font-bold text-white hover:border-amber-500/40 cursor-pointer"
                      >
                        Track Status
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-stone-400 pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-amber-400" />
                      Expected review: <strong className="text-stone-200">{settings.reviewTimeline}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Footprints className="h-3.5 w-3.5 text-amber-400" />
                      Walking, Bicycle &amp; Motorcycle welcome
                    </span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 relative min-h-[240px] lg:min-h-[380px]">
                <img
                  src="/images/riders/hero_campus_riders.jpg"
                  alt="BellisTrips campus cyclist delivering across Egerton"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#161412] via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#161412] lg:via-[#161412]/10" />
              </div>
            </div>
          </section>

          {/* Key Payout & Flexibility Strip */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              {
                icon: Wallet,
                title: `KSh ${settings.basePayInsideCampus}–${settings.basePayTatton}+ per Campus Drop`,
                desc: `Transparent per-zone rider payouts (${settings.offCampusSharePercent}% off-campus delivery fee share) tracked in a dedicated Rider Earnings Ledger.`,
              },
              {
                icon: Clock,
                title: 'Study-First Schedule',
                desc: 'Go Online only when free between lectures or on weekends. Never miss CATs or practicals.',
              },
              {
                icon: ShieldCheck,
                title: 'OTP-Verified Handoff',
                desc: 'Every assigned delivery uses a 4-digit customer Delivery OTP so every completed drop is protected and credited cleanly.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-white/[0.08] bg-[#181614] p-5 space-y-2"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h2 className="font-display text-base font-bold text-white">{item.title}</h2>
                  <p className="text-xs text-stone-400 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </section>

          <VerifiedPaymentAlert audience="rider" />

          {/* Weekly Top Riders Leaderboard */}
          <TopRidersLeaderboard
            riders={topRiders}
            variant="recruitment"
            onApplyClick={settings.recruitmentOpen ? handleApplyClick : undefined}
          />

          {/* How It Works + Benefits Showcase */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7 rounded-3xl border border-white/[0.08] bg-[#181614] p-6 space-y-5">
              <div>
                <h2 className="font-display text-xl font-extrabold text-white">How It Works</h2>
                <p className="mt-1 text-xs text-stone-400">
                  Clear, fair onboarding from registration to your first verified delivery payout.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  {
                    step: '01',
                    title: 'Apply Online in Minutes',
                    text: 'Complete our mobile-friendly 8-step application from your phone and upload basic ID verification.',
                  },
                  {
                    step: '02',
                    title: `Fast Review (${settings.reviewTimeline})`,
                    text: 'Track every stage live (`Submitted` → `Under Review` → `Interview` → `Approved`) right inside BellisTrips.',
                  },
                  {
                    step: '03',
                    title: 'Go Online on Your Terms',
                    text: 'Toggle Online inside your Rider Dashboard to receive timed delivery offers with pickup, destination, and payout upfront.',
                  },
                  {
                    step: '04',
                    title: 'Deliver & Track Earnings',
                    text: 'Confirm drop-offs with the customer’s 4-digit OTP and monitor pending, approved, and paid M-Pesa payouts.',
                  },
                ].map((s) => (
                  <div
                    key={s.step}
                    className="rounded-2xl border border-white/[0.06] bg-[#12100E] p-4 space-y-1.5"
                  >
                    <span className="font-mono text-xs font-bold text-amber-400">STEP {s.step}</span>
                    <h3 className="text-sm font-bold text-white">{s.title}</h3>
                    <p className="text-xs text-stone-400 leading-relaxed">{s.text}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 overflow-hidden rounded-3xl border border-white/[0.08] bg-[#181614] flex flex-col">
              <div className="h-52 w-full overflow-hidden">
                <img
                  src="/images/riders/runner_campus.jpg"
                  alt="BellisTrips student runner delivering campus meals"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="p-6 flex-1 space-y-4">
                <h2 className="font-display text-lg font-extrabold text-white flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  Rider Benefits &amp; Eligibility
                </h2>
                <p className="text-xs text-stone-300 leading-relaxed">{settings.eligibilityNote}</p>
                <ul className="space-y-2 text-xs text-stone-300">
                  {[
                    `Aged ${settings.minAge}+ (Kenyan National ID or approved ID document)`,
                    'Students (University, College, TVET) & community youth welcome',
                    'Smartphone with WhatsApp & reliable data connection',
                    'Walking, cycling, or licensed & insured motorcycle transport',
                  ].map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
                <p className="rounded-xl border border-white/[0.06] bg-[#12100E] p-3 text-[11px] text-stone-400 leading-relaxed">
                  <strong className="text-stone-200">Documents Note:</strong> {settings.requiredDocsNote}
                </p>
              </div>
            </div>
          </section>

          {/* Transport Modes & FAQ */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 rounded-3xl border border-white/[0.08] bg-[#181614] p-6 space-y-4">
              <h2 className="font-display text-lg font-extrabold text-white flex items-center gap-2">
                <GraduationCap className="h-5 w-5 text-amber-400" />
                Ways You Can Deliver
              </h2>
              <div className="space-y-3 text-xs">
                {[
                  {
                    icon: Footprints,
                    name: 'Campus Foot Runners',
                    text: 'Ideal for students walking between Hollywood, Buruburu, Taifa, Mama Ngina, Maringo, and lecture halls.',
                  },
                  {
                    icon: Bike,
                    name: 'Bicycle Riders',
                    text: 'Quick zero-fuel campus & Njokerio trips with lower physical effort and fast turnaround.',
                  },
                  {
                    icon: Truck,
                    name: 'Licensed Motorcycle Riders',
                    text: 'Higher-earning Ahero, Tatton, and off-campus runs (valid driving licence & helmet required).',
                  },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <div
                      key={m.name}
                      className="flex items-start gap-3 rounded-2xl border border-white/[0.06] bg-[#12100E] p-3.5"
                    >
                      <Icon className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold text-white">{m.name}</p>
                        <p className="mt-0.5 text-stone-400">{m.text}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7 rounded-3xl border border-white/[0.08] bg-[#181614] p-6 space-y-3">
              <h2 className="font-display text-lg font-extrabold text-white">
                Frequently Asked Questions
              </h2>
              <div className="space-y-2.5">
                {FAQS.map((item, idx) => {
                  const open = openFaqIdx === idx;
                  return (
                    <div
                      key={item.q}
                      className="rounded-2xl border border-white/[0.08] bg-[#12100E] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setOpenFaqIdx(open ? null : idx)}
                        className="flex w-full items-center justify-between gap-3 p-4 text-left text-xs font-bold text-white cursor-pointer"
                      >
                        <span>{item.q}</span>
                        <ChevronDown
                          className={`h-4 w-4 text-amber-400 shrink-0 transition-transform ${
                            open ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {open && (
                        <div className="border-t border-white/[0.06] px-4 py-3 text-xs text-stone-300 leading-relaxed">
                          {item.a}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}

      {view === 'apply' && user && (
        <RiderApplicationForm
          user={user}
          campusZones={campusZones}
          settings={settings}
          existingApplication={application}
          resubmitMode={resubmitMode}
          onSaved={(updated) => setApplication(updated)}
          onSubmitted={(submitted) => {
            setApplication(submitted);
            setResubmitMode(false);
          }}
          onOpenTracker={() => setView('tracker')}
        />
      )}

      {view === 'tracker' && user && application && (
        <RiderApplicantTrackerPage
          application={application}
          settings={settings}
          isApprovedRider={isApprovedRider}
          onApplicationUpdated={(updated) => setApplication(updated)}
          onContinueDraft={() => {
            setResubmitMode(false);
            setView('apply');
          }}
          onResubmitInfo={() => {
            setResubmitMode(true);
            setView('apply');
          }}
          onOpenRiderDashboard={onOpenRiderDashboard}
          onStartNewApplication={() => {
            setApplication(null);
            setResubmitMode(false);
            setView('apply');
          }}
        />
      )}

      {loading && view === 'tracker' && !application && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#181614] p-8 text-center text-xs text-stone-400">
          Loading rider recruitment details...
        </div>
      )}
    </div>
  );
};
