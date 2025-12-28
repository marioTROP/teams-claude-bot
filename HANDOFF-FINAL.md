# Teams Claude Bot - Final Handoff Documentation

## Current Status Summary

**Date**: September 2025
**Status**: Webhook working, message received, parsing issue identified
**Priority**: Fix resource path parsing to complete bot functionality

## Architecture Overview

### Primary Bot: Graph Webhook Bot ✅ ACTIVE
- **URL**: https://teams-bot.whitestone-24f04c42.eastus2.azurecontainerapps.io
- **Method**: Real-time webhook notifications
- **Permissions**: Application permissions (full read/write access)
- **Target**: TropicAI channel (Team: 8633b1ff-bbab-42c6-9026-6f9dab00b606)
- **Status**: Receiving webhook notifications but failing to parse resource paths

### Secondary Bot: Containerized User Bot ✅ DEPLOYED
- **URL**: https://teams-userbot.whitestone-24f04c42.eastus2.azurecontainerapps.io
- **Method**: Message polling (30-second intervals)
- **Permissions**: Application permissions
- **Status**: Deployed but not actively used

## Current Issue

### Webhook Successfully Receiving Messages ✅
- Webhook subscription active: `1c8e6fb6-e5eb-4e00-ac1b-ddf17a2bae45`
- Messages being received from TropicAI channel
- Latest message ID: `1758599731280`
- Webhook validation passing

### Resource Path Parsing Error ❌
```
Could not parse resource path: teams('8633b1ff-bbab-42c6-9026-6f9dab00b606')/channels('19:rzFMJzramEXBIlkekSKjFum_KazxOmh_vn8lcA1hySM1@thread.tacv2')/messages('1758599731280')
```

**Root Cause**: Bot expects different resource path format than what Graph API provides

## Azure Resources

### Container Apps
1. **teams-bot** (Primary)
   - Resource Group: `rg-teams-claude-bot-prod`
   - Image: `teamsclaudebot95219.azurecr.io/teams-bot:latest`
   - Status: Healthy, receiving webhooks

2. **teams-userbot** (Secondary)
   - Resource Group: `rg-teams-claude-bot-prod`
   - Image: `teamsclaudebot95219.azurecr.io/teams-userbot:latest`
   - Status: Healthy, polling mode

### Container Registry
- **Registry**: `teamsclaudebot95219.azurecr.io`
- **Latest Images**:
  - `teams-bot:latest`
  - `teams-userbot:latest`

### Azure App Registration
- **App ID**: `cc8fd07d-9779-48f1-8025-9760bf14a9db`
- **Tenant**: `68587558-84d0-4633-b3a9-9e1a946a7f81`
- **Permissions**: Full application read/write access to Microsoft Graph
- **Status**: Active and properly configured

### Key Vault
- **Name**: `kv-teams-bot-63346`
- **Secrets**: `AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`

## Next Steps to Complete

### 1. Fix Resource Path Parsing (IMMEDIATE)
**File**: `src/routes/graph.js` or `src/services/teams-graph-handler.js`

**Issue**: Parser expects `/teams/{id}/channels/{id}/messages/{id}` but receives:
```
teams('8633b1ff-bbab-42c6-9026-6f9dab00b606')/channels('19:rzFMJzramEXBIlkekSKjFum_KazxOmh_vn8lcA1hySM1@thread.tacv2')/messages('1758599731280')
```

**Solution**: Update regex to handle parentheses format:
```javascript
// Current (failing)
const match = resourcePath.match(/\\/teams\\/([^/]+)\\/channels\\/([^/]+)\\/messages\\/([^/]+)/);

// Fixed (needed)
const match = resourcePath.match(/teams\\('([^']+)'\\)\\/channels\\('([^']+)'\\)\\/messages\\('([^']+)'\\)/);
```

### 2. Test Complete Flow
1. Deploy fix
2. Send test message in TropicAI
3. Verify bot responds
4. Confirm end-to-end functionality

### 3. Webhook Maintenance
- **Current subscription expires**: 2025-09-23T04:53:54.138Z
- **Renewal script**: `renew-webhook.js`
- **Auto-renewal**: Implement in production for 50-minute intervals

## Testing

### Manual Test Commands
```bash
# Check bot health
curl https://teams-bot.whitestone-24f04c42.eastus2.azurecontainerapps.io/health

# Monitor webhook logs
az containerapp logs show --name teams-bot --resource-group rg-teams-claude-bot-prod --follow

# Renew webhook subscription
node renew-webhook.js

# Check webhook validation
curl "https://teams-bot.whitestone-24f04c42.eastus2.azurecontainerapps.io/api/graph/notifications?validationToken=test123"
```

### Test Scenarios
1. **Basic Message**: "Hello bot"
2. **Maritime Query**: "Help me with vessel tracking"
3. **Complex Query**: "Generate a report on port efficiency"

## Key Files

### Webhook Configuration
- `renew-webhook.js` - Webhook subscription management
- `src/routes/graph.js` - Webhook endpoint handler
- `src/services/graph-client.js` - Graph API client
- `src/services/teams-graph-handler.js` - Message processing

### Deployment
- `Dockerfile` - Main bot container
- `Dockerfile.userbot` - User bot container
- `docker-compose.yml` - Local development
- `docker-compose.userbot.yml` - User bot development

### Authentication
- `setup-llaciport-auth.js` - User OAuth setup (not needed with app permissions)
- `deploy-llaciport-tokens.sh` - Token deployment (not needed with app permissions)

## Environment Variables

### Required in Azure Container Apps
```
AZURE_TENANT_ID=68587558-84d0-4633-b3a9-9e1a946a7f81
AZURE_CLIENT_ID=cc8fd07d-9779-48f1-8025-9760bf14a9db
AZURE_CLIENT_SECRET=<from-key-vault>
ENABLE_GRAPH_INTEGRATION=true
PORT=3978
```

## Troubleshooting

### Common Issues
1. **"Invalid notification received"** → Check `clientState` in webhook subscription
2. **"Could not parse resource path"** → Fix parsing regex (current issue)
3. **403 Forbidden** → Check app permissions in Azure portal
4. **Webhook not receiving** → Verify subscription is active and not expired

### Debug Commands
```bash
# Check webhook subscriptions
az rest --method GET --url "https://graph.microsoft.com/v1.0/subscriptions"

# Test Graph API permissions
az rest --method GET --url "https://graph.microsoft.com/v1.0/teams/8633b1ff-bbab-42c6-9026-6f9dab00b606"

# View container logs
az containerapp logs show --name teams-bot --resource-group rg-teams-claude-bot-prod --tail 50
```

## Final Notes

The Teams Claude Bot is **99% complete**. The webhook infrastructure is working perfectly:
- ✅ Webhook subscriptions active
- ✅ Messages being received
- ✅ Application permissions configured
- ✅ Azure resources deployed
- ❌ **Single parsing bug preventing response**

**Estimated time to complete**: 15-30 minutes to fix the resource path parsing issue.

Once fixed, the bot will provide real-time responses to messages in the TropicAI Teams channel using full application permissions.

## Contact Information

**Repository**: /Users/mario/projects/teams-claude-bot
**Azure Subscription**: 323e3721-26e5-4b2c-8895-6084a0c6824b
**Resource Group**: rg-teams-claude-bot-prod

---
*Generated: September 2025 - Teams Claude Bot Deployment*