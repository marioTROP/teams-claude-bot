'use strict';

const fetch = require('node-fetch');

async function sendToTeamsIncomingWebhook({ title, text, sections }) {
  const url = process.env.TEAMS_INCOMING_WEBHOOK_URL;
  if (!url) throw new Error('TEAMS_INCOMING_WEBHOOK_URL not set');
  const payload = {
    '@type': 'MessageCard',
    '@context': 'http://schema.org/extensions',
    themeColor: '0076D7',
    title: title || 'ms_teams_agent',
    text: text || '',
    sections: sections || [],
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const msg = await res.text();
    throw new Error(`Teams webhook failed: ${res.status} ${msg}`);
  }
}

module.exports = { sendToTeamsIncomingWebhook };

