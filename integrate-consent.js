/**
 * Easy Integration: Add User Consent to Your Existing Bot
 * Simple replacement for the sendResponse function
 */

require('dotenv').config();
const { IntegratedResponseManager } = require('./user-consent-solution');

// Initialize the consent manager
const responseManager = new IntegratedResponseManager();
responseManager.start(); // Start on port 3979

/**
 * REPLACEMENT for your current sendResponse function
 * Just copy-paste this into user-bot-server.js
 */
async function sendResponseWithConsent(chatId, response, userId, originalMessage) {
  try {
    console.log(`[ResponseManager] Sending response with consent management...`);

    const result = await responseManager.sendResponse(
      userId,
      chatId,
      originalMessage,
      response
    );

    if (result.success) {
      console.log(`✅ Response sent via ${result.method}`);
      console.log(`   Message: "${response.substring(0, 50)}..."`);
      return { success: true, method: result.method };
    } else {
      console.log(`⚠️ Response delivery failed: ${result.message}`);

      if (result.needsConsent) {
        console.log(`🔐 User consent required`);
        console.log(`📗 Consent URL: ${result.consentUrl}`);
        console.log(`📋 Instructions:`);
        result.instructions.step1 && console.log(`   1. ${result.instructions.step1}`);
        result.instructions.step2 && console.log(`   2. ${result.instructions.step2}`);
        result.instructions.step3 && console.log(`   3. ${result.instructions.step3}`);
        result.instructions.step4 && console.log(`   4. ${result.instructions.step4}`);
      }

      return {
        success: false,
        needsConsent: result.needsConsent,
        consentUrl: result.consentUrl,
        instructions: result.instructions,
        fallbackId: result.fallbackId
      };
    }

  } catch (error) {
    console.error('[ResponseManager] Send response failed:', error.message);
    return { success: false, error: error.message };
  }
}

/**
 * Quick test function
 */
async function testConsentFlow() {
  console.log('====================================');
  console.log('🧪 Testing User Consent Flow');
  console.log('====================================');

  // Test data from your bot logs
  const userId = '5b82aff5-c05e-453a-a09d-b2f2208af824';
  const chatId = '19:5aead690-fc6d-46f7-977d-6bd8cadc0271_5b82aff5-c05e-453a-a09d-b2f2208af824@unq.gbl.spaces';
  const originalMessage = 'what can you do?';
  const aiResponse = 'I can help you with various tasks! Here\'s what I can do...';

  console.log('');
  console.log('📝 Test Scenario:');
  console.log(`   User ID: ${userId}`);
  console.log(`   Chat ID: ${chatId}`);
  console.log(`   Original: "${originalMessage}"`);
  console.log(`   AI Response: "${aiResponse}"`);
  console.log('');

  // Check current consent status
  try {
    const consentResponse = await fetch(`http://localhost:3979/auth/status/${userId}`);
    const consentStatus = await consentResponse.json();

    console.log('🔍 Current Consent Status:');
    console.log(`   Has Consent: ${consentStatus.hasConsent ? '✅ Yes' : '❌ No'}`);
    if (consentStatus.hasConsent) {
      console.log(`   Valid Until: ${new Date(consentStatus.expiresAt).toLocaleString()}`);
      console.log(`   User Name: ${consentStatus.userName}`);
    }
    console.log('');

    if (!consentStatus.hasConsent) {
      console.log('🔗 User needs to grant consent:');
      console.log(`   URL: http://localhost:3979/auth/start?userId=${userId}&userName=mario@example.com`);
      console.log('');
      console.log('📋 Steps:');
      console.log('   1. Click the URL above');
      console.log('   2. Sign in with Microsoft');
      console.log('   3. Grant Chat.ReadWrite permission');
      console.log('   4. Return here and test again');
      console.log('');
      console.log('⚠️  After granting consent, run this test again to verify it works!');
      return;
    }

    console.log('🚀 Testing response delivery...');

    // Test the response
    const result = await sendResponseWithConsent(chatId, aiResponse, userId, originalMessage);

    console.log('');
    console.log('📊 Test Result:');
    console.log(`   Success: ${result.success ? '✅ Yes' : '❌ No'}`);
    if (result.success) {
      console.log(`   Method: ${result.method}`);
      console.log('🎉 Response sent successfully to Teams!');
    } else {
      console.log(`   Error: ${result.error || 'Unknown error'}`);
      if (result.needsConsent) {
        console.log(`   Consent URL: ${result.consentUrl}`);
      }
    }

  } catch (error) {
    console.error('❌ Test failed:', error.message);
  }
}

/**
 * Show integration instructions
 */
function showIntegrationInstructions() {
  console.log('====================================');
  console.log('📋 Integration Instructions');
  console.log('====================================');
  console.log('');
  console.log('🔧 EASY INTEGRATION (5 minutes):');
  console.log('');
  console.log('1. Keep your existing bot running');
  console.log('2. Add these lines to the TOP of user-bot-server.js:');
  console.log('');
  console.log('```javascript');
  console.log('const { IntegratedResponseManager } = require(\'./integrate-consent\');');
  console.log('const responseManager = new IntegratedResponseManager();');
  console.log('responseManager.start();');
  console.log('```');
  console.log('');
  console.log('3. REPLACE your sendResponse function with:');
  console.log('');
  console.log('```javascript');
  console.log('async sendResponse(chatId, response, userId, originalMessage) {');
  console.log('  const result = await responseManager.sendResponse(');
  console.log('    userId, chatId, originalMessage, response');
  console.log('  );');
  console.log('  ');
  console.log('  if (result.success) {');
  console.log('    console.log(`✅ Response sent via ${result.method}`);');
  console.log('  } else {');
  console.log('    console.log(`⚠️ Consent needed: ${result.consentUrl}`);');
  console.log('  }');
  console.log('  ');
  console.log('  return result;');
  console.log('}');
  console.log('```');
  console.log('');
  console.log('4. Restart your bot');
  console.log('5. When users message the bot, they\'ll get consent instructions');
  console.log('');
  console.log('🎯 That\'s it! Your bot will work with user consent.');
}

// Command line interface
const command = process.argv[2];

if (command === 'test') {
  testConsentFlow().catch(console.error);
} else if (command === 'integrate') {
  showIntegrationInstructions();
} else {
  console.log('🚀 User Consent Integration Ready!');
  console.log('');
  console.log('Usage:');
  console.log('  node integrate-consent.js test      - Test the consent flow');
  console.log('  node integrate-consent.js integrate - Show integration instructions');
  console.log('');
  console.log('🔐 Consent server is running on port 3979');
  console.log('');

  // Auto-show integration instructions
  showIntegrationInstructions();
}