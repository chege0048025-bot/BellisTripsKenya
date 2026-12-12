import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bike,
  Check,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  ShoppingBag,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../api/client';
import type { AccountType, AuthUser, WalletSummary } from '../types/bellis';

interface AuthModalProps {
  isOpen: boolean;
  campusZones: string[];
  initialReferralCode?: string | null;
  onClose: () => void;
  onAuthenticated: (payload: {
    user: AuthUser;
    wallet: WalletSummary;
    permissions: string[];
    isNewRegistration?: boolean;
  }) => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getPasswordChecks(pw: string) {
  return {
    minLen: pw.length >= 8,
    hasLetter: /[A-Za-z]/.test(pw),
    hasDigit: /\d/.test(pw),
    hasSymbolOrUpper: /[A-Z!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(pw),
  };
}

function isValidKenyanPhoneInput(raw: string): boolean {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  return /^(?:\+?254|0)(7\d{8}|1\d{8})$/.test(cleaned);
}

function extractRetrySeconds(msg: string): number {
  const m = /(\d+)\s*s\b/i.exec(msg);
  if (!m) return 0;
  const val = Number(m[1]);
  return Number.isFinite(val) && val > 0 ? Math.min(900, val) : 0;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  campusZones,
  initialReferralCode,
  onClose,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [accountType, setAccountType] = useState<AccountType>('client');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [campusLocation, setCampusLocation] = useState(campusZones[0] ?? 'Hollywood');
  const [referralCode, setReferralCode] = useState(initialReferralCode ?? '');
  const [showReferral, setShowReferral] = useState(Boolean(initialReferralCode));
  const [error, setError] = useState<string | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (initialReferralCode) {
      setReferralCode(initialReferralCode);
      setShowReferral(true);
    }
  }, [initialReferralCode]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  useEffect(() => {
    if (!isOpen) {
      setShowPassword(false);
      setShowConfirmPassword(false);
      setCapsLockOn(false);
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const pwChecks = getPasswordChecks(password);
  const pwScore =
    (pwChecks.minLen ? 1 : 0) +
    (pwChecks.hasLetter ? 1 : 0) +
    (pwChecks.hasDigit ? 1 : 0) +
    (pwChecks.hasSymbolOrUpper ? 1 : 0);

  const switchMode = (next: 'login' | 'register') => {
    setMode(next);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setCapsLockOn(false);
    setError(null);
  };

  const handlePasswordKeyState = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldownSec > 0) return;
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'register') {
      if (cleanName.length < 2) {
        setError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (!isValidKenyanPhoneInput(phone)) {
        setError('Please enter a valid Kenyan number starting with 07..., 01..., or +254...');
        return;
      }
      if (!pwChecks.minLen || !pwChecks.hasLetter || !pwChecks.hasDigit) {
        setError('Password must be 8+ characters and include at least one letter and one number.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body =
        mode === 'register'
          ? {
              name: cleanName,
              email: cleanEmail,
              phone: phone.trim(),
              password,
              campusLocation,
              referralCode: referralCode.trim().toUpperCase(),
              accountType,
            }
          : { email: cleanEmail, password };

      const res = await apiRequest<{
        token: string;
        user: AuthUser;
        wallet: WalletSummary;
        permissions: string[];
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });

      setAuthToken(res.token);
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
      setShowConfirmPassword(false);
      setCooldownSec(0);
      onAuthenticated({
        user: res.user,
        wallet: res.wallet,
        permissions: res.permissions,
        isNewRegistration: mode === 'register',
      });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setError(msg);
      const wait = extractRetrySeconds(msg);
      if (wait > 0 && /locked|too many|wait/i.test(msg)) {
        setCooldownSec(wait);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl border border-white/[0.1] bg-[#161412] p-6 shadow-2xl my-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="auth-modal-title" className="font-display text-2xl font-extrabold text-white">
              {mode === 'login' ? 'Sign in to BellisTrips' : 'Create Your Account'}
            </h2>
            <p className="mt-1 text-xs text-stone-400">
              Track orders live, coordinate group orders, and keep your account protected 24/7.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-stone-400 hover:text-white cursor-pointer"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl bg-[#1E1B18] p-1">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'login' ? 'bg-amber-500 text-[#12100E]' : 'text-stone-300 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              mode === 'register' ? 'bg-amber-500 text-[#12100E]' : 'text-stone-300 hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5" noValidate>
          {mode === 'register' && (
            <>
              <div>
                <span className="block text-xs font-medium text-stone-300">Account Type</span>
                <div className="mt-1.5 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Account Type">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={accountType === 'client'}
                    onClick={() => setAccountType('client')}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      accountType === 'client'
                        ? 'border-amber-500 bg-amber-500/12 text-white'
                        : 'border-white/10 bg-[#0E0D0C] text-stone-300 hover:border-white/20'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                      <ShoppingBag className="h-3.5 w-3.5 text-amber-400" />
                      Client
                    </span>
                    <span className="mt-0.5 text-[10px] text-stone-400 leading-snug">
                      Order meals, errands &amp; group carts
                    </span>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={accountType === 'rider'}
                    onClick={() => setAccountType('rider')}
                    className={`flex flex-col items-start rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      accountType === 'rider'
                        ? 'border-amber-500 bg-amber-500/12 text-white'
                        : 'border-white/10 bg-[#0E0D0C] text-stone-300 hover:border-white/20'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                      <Bike className="h-3.5 w-3.5 text-amber-400" />
                      Rider / Runner
                    </span>
                    <span className="mt-0.5 text-[10px] text-stone-400 leading-snug">
                      Deliver across campus (approval required)
                    </span>
                  </button>
                </div>
                {accountType === 'rider' && (
                  <p className="mt-1.5 text-[11px] text-amber-300/90 leading-snug">
                    After registering, you will be guided to the 8-step Rider Application for admin verification.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-stone-300">
                  Full Name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Brian Kamau"
                  className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-stone-300">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="auth-phone" className="block text-xs font-medium text-stone-300">
                    Kenyan Phone
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    autoComplete="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0712 345 678"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                  />
                  {phone.trim().length > 0 && !isValidKenyanPhoneInput(phone) && (
                    <p className="mt-1 text-[10px] text-amber-400">Use 07XX XXX XXX or +2547XX...</p>
                  )}
                </div>
                <div>
                  <label htmlFor="auth-campus" className="block text-xs font-medium text-stone-300">
                    Campus Zone
                  </label>
                  <select
                    id="auth-campus"
                    value={campusLocation}
                    onChange={(e) => setCampusLocation(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                  >
                    {campusZones.map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {showReferral ? (
                <div>
                  <label htmlFor="auth-ref" className="block text-xs font-medium text-stone-300">
                    Friend Referral Code
                  </label>
                  <input
                    id="auth-ref"
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="Enter friend's referral code"
                    className="mt-1 w-full rounded-xl border border-white/10 bg-[#0E0D0C] px-3.5 py-2.5 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowReferral(true)}
                  className="text-[11px] font-semibold text-amber-400 hover:underline cursor-pointer"
                >
                  + Have a friend&apos;s referral code?
                </button>
              )}
            </>
          )}

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-stone-300">
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyUp={handlePasswordKeyState}
                onKeyDown={handlePasswordKeyState}
                placeholder={mode === 'login' ? 'Enter password' : '8+ chars with letters & numbers'}
                className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] py-2.5 pl-3.5 pr-11 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 hover:text-white cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {capsLockOn && (
              <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-amber-300">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                <span>Caps Lock is active</span>
              </p>
            )}

            {mode === 'register' && (
              <div className="mt-2 space-y-1.5">
                <div className="grid grid-cols-4 gap-1">
                  {[1, 2, 3, 4].map((lvl) => (
                    <span
                      key={lvl}
                      className={`h-1 rounded-full transition-colors ${
                        pwScore >= lvl
                          ? pwScore >= 3
                            ? 'bg-emerald-500'
                            : 'bg-amber-500'
                          : 'bg-white/10'
                      }`}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-stone-400">
                  <span className={`inline-flex items-center gap-1 ${pwChecks.minLen ? 'text-emerald-400' : ''}`}>
                    <Check className="h-3 w-3" /> 8+ chars
                  </span>
                  <span className={`inline-flex items-center gap-1 ${pwChecks.hasLetter ? 'text-emerald-400' : ''}`}>
                    <Check className="h-3 w-3" /> Letter
                  </span>
                  <span className={`inline-flex items-center gap-1 ${pwChecks.hasDigit ? 'text-emerald-400' : ''}`}>
                    <Check className="h-3 w-3" /> Number
                  </span>
                </div>
              </div>
            )}
          </div>

          {mode === 'register' && (
            <div>
              <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-stone-300">
                Confirm Password
              </label>
              <div className="relative mt-1">
                <input
                  id="auth-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  onKeyUp={handlePasswordKeyState}
                  onKeyDown={handlePasswordKeyState}
                  placeholder="Re-enter password"
                  className="w-full rounded-xl border border-white/10 bg-[#0E0D0C] py-2.5 pl-3.5 pr-11 text-sm text-white placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 hover:text-white cursor-pointer"
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {confirmPassword.length > 0 && confirmPassword !== password && (
                <p className="mt-1 text-[10px] text-red-300">Passwords do not match yet.</p>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || cooldownSec > 0}
            className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-sm font-extrabold text-[#12100E] hover:brightness-105 disabled:opacity-50 transition-all cursor-pointer"
          >
            {loading
              ? 'Verifying securely...'
              : cooldownSec > 0
                ? `Wait ${cooldownSec}s before retrying`
                : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
          </button>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#12100E] px-3 py-2 text-[10px] text-stone-400">
            <span className="inline-flex items-center gap-1.5 text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Encrypted HttpOnly Session</span>
            </span>
            <span className="inline-flex items-center gap-1 text-stone-400">
              <Lock className="h-3 w-3 shrink-0" />
              <span>Help: 0748 088 655</span>
            </span>
          </div>
        </form>
      </div>
    </div>
  );
};
