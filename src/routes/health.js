'use strict';

const express = require('express');
const healthRouter = express.Router();

healthRouter.get('/', (req, res) => {
  res.status(200).json({ ok: true, name: 'ms_teams_agent', version: '1.0.0' });
});

// Readiness endpoint for container orchestration
healthRouter.get('/ready', (req, res) => {
  const enableGraph = String(process.env.ENABLE_GRAPH_INTEGRATION || '').toLowerCase() === 'true';
  const graphReady = !enableGraph || (
    !!process.env.AZURE_TENANT_ID && !!process.env.AZURE_CLIENT_ID && !!process.env.AZURE_CLIENT_SECRET
  );
  const keyVaultConfigured = !!process.env.AZURE_KEY_VAULT_NAME;
  const publicBaseUrlOk = !enableGraph || !!process.env.PUBLIC_BASE_URL;

  const ready = graphReady && publicBaseUrlOk;
  const details = {
    graphReady,
    keyVaultConfigured,
    publicBaseUrlOk
  };

  if (ready) {
    return res.status(200).json({ ready: true, ...details });
  }
  return res.status(503).json({ ready: false, ...details });
});

module.exports = { healthRouter };
