/**
 * User Consent-Based Teams Response Solution
 * Works without Azure admin access - users grant consent individually
 */

require('dotenv').config();
const express = require('express');
const axios = require('axios');
const crypto = require('crypto');

class UserConsentResponseManager {
  constructor() {
    this.userTokens = new Map();
    this.app = express();
    this.app.use(express.json());

    this.authRedirectUri = process.env.AUTH_REDIRECT_URI || 'http://localhost:3978/auth/callback';
    this.setupRoutes();
  }

  /**
   * Setup OAuth routes for user consent
   */
  setupRoutes() {
    // Start consent flow
    this.app.get('/auth/start', (req, res) => {
      const { userId, userName } = req.query;

      if (!userId) {
        return res.status(400).json({ error: 'userId required' });
      }

      const authUrl = this.getAuthUrl(userId, userName);

      res.json({
        message: 'Please grant consent for the bot to send you messages',
        authUrl: authUrl,
        instructions: [
          '1. Click the authUrl above',
          '2. Sign in with your Microsoft account',
          '3. Grant the requested permissions',
          '4. You will be redirected back with success message'
        ]
      });
    });

    // Handle OAuth callback
    this.app.get('/auth/callback', async (req, res) => {
      try {
        const { code, state, error } = req.query;

        if (error) {
          return res.status(400).send(`
            <h2>❌ Consent Failed</h2>
            <p>Error: ${error}</p>
            <p>Please try again or contact support.</p>
            <script>
              setTimeout(() => window.close(), 5000);
            </script>
          `);
        }

        if (!code || !state) {
          return res.status(400).send(`
            <h2>❌ Invalid Callback</h2>
            <p>Missing required parameters.</p>
            <script>
              setTimeout(() => window.close(), 5000);
            </script>
          `);
        }

        // Exchange code for token
        const tokenData = await this.exchangeCodeForToken(code, state);

        // Store user token
        this.userTokens.set(state, {
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token,
          expiresAt: Date.now() + (tokenData.expires_in * 1000),
          userName: tokenData.id_token_claims?.name || 'User',
          consentedAt: new Date().toISOString()
        });

        console.log(`✅ User ${state} granted consent successfully`);

        res.send(`
          <html>
            <head>
              <title>✅ Consent Granted</title>
              <style>
                body { font-family: Arial, sans-serif; text-align: center; padding: 50px; }
                .success { color: #28a745; font-size: 48px; }
                .message { margin: 20px 0; font-size: 18px; }
                .details { background: #f8f9fa; padding: 20px; border-radius: 8px; margin: 20px auto; max-width: 500px; }
              </style>
            </head>
            <body>
              <div class="success">✅</div>
              <h1>Consent Granted Successfully!</h1>
              <div class="message">
                The Teams bot can now send you messages directly.
              </div>
              <div class="details">
                <strong>User ID:</strong> ${state}<br>
                <strong>Consented:</strong> ${new Date().toLocaleString()}<br>
                <strong>Status:</strong> Active
              </div>
              <div class="message">
                You can close this window and continue using the bot.
              </div>
              <script>
                setTimeout(() => window.close(), 3000);
              </script>
            </body>
          </html>
        `);

      } catch (error) {
        console.error('[Auth] Callback error:', error.message);
        res.status(500).send(`
          <h2>❌ Token Exchange Failed</h2>
          <p>Error: ${error.message}</p>
          <p>Please try the consent process again.</p>
          <script>
            setTimeout(() => window.close(), 5000);
          </script>
        `);
      }
    });

    // Check consent status
    this.app.get('/auth/status/:userId', (req, res) => {
      const { userId } = req.params;
      const tokenData = this.userTokens.get(userId);

      if (!tokenData) {
        return res.json({
          hasConsent: false,
          message: 'User has not granted consent'
        });
      }

      const isValid = Date.now() < tokenData.expiresAt;

      res.json({
        hasConsent: true,
        isValid: isValid,
        consentedAt: tokenData.consentedAt,
        expiresAt: new Date(tokenData.expiresAt).toISOString(),
        userName: tokenData.userName
      });
    });

    // Revoke consent (for testing)
    this.app.delete('/auth/revoke/:userId', (req, res) => {
      const { userId } = req.params;
      const deleted = this.userTokens.delete(userId);

      res.json({
        success: deleted,
        message: deleted ? 'Consent revoked' : 'No consent found for user'
      });
    });
  }

  /**
   * Generate authorization URL for user consent
   */
  getAuthUrl(userId, userName = null) {
    const state = userId; // Use userId as state for simplicity
    const scopes = [
      'https://graph.microsoft.com/Chat.ReadWrite',
      'https://graph.microsoft.com/User.Read',
      'https://graph.microsoft.com/User.ReadBasic.All'
    ];

    const params = new URLSearchParams({
      client_id: process.env.AZURE_CLIENT_ID,
      response_type: 'code',
      redirect_uri: this.authRedirectUri,
      scope: scopes.join(' '),
      state: state,
      response_mode: 'query',
      prompt: 'consent' // Force consent screen
    });

    // Add optional user hint if available
    if (userName && userName.includes('@')) {
      params.append('login_hint', userName);
    }

    return `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/authorize?${params.toString()}`;
  }

