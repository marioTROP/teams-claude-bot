#!/usr/bin/env node
'use strict';

/**
 * Test Script: Send Email via Microsoft Graph API
 * Sends a test email to llaciport@tropical.com using delegated permissions
 * Authenticated as: miturrinogarcia@tropical.com
 */

const fs = require('fs');
const https = require('https');

async function sendTestEmail() {
  try {
    console.log('📧 Test Email Sender');
    console.log('='.repeat(70));

    // Load tokens
    const tokenData = JSON.parse(fs.readFileSync('./user-tokens.json', 'utf8'));
    const accessToken = tokenData.access_token;

    if (!accessToken) {
      throw new Error('No access token found in user-tokens.json');
    }

    console.log(`✅ Loaded access token for: ${tokenData.authenticated_user}`);
    console.log('');

    // Prepare email message
    const emailMessage = {
      message: {
        subject: '🤖 Test Message from Teams Claude Bot',
        body: {
          contentType: 'HTML',
          content: `
            <html>
              <body>
                <h2>✅ Teams Bot is Working!</h2>
                <p>This is a test message from the Teams Claude Bot.</p>
                <p><strong>Sent from:</strong> ${tokenData.authenticated_user}</p>
                <p><strong>Sent to:</strong> llaciport@tropical.com</p>
                <p><strong>Timestamp:</strong> ${new Date().toISOString()}</p>
                <hr>
                <p style="color: #666; font-size: 12px;">
                  This message was sent using Microsoft Graph API with delegated permissions.
                </p>
              </body>
            </html>
          `
        },
        toRecipients: [
          {
            emailAddress: {
              address: 'llaciport@tropical.com'
            }
          }
        ]
      },
      saveToSentItems: 'true'
    };

    console.log('📤 Sending email...');
    console.log(`   From: ${tokenData.authenticated_user}`);
    console.log(`   To: llaciport@tropical.com`);
    console.log(`   Subject: ${emailMessage.message.subject}`);
    console.log('');

    // Send email using Graph API
    const postData = JSON.stringify(emailMessage);

    const options = {
      hostname: 'graph.microsoft.com',
      port: 443,
      path: '/v1.0/me/sendMail',
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    await new Promise((resolve, reject) => {
      const req = https.request(options, (res) => {
        let data = '';

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          if (res.statusCode === 202 || res.statusCode === 200) {
            console.log('✅ Email sent successfully!');
            console.log('');
            console.log('Status:', res.statusCode, res.statusMessage);
            console.log('='.repeat(70));
            console.log('🎉 Test completed successfully!');
            console.log('');
            console.log('Check llaciport@tropical.com inbox for the test email.');
            resolve();
          } else {
            console.error('❌ Failed to send email');
            console.error('Status:', res.statusCode, res.statusMessage);
            console.error('Response:', data);
            reject(new Error(`HTTP ${res.statusCode}: ${res.statusMessage}`));
          }
        });
      });

      req.on('error', (error) => {
        console.error('❌ Request error:', error.message);
        reject(error);
      });

      req.write(postData);
      req.end();
    });

  } catch (error) {
    console.error('');
    console.error('❌ Error:', error.message);
    console.error('');
    console.error('Troubleshooting:');
    console.error('1. Make sure user-tokens.json exists and has a valid access_token');
    console.error('2. Verify the token has Mail.Send permissions');
    console.error('3. Check that miturrinogarcia@tropical.com is authenticated');
    process.exit(1);
  }
}

// Run the test
sendTestEmail();
