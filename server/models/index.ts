import mongoose, { Schema, Types } from 'mongoose';

export type UserRole = 'admin' | 'developer' | 'support' | 'viewer';
export type EnvironmentType = 'development' | 'staging' | 'production';
export type ErrorStatus = 'open' | 'acknowledged' | 'resolved';
export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';
export type IncidentStatus = 'open' | 'acknowledged' | 'resolved';
export type AlertCondition = 'error_rate' | 'avg_latency' | 'server_error_burst' | 'downtime';

export interface IWorkspace {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description: string;
  ownerId?: Types.ObjectId;
  defaultEnvironment: EnvironmentType;
  retentionDays: number;
  createdAt: Date;
  updatedAt: Date;
}

const WorkspaceSchema = new Schema<IWorkspace>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, default: '', maxlength: 300 },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User' },
    defaultEnvironment: {
      type: String,
      enum: ['development', 'staging', 'production'],
      default: 'production',
    },
    retentionDays: { type: Number, default: 30, min: 7, max: 365 },
  },
  { timestamps: true }
);

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  workspaceIds: Types.ObjectId[];
  activeWorkspaceId: Types.ObjectId;
  title: string;
  preferences: {
    defaultTimeRange: '1h' | '24h' | '7d' | '30d';
    density: 'comfortable' | 'compact';
    inAppAlerts: boolean;
    incidentToasts: boolean;
    minAlertSeverity: SeverityLevel;
  };
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ['admin', 'developer', 'support', 'viewer'],
      default: 'developer',
    },
    workspaceIds: [{ type: Schema.Types.ObjectId, ref: 'Workspace', index: true }],
    activeWorkspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true },
    title: { type: String, default: 'Engineer', maxlength: 80 },
    preferences: {
      defaultTimeRange: { type: String, enum: ['1h', '24h', '7d', '30d'], default: '24h' },
      density: { type: String, enum: ['comfortable', 'compact'], default: 'comfortable' },
      inAppAlerts: { type: Boolean, default: true },
      incidentToasts: { type: Boolean, default: true },
      minAlertSeverity: {
        type: String,
        enum: ['low', 'medium', 'high', 'critical'],
        default: 'medium',
      },
    },
    lastLoginAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        const obj = ret as Record<string, unknown>;
        delete obj.passwordHash;
        delete obj.__v;
        return obj;
      },
    },
  }
);

export interface IApplication {
  _id: Types.ObjectId;
  workspaceId: Types.ObjectId;
  createdBy?: Types.ObjectId;
  name: string;
  description: string;
  environment: EnvironmentType;
  platform: string;
  apiKeyHash: string;
  apiKeyPrefix: string;
  apiKeyRotatedAt: Date;
  monitoringEnabled: boolean;
  healthStatus: 'healthy' | 'degraded' | 'down' | 'unknown';
  lastActivityAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ApplicationSchema = new Schema<IApplication>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, default: '', maxlength: 500 },
    environment: {
      type: String,
      enum: ['development', 'staging', 'production'],
      default: 'production',
    },
    platform: { type: String, default: 'Node.js / Express', maxlength: 80 },
    apiKeyHash: { type: String, required: true, unique: true, select: false },
    apiKeyPrefix: { type: String, required: true },
    apiKeyRotatedAt: { type: Date, default: Date.now },
    monitoringEnabled: { type: Boolean, default: true },
    healthStatus: {
      type: String,
      enum: ['healthy', 'degraded', 'down', 'unknown'],
      default: 'unknown',
    },
    lastActivityAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        const obj = ret as Record<string, unknown>;
        delete obj.apiKeyHash;
        delete obj.__v;
        return obj;
      },
    },
  }
);

ApplicationSchema.index({ workspaceId: 1, name: 1 });
ApplicationSchema.index({ workspaceId: 1, environment: 1 });

export interface IMonitoringEvent {
  _id: Types.ObjectId;
  workspaceId: Types.ObjectId;
  applicationId: Types.ObjectId;
  method: string;
  endpoint: string;
  statusCode: number;
  responseTime: number;
  environment: EnvironmentType;
  message: string;
  errorType?: string;
  stackTrace?: string;
  metadata?: Record<string, unknown>;
  isError: boolean;
  isSlow: boolean;
  timestamp: Date;
  createdAt: Date;
}

