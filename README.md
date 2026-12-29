# OBSERVA — Application Intelligence & Monitoring Platform

> "See everything. Understand everything. Monitor everything."

Full-stack MERN observability platform (React, Vite, Tailwind CSS v4, Framer Motion, Recharts, Express, Mongoose/MongoDB, Socket.IO) styled with an Apple-inspired Liquid Glass interface.

## Project Structure

```text
server.ts                 # Express + Socket.IO + Vite full-stack entry point (port 3000)
server/
  config/                 # env loader & MongoDB connection (auto-falls back to built-in MongoDB)
  middleware/             # JWT auth, RBAC guards, CSRF check, API key auth, error handler
  models/                 # 9 indexed Mongoose collections
  realtime/               # Authenticated Socket.IO workspace rooms
  routes/                 # REST APIs: auth, apps, monitor, errors, incidents, alerts, notifications
  services/               # Activity audit logger, notifications, alert rule evaluator
  tests/smoke.ts          # End-to-end API integration test
examples/
  observa-node-client.mjs # Runnable external telemetry sender example
src/
  components/layout/      # Liquid Glass collapsible sidebar, topbar, notifications & Cmd+K palette
  components/telemetry/   # Real 1-click Test Telemetry Sender modal
  components/ui/          # AppleMotion primitives & shared Liquid Glass UI components
  context/                # AppContext (Auth, Workspace, Socket.IO, Health) & ToastContext
  lib/api.ts              # Axios client with in-memory JWT Bearer auth
  pages/                  # Auth, Overview, Applications, Detail, Performance, Errors, Analytics, Logs, Incidents, Dev Tools, Settings
  types/                  # Shared TypeScript interfaces
```

## Running Locally in VS Code

1. Install dependencies:
   ```bash
   npm install --legacy-peer-deps
npm install react-is --no-save --legacy-peer-deps
   ```
2. Copy `.env.example` to `.env` (optional — if `MONGODB_URI` is unset or unreachable, OBSERVA automatically starts its built-in persistent MongoDB engine in `./data/mongo`):
   ```bash
   cp .env.example .env
   ```
3. Start development server:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000`.
5. Run automated E2E API smoke tests (while server is running):
   ```bash
   npm run test:api
   ```
6. Send telemetry from the example Node.js client:
   ```bash
   OBSERVA_URL=http://localhost:3000 OBSERVA_API_KEY=your_key node examples/observa-node-client.mjs
   ```
See [CODE0_ACTIVITIES.md](CODE0_ACTIVITIES.md) for full activity notes.
## Production Build

```bash
npm run build
npm start
```
