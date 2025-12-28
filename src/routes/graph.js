'use strict';

const express = require('express');
const { graphClient } = require('../services/graph-client');
const { TeamsGraphHandler } = require('../services/teams-graph-handler');
const { createRateLimiter } = require('../middleware/rate-limit');
const { validate, validationSchemas, sanitizeBody } = require('../middleware/validation');
const { apiKeyAuth, bearerAuth } = require('../middleware/auth');
const Joi = require('joi');
const graphRouter = express.Router();
const baseUrl = process.env.PUBLIC_BASE_URL || '';

// Initialize Graph handler
const graphHandler = new TeamsGraphHandler();

// Optional rate limiting for user-initiated endpoints (not applied to /notifications)
const rateLimitEnabled = String(process.env.RATE_LIMIT_ENABLED || 'true').toLowerCase() === 'true';
const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS || 60000);
const maxReq = Number(process.env.RATE_LIMIT_MAX_REQUESTS || 100);
const graphRateLimiter = rateLimitEnabled ? createRateLimiter({ windowMs, max: maxReq }) : (req, res, next) => next();

// Graph webhook validation: echo back validationToken as plain text
// Microsoft Graph sends validation as GET with query param
graphRouter.get('/notifications', (req, res) => {
  const { validationToken } = req.query;
  if (validationToken) {
    console.log('Webhook validation request received, token:', validationToken.substring(0, 10) + '...');
    // Must return plain text with 200 status
    return res.status(200).type('text/plain').send(validationToken);
  }
  return res.status(400).json({ error: 'missing_validationToken' });
});

// Graph webhook notifications receiver
graphRouter.post('/notifications', async (req, res) => {
  // Check if this is a validation request in POST (some Graph APIs do this)
  const validationToken = req.query.validationToken || req.body?.validationToken;
  if (validationToken) {
    console.log('Webhook POST validation request received');
    return res.status(200).type('text/plain').send(validationToken);
  }
  
  // Acknowledge immediately; process async
  res.sendStatus(202);
  
  try {
    const notifications = req.body?.value || [];
    console.log('Graph notifications received:', notifications.length);
    
    // Process each notification asynchronously
    for (const notification of notifications) {
      setImmediate(() => {
        graphHandler.handleWebhookNotification(notification);
      });
    }
  } catch (e) {
    console.error('graph notifications error', e);
  }
});

// Example: send a channel message via Graph
graphRouter.post('/send-message', 
  apiKeyAuth,
  graphRateLimiter, 
  sanitizeBody,
  validate(validationSchemas.sendMessage),
  async (req, res) => {
  try {
    const { teamId, channelId, text } = req.body || {};
    const client = await graphClient();
    const maxLen = Number(process.env.MAX_RESPONSE_LENGTH || 4000);
    const safeText = String(text).slice(0, maxLen);
    const response = await client
      .api(`/teams/${teamId}/channels/${channelId}/messages`)
      .post({ body: { contentType: 'text', content: safeText } });
    return res.status(201).json(response);
  } catch (e) {
    // Log error securely without exposing stack trace
    console.error('Graph send-message error:', e.message);
    return res.status(500).json({ 
      error: 'internal_error',
      message: 'Failed to send message via Graph API' 
    });
  }
});

// Create Teams message subscriptions using the handler
graphRouter.post('/subscribe', 
  apiKeyAuth,
  async (req, res) => {
  try {
    if (!baseUrl) {
      return res.status(500).json({ error: 'PUBLIC_BASE_URL not set' });
    }
    
    const notificationUrl = `${baseUrl}/api/graph/notifications`;
    const subscriptions = await graphHandler.subscribeToMessages(notificationUrl);
    
    return res.status(201).json({
      success: true,
      subscriptions,
      notificationUrl
    });
  } catch (e) {
    // Log error securely
    console.error('Teams subscription error:', e.message);
    return res.status(500).json({ 
      error: 'subscription_failed',
      message: 'Failed to create subscription' 
    });
  }
});

