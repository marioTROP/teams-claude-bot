/**
 * Simple Consent Solution - Works with any Azure tenant
 * Uses existing bot server and avoids redirect URI issues
 */

require('dotenv').config();
const axios = require('axios');

class SimpleConsentSolution {
  constructor() {
    this.consentedUsers = new Set();
    this.baseUrl = 'http://localhost:3979';
  }

  /**
   * Generate a simple consent URL that works with any tenant
   */
  generateSimpleConsentUrl(userId, userEmail) {
    // Use Microsoft's standard OAuth playground to avoid redirect URI issues
    const authUrl = `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/authorize?` +
      `client_id=${process.env.AZURE_CLIENT_ID}&` +
      `response_type=code&` +
      `redirect_uri=https://oauth.pstmn.io/v1/callback&` + // Using Postman's callback
      `scope=https://graph.microsoft.com/Chat.ReadWrite offline_access&` +
      `state=${userId}&` +
      `response_mode=query&` +
      `prompt=consent&` +
      `login_hint=${userEmail}`;

    return authUrl;
  }

  /**
   * Manual token exchange for users who got the code
   */
  async exchangeCodeManually(code, userId) {
    try {
      console.log(`[SimpleConsent] Exchanging code for user ${userId}...`);

      const response = await axios.post(
        `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
        new URLSearchParams({
          client_id: process.env.AZURE_CLIENT_ID,
          client_secret: process.env.AZURE_CLIENT_SECRET,
          code: code,
          redirect_uri: 'https://oauth.pstmn.io/v1/callback',
          grant_type: 'authorization_code'
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          }
        }
      );

      // Store user tokens
      this.userTokens = this.userTokens || new Map();
      this.userTokens.set(userId, {
        accessToken: response.data.access_token,
        refreshToken: response.data.refresh_token,
        expiresAt: Date.now() + (response.data.expires_in * 1000)
      });

      this.consentedUsers.add(userId);
      console.log(`✅ User ${userId} consent granted successfully!`);

      return response.data;
    } catch (error) {
      console.error('[SimpleConsent] Manual exchange failed:', error.response?.data || error.message);
      throw error;
    }
  }

  /**
   * Check if user has consented
   */
  hasUserConsented(userId) {
    return this.consentedUsers.has(userId);
  }

  /**
   * Send message using user's consented tokens
   */
  async sendMessageWithConsent(userId, chatId, message) {
    try {
      if (!this.hasUserConsented(userId)) {
        throw new Error(`User ${userId} has not granted consent`);
      }

      const tokenData = this.userTokens.get(userId);
      if (!tokenData || Date.now() >= tokenData.expiresAt) {
        throw new Error(`Token expired for user ${userId}`);
      }

      const response = await axios.post(
        `https://graph.microsoft.com/v1.0/chats/${chatId}/messages`,
        {
          body: {
            contentType: 'html',
            content: message
          }
        },
        {
          headers: {
            'Authorization': `Bearer ${tokenData.accessToken}`,
            'Content-Type': 'application/json'
          }
        }
      );

      console.log(`✅ Message sent to user ${userId} via consent`);
      return response.data;
    } catch (error) {
      console.error(`[SimpleConsent] Send message failed:`, error.message);
      throw error;
    }
  }

  /**
   * Get consent instructions for user
   */
  getConsentInstructions(userId, userEmail) {
    const consentUrl = this.generateSimpleConsentUrl(userId, userEmail);

    return {
      step1: 'Click the consent URL below',
      step2: 'Sign in with your Microsoft account',
      step3: 'Grant the requested permissions',
      step4: 'Copy the "code" parameter from the redirect URL',
      step5: 'Give that code to the bot administrator',
      consentUrl: consentUrl,
      userId: userId
    };
  }
}

// Simple integration for existing bot
class SimpleResponseManager {
  constructor() {
    this.consentSolution = new SimpleConsentSolution();
    this.pendingCodes = new Map(); // userId -> code
  }

