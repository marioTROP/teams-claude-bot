'use strict';

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Note: Mocking node-fetch for CommonJS modules requires special handling.
// Tests that don't require fetch mocking work correctly.
// HTTP-dependent tests are marked with comments for when proper mocking is set up.

describe('LuigiApiClient', () => {
  let LuigiApiClient;
  let client;
  const originalEnv = { ...process.env };

  beforeEach(async () => {
    vi.clearAllMocks();

    // Reset environment variables
    process.env.LUIGI_API_URL = 'http://localhost:8000';
    process.env.MAGELLAN_API_URL = 'http://localhost:3000';
    process.env.ENABLE_LUIGI_INTEGRATION = 'true';
    process.env.LUIGI_API_TIMEOUT = '30000';
    process.env.MAGELLAN_API_TIMEOUT = '60000';

    // Suppress console logs during tests
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});

    // Import fresh module for each test
    vi.resetModules();
    const mod = await import('../../src/services/luigi-api-client.js');
    LuigiApiClient = mod.LuigiApiClient;
    client = new LuigiApiClient();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  // ==========================================================================
  // Constructor Tests - These test initialization without HTTP calls
  // ==========================================================================
  describe('constructor', () => {
    it('uses default URLs when environment variables are not set', async () => {
      delete process.env.LUIGI_API_URL;
      delete process.env.MAGELLAN_API_URL;
      vi.resetModules();
      const mod = await import('../../src/services/luigi-api-client.js');
      const newClient = new mod.LuigiApiClient();
      expect(newClient.baseUrl).toBe('http://localhost:8000');
      expect(newClient.magellanUrl).toBe('http://localhost:3000');
    });

    it('uses environment variables when set', async () => {
      process.env.LUIGI_API_URL = 'http://luigi.example.com';
      process.env.MAGELLAN_API_URL = 'http://magellan.example.com';
      vi.resetModules();
      const mod = await import('../../src/services/luigi-api-client.js');
      const newClient = new mod.LuigiApiClient();
      expect(newClient.baseUrl).toBe('http://luigi.example.com');
      expect(newClient.magellanUrl).toBe('http://magellan.example.com');
    });

    it('disables integration when ENABLE_LUIGI_INTEGRATION is false', async () => {
      process.env.ENABLE_LUIGI_INTEGRATION = 'false';
      vi.resetModules();
      const mod = await import('../../src/services/luigi-api-client.js');
      const newClient = new mod.LuigiApiClient();
      expect(newClient.enabled).toBe(false);
    });

    it('sets correct timeouts from environment', async () => {
      process.env.LUIGI_API_TIMEOUT = '60000';
      process.env.MAGELLAN_API_TIMEOUT = '120000';
      vi.resetModules();
      const mod = await import('../../src/services/luigi-api-client.js');
      const newClient = new mod.LuigiApiClient();
      expect(newClient.timeout).toBe(60000);
      expect(newClient.magellanTimeout).toBe(120000);
    });

    it('defaults to enabled when ENABLE_LUIGI_INTEGRATION is not set', async () => {
      delete process.env.ENABLE_LUIGI_INTEGRATION;
      vi.resetModules();
      const mod = await import('../../src/services/luigi-api-client.js');
      const newClient = new mod.LuigiApiClient();
      expect(newClient.enabled).toBe(true);
    });

    it('uses default timeout values', async () => {
      delete process.env.LUIGI_API_TIMEOUT;
      delete process.env.MAGELLAN_API_TIMEOUT;
      vi.resetModules();
      const mod = await import('../../src/services/luigi-api-client.js');
      const newClient = new mod.LuigiApiClient();
      expect(newClient.timeout).toBe(30000);
      expect(newClient.magellanTimeout).toBe(60000);
    });
  });

  // ==========================================================================
  // makeRequest() - Integration disabled test (no HTTP needed)
  // ==========================================================================
  describe('makeRequest', () => {
    it('throws when integration is disabled', async () => {
      process.env.ENABLE_LUIGI_INTEGRATION = 'false';
      vi.resetModules();
      const mod = await import('../../src/services/luigi-api-client.js');
      const disabledClient = new mod.LuigiApiClient();

      await expect(disabledClient.makeRequest('/health'))
        .rejects.toThrow('Luigi integration is disabled');
    });
  });

  // ==========================================================================
  // makeMagellanRequest() - Integration disabled test (no HTTP needed)
  // ==========================================================================
  describe('makeMagellanRequest', () => {
    it('throws when integration is disabled', async () => {
      process.env.ENABLE_LUIGI_INTEGRATION = 'false';
      vi.resetModules();
      const mod = await import('../../src/services/luigi-api-client.js');
      const disabledClient = new mod.LuigiApiClient();

      await expect(disabledClient.makeMagellanRequest('/api/test'))
        .rejects.toThrow('Luigi/Magellan integration is disabled');
    });
  });

  // ==========================================================================
  // isMaritimeQuery() Tests - Pure function, no HTTP calls
  // ==========================================================================
  describe('isMaritimeQuery', () => {
    it('returns true for vessel-related queries', () => {
      expect(client.isMaritimeQuery('Where is the vessel Tropic Sun?')).toBe(true);
      expect(client.isMaritimeQuery('Show me all ships in port')).toBe(true);
      expect(client.isMaritimeQuery('What is the ETA for the cargo?')).toBe(true);
    });

    it('returns true for schedule-related queries', () => {
      expect(client.isMaritimeQuery('When is the next sailing to Miami?')).toBe(true);
      expect(client.isMaritimeQuery('Show schedule from PPB to STK')).toBe(true);
      expect(client.isMaritimeQuery('What is the departure time?')).toBe(true);
    });

    it('returns true for document-related queries', () => {
      expect(client.isMaritimeQuery('I need the bill of lading')).toBe(true);
      expect(client.isMaritimeQuery('Show me the manifest')).toBe(true);
      expect(client.isMaritimeQuery('Check the booking status')).toBe(true);
    });

    it('returns true for port codes', () => {
      expect(client.isMaritimeQuery('What vessels are at PPB?')).toBe(true);
      expect(client.isMaritimeQuery('Schedule from MIA to NAS')).toBe(true);
      expect(client.isMaritimeQuery('Arrivals at STK')).toBe(true);
    });

    it('returns false for non-maritime queries', () => {
      expect(client.isMaritimeQuery('What is the weather today?')).toBe(false);
      expect(client.isMaritimeQuery('Tell me a joke')).toBe(false);
      expect(client.isMaritimeQuery('How do I reset my password?')).toBe(false);
    });

    it('is case insensitive', () => {
      expect(client.isMaritimeQuery('VESSEL STATUS')).toBe(true);
      expect(client.isMaritimeQuery('BOOKING confirmation')).toBe(true);
      expect(client.isMaritimeQuery('Container tracking')).toBe(true);
    });

    it('returns true for freight-related queries', () => {
      expect(client.isMaritimeQuery('What is the freight rate?')).toBe(true);
      expect(client.isMaritimeQuery('Calculate shipment cost')).toBe(true);
    });

    it('returns true for tropical shipping keywords', () => {
      expect(client.isMaritimeQuery('Is Tropical open today?')).toBe(true);
      expect(client.isMaritimeQuery('Contact tropic shipping')).toBe(true);
    });

    it('returns true for loading/discharging queries', () => {
      expect(client.isMaritimeQuery('When does loading start?')).toBe(true);
      expect(client.isMaritimeQuery('Discharging schedule')).toBe(true);
    });
  });

  // ==========================================================================
  // formatForTeams() Tests - Pure function, no HTTP calls
  // ==========================================================================
  describe('formatForTeams', () => {
    it('formats basic message response', () => {
      const luigiResponse = {
        message: 'Here is the vessel information.',
        agent_type: 'maritime'
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toBe('Here is the vessel information.');
      expect(result.agentType).toBe('maritime');
      expect(result.hasStructuredData).toBe(false);
    });

    it('formats vessel array data with VesselName property', () => {
      const luigiResponse = {
        message: 'Found 2 vessels:',
        agent_type: 'maritime',
        data: [
          { VesselName: 'Tropic Sun', Status: 'At Port', CurrentPosition: 'Miami' },
          { VesselName: 'Tropic Star', Status: 'Sailing', CurrentPosition: 'At Sea' }
        ]
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toContain('Found 2 vessels:');
      expect(result.text).toContain('**Vessels:**');
      expect(result.text).toContain('**Tropic Sun**');
      expect(result.text).toContain('**Tropic Star**');
      expect(result.text).toContain('At Port');
      expect(result.text).toContain('Miami');
      expect(result.hasStructuredData).toBe(true);
    });

    it('formats vessel array data with name property', () => {
      const luigiResponse = {
        message: 'Found vessels:',
        agent_type: 'maritime',
        data: [
          { name: 'Tropic Sun', status: 'Active', position: 'Nassau' }
        ]
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toContain('**Vessels:**');
      expect(result.text).toContain('**Tropic Sun**');
    });

    it('formats schedule array data', () => {
      const luigiResponse = {
        message: 'Upcoming schedules:',
        agent_type: 'maritime',
        data: [
          { vessel_name: 'Tropic Sun', origin_port: 'PPB', destination_port: 'MIA', sailing_date: '2024-01-15' }
        ]
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toContain('Upcoming schedules:');
      expect(result.text).toContain('**Schedules:**');
      expect(result.text).toContain('**Tropic Sun**');
      expect(result.text).toContain('PPB');
      expect(result.text).toContain('MIA');
      expect(result.text).toContain('2024-01-15');
    });

    it('formats single object data', () => {
      const luigiResponse = {
        message: 'Booking details:',
        agent_type: 'booking',
        data: {
          booking_number: 'BK-123',
          customer_name: 'ACME Corp',
          status: 'confirmed'
        }
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toContain('Booking details:');
      expect(result.text).toContain('**Details:**');
      expect(result.text).toContain('Booking Number');
      expect(result.text).toContain('BK-123');
      expect(result.text).toContain('Customer Name');
      expect(result.text).toContain('ACME Corp');
    });

    it('truncates vessel list beyond 5 items', () => {
      const luigiResponse = {
        message: 'All vessels:',
        agent_type: 'maritime',
        data: Array(10).fill(null).map((_, i) => ({
          VesselName: `Vessel ${i + 1}`,
          Status: 'Active'
        }))
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toContain('...and 5 more vessels');
      // Should only show first 5
      expect(result.text).toContain('**Vessel 1**');
      expect(result.text).toContain('**Vessel 5**');
    });

    it('handles empty data array', () => {
      const luigiResponse = {
        message: 'No vessels found.',
        agent_type: 'maritime',
        data: []
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toBe('No vessels found.');
      expect(result.hasStructuredData).toBe(true);
    });

    it('handles undefined data', () => {
      const luigiResponse = {
        message: 'Simple response',
        agent_type: 'maritime'
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toBe('Simple response');
      expect(result.hasStructuredData).toBe(false);
    });

    it('handles null data', () => {
      const luigiResponse = {
        message: 'Response with null data',
        agent_type: 'maritime',
        data: null
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toBe('Response with null data');
      expect(result.hasStructuredData).toBe(false);
    });

    it('filters out nested objects in single object data', () => {
      const luigiResponse = {
        message: 'Complex data:',
        agent_type: 'booking',
        data: {
          booking_number: 'BK-123',
          customer: { name: 'ACME', id: 1 }, // Nested object should be filtered
          status: 'confirmed'
        }
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toContain('BK-123');
      expect(result.text).toContain('confirmed');
      // Nested object should not appear
      expect(result.text).not.toContain('ACME');
    });

    it('handles schedule data with missing fields', () => {
      const luigiResponse = {
        message: 'Partial schedule:',
        agent_type: 'maritime',
        data: [
          { vessel_name: 'Tropic Sun' } // Missing other fields
        ]
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toContain('**Schedules:**');
      expect(result.text).toContain('**Tropic Sun**');
      expect(result.text).toContain('Unknown');
      expect(result.text).toContain('TBD');
    });
  });

  // ==========================================================================
  // Edge Cases and Additional Pure Tests
  // ==========================================================================
  describe('edge cases', () => {
    it('client has correct properties after initialization', () => {
      expect(client.baseUrl).toBe('http://localhost:8000');
      expect(client.magellanUrl).toBe('http://localhost:3000');
      expect(client.enabled).toBe(true);
      expect(client.timeout).toBe(30000);
      expect(client.magellanTimeout).toBe(60000);
    });

    it('isMaritimeQuery handles empty string', () => {
      expect(client.isMaritimeQuery('')).toBe(false);
    });

    it('isMaritimeQuery handles whitespace-only string', () => {
      expect(client.isMaritimeQuery('   ')).toBe(false);
    });

    it('formatForTeams handles empty message', () => {
      const luigiResponse = {
        message: '',
        agent_type: 'maritime'
      };

      const result = client.formatForTeams(luigiResponse);

      expect(result.text).toBe('');
      expect(result.hasStructuredData).toBe(false);
    });
  });
});
