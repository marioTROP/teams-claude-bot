'use strict';

const { TeamsActivityHandler, CardFactory, MessageFactory, TurnContext } = require('botbuilder');
const { DocumentProcessor } = require('./document-processor');
const { orchestrator } = require('./agent-orchestrator');
const {
  createDocumentExtractionCard,
  createExtractionErrorCard,
  createBatchHeaderCard,
  createBatchSummaryCard,
} = require('../cards');

/**
 * Teams Bot implementation with Bot Framework
 * Handles Teams-specific activities and conversations
 *
 * Extended with maritime document processing:
 * - Auto-detects file attachments
 * - Routes to Magellan AI extraction
 * - Displays Adaptive Cards with results
 * - Handles approve/reject/edit actions
 */
class TeamsBot extends TeamsActivityHandler {
  constructor(conversationReferences = {}) {
    super();

    this.conversationReferences = conversationReferences;
    this.documentProcessor = new DocumentProcessor();
    this.activeConversations = new Map();

    // Track batch processing state for card updates
    this.activeBatches = new Map();
    
    // Handle incoming messages
    this.onMessage(async (context, next) => {
      await this.handleMessage(context);
      await next();
    });

    // Handle members added to conversation
    this.onMembersAdded(async (context, next) => {
      await this.handleMembersAdded(context);
      await next();
    });

    // Handle Teams-specific events
    this.onTeamsChannelCreated(async (channelInfo, teamInfo, context, next) => {
      await context.sendActivity(`Channel ${channelInfo.name} was created in team ${teamInfo.name}`);
      await next();
    });

    this.onTeamsChannelDeleted(async (channelInfo, teamInfo, context, next) => {
      await context.sendActivity(`Channel ${channelInfo.name} was deleted from team ${teamInfo.name}`);
      await next();
    });

    this.onTeamsTeamRenamed(async (teamInfo, context, next) => {
      await context.sendActivity(`Team was renamed to ${teamInfo.name}`);
      await next();
    });

    // Handle reactions
    this.onReactionsAdded(async (context, next) => {
      await this.handleReactionsAdded(context);
      await next();
    });

    this.onReactionsRemoved(async (context, next) => {
      await this.handleReactionsRemoved(context);
      await next();
    });

    // Handle Adaptive Card invoke actions (for Action.Submit)
    this.onInvokeActivity = async (context) => {
      const activity = context.activity;

      // Handle adaptive card action invoke
      if (activity.name === 'adaptiveCard/action') {
        await this.onAdaptiveCardSubmit(context);
        return { status: 200 };
      }

      // Handle message submit actions (Action.Submit without invoke)
      if (activity.value && activity.value.action) {
        await this.onAdaptiveCardSubmit(context);
        return { status: 200 };
      }

      return { status: 200 };
    };
  }

  /**
   * Handle incoming messages
   * Detects file attachments and routes to document processing
   * @param {TurnContext} context - Bot Framework context
   */
  async handleMessage(context) {
    try {
      // Store conversation reference
      this.addConversationReference(context.activity);

      const text = context.activity.text || '';
      const attachments = context.activity.attachments || [];
      const conversationId = context.activity.conversation.id;
      const userId = context.activity.from.id;
      const userName = context.activity.from.name;
      const messageId = context.activity.id;

      console.log(`[TeamsBot] Message from ${userName}: ${text.substring(0, 100)}`);

      // Filter out HTML and Adaptive Card attachments - keep only file uploads
      const fileAttachments = attachments.filter(a =>
        a.contentType &&
        !a.contentType.startsWith('text/html') &&
        !a.contentType.startsWith('application/vnd.microsoft.card')
      );

      // Handle file attachments - route to document processing
      if (fileAttachments.length > 0) {
        console.log(`[TeamsBot] Detected ${fileAttachments.length} file attachment(s)`);

        // Send typing indicator during processing
        await context.sendActivity({ type: 'typing' });

        const teamsContext = {
          userId,
          userName,
          conversationId,
          messageId,
        };

        if (fileAttachments.length === 1) {
          // Single document flow
          await this.processSingleDocument(fileAttachments[0], context, teamsContext);
        } else {
          // Batch flow (multiple documents)
          await this.processBatchDocuments(fileAttachments, context, teamsContext);
        }
        return;
      }

      // Handle commands
      if (text.startsWith('/')) {
        await this.handleCommand(context, text);
        return;
      }

      // Send typing indicator
      await context.sendActivity({ type: 'typing' });

      // Process message with agent orchestrator
      const result = await orchestrator.processMessage(
        { text, attachments },
        {
          userId,
          conversationId,
          userName,
          hasAttachment: attachments.some(a =>
            a.contentType && !a.contentType.startsWith('application/vnd.microsoft.card')
          )
        }
      );

      if (result.success) {
        // Send agent response
        const responseText = result.response.content || result.response;

        // Add agent attribution
        const attribution = `\n\n_Response from ${result.metadata.agentName} (${Math.round(result.metadata.responseTime)}ms)_`;

        await context.sendActivity(MessageFactory.text(responseText + attribution));
      } else {
        await context.sendActivity(
          MessageFactory.text(`Sorry, I encountered an error: ${result.error}`)
        );
      }

    } catch (error) {
      console.error('[TeamsBot] Error handling message:', error);
      await context.sendActivity(
        MessageFactory.text('Sorry, I encountered an error processing your message. Please try again.')
      );
    }
  }

