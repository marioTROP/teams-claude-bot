#!/usr/bin/env node
/**
 * Create Luigi Support Channel in Teams
 *
 * Usage:
 *   node create-support-channel.js
 *
 * Requires:
 *   - AZURE_TENANT_ID
 *   - AZURE_CLIENT_ID
 *   - AZURE_CLIENT_SECRET
 *   - TEAMS_TEAM_ID (or will list available teams)
 */

require('dotenv').config();
const { Client } = require('@microsoft/microsoft-graph-client');
const { ClientSecretCredential } = require('@azure/identity');
require('isomorphic-fetch');

const CHANNEL_NAME = 'Luigi Support';
const CHANNEL_DESCRIPTION = 'Get help with Luigi AI assistant, document uploads, and maritime queries. Report issues and request features.';

async function getGraphClient() {
  const { AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET } = process.env;

  if (!AZURE_TENANT_ID || !AZURE_CLIENT_ID || !AZURE_CLIENT_SECRET) {
    throw new Error('Missing Azure AD credentials. Set AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET');
  }

  const credential = new ClientSecretCredential(AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET);

  return Client.init({
    authProvider: async (done) => {
      try {
        const token = await credential.getToken('https://graph.microsoft.com/.default');
        done(null, token.token);
      } catch (err) {
        done(err, null);
      }
    },
  });
}

async function listTeams(client) {
  console.log('\n=== Available Teams ===\n');

  try {
    // Try to get all teams (requires Team.ReadBasic.All or similar)
    const response = await client.api('/groups')
      .filter("resourceProvisioningOptions/Any(x:x eq 'Team')")
      .select('id,displayName,description')
      .get();

    if (!response.value?.length) {
      console.log('No teams found. Check app permissions.');
      return [];
    }

    response.value.forEach((team, i) => {
      console.log(`${i + 1}. ${team.displayName}`);
      console.log(`   ID: ${team.id}`);
      if (team.description) console.log(`   Desc: ${team.description}`);
      console.log('');
    });

    return response.value;
  } catch (error) {
    console.error('Error listing teams:', error.message);
    return [];
  }
}

async function createChannel(client, teamId) {
  console.log(`\nCreating channel "${CHANNEL_NAME}" in team ${teamId}...`);

  const channelPayload = {
    displayName: CHANNEL_NAME,
    description: CHANNEL_DESCRIPTION,
    membershipType: 'standard'
  };

  try {
    const channel = await client.api(`/teams/${teamId}/channels`).post(channelPayload);

    console.log('\n=== Channel Created Successfully ===');
    console.log(`Name: ${channel.displayName}`);
    console.log(`ID: ${channel.id}`);
    console.log(`Web URL: ${channel.webUrl}`);

    return channel;
  } catch (error) {
    if (error.statusCode === 409) {
      console.log('\nChannel already exists. Fetching existing channel...');

      const channels = await client.api(`/teams/${teamId}/channels`).get();
      const existing = channels.value.find(c => c.displayName === CHANNEL_NAME);

      if (existing) {
        console.log(`\nExisting channel found:`);
        console.log(`Name: ${existing.displayName}`);
        console.log(`ID: ${existing.id}`);
        console.log(`Web URL: ${existing.webUrl}`);
        return existing;
      }
    }
    throw error;
  }
}

async function postWelcomeMessage(client, teamId, channelId) {
  console.log('\nPosting welcome message...');

  const message = {
    body: {
      contentType: 'html',
      content: `
        <h2>Welcome to Luigi Support!</h2>
        <p>This channel is for getting help with:</p>
        <ul>
          <li><strong>Document Upload</strong> - Questions about uploading invoices, B/Ls, and packing lists</li>
          <li><strong>Luigi AI</strong> - Help with maritime queries and chat features</li>
          <li><strong>Bug Reports</strong> - Report issues with document extraction or bot responses</li>
          <li><strong>Feature Requests</strong> - Suggest improvements</li>
        </ul>
        <p>To upload documents, simply attach them in any chat with <strong>@Mario Bot</strong>.</p>
        <p><em>Channel created: ${new Date().toISOString()}</em></p>
      `
    }
  };

  try {
    await client.api(`/teams/${teamId}/channels/${channelId}/messages`).post(message);
    console.log('Welcome message posted!');
  } catch (error) {
    console.error('Could not post welcome message:', error.message);
  }
}

async function main() {
  console.log('=== Luigi Support Channel Creator ===\n');

  const client = await getGraphClient();
  const teamId = process.env.TEAMS_TEAM_ID;

  if (!teamId) {
    console.log('TEAMS_TEAM_ID not set. Listing available teams...\n');
    const teams = await listTeams(client);

    if (teams.length) {
      console.log('Set TEAMS_TEAM_ID to the desired team ID and run again.');
      console.log('Example: TEAMS_TEAM_ID=<team-id> node create-support-channel.js');
    }
    return;
  }

  const channel = await createChannel(client, teamId);

  if (channel) {
    await postWelcomeMessage(client, teamId, channel.id);

    console.log('\n=== Done ===');
    console.log(`Channel URL: ${channel.webUrl}`);
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
