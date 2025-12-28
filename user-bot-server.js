#!/usr/bin/env node

/**
 * User Bot Server - Runs in container with user-delegated permissions
 * Acts as a signed-in user (Mario) rather than as an app
 */

require('dotenv').config();
const express = require('express');
const fs = require('fs');
const axios = require('axios');
const { AgentOrchestrator } = require('./src/services/agent-orchestrator');
const { BotFrameworkClient } = require('./src/services/bot-framework-client');

const app = express();
app.use(express.json());

const TOKEN_PATH = process.env.TOKEN_PATH || '/app/data/user-tokens.json';
const orchestrator = new AgentOrchestrator();
const botFrameworkClient = new BotFrameworkClient();

// Application Token Manager
class AppTokenManager {
  constructor() {
    this.accessToken = null;
    this.tokenExpiry = null;
  }

  async getAccessToken() {
    // Check if token is expired or doesn't exist
    if (!this.accessToken || (this.tokenExpiry && new Date() >= this.tokenExpiry)) {
      console.log('[AppBot] Getting new application access token...');
      await this.refreshToken();
    }

    return this.accessToken;
  }

  async refreshToken() {
    try {
      const response = await axios.post(
        `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
        new URLSearchParams({
          client_id: process.env.AZURE_CLIENT_ID,
          client_secret: process.env.AZURE_CLIENT_SECRET,
          grant_type: 'client_credentials',
          scope: 'https://graph.microsoft.com/.default'
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          }
        }
      );

      this.accessToken = response.data.access_token;
      // Set expiry to 5 minutes before actual expiry for safety
      this.tokenExpiry = new Date(Date.now() + (response.data.expires_in - 300) * 1000);

      console.log('[AppBot] Application token refreshed successfully');
    } catch (error) {
      console.error('[AppBot] Token refresh failed:', error.response?.data || error.message);
      throw error;
    }
  }
}

const tokenManager = new AppTokenManager();

// Message polling - check for new messages every 30 seconds
class MessagePoller {
  constructor() {
    this.lastPollTime = new Date().toISOString();
    this.processedMessages = new Set();
  }

  async pollMessages() {
    try {
      const token = await tokenManager.getAccessToken();

      // Get chats for target user using application permissions
      console.log('[UserBot] Checking chats for target user(s)...');

      const targetUserIds = process.env.TARGET_USER_IDS?.split(',') || [];
      if (targetUserIds.length === 0) {
        console.log('[UserBot] No target users configured - skipping polling');
        return;
      }

      // Get all one-on-one chats for each target user
      const allChats = [];
      for (const userId of targetUserIds) {
        try {
          const chatsResponse = await axios.get(
            `https://graph.microsoft.com/v1.0/users/${userId}/chats?$filter=chatType eq 'oneOnOne'&$top=50`,
            {
              headers: { 'Authorization': `Bearer ${token}` }
            }
          );
          allChats.push(...(chatsResponse.data.value || []));
        } catch (error) {
          console.log(`[UserBot] Error getting chats for user ${userId}:`, error.response?.status);
        }
      }

      const chats = allChats;

      console.log(`[UserBot] Found ${chats.length} one-on-one chats`);

      // For each one-on-one chat, get recent messages
      for (const chat of chats) {
        try {
          const messagesResponse = await axios.get(
            `https://graph.microsoft.com/v1.0/chats/${chat.id}/messages?$top=5&$orderby=createdDateTime desc`,
            {
              headers: { 'Authorization': `Bearer ${token}` }
            }
          );

          const messages = messagesResponse.data.value || [];

          for (const message of messages) {
            // Skip if already processed or from bots
            if (this.processedMessages.has(message.id)) continue;
            if (message.from?.application) continue; // Skip bot messages

            // Check if message is recent (within last polling interval)
            const messageTime = new Date(message.createdDateTime);
            const lastPollTime = new Date(this.lastPollTime);
            if (messageTime <= lastPollTime) continue;

            // Check if message is TO llaciport (in llaciport's inbox)
            const llaciportUserId = process.env.TARGET_USER_IDS?.split(',')[0]?.trim();
            if (!llaciportUserId) continue;

            // In a one-on-one chat, check if llaciport is a member
            const membersResponse = await axios.get(
              `https://graph.microsoft.com/v1.0/chats/${chat.id}/members`,
              {
                headers: { 'Authorization': `Bearer ${token}` }
              }
            );

            const members = membersResponse.data.value || [];
            const isLlaciportChat = members.some(member => member.userId === llaciportUserId);

            if (!isLlaciportChat) continue;

            this.processedMessages.add(message.id);
            await this.processMessage(message, chat.id);
          }
        } catch (error) {
          console.error(`[UserBot] Error getting messages for chat ${chat.id}:`, error.response?.data?.error?.message || error.message);
        }
      }

      this.lastPollTime = new Date().toISOString();

