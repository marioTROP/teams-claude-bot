'use strict';

const express = require('express');
const { BotFrameworkAdapter, TurnContext } = require('botbuilder');
const { TeamsBot } = require('../services/teams-bot');

const teamsBotRouter = express.Router();

// Create adapter with error handler
const adapter = new BotFrameworkAdapter({
  appId: process.env.MICROSOFT_APP_ID,
  appPassword: process.env.MICROSOFT_APP_PASSWORD
});

// Error handler
adapter.onTurnError = async (context, error) => {
  console.error('[BotFramework] Error:', error);
  
  // Send error message to user
  try {
    await context.sendActivity('Sorry, an error occurred while processing your message.');
    await context.sendActivity('Please try again or contact support if the issue persists.');
  } catch (err) {
    console.error('[BotFramework] Failed to send error message:', err);
  }
};

// Create bot instance
const conversationReferences = {};
const bot = new TeamsBot(conversationReferences);

/**
 * Main messaging endpoint for Bot Framework
 * Handles all incoming activities from Teams
 */
teamsBotRouter.post('/messages', async (req, res) => {
  try {
    // Process activity with Bot Framework adapter
    await adapter.processActivity(req, res, async (context) => {
      // Route activity to bot
      await bot.run(context);
    });
  } catch (error) {
    console.error('[TeamsBotRouter] Error processing activity:', error);
    res.status(500).send('Internal server error');
  }
});

/**
 * Send proactive message endpoint
 * Allows sending messages to existing conversations
 */
teamsBotRouter.post('/proactive', async (req, res) => {
  try {
    const { conversationId, message } = req.body;
    
    if (!conversationId || !message) {
      return res.status(400).json({ 
        error: 'conversationId and message are required' 
      });
    }

    await bot.sendProactiveMessage(conversationId, message, adapter);
    
    res.status(200).json({ 
      success: true,
      message: 'Proactive message sent' 
    });
  } catch (error) {
    console.error('[TeamsBotRouter] Error sending proactive message:', error);
    res.status(500).json({ 
      error: 'Failed to send proactive message' 
    });
  }
});

/**
 * Get active conversations endpoint
 * Returns list of active conversation IDs
 */
teamsBotRouter.get('/conversations', (req, res) => {
  try {
    const conversations = Object.keys(conversationReferences);
    res.status(200).json({ 
      conversations,
      count: conversations.length 
    });
  } catch (error) {
    console.error('[TeamsBotRouter] Error getting conversations:', error);
    res.status(500).json({ 
      error: 'Failed to get conversations' 
    });
  }
});

/**
 * Health check endpoint for Bot Framework integration
 */
teamsBotRouter.get('/health', (req, res) => {
  const health = {
    status: 'healthy',
    botFramework: {
      configured: !!(process.env.MICROSOFT_APP_ID && process.env.MICROSOFT_APP_PASSWORD),
      appId: process.env.MICROSOFT_APP_ID ? 'configured' : 'missing',
      appPassword: process.env.MICROSOFT_APP_PASSWORD ? 'configured' : 'missing'
    },
    activeConversations: Object.keys(conversationReferences).length,
    uptime: process.uptime()
  };
  
  res.status(200).json(health);
});

module.exports = { teamsBotRouter };