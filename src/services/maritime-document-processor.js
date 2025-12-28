'use strict';

/**
 * Maritime Document Processor
 *
 * Orchestrates document upload workflow for Teams bot:
 * 1. Download file from Teams (contentUrl or Graph API)
 * 2. Convert to base64
 * 3. Call magellan /api/analyze-document via LuigiApiClient
 * 4. Store extraction in Azure SQL
 * 5. Return extraction result for Adaptive Card rendering
 *
 * Design: https://github.com/tropical/magellan/docs/plans/2025-12-26-teams-document-upload-design.md
 */

const fetch = require('node-fetch');
const { LuigiApiClient } = require('./luigi-api-client');
const { graphClient } = require('./graph-client');

// Supported document formats for maritime documents
const SUPPORTED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/tiff',
  'image/tif'
]);

// Max file size: 50MB for PDFs, 20MB for images
const MAX_FILE_SIZES = {
  'application/pdf': 50 * 1024 * 1024,
  'image/jpeg': 20 * 1024 * 1024,
  'image/jpg': 20 * 1024 * 1024,
  'image/png': 20 * 1024 * 1024,
  'image/tiff': 50 * 1024 * 1024,
  'image/tif': 50 * 1024 * 1024
};

class MaritimeDocumentProcessor {
  constructor() {
    this.luigiClient = new LuigiApiClient();
    this.databaseClient = null; // Lazy initialization
  }

  /**
   * Initialize database client (lazy loading)
   */
  async _initDatabaseClient() {
    if (!this.databaseClient) {
      try {
        const { DatabaseClient } = require('./database-client');
        this.databaseClient = new DatabaseClient();
        await this.databaseClient.connect();
      } catch (error) {
        console.warn('[MaritimeDocProcessor] Database client not available:', error.message);
        // Continue without database - extractions won't be persisted
      }
    }
    return this.databaseClient;
  }

  /**
   * Check if a file is a supported document type
   *
   * @param {string} mimeType - MIME type of the file
   * @param {string} filename - Filename (used for extension fallback)
   * @returns {boolean} True if supported
   */
  isSupportedDocument(mimeType, filename = '') {
    if (SUPPORTED_MIME_TYPES.has(mimeType?.toLowerCase())) {
      return true;
    }

    // Fallback: check file extension
    const ext = filename.split('.').pop()?.toLowerCase();
    const extensionMimeMap = {
      'pdf': 'application/pdf',
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'tiff': 'image/tiff',
      'tif': 'image/tiff'
    };
    return extensionMimeMap[ext] !== undefined;
  }

  /**
   * Get normalized MIME type from filename or contentType
   *
   * @param {string} contentType - Content-Type header
   * @param {string} filename - Filename
   * @returns {string} Normalized MIME type
   */
  normalizeMimeType(contentType, filename = '') {
    if (SUPPORTED_MIME_TYPES.has(contentType?.toLowerCase())) {
      return contentType.toLowerCase();
    }

    const ext = filename.split('.').pop()?.toLowerCase();
    const extensionMimeMap = {
      'pdf': 'application/pdf',
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'tiff': 'image/tiff',
      'tif': 'image/tiff'
    };
    return extensionMimeMap[ext] || 'application/octet-stream';
  }

  /**
   * Download file from Teams attachment URL
   *
   * @param {string} contentUrl - Teams attachment content URL
   * @param {string} bearerToken - Bot Framework bearer token (for authenticated downloads)
   * @returns {Object} { buffer, size, contentType }
   */
  async downloadFromTeams(contentUrl, bearerToken = null) {
    const startTime = Date.now();
    console.log(`[MaritimeDocProcessor] Downloading from Teams: ${contentUrl.substring(0, 100)}...`);

    const headers = {
      'User-Agent': 'TeamsBot/1.0.0'
    };

    // Add bearer token for authenticated downloads
    if (bearerToken) {
      headers['Authorization'] = `Bearer ${bearerToken}`;
    }

    try {
      const response = await fetch(contentUrl, {
        headers,
        timeout: 30000
      });

      if (!response.ok) {
        throw new Error(`Download failed: ${response.status} ${response.statusText}`);
      }

      const buffer = await response.buffer();
      const contentType = response.headers.get('content-type') || 'application/octet-stream';
      const duration = Date.now() - startTime;

      console.log(`[MaritimeDocProcessor] Downloaded ${buffer.length} bytes in ${duration}ms`);

      return {
        buffer,
        size: buffer.length,
        contentType
      };
    } catch (error) {
      console.error(`[MaritimeDocProcessor] Download failed:`, error.message);
      throw error;
    }
  }

