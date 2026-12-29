import { useEffect, useState } from 'react';
import { Check, Copy, Database, RefreshCw, Send, Wifi } from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { api } from '../lib/api.ts';
import type { Application } from '../types/index.ts';
import { BlurIconSwap, PulseConfirmButton } from '../components/ui/AppleMotion.tsx';
import {
  PageHeader,
  primaryBtnClass,
} from '../components/ui/Primitives.tsx';
import { TestTelemetryModal } from '../components/telemetry/TestTelemetryModal.tsx';

function CodeSnippet({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="glass-panel overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <span className="text-xs font-medium text-[#E4E6F0]">{title}</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] text-[#A1A6BC] transition-colors hover:bg-white/10 hover:text-white"
        >
          <BlurIconSwap activeKey={copied ? 'copied' : 'copy'}>
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
          </BlurIconSwap>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto border-t border-[#1D1D1F]/6 bg-[#F4F5F9] p-4 font-mono text-[11px] leading-relaxed text-[#1D1D1F]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function DeveloperToolsPage() {
  const { health, refreshHealth, socketConnected, liveRevision } = useApp();
  const [apps, setApps] = useState<Application[]>([]);
  const [testOpen, setTestOpen] = useState(false);
  const [healthState, setHealthState] = useState<'idle' | 'loading' | 'confirmed'>('idle');

  const handleCheckHealth = async () => {
    setHealthState('loading');
    await refreshHealth();
    setHealthState('confirmed');
    window.setTimeout(() => setHealthState('idle'), 1400);
  };

  useEffect(() => {
    api.get<{ applications: Application[] }>('/apps').then((r) => setApps(r.data.applications)).catch(() => {});
  }, [liveRevision]);

  const origin = window.location.origin;

  const curlExample = `curl -X POST ${origin}/api/monitor/events \\
  -H "Content-Type: application/json" \\
  -H "x-observa-key: YOUR_APPLICATION_API_KEY" \\
  -d '{
    "method": "GET",
    "endpoint": "/api/users",
    "statusCode": 200,
    "responseTime": 120,
    "environment": "production",
    "timestamp": "${new Date().toISOString()}",
    "message": "Request completed successfully"
  }'`;

  const expressMiddleware = `// OBSERVA Node.js / Express middleware example
const OBSERVA_URL = '${origin}/api/monitor/events';
const OBSERVA_KEY = process.env.OBSERVA_API_KEY;

export function observaMiddleware(req, res, next) {
  const start = Date.now();
  res.on('finish', () => {
    if (!OBSERVA_KEY) return;
    fetch(OBSERVA_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-observa-key': OBSERVA_KEY,
      },
      body: JSON.stringify({
        method: req.method,
        endpoint: req.route?.path || req.path,
        statusCode: res.statusCode,
        responseTime: Date.now() - start,
        environment: process.env.NODE_ENV || 'production',
        timestamp: new Date().toISOString(),
        message: res.statusCode >= 400 ? 'Request returned error status' : 'OK',
      }),
    }).catch(() => {});
  });
  next();
}`;

  const errorCapture = `// Capture application exceptions with stack trace grouping
await fetch('${origin}/api/monitor/events', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-observa-key': process.env.OBSERVA_API_KEY,
  },
  body: JSON.stringify({
    method: 'POST',
    endpoint: '/api/checkout',
    statusCode: 500,
    responseTime: 480,
    environment: 'production',
    errorType: error.name || 'UnhandledError',
    message: error.message,
    stackTrace: error.stack,
  }),
});`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Developer Tools"
        description="API health diagnostics, masked application keys, copy-ready SDK snippets, and live ingestion testing."
        actions={
          <>
            <PulseConfirmButton
              variant="secondary"
              state={healthState}
              idleLabel="Check Health"
              loadingLabel="Checking..."
              confirmedLabel="Healthy"
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              onClick={handleCheckHealth}
            />
            <button type="button" onClick={() => setTestOpen(true)} className={primaryBtnClass}>
              <Send className="h-3.5 w-3.5" />
              Send Test Telemetry
            </button>
          </>
        }
      />

      {/* Real backend & MongoDB connection diagnostics */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="glass-panel rounded-xl p-5">
          <p className="text-xs text-[#9295A5]">API Health</p>
          <p className="mt-2 font-mono text-lg font-semibold text-emerald-400">
            {health ? health.status.toUpperCase() : 'UNREACHABLE'}
          </p>
          <p className="mt-1 font-mono text-xs tabular-nums text-[#65697A]">
            Uptime: {health ? `${health.uptimeSeconds}s` : '—'}
          </p>
        </div>

        <div className="glass-panel rounded-xl p-5">
          <div className="flex items-center gap-2 text-xs text-[#9295A5]">
            <Database className="h-3.5 w-3.5" />
            MongoDB Persistence
          </div>
          <p
            className={`mt-2 font-mono text-lg font-semibold capitalize ${
              health?.database.ready ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {health?.database.ready
              ? health.database.mode === 'embedded'
                ? 'Connected (Built-in)'
                : 'Connected (External)'
              : health?.database.status || 'Unknown'}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#65697A]">
            {health?.database.message || 'Checking database status...'}
          </p>
          {health?.database.externalNotice && (
            <p className="mt-2 text-[11px] leading-relaxed text-amber-300/80">
              {health.database.externalNotice}
            </p>
          )}
        </div>

        <div className="glass-panel rounded-xl p-5">
          <div className="flex items-center gap-2 text-xs text-[#9295A5]">
            <Wifi className="h-3.5 w-3.5" />
            Real-Time Socket.IO
          </div>
          <p
            className={`mt-2 flex items-center gap-2 font-mono text-lg font-semibold ${
              socketConnected ? 'text-emerald-400' : 'text-[#9295A5]'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${socketConnected ? 'bg-emerald-400' : 'bg-[#65697A]'}`}
            />
            {socketConnected ? 'Connected' : 'Disconnected'}
          </p>
          <p className="mt-1 text-xs text-[#65697A]">
            Workspace-isolated WebSocket event channel
          </p>
        </div>
      </div>

      {/* Masked API keys */}
      <section className="glass-panel overflow-hidden rounded-xl">
        <div className="border-b border-white/8 px-5 py-3.5">
          <h2 className="font-display text-sm font-semibold text-white">Application API Keys (Masked)</h2>
          <p className="mt-0.5 text-xs text-[#65697A]">
            Full secret keys are shown only once on creation or rotation in Applications.
          </p>
        </div>
        <div className="divide-y divide-white/[0.05]">
          {apps.length === 0 ? (
            <p className="px-5 py-8 text-xs text-[#65697A]">
              No applications registered yet. Register one under Applications to generate an ingestion key.
            </p>
          ) : (
            apps.map((app) => (
              <div key={app._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs">
                <div>
                  <span className="font-medium text-white">{app.name}</span>
                  <span className="ml-2 text-[#65697A]">· {app.environment}</span>
                </div>
                <code className="font-mono text-[#B4A9FF]">{app.apiKeyPrefix}</code>
              </div>
            ))
          )}
        </div>
      </section>

      {/* REST & SDK integration snippets */}
      <div className="space-y-4">
        <CodeSnippet title="cURL — Single Telemetry Event" code={curlExample} />
        <CodeSnippet title="Node.js / Express Middleware" code={expressMiddleware} />
        <CodeSnippet title="Exception & Stack Trace Reporting" code={errorCapture} />
      </div>

      {/* API Reference summary */}
      <section className="glass-panel overflow-hidden rounded-xl">
        <div className="border-b border-white/8 px-5 py-3.5">
          <h2 className="font-display text-sm font-semibold text-white">REST API Endpoints</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <tbody className="divide-y divide-white/[0.05]">
              {[
                ['POST', '/api/auth/register', 'Register account & create initial workspace'],
                ['POST', '/api/auth/login', 'Authenticate and receive JWT + session cookie'],
                ['GET', '/api/auth/me', 'Fetch current user & active workspace'],
                ['GET/POST', '/api/apps', 'List or register monitored applications'],
                ['POST', '/api/apps/:id/regenerate-key', 'Revoke and rotate app ingestion key'],
                ['POST', '/api/monitor/events', 'Ingest single or batch telemetry (x-observa-key)'],
                ['GET', '/api/monitor/metrics', 'Overview KPIs and chart time-series'],
                ['GET', '/api/monitor/logs', 'Filtered API performance & request logs'],
                ['GET', '/api/monitor/analytics', 'p50/p95/p99 percentiles & app comparisons'],
                ['GET/PATCH', '/api/errors', 'Grouped exception intelligence & resolution'],
                ['GET/POST/PATCH', '/api/incidents', 'Incident lifecycle management'],
                ['GET/POST/PUT/DELETE', '/api/alerts', 'Threshold alert rule configuration'],
                ['GET/PATCH', '/api/notifications', 'In-app notification history & read state'],
                ['GET', '/api/health', 'Backend & MongoDB connection diagnostics'],
              ].map(([method, path, desc]) => (
                <tr key={path} className="hover:bg-white/[0.02]">
                  <td className="px-5 py-2.5 text-[#B4A9FF]">{method}</td>
                  <td className="px-4 py-2.5 text-white">{path}</td>
                  <td className="px-5 py-2.5 font-sans text-[#9295A5]">{desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <TestTelemetryModal open={testOpen} onClose={() => setTestOpen(false)} />
    </div>
  );
}
