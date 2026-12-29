import { AlertRule, Application, Incident, MonitoringEvent } from '../models/index.ts';
import type { IApplication } from '../models/index.ts';
import { emitToWorkspace } from '../realtime/socket.ts';
import { createNotification, recordActivity } from './activity.ts';

export async function evaluateAppHealthAndAlerts(app: IApplication): Promise<void> {
  const workspaceId = app.workspaceId;
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);

  // Recompute real application health from the last 5 minutes of events
  const recentStats = await MonitoringEvent.aggregate([
    {
      $match: {
        workspaceId,
        applicationId: app._id,
        timestamp: { $gte: fiveMinAgo },
      },
    },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        errors: { $sum: { $cond: ['$isError', 1, 0] } },
        avgLatency: { $avg: '$responseTime' },
        serverErrors: { $sum: { $cond: [{ $gte: ['$statusCode', 500] }, 1, 0] } },
      },
    },
  ]);

  let nextHealth: 'healthy' | 'degraded' | 'down' | 'unknown' = 'unknown';
  if (recentStats.length > 0 && recentStats[0].total > 0) {
    const { total, errors, avgLatency } = recentStats[0] as {
      total: number;
      errors: number;
      avgLatency: number;
    };
    const errorRate = (errors / total) * 100;
    if (errorRate >= 35 || avgLatency >= 2500) {
      nextHealth = 'down';
    } else if (errorRate >= 5 || avgLatency >= 900) {
      nextHealth = 'degraded';
    } else {
      nextHealth = 'healthy';
    }
  }

  const healthChanged = app.healthStatus !== nextHealth;
  await Application.updateOne(
    { _id: app._id },
    { $set: { healthStatus: nextHealth, lastActivityAt: new Date() } }
  );

  if (healthChanged) {
    emitToWorkspace(workspaceId.toString(), 'app:status', {
      applicationId: app._id.toString(),
      healthStatus: nextHealth,
      lastActivityAt: new Date().toISOString(),
    });
  }

  // Evaluate enabled alert rules for this application
  const rules = await AlertRule.find({
    workspaceId,
    applicationId: app._id,
    enabled: true,
  }).exec();

  for (const rule of rules) {
    const windowStart = new Date(Date.now() - rule.evaluationPeriodMinutes * 60 * 1000);
    const agg = await MonitoringEvent.aggregate([
      {
        $match: {
          workspaceId,
          applicationId: app._id,
          timestamp: { $gte: windowStart },
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          errors: { $sum: { $cond: ['$isError', 1, 0] } },
          serverErrors: { $sum: { $cond: [{ $gte: ['$statusCode', 500] }, 1, 0] } },
          avgLatency: { $avg: '$responseTime' },
        },
      },
    ]);

    if (agg.length === 0 || agg[0].total === 0) continue;

    const stats = agg[0] as {
      total: number;
      errors: number;
      serverErrors: number;
      avgLatency: number;
    };

    let triggered = false;
    let triggerValue = 0;
    let title = '';
    let description = '';

    if (rule.condition === 'error_rate') {
      triggerValue = Number(((stats.errors / stats.total) * 100).toFixed(2));
      triggered = triggerValue > rule.threshold;
      title = `${app.name}: Error rate exceeded ${rule.threshold}%`;
      description = `Observed ${triggerValue}% error rate (${stats.errors}/${stats.total} requests) over the last ${rule.evaluationPeriodMinutes} min.`;
    } else if (rule.condition === 'avg_latency') {
      triggerValue = Math.round(stats.avgLatency);
      triggered = triggerValue > rule.threshold;
      title = `${app.name}: Avg latency exceeded ${rule.threshold} ms`;
      description = `Average response time reached ${triggerValue} ms across ${stats.total} requests in the last ${rule.evaluationPeriodMinutes} min.`;
    } else if (rule.condition === 'server_error_burst') {
      triggerValue = stats.serverErrors;
      triggered = triggerValue >= rule.threshold;
      title = `${app.name}: Server error burst detected`;
      description = `Recorded ${triggerValue} HTTP 5xx errors over the last ${rule.evaluationPeriodMinutes} min (threshold: ${rule.threshold}).`;
    } else if (rule.condition === 'downtime') {
      const rate = (stats.serverErrors / stats.total) * 100;
      triggerValue = Number(rate.toFixed(1));
      triggered = rate >= rule.threshold;
      title = `${app.name}: Service availability degraded`;
      description = `${triggerValue}% of requests returned 5xx failures in the last ${rule.evaluationPeriodMinutes} min.`;
    }

    if (!triggered) continue;

    const dedupeKey = `rule:${rule._id.toString()}:app:${app._id.toString()}`;
    const existingOpen = await Incident.findOne({
      workspaceId,
      dedupeKey,
      status: { $in: ['open', 'acknowledged'] },
    }).exec();

    if (existingOpen) {
      // Update latest observed trigger value without creating duplicate incident
      existingOpen.triggerValue = triggerValue;
      await existingOpen.save();
      continue;
    }

    const incident = await Incident.create({
      workspaceId,
      applicationId: app._id,
      alertRuleId: rule._id,
      dedupeKey,
      title,
      description,
      severity: rule.severity,
      status: 'open',
      triggerValue,
      thresholdSnapshot: rule.threshold,
      condition: rule.condition,
      startedAt: new Date(),
    });

    rule.lastTriggeredAt = new Date();
    await rule.save();

    emitToWorkspace(workspaceId.toString(), 'incident:created', {
      ...incident.toJSON(),
      applicationName: app.name,
    });

    await createNotification({
      workspaceId,
      title,
      message: description,
      category: 'incident',
      severity: rule.severity,
      relatedType: 'incident',
      relatedId: incident._id.toString(),
    });

    await recordActivity({
      workspaceId,
      userName: 'OBSERVA Alert Engine',
      applicationId: app._id,
      applicationName: app.name,
      action: 'incident.auto_created',
      category: 'incident',
      description: `${title} — ${description}`,
    });
  }
}