  /**
   * Download file using Microsoft Graph API (for SharePoint/OneDrive files)
   *
   * @param {string} driveItemUrl - Graph API URL for the file
   * @returns {Object} { buffer, size, contentType }
   */
  async downloadFromGraph(driveItemUrl) {
    const startTime = Date.now();
    console.log(`[MaritimeDocProcessor] Downloading via Graph API...`);

    try {
      const client = await graphClient();
      const driveItem = await client.api(driveItemUrl).get();
      const downloadUrl = driveItem['@microsoft.graph.downloadUrl'];

      if (!downloadUrl) {
        throw new Error('No download URL available for this file');
      }

      const response = await fetch(downloadUrl, { timeout: 30000 });
      const buffer = await response.buffer();
      const duration = Date.now() - startTime;

      console.log(`[MaritimeDocProcessor] Downloaded ${buffer.length} bytes via Graph in ${duration}ms`);

      return {
        buffer,
        size: buffer.length,
        contentType: driveItem.file?.mimeType || 'application/octet-stream'
      };
    } catch (error) {
      console.error(`[MaritimeDocProcessor] Graph download failed:`, error.message);
      throw error;
    }
  }

  /**
   * Process a single document from Teams attachment
   *
   * Full workflow:
   * 1. Validate file type and size
   * 2. Download from Teams
   * 3. Analyze with magellan (Claude Vision + Azure DI)
   * 4. Store extraction in database
   * 5. Return result for card rendering
   *
   * @param {Object} attachment - Teams attachment object
   * @param {Object} context - Teams context (conversationId, userId, etc.)
   * @returns {Object} Extraction result
   */
  async processDocument(attachment, context = {}) {
    const startTime = Date.now();
    const { name, contentType, contentUrl } = attachment;
    const { conversationId, userId, userName, messageId, bearerToken } = context;

    console.log(`[MaritimeDocProcessor] Processing: ${name} (${contentType})`);

    // Validate file type
    if (!this.isSupportedDocument(contentType, name)) {
      return {
        success: false,
        filename: name,
        error: `Unsupported file type: ${contentType}. Supported: PDF, JPEG, PNG, TIFF`,
        processingTime: Date.now() - startTime
      };
    }

    const mimeType = this.normalizeMimeType(contentType, name);

    try {
      // 1. Download file from Teams
      const { buffer, size } = await this.downloadFromTeams(contentUrl, bearerToken);

      // 2. Validate file size
      const maxSize = MAX_FILE_SIZES[mimeType] || 50 * 1024 * 1024;
      if (size > maxSize) {
        return {
          success: false,
          filename: name,
          error: `File too large: ${Math.round(size / 1024 / 1024)}MB (max ${Math.round(maxSize / 1024 / 1024)}MB)`,
          processingTime: Date.now() - startTime
        };
      }

      // 3. Analyze with magellan
      const extraction = await this.luigiClient.analyzeDocumentWithMagellan(buffer, name, mimeType);

      if (!extraction.success) {
        return {
          ...extraction,
          processingTime: Date.now() - startTime
        };
      }

      // 4. Store in database (if available)
      const dbClient = await this._initDatabaseClient();
      if (dbClient) {
        try {
          await dbClient.saveExtraction({
            extractionId: extraction.extractionId,
            filename: name,
            fileSizeBytes: size,
            mimeType: mimeType,
            documentType: extraction.documentType,
            confidence: extraction.confidence,
            extractedFields: JSON.stringify(extraction.fields),
            status: 'pending',
            teamsMessageId: messageId,
            teamsConversationId: conversationId,
            teamsUserId: userId,
            teamsUserName: userName
          });
          console.log(`[MaritimeDocProcessor] Extraction saved to database: ${extraction.extractionId}`);
        } catch (dbError) {
          console.warn(`[MaritimeDocProcessor] Database save failed:`, dbError.message);
          // Continue - extraction is still valid even without persistence
        }
      }

      // 5. Return result
      const processingTime = Date.now() - startTime;
      console.log(`[MaritimeDocProcessor] Processing complete in ${processingTime}ms`);

      return {
        ...extraction,
        id: extraction.extractionId,
        processingTime
      };

    } catch (error) {
      console.error(`[MaritimeDocProcessor] Processing failed:`, error.message);
      return {
        success: false,
        filename: name,
        error: error.message,
        processingTime: Date.now() - startTime
      };
    }
  }

