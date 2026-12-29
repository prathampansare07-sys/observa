import type { Types } from 'mongoose';
import { ActivityLog, Notification } from '../models/index.ts';
import type { SeverityLevel } from '../models/index.ts';
import { emitToWorkspace } from '../realtime/socket.ts';

export interface LogActivityInput {
  workspaceId: Types.ObjectId | string;
  userId?: Types.ObjectId | string;
  userName: string;
  userEmail?: string;
  applicationId?: Types.ObjectId | string;
  applicationName?: string;
  action: string;
  category: 'auth' | 'application' | 'security' | 'incident' | 'alert' | 'error' | 'settings';
  description: string;
}

export async function recordActivity(input: LogActivityInput): Promise<void> {
  try {
    const doc = await ActivityLog.create({
      workspaceId: input.workspaceId,
      userId: input.userId,
      userName: input.userName,
      userEmail: input.userEmail,
      applicationId: input.applicationId,
      applicationName: input.applicationName,
      action: input.action,
      category: input.category,
      description: input.description,
      timestamp: new Date(),
    });
    emitToWorkspace(input.workspaceId.toString(), 'activity:created', doc.toJSON());
  } catch {
    // Logging must never block the primary request path
  }
}

export interface CreateNotificationInput {
  workspaceId: Types.ObjectId | string;
  userId?: Types.ObjectId | string;
  title: string;
  message: string;
  category: 'incident' | 'error' | 'security' | 'system' | 'application';
  severity: SeverityLevel;
  relatedType?: 'incident' | 'error' | 'application' | 'alert';
  relatedId?: string;
}

export async function createNotification(input: CreateNotificationInput): Promise<void> {
  try {
    const doc = await Notification.create({
      workspaceId: input.workspaceId,
      userId: input.userId,
      title: input.title,
      message: input.message,
      category: input.category,
      severity: input.severity,
      read: false,
      relatedType: input.relatedType,
      relatedId: input.relatedId,
    });
    emitToWorkspace(input.workspaceId.toString(), 'notification:created', doc.toJSON());
  } catch {
    // Non-blocking notification persistence
  }
}
