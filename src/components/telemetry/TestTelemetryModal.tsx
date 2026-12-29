import { useState } from 'react';
import { Send, CheckCircle2, AlertTriangle, Copy, Check } from 'lucide-react';
import { api, extractApiError } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { inputClass, Modal, secondaryBtnClass } from '../ui/Primitives.tsx';
import { BlurIconSwap, PulseConfirmButton } from '../ui/AppleMotion.tsx';

interface ScenarioOption {
  id: 'healthy' | 'slow' | 'client_error' | 'server_error' | 'burst';
  label: string;
  description: string;
}

const SCENARIOS: ScenarioOption[] = [
  {
    id: 'healthy',
    label: 'Healthy API request',
    description: 'Sends GET /api/users · 200 OK · 82ms latency',
  },
  {
    id: 'slow',
    label: 'Slow latency spike',
    description: 'Sends GET /api/reports/export · 200 OK · 1,420ms latency',
  },
  {
    id: 'client_error',
    label: 'Client error (404)',
    description: 'Sends GET /api/orders/missing · 404 Not Found · 64ms',
  },
  {
    id: 'server_error',
    label: 'Server exception (500)',
    description: 'Sends POST /api/checkout · 500 with stack trace for error grouping',
  },
  {
    id: 'burst',
    label: 'Mixed 8-event batch',
    description: 'Sends 5 healthy, 1 slow, 1 404, and 1 500 event in one batch',
  },
];

function buildPayload(scenario: ScenarioOption['id'], environment: string) {
  const now = new Date().toISOString();
  if (scenario === 'healthy') {
    return {
      method: 'GET',
      endpoint: '/api/users',
      statusCode: 200,
      responseTime: 82,
      environment,
      timestamp: now,
      message: 'Request completed successfully',
      metadata: { region: 'us-east-1', source: 'observa-test-sender' },
    };
  }
  if (scenario === 'slow') {
    return {
      method: 'GET',
      endpoint: '/api/reports/export',
      statusCode: 200,
      responseTime: 1420,
      environment,
      timestamp: now,
      message: 'Export query exceeded normal latency threshold',
      metadata: { rows: 12450, source: 'observa-test-sender' },
    };
  }
  if (scenario === 'client_error') {
    return {
      method: 'GET',
      endpoint: '/api/orders/missing',
      statusCode: 404,
      responseTime: 64,
      environment,
      timestamp: now,
      message: 'Order resource not found',
      metadata: { source: 'observa-test-sender' },
    };
  }
  if (scenario === 'server_error') {
    return {
      method: 'POST',
      endpoint: '/api/checkout',
      statusCode: 500,
      responseTime: 512,
      environment,
      timestamp: now,
      errorType: 'PaymentGatewayTimeout',
      message: 'Upstream payment processor timed out after 500ms',
      stackTrace:
        'PaymentGatewayTimeout: Upstream processor timed out\n    at chargeCard (/app/services/billing.js:118:11)\n    at processCheckout (/app/routes/checkout.js:42:22)\n    at Layer.handle [as handle_request] (express/lib/router/layer.js:95:5)',
      metadata: { retryable: true, source: 'observa-test-sender' },
    };
  }

  return {
    events: [
      { method: 'GET', endpoint: '/api/health', statusCode: 200, responseTime: 19, environment, message: 'Health check OK' },
      { method: 'GET', endpoint: '/api/users', statusCode: 200, responseTime: 74, environment, message: 'Listed users' },
      { method: 'POST', endpoint: '/api/sessions', statusCode: 201, responseTime: 112, environment, message: 'Session created' },
      { method: 'GET', endpoint: '/api/projects', statusCode: 200, responseTime: 148, environment, message: 'Fetched projects' },
      { method: 'PUT', endpoint: '/api/settings', statusCode: 200, responseTime: 96, environment, message: 'Settings saved' },
      { method: 'GET', endpoint: '/api/reports/export', statusCode: 200, responseTime: 1380, environment, message: 'Slow analytics export' },
      { method: 'GET', endpoint: '/api/orders/missing', statusCode: 404, responseTime: 53, environment, message: 'Order not found' },
      {
        method: 'POST',
        endpoint: '/api/checkout',
        statusCode: 500,
        responseTime: 495,
        environment,
        errorType: 'PaymentGatewayTimeout',
        message: 'Upstream payment processor timed out',
        stackTrace:
          'PaymentGatewayTimeout: Upstream processor timed out\n    at chargeCard (/app/services/billing.js:118:11)\n    at processCheckout (/app/routes/checkout.js:42:22)',
      },
    ],
  };
}

