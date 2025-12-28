# Teams Claude Bot Configuration Guide

This guide covers the complete setup process for your Microsoft Teams Claude Bot with multiple specialized agents.

## 🏗️ Architecture Overview

The system consists of five specialized AI agents:

1. **Conversational Agent** - Main Teams chat interface
2. **Document Processor** - File analysis and data extraction  
3. **Summarizer** - Content synthesis and key points extraction
4. **Task-Oriented Agent** - Workflow execution and project management
5. **Researcher** - Information gathering and analysis

Each agent has 100k token capacity and specialized system prompts for optimal performance.

## 📋 Prerequisites

- Azure subscription with Bot Service access
- Microsoft Teams workspace with admin permissions
- Node.js 18+ and Docker installed
- ngrok or similar tunneling service (for development)

## 🔧 Configuration Steps

### 1. Azure Bot Service Setup

1. **Create Bot Channels Registration** in Azure Portal
2. **Get credentials:**
   - Application ID (`MICROSOFT_APP_ID`)
   - Application Password (`MICROSOFT_APP_PASSWORD`) 
   - Tenant ID (`AZURE_TENANT_ID`)

3. **Configure messaging endpoint:**
   - Development: `https://yourngrok.ngrok.io/api/teams/webhook`
   - Production: `https://yourdomain.com/api/teams/webhook`

### 2. Teams App Registration

1. **Create Teams app manifest** with bot configuration
2. **Add required permissions:**
   - Send and receive messages
   - Access team/channel information
   - Read SharePoint files (if enabled)
   - Access Outlook data (if enabled)

3. **Install app in your Teams workspace**

### 3. Environment Configuration

Update `.env` file with your actual credentials:

```bash
# Required - Get from Azure Portal
MICROSOFT_APP_ID=your_actual_app_id
MICROSOFT_APP_PASSWORD=your_actual_password
AZURE_TENANT_ID=your_actual_tenant_id

# Optional - Teams webhooks
TEAMS_WEBHOOK_URL=your_incoming_webhook_url
TEAMS_OUTGOING_WEBHOOK_SECRET=your_webhook_secret

# Generate a secure session secret
SESSION_SECRET=your_secure_random_string
```

## 🤖 Agent System Prompts Overview

### Conversational Agent
- **Purpose**: Main Teams chat interface
- **Personality**: Professional, friendly, concise
- **Capabilities**: General Q&A, task assistance, team coordination
- **Max Tokens**: 100,000
- **Temperature**: 0.7

### Document Processor  
- **Purpose**: File analysis and data extraction
- **Personality**: Analytical, thorough, structured
- **Capabilities**: Document parsing, data extraction, content analysis
- **Max Tokens**: 100,000
- **Temperature**: 0.3

### Summarizer
- **Purpose**: Content synthesis and key points
- **Personality**: Concise, action-oriented, executive-focused
- **Capabilities**: Meeting notes, executive summaries, action items
- **Max Tokens**: 100,000
- **Temperature**: 0.2

### Task-Oriented Agent
- **Purpose**: Workflow execution and project management
- **Personality**: Direct, organized, progress-focused
- **Capabilities**: Project planning, task tracking, status reporting
- **Max Tokens**: 100,000
- **Temperature**: 0.4

### Researcher
- **Purpose**: Information gathering and analysis
- **Personality**: Thorough, evidence-based, balanced
- **Capabilities**: Research synthesis, fact-checking, data analysis
- **Max Tokens**: 100,000
- **Temperature**: 0.5

## 🔀 Agent Routing Logic

The system automatically routes messages to appropriate agents based on:

### Trigger Keywords
- **Document Processing**: "analyze document", "extract from", "process file"
- **Summarization**: "summarize", "key points", "tldr", "brief overview" 
- **Task Management**: "create task", "track progress", "workflow", "status"
- **Research**: "research", "investigate", "find information", "analyze data"

### Context-Based Routing
- File attachments → Document Processor
- Meeting transcripts → Summarizer
- Task requests → Task-Oriented Agent
- Questions → Researcher
- Default → Conversational Agent

## 🚀 Deployment Options

### Development (Local)
```bash
npm run dev
# Bot runs on http://localhost:3978
# Use ngrok to expose to Teams
```

### Production (Docker)
```bash
docker-compose -f docker-compose-agents.yml up -d
# Uses the Teams Bot Agent configuration from the compose file
```

### Production (Docker with MCP Gateway)
The compose file includes MCP Gateway for secure tool access to:
- SharePoint document libraries
- Outlook email integration  
- Teams conversations and files
- GitHub repositories
- Local filesystem

## 🔒 Security Configuration

### Environment Variables
- All sensitive data in `.env` file (never commit to git)
- Session secrets and API keys properly secured
- CORS configured for Teams origins only

### Webhook Verification
- HMAC signature verification for outgoing webhooks
- Timing-safe comparison to prevent attacks
- Optional secret configuration

### MCP Gateway Security
- OAuth authentication with Azure AD
- Tenant-specific access controls
- Audit logging for all tool usage

## 🔗 Available Endpoints

- `POST /api/teams/webhook` - Teams bot messages
- `POST /api/teams/notify` - Send messages to Teams
- `GET /health` - Health check
- `GET /api/graph/*` - Microsoft Graph integration

## 📊 Monitoring and Logging

- Structured logging with configurable levels
- Health check endpoints for monitoring
- Performance metrics for each agent
- Error tracking and alerting

## 🛠️ Customization

### Adding New Agents
1. Add configuration to `config/agents.js`
2. Create system prompt in `config/system-prompts.js`  
3. Update routing logic in agent router
4. Add trigger keywords and context rules

### Modifying System Prompts
Edit `config/system-prompts.js` to adjust:
- Agent personality and tone
- Capabilities and limitations  
- Output format preferences
- Integration guidelines

### Environment-Specific Settings
Use environment variables for:
- Model endpoints and parameters
- Feature flags and capabilities
- Integration credentials
- Performance tuning

## 📚 Next Steps

1. **Test each agent** by sending messages with different trigger keywords
2. **Configure MCP tools** for SharePoint/Outlook integration
3. **Set up monitoring** and logging for production use
4. **Train your team** on how to interact with different agents
5. **Customize prompts** based on your organization's needs