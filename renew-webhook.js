#!/usr/bin/env node

/**
 * Renew webhook subscription for TropicAI channel
 */

require('dotenv').config();
const { TeamsGraphClient } = require('./src/services/graph-client');

async function renewWebhookSubscription() {
  try {
    console.log('🔄 Renewing webhook subscription for TropicAI channel...');

    const notificationUrl = 'https://teams-bot.whitestone-24f04c42.eastus2.azurecontainerapps.io/api/graph/notifications';
    const resource = '/teams/8633b1ff-bbab-42c6-9026-6f9dab00b606/channels/19:rzFMJzramEXBIlkekSKjFum_KazxOmh_vn8lcA1hySM1@thread.tacv2/messages';

    // First delete any existing subscriptions to avoid duplicates
    try {
      const client = await TeamsGraphClient.ensureInitialized();
      const existingSubs = await client.api('/subscriptions').get();
      for (const sub of existingSubs.value || []) {
        if (sub.notificationUrl === notificationUrl && sub.resource === resource) {
          console.log(`🗑️ Deleting existing subscription: ${sub.id}`);
          await client.api(`/subscriptions/${sub.id}`).delete();
        }
      }
    } catch (error) {
      console.log('No existing subscriptions to delete');
    }

    // Create new subscription with proper clientState
    const client = await TeamsGraphClient.ensureInitialized();
    const subscription = await client.api('/subscriptions').post({
      changeType: 'created',
      notificationUrl: notificationUrl,
      resource: resource,
      expirationDateTime: new Date(Date.now() + 3540000).toISOString(), // 59 minutes
      clientState: 'teams-claude-bot-subscription'
    });

    console.log('✅ Webhook subscription created successfully!');
    console.log(`Subscription ID: ${subscription.id}`);
    console.log(`Expires: ${subscription.expirationDateTime}`);
    console.log(`Resource: ${subscription.resource}`);
    console.log('');
    console.log('🚀 Bot is now ready to receive messages in TropicAI channel!');

  } catch (error) {
    console.error('❌ Failed to renew webhook subscription:', error.message);
    console.error(error);
  }
}

renewWebhookSubscription();