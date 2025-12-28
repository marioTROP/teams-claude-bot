'use strict';

const { CardFactory } = require('botbuilder');

/**
 * Create a batch processing header card
 *
 * Shown when multiple documents are uploaded at once.
 * Updates as processing completes, then shows batch actions.
 *
 * @param {number} total - Total documents being processed
 * @param {number} completed - Documents completed so far
 * @param {Array} results - Array of extraction results (when complete)
 * @param {string} batchId - Unique batch identifier
 * @returns {Object} Bot Framework card attachment
 */
function createBatchHeaderCard(total, completed, results = [], batchId = null) {
  const isComplete = completed === total;
  const successCount = results.filter(r => r.success).length;
  const failCount = results.filter(r => !r.success).length;

  // Progress bar visualization
  const progressPct = Math.round((completed / total) * 100);
  const progressBlocks = Math.round(progressPct / 10);
  const progressBar = '▓'.repeat(progressBlocks) + '░'.repeat(10 - progressBlocks);

  const bodyItems = [
    // Header
    {
      type: 'ColumnSet',
      columns: [
        {
          type: 'Column',
          width: 'auto',
          items: [
            {
              type: 'TextBlock',
              text: '📁',
              size: 'large',
            },
          ],
        },
        {
          type: 'Column',
          width: 'stretch',
          items: [
            {
              type: 'TextBlock',
              text: isComplete ? 'Batch Processing Complete' : `Processing ${total} Documents...`,
              weight: 'bolder',
              size: 'medium',
            },
          ],
        },
      ],
    },

    // Progress bar
    {
      type: 'TextBlock',
      text: `${progressBar} ${progressPct}%`,
      fontType: 'monospace',
      spacing: 'small',
    },

    // Status counts
    {
      type: 'TextBlock',
      text: isComplete
        ? `${successCount} succeeded, ${failCount} failed`
        : `${completed}/${total} complete`,
      size: 'small',
      color: isComplete ? (failCount === 0 ? 'good' : 'warning') : 'default',
      spacing: 'small',
    },
  ];

  // Actions only when complete
  const actions = isComplete ? [
    {
      type: 'Action.Submit',
      title: 'Approve All',
      style: 'positive',
      data: {
        action: 'approve_all',
        batchId,
        extractionIds: results.filter(r => r.success).map(r => r.id),
      },
    },
    {
      type: 'Action.Submit',
      title: 'Review Individually',
      data: {
        action: 'review_individual',
        batchId,
      },
    },
    {
      type: 'Action.Submit',
      title: 'Reject All',
      style: 'destructive',
      data: {
        action: 'reject_all',
        batchId,
        extractionIds: results.map(r => r.id),
      },
    },
  ] : [];

  const card = {
    type: 'AdaptiveCard',
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    version: '1.4',
    body: bodyItems,
    actions,
  };

  return CardFactory.adaptiveCard(card);
}

/**
 * Create a batch summary card (shown after all actions complete)
 *
 * @param {Object} summary - Batch processing summary
 * @param {number} summary.total - Total documents
 * @param {number} summary.approved - Approved count
 * @param {number} summary.rejected - Rejected count
 * @param {number} summary.failed - Failed count
 * @param {Array} summary.bookings - Booking numbers affected
 * @returns {Object} Bot Framework card attachment
 */
function createBatchSummaryCard(summary) {
  const card = {
    type: 'AdaptiveCard',
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    version: '1.4',
    body: [
      {
        type: 'TextBlock',
        text: 'Batch Processing Summary',
        weight: 'bolder',
        size: 'medium',
      },
      {
        type: 'FactSet',
        facts: [
          { title: 'Total Documents', value: String(summary.total) },
          { title: 'Approved & Submitted', value: String(summary.approved) },
          { title: 'Rejected', value: String(summary.rejected) },
          { title: 'Failed', value: String(summary.failed) },
        ],
        spacing: 'medium',
      },
    ],
  };

  // Add booking numbers if available
  if (summary.bookings && summary.bookings.length > 0) {
    card.body.push({
      type: 'TextBlock',
      text: `Bookings: ${summary.bookings.join(', ')}`,
      size: 'small',
      isSubtle: true,
      wrap: true,
      spacing: 'medium',
    });
  }

  return CardFactory.adaptiveCard(card);
}

module.exports = {
  createBatchHeaderCard,
  createBatchSummaryCard,
};
