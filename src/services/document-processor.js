'use strict';

const { graphClient } = require('./graph-client');
const { LuigiApiClient } = require('./luigi-api-client');
const supportChannel = require('./support-channel');
const fetch = require('node-fetch');

/**
 * Document processor service for handling various document types
 * Supports text extraction, summarization, and data analysis
 * Extended with maritime document processing via Magellan API
 */
class DocumentProcessor {
  constructor() {
    this.supportedFormats = [
      '.txt', '.md', '.json', '.csv',
      '.pdf', '.docx', '.xlsx', '.pptx'
    ];
    // Maritime document formats for AI extraction
    this.maritimeFormats = ['.pdf', '.jpg', '.jpeg', '.png', '.tiff', '.tif'];
    this.maritimeMimeTypes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/tiff',
    ];
    this.maxFileSize = 50 * 1024 * 1024; // 50MB

    // Luigi/Magellan API client for document analysis
    this.luigiClient = new LuigiApiClient();
  }

  /**
   * Process a document based on input type
   * @param {Object} options - Processing options
   * @param {string} options.text - Direct text content
   * @param {Array} options.attachments - File attachments
   * @param {string} options.url - Document URL
   * @param {string} options.operation - Operation type (extract, summarize, analyze)
   * @returns {Object} Processing results
   */
  async processDocument({ text, attachments, url, operation = 'analyze' }) {
    try {
      let content = '';
      let metadata = {};

      // Process direct text
      if (text) {
        content = text;
        metadata.source = 'direct_text';
        metadata.length = text.length;
      }

      // Process URL
      if (url) {
        const urlContent = await this.fetchFromUrl(url);
        content = urlContent.text || '';
        metadata = { ...metadata, ...urlContent.metadata };
      }

      // Process attachments
      if (attachments && attachments.length > 0) {
        const attachmentResults = await this.processAttachments(attachments);
        content += '\n\n' + attachmentResults.content;
        metadata.attachments = attachmentResults.metadata;
      }

      // Perform requested operation
      let result;
      switch (operation) {
        case 'extract':
          result = await this.extractData(content, metadata);
          break;
        case 'summarize':
          result = await this.summarize(content, metadata);
          break;
        case 'analyze':
        default:
          result = await this.analyze(content, metadata);
          break;
      }

      return {
        success: true,
        operation,
        ...result,
        metadata
      };
    } catch (error) {
      console.error('[DocumentProcessor] Error processing document:', error);
      return {
        success: false,
        error: error.message,
        operation
      };
    }
  }

  /**
   * Fetch document content from URL
   * @param {string} url - Document URL
   * @returns {Object} Document content and metadata
   */
  async fetchFromUrl(url) {
    try {
      // Handle SharePoint/OneDrive URLs
      if (url.includes('sharepoint.com') || url.includes('1drv.ms')) {
        return await this.fetchFromSharePoint(url);
      }

      // Handle regular URLs
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Teams-Claude-Bot/1.0'
        },
        timeout: 30000
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch document: ${response.statusText}`);
      }

      const contentType = response.headers.get('content-type');
      const contentLength = response.headers.get('content-length');

      // Check file size
      if (contentLength && parseInt(contentLength) > this.maxFileSize) {
        throw new Error('File too large (max 50MB)');
      }

      let text = '';
      let metadata = {
        source: 'url',
        url,
        contentType,
        size: contentLength ? parseInt(contentLength) : null
      };

      // Handle different content types
      if (contentType.includes('text') || contentType.includes('json')) {
        text = await response.text();
      } else if (contentType.includes('pdf')) {
        // For PDF, we'd need a PDF parsing library
        text = '[PDF content - requires parsing]';
        metadata.requiresProcessing = true;
      } else {
        text = '[Binary content - requires processing]';
        metadata.requiresProcessing = true;
      }

      return { text, metadata };
    } catch (error) {
      console.error('[DocumentProcessor] Error fetching from URL:', error);
      throw error;
    }
  }

  /**
   * Fetch document from SharePoint/OneDrive
   * @param {string} url - SharePoint/OneDrive URL
   * @returns {Object} Document content and metadata
   */
  async fetchFromSharePoint(url) {
    try {
      const client = await graphClient();
      
      // Extract drive item ID from URL
      // This is simplified - real implementation would need proper URL parsing
      const driveItemId = this.extractDriveItemId(url);
      
      // Get file metadata
      const fileInfo = await client
        .api(`/drives/root/items/${driveItemId}`)
        .get();

      // Download file content
      const downloadUrl = fileInfo['@microsoft.graph.downloadUrl'];
      const response = await fetch(downloadUrl);
      const content = await response.text();

      return {
        text: content,
        metadata: {
          source: 'sharepoint',
          name: fileInfo.name,
          size: fileInfo.size,
          createdBy: fileInfo.createdBy?.user?.displayName,
          lastModifiedBy: fileInfo.lastModifiedBy?.user?.displayName,
          createdDateTime: fileInfo.createdDateTime,
          lastModifiedDateTime: fileInfo.lastModifiedDateTime
        }
      };
    } catch (error) {
      console.error('[DocumentProcessor] Error fetching from SharePoint:', error);
      throw error;
    }
  }

  /**
   * Process file attachments
   * @param {Array} attachments - Array of attachment objects
   * @returns {Object} Combined content and metadata
   */
  async processAttachments(attachments) {
    const results = {
      content: '',
      metadata: []
    };

    for (const attachment of attachments) {
      try {
        const { contentType, contentUrl, name } = attachment;
        
        // Check if format is supported
        const extension = name ? name.substring(name.lastIndexOf('.')) : '';
        if (!this.supportedFormats.includes(extension.toLowerCase())) {
          results.metadata.push({
            name,
            status: 'unsupported_format',
            extension
          });
          continue;
        }

        // Fetch attachment content
        if (contentUrl) {
          const attachmentContent = await this.fetchFromUrl(contentUrl);
          results.content += `\n\n--- ${name} ---\n${attachmentContent.text}`;
          results.metadata.push({
            name,
            status: 'processed',
            ...attachmentContent.metadata
          });
        }
      } catch (error) {
        results.metadata.push({
          name: attachment.name,
          status: 'error',
          error: error.message
        });
      }
    }

    return results;
  }

  /**
   * Extract structured data from content
   * @param {string} content - Document content
   * @param {Object} metadata - Document metadata
   * @returns {Object} Extracted data
   */
  async extractData(content, metadata) {
    // Extract key information
    const extraction = {
      summary: this.generateQuickSummary(content),
      keyPoints: this.extractKeyPoints(content),
      entities: this.extractEntities(content),
      statistics: this.calculateStatistics(content)
    };

    return extraction;
  }

  /**
   * Summarize document content
   * @param {string} content - Document content
   * @param {Object} metadata - Document metadata
   * @returns {Object} Summary results
   */
  async summarize(content, metadata) {
    const summary = {
      brief: this.generateQuickSummary(content),
      keyPoints: this.extractKeyPoints(content),
      wordCount: content.split(/\s+/).length,
      characterCount: content.length,
      estimatedReadTime: Math.ceil(content.split(/\s+/).length / 200) // 200 words per minute
    };

    // Add section summaries for long documents
    if (content.length > 5000) {
      summary.sections = this.extractSections(content);
    }

    return { summary };
  }

  /**
   * Analyze document content
   * @param {string} content - Document content
   * @param {Object} metadata - Document metadata
   * @returns {Object} Analysis results
   */
  async analyze(content, metadata) {
    const analysis = {
      summary: this.generateQuickSummary(content),
      keyPoints: this.extractKeyPoints(content),
      entities: this.extractEntities(content),
      sentiment: this.analyzeSentiment(content),
      topics: this.extractTopics(content),
      statistics: this.calculateStatistics(content),
      questions: this.generateQuestions(content)
    };

    return { analysis };
  }

  /**
   * Generate a quick summary of content
   * @param {string} content - Document content
   * @returns {string} Summary
   */
  generateQuickSummary(content) {
    if (!content) return 'No content to summarize';
    
    // Simple summary: first 500 characters or first paragraph
    const firstParagraph = content.split('\n\n')[0];
    const summary = firstParagraph.length > 500 
      ? firstParagraph.substring(0, 497) + '...'
      : firstParagraph;
    
    return summary;
  }

  /**
   * Extract key points from content
   * @param {string} content - Document content
   * @returns {Array} Key points
   */
  extractKeyPoints(content) {
    const keyPoints = [];
    
    // Look for bullet points or numbered lists
    const lines = content.split('\n');
    for (const line of lines) {
      if (line.match(/^[\*\-•]\s+/) || line.match(/^\d+\.\s+/)) {
        const point = line.replace(/^[\*\-•\d\.]\s+/, '').trim();
        if (point.length > 10) {
          keyPoints.push(point);
        }
      }
    }

    // If no bullet points found, extract sentences with key phrases
    if (keyPoints.length === 0) {
      const sentences = content.match(/[^.!?]+[.!?]+/g) || [];
      const keyPhrases = ['important', 'key', 'critical', 'essential', 'must', 'should', 'required'];
      
      for (const sentence of sentences.slice(0, 10)) {
        if (keyPhrases.some(phrase => sentence.toLowerCase().includes(phrase))) {
          keyPoints.push(sentence.trim());
        }
      }
    }

    return keyPoints.slice(0, 5); // Return top 5 key points
  }

  /**
   * Extract named entities from content
   * @param {string} content - Document content
   * @returns {Object} Extracted entities
   */
  extractEntities(content) {
    const entities = {
      emails: [],
      urls: [],
      dates: [],
      numbers: [],
      capitalized: []
    };

    // Extract emails
    const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
    entities.emails = [...new Set(content.match(emailRegex) || [])];

    // Extract URLs
    const urlRegex = /https?:\/\/(www\.)?[-a-zA-Z0-9@:%._\+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b([-a-zA-Z0-9()@:%_\+.~#?&//=]*)/g;
    entities.urls = [...new Set(content.match(urlRegex) || [])];

    // Extract dates (simple pattern)
    const dateRegex = /\b\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}\b|\b\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}\b/g;
    entities.dates = [...new Set(content.match(dateRegex) || [])];

    // Extract numbers
    const numberRegex = /\b\d+(?:,\d{3})*(?:\.\d+)?\b/g;
    entities.numbers = [...new Set(content.match(numberRegex) || [])].slice(0, 10);

    // Extract capitalized words (potential names/places)
    const capitalizedRegex = /\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\b/g;
    const capitalizedWords = content.match(capitalizedRegex) || [];
    entities.capitalized = [...new Set(capitalizedWords)]
      .filter(word => word.length > 3)
      .slice(0, 10);

    return entities;
  }

  /**
   * Analyze sentiment of content
   * @param {string} content - Document content
   * @returns {Object} Sentiment analysis
   */
  analyzeSentiment(content) {
    // Simple sentiment analysis based on word counts
    const positive = ['good', 'great', 'excellent', 'positive', 'success', 'happy', 'beneficial'];
    const negative = ['bad', 'poor', 'negative', 'failure', 'problem', 'issue', 'concern'];
    
    const lowerContent = content.toLowerCase();
    let positiveCount = 0;
    let negativeCount = 0;
    
    positive.forEach(word => {
      const regex = new RegExp(`\\b${word}\\b`, 'gi');
      const matches = lowerContent.match(regex);
      positiveCount += matches ? matches.length : 0;
    });
    
    negative.forEach(word => {
      const regex = new RegExp(`\\b${word}\\b`, 'gi');
      const matches = lowerContent.match(regex);
      negativeCount += matches ? matches.length : 0;
    });
    
    let sentiment = 'neutral';
    if (positiveCount > negativeCount * 1.5) {
      sentiment = 'positive';
    } else if (negativeCount > positiveCount * 1.5) {
      sentiment = 'negative';
    }
    
    return {
      sentiment,
      positiveCount,
      negativeCount,
      confidence: 'low' // Simple analysis has low confidence
    };
  }

  /**
   * Extract main topics from content
   * @param {string} content - Document content
   * @returns {Array} Main topics
   */
  extractTopics(content) {
    // Extract frequently occurring words (simple topic modeling)
    const words = content.toLowerCase()
      .replace(/[^\w\s]/g, '')
      .split(/\s+/)
      .filter(word => word.length > 4); // Filter short words
    
    const wordFreq = {};
    const stopWords = ['about', 'after', 'before', 'being', 'between', 'during', 'through', 'where', 'which', 'while', 'would'];
    
    words.forEach(word => {
      if (!stopWords.includes(word)) {
        wordFreq[word] = (wordFreq[word] || 0) + 1;
      }
    });
    
    // Get top topics
    const topics = Object.entries(wordFreq)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([word, count]) => ({ word, count }));
    
    return topics;
  }

  /**
   * Calculate document statistics
   * @param {string} content - Document content
   * @returns {Object} Statistics
   */
  calculateStatistics(content) {
    const words = content.split(/\s+/).filter(w => w.length > 0);
    const sentences = content.split(/[.!?]+/).filter(s => s.trim().length > 0);
    const paragraphs = content.split(/\n\n+/).filter(p => p.trim().length > 0);
    
    return {
      characterCount: content.length,
      wordCount: words.length,
      sentenceCount: sentences.length,
      paragraphCount: paragraphs.length,
      averageWordLength: words.length > 0 
        ? Math.round(words.reduce((sum, word) => sum + word.length, 0) / words.length * 10) / 10 
        : 0,
      averageSentenceLength: sentences.length > 0
        ? Math.round(words.length / sentences.length * 10) / 10
        : 0,
      estimatedReadTime: Math.ceil(words.length / 200) // minutes at 200 wpm
    };
  }

  /**
   * Generate questions about the content
   * @param {string} content - Document content
   * @returns {Array} Generated questions
   */
  generateQuestions(content) {
    const questions = [];
    const lines = content.split('\n').slice(0, 10); // Look at first 10 lines
    
    // Generate questions based on content patterns
    lines.forEach(line => {
      if (line.includes('is')) {
        questions.push(`What ${line.substring(line.indexOf('is')).substring(0, 50)}?`);
      }
      if (line.match(/\d+/)) {
        questions.push(`What is the significance of the numbers mentioned?`);
      }
    });
    
    // Add generic questions if none found
    if (questions.length === 0) {
      questions.push(
        'What is the main topic of this document?',
        'What are the key takeaways?',
        'Who is the intended audience?'
      );
    }
    
    return questions.slice(0, 3);
  }

  /**
   * Extract sections from long documents
   * @param {string} content - Document content
   * @returns {Array} Document sections
   */
  extractSections(content) {
    const sections = [];
    const parts = content.split(/\n#{1,3}\s+/); // Split by markdown headers
    
    if (parts.length === 1) {
      // No markdown headers, split by paragraphs
      const paragraphs = content.split(/\n\n+/);
      const sectionSize = Math.ceil(paragraphs.length / 3);
      
      for (let i = 0; i < paragraphs.length; i += sectionSize) {
        const sectionContent = paragraphs.slice(i, i + sectionSize).join('\n\n');
        sections.push({
          title: `Section ${sections.length + 1}`,
          summary: this.generateQuickSummary(sectionContent),
          wordCount: sectionContent.split(/\s+/).length
        });
      }
    } else {
      // Process markdown sections
      parts.forEach((part, index) => {
        if (part.trim()) {
          const lines = part.split('\n');
          const title = index === 0 ? 'Introduction' : lines[0] || `Section ${index}`;
          const content = index === 0 ? part : lines.slice(1).join('\n');
          
          sections.push({
            title: title.substring(0, 100),
            summary: this.generateQuickSummary(content),
            wordCount: content.split(/\s+/).length
          });
        }
      });
    }
    
    return sections;
  }

  /**
   * Extract drive item ID from SharePoint URL
   * @param {string} url - SharePoint URL
   * @returns {string} Drive item ID
   */
  extractDriveItemId(url) {
    // This is a simplified extraction - real implementation would be more complex
    const match = url.match(/\/([a-zA-Z0-9\-_]+)$/);
    return match ? match[1] : null;
  }

  // ===========================================================================
  // MARITIME DOCUMENT PROCESSING (Teams → Magellan → Tropical)
  // ===========================================================================

  /**
   * Check if a file is a maritime document suitable for AI extraction
   * @param {string} contentType - MIME type
   * @param {string} filename - Original filename
   * @returns {boolean} True if maritime document
   */
  isMaritimeDocument(contentType, filename) {
    // Check MIME type
    if (this.maritimeMimeTypes.includes(contentType)) {
      return true;
    }
    // Fallback: check extension
    if (filename) {
      const ext = filename.substring(filename.lastIndexOf('.')).toLowerCase();
      return this.maritimeFormats.includes(ext);
    }
    return false;
  }

  /**
   * Download file from Teams attachment URL
   * Handles both direct URLs and Graph API downloads
   *
   * @param {Object} attachment - Teams attachment object
   * @param {string} attachment.contentUrl - File URL
   * @param {string} attachment.name - Filename
   * @param {string} attachment.contentType - MIME type
   * @param {string} accessToken - Optional access token for Graph API
   * @returns {Object} { buffer, filename, contentType }
   */
  async downloadTeamsAttachment(attachment, accessToken = null) {
    const { contentUrl, name, contentType } = attachment;

    try {
      console.log(`[DocumentProcessor] Downloading attachment: ${name}`);

      let response;

      // Check if URL requires Graph API authentication
      if (contentUrl.includes('graph.microsoft.com') || contentUrl.includes('sharepoint.com')) {
        // Use Graph API with token
        const client = await graphClient();
        // For Graph API downloads, we need to handle the download URL extraction
        response = await fetch(contentUrl, {
          headers: {
            'Authorization': `Bearer ${accessToken || ''}`,
            'User-Agent': 'TeamsBot/1.0.0',
          },
          timeout: 30000,
        });
      } else {
        // Direct URL download (e.g., Teams file service)
        response = await fetch(contentUrl, {
          headers: {
            'User-Agent': 'TeamsBot/1.0.0',
          },
          timeout: 30000,
        });
      }

      if (!response.ok) {
        throw new Error(`Failed to download file: ${response.status} ${response.statusText}`);
      }

      const buffer = await response.buffer();

      // Validate file size
      if (buffer.length > this.maxFileSize) {
        throw new Error(`File too large: ${Math.round(buffer.length / 1024 / 1024)}MB (max ${this.maxFileSize / 1024 / 1024}MB)`);
      }

      console.log(`[DocumentProcessor] Downloaded ${name}: ${Math.round(buffer.length / 1024)}KB`);

      return {
        buffer,
        filename: name,
        contentType: contentType || 'application/octet-stream',
      };
    } catch (error) {
      console.error(`[DocumentProcessor] Download failed for ${name}:`, error.message);
      throw error;
    }
  }

  /**
   * Process a single maritime document through Magellan AI extraction
   *
   * @param {Object} attachment - Teams attachment object
   * @param {Object} context - Teams context (userId, conversationId, etc.)
   * @returns {Object} Extraction result with documentType, confidence, fields
   */
  async processMaritimeDocument(attachment, context = {}) {
    const startTime = Date.now();
    const { name, contentType } = attachment;

    try {
      console.log(`[DocumentProcessor] Processing maritime document: ${name}`);

      // 1. Download the file
      const { buffer, filename } = await this.downloadTeamsAttachment(attachment);

      // 2. Call Magellan API for AI extraction
      const result = await this.luigiClient.analyzeDocumentWithMagellan(
        buffer,
        filename,
        contentType
      );

      // 3. Add Teams context metadata
      result.teamsContext = {
        userId: context.userId,
        userName: context.userName,
        conversationId: context.conversationId,
        messageId: context.messageId,
        processedAt: new Date().toISOString(),
        totalProcessingTime: Date.now() - startTime,
      };

      // 4. Alert support channel for low confidence extractions
      if (result.confidence && result.confidence < 0.6) {
        supportChannel.postLowConfidenceAlert({
          filename: name,
          documentType: result.documentType,
          confidence: result.confidence,
          bookingNumber: result.fields?.bookingNumber || result.fields?.bl_number,
          userId: context.userName || context.userId,
        }).catch(e => console.warn('[DocumentProcessor] Low confidence alert failed:', e.message));
      }

      return result;
    } catch (error) {
      console.error(`[DocumentProcessor] Maritime document processing failed:`, error.message);

      // Post to support channel for visibility
      supportChannel.postDocumentError({
        filename: name,
        error: error.message,
        userId: context.userId,
        userName: context.userName,
        conversationId: context.conversationId,
      }).catch(e => console.warn('[DocumentProcessor] Support channel post failed:', e.message));

      return {
        success: false,
        error: error.message,
        filename: name,
        contentType,
        processingTime: Date.now() - startTime,
      };
    }
  }

  /**
   * Process multiple maritime documents in parallel
   *
   * @param {Array} attachments - Array of Teams attachment objects
   * @param {Object} context - Teams context
   * @param {Function} onProgress - Progress callback (completed, total, result)
   * @returns {Object} Batch results with individual extraction results
   */
  async processMaritimeDocumentBatch(attachments, context = {}, onProgress = null) {
    const batchId = `batch-${Date.now()}`;
    const startTime = Date.now();
    const total = attachments.length;
    const results = [];

    console.log(`[DocumentProcessor] Processing batch of ${total} documents (ID: ${batchId})`);

    // Process all documents in parallel with Promise.allSettled
    const promises = attachments.map(async (attachment, index) => {
      try {
        const result = await this.processMaritimeDocument(attachment, context);
        result.batchIndex = index;
        result.batchId = batchId;
        return result;
      } catch (error) {
        return {
          success: false,
          error: error.message,
          filename: attachment.name,
          batchIndex: index,
          batchId,
        };
      }
    });

    // Wait for all to complete and track progress
    const settled = await Promise.allSettled(promises);

    for (let i = 0; i < settled.length; i++) {
      const outcome = settled[i];
      const result = outcome.status === 'fulfilled'
        ? outcome.value
        : { success: false, error: outcome.reason?.message || 'Unknown error', batchIndex: i };

      results.push(result);

      // Call progress callback if provided
      if (onProgress) {
        try {
          await onProgress(results.length, total, result);
        } catch (err) {
          console.warn(`[DocumentProcessor] Progress callback error:`, err.message);
        }
      }
    }

    const successCount = results.filter(r => r.success).length;
    const failCount = results.filter(r => !r.success).length;
    const totalTime = Date.now() - startTime;

    console.log(`[DocumentProcessor] Batch complete: ${successCount} success, ${failCount} failed (${totalTime}ms)`);

    return {
      batchId,
      total,
      successCount,
      failCount,
      results,
      processingTime: totalTime,
    };
  }

  /**
   * Handle document approval action
   * Submits extraction to Tropical API
   *
   * @param {string} extractionId - Extraction ID to approve
   * @param {string} documentType - Document type
   * @param {Object} fields - Extracted fields (possibly edited)
   * @returns {Object} Submission result
   */
  async approveDocument(extractionId, documentType, fields = {}) {
    console.log(`[DocumentProcessor] Approving document: ${extractionId}`);

    try {
      // Submit to Tropical API via Magellan
      const result = await this.luigiClient.submitToTropical(
        extractionId,
        documentType,
        fields
      );

      if (result.success) {
        // Update extraction status
        await this.luigiClient.updateExtractionStatus(extractionId, 'submitted', {
          tropicalDocumentId: result.tropicalDocumentId,
        });
      }

      return result;
    } catch (error) {
      console.error(`[DocumentProcessor] Approval failed:`, error.message);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Handle document rejection action
   *
   * @param {string} extractionId - Extraction ID to reject
   * @param {string} reason - Optional rejection reason
   * @returns {Object} Result
   */
  async rejectDocument(extractionId, reason = '') {
    console.log(`[DocumentProcessor] Rejecting document: ${extractionId}`);

    try {
      const result = await this.luigiClient.updateExtractionStatus(extractionId, 'rejected', {
        reason,
        rejectedAt: new Date().toISOString(),
      });

      return {
        success: true,
        extractionId,
        status: 'rejected',
        message: 'Document rejected',
      };
    } catch (error) {
      console.error(`[DocumentProcessor] Rejection failed:`, error.message);
      return {
        success: false,
        error: error.message,
      };
    }
  }

  /**
   * Handle batch approval action
   *
   * @param {Array} extractionIds - Array of extraction IDs to approve
   * @returns {Object} Batch approval results
   */
  async approveBatch(extractionIds) {
    console.log(`[DocumentProcessor] Approving batch of ${extractionIds.length} documents`);

    const results = await Promise.allSettled(
      extractionIds.map(async (id) => {
        const extraction = await this.luigiClient.getExtraction(id);
        if (extraction) {
          return await this.approveDocument(id, extraction.documentType, extraction.fields);
        }
        return { success: false, error: 'Extraction not found' };
      })
    );

    const approved = results.filter(r => r.status === 'fulfilled' && r.value.success).length;
    const failed = extractionIds.length - approved;

    return {
      total: extractionIds.length,
      approved,
      failed,
      results: results.map(r => r.status === 'fulfilled' ? r.value : { success: false, error: r.reason?.message }),
    };
  }

  /**
   * Handle batch rejection action
   *
   * @param {Array} extractionIds - Array of extraction IDs to reject
   * @param {string} reason - Rejection reason
   * @returns {Object} Batch rejection results
   */
  async rejectBatch(extractionIds, reason = '') {
    console.log(`[DocumentProcessor] Rejecting batch of ${extractionIds.length} documents`);

    const results = await Promise.allSettled(
      extractionIds.map(id => this.rejectDocument(id, reason))
    );

    const rejected = results.filter(r => r.status === 'fulfilled' && r.value.success).length;
    const failed = extractionIds.length - rejected;

    return {
      total: extractionIds.length,
      rejected,
      failed,
      results: results.map(r => r.status === 'fulfilled' ? r.value : { success: false, error: r.reason?.message }),
    };
  }
}

// Export singleton instance
const documentProcessor = new DocumentProcessor();

// Export main processing function for backward compatibility
async function processDocument(options) {
  return documentProcessor.processDocument(options);
}

module.exports = {
  processDocument,
  DocumentProcessor,
  documentProcessor
};