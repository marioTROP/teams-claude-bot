'use strict';

const { DefaultAzureCredential } = require('@azure/identity');
const { SecretClient } = require('@azure/keyvault-secrets');

class KeyVaultManager {
  constructor() {
    this.keyVaultName = process.env.AZURE_KEY_VAULT_NAME;
    this.keyVaultUrl = `https://${this.keyVaultName}.vault.azure.net/`;
    this.credential = new DefaultAzureCredential();
    this.client = null;
    this.secretCache = new Map();
    this.cacheTimeout = 5 * 60 * 1000; // 5 minutes
  }

  async initialize() {
    if (!this.keyVaultName) {
      throw new Error('AZURE_KEY_VAULT_NAME environment variable is required');
    }
    
    this.client = new SecretClient(this.keyVaultUrl, this.credential);
    console.log(`[KeyVault] Initialized client for: ${this.keyVaultUrl}`);
  }

  async getSecret(secretName, useCache = true) {
    if (!this.client) {
      await this.initialize();
    }

    // Check cache first
    if (useCache && this.secretCache.has(secretName)) {
      const cached = this.secretCache.get(secretName);
      if (Date.now() - cached.timestamp < this.cacheTimeout) {
        return cached.value;
      }
      this.secretCache.delete(secretName);
    }

    try {
      const secret = await this.client.getSecret(secretName);
      const value = secret.value;

      // Cache the secret
      if (useCache) {
        this.secretCache.set(secretName, {
          value,
          timestamp: Date.now()
        });
      }

      return value;
    } catch (error) {
      console.error(`[KeyVault] Failed to get secret '${secretName}':`, error.message);
      throw error;
    }
  }

  async setSecret(secretName, secretValue) {
    if (!this.client) {
      await this.initialize();
    }

    try {
      await this.client.setSecret(secretName, secretValue);
      console.log(`[KeyVault] Secret '${secretName}' updated successfully`);
      
      // Update cache
      this.secretCache.set(secretName, {
        value: secretValue,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error(`[KeyVault] Failed to set secret '${secretName}':`, error.message);
      throw error;
    }
  }

  // Batch load secrets for application startup
  async loadSecrets(secretNames) {
    const secrets = {};
    const promises = secretNames.map(async (name) => {
      try {
        secrets[name] = await this.getSecret(name);
      } catch (error) {
        console.warn(`[KeyVault] Could not load secret '${name}': ${error.message}`);
        secrets[name] = null;
      }
    });

    await Promise.all(promises);
    return secrets;
  }

  clearCache() {
    this.secretCache.clear();
    console.log('[KeyVault] Secret cache cleared');
  }
}

// Secret name mappings for Teams bot
const SECRET_MAPPINGS = {
  // Teams Bot Framework secrets
  'teams-app-id': 'MICROSOFT_APP_ID',
  'teams-app-password': 'MICROSOFT_APP_PASSWORD',
  'teams-app-type': 'MICROSOFT_APP_TYPE',
  'teams-webhook-url': 'TEAMS_WEBHOOK_URL',
  'teams-webhook-secret': 'TEAMS_OUTGOING_WEBHOOK_SECRET',

  // Azure AD secrets
  'azure-tenant-id': 'AZURE_TENANT_ID',
  'azure-client-id': 'AZURE_CLIENT_ID',
  'azure-client-secret': 'AZURE_CLIENT_SECRET',

  // Model API keys
  'openai-api-key': 'OPENAI_API_KEY',
  'anthropic-api-key': 'ANTHROPIC_API_KEY',
  'azure-openai-key': 'AZURE_OPENAI_KEY',

  // MCP Gateway secrets
  'mcp-oauth-key': 'MCP_OAUTH_KEY',
  'mcp-github-token': 'MCP_GITHUB_TOKEN',
  'mcp-sharepoint-key': 'MCP_SHAREPOINT_KEY',

  // Application secrets
  'session-secret': 'SESSION_SECRET',
  'jwt-secret': 'JWT_SECRET',
  'encryption-key': 'ENCRYPTION_KEY',

  // Database and cache
  'postgres-connection': 'POSTGRES_URL',
  'redis-connection': 'REDIS_URL',
  'mongodb-connection': 'MONGODB_URL'
};

// Initialize and load secrets
async function initializeKeyVaultSecrets() {
  const keyVault = new KeyVaultManager();
  
  try {
    // Load all required secrets
    const secretNames = Object.keys(SECRET_MAPPINGS);
    const secrets = await keyVault.loadSecrets(secretNames);
    
    // Apply secrets to environment variables
    for (const [secretName, envVar] of Object.entries(SECRET_MAPPINGS)) {
      if (secrets[secretName]) {
        process.env[envVar] = secrets[secretName];
        console.log(`[KeyVault] Loaded ${envVar} from Key Vault`);
      }
    }
    
    console.log(`[KeyVault] Successfully loaded ${Object.keys(secrets).filter(k => secrets[k]).length} secrets`);
    return keyVault;
  } catch (error) {
    console.error('[KeyVault] Failed to initialize secrets:', error.message);
    throw error;
  }
}

module.exports = {
  KeyVaultManager,
  SECRET_MAPPINGS,
  initializeKeyVaultSecrets
};