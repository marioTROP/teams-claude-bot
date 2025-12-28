/**
 * Enhanced Bot Framework Client - Fixed Implementation
 * Addresses the authorization and conversation reference issues
 */

require('dotenv').config();
const axios = require('axios');

class EnhancedBotFrameworkClient {
  constructor() {
    // Fix 1: Use correct Teams service URL
    this.serviceUrl = 'https://smba.trafficmanager.net/amer/v3/';
    this.conversations = new Map();
    this.botToken = null;
    this.botTokenExpiry = null;
  }

  /**
   * Fix 2: Get proper Bot Framework token
   * Uses correct scope and endpoint for Bot Framework API
   */
  async getBotFrameworkToken() {
    // Check if we have a valid cached token
    if (this.botToken && this.botTokenExpiry && Date.now() < this.botTokenExpiry) {
      return this.botToken;
    }

    try {
      console.log('[EnhancedBotFramework] Getting Bot Framework token...');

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

      this.botToken = response.data.access_token;
      this.botTokenExpiry = Date.now() + (response.data.expires_in * 1000 * 0.9); // Refresh 90% through

      console.log('[EnhancedBotFramework] Bot Framework token obtained successfully ✅');
      return this.botToken;
    } catch (error) {
      console.error('[EnhancedBotFramework] Token acquisition failed:', error.response?.data || error.message);
      throw new Error(`Bot Framework token failed: ${error.message}`);
    }
  }

  /**
   * Fix 3: Create proper conversation reference using actual chat data
   */
  async createConversationReference(chatId, teamsUserId, tenantId) {
    try {
      console.log(`[EnhancedBotFramework] Creating conversation reference for chat ${chatId}...`);

      // Get Graph API token to fetch chat details
      const graphToken = await this.getGraphToken();

      // Get chat details from Graph API
      const chatResponse = await axios.get(
        `https://graph.microsoft.com/v1.0/chats/${chatId}`,
        {
          headers: { 'Authorization': `Bearer ${graphToken}` }
        }
      );

      const chat = chatResponse.data;

      // Get chat members to understand the conversation structure
      const membersResponse = await axios.get(
        `https://graph.microsoft.com/v1.0/chats/${chatId}/members`,
        {
          headers: { 'Authorization': `Bearer ${graphToken}` }
        }
      );

      const members = membersResponse.data.value;
      const otherMember = members.find(m => m.userId !== process.env.TARGET_USER_IDS);

      // Create proper Bot Framework conversation reference
      const conversationReference = {
        user: {
          id: otherMember ? otherMember.userId : teamsUserId,
          name: otherMember?.displayName || `User-${teamsUserId.slice(-8)}`,
          aadObjectId: otherMember?.userId || teamsUserId
        },
        bot: {
          id: process.env.MICROSOFT_APP_ID,
          name: 'Teams Claude Bot'
        },
        conversation: {
          id: chatId,
          name: chat.topic || '',
          conversationType: chat.chatType, // 'oneOnOne', 'group', 'meeting'
          tenantId: tenantId || process.env.AZURE_TENANT_ID
        },
        serviceUrl: this.serviceUrl,
        channelId: 'msteams',
        locale: 'en-US'
      };

      this.conversations.set(teamsUserId, conversationReference);
      console.log(`[EnhancedBotFramework] Conversation reference created successfully ✅`);
      return conversationReference;
    } catch (error) {
      console.error('[EnhancedBotFramework] Failed to create conversation reference:', error.message);
      throw new Error(`Conversation reference failed: ${error.message}`);
    }
  }

