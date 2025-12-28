# Architecture Overview

This Node.js (CommonJS) service exposes HTTP endpoints for Microsoft Teams and Microsoft Graph integrations.

## Runtime
- Entry: `index.js` loads env (`dotenv`) and starts Express from `src/app.js`.
- Middleware: `helmet` for security headers, `morgan` for logs, `express.json` with 2 MB limit.

## Routes
- `GET /health`: simple liveness endpoint with name/version.
- `POST /api/teams/webhook`: optional Teams Outgoing Webhook handler.
  - Verifies HMAC if `TEAMS_OUTGOING_WEBHOOK_SECRET` is set (base64 key).
  - Processes payload via `processDocument` and responds with a Teams-compatible message.
- `POST /api/teams/notify`: sends a MessageCard to a Teams Incoming Webhook using `sendToTeamsIncomingWebhook`.
- `GET /api/graph/notifications`: responds with `validationToken` for Graph subscription handshake.
- `POST /api/graph/notifications`: accepts Graph change notifications (acknowledges 202; processing TBD).
- `POST /api/graph/send-message`: posts a message to a team channel via Graph (requires IDs and text).
- `POST /api/graph/subscriptions`: creates a Graph subscription; requires `PUBLIC_BASE_URL` for callbacks.

## Services
- `src/services/teams-webhook.js`: minimal MessageCard sender using `node-fetch`.
- `src/services/graph-client.js`: Graph client bootstrap using `@azure/identity` `ClientSecretCredential`.
- `src/services/document-processor.js`: placeholder summarizer (safe defaults).

## Configuration
- Env file: `.env` (see `.env.example`).
- Required for Graph: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`.
- Teams Incoming Webhook: `TEAMS_INCOMING_WEBHOOK_URL`.
- Teams Outgoing Webhook (optional): `TEAMS_OUTGOING_WEBHOOK_SECRET` (base64).
- Graph subscriptions: `PUBLIC_BASE_URL` must be publicly reachable over HTTPS.

## Run Modes
- Local: `node index.js` (PORT defaults to 3000).
- Container: `Dockerfile` runs `node index.js` on port 3000.

