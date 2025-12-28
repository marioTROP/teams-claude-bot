'use strict';

import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock CardFactory from botbuilder
vi.mock('botbuilder', () => ({
  CardFactory: {
    adaptiveCard: vi.fn((card) => ({ contentType: 'application/vnd.microsoft.card.adaptive', content: card })),
  },
}));

import { createBatchHeaderCard, createBatchSummaryCard } from '../../src/cards/batch-header-card';

describe('createBatchHeaderCard', () => {
  describe('progress bar calculation', () => {
    it('shows 0% progress bar when no documents completed', () => {
      const result = createBatchHeaderCard(5, 0);
      const progressText = result.content.body[1].text;

      expect(progressText).toContain('0%');
      expect(progressText).toContain('░░░░░░░░░░'); // 10 empty blocks
    });

    it('shows 50% progress bar when half completed', () => {
      const result = createBatchHeaderCard(10, 5);
      const progressText = result.content.body[1].text;

      expect(progressText).toContain('50%');
      expect(progressText).toContain('▓▓▓▓▓'); // 5 filled blocks
      expect(progressText).toContain('░░░░░'); // 5 empty blocks
    });

    it('shows 100% progress bar when all completed', () => {
      const result = createBatchHeaderCard(4, 4);
      const progressText = result.content.body[1].text;

      expect(progressText).toContain('100%');
      expect(progressText).toContain('▓▓▓▓▓▓▓▓▓▓'); // 10 filled blocks
    });

    it('rounds progress percentage correctly', () => {
      const result = createBatchHeaderCard(3, 1);
      const progressText = result.content.body[1].text;

      // 1/3 = 33.33% rounds to 33%
      expect(progressText).toContain('33%');
    });
  });

  describe('status text formatting', () => {
    it('shows "Processing X Documents..." when in progress', () => {
      const result = createBatchHeaderCard(5, 2);
      const headerText = result.content.body[0].columns[1].items[0].text;

      expect(headerText).toBe('Processing 5 Documents...');
    });

    it('shows "Batch Processing Complete" when all done', () => {
      const result = createBatchHeaderCard(5, 5, []);
      const headerText = result.content.body[0].columns[1].items[0].text;

      expect(headerText).toBe('Batch Processing Complete');
    });

    it('shows progress count when in progress', () => {
      const result = createBatchHeaderCard(10, 3);
      const statusText = result.content.body[2].text;

      expect(statusText).toBe('3/10 complete');
    });

    it('shows success/fail counts when complete with all success', () => {
      const results = [
        { id: '1', success: true },
        { id: '2', success: true },
        { id: '3', success: true },
      ];
      const result = createBatchHeaderCard(3, 3, results);
      const statusText = result.content.body[2].text;

      expect(statusText).toBe('3 succeeded, 0 failed');
      expect(result.content.body[2].color).toBe('good');
    });

    it('shows success/fail counts when complete with failures', () => {
      const results = [
        { id: '1', success: true },
        { id: '2', success: false },
        { id: '3', success: true },
      ];
      const result = createBatchHeaderCard(3, 3, results);
      const statusText = result.content.body[2].text;

      expect(statusText).toBe('2 succeeded, 1 failed');
      expect(result.content.body[2].color).toBe('warning');
    });
  });

  describe('results array rendering', () => {
    it('includes extraction IDs in approve_all action data', () => {
      const results = [
        { id: 'ext-1', success: true },
        { id: 'ext-2', success: true },
        { id: 'ext-3', success: false },
      ];
      const result = createBatchHeaderCard(3, 3, results, 'batch-123');
      const approveAction = result.content.actions.find(a => a.data.action === 'approve_all');

      expect(approveAction.data.extractionIds).toEqual(['ext-1', 'ext-2']);
      expect(approveAction.data.batchId).toBe('batch-123');
    });

    it('includes all extraction IDs in reject_all action data', () => {
      const results = [
        { id: 'ext-1', success: true },
        { id: 'ext-2', success: false },
      ];
      const result = createBatchHeaderCard(2, 2, results, 'batch-456');
      const rejectAction = result.content.actions.find(a => a.data.action === 'reject_all');

      expect(rejectAction.data.extractionIds).toEqual(['ext-1', 'ext-2']);
    });

    it('passes batchId to review_individual action', () => {
      const results = [{ id: 'ext-1', success: true }];
      const result = createBatchHeaderCard(1, 1, results, 'batch-789');
      const reviewAction = result.content.actions.find(a => a.data.action === 'review_individual');

      expect(reviewAction.data.batchId).toBe('batch-789');
    });
  });

  describe('empty results handling', () => {
    it('returns valid card with empty results array when in progress', () => {
      const result = createBatchHeaderCard(5, 2, []);

      expect(result.content.type).toBe('AdaptiveCard');
      expect(result.content.actions).toEqual([]);
    });

    it('returns valid card with empty results array when complete', () => {
      const result = createBatchHeaderCard(0, 0, []);

      expect(result.content.type).toBe('AdaptiveCard');
      expect(result.content.body[2].text).toBe('0 succeeded, 0 failed');
    });

    it('handles undefined results parameter', () => {
      const result = createBatchHeaderCard(3, 1);

      expect(result.content.type).toBe('AdaptiveCard');
      expect(result.content.actions).toEqual([]);
    });
  });

  describe('action buttons', () => {
    it('shows no actions when processing is in progress', () => {
      const result = createBatchHeaderCard(5, 3);

      expect(result.content.actions).toEqual([]);
    });

    it('shows all three action buttons when complete', () => {
      const results = [{ id: '1', success: true }];
      const result = createBatchHeaderCard(1, 1, results);

      expect(result.content.actions).toHaveLength(3);
      expect(result.content.actions[0].title).toBe('Approve All');
      expect(result.content.actions[0].style).toBe('positive');
      expect(result.content.actions[1].title).toBe('Review Individually');
      expect(result.content.actions[2].title).toBe('Reject All');
      expect(result.content.actions[2].style).toBe('destructive');
    });
  });

  describe('card structure', () => {
    it('returns valid adaptive card format', () => {
      const result = createBatchHeaderCard(1, 0);

      expect(result.contentType).toBe('application/vnd.microsoft.card.adaptive');
      expect(result.content.type).toBe('AdaptiveCard');
      expect(result.content.$schema).toBe('http://adaptivecards.io/schemas/adaptive-card.json');
      expect(result.content.version).toBe('1.4');
    });

    it('includes header with folder icon', () => {
      const result = createBatchHeaderCard(1, 0);
      const iconColumn = result.content.body[0].columns[0];

      expect(iconColumn.items[0].text).toBe('\uD83D\uDCC1'); // Folder emoji
    });
  });
});

