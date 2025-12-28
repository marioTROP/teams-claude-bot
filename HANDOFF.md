# Teams Claude Bot - Handoff Documentation

## Overview
This project contains two Teams bot implementations:
1. **Graph Webhook Bot** - Acts as an application (current Azure deployment)
2. **Containerized User Bot** - Acts as a signed-in user (new deployment)

## Current Status
✅ **Completed**:
- Graph API webhook bot working on Azure Container Apps
- Containerized user bot created with Node 22
- User authentication flow implemented
- Docker deployment ready
- All test files cleaned up and committed

## Deployment Architecture

### 1. Graph Webhook Bot (Production)
- **URL**: https://teams-bot.whitestone-24f04c42.eastus2.azurecontainerapps.io
- **Type**: Application permissions (acts as bot)
- **Status**: ✅ Active webhook subscription
- **Channel**: TropicAI (19:rzFMJzramEXBIlkekSKjFum_KazxOmh_vn8lcA1hySM1@thread.tacv2)

### 2. Containerized User Bot (Ready to Deploy)
- **Type**: User-delegated permissions (acts as Mario)
- **Container**: Node 22 Alpine
- **Deployment**: Docker Compose + Azure Container Apps
- **Status**: 🔄 Ready for deployment

## Key Files

### Containerized User Bot
- `Dockerfile.userbot` - Node 22 container definition
- `user-bot-server.js` - Main bot server (message polling)
- `docker-compose.userbot.yml` - Local development setup
- `setup-user-delegated.js` - OAuth authentication flow
- `setup-userbot-container.sh` - One-command deployment

### Core Bot Logic
- `src/services/agent-orchestrator.js` - Routes messages to specialized agents
- `src/services/luigi-integration.js` - Maritime data backend
- `config/agents.js` - Agent configurations

## Azure Resources
- **Resource Group**: `rg-teams-claude-bot-prod`
- **Container Apps Environment**: `env-teams-bot-prod`
- **Key Vault**: `kv-teams-bot-63346` (consolidated)
- **Container Registry**: `teamsclaudebot95219`

## Authentication & Permissions

### Current App Registration (TS_Teams_Agent)
- **App ID**: cc8fd07d-9779-48f1-8025-9760bf14a9db
- **Tenant**: 68587558-84d0-4633-b3a9-9e1a946a7f81
- **Permissions**: Graph API application permissions

### User Bot Authentication
Requires user consent for delegated permissions:
- ChannelMessage.Read.All
- ChannelMessage.Send
- Chat.Read
- Chat.ReadWrite
- User.Read
- offline_access

## Deployment Instructions

### Option 1: Local Testing
```bash
# Clone repo and install dependencies
npm install

# Authenticate user
node setup-user-delegated.js

# Run containerized bot
./setup-userbot-container.sh
```

### Option 2: Azure Container Apps
```bash
# Build and push to Azure Container Registry
az acr build --registry teamsclaudebot95219 --image teams-userbot:latest -f Dockerfile.userbot .

# Deploy to Container Apps
az containerapp create \
  --name teams-userbot \
  --resource-group rg-teams-claude-bot-prod \
  --environment env-teams-bot-prod \
  --image teamsclaudebot95219.azurecr.io/teams-userbot:latest \
  --env-vars AZURE_TENANT_ID=secretref:azure-tenant-id \
            AZURE_CLIENT_ID=secretref:azure-client-id \
            AZURE_CLIENT_SECRET=secretref:azure-client-secret
```

## Bot Behavior Comparison

| Feature | Graph Webhook Bot | Containerized User Bot |
|---------|------------------|----------------------|
| Identity | Acts as "Bot" | Acts as "Mario" |
| Message Source | Bot account | User account |
| Permissions | Application | User-delegated |
| Trigger | Webhook notifications | Message polling (30s) |
| Setup Complexity | High (webhook config) | Low (Docker run) |
| Channel Access | Requires bot installation | Uses user's access |
| Message Types | Channel messages only | DMs + Channels |

## How It Works

### Graph Webhook Bot
1. Teams sends webhook to Azure Container App
2. Bot validates notification and fetches message
3. AgentOrchestrator routes to maritime/conversational agent
4. Response sent back via Graph API

### Containerized User Bot
1. Bot polls Graph API every 30 seconds for new messages
2. Processes messages mentioning "bot", "claude", or maritime keywords
3. AgentOrchestrator processes and generates response
4. Bot posts response as the signed-in user

## Troubleshooting

### Webhook Bot Issues
- Check webhook subscription: `az graph subscription list`
- View logs: `az containerapp logs show --name teams-bot --resource-group rg-teams-claude-bot-prod`
- Webhook validation: `curl "https://teams-bot.whitestone-24f04c42.eastus2.azurecontainerapps.io/api/graph/notifications?validationToken=test"`

### User Bot Issues
- Check token validity: `curl http://localhost:3979/health`
- Refresh authentication: `node setup-user-delegated.js`
- Container logs: `docker-compose -f docker-compose.userbot.yml logs -f`

## Security Considerations
- User bot has same permissions as authenticated user
- Tokens stored in container volume (persistent across restarts)
- Auto-refresh prevents session expiry
- Revoke access at: https://myapps.microsoft.com

## Next Steps
1. Deploy containerized user bot to Azure
2. Test message polling and responses
3. Configure Luigi backend integration
4. Set up monitoring and alerting
5. Consider consolidating to single deployment approach

## Support Contacts
- **Azure Resources**: Mario Iturrinogarcia (mIturrinogarcia@tropical.com)
- **Bot Development**: See commit history for contributors
- **Maritime Integration**: Luigi backend team

---

*Generated during Claude Code session - September 2025*