import axios, { AxiosError } from 'axios';

let inMemoryToken: string | null = null;
let inMemoryWorkspaceId: string | null = null;

export function setApiAuth(token: string | null, workspaceId?: string | null): void {
  inMemoryToken = token;
  if (workspaceId !== undefined) {
    inMemoryWorkspaceId = workspaceId;
  }
}

export function getApiToken(): string | null {
  return inMemoryToken;
}

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'X-Requested-With': 'OBSERVA',
  },
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  if (inMemoryToken) {
    config.headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  if (inMemoryWorkspaceId) {
    config.headers['x-workspace-id'] = inMemoryWorkspaceId;
  }
  return config;
});

export function extractApiError(error: unknown, fallback = 'Request failed. Please try again.'): string {
  if (error instanceof AxiosError) {
    const data = error.response?.data as { error?: string; message?: string } | undefined;
    if (data?.error) return data.error;
    if (data?.message) return data.message;
    if (error.message === 'Network Error') return 'Unable to reach OBSERVA server.';
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function formatRelativeTime(dateInput?: string | null): string {
  if (!dateInput) return 'Never';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return date.toLocaleDateString();
}

export function formatDateTime(dateInput?: string | null): string {
  if (!dateInput) return '—';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function appNameOf(ref: string | { name?: string } | undefined | null): string {
  if (!ref) return 'Unknown app';
  if (typeof ref === 'string') return ref;
  return ref.name || 'Unknown app';
}

export function appIdOf(ref: string | { _id?: string } | undefined | null): string {
  if (!ref) return '';
  if (typeof ref === 'string') return ref;
  return ref._id || '';
}
