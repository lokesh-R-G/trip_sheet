import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ApiError, authApi, AuthApiResponse, setOnUnauthorizedHandler } from '../../services/api';

export type AuthStatus =
  | 'initializing'
  | 'unauthenticated'
  | 'authenticating'
  | 'must_change_password'
  | 'authenticated'
  | 'session_expired'
  | 'logging_out';

export interface AuthUser {
  id: string;
  userCode: string;
  fullName: string;
  email: string;
  driverId: string | null;
  isBootstrapAdmin: boolean;
}

export interface AuthSessionMeta {
  expiresAt: string;
  absoluteExpiresAt: string;
}

export interface SessionWarningState {
  active: boolean;
  secondsRemaining: number;
  cause: 'idle' | 'absolute';
}

export interface AuthRoleSummary {
  id: string;
  code: string;
  displayName: string;
  isSystemProtected: boolean;
}

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  session: AuthSessionMeta | null;
  sessionMessage: string | null;
  warningState: SessionWarningState;
  roles: AuthRoleSummary[];
  permissions: Record<string, string[]>;
  authzLoaded: boolean;
  hasPermission: (permissionCode: string) => boolean;
  hasAnyPermission: (permissionCodes: string[]) => boolean;
  refreshPermissions: () => Promise<void>;
  login: (userCode: string, password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string, confirmPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  continueSession: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};