      // Clean up old processed messages (keep last 1000)
      if (this.processedMessages.size > 1000) {
        const toKeep = Array.from(this.processedMessages).slice(-1000);
        this.processedMessages = new Set(toKeep);
      }
    } catch (error) {
      console.error('[UserBot] Polling error:', error.response?.data || error.message);
      console.error('[UserBot] Error details:', {
        status: error.response?.status,
        statusText: error.response?.statusText,
        url: error.config?.url
      });
    }
  }

  shouldProcessMessage(message) {
    // In DM mode, process all messages that aren't from bots
    // (bot messages are already filtered out in pollMessages)
    return true;
  }

  async processMessage(message, chatId) {
    console.log(`[UserBot] Processing DM from ${message.from?.user?.displayName}: ${message.body?.content?.substring(0, 50)}...`);

    const context = {
      userId: message.from?.user?.id,
      userName: message.from?.user?.displayName,
      conversationId: chatId,
      messageText: message.body?.content || ''
    };

    try {
      // Process through AgentOrchestrator
      const result = await orchestrator.processMessage(
        { text: context.messageText },
        context
      );

      if (result.success && result.response) {
        // Send response back to the DM using Bot Framework
        await this.sendResponse(chatId, result.response, context.userId);
      }
    } catch (error) {
      console.error('[UserBot] Error processing message:', error.message);
    }
  }

  async sendResponse(chatId, response, userId) {
    const messageContent = typeof response === 'string' ? response : response.content || 'I processed your request.';

    try {
      console.log(`[UserBot] Response content: "${messageContent}"`);

      // Use Bot Framework for sending responses (bypasses Graph API limitations)
      try {
        console.log('[UserBot] Attempting to send response via Bot Framework...');

        // Get Bot Framework client for the user
        const botClient = await botFrameworkClient.getBotFrameworkClient(userId, process.env.AZURE_TENANT_ID);
        await botClient.sendMessage(messageContent);

        console.log('[UserBot] Response sent successfully via Bot Framework ✅');
        return; // Success, exit early

      } catch (botFrameworkError) {
        console.log('[BotFramework] Bot Framework failed, falling back to Graph API:', botFrameworkError.message);

        // Fallback to Graph API (will fail with current permissions but shows the attempt)
        const token = await tokenManager.getAccessToken();
        await axios.post(
          `https://graph.microsoft.com/v1.0/chats/${chatId}/messages`,
          {
            body: {
              contentType: 'text',
              content: messageContent
            }
          },
          {
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            }
          }
        );

        console.log('[UserBot] Response sent via Graph API (fallback)');
      }

    } catch (error) {
      console.error('[UserBot] All response methods failed:', error.response?.data || error.message);

      // Log the response for debugging
      console.log('[UserBot] Response that failed to send:', messageContent);
    }
  }

  start() {
    console.log('[UserBot] Starting message polling (30 second intervals)');

    // Initial poll
    this.pollMessages();

    // Poll every 30 seconds
    setInterval(() => {
      this.pollMessages();
    }, 30000);
  }
}

// API Endpoints
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    mode: 'application-permissions',
    app_id: process.env.AZURE_CLIENT_ID,
    tenant_id: process.env.AZURE_TENANT_ID,
    token_status: tokenManager.accessToken ? 'active' : 'inactive',
    uptime: process.uptime()
  });
});