  // ===========================================================================
  // DOCUMENT PROCESSING - Single & Batch
  // ===========================================================================

  /**
   * Process a single document attachment
   * Downloads, analyzes with Magellan, and displays extraction card
   *
   * @param {Object} attachment - Teams file attachment
   * @param {TurnContext} context - Bot Framework context
   * @param {Object} teamsContext - Teams metadata (userId, conversationId, etc.)
   */
  async processSingleDocument(attachment, context, teamsContext) {
    const filename = attachment.name || 'document';
    console.log(`[TeamsBot] Processing single document: ${filename}`);

    try {
      // Check if this is a maritime document
      if (!this.documentProcessor.isMaritimeDocument(attachment.contentType, filename)) {
        await context.sendActivity(
          MessageFactory.text(`I can analyze PDF, JPEG, PNG, and TIFF documents. "${filename}" appears to be a different format.`)
        );
        return;
      }

      // Send status message
      await context.sendActivity(
        MessageFactory.text(`Analyzing "${filename}"...`)
      );

      // Process through Magellan API
      const result = await this.documentProcessor.processMaritimeDocument(attachment, teamsContext);

      if (result.success) {
        // Create and send extraction card
        const card = createDocumentExtractionCard({
          id: result.extractionId,
          documentType: result.documentType,
          confidence: result.confidence,
          fields: result.fields,
          filename: result.filename,
        });

        await context.sendActivity(MessageFactory.attachment(card));
      } else {
        // Send error card
        const errorCard = createExtractionErrorCard(filename, result.error);
        await context.sendActivity(MessageFactory.attachment(errorCard));
      }
    } catch (error) {
      console.error(`[TeamsBot] Single document processing failed:`, error);
      const errorCard = createExtractionErrorCard(filename, error.message);
      await context.sendActivity(MessageFactory.attachment(errorCard));
    }
  }

