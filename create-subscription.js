#!/usr/bin/env node

require('dotenv').config();
const { TeamsGraphClient } = require('./src/services/graph-client');

async function createSubscription() {
  try {
    console.log('Creating Graph API subscription for TropicAI channel...\n');

    const client = await TeamsGraphClient.ensureInitialized();

    // TropicAI channel details
    const teamId = '8633b1ff-bbab-42c6-9026-6f9dab00b606';
    const channelId = '19:rzFMJzramEXBIlkekSKjFum_KazxOmh_vn8lcA1hySM1@thread.tacv2';

    // Use the dev environment URL since it's working
    const notificationUrl = 'https://tropicalchatbot-dev-emddhcdrcvg5dpfd.eastus-01.azurewebsites.net/api/graph/notifications';

    const subscription = {
      changeType: 'created,updated',
      notificationUrl: notificationUrl,
      resource: `/teams/${teamId}/channels/${channelId}/messages`,
      expirationDateTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(), // 1 hour from now
      clientState: 'teams-claude-bot-subscription'
    };

    console.log('Subscription details:');
    console.log('- Team ID:', teamId);
    console.log('- Channel ID:', channelId);
    console.log('- Notification URL:', notificationUrl);
    console.log('- Expiration:', subscription.expirationDateTime);
    console.log('\nCreating subscription...');

    const result = await client.api('/subscriptions').post(subscription);

    console.log('\n✅ Subscription created successfully!');
    console.log('Subscription ID:', result.id);
    console.log('\nThe bot is now monitoring the TropicAI channel!');
    console.log('Any messages posted to the channel will trigger the bot.');

  } catch (error) {
    console.error('❌ Failed to create subscription:', error.message);
    if (error.body) {
      console.error('Error details:', JSON.stringify(error.body, null, 2));
    }
  }
}

createSubscription();