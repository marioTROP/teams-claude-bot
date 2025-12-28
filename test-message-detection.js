#!/usr/bin/env node

require('dotenv').config();
const axios = require('axios');
const { Client } = require('@microsoft/microsoft-graph-client');
const { AuthenticationProvider } = require('@microsoft/microsoft-graph-client');

class SimpleTokenManager {
  constructor() {
    this.cachedToken = null;
    this.tokenExpiry = null;
  }

  async getAccessToken() {
    if (this.cachedToken && this.tokenExpiry && Date.now() < this.tokenExpiry) {
      return this.cachedToken;
    }

    try {
      console.log('[AppBot] Getting new application access token...');

      const response = await axios.post(`https://login.microsoftonline.com/${process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
        new URLSearchParams({
          client_id: process.env.AZURE_CLIENT_ID,
          client_secret: process.env.AZURE_CLIENT_SECRET,
          scope: 'https://graph.microsoft.com/.default',
          grant_type: 'client_credentials'
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
          }
        }
      );

      this.cachedToken = response.data.access_token;
      this.tokenExpiry = Date.now() + (response.data.expires_in * 1000 * 0.9);

      console.log('[AppBot] Application token refreshed successfully');
      return this.cachedToken;
    } catch (error) {
      console.error('[AppBot] Error getting application token:', error.response?.data || error.message);
      throw error;
    }
  }
}

class MessageDetector {
  constructor() {
    this.tokenManager = new SimpleTokenManager();
    this.processedMessages = new Set();
    this.lastPollTime = new Date(Date.now() - 60000).toISOString(); // 1 minute ago
  }

  async detectMessages() {
    console.log('🔍 Starting Message Detection Diagnostic...');

    try {
      const token = await this.tokenManager.getAccessToken();
      const targetUserIds = process.env.TARGET_USER_IDS?.split(',') || [];

      if (targetUserIds.length === 0) {
        console.log('❌ No target users configured');
        return;
      }

      console.log(`✅ Target Users: ${targetUserIds.join(', ')}`);
      console.log(`⏰ Last Poll Time: ${this.lastPollTime}`);
      console.log('');

      // Get all chats for all target users
      const allChats = [];
      for (const userId of targetUserIds) {
        try {
          console.log(`📱 Getting chats for user: ${userId}`);

          const response = await axios.get(
            `https://graph.microsoft.com/v1.0/users/${userId}/chats?$filter=chatType eq 'oneOnOne'`,
            {
              headers: { 'Authorization': `Bearer ${token}` }
            }
          );

          const userChats = response.data.value || [];
          console.log(`  Found ${userChats.length} one-on-one chats`);
          allChats.push(...userChats);

        } catch (error) {
          console.error(`  ❌ Error getting chats for ${userId}:`, error.response?.data?.error?.message || error.message);
        }
      }

      console.log(`\n📊 Total chats to check: ${allChats.length}`);
      console.log('');

      // Check messages in each chat
      for (let i = 0; i < allChats.length; i++) {
        const chat = allChats[i];
        console.log(`🔍 Chat ${i + 1}/${allChats.length}: ${chat.id}`);

        try {
          const messagesResponse = await axios.get(
            `https://graph.microsoft.com/v1.0/chats/${chat.id}/messages?$top=10&$orderby=createdDateTime desc`,
            {
              headers: { 'Authorization': `Bearer ${token}` }
            }
          );

          const messages = messagesResponse.data.value || [];
          console.log(`  📨 Found ${messages.length} recent messages`);

          // Show details for each message
          for (const message of messages) {
            const messageTime = new Date(message.createdDateTime);
            const lastPollTime = new Date(this.lastPollTime);
            const isRecent = messageTime > lastPollTime;

            console.log(`    💬 Message "${message.body?.content?.substring(0, 50) || 'No content'}..."`);
            console.log(`      ID: ${message.id}`);
            console.log(`      From: ${message.from?.user?.displayName || 'Unknown'} (${message.from?.user?.id || 'No ID'})`);
            console.log(`      Time: ${message.createdDateTime}`);
            console.log(`      Recent: ${isRecent ? '✅' : '❌'}`);
            console.log(`      Processed: ${this.processedMessages.has(message.id) ? '✅' : '❌'}`);
            console.log(`      From Bot: ${message.from?.application ? '✅' : '❌'}`);

            if (isRecent && !this.processedMessages.has(message.id) && !message.from?.application) {
              console.log(`      🚨 NEW MESSAGE DETECTED!`);

              // Check if this is a message TO llaciport
              const llaciportUserId = targetUserIds[0]?.trim();
              console.log(`      Target User (llaciport): ${llaciportUserId}`);

              // Get chat members to see who's in the chat
              const membersResponse = await axios.get(
                `https://graph.microsoft.com/v1.0/chats/${chat.id}/members`,
                {
                  headers: { 'Authorization': `Bearer ${token}` }
                }
              );

              const members = membersResponse.data.value || [];
              console.log(`      Chat Members: ${members.map(m => `${m.displayName || 'Unknown'} (${m.userId})`).join(', ')}`);

              const isLlaciportChat = members.some(member => member.userId === llaciportUserId);
              console.log(`      Is Llaciport's Chat: ${isLlaciportChat ? '✅' : '❌'}`);

              const isFromOtherUser = message.from?.user?.id !== llaciportUserId;
              console.log(`      From Other User: ${isFromOtherUser ? '✅' : '❌'}`);

              if (isLlaciportChat && isFromOtherUser) {
                console.log(`      🎯 MESSAGE WOULD BE PROCESSED!`);
              }
            }
            console.log('');
          }

        } catch (error) {
          console.error(`  ❌ Error getting messages:`, error.response?.data?.error?.message || error.message);
        }
      }

      this.lastPollTime = new Date().toISOString();
      console.log(`✅ Message detection complete. Updated last poll time: ${this.lastPollTime}`);

    } catch (error) {
      console.error('❌ Message detection failed:', error.message);
    }
  }
}

async function main() {
  console.log('====================================');
  console.log('🔍 Teams Bot Message Diagnostic');
  console.log('====================================');

  const detector = new MessageDetector();

  console.log('');
  await detector.detectMessages();

  console.log('');
  console.log('🎯 Ready to test with Teams messages!');
  console.log('Send a DM to the bot and run this diagnostic again.');
}

main().catch(console.error);