'use strict';

/**
 * Tropical Shipping - Adaptive Card Templates
 *
 * Card templates for document extraction workflow in Teams.
 * Uses Tropical UI styling conventions.
 */

const { createDocumentExtractionCard, createExtractionErrorCard } = require('./document-extraction-card');
const { createBatchHeaderCard, createBatchSummaryCard } = require('./batch-header-card');
const cardStyles = require('./card-styles');

module.exports = {
  // Document extraction cards
  createDocumentExtractionCard,
  createExtractionErrorCard,

  // Batch processing cards
  createBatchHeaderCard,
  createBatchSummaryCard,

  // Styling utilities
  ...cardStyles,
};
