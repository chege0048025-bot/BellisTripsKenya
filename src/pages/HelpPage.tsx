import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Headphones,
  MessageSquarePlus,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../api/client';
import { FaqAccordion } from '../components/FaqAccordion';
import { VerifiedPaymentAlert } from '../components/VerifiedPaymentAlert';
import type { AppTab, AuthUser, PricingConfig, SupportTicket } from '../types/bellis';

interface HelpPageProps {
  user: AuthUser | null;
  pricingConfig?: PricingConfig;
  onNavigate: (tab: AppTab) => void;
  onRequireAuth: () => void;
}

export const HelpPage: React.FC<HelpPageProps> = ({
  user,
  pricingConfig,
  onNavigate,
  onRequireAuth,
}) => {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketOrder, setTicketOrder] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');
  const [ticketFeedback, setTicketFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!user) {
      setTickets([]);
      return;
    }
    apiRequest<{ tickets: SupportTicket[] }>('/api/support')
      .then((res) => setTickets(res.tickets))
      .catch(() => {});
  }, [user]);

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    setTicketFeedback(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/support', {
        method: 'POST',
        body: JSON.stringify({
          subject: ticketSubject,
          orderNumber: ticketOrder,
          message: ticketMessage,
        }),
      });
      setTicketSubject('');
      setTicketOrder('');
      setTicketMessage('');
      setTicketFeedback({
        ok: true,
        text: 'Support request submitted. Our Egerton dispatch desk (0748 088 655) will respond shortly.',
      });
      const refreshed = await apiRequest<{ tickets: SupportTicket[] }>('/api/support');
      setTickets(refreshed.tickets);
    } catch (err) {
      setTicketFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to send support request.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-6 sm:px-6 lg:pb-12 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <p className="text-xs font-semibold text-amber-400">BellisTrips Support Desk</p>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-white sm:text-3xl">
            Help Center, Campus Policies &amp; Payments
          </h1>
          <p className="mt-1 text-xs text-stone-400 sm:text-sm">
            Review Egerton delivery rules, confirm verified Equity Bank and M-Pesa channels, or contact campus dispatch.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#161412] px-4 py-2.5 text-xs">
            <Phone className="h-4 w-4 text-amber-400 shrink-0" />
            <div>
              <span className="block font-semibold text-white">Dispatch Hotline</span>
              <span className="block font-mono text-amber-300 tabular-nums">
                0748 088 655 · 7:00 AM – 11:30 PM
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('payments')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-500 px-4 py-2 text-xs font-extrabold text-[#12100E] hover:brightness-105 transition-all whitespace-nowrap cursor-pointer"
          >
            <CreditCard className="h-4 w-4" />
            <span>Verified Payments</span>
          </button>
        </div>
      </div>

      {/* Interactive FAQ Accordion */}
      <FaqAccordion
        pricingConfig={pricingConfig}
        onNavigate={onNavigate}
        title="Frequently Asked Questions"
        subtitle="Expand any question below for verified payment instructions, hostel delivery pricing, and OTP handover steps."
      />

      {/* Official Payment Channel Reminder */}
      <VerifiedPaymentAlert audience={user?.role === 'rider' ? 'rider' : 'client'} />

      {/* Direct Support Ticket Desk */}
      <section
        aria-label="Submit support ticket"
        className="grid grid-cols-1 gap-6 lg:grid-cols-12"
      >
        <div className="lg:col-span-5 rounded-3xl border border-white/[0.08] bg-[#161412] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Headphones className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-extrabold text-white">Campus Support Desk</h2>
              <p className="text-xs text-stone-400">Fast resolution for orders, OTPs &amp; rider handoffs</p>
            </div>
          </div>

          <div className="space-y-3 border-t border-white/[0.08] pt-4 text-xs leading-relaxed text-stone-300">
            <p>
              For urgent delivery updates, include your order number (for example{' '}
              <span className="font-mono text-amber-300">BT-2026-1001</span>) so our Njoro dispatch desk can trace your kitchen and rider immediately.
            </p>
            <div className="flex items-center gap-2 text-stone-400">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>All payment disputes are verified against Equity Bank 290404 &amp; Paybill 247247 records.</span>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 border-t border-white/[0.08] pt-4 text-xs font-semibold">
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="inline-flex items-center gap-1 text-amber-400 hover:underline cursor-pointer"
            >
              <span>Check My Orders</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="inline-flex items-center gap-1 text-stone-300 hover:text-white cursor-pointer"
            >
              <span>Account Settings</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-3xl border border-white/[0.08] bg-[#161412] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="h-4.5 w-4.5 text-amber-400" />
            <h2 className="font-display text-lg font-extrabold text-white">
              Report an Issue or Ask Support
            </h2>
          </div>

          {!user ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#12100E] p-5 text-center space-y-3">
              <p className="text-xs text-stone-300">
                Sign in to submit tracked support tickets and view live replies from BellisTrips dispatch.
              </p>
              <button
                type="button"
                onClick={onRequireAuth}
                className="rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-extrabold text-[#12100E] cursor-pointer"
              >
                Sign In to Contact Support
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitTicket} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="help-subject" className="block text-xs font-medium text-stone-300">
                    Subject
                  </label>
                  <input
                    id="help-subject"
                    type="text"
                    required
                    value={ticketSubject}
                    onChange={(e) => setTicketSubject(e.target.value)}
                    placeholder="e.g., Rider ETA or Payment check"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="help-order" className="block text-xs font-medium text-stone-300">
                    Order # (optional)
                  </label>
                  <input
                    id="help-order"
                    type="text"
                    value={ticketOrder}
                    onChange={(e) => setTicketOrder(e.target.value)}
                    placeholder="e.g., BT-2026-1001"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="help-msg" className="block text-xs font-medium text-stone-300">
                  Message
                </label>
                <textarea
                  id="help-msg"
                  rows={3}
                  required
                  value={ticketMessage}
                  onChange={(e) => setTicketMessage(e.target.value)}
                  placeholder="Describe how our campus support desk can assist you..."
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>

              {ticketFeedback && (
                <p
                  role={ticketFeedback.ok ? 'status' : 'alert'}
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    ticketFeedback.ok ? 'text-emerald-400' : 'text-red-300'
                  }`}
                >
                  {ticketFeedback.ok && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                  <span>{ticketFeedback.text}</span>
                </p>
              )}

              <div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] rounded-xl bg-amber-500 px-5 text-xs font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Submitting...' : 'Submit Support Ticket'}
                </button>
              </div>
            </form>
          )}

          {tickets.length > 0 && (
            <div className="space-y-2.5 border-t border-white/[0.08] pt-4">
              <p className="text-xs font-bold text-stone-300">Your Support Requests</p>
              <div className="space-y-2">
                {tickets.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.06] bg-[#12100E] px-4 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-white">{t.subject}</p>
                      <p className="mt-0.5 text-[11px] text-stone-400">{t.message}</p>
                    </div>
                    <span className="text-[11px] font-bold text-amber-400 shrink-0">
                      {t.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