  /**
   * Process multiple document attachments in parallel
   * Shows progress header card, then individual result cards
   *
   * @param {Array} attachments - Array of Teams file attachments
   * @param {TurnContext} context - Bot Framework context
   * @param {Object} teamsContext - Teams metadata
   */
  async processBatchDocuments(attachments, context, teamsContext) {
    const total = attachments.length;
    console.log(`[TeamsBot] Processing batch of ${total} documents`);

    // Filter to only maritime documents
    const maritimeAttachments = attachments.filter(a =>
      this.documentProcessor.isMaritimeDocument(a.contentType, a.name)
    );

    if (maritimeAttachments.length === 0) {
      await context.sendActivity(
        MessageFactory.text(`None of the ${total} files are supported document formats (PDF, JPEG, PNG, TIFF).`)
      );
      return;
    }

    if (maritimeAttachments.length < total) {
      await context.sendActivity(
        MessageFactory.text(`Processing ${maritimeAttachments.length} of ${total} files (skipping unsupported formats)...`)
      );
    }

    // Send initial batch header card
    const batchId = `batch-${Date.now()}`;
    const headerCard = createBatchHeaderCard(maritimeAttachments.length, 0, [], batchId);
    const headerActivity = await context.sendActivity(MessageFactory.attachment(headerCard));

    // Store batch state for potential updates
    this.activeBatches.set(batchId, {
      headerActivityId: headerActivity.id,
      total: maritimeAttachments.length,
      completed: 0,
      results: [],
    });

    // Process all documents in parallel
    const batchResult = await this.documentProcessor.processMaritimeDocumentBatch(
      maritimeAttachments,
      teamsContext,
      async (completed, batchTotal, result) => {
        // Progress callback - could update header card here if Teams supports it
        console.log(`[TeamsBot] Batch progress: ${completed}/${batchTotal}`);
      }
    );

    // Update header card with final results
    const finalHeaderCard = createBatchHeaderCard(
      batchResult.total,
      batchResult.total,
      batchResult.results,
      batchId
    );

    // Try to update the header card (may not work in all Teams contexts)
    try {
      await context.updateActivity({
        id: headerActivity.id,
        type: 'message',
        attachments: [finalHeaderCard],
      });
    } catch (updateError) {
      // If update fails, send a new card
      console.warn(`[TeamsBot] Could not update header card, sending new one`);
      await context.sendActivity(MessageFactory.attachment(finalHeaderCard));
    }

    // Send individual result cards
    for (const result of batchResult.results) {
      if (result.success) {
        const card = createDocumentExtractionCard({
          id: result.extractionId,
          documentType: result.documentType,
          confidence: result.confidence,
          fields: result.fields,
          filename: result.filename,
        });
        await context.sendActivity(MessageFactory.attachment(card));
      } else {
        const errorCard = createExtractionErrorCard(result.filename, result.error);
        await context.sendActivity(MessageFactory.attachment(errorCard));
      }
    }

    // Clean up batch state
    this.activeBatches.delete(batchId);
  }

  // ===========================================================================
  // ADAPTIVE CARD ACTION HANDLERS
  // ===========================================================================

  /**
   * Handle Adaptive Card submit actions
   * Called when user clicks Approve, Reject, Edit, etc.
   *
   * @param {TurnContext} context - Bot Framework context
   */
  async onAdaptiveCardSubmit(context) {
    const value = context.activity.value || {};
    const action = value.action;
    const extractionId = value.extractionId;
    const userId = context.activity.from.id;
    const userName = context.activity.from.name;

    console.log(`[TeamsBot] Card action: ${action} for extraction ${extractionId} by ${userName}`);

    try {
      switch (action) {
        case 'approve':
          await this.handleApproveAction(context, extractionId, value);
          break;

        case 'reject':
          await this.handleRejectAction(context, extractionId, value);
          break;

        case 'edit':
          await this.handleEditAction(context, extractionId, value);
          break;

        case 'approve_all':
          await this.handleApproveAllAction(context, value);
          break;

        case 'reject_all':
          await this.handleRejectAllAction(context, value);
          break;

        case 'review_individual':
          // User wants to review each document - no action needed, cards already shown
          await context.sendActivity(
            MessageFactory.text('Please review each document card individually.')
          );
          break;

        case 'retry':
          await context.sendActivity(
            MessageFactory.text('Please re-upload the document to try again.')
          );
          break;

        case 'manual_upload':
          await context.sendActivity(
            MessageFactory.text('You can manually upload the document through the Tropical portal at https://portal.tropical.com')
          );
          break;

        default:
          console.warn(`[TeamsBot] Unknown card action: ${action}`);
          await context.sendActivity(
            MessageFactory.text(`Unknown action: ${action}`)
          );
      }
    } catch (error) {
      console.error(`[TeamsBot] Card action handler error:`, error);
      await context.sendActivity(
        MessageFactory.text(`Error processing action: ${error.message}`)
      );
    }
  }

  /**
   * Handle document approval
   * Submits extraction to Tropical API
   */
  async handleApproveAction(context, extractionId, value) {
    const documentType = value.documentType;
    const bookingNumber = value.bookingNumber;

    await context.sendActivity({ type: 'typing' });

    const result = await this.documentProcessor.approveDocument(
      extractionId,
      documentType,
      value.fields || {}
    );

    if (result.success) {
      await this.updateCardWithResult(context, true, {
        title: 'Document Submitted',
        message: `Successfully submitted to Tropical${bookingNumber ? ` for booking ${bookingNumber}` : ''}.`,
        details: `Tropical ID: ${result.tropicalDocumentId || 'pending'}`,
      });
    } else {
      await this.updateCardWithResult(context, false, {
        title: 'Submission Failed',
        message: result.error || 'Could not submit document to Tropical.',
        details: 'Please try again or contact support.',
      });
    }
  }

