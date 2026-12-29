import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { api, extractApiError, getApiToken, setApiAuth } from '../lib/api.ts';
import type {
  AccentTheme,
  HealthStatus,
  LiveStreamEvent,
  NotificationItem,
  TimeRange,
  User,
  Workspace,
} from '../types/index.ts';
import { useToast } from './ToastContext.tsx';

interface AppContextValue {
  user: User | null;
  workspace: Workspace | null;
  workspaces: Workspace[];
  health: HealthStatus | null;
  authLoading: boolean;
  socketConnected: boolean;
  timeRange: TimeRange;
  setTimeRange: (range: TimeRange) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  notifications: NotificationItem[];
  unreadCount: number;
  liveRevision: number;
  liveEvents: LiveStreamEvent[];
  accentTheme: AccentTheme;
  setAccentTheme: (theme: AccentTheme) => void;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    name: string;
    email: string;
    password: string;
    workspaceName?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  switchWorkspace: (workspaceId: string) => Promise<void>;
  createWorkspace: (name: string, description?: string) => Promise<void>;
  refreshSession: () => Promise<void>;
  refreshHealth: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  updateUserState: (next: User) => void;
  updateWorkspaceState: (next: Workspace) => void;
  hasRole: (...roles: Array<User['role']>) => boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { pushToast } = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [timeRange, setTimeRange] = useState<TimeRange>('24h');
  const [globalSearch, setGlobalSearch] = useState('');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [liveRevision, setLiveRevision] = useState(0);
  const [liveEvents, setLiveEvents] = useState<LiveStreamEvent[]>([]);
  const [accentTheme, setAccentThemeState] = useState<AccentTheme>(() => {
    try {
      const saved = window.localStorage.getItem('observa-accent-theme');
      if (saved === 'ocean' || saved === 'sunset' || saved === 'emerald' || saved === 'aurora') {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'aurora';
  });
  const socketRef = useRef<Socket | null>(null);

  const setAccentTheme = useCallback((theme: AccentTheme) => {
    setAccentThemeState(theme);
    try {
      window.localStorage.setItem('observa-accent-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', accentTheme);
  }, [accentTheme]);

  const refreshHealth = useCallback(async () => {
    try {
      const res = await api.get<HealthStatus>('/health');
      setHealth(res.data);
    } catch {
      setHealth(null);
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await api.get<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/notifications'
      );
      setNotifications(res.data.notifications);
      setUnreadCount(res.data.unreadCount);
    } catch {
      // ignore if signed out or DB unavailable
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await api.get<{
        token: string;
        user: User;
        workspace: Workspace;
        workspaces: Workspace[];
      }>('/auth/me');
      setApiAuth(res.data.token, res.data.workspace._id);
      setUser(res.data.user);
      setWorkspace(res.data.workspace);
      setWorkspaces(res.data.workspaces);
      if (res.data.user.preferences?.defaultTimeRange) {
        setTimeRange(res.data.user.preferences.defaultTimeRange);
      }
    } catch {
      setApiAuth(null, null);
      setUser(null);
      setWorkspace(null);
      setWorkspaces([]);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshHealth();
    refreshSession();
  }, [refreshHealth, refreshSession]);

  useEffect(() => {
    if (health?.database.ready || health?.database.status === 'error') return;
    const timer = window.setInterval(() => {
      refreshHealth();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [health?.database.ready, health?.database.status, refreshHealth]);

  // Connect authenticated Socket.IO scoped to active workspace
  useEffect(() => {
    if (!user || !workspace) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocketConnected(false);
      return;
    }

    refreshNotifications();

    const socket = io({
      path: '/socket.io',
      withCredentials: true,
      transports: ['websocket', 'polling'],
      auth: {
        token: getApiToken(),
        workspaceId: workspace._id,
      },
      reconnectionAttempts: 8,
    });

    socket.on('connect', () => {
      setSocketConnected(true);
    });
    socket.on('disconnect', () => {
      setSocketConnected(false);
    });
    socket.on(
      'event:created',
      (payload?: {
        applicationId?: string;
        applicationName?: string;
        latest?: Array<Omit<LiveStreamEvent, 'applicationName'>>;
      }) => {
        setLiveRevision((r) => r + 1);
        if (payload?.latest && payload.latest.length > 0) {
          const incoming: LiveStreamEvent[] = payload.latest.map((ev) => ({
            ...ev,
            applicationId: ev.applicationId || payload.applicationId,
            applicationName: payload.applicationName,
          }));
          setLiveEvents((prev) => [...incoming.reverse(), ...prev].slice(0, 80));
        }
      }
    );
    socket.on('app:status', () => {
      setLiveRevision((r) => r + 1);
    });
    socket.on('app:created', () => {
      setLiveRevision((r) => r + 1);
    });
    socket.on('app:updated', () => {
      setLiveRevision((r) => r + 1);
    });
    socket.on('app:deleted', () => {
      setLiveRevision((r) => r + 1);
    });
    socket.on('error:updated', () => {
      setLiveRevision((r) => r + 1);
    });
    socket.on('activity:created', () => {
      setLiveRevision((r) => r + 1);
    });
    socket.on('incident:created', (incident: { title?: string; severity?: string }) => {
      setLiveRevision((r) => r + 1);
      if (user.preferences?.incidentToasts !== false) {
        pushToast(
          incident.title || 'New incident triggered',
          `Severity: ${incident.severity || 'high'}`,
          incident.severity === 'critical' ? 'error' : 'warning'
        );
      }
    });
    socket.on('incident:updated', () => {
      setLiveRevision((r) => r + 1);
    });
    socket.on('notification:created', (notif: NotificationItem) => {
      setNotifications((prev) => {
        if (prev.some((n) => n._id === notif._id)) return prev;
        return [notif, ...prev].slice(0, 50);
      });
      setUnreadCount((c) => c + 1);
    });

    socketRef.current = socket;
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [user?._id, workspace?._id, pushToast, refreshNotifications]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.post<{
      token: string;
      user: User;
      workspace: Workspace;
      workspaces: Workspace[];
    }>('/auth/login', { email, password });
    setApiAuth(res.data.token, res.data.workspace._id);
    setUser(res.data.user);
    setWorkspace(res.data.workspace);
    setWorkspaces(res.data.workspaces);
    pushToast('Signed in', `Welcome back, ${res.data.user.name}.`, 'success');
  }, [pushToast]);

  const register = useCallback(
    async (payload: { name: string; email: string; password: string; workspaceName?: string }) => {
      const res = await api.post<{
        token: string;
        user: User;
        workspace: Workspace;
        workspaces: Workspace[];
      }>('/auth/register', payload);
      setApiAuth(res.data.token, res.data.workspace._id);
      setUser(res.data.user);
      setWorkspace(res.data.workspace);
      setWorkspaces(res.data.workspaces);
      pushToast('Workspace created', `Welcome to OBSERVA, ${res.data.user.name}.`, 'success');
    },
    [pushToast]
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // always clear local session
    }
    setApiAuth(null, null);
    setUser(null);
    setWorkspace(null);
    setWorkspaces([]);
    setNotifications([]);
    setUnreadCount(0);
    pushToast('Signed out', 'Your session has ended.', 'info');
  }, [pushToast]);

  const switchWorkspace = useCallback(
    async (workspaceId: string) => {
      try {
        const res = await api.post<{ token: string; workspace: Workspace }>(
          `/auth/workspaces/${workspaceId}/switch`
        );
        setApiAuth(res.data.token, res.data.workspace._id);
        setWorkspace(res.data.workspace);
        socketRef.current?.emit('workspace:switch', res.data.workspace._id);
        setLiveRevision((r) => r + 1);
        pushToast('Workspace switched', `Viewing ${res.data.workspace.name}.`, 'info');
      } catch (err) {
        pushToast('Switch failed', extractApiError(err), 'error');
      }
    },
    [pushToast]
  );

  const createWorkspace = useCallback(
    async (name: string, description?: string) => {
      const res = await api.post<{ workspace: Workspace; workspaces: Workspace[] }>(
        '/auth/workspaces',
        { name, description }
      );
      setApiAuth(getApiToken(), res.data.workspace._id);
      setWorkspace(res.data.workspace);
      setWorkspaces(res.data.workspaces);
      setLiveRevision((r) => r + 1);
      pushToast('Workspace created', `"${res.data.workspace.name}" is ready.`, 'success');
    },
    [pushToast]
  );

  const markNotificationRead = useCallback(async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n._id === id ? { ...n, read: true, readAt: new Date().toISOString() } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    try {
      await api.patch(`/notifications/${id}/read`);
    } catch {
      refreshNotifications();
    }
  }, [refreshNotifications]);

  const markAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    try {
      await api.post('/notifications/read-all');
    } catch {
      refreshNotifications();
    }
  }, [refreshNotifications]);

  const hasRole = useCallback(
    (...roles: Array<User['role']>) => {
      if (!user) return false;
      return roles.includes(user.role);
    },
    [user]
  );

  return (
    <AppContext.Provider
      value={{
        user,
        workspace,
        workspaces,
        health,
        authLoading,
        socketConnected,
        timeRange,
        setTimeRange,
        globalSearch,
        setGlobalSearch,
        notifications,
        unreadCount,
        liveRevision,
        liveEvents,
        accentTheme,
        setAccentTheme,
        login,
        register,
        logout,
        switchWorkspace,
        createWorkspace,
        refreshSession,
        refreshHealth,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        updateUserState: setUser,
        updateWorkspaceState: (next) => {
          setWorkspace(next);
          setWorkspaces((prev) => prev.map((w) => (w._id === next._id ? next : w)));
        },
        hasRole,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
