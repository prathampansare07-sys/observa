import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  ActivityLog,
  Application,
  ErrorEvent,
  Incident,
  MonitoringEvent,
} from '../models/index.ts';
import type { SeverityLevel } from '../models/index.ts';
import {
  authenticateApiKey,
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import { emitToWorkspace } from '../realtime/socket.ts';
import { evaluateAppHealthAndAlerts } from '../services/alertEvaluator.ts';
import {
  buildErrorFingerprint,
  escapeRegex,
  getTimeRangeStart,
  isValidObjectId,
  percentile,
  redactStringSecrets,
  sanitizeMetadata,
  sanitizeStackTrace,
} from '../utils/security.ts';

const router = Router();

const ingestLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Ingestion rate limit exceeded. Please throttle telemetry requests.' },
});

const singleEventSchema = z.object({
  method: z.string().trim().min(2).max(12).default('GET'),
  endpoint: z.string().trim().min(1).max(240),
  statusCode: z.number().int().min(100).max(599),
  responseTime: z.number().min(0).max(300000),
  environment: z.enum(['development', 'staging', 'production']).optional(),
  timestamp: z.string().datetime().optional(),
  message: z.string().max(600).optional(),
  errorType: z.string().max(120).optional(),
  stackTrace: z.string().max(6000).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const batchSchema = z.object({
  events: z.array(singleEventSchema).min(1).max(50),
});

const MAX_FUTURE_TIMESTAMP_MS = 5 * 60 * 1000;
const MAX_PAST_TIMESTAMP_MS = 7 * 24 * 60 * 60 * 1000;

// Public telemetry ingestion endpoint protected by x-observa-key
router.post(
  '/events',
  ingestLimiter,
  authenticateApiKey,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const app = req.monitoredApp!;
    const rawBody = req.body;
    const eventsInput = Array.isArray(rawBody?.events)
      ? batchSchema.parse(rawBody).events
      : [singleEventSchema.parse(rawBody)];

    const validationNow = Date.now();
    const earliestTimestamp = validationNow - MAX_PAST_TIMESTAMP_MS;
    const latestTimestamp = validationNow + MAX_FUTURE_TIMESTAMP_MS;

    for (const item of eventsInput) {
      if (!item.timestamp) continue;

      const eventTime = new Date(item.timestamp);
      if (
        Number.isNaN(eventTime.getTime()) ||
        eventTime.getTime() < earliestTimestamp ||
        eventTime.getTime() > latestTimestamp
      ) {
        throw new HttpError(
          400,
          'Event timestamp must be within 7 days in the past and 5 minutes in the future.'
        );
      }
    }

    const docsToInsert = [];
    let groupedErrors = 0;

    for (const item of eventsInput) {
      const eventTime = item.timestamp ? new Date(item.timestamp) : new Date();
      const safeMessage = redactStringSecrets((item.message || '').trim()).slice(0, 600);
      const safeStack = sanitizeStackTrace(item.stackTrace);
      const isError = item.statusCode >= 400 || Boolean(item.errorType || safeStack);
      const isSlow = item.responseTime >= 800;

      const doc = {
        workspaceId: app.workspaceId,
        applicationId: app._id,
        method: item.method.toUpperCase(),
        endpoint: item.endpoint.startsWith('/') ? item.endpoint : `/${item.endpoint}`,
        statusCode: item.statusCode,
        responseTime: Math.round(item.responseTime),
        environment: item.environment || app.environment,
        message: safeMessage,
        errorType: item.errorType ? item.errorType.slice(0, 120) : undefined,
        stackTrace: safeStack || undefined,
        metadata: sanitizeMetadata(item.metadata),
        isError,
        isSlow,
        timestamp: Number.isNaN(eventTime.getTime()) ? new Date() : eventTime,
      };
      docsToInsert.push(doc);

      if (item.statusCode >= 500 || Boolean(item.errorType || safeStack)) {
        const errorType =
          item.errorType?.trim() || (item.statusCode >= 500 ? `HTTP ${item.statusCode}` : 'ApplicationError');
        const message =
          safeMessage || `Unexpected error on ${doc.method} ${doc.endpoint} (HTTP ${doc.statusCode})`;
        const fingerprint = buildErrorFingerprint(errorType, message, doc.endpoint);
        const severity: SeverityLevel =
          item.statusCode >= 503 || errorType.toLowerCase().includes('fatal')
            ? 'critical'
            : item.statusCode >= 500
              ? 'high'
              : 'medium';

        await ErrorEvent.findOneAndUpdate(
          { workspaceId: app.workspaceId, applicationId: app._id, fingerprint },
          {
            $set: {
              errorType,
              message,
              ...(safeStack ? { stackTrace: safeStack } : {}),
              method: doc.method,
              statusCode: doc.statusCode,
              environment: doc.environment,
              severity,
              lastOccurrence: doc.timestamp,
            },
            $setOnInsert: {
              workspaceId: app.workspaceId,
              applicationId: app._id,
              fingerprint,
              endpoint: doc.endpoint,
              firstOccurrence: doc.timestamp,
              status: 'open',
            },
            $inc: { occurrenceCount: 1 },
          },
          { upsert: true, returnDocument: 'after' }
        );
        groupedErrors += 1;
      }
    }

    const inserted = await MonitoringEvent.insertMany(docsToInsert);

    // Emit compact real-time delta to workspace room
    emitToWorkspace(app.workspaceId.toString(), 'event:created', {
      applicationId: app._id.toString(),
      applicationName: app.name,
      count: inserted.length,
      groupedErrors,
      latest: inserted.slice(-3).map((ev) => ({
        _id: ev._id,
        method: ev.method,
        endpoint: ev.endpoint,
        statusCode: ev.statusCode,
        responseTime: ev.responseTime,
        environment: ev.environment,
        isError: ev.isError,
        timestamp: ev.timestamp,
      })),
    });

    // Update health & evaluate alert rules
    await evaluateAppHealthAndAlerts(app);

    res.status(201).json({
      accepted: inserted.length,
      groupedErrors,
      applicationId: app._id.toString(),
      applicationName: app.name,
    });
  })
);