const MonitoringEventSchema = new Schema<IMonitoringEvent>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application', required: true, index: true },
    method: { type: String, required: true, uppercase: true, trim: true, maxlength: 12 },
    endpoint: { type: String, required: true, trim: true, maxlength: 240 },
    statusCode: { type: Number, required: true, min: 100, max: 599 },
    responseTime: { type: Number, required: true, min: 0, max: 300000 },
    environment: {
      type: String,
      enum: ['development', 'staging', 'production'],
      default: 'production',
    },
    message: { type: String, default: '', maxlength: 600 },
    errorType: { type: String, maxlength: 120 },
    stackTrace: { type: String, maxlength: 6000 },
    metadata: { type: Schema.Types.Mixed },
    isError: { type: Boolean, default: false, index: true },
    isSlow: { type: Boolean, default: false },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

MonitoringEventSchema.index({ workspaceId: 1, timestamp: -1 });
MonitoringEventSchema.index({ workspaceId: 1, applicationId: 1, timestamp: -1 });
MonitoringEventSchema.index({ workspaceId: 1, statusCode: 1, timestamp: -1 });
MonitoringEventSchema.index({ workspaceId: 1, endpoint: 1, timestamp: -1 });

export interface IErrorEvent {
  _id: Types.ObjectId;
  workspaceId: Types.ObjectId;
  applicationId: Types.ObjectId;
  fingerprint: string;
  errorType: string;
  message: string;
  stackTrace: string;
  endpoint: string;
  method: string;
  statusCode: number;
  environment: EnvironmentType;
  severity: SeverityLevel;
  status: ErrorStatus;
  occurrenceCount: number;
  firstOccurrence: Date;
  lastOccurrence: Date;
  acknowledgedBy?: Types.ObjectId;
  acknowledgedAt?: Date;
  resolvedBy?: Types.ObjectId;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ErrorEventSchema = new Schema<IErrorEvent>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application', required: true, index: true },
    fingerprint: { type: String, required: true },
    errorType: { type: String, default: 'ApplicationError', maxlength: 120 },
    message: { type: String, required: true, maxlength: 600 },
    stackTrace: { type: String, default: '', maxlength: 6000 },
    endpoint: { type: String, required: true, maxlength: 240 },
    method: { type: String, default: 'GET', uppercase: true, maxlength: 12 },
    statusCode: { type: Number, default: 500, min: 100, max: 599 },
    environment: {
      type: String,
      enum: ['development', 'staging', 'production'],
      default: 'production',
    },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'high',
    },
    status: {
      type: String,
      enum: ['open', 'acknowledged', 'resolved'],
      default: 'open',
      index: true,
    },
    occurrenceCount: { type: Number, default: 1, min: 1 },
    firstOccurrence: { type: Date, default: Date.now },
    lastOccurrence: { type: Date, default: Date.now, index: true },
    acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    acknowledgedAt: { type: Date },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    resolvedAt: { type: Date },
  },
  { timestamps: true }
);

ErrorEventSchema.index({ workspaceId: 1, applicationId: 1, fingerprint: 1 }, { unique: true });
ErrorEventSchema.index({ workspaceId: 1, status: 1, lastOccurrence: -1 });

export interface IAlertRule {
  _id: Types.ObjectId;
  workspaceId: Types.ObjectId;
  applicationId: Types.ObjectId;
  createdBy?: Types.ObjectId;
  name: string;
  condition: AlertCondition;
  threshold: number;
  evaluationPeriodMinutes: number;
  severity: SeverityLevel;
  enabled: boolean;
  lastTriggeredAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const AlertRuleSchema = new Schema<IAlertRule>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application', required: true, index: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    condition: {
      type: String,
      enum: ['error_rate', 'avg_latency', 'server_error_burst', 'downtime'],
      required: true,
    },
    threshold: { type: Number, required: true, min: 0 },
    evaluationPeriodMinutes: { type: Number, default: 5, min: 1, max: 1440 },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'high',
    },
    enabled: { type: Boolean, default: true },
    lastTriggeredAt: { type: Date },
  },
  { timestamps: true }
);

AlertRuleSchema.index({ workspaceId: 1, applicationId: 1, enabled: 1 });

