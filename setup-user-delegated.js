#!/usr/bin/env node

require('dotenv').config();
const axios = require('axios');
const readline = require('readline');
const { exec } = require('child_process');
const fs = require('fs');

async function setupUserDelegated() {
  console.log('🔐 Setting Up User-Delegated Graph API Access');
  console.log('============================================');
  console.log('');
  console.log('This will allow the bot to act as YOU in Teams.');
  console.log('Messages will appear from your account.\n');

  const CLIENT_ID = process.env.AZURE_CLIENT_ID;
  const TENANT_ID = process.env.AZURE_TENANT_ID;

  // Delegated permissions needed
  const SCOPES = [
    'ChannelMessage.Read.All',
    'ChannelMessage.Send',
    'Chat.Read',
    'Chat.ReadWrite',
    'User.Read',
    'offline_access' // For refresh token
  ].join(' ');

  // Step 1: Generate auth URL
  const authUrl = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/authorize?` +
    `client_id=${CLIENT_ID}&` +
    `response_type=code&` +
    `redirect_uri=http://localhost:8080/callback&` +
    `scope=${encodeURIComponent(SCOPES)}&` +
    `response_mode=query&` +
    `prompt=consent`;

  console.log('📋 Step 1: Authorize the app');
  console.log('============================');
  console.log('Opening browser to sign in...\n');
  console.log('URL:', authUrl);
  console.log('');

  // Open browser
  const platform = process.platform;
  const openCmd = platform === 'darwin' ? 'open' : platform === 'win32' ? 'start' : 'xdg-open';
  exec(`${openCmd} "${authUrl}"`);

  // Start local server to catch callback
  const express = require('express');
  const app = express();

  return new Promise((resolve, reject) => {
    app.get('/callback', async (req, res) => {
      const { code, error } = req.query;

      if (error) {
        res.send('❌ Authorization failed: ' + error);
        reject(error);
        return;
      }

      res.send('✅ Authorization successful! You can close this window.');

      console.log('✅ Authorization code received!\n');

      // Step 2: Exchange code for tokens
      console.log('📋 Step 2: Getting access token');
      console.log('================================');

      try {
        const tokenResponse = await axios.post(
          `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`,
          new URLSearchParams({
            client_id: CLIENT_ID,
            client_secret: process.env.AZURE_CLIENT_SECRET,
            code: code,
            redirect_uri: 'http://localhost:8080/callback',
            grant_type: 'authorization_code'
          }),
          {
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
          }
        );

        const { access_token, refresh_token, expires_in } = tokenResponse.data;

        console.log('✅ Tokens received!');
        console.log(`   Access token expires in: ${expires_in} seconds`);
        console.log('   Refresh token: Saved for ongoing access\n');

        // Step 3: Test the token by getting user info
        console.log('📋 Step 3: Testing token');
        console.log('========================');

        const userResponse = await axios.get(
          'https://graph.microsoft.com/v1.0/me',
          {
            headers: { 'Authorization': `Bearer ${access_token}` }
          }
        );

        console.log('✅ Logged in as:', userResponse.data.displayName);
        console.log('   Email:', userResponse.data.mail || userResponse.data.userPrincipalName);
        console.log('');

        // Save tokens to file (in production, use secure storage)
        const tokens = {
          access_token,
          refresh_token,
          expires_at: new Date(Date.now() + expires_in * 1000).toISOString(),
          user: userResponse.data.displayName
        };

        fs.writeFileSync('user-tokens.json', JSON.stringify(tokens, null, 2));
        console.log('💾 Tokens saved to user-tokens.json');
        console.log('');

        // Step 4: Create webhook subscription as the user
        console.log('📋 Step 4: Creating user-based webhook');
        console.log('======================================');

        const subscription = {
          changeType: 'created',
          notificationUrl: 'https://teams-bot.whitestone-24f04c42.eastus2.azurecontainerapps.io/api/graph/notifications',
          resource: '/me/chats/getAllMessages',
          expirationDateTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          clientState: 'user-delegated-subscription'
        };

        try {
          const subResponse = await axios.post(
            'https://graph.microsoft.com/v1.0/subscriptions',
            subscription,
            {
              headers: {
                'Authorization': `Bearer ${access_token}`,
                'Content-Type': 'application/json'
              }
            }
          );

          console.log('✅ Webhook subscription created!');
          console.log('   ID:', subResponse.data.id);
          console.log('   Will receive ALL your chat messages');
        } catch (err) {
          console.log('⚠️ Webhook creation failed:', err.response?.data?.error?.message);
          console.log('   (This is OK - you can still use the bot to send messages)');
        }

        console.log('\n🎉 SUCCESS! Bot can now act as you!');
        console.log('=====================================');
        console.log('');
        console.log('The bot can now:');
        console.log('✅ Read messages from any channel/chat you have access to');
        console.log('✅ Send messages AS YOU (they appear from your account)');
        console.log('✅ Access private channels and DMs');
        console.log('✅ No need to add bot to teams - works everywhere you have access');
        console.log('');
        console.log('⚠️ Security note: The bot has YOUR permissions in Teams');
        console.log('   Revoke access at: https://myapps.microsoft.com');

        resolve(tokens);
      } catch (error) {
        console.error('❌ Token exchange failed:', error.response?.data || error.message);
        reject(error);
      }

      server.close();
    });

    const server = app.listen(8080, () => {
      console.log('🌐 Listening for callback on http://localhost:8080/callback');
      console.log('   Complete sign-in in your browser...\n');
    });
  });
}

// Helper to refresh token when expired
async function refreshAccessToken() {
  const tokens = JSON.parse(fs.readFileSync('user-tokens.json'));

  if (new Date(tokens.expires_at) > new Date()) {
    console.log('Token still valid');
    return tokens.access_token;
  }

  console.log('Refreshing expired token...');

  const response = await axios.post(
    `https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
    new URLSearchParams({
      client_id: process.env.AZURE_CLIENT_ID,
      client_secret: process.env.AZURE_CLIENT_SECRET,
      refresh_token: tokens.refresh_token,
      grant_type: 'refresh_token'
    })
  );

  tokens.access_token = response.data.access_token;
  tokens.expires_at = new Date(Date.now() + response.data.expires_in * 1000).toISOString();

  fs.writeFileSync('user-tokens.json', JSON.stringify(tokens, null, 2));
  console.log('✅ Token refreshed');

  return tokens.access_token;
}

// Run setup
if (require.main === module) {
  setupUserDelegated()
    .then(() => process.exit(0))
    .catch(err => {
      console.error('Setup failed:', err);
      process.exit(1);
    });
}

module.exports = { refreshAccessToken };