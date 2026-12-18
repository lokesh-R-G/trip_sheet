import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Save,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  Mail,
  Lock,
  RefreshCw,
} from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { ApiError, securitySettingsApi } from '../../services/api';

const FIELD_META: {
  section: string;
  key: string;
  label: string;
  unit: string;
  type: 'number' | 'boolean' | 'select';
  options?: { value: string; label: string }[];
  description: string;
}[] = [
  {
    section: 'Session Policies',
    key: 'idleTimeoutMinutes',
    label: 'Idle Timeout',
    unit: 'minutes',
    type: 'number',
    description: 'Inactivity period before an active session expires.',
  },
  {
    section: 'Session Policies',
    key: 'absoluteLifetimeHours',
    label: 'Absolute Session Lifetime',
    unit: 'hours',
    type: 'number',
    description: 'Maximum lifetime of a session regardless of activity.',
  },
  {
    section: 'Session Policies',
    key: 'activityThrottleSeconds',
    label: 'Activity Update Throttle',
    unit: 'seconds',
    type: 'number',
    description: 'Minimum interval between database activity timestamp updates.',
  },
  {
    section: 'Session Policies',
    key: 'sessionWarningMinutes',
    label: 'Expiration Warning Lead Time',
    unit: 'minutes',
    type: 'number',
    description: 'Warning dialog shown before idle or absolute expiration.',
  },
  {
    section: 'Concurrent Session Policies',
    key: 'maxConcurrentSessions',
    label: 'Max Concurrent Active Sessions',
    unit: 'sessions',
    type: 'number',
    description: 'Maximum simultaneous active sessions allowed per user.',
  },
  {
    section: 'Concurrent Session Policies',
    key: 'concurrentSessionPolicy',
    label: 'Concurrent Limit Policy',
    unit: 'mode',
    type: 'select',
    options: [
      { value: 'deny_new', label: 'Deny New Login (Recommended)' },
      { value: 'evict_oldest', label: 'Evict Oldest Session' },
    ],
    description: 'Action taken when a user reaches the concurrent session limit.',
  },
  {
    section: 'Login Security & Account Lockout',
    key: 'maxFailedLoginAttempts',
    label: 'Max Failed Login Attempts',
    unit: 'attempts',
    type: 'number',
    description: 'Consecutive failed attempts before temporary lockout.',
  },
  {
    section: 'Login Security & Account Lockout',
    key: 'lockoutDurationMinutes',
    label: 'Lockout Duration',
    unit: 'minutes',
    type: 'number',
    description: 'Duration of temporary lockout after max failed logins.',
  },
  {
    section: 'Login Security & Account Lockout',
    key: 'rateLimitMaxPerIp',
    label: 'Max Login Requests per IP',
    unit: 'requests',
    type: 'number',
    description: 'Per-IP login request cap within the rate-limit window.',
  },
  {
    section: 'Login Security & Account Lockout',
    key: 'rateLimitMaxPerUser',
    label: 'Max Login Requests per User ID',
    unit: 'requests',
    type: 'number',
    description: 'Per-User-ID login request cap within the rate-limit window.',
  },
  {
    section: 'Login Security & Account Lockout',
    key: 'rateLimitWindowMinutes',
    label: 'Rate Limit Window',
    unit: 'minutes',
    type: 'number',
    description: 'Sliding window duration for login rate limiting.',
  },
  {
    section: 'Password Policies',
    key: 'minPasswordLength',
    label: 'Minimum Password Length',
    unit: 'characters',
    type: 'number',
    description: 'Minimum characters required for new passwords (max 72 UTF-8 bytes).',
  },
  {
    section: 'Password Policies',
    key: 'rejectCommonPasswords',
    label: 'Reject Common Passwords',
    unit: 'enabled',
    type: 'boolean',
    description: 'Block known weak/common passwords during selection.',
  },
  {
    section: 'Password Policies',
    key: 'prohibitPasswordReuse',
    label: 'Prohibit Current Password Reuse',
    unit: 'enabled',
    type: 'boolean',
    description: 'Prevent reusing the current password on password change.',
  },
  {
    section: 'OTP Policies',
    key: 'otpLength',
    label: 'OTP Digit Length',
    unit: 'digits',
    type: 'number',
    description: 'Numeric OTP length (6–8 digits) for newly issued challenges.',
  },
  {
    section: 'OTP Policies',
    key: 'otpValidityMinutes',
    label: 'OTP Validity Period',
    unit: 'minutes',
    type: 'number',
    description: 'Lifetime of newly issued OTP challenges.',
  },
  {
    section: 'OTP Policies',
    key: 'maxOtpAttempts',
    label: 'Max OTP Verification Attempts',
    unit: 'attempts',
    type: 'number',
    description: 'Failed verification attempts allowed per OTP challenge.',
  },
  {
    section: 'OTP Policies',
    key: 'otpResendCooldownSeconds',
    label: 'OTP Resend Cooldown',
    unit: 'seconds',
    type: 'number',
    description: 'Minimum wait time between OTP resend requests.',
  },
  {
    section: 'OTP Policies',
    key: 'maxOtpPerAccountPerHour',
    label: 'Max OTP Requests per Account / Hour',
    unit: 'requests',
    type: 'number',
    description: 'Hourly cap on OTP issuance per user account.',
  },
  {
    section: 'OTP Policies',
    key: 'maxOtpPerIpPerHour',
    label: 'Max OTP Requests per IP / Hour',
    unit: 'requests',
    type: 'number',
    description: 'Hourly cap on OTP issuance per client IP.',
  },
];