  /**
   * Handle document rejection
   */
  async handleRejectAction(context, extractionId, value) {
    const result = await this.documentProcessor.rejectDocument(
      extractionId,
      value.reason || ''
    );

    if (result.success) {
      await this.updateCardWithResult(context, true, {
        title: 'Document Rejected',
        message: 'The document extraction was rejected and will not be submitted.',
        color: 'warning',
      });
    } else {
      await context.sendActivity(
        MessageFactory.text(`Error rejecting document: ${result.error}`)
      );
    }
  }

  /**
   * Handle edit action - show editable form
   * For now, sends a message explaining manual edit process
   */
  async handleEditAction(context, extractionId, value) {
    // TODO: Implement editable form card
    // For now, provide instructions
    await context.sendActivity(
      MessageFactory.text(
        `To edit the extracted fields for this document:\n` +
        `1. Open the Tropical portal at https://portal.tropical.com\n` +
        `2. Find the pending document (ID: ${extractionId})\n` +
        `3. Make your corrections and approve\n\n` +
        `_Inline editing coming soon!_`
      )
    );
  }

  /**
   * Handle approve all action for batch
   */
  async handleApproveAllAction(context, value) {
    const extractionIds = value.extractionIds || [];
    const batchId = value.batchId;

    if (extractionIds.length === 0) {
      await context.sendActivity(
        MessageFactory.text('No documents to approve.')
      );
      return;
    }

    await context.sendActivity(
      MessageFactory.text(`Submitting ${extractionIds.length} documents to Tropical...`)
    );

    const result = await this.documentProcessor.approveBatch(extractionIds);

    // Send summary card
    const summaryCard = createBatchSummaryCard({
      total: result.total,
      approved: result.approved,
      rejected: 0,
      failed: result.failed,
      bookings: [], // Would extract from results
    });

    await context.sendActivity(MessageFactory.attachment(summaryCard));

    if (result.failed > 0) {
      await context.sendActivity(
        MessageFactory.text(
          `${result.failed} document(s) failed to submit. Please review individually.`
        )
      );
    }
  }

  /**
   * Handle reject all action for batch
   */
  async handleRejectAllAction(context, value) {
    const extractionIds = value.extractionIds || [];
    const batchId = value.batchId;

    if (extractionIds.length === 0) {
      await context.sendActivity(
        MessageFactory.text('No documents to reject.')
      );
      return;
    }

    const result = await this.documentProcessor.rejectBatch(extractionIds, 'Batch rejection');

    // Send summary card
    const summaryCard = createBatchSummaryCard({
      total: result.total,
      approved: 0,
      rejected: result.rejected,
      failed: result.failed,
      bookings: [],
    });

    await context.sendActivity(MessageFactory.attachment(summaryCard));
  }

  /**
   * Update the original card with result status
   * Tries to update in-place, falls back to new message
   *
   * @param {TurnContext} context - Bot Framework context
   * @param {boolean} success - Whether the action succeeded
   * @param {Object} message - Result message details
   */
  async updateCardWithResult(context, success, message) {
    const resultCard = {
      type: 'AdaptiveCard',
      $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
      version: '1.4',
      body: [
        {
          type: 'TextBlock',
          text: success ? '✅ ' + message.title : '❌ ' + message.title,
          weight: 'bolder',
          size: 'medium',
          color: success ? 'good' : (message.color || 'attention'),
        },
        {
          type: 'TextBlock',
          text: message.message,
          wrap: true,
          spacing: 'small',
        },
      ],
    };

    if (message.details) {
      resultCard.body.push({
        type: 'TextBlock',
        text: message.details,
        size: 'small',
        isSubtle: true,
        spacing: 'small',
      });
    }

    const attachment = CardFactory.adaptiveCard(resultCard);

    // Try to update the activity that triggered the action
    try {
      await context.updateActivity({
        id: context.activity.replyToId,
        type: 'message',
        attachments: [attachment],
      });
    } catch (updateError) {
      // Fall back to sending a new message
      console.warn(`[TeamsBot] Could not update card, sending new message`);
      await context.sendActivity(MessageFactory.attachment(attachment));
    }
  }

