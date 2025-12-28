'use strict';

const Anthropic = require('@anthropic-ai/sdk');

/**
 * Azure AI Foundry Client - Claude models via Azure
 * Uses Anthropic SDK with Azure endpoint
 */
class AzureFoundryClient {
  constructor() {
    this.enabled = String(process.env.ENABLE_AZURE_FOUNDRY || 'false').toLowerCase() === 'true';
    this.resource = process.env.AZURE_FOUNDRY_RESOURCE || 'tropical-ai-dev-resource';
    this.apiKey = process.env.AZURE_FOUNDRY_API_KEY;
    this.defaultModel = process.env.AZURE_FOUNDRY_DEFAULT_MODEL || 'magellan';
    this.maxTokens = Number(process.env.AZURE_FOUNDRY_MAX_TOKENS) || 300;

    if (!this.enabled) {
      console.warn('[AzureFoundry] Azure Foundry integration disabled');
      this.client = null;
    } else if (!this.apiKey) {
      console.error('[AzureFoundry] AZURE_FOUNDRY_API_KEY not set');
      this.enabled = false;
      this.client = null;
    } else {
      // Initialize Anthropic client with Azure endpoint
      this.client = new Anthropic({
        apiKey: this.apiKey,
        baseURL: `https://${this.resource}.services.ai.azure.com/models`,
        defaultHeaders: {
          'api-key': this.apiKey
        }
      });
      console.log('[AzureFoundry] Initialized:', this.resource, 'Model:', this.defaultModel);
    }
  }

  async generate(prompt, options = {}) {
    if (!this.enabled || !this.client) {
      throw new Error('Azure Foundry disabled or misconfigured');
    }

    const model = options.model || this.defaultModel;
    const maxTokens = options.maxTokens || this.maxTokens;

    try {
      console.log('[AzureFoundry] Generating with', model);
      const startTime = Date.now();

      const message = await this.client.messages.create({
        model: model,
        max_tokens: maxTokens,
        messages: [
          {
            role: 'user',
            content: prompt
          }
        ]
      });

      const duration = Date.now() - startTime;
      const responseText = message.content[0].text;

      console.log('[AzureFoundry] Generated', message.usage.output_tokens, 'tokens in', duration + 'ms');

      return {
        success: true,
        text: responseText,
        model: message.model,
        usage: message.usage,
        duration: duration
      };
    } catch (error) {
      console.error('[AzureFoundry] Generation failed:', error.message);
      throw error;
    }
  }

  async processTeamsMessage(message, context = {}) {
    try {
      const prompt = 'You are a helpful assistant for Tropical Shipping. Answer concisely and professionally:\n\n' + message;
      const response = await this.generate(prompt);

      return {
        success: true,
        message: response.text,
        source: 'azure-foundry',
        model: response.model
      };
    } catch (error) {
      console.error('[AzureFoundry] Processing failed:', error.message);
      return {
        success: false,
        message: 'Sorry, I encountered an issue. Please try again.',
        error: error.message
      };
    }
  }

  async healthCheck() {
    if (!this.enabled || !this.client) {
      return { status: 'disabled' };
    }

    try {
      const response = await this.generate('Hello', { maxTokens: 10 });
      return {
        status: 'healthy',
        resource: this.resource,
        model: this.defaultModel
      };
    } catch (error) {
      return {
        status: 'error',
        error: error.message
      };
    }
  }
}

module.exports = { AzureFoundryClient };
