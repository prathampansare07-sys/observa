import { Router } from 'express';
import { z } from 'zod';
import { AlertRule, Application, Incident, Notification } from '../models/index.ts';
import {
  requireAuth,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import { emitToWorkspace } from '../realtime/socket.ts';
import { createNotification, recordActivity } from '../services/activity.ts';
import { isValidObjectId } from '../utils/security.ts';

export const incidentsRouter = Router();
export const alertsRouter = Router();
export const notificationsRouter = Router();

const createIncidentSchema = z.object({
  applicationId: z.string().min(1),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(1000).optional(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).default('high'),
});

const patchIncidentSchema = z.object({
  status: z.enum(['open', 'acknowledged', 'resolved']),
});

const alertRuleSchema = z.object({
  applicationId: z.string().min(1),
  name: z.string().trim().min(2).max(120),
  condition: z.enum(['error_rate', 'avg_latency', 'server_error_burst', 'downtime']),
  threshold: z.number().min(0).max(300000),
  evaluationPeriodMinutes: z.number().int().min(1).max(1440).default(5),
  severity: z.enum(['low', 'medium', 'high', 'critical']).default('high'),
  enabled: z.boolean().default(true),
});

const updateAlertRuleSchema = alertRuleSchema.partial().omit({ applicationId: true });

// ---- INCIDENTS ----
incidentsRouter.use(requireAuth);

incidentsRouter.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const filter: Record<string, unknown> = { workspaceId: req.workspace!._id };
    if (
      typeof req.query.status === 'string' &&
      ['open', 'acknowledged', 'resolved'].includes(req.query.status)
    ) {
      filter.status = req.query.status;
    }
    if (
      typeof req.query.severity === 'string' &&
      ['low', 'medium', 'high', 'critical'].includes(req.query.severity)
    ) {
      filter.severity = req.query.severity;
    }
    if (typeof req.query.applicationId === 'string' && isValidObjectId(req.query.applicationId)) {
      filter.applicationId = req.query.applicationId;
    }

    const incidents = await Incident.find(filter)
      .sort({ startedAt: -1 })
      .limit(100)
      .populate('applicationId', 'name environment')
      .populate('acknowledgedBy', 'name')
      .populate('resolvedBy', 'name')
      .lean();

    res.json({ incidents });
  })
);

incidentsRouter.post(
  '/',
  requireRoles('admin', 'developer', 'support'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const data = createIncidentSchema.parse(req.body);
    if (!isValidObjectId(data.applicationId)) {
      throw new HttpError(400, 'Invalid application ID.');
    }
    const app = await Application.findOne({
      _id: data.applicationId,
      workspaceId: req.workspace!._id,
    }).exec();
    if (!app) throw new HttpError(404, 'Application not found.');

    const incident = await Incident.create({
      workspaceId: req.workspace!._id,
      applicationId: app._id,
      dedupeKey: `manual:${app._id.toString()}:${Date.now()}`,
      title: data.title,
      description: data.description || '',
      severity: data.severity,
      status: 'open',
      startedAt: new Date(),
    });

    await createNotification({
      workspaceId: req.workspace!._id,
      title: `Incident created: ${incident.title}`,
      message: `${app.name} · Severity: ${incident.severity}`,
      category: 'incident',
      severity: incident.severity,
      relatedType: 'incident',
      relatedId: incident._id.toString(),
    });

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      applicationId: app._id,
      applicationName: app.name,
      action: 'incident.created',
      category: 'incident',
      description: `Opened incident "${incident.title}" (${incident.severity}).`,
    });

    const populated = await Incident.findById(incident._id)
      .populate('applicationId', 'name environment')
      .lean();

    emitToWorkspace(req.workspace!._id.toString(), 'incident:created', populated);
    res.status(201).json({ incident: populated });
  })
);

incidentsRouter.get(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid incident ID.');
    const incident = await Incident.findOne({ _id: id, workspaceId: req.workspace!._id })
      .populate('applicationId', 'name environment platform')
      .populate('alertRuleId')
      .lean();
    if (!incident) throw new HttpError(404, 'Incident not found.');
    res.json({ incident });
  })
);

