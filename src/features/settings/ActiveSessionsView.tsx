import React, { useCallback, useEffect, useState } from 'react';
import { Monitor, Search, Trash2, Users, RefreshCw, AlertCircle, Lock } from 'lucide-react';
import { Badge } from '../../components/common/Badge';
import { Modal } from '../../components/common/Modal';
import { ApiError, adminSessionsApi } from '../../services/api';

export const ActiveSessionsView: React.FC = () => {
  const [sessions, setSessions] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isForbidden, setIsForbidden] = useState(false);

  const [revokeTarget, setRevokeTarget] = useState<{ mode: 'single' | 'all'; item: any } | null>(null);
  const [reason, setReason] = useState('');
  const [isRevoking, setIsRevoking] = useState(false);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setIsForbidden(false);
    try {
      const res = await adminSessionsApi.list({
        page,
        limit: 20,
        search: search.trim() || undefined,
        state: stateFilter || undefined,
      });
      setSessions(res.data || []);
      setTotal(res.meta?.total ?? 0);
    } catch (err: any) {
      if (err instanceof ApiError && err.statusCode === 403) {
        setIsForbidden(true);
      }
      setError(err?.message || 'Failed to load sessions.');
    } finally {
      setIsLoading(false);
    }
  }, [page, search, stateFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleConfirmRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget) return;
    setIsRevoking(true);
    setError(null);
    try {
      if (revokeTarget.mode === 'single') {
        await adminSessionsApi.revoke(revokeTarget.item.id, reason.trim());
      } else {
        await adminSessionsApi.revokeAllForUser(revokeTarget.item.userId, reason.trim());
      }
      setRevokeTarget(null);
      setReason('');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to revoke session(s).');
    } finally {
      setIsRevoking(false);
    }
  };

  if (isForbidden) {
    return (
      <div className="bg-white rounded-xl border border-gray-200 p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-gray-400 mx-auto" />
        <p className="text-sm font-semibold text-gray-800">Bootstrap Administrator Access Required</p>
        <p className="text-xs text-gray-500">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-gray-900 tracking-tight">
            Session Monitoring & Revocation
          </h2>
          <p className="text-xs text-gray-500">
            Inspect active, expired, and revoked database sessions across users ({total} total)
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 font-semibold hover:bg-gray-50 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search by User ID or employee name..."
            className="w-full pl-9 pr-3 py-1.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <select
          value={stateFilter}
          onChange={(e) => {
            setPage(1);
            setStateFilter(e.target.value);
          }}
          className="px-3 py-1.5 border border-gray-300 rounded-lg bg-white"
        >
          <option value="">All States</option>
          <option value="active">Active</option>
          <option value="expired">Expired</option>
          <option value="revoked">Revoked</option>
        </select>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden shadow-xs divide-y divide-gray-200">
        {isLoading ? (
          <div className="p-8 text-center text-gray-500">Loading sessions...</div>
        ) : sessions.length === 0 ? (
          <div className="p-8 text-center text-gray-500">No sessions match your filters.</div>
        ) : (
          sessions.map((s) => (
            <div key={s.id} className="p-4 flex flex-wrap items-center justify-between gap-4 hover:bg-gray-50">
              <div>
                <div className="flex items-center gap-2">
                  <Monitor className="w-4 h-4 text-emerald-600" />
                  <span className="font-mono font-bold text-gray-900">{s.user?.userCode}</span>
                  <span className="font-semibold text-gray-800">{s.user?.fullName}</span>
                  <Badge status={s.state} />
                </div>
                <div className="text-[11px] text-gray-500 mt-1">
                  Session: <span className="font-mono">{s.id.slice(0, 8)}...</span> • IP: {s.ipAddress || 'N/A'} • {s.userAgent || 'Unknown UA'}
                </div>
                <div className="text-[11px] text-gray-400">
                  Created: {new Date(s.createdAt).toLocaleString()} • Last Activity: {new Date(s.lastActivityAt).toLocaleString()} • Idle Exp: {new Date(s.expiresAt).toLocaleString()}
                </div>
                {s.revocationReason && (
                  <div className="text-[11px] text-amber-700 mt-0.5">
                    Revoked: {s.revocationReason}
                  </div>
                )}
              </div>

              {s.state === 'active' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRevokeTarget({ mode: 'single', item: s })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Revoke
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevokeTarget({ mode: 'all', item: s })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Revoke User All
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <Modal
        isOpen={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title={revokeTarget?.mode === 'all' ? 'Revoke All User Sessions' : 'Revoke Session'}
      >
        <form onSubmit={handleConfirmRevoke} className="space-y-4 text-xs">
          <p className="text-gray-600">
            Target: <strong className="font-mono">{revokeTarget?.item?.user?.userCode}</strong> ({revokeTarget?.item?.user?.fullName})
          </p>
          <div>
            <label className="block font-semibold text-gray-700 mb-1">Mandatory Revocation Reason</label>
            <input
              type="text"
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Suspected unauthorized terminal access"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRevokeTarget(null)}
              className="px-3.5 py-2 rounded-lg border border-gray-300 text-gray-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isRevoking || reason.trim().length < 3}
              className="px-4 py-2 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
            >
              {isRevoking ? 'Revoking...' : 'Confirm Revoke'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