describe('createBatchSummaryCard', () => {
  it('displays all summary statistics', () => {
    const summary = {
      total: 10,
      approved: 7,
      rejected: 2,
      failed: 1,
    };
    const result = createBatchSummaryCard(summary);
    const facts = result.content.body[1].facts;

    expect(facts).toHaveLength(4);
    expect(facts[0]).toEqual({ title: 'Total Documents', value: '10' });
    expect(facts[1]).toEqual({ title: 'Approved & Submitted', value: '7' });
    expect(facts[2]).toEqual({ title: 'Rejected', value: '2' });
    expect(facts[3]).toEqual({ title: 'Failed', value: '1' });
  });

  it('includes booking numbers when provided', () => {
    const summary = {
      total: 3,
      approved: 3,
      rejected: 0,
      failed: 0,
      bookings: ['BK001', 'BK002'],
    };
    const result = createBatchSummaryCard(summary);
    const bookingsText = result.content.body[2];

    expect(bookingsText.text).toBe('Bookings: BK001, BK002');
    expect(bookingsText.isSubtle).toBe(true);
  });

  it('omits booking section when no bookings', () => {
    const summary = {
      total: 1,
      approved: 1,
      rejected: 0,
      failed: 0,
      bookings: [],
    };
    const result = createBatchSummaryCard(summary);

    expect(result.content.body).toHaveLength(2);
  });

  it('omits booking section when bookings is undefined', () => {
    const summary = {
      total: 1,
      approved: 1,
      rejected: 0,
      failed: 0,
    };
    const result = createBatchSummaryCard(summary);

    expect(result.content.body).toHaveLength(2);
  });
});
