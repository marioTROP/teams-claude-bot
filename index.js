/* Entry point: loads env, initializes Key Vault, starts server */
'use strict';

require('dotenv').config();

const app = require('./src/app');
const { initializeKeyVaultSecrets } = require('./config/keyvault');

async function startServer() {
  try {
    // Initialize Key Vault and load secrets
    if (process.env.AZURE_KEY_VAULT_NAME) {
      console.log('[Startup] Loading secrets from Azure Key Vault...');
      await initializeKeyVaultSecrets();
      console.log('[Startup] Key Vault secrets loaded successfully');
    } else {
      console.log('[Startup] Using local environment variables (Key Vault not configured)');
    }

    const port = process.env.PORT || 3000;
    app.listen(port, () => {
      console.log(`[ms_teams_agent] listening on port ${port}`);
      console.log('[Startup] Teams Claude Bot started successfully');
    });
  } catch (error) {
    console.error('[Startup] Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