const AUTH_CHANNEL_NAME = 'trip_sheet_auth_events';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [status, setStatus] = useState<AuthStatus>('initializing');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<AuthSessionMeta | null>(null);
  const [sessionWarningMinutes, setSessionWarningMinutes] = useState<number>(2);
  const [warningState, setWarningState] = useState<SessionWarningState>({
    active: false,
    secondsRemaining: 0,
    cause: 'idle',
  });
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);
  const [roles, setRoles] = useState<AuthRoleSummary[]>([]);
  const [permissions, setPermissions] = useState<Record<string, string[]>>({});
  const [authzLoaded, setAuthzLoaded] = useState<boolean>(false);

  const authEpochRef = useRef(0);
  const expirationTimerRef = useRef<number | null>(null);
  const warningIntervalRef = useRef<number | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const clearExpirationTimer = useCallback(() => {
    if (expirationTimerRef.current !== null) {
      window.clearTimeout(expirationTimerRef.current);
      expirationTimerRef.current = null;
    }
    if (warningIntervalRef.current !== null) {
      window.clearInterval(warningIntervalRef.current);
      warningIntervalRef.current = null;
    }
    setWarningState({ active: false, secondsRemaining: 0, cause: 'idle' });
  }, []);

  const broadcastEvent = useCallback((type: 'LOGOUT' | 'SESSION_EXPIRED') => {
    try {
      channelRef.current?.postMessage({ type });
    } catch {
      // Ignore BroadcastChannel errors in unsupported contexts
    }
  }, []);

  const clearAuthState = useCallback(
    (nextStatus: 'unauthenticated' | 'session_expired', message: string | null) => {
      authEpochRef.current += 1;
      clearExpirationTimer();
      setUser(null);
      setSession(null);
      setRoles([]);
      setPermissions({});
      setAuthzLoaded(false);
      setSessionMessage(message);
      setStatus(nextStatus);
    },
    [clearExpirationTimer]
  );

  const applyAuthResponse = useCallback(
    (res: AuthApiResponse) => {
      const warnMin = res.sessionWarningMinutes ?? 2;
      setUser(res.user);
      setSession(res.session);
      setSessionWarningMinutes(warnMin);
      setSessionMessage(null);
      setStatus(res.mustChangePassword ? 'must_change_password' : 'authenticated');

      clearExpirationTimer();
      const expiresMs = new Date(res.session.expiresAt).getTime();
      const absMs = new Date(res.session.absoluteExpiresAt).getTime();
      const targetMs = Math.min(expiresMs, absMs);
      const cause: 'idle' | 'absolute' = absMs <= expiresMs ? 'absolute' : 'idle';
      const delay = Math.max(0, targetMs - Date.now());

      if (delay > 0 && delay < 24 * 60 * 60 * 1000) {
        expirationTimerRef.current = window.setTimeout(() => {
          clearAuthState('session_expired', 'Your session has expired due to inactivity or lifetime limit.');
          broadcastEvent('SESSION_EXPIRED');
        }, delay + 250);

        if (warnMin > 0) {
          const warnWindowMs = warnMin * 60 * 1000;
          warningIntervalRef.current = window.setInterval(() => {
            const remainingMs = targetMs - Date.now();
            if (remainingMs > 0 && remainingMs <= warnWindowMs) {
              setWarningState({
                active: true,
                secondsRemaining: Math.ceil(remainingMs / 1000),
                cause,
              });
            } else {
              setWarningState((prev) => (prev.active ? { active: false, secondsRemaining: 0, cause: 'idle' } : prev));
            }
          }, 1000);
        }
      }
    },
    [broadcastEvent, clearAuthState, clearExpirationTimer]
  );

  const continueSession = useCallback(async () => {
    const res = await authApi.touchActivity();
    if (user) {
      applyAuthResponse({
        user,
        mustChangePassword: status === 'must_change_password',
        session: {
          expiresAt: res.session.expiresAt,
          absoluteExpiresAt: res.session.absoluteExpiresAt,
        },
        sessionWarningMinutes,
      });
    }
  }, [applyAuthResponse, sessionWarningMinutes, status, user]);

  const refreshSession = useCallback(async () => {
    const epoch = authEpochRef.current;
    try {
      const res = await authApi.me();
      if (epoch !== authEpochRef.current) return;
      applyAuthResponse(res);
    } catch {
      if (epoch !== authEpochRef.current) return;
      clearAuthState('unauthenticated', null);
    }
  }, [applyAuthResponse, clearAuthState]);

  // Initial authoritative session check on startup
  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  // Global 401 handler (never triggers on 403)
  useEffect(() => {
    setOnUnauthorizedHandler(() => {
      setStatus((prev) => {
        if (prev === 'authenticated' || prev === 'must_change_password') {
          authEpochRef.current += 1;
          clearExpirationTimer();
          setUser(null);
          setSession(null);
          setSessionMessage('Your session has expired or was revoked. Please sign in again.');
          broadcastEvent('SESSION_EXPIRED');
          return 'session_expired';
        }
        return prev;
      });
    });

    return () => {
      setOnUnauthorizedHandler(null);
    };
  }, [broadcastEvent, clearExpirationTimer]);

  // Cross-tab logout/expiration synchronization (no tokens or user data broadcast)
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channelRef.current = channel;

    channel.onmessage = (event) => {
      if (event.data?.type === 'LOGOUT') {
        clearAuthState('unauthenticated', 'You were signed out in another tab.');
      } else if (event.data?.type === 'SESSION_EXPIRED') {
        clearAuthState('session_expired', 'Your session expired.');
      }
    };

    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [clearAuthState]);

  const login = useCallback(
    async (userCode: string, password: string) => {
      authEpochRef.current += 1;
      const epoch = authEpochRef.current;
      setStatus('authenticating');
      setSessionMessage(null);
      try {
        const res = await authApi.login(userCode, password);
        if (epoch !== authEpochRef.current) return;
        applyAuthResponse(res);
      } catch (err) {
        if (epoch === authEpochRef.current) {
          setStatus('unauthenticated');
        }
        throw err;
      }
    },
    [applyAuthResponse]
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string, confirmPassword: string) => {
      const epoch = authEpochRef.current;
      const res = await authApi.changePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      if (epoch !== authEpochRef.current) return;
      applyAuthResponse(res);
    },
    [applyAuthResponse]
  );

  const logout = useCallback(async () => {
    setStatus('logging_out');
    try {
      await authApi.logout();
    } catch (err) {
      if (err instanceof ApiError && err.statusCode >= 500) {
        // Still clear local state on server error while surfacing clean unauthenticated view
      }
    } finally {
      clearAuthState('unauthenticated', null);
      broadcastEvent('LOGOUT');
    }
  }, [broadcastEvent, clearAuthState]);

  const refreshPermissions = useCallback(async () => {
    try {
      const ctx = await authApi.permissions();
      setRoles(ctx.roles || []);
      setPermissions(ctx.permissions || {});
    } catch {
      setRoles([]);
      setPermissions({});
    } finally {
      setAuthzLoaded(true);
    }
  }, []);

  const hasPermission = useCallback(
    (permissionCode: string) => {
      const scopes = permissions[permissionCode];
      return Array.isArray(scopes) && scopes.length > 0 && !scopes.every((s) => s === 'NONE');
    },
    [permissions]
  );

  const hasAnyPermission = useCallback(
    (permissionCodes: string[]) => permissionCodes.some((code) => hasPermission(code)),
    [hasPermission]
  );

  useEffect(() => {
    if (status === 'authenticated') {
      void refreshPermissions();
    }
  }, [status, refreshPermissions]);

  return (
    <AuthContext.Provider
      value={{
        status,
        user,
        session,
        sessionMessage,
        warningState,
        roles,
        permissions,
        authzLoaded,
        hasPermission,
        hasAnyPermission,
        refreshPermissions,
        login,
        changePassword,
        logout,
        refreshSession,
        continueSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
