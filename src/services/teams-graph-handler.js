'use strict';

const { TeamsGraphClient } = require('./graph-client');
const { AgentOrchestrator } = require('./agent-orchestrator');

/**
 * Teams Graph API Message Handler
 * SINGLE CHANNEL MONITOR: Only processes messages from one specific Teams channel
 * All other Teams messages are ignored immediately after filtering
 */
class TeamsGraphHandler {
  constructor() {
    this.graphClient = TeamsGraphClient;
    this.orchestrator = new AgentOrchestrator();
    this.subscriptions = new Map(); // Track active subscriptions
    this.processedMessages = new Set(); // Prevent duplicate processing
    this.subscriptionTimers = new Map(); // Timers for renewals

    // *** SINGLE CHANNEL CONFIGURATION ***
    // Only messages from this specific channel will be processed
    this.TARGET_TEAM_ID = '8633b1ff-bbab-42c6-9026-6f9dab00b606';
    this.TARGET_CHANNEL_ID = '19:rzFMJzramEXBIlkekSKjFum_KazxOmh_vn8lcA1hySM1@thread.tacv2';
    this.TARGET_CHANNEL_NAME = 'TropicAI'; // For logging purposes

    // Validate configuration on startup
    this.validateConfiguration();
  }

  /**
   * Validate required configuration
   */
  validateConfiguration() {
    if (!this.TARGET_TEAM_ID || !this.TARGET_CHANNEL_ID) {
      throw new Error('TARGET_TEAM_ID and TARGET_CHANNEL_ID must be configured');
    }
    console.log(`[TeamsGraphHandler] Monitoring channel: ${this.TARGET_CHANNEL_NAME} (${this.TARGET_CHANNEL_ID})`);
  }

  /**
   * Handle incoming webhook notification from Microsoft Graph
   */
  async handleWebhookNotification(notification) {
    console.log('Received Graph webhook notification:', JSON.stringify(notification, null, 2));

    try {
      // Validate notification
      if (!this.validateNotification(notification)) {
        console.warn('Invalid notification received');
        return;
      }

      // Extract message information
      const { resource, changeType } = notification;
      
      if (changeType === 'created') {
        await this.handleNewMessage(resource);
      }
    } catch (error) {
      console.error('Error handling webhook notification:', error);
    }
  }

  /**
   * Handle a new Teams message - SINGLE CHANNEL MONITORING
   * Immediately filters out all messages not from the target channel
   */
  async handleNewMessage(resourcePath) {
    try {
      // Parse resource path to determine message type and location
      const messageInfo = this.parseResourcePath(resourcePath);

      if (!messageInfo) {
        console.warn('Could not parse resource path:', resourcePath);
        return;
      }

      // *** EARLY FILTER: SINGLE CHANNEL ONLY ***
      // Reject 99.9% of Teams messages immediately at this step
      if (messageInfo.teamId !== this.TARGET_TEAM_ID ||
          messageInfo.channelId !== this.TARGET_CHANNEL_ID) {

        // Silent ignore - don't log every rejected message to avoid spam
        // Uncomment below line only for debugging if needed:
        // console.log(`[FILTER] Ignoring non-${this.TARGET_CHANNEL_NAME} message`);
        return;
      }

      console.log(`✅ ${this.TARGET_CHANNEL_NAME} channel message detected - processing...`);
      console.log('Message resource:', resourcePath);

      // Get the actual message content
      const message = await this.getMessageFromResource(messageInfo);
      
      if (!message || this.isFromBot(message)) {
        // Skip messages from the bot itself to prevent loops
        console.log('Skipping bot message or invalid message');
        return;
      }

      // Check if we've already processed this message
      if (this.processedMessages.has(message.id)) {
        console.log('Message already processed:', message.id);
        return;
      }

      this.processedMessages.add(message.id);

      // Clean up old processed messages (keep last 1000)
      if (this.processedMessages.size > 1000) {
        const messagesToRemove = Array.from(this.processedMessages).slice(0, 100);
        messagesToRemove.forEach(id => this.processedMessages.delete(id));
      }

      // Process target channel message and generate response
      await this.processTargetChannelMessage(message, messageInfo);

    } catch (error) {
      console.error('Error handling new message:', error);
    }
  }

