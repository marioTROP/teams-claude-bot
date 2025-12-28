# Teams Claude Bot - Cloud Deployment Guide

## 🚀 Quick Deploy to Azure

### Option 1: One-Click Deployment (Recommended)
```bash
# Make the script executable
chmod +x deploy-cloud.sh

# Run the deployment wizard
./deploy-cloud.sh
```

### Option 2: Manual Deployment
Follow the detailed steps below for complete control.

## 📋 Prerequisites

1. **Azure CLI** installed and logged in
   ```bash
   # Install Azure CLI
   curl -sL https://aka.ms/InstallAzureCLIDeb | sudo bash
   
   # Login
   az login
   ```

2. **Docker** installed
   ```bash
   # Install Docker
   curl -fsSL https://get.docker.com -o get-docker.sh
   sudo sh get-docker.sh
   ```

3. **Bot Framework Registration**
   - Go to [Azure Portal](https://portal.azure.com)
   - Search for "Azure Bot Service"
   - Create a new bot registration
   - Note down: App ID, App Password, Tenant ID

## 🛠️ Manual Setup Steps

### Step 1: Configure Deployment
```bash
# Copy configuration template
cp scripts/config.env scripts/config.local.env

# Edit the configuration file
nano scripts/config.local.env
```

**Required values to update:**
```bash
AZURE_SUBSCRIPTION_ID="your-subscription-id"
MICROSOFT_APP_ID="your-microsoft-app-id"
MICROSOFT_APP_PASSWORD="your-microsoft-app-password"  
AZURE_TENANT_ID="your-azure-tenant-id"
```

### Step 2: Run Deployment
```bash
# Make scripts executable
chmod +x scripts/deploy-azure.sh

# Run deployment
./scripts/deploy-azure.sh
```

## 🏗️ What Gets Created

### Azure Resources
| Resource | Type | Purpose |
|----------|------|---------|
| Resource Group | `Microsoft.Resources/resourceGroups` | Container for all resources |
| Key Vault | `Microsoft.KeyVault/vaults` | Secure storage for secrets |
| Container Registry | `Microsoft.ContainerRegistry/registries` | Docker image storage |
| Container Apps Environment | `Microsoft.App/managedEnvironments` | Container hosting platform |
| Container App | `Microsoft.App/containerApps` | Main bot application |
| Log Analytics Workspace | `Microsoft.OperationalInsights/workspaces` | Logging and monitoring |

### Container App Configuration
- **Replicas**: 2-10 (auto-scaling)
- **CPU**: 1.0 cores per replica
- **Memory**: 2GB per replica
- **Port**: 3978 (HTTPS)
- **Health Check**: `/health` endpoint

## 🔐 Security & Secrets

### Key Vault Secrets Created
```bash
# Bot Framework
teams-app-id                 # Microsoft App ID
teams-app-password          # Microsoft App Password
teams-app-type             # MultiTenant

# Azure AD
azure-tenant-id            # Azure Tenant ID
azure-client-id           # Same as App ID
azure-client-secret       # Same as App Password

# Application Security
session-secret            # Generated 32-byte key
jwt-secret               # Generated 32-byte key
encryption-key           # Generated 32-byte key

# MCP Integration
mcp-oauth-key           # Generated OAuth key

# Monitoring
log-analytics-workspace-id    # Log Analytics Workspace ID
log-analytics-key            # Log Analytics Shared Key
```

### Managed Identity
- Container App uses **System-Assigned Managed Identity**
- Automatically granted **Key Vault Secrets User** role
- No need to manage credentials in code

## 🔄 CI/CD with GitHub Actions

### Setup GitHub Deployment

1. **Create Service Principal**
   ```bash
   az ad sp create-for-rbac --name "teams-claude-bot-github" \
     --role "Contributor" \
     --scopes "/subscriptions/{subscription-id}" \
     --sdk-auth
   ```

2. **Configure GitHub Secrets**
   Go to GitHub Repository Settings > Secrets and add:
   ```
   AZURE_CLIENT_ID: {client-id}
   AZURE_TENANT_ID: {tenant-id} 
   AZURE_SUBSCRIPTION_ID: {subscription-id}
   ACR_NAME: {your-acr-name}
   RESOURCE_GROUP_NAME: rg-teams-claude-bot-prod
   KEY_VAULT_NAME: {your-keyvault-name}
   BOT_NAME: teams-claude-bot
   ```

3. **Trigger Deployment**
   ```bash
   git push origin main
   # Or manually trigger via GitHub Actions UI
   ```

## 🌐 Custom Domain (Optional)

### Step 1: Configure DNS
```bash
# Get Container App IP
APP_IP=$(az containerapp show \
  --name teams-bot \
  --resource-group rg-teams-claude-bot-prod \
  --query properties.configuration.ingress.fqdn \
  -o tsv)

# Create CNAME record pointing to $APP_IP
```

### Step 2: Add Custom Domain
```bash
az containerapp hostname add \
  --hostname "bot.yourdomain.com" \
  --name teams-bot \
  --resource-group rg-teams-claude-bot-prod
```

## 📊 Monitoring & Logging

### Application Insights (Included)
- **Metrics**: CPU, Memory, Request Count, Response Time
- **Logs**: Application logs, Error tracking
- **Alerts**: Automated alerts for high CPU/Memory

### Health Checks
- **Endpoint**: `https://your-app-url/health`
- **Frequency**: Every 30 seconds
- **Timeout**: 3 seconds
- **Retries**: 3 attempts

### Log Analytics Queries
```kusto
// Recent errors
ContainerAppConsoleLogs_CL
| where ContainerName_s == "teams-bot"
| where Log_s contains "ERROR"
| order by TimeGenerated desc

// Performance metrics
ContainerAppSystemLogs_CL  
| where ContainerName_s == "teams-bot"
| summarize avg(CpuUsage), avg(MemoryUsage) by bin(TimeGenerated, 5m)
```

## 🧪 Testing Your Deployment

### 1. Health Check
```bash
curl https://your-app-url/health
```

### 2. Bot Framework Test
```bash
# Test bot messaging endpoint
curl -X POST https://your-app-url/api/bot/messages \
  -H "Content-Type: application/json" \
  -d '{"type":"message","text":"test"}'
```

### 3. Teams Integration Test
1. Go to your Bot Framework registration in Azure Portal
2. Update messaging endpoint: `https://your-app-url/api/bot/messages`
3. Test in Web Chat or Teams

## 🔧 Troubleshooting

### Common Issues

1. **Container not starting**
   ```bash
   # Check container logs
   az containerapp logs show \
     --name teams-bot \
     --resource-group rg-teams-claude-bot-prod
   ```

2. **Key Vault access denied**
   ```bash
   # Verify managed identity permissions
   az role assignment list \
     --assignee $(az containerapp show --name teams-bot --resource-group rg-teams-claude-bot-prod --query identity.principalId -o tsv)
   ```

3. **Bot Framework errors**
   ```bash
   # Verify bot registration
   az bot show --name teams-claude-bot --resource-group rg-teams-claude-bot-prod
   ```

### Debug Commands
```bash
# Container App status
az containerapp show --name teams-bot --resource-group rg-teams-claude-bot-prod --query properties.runningStatus

# Recent logs
az containerapp logs show --name teams-bot --resource-group rg-teams-claude-bot-prod --tail 50

# Resource group overview
az resource list --resource-group rg-teams-claude-bot-prod --output table
```

## 💰 Cost Estimation

### Monthly Costs (East US 2)
- **Container App**: ~$30-50 (depending on usage)
- **Key Vault**: ~$3
- **Container Registry**: ~$5
- **Log Analytics**: ~$10-20
- **Total**: ~$50-80/month

### Cost Optimization
- Enable **auto-scaling** to scale to 0 during low usage
- Use **consumption billing** for Container Apps
- Set up **budget alerts** in Azure Portal

## 🚀 Post-Deployment

### 1. Configure Teams App
1. Download [Teams App Studio](https://docs.microsoft.com/en-us/microsoftteams/platform/concepts/build-and-test/apps-studio-overview)
2. Create new app manifest
3. Configure bot endpoint: `https://your-app-url/api/bot/messages`
4. Submit to Teams App Store or deploy to your organization

### 2. Add AI Model Integration
```bash
# Add API keys to Key Vault
az keyvault secret set --vault-name your-keyvault-name --name "anthropic-api-key" --value "your-api-key"
az keyvault secret set --vault-name your-keyvault-name --name "openai-api-key" --value "your-api-key"

# Restart container app to pick up new secrets
az containerapp restart --name teams-bot --resource-group rg-teams-claude-bot-prod
```

### 3. Set up Alerts
```bash
# CPU usage alert
az monitor metrics alert create \
  --name "teams-bot-cpu-high" \
  --resource-group rg-teams-claude-bot-prod \
  --condition "avg UsageNanoCores > 800000000" \
  --description "Teams bot CPU usage is high"
```

## 📚 Additional Resources

- [Azure Container Apps Documentation](https://docs.microsoft.com/en-us/azure/container-apps/)
- [Bot Framework Documentation](https://docs.microsoft.com/en-us/azure/bot-service/)
- [Teams Bot Development](https://docs.microsoft.com/en-us/microsoftteams/platform/bots/what-are-bots)
- [Azure Key Vault Best Practices](https://docs.microsoft.com/en-us/azure/key-vault/general/best-practices)

---

## 🎉 You're Ready!

Your Teams Claude Bot is now deployed to Azure with:
- ✅ Auto-scaling container hosting
- ✅ Secure secret management
- ✅ Comprehensive monitoring
- ✅ CI/CD pipeline ready
- ✅ Production-ready configuration

**Bot Endpoint**: `https://your-app-url/api/bot/messages`