  /**
   * Handle bot commands
   * @param {TurnContext} context - Bot Framework context
   * @param {string} command - Command text
   */
  async handleCommand(context, command) {
    const cmd = command.toLowerCase().split(' ')[0];
    
    switch (cmd) {
      case '/help':
        await this.sendHelpCard(context);
        break;
      case '/status':
        await this.sendStatusCard(context);
        break;
      case '/agents':
        await this.sendAgentsCard(context);
        break;
      case '/clear':
        await this.clearConversation(context);
        break;
      case '/analyze':
        const text = command.substring(8).trim();
        await this.processDocument(context, text);
        break;
      case '/summarize':
        const content = command.substring(10).trim();
        await this.summarizeContent(context, content);
        break;
      default:
        await context.sendActivity(
          MessageFactory.text(`Unknown command: ${cmd}. Type /help for available commands.`)
        );
    }
  }

  /**
   * Process document with document processor
   * @param {TurnContext} context - Bot Framework context
   * @param {string} text - Message text
   * @param {Array} attachments - File attachments
   */
  async processDocument(context, text, attachments = []) {
    try {
      // Process attachments with document processor
      const result = await this.documentProcessor.processDocument({
        text,
        attachments: attachments.map(a => ({
          name: a.name,
          contentType: a.contentType,
          contentUrl: a.contentUrl
        })),
        operation: 'analyze'
      });

      if (result.success) {
        // Create adaptive card with results
        const card = this.createAnalysisCard(result);
        await context.sendActivity(MessageFactory.attachment(card));
      } else {
        await context.sendActivity(
          MessageFactory.text(`Failed to process document: ${result.error}`)
        );
      }
    } catch (error) {
      console.error('[TeamsBot] Error processing document:', error);
      await context.sendActivity(
        MessageFactory.text('Sorry, I could not process the document.')
      );
    }
  }

  /**
   * Summarize content
   * @param {TurnContext} context - Bot Framework context
   * @param {string} text - Content to summarize
   * @param {Array} attachments - File attachments
   */
  async summarizeContent(context, text, attachments = []) {
    try {
      const result = await this.documentProcessor.processDocument({
        text,
        attachments: attachments.map(a => ({
          name: a.name,
          contentType: a.contentType,
          contentUrl: a.contentUrl
        })),
        operation: 'summarize'
      });

      if (result.success && result.summary) {
        const card = this.createSummaryCard(result.summary);
        await context.sendActivity(MessageFactory.attachment(card));
      } else {
        await context.sendActivity(
          MessageFactory.text('Could not generate summary.')
        );
      }
    } catch (error) {
      console.error('[TeamsBot] Error summarizing content:', error);
      await context.sendActivity(
        MessageFactory.text('Sorry, I could not summarize the content.')
      );
    }
  }

  /**
   * Handle task-oriented requests
   * @param {TurnContext} context - Bot Framework context
   * @param {string} text - Task description
   */
  async handleTask(context, text) {
    // Placeholder for task handling
    const card = this.createTaskCard({
      title: 'Task Created',
      description: text,
      status: 'pending',
      assignedTo: context.activity.from.name,
      createdAt: new Date().toISOString()
    });
    
    return MessageFactory.attachment(card);
  }

  /**
   * Handle research requests
   * @param {TurnContext} context - Bot Framework context
   * @param {string} query - Research query
   */
  async research(context, query) {
    // Placeholder for research functionality
    return MessageFactory.text(
      `I'll research "${query}" for you. This feature is being implemented.`
    );
  }

  /**
   * Generate conversational response
   * @param {TurnContext} context - Bot Framework context
   * @param {string} text - Message text
   */
  async generateConversationalResponse(context, text) {
    // Placeholder for conversational AI
    // In production, this would call Claude or another AI model
    const responses = [
      `I understand you're asking about "${text}". Let me help you with that.`,
      `That's an interesting question about "${text}". Here's what I can tell you...`,
      `Regarding "${text}", I can provide some insights...`
    ];
    
    const response = responses[Math.floor(Math.random() * responses.length)];
    return MessageFactory.text(response);
  }

  /**
   * Handle members added to conversation
   * @param {TurnContext} context - Bot Framework context
   */
  async handleMembersAdded(context) {
    const membersAdded = context.activity.membersAdded;
    for (let member of membersAdded) {
      if (member.id !== context.activity.recipient.id) {
        const welcomeCard = this.createWelcomeCard(member.name);
        await context.sendActivity(MessageFactory.attachment(welcomeCard));
      }
    }
  }

