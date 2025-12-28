#!/usr/bin/env node

/**
 * Teams Bot Response Delivery Solutions
 * Comprehensive implementation of different response delivery mechanisms
 */

require('dotenv').config();
const axios = require('axios');

// ========================================
// SOLUTION 1: Enhanced Bot Framework Implementation
// ========================================

class EnhancedBotFrameworkClient {
  constructor() {
    // Fix 1: Use proper Bot Framework configuration
    this.serviceUrl = 'https://smba.trafficmanager.net/amer/v3/';
    this.conversations = new Map();
  }

  /**
   * Fix 2: Get proper Bot Framework token using correct endpoint
   */
  async getBotFrameworkToken() {
    try {
      const response = await axios.post(
        `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
        new URLSearchParams({
          client_id: process.env.MICROSOFT_APP_ID,
          client_secret: process.env.MICROSOFT_APP_PASSWORD,
          scope: 'https://api.botframework.com/.default',
          grant_type: 'client_credentials'
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          }
        }
      );

      return response.data.access_token;
    } catch (error) {
      console.error('[BotFramework] Token acquisition failed:', error.response?.data || error.message);
      throw error;
    }
  }

  /**
   * Fix 3: Create conversation reference properly using Graph API data
   */
  async createConversationReference(chatId, teamsUserId, tenantId) {
    try {
      console.log('[BotFramework] Creating proper conversation reference...');

      // Get conversation details from Graph API
      const token = await this.getAppToken();
      const conversationResponse = await axios.get(
        `https://graph.microsoft.com/v1.0/chats/${chatId}`,
        {
          headers: { 'Authorization': `Bearer ${token}` }
        }
      );

      const conversation = conversationResponse.data;

      // Create proper Bot Framework conversation reference
      const conversationReference = {
        user: {
          id: teamsUserId,
          aadObjectId: teamsUserId,
          name: 'Teams User'
        },
        bot: {
          id: process.env.MICROSOFT_APP_ID,
          name: 'Teams Claude Bot'
        },
        conversation: {
          id: chatId,
          conversationType: conversation.chatType,
          tenantId: tenantId
        },
        serviceUrl: this.serviceUrl,
        channelId: 'msteams'
      };

      this.conversations.set(teamsUserId, conversationReference);
      return conversationReference;
    } catch (error) {
      console.error('[BotFramework] Failed to create conversation reference:', error.message);
      throw error;
    }
  }

  /**
   * Fix 4: Send message using Bot Framework REST API properly
   */
  async sendMessage(teamsUserId, message, chatId) {
    try {
      console.log('[BotFramework] Sending message via enhanced Bot Framework...');

      // Ensure we have conversation reference
      let conversationRef = this.conversations.get(teamsUserId);
      if (!conversationRef) {
        conversationRef = await this.createConversationReference(
          chatId,
          teamsUserId,
          process.env.AZURE_TENANT_ID
        );
      }

      // Get Bot Framework token
      const botToken = await this.getBotFrameworkToken();

      // Send message using Bot Framework API
      const response = await axios.post(
        `${this.serviceUrl}conversations/${conversationRef.conversation.id}/activities`,
        {
          type: 'message',
          from: { id: process.env.MICROSOFT_APP_ID },
          recipient: { id: teamsUserId },
          text: message,
          channelData: {
            tenant: { id: process.env.AZURE_TENANT_ID }
          }
        },
        {
          headers: {
            'Authorization': `Bearer ${botToken}`,
            'Content-Type': 'application/json'
          }
        }
      );

      console.log('[BotFramework] Message sent successfully ✅');
      return response.data;
    } catch (error) {
      console.error('[BotFramework] Enhanced message sending failed:', error.response?.data || error.message);
      throw error;
    }
  }

