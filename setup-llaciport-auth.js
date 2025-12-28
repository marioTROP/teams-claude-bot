

` can you please open the employee metric dashboard $12 complete#!/usr/bin/env node

/**
 * OAuth Authentication Setup for llaciport@tropical.com
 * This script handles the OAuth flow to get user tokens for the Teams bot
 */

require('dotenv').config();
const express = require('express');
const axios = require('axios');
// Note: open package not installed, will print URL instead
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;

// OAuth configuration
const TENANT_ID = process.env.AZURE_TENANT_ID || '68587558-84d0-4633-b3a9-9e1a946a7f81';
const CLIENT_ID = process.env.AZURE_CLIENT_ID || 'cc8fd07d-9779-48f1-8025-9760bf14a9db';
const CLIENT_SECRET = process.env.AZURE_CLIENT_SECRET;
const REDIRECT_URI = `http://localhost:${PORT}/auth/callback`;

const SCOPES = [
  'ChannelMessage.Read.All',
  'ChannelMessage.Send',
  'Chat.Read',
  'Chat.ReadWrite',
  'User.Read',
  'offline_access'
].join(' ');

if (!CLIENT_SECRET) {
  console.error('❌ AZURE_CLIENT_SECRET not found in environment variables');
  console.error('Please ensure your .env file contains AZURE_CLIENT_SECRET');
  process.exit(1);
}

let authorizationCode = null;

// Handle OAuth callback
app.get('/auth/callback', async (req, res) => {
  authorizationCode = req.query.code;
  
  if (!authorizationCode) {
    res.send('❌ Authentication failed - no authorization code received');
    return;
  }

  try {
    // Exchange authorization code for tokens
    const tokenResponse = await axios.post(
      `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`,
      new URLSearchParams({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        code: authorizationCode,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code',
        scope: SCOPES
      }),
      {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      }
    );

    const tokens = tokenResponse.data;

    // Get user info
    const userResponse = await axios.get(
      'https://graph.microsoft.com/v1.0/me',
      {
        headers: {
          'Authorization': `Bearer ${tokens.access_token}`
        }
      }
    );

    const user = userResponse.data;

    // Check if this is the correct user
    if (user.mail !== 'llaciport@tropical.com' && user.userPrincipalName !== 'llaciport@tropical.com') {
      res.send(`
        <h2>⚠️ Wrong Account</h2>
        <p>You logged in as: ${user.displayName} (${user.mail || user.userPrincipalName})</p>
        <p>Expected: llaciport@tropical.com</p>
        <p>Please log out and sign in with the correct account.</p>
        <p><a href="https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/logout">Logout and try again</a></p>
      `);
      return;
    }

    // Save tokens
    const tokenData = {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      user: user.displayName,
      email: user.mail || user.userPrincipalName,
      userId: user.id,
      obtained_at: new Date().toISOString()
    };

    // Create userbot-data directory if it doesn't exist
    const dataDir = path.join(__dirname, 'userbot-data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }

    // Save tokens to file
    const tokenPath = path.join(dataDir, 'llaciport-tokens.json');
    fs.writeFileSync(tokenPath, JSON.stringify(tokenData, null, 2));

    console.log('\n✅ Authentication successful!');
    console.log(`User: ${user.displayName}`);
    console.log(`Email: ${user.mail || user.userPrincipalName}`);
    console.log(`Tokens saved to: ${tokenPath}`);

    res.send(`
      <h1>✅ Authentication Successful!</h1>
      <p>Logged in as: <strong>${user.displayName}</strong></p>
      <p>Email: ${user.mail || user.userPrincipalName}</p>
      <p>Tokens have been saved. You can close this window.</p>
      <hr>
      <h2>Next Steps:</h2>
      <ol>
        <li>Upload tokens to Azure Key Vault</li>
        <li>Update container app with token reference</li>
        <li>Restart the container to load new tokens</li>
      </ol>
    `);

    // Close server after successful auth
    setTimeout(() => {
      console.log('\n📝 To deploy these tokens to Azure:');
      console.log('1. Upload to Key Vault:');
      console.log(`   az keyvault secret set --vault-name kv-teams-bot-63346 --name llaciport-tokens --file ${tokenPath}`);
      console.log('\n2. Update container app to use the tokens');
      console.log('\nShutting down auth server...');
      process.exit(0);
    }, 3000);

  } catch (error) {
    console.error('Token exchange failed:', error.response?.data || error.message);
    res.send(`❌ Authentication failed: ${error.message}`);
  }
});

// Start server and open browser
app.listen(PORT, () => {
  console.log('====================================');
  console.log('🔐 OAuth Setup for llaciport@tropical.com');
  console.log('====================================');
  console.log(`\nRedirect URI: ${REDIRECT_URI}`);
  console.log('\nOpening browser for authentication...');
  console.log('Please sign in as: llaciport@tropical.com');
  console.log('');

  const authUrl = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/authorize?` +
    `client_id=${CLIENT_ID}&` +
    `response_type=code&` +
    `redirect_uri=${encodeURIComponent(REDIRECT_URI)}&` +
    `response_mode=query&` +
    `scope=${encodeURIComponent(SCOPES)}&` +
    `login_hint=llaciport@tropical.com`;

  // Print URL for manual opening
  console.log('\n📱 Please open this URL in your browser:');
  console.log(authUrl);
  console.log('\nSign in as: llaciport@tropical.com');
  console.log('Waiting for authentication callback...');
});