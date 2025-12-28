'use strict';

const fetch = require('node-fetch');

class LuigiApiClient {
  constructor() {
    // Luigi backend (FastAPI) - vessel/schedule/booking data
    this.baseUrl = process.env.LUIGI_API_URL || 'http://localhost:8000';
    this.timeout = Number(process.env.LUIGI_API_TIMEOUT) || 30000;
    this.enabled = String(process.env.ENABLE_LUIGI_INTEGRATION || 'true').toLowerCase() === 'true';

    // Magellan frontend (Next.js) - document analysis with Claude Vision
    this.magellanUrl = process.env.MAGELLAN_API_URL || 'http://localhost:3000';
    this.magellanTimeout = Number(process.env.MAGELLAN_API_TIMEOUT) || 60000; // 60s for AI analysis

    if (!this.enabled) {
      console.warn('[LuigiApiClient] Luigi integration is disabled via ENABLE_LUIGI_INTEGRATION');
    } else {
      console.log(`[LuigiApiClient] Initialized with Luigi URL: ${this.baseUrl}`);
      console.log(`[LuigiApiClient] Magellan URL: ${this.magellanUrl}`);
    }
  }

  async makeRequest(endpoint, options = {}) {
    if (!this.enabled) {
      throw new Error('Luigi integration is disabled');
    }

    const url = `${this.baseUrl}${endpoint}`;
    const config = {
      timeout: this.timeout,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'TeamsBot/1.0.0',
        ...options.headers
      },
      ...options
    };

