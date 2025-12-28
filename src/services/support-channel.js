'use strict';

const { TeamsGraphClient } = require('./graph-client');

/**
 * Support Channel Service
 * Posts issues, errors, and feedback to the Luigi Support channel
 */
class SupportChannelService {
  constructor() {
    this.teamId = process.env.SUPPORT_CHANNEL_TEAM_ID;
    this.channelId = process.env.SUPPORT_CHANNEL_ID;
    this.enabled = !!(this.teamId && this.channelId);
  }

  /**
   * Check if support channel is configured
   */
  isEnabled() {
    return this.enabled;
  }

  /**
   * Post a document processing error to support channel
   */
  async postDocumentError(context) {
    if (!this.enabled) {
      console.log('[SupportChannel] Not configured, skipping error post');
      return null;
    }

    const { filename, error, userId, userName, conversationId } = context;

    const message = {
      body: {
        contentType: 'html',
        content: `
          <div style="border-left: 4px solid #d32f2f; padding-left: 12px;">
            <h3>Document Processing Error</h3>
            <p><strong>File:</strong> ${filename || 'Unknown'}</p>
            <p><strong>Error:</strong> ${error || 'Unknown error'}</p>
            <p><strong>User:</strong> ${userName || userId || 'Unknown'}</p>
            <p><strong>Time:</strong> ${new Date().toISOString()}</p>
            <p><strong>Conversation:</strong> <code>${conversationId || 'N/A'}</code></p>
          </div>
        `
      }
    };

    try {
      return await TeamsGraphClient.sendChannelMessage(this.teamId, this.channelId, message.body.content, 'html');
    } catch (err) {
      console.error('[SupportChannel] Failed to post error:', err.message);
      return null;
    }
  }

  /**
   * Post a feature request or feedback
   */
  async postFeedback(context) {
    if (!this.enabled) return null;

    const { type, message, userId, userName } = context;
    const icon = type === 'bug' ? '🐛' : type === 'feature' ? '💡' : '📝';

    const content = `
      <div style="border-left: 4px solid #1976d2; padding-left: 12px;">
        <h3>${icon} ${type === 'bug' ? 'Bug Report' : type === 'feature' ? 'Feature Request' : 'Feedback'}</h3>
        <p>${message}</p>
        <p><strong>From:</strong> ${userName || userId || 'Anonymous'}</p>
        <p><strong>Time:</strong> ${new Date().toISOString()}</p>
      </div>
    `;

    try {
      return await TeamsGraphClient.sendChannelMessage(this.teamId, this.channelId, content, 'html');
    } catch (err) {
      console.error('[SupportChannel] Failed to post feedback:', err.message);
      return null;
    }
  }

  /**
   * Post extraction stats summary (daily digest)
   */
  async postDailyStats(stats) {
    if (!this.enabled) return null;

    const { total, approved, rejected, failed, avgConfidence } = stats;
    const successRate = total > 0 ? ((approved / total) * 100).toFixed(1) : 0;

    const content = `
      <div style="border-left: 4px solid #388e3c; padding-left: 12px;">
        <h3>📊 Daily Document Stats</h3>
        <table>
          <tr><td><strong>Total Processed:</strong></td><td>${total}</td></tr>
          <tr><td><strong>Approved:</strong></td><td>${approved}</td></tr>
          <tr><td><strong>Rejected:</strong></td><td>${rejected}</td></tr>
          <tr><td><strong>Failed:</strong></td><td>${failed}</td></tr>
          <tr><td><strong>Success Rate:</strong></td><td>${successRate}%</td></tr>
          <tr><td><strong>Avg Confidence:</strong></td><td>${(avgConfidence * 100).toFixed(1)}%</td></tr>
        </table>
        <p><em>Report generated: ${new Date().toISOString()}</em></p>
      </div>
    `;

    try {
      return await TeamsGraphClient.sendChannelMessage(this.teamId, this.channelId, content, 'html');
    } catch (err) {
      console.error('[SupportChannel] Failed to post stats:', err.message);
      return null;
    }
  }

  /**
   * Post low confidence alert
   */
  async postLowConfidenceAlert(context) {
    if (!this.enabled) return null;

    const { filename, documentType, confidence, bookingNumber, userId } = context;

    const content = `
      <div style="border-left: 4px solid #f57c00; padding-left: 12px;">
        <h3>⚠️ Low Confidence Extraction</h3>
        <p><strong>File:</strong> ${filename}</p>
        <p><strong>Type:</strong> ${documentType}</p>
        <p><strong>Confidence:</strong> ${(confidence * 100).toFixed(1)}%</p>
        <p><strong>Booking:</strong> ${bookingNumber || 'Not detected'}</p>
        <p><strong>User:</strong> ${userId || 'Unknown'}</p>
        <p><em>Manual review recommended</em></p>
      </div>
    `;

    try {
      return await TeamsGraphClient.sendChannelMessage(this.teamId, this.channelId, content, 'html');
    } catch (err) {
      console.error('[SupportChannel] Failed to post alert:', err.message);
      return null;
    }
  }
}

module.exports = new SupportChannelService();