export interface IIncident {
  _id: Types.ObjectId;
  workspaceId: Types.ObjectId;
  applicationId: Types.ObjectId;
  alertRuleId?: Types.ObjectId;
  dedupeKey: string;
  title: string;
  description: string;
  severity: SeverityLevel;
  status: IncidentStatus;
  triggerValue?: number;
  thresholdSnapshot?: number;
  condition?: AlertCondition;
  startedAt: Date;
  acknowledgedAt?: Date;
  acknowledgedBy?: Types.ObjectId;
  resolvedAt?: Date;
  resolvedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const IncidentSchema = new Schema<IIncident>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application', required: true, index: true },
    alertRuleId: { type: Schema.Types.ObjectId, ref: 'AlertRule' },
    dedupeKey: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', maxlength: 1000 },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'high',
    },
    status: {
      type: String,
      enum: ['open', 'acknowledged', 'resolved'],
      default: 'open',
      index: true,
    },
    triggerValue: { type: Number },
    thresholdSnapshot: { type: Number },
    condition: {
      type: String,
      enum: ['error_rate', 'avg_latency', 'server_error_burst', 'downtime'],
    },
    startedAt: { type: Date, default: Date.now, index: true },
    acknowledgedAt: { type: Date },
    acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    resolvedAt: { type: Date },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

IncidentSchema.index({ workspaceId: 1, status: 1, startedAt: -1 });
IncidentSchema.index({ workspaceId: 1, dedupeKey: 1, status: 1 });

export interface INotification {
  _id: Types.ObjectId;
  workspaceId: Types.ObjectId;
  userId?: Types.ObjectId;
  title: string;
  message: string;
  category: 'incident' | 'error' | 'security' | 'system' | 'application';
  severity: SeverityLevel;
  read: boolean;
  readAt?: Date;
  relatedType?: 'incident' | 'error' | 'application' | 'alert';
  relatedId?: string;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    title: { type: String, required: true, maxlength: 140 },
    message: { type: String, required: true, maxlength: 500 },
    category: {
      type: String,
      enum: ['incident', 'error', 'security', 'system', 'application'],
      default: 'system',
    },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'medium',
    },
    read: { type: Boolean, default: false, index: true },
    readAt: { type: Date },
    relatedType: {
      type: String,
      enum: ['incident', 'error', 'application', 'alert'],
    },
    relatedId: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

NotificationSchema.index({ workspaceId: 1, createdAt: -1 });

export interface IActivityLog {
  _id: Types.ObjectId;
  workspaceId: Types.ObjectId;
  userId?: Types.ObjectId;
  userName: string;
  userEmail?: string;
  applicationId?: Types.ObjectId;
  applicationName?: string;
  action: string;
  category: 'auth' | 'application' | 'security' | 'incident' | 'alert' | 'error' | 'settings';
  description: string;
  timestamp: Date;
}

const ActivityLogSchema = new Schema<IActivityLog>(
  {
    workspaceId: { type: Schema.Types.ObjectId, ref: 'Workspace', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    userName: { type: String, required: true, maxlength: 120 },
    userEmail: { type: String, maxlength: 160 },
    applicationId: { type: Schema.Types.ObjectId, ref: 'Application' },
    applicationName: { type: String, maxlength: 120 },
    action: { type: String, required: true, maxlength: 80 },
    category: {
      type: String,
      enum: ['auth', 'application', 'security', 'incident', 'alert', 'error', 'settings'],
      required: true,
      index: true,
    },
    description: { type: String, required: true, maxlength: 500 },
    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);

ActivityLogSchema.index({ workspaceId: 1, timestamp: -1 });

export const Workspace =
  mongoose.models.Workspace || mongoose.model<IWorkspace>('Workspace', WorkspaceSchema);
export const User = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
export const Application =
  mongoose.models.Application || mongoose.model<IApplication>('Application', ApplicationSchema);
export const MonitoringEvent =
  mongoose.models.MonitoringEvent ||
  mongoose.model<IMonitoringEvent>('MonitoringEvent', MonitoringEventSchema);
export const ErrorEvent =
  mongoose.models.ErrorEvent || mongoose.model<IErrorEvent>('ErrorEvent', ErrorEventSchema);
export const AlertRule =
  mongoose.models.AlertRule || mongoose.model<IAlertRule>('AlertRule', AlertRuleSchema);
export const Incident =
  mongoose.models.Incident || mongoose.model<IIncident>('Incident', IncidentSchema);
export const Notification =
  mongoose.models.Notification ||
  mongoose.model<INotification>('Notification', NotificationSchema);
export const ActivityLog =
  mongoose.models.ActivityLog || mongoose.model<IActivityLog>('ActivityLog', ActivityLogSchema);
