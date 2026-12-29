export type UserRole = 'admin' | 'developer' | 'support' | 'viewer';
export type EnvironmentType = 'development' | 'staging' | 'production';
export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';
export type IncidentStatus = 'open' | 'acknowledged' | 'resolved';
export type ErrorStatus = 'open' | 'acknowledged' | 'resolved';
export type TimeRange = '1h' | '24h' | '7d' | '30d';
export type AlertCondition = 'error_rate' | 'avg_latency' | 'server_error_burst' | 'downtime';

export interface HealthStatus {
  status: string;
  service: string;
  uptimeSeconds: number;
  timestamp: string;
  database: {
    status: 'unconfigured' | 'connecting' | 'connected' | 'disconnected' | 'error';
    mode?: 'external' | 'embedded' | 'none';
    configured: boolean;
    ready: boolean;
    message: string;
    externalNotice?: string | null;
  };
  authConfigured: boolean;
}

export interface Workspace {
  _id: string;
  name: string;
  slug: string;
  description: string;
  defaultEnvironment: EnvironmentType;
  retentionDays: number;
  createdAt: string;
}

export interface UserPreferences {
  defaultTimeRange: TimeRange;
  density: 'comfortable' | 'compact';
  inAppAlerts: boolean;
  incidentToasts: boolean;
  minAlertSeverity: SeverityLevel;
}

export interface User {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  title: string;
  activeWorkspaceId: string;
  workspaceIds: string[];
  preferences: UserPreferences;
  lastLoginAt?: string;
  createdAt: string;
}

export interface ApplicationMetrics {
  requests24h: number;
  errors24h: number;
  errorRate: number;
  avgLatency: number;
  uptime: number | null;
  openIncidents: number;
}

export interface Application {
  _id: string;
  workspaceId: string;
  name: string;
  description: string;
  environment: EnvironmentType;
  platform: string;
  apiKeyPrefix: string;
  apiKeyRotatedAt: string;
  monitoringEnabled: boolean;
  healthStatus: 'healthy' | 'degraded' | 'down' | 'unknown';
  lastActivityAt?: string;
  createdAt: string;
  metrics?: ApplicationMetrics;
}

export interface MonitoringEvent {
  _id: string;
  applicationId: string | { _id: string; name: string; environment: EnvironmentType };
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
  timestamp: string;
}

export interface ErrorEventItem {
  _id: string;
  applicationId: string | { _id: string; name: string; environment: EnvironmentType; platform?: string };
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
  firstOccurrence: string;
  lastOccurrence: string;
  acknowledgedBy?: { _id: string; name: string; email: string };
  acknowledgedAt?: string;
  resolvedBy?: { _id: string; name: string; email: string };
  resolvedAt?: string;
}

export interface AlertRule {
  _id: string;
  applicationId: string | { _id: string; name: string; environment: EnvironmentType };
  name: string;
  condition: AlertCondition;
  threshold: number;
  evaluationPeriodMinutes: number;
  severity: SeverityLevel;
  enabled: boolean;
  lastTriggeredAt?: string;
  createdAt: string;
}

export interface IncidentItem {
  _id: string;
  applicationId: string | { _id: string; name: string; environment: EnvironmentType; platform?: string };
  alertRuleId?: AlertRule | string;
  title: string;
  description: string;
  severity: SeverityLevel;
  status: IncidentStatus;
  triggerValue?: number;
  thresholdSnapshot?: number;
  condition?: AlertCondition;
  startedAt: string;
  acknowledgedAt?: string;
  acknowledgedBy?: { _id: string; name: string };
  resolvedAt?: string;
  resolvedBy?: { _id: string; name: string };
}

export interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  category: 'incident' | 'error' | 'security' | 'system' | 'application';
  severity: SeverityLevel;
  read: boolean;
  readAt?: string;
  relatedType?: string;
  relatedId?: string;
  createdAt: string;
}

export interface ActivityLogItem {
  _id: string;
  userName: string;
  userEmail?: string;
  applicationName?: string;
  action: string;
  category: 'auth' | 'application' | 'security' | 'incident' | 'alert' | 'error' | 'settings';
  description: string;
  timestamp: string;
}

export interface DashboardMetrics {
  range: TimeRange;
  kpis: {
    totalApplications: number;
    activeApplications: number;
    totalRequests: number;
    avgResponseTime: number;
    errorRate: number;
    uptimePercentage: number | null;
    activeIncidents: number;
    requestsPerMinute: number;
  };
  trafficSeries: Array<{
    timestamp: string;
    label: string;
    total: number;
    success: number;
    errors: number;
    avgLatency: number;
    availability: number;
    errorRate: number;
  }>;
  statusDistribution: Array<{ name: string; count: number }>;
  applicationComparison: Array<{
    applicationId: string;
    name: string;
    environment: string;
    healthStatus: string;
    requests: number;
    errors: number;
    errorRate: number;
    avgLatency: number;
    availability: number;
  }>;
  applications: Array<Pick<Application, '_id' | 'name' | 'environment' | 'platform' | 'monitoringEnabled' | 'healthStatus' | 'lastActivityAt'>>;
  recentIncidents: IncidentItem[];
  recentErrors: ErrorEventItem[];
  recentEvents: MonitoringEvent[];
  activityLogs: ActivityLogItem[];
}

export type AccentTheme = 'aurora' | 'ocean' | 'sunset' | 'emerald';

export interface SloTimelineSlot {
  index: number;
  timestamp: string;
  endTimestamp: string;
  total: number;
  errors: number;
  availability: number | null;
  status: 'healthy' | 'degraded' | 'down' | 'nodata';
}

export interface SloServiceItem {
  _id: string;
  name: string;
  environment: EnvironmentType;
  platform: string;
  healthStatus: 'healthy' | 'degraded' | 'down' | 'unknown';
  monitoringEnabled: boolean;
  lastActivityAt?: string;
  totalRequests: number;
  errors: number;
  availability: number | null;
  apdex: number | null;
  errorBudgetRemaining: number;
  p50Latency: number;
  p95Latency: number;
  openIncidents: number;
  timeline: SloTimelineSlot[];
}

export interface SloReport {
  range: TimeRange;
  targetSlo: number;
  summary: {
    totalServices: number;
    healthyCount: number;
    degradedCount: number;
    downCount: number;
    unknownCount: number;
    overallAvailability: number | null;
    overallApdex: number | null;
    activeIncidents: number;
  };
  services: SloServiceItem[];
}

export interface LiveStreamEvent {
  _id: string;
  applicationId?: string | { _id: string; name: string; environment: EnvironmentType };
  applicationName?: string;
  method: string;
  endpoint: string;
  statusCode: number;
  responseTime: number;
  environment: EnvironmentType;
  message?: string;
  isError: boolean;
  isSlow?: boolean;
  timestamp: string;
}
