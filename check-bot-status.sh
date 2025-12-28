#!/bin/bash

echo "🤖 Teams Claude Bot Status Check"
echo "================================="
echo ""

# Container App Status
echo "📦 Container App Status:"
FQDN=$(az containerapp show --name teams-bot --resource-group rg-teams-claude-bot-prod --query "properties.configuration.ingress.fqdn" -o tsv)
echo "   URL: https://$FQDN"

# Test health
HEALTH=$(curl -s https://$FQDN/health 2>/dev/null)
if [ ! -z "$HEALTH" ]; then
    echo "   Health: ✅ Running"
else
    echo "   Health: ❌ Not responding"
fi

# Test Graph webhook
VALIDATION=$(curl -s "https://$FQDN/api/graph/notifications?validationToken=test123" 2>/dev/null)
if [ "$VALIDATION" = "test123" ]; then
    echo "   Graph Webhook: ✅ Working"
else
    echo "   Graph Webhook: ❌ Not working"
fi

echo ""

# Check active subscriptions
echo "📝 Active Webhook Subscriptions:"
cat << 'EOF' | node
const axios = require('axios');
require('dotenv').config();

async function checkSubscriptions() {
  const tokenEndpoint = `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`;
  const params = new URLSearchParams({
    client_id: process.env.AZURE_CLIENT_ID,
    client_secret: process.env.AZURE_CLIENT_SECRET,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials'
  });

  try {
    const tokenResponse = await axios.post(tokenEndpoint, params);
    const token = tokenResponse.data.access_token;

    const response = await axios.get(
      'https://graph.microsoft.com/v1.0/subscriptions',
      {
        headers: { 'Authorization': `Bearer ${token}` }
      }
    );

    if (response.data.value.length === 0) {
      console.log('   ❌ No active subscriptions');
    } else {
      for (const sub of response.data.value) {
        const expiresIn = Math.round((new Date(sub.expirationDateTime) - new Date()) / 60000);
        console.log(`   ✅ ID: ${sub.id}`);
        console.log(`      Resource: ${sub.resource}`);
        console.log(`      Expires in: ${expiresIn} minutes`);
      }
    }
  } catch (error) {
    console.log('   ❌ Error checking subscriptions:', error.message);
  }
}

checkSubscriptions();
EOF

echo ""
echo "📊 Recent Activity (last 5 logs):"
az containerapp logs show --name teams-bot --resource-group rg-teams-claude-bot-prod --tail 5 --query "[].[TimeStamp, Log]" -o tsv | tail -5

echo ""
echo "🧪 To Test Your Bot:"
echo "1. Open Microsoft Teams"
echo "2. Go to: SURINAME TRAINING > General channel"
echo "3. Send: 'Where is vessel Tropic Unity?'"
echo "4. Monitor logs: az containerapp logs show --name teams-bot --resource-group rg-teams-claude-bot-prod --follow"