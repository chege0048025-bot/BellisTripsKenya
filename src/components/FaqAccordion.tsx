import React, { useId, useState } from 'react';
import { ArrowRight, ChevronDown, HelpCircle } from 'lucide-react';
import type { AppTab, PricingConfig } from '../types/bellis';

type FaqCategory = 'all' | 'delivery' | 'payments' | 'rewards';

interface FaqItem {
  id: string;
  category: Exclude<FaqCategory, 'all'>;
  categoryLabel: string;
  question: string;
  answer: string;
  actionLabel?: string;
  actionTab?: AppTab;
}

interface FaqAccordionProps {
  pricingConfig?: PricingConfig;
  title?: string;
  subtitle?: string;
  onNavigate?: (tab: AppTab) => void;
  showHelpLink?: boolean;
}

const CATEGORY_TABS: Array<{ id: FaqCategory; label: string }> = [
  { id: 'all', label: 'All Topics' },
  { id: 'delivery', label: 'Delivery Policies' },
  { id: 'payments', label: 'Verified Payments' },
  { id: 'rewards', label: 'Points & Orders' },
];

export const FaqAccordion: React.FC<FaqAccordionProps> = ({
  pricingConfig,
  title = 'Campus Delivery & Payment FAQs',
  subtitle = 'Clear answers on Egerton delivery rates, hostel handovers, and verified payment channels.',
  onNavigate,
  showHelpLink = false,
}) => {
  const baseId = useId();
  const [activeCategory, setActiveCategory] = useState<FaqCategory>('all');
  const [openId, setOpenId] = useState<string | null>('verified-channels');

  const insideFee = pricingConfig?.insideCampusFee ?? 40;
  const standardFee = pricingConfig?.njokerioAheroStandardFee ?? 50;
  const tattonFee = pricingConfig?.tattonFee ?? 65;
  const perKmRate = pricingConfig?.offCampusPerKmRate ?? 40;

  const items: FaqItem[] = [
    {
      id: 'verified-channels',
      category: 'payments',
      categoryLabel: 'Verified Payments',
      question: 'Which payment accounts are officially verified for BellisTrips delivery fees?',
      answer:
        'Only two official channels are verified for all BellisTrips orders and rider fees: Equity Bank Account 290404 or Lipa na M-Pesa Paybill 247247, Account No 290404. Cash on Delivery is also available at checkout. Never send delivery fees to unverified personal mobile numbers.',
      actionLabel: 'Open Verified Payments',
      actionTab: 'payments',
    },
    {
      id: 'delivery-pricing',
      category: 'delivery',
      categoryLabel: 'Delivery Policies',
      question: 'How are campus and hostel delivery fees calculated?',
      answer: `Inside-campus deliveries and errands (Lecture Halls, Library, Gates) are KSh ${insideFee} flat. Deliveries from Njokerio and Ahero kitchens to campus hostels are KSh ${standardFee}, except Tatton Hostels at KSh ${tattonFee} due to distance. Off-campus to off-campus trips are billed at KSh ${perKmRate} per kilometre.`,
      actionLabel: 'Explore Errands & Zones',
      actionTab: 'errands',
    },
    {
      id: 'hostel-handover',
      category: 'delivery',
      categoryLabel: 'Delivery Policies',
      question: 'Why are Block, Room, and a 4-digit OTP required for hostel deliveries?',
      answer:
        'Providing your exact Hostel, Block, and Room number lets riders deliver directly to your door without guesswork. Each order generates a private 4-digit Delivery OTP inside My Orders — only share this code with your assigned rider when your meal or errand arrives safely.',
      actionLabel: 'View My Orders',
      actionTab: 'orders',
    },
    {
      id: 'loyalty-friend-pass',
      category: 'rewards',
      categoryLabel: 'Points & Orders',
      question: 'How do loyalty points and the KSh 30 Friend Pass referral code work?',
      answer:
        'Every delivered order adds +5 pending points, and sharing your personal Friend Pass code gives a friend KSh 30 instant checkout discount (min order KSh 150) while earning you +15 pending points once their first delivery completes. Approved balances convert into meal discount vouchers.',
      actionLabel: 'Open Rewards Wallet',
      actionTab: 'rewards',
    },
    {
      id: 'payment-safety',
      category: 'payments',
      categoryLabel: 'Verified Payments',
      question: 'Can I confirm my payment status or switch between M-Pesa and Cash on Delivery?',
      answer:
        'Yes. You can set your preferred default method in Account Preferences, choose M-Pesa Express or Cash on Delivery at checkout, and inspect real-time settlement status (Pending, Paid, or COD Due) under My Orders or the dedicated Payments tab.',
      actionLabel: 'Check Payment Channels',
      actionTab: 'payments',
    },
    {
      id: 'group-orders',
      category: 'rewards',
      categoryLabel: 'Points & Orders',
      question: 'How does live Group Order split billing calculate delivery fees?',
      answer:
        'When ordering with roommates via a shared Group Order link, items from the same kitchen share one single zone delivery fee automatically split either by each person’s share (Itemized) or evenly across all participants (Equal Split).',
      actionLabel: 'Start a Group Order',
      actionTab: 'group',
    },
  ];

  const visibleItems =
    activeCategory === 'all' ? items : items.filter((item) => item.category === activeCategory);

  const toggleItem = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <section
      aria-label={title}
      className="rounded-3xl border border-white/[0.08] bg-[#161412] overflow-hidden"
    >
      {/* Header + Category Filter Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.08] px-6 py-5 sm:px-7">
        <div className="max-w-xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
            <HelpCircle className="h-3.5 w-3.5 shrink-0" />
            <span>Campus Policy &amp; Payment Guide</span>
          </div>
          <h2 className="mt-1 font-display text-xl font-extrabold text-white sm:text-2xl">
            {title}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-stone-400 sm:text-sm">
            {subtitle}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Filter FAQ topics"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-[#100F0D] p-1"
        >
          {CATEGORY_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeCategory === tab.id}
              onClick={() => {
                setActiveCategory(tab.id);
                const firstMatch =
                  tab.id === 'all'
                    ? items[0]?.id
                    : items.find((i) => i.category === tab.id)?.id;
                if (firstMatch) setOpenId(firstMatch);
              }}
              className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeCategory === tab.id
                  ? 'bg-amber-500 text-[#12100E]'
                  : 'text-stone-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Accordion Rows Separated by Subtle Hairlines */}
      <div className="divide-y divide-white/[0.06]">
        {visibleItems.map((item) => {
          const isOpen = openId === item.id;
          const buttonId = `${baseId}-btn-${item.id}`;
          const panelId = `${baseId}-panel-${item.id}`;

          return (
            <div key={item.id} className="transition-colors hover:bg-white/[0.015]">
              <button
                id={buttonId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleItem(item.id)}
                className="flex w-full items-center justify-between gap-4 px-6 py-4.5 text-left sm:px-7 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-500"
              >
                <div className="min-w-0 space-y-1">
                  <span className="block text-[11px] font-medium text-amber-400/90">
                    {item.categoryLabel}
                  </span>
                  <span className="block font-display text-sm font-bold text-white sm:text-base">
                    {item.question}
                  </span>
                </div>
                <ChevronDown
                  aria-hidden="true"
                  className={`h-4.5 w-4.5 shrink-0 text-stone-400 transition-transform duration-150 ${
                    isOpen ? 'rotate-180 text-amber-400' : ''
                  }`}
                />
              </button>

              {isOpen && (
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  className="px-6 pb-5 pt-0.5 sm:px-7"
                >
                  <p className="max-w-3xl text-xs leading-relaxed text-stone-300 sm:text-sm">
                    {item.answer}
                  </p>
                  {onNavigate && item.actionTab && item.actionLabel && (
                    <button
                      type="button"
                      onClick={() => onNavigate(item.actionTab!)}
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-amber-400 hover:underline cursor-pointer"
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer Link to Dedicated Help Center */}
      {showHelpLink && onNavigate && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#12100E] px-6 py-4 sm:px-7">
          <p className="text-xs text-stone-400">
            Need direct assistance with an active order, delivery OTP, or account check?
          </p>
          <button
            type="button"
            onClick={() => onNavigate('help')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open Help &amp; Support Center</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </section>
  );
};