// Get active subscriptions
graphRouter.get('/subscriptions', 
  apiKeyAuth,
  (req, res) => {
  try {
    const activeSubscriptions = graphHandler.getActiveSubscriptions();
    return res.status(200).json({
      subscriptions: activeSubscriptions,
      count: activeSubscriptions.length
    });
  } catch (e) {
    // Log error securely
    console.error('Get subscriptions error:', e.message);
    return res.status(500).json({ 
      error: 'internal_error',
      message: 'Failed to retrieve subscriptions' 
    });
  }
});

// Create a custom Graph subscription (legacy endpoint)
graphRouter.post('/subscriptions', 
  apiKeyAuth,
  sanitizeBody,
  async (req, res) => {
  try {
    const { resource, expirationMinutes } = req.body || {};
    if (!resource) {
      return res.status(400).json({ error: 'resource required' });
    }
    if (!baseUrl) {
      return res.status(500).json({ error: 'PUBLIC_BASE_URL not set' });
    }
    const client = await graphClient();
    const expirationDateTime = new Date(Date.now() + (expirationMinutes || 55) * 60 * 1000)
      .toISOString();
    const body = {
      changeType: 'created,updated',
      notificationUrl: `${baseUrl}/api/graph/notifications`,
      resource,
      expirationDateTime,
    };
    const response = await client.api('/subscriptions').post(body);
    return res.status(201).json(response);
  } catch (e) {
    // Log error securely
    console.error('Graph subscription error:', e.message);
    return res.status(500).json({ 
      error: 'internal_error',
      message: 'Failed to create subscription' 
    });
  }
});

// Teams discovery and search endpoints
// Get all teams
graphRouter.get('/teams', 
  apiKeyAuth,
  async (req, res) => {
  try {
    const teams = await graphHandler.graphClient.getAllTeams();
    return res.json({
      teams: teams.map(team => ({
        id: team.id,
        displayName: team.displayName,
        description: team.description,
        webUrl: team.webUrl
      })),
      count: teams.length
    });
  } catch (e) {
    console.error('Get teams error:', e.message);
    return res.status(500).json({ 
      error: 'internal_error',
      message: 'Failed to get teams' 
    });
  }
});

// Search teams
graphRouter.get('/teams/search', 
  apiKeyAuth,
  async (req, res) => {
  try {
    const { q: query } = req.query;
    if (!query) {
      return res.status(400).json({ error: 'query parameter "q" is required' });
    }

    const teams = await graphHandler.graphClient.searchTeams(query);
    return res.json({
      query,
      teams: teams.map(team => ({
        id: team.id,
        displayName: team.displayName,
        description: team.description,
        webUrl: team.webUrl
      })),
      count: teams.length
    });
  } catch (e) {
    console.error('Search teams error:', e.message);
    return res.status(500).json({ 
      error: 'internal_error',
      message: 'Failed to search teams' 
    });
  }
});

// Get team details with channels
graphRouter.get('/teams/:teamId', 
  apiKeyAuth,
  async (req, res) => {
  try {
    const { teamId } = req.params;
    const teamDetails = await graphHandler.graphClient.getTeamDetails(teamId);
    return res.json({
      team: {
        id: teamDetails.id,
        displayName: teamDetails.displayName,
        description: teamDetails.description,
        webUrl: teamDetails.webUrl,
        channels: teamDetails.channels.map(channel => ({
          id: channel.id,
          displayName: channel.displayName,
          description: channel.description,
          webUrl: channel.webUrl,
          membershipType: channel.membershipType
        }))
      }
    });
  } catch (e) {
    console.error('Get team details error:', e.message);
    return res.status(500).json({ 
      error: 'internal_error',
      message: 'Failed to get team details' 
    });
  }
});

