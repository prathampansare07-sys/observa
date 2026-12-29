/**
 * OBSERVA API Smoke & Integration Test Suite
 *
 * Verifies:
 *   1. /api/health responds with accurate backend & MongoDB status
 *   2. Unauthenticated access to protected routes returns 401
 *   3. Invalid x-observa-key returns 401 (or 503 if MongoDB is unconfigured)
 *   4. When MongoDB is connected, runs full end-to-end flow:
 *      register -> create app -> ingest telemetry -> error grouping -> incident lifecycle -> cleanup
 *
 * Usage:
 *   OBSERVA_URL=http://localhost:3000 npm run test:api
 */

import assert from 'node:assert/strict';

const BASE = (process.env.OBSERVA_URL || 'http://localhost:3000').replace(/\/+$/, '');

async function request(path: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'OBSERVA',
      ...(init.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function run() {
  console.log(`[Smoke] Checking ${BASE}/api/health`);
  const health = await request('/api/health');
  assert.equal(health.status, 200, 'Health endpoint should return 200');
  assert.equal(health.body.status, 'ok');
  console.log(`[Smoke] DB status: ${health.body.database?.status}`);

  const invalidKey = await request('/api/monitor/events', {
    method: 'POST',
    headers: { 'x-observa-key': 'obs_live_invalid_test_key_0000' },
    body: JSON.stringify({
      method: 'GET',
      endpoint: '/api/ping',
      statusCode: 200,
      responseTime: 10,
    }),
  });

  if (!health.body.database?.ready) {
    assert.equal(invalidKey.status, 503, 'Should return 503 when MongoDB is not configured');
    console.log('[Smoke] Verified clean 503 behavior while MONGODB_URI is unconfigured.');
    return;
  }

  assert.equal(invalidKey.status, 401, 'Invalid API key must return 401');

  const unauthApps = await request('/api/apps');
  assert.equal(unauthApps.status, 401, 'Protected route must require authentication');

  // Full E2E flow against live MongoDB
  const email = `smoke-${Date.now()}@observa.test`;
  const reg = await request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Smoke Tester',
      email,
      password: 'StrongPassword123!',
      workspaceName: 'Smoke Workspace',
    }),
  });
  assert.equal(reg.status, 201, `Register failed: ${JSON.stringify(reg.body)}`);
  const token = reg.body.token as string;
  const authHeader = { Authorization: `Bearer ${token}` };

  const created = await request('/api/apps', {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({
      name: 'Smoke API',
      environment: 'staging',
      platform: 'Node.js',
    }),
  });
  assert.equal(created.status, 201);
  const appId = created.body.application._id as string;
  const apiKey = created.body.apiKey as string;

  const now = Date.now();
  const omittedTimestamp = await request('/api/monitor/events', {
    method: 'POST',
    headers: { 'x-observa-key': apiKey },
    body: JSON.stringify({
      method: 'GET',
      endpoint: '/api/timestamp-omitted',
      statusCode: 200,
      responseTime: 10,
    }),
  });
  assert.equal(omittedTimestamp.status, 201, 'Omitted timestamp should default to now');

  const allowedFutureTimestamp = await request('/api/monitor/events', {
    method: 'POST',
    headers: { 'x-observa-key': apiKey },
    body: JSON.stringify({
      method: 'GET',
      endpoint: '/api/timestamp-valid-future',
      statusCode: 200,
      responseTime: 10,
      timestamp: new Date(now + 4 * 60 * 1000).toISOString(),
    }),
  });
  assert.equal(allowedFutureTimestamp.status, 201, 'Timestamp within 5 minutes future should be accepted');

  const tooFarFutureTimestamp = await request('/api/monitor/events', {
    method: 'POST',
    headers: { 'x-observa-key': apiKey },
    body: JSON.stringify({
      method: 'GET',
      endpoint: '/api/timestamp-too-future',
      statusCode: 200,
      responseTime: 10,
      timestamp: new Date(now + 6 * 60 * 1000).toISOString(),
    }),
  });
  assert.equal(tooFarFutureTimestamp.status, 400, 'Timestamp beyond 5 minutes future should be rejected');

  const tooOldTimestamp = await request('/api/monitor/events', {
    method: 'POST',
    headers: { 'x-observa-key': apiKey },
    body: JSON.stringify({
      method: 'GET',
      endpoint: '/api/timestamp-too-old',
      statusCode: 200,
      responseTime: 10,
      timestamp: new Date(now - 7 * 24 * 60 * 60 * 1000 - 60 * 1000).toISOString(),
    }),
  });
  assert.equal(tooOldTimestamp.status, 400, 'Timestamp older than 7 days should be rejected');

  // Create alert rule: error_rate > 1%
  const rule = await request('/api/alerts', {
    method: 'POST',
    headers: authHeader,
    body: JSON.stringify({
      applicationId: appId,
      name: 'Smoke High Error Rate',
      condition: 'error_rate',
      threshold: 1,
      evaluationPeriodMinutes: 5,
      severity: 'high',
    }),
  });
  assert.equal(rule.status, 201);

  // Ingest telemetry including 500 error
  const ingest = await request('/api/monitor/events', {
    method: 'POST',
    headers: { 'x-observa-key': apiKey },
    body: JSON.stringify({
      events: [
        { method: 'GET', endpoint: '/api/ok', statusCode: 200, responseTime: 45 },
        {
          method: 'POST',
          endpoint: '/api/fail',
          statusCode: 500,
          responseTime: 320,
          errorType: 'SmokeTestError',
          message: 'Simulated failure for verification',
          stackTrace: 'SmokeTestError: boom\n    at test (/smoke.ts:1:1)',
        },
      ],
    }),
  });
  assert.equal(ingest.status, 201);
  assert.equal(ingest.body.accepted, 2);
  assert.equal(ingest.body.groupedErrors, 1);

  const metrics = await request('/api/monitor/metrics?range=1h', { headers: authHeader });
  assert.equal(metrics.status, 200);
  assert.ok(metrics.body.kpis.totalRequests >= 2);

  const incidents = await request('/api/incidents', { headers: authHeader });
  assert.equal(incidents.status, 200);
  assert.ok(incidents.body.incidents.length >= 1, 'Alert rule should auto-create an incident');

  const firstIncidentId = incidents.body.incidents[0]._id as string;
  const resolved = await request(`/api/incidents/${firstIncidentId}`, {
    method: 'PATCH',
    headers: authHeader,
    body: JSON.stringify({ status: 'resolved' }),
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.incident.status, 'resolved');

  // Cleanup app
  const del = await request(`/api/apps/${appId}`, { method: 'DELETE', headers: authHeader });
  assert.equal(del.status, 200);

  console.log('[Smoke] Full E2E integration test passed!');
}

run().catch((err) => {
  console.error('[Smoke] FAILED:', err);
  process.exit(1);
});
