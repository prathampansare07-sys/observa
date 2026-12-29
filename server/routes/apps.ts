import { Router } from 'express';
import { z } from 'zod';
import {
  AlertRule,
  Application,
  ErrorEvent,
  Incident,
  MonitoringEvent,
} from '../models/index.ts';
import {
  requireAuth,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import { emitToWorkspace } from '../realtime/socket.ts';
import { recordActivity } from '../services/activity.ts';
import { generateApiKey, isValidObjectId } from '../utils/security.ts';

const router = Router();

const createAppSchema = z.object({
  name: z.string().trim().min(2, 'Application name is required.').max(100),
  description: z.string().trim().max(500).optional(),
  environment: z.enum(['development', 'staging', 'production']).default('production'),
  platform: z.string().trim().min(1).max(80).default('Node.js / Express'),
});

const updateAppSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(500).optional(),
  environment: z.enum(['development', 'staging', 'production']).optional(),
  platform: z.string().trim().min(1).max(80).optional(),
  monitoringEnabled: z.boolean().optional(),
});

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const workspaceId = req.workspace!._id;
    const apps = await Application.find({ workspaceId }).sort({ createdAt: -1 }).exec();

    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const stats = await MonitoringEvent.aggregate([
      { $match: { workspaceId, timestamp: { $gte: twentyFourHoursAgo } } },
      {
        $group: {
          _id: '$applicationId',
          requests24h: { $sum: 1 },
          errors24h: { $sum: { $cond: ['$isError', 1, 0] } },
          avgLatency: { $avg: '$responseTime' },
        },
      },
    ]);

    const openIncidents = await Incident.aggregate([
      { $match: { workspaceId, status: { $in: ['open', 'acknowledged'] } } },
      { $group: { _id: '$applicationId', count: { $sum: 1 } } },
    ]);

    const statsMap = new Map(stats.map((s) => [s._id.toString(), s]));
    const incidentMap = new Map(openIncidents.map((i) => [i._id.toString(), i.count as number]));

    const enriched = apps.map((app) => {
      const s = statsMap.get(app._id.toString()) as
        | { requests24h: number; errors24h: number; avgLatency: number }
        | undefined;
      const requests24h = s?.requests24h || 0;
      const errors24h = s?.errors24h || 0;
      return {
        ...app.toJSON(),
        metrics: {
          requests24h,
          errors24h,
          errorRate: requests24h > 0 ? Number(((errors24h / requests24h) * 100).toFixed(2)) : 0,
          avgLatency: s ? Math.round(s.avgLatency) : 0,
          uptime:
            requests24h > 0 ? Number((((requests24h - errors24h) / requests24h) * 100).toFixed(2)) : null,
          openIncidents: incidentMap.get(app._id.toString()) || 0,
        },
      };
    });

    res.json({ applications: enriched });
  })
);

router.post(
  '/',
  requireRoles('admin', 'developer'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const data = createAppSchema.parse(req.body);
    const { rawKey, hash, prefix } = generateApiKey(data.environment);

    const app = await Application.create({
      workspaceId: req.workspace!._id,
      createdBy: req.user!._id,
      name: data.name,
      description: data.description || '',
      environment: data.environment,
      platform: data.platform,
      apiKeyHash: hash,
      apiKeyPrefix: prefix,
      apiKeyRotatedAt: new Date(),
      monitoringEnabled: true,
      healthStatus: 'unknown',
    });

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      applicationId: app._id,
      applicationName: app.name,
      action: 'application.created',
      category: 'application',
      description: `Registered application "${app.name}" in ${app.environment}.`,
    });

    emitToWorkspace(req.workspace!._id.toString(), 'app:created', app.toJSON());

    res.status(201).json({
      application: app.toJSON(),
      apiKey: rawKey, // Returned strictly once at creation
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid application ID.');

    const app = await Application.findOne({ _id: id, workspaceId: req.workspace!._id }).exec();
    if (!app) throw new HttpError(404, 'Application not found.');

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [summaryAgg, recentEvents, openErrors, activeIncidents, rules] = await Promise.all([
      MonitoringEvent.aggregate([
        { $match: { workspaceId: req.workspace!._id, applicationId: app._id, timestamp: { $gte: since } } },
        {
          $group: {
            _id: null,
            totalRequests: { $sum: 1 },
            errorCount: { $sum: { $cond: ['$isError', 1, 0] } },
            avgLatency: { $avg: '$responseTime' },
            maxLatency: { $max: '$responseTime' },
          },
        },
      ]),
      MonitoringEvent.find({ workspaceId: req.workspace!._id, applicationId: app._id })
        .sort({ timestamp: -1 })
        .limit(30)
        .lean(),
      ErrorEvent.find({
        workspaceId: req.workspace!._id,
        applicationId: app._id,
        status: { $in: ['open', 'acknowledged'] },
      })
        .sort({ lastOccurrence: -1 })
        .limit(10)
        .lean(),
      Incident.find({
        workspaceId: req.workspace!._id,
        applicationId: app._id,
        status: { $in: ['open', 'acknowledged'] },
      })
        .sort({ startedAt: -1 })
        .limit(10)
        .lean(),
      AlertRule.find({ workspaceId: req.workspace!._id, applicationId: app._id })
        .sort({ createdAt: -1 })
        .lean(),
    ]);

    const summary = summaryAgg[0] || {
      totalRequests: 0,
      errorCount: 0,
      avgLatency: 0,
      maxLatency: 0,
    };

    res.json({
      application: app.toJSON(),
      summary: {
        totalRequests: summary.totalRequests,
        errorCount: summary.errorCount,
        errorRate:
          summary.totalRequests > 0
            ? Number(((summary.errorCount / summary.totalRequests) * 100).toFixed(2))
            : 0,
        avgLatency: Math.round(summary.avgLatency || 0),
        maxLatency: Math.round(summary.maxLatency || 0),
        uptime:
          summary.totalRequests > 0
            ? Number(
                (((summary.totalRequests - summary.errorCount) / summary.totalRequests) * 100).toFixed(2)
              )
            : null,
      },
      recentEvents,
      openErrors,
      activeIncidents,
      alertRules: rules,
    });
  })
);