  /**
   * Handle reactions added
   * @param {TurnContext} context - Bot Framework context
   */
  async handleReactionsAdded(context) {
    const reactions = context.activity.reactionsAdded;
    for (let reaction of reactions) {
      console.log(`[TeamsBot] Reaction added: ${reaction.type}`);
      // You can track reactions for analytics or respond to specific reactions
    }
  }

  /**
   * Handle reactions removed
   * @param {TurnContext} context - Bot Framework context
   */
  async handleReactionsRemoved(context) {
    const reactions = context.activity.reactionsRemoved;
    for (let reaction of reactions) {
      console.log(`[TeamsBot] Reaction removed: ${reaction.type}`);
    }
  }

  /**
   * Send help card
   * @param {TurnContext} context - Bot Framework context
   */
  async sendHelpCard(context) {
    const card = this.createHelpCard();
    await context.sendActivity(MessageFactory.attachment(card));
  }

  /**
   * Send status card
   * @param {TurnContext} context - Bot Framework context
   */
  async sendStatusCard(context) {
    const card = this.createStatusCard();
    await context.sendActivity(MessageFactory.attachment(card));
  }

  /**
   * Send agents information card
   * @param {TurnContext} context - Bot Framework context
   */
  async sendAgentsCard(context) {
    const card = this.createAgentsCard();
    await context.sendActivity(MessageFactory.attachment(card));
  }

  /**
   * Clear conversation history
   * @param {TurnContext} context - Bot Framework context
   */
  async clearConversation(context) {
    const conversationId = context.activity.conversation.id;
    this.activeConversations.delete(conversationId);
    await context.sendActivity(
      MessageFactory.text('Conversation history cleared.')
    );
  }

  /**
   * Create welcome card
   * @param {string} userName - User name
   * @returns {Object} Adaptive card attachment
   */
  createWelcomeCard(userName) {
    const card = {
      type: 'AdaptiveCard',
      $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
      version: '1.4',
      body: [
        {
          type: 'TextBlock',
          text: `Welcome ${userName}!`,
          weight: 'bolder',
          size: 'large'
        },
        {
          type: 'TextBlock',
          text: 'I\'m Claude Bot, your AI assistant for Teams. I can help you with:',
          wrap: true
        },
        {
          type: 'FactSet',
          facts: [
            { title: '📄', value: 'Document analysis and summarization' },
            { title: '🔍', value: 'Research and information gathering' },
            { title: '✅', value: 'Task management and tracking' },
            { title: '💬', value: 'General conversation and Q&A' }
          ]
        },
        {
          type: 'TextBlock',
          text: 'Type /help to see available commands.',
          wrap: true,
          spacing: 'medium'
        }
      ]
    };
    
    return CardFactory.adaptiveCard(card);
  }

  /**
   * Create help card
   * @returns {Object} Adaptive card attachment
   */
  createHelpCard() {
    const card = {
      type: 'AdaptiveCard',
      $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
      version: '1.4',
      body: [
        {
          type: 'TextBlock',
          text: 'Available Commands',
          weight: 'bolder',
          size: 'large'
        },
        {
          type: 'FactSet',
          facts: [
            { title: '/help', value: 'Show this help message' },
            { title: '/status', value: 'Show bot status' },
            { title: '/agents', value: 'List available AI agents' },
            { title: '/analyze [text]', value: 'Analyze text or documents' },
            { title: '/summarize [text]', value: 'Summarize content' },
            { title: '/clear', value: 'Clear conversation history' }
          ]
        },
        {
          type: 'TextBlock',
          text: 'Tips:',
          weight: 'bolder',
          spacing: 'medium'
        },
        {
          type: 'TextBlock',
          text: '• Attach files to analyze documents\n• Use natural language for questions\n• Mention specific agents for specialized help',
          wrap: true
        }
      ],
      actions: [
        {
          type: 'Action.OpenUrl',
          title: 'Documentation',
          url: 'https://github.com/your-org/teams-claude-bot'
        }
      ]
    };
    
    return CardFactory.adaptiveCard(card);
  }

