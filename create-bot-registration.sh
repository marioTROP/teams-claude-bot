#!/bin/bash

# Helper script to create Bot Framework registration

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}🤖 Bot Framework Registration Helper${NC}"
echo "======================================="
echo

# Generate a unique bot name
BOT_NAME="teams-claude-bot-$(date +%s | tail -c 6)"
RESOURCE_GROUP="rg-teams-claude-bot-prod"

echo -e "${YELLOW}Creating Bot Framework registration...${NC}"
echo "Bot Name: $BOT_NAME"
echo "Resource Group: $RESOURCE_GROUP"
echo

# Create resource group if it doesn't exist
echo "Creating resource group..."
az group create \
    --name "$RESOURCE_GROUP" \
    --location "eastus2" \
    --output none 2>/dev/null || echo "Resource group already exists"

# Create the bot registration
echo "Creating bot registration..."
APP_ID=$(az ad app create \
    --display-name "$BOT_NAME" \
    --sign-in-audience "AzureADMultipleOrgs" \
    --query appId \
    --output tsv)

echo -e "${GREEN}✅ App registration created: $APP_ID${NC}"

# Create app password
echo "Creating app password..."
APP_PASSWORD=$(az ad app credential reset \
    --id "$APP_ID" \
    --query password \
    --output tsv)

# Get tenant ID
TENANT_ID=$(az account show --query tenantId --output tsv)

# Create the bot service
echo "Creating bot service..."
az bot create \
    --resource-group "$RESOURCE_GROUP" \
    --name "$BOT_NAME" \
    --app-type "SingleTenant" \
    --appid "$APP_ID" \
    --tenant-id "$TENANT_ID" \
    --endpoint "https://placeholder.azurewebsites.net/api/bot/messages" \
    --sku "F0" \
    --output none

echo
echo -e "${GREEN}🎉 Bot Framework registration created successfully!${NC}"
echo
echo "======================================"
echo -e "${YELLOW}SAVE THESE CREDENTIALS:${NC}"
echo "======================================"
echo "MICROSOFT_APP_ID=$APP_ID"
echo "MICROSOFT_APP_PASSWORD=$APP_PASSWORD"
echo "AZURE_TENANT_ID=$TENANT_ID"
echo "BOT_NAME=$BOT_NAME"
echo "======================================"
echo
echo -e "${BLUE}Next steps:${NC}"
echo "1. Copy these values to scripts/config.local.env"
echo "2. Run: ./deploy-cloud.sh"
echo
echo -e "${YELLOW}⚠️  Keep the APP_PASSWORD safe - you cannot retrieve it again!${NC}"

# Save to a temporary file
echo "# Bot Framework Credentials - $(date)" > bot-credentials.txt
echo "MICROSOFT_APP_ID=$APP_ID" >> bot-credentials.txt
echo "MICROSOFT_APP_PASSWORD=$APP_PASSWORD" >> bot-credentials.txt
echo "AZURE_TENANT_ID=$TENANT_ID" >> bot-credentials.txt
echo "BOT_NAME=$BOT_NAME" >> bot-credentials.txt

echo
echo "Credentials also saved to: bot-credentials.txt"