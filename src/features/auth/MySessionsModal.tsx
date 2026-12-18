import React, { useEffect, useState } from 'react';
import { Monitor, Trash2, LogOut, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Modal } from '../../components/common/Modal';
import { Badge } from '../../components/common/Badge';
import { authApi } from '../../services/api';
import { useAuth } from './useAuth';

interface MySessionsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const MySessionsModal: React.FC<MySessionsModalProps> = ({ isOpen, onClose }) => {
  const { logout } = useAuth();
  const [sessions, setSessions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await authApi.listSessions();
      setSessions(data || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load sessions.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setNotice(null);
      load();
    }
  }, [isOpen]);

  const handleRevoke = async (id: string, isCurrent: boolean) => {
    setError(null);
    setNotice(null);
    try {
      await authApi.revokeSession(id);
      if (isCurrent) {
        onClose();
        await logout();
        return;
      }
      setNotice('Session revoked.');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to revoke session.');
    }
  };

  const handleRevokeOthers = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await authApi.revokeOtherSessions();
      setNotice(`Signed out ${res.revokedCount} other session(s).`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Failed to revoke other sessions.');
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="My Active & Recent Sessions">
      <div className="space-y-3 text-xs">
        {error && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <div className="flex items-center justify-between">
          <span className="text-gray-500">Manage your active browser sessions</span>
          <button
            type="button"
            onClick={handleRevokeOthers}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out Other Sessions
          </button>
        </div>

        {isLoading ? (
          <div className="p-6 text-center text-gray-500">Loading sessions...</div>
        ) : (
          <div className="max-h-80 overflow-y-auto divide-y divide-gray-200 border border-gray-200 rounded-xl">
            {sessions.map((s) => (
              <div key={s.id} className="p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Monitor className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-mono font-semibold text-gray-900">
                      {s.id.slice(0, 8)}...
                    </span>
                    {s.isCurrent && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                        Current
                      </span>
                    )}
                    <Badge status={s.state} />
                  </div>
                  <div className="text-[11px] text-gray-500 truncate mt-0.5">
                    {s.userAgent || 'Unknown browser'} {s.ipAddress ? `• ${s.ipAddress}` : ''}
                  </div>
                  <div className="text-[11px] text-gray-400">
                    Last activity: {new Date(s.lastActivityAt).toLocaleString()} • Expires:{' '}
                    {new Date(s.expiresAt).toLocaleString()}
                  </div>
                </div>

                {s.state === 'active' && (
                  <button
                    type="button"
                    onClick={() => handleRevoke(s.id, s.isCurrent)}
                    className="p-1.5 rounded-lg text-gray-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer shrink-0"
                    title={s.isCurrent ? 'Sign out current session' : 'Revoke session'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
};