  /**
   * Create status card
   * @returns {Object} Adaptive card attachment
   */
  createStatusCard() {
    const card = {
      type: 'AdaptiveCard',
      $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
      version: '1.4',
      body: [
        {
          type: 'TextBlock',
          text: 'Bot Status',
          weight: 'bolder',
          size: 'large'
        },
        {
          type: 'FactSet',
          facts: [
            { title: 'Status', value: '🟢 Online' },
            { title: 'Version', value: '1.0.0' },
            { title: 'Uptime', value: this.getUptime() },
            { title: 'Active Conversations', value: this.activeConversations.size.toString() },
            { title: 'Available Agents', value: '5' }
          ]
        },
        {
          type: 'TextBlock',
          text: 'Services',
          weight: 'bolder',
          spacing: 'medium'
        },
        {
          type: 'FactSet',
          facts: [
            { title: 'Document Processor', value: '✅ Ready' },
            { title: 'Graph API', value: '✅ Connected' },
            { title: 'Key Vault', value: '✅ Accessible' },
            { title: 'MCP Gateway', value: '⏳ Initializing' }
          ]
        }
      ]
    };
    
    return CardFactory.adaptiveCard(card);
  }

  /**
   * Create agents card
   * @returns {Object} Adaptive card attachment
   */
  createAgentsCard() {
    const card = {
      type: 'AdaptiveCard',
      $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
      version: '1.4',
      body: [
        {
          type: 'TextBlock',
          text: 'Available AI Agents',
          weight: 'bolder',
          size: 'large'
        },
        {
          type: 'Container',
          items: [
            {
              type: 'TextBlock',
              text: '🤖 Conversational Agent',
              weight: 'bolder'
            },
            {
              type: 'TextBlock',
              text: 'General conversation, Q&A, and assistance',
              wrap: true,
              spacing: 'none'
            }
          ],
          spacing: 'medium'
        },
        {
          type: 'Container',
          items: [
            {
              type: 'TextBlock',
              text: '📄 Document Processor',
              weight: 'bolder'
            },
            {
              type: 'TextBlock',
              text: 'Analyze, extract, and process documents',
              wrap: true,
              spacing: 'none'
            }
          ],
          spacing: 'medium'
        },
        {
          type: 'Container',
          items: [
            {
              type: 'TextBlock',
              text: '📝 Summarizer',
              weight: 'bolder'
            },
            {
              type: 'TextBlock',
              text: 'Create summaries and extract key points',
              wrap: true,
              spacing: 'none'
            }
          ],
          spacing: 'medium'
        },
        {
          type: 'Container',
          items: [
            {
              type: 'TextBlock',
              text: '✅ Task Agent',
              weight: 'bolder'
            },
            {
              type: 'TextBlock',
              text: 'Manage tasks, workflows, and projects',
              wrap: true,
              spacing: 'none'
            }
          ],
          spacing: 'medium'
        },
        {
          type: 'Container',
          items: [
            {
              type: 'TextBlock',
              text: '🔍 Researcher',
              weight: 'bolder'
            },
            {
              type: 'TextBlock',
              text: 'Research topics and gather information',
              wrap: true,
              spacing: 'none'
            }
          ],
          spacing: 'medium'
        }
      ]
    };
    
    return CardFactory.adaptiveCard(card);
  }

  /**
   * Create analysis results card
   * @param {Object} result - Analysis results
   * @returns {Object} Adaptive card attachment
   */
  createAnalysisCard(result) {
    const analysis = result.analysis || {};
    const card = {
      type: 'AdaptiveCard',
      $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
      version: '1.4',
      body: [
        {
          type: 'TextBlock',
          text: 'Document Analysis Results',
          weight: 'bolder',
          size: 'large'
        },
        {
          type: 'TextBlock',
          text: 'Summary',
          weight: 'bolder',
          spacing: 'medium'
        },
        {
          type: 'TextBlock',
          text: analysis.summary || 'No summary available',
          wrap: true
        }
      ]
    };

    // Add key points if available
    if (analysis.keyPoints && analysis.keyPoints.length > 0) {
      card.body.push({
        type: 'TextBlock',
        text: 'Key Points',
        weight: 'bolder',
        spacing: 'medium'
      });
      
      analysis.keyPoints.forEach(point => {
        card.body.push({
          type: 'TextBlock',
          text: `• ${point}`,
          wrap: true
        });
      });
    }

    // Add statistics if available
    if (analysis.statistics) {
      card.body.push({
        type: 'TextBlock',
        text: 'Statistics',
        weight: 'bolder',
        spacing: 'medium'
      });
      
      card.body.push({
        type: 'FactSet',
        facts: [
          { title: 'Words', value: analysis.statistics.wordCount?.toString() || '0' },
          { title: 'Sentences', value: analysis.statistics.sentenceCount?.toString() || '0' },
          { title: 'Read Time', value: `${analysis.statistics.estimatedReadTime || 0} min` }
        ]
      });
    }

    // Add sentiment if available
    if (analysis.sentiment) {
      card.body.push({
        type: 'TextBlock',
        text: `Sentiment: ${analysis.sentiment.sentiment}`,
        spacing: 'medium'
      });
    }

    return CardFactory.adaptiveCard(card);
  }