incidentsRouter.patch(
  '/:id',
  requireRoles('admin', 'developer', 'support'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid incident ID.');
    const data = patchIncidentSchema.parse(req.body);

    const incident = await Incident.findOne({ _id: id, workspaceId: req.workspace!._id }).exec();
    if (!incident) throw new HttpError(404, 'Incident not found.');

    incident.status = data.status;
    if (data.status === 'acknowledged') {
      incident.acknowledgedAt = new Date();
      incident.acknowledgedBy = req.user!._id;
    } else if (data.status === 'resolved') {
      incident.resolvedAt = new Date();
      incident.resolvedBy = req.user!._id;
    } else {
      incident.resolvedAt = undefined;
      incident.resolvedBy = undefined;
    }
    await incident.save();

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      applicationId: incident.applicationId,
      action: `incident.${data.status}`,
      category: 'incident',
      description: `Marked incident "${incident.title}" as ${data.status}.`,
    });

    const populated = await Incident.findById(incident._id)
      .populate('applicationId', 'name environment')
      .lean();

    emitToWorkspace(req.workspace!._id.toString(), 'incident:updated', populated);
    res.json({ incident: populated });
  })
);

// ---- ALERT RULES ----
alertsRouter.use(requireAuth);

alertsRouter.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const rules = await AlertRule.find({ workspaceId: req.workspace!._id })
      .sort({ createdAt: -1 })
      .populate('applicationId', 'name environment')
      .lean();
    res.json({ alerts: rules });
  })
);

alertsRouter.post(
  '/',
  requireRoles('admin', 'developer'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const data = alertRuleSchema.parse(req.body);
    if (!isValidObjectId(data.applicationId)) {
      throw new HttpError(400, 'Invalid application ID.');
    }
    const app = await Application.findOne({
      _id: data.applicationId,
      workspaceId: req.workspace!._id,
    }).exec();
    if (!app) throw new HttpError(404, 'Application not found.');

    const rule = await AlertRule.create({
      workspaceId: req.workspace!._id,
      applicationId: app._id,
      createdBy: req.user!._id,
      name: data.name,
      condition: data.condition,
      threshold: data.threshold,
      evaluationPeriodMinutes: data.evaluationPeriodMinutes,
      severity: data.severity,
      enabled: data.enabled,
    });

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      applicationId: app._id,
      applicationName: app.name,
      action: 'alert.created',
      category: 'alert',
      description: `Created alert rule "${rule.name}" (${rule.condition} > ${rule.threshold}).`,
    });

    const populated = await AlertRule.findById(rule._id)
      .populate('applicationId', 'name environment')
      .lean();
    res.status(201).json({ alert: populated });
  })
);

alertsRouter.put(
  '/:id',
  requireRoles('admin', 'developer'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid alert rule ID.');
    const data = updateAlertRuleSchema.parse(req.body);

    const rule = await AlertRule.findOne({ _id: id, workspaceId: req.workspace!._id }).exec();
    if (!rule) throw new HttpError(404, 'Alert rule not found.');

    Object.assign(rule, data);
    await rule.save();

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      applicationId: rule.applicationId,
      action: 'alert.updated',
      category: 'alert',
      description: `Updated alert rule "${rule.name}" (${rule.enabled ? 'enabled' : 'disabled'}).`,
    });

    const populated = await AlertRule.findById(rule._id)
      .populate('applicationId', 'name environment')
      .lean();
    res.json({ alert: populated });
  })
);

alertsRouter.delete(
  '/:id',
  requireRoles('admin', 'developer'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid alert rule ID.');

    const rule = await AlertRule.findOneAndDelete({
      _id: id,
      workspaceId: req.workspace!._id,
    }).exec();
    if (!rule) throw new HttpError(404, 'Alert rule not found.');

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      applicationId: rule.applicationId,
      action: 'alert.deleted',
      category: 'alert',
      description: `Deleted alert rule "${rule.name}".`,
    });

    res.json({ ok: true });
  })
);

// ---- NOTIFICATIONS ----
notificationsRouter.use(requireAuth);

notificationsRouter.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const notifications = await Notification.find({ workspaceId: req.workspace!._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    const unreadCount = notifications.filter((n) => !n.read).length;
    res.json({ notifications, unreadCount });
  })
);

notificationsRouter.patch(
  '/:id/read',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid notification ID.');

    const notification = await Notification.findOneAndUpdate(
      { _id: id, workspaceId: req.workspace!._id },
      { $set: { read: true, readAt: new Date() } },
      { returnDocument: 'after' }
    ).lean();
    if (!notification) throw new HttpError(404, 'Notification not found.');

    res.json({ notification });
  })
);

notificationsRouter.post(
  '/read-all',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await Notification.updateMany(
      { workspaceId: req.workspace!._id, read: false },
      { $set: { read: true, readAt: new Date() } }
    );
    res.json({ ok: true });
  })
);
