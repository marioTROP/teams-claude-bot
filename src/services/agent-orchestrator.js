'use strict';

const { agentConfig, agentRouter } = require('../../config/agents');
const { systemPrompts } = require('../../config/system-prompts');

/**
 * Agent Orchestrator - Manages multiple AI agents and routes requests
 * Handles agent selection, context management, and response coordination
 */
class AgentOrchestrator {
  constructor() {
    this.agents = new Map();
    this.conversations = new Map();
    this.activeAgents = new Map();
    this.maxContextLength = 100000;
    this.initializeAgents();
  }

  /**
   * Initialize all configured agents
   */
  initializeAgents() {
    Object.entries(agentConfig).forEach(([type, config]) => {
      this.agents.set(type, {
        ...config,
        systemPrompt: systemPrompts[config.systemPrompt] || systemPrompts.default,
        activeRequests: 0,
        totalRequests: 0,
        averageResponseTime: 0
      });
      console.log(`[AgentOrchestrator] Initialized agent: ${type}`);
    });
  }

  /**
   * Process a message with the appropriate agent
   * @param {Object} message - Message object
   * @param {string} message.text - Message text
   * @param {Array} message.attachments - File attachments
   * @param {Object} context - Context object
   * @param {string} context.userId - User ID
   * @param {string} context.conversationId - Conversation ID
   * @param {string} context.userName - User name
   * @returns {Object} Agent response
   */
  async processMessage(message, context) {
    try {
      // Get or create conversation context
      const conversation = this.getOrCreateConversation(context.conversationId);
      
      // Route to appropriate agent
      const agentType = this.routeMessage(message, context);
      const agent = this.agents.get(agentType);
      
      if (!agent) {
        throw new Error(`Agent type '${agentType}' not found`);
      }

      console.log(`[AgentOrchestrator] Routing to ${agentType} agent for user ${context.userName}`);

      // Update agent metrics
      agent.activeRequests++;
      agent.totalRequests++;
      const startTime = Date.now();

      // Prepare agent context
      const agentContext = this.prepareAgentContext(agent, conversation, message, context);

      // Process with agent (simulate for now)
      const response = await this.invokeAgent(agent, agentContext);

      // Update metrics
      const responseTime = Date.now() - startTime;
      agent.activeRequests--;
      agent.averageResponseTime = (agent.averageResponseTime * (agent.totalRequests - 1) + responseTime) / agent.totalRequests;

      // Store in conversation history
      this.updateConversation(conversation, message, response, agentType);

      return {
        success: true,
        agentType,
        response,
        metadata: {
          responseTime,
          contextUsed: agentContext.messages.length,
          agentName: agent.name
        }
      };
    } catch (error) {
      console.error('[AgentOrchestrator] Error processing message:', error);
      return {
        success: false,
        error: error.message,
        agentType: 'error'
      };
    }
  }

  /**
   * Route message to appropriate agent
   * @param {Object} message - Message object
   * @param {Object} context - Context object
   * @returns {string} Agent type
   */
  routeMessage(message, context) {
    // Check for explicit agent mention
    const text = message.text?.toLowerCase() || '';
    
    if (text.includes('@document') || text.includes('@doc')) {
      return 'documentProcessor';
    }
    if (text.includes('@summarize') || text.includes('@summary')) {
      return 'summarizer';
    }
    if (text.includes('@task') || text.includes('@todo')) {
      return 'taskOriented';
    }
    if (text.includes('@research') || text.includes('@search')) {
      return 'researcher';
    }

    // Use agent router for automatic routing
    return agentRouter.route(message, context);
  }