export const SecuritySettingsView: React.FC = () => {
  const [savedPolicy, setSavedPolicy] = useState<any>(null);
  const [draft, setDraft] = useState<any>(null);
  const [emailReadiness, setEmailReadiness] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isForbidden, setIsForbidden] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [smtpVerifyResult, setSmtpVerifyResult] = useState<any>(null);
  const [isVerifyingSmtp, setIsVerifyingSmtp] = useState(false);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setIsForbidden(false);
    try {
      const [policy, readiness] = await Promise.all([
        securitySettingsApi.get(),
        securitySettingsApi.emailReadiness(),
      ]);
      setSavedPolicy(policy);
      setDraft({ ...policy });
      setEmailReadiness(readiness);
    } catch (err: any) {
      if (err instanceof ApiError && err.statusCode === 403) {
        setIsForbidden(true);
      }
      setError(err?.message || 'Failed to load security settings.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const changedFields = savedPolicy && draft
    ? FIELD_META.filter((f) => draft[f.key] !== savedPolicy[f.key])
    : [];

  const handleSaveConfirmed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!savedPolicy || changedFields.length === 0) return;
    setError(null);
    setNotice(null);
    setIsSaving(true);
    try {
      const payload: Record<string, unknown> = {
        expectedVersion: savedPolicy.version,
        reason: reason.trim(),
      };
      for (const f of changedFields) {
        payload[f.key] = draft[f.key];
      }
      const updated = await securitySettingsApi.update(payload);
      setSavedPolicy(updated);
      setDraft({ ...updated });
      setIsConfirmOpen(false);
      setReason('');
      setNotice(`Security policy updated to v${updated.version}.`);
    } catch (err: any) {
      const detail = err?.details?.[0]?.message;
      setError(detail || err?.message || 'Failed to update security settings.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleVerifySmtp = async () => {
    setIsVerifyingSmtp(true);
    setSmtpVerifyResult(null);
    try {
      const res = await securitySettingsApi.verifySmtp();
      setSmtpVerifyResult(res);
    } catch (err: any) {
      setSmtpVerifyResult({ verified: false, code: err?.message || 'VERIFICATION_FAILED' });
    } finally {
      setIsVerifyingSmtp(false);
    }
  };

  if (isLoading) {
    return <div className="p-8 text-center text-xs text-gray-500">Loading security settings...</div>;
  }

  if (isForbidden) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-gray-400 mx-auto" />
        <p className="text-sm font-semibold text-gray-800">Bootstrap Administrator Access Required</p>
        <p className="text-xs text-gray-500">{error}</p>
      </div>
    );
  }

  const sections = Array.from(new Set(FIELD_META.map((f) => f.section)));

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-gray-900 tracking-tight">
            Database-Driven Security Policies
          </h2>
          <p className="text-xs text-gray-500">
            Policy Version: <span className="font-mono font-bold">v{savedPolicy?.version}</span>
            {savedPolicy?.updatedAt && ` • Last updated: ${new Date(savedPolicy.updatedAt).toLocaleString()}`}
            {savedPolicy?.updatedBy && ` by ${savedPolicy.updatedBy.userCode}`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {changedFields.length > 0 && (
            <button
              type="button"
              onClick={() => setDraft({ ...savedPolicy })}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 font-semibold hover:bg-gray-50 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Cancel Changes
            </button>
          )}
          <button
            type="button"
            disabled={changedFields.length === 0}
            onClick={() => setIsConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-40 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save Policy ({changedFields.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {sections.map((section) => (
        <div key={section} className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs">
          <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 font-bold text-gray-800">
            {section}
          </div>
          <div className="divide-y divide-gray-200">
            {FIELD_META.filter((f) => f.section === section).map((f) => {
              const bounds = savedPolicy?.boundaries?.[f.key];
              const isDirty = draft[f.key] !== savedPolicy[f.key];
              return (
                <div key={f.key} className="p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="max-w-lg">
                    <div className="font-semibold text-gray-900 flex items-center gap-2">
                      <span>{f.label}</span>
                      {isDirty && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                          Modified
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500 mt-0.5">{f.description}</p>
                    {bounds && (
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        Allowed range: {bounds.min}–{bounds.max} {f.unit}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {f.type === 'number' && (
                      <>
                        <input
                          type="number"
                          min={bounds?.min}
                          max={bounds?.max}
                          value={draft[f.key]}
                          onChange={(e) =>
                            setDraft({ ...draft, [f.key]: Number.parseInt(e.target.value || '0', 10) })
                          }
                          className="w-24 px-2.5 py-1.5 border border-gray-300 rounded-lg font-mono text-right focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <span className="text-gray-500 w-16">{f.unit}</span>
                      </>
                    )}
                    {f.type === 'boolean' && (
                      <input
                        type="checkbox"
                        checked={Boolean(draft[f.key])}
                        onChange={(e) => setDraft({ ...draft, [f.key]: e.target.checked })}
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                    )}
                    {f.type === 'select' && (
                      <select
                        value={draft[f.key]}
                        onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                        className="px-3 py-1.5 border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        {f.options?.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {/* Email Configuration Readiness */}
      {emailReadiness && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs">
          <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
            <span className="font-bold text-gray-800 flex items-center gap-2">
              <Mail className="w-4 h-4 text-emerald-600" />
              Email & OTP Secret Readiness (Environment-Managed)
            </span>
            <button
              type="button"
              onClick={handleVerifySmtp}
              disabled={isVerifyingSmtp}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-300 bg-white text-gray-700 font-semibold hover:bg-gray-50 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isVerifyingSmtp ? 'animate-spin' : ''}`} />
              Verify SMTP Connectivity
            </button>
          </div>
          <div className="p-4 space-y-2">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <span className="text-gray-500">SMTP Configuration:</span>{' '}
                <span className={`font-semibold ${emailReadiness.smtpConfigured ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {emailReadiness.smtpConfigured ? `Configured (${emailReadiness.smtpHost}:${emailReadiness.smtpPort})` : `Missing: ${emailReadiness.missingSmtpKeys.join(', ')}`}
                </span>
              </div>
              <div>
                <span className="text-gray-500">OTP HMAC Secret:</span>{' '}
                <span className={`font-semibold ${emailReadiness.otpHmacConfigured ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {emailReadiness.otpHmacConfigured ? 'Configured (>= 32 chars)' : 'Missing or too short'}
                </span>
              </div>
            </div>
            {smtpVerifyResult && (
              <div className={`p-2 rounded-lg border ${smtpVerifyResult.verified ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                SMTP Verification: <strong>{smtpVerifyResult.code}</strong> ({new Date(smtpVerifyResult.checkedAt).toLocaleString()})
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mandatory Security Invariants */}
      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-1 text-emerald-900">
        <div className="font-bold flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          Mandatory Non-Configurable Security Invariants
        </div>
        <p className="text-[11px] text-emerald-800">
          bcrypt password hashing (72-byte limit), CSPRNG SHA-256 session tokens, HMAC-SHA-256 single-use OTPs,
          CSRF protection, production Secure cookies, session revocation on password reset, and bootstrap admin
          recovery restrictions remain permanently enforced.
        </p>
      </div>

      {/* Confirmation Modal */}
      <Modal
        isOpen={isConfirmOpen}
        onClose={() => setIsConfirmOpen(false)}
        title="Confirm Security Policy Update"
      >
        <form onSubmit={handleSaveConfirmed} className="space-y-4 text-xs">
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
            Reducing session timeouts applies immediately to active sessions. Increasing timeouts does not revive expired sessions.
          </div>

          <div className="border border-gray-200 rounded-lg divide-y divide-gray-200 max-h-48 overflow-y-auto">
            {changedFields.map((f) => (
              <div key={f.key} className="p-2.5 flex items-center justify-between">
                <span className="font-semibold text-gray-800">{f.label}</span>
                <span className="font-mono">
                  <span className="text-rose-600 line-through mr-2">{String(savedPolicy[f.key])}</span>
                  <span className="text-emerald-700 font-bold">{String(draft[f.key])}</span>
                </span>
              </div>
            ))}
          </div>

          <div>
            <label className="block font-semibold text-gray-700 mb-1">
              Mandatory Change Reason / Narration
            </label>
            <input
              type="text"
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Align idle timeout with fleet security audit..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsConfirmOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-gray-300 text-gray-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || reason.trim().length < 3}
              className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? 'Saving...' : 'Confirm & Save'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
