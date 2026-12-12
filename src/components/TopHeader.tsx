import React from 'react';
import { Bell, Bike, ChevronDown, MapPin, ShieldCheck, ShoppingBag, User, WifiOff } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import type { AppTab, AuthUser } from '../types/bellis';

interface TopHeaderProps {
  user: AuthUser | null;
  campusLocation: string;
  campusZones: string[];
  onChangeCampus: (zone: string) => void;
  activeTab: AppTab;
  onNavigate: (tab: AppTab) => void;
  unreadCount: number;
  cartCount: number;
  wsConnected?: boolean;
  isOnline?: boolean;
  onOpenCart: () => void;
  onOpenAuth: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  user,
  campusLocation,
  campusZones,
  onChangeCampus,
  activeTab,
  onNavigate,
  unreadCount,
  cartCount,
  wsConnected = false,
  isOnline = true,
  onOpenCart,
  onOpenAuth,
}) => {
  const isStaff = Boolean(
    user &&
      user.email.trim().toLowerCase() === 'simonkaranjac@gmail.com' &&
      user.role !== 'customer' &&
      user.role !== 'rider'
  );
  const isApprovedRider = user?.role === 'rider';

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0E0D0C]/92 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        {/* Left: BellisTrips Brand + Campus Location Picker */}
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-500"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-sm font-extrabold text-[#12100E] shadow-sm shadow-amber-500/20">
              BT
            </span>
            <span className="font-display text-lg font-extrabold tracking-tight text-white">
              Bellis<span className="text-amber-400">Trips</span>
            </span>
          </button>

          <div className="hidden sm:flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#181614] px-3 py-1.5">
            <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <label htmlFor="campus-selector" className="sr-only">
              Delivery campus or location
            </label>
            <select
              id="campus-selector"
              value={campusLocation}
              onChange={(e) => onChangeCampus(e.target.value)}
              className="appearance-none bg-transparent text-xs font-medium text-stone-200 focus:outline-none cursor-pointer pr-1"
            >
              {campusZones.map((zone) => (
                <option key={zone} value={zone} className="bg-[#181614] text-white">
                  {zone}
                </option>
              ))}
            </select>
            <ChevronDown className="h-3.5 w-3.5 text-stone-400 pointer-events-none" />
          </div>
        </div>

        {/* Center: Desktop Nav Links */}
        <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-3 xl:gap-4 text-sm font-medium">
          {(
            [
              ['home', 'Home'],
              ['food', 'Food'],
              ['group', 'Group'],
              ['planner', 'Meal Plan'],
              ['errands', 'Errands'],
              ['orders', 'Orders'],
              ['payments', 'Payments'],
              ['rewards', 'Rewards'],
              ['riders', 'Riders'],
              ['help', 'Help'],
            ] as Array<[AppTab, string]>
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => onNavigate(tab)}
              className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors py-1 border-b-2 ${
                activeTab === tab
                  ? 'border-amber-400 text-white font-semibold'
                  : 'border-transparent text-stone-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* Right: Offline Status, PWA Install, Notifications, Cart, Admin/Profile */}
        <div className="flex items-center gap-2 shrink-0">
          {!isOnline && (
            <span
              title="Offline Mode — Using cached data"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/15 px-2.5 text-[11px] font-bold text-amber-300 whitespace-nowrap"
            >
              <WifiOff className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Offline</span>
            </span>
          )}
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            aria-label={`Notifications (${unreadCount} unread)`}
            className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.08] bg-[#181614] text-stone-200 hover:border-amber-500/40 hover:text-white transition-colors cursor-pointer"
          >
            <Bell className="h-4.5 w-4.5" />
            {unreadCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-[#12100E] tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            ) : (
              wsConnected && (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400"
                />
              )
            )}
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Open cart (${cartCount} items)`}
            className="relative hidden sm:flex h-10 items-center gap-2 rounded-xl border border-white/[0.08] bg-[#181614] px-3 text-xs font-semibold text-stone-100 hover:border-amber-500/40 transition-colors cursor-pointer"
          >
            <ShoppingBag className="h-4 w-4 text-amber-400" />
            <span>Cart</span>
            {cartCount > 0 && (
              <span className="rounded-md bg-amber-500 px-1.5 py-0.5 text-[11px] font-bold text-[#12100E] tabular-nums">
                {cartCount}
              </span>
            )}
          </button>

          {isApprovedRider && (
            <button
              type="button"
              onClick={() => onNavigate('rider_dashboard')}
              className={`hidden md:flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'rider_dashboard'
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-white/[0.08] bg-[#181614] text-stone-200 hover:border-amber-500/40'
              }`}
            >
              <Bike className="h-4 w-4 text-amber-400" />
              <span>Rider Hub</span>
            </button>
          )}

          {isStaff && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={`hidden md:flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'admin'
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300'
                  : 'border-white/[0.08] bg-[#181614] text-stone-200 hover:border-amber-500/40'
              }`}
            >
              <ShieldCheck className="h-4 w-4 text-amber-400" />
              <span>Admin</span>
            </button>
          )}

          {user ? (
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              aria-label={`Profile: ${user.name}`}
              className="flex h-10 items-center gap-2 rounded-xl border border-white/[0.08] bg-[#181614] pl-1.5 pr-3 text-xs font-semibold text-white hover:border-amber-500/40 transition-colors cursor-pointer"
            >
              <span
                className="flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold text-[#12100E]"
                style={{ backgroundColor: user.avatar_color || '#F59E0B' }}
              >
                {user.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden md:inline max-w-[100px] truncate">{user.name.split(' ')[0]}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3.5 text-xs font-bold text-[#12100E] hover:brightness-105 transition-all cursor-pointer whitespace-nowrap"
            >
              <User className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