  /**
   * Process multiple documents in parallel
   *
   * @param {Array} attachments - Array of Teams attachment objects
   * @param {Object} context - Teams context
   * @returns {Object} Batch processing result
   */
  async processBatch(attachments, context = {}) {
    const startTime = Date.now();
    const batchId = `batch-${Date.now()}`;

    console.log(`[MaritimeDocProcessor] Processing batch of ${attachments.length} documents (${batchId})`);

    // Filter to supported documents only
    const supportedAttachments = attachments.filter(att =>
      this.isSupportedDocument(att.contentType, att.name)
    );

    if (supportedAttachments.length === 0) {
      return {
        batchId,
        total: attachments.length,
        processed: 0,
        results: [],
        unsupported: attachments.map(att => att.name),
        processingTime: Date.now() - startTime
      };
    }

    // Process all documents in parallel
    const results = await Promise.all(
      supportedAttachments.map(attachment =>
        this.processDocument(attachment, context)
      )
    );

    const successCount = results.filter(r => r.success).length;
    const processingTime = Date.now() - startTime;

    console.log(`[MaritimeDocProcessor] Batch complete: ${successCount}/${results.length} succeeded in ${processingTime}ms`);

    return {
      batchId,
      total: attachments.length,
      processed: results.length,
      successCount,
      failCount: results.length - successCount,
      results,
      unsupported: attachments
        .filter(att => !this.isSupportedDocument(att.contentType, att.name))
        .map(att => att.name),
      processingTime
    };
  }

  /**
   * Handle approval action from Adaptive Card
   *
   * @param {string} extractionId - Extraction ID to approve
   * @param {string} documentType - Document type
   * @param {Object} fields - Optional edited fields
   * @param {Object} context - Teams context
   * @returns {Object} Approval result
   */
  async approveExtraction(extractionId, documentType, fields = null, context = {}) {
    console.log(`[MaritimeDocProcessor] Approving extraction: ${extractionId}`);

    try {
      // Get current extraction if fields not provided
      if (!fields) {
        const extraction = await this.luigiClient.getExtraction(extractionId);
        if (!extraction) {
          throw new Error('Extraction not found');
        }
        fields = extraction.fields;
      }

      // Submit to Tropical API
      const submitResult = await this.luigiClient.submitToTropical(extractionId, documentType, fields);

      if (!submitResult.success) {
        throw new Error(submitResult.error || 'Tropical submission failed');
      }

      // Update extraction status
      await this.luigiClient.updateExtractionStatus(extractionId, 'submitted', {
        tropicalDocumentId: submitResult.tropicalDocumentId,
        approvedBy: context.userId,
        approvedByName: context.userName
      });

      // Update database if available
      const dbClient = await this._initDatabaseClient();
      if (dbClient) {
        await dbClient.updateExtractionStatus(extractionId, 'submitted', {
          tropicalDocumentId: submitResult.tropicalDocumentId,
          submittedAt: new Date().toISOString()
        });

        // Save to type-specific table
        await dbClient.saveApprovedDocument(extractionId, documentType, fields);
      }

      return {
        success: true,
        extractionId,
        tropicalDocumentId: submitResult.tropicalDocumentId,
        message: 'Document submitted to Tropical successfully'
      };

    } catch (error) {
      console.error(`[MaritimeDocProcessor] Approval failed:`, error.message);
      return {
        success: false,
        extractionId,
        error: error.message
      };
    }
  }

