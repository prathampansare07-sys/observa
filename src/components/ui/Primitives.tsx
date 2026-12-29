import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, AlertTriangle, CheckCircle2, Info, Download, Check, Loader2 } from 'lucide-react';
import type { SeverityLevel, TimeRange } from '../../types/index.ts';
import { api } from '../../lib/api.ts';
import {
  AnimatedNumber,
  APPLE_SPRING,
  BlurIconSwap,
  MaskReveal,
  RUBBER_SPRING,
} from './AppleMotion.tsx';

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <motion.div
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.94 }}
      transition={RUBBER_SPRING}
      className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
    >
      <svg
        width="32"
        height="32"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 drop-shadow-[0_6px_14px_rgba(0,113,227,0.28)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="obsAppleBrand" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0071E3" />
            <stop offset="52%" stopColor="#7C5CFA" />
            <stop offset="100%" stopColor="#E64980" />
          </linearGradient>
        </defs>
        <rect
          width="32"
          height="32"
          rx="9"
          fill="#944444"
          className="ml-[15px] border-[5px] bg-[#944444] text-[27px]"
        />
        <circle cx="16" cy="16" r="7" stroke="#FFFFFF" strokeWidth="2" />
        <circle cx="16" cy="16" r="2.6" fill="#FFFFFF" />
      </svg>
      {!compact && (
        <span className="ml-[7px] mt-0 pl-[10px] pr-[13px] text-left font-[Verdana] text-[21px] font-bold not-italic leading-[32.5px] tracking-[-0.02em] text-[#1D1D1F] no-underline">
          OBSERVA
        </span>
      )}
    </motion.div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <MaskReveal>
          <h1
            className={`font-display font-bold tracking-[-0.035em] text-[#1D1D1F] ${
              title === 'Overview'
                ? 'mt-0 text-[32px] leading-[50.6px]'
                : 'text-[32px] leading-[1.1] sm:text-[36px]'
            }`}
          >
            {title}
          </h1>
        </MaskReveal>
        {description && (
          <MaskReveal delay={0.05}>
            <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-[#6E6E73]">
              {description}
            </p>
          </MaskReveal>
        )}
      </div>
      {actions && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
          className="flex shrink-0 flex-wrap items-center gap-2.5"
        >
          {actions}
        </motion.div>
      )}
    </div>
  );
}

export function MetricTile({
  label,
  value,
  meta,
  tone = 'default',
  tint,
}: {
  label: string;
  value: string | number;
  meta?: string;
  tone?: 'default' | 'accent' | 'healthy' | 'warning' | 'critical';
  tint?: 'violet' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'teal';
}) {
  const valueTone =
    tone === 'accent'
      ? 'text-[#0071E3]'
      : tone === 'healthy'
        ? 'text-[#058855]'
        : tone === 'warning'
          ? 'text-[#B45309]'
          : tone === 'critical'
            ? 'text-[#C81E45]'
            : 'text-[#1D1D1F]';

  const tintClass =
    tint === 'violet'
      ? 'glass-tint-violet'
      : tint === 'cyan'
        ? 'glass-tint-cyan'
        : tint === 'emerald'
          ? 'glass-tint-emerald'
          : tint === 'amber'
            ? 'glass-tint-amber'
            : tint === 'rose'
              ? 'glass-tint-rose'
              : tint === 'teal'
                ? 'glass-tint-teal'
                : '';

  return (
    <motion.div
      whileHover={{ y: -4, scale: 1.015 }}
      whileTap={{ scale: 0.98 }}
      transition={RUBBER_SPRING}
      className={`glass-panel ${tintClass} rounded-[24px] px-5 py-4.5`}
    >
      <p className="text-[13px] font-medium text-[#6E6E73]">{label}</p>
      <p className={`mt-2 font-display text-[30px] font-bold tabular-nums leading-none tracking-[-0.03em] ${valueTone}`}>
        <AnimatedNumber value={value} />
      </p>
      {meta && <p className="mt-2 text-xs text-[#86868B]">{meta}</p>}
    </motion.div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <MaskReveal>
      <div className="glass-panel flex flex-col items-center justify-center rounded-[26px] px-6 py-16 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#0071E3] via-[#7C5CFA] to-[#E64980] text-white shadow-lg shadow-[#0071E3]/25">
          <Icon className="h-6 w-6" />
        </div>
        <h3 className="mt-5 font-display text-xl font-bold text-[#1D1D1F]">{title}</h3>
        <p className="mt-2 max-w-md text-[15px] leading-relaxed text-[#6E6E73]">{description}</p>
        {action && <div className="mt-6 flex flex-wrap items-center justify-center gap-3">{action}</div>}
      </div>
    </MaskReveal>
  );
}

