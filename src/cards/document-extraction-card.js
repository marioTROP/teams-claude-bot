'use strict';

const { CardFactory } = require('botbuilder');
const {
  DOC_TYPE_ICONS,
  DOC_TYPE_LABELS,
  formatFieldLabel,
  getConfidenceColor,
  formatConfidence,
  formatRoute,
} = require('./card-styles');

/**
 * Create an Adaptive Card for document extraction results
 *
 * Progressive disclosure design:
 * - Compact header with doc type + confidence
 * - Key fields always visible (booking, shipper, consignee, route)
 * - Expandable section for all extracted fields
 * - Action buttons: Approve, Edit, Reject
 *
 * @param {Object} extraction - Extraction result from magellan API
 * @param {string} extraction.id - Unique extraction ID
 * @param {string} extraction.documentType - Document type (bill_of_lading, commercial_invoice, etc.)
 * @param {number} extraction.confidence - Classification confidence (0-1)
 * @param {Object} extraction.fields - Extracted fields with value/confidence
 * @param {string} extraction.filename - Original filename
 * @returns {Object} Bot Framework card attachment
 */
function createDocumentExtractionCard(extraction) {
  const docType = extraction.documentType || 'unknown';
  const icon = DOC_TYPE_ICONS[docType] || DOC_TYPE_ICONS.unknown;
  const label = DOC_TYPE_LABELS[docType] || DOC_TYPE_LABELS.unknown;
  const fields = extraction.fields || {};

  // Build key facts (always visible)
  const keyFacts = [
    {
      title: 'Booking',
      value: fields.booking_number?.value || '—',
    },
    {
      title: 'Shipper',
      value: fields.shipper_name?.value || fields.seller_name?.value || '—',
    },
    {
      title: 'Consignee',
      value: fields.consignee_name?.value || fields.buyer_name?.value || '—',
    },
    {
      title: 'Route',
      value: formatRoute(
        fields.port_of_loading?.value,
        fields.port_of_discharge?.value
      ),
    },
  ];

  // Add amount for invoices
  if (docType === 'commercial_invoice' && fields.total_amount?.value) {
    keyFacts.push({
      title: 'Amount',
      value: `${fields.currency?.value || 'USD'} ${fields.total_amount.value}`,
    });
  }

  // Add vessel for B/L
  if (docType === 'bill_of_lading' && fields.vessel_name?.value) {
    keyFacts.push({
      title: 'Vessel',
      value: fields.vessel_name.value,
    });
  }

  // Build all fields for expandable section
  const allFieldsFacts = Object.entries(fields)
    .filter(([_, field]) => field?.value)
    .map(([key, field]) => ({
      title: formatFieldLabel(key),
      value: `${field.value}${field.confidence ? ` (${Math.round(field.confidence * 100)}%)` : ''}`,
    }));

  const card = {
    type: 'AdaptiveCard',
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    version: '1.4',
    body: [
      // Header: Icon + Doc Type + Confidence
      {
        type: 'ColumnSet',
        columns: [
          {
            type: 'Column',
            width: 'auto',
            items: [
              {
                type: 'TextBlock',
                text: icon,
                size: 'large',
              },
            ],
            verticalContentAlignment: 'Center',
          },
          {
            type: 'Column',
            width: 'stretch',
            items: [
              {
                type: 'TextBlock',
                text: label,
                weight: 'bolder',
                size: 'medium',
                wrap: true,
              },
              {
                type: 'TextBlock',
                text: formatConfidence(extraction.confidence || 0),
                size: 'small',
                color: getConfidenceColor(extraction.confidence || 0),
                spacing: 'none',
              },
            ],
          },
        ],
      },

      // Filename
      {
        type: 'TextBlock',
        text: extraction.filename || 'Uploaded document',
        size: 'small',
        isSubtle: true,
        spacing: 'small',
      },

      // Separator
      {
        type: 'Container',
        style: 'emphasis',
        items: [],
        spacing: 'medium',
      },

      // Key Fields (always visible)
      {
        type: 'FactSet',
        facts: keyFacts,
        spacing: 'medium',
      },

      // Expandable: All Fields
      {
        type: 'ActionSet',
        actions: [
          {
            type: 'Action.ShowCard',
            title: 'Show all extracted fields',
            card: {
              type: 'AdaptiveCard',
              body: [
                {
                  type: 'TextBlock',
                  text: 'All Extracted Fields',
                  weight: 'bolder',
                  size: 'small',
                },
                {
                  type: 'FactSet',
                  facts: allFieldsFacts.length > 0 ? allFieldsFacts : [{ title: 'No fields', value: 'No additional fields extracted' }],
                },
              ],
            },
          },
        ],
        spacing: 'medium',
      },
    ],

    // Action Buttons
    actions: [
      {
        type: 'Action.Submit',
        title: 'Approve & Submit',
        style: 'positive',
        data: {
          action: 'approve',
          extractionId: extraction.id,
          documentType: docType,
          bookingNumber: fields.booking_number?.value || null,
        },
      },
      {
        type: 'Action.Submit',
        title: 'Edit Fields',
        data: {
          action: 'edit',
          extractionId: extraction.id,
        },
      },
      {
        type: 'Action.Submit',
        title: 'Reject',
        style: 'destructive',
        data: {
          action: 'reject',
          extractionId: extraction.id,
        },
      },
    ],
  };

  return CardFactory.adaptiveCard(card);
}

/**
 * Create a simple error card for failed extractions
 *
 * @param {string} filename - Original filename
 * @param {string} error - Error message
 * @returns {Object} Bot Framework card attachment
 */
function createExtractionErrorCard(filename, error) {
  const card = {
    type: 'AdaptiveCard',
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    version: '1.4',
    body: [
      {
        type: 'TextBlock',
        text: 'Extraction Failed',
        weight: 'bolder',
        size: 'medium',
        color: 'attention',
      },
      {
        type: 'TextBlock',
        text: filename || 'Document',
        size: 'small',
        isSubtle: true,
      },
      {
        type: 'TextBlock',
        text: error || 'Could not extract document data. Please try again or upload manually.',
        wrap: true,
        spacing: 'medium',
      },
    ],
    actions: [
      {
        type: 'Action.Submit',
        title: 'Retry',
        data: { action: 'retry', filename },
      },
      {
        type: 'Action.Submit',
        title: 'Upload Manually',
        data: { action: 'manual_upload' },
      },
    ],
  };

  return CardFactory.adaptiveCard(card);
}

module.exports = {
  createDocumentExtractionCard,
  createExtractionErrorCard,
};
