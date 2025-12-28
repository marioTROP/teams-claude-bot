'use strict';

const express = require('express');
const crypto = require('crypto');
const { sendToTeamsIncomingWebhook } = require('../services/teams-webhook');
const { processDocument } = require('../services/document-processor');
const { validate, validationSchemas, sanitizeBody } = require('../middleware/validation');
const { apiKeyAuth } = require('../middleware/auth');
const { MLXClient } = require('../services/mlx-client');
const { AzureFoundryClient } = require('../services/azure-foundry-client');

const teamsRouter = express.Router();
const mlxClient = new MLXClient();
const azureFoundryClient = new AzureFoundryClient();

function verifyOutgoingWebhookSignature(req) {
  const secret = process.env.TEAMS_OUTGOING_WEBHOOK_SECRET;
  if (!secret) {
    console.error('TEAMS_OUTGOING_WEBHOOK_SECRET not configured - rejecting webhook');
    return false; // Fail closed if not configured
  }
  const body = JSON.stringify(req.body || {});
  const signature = req.get('Authorization') || '';
  const hmac = crypto.createHmac('sha256', Buffer.from(secret, 'base64'));
  hmac.update(body, 'utf8');
  const expected = `HMAC ${hmac.digest('base64')}`;
  return crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

// Endpoint for Teams Outgoing Webhook (optional)
teamsRouter.post('/webhook', 
  sanitizeBody,
  validate(validationSchemas.webhookPayload),
  async (req, res) => {
  try {
    if (!verifyOutgoingWebhookSignature(req)) {
      return res.status(401).send('invalid signature');
    }

    const { text, attachments } = req.body || {};

    // Log webhook activity (without sensitive data)
    console.log('Teams webhook received from:', req.ip, 'type:', req.body?.type);

    // Route to appropriate AI service
    let responseText;
    if (attachments && attachments.length > 0) {
      // Process documents
      const result = await processDocument({ text, attachments });
      responseText = result?.summary || 'Document processed.';
    } else if (text) {
      // Try Azure Foundry first (Tropical primary), fallback to MLX
      let result;
      if (azureFoundryClient.enabled) {
        result = await azureFoundryClient.processTeamsMessage(text);
        if (!result.success) {
          console.log('[Teams] Azure Foundry failed, falling back to MLX');
          result = await mlxClient.processTeamsMessage(text);
        }
      } else {
        result = await mlxClient.processTeamsMessage(text);
      }
      responseText = result.success ? result.message : 'Sorry, I encountered an error.';
    } else {
      responseText = 'No message or attachment received.';
    }

    // Respond per Outgoing Webhook format
    return res.status(200).json({
      type: 'message',
      text: responseText,
    });
  } catch (e) {
    // Log error securely without exposing stack trace
    console.error('Teams webhook error:', e.message);
    return res.status(500).json({ 
      error: 'internal_error',
      message: 'Failed to process webhook request'
    });
  }
});

// Simple route to send a message to an Incoming Webhook connector URL
teamsRouter.post('/notify', 
  apiKeyAuth,
  sanitizeBody,
  validate(validationSchemas.teamsNotify),
  async (req, res) => {
    try {
      const { title, text, sections } = req.body || {};
      await sendToTeamsIncomingWebhook({ title, text, sections });
      return res.status(202).json({ ok: true });
    } catch (e) {
      // Log error securely without exposing stack trace
      console.error('Teams notify error:', e.message);
      return res.status(500).json({ 
        error: 'internal_error',
        message: 'Failed to send notification'
      });
    }
  });

module.exports = { teamsRouter };