export function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="glass-skeleton h-12 w-full rounded-2xl border border-[#1D1D1F]/5"
        />
      ))}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={onClose}
            className="absolute inset-0 bg-[#1D1D1F]/28 backdrop-blur-md"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 20, scale: 0.94, filter: 'blur(8px)' }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: 12, scale: 0.96, filter: 'blur(4px)' }}
            transition={APPLE_SPRING}
            className={`glass-panel relative z-10 w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-[28px] p-7 shadow-[0_32px_80px_rgba(15,23,42,0.18)]`}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1D1D1F]">{title}</h2>
                {subtitle && <p className="mt-1 text-xs leading-relaxed text-[#6E6E73]">{subtitle}</p>}
              </div>
              <motion.button
                type="button"
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.9 }}
                onClick={onClose}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1D1D1F]/[0.06] text-[#6E6E73] transition-colors hover:bg-[#1D1D1F]/12 hover:text-[#1D1D1F]"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </motion.button>
            </div>
            <div className="mt-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <p className="text-sm leading-relaxed text-[#6E6E73]">{description}</p>
      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button type="button" onClick={onClose} disabled={loading} className={secondaryBtnClass}>
          Cancel
        </button>
        <motion.button
          type="button"
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.94 }}
          transition={RUBBER_SPRING}
          onClick={onConfirm}
          disabled={loading}
          className={`liquid-btn btn-solid-primary min-h-[40px] rounded-full px-5 py-2 text-[13px] font-semibold text-white transition-all disabled:opacity-50 ${
            destructive
              ? 'bg-gradient-to-br from-rose-500 to-red-600 shadow-lg shadow-rose-500/25 border border-white/30 hover:brightness-105'
              : 'liquid-btn-primary'
          }`}
        >
          <BlurIconSwap activeKey={loading ? 'loading' : 'idle'}>
            <span>{loading ? 'Processing...' : confirmLabel}</span>
          </BlurIconSwap>
        </motion.button>
      </div>
    </Modal>
  );
}

export function SeverityText({ severity }: { severity: SeverityLevel }) {
  const map = {
    critical: { label: 'Critical', color: 'text-[#C81E45]', Icon: AlertTriangle },
    high: { label: 'High', color: 'text-[#C2410C]', Icon: AlertTriangle },
    medium: { label: 'Medium', color: 'text-[#B45309]', Icon: Info },
    low: { label: 'Low', color: 'text-[#6E6E73]', Icon: Info },
  };
  const item = map[severity] || map.medium;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${item.color}`}>
      <item.Icon className="h-3.5 w-3.5 shrink-0" />
      {item.label}
    </span>
  );
}

export function HealthText({ status }: { status: 'healthy' | 'degraded' | 'down' | 'unknown' }) {
  const map = {
    healthy: { label: 'Healthy', color: 'text-[#058855]', Icon: CheckCircle2 },
    degraded: { label: 'Degraded', color: 'text-[#B45309]', Icon: AlertTriangle },
    down: { label: 'Down', color: 'text-[#C81E45]', Icon: AlertTriangle },
    unknown: { label: 'No telemetry', color: 'text-[#6E6E73]', Icon: Info },
  };
  const item = map[status] || map.unknown;
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${item.color}`}>
      <item.Icon className="h-3.5 w-3.5 shrink-0" />
      {item.label}
    </span>
  );
}

export function StatusCodeText({ code }: { code: number }) {
  const color =
    code >= 500
      ? 'text-[#C81E45]'
      : code >= 400
        ? 'text-[#B45309]'
        : code >= 300
          ? 'text-[#0071E3]'
          : 'text-[#058855]';
  return <span className={`font-mono text-xs font-semibold tabular-nums ${color}`}>{code}</span>;
}

export function ExportButton({
  type,
  range = '24h',
  format = 'csv',
  label,
}: {
  type: 'events' | 'errors' | 'incidents';
  range?: TimeRange;
  format?: 'csv' | 'json';
  label?: string;
}) {
  const [state, setState] = useState<'idle' | 'loading' | 'done'>('idle');

  const handleExport = async () => {
    setState('loading');
    try {
      const res = await api.get(`/monitor/export?type=${type}&format=${format}&range=${range}`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], {
        type: format === 'json' ? 'application/json' : 'text/csv;charset=utf-8;',
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `observa-${type}-${range}-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setState('done');
      window.setTimeout(() => setState('idle'), 1500);
    } catch {
      setState('idle');
    }
  };

  return (
    <motion.button
      type="button"
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.94 }}
      transition={RUBBER_SPRING}
      onClick={handleExport}
      disabled={state === 'loading'}
      className={secondaryBtnClass}
      title={`Download ${type} as ${format.toUpperCase()}`}
    >
      <BlurIconSwap activeKey={state}>
        {state === 'loading' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : state === 'done' ? (
          <Check className="h-3.5 w-3.5 text-[#058855]" />
        ) : (
          <Download className="h-3.5 w-3.5" />
        )}
      </BlurIconSwap>
      <span>{label || `Export ${format.toUpperCase()}`}</span>
    </motion.button>
  );
}

export const inputClass =
  'w-full min-h-[42px] rounded-2xl border border-[#1D1D1F]/12 bg-white/80 px-4 py-2.5 text-[14px] text-[#1D1D1F] placeholder-[#86868B] outline-none backdrop-blur-xl transition-all focus:border-[#0071E3] focus:bg-white focus:ring-4 focus:ring-[#0071E3]/14';

export const primaryBtnClass =
  'liquid-btn liquid-btn-primary btn-solid-primary inline-flex min-h-[40px] items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-full px-5 py-2 text-[13px] font-semibold text-white transition-all active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0071E3]/50 disabled:opacity-50';

export const secondaryBtnClass =
  'liquid-btn liquid-btn-secondary inline-flex min-h-[40px] items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold text-[#1D1D1F] transition-all active:scale-[0.94] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D1D1F]/20 disabled:opacity-50';
