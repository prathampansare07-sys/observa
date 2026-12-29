# OBSERVA — Application Intelligence & Monitoring Platform

OBSERVA is a production-grade, full-stack observability SaaS platform built with React, Vite, Express, MongoDB/Mongoose, and Socket.IO. It lets engineering teams register applications, ingest real telemetry via API keys, inspect API latency and grouped exceptions, evaluate alert rules into incidents, and monitor live updates from a single obsidian dark glass console.

## User Review & Critical Decisions

> [!IMPORTANT]
> **MongoDB Connection Required for Live Persistence**: This workspace starts as a clean React, Vite, and Express template without a local MongoDB instance. The backend will connect exclusively via `MONGODB_URI` (declared as a placeholder in `.env.example`). Once you add your MongoDB Atlas or server URI in Settings → Secrets, full database persistence activates automatically. Until then, the server starts cleanly, reports accurate connection status via `/api/health`, and displays an honest setup banner rather than fabricating data.

- **Confirmed — Database Stack**: Express + Mongoose connected to your supplied MongoDB URI.
- **Confirmed — First-Run Experience**: Clean empty states for new accounts paired with a **1-click test telemetry sender** inside the UI that fires real HTTP requests (`POST /api/monitor/events`) authenticated with the application's API key.
- **Confirmed — Auth & Multi-Tenancy**: Full JWT authentication, bcrypt password hashing, workspace isolation, and four RBAC roles (Administrator, Developer, Support Agent, Viewer).
- **Confirmed — Visual Theme**: Deep obsidian `#080A10` dark glass aesthetic with `#10131D` secondary panels and `#8B7CFF` violet accents.
- **Open Choice — Typography Pairing**: Using `Plus Jakarta Sans` (headings/navigation), `DM Sans` (body), and `JetBrains Mono` (tabular metrics, timestamps, code) instead of generic `Inter` for crisper contrast on `#080A10` dark surfaces. Approve as-is or reply if you strictly prefer `Inter`.
- **Open Choice — Auth Token Storage**: Holding JWT session tokens in React memory (not `localStorage`) with optional server-side `HttpOnly; SameSite=None; Partitioned` refresh cookie support if cross-reload persistence is desired in preview.

## 1. Overview & Core Concept

- **What It Does**: Centralizes uptime tracking, API request performance, latency percentiles, error intelligence with stack traces, historical performance analytics, audit activity logs, threshold-based alert rules, incident lifecycle management, in-app notifications, and developer SDK docs.
- **Target Audience**: Developers, engineering teams, SREs, support agents, and workspace administrators monitoring Development, Staging, and Production services.
- **Key Value**: One cohesive, honest monitoring console where every metric, chart, incident, and log entry comes directly from real MongoDB records pushed over REST and live Socket.IO rooms.

## 2. User Experience & Visual Design

- **Key User Flows**:
  1. *Onboarding & Access*: Visitors register a workspace account (first user becomes Administrator) or sign in via the auth view with password visibility toggle, inline validation, and clear loading/error states.
  2. *Zero-State to First Signal*: A fresh workspace lands on an airy Overview showing clean empty states with a primary `"Register Application"` button. After creating an app, the one-time API key modal presents copy-to-clipboard credentials, a ready-to-run Node.js snippet, and a `"Send Test Telemetry"` button that triggers real `200`, `404`, `500`, and slow-request events through the ingestion endpoint.
  3. *Live Operations Loop*: Engineers filter by workspace, application, environment, HTTP method, status code, or time range (`1h`, `24h`, `7d`, `30d`); click any API request or error group to inspect payloads and stack traces; acknowledge or resolve errors and incidents; and receive real-time Socket.IO toast and notification-center updates when alert thresholds breach.
  4. *Administration & Integrations*: Admins manage team roles and workspace settings, configure alert rules, inspect paginated audit activity logs, regenerate compromised API keys, and verify backend/MongoDB health in Developer Tools.
- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Calm, Apple-inspired macOS / Linear / Vercel dark engineering console with Liquid Glass sidebar framing and crisp hairline boundaries.
  - *Color Palette & Mood*: Dominant canvas `#080A10` (60%), structural secondary surfaces `#10131D` with translucent `rgba(255,255,255,0.06)` hairlines (30%), and concentrated `#8B7CFF` violet accent strictly on primary CTAs, active tabs, and focus rings (10%). Semantic state colors (nominal green `#22C55E`, warning amber `#F59E0B`, critical crimson `#EF4444`) are always paired with explicit text labels or icons—never hue alone.
  - *Typography & Hierarchy*: `Plus Jakarta Sans` for crisp display and section titles (`text-wrap: balance`), `DM Sans` for scannable 13–15px UI copy with optical dark-mode spacing, and `JetBrains Mono` with `tabular-nums` for every metric, timestamp, status code, latency value, and log line.
  - *Component Styling & Layout*: Collapsible translucent left sidebar (`240px` expanded / `72px` collapsed, responsive drawer on mobile) housing brand mark, workspace selector, 9 primary sections, and profile menu. Single-row top bar with global search (`Cmd/Ctrl+K`), time range selector, notification center trigger, and user menu. Single-elevation glass cards (`border` without nested card-within-card boxes), zero-pill metadata formatted with subtle `·` separators, compact `36px–44px` sortable data tables, and no decorative pulsing dots or thick left accent stripes.
