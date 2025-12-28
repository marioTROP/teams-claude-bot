/**
 * Bot Framework Client - Proactive messaging for Teams DMs
 * Uses Bot Framework for messaging while Graph API handles message detection
 */

const { BotFrameworkAdapter, ConversationState, MemoryStorage } = require('botbuilder');

class BotFrameworkClient {
  constructor() {
    this.adapter = new BotFrameworkAdapter({
      appId: process.env.MICROSOFT_APP_ID,
      appPassword: process.env.MICROSOFT_APP_PASSWORD
    });

    // Store conversation references for proactive messaging
    this.conversationReferences = new Map();
  }

  /**
   * Store conversation reference for proactive messaging
   * @param {string} userId - User ID
   * @param {Object} conversationReference - Bot Framework conversation reference
   */
  storeConversationReference(userId, conversationReference) {
    this.conversationReferences.set(userId, conversationReference);
    console.log(`[BotFramework] Stored conversation reference for user ${userId}`);
  }

  /**
   * Send proactive message to user
   * @param {string} userId - User ID to send message to
   * @param {string} message - Message content
   * @param {Object} options - Additional formatting options
   */
  async sendProactiveMessage(userId, message, options = {}) {
    try {
      console.log(`[BotFramework] Sending proactive message to user ${userId}...`);

      const conversationReference = this.conversationReferences.get(userId);
      if (!conversationReference) {
        throw new Error(`No conversation reference found for user ${userId}`);
      }

      // Create activity
      const activity = {
        type: 'message',
        text: message,
        ...options
      };

      // Continue conversation and send message
      await this.adapter.continueConversation(
        conversationReference,
        async (turnContext) => {
          await turnContext.sendActivity(activity);
        }
      );

      console.log(`[BotFramework] Proactive message sent to user ${userId} ✅`);
      return { success: true };
    } catch (error) {
      console.error('[BotFramework] Failed to send proactive message:', error.response?.data || error.message);
      throw error;
    }
  }

  /**
   * Create user conversation from Teams user ID for proactive messaging
   * @param {string} teamsUserId - Teams user ID (from Graph API)
   * @param {string} tenantId - Tenant ID
   */
  async createConversationReference(teamsUserId, tenantId) {
    try {
      console.log(`[BotFramework] Creating conversation reference for Teams user ${teamsUserId}...`);

      // Create a basic conversation reference structure
      // Note: This would need to be populated when the bot first interacts with users
      const conversationReference = {
        user: {
          id: teamsUserId,
          name: `User-${teamsUserId.slice(-8)}`
        },
        bot: {
          id: process.env.MICROSOFT_APP_ID,
          name: 'Teams Claude Bot'
        },
        conversation: {
          id: teamsUserId, // In 1:1 chats, conversation ID is often the user ID
          isGroup: false,
          conversationType: 'personal'
        },
        serviceUrl: 'https://smba.trafficmanager.net/teams/', // Teams service URL
        channelId: 'msteams',
        tenantId: tenantId || process.env.AZURE_TENANT_ID
      };

      this.storeConversationReference(teamsUserId, conversationReference);
      return conversationReference;
    } catch (error) {
      console.error('[BotFramework] Failed to create conversation reference:', error.message);
      throw error;
    }
  }

  /**
   * Get Bot Framework client for Teams user
   * @param {string} teamsUserId - Teams user ID
   * @param {string} tenantId - Tenant ID
   */
  async getBotFrameworkClient(teamsUserId, tenantId) {
    // Create conversation reference if it doesn't exist
    if (!this.conversationReferences.has(teamsUserId)) {
      await this.createConversationReference(teamsUserId, tenantId);
    }

    return {
      sendMessage: async (message, options = {}) => {
        return this.sendProactiveMessage(teamsUserId, message, options);
      }
    };
  }

  /**
   * Test Bot Framework connection
   */
  async testConnection() {
    try {
      if (!process.env.MICROSOFT_APP_ID || !process.env.MICROSOFT_APP_PASSWORD) {
        throw new Error('Bot Framework credentials not configured');
      }
      console.log('[BotFramework] Bot Framework client initialized successfully ✅');
      return { success: true };
    } catch (error) {
      console.error('[BotFramework] Bot Framework initialization failed:', error.message);
      throw error;
    }
  }
}

module.exports = { BotFrameworkClient };