  /**
   * Create summary card
   * @param {Object} summary - Summary data
   * @returns {Object} Adaptive card attachment
   */
  createSummaryCard(summary) {
    const card = {
      type: 'AdaptiveCard',
      $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
      version: '1.4',
      body: [
        {
          type: 'TextBlock',
          text: 'Content Summary',
          weight: 'bolder',
          size: 'large'
        },
        {
          type: 'TextBlock',
          text: summary.brief || 'No summary available',
          wrap: true,
          spacing: 'medium'
        }
      ]
    };

    // Add key points
    if (summary.keyPoints && summary.keyPoints.length > 0) {
      card.body.push({
        type: 'TextBlock',
        text: 'Key Points',
        weight: 'bolder',
        spacing: 'medium'
      });
      
      summary.keyPoints.forEach(point => {
        card.body.push({
          type: 'TextBlock',
          text: `• ${point}`,
          wrap: true
        });
      });
    }

    // Add metadata
    if (summary.wordCount) {
      card.body.push({
        type: 'FactSet',
        facts: [
          { title: 'Word Count', value: summary.wordCount.toString() },
          { title: 'Read Time', value: `${summary.estimatedReadTime} min` }
        ],
        spacing: 'medium'
      });
    }

    return CardFactory.adaptiveCard(card);
  }

  /**
   * Create task card
   * @param {Object} task - Task data
   * @returns {Object} Adaptive card attachment
   */
  createTaskCard(task) {
    const card = {
      type: 'AdaptiveCard',
      $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
      version: '1.4',
      body: [
        {
          type: 'TextBlock',
          text: task.title,
          weight: 'bolder',
          size: 'large'
        },
        {
          type: 'TextBlock',
          text: task.description,
          wrap: true,
          spacing: 'medium'
        },
        {
          type: 'FactSet',
          facts: [
            { title: 'Status', value: task.status },
            { title: 'Assigned To', value: task.assignedTo },
            { title: 'Created', value: new Date(task.createdAt).toLocaleString() }
          ],
          spacing: 'medium'
        }
      ],
      actions: [
        {
          type: 'Action.Submit',
          title: 'Mark Complete',
          data: { action: 'complete_task', taskId: task.id }
        },
        {
          type: 'Action.Submit',
          title: 'View Details',
          data: { action: 'view_task', taskId: task.id }
        }
      ]
    };
    
    return CardFactory.adaptiveCard(card);
  }

  /**
   * Store conversation reference
   * @param {Object} activity - Bot Framework activity
   */
  addConversationReference(activity) {
    const conversationReference = TurnContext.getConversationReference(activity);
    this.conversationReferences[conversationReference.conversation.id] = conversationReference;
  }

  /**
   * Get bot uptime
   * @returns {string} Formatted uptime
   */
  getUptime() {
    const uptime = process.uptime();
    const hours = Math.floor(uptime / 3600);
    const minutes = Math.floor((uptime % 3600) / 60);
    const seconds = Math.floor(uptime % 60);
    return `${hours}h ${minutes}m ${seconds}s`;
  }

  /**
   * Send proactive message to a conversation
   * @param {string} conversationId - Conversation ID
   * @param {string} message - Message to send
   * @param {Object} adapter - Bot adapter
   */
  async sendProactiveMessage(conversationId, message, adapter) {
    const conversationReference = this.conversationReferences[conversationId];
    if (conversationReference) {
      await adapter.continueConversation(conversationReference, async (context) => {
        await context.sendActivity(MessageFactory.text(message));
      });
    }
  }
}

module.exports = { TeamsBot };