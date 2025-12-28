#!/bin/bash

# Azure Teams Bot Setup Script
# Run this to create and configure your Teams bot

echo "🚀 Setting up Teams Claude Bot..."

# Check if Azure CLI is installed
if ! command -v az &> /dev/null; then
    echo "❌ Azure CLI not found. Please install it first:"
    echo "brew install azure-cli"
    exit 1
fi

# Check if logged in to Azure
if ! az account show &> /dev/null; then
    echo "🔐 Please log in to Azure:"
    az login
fi

echo "✅ Azure CLI ready"

# Variables
RESOURCE_GROUP="teams-bot-rg"
LOCATION="eastus"
BOT_NAME="teams-claude-bot"
BOT_APP_ID="bec79520-e870-48a1-89f3-6ed0ff658fdd"

echo ""
echo "📦 Creating resource group..."
az group create \
  --name $RESOURCE_GROUP \
  --location $LOCATION \
  --output table

echo ""
echo "🤖 Creating Azure Bot Service..."
az bot create \
  --resource-group $RESOURCE_GROUP \
  --name $BOT_NAME \
  --sku F0 \
  --type MultiTenant \
  --app-id $BOT_APP_ID \
  --output table

echo ""
echo "📡 Getting bot endpoint..."
BOT_ENDPOINT=$(az bot show \
  --resource-group $RESOURCE_GROUP \
  --name $BOT_NAME \
  --query "properties.endpoint" \
  --output tsv)

echo "Bot Endpoint: $BOT_ENDPOINT"

echo ""
echo "🔧 Next Steps:"
echo "1. Go to Azure Portal → Bot Service: $BOT_NAME"
echo "2. Click 'Channels' → 'Microsoft Teams'"
echo "3. Click 'Apply' to add Teams channel"
echo "4. Upload bot-manifest.json to Teams"
echo "5. Test your bot in Teams!"

echo ""
echo "🎯 Teams Bot Configuration Complete!"
echo "Your bot is ready for Teams integration!"