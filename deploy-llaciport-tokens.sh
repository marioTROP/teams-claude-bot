#!/bin/bash

# Deploy llaciport tokens to Azure Container App

echo "🚀 Deploying llaciport@tropical.com tokens to Azure"
echo "============================================"

# Check if tokens exist
if [ ! -f "userbot-data/llaciport-tokens.json" ]; then
    echo "❌ No tokens found. Run setup-llaciport-auth.js first."
    exit 1
fi

echo ""
echo "🔍 Found token file"
echo "User: llaciport@tropical.com"
echo ""

# Step 1: Upload tokens to Key Vault
echo "🔐 Step 1: Uploading tokens to Azure Key Vault"
echo "----------------------------------------------"

az keyvault secret set \
  --vault-name kv-teams-bot-63346 \
  --name llaciport-tokens \
  --file userbot-data/llaciport-tokens.json \
  --output none

if [ $? -eq 0 ]; then
    echo "✅ Tokens uploaded to Key Vault"
else
    echo "❌ Failed to upload tokens"
    exit 1
fi

# Step 2: Update container app environment variables
echo ""
echo "📦 Step 2: Updating container app configuration"
echo "------------------------------------------------"

# Get the token data
TOKEN_DATA=$(cat userbot-data/llaciport-tokens.json | base64 | tr -d '\n')

# Update the container app with token mount
az containerapp update \
  --name teams-userbot \
  --resource-group rg-teams-claude-bot-prod \
  --set-env-vars \
    TOKEN_DATA="$TOKEN_DATA" \
    USER_EMAIL="llaciport@tropical.com" \
  --output none

if [ $? -eq 0 ]; then
    echo "✅ Container app environment updated"
else
    echo "❌ Failed to update container app"
    exit 1
fi

# Step 3: Restart the container
echo ""
echo "🔄 Step 3: Restarting container to load new tokens"
echo "--------------------------------------------------"

az containerapp revision restart \
  --name teams-userbot \
  --resource-group rg-teams-claude-bot-prod \
  --revision latest

if [ $? -eq 0 ]; then
    echo "✅ Container restarted successfully"
else
    echo "❌ Failed to restart container"
    exit 1
fi

# Step 4: Check health
echo ""
echo "🎯 Step 4: Checking container health"
echo "------------------------------------"
echo "Waiting for container to be ready..."
sleep 10

# Check the health endpoint
HEALTH_URL="https://teams-userbot.whitestone-24f04c42.eastus2.azurecontainerapps.io/health"
HEALTH_RESPONSE=$(curl -s $HEALTH_URL)

echo ""
echo "Health check response:"
echo "$HEALTH_RESPONSE" | jq .

if echo "$HEALTH_RESPONSE" | grep -q "llaciport"; then
    echo ""
    echo "✅ SUCCESS! Bot is now running as llaciport@tropical.com"
    echo ""
    echo "📢 The bot will now:"
    echo "  • Poll for new messages every 30 seconds"
    echo "  • Respond to DMs automatically"
    echo "  • Respond to messages mentioning 'bot' or 'claude'"
    echo "  • Process maritime queries"
    echo "  • Act as llaciport@tropical.com"
    echo ""
    echo "🔍 Monitor logs with:"
    echo "  az containerapp logs show --name teams-userbot --resource-group rg-teams-claude-bot-prod --follow"
else
    echo ""
    echo "⚠️  Bot is running but user not authenticated yet"
    echo "Run setup-llaciport-auth.js to authenticate first"
fi