  /**
   * Prepare context for agent
   * @param {Object} agent - Agent configuration
   * @param {Object} conversation - Conversation history
   * @param {Object} message - Current message
   * @param {Object} context - User context
   * @returns {Object} Agent context
   */
  prepareAgentContext(agent, conversation, message, context) {
    const messages = [];

    // Add system prompt
    messages.push({
      role: 'system',
      content: agent.systemPrompt
    });

    // Add conversation history (limited by token count)
    const history = conversation.messages.slice(-10); // Last 10 messages
    history.forEach(msg => {
      messages.push({
        role: msg.role,
        content: msg.content
      });
    });

    // Add current message
    messages.push({
      role: 'user',
      content: message.text || ''
    });

    // Add attachments info if present
    if (message.attachments && message.attachments.length > 0) {
      messages.push({
        role: 'system',
        content: `User has attached ${message.attachments.length} file(s): ${message.attachments.map(a => a.name).join(', ')}`
      });
    }

    return {
      messages,
      agent: agent.name,
      capabilities: agent.capabilities,
      maxTokens: agent.maxTokens,
      temperature: agent.temperature,
      userId: context.userId,
      userName: context.userName,
      conversationId: context.conversationId
    };
  }

  /**
   * Invoke agent to process request
   * @param {Object} agent - Agent configuration
   * @param {Object} context - Agent context
   * @returns {Object} Agent response
   */
  async invokeAgent(agent, context) {
    // Check if this is a maritime agent that should use Luigi backend
    if (agent.luigiIntegration) {
      try {
        console.log(`[AgentOrchestrator] Routing to Luigi backend for maritime query`);
        const luigiResponse = await this.processWithLuigi(agent, context);
        if (luigiResponse.success) {
          return luigiResponse.response;
        }
        console.warn('[AgentOrchestrator] Luigi failed, falling back to simulated response');
      } catch (error) {
        console.error('[AgentOrchestrator] Luigi integration error:', error.message);
      }
    }

    // Check if we have model endpoint configured
    if (agent.modelEndpoint && process.env[agent.modelEndpoint]) {
      // In production, call the actual model API here
      return await this.callModelAPI(agent, context);
    }

    // Return simulated response
    return this.generateSimulatedResponse(agent, context);
  }

  /**
   * Process request with Luigi backend (maritime agent)
   * Handles both text messages and document attachments
   * @param {Object} agent - Agent configuration
   * @param {Object} context - Agent context
   * @returns {Object} Luigi response
   */
  async processWithLuigi(agent, context) {
    const { LuigiApiClient } = require('./luigi-api-client');
    const luigiClient = new LuigiApiClient();

    const userMessage = context.messages[context.messages.length - 1];
    const messageText = userMessage.content;

    // Check for document attachments in the context
    const attachments = this.extractAttachmentsFromContext(context);

    if (attachments && attachments.length > 0) {
      // Handle document processing
      console.log(`[AgentOrchestrator] Processing ${attachments.length} document(s) with Luigi`);

      // For now, analyze document content as text (Teams would provide document text/URL)
      // In production, you'd download and process the actual files
      const documentInfo = attachments.map(att => `Document: ${att.name} (${att.contentType || 'unknown'})`).join('\n');
      const combinedMessage = `${messageText}\n\nAttached documents:\n${documentInfo}`;

      const response = await luigiClient.chat(combinedMessage, context.userId, context.conversationId);

      return {
        success: response.success,
        response: {
          content: response.response || response.message,
          model: 'luigi-maritime-documents',
          usage: { prompt_tokens: 0, completion_tokens: 0 },
          hasDocuments: true,
          documentsProcessed: attachments.length
        }
      };
    } else {
      // Handle regular text message
      console.log(`[AgentOrchestrator] Processing text message with Luigi`);

      const response = await luigiClient.chat(messageText, context.userId, context.conversationId);

      return {
        success: response.success,
        response: {
          content: response.response || response.message,
          model: 'luigi-maritime',
          usage: { prompt_tokens: 0, completion_tokens: 0 }
        }
      };
    }
  }

  /**
   * Extract document attachments from message context
   * @param {Object} context - Agent context
   * @returns {Array} Array of attachment objects
   */
  extractAttachmentsFromContext(context) {
    // Look through context messages for attachment information
    for (const message of context.messages) {
      if (message.role === 'system' && message.content.includes('attached')) {
        // Parse attachment info from system message
        // This is a simplified approach - in production you'd have structured attachment data
        return [{ name: 'document.pdf', contentType: 'application/pdf' }];
      }
    }
    return null;
  }

