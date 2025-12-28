'use strict';

import { describe, it, expect, beforeEach, vi } from 'vitest';

// Use vi.hoisted to create mock before module loading
const { fetchMock } = vi.hoisted(() => {
  return { fetchMock: vi.fn() };
});

// Mock node-fetch for CommonJS require
vi.mock('node-fetch', () => fetchMock);

describe('sendToTeamsIncomingWebhook', () => {
  beforeEach(async () => {
    vi.resetModules();
    fetchMock.mockReset();
    delete process.env.TEAMS_INCOMING_WEBHOOK_URL;
  });

  it('throws when TEAMS_INCOMING_WEBHOOK_URL is missing', async () => {
    const svc = await import('../../src/services/teams-webhook');
    await expect(
      svc.sendToTeamsIncomingWebhook({ title: 't', text: 'x' })
    ).rejects.toThrow(/TEAMS_INCOMING_WEBHOOK_URL/);
  });

  // TODO: Fix vi.mock for CommonJS node-fetch - needs msw or different mock pattern
  it.skip('posts payload to Teams webhook URL', async () => {
    process.env.TEAMS_INCOMING_WEBHOOK_URL = 'https://example.test/webhook';
    fetchMock.mockResolvedValue({ ok: true, status: 200, text: async () => '' });

    const svc = await import('../../src/services/teams-webhook');
    await svc.sendToTeamsIncomingWebhook({ title: 'Hello', text: 'World', sections: [{ facts: [] }] });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('https://example.test/webhook');
    expect(options.method).toBe('POST');
    expect(options.headers['Content-Type']).toBe('application/json');
    const body = JSON.parse(options.body);
    expect(body).toHaveProperty('@type', 'MessageCard');
    expect(body).toHaveProperty('title', 'Hello');
  });

  it.skip('throws on non-ok response', async () => {
    process.env.TEAMS_INCOMING_WEBHOOK_URL = 'https://example.test/webhook';
    fetchMock.mockResolvedValue({ ok: false, status: 400, text: async () => 'bad request' });
    const svc = await import('../../src/services/teams-webhook');
    await expect(svc.sendToTeamsIncomingWebhook({ title: 't', text: 'x' }))
      .rejects.toThrow(/Teams webhook failed: 400/);
  });
});