export function TestTelemetryModal({
  open,
  onClose,
  defaultApiKey = '',
  defaultEnvironment = 'production',
  applicationName,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  defaultApiKey?: string;
  defaultEnvironment?: 'development' | 'staging' | 'production';
  applicationName?: string;
  onSent?: () => void;
}) {
  const { pushToast } = useToast();
  const [apiKey, setApiKey] = useState(defaultApiKey);
  const [scenario, setScenario] = useState<ScenarioOption['id']>('burst');
  const [environment, setEnvironment] = useState(defaultEnvironment);
  const [sendState, setSendState] = useState<'idle' | 'loading' | 'confirmed'>('idle');
  const [result, setResult] = useState<{ accepted: number; groupedErrors: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const effectiveKey = apiKey || defaultApiKey;

  const handleSend = async () => {
    if (!effectiveKey.trim()) {
      setError('Paste the application API key returned during creation or regeneration.');
      return;
    }
    setSendState('loading');
    setError(null);
    setResult(null);
    try {
      const payload = buildPayload(scenario, environment);
      const res = await api.post<{ accepted: number; groupedErrors: number }>(
        '/monitor/events',
        payload,
        {
          headers: {
            'x-observa-key': effectiveKey.trim(),
          },
        }
      );
      setResult(res.data);
      setSendState('confirmed');
      window.setTimeout(() => setSendState('idle'), 1800);
      pushToast(
        'Telemetry ingested',
        `Accepted ${res.data.accepted} event(s) via POST /api/monitor/events.`,
        'success'
      );
      onSent?.();
    } catch (err) {
      setSendState('idle');
      setError(extractApiError(err, 'Failed to send telemetry.'));
    }
  };

  const handleCopyCurl = () => {
    const origin = window.location.origin;
    const cmd = `curl -X POST ${origin}/api/monitor/events \\
  -H "Content-Type: application/json" \\
  -H "x-observa-key: ${effectiveKey || 'YOUR_APPLICATION_API_KEY'}" \\
  -d '${JSON.stringify(buildPayload('healthy', environment))}'`;
    navigator.clipboard.writeText(cmd);
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 1800);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Send Test Telemetry"
      subtitle={
        applicationName
          ? `Fires a real HTTP POST /api/monitor/events request for "${applicationName}".`
          : 'Fires a real authenticated HTTP request into your ingestion pipeline.'
      }
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#E4E6F0]">
            Application API Key (`x-observa-key`)
          </label>
          <input
            type="text"
            value={apiKey || defaultApiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="obs_live_..."
            className={`${inputClass} font-mono text-xs`}
          />
          <p className="mt-1.5 text-xs text-[#8E94AB]">
            Keys are SHA-256 hashed on the server and never stored in plaintext. Paste the key shown when creating or regenerating your app.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#E4E6F0]">Environment</label>
            <select
              value={environment}
              onChange={(e) =>
                setEnvironment(e.target.value as 'development' | 'staging' | 'production')
              }
              className={inputClass}
            >
              <option value="production">Production</option>
              <option value="staging">Staging</option>
              <option value="development">Development</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#E4E6F0]">Scenario</label>
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value as ScenarioOption['id'])}
              className={inputClass}
            >
              {SCENARIOS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-2xl border border-[#1D1D1F]/8 bg-[#F4F5F9] p-3.5 text-xs text-[#6E6E73]">
          {SCENARIOS.find((s) => s.id === scenario)?.description}
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-400/30 bg-rose-500/12 p-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/30 bg-emerald-500/12 p-3 text-xs text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Persisted <strong className="font-mono">{result.accepted}</strong> telemetry event(s)
              {result.groupedErrors > 0 ? ` and grouped ${result.groupedErrors} error(s)` : ''}. Live dashboard updates broadcast over Socket.IO.
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
          <button type="button" onClick={handleCopyCurl} className={secondaryBtnClass}>
            <BlurIconSwap activeKey={copiedCurl ? 'copied' : 'copy'}>
              {copiedCurl ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
            </BlurIconSwap>
            {copiedCurl ? 'Copied cURL' : 'Copy cURL'}
          </button>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={secondaryBtnClass}>
              Close
            </button>
            <PulseConfirmButton
              state={sendState}
              idleLabel="Send Test Telemetry"
              loadingLabel="Ingesting..."
              confirmedLabel="Ingested"
              icon={<Send className="h-3.5 w-3.5" />}
              onClick={handleSend}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
