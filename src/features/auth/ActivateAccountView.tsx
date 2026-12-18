import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Truck,
} from 'lucide-react';
import { authApi } from '../../services/api';

interface ActivateAccountViewProps {
  onBackToLogin: () => void;
}

export const ActivateAccountView: React.FC<ActivateAccountViewProps> = ({ onBackToLogin }) => {
  const [userCode, setUserCode] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isActivatedSuccess, setIsActivatedSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const handleResend = async () => {
    if (isResending || resendCooldown > 0) return;
    setError(null);
    setInfoMessage(null);

    const trimmedCode = userCode.trim();
    if (!/^\d{6,8}$/.test(trimmedCode)) {
      setError('Enter your 6–8 digit numeric User ID first to resend the activation OTP.');
      return;
    }

    setIsResending(true);
    try {
      const res = await authApi.requestActivation(trimmedCode);
      setInfoMessage(res.message);
      setResendCooldown(60);
    } catch (err: any) {
      setError(err?.message || 'Unable to request activation OTP.');
    } finally {
      setIsResending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setInfoMessage(null);

    const trimmedCode = userCode.trim();
    const trimmedOtp = otp.trim();

    if (!/^\d{6,8}$/.test(trimmedCode)) {
      setError('User ID must be 6 to 8 numeric digits (leading zeros preserved).');
      return;
    }
    if (!/^\d{6}$/.test(trimmedOtp)) {
      setError('Activation OTP must be exactly 6 numeric digits.');
      return;
    }
    if (newPassword.length < 12) {
      setError('New password must be at least 12 characters long.');
      return;
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      setError('New password must not exceed 72 UTF-8 bytes.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      await authApi.completeActivation({
        userCode: trimmedCode,
        otp: trimmedOtp,
        newPassword,
        confirmPassword,
      });
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
      setIsActivatedSuccess(true);
    } catch (err: any) {
      const detail = err?.details?.[0]?.message;
      setError(detail || err?.message || 'Account activation failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 font-sans antialiased">
      <div className="w-full max-w-md bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="bg-emerald-700 px-6 py-5 text-white flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
            <Truck className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-base font-bold">Activate Your Account</h1>
            <p className="text-xs text-emerald-100">Enter your User ID, 6-digit OTP, and set a password</p>
          </div>
        </div>

        {isActivatedSuccess ? (
          <div className="p-6 space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
              <div className="font-bold text-sm flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                Account Activated
              </div>
              <p>
                Your account <span className="font-mono font-bold">{userCode.trim()}</span> is now active. You may sign in with your new password.
              </p>
            </div>
            <button
              type="button"
              onClick={onBackToLogin}
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
            >
              Return to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
            {infoMessage && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900">
                {infoMessage}
              </div>
            )}
            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block font-semibold text-gray-700 mb-1">User ID</label>
              <input
                type="text"
                inputMode="numeric"
                value={userCode}
                onChange={(e) => setUserCode(e.target.value)}
                placeholder="e.g. 000123"
                disabled={isSubmitting}
                className="w-full px-3 py-2 text-sm font-mono border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-semibold text-gray-700">6-Digit Activation OTP</label>
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={isResending || resendCooldown > 0}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 disabled:text-gray-400 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${isResending ? 'animate-spin' : ''}`} />
                  {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend OTP'}
                </button>
              </div>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                placeholder="000000"
                disabled={isSubmitting}
                className="w-full px-3 py-2 text-sm font-mono tracking-widest border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-200 text-[11px] text-gray-600">
              Password policy: minimum 12 characters, maximum 72 UTF-8 bytes, passphrases permitted.
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">New Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  disabled={isSubmitting}
                  className="w-full pl-3 pr-10 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-gray-700 mb-1">Confirm New Password</label>
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={isSubmitting}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              {isSubmitting ? 'Activating Account...' : 'Activate Account'}
            </button>

            <button
              type="button"
              onClick={onBackToLogin}
              className="w-full py-2 text-xs font-semibold text-gray-600 hover:text-gray-900 flex items-center justify-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
