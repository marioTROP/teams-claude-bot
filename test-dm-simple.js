#!/usr/bin/env node
'use strict';

/**
 * Simple test: Send a Teams DM to llaciport@tropical.com
 * Uses the existing TeamsGraphClient
 */

require('dotenv').config();
const { TeamsGraphClient } = require('./src/services/graph-client');

async function sendTestDM() {
  try {
    console.log('💬 Teams DM Test');
    console.log('='.repeat(70));
    console.log('');

    // Initialize client
    console.log('🔐 Initializing Graph client...');
    const client = await TeamsGraphClient.ensureInitialized();
    console.log('✅ Client initialized');
    console.log('');

    // Target user: llaciport
    const targetUserId = '5aead690-fc6d-46f7-977d-6bd8cadc0271';
    console.log('📋 Target: llaciport@tropical.com');
    console.log(`   User ID: ${targetUserId}`);
    console.log('');

    // Create chat with llaciport
    console.log('💬 Creating/getting chat...');
    const chatPayload = {
      chatType: 'oneOnOne',
      members: [
        {
          '@odata.type': '#microsoft.graph.aadUserConversationMember',
          roles: ['owner'],
          'user@odata.bind': `https://graph.microsoft.com/v1.0/users('${targetUserId}')`
        }
      ]
    };

    const chat = await client.api('/chats').post(chatPayload);
    console.log(`✅ Chat ID: ${chat.id}`);
    console.log('');

    // Send message
    console.log('📤 Sending test message...');
    const messagePayload = {
      body: {
        contentType: 'html',
        content: `
          <div>
            <h3>🤖 Teams Bot Test</h3>
            <p>Hello from the Teams Claude Bot!</p>
            <p>This bot is working correctly using application permissions.</p>
            <p><strong>Time:</strong> ${new Date().toLocaleString()}</p>
            <hr>
            <p style="color: #666; font-size: 12px;">
              Test message from ChatBotEmail app.
            </p>
          </div>
        `
      }
    };

    await client.api(`/chats/${chat.id}/messages`).post(messagePayload);

    console.log('✅ Message sent successfully!');
    console.log('');
    console.log('='.repeat(70));
    console.log('🎉 Test completed!');
    console.log('');
    console.log('Check llaciport\'s Teams for the test message!');

  } catch (error) {
    console.error('');
    console.error('❌ Error:', error.message);
    if (error.statusCode) {
      console.error('Status:', error.statusCode);
    }
    if (error.body) {
      console.error('Details:', JSON.stringify(error.body, null, 2));
    }
    console.error('');
    process.exit(1);
  }
}

// Run test
sendTestDM();
