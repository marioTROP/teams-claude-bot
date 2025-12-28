#!/usr/bin/env node

require('dotenv').config();
const { TeamsGraphClient } = require('./src/services/graph-client');

async function createLiveSubscription() {
  try {
    console.log('🚀 Creating LIVE Graph API subscription for TropicAI...\n');

    const client = await TeamsGraphClient.ensureInitialized();

    // TropicAI channel details
    const teamId = '8633b1ff-bbab-42c6-9026-6f9dab00b606';
    const channelId = '19:rzFMJzramEXBIlkekSKjFum_KazxOmh_vn8lcA1hySM1@thread.tacv2';

    // Use the new Azure deployment URL
    const notificationUrl = 'https://teams-claude-bot-82645.azurewebsites.net/api/graph/notifications';

    const subscription = {
      changeType: 'created,updated',
      notificationUrl: notificationUrl,
      resource: `/teams/${teamId}/channels/${channelId}/messages`,
      expirationDateTime: new Date(Date.now() + 4200 * 60 * 1000).toISOString(), // 70 hours from now
      clientState: 'teams-claude-bot-subscription'
    };

    console.log('🎯 LIVE DEPLOYMENT DETAILS:');
    console.log('- Team ID:', teamId);
    console.log('- Channel ID:', channelId);
    console.log('- Notification URL:', notificationUrl);
    console.log('- Expiration:', subscription.expirationDateTime);
    console.log('\n🔔 Creating subscription...');

    const result = await client.api('/subscriptions').post(subscription);

    console.log('\n✅ LIVE SUBSCRIPTION CREATED!');
    console.log('🆔 Subscription ID:', result.id);
    console.log('\n🎉 THE BOT IS NOW LIVE ON TROPICAI!');
    console.log('===================================');
    console.log('\n📋 What happens next:');
    console.log('1. Any message posted to TropicAI channel will trigger the bot');
    console.log('2. Bot will analyze the message and route to appropriate agent');
    console.log('3. Bot will respond in the channel with AI-generated content');
    console.log('\n🔧 Bot Features:');
    console.log('- ✅ Conversational AI for general questions');
    console.log('- ✅ Document analysis and summarization');
    console.log('- ✅ Task-oriented assistance');
    console.log('- ✅ Research and information gathering');
    console.log('- ✅ Intelligent agent routing based on content');
    console.log('\n🚨 Subscription expires:', subscription.expirationDateTime);
    console.log('   (You\'ll need to renew in ~70 hours)');

  } catch (error) {
    console.error('❌ Failed to create subscription:', error.message);
    if (error.body) {
      console.error('Error details:', JSON.stringify(error.body, null, 2));
    }
    console.log('\n🔧 Troubleshooting:');
    console.log('1. Check that the Azure app is deployed and responding');
    console.log('2. Verify webhook endpoint: https://teams-claude-bot-82645.azurewebsites.net/api/graph/notifications');
    console.log('3. Ensure endpoint returns 200 OK for validation requests');
  }
}

createLiveSubscription();