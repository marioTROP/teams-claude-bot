ms_teams_agent
================

Document-processing Teams agent scaffold: Node.js (CommonJS), Express server, Dockerized, Azure Web App deployment script, and Teams/Graph integration endpoints.

Quickstart
----------
- Install: `npm install`
- Run: `npm run dev` (requires `.env`)
- Health: `GET /health`
- Teams Outgoing Webhook handler: `POST /api/teams/webhook`
- Teams Incoming Webhook notify: `POST /api/teams/notify`
- Graph subscription validation: `GET /api/graph/notifications?validationToken=...`
- Graph send channel message: `POST /api/graph/send-message`

Testing
-------
- No test runner configured. `npm test` prints a placeholder.
- Add Vitest or Jest later if/when tests are needed.

Environment
-----------
Copy `.env.example` to `.env` and set:
- `TEAMS_INCOMING_WEBHOOK_URL`: Teams Connector URL for notifications.
- `TEAMS_OUTGOING_WEBHOOK_SECRET`: Base64 secret for verifying outgoing webhook requests (optional).
- `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`: Azure AD app for Graph.

Docker
------
- Build: `docker build -t ms-teams-agent:local .`
- Run: `docker run -p 3000:3000 --env-file .env ms-teams-agent:local`

Docker Compose (Watch)
----------------------
- Requires Docker Compose v2.22+ (supports `develop.watch`).
- Dev (auto-reload): `docker compose up --watch`
- Prod-like: `docker compose up --build -d`

Dev Containers
--------------
- Open the folder in a Dev Container (VS Code Remote Containers or Codespaces).
- The container forwards port 3000 and runs `npm install` on create.
- Optional tunnel for Teams callbacks: `bash scripts/dev/tunnel.sh` and copy the public URL.
- Linux hosts: `TARGET=http://localhost:3000 bash scripts/dev/tunnel.sh`.
- See TEAMS.md to wire Incoming/Outgoing Webhooks and Graph.

Azure Deployment (Web App for Containers)
----------------------------------------
- Prereqs: Azure CLI login; Docker.
- Script: `bash scripts/azure/deploy-webapp.sh` (creates RG, ACR, builds/pushes image, creates Web App).
- Output: Web App URL printed at the end.

GitHub Actions
--------------
- Configure repo secrets:
  - `AZURE_CREDENTIALS`: output of `az ad sp create-for-rbac --sdk-auth ...`.
  - `ACR_NAME`: your Azure Container Registry name.
  - `WEBAPP_NAME`: your Azure Web App name.

Teams Integration Options
-------------------------
- Incoming Webhook (send-only): set `TEAMS_INCOMING_WEBHOOK_URL`; call `/api/teams/notify`.
- Outgoing Webhook (receive): create in Teams; set `TEAMS_OUTGOING_WEBHOOK_SECRET`; point to `/api/teams/webhook`.
- Microsoft Graph (full-featured): app registration with application permissions (e.g., `ChannelMessage.Send`); use `/api/graph/send-message`.
 - Step-by-step details: see `TEAMS.md`.

Graph vs Bot Mode
-----------------
- Toggle with `ENABLE_GRAPH_INTEGRATION`:
  - `true`: Graph mode enabled. Routes: `/api/graph/*` mounted; `/api/bot/*` not mounted. Subscriptions land on `/api/graph/notifications`.
  - `false` (default): Bot Framework mode. Routes: `/api/bot/*` mounted. Graph routes are not exposed.
- The Teams webhook routes under `/api/teams/*` remain available in both modes.
- Readiness: `GET /health/ready` checks Graph credentials and `PUBLIC_BASE_URL` when Graph mode is enabled. Docker/Cloud health checks use this path.
- `PUBLIC_BASE_URL` must be the external base URL of your deployment; the Azure deploy script auto-sets it from the Container App FQDN.

Document Upload Integration
--------------------------
The bot processes shipping documents uploaded to Teams channels and chats.

### Supported Document Types
| Type | Extracted Fields |
|------|-----------------|
| Commercial Invoice | Invoice #, date, shipper, consignee, amounts, line items |
| Bill of Lading | B/L #, vessel, voyage, ports, containers, weights |
| Packing List | Package counts, dimensions, weights, contents |

### Key Components
```
src/
├── cards/
│   ├── document-extraction-card.js  # Single document result card
│   ├── batch-header-card.js         # Multi-document batch header
│   ├── card-styles.js               # Adaptive Card styling
│   └── index.js                     # Card exports
├── services/
│   ├── document-processor.js        # Main orchestration service
│   ├── maritime-document-processor.js # Document type detection
│   ├── luigi-api-client.js          # Magellan API integration
│   ├── database-client.js           # Azure SQL persistence
│   └── teams-bot.js                 # Bot Framework handlers
```

### Processing Flow
1. **Detection**: Bot detects PDF/image attachments in Teams messages
2. **Download**: Graph API downloads file to temp storage
3. **Analysis**: Sends to Magellan `/api/analyze-document` endpoint
4. **Extraction**: Claude AI extracts structured data with confidence scores
5. **Display**: Adaptive Card shows results with approve/reject/edit actions
6. **Persistence**: Approved data stored in Azure SQL + submitted to Tropical API

### Card Actions
| Action | Handler | Description |
|--------|---------|-------------|
| `approve` | `handleApproveAction()` | Submit to Tropical API, update status |
| `reject` | `handleRejectAction()` | Mark as rejected with reason |
| `approve_all` | `handleBatchApprove()` | Approve all documents in batch |
| `reject_all` | `handleBatchReject()` | Reject all documents in batch |
| `edit` | `handleEditAction()` | Open edit form card |

### Environment Variables for Document Processing
```bash
# Magellan API (Required)
MAGELLAN_API_URL=http://localhost:3000/api
MAGELLAN_API_TIMEOUT=30000

# Azure SQL (Required)
DB_SERVER=sqlsvr-ts-dev.database.windows.net
DB_NAME=sqldb-ts-dev
DB_USERNAME=dev
DB_PASSWORD=<your-password>

# Tropical API (Required for submission)
TROPICAL_API_URL=https://devservices.tropical.com/external/api
TROPICAL_API_USERNAME=<api-user>
TROPICAL_API_PASSWORD=<api-password>

# Feature Flags
ENABLE_DOCUMENT_PROCESSING=true
ENABLE_FILE_ATTACHMENTS=true
```

### Testing
Run the document processing tests:
```bash
npm test -- --grep "document"
```

### Support Channel Setup
1. Create a channel named "Luigi Support" in your Teams workspace
2. Get the Team ID and Channel ID from Teams admin or Graph Explorer
3. Set environment variables:
```bash
SUPPORT_CHANNEL_TEAM_ID=<your-team-id>
SUPPORT_CHANNEL_ID=<your-channel-id>
```

The bot will automatically post to this channel:
- Document processing errors
- Low confidence extraction alerts (<60%)
- Daily processing statistics (if configured)

Next Steps
----------
- Add tests under `tests/` using Vitest.
- Harden security (request validation, secret rotation, logging hygiene).