  /**
   * Fix 4: Send message using proper Bot Framework API structure
   */
  async sendMessage(teamsUserId, message, chatId, tenantId) {
    try {
      console.log(`[EnhancedBotFramework] Sending message to user ${teamsUserId}...`);

      // Ensure we have conversation reference
      let conversationRef = this.conversations.get(teamsUserId);
      if (!conversationRef) {
        conversationRef = await this.createConversationReference(
          chatId,
          teamsUserId,
          tenantId || process.env.AZURE_TENANT_ID
        );
      }

      // Get Bot Framework token
      const botToken = await this.getBotFrameworkToken();

      // Create proper activity object
      const activity = {
        type: 'message',
        id: this.generateActivityId(),
        serviceUrl: this.serviceUrl,
        channelId: 'msteams',
        from: {
          id: process.env.MICROSOFT_APP_ID,
          name: 'Teams Claude Bot'
        },
        conversation: {
          id: conversationRef.conversation.id,
          conversationType: conversationRef.conversation.conversationType,
          tenantId: conversationRef.conversation.tenantId
        },
        recipient: {
          id: conversationRef.user.id,
          name: conversationRef.user.name
        },
        text: message,
        locale: 'en-US',
        timestamp: new Date().toISOString(),
        localTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone
      };

      // Send using Bot Framework API
      const response = await axios.post(
        `${this.serviceUrl}v3/conversations/${conversationRef.conversation.id}/activities`,
        activity,
        {
          headers: {
            'Authorization': `Bearer ${botToken}`,
            'Content-Type': 'application/json'
          }
        }
      );

      console.log(`[EnhancedBotFramework] Message sent successfully ✅`);
      console.log(`[EnhancedBotFramework] Activity ID: ${response.data.id}`);
      return response.data;
    } catch (error) {
      console.error('[EnhancedBotFramework] Message sending failed:', error.response?.data || error.message);

      // Detailed error analysis
      if (error.response?.status === 401) {
        throw new Error('Bot Framework authorization failed - check app permissions and credentials');
      } else if (error.response?.status === 403) {
        throw new Error('Bot Framework forbidden - bot may not have access to this conversation');
      } else if (error.response?.status === 404) {
        throw new Error('Conversation not found - invalid conversation ID or bot not a participant');
      } else {
        throw new Error(`Message sending failed: ${error.message}`);
      }
    }
  }

