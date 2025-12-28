#!/bin/bash

# Azure Cloud Deployment Script for Teams Claude Bot
# This script sets up the complete Azure infrastructure and deploys the bot

set -euo pipefail

# =============================================================================
# CONFIGURATION
# =============================================================================
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

# Load configuration (prefer local overrides if present)
if [[ -f "${SCRIPT_DIR}/config.local.env" ]]; then
  source "${SCRIPT_DIR}/config.local.env"
  echo "[config] Using scripts/config.local.env"
elif [[ -f "${SCRIPT_DIR}/config.env" ]]; then
  source "${SCRIPT_DIR}/config.env"
  echo "[config] Using scripts/config.env"
else
  echo "[config] Missing config file. Create scripts/config.local.env or scripts/config.env"
  exit 1
fi

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# =============================================================================
# HELPER FUNCTIONS
# =============================================================================
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

check_prerequisites() {
    log_info "Checking prerequisites..."
    
    # Check Azure CLI
    if ! command -v az &> /dev/null; then
        log_error "Azure CLI is not installed. Please install it first."
        exit 1
    fi
    
    # Check Docker
    if ! command -v docker &> /dev/null; then
        log_error "Docker is not installed. Please install it first."
        exit 1
    fi
    
    # Check if logged in to Azure
    if ! az account show &> /dev/null; then
        log_error "Not logged in to Azure. Please run 'az login' first."
        exit 1
    fi
    
    log_success "Prerequisites check passed"
}

# =============================================================================
# AZURE INFRASTRUCTURE SETUP
# =============================================================================
create_resource_group() {
    log_info "Creating resource group: ${RESOURCE_GROUP_NAME}"
    
    az group create \
        --name "${RESOURCE_GROUP_NAME}" \
        --location "${AZURE_LOCATION}" \
        --tags Environment="${ENVIRONMENT}" Project="TeamsClaudeBot"
    
    log_success "Resource group created"
}

create_key_vault() {
    log_info "Creating Azure Key Vault: ${KEY_VAULT_NAME}"
    
    az keyvault create \
        --name "${KEY_VAULT_NAME}" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --location "${AZURE_LOCATION}" \
        --enable-rbac-authorization true \
        --tags Environment="${ENVIRONMENT}"
    
    # Get current user for Key Vault access
    CURRENT_USER=$(az ad signed-in-user show --query id -o tsv)
    
    # Assign Key Vault Administrator role
    az role assignment create \
        --role "Key Vault Administrator" \
        --assignee "${CURRENT_USER}" \
        --scope "/subscriptions/${AZURE_SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP_NAME}/providers/Microsoft.KeyVault/vaults/${KEY_VAULT_NAME}"
    
    log_success "Key Vault created and permissions assigned"
}

setup_key_vault_secrets() {
    log_info "Setting up Key Vault secrets..."
    
    # TS_Teams_Agent Graph API credentials (Primary)
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "azure-tenant-id" --value "${AZURE_TENANT_ID}"
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "azure-client-id" --value "${AZURE_CLIENT_ID}"
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "azure-client-secret" --value "${AZURE_CLIENT_SECRET}"
    
    # Legacy Bot Framework secrets (keeping for reference)
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "teams-app-id" --value "${MICROSOFT_APP_ID}"
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "teams-app-password" --value "${MICROSOFT_APP_PASSWORD}"
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "teams-app-type" --value "MultiTenant"
    
    # Generate and store application secrets
    SESSION_SECRET=$(openssl rand -base64 32)
    JWT_SECRET=$(openssl rand -base64 32)
    ENCRYPTION_KEY=$(openssl rand -base64 32)
    
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "session-secret" --value "${SESSION_SECRET}"
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "jwt-secret" --value "${JWT_SECRET}"
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "encryption-key" --value "${ENCRYPTION_KEY}"
    
    # MCP OAuth key
    MCP_OAUTH_KEY=$(openssl rand -base64 32)
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "mcp-oauth-key" --value "${MCP_OAUTH_KEY}"
    
    log_success "Key Vault secrets configured"
}

create_container_registry() {
    log_info "Creating Azure Container Registry: ${ACR_NAME}"
    
    az acr create \
        --name "${ACR_NAME}" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --location "${AZURE_LOCATION}" \
        --sku Standard \
        --admin-enabled true \
        --tags Environment="${ENVIRONMENT}"
    
    log_success "Container Registry created"
}

create_log_analytics() {
    log_info "Creating Log Analytics Workspace: ${LOG_ANALYTICS_NAME}"
    
    az monitor log-analytics workspace create \
        --workspace-name "${LOG_ANALYTICS_NAME}" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --location "${AZURE_LOCATION}" \
        --tags Environment="${ENVIRONMENT}"
    
    # Get workspace ID and key for logging
    WORKSPACE_ID=$(az monitor log-analytics workspace show \
        --workspace-name "${LOG_ANALYTICS_NAME}" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --query customerId -o tsv)
    
    WORKSPACE_KEY=$(az monitor log-analytics workspace get-shared-keys \
        --workspace-name "${LOG_ANALYTICS_NAME}" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --query primarySharedKey -o tsv)
    
    # Store in Key Vault
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "log-analytics-workspace-id" --value "${WORKSPACE_ID}"
    az keyvault secret set --vault-name "${KEY_VAULT_NAME}" --name "log-analytics-key" --value "${WORKSPACE_KEY}"
    
    log_success "Log Analytics Workspace created"
}