  /**
   * Exchange authorization code for access token
   */
  async exchangeCodeForToken(code, userId) {
    try {
      console.log(`[Auth] Exchanging code for token - User: ${userId}`);

      const response = await axios.post(
        `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
        new URLSearchParams({
          client_id: process.env.AZURE_CLIENT_ID,
          client_secret: process.env.AZURE_CLIENT_SECRET,
          code: code,
          redirect_uri: this.authRedirectUri,
          grant_type: 'authorization_code'
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          }
        }
      );

      // Parse ID token for user info
      const idToken = response.data.id_token;
      let idTokenClaims = {};

      if (idToken) {
        try {
          const parts = idToken.split('.');
          const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
          idTokenClaims = payload;
        } catch (error) {
          console.log('[Auth] Could not parse ID token:', error.message);
        }
      }

      return {
        ...response.data,
        id_token_claims: idTokenClaims
      };

    } catch (error) {
      console.error('[Auth] Token exchange failed:', error.response?.data || error.message);
      throw new Error(`Token exchange failed: ${error.message}`);
    }
  }

  /**
   * Get valid user token (refresh if needed)
   */
  async getUserToken(userId) {
    const tokenData = this.userTokens.get(userId);

    if (!tokenData) {
      throw new Error(`No consent found for user ${userId}. User must grant consent first.`);
    }

    // Check if token is expired
    if (Date.now() >= tokenData.expiresAt) {
      console.log(`[Auth] Token expired for user ${userId}, refreshing...`);
      return await this.refreshToken(userId);
    }

    return tokenData.accessToken;
  }

  /**
   * Refresh expired token
   */
  async refreshToken(userId) {
    const tokenData = this.userTokens.get(userId);

    if (!tokenData?.refreshToken) {
      throw new Error(`No refresh token for user ${userId}. User must grant consent again.`);
    }

    try {
      console.log(`[Auth] Refreshing token for user ${userId}`);

      const response = await axios.post(
        `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
        new URLSearchParams({
          client_id: process.env.AZURE_CLIENT_ID,
          client_secret: process.env.AZURE_CLIENT_SECRET,
          refresh_token: tokenData.refreshToken,
          grant_type: 'refresh_token'
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          }
        }
      );

      // Update stored token data
      const updatedTokenData = {
        ...tokenData,
        accessToken: response.data.access_token,
        refreshToken: response.data.refresh_token || tokenData.refreshToken,
        expiresAt: Date.now() + (response.data.expires_in * 1000)
      };

      this.userTokens.set(userId, updatedTokenData);
      console.log(`[Auth] Token refreshed successfully for user ${userId}`);

      return updatedTokenData.accessToken;

    } catch (error) {
      console.error(`[Auth] Token refresh failed for user ${userId}:`, error.message);

      // Remove expired token data
      this.userTokens.delete(userId);

      throw new Error(`Token refresh failed. User must grant consent again: ${error.message}`);
    }
  }

  /**
   * Send message using user's delegated permissions
   */
  async sendMessage(userId, chatId, message) {
    try {
      console.log(`[UserConsent] Sending message with user consent - User: ${userId}`);

      // Get user's access token
      const userToken = await this.getUserToken(userId);

      // Send message using Graph API with user's token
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
            'Authorization': `Bearer ${userToken}`,
            'Content-Type': 'application/json'
          }
        }
      );

      console.log(`[UserConsent] Message sent successfully via user consent ✅`);
      return response.data;

    } catch (error) {
      console.error(`[UserConsent] Message sending failed for user ${userId}:`, error.response?.data || error.message);

      if (error.response?.status === 401) {
        throw new Error(`User token invalid or expired. User may need to grant consent again.`);
      } else if (error.response?.status === 403) {
        throw new Error(`User lacks permission to send messages. Check consent scope.`);
      } else {
        throw new Error(`Message sending failed: ${error.message}`);
      }
    }
  }

  /**
   * Get consent statistics
   */
  getConsentStats() {
    const stats = {
      totalUsers: this.userTokens.size,
      activeUsers: 0,
      expiredUsers: 0,
      users: []
    };

    for (const [userId, tokenData] of this.userTokens) {
      const isActive = Date.now() < tokenData.expiresAt;

      if (isActive) {
        stats.activeUsers++;
      } else {
        stats.expiredUsers++;
      }

      stats.users.push({
        userId: userId,
        userName: tokenData.userName,
        consentedAt: tokenData.consentedAt,
        expiresAt: new Date(tokenData.expiresAt).toISOString(),
        isActive: isActive
      });
    }

    return stats;
  }

  /**
   * Start the consent server
   */
  start(port = 3979) {
    this.app.listen(port, () => {
      console.log(`🔐 User Consent Server running on port ${port}`);
      console.log(`📝 Auth callback URL: ${this.authRedirectUri}`);
      console.log('');
      console.log('📋 Consent Endpoints:');
      console.log(`  GET  /auth/start?userId=<userId>&userName=<email> - Start consent flow`);
      console.log(`  GET  /auth/callback - OAuth callback (redirect URI)`);
      console.log(`  GET  /auth/status/<userId> - Check consent status`);
      console.log(`  GET  /auth/stats - Consent statistics`);
      console.log(`  DELETE /auth/revoke/<userId> - Revoke consent`);
    });
  }
}