  /**
   * Handle rejection action from Adaptive Card
   *
   * @param {string} extractionId - Extraction ID to reject
   * @param {string} reason - Optional rejection reason
   * @param {Object} context - Teams context
   * @returns {Object} Rejection result
   */
  async rejectExtraction(extractionId, reason = '', context = {}) {
    console.log(`[MaritimeDocProcessor] Rejecting extraction: ${extractionId}`);

    try {
      // Update extraction status
      await this.luigiClient.updateExtractionStatus(extractionId, 'rejected', {
        reason,
        rejectedBy: context.userId,
        rejectedByName: context.userName
      });

      // Update database if available
      const dbClient = await this._initDatabaseClient();
      if (dbClient) {
        await dbClient.updateExtractionStatus(extractionId, 'rejected', { reason });
      }

      return {
        success: true,
        extractionId,
        message: 'Document rejected'
      };

    } catch (error) {
      console.error(`[MaritimeDocProcessor] Rejection failed:`, error.message);
      return {
        success: false,
        extractionId,
        error: error.message
      };
    }
  }

  /**
   * Handle batch approval
   *
   * @param {Array} extractionIds - Array of extraction IDs
   * @param {Object} context - Teams context
   * @returns {Object} Batch approval result
   */
  async approveBatch(extractionIds, context = {}) {
    console.log(`[MaritimeDocProcessor] Approving batch of ${extractionIds.length} extractions`);

    const results = await Promise.all(
      extractionIds.map(async (id) => {
        const extraction = await this.luigiClient.getExtraction(id);
        if (!extraction) {
          return { success: false, extractionId: id, error: 'Not found' };
        }
        return this.approveExtraction(id, extraction.documentType, extraction.fields, context);
      })
    );

    const successCount = results.filter(r => r.success).length;

    return {
      total: extractionIds.length,
      approved: successCount,
      failed: extractionIds.length - successCount,
      results
    };
  }

  /**
   * Handle batch rejection
   *
   * @param {Array} extractionIds - Array of extraction IDs
   * @param {string} reason - Rejection reason
   * @param {Object} context - Teams context
   * @returns {Object} Batch rejection result
   */
  async rejectBatch(extractionIds, reason = '', context = {}) {
    console.log(`[MaritimeDocProcessor] Rejecting batch of ${extractionIds.length} extractions`);

    const results = await Promise.all(
      extractionIds.map(id => this.rejectExtraction(id, reason, context))
    );

    const successCount = results.filter(r => r.success).length;

    return {
      total: extractionIds.length,
      rejected: successCount,
      failed: extractionIds.length - successCount,
      results
    };
  }
}

// Export singleton instance and class
const maritimeDocumentProcessor = new MaritimeDocumentProcessor();

module.exports = {
  MaritimeDocumentProcessor,
  maritimeDocumentProcessor,
  // Convenience exports
  processDocument: (attachment, context) => maritimeDocumentProcessor.processDocument(attachment, context),
  processBatch: (attachments, context) => maritimeDocumentProcessor.processBatch(attachments, context),
  approveExtraction: (id, type, fields, context) => maritimeDocumentProcessor.approveExtraction(id, type, fields, context),
  rejectExtraction: (id, reason, context) => maritimeDocumentProcessor.rejectExtraction(id, reason, context)
};