- **Interactive Feedback & Motion**: Smooth `framer-motion` transitions under `200ms` using compositor-only `transform` and `opacity` (respecting `prefers-reduced-motion`). Every data view implements geometry-matched skeleton loaders, actionable empty states, inline validation, confirmation dialogs for destructive actions, and toast notifications.

## 3. Key Product Decisions & Trade-Offs

- **Single-Port Full-Stack Express + Vite Server**:
  - *Chosen Approach*: Mount Express REST APIs and Socket.IO on the same HTTP server on port 3000 alongside Vite middleware in development and static `dist/` serving in production.
  - *Why*: Eliminates CORS friction inside the preview iframe, enables instant WebSocket upgrades, and matches standard Cloud Run single-port deployment.
  - *Alternatives Considered*: Separate frontend and backend ports (adds proxy complexity and WebSocket setup failures).
- **Real Telemetry via API Key Ingestion (No Fake Timers)**:
  - *Chosen Approach*: Provide a hardened `POST /api/monitor/events` endpoint authenticated with hashed per-application `x-observa-key` headers, plus a Developer Tools `"Send Test Telemetry"` action and copyable Node.js SDK example that send genuine HTTP requests to that endpoint.
  - *Why*: Guarantees the entire pipeline—validation, MongoDB persistence, error grouping, alert evaluation, and Socket.IO broadcast—works identically for both quick verification and external production apps.
  - *Alternatives Considered*: `setInterval` mock generators (explicitly avoided so real empty states and genuine backend metrics are preserved).
- **Hashed One-Time Application API Keys**:
  - *Chosen Approach*: Store only a SHA-256 hash and a short display prefix (e.g. `obs_live_8f3a...`) in MongoDB; display the full secret key only once at creation or regeneration.
  - *Why*: Prevents secret exposure if database records are inspected or queried later.
- **Real-Time Socket.IO Workspace Rooms**:
  - *Chosen Approach*: Authenticate Socket.IO handshakes via JWT, isolate broadcasts into per-workspace rooms (`workspace:<id>`), emit minimal idempotent delta payloads (`event:created`, `incident:created`, `incident:updated`, `notification:created`, `app:status`), and re-sync on reconnect.
  - *Why*: Delivers instant live monitoring without leaking data across workspaces or polling the server.