// Integration with existing bot
class IntegratedResponseManager {
  constructor() {
    this.consentManager = new UserConsentResponseManager();
    this.fallbackStorage = new Map(); // Store failed responses
  }

  /**
   * Send response with consent fallback
   */
  async sendResponse(userId, chatId, originalMessage, aiResponse) {
    try {
      // Try to send with user consent
      await this.consentManager.sendMessage(userId, chatId, aiResponse);

      return {
        success: true,
        method: 'user_consent',
        message: 'Response sent via user consent'
      };

    } catch (error) {
      console.log(`[Integrated] User consent failed, using fallback: ${error.message}`);

      // Store in fallback storage
      const fallbackEntry = {
        id: Date.now(),
        userId: userId,
        chatId: chatId,
        originalMessage: originalMessage,
        aiResponse: aiResponse,
        timestamp: new Date().toISOString(),
        error: error.message,
        needsConsent: error.message.includes('consent')
      };

      this.fallbackStorage.set(userId, fallbackEntry);

      // Check if user needs to grant consent
      const consentStatus = await this.checkConsentStatus(userId);

      return {
        success: false,
        method: 'fallback',
        needsConsent: !consentStatus.hasConsent,
        consentUrl: consentStatus.hasConsent ? null : this.consentManager.getAuthUrl(userId),
        fallbackId: fallbackEntry.id,
        message: error.message,
        instructions: this.getInstructions(userId, consentStatus)
      };
    }
  }

  async checkConsentStatus(userId) {
    try {
      const response = await axios.get(`http://localhost:3979/auth/status/${userId}`);
      return response.data;
    } catch (error) {
      return { hasConsent: false, error: error.message };
    }
  }

  getInstructions(userId, consentStatus) {
    if (!consentStatus.hasConsent) {
      return {
        step1: 'User needs to grant consent for messaging',
        step2: `Visit: http://localhost:3979/auth/start?userId=${userId}`,
        step3: 'Complete the consent process in Microsoft',
        step4: 'Send another message to test the bot'
      };
    } else {
      return {
        step1: 'User has consent but message failed',
        step2: 'Token may be expired - try refreshing consent',
        step3: `Visit: http://localhost:3979/auth/start?userId=${userId}`,
        step4: 'Check if permissions are correct'
      };
    }
  }

  /**
   * Get pending fallback responses
   */
  getPendingResponses(userId) {
    return this.fallbackStorage.get(userId);
  }

  /**
   * Clear fallback response
   */
  clearFallback(userId) {
    return this.fallbackStorage.delete(userId);
  }

  /**
   * Start the consent server
   */
  start() {
    this.consentManager.start();
  }
}

// Demo and testing
if (require.main === module) {
  console.log('🔐 User Consent-Based Teams Response Solution');
  console.log('');
  console.log('This solution allows users to individually grant consent');
  console.log('for the bot to send them messages, requiring no admin access.');
  console.log('');

  const manager = new IntegratedResponseManager();

  // Start consent server
  manager.start();

  // Example usage
  console.log('📋 Example Usage:');
  console.log('');
  console.log('1. User needs to grant consent:');
  console.log(`   http://localhost:3979/auth/start?userId=5b82aff5-c05e-453a-a09d-b2f2208af824&userName=mario@example.com`);
  console.log('');
  console.log('2. Check consent status:');
  console.log(`   http://localhost:3979/auth/status/5b82aff5-c05e-453a-a09d-b2f2208af824`);
  console.log('');
  console.log('3. Use in your bot:');
  console.log(`
const responseManager = new IntegratedResponseManager();
responseManager.start();

// In your sendResponse function:
const result = await responseManager.sendResponse(
  userId,
  chatId,
  originalMessage,
  aiResponse
);

if (result.success) {
  console.log('Response sent!');
} else {
  console.log('Consent needed:', result.consentUrl);
}
  `);
}

module.exports = {
  UserConsentResponseManager,
  IntegratedResponseManager
};