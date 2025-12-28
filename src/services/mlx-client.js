'use strict';

// Node.js 18+ has built-in fetch

class MLXClient {
  constructor() {
    this.baseUrl = process.env.MLX_API_URL || 'http://100.78.120.10:8081';
    this.timeout = Number(process.env.MLX_API_TIMEOUT) || 60000;
    this.maxTokens = Number(process.env.MLX_MAX_TOKENS) || 200;
    this.enabled = String(process.env.ENABLE_MLX_INTEGRATION || 'true').toLowerCase() === 'true';

    if (!this.enabled) {
      console.warn('[MLXClient] MLX integration disabled');
    } else {
      console.log('[MLXClient] Initialized:', this.baseUrl);
    }
  }

  async healthCheck() {
    try {
      const response = await fetch(this.baseUrl + '/health', { timeout: 5000 });
      return await response.json();
    } catch (error) {
      return { status: 'error', error: error.message };
    }
  }

  async generate(prompt, maxTokens = null) {
    if (!this.enabled) throw new Error('MLX disabled');

    try {
      const response = await fetch(this.baseUrl + '/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt,
          max_tokens: maxTokens || this.maxTokens
        }),
        timeout: this.timeout
      });

      if (!response.ok) {
        throw new Error('MLX API error: ' + response.status);
      }

      const data = await response.json();
      console.log('[MLXClient] Generated', data.tokens, 'tokens');

      return {
        success: true,
        text: data.text,
        tokens: data.tokens
      };
    } catch (error) {
      console.error('[MLXClient] Generation failed:', error.message);
      throw error;
    }
  }

  async processTeamsMessage(message, context = {}) {
    try {
      const prompt = 'You are a helpful assistant for Tropical Shipping. Answer concisely:\n\n' + message;
      const response = await this.generate(prompt);

      return {
        success: true,
        message: response.text,
        source: 'mlx'
      };
    } catch (error) {
      console.error('[MLXClient] Processing failed:', error.message);
      return {
        success: false,
        message: 'Sorry, I encountered an issue. Please try again.',
        error: error.message
      };
    }
  }
}

module.exports = { MLXClient };
