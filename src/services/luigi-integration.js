'use strict';

const { LuigiApiClient } = require('./luigi-api-client');

class LuigiIntegrationService {
  constructor() {
    this.luigiClient = new LuigiApiClient();
    this.isEnabled = process.env.LUIGI_INTEGRATION_ENABLED !== 'false';
    this.sessionCache = new Map(); // Cache for user sessions
    this.maxCacheSize = 1000;
  }

  // Check if Luigi integration is available
  async isLuigiAvailable() {
    if (!this.isEnabled) {
      return false;
    }

    try {
      const health = await this.luigiClient.healthCheck();
      return health.success;
    } catch (error) {
      console.warn('[LuigiIntegration] Luigi backend not available:', error.message);
      return false;
    }
  }

  // Get or create session ID for a user
  getUserSession(userId, channelId) {
    const cacheKey = `${userId}-${channelId}`;

    if (this.sessionCache.has(cacheKey)) {
      return this.sessionCache.get(cacheKey);
    }

    const sessionId = `teams-${userId}-${Date.now()}`;

    // Manage cache size
    if (this.sessionCache.size >= this.maxCacheSize) {
      const firstKey = this.sessionCache.keys().next().value;
      this.sessionCache.delete(firstKey);
    }

    this.sessionCache.set(cacheKey, sessionId);
    return sessionId;
  }

  // Process a Teams message through Luigi backend
  async processMaritimeQuery(message, context) {
    const { userId = 'teams-user', channelId = 'general', userName = 'Teams User' } = context;

    try {
      // Check Luigi availability
      const isAvailable = await this.isLuigiAvailable();
      if (!isAvailable) {
        return {
          success: false,
          message: 'Maritime operations system is currently unavailable. Please try again later.',
          fallback: true
        };
      }

      // Get session ID for this user/channel combination
      const sessionId = this.getUserSession(userId, channelId);

      // Process through Luigi
      const response = await this.luigiClient.processTeamsMessage(message, {
        userId,
        sessionId,
        channelId
      });

      if (response.success) {
        console.log(`[LuigiIntegration] Successfully processed maritime query for ${userName}`);

        return {
          success: true,
          message: response.formattedResponse.text,
          data: response.data,
          agentType: response.agentType,
          hasStructuredData: response.formattedResponse.hasStructuredData,
          luigiResponse: true
        };
      } else {
        console.error('[LuigiIntegration] Luigi processing failed:', response.error);
        return {
          success: false,
          message: response.message,
          error: response.error
        };
      }

    } catch (error) {
      console.error('[LuigiIntegration] Integration error:', error.message);
      return {
        success: false,
        message: 'I encountered an issue processing your maritime query. Please try again or contact support.',
        error: error.message
      };
    }
  }

  // Handle document uploads for maritime processing
  async processMaritimeDocument(fileBuffer, filename, context) {
    const { userId = 'teams-user', channelId = 'general' } = context;

    try {
      const isAvailable = await this.isLuigiAvailable();
      if (!isAvailable) {
        return {
          success: false,
          message: 'Document processing system is currently unavailable.'
        };
      }

      const response = await this.luigiClient.uploadDocument(fileBuffer, filename);

      if (response.success) {
        return {
          success: true,
          message: `Document "${filename}" has been processed successfully.`,
          data: response.processing_result,
          documentId: response.document_id
        };
      } else {
        return {
          success: false,
          message: `Failed to process document "${filename}": ${response.message}`
        };
      }

    } catch (error) {
      console.error('[LuigiIntegration] Document processing error:', error.message);
      return {
        success: false,
        message: 'Document processing failed. Please try again.',
        error: error.message
      };
    }
  }

  // Quick vessel status lookup
  async getVesselStatus(vesselName, context = {}) {
    try {
      const isAvailable = await this.isLuigiAvailable();
      if (!isAvailable) {
        return null;
      }

      const vessel = await this.luigiClient.getVesselStatus(vesselName);
      return vessel;

    } catch (error) {
      console.error('[LuigiIntegration] Vessel status lookup failed:', error.message);
      return null;
    }
  }

  // Quick schedule lookup
  async getNextSailing(route, context = {}) {
    try {
      const isAvailable = await this.isLuigiAvailable();
      if (!isAvailable) {
        return null;
      }

      const schedule = await this.luigiClient.getNextSailing(route);
      return schedule;

    } catch (error) {
      console.error('[LuigiIntegration] Schedule lookup failed:', error.message);
      return null;
    }
  }

  // Check if a message should be routed to Luigi
  shouldUseLuigi(message, context = {}) {
    if (!this.isEnabled) {
      return false;
    }

    // Use Luigi client's maritime detection
    return this.luigiClient.isMaritimeQuery(message);
  }

  // Format Luigi response for Teams display
  formatForTeams(luigiData, messageType = 'chat') {
    if (!luigiData || !luigiData.success) {
      return {
        text: luigiData?.message || 'No data available',
        type: 'text'
      };
    }

    const baseMessage = luigiData.message;

    if (luigiData.hasStructuredData && luigiData.data) {
      // Create rich formatting for Teams
      return {
        text: baseMessage,
        type: 'adaptive-card',
        data: luigiData.data,
        agentType: luigiData.agentType
      };
    }

    return {
      text: baseMessage,
      type: 'text'
    };
  }

  // Clear cached sessions (cleanup)
  clearSessionCache() {
    this.sessionCache.clear();
    console.log('[LuigiIntegration] Session cache cleared');
  }

  // Get integration statistics
  getStats() {
    return {
      enabled: this.isEnabled,
      cachedSessions: this.sessionCache.size,
      luigiBaseUrl: this.luigiClient.baseUrl
    };
  }
}

module.exports = { LuigiIntegrationService };