  /**
   * Process message from target channel and auto-reply
   */
  async processTargetChannelMessage(message, messageInfo) {
    try {
      console.log(`🤖 Processing ${this.TARGET_CHANNEL_NAME} message:`, {
        from: message.from?.user?.displayName,
        content: message.body?.content?.substring(0, 100) + '...'
      });

      // Process message through agent orchestrator
      const context = {
        messageId: message.id,
        channelId: messageInfo.channelId,
        teamId: messageInfo.teamId,
        userId: message.from?.user?.id,
        userDisplayName: message.from?.user?.displayName,
        messageText: message.body?.content || message.subject,
        timestamp: message.createdDateTime,
        isFromTargetChannel: true
      };

      // Get AI response
      const response = await this.orchestrator.processMessage(context);

      if (response && response.text) {
        // Send reply back to target channel
        await this.sendChannelReply(response.text, message.from?.user?.displayName);
        console.log(`✅ Auto-reply sent to ${this.TARGET_CHANNEL_NAME} channel`);
      }

    } catch (error) {
      console.error(`Error processing ${this.TARGET_CHANNEL_NAME} message:`, error);

      // Send error message back to channel
      await this.sendChannelReply(
        `❌ Sorry, I encountered an error processing your message. Please try again.`,
        message.from?.user?.displayName
      );
    }
  }

  /**
   * Send reply message to target channel
   */
  async sendChannelReply(text, replyToUser = null) {
    try {
      const client = await this.graphClient.ensureInitialized();

      const replyText = replyToUser ?
        `@${replyToUser}: ${text}` :
        text;

      const messageBody = {
        body: {
          contentType: 'html',
          content: `<div>${replyText}</div>`
        }
      };

      const response = await client
        .api(`/teams/${this.TARGET_TEAM_ID}/channels/${this.TARGET_CHANNEL_ID}/messages`)
        .post(messageBody);

      console.log(`📤 Reply sent to ${this.TARGET_CHANNEL_NAME}:`, response.id);
      return response;

    } catch (error) {
      console.error(`Error sending ${this.TARGET_CHANNEL_NAME} reply:`, error);
      throw error;
    }
  }

  /**
   * Process message through the agent system (legacy method)
   */
  async processMessage(message, messageInfo) {
    try {
      // Create context for the message
      const context = {
        messageId: message.id,
        chatId: messageInfo.chatId,
        channelId: messageInfo.channelId,
        teamId: messageInfo.teamId,
        userId: message.from?.user?.id,
        userDisplayName: message.from?.user?.displayName,
        messageType: messageInfo.type,
        timestamp: message.createdDateTime
      };

      console.log('Processing message with context:', context);

      // Extract text content from message
      const messageText = this.extractMessageText(message);
      
      if (!messageText) {
        console.log('No text content found in message');
        return;
      }

      // Skip if message is too short or appears to be a system message
      if (messageText.length < 2) {
        return;
      }

      // Process through agent orchestrator
      const response = await this.orchestrator.processMessage(messageText, context);

      if (response && response.response) {
        // Send response back to Teams
        await this.sendResponse(response.response, messageInfo);
      }

    } catch (error) {
      console.error('Error processing message:', error);
      
      // Send error response
      try {
        await this.sendResponse(
          "I encountered an error processing your message. Please try again.",
          messageInfo
        );
      } catch (sendError) {
        console.error('Error sending error response:', sendError);
      }
    }
  }

  /**
   * Send response back to Teams
   */
  async sendResponse(responseText, messageInfo) {
    try {
      if (messageInfo.type === 'chat') {
        // Send to chat
        await this.graphClient.sendMessage(messageInfo.chatId, responseText);
        console.log('Response sent to chat:', messageInfo.chatId);
      } else if (messageInfo.type === 'channel') {
        // Send to channel
        await this.graphClient.sendChannelMessage(
          messageInfo.teamId, 
          messageInfo.channelId, 
          responseText
        );
        console.log('Response sent to channel:', messageInfo.channelId);
      }
    } catch (error) {
      console.error('Error sending response:', error);
    }
  }

  /**
   * Parse Graph API resource path to extract message location info
   */
  parseResourcePath(resourcePath) {
    // Examples:
    // chats('{chatId}')/messages('{messageId}')
    // teams('{teamId}')/channels('{channelId}')/messages('{messageId}')

    const chatMatch = resourcePath.match(/^chats\('([^']+)'\)\/messages\('([^']+)'\)$/);
    if (chatMatch) {
      return {
        type: 'chat',
        chatId: chatMatch[1],
        messageId: chatMatch[2]
      };
    }

    const channelMatch = resourcePath.match(/^teams\('([^']+)'\)\/channels\('([^']+)'\)\/messages\('([^']+)'\)$/);
    if (channelMatch) {
      return {
        type: 'channel',
        teamId: channelMatch[1],
        channelId: channelMatch[2],
        messageId: channelMatch[3]
      };
    }

    return null;
  }