// Get team members
graphRouter.get('/teams/:teamId/members', 
  apiKeyAuth,
  async (req, res) => {
  try {
    const { teamId } = req.params;
    const members = await graphHandler.graphClient.getTeamMembers(teamId);
    return res.json({
      teamId,
      members: members.map(member => ({
        id: member.id,
        displayName: member.displayName,
        email: member.email,
        roles: member.roles
      })),
      count: members.length
    });
  } catch (e) {
    console.error('Get team members error:', e.message);
    return res.status(500).json({ 
      error: 'internal_error',
      message: 'Failed to get team members' 
    });
  }
});

// Get channel messages
graphRouter.get('/teams/:teamId/channels/:channelId/messages', 
  apiKeyAuth,
  async (req, res) => {
  try {
    const { teamId, channelId } = req.params;
    const { limit = 20 } = req.query;
    const messages = await graphHandler.graphClient.getChannelMessages(teamId, channelId, parseInt(limit));
    return res.json({
      teamId,
      channelId,
      messages: messages.map(message => ({
        id: message.id,
        subject: message.subject,
        body: message.body?.content?.substring(0, 200) + (message.body?.content?.length > 200 ? '...' : ''),
        from: message.from?.user?.displayName,
        createdDateTime: message.createdDateTime
      })),
      count: messages.length
    });
  } catch (e) {
    console.error('Get channel messages error:', e.message);
    return res.status(500).json({ 
      error: 'internal_error',
      message: 'Failed to get channel messages' 
    });
  }
});

// TropicAI channel monitoring endpoints
const TROPICAI_TEAM_ID = '8633b1ff-bbab-42c6-9026-6f9dab00b606';
const TROPICAI_CHANNEL_ID = '19:rzFMJzramEXBIlkekSKjFum_KazxOmh_vn8lcA1hySM1@thread.tacv2';

// Get TropicAI channel messages
graphRouter.get('/tropicai/messages', 
  apiKeyAuth,
  async (req, res) => {
  try {
    const { limit = 10 } = req.query;
    const messages = await graphHandler.graphClient.getChannelMessages(
      TROPICAI_TEAM_ID, 
      TROPICAI_CHANNEL_ID, 
      parseInt(limit)
    );
    return res.json({
      channel: 'TropicAI',
      teamId: TROPICAI_TEAM_ID,
      channelId: TROPICAI_CHANNEL_ID,
      messages: messages.map(message => ({
        id: message.id,
        subject: message.subject,
        body: message.body?.content,
        from: message.from?.user?.displayName,
        createdDateTime: message.createdDateTime,
        importance: message.importance,
        reactions: message.reactions?.length || 0
      })),
      count: messages.length
    });
  } catch (e) {
    console.error('Get TropicAI messages error:', e.message);
    return res.status(500).json({ 
      error: 'internal_error',
      message: 'Failed to get TropicAI channel messages' 
    });
  }
});

// Send message to TropicAI channel
graphRouter.post('/tropicai/message', 
  apiKeyAuth,
  sanitizeBody,
  validate(Joi.object({
    text: Joi.string().max(10000).required(),
    subject: Joi.string().max(255).optional()
  })),
  async (req, res) => {
  try {
    const { text, subject } = req.body;
    const client = await graphClient();
    const maxLen = Number(process.env.MAX_RESPONSE_LENGTH || 4000);
    const safeText = String(text).slice(0, maxLen);
    
    const messageBody = {
      body: { 
        contentType: 'html', 
        content: `<div>${safeText}</div>` 
      }
    };
    
    if (subject) {
      messageBody.subject = subject;
    }
    
    const response = await client
      .api(`/teams/${TROPICAI_TEAM_ID}/channels/${TROPICAI_CHANNEL_ID}/messages`)
      .post(messageBody);
      
    return res.status(201).json({
      success: true,
      messageId: response.id,
      channel: 'TropicAI',
      createdDateTime: response.createdDateTime
    });
  } catch (e) {
    console.error('Send TropicAI message error:', e.message);
    return res.status(500).json({ 
      error: 'internal_error',
      message: 'Failed to send message to TropicAI channel' 
    });
  }
});

module.exports = { graphRouter };