app.post('/api/send', async (req, res) => {
  // Manual send endpoint for testing
  const { chatId, message } = req.body;

  if (!chatId || !message) {
    return res.status(400).json({ error: 'chatId and message required' });
  }

  try {
    const token = await tokenManager.getAccessToken();

    await axios.post(
      `https://graph.microsoft.com/v1.0/chats/${chatId}/messages`,
      {
        body: {
          contentType: 'text',
          content: message
        }
      },
      {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      }
    );

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Microsoft Graph webhook endpoint for real-time notifications
app.post('/api/notifications', async (req, res) => {
  try {
    console.log('[Webhook] Received notification:', JSON.stringify(req.body, null, 2));

    // Validate the notification
    const validationToken = req.query.validationToken;
    if (validationToken) {
      console.log('[Webhook] Validation request received');
      return res.status(200).send(validationToken);
    }

    // Process change notifications
    const notifications = req.body.value || [];

    for (const notification of notifications) {
      if (notification.changeType === 'created') {
        console.log('[Webhook] New message notification:', notification.resource);

        // Extract chat ID and message ID from the resource URL
        // Format: chats('chatId')/messages('messageId')
        const resourceMatch = notification.resource.match(/chats\('([^']+)'\)\/messages\('([^']+)'\)/);
        if (resourceMatch) {
          const chatId = resourceMatch[1];
          const messageId = resourceMatch[2];

          // Process this message
          await processWebhookMessage(chatId, messageId);
        }
      }
    }

    res.status(202).send('Accepted');
  } catch (error) {
    console.error('[Webhook] Error processing notification:', error);
    res.status(500).json({ error: error.message });
  }
});

// Process message from webhook notification
async function processWebhookMessage(chatId, messageId) {
  try {
    const token = await tokenManager.getAccessToken();

    // Get the specific message
    const messageResponse = await axios.get(
      `https://graph.microsoft.com/v1.0/chats/${chatId}/messages/${messageId}`,
      {
        headers: { 'Authorization': `Bearer ${token}` }
      }
    );

    const message = messageResponse.data;

    // Skip if from bot/application
    if (message.from?.application) {
      console.log('[Webhook] Skipping bot message');
      return;
    }

    console.log(`[Webhook] Processing message from ${message.from?.user?.displayName}: ${message.body?.content?.substring(0, 50)}...`);

    const context = {
      userId: message.from?.user?.id,
      userName: message.from?.user?.displayName,
      conversationId: chatId,
      messageText: message.body?.content || ''
    };

    // Process through AgentOrchestrator
    const result = await orchestrator.processMessage(
      { text: context.messageText },
      context
    );

    if (result.success && result.response) {
      // Send response back to the DM as a reply
      await sendWebhookResponse(chatId, result.response, messageId);
    }
  } catch (error) {
    console.error('[Webhook] Error processing message:', error.response?.data || error.message);
  }
}

// Send response via webhook to the chat
async function sendWebhookResponse(chatId, response, originalMessageId) {
  const messageContent = typeof response === 'string' ? response : response.content || 'I processed your request.';

  try {
    const token = await tokenManager.getAccessToken();

    // For one-on-one chats, we send a new message (replies endpoint is only for channels)
    await axios.post(
      `https://graph.microsoft.com/v1.0/chats/${chatId}/messages`,
      {
        body: {
          contentType: 'text',
          content: messageContent
        }
      },
      {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log('[Webhook] Message sent successfully');
  } catch (error) {
    console.error('[Webhook] Failed to send message:', error.response?.data || error.message);
  }
}

// Set up Microsoft Graph subscription for webhook notifications
async function setupWebhookSubscription() {
  try {
    const token = await tokenManager.getAccessToken();
    const llaciportUserId = process.env.TARGET_USER_IDS?.split(',')[0]?.trim();

    if (!llaciportUserId) {
      console.log('[Webhook] No target user ID configured for subscription');
      return;
    }

    // Use PUBLIC_BASE_URL environment variable for local testing with ngrok
    // Falls back to Azure deployment URL if not set
    const baseUrl = process.env.PUBLIC_BASE_URL || 'https://teams-userbot.whitestone-24f04c42.eastus2.azurecontainerapps.io';
    const webhookUrl = `${baseUrl}/api/notifications`;
    const resource = `/users/${llaciportUserId}/chats/getAllMessages`;

    // First, delete any existing subscriptions for this resource
    try {
      console.log('[Webhook] Checking for existing subscriptions...');
      const existingSubsResponse = await axios.get(
        'https://graph.microsoft.com/v1.0/subscriptions',
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      const existingSubs = existingSubsResponse.data.value || [];
      for (const sub of existingSubs) {
        if (sub.resource === resource) {
          console.log(`[Webhook] Deleting existing subscription: ${sub.id}`);
          await axios.delete(
            `https://graph.microsoft.com/v1.0/subscriptions/${sub.id}`,
            {
              headers: {
                'Authorization': `Bearer ${token}`
              }
            }
          );
        }
      }
    } catch (error) {
      console.log('[Webhook] No existing subscriptions to delete or error checking:', error.message);
    }

    const expirationDateTime = new Date(Date.now() + (24 * 60 * 60 * 1000)).toISOString(); // 1 day from now

    // With Chat.ReadWrite.All, we can subscribe to all messages for a specific user
    const subscription = {
      changeType: 'created',
      notificationUrl: webhookUrl,
      lifecycleNotificationUrl: webhookUrl, // Required for subscriptions longer than 1 hour
      resource: resource,
      expirationDateTime: expirationDateTime,
      clientState: 'teams-userbot-subscription',
      includeResourceData: false
    };

    console.log('[Webhook] Creating subscription for:', subscription.resource);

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

    console.log('[Webhook] Subscription created successfully:', response.data.id);
    console.log('[Webhook] Webhook URL:', webhookUrl);
    console.log('[Webhook] Monitoring messages for user:', llaciportUserId);

  } catch (error) {
    console.error('[Webhook] Failed to create subscription:', error.response?.data || error.message);
    console.error('[Webhook] Error details:', error.response?.data?.error);
  }
}

// Start server
const PORT = process.env.PORT || 3978;

app.listen(PORT, () => {
  console.log('====================================');
  console.log('🤖 User Bot Server - Hybrid Mode');
  console.log('====================================');
  console.log(`Port: ${PORT}`);
  console.log(`Graph App ID: ${process.env.AZURE_CLIENT_ID}`);
  console.log(`Bot Framework ID: ${process.env.MICROSOFT_APP_ID}`);
  console.log(`Mode: Graph API + Bot Framework (Hybrid)`);
  console.log('');

  // Initialize Bot Framework client
  botFrameworkClient.testConnection().then(() => {
    console.log('[BotFramework] Ready for proactive messaging ✅');
  }).catch(error => {
    console.log('[BotFramework] Bot Framework not available, will use Graph API fallback ⚠️');
  });
  console.log('');

  // Set up webhook subscription only - no polling
  // Temporarily disabled for local testing with polling only
  // setupWebhookSubscription();

  // Start message polling
  const poller = new MessagePoller();
  poller.start();
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('[UserBot] Shutting down gracefully');
  process.exit(0);
});