router.put(
  '/:id',
  requireRoles('admin', 'developer'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid application ID.');
    const data = updateAppSchema.parse(req.body);

    const app = await Application.findOne({ _id: id, workspaceId: req.workspace!._id }).exec();
    if (!app) throw new HttpError(404, 'Application not found.');

    const prevMonitoring = app.monitoringEnabled;
    if (data.name !== undefined) app.name = data.name;
    if (data.description !== undefined) app.description = data.description;
    if (data.environment !== undefined) app.environment = data.environment;
    if (data.platform !== undefined) app.platform = data.platform;
    if (data.monitoringEnabled !== undefined) app.monitoringEnabled = data.monitoringEnabled;
    await app.save();

    const action =
      data.monitoringEnabled !== undefined && data.monitoringEnabled !== prevMonitoring
        ? 'application.monitoring_toggled'
        : 'application.updated';

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      applicationId: app._id,
      applicationName: app.name,
      action,
      category: 'application',
      description:
        action === 'application.monitoring_toggled'
          ? `${app.monitoringEnabled ? 'Enabled' : 'Paused'} telemetry monitoring for "${app.name}".`
          : `Updated configuration for "${app.name}".`,
    });

    emitToWorkspace(req.workspace!._id.toString(), 'app:updated', app.toJSON());
    res.json({ application: app.toJSON() });
  })
);

router.post(
  '/:id/regenerate-key',
  requireRoles('admin', 'developer'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid application ID.');

    const app = await Application.findOne({ _id: id, workspaceId: req.workspace!._id }).exec();
    if (!app) throw new HttpError(404, 'Application not found.');

    const { rawKey, hash, prefix } = generateApiKey(app.environment);
    app.apiKeyHash = hash;
    app.apiKeyPrefix = prefix;
    app.apiKeyRotatedAt = new Date();
    await app.save();

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      applicationId: app._id,
      applicationName: app.name,
      action: 'security.api_key_regenerated',
      category: 'security',
      description: `Regenerated ingestion API key for "${app.name}". Previous key revoked.`,
    });

    res.json({
      application: app.toJSON(),
      apiKey: rawKey, // Shown once only
    });
  })
);

router.delete(
  '/:id',
  requireRoles('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid application ID.');

    const app = await Application.findOne({ _id: id, workspaceId: req.workspace!._id }).exec();
    if (!app) throw new HttpError(404, 'Application not found.');

    await Promise.all([
      MonitoringEvent.deleteMany({ workspaceId: req.workspace!._id, applicationId: app._id }),
      ErrorEvent.deleteMany({ workspaceId: req.workspace!._id, applicationId: app._id }),
      AlertRule.deleteMany({ workspaceId: req.workspace!._id, applicationId: app._id }),
      Incident.deleteMany({ workspaceId: req.workspace!._id, applicationId: app._id }),
      Application.deleteOne({ _id: app._id }),
    ]);

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      applicationName: app.name,
      action: 'application.deleted',
      category: 'application',
      description: `Deleted application "${app.name}" and its associated monitoring records.`,
    });

    emitToWorkspace(req.workspace!._id.toString(), 'app:deleted', { applicationId: id });
    res.json({ ok: true });
  })
);

export default router;