  /**
   * Generate unique activity ID
   */
  generateActivityId() {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Get Graph API token for chat operations
   */
  async getGraphToken() {
    try {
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
    } catch (error) {
      console.error('[EnhancedBotFramework] Graph token failed:', error.message);
      throw error;
    }
  }

  /**
   * Test Bot Framework configuration
   */
  async testConfiguration() {
    console.log('====================================');
    console.log('🔧 Enhanced Bot Framework Test');
    console.log('====================================');

    const tests = [
      {
        name: 'Environment Variables',
        test: () => {
          const required = ['MICROSOFT_APP_ID', 'MICROSOFT_APP_PASSWORD', 'AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET'];
          const missing = required.filter(env => !process.env[env]);
          if (missing.length > 0) {
            throw new Error(`Missing environment variables: ${missing.join(', ')}`);
          }
          return '✅ All required environment variables present';
        }
      },
      {
        name: 'Bot Framework Token',
        test: async () => {
          const token = await this.getBotFrameworkToken();
          return `✅ Bot Framework token obtained (length: ${token.length})`;
        }
      },
      {
        name: 'Graph API Token',
        test: async () => {
          const token = await this.getGraphToken();
          return `✅ Graph API token obtained (length: ${token.length})`;
        }
      },
      {
        name: 'Chat Access',
        test: async () => {
          const token = await this.getGraphToken();
          const targetUserIds = process.env.TARGET_USER_IDS?.split(',') || [];
          if (targetUserIds.length === 0) {
            throw new Error('No target users configured');
          }

          const response = await axios.get(
            `https://graph.microsoft.com/v1.0/users/${targetUserIds[0]}/chats?$filter=chatType eq 'oneOnOne'`,
            {
              headers: { 'Authorization': `Bearer ${token}` }
            }
          );

          const chats = response.data.value || [];
          return `✅ Found ${chats.length} one-on-one chats`;
        }
      }
    ];

    console.log('');
    for (const test of tests) {
      try {
        const result = await test.test();
        console.log(`${test.name}: ${result}`);
      } catch (error) {
        console.log(`${test.name}: ❌ ${error.message}`);
      }
    }

    console.log('');
    console.log('🎯 Next Steps:');
    console.log('1. Ensure bot is added to Teams tenant');
    console.log('2. Verify bot has Chat.ReadWrite permission');
    console.log('3. Test with actual Teams conversation');
    console.log('4. Use sendMessage(userId, message, chatId, tenantId) to send responses');
  }

  /**
   * Diagnose current Bot Framework issues
   */
  async diagnoseIssues() {
    console.log('====================================');
    console.log('🔍 Bot Framework Issue Diagnosis');
    console.log('====================================');

    console.log('');
    console.log('Current Configuration:');
    console.log(`- Bot App ID: ${process.env.MICROSOFT_APP_ID}`);
    console.log(`- Tenant ID: ${process.env.AZURE_TENANT_ID}`);
    console.log(`- Target User: ${process.env.TARGET_USER_IDS}`);
    console.log('');

    // Test token acquisition
    try {
      const token = await this.getBotFrameworkToken();
      console.log(`✅ Bot Framework token: OK (${token.length} chars)`);
    } catch (error) {
      console.log(`❌ Bot Framework token: FAILED - ${error.message}`);
      return;
    }

    // Test Graph API access
    try {
      const token = await this.getGraphToken();
      console.log(`✅ Graph API token: OK (${token.length} chars)`);
    } catch (error) {
      console.log(`❌ Graph API token: FAILED - ${error.message}`);
      return;
    }

    // Test chat access
    try {
      const targetUserIds = process.env.TARGET_USER_IDS?.split(',') || [];
      const graphToken = await this.getGraphToken();

      const response = await axios.get(
        `https://graph.microsoft.com/v1.0/users/${targetUserIds[0]}/chats?$filter=chatType eq 'oneOnOne'`,
        {
          headers: { 'Authorization': `Bearer ${graphToken}` }
        }
      );

      const chats = response.data.value || [];
      console.log(`✅ Chat access: OK (${chats.length} chats found)`);

      if (chats.length > 0) {
        const testChat = chats[0];
        console.log(`   Test chat ID: ${testChat.id}`);
        console.log(`   Test chat type: ${testChat.chatType}`);
      }
    } catch (error) {
      console.log(`❌ Chat access: FAILED - ${error.message}`);
      return;
    }

    console.log('');
    console.log('🔧 Common Issues and Solutions:');
    console.log('');
    console.log('1. "Authorization has been denied":');
    console.log('   - Check bot is registered in Azure AD');
    console.log('   - Verify bot has Chat.ReadWrite API permission');
    console.log('   - Ensure bot is added to Teams tenant');
    console.log('');
    console.log('2. "Conversation not found":');
    console.log('   - Bot must be a participant in the chat');
    console.log('   - Use correct conversation ID');
    console.log('   - Check bot is provisioned in Teams');
    console.log('');
    console.log('3. "Token acquisition failed":');
    console.log('   - Verify MICROSOFT_APP_ID and MICROSOFT_APP_PASSWORD');
    console.log('   - Check Azure AD app registration');
    console.log('   - Ensure correct tenant ID');
  }
}

module.exports = { EnhancedBotFrameworkClient };

// Test the implementation
if (require.main === module) {
  const client = new EnhancedBotFrameworkClient();

  console.log('🚀 Enhanced Bot Framework Client');
  console.log('');
  console.log('Usage:');
  console.log('1. Run: node enhanced-bot-framework.js test');
  console.log('2. Run: node enhanced-bot-framework.js diagnose');
  console.log('');

  const command = process.argv[2];

  if (command === 'test') {
    client.testConfiguration().catch(console.error);
  } else if (command === 'diagnose') {
    client.diagnoseIssues().catch(console.error);
  } else {
    console.log('Please specify: test or diagnose');
  }
}