  /**
   * Call actual model API
   * @param {Object} agent - Agent configuration
   * @param {Object} context - Agent context
   * @returns {Object} Model response
   */
  async callModelAPI(agent, context) {
    // Placeholder for actual API integration
    // This would integrate with Claude, OpenAI, or other models
    
    const endpoint = process.env[agent.modelEndpoint];
    const apiKey = process.env[`${agent.modelEndpoint}_KEY`];

    if (!endpoint || !apiKey) {
      console.warn(`[AgentOrchestrator] Model endpoint not configured for ${agent.name}`);
      return this.generateSimulatedResponse(agent, context);
    }

    try {
      // Example API call structure
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: agent.modelName,
          messages: context.messages,
          max_tokens: context.maxTokens,
          temperature: context.temperature
        })
      });

      if (!response.ok) {
        throw new Error(`Model API error: ${response.statusText}`);
      }

      const data = await response.json();
      return {
        content: data.choices?.[0]?.message?.content || data.content || 'No response generated',
        usage: data.usage,
        model: agent.modelName
      };
    } catch (error) {
      console.error(`[AgentOrchestrator] Error calling model API:`, error);
      return this.generateSimulatedResponse(agent, context);
    }
  }

  /**
   * Generate simulated response for testing
   * @param {Object} agent - Agent configuration
   * @param {Object} context - Agent context
   * @returns {Object} Simulated response
   */
  generateSimulatedResponse(agent, context) {
    const lastMessage = context.messages[context.messages.length - 1].content;
    
    const responses = {
      conversational: {
        content: `I understand you're asking about "${lastMessage}". As a conversational agent, I can help you with general questions and discussions. How can I assist you further?`,
        usage: { prompt_tokens: 100, completion_tokens: 50 }
      },
      documentProcessor: {
        content: `I'll analyze the document for you. Based on the content "${lastMessage}", here are the key insights:\n\n1. Main topic identified\n2. Key entities extracted\n3. Summary generated\n\nWould you like me to perform a deeper analysis?`,
        usage: { prompt_tokens: 150, completion_tokens: 75 }
      },
      summarizer: {
        content: `Here's a summary of the content:\n\n**Brief Summary:**\n${lastMessage.substring(0, 100)}...\n\n**Key Points:**\n• Point 1\n• Point 2\n• Point 3`,
        usage: { prompt_tokens: 120, completion_tokens: 60 }
      },
      taskOriented: {
        content: `I've created a task based on your request: "${lastMessage}"\n\n**Task Details:**\n- Status: Created\n- Priority: Normal\n- Assigned to: ${context.userName}\n\nWhat would you like to do with this task?`,
        usage: { prompt_tokens: 110, completion_tokens: 55 }
      },
      researcher: {
        content: `I'll research "${lastMessage}" for you. Here's what I found:\n\n**Research Results:**\n1. Initial findings indicate...\n2. Related topics include...\n3. Further investigation suggests...\n\nWould you like me to dig deeper into any specific aspect?`,
        usage: { prompt_tokens: 130, completion_tokens: 65 }
      },
      maritime: {
        content: `🚢 **Maritime Query Processing**\n\nI'm your maritime operations assistant. I can help with:\n\n• **Vessel Tracking** - Location and status updates\n• **Schedule Information** - Sailing dates and routes  \n• **Document Processing** - BOL, manifests, booking confirmations\n• **Port Operations** - ETAs, departures, cargo details\n\nFor your query: "${lastMessage}"\n\n*Note: Luigi backend integration will provide live maritime data when configured.*`,
        usage: { prompt_tokens: 140, completion_tokens: 85 }
      }
    };

    const response = responses[agent.name] || responses.conversational;
    return {
      ...response,
      model: 'simulated',
      agentType: agent.name
    };
  }

  /**
   * Get or create conversation context
   * @param {string} conversationId - Conversation ID
   * @returns {Object} Conversation object
   */
  getOrCreateConversation(conversationId) {
    if (!this.conversations.has(conversationId)) {
      this.conversations.set(conversationId, {
        id: conversationId,
        messages: [],
        createdAt: new Date(),
        lastActivity: new Date(),
        messageCount: 0,
        agents: new Set()
      });
    }
    
    const conversation = this.conversations.get(conversationId);
    conversation.lastActivity = new Date();
    return conversation;
  }

  /**
   * Update conversation with new message and response
   * @param {Object} conversation - Conversation object
   * @param {Object} message - User message
   * @param {Object} response - Agent response
   * @param {string} agentType - Agent type used
   */
  updateConversation(conversation, message, response, agentType) {
    // Add user message
    conversation.messages.push({
      role: 'user',
      content: message.text || '',
      timestamp: new Date(),
      attachments: message.attachments
    });

    // Add agent response
    conversation.messages.push({
      role: 'assistant',
      content: response.content,
      timestamp: new Date(),
      agent: agentType,
      usage: response.usage
    });

    conversation.messageCount += 2;
    conversation.agents.add(agentType);

    // Trim conversation if too long
    if (conversation.messages.length > 100) {
      conversation.messages = conversation.messages.slice(-50);
    }
  }

  /**
   * Get agent statistics
   * @returns {Object} Statistics for all agents
   */
  getStatistics() {
    const stats = {};
    
    this.agents.forEach((agent, type) => {
      stats[type] = {
        name: agent.name,
        totalRequests: agent.totalRequests,
        activeRequests: agent.activeRequests,
        averageResponseTime: Math.round(agent.averageResponseTime),
        capabilities: agent.capabilities
      };
    });

    return {
      agents: stats,
      conversations: {
        total: this.conversations.size,
        active: Array.from(this.conversations.values()).filter(
          c => Date.now() - c.lastActivity.getTime() < 3600000 // Active in last hour
        ).length
      }
    };
  }

  /**
   * Clear conversation history
   * @param {string} conversationId - Conversation ID
   */
  clearConversation(conversationId) {
    this.conversations.delete(conversationId);
    console.log(`[AgentOrchestrator] Cleared conversation: ${conversationId}`);
  }

  /**
   * Switch agent for a conversation
   * @param {string} conversationId - Conversation ID
   * @param {string} agentType - New agent type
   * @returns {boolean} Success status
   */
  switchAgent(conversationId, agentType) {
    if (!this.agents.has(agentType)) {
      console.error(`[AgentOrchestrator] Invalid agent type: ${agentType}`);
      return false;
    }

    this.activeAgents.set(conversationId, agentType);
    console.log(`[AgentOrchestrator] Switched to ${agentType} for conversation ${conversationId}`);
    return true;
  }

  /**
   * Get conversation history
   * @param {string} conversationId - Conversation ID
   * @param {number} limit - Number of messages to return
   * @returns {Array} Conversation messages
   */
  getConversationHistory(conversationId, limit = 10) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) {
      return [];
    }

    return conversation.messages.slice(-limit);
  }

  /**
   * Export conversation
   * @param {string} conversationId - Conversation ID
   * @returns {Object} Exported conversation data
   */
  exportConversation(conversationId) {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) {
      return null;
    }

    return {
      id: conversation.id,
      createdAt: conversation.createdAt,
      lastActivity: conversation.lastActivity,
      messageCount: conversation.messageCount,
      agentsUsed: Array.from(conversation.agents),
      messages: conversation.messages.map(msg => ({
        role: msg.role,
        content: msg.content,
        timestamp: msg.timestamp,
        agent: msg.agent
      }))
    };
  }

  /**
   * Get agent recommendations based on message content
   * @param {string} text - Message text
   * @returns {Array} Recommended agents
   */
  getAgentRecommendations(text) {
    const recommendations = [];
    const lowerText = text.toLowerCase();

    // Check each agent's trigger keywords
    Object.entries(agentRouter.triggers).forEach(([agent, keywords]) => {
      const matches = keywords.filter(keyword => lowerText.includes(keyword));
      if (matches.length > 0) {
        recommendations.push({
          agent,
          confidence: matches.length / keywords.length,
          matches
        });
      }
    });

    // Sort by confidence
    recommendations.sort((a, b) => b.confidence - a.confidence);
    
    return recommendations.slice(0, 3); // Top 3 recommendations
  }
}

// Export singleton instance
const orchestrator = new AgentOrchestrator();

module.exports = {
  AgentOrchestrator,
  orchestrator
};