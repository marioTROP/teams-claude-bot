# 🚀 Deploy Teams Claude Bot to Cloud

## Quick Start (5 minutes)

### Prerequisites
- Azure account with active subscription
- Azure CLI installed (`az login` completed)
- Docker installed

### One-Command Deployment
```bash
./deploy-cloud.sh
```

This script will:
1. ✅ Check prerequisites (Azure CLI, Docker)
2. ✅ Guide you through Bot Framework setup
3. ✅ Create all Azure resources automatically
4. ✅ Deploy your bot to the cloud
5. ✅ Configure endpoints and monitoring

## What You Need Before Starting

### 1. Azure Bot Registration
Go to [Azure Portal](https://portal.azure.com) and:
1. Search "Azure Bot Service" 
2. Click "Create"
3. Fill in bot details:
   - **Name**: `teams-claude-bot`
   - **Subscription**: Your subscription
   - **Resource Group**: Create new or use existing
   - **Pricing**: F0 (Free tier)
4. Copy these values:
   - **Microsoft App ID**
   - **Microsoft App Password** 
   - **Azure Tenant ID**

### 2. Local Setup
Your bot is already configured and running locally. The deployment will:
- Build Docker image from your current code
- Deploy to Azure Container Apps
- Set up secure Key Vault for secrets
- Configure monitoring and auto-scaling

## Deployment Options

### Option 1: Guided Deployment (Recommended)
```bash
./deploy-cloud.sh
```

### Option 2: Manual Deployment
```bash
# 1. Configure deployment
cp scripts/config.env scripts/config.local.env
# Edit scripts/config.local.env with your values

# 2. Run deployment script
./scripts/deploy-azure.sh
```

### Option 3: GitHub Actions CI/CD
1. Push code to GitHub
2. Configure GitHub secrets (see CLOUD-DEPLOYMENT-GUIDE.md)
3. Push to `main` branch triggers automatic deployment

## After Deployment

### 1. Test Your Bot
```bash
# Health check
curl https://your-app-url/health

# Bot endpoint test  
curl https://your-app-url/api/bot/messages
```

### 2. Configure Teams
1. Go to your Bot Framework registration
2. Update messaging endpoint: `https://your-app-url/api/bot/messages`
3. Test in Web Chat
4. Add to Teams

### 3. Add AI Models (Optional)
```bash
# Add API keys to Key Vault
az keyvault secret set --vault-name your-keyvault --name "anthropic-api-key" --value "your-key"
az keyvault secret set --vault-name your-keyvault --name "openai-api-key" --value "your-key"
```

## Resources Created

| Resource | Purpose | Monthly Cost |
|----------|---------|--------------|
| Container App | Hosts your bot | ~$30-50 |
| Key Vault | Stores secrets securely | ~$3 |
| Container Registry | Stores Docker images | ~$5 |
| Log Analytics | Monitoring & logging | ~$10-20 |
| **Total** |  | **~$50-80** |

## Support & Troubleshooting

### Common Issues
1. **"Not logged in to Azure"**
   ```bash
   az login
   ```

2. **"Bot credentials missing"**
   - Create Bot Framework registration first
   - Update config with App ID and Password

3. **"Container failed to start"**
   ```bash
   az containerapp logs show --name teams-bot --resource-group rg-teams-claude-bot-prod
   ```

### Get Help
- Check `CLOUD-DEPLOYMENT-GUIDE.md` for detailed troubleshooting
- View logs in Azure Portal
- Monitor health at `https://your-app-url/health`

---

## 🎯 Ready to Deploy?

Your Teams Claude Bot is ready for cloud deployment with:

- ✅ **Production-ready Docker configuration**
- ✅ **Automated Azure resource creation**  
- ✅ **Secure secret management with Key Vault**
- ✅ **Auto-scaling container hosting**
- ✅ **Comprehensive monitoring and logging**
- ✅ **CI/CD pipeline with GitHub Actions**

**Run `./deploy-cloud.sh` to get started!**