    try {
      console.log(`[LuigiAPI] ${options.method || 'GET'} ${url}`);
      const response = await fetch(url, config);

      if (!response.ok) {
        throw new Error(`Luigi API error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      console.log(`[LuigiAPI] Response: ${data.success ? 'Success' : 'Error'}`);
      return data;
    } catch (error) {
      console.error(`[LuigiAPI] Request failed:`, error.message);
      throw error;
    }
  }

  // Main chat endpoint - unified maritime query processing
  async chat(message, userId = 'teams-user', sessionId = null) {
    const payload = {
      message: message,
      agent_type: 'maritime',
      session_id: sessionId || `teams-${Date.now()}`,
      user_id: userId
    };

    return await this.makeRequest('/api/chat', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  // Vessel tracking APIs
  async getAllVessels() {
    return await this.makeRequest('/api/vessels');
  }

  async searchVessels(query) {
    return await this.makeRequest(`/api/vessels/${encodeURIComponent(query)}`);
  }

  // Schedule management APIs
  async getAllSchedules() {
    return await this.makeRequest('/api/schedules');
  }

  async searchSchedules(routeQuery) {
    return await this.makeRequest('/api/schedules/query', {
      method: 'POST',
      body: JSON.stringify({ route: routeQuery })
    });
  }

  // Document processing APIs
  async uploadDocument(fileBuffer, filename, contentType = 'application/pdf') {
    const formData = new FormData();
    formData.append('file', fileBuffer, filename);

    return await this.makeRequest('/api/documents/upload', {
      method: 'POST',
      body: formData,
      headers: {
        // Remove Content-Type to let fetch set boundary for multipart
      }
    });
  }

  async analyzeDocument(content, documentType = 'shipping') {
    const payload = {
      content: content,
      document_type: documentType
    };

    return await this.makeRequest('/api/documents/analyze', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }

  // Health check
  async healthCheck() {
    return await this.makeRequest('/health');
  }

  // ==========================================================================
  // MAGELLAN API - Document Analysis with Claude Vision
  // ==========================================================================

  /**
   * Make a request to Magellan API (Next.js frontend)
   * Separate from Luigi backend requests
   */
  async makeMagellanRequest(endpoint, options = {}) {
    if (!this.enabled) {
      throw new Error('Luigi/Magellan integration is disabled');
    }

    const url = `${this.magellanUrl}${endpoint}`;
    const config = {
      timeout: options.timeout || this.magellanTimeout,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'TeamsBot/1.0.0',
        ...options.headers
      },
      ...options
    };

    const startTime = Date.now();
    try {
      console.log(`[MagellanAPI] ${options.method || 'GET'} ${url}`);
      const response = await fetch(url, config);

      if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        throw new Error(`Magellan API error: ${response.status} ${response.statusText} - ${errorBody}`);
      }

      const data = await response.json();
      const duration = Date.now() - startTime;
      console.log(`[MagellanAPI] Response received in ${duration}ms`);
      return data;
    } catch (error) {
      const duration = Date.now() - startTime;
      console.error(`[MagellanAPI] Request failed after ${duration}ms:`, error.message);
      throw error;
    }
  }

  /**
   * Analyze a document using Magellan's Claude Vision + Azure DI pipeline
   *
   * @param {Buffer} fileBuffer - File content as Buffer
   * @param {string} filename - Original filename
   * @param {string} mimeType - MIME type (application/pdf, image/jpeg, etc.)
   * @returns {Object} Extraction result with documentType, confidence, fields
   */
  async analyzeDocumentWithMagellan(fileBuffer, filename, mimeType = 'application/pdf') {
    const base64Content = fileBuffer.toString('base64');

    const payload = {
      file: base64Content,
      filename: filename,
      mimeType: mimeType,
      source: 'teams-bot'
    };

    const startTime = Date.now();
    console.log(`[MagellanAPI] Analyzing document: ${filename} (${mimeType})`);

    try {
      const result = await this.makeMagellanRequest('/api/analyze-document', {
        method: 'POST',
        body: JSON.stringify(payload),
        timeout: 45000 // 45s timeout for AI analysis
      });

      const duration = Date.now() - startTime;
      console.log(`[MagellanAPI] Document analyzed in ${duration}ms - Type: ${result.documentType}, Confidence: ${result.confidence}`);

      return {
        success: true,
        extractionId: result.extractionId || `ext-${Date.now()}`,
        documentType: result.documentType,
        confidence: result.confidence,
        fields: result.fields || {},
        filename: filename,
        mimeType: mimeType,
        processingTime: duration
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      console.error(`[MagellanAPI] Document analysis failed after ${duration}ms:`, error.message);
      return {
        success: false,
        error: error.message,
        filename: filename,
        mimeType: mimeType,
        processingTime: duration
      };
    }
  }

  /**
   * Submit an approved document to Tropical API
   *
   * @param {string} extractionId - ID from analyzeDocumentWithMagellan
   * @param {string} documentType - Document type (commercial_invoice, bill_of_lading, packing_list)
   * @param {Object} fields - Extracted/edited fields to submit
   * @returns {Object} Tropical API response
   */
  async submitToTropical(extractionId, documentType, fields = {}) {
    console.log(`[MagellanAPI] Submitting ${documentType} to Tropical - Extraction ID: ${extractionId}`);

    try {
      const result = await this.makeMagellanRequest('/api/submit-document', {
        method: 'POST',
        body: JSON.stringify({
          extractionId,
          documentType,
          fields,
          action: 'submit'
        })
      });

      console.log(`[MagellanAPI] Document submitted successfully - Tropical ID: ${result.tropicalDocumentId}`);
      return {
        success: true,
        tropicalDocumentId: result.tropicalDocumentId,
        status: result.status,
        message: result.message
      };
    } catch (error) {
      console.error(`[MagellanAPI] Tropical submission failed:`, error.message);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Update extraction status (approve, reject, etc.)
   *
   * @param {string} extractionId - Extraction ID
   * @param {string} status - New status (approved, rejected, submitted, failed)
   * @param {Object} metadata - Additional metadata (reason, userId, etc.)
   * @returns {Object} Update result
   */
  async updateExtractionStatus(extractionId, status, metadata = {}) {
    console.log(`[MagellanAPI] Updating extraction ${extractionId} to status: ${status}`);

    try {
      const result = await this.makeMagellanRequest('/api/extraction-status', {
        method: 'PATCH',
        body: JSON.stringify({
          extractionId,
          status,
          ...metadata,
          updatedAt: new Date().toISOString()
        })
      });

      return {
        success: true,
        extractionId,
        status,
        message: result.message
      };
    } catch (error) {
      console.error(`[MagellanAPI] Status update failed:`, error.message);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get extraction by ID
   *
   * @param {string} extractionId - Extraction ID
   * @returns {Object} Extraction details
   */
  async getExtraction(extractionId) {
    try {
      return await this.makeMagellanRequest(`/api/extractions/${extractionId}`, {
        method: 'GET'
      });
    } catch (error) {
      console.error(`[MagellanAPI] Get extraction failed:`, error.message);
      return null;
    }
  }

  // Helper methods for Teams bot integration
  async processTeamsMessage(message, context = {}) {
    const { userId, sessionId, channelId } = context;

    try {
      // Use main chat endpoint for intelligent routing
      const response = await this.chat(message, userId, sessionId);

      if (!response.success) {
        throw new Error(response.message || 'Luigi API returned error');
      }

      return {
        success: true,
        message: response.message,
        data: response.data,
        agentType: response.agent_type,
        formattedResponse: this.formatForTeams(response)
      };
    } catch (error) {
      console.error('[LuigiAPI] Teams message processing failed:', error.message);
      return {
        success: false,
        message: 'Sorry, I encountered an issue processing your maritime query. Please try again.',
        error: error.message
      };
    }
  }

  formatForTeams(luigiResponse) {
    const { message, data, agent_type } = luigiResponse;

    // Basic formatting for Teams
    let formattedMessage = message;

    if (data) {
      if (Array.isArray(data)) {
        // Format arrays (vessels, schedules)
        if (data.length > 0) {
          const firstItem = data[0];
          if (firstItem.VesselName || firstItem.name) {
            // Vessel data
            formattedMessage += '\n\n**Vessels:**\n';
            data.slice(0, 5).forEach(vessel => {
              const name = vessel.VesselName || vessel.name;
              const status = vessel.Status || vessel.status || 'Unknown';
              const position = vessel.CurrentPosition || vessel.position || 'N/A';
              formattedMessage += `• **${name}** - ${status} (${position})\n`;
            });
            if (data.length > 5) {
              formattedMessage += `\n_...and ${data.length - 5} more vessels_`;
            }
          } else if (firstItem.vessel_name || firstItem.origin_port) {
            // Schedule data
            formattedMessage += '\n\n**Schedules:**\n';
            data.slice(0, 3).forEach(schedule => {
              const vessel = schedule.vessel_name || 'Unknown Vessel';
              const route = `${schedule.origin_port || 'Unknown'} → ${schedule.destination_port || 'Unknown'}`;
              const sailing = schedule.sailing_date || 'TBD';
              formattedMessage += `• **${vessel}** - ${route} (${sailing})\n`;
            });
          }
        }
      } else if (typeof data === 'object') {
        // Single object response
        formattedMessage += '\n\n**Details:**\n';
        Object.entries(data).forEach(([key, value]) => {
          if (value && typeof value !== 'object') {
            const formattedKey = key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
            formattedMessage += `• **${formattedKey}:** ${value}\n`;
          }
        });
      }
    }

    return {
      text: formattedMessage,
      agentType: agent_type,
      hasStructuredData: !!data
    };
  }

  // Maritime-specific helper methods
  async getVesselStatus(vesselName) {
    try {
      const response = await this.searchVessels(vesselName);
      if (response.success && response.data && response.data.length > 0) {
        return response.data[0];
      }
      return null;
    } catch (error) {
      console.error('[LuigiAPI] Vessel status lookup failed:', error.message);
      return null;
    }
  }

  async getNextSailing(route) {
    try {
      const response = await this.searchSchedules(route);
      if (response.success && response.data && response.data.length > 0) {
        return response.data[0];
      }
      return null;
    } catch (error) {
      console.error('[LuigiAPI] Schedule lookup failed:', error.message);
      return null;
    }
  }

  // Check if message is maritime-related
  isMaritimeQuery(message) {
    const maritimeKeywords = [
      'vessel', 'ship', 'cargo', 'schedule', 'sailing', 'port', 'bol', 'bill of lading',
      'manifest', 'booking', 'container', 'freight', 'shipment', 'tropical', 'tropic',
      'eta', 'departure', 'arrival', 'loading', 'discharging', 'PPB', 'STK', 'MIA', 'NAS'
    ];

    const lowercaseMessage = message.toLowerCase();
    return maritimeKeywords.some(keyword => lowercaseMessage.includes(keyword));
  }
}

module.exports = { LuigiApiClient };