  async getAppToken() {
    const response = await axios.post(
      `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
      new URLSearchParams({
        client_id: process.env.AZURE_CLIENT_ID,
        client_secret: process.env.AZURE_CLIENT_SECRET,
        scope: 'https://graph.microsoft.com/.default',
        grant_type: 'client_credentials'
      }),
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    );

    return response.data.access_token;
  }
}

// ========================================
// SOLUTION 2: Delegated Permissions Implementation
// ========================================

class DelegatedPermissionsClient {
  constructor() {
    this.userTokens = new Map();
    this.authRedirectUri = process.env.AUTH_REDIRECT_URI || 'http://localhost:3978/auth/callback';
  }

  /**
   * Get authorization URL for user consent
   */
  getAuthUrl(userId) {
    const scopes = ['https://graph.microsoft.com/Chat.ReadWrite', 'https://graph.microsoft.com/User.Read'];
    const authUrl = `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/authorize?` +
      `client_id=${process.env.AZURE_CLIENT_ID}&` +
      `response_type=code&` +
      `redirect_uri=${encodeURIComponent(this.authRedirectUri)}&` +
      `scope=${encodeURIComponent(scopes.join(' '))}&` +
      `state=${userId}&` +
      `response_mode=query`;

    return authUrl;
  }

  /**
   * Exchange authorization code for user token
   */
  async exchangeCodeForToken(code, userId) {
    try {
      const response = await axios.post(
        `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
        new URLSearchParams({
          client_id: process.env.AZURE_CLIENT_ID,
          client_secret: process.env.AZURE_CLIENT_SECRET,
          code: code,
          redirect_uri: this.authRedirectUri,
          grant_type: 'authorization_code'
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          }
        }
      );

      const tokenData = response.data;
      this.userTokens.set(userId, {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        expiresAt: Date.now() + (tokenData.expires_in * 1000)
      });

      return tokenData;
    } catch (error) {
      console.error('[Delegated] Token exchange failed:', error.response?.data || error.message);
      throw error;
    }
  }

  /**
   * Send message using delegated permissions
   */
  async sendMessage(userId, chatId, message) {
    try {
      console.log('[Delegated] Sending message with delegated permissions...');

      const userToken = await this.getUserToken(userId);

      const response = await axios.post(
        `https://graph.microsoft.com/v1.0/chats/${chatId}/messages`,
        {
          body: {
            contentType: 'text',
            content: message
          }
        },
        {
          headers: {
            'Authorization': `Bearer ${userToken}`,
            'Content-Type': 'application/json'
          }
        }
      );

      console.log('[Delegated] Message sent successfully ✅');
      return response.data;
    } catch (error) {
      console.error('[Delegated] Message sending failed:', error.response?.data || error.message);
      throw error;
    }
  }

  async getUserToken(userId) {
    const tokenData = this.userTokens.get(userId);

    if (!tokenData || Date.now() >= tokenData.expiresAt) {
      if (tokenData?.refreshToken) {
        return await this.refreshToken(userId);
      }
      throw new Error(`No valid token for user ${userId}. User needs to re-authorize.`);
    }

    return tokenData.accessToken;
  }

  async refreshToken(userId) {
    const tokenData = this.userTokens.get(userId);

    try {
      const response = await axios.post(
        `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
        new URLSearchParams({
          client_id: process.env.AZURE_CLIENT_ID,
          client_secret: process.env.AZURE_CLIENT_SECRET,
          refresh_token: tokenData.refreshToken,
          grant_type: 'refresh_token'
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          }
        }
      );

      const newTokenData = response.data;
      this.userTokens.set(userId, {
        accessToken: newTokenData.access_token,
        refreshToken: newTokenData.refresh_token || tokenData.refreshToken,
        expiresAt: Date.now() + (newTokenData.expires_in * 1000)
      });

      return newTokenData.access_token;
    } catch (error) {
      console.error('[Delegated] Token refresh failed:', error.response?.data || error.message);
      throw error;
    }
  }
}

// ========================================
// SOLUTION 3: Teams Webhook Implementation
// ========================================

class TeamsWebhookClient {
  constructor() {
    this.webhooks = new Map();
  }

  /**
   * Register webhook for user/channel
   */
  registerWebhook(userId, webhookUrl) {
    this.webhooks.set(userId, webhookUrl);
    console.log(`[Webhook] Registered webhook for user ${userId}`);
  }

  /**
   * Send message via webhook
   */
  async sendMessage(userId, message) {
    try {
      console.log('[Webhook] Sending message via webhook...');

      const webhookUrl = this.webhooks.get(userId);
      if (!webhookUrl) {
        throw new Error(`No webhook registered for user ${userId}`);
      }

      const response = await axios.post(webhookUrl, {
        text: message,
        username: 'AI Assistant',
        icon_url: 'https://cdn-icons-png.flaticon.com/512/1698/1698535.png'
      });

      console.log('[Webhook] Message sent successfully ✅');
      return response.data;
    } catch (error) {
      console.error('[Webhook] Message sending failed:', error.response?.data || error.message);
      throw error;
    }
  }
}

// ========================================
// SOLUTION 4: Response Dashboard (Fallback)
// ========================================

class ResponseDashboard {
  constructor() {
    this.responses = new Map();
    this.responseId = 1;
  }

  /**
   * Store response for later viewing
   */
  storeResponse(userId, originalMessage, aiResponse) {
    const responseEntry = {
      id: this.responseId++,
      userId: userId,
      originalMessage: originalMessage,
      aiResponse: aiResponse,
      timestamp: new Date().toISOString(),
      status: 'pending_delivery'
    };

    const userResponses = this.responses.get(userId) || [];
    userResponses.push(responseEntry);
    this.responses.set(userId, userResponses);

    console.log(`[Dashboard] Stored response for user ${userId} (ID: ${responseEntry.id})`);
    return responseEntry;
  }

  /**
   * Get pending responses for user
   */
  getPendingResponses(userId) {
    const userResponses = this.responses.get(userId) || [];
    return userResponses.filter(r => r.status === 'pending_delivery');
  }

  /**
   * Mark response as delivered
   */
  markAsDelivered(userId, responseId) {
    const userResponses = this.responses.get(userId) || [];
    const response = userResponses.find(r => r.id === responseId);
    if (response) {
      response.status = 'delivered';
      response.deliveredAt = new Date().toISOString();
    }
  }

  /**
   * Generate HTML dashboard
   */
  generateDashboardHtml() {
    let html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Teams Bot Response Dashboard</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 20px; }
          .response { border: 1px solid #ddd; margin: 10px 0; padding: 15px; border-radius: 5px; }
          .pending { background-color: #fff3cd; }
          .delivered { background-color: #d4edda; }
          .timestamp { color: #666; font-size: 0.9em; }
          .message { margin: 10px 0; }
          .ai-response { background-color: #e9ecef; padding: 10px; border-radius: 3px; }
        </style>
      </head>
      <body>
        <h1>Teams Bot Response Dashboard</h1>
        <p>Showing all bot responses that couldn't be delivered to Teams</p>
    `;

    for (const [userId, userResponses] of this.responses) {
      html += `<h2>Responses for User: ${userId}</h2>`;

      for (const response of userResponses) {
        const cssClass = response.status === 'delivered' ? 'delivered' : 'pending';
        html += `
          <div class="response ${cssClass}">
            <div class="timestamp">ID: ${response.id} | ${response.timestamp}</div>
            <div class="message"><strong>Original Message:</strong> ${response.originalMessage}</div>
            <div class="ai-response"><strong>AI Response:</strong> ${response.aiResponse}</div>
            <div><strong>Status:</strong> ${response.status}</div>
            ${response.deliveredAt ? `<div class="timestamp">Delivered: ${response.deliveredAt}</div>` : ''}
          </div>
        `;
      }
    }

    html += `
      </body>
      </html>
    `;

    return html;
  }
}

// ========================================
// SOLUTION 5: Hybrid Response Manager
// ========================================

class HybridResponseManager {
  constructor() {
    this.botFramework = new EnhancedBotFrameworkClient();
    this.delegated = new DelegatedPermissionsClient();
    this.webhook = new TeamsWebhookClient();
    this.dashboard = new ResponseDashboard();

    this.primaryMethod = process.env.PRIMARY_RESPONSE_METHOD || 'botframework';
    this.fallbackMethods = ['delegated', 'webhook', 'dashboard'];
  }

  /**
   * Send response using multiple fallback methods
   */
  async sendResponse(userId, chatId, originalMessage, aiResponse) {
    console.log(`[Hybrid] Sending response using method: ${this.primaryMethod}`);

    let lastError = null;
    let delivered = false;

    // Try primary method first
    try {
      if (this.primaryMethod === 'botframework') {
        await this.botFramework.sendMessage(userId, aiResponse, chatId);
        delivered = true;
      } else if (this.primaryMethod === 'delegated') {
        await this.delegated.sendMessage(userId, chatId, aiResponse);
        delivered = true;
      } else if (this.primaryMethod === 'webhook') {
        await this.webhook.sendMessage(userId, aiResponse);
        delivered = true;
      }

      if (delivered) {
        console.log(`[Hybrid] Response delivered via ${this.primaryMethod} ✅`);
        return { success: true, method: this.primaryMethod };
      }
    } catch (error) {
      lastError = error;
      console.log(`[Hybrid] Primary method failed: ${error.message}`);
    }

    // Try fallback methods
    for (const method of this.fallbackMethods) {
      try {
        if (method === 'delegated') {
          await this.delegated.sendMessage(userId, chatId, aiResponse);
          delivered = true;
        } else if (method === 'webhook') {
          await this.webhook.sendMessage(userId, aiResponse);
          delivered = true;
        } else if (method === 'dashboard') {
          // Always store in dashboard as last resort
          const dashboardEntry = this.dashboard.storeResponse(userId, originalMessage, aiResponse);
          console.log(`[Hybrid] Response stored in dashboard (ID: ${dashboardEntry.id})`);

          // Return dashboard view URL
          return {
            success: false,
            method: 'dashboard',
            dashboardUrl: `http://localhost:3978/dashboard`,
            dashboardId: dashboardEntry.id,
            error: lastError?.message
          };
        }

        if (delivered) {
          console.log(`[Hybrid] Response delivered via fallback: ${method} ✅`);
          return { success: true, method: method };
        }
      } catch (error) {
        console.log(`[Hybrid] Fallback method ${method} failed: ${error.message}`);
        lastError = error;
      }
    }

    // If all methods fail, store in dashboard
    const dashboardEntry = this.dashboard.storeResponse(userId, originalMessage, aiResponse);
    console.log(`[Hybrid] All methods failed, stored in dashboard (ID: ${dashboardEntry.id})`);

    return {
      success: false,
      method: 'dashboard',
      dashboardUrl: `http://localhost:3978/dashboard`,
      dashboardId: dashboardEntry.id,
      error: lastError?.message
    };
  }

  /**
   * Get dashboard HTML
   */
  getDashboard() {
    return this.dashboard.generateDashboardHtml();
  }

  /**
   * Setup delegated permissions for user
   */
  setupDelegatedPermissions(userId) {
    return this.delegated.getAuthUrl(userId);
  }

  /**
   * Handle OAuth callback for delegated permissions
   */
  async handleOAuthCallback(code, state) {
    return await this.delegated.exchangeCodeForToken(code, state);
  }

  /**
   * Register webhook for user
   */
  registerWebhook(userId, webhookUrl) {
    this.webhook.registerWebhook(userId, webhookUrl);
  }
}

// ========================================
// Usage Examples
// ========================================

async function demonstrateSolutions() {
  console.log('====================================');
  console.log('🔧 Teams Bot Response Delivery Solutions');
  console.log('====================================');

  const responseManager = new HybridResponseManager();

  console.log('');
  console.log('📋 Available Solutions:');
  console.log('1. Enhanced Bot Framework (fixed token and conversation handling)');
  console.log('2. Delegated Permissions (user consent based)');
  console.log('3. Teams Webhooks (for channels)');
  console.log('4. Response Dashboard (fallback storage)');
  console.log('5. Hybrid Response Manager (automatic fallbacks)');
  console.log('');

  console.log('🎯 Recommended Implementation:');
  console.log('- Primary: Enhanced Bot Framework');
  console.log('- Fallback 1: Delegated Permissions');
  console.log('- Fallback 2: Response Dashboard');
  console.log('');

  console.log('📝 To use with your existing bot:');
  console.log('Replace the sendResponse function in user-bot-server.js with:');
  console.log('');
  console.log(`
const responseManager = new HybridResponseManager();

async sendResponse(chatId, response, userId, originalMessage) {
  try {
    const result = await responseManager.sendResponse(
      userId,
      chatId,
      originalMessage,
      response
    );

    if (result.success) {
      console.log(\`Response sent via \${result.method}\`);
    } else {
      console.log(\`Response failed, stored in dashboard: \${result.dashboardUrl}\`);
    }
  } catch (error) {
    console.error('Response delivery failed:', error.message);
  }
}
  `);
  console.log('');

  // Test dashboard generation
  const dashboardHtml = responseManager.getDashboard();
  console.log('📊 Dashboard generated successfully');
  console.log(`View at: http://localhost:3978/dashboard`);
}

if (require.main === module) {
  demonstrateSolutions().catch(console.error);
}

module.exports = {
  EnhancedBotFrameworkClient,
  DelegatedPermissionsClient,
  TeamsWebhookClient,
  ResponseDashboard,
  HybridResponseManager
};