# Teams Claude Bot - Complete Configuration Summary

## 🏗️ Architecture Overview

Your Teams Claude Bot now uses:
- **Azure Key Vault** for all secret management
- **Cloud-hosted MCP servers** for scalable tool access
- **5 specialized agents** with 100k token capacity each
- **Container-based deployment** with monitoring and logging

## 🔐 Azure Key Vault Configuration

### Key Vault Secrets Structure
```bash
# Teams Bot Framework
teams-app-id                    # MICROSOFT_APP_ID
teams-app-password              # MICROSOFT_APP_PASSWORD  
teams-app-type                  # MICROSOFT_APP_TYPE
teams-webhook-url              # TEAMS_WEBHOOK_URL
teams-webhook-secret           # TEAMS_OUTGOING_WEBHOOK_SECRET

# Azure AD Authentication
azure-tenant-id                # AZURE_TENANT_ID
azure-client-id                # AZURE_CLIENT_ID
azure-client-secret            # AZURE_CLIENT_SECRET

# Application Security
session-secret                 # SESSION_SECRET
jwt-secret                     # JWT_SECRET
encryption-key                 # ENCRYPTION_KEY

# MCP Integration
mcp-oauth-key                  # MCP_OAUTH_KEY
mcp-github-token              # MCP_GITHUB_TOKEN
mcp-sharepoint-key            # MCP_SHAREPOINT_KEY

# External APIs (optional)
openai-api-key                # OPENAI_API_KEY
anthropic-api-key             # ANTHROPIC_API_KEY
azure-openai-key              # AZURE_OPENAI_KEY

# Monitoring
log-analytics-workspace-id     # AZURE_LOG_ANALYTICS_WORKSPACE_ID
log-analytics-key             # AZURE_LOG_ANALYTICS_SHARED_KEY
```

### Key Vault Access Configuration
- **Name**: `your-teams-bot-keyvault`
- **Authentication**: Azure Default Credential (Managed Identity in production)
- **RBAC**: Key Vault Secrets User role for container apps
- **Caching**: 5-minute in-memory cache for performance

## 🤖 Agent System Configuration

### Agent Types & Specializations

| Agent | Max Tokens | Temperature | Specialization |
|-------|------------|-------------|----------------|
| **Conversational** | 100,000 | 0.7 | Main Teams chat interface |
| **Document Processor** | 100,000 | 0.3 | File analysis & data extraction |
| **Summarizer** | 100,000 | 0.2 | Content synthesis & key points |
| **Task-Oriented** | 100,000 | 0.4 | Workflow execution & project mgmt |
| **Researcher** | 100,000 | 0.5 | Information gathering & analysis |

### Agent Routing Logic

**Trigger Keywords:**
- `"analyze document"` → Document Processor
- `"summarize"` → Summarizer  
- `"create task"` → Task-Oriented
- `"research"` → Researcher
- Default → Conversational

**Context-Based Routing:**
- File attachments → Document Processor
- Meeting transcripts → Summarizer
- Task requests → Task-Oriented Agent
- Questions → Researcher

## 🌐 Cloud-Hosted MCP Servers

### MCP Server Architecture
```
┌─────────────────┐    ┌──────────────────┐
│   Teams Bot     │────│   MCP Gateway    │
│   (Port 3978)   │    │   (Port 8811)    │
└─────────────────┘    └──────────────────┘
                               │
         ┌─────────────────────┼─────────────────────┐
         │                     │                     │
   ┌──────────┐       ┌─────────────┐      ┌─────────────┐
   │SharePoint│       │  Outlook    │      │   Teams     │
   │(Port 8812│       │(Port 8813)  │      │(Port 8814)  │
   └──────────┘       └─────────────┘      └─────────────┘
         │                     │                     │
   ┌──────────┐       ┌─────────────┐      ┌─────────────┐
   │ GitHub   │       │ Redis Cache │      │ Monitoring  │
   │(Port 8815│       │(Port 6379)  │      │(Port 9090)  │
   └──────────┘       └─────────────┘      └─────────────┘
```

### MCP Server Configurations

**MCP Gateway (Port 8811)**
- Authentication: Azure AD OAuth
- Transport: Server-Sent Events (SSE)
- Caching: Redis backend
- Logging: Centralized with Fluent Bit

**SharePoint Server (Port 8812)**
- Scopes: `Sites.Read.All`, `Files.Read.All`
- Max file size: 50MB
- Caching: Local file cache + Redis

**Outlook Server (Port 8813)**
- Scopes: `Mail.Read`, `Calendars.Read`
- Max emails per query: 100
- Pagination: Enabled

**Teams Server (Port 8814)**
- Scopes: `Team.ReadBasic.All`, `Channel.ReadBasic.All`
- Max messages per query: 50
- Real-time: Disabled (polling mode)

**GitHub Server (Port 8815)**
- Authentication: GitHub token or App
- Max file size: 1MB
- Rate limit: 5000 requests/hour

## 🐳 Docker Deployment Configuration