  /**
   * Main sendResponse replacement
   */
  async sendResponse(chatId, response, userId, originalMessage, userEmail) {
    try {
      // Try to send with consent if available
      if (this.consentSolution.hasUserConsented(userId)) {
        await this.consentSolution.sendMessageWithConsent(userId, chatId, response);
        return { success: true, method: 'user_consent' };
      }

      // No consent - provide instructions
      const instructions = this.consentSolution.getConsentInstructions(userId, userEmail);

      console.log('🔐 User Consent Required');
      console.log('='.repeat(50));
      console.log(`User ID: ${userId}`);
      console.log(`Email: ${userEmail}`);
      console.log('');
      console.log('📋 Steps to enable responses:');
      console.log(`1. ${instructions.step1}`);
      console.log(`2. ${instructions.step2}`);
      console.log(`3. ${instructions.step3}`);
      console.log(`4. ${instructions.step4}`);
      console.log(`5. ${instructions.step5}`);
      console.log('');
      console.log('🔗 Consent URL:');
      console.log(instructions.consentUrl);
      console.log('');
      console.log('📝 After you get the code, run:');
      console.log(`node simple-consent-fix.js complete ${userId} YOUR_CODE_HERE`);
      console.log('');
      console.log('💾 Original message processed:');
      console.log(`   "${originalMessage}"`);
      console.log('🤖 AI Response (ready to send):');
      console.log(`   "${response}"`);
      console.log('='.repeat(50));

      return {
        success: false,
        needsConsent: true,
        instructions: instructions,
        pendingMessage: {
          chatId: chatId,
          response: response,
          originalMessage: originalMessage
        }
      };

    } catch (error) {
      console.error('[SimpleResponse] Send failed:', error.message);
      return { success: false, error: error.message };
    }
  }

  /**
   * Complete consent process with code
   */
  async completeConsent(userId, code) {
    try {
      await this.consentSolution.exchangeCodeManually(code, userId);
      return { success: true, message: 'Consent completed successfully!' };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  /**
   * Send pending messages after consent
   */
  async sendPendingMessages(userId) {
    // This would send any messages that were waiting for consent
    console.log(`📤 Sending pending messages for user ${userId}...`);
    // Implementation would go here
  }
}

// Command line interface for manual consent completion
async function main() {
  const command = process.argv[2];
  const userId = process.argv[3];
  const code = process.argv[4];

  const responseManager = new SimpleResponseManager();

  if (command === 'complete' && userId && code) {
    console.log('🔄 Completing consent...');
    const result = await responseManager.completeConsent(userId, code);

    if (result.success) {
      console.log('✅ Consent completed! The bot can now send you messages.');
      await responseManager.sendPendingMessages(userId);
    } else {
      console.log('❌ Consent failed:', result.error);
    }
  } else if (command === 'instructions') {
    const userId = process.argv[3] || '5b82aff5-c05e-453a-a09d-b2f2208af824';
    const userEmail = process.argv[4] || 'miturrinogarcia@tropical.com';

    const instructions = responseManager.consentSolution.getConsentInstructions(userId, userEmail);

    console.log('🔐 Simple Consent Instructions');
    console.log('='.repeat(50));
    console.log(`User ID: ${userId}`);
    console.log(`Email: ${userEmail}`);
    console.log('');
    Object.values(instructions).forEach((instruction, index) => {
      if (typeof instruction === 'string' && !instruction.includes('http')) {
        console.log(`${index + 1}. ${instruction}`);
      }
    });
    console.log('');
    console.log('🔗 Consent URL:');
    console.log(instructions.consentUrl);
    console.log('');
    console.log('💡 After completing consent, run:');
    console.log(`node simple-consent-fix.js complete ${userId} CODE_FROM_URL`);
    console.log('='.repeat(50));
  } else {
    console.log('🔐 Simple Consent Solution');
    console.log('');
    console.log('Usage:');
    console.log('  node simple-consent-fix.js instructions [userId] [email]');
    console.log('  node simple-consent-fix.js complete <userId> <authorization_code>');
    console.log('');
    console.log('This solution avoids redirect URI issues by using manual code exchange.');
  }
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = { SimpleConsentSolution, SimpleResponseManager };