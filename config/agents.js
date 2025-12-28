'use strict';

const agentConfig = {
  // Main conversational agent for Teams chat
  conversational: {
    name: 'Teams Chat Agent',
    modelEndpoint: process.env.CHAT_MODEL_URL,
    modelName: process.env.CHAT_MODEL_NAME,
    maxTokens: 100000,
    temperature: 0.7,
    systemPrompt: 'conversational',
    capabilities: [
      'general_conversation',
      'question_answering', 
      'task_assistance',
      'document_reference'
    ],
    mcpTools: ['teams', 'sharepoint', 'outlook']
  },

  // Document processing and analysis agent
  documentProcessor: {
    name: 'Document Analysis Agent',
    modelEndpoint: process.env.EXTRACTION_MODEL_URL,
    modelName: process.env.EXTRACTION_MODEL_NAME,
    maxTokens: 100000,
    temperature: 0.3,
    systemPrompt: 'document_processor',
    capabilities: [
      'document_extraction',
      'content_analysis',
      'summarization',
      'data_extraction'
    ],
    mcpTools: ['filesystem', 'sharepoint']
  },

  // Summarization specialist agent
  summarizer: {
    name: 'Content Summarization Agent',
    modelEndpoint: process.env.SUMMARY_MODEL_URL,
    modelName: process.env.SUMMARY_MODEL_NAME,
    maxTokens: 100000,
    temperature: 0.2,
    systemPrompt: 'summarizer',
    capabilities: [
      'text_summarization',
      'meeting_notes',
      'document_digest',
      'key_points_extraction'
    ],
    mcpTools: ['teams', 'outlook']
  },

  // Task-oriented agent for specific workflows
  taskOriented: {
    name: 'Task Execution Agent',
    modelEndpoint: process.env.CHAT_MODEL_URL,
    modelName: process.env.CHAT_MODEL_NAME,
    maxTokens: 100000,
    temperature: 0.4,
    systemPrompt: 'task_oriented',
    capabilities: [
      'workflow_execution',
      'action_planning',
      'status_tracking',
      'progress_reporting'
    ],
    mcpTools: ['teams', 'sharepoint', 'outlook', 'github']
  },

  // Research and analysis agent
  researcher: {
    name: 'Research Assistant Agent',
    modelEndpoint: process.env.CHAT_MODEL_URL,
    modelName: process.env.CHAT_MODEL_NAME,
    maxTokens: 100000,
    temperature: 0.5,
    systemPrompt: 'researcher',
    capabilities: [
      'information_gathering',
      'data_analysis',
      'research_synthesis',
      'fact_checking'
    ],
    mcpTools: ['sharepoint', 'outlook', 'github', 'filesystem']
  },

  // Maritime operations agent - integrates with Luigi backend
  maritime: {
    name: 'Maritime Operations Agent',
    modelEndpoint: process.env.CHAT_MODEL_URL,
    modelName: process.env.CHAT_MODEL_NAME,
    maxTokens: 100000,
    temperature: 0.3,
    systemPrompt: 'maritime',
    capabilities: [
      'vessel_tracking',
      'schedule_management',
      'document_processing',
      'shipping_operations',
      'route_planning',
      'cargo_management'
    ],
    mcpTools: ['luigi-api'],
    luigiIntegration: true
  }
};

// Agent routing logic based on message content and context
const agentRouter = {
  // Keywords that trigger specific agents
  triggers: {
    documentProcessor: [
      'analyze document', 'extract from', 'process file', 
      'read document', 'parse content', 'extract data'
    ],
    summarizer: [
      'summarize', 'summary of', 'key points', 'tldr',
      'brief overview', 'main points', 'digest'
    ],
    taskOriented: [
      'create task', 'assign to', 'track progress', 'workflow',
      'execute', 'complete task', 'status update'
    ],
    researcher: [
      'research', 'find information', 'investigate', 'analyze data',
      'compare', 'evaluate', 'study'
    ],
    maritime: [
      'vessel', 'ship', 'cargo', 'schedule', 'sailing', 'port', 'bol', 'bill of lading',
      'manifest', 'booking', 'container', 'freight', 'shipment', 'tropical', 'tropic',
      'eta', 'departure', 'arrival', 'loading', 'discharging', 'ppb', 'stk', 'mia', 'nas',
      'vessel status', 'where is', 'next sailing', 'shipping', 'maritime'
    ]
  },

  // Context-based routing
  contextRouting: {
    fileAttachment: 'documentProcessor',
    meetingTranscript: 'summarizer',
    taskRequest: 'taskOriented',
    questionAsking: 'researcher',
    default: 'conversational'
  },

  // Route message to appropriate agent
  route(message, context = {}) {
    const text = message.text?.toLowerCase() || '';
    
    // Check for file attachments
    if (context.hasAttachment || message.attachments?.length > 0) {
      return 'documentProcessor';
    }

    // Check trigger keywords
    for (const [agent, keywords] of Object.entries(this.triggers)) {
      if (keywords.some(keyword => text.includes(keyword))) {
        return agent;
      }
    }

    // Check context-based routing
    if (context.messageType && this.contextRouting[context.messageType]) {
      return this.contextRouting[context.messageType];
    }

    return this.contextRouting.default;
  }
};

module.exports = {
  agentConfig,
  agentRouter,
  
  // Helper functions
  getAgent(agentType) {
    return agentConfig[agentType] || agentConfig.conversational;
  },

  getAvailableAgents() {
    return Object.keys(agentConfig);
  },

  getAgentCapabilities(agentType) {
    return agentConfig[agentType]?.capabilities || [];
  }
};