### Production Containers
```yaml
services:
  teams-bot:          # Main application (2 replicas)
  mcp-gateway:        # Central MCP router
  mcp-sharepoint:     # SharePoint integration
  mcp-outlook:        # Email integration  
  mcp-teams:          # Teams integration
  mcp-github:         # GitHub integration
  redis-cache:        # Caching layer
  fluent-bit:         # Log aggregation
  health-monitor:     # Prometheus monitoring
```

### Environment Variables
```bash
# Core Configuration
NODE_ENV=production
AZURE_KEY_VAULT_NAME=your-teams-bot-keyvault
AZURE_SUBSCRIPTION_ID=your-subscription-id
AZURE_RESOURCE_GROUP=your-resource-group

# MCP Endpoints
MCPGATEWAY_ENDPOINT=http://mcp-gateway:8811/sse
MCP_SHAREPOINT_ENDPOINT=http://mcp-sharepoint:8812/sse
MCP_OUTLOOK_ENDPOINT=http://mcp-outlook:8813/sse
MCP_TEAMS_ENDPOINT=http://mcp-teams:8814/sse
MCP_GITHUB_ENDPOINT=http://mcp-github:8815/sse

# Agent Settings
AGENT_MODE=conversational
RESPONSE_STYLE=professional
MAX_RESPONSE_LENGTH=4000
ENABLE_DOCUMENT_PROCESSING=true
ENABLE_GRAPH_INTEGRATION=true
```

## 🚀 Deployment Process

### Prerequisites
- Azure CLI installed and logged in
- Docker installed
- Bot registered in Azure Portal
- Teams app manifest created

### Deployment Steps
```bash
# 1. Configure deployment settings
cp scripts/config.env scripts/config.local.env
# Edit scripts/config.local.env with your values

# 2. Run deployment script
./scripts/deploy-azure.sh

# 3. Verify deployment
az containerapp show --name teams-bot --resource-group rg-teams-claude-bot-prod
```

### Azure Resources Created
- **Resource Group**: `rg-teams-claude-bot-prod`
- **Key Vault**: `kv-teams-bot-xxxxxx` (unique suffix)
- **Container Registry**: `acrteamsbot-xxxxxx` (unique suffix)
- **Container Apps Environment**: `env-teams-bot-prod`
- **Log Analytics Workspace**: `law-teams-bot-prod`
- **Container App**: `teams-bot` (main application)

## 📊 Monitoring & Logging

### Health Checks
- **Endpoint**: `GET /health`
- **Interval**: 30 seconds
- **Timeout**: 3 seconds
- **Retries**: 3 attempts

### Metrics & Alerts
- **CPU Usage**: Alert when > 80%
- **Memory Usage**: Alert when > 90%
- **Response Time**: Alert when > 5 seconds
- **Error Rate**: Alert when > 5%

### Logging
- **Format**: Structured JSON
- **Levels**: DEBUG (dev) / INFO (prod)
- **Aggregation**: Azure Log Analytics
- **Retention**: 30 days

## 🔒 Security Configuration

### Authentication Flow
1. Teams → Bot Service (App ID/Password verification)
2. Bot → Key Vault (Managed Identity)
3. Bot → MCP Gateway (OAuth tokens from Key Vault)
4. MCP Servers → Microsoft Graph (App permissions)

### Security Features
- **CORS**: Restricted to `teams.microsoft.com`
- **Helmet**: Security headers enabled
- **HTTPS**: Enforced in production
- **Secrets**: Never logged or cached long-term
- **RBAC**: Least-privilege access to Azure resources

## 🔧 Configuration Files Reference

### Key Configuration Files
- `config/agents.js` - Agent definitions and routing
- `config/system-prompts.js` - System prompts for each agent
- `config/keyvault.js` - Key Vault integration
- `.env` - Environment variables (dev only)
- `docker-compose.cloud.yml` - Production deployment
- `scripts/deploy-azure.sh` - Deployment automation

### File Structure
```
/
├── config/
│   ├── agents.js              # Agent configurations
│   ├── system-prompts.js      # System prompts
│   ├── keyvault.js           # Key Vault manager
│   └── default.js            # Default settings
├── scripts/
│   ├── deploy-azure.sh       # Deployment script
│   └── config.env           # Deployment config
├── docker-compose.cloud.yml  # Production compose
├── Dockerfile.cloud         # Production dockerfile
└── .env                     # Development environment
```

## 📚 Next Steps Checklist

### Initial Setup
- [ ] Create Azure Bot Service registration
- [ ] Configure Teams app manifest and install
- [ ] Set up Azure Key Vault with secrets
- [ ] Configure Azure Container Registry
- [ ] Deploy using deployment script

### Testing & Validation
- [ ] Test each agent type with trigger keywords
- [ ] Verify Key Vault secret loading
- [ ] Test MCP server connections
- [ ] Validate monitoring and alerts
- [ ] Load test with multiple concurrent users

### Customization
- [ ] Adjust system prompts for your organization
- [ ] Configure additional MCP servers if needed
- [ ] Set up custom domain and SSL certificate
- [ ] Add organization-specific trigger keywords
- [ ] Configure backup and disaster recovery