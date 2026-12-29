/**
 * OBSERVA Node.js SDK Example Client
 *
 * Sends real telemetry events (healthy, slow, 4xx, and 5xx exception with stack trace)
 * to your OBSERVA instance over HTTP POST /api/monitor/events.
 *
 * Usage:
 *   OBSERVA_URL=http://localhost:3000 \
 *   OBSERVA_API_KEY=obs_live_xxx \
 *   node examples/observa-node-client.mjs
 */

const baseUrl = (process.env.OBSERVA_URL || 'http://localhost:3000').replace(/\/+$/, '');
const apiKey = (process.env.OBSERVA_API_KEY || '').trim();
const environment = process.env.OBSERVA_ENV || 'production';

if (!apiKey) {
  console.error('Error: Set OBSERVA_API_KEY to an application key generated in OBSERVA.');
  process.exit(1);
}

async function sendEvents(payload) {
  const res = await fetch(`${baseUrl}/api/monitor/events`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-observa-key': apiKey,
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${data.error || res.statusText}`);
  }
  return data;
}

async function main() {
  console.log(`Sending real telemetry batch to ${baseUrl}/api/monitor/events ...`);
  const result = await sendEvents({
    events: [
      {
        method: 'GET',
        endpoint: '/api/health',
        statusCode: 200,
        responseTime: 18,
        environment,
        timestamp: new Date().toISOString(),
        message: 'Health check passed',
      },
      {
        method: 'GET',
        endpoint: '/api/orders',
        statusCode: 200,
        responseTime: 112,
        environment,
        timestamp: new Date().toISOString(),
        message: 'Fetched order list',
        metadata: { region: 'us-east-1' },
      },
      {
        method: 'GET',
        endpoint: '/api/reports/export',
        statusCode: 200,
        responseTime: 1340,
        environment,
        timestamp: new Date().toISOString(),
        message: 'Slow export query completed',
      },
      {
        method: 'POST',
        endpoint: '/api/checkout',
        statusCode: 500,
        responseTime: 520,
        environment,
        timestamp: new Date().toISOString(),
        errorType: 'PaymentTimeoutError',
        message: 'Payment gateway did not respond in time',
        stackTrace:
          'PaymentTimeoutError: Gateway timeout\n    at charge (/app/billing.js:42:11)\n    at checkout (/app/routes.js:88:19)',
      },
    ],
  });

  console.log('Telemetry accepted:', result);
}

main().catch((err) => {
  console.error('Failed to send telemetry:', err.message);
  process.exit(1);
});