# =============================================================================
# APPLICATION DEPLOYMENT
# =============================================================================
build_and_push_images() {
    log_info "Building and pushing Docker images..."
    
    # Login to ACR
    az acr login --name "${ACR_NAME}"
    
    # Build and push main application
    docker build -f "${PROJECT_DIR}/Dockerfile.cloud" -t "${ACR_NAME}.azurecr.io/teams-bot:${IMAGE_TAG}" "${PROJECT_DIR}"
    docker push "${ACR_NAME}.azurecr.io/teams-bot:${IMAGE_TAG}"
    
    log_success "Docker images built and pushed"
}

create_container_app_environment() {
    log_info "Creating Container App Environment: ${CONTAINER_ENV_NAME}"
    
    # Create the environment
    az containerapp env create \
        --name "${CONTAINER_ENV_NAME}" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --location "${AZURE_LOCATION}" \
        --logs-workspace-id "${WORKSPACE_ID}" \
        --logs-workspace-key "${WORKSPACE_KEY}" \
        --tags Environment="${ENVIRONMENT}"
    
    log_success "Container App Environment created"
}

deploy_container_apps() {
    log_info "Deploying Container Apps..."
    
    # Create the main Teams bot app
    az containerapp create \
        --name "teams-bot" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --environment "${CONTAINER_ENV_NAME}" \
        --image "${ACR_NAME}.azurecr.io/teams-bot:${IMAGE_TAG}" \
        --registry-server "${ACR_NAME}.azurecr.io" \
        --target-port 3978 \
        --ingress external \
        --min-replicas 2 \
        --max-replicas 10 \
        --cpu 1.0 \
        --memory 2Gi \
        --env-vars \
            NODE_ENV=production \
            AZURE_KEY_VAULT_NAME="${KEY_VAULT_NAME}" \
            AZURE_SUBSCRIPTION_ID="${AZURE_SUBSCRIPTION_ID}" \
            AZURE_RESOURCE_GROUP="${RESOURCE_GROUP_NAME}" \
            ENABLE_GRAPH_INTEGRATION=true \
            MOCK_RESPONSES=false \
        --system-assigned
    
    # Get the app's managed identity
    PRINCIPAL_ID=$(az containerapp show \
        --name "teams-bot" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --query identity.principalId -o tsv)
    
    # Grant Key Vault access to the container app
    az role assignment create \
        --role "Key Vault Secrets User" \
        --assignee "${PRINCIPAL_ID}" \
        --scope "/subscriptions/${AZURE_SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP_NAME}/providers/Microsoft.KeyVault/vaults/${KEY_VAULT_NAME}"
    
    log_success "Container Apps deployed"
}

# =============================================================================
# CONFIGURATION AND FINALIZATION
# =============================================================================
configure_bot_service() {
    log_info "Configuring Bot Service endpoint..."
    
    # Get the container app URL
    APP_URL=$(az containerapp show \
        --name "teams-bot" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --query properties.configuration.ingress.fqdn -o tsv)

    # Ensure PUBLIC_BASE_URL is available to the app for Graph subscriptions
    # This is required by src/routes/graph.js to build the webhook callback URL
    az containerapp update \
        --name "teams-bot" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --set-env-vars PUBLIC_BASE_URL="https://${APP_URL}"

    # Update Bot Service messaging endpoint (if Bot Channels Registration exists)
    if az bot show --name "${BOT_NAME}" --resource-group "${RESOURCE_GROUP_NAME}" --query id -o tsv >/dev/null 2>&1; then
        az bot update \
            --name "${BOT_NAME}" \
            --resource-group "${RESOURCE_GROUP_NAME}" \
            --endpoint "https://${APP_URL}/api/teams/webhook"
        log_success "Bot Service configured with endpoint: https://${APP_URL}"
    else
        log_warning "Bot Service '${BOT_NAME}' not found in RG '${RESOURCE_GROUP_NAME}'. Skipping bot endpoint configuration."
    fi
}

setup_monitoring() {
    log_info "Setting up monitoring and alerts..."
    
    # Create action group for alerts
    az monitor action-group create \
        --name "teams-bot-alerts" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --short-name "botAlerts"
    
    # Create CPU usage alert
    az monitor metrics alert create \
        --name "teams-bot-cpu-high" \
        --resource-group "${RESOURCE_GROUP_NAME}" \
        --scopes "/subscriptions/${AZURE_SUBSCRIPTION_ID}/resourceGroups/${RESOURCE_GROUP_NAME}/providers/Microsoft.App/containerApps/teams-bot" \
        --condition "avg UsageNanoCores > 800000000" \
        --description "Teams bot CPU usage is high" \
        --evaluation-frequency 5m \
        --window-size 15m \
        --severity 2 \
        --action-groups teams-bot-alerts
    
    log_success "Monitoring and alerts configured"
}

# =============================================================================
# MAIN DEPLOYMENT FLOW
# =============================================================================
main() {
    log_info "Starting Teams Claude Bot deployment to Azure..."
    
    check_prerequisites
    
    # Infrastructure setup
    create_resource_group
    create_key_vault
    setup_key_vault_secrets
    create_container_registry
    create_log_analytics
    
    # Application deployment
    build_and_push_images
    create_container_app_environment
    deploy_container_apps
    
    # Configuration
    configure_bot_service
    setup_monitoring
    
    log_success "Deployment completed successfully!"
    log_info "Bot endpoint: https://$(az containerapp show --name teams-bot --resource-group ${RESOURCE_GROUP_NAME} --query properties.configuration.ingress.fqdn -o tsv)"
    log_info "Key Vault: ${KEY_VAULT_NAME}"
    log_info "Container Registry: ${ACR_NAME}"
    log_info "Log Analytics: ${LOG_ANALYTICS_NAME}"
}

# Run main function
main "$@"
