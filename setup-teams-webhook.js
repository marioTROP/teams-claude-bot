#!/usr/bin/env node

require('dotenv').config();
const axios = require('axios');
const { graphClient } = require('./src/services/graph-client');

async function getAccessToken() {
  const tokenEndpoint = `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`;

  const params = new URLSearchParams({
    client_id: process.env.AZURE_CLIENT_ID,
    client_secret: process.env.AZURE_CLIENT_SECRET,
    scope: 'https://graph.microsoft.com/.default',
    grant_type: 'client_credentials'
  });

  try {
    const response = await axios.post(tokenEndpoint, params);
    return response.data.access_token;
  } catch (error) {
    console.error('Error getting token:', error.response?.data || error.message);
    throw error;
  }
}

async function setupWebhookSubscription() {
  console.log('🔧 Setting up Teams Webhook Subscription\n');
  console.log('=' .repeat(50));

  // Get your bot's public URL - you'll need to update this
  const PUBLIC_URL = process.env.PUBLIC_BASE_URL || 'https://YOUR-NGROK-URL.ngrok.io';

  if (PUBLIC_URL.includes('YOUR-NGROK-URL')) {
    console.log('❌ ERROR: You need to set your public URL first!');
    console.log('\n1. Install ngrok: brew install ngrok (or download from https://ngrok.com)');
    console.log('2. Start your bot: npm start');
    console.log('3. In another terminal: ngrok http 3978');
    console.log('4. Copy the HTTPS URL from ngrok');
    console.log('5. Update PUBLIC_BASE_URL in .env with that URL');
    console.log('6. Re-run this script\n');
    return;
  }

  const notificationUrl = `${PUBLIC_URL}/api/graph/notifications`;

  // The Teams channel to monitor
  const TEAM_ID = 'YOUR-TEAM-ID'; // You need to get this
  const CHANNEL_ID = '19:rzFMJzramEXBIlkekSKjFum_KazxOmh_vn8lcA1hySM1@thread.tacv2'; // TropicAI channel

  try {
    const token = await getAccessToken();

    // Create subscription for channel messages
    const subscription = {
      changeType: 'created,updated',
      notificationUrl: notificationUrl,
      resource: `/teams/${TEAM_ID}/channels/${CHANNEL_ID}/messages`,
      expirationDateTime: new Date(Date.now() + 3600 * 1000).toISOString(), // 1 hour from now
      clientState: 'SecretClientState'
    };

    console.log('📝 Creating subscription:');
    console.log(`   Webhook URL: ${notificationUrl}`);
    console.log(`   Channel: ${CHANNEL_ID}`);
    console.log(`   Change Types: created, updated`);

    const response = await axios.post(
      'https://graph.microsoft.com/v1.0/subscriptions',
      subscription,
      {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log('\n✅ Subscription created successfully!');
    console.log(`   ID: ${response.data.id}`);
    console.log(`   Expires: ${response.data.expirationDateTime}`);
    console.log('\n🎉 Your bot is now listening to Teams messages!');

    return response.data;

  } catch (error) {
    console.error('❌ Error creating subscription:', error.response?.data || error.message);

    if (error.response?.status === 400) {
      console.log('\n💡 Troubleshooting tips:');
      console.log('• Make sure your bot is running and accessible');
      console.log('• Verify the webhook URL is reachable from the internet');
      console.log('• Check that Graph API permissions are granted');
    }
  }
}

async function listTeamsAndChannels() {
  console.log('\n📋 Getting your Teams and Channels...\n');

  try {
    const token = await getAccessToken();

    // Get all teams the app has access to
    const teamsResponse = await axios.get(
      'https://graph.microsoft.com/v1.0/me/joinedTeams',
      {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      }
    );

    console.log('Your Teams:');
    for (const team of teamsResponse.data.value) {
      console.log(`\n  Team: ${team.displayName}`);
      console.log(`  ID: ${team.id}`);

      // Get channels for each team
      try {
        const channelsResponse = await axios.get(
          `https://graph.microsoft.com/v1.0/teams/${team.id}/channels`,
          {
            headers: {
              'Authorization': `Bearer ${token}`
            }
          }
        );

        console.log('  Channels:');
        for (const channel of channelsResponse.data.value) {
          console.log(`    - ${channel.displayName} (${channel.id})`);
        }
      } catch (err) {
        console.log('    (Unable to list channels - need permissions)');
      }
    }
  } catch (error) {
    // If /me endpoint doesn't work, try listing all teams (requires different permissions)
    console.log('Note: To list teams, the app needs Teams.ReadBasic.All permission');
    console.log('You may need to manually provide the Team ID and Channel ID');
  }
}

async function main() {
  // First, try to list teams to help user find IDs
  await listTeamsAndChannels();

  // Then set up subscription
  await setupWebhookSubscription();
}

main().catch(console.error);