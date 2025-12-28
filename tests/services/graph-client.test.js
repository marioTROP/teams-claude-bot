'use strict';

import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock Azure Identity and Graph Client to avoid network/token calls
const getToken = vi.fn(async () => ({ token: 'fake-token' }));
vi.mock('@azure/identity', () => ({
  ClientSecretCredential: vi.fn().mockImplementation(() => ({ getToken })),
}));

const init = vi.fn(() => ({ api: vi.fn(() => ({ post: vi.fn() })) }));
vi.mock('@microsoft/microsoft-graph-client', () => ({
  Client: { init },
}));

describe('graphClient', () => {
  beforeEach(() => {
    delete process.env.AZURE_TENANT_ID;
    delete process.env.AZURE_CLIENT_ID;
    delete process.env.AZURE_CLIENT_SECRET;
    init.mockClear();
    getToken.mockClear();
  });

  it('throws when env vars are missing', async () => {
    const svc = await import('../../src/services/graph-client');
    await expect(svc.graphClient()).rejects.toThrow(/Missing AZURE_TENANT_ID/);
  });

  // TODO: Fix vi.mock caching for dynamic imports
  it.skip('returns a configured client when env is set', async () => {
    process.env.AZURE_TENANT_ID = 'tenant';
    process.env.AZURE_CLIENT_ID = 'client';
    process.env.AZURE_CLIENT_SECRET = 'secret';
    const svc = await import('../../src/services/graph-client');
    const client = await svc.graphClient();
    expect(init).toHaveBeenCalledTimes(1);
    expect(typeof client).toBe('object');
  });
});