// Authenticated dashboard & analytics endpoints
router.use(requireAuth);

router.get(
  '/metrics',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const workspaceId = req.workspace!._id;
    const range = typeof req.query.range === 'string' ? req.query.range : '24h';
    const since = getTimeRangeStart(range);
    const applicationId =
      typeof req.query.applicationId === 'string' && isValidObjectId(req.query.applicationId)
        ? new mongoose.Types.ObjectId(req.query.applicationId)
        : undefined;
    const environment =
      typeof req.query.environment === 'string' &&
      ['development', 'staging', 'production'].includes(req.query.environment)
        ? req.query.environment
        : undefined;

    const eventMatch: Record<string, unknown> = {
      workspaceId,
      timestamp: { $gte: since },
    };
    if (applicationId) eventMatch.applicationId = applicationId;
    if (environment) eventMatch.environment = environment;

    const bucketMinutes =
      range === '1h' ? 5 : range === '24h' ? 60 : range === '7d' ? 360 : 1440;
    const bucketMs = bucketMinutes * 60 * 1000;

    const [
      apps,
      summaryAgg,
      activeIncidentsCount,
      recentIncidents,
      recentErrors,
      recentEvents,
      timeSeriesAgg,
      statusBuckets,
      appBreakdown,
      activityLogs,
    ] = await Promise.all([
      Application.find({ workspaceId }).sort({ createdAt: -1 }).lean(),
      MonitoringEvent.aggregate([
        { $match: eventMatch },
        {
          $group: {
            _id: null,
            totalRequests: { $sum: 1 },
            errorCount: { $sum: { $cond: ['$isError', 1, 0] } },
            successCount: { $sum: { $cond: ['$isError', 0, 1] } },
            avgResponseTime: { $avg: '$responseTime' },
          },
        },
      ]),
      Incident.countDocuments({ workspaceId, status: { $in: ['open', 'acknowledged'] } }),
      Incident.find({ workspaceId })
        .sort({ startedAt: -1 })
        .limit(6)
        .populate('applicationId', 'name environment')
        .lean(),
      ErrorEvent.find({ workspaceId })
        .sort({ lastOccurrence: -1 })
        .limit(6)
        .populate('applicationId', 'name environment')
        .lean(),
      MonitoringEvent.find(eventMatch)
        .sort({ timestamp: -1 })
        .limit(12)
        .populate('applicationId', 'name environment')
        .lean(),
      MonitoringEvent.aggregate([
        { $match: eventMatch },
        {
          $group: {
            _id: {
              $toDate: {
                $subtract: [
                  { $toLong: '$timestamp' },
                  { $mod: [{ $toLong: '$timestamp' }, bucketMs] },
                ],
              },
            },
            total: { $sum: 1 },
            success: { $sum: { $cond: ['$isError', 0, 1] } },
            errors: { $sum: { $cond: ['$isError', 1, 0] } },
            avgLatency: { $avg: '$responseTime' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      MonitoringEvent.aggregate([
        { $match: eventMatch },
        {
          $project: {
            bucket: {
              $switch: {
                branches: [
                  { case: { $lt: ['$statusCode', 300] }, then: '2xx Success' },
                  { case: { $lt: ['$statusCode', 400] }, then: '3xx Redirect' },
                  { case: { $lt: ['$statusCode', 500] }, then: '4xx Client Error' },
                ],
                default: '5xx Server Error',
              },
            },
          },
        },
        { $group: { _id: '$bucket', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      MonitoringEvent.aggregate([
        { $match: eventMatch },
        {
          $group: {
            _id: '$applicationId',
            requests: { $sum: 1 },
            errors: { $sum: { $cond: ['$isError', 1, 0] } },
            avgLatency: { $avg: '$responseTime' },
          },
        },
      ]),
      ActivityLog.find({ workspaceId }).sort({ timestamp: -1 }).limit(8).lean(),
    ]);

    const summary = summaryAgg[0] || {
      totalRequests: 0,
      errorCount: 0,
      successCount: 0,
      avgResponseTime: 0,
    };

    const windowMinutes = Math.max(1, (Date.now() - since.getTime()) / 60000);
    const errorRate =
      summary.totalRequests > 0
        ? Number(((summary.errorCount / summary.totalRequests) * 100).toFixed(2))
        : 0;
    const uptimePercentage =
      summary.totalRequests > 0
        ? Number(
            (((summary.totalRequests - summary.errorCount) / summary.totalRequests) * 100).toFixed(2)
          )
        : null;

    const appNameMap = new Map(apps.map((a) => [a._id.toString(), a]));

    const applicationComparison = appBreakdown.map((row) => {
      const app = appNameMap.get(row._id.toString());
      return {
        applicationId: row._id.toString(),
        name: app?.name || 'Deleted App',
        environment: app?.environment || 'unknown',
        healthStatus: app?.healthStatus || 'unknown',
        requests: row.requests,
        errors: row.errors,
        errorRate: row.requests > 0 ? Number(((row.errors / row.requests) * 100).toFixed(2)) : 0,
        avgLatency: Math.round(row.avgLatency || 0),
        availability:
          row.requests > 0 ? Number((((row.requests - row.errors) / row.requests) * 100).toFixed(2)) : 100,
      };
    });

    const trafficSeries = timeSeriesAgg.map((bucket) => {
      const d = new Date(bucket._id);
      const label =
        range === '1h' || range === '24h'
          ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      const total = bucket.total as number;
      const errors = bucket.errors as number;
      return {
        timestamp: d.toISOString(),
        label,
        total,
        success: bucket.success as number,
        errors,
        avgLatency: Math.round(bucket.avgLatency || 0),
        availability: total > 0 ? Number((((total - errors) / total) * 100).toFixed(2)) : 100,
        errorRate: total > 0 ? Number(((errors / total) * 100).toFixed(2)) : 0,
      };
    });

    res.json({
      range,
      kpis: {
        totalApplications: apps.length,
        activeApplications: apps.filter((a) => a.monitoringEnabled).length,
        totalRequests: summary.totalRequests,
        avgResponseTime: Math.round(summary.avgResponseTime || 0),
        errorRate,
        uptimePercentage,
        activeIncidents: activeIncidentsCount,
        requestsPerMinute: Number((summary.totalRequests / windowMinutes).toFixed(2)),
      },
      trafficSeries,
      statusDistribution: statusBuckets.map((b) => ({ name: b._id, count: b.count })),
      applicationComparison,
      applications: apps.map((a) => ({
        _id: a._id,
        name: a.name,
        environment: a.environment,
        platform: a.platform,
        monitoringEnabled: a.monitoringEnabled,
        healthStatus: a.healthStatus,
        lastActivityAt: a.lastActivityAt,
      })),
      recentIncidents,
      recentErrors,
      recentEvents,
      activityLogs,
    });
  })
);

router.get(
  '/logs',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const workspaceId = req.workspace!._id;
    const range = typeof req.query.range === 'string' ? req.query.range : '24h';
    const since = getTimeRangeStart(range);
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(5, Number(req.query.limit || 25)));

    const filter: Record<string, unknown> = { workspaceId, timestamp: { $gte: since } };

    if (typeof req.query.applicationId === 'string' && isValidObjectId(req.query.applicationId)) {
      filter.applicationId = new mongoose.Types.ObjectId(req.query.applicationId);
    }
    if (
      typeof req.query.environment === 'string' &&
      ['development', 'staging', 'production'].includes(req.query.environment)
    ) {
      filter.environment = req.query.environment;
    }
    if (typeof req.query.method === 'string' && req.query.method !== 'all') {
      filter.method = req.query.method.toUpperCase().slice(0, 12);
    }
    if (typeof req.query.status === 'string' && req.query.status !== 'all') {
      if (req.query.status === '2xx') filter.statusCode = { $gte: 200, $lt: 300 };
      else if (req.query.status === '3xx') filter.statusCode = { $gte: 300, $lt: 400 };
      else if (req.query.status === '4xx') filter.statusCode = { $gte: 400, $lt: 500 };
      else if (req.query.status === '5xx') filter.statusCode = { $gte: 500, $lt: 600 };
      else if (/^\d{3}$/.test(req.query.status)) filter.statusCode = Number(req.query.status);
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const rx = new RegExp(escapeRegex(req.query.search.trim().slice(0, 80)), 'i');
      filter.$or = [{ endpoint: rx }, { message: rx }];
    }

    const [events, total, endpointsAgg, statusDist, latencies] = await Promise.all([
      MonitoringEvent.find(filter)
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('applicationId', 'name environment')
        .lean(),
      MonitoringEvent.countDocuments(filter),
      MonitoringEvent.aggregate([
        { $match: filter },
        {
          $group: {
            _id: { endpoint: '$endpoint', method: '$method' },
            count: { $sum: 1 },
            errors: { $sum: { $cond: ['$isError', 1, 0] } },
            avgLatency: { $avg: '$responseTime' },
            maxLatency: { $max: '$responseTime' },
            latencies: { $push: '$responseTime' },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 40 },
      ]),
      MonitoringEvent.aggregate([
        { $match: filter },
        { $group: { _id: '$statusCode', count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      MonitoringEvent.find(filter).select('responseTime').limit(2000).lean(),
    ]);

    const sortedAll = latencies.map((l) => l.responseTime as number).sort((a, b) => a - b);
    const avgLatency =
      sortedAll.length > 0
        ? Math.round(sortedAll.reduce((acc, v) => acc + v, 0) / sortedAll.length)
        : 0;

    const endpoints = endpointsAgg.map((e) => {
      const vals = (e.latencies as number[]).slice().sort((a, b) => a - b);
      const count = e.count as number;
      const errors = e.errors as number;
      return {
        endpoint: e._id.endpoint as string,
        method: e._id.method as string,
        count,
        errors,
        errorRate: count > 0 ? Number(((errors / count) * 100).toFixed(2)) : 0,
        avgLatency: Math.round(e.avgLatency || 0),
        medianLatency: percentile(vals, 50),
        p95Latency: percentile(vals, 95),
        maxLatency: Math.round(e.maxLatency || 0),
      };
    });

    res.json({
      events,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
      summary: {
        totalRequests: total,
        avgLatency,
        medianLatency: percentile(sortedAll, 50),
        p95Latency: percentile(sortedAll, 95),
      },
      endpoints,
      slowestEndpoints: [...endpoints].sort((a, b) => b.avgLatency - a.avgLatency).slice(0, 6),
      fastestEndpoints: [...endpoints].sort((a, b) => a.avgLatency - b.avgLatency).slice(0, 6),
      statusCodes: statusDist.map((s) => ({ statusCode: String(s._id), count: s.count })),
    });
  })
);

router.get(
  '/analytics',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const workspaceId = req.workspace!._id;
    const range = typeof req.query.range === 'string' ? req.query.range : '7d';
    const since = getTimeRangeStart(range);
    const applicationId =
      typeof req.query.applicationId === 'string' && isValidObjectId(req.query.applicationId)
        ? new mongoose.Types.ObjectId(req.query.applicationId)
        : undefined;

    const match: Record<string, unknown> = { workspaceId, timestamp: { $gte: since } };
    if (applicationId) match.applicationId = applicationId;

    const bucketMs = (range === '1h' ? 5 : range === '24h' ? 60 : range === '7d' ? 360 : 1440) * 60 * 1000;

    const [seriesRaw, methodDist, apps, appPerf] = await Promise.all([
      MonitoringEvent.aggregate([
        { $match: match },
        {
          $group: {
            _id: {
              $toDate: {
                $subtract: [
                  { $toLong: '$timestamp' },
                  { $mod: [{ $toLong: '$timestamp' }, bucketMs] },
                ],
              },
            },
            requests: { $sum: 1 },
            errors: { $sum: { $cond: ['$isError', 1, 0] } },
            latencies: { $push: '$responseTime' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      MonitoringEvent.aggregate([
        { $match: match },
        { $group: { _id: '$method', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Application.find({ workspaceId }).lean(),
      MonitoringEvent.aggregate([
        { $match: match },
        {
          $group: {
            _id: '$applicationId',
            requests: { $sum: 1 },
            errors: { $sum: { $cond: ['$isError', 1, 0] } },
            latencies: { $push: '$responseTime' },
          },
        },
      ]),
    ]);

    const appMap = new Map(apps.map((a) => [a._id.toString(), a.name]));

    const series = seriesRaw.map((b) => {
      const sorted = (b.latencies as number[]).slice().sort((a, c) => a - c);
      const d = new Date(b._id);
      const label =
        range === '1h' || range === '24h'
          ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
      const requests = b.requests as number;
      const errors = b.errors as number;
      return {
        label,
        requests,
        errors,
        errorRate: requests > 0 ? Number(((errors / requests) * 100).toFixed(2)) : 0,
        availability: requests > 0 ? Number((((requests - errors) / requests) * 100).toFixed(2)) : 100,
        p50: percentile(sorted, 50),
        p95: percentile(sorted, 95),
        p99: percentile(sorted, 99),
      };
    });

    const appComparison = appPerf.map((row) => {
      const sorted = (row.latencies as number[]).slice().sort((a, c) => a - c);
      const requests = row.requests as number;
      const errors = row.errors as number;
      return {
        name: appMap.get(row._id.toString()) || 'Deleted App',
        requests,
        errors,
        errorRate: requests > 0 ? Number(((errors / requests) * 100).toFixed(2)) : 0,
        availability: requests > 0 ? Number((((requests - errors) / requests) * 100).toFixed(2)) : 100,
        p50: percentile(sorted, 50),
        p95: percentile(sorted, 95),
        p99: percentile(sorted, 99),
      };
    });

    res.json({
      range,
      series,
      methodDistribution: methodDist.map((m) => ({ method: m._id, count: m.count })),
      appComparison,
    });
  })
);

router.get(
  '/activity',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const workspaceId = req.workspace!._id;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(5, Number(req.query.limit || 25)));
    const filter: Record<string, unknown> = { workspaceId };

    if (
      typeof req.query.category === 'string' &&
      ['auth', 'application', 'security', 'incident', 'alert', 'error', 'settings'].includes(
        req.query.category
      )
    ) {
      filter.category = req.query.category;
    }

    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const rx = new RegExp(escapeRegex(req.query.search.trim().slice(0, 80)), 'i');
      filter.$or = [{ description: rx }, { action: rx }, { userName: rx }, { applicationName: rx }];
    }

    const from = typeof req.query.from === 'string' ? new Date(req.query.from) : null;
    const to = typeof req.query.to === 'string' ? new Date(req.query.to) : null;
    if ((from && !Number.isNaN(from.getTime())) || (to && !Number.isNaN(to.getTime()))) {
      const ts: Record<string, Date> = {};
      if (from && !Number.isNaN(from.getTime())) ts.$gte = from;
      if (to && !Number.isNaN(to.getTime())) ts.$lte = new Date(to.getTime() + 86399999);
      filter.timestamp = ts;
    }

    const [logs, total] = await Promise.all([
      ActivityLog.find(filter)
        .sort({ timestamp: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ActivityLog.countDocuments(filter),
    ]);

    res.json({
      logs,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  })
);

function csvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

// Service Status & SLO Health Center (Apdex, Error Budget, 24-slot Uptime Timeline)
router.get(
  '/slo',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const workspaceId = req.workspace!._id;
    const range = typeof req.query.range === 'string' ? req.query.range : '24h';
    const since = getTimeRangeStart(range);
    const targetSlo = Math.min(99.99, Math.max(90, Number(req.query.target || 99.9)));
    const slots = 24;
    const windowMs = Math.max(60 * 60 * 1000, Date.now() - since.getTime());
    const slotMs = windowMs / slots;

    const [apps, events, openIncidents] = await Promise.all([
      Application.find({ workspaceId }).sort({ createdAt: -1 }).lean(),
      MonitoringEvent.find({ workspaceId, timestamp: { $gte: since } })
        .select('applicationId statusCode responseTime isError timestamp')
        .sort({ timestamp: 1 })
        .lean(),
      Incident.find({ workspaceId, status: { $in: ['open', 'acknowledged'] } })
        .select('applicationId severity title startedAt')
        .lean(),
    ]);

    const eventsByApp = new Map<string, typeof events>();
    for (const ev of events) {
      const key = ev.applicationId.toString();
      const arr = eventsByApp.get(key) || [];
      arr.push(ev);
      eventsByApp.set(key, arr);
    }

    const incidentsByApp = new Map<string, number>();
    for (const inc of openIncidents) {
      const key = inc.applicationId.toString();
      incidentsByApp.set(key, (incidentsByApp.get(key) || 0) + 1);
    }

    const now = Date.now();
    const startTs = now - windowMs;

    const services = apps.map((app) => {
      const appEvents = eventsByApp.get(app._id.toString()) || [];
      const total = appEvents.length;
      let errors = 0;
      let satisfied = 0;
      let tolerating = 0;
      const latencies: number[] = [];

      const timeline = Array.from({ length: slots }, (_, idx) => {
        const slotStart = startTs + idx * slotMs;
        const slotEnd = slotStart + slotMs;
        return {
          index: idx,
          timestamp: new Date(slotStart).toISOString(),
          endTimestamp: new Date(slotEnd).toISOString(),
          total: 0,
          errors: 0,
          availability: null as number | null,
          status: 'nodata' as 'healthy' | 'degraded' | 'down' | 'nodata',
        };
      });

      for (const ev of appEvents) {
        const rt = ev.responseTime || 0;
        latencies.push(rt);
        if (ev.isError) {
          errors += 1;
        } else if (rt < 300) {
          satisfied += 1;
        } else if (rt < 1200) {
          tolerating += 1;
        }

        const idx = Math.min(slots - 1, Math.max(0, Math.floor((ev.timestamp.getTime() - startTs) / slotMs)));
        timeline[idx].total += 1;
        if (ev.isError) timeline[idx].errors += 1;
      }

      for (const slot of timeline) {
        if (slot.total > 0) {
          const avail = ((slot.total - slot.errors) / slot.total) * 100;
          slot.availability = Number(avail.toFixed(1));
          slot.status = avail >= 99 ? 'healthy' : avail >= 90 ? 'degraded' : 'down';
        }
      }

      const sorted = latencies.slice().sort((a, b) => a - b);
      const availability = total > 0 ? Number((((total - errors) / total) * 100).toFixed(3)) : null;
      const apdex = total > 0 ? Number(((satisfied + tolerating * 0.5) / total).toFixed(2)) : null;
      const allowedErrorRate = 100 - targetSlo;
      const actualErrorRate = total > 0 ? (errors / total) * 100 : 0;
      const errorBudgetRemaining =
        total > 0
          ? Number(Math.max(0, Math.min(100, ((allowedErrorRate - actualErrorRate) / allowedErrorRate) * 100)).toFixed(1))
          : 100;

      return {
        _id: app._id.toString(),
        name: app.name,
        environment: app.environment,
        platform: app.platform,
        healthStatus: app.healthStatus,
        monitoringEnabled: app.monitoringEnabled,
        lastActivityAt: app.lastActivityAt,
        totalRequests: total,
        errors,
        availability,
        apdex,
        errorBudgetRemaining,
        p50Latency: percentile(sorted, 50),
        p95Latency: percentile(sorted, 95),
        openIncidents: incidentsByApp.get(app._id.toString()) || 0,
        timeline,
      };
    });

    const totalAll = events.length;
    const errorsAll = events.filter((e) => e.isError).length;
    const overallAvailability =
      totalAll > 0 ? Number((((totalAll - errorsAll) / totalAll) * 100).toFixed(3)) : null;
    const avgApdexList = services.filter((s) => s.apdex !== null).map((s) => s.apdex as number);
    const overallApdex =
      avgApdexList.length > 0
        ? Number((avgApdexList.reduce((a, b) => a + b, 0) / avgApdexList.length).toFixed(2))
        : null;

    res.json({
      range,
      targetSlo,
      summary: {
        totalServices: apps.length,
        healthyCount: services.filter((s) => s.healthStatus === 'healthy').length,
        degradedCount: services.filter((s) => s.healthStatus === 'degraded').length,
        downCount: services.filter((s) => s.healthStatus === 'down').length,
        unknownCount: services.filter((s) => s.healthStatus === 'unknown').length,
        overallAvailability,
        overallApdex,
        activeIncidents: openIncidents.length,
      },
      services,
    });
  })
);

// Live Tail stream bootstrap endpoint
router.get(
  '/live-stream',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const workspaceId = req.workspace!._id;
    const limit = Math.min(100, Math.max(10, Number(req.query.limit || 40)));
    const events = await MonitoringEvent.find({ workspaceId })
      .sort({ timestamp: -1 })
      .limit(limit)
      .populate('applicationId', 'name environment')
      .lean();
    res.json({ events });
  })
);

// Real CSV / JSON export for telemetry events, errors, or incidents
router.get(
  '/export',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const workspaceId = req.workspace!._id;
    const type = typeof req.query.type === 'string' ? req.query.type : 'events';
    const format = req.query.format === 'json' ? 'json' : 'csv';
    const range = typeof req.query.range === 'string' ? req.query.range : '24h';
    const since = getTimeRangeStart(range);

    if (!['events', 'errors', 'incidents'].includes(type)) {
      throw new HttpError(400, 'Export type must be events, errors, or incidents.');
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const filename = `observa-${type}-${range}-${stamp}.${format}`;

    if (type === 'events') {
      const rows = await MonitoringEvent.find({ workspaceId, timestamp: { $gte: since } })
        .sort({ timestamp: -1 })
        .limit(2000)
        .populate('applicationId', 'name environment')
        .lean();
      if (format === 'json') {
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.json({ exportedAt: new Date().toISOString(), range, count: rows.length, events: rows });
        return;
      }
      const header = ['Timestamp', 'Application', 'Environment', 'Method', 'Endpoint', 'StatusCode', 'LatencyMs', 'IsError', 'Message'];
      const lines = [
        header.map(csvCell).join(','),
        ...rows.map((r) => {
          const appObj = r.applicationId as { name?: string } | null;
          return [
            new Date(r.timestamp).toISOString(),
            appObj?.name || 'Application',
            r.environment,
            r.method,
            r.endpoint,
            r.statusCode,
            r.responseTime,
            r.isError,
            r.message || '',
          ]
            .map(csvCell)
            .join(',');
        }),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(lines.join('\n'));
      return;
    }

    if (type === 'errors') {
      const rows = await ErrorEvent.find({ workspaceId, lastOccurrence: { $gte: since } })
        .sort({ lastOccurrence: -1 })
        .limit(1000)
        .populate('applicationId', 'name environment')
        .lean();
      if (format === 'json') {
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.json({ exportedAt: new Date().toISOString(), range, count: rows.length, errors: rows });
        return;
      }
      const header = ['LastSeen', 'Application', 'ErrorType', 'Severity', 'Status', 'Occurrences', 'Method', 'Endpoint', 'Message'];
      const lines = [
        header.map(csvCell).join(','),
        ...rows.map((r) => {
          const appObj = r.applicationId as { name?: string } | null;
          return [
            new Date(r.lastOccurrence).toISOString(),
            appObj?.name || 'Application',
            r.errorType,
            r.severity,
            r.status,
            r.occurrenceCount,
            r.method,
            r.endpoint,
            r.message,
          ]
            .map(csvCell)
            .join(',');
        }),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(lines.join('\n'));
      return;
    }

    const rows = await Incident.find({ workspaceId })
      .sort({ startedAt: -1 })
      .limit(1000)
      .populate('applicationId', 'name environment')
      .lean();
    if (format === 'json') {
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.json({ exportedAt: new Date().toISOString(), count: rows.length, incidents: rows });
      return;
    }
    const header = ['StartedAt', 'ResolvedAt', 'Application', 'Title', 'Severity', 'Status', 'Description'];
    const lines = [
      header.map(csvCell).join(','),
      ...rows.map((r) => {
        const appObj = r.applicationId as { name?: string } | null;
        return [
          new Date(r.startedAt).toISOString(),
          r.resolvedAt ? new Date(r.resolvedAt).toISOString() : '',
          appObj?.name || 'Application',
          r.title,
          r.severity,
          r.status,
          r.description || '',
        ]
          .map(csvCell)
          .join(',');
      }),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(lines.join('\n'));
  })
);

export default router;
