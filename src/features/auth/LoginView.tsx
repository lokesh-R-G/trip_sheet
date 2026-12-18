import React, { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, AlertCircle, Truck } from 'lucide-react';
import { useAuth } from './useAuth';

interface LoginViewProps {
  onNavigateActivate?: () => void;
  onNavigateForgotPassword?: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onNavigateActivate,
  onNavigateForgotPassword,
}) => {
  const { login, status, sessionMessage } = useAuth();
  const [userCode, setUserCode] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSubmitting = status === 'authenticating';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const trimmedCode = userCode.trim();
    if (!/^(0001|\d{6,8})$/.test(trimmedCode)) {
      setError('Enter a valid 6–8 digit numeric User ID (leading zeros preserved).');
      return;
    }

    if (!password) {
      setError('Password is required.');
      return;
    }

    try {
      await login(trimmedCode, password);
      setPassword('');
    } catch (err: any) {
      setError(err?.message || 'Authentication failed. Please verify your credentials.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 font-sans antialiased">
      <div className="w-full max-w-md bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="bg-emerald-700 px-6 py-6 text-white">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <Truck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Apex Fleet — Trip Sheet</h1>
              <p className="text-xs text-emerald-100">Fleet Operations & Financial Control System</p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-gray-700">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Sign in with your assigned User ID</span>
          </div>

          {sessionMessage && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>{sessionMessage}</span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label htmlFor="login-user-code" className="block text-xs font-semibold text-gray-700 mb-1">
              User ID
            </label>
            <input
              id="login-user-code"
              type="text"
              inputMode="numeric"
              autoComplete="username"
              value={userCode}
              onChange={(e) => setUserCode(e.target.value)}
              placeholder="e.g. 000123"
              disabled={isSubmitting}
              className="w-full px-3 py-2 text-sm font-mono border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-gray-100"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold text-gray-700 mb-1">
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                disabled={isSubmitting}
                className="w-full pl-3 pr-10 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:bg-gray-100"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4" />
            {isSubmitting ? 'Signing in...' : 'Sign In'}
          </button>

          <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs">
            <button
              type="button"
              onClick={onNavigateActivate}
              className="font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
            >
              First-time? Activate Account
            </button>
            <button
              type="button"
              onClick={onNavigateForgotPassword}
              className="font-semibold text-gray-600 hover:text-gray-900 cursor-pointer"
            >
              Forgot Password?
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
