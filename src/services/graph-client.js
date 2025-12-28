'use strict';

const { Client } = require('@microsoft/microsoft-graph-client');
const { ClientSecretCredential } = require('@azure/identity');
require('isomorphic-fetch');

// Simple sleep helper
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Generic retry for transient Graph errors (429/5xx)
async function withGraphRetry(fn, { retries = 3, baseDelay = 500 } = {}) {
  let attempt = 0;
  let lastError;
  while (attempt <= retries) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = err?.statusCode || err?.status || err?.code;
      const is429 = status === 429 || String(status) === 'TooManyRequests';
      const is5xx = Number(status) >= 500 && Number(status) < 600;
      if (!(is429 || is5xx)) break;
      const delay = Math.min(baseDelay * Math.pow(2, attempt), 5000);
      await sleep(delay);
      attempt += 1;
    }
  }
  throw lastError;
}

async function graphClient() {
  const tenantId = process.env.AZURE_TENANT_ID;
  const clientId = process.env.AZURE_CLIENT_ID;
  const clientSecret = process.env.AZURE_CLIENT_SECRET;
  if (!tenantId || !clientId || !clientSecret) {
    throw new Error('Missing AZURE_TENANT_ID/AZURE_CLIENT_ID/AZURE_CLIENT_SECRET');
  }

  const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);

  const client = Client.init({
    authProvider: async done => {
      try {
        const token = await credential.getToken('https://graph.microsoft.com/.default');
        done(null, token.token);
      } catch (err) {
        done(err, null);
      }
    },
  });
  return client;
}

/**
 * Teams Graph API Helper Functions
 */
class TeamsGraphClient {
  constructor() {
    this.client = null;
    this.initialized = false;
  }

  async _initializeClient() {
    try {
      this.client = await graphClient();
      this.initialized = true;
      console.log('[TeamsGraphClient] Graph API client initialized successfully');
    } catch (error) {
      console.error('[TeamsGraphClient] Failed to initialize Graph API client:', error.message);
      throw error;
    }
  }

  async ensureInitialized() {
    if (!this.initialized) {
      await this._initializeClient();
    }
    return this.client;
  }

  /**
   * Send a message to a Teams chat or channel
   */
  async sendMessage(chatId, message, messageType = 'text') {
    const client = await this.ensureInitialized();
    
    const messagePayload = {
      body: {
        contentType: messageType,
        content: message
      }
    };

    try {
      return await withGraphRetry(() => client.api(`/chats/${chatId}/messages`).post(messagePayload));
    } catch (error) {
      console.error('Error sending Teams message:', error);
      throw error;
    }
  }

  /**
   * Send a message to a Teams channel
   */
  async sendChannelMessage(teamId, channelId, message, messageType = 'text') {
    const client = await this.ensureInitialized();
    
    const messagePayload = {
      body: {
        contentType: messageType,
        content: message
      }
    };

    try {
      return await withGraphRetry(() => client.api(`/teams/${teamId}/channels/${channelId}/messages`).post(messagePayload));
    } catch (error) {
      console.error('Error sending Teams channel message:', error);
      throw error;
    }
  }

  /**
   * Get messages from a Teams chat
   */
  async getChatMessages(chatId, limit = 50) {
    const client = await this.ensureInitialized();
    
    try {
      const messages = await withGraphRetry(() => client.api(`/chats/${chatId}/messages`)
        .top(limit)
        .orderby('createdDateTime desc')
        .get());
      return messages.value;
    } catch (error) {
      console.error('Error getting chat messages:', error);
      throw error;
    }
  }

  /**
   * Get messages from a Teams channel
   */
  async getChannelMessages(teamId, channelId, limit = 50) {
    const client = await this.ensureInitialized();
    
    try {
      const messages = await withGraphRetry(() => client.api(`/teams/${teamId}/channels/${channelId}/messages`)
        .top(limit)
        .orderby('createdDateTime desc')
        .get());
      return messages.value;
    } catch (error) {
      console.error('Error getting channel messages:', error);
      throw error;
    }
  }

  /**
   * Get a specific chat message by ID
   */
  async getChatMessageById(chatId, messageId) {
    const client = await this.ensureInitialized();
    try {
      return await withGraphRetry(() => client.api(`/chats/${chatId}/messages/${messageId}`).get());
    } catch (error) {
      console.error('Error getting chat message by id:', error);
      throw error;
    }
  }

  /**
   * Get a specific channel message by ID
   */
  async getChannelMessageById(teamId, channelId, messageId) {
    const client = await this.ensureInitialized();
    try {
      return await withGraphRetry(() => client.api(`/teams/${teamId}/channels/${channelId}/messages/${messageId}`).get());
    } catch (error) {
      console.error('Error getting channel message by id:', error);
      throw error;
    }
  }

