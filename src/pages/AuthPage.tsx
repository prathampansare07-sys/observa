import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, Database, Eye, EyeOff, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { extractApiError } from '../lib/api.ts';
import {
  AmbientAurora,
  APPLE_SPRING,
  BlurIconSwap,
  IndeterminateBar,
  MaskReveal,
} from '../components/ui/AppleMotion.tsx';
import { BrandMark, inputClass, primaryBtnClass } from '../components/ui/Primitives.tsx';

export function AuthPage() {
  const { login, register, health, refreshHealth } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dbUnavailable = health && !health.database.ready;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register' && name.trim().length < 2) {
      setError('Enter your full name (at least 2 characters).');
      return;
    }
    if (!email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < (mode === 'register' ? 8 : 1)) {
      setError(
        mode === 'register'
          ? 'Password must be at least 8 characters.'
          : 'Enter your password.'
      );
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register({
          name: name.trim(),
          email: email.trim(),
          password,
          workspaceName: workspaceName.trim() || undefined,
        });
      }
    } catch (err) {
      setError(extractApiError(err, 'Authentication failed.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ambient-obsidian flex min-h-screen w-full items-center justify-center px-4 py-12">
      <AmbientAurora />
      <div className="grid w-full max-w-5xl grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
        {/* Left editorial brand statement with mask reveal */}
        <div className="flex flex-col justify-between py-2 lg:col-span-6 lg:pr-8">
          <div>
            <BrandMark />
            <MaskReveal delay={0.05}>
              <h1 className="mt-10 bg-gradient-to-r from-[#1D1D1F] via-[#0071E3] to-[#7C5CFA] bg-clip-text font-display text-4xl font-bold leading-[1.08] tracking-[-0.04em] text-transparent sm:text-5xl">
                See everything. Understand everything. Monitor everything.
              </h1>
            </MaskReveal>
            <MaskReveal delay={0.12}>
              <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[#6E6E73]">
                Centralized application intelligence for engineering teams. Track real API latency, grouped exceptions, uptime availability, and threshold-driven incidents in a luminous Apple Liquid Glass workspace.
              </p>
            </MaskReveal>
          </div>

          <div className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[#1D1D1F]/10 pt-6 text-xs">
            <div>
              <p className="font-semibold text-[#0071E3]">Real telemetry ingestion</p>
              <p className="mt-1 text-[#6E6E73]">
                Per-app SHA-256 hashed API keys via `POST /api/monitor/events`.
              </p>
            </div>
            <div>
              <p className="font-semibold text-[#7C5CFA]">Workspace RBAC</p>
              <p className="mt-1 text-[#6E6E73]">
                Admin, Developer, Support Agent, and Viewer access levels.
              </p>
            </div>
            <div>
              <p className="font-semibold text-[#E64980]">Error intelligence</p>
              <p className="mt-1 text-[#6E6E73]">
                Fingerprinted exception grouping with sanitized stack traces.
              </p>
            </div>
            <div>
              <p className="font-semibold text-[#058855]">Live Socket.IO updates</p>
              <p className="mt-1 text-[#6E6E73]">
                Authenticated workspace rooms broadcast incidents instantaneously.
              </p>
            </div>
          </div>
        </div>

        {/* Right glass auth form with shared layoutId mode switch */}
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.96, filter: 'blur(6px)' }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
          transition={APPLE_SPRING}
          className="glass-panel relative flex flex-col justify-center overflow-hidden rounded-[28px] p-6 sm:p-9 lg:col-span-6"
        >
          <div className="pointer-events-none absolute inset-x-0 top-0">
            <IndeterminateBar active={loading || Boolean(health?.database.status === 'connecting')} />
          </div>

          <div className="flex items-center gap-1 rounded-full border border-[#1D1D1F]/10 bg-[#1D1D1F]/[0.04] p-1">
            {(['login', 'register'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setError(null);
                }}
                className={`relative flex-1 rounded-full py-2.5 text-[13px] font-semibold transition-colors ${
                  mode === m ? 'btn-solid-primary text-white' : 'text-[#6E6E73] hover:text-[#1D1D1F]'
                }`}
              >
                {mode === m && (
                  <motion.span
                    layoutId="auth-mode-glass"
                    transition={APPLE_SPRING}
                    className="liquid-btn-primary absolute inset-0 -z-10 rounded-full"
                  />
                )}
                {m === 'login' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>

          {dbUnavailable && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-200">
              <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="flex-1">
                <p className="font-medium text-amber-300">
                  {health.database.status === 'connecting'
                    ? 'Starting MongoDB engine...'
                    : 'Database connecting'}
                </p>
                <p className="mt-0.5 text-amber-200/80">{health.database.message}</p>
                <button
                  type="button"
                  onClick={refreshHealth}
                  className="mt-2 inline-flex items-center gap-1.5 font-medium text-amber-300 underline underline-offset-2 hover:text-white"
                >
                  <RefreshCw className="h-3 w-3" />
                  Recheck connection
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Full name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className={inputClass}
                  autoComplete="name"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Work email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className={inputClass}
                autoComplete="email"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                  className={`${inputClass} pr-10`}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#8E94AB] transition-colors hover:bg-white/10 hover:text-white"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  <BlurIconSwap activeKey={showPassword ? 'shown' : 'hidden'}>
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </BlurIconSwap>
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#D6D8E2]">
                  Workspace name <span className="text-[#65697A]">(optional)</span>
                </label>
                <input
                  type="text"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  placeholder="Acme Engineering"
                  className={inputClass}
                />
                <p className="mt-1.5 text-[11px] text-[#65697A]">
                  You will be the Administrator of your new isolated workspace.
                </p>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-300">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className={`${primaryBtnClass} w-full py-2.5 text-sm`}
            >
              {loading
                ? mode === 'login'
                  ? 'Signing in...'
                  : 'Creating workspace...'
                : mode === 'login'
                  ? 'Sign in to OBSERVA'
                  : 'Create account'}
            </button>
          </form>
        </motion.div>
      </div>
    </div>
  );
}