  /**
   * Get message content from Graph API
   */
  async getMessageFromResource(messageInfo) {
    try {
      if (messageInfo.type === 'chat') {
        return await this.graphClient.getChatMessageById(
          messageInfo.chatId,
          messageInfo.messageId
        );
      } else if (messageInfo.type === 'channel') {
        return await this.graphClient.getChannelMessageById(
          messageInfo.teamId,
          messageInfo.channelId,
          messageInfo.messageId
        );
      }
    } catch (error) {
      console.error('Error getting message from resource:', error);
      return null;
    }
  }

  /**
   * Extract text content from a Teams message
   */
  extractMessageText(message) {
    if (!message || !message.body) {
      return '';
    }

    // Handle different content types
    if (message.body.contentType === 'text') {
      return message.body.content;
    } else if (message.body.contentType === 'html') {
      // Strip HTML tags for processing
      return message.body.content.replace(/<[^>]*>/g, '').trim();
    }

    return message.body.content || '';
  }

  /**
   * Check if message is from the bot itself
   */
  isFromBot(message) {
    if (!message.from || !message.from.application) {
      return false;
    }

    // Check if the message is from our app
    const appId = process.env.AZURE_CLIENT_ID;
    return message.from.application.id === appId;
  }

  /**
   * Validate incoming webhook notification
   */
  validateNotification(notification) {
    return notification && 
           notification.resource && 
           notification.changeType &&
           notification.clientState === 'teams-claude-bot-subscription';
  }

  /**
   * Create subscriptions for Teams chats and channels
   * NOTE: Subscriptions cover all Teams but filtering happens in handleNewMessage()
   */
  async subscribeToMessages(notificationUrl) {
    try {
      console.log('Creating Graph API subscriptions for TropicAI monitoring...');

      // Subscribe to chat messages
      const chatSubscription = await this.graphClient.createMessageSubscription(
        notificationUrl,
        '/chats/getAllMessages'
      );

      console.log('Chat subscription created:', chatSubscription.id);
      this.subscriptions.set('chats', chatSubscription);
      this.scheduleRenewal('chats');

      // Subscribe to channel messages  
      const channelSubscription = await this.graphClient.createMessageSubscription(
        notificationUrl,
        '/teams/getAllMessages'
      );

      console.log('Channel subscription created:', channelSubscription.id);
      this.subscriptions.set('channels', channelSubscription);
      this.scheduleRenewal('channels');

      return {
        chatSubscription: chatSubscription.id,
        channelSubscription: channelSubscription.id
      };

    } catch (error) {
      console.error('Error creating subscriptions:', error);
      throw error;
    }
  }

  /**
   * Get active subscriptions
   */
  getActiveSubscriptions() {
    return Array.from(this.subscriptions.entries()).map(([type, sub]) => ({
      type,
      id: sub.id,
      resource: sub.resource,
      expirationDateTime: sub.expirationDateTime
    }));
  }

  /**
   * Schedule renewal for a subscription type ('chats' or 'channels')
   */
  scheduleRenewal(type) {
    const sub = this.subscriptions.get(type);
    if (!sub || !sub.expirationDateTime) return;

    // Clear any existing timer
    const existing = this.subscriptionTimers.get(type);
    if (existing) clearTimeout(existing);

    const expiresAt = new Date(sub.expirationDateTime).getTime();
    const renewOffsetMs = 5 * 60 * 1000; // renew 5 minutes early
    const delay = Math.max(expiresAt - Date.now() - renewOffsetMs, 60 * 1000);

    const timer = setTimeout(async () => {
      try {
        console.log(`[Subscriptions] Renewing ${type} subscription ${sub.id}...`);
        const renewed = await this.graphClient.renewSubscription(sub.id);
        // Update local cache and reschedule
        const updated = { ...sub, expirationDateTime: renewed.expirationDateTime };
        this.subscriptions.set(type, updated);
        console.log(`[Subscriptions] ${type} renewed until ${renewed.expirationDateTime}`);
        this.scheduleRenewal(type);
      } catch (e) {
        console.error(`[Subscriptions] Failed to renew ${type} subscription:`, e);
      }
    }, delay);

    this.subscriptionTimers.set(type, timer);
  }
}

module.exports = { TeamsGraphHandler };