  /**
   * Renew a subscription's expiration
   */
  async renewSubscription(subscriptionId, minutes = 55) {
    const client = await this.ensureInitialized();
    const expirationDateTime = new Date(Date.now() + minutes * 60 * 1000).toISOString();
    try {
      return await withGraphRetry(() => client.api(`/subscriptions/${subscriptionId}`).patch({ expirationDateTime }));
    } catch (error) {
      console.error('Error renewing subscription:', error);
      throw error;
    }
  }

  /**
   * Create a subscription to listen for new messages
   */
  async createMessageSubscription(notificationUrl, resource) {
    const client = await this.ensureInitialized();
    
    // For Teams messages, we need shorter subscription time or lifecycleNotificationUrl
    const subscription = {
      changeType: 'created',
      notificationUrl: notificationUrl,
      resource: resource,
      expirationDateTime: new Date(Date.now() + 3540000).toISOString(), // 59 minutes (under 1 hour limit)
      lifecycleNotificationUrl: notificationUrl // Use same endpoint for lifecycle events
    };

    try {
      return await withGraphRetry(() => client.api('/subscriptions').post(subscription));
    } catch (error) {
      console.error('Error creating subscription:', error);
      throw error;
    }
  }

  /**
   * Get user's Teams chats
   */
  async getUserChats(userId = 'me') {
    const client = await this.ensureInitialized();
    
    try {
      const chats = await client.api(`/users/${userId}/chats`).get();
      return chats.value;
    } catch (error) {
      console.error('Error getting user chats:', error);
      throw error;
    }
  }

  /**
   * Get user's Teams
   */
  async getUserTeams(userId = 'me') {
    const client = await this.ensureInitialized();
    
    try {
      const teams = await client.api(`/users/${userId}/joinedTeams`).get();
      return teams.value;
    } catch (error) {
      console.error('Error getting user teams:', error);
      throw error;
    }
  }

  /**
   * Get all Teams that the app has access to
   */
  async getAllTeams() {
    const client = await this.ensureInitialized();
    
    try {
      const teams = await withGraphRetry(() => client.api('/teams').get());
      return teams.value || [];
    } catch (error) {
      console.error('Error getting all teams:', error);
      throw error;
    }
  }

  /**
   * Search for teams by name or description
   */
  async searchTeams(query) {
    const client = await this.ensureInitialized();
    
    try {
      // Use Microsoft Search API to find teams
      const searchPayload = {
        requests: [{
          entityTypes: ['microsoft.graph.team'],
          query: {
            queryString: query
          },
          from: 0,
          size: 50
        }]
      };
      
      const searchResults = await withGraphRetry(() => 
        client.api('/search/query').post(searchPayload)
      );
      
      return searchResults.value?.[0]?.hitsContainers?.[0]?.hits?.map(hit => hit.resource) || [];
    } catch (error) {
      console.error('Error searching teams:', error);
      // Fallback to getting all teams and filtering
      try {
        const allTeams = await this.getAllTeams();
        return allTeams.filter(team => 
          team.displayName?.toLowerCase().includes(query.toLowerCase()) ||
          team.description?.toLowerCase().includes(query.toLowerCase())
        );
      } catch (fallbackError) {
        console.error('Fallback team search also failed:', fallbackError);
        throw error;
      }
    }
  }

  /**
   * Get team details including channels
   */
  async getTeamDetails(teamId) {
    const client = await this.ensureInitialized();
    
    try {
      const [team, channels] = await Promise.all([
        withGraphRetry(() => client.api(`/teams/${teamId}`).get()),
        withGraphRetry(() => client.api(`/teams/${teamId}/channels`).get())
      ]);
      
      return {
        ...team,
        channels: channels.value || []
      };
    } catch (error) {
      console.error(`Error getting team details for ${teamId}:`, error);
      throw error;
    }
  }

  /**
   * Get team members
   */
  async getTeamMembers(teamId) {
    const client = await this.ensureInitialized();
    
    try {
      const members = await withGraphRetry(() => 
        client.api(`/teams/${teamId}/members`).get()
      );
      return members.value || [];
    } catch (error) {
      console.error(`Error getting team members for ${teamId}:`, error);
      throw error;
    }
  }

  /**
   * Get recent messages from a team channel
   */
  async getChannelMessages(teamId, channelId, limit = 20) {
    const client = await this.ensureInitialized();
    
    try {
      // Note: OrderBy is not supported for channel messages, messages come in chronological order
      const messages = await withGraphRetry(() => 
        client.api(`/teams/${teamId}/channels/${channelId}/messages`)
          .top(limit)
          .get()
      );
      // Reverse to get most recent first (if needed)
      const messagesList = messages.value || [];
      return messagesList.reverse(); // Most recent first
    } catch (error) {
      console.error(`Error getting messages for team ${teamId}, channel ${channelId}:`, error);
      throw error;
    }
  }
}

module.exports = { 
  graphClient, 
  TeamsGraphClient: new TeamsGraphClient()
};
