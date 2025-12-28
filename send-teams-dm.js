#!/usr/bin/env node
'use strict';

/**
 * Send a test Teams DM to llaciport@tropical.com
 * Using delegated permissions as miturrinogarcia@tropical.com
 */

require('dotenv').config();
const fs = require('fs');
const https = require('https');

async function sendTeamsDM() {
  try {
    console.log('💬 Sending Teams DM Test');
    console.log('='.repeat(70));

    // Get app-only access token (application permissions)
    console.log('🔐 Getting application access token...');

    const postData = new URLSearchParams({
      client_id: process.env.AZURE_CLIENT_ID,
      client_secret: process.env.AZURE_CLIENT_SECRET,
      grant_type: 'client_credentials',
      scope: 'https://graph.microsoft.com/.default'
    }).toString();

    const tokenResponse = await new Promise((resolve, reject) => {
      const options = {
        hostname: 'login.microsoftonline.com',
        path: `/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(postData)
        }
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          if (res.statusCode === 200) {
            resolve(JSON.parse(data));
          } else {
            reject(new Error(`Token request failed: ${res.statusCode} ${data}`));
          }
        });
      });

      req.on('error', reject);
      req.write(postData);
      req.end();
    });

    const accessToken = tokenResponse.access_token;
    console.log('✅ Token obtained (application permissions)');
    console.log('');

    // Step 1: Get user ID for llaciport@tropical.com
    console.log('📋 Step 1: Looking up llaciport@tropical.com...');

    const userResponse = await new Promise((resolve, reject) => {
      const options = {
        hostname: 'graph.microsoft.com',
        path: '/v1.0/users/llaciport@tropical.com',
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${accessToken}`
        }
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          if (res.statusCode === 200) {
            resolve(JSON.parse(data));
          } else {
            reject(new Error(`Failed to get user: ${res.statusCode} ${data}`));
          }
        });
      });

      req.on('error', reject);
      req.end();
    });

    console.log(`✅ Found user: ${userResponse.displayName} (${userResponse.id})`);
    console.log('');

    // Step 2: Create or get existing chat
    console.log('💬 Step 2: Creating/getting chat with llaciport...');

    const chatPayload = JSON.stringify({
      chatType: 'oneOnOne',
      members: [
        {
          '@odata.type': '#microsoft.graph.aadUserConversationMember',
          roles: ['owner'],
          'user@odata.bind': `https://graph.microsoft.com/v1.0/users('${userResponse.id}')`
        }
      ]
    });

    const chatResponse = await new Promise((resolve, reject) => {
      const options = {
        hostname: 'graph.microsoft.com',
        path: '/v1.0/chats',
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(chatPayload)
        }
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          if (res.statusCode === 201 || res.statusCode === 200) {
            resolve(JSON.parse(data));
          } else {
            reject(new Error(`Failed to create chat: ${res.statusCode} ${data}`));
          }
        });
      });

      req.on('error', reject);
      req.write(chatPayload);
      req.end();
    });

    const chatId = chatResponse.id;
    console.log(`✅ Chat ready: ${chatId}`);
    console.log('');

    // Step 3: Send the message
    console.log('📤 Step 3: Sending test message...');

    const messagePayload = JSON.stringify({
      body: {
        contentType: 'html',
        content: `
          <div>
            <h3>🤖 Teams Bot Test Message</h3>
            <p>Hello from the Teams Claude Bot!</p>
            <p><strong>Sent via:</strong> ChatBotEmail App (Application Permissions)</p>
            <p><strong>Timestamp:</strong> ${new Date().toLocaleString()}</p>
            <hr>
            <p style="color: #666; font-size: 12px;">
              This is a test message to verify the bot is working correctly.
            </p>
          </div>
        `
      }
    });

    await new Promise((resolve, reject) => {
      const options = {
        hostname: 'graph.microsoft.com',
        path: `/v1.0/chats/${chatId}/messages`,
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(messagePayload)
        }
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          if (res.statusCode === 201 || res.statusCode === 200) {
            console.log('✅ Message sent successfully!');
            console.log('');
            console.log('='.repeat(70));
            console.log('🎉 Test completed successfully!');
            console.log('');
            console.log('Check Teams DMs from ChatBotEmail app');
            resolve();
          } else {
            reject(new Error(`Failed to send message: ${res.statusCode} ${data}`));
          }
        });
      });

      req.on('error', reject);
      req.write(messagePayload);
      req.end();
    });

  } catch (error) {
    console.error('');
    console.error('❌ Error:', error.message);
    console.error('');
    process.exit(1);
  }
}

// Run the test
sendTeamsDM();
