import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { ErrorEvent } from '../models/index.ts';
import {
  requireAuth,
  requireRoles,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import { emitToWorkspace } from '../realtime/socket.ts';
import { recordActivity } from '../services/activity.ts';
import { escapeRegex, getTimeRangeStart, isValidObjectId } from '../utils/security.ts';

const router = Router();
const updateErrorSchema = z.object({
  status: z.enum(['open', 'acknowledged', 'resolved']),
});

router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const workspaceId = req.workspace!._id;
    const range = typeof req.query.range === 'string' ? req.query.range : '7d';
    const since = getTimeRangeStart(range);

    const filter: Record<string, unknown> = {
      workspaceId,
      lastOccurrence: { $gte: since },
    };

    if (typeof req.query.applicationId === 'string' && isValidObjectId(req.query.applicationId)) {
      filter.applicationId = new mongoose.Types.ObjectId(req.query.applicationId);
    }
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
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const rx = new RegExp(escapeRegex(req.query.search.trim().slice(0, 80)), 'i');
      filter.$or = [{ message: rx }, { errorType: rx }, { endpoint: rx }];
    }

    const [errors, summaryAgg, trendAgg] = await Promise.all([
      ErrorEvent.find(filter)
        .sort({ lastOccurrence: -1 })
        .limit(100)
        .populate('applicationId', 'name environment')
        .lean(),
      ErrorEvent.aggregate([
        { $match: { workspaceId } },
        {
          $group: {
            _id: '$status',
            groups: { $sum: 1 },
            occurrences: { $sum: '$occurrenceCount' },
          },
        },
      ]),
      ErrorEvent.aggregate([
        { $match: filter },
        {
          $group: {
            _id: '$errorType',
            count: { $sum: '$occurrenceCount' },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 6 },
      ]),
    ]);

    const summary = {
      open: 0,
      acknowledged: 0,
      resolved: 0,
      totalOccurrences: 0,
    };
    for (const s of summaryAgg) {
      if (s._id === 'open') summary.open = s.groups;
      if (s._id === 'acknowledged') summary.acknowledged = s.groups;
      if (s._id === 'resolved') summary.resolved = s.groups;
      summary.totalOccurrences += s.occurrences;
    }

    res.json({
      errors,
      summary,
      topExceptions: trendAgg.map((t) => ({ name: t._id, count: t.count })),
    });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid error ID.');

    const error = await ErrorEvent.findOne({ _id: id, workspaceId: req.workspace!._id })
      .populate('applicationId', 'name environment platform')
      .populate('acknowledgedBy', 'name email')
      .populate('resolvedBy', 'name email')
      .lean();

    if (!error) throw new HttpError(404, 'Error event not found.');
    res.json({ error });
  })
);

router.patch(
  '/:id',
  requireRoles('admin', 'developer', 'support'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    if (!isValidObjectId(id)) throw new HttpError(400, 'Invalid error ID.');
    const data = updateErrorSchema.parse(req.body);

    const errorDoc = await ErrorEvent.findOne({ _id: id, workspaceId: req.workspace!._id }).exec();
    if (!errorDoc) throw new HttpError(404, 'Error event not found.');

    errorDoc.status = data.status;
    if (data.status === 'acknowledged') {
      errorDoc.acknowledgedBy = req.user!._id;
      errorDoc.acknowledgedAt = new Date();
    } else if (data.status === 'resolved') {
      errorDoc.resolvedBy = req.user!._id;
      errorDoc.resolvedAt = new Date();
    } else {
      errorDoc.resolvedAt = undefined;
      errorDoc.resolvedBy = undefined;
    }
    await errorDoc.save();

    await recordActivity({
      workspaceId: req.workspace!._id,
      userId: req.user!._id,
      userName: req.user!.name,
      userEmail: req.user!.email,
      applicationId: errorDoc.applicationId,
      action: `error.${data.status}`,
      category: 'error',
      description: `Marked error "${errorDoc.errorType}" on ${errorDoc.endpoint} as ${data.status}.`,
    });

    emitToWorkspace(req.workspace!._id.toString(), 'error:updated', errorDoc.toJSON());
    res.json({ error: errorDoc.toJSON() });
  })
);

export default router;