- **Honest In-App Alerting**:
  - *Chosen Approach*: Evaluate configured alert rules on each ingested telemetry batch with deduplication windows for open incidents, persisting incidents and in-app notifications in MongoDB and pushing them over Socket.IO. No fake email/SMS claims are shown.

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### System Architecture

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                   Browser Client (React + Vite + Tailwind)                │
│  ┌─────────────────────┐  ┌────────────────────────────────────────────┐  │
│  │ Auth & Workspace    │  │ Glass Navigation Shell                     │  │
│  │ Context (JWT in RAM │  │ Sidebar · Top Search · Time Range · Alerts │  │
│  │ + RBAC Guards)      │  └────────────────────────────────────────────┘  │
│  └──────────┬──────────┘  ┌────────────────────────────────────────────┐  │
│             │             │ 10 Operational Views                       │  │
│             │             │ Overview · Apps & Detail · API Perf ·      │  │
│             │             │ Errors · Analytics · Activity Logs ·       │  │
│             │             │ Alerts & Incidents · Dev Tools · Settings  │  │
│             │             └────────────────────┬───────────────────────┘  │
└─────────────┼──────────────────────────────────┼──────────────────────────┘
              │ REST (/api/*) + Bearer JWT       │ Socket.IO (Auth Room)
              ▼                                  ▼
┌───────────────────────────────────────────────────────────────────────────┐
│              Express HTTP Server + Socket.IO (Port 3000)                  │
│  ┌──────────────────┐  ┌──────────────────┐  ┌─────────────────────────┐  │
│  │ Security & Edge  │  │ Domain Services  │  │ Real-Time Broadcaster   │  │
│  │ Zod validation   │  │ Auth / RBAC      │  │ workspace:<id> rooms    │  │
│  │ Rate limits      │  │ Telemetry ingest │  │ Idempotent delta events │  │
│  │ Payload limits   │  │ Error grouping   │  │ Health & DB status      │  │
│  │ CORS allowlist   │  │ Alert evaluator  │  └─────────────────────────┘  │
│  └──────────────────┘  └────────┬─────────┘                               │
└─────────────────────────────────┼─────────────────────────────────────────┘
                                  │ Mongoose ODM (process.env.MONGODB_URI)
                                  ▼
┌───────────────────────────────────────────────────────────────────────────┐
│                      MongoDB (Indexed Collections)                        │
│  Workspaces · Users · Applications · MonitoringEvents · ErrorEvents ·     │
│  Incidents · AlertRules · Notifications · ActivityLogs                    │
└───────────────────────────────────────────────────────────────────────────┘
                                  ▲
                                  │ POST /api/monitor/events (x-observa-key)
                     External Node.js Apps / Observa SDK / 1-Click Tester
```

### Data Model & State

- **Workspaces**: Name, slug, owner reference, plan metadata, preferences, timestamps.
- **Users**: Name, email (unique), bcrypt password hash, role (`admin` | `developer` | `support` | `viewer`), workspace membership, notification/display preferences, last login, timestamps.
- **Applications**: Workspace reference, name, description, environment (`development` | `staging` | `production`), platform, SHA-256 `apiKeyHash`, masked `apiKeyPrefix`, monitoring enabled toggle, computed health state, last activity timestamp.
- **MonitoringEvents**: Workspace & application references, HTTP method, endpoint, status code, response time (ms), environment, redacted metadata, sanitized message, timestamp (compound indexes on `workspaceId + appId + timestamp`).
- **ErrorEvents**: Workspace & application references, fingerprint hash for grouping, exception name/message, sanitized stack trace, affected endpoint, severity, occurrence count, first/last seen timestamps, status (`open` | `acknowledged` | `resolved`).
- **AlertRules**: Workspace & application references, name, metric condition (`error_rate` | `avg_latency` | `server_error_burst` | `downtime`), threshold, evaluation window (minutes), severity, enabled flag.
- **Incidents**: Workspace, application, and alert rule references, title, severity, status (`open` | `acknowledged` | `resolved`), trigger value, threshold snapshot, start/acknowledge/resolve timestamps, dedupe key preventing duplicate open incidents.
- **Notifications**: Workspace & optional user target, title, message, category, severity, related entity reference, read status, timestamp.
- **ActivityLogs**: Workspace & actor user reference, optional application reference, action key, category, description, timestamp (indexed for search, filtering, and pagination).

### Interactive Component & State Mapping

- **Auth & Workspace Shell**: Login/register forms validate inputs with inline errors, store JWT strictly in memory, populate user/RBAC capabilities (`admin`, `developer`, `support`, `viewer`), and reconnect Socket.IO to the active workspace room.
- **Overview Dashboard**: Aggregates 8 KPI metrics and 6 Recharts visualizations (traffic volume, success vs. failure, response time trend, error distribution, app comparison, availability history) plus recent incidents, errors, and activity tables from `GET /api/monitor/metrics`.
- **Applications & Detail**: Full CRUD modal/drawer workflows, search/environment filters, monitoring pause/resume switch, one-time API key creation/regeneration confirmation modal, and dedicated per-app telemetry view with the `"Send Test Telemetry"` trigger.
- **API Performance**: Filter toolbar (application, environment, method, status code, time range) driving endpoint latency rankings (avg, median, p95), status-code distribution, slowest/fastest lists, and expandable request inspection drawers.
- **Error Intelligence**: Grouped exception list with severity/status/app filters, trend chart, stack trace viewer, and RBAC-gated `Acknowledge` / `Resolve` mutations (`PATCH /api/errors/:id`).
- **Performance Analytics**: Historical volume, p50/p95/p99 latency percentiles, error rate curves, availability bars, and cross-application comparisons with graceful empty states.
- **Activity Logs**: Searchable, category-filtered, date-bounded, paginated audit trail fed by real backend mutations across auth, apps, keys, alerts, and incidents.
- **Alerts & Incidents**: Alert rule builder (create/edit/toggle/delete), incident lifecycle controls (acknowledge, resolve, manual incident creation for admins/developers), and slide-over notification center with unread badge counts and mark-read actions.
- **Developer Tools & Settings**: Live `/api/health` and MongoDB status panel, masked API key inventory, copyable `curl` and Node.js SDK integration snippets (plus an example SDK client ready to run externally), profile/password update forms, workspace settings, role matrix, and notification preferences.

### Security Safeguards

- Server-side secrets (`MONGODB_URI`, `JWT_SECRET` with cryptographic runtime fallback) remain strictly in `process.env` with placeholder entries in `.env.example` and are never exposed to the client.
- Every protected route enforces JWT verification, workspace ownership scoping, and RBAC role permissions; telemetry ingestion validates `x-observa-key` against SHA-256 hashes, enforces rate and body-size limits, validates payloads with Zod, and strips sensitive headers/credentials.
- Centralized error handling prevents leaking stack traces or internal database details to clients, and input schemas neutralize malformed query operators and unsafe HTML/URLs.

### Key Sequences & Integrations

- **Telemetry Ingestion Pipeline**: External app or 1-click tester sends `POST /api/monitor/events` with `x-observa-key` → validate key & Zod payload → persist `MonitoringEvent` (and group `ErrorEvent` for exceptions/`>=500` errors) → evaluate enabled `AlertRules` inside the time window → auto-create deduplicated `Incident` + `Notification` + `ActivityLog` when breached → broadcast delta updates over Socket.IO to `workspace:<id>`.
- **Deployment Readiness**: Single `npm run build` + `npm start` production configuration, `/api/health` endpoint reporting uptime and MongoDB readiness, `.env.example`, and an example Node.js SDK sender demonstrating real integration.
