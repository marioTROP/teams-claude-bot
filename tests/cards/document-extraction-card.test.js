'use strict';

import { describe, it, expect, vi } from 'vitest';

// Mock CardFactory from botbuilder
vi.mock('botbuilder', () => ({
  CardFactory: {
    adaptiveCard: vi.fn((card) => ({ contentType: 'application/vnd.microsoft.card.adaptive', content: card })),
  },
}));

import { createDocumentExtractionCard, createExtractionErrorCard } from '../../src/cards/document-extraction-card';

describe('createDocumentExtractionCard', () => {
  describe('commercial invoice rendering', () => {
    it('renders all commercial invoice fields correctly', () => {
      const extraction = {
        id: 'ext-123',
        documentType: 'commercial_invoice',
        confidence: 0.92,
        filename: 'invoice-2024.pdf',
        fields: {
          booking_number: { value: 'BK-2024-001', confidence: 0.95 },
          shipper_name: { value: 'Acme Corp', confidence: 0.88 },
          consignee_name: { value: 'Global Imports Ltd', confidence: 0.91 },
          port_of_loading: { value: 'Miami', confidence: 0.99 },
          port_of_discharge: { value: 'San Juan', confidence: 0.97 },
          total_amount: { value: '15000.00', confidence: 0.85 },
          currency: { value: 'USD', confidence: 0.99 },
        },
      };
      const result = createDocumentExtractionCard(extraction);

      // Check document type label
      const headerLabel = result.content.body[0].columns[1].items[0].text;
      expect(headerLabel).toBe('Commercial Invoice');

      // Check icon
      const icon = result.content.body[0].columns[0].items[0].text;
      expect(icon).toBe('\uD83D\uDCC4'); // Document emoji

      // Check key facts
      const keyFacts = result.content.body[3].facts;
      expect(keyFacts).toContainEqual({ title: 'Booking', value: 'BK-2024-001' });
      expect(keyFacts).toContainEqual({ title: 'Shipper', value: 'Acme Corp' });
      expect(keyFacts).toContainEqual({ title: 'Consignee', value: 'Global Imports Ltd' });
      expect(keyFacts).toContainEqual({ title: 'Route', value: 'Miami \u2192 San Juan' });
      expect(keyFacts).toContainEqual({ title: 'Amount', value: 'USD 15000.00' });
    });

    it('uses seller_name as fallback for shipper', () => {
      const extraction = {
        id: 'ext-456',
        documentType: 'commercial_invoice',
        confidence: 0.90,
        fields: {
          seller_name: { value: 'Seller Co', confidence: 0.85 },
        },
      };
      const result = createDocumentExtractionCard(extraction);
      const keyFacts = result.content.body[3].facts;

      expect(keyFacts).toContainEqual({ title: 'Shipper', value: 'Seller Co' });
    });

    it('uses buyer_name as fallback for consignee', () => {
      const extraction = {
        id: 'ext-789',
        documentType: 'commercial_invoice',
        confidence: 0.90,
        fields: {
          buyer_name: { value: 'Buyer Inc', confidence: 0.87 },
        },
      };
      const result = createDocumentExtractionCard(extraction);
      const keyFacts = result.content.body[3].facts;

      expect(keyFacts).toContainEqual({ title: 'Consignee', value: 'Buyer Inc' });
    });

    it('displays amount without currency when currency not provided', () => {
      const extraction = {
        id: 'ext-101',
        documentType: 'commercial_invoice',
        confidence: 0.85,
        fields: {
          total_amount: { value: '5000.00', confidence: 0.90 },
        },
      };
      const result = createDocumentExtractionCard(extraction);
      const keyFacts = result.content.body[3].facts;
      const amountFact = keyFacts.find(f => f.title === 'Amount');

      expect(amountFact.value).toBe('USD 5000.00'); // defaults to USD
    });
  });

  describe('bill of lading rendering', () => {
    it('renders bill of lading with vessel name', () => {
      const extraction = {
        id: 'ext-bl-001',
        documentType: 'bill_of_lading',
        confidence: 0.88,
        filename: 'bl-tropical-001.pdf',
        fields: {
          booking_number: { value: 'BL-2024-555', confidence: 0.92 },
          shipper_name: { value: 'Export Corp', confidence: 0.89 },
          consignee_name: { value: 'Import Ltd', confidence: 0.91 },
          port_of_loading: { value: 'Port Everglades', confidence: 0.95 },
          port_of_discharge: { value: 'Kingston', confidence: 0.93 },
          vessel_name: { value: 'MV Tropical Star', confidence: 0.99 },
        },
      };
      const result = createDocumentExtractionCard(extraction);

      // Check document type label
      const headerLabel = result.content.body[0].columns[1].items[0].text;
      expect(headerLabel).toBe('Bill of Lading');

      // Check ship icon
      const icon = result.content.body[0].columns[0].items[0].text;
      expect(icon).toBe('\uD83D\uDEA2'); // Ship emoji

      // Check vessel is included in key facts
      const keyFacts = result.content.body[3].facts;
      expect(keyFacts).toContainEqual({ title: 'Vessel', value: 'MV Tropical Star' });
    });

    it('does not include vessel fact when vessel_name not present', () => {
      const extraction = {
        id: 'ext-bl-002',
        documentType: 'bill_of_lading',
        confidence: 0.85,
        fields: {
          booking_number: { value: 'BL-2024-556', confidence: 0.90 },
        },
      };
      const result = createDocumentExtractionCard(extraction);
      const keyFacts = result.content.body[3].facts;
      const vesselFact = keyFacts.find(f => f.title === 'Vessel');

      expect(vesselFact).toBeUndefined();
    });
  });

  describe('packing list rendering', () => {
    it('renders packing list with package icon', () => {
      const extraction = {
        id: 'ext-pl-001',
        documentType: 'packing_list',
        confidence: 0.91,
        filename: 'packing-list.pdf',
        fields: {
          booking_number: { value: 'PL-2024-100', confidence: 0.94 },
          shipper_name: { value: 'Warehouse Co', confidence: 0.88 },
        },
      };
      const result = createDocumentExtractionCard(extraction);

      // Check document type label
      const headerLabel = result.content.body[0].columns[1].items[0].text;
      expect(headerLabel).toBe('Packing List');

      // Check package icon
      const icon = result.content.body[0].columns[0].items[0].text;
      expect(icon).toBe('\uD83D\uDCE6'); // Package emoji
    });
  });

  describe('unknown document type handling', () => {
    it('uses unknown icon and label for unrecognized document types', () => {
      const extraction = {
        id: 'ext-unk-001',
        documentType: 'some_unknown_type',
        confidence: 0.50,
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);

      const icon = result.content.body[0].columns[0].items[0].text;
      const headerLabel = result.content.body[0].columns[1].items[0].text;

      expect(icon).toBe('\uD83D\uDCCE'); // Paperclip emoji
      expect(headerLabel).toBe('Unknown Document');
    });
  });

  describe('confidence display', () => {
    it('shows high confidence correctly', () => {
      const extraction = {
        id: 'ext-conf-1',
        documentType: 'commercial_invoice',
        confidence: 0.92,
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);
      const confidenceText = result.content.body[0].columns[1].items[1].text;
      const confidenceColor = result.content.body[0].columns[1].items[1].color;

      expect(confidenceText).toBe('92% confident');
      expect(confidenceColor).toBe('good');
    });

    it('shows medium confidence with verify message', () => {
      const extraction = {
        id: 'ext-conf-2',
        documentType: 'commercial_invoice',
        confidence: 0.72,
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);
      const confidenceText = result.content.body[0].columns[1].items[1].text;
      const confidenceColor = result.content.body[0].columns[1].items[1].color;

      expect(confidenceText).toBe('72% - verify');
      expect(confidenceColor).toBe('warning');
    });

    it('shows low confidence with needs review message', () => {
      const extraction = {
        id: 'ext-conf-3',
        documentType: 'commercial_invoice',
        confidence: 0.45,
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);
      const confidenceText = result.content.body[0].columns[1].items[1].text;
      const confidenceColor = result.content.body[0].columns[1].items[1].color;

      expect(confidenceText).toBe('45% - needs review');
      expect(confidenceColor).toBe('attention');
    });
  });

  describe('missing fields handling', () => {
    it('displays em-dash for missing booking number', () => {
      const extraction = {
        id: 'ext-miss-1',
        documentType: 'commercial_invoice',
        confidence: 0.80,
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);
      const keyFacts = result.content.body[3].facts;

      expect(keyFacts).toContainEqual({ title: 'Booking', value: '\u2014' });
    });

    it('displays question marks for missing route', () => {
      const extraction = {
        id: 'ext-miss-2',
        documentType: 'bill_of_lading',
        confidence: 0.75,
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);
      const keyFacts = result.content.body[3].facts;

      expect(keyFacts).toContainEqual({ title: 'Route', value: '? \u2192 ?' });
    });

    it('handles undefined fields gracefully', () => {
      const extraction = {
        id: 'ext-miss-3',
        documentType: 'packing_list',
        confidence: 0.80,
      };
      const result = createDocumentExtractionCard(extraction);

      expect(result.content.type).toBe('AdaptiveCard');
      expect(result.content.body[3].facts).toHaveLength(4);
    });
  });

  describe('expandable all fields section', () => {
    it('includes all extracted fields in expandable section', () => {
      const extraction = {
        id: 'ext-expand-1',
        documentType: 'commercial_invoice',
        confidence: 0.90,
        fields: {
          booking_number: { value: 'BK-001', confidence: 0.95 },
          invoice_number: { value: 'INV-12345', confidence: 0.92 },
          invoice_date: { value: '2024-01-15', confidence: 0.88 },
          hs_code: { value: '8471.30', confidence: 0.75 },
        },
      };
      const result = createDocumentExtractionCard(extraction);

      // Find the ActionSet with ShowCard
      const actionSet = result.content.body[4];
      expect(actionSet.type).toBe('ActionSet');

      const showCardAction = actionSet.actions[0];
      expect(showCardAction.type).toBe('Action.ShowCard');
      expect(showCardAction.title).toBe('Show all extracted fields');

      const allFieldsFacts = showCardAction.card.body[1].facts;
      expect(allFieldsFacts.length).toBe(4);
      expect(allFieldsFacts).toContainEqual({ title: 'Booking Number', value: 'BK-001 (95%)' });
      expect(allFieldsFacts).toContainEqual({ title: 'Invoice Number', value: 'INV-12345 (92%)' });
    });

    it('shows "No fields" message when no fields extracted', () => {
      const extraction = {
        id: 'ext-expand-2',
        documentType: 'commercial_invoice',
        confidence: 0.50,
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);
      const actionSet = result.content.body[4];
      const showCardAction = actionSet.actions[0];
      const allFieldsFacts = showCardAction.card.body[1].facts;

      expect(allFieldsFacts).toEqual([{ title: 'No fields', value: 'No additional fields extracted' }]);
    });
  });

  describe('action buttons', () => {
    it('includes all three action buttons', () => {
      const extraction = {
        id: 'ext-act-1',
        documentType: 'commercial_invoice',
        confidence: 0.90,
        fields: {
          booking_number: { value: 'BK-ACT-001', confidence: 0.95 },
        },
      };
      const result = createDocumentExtractionCard(extraction);

      expect(result.content.actions).toHaveLength(3);
    });

    it('has correct approve action data', () => {
      const extraction = {
        id: 'ext-act-2',
        documentType: 'bill_of_lading',
        confidence: 0.88,
        fields: {
          booking_number: { value: 'BK-BL-001', confidence: 0.92 },
        },
      };
      const result = createDocumentExtractionCard(extraction);
      const approveAction = result.content.actions[0];

      expect(approveAction.title).toBe('Approve & Submit');
      expect(approveAction.style).toBe('positive');
      expect(approveAction.data).toEqual({
        action: 'approve',
        extractionId: 'ext-act-2',
        documentType: 'bill_of_lading',
        bookingNumber: 'BK-BL-001',
      });
    });

    it('has correct edit action data', () => {
      const extraction = {
        id: 'ext-act-3',
        documentType: 'packing_list',
        confidence: 0.85,
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);
      const editAction = result.content.actions[1];

      expect(editAction.title).toBe('Edit Fields');
      expect(editAction.data).toEqual({
        action: 'edit',
        extractionId: 'ext-act-3',
      });
    });

    it('has correct reject action data', () => {
      const extraction = {
        id: 'ext-act-4',
        documentType: 'commercial_invoice',
        confidence: 0.70,
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);
      const rejectAction = result.content.actions[2];

      expect(rejectAction.title).toBe('Reject');
      expect(rejectAction.style).toBe('destructive');
      expect(rejectAction.data).toEqual({
        action: 'reject',
        extractionId: 'ext-act-4',
      });
    });

    it('sets bookingNumber to null when not available', () => {
      const extraction = {
        id: 'ext-act-5',
        documentType: 'commercial_invoice',
        confidence: 0.80,
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);
      const approveAction = result.content.actions[0];

      expect(approveAction.data.bookingNumber).toBeNull();
    });
  });

  describe('filename display', () => {
    it('displays provided filename', () => {
      const extraction = {
        id: 'ext-fn-1',
        documentType: 'commercial_invoice',
        confidence: 0.90,
        filename: 'my-document.pdf',
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);
      const filenameText = result.content.body[1].text;

      expect(filenameText).toBe('my-document.pdf');
    });

    it('shows default text when filename not provided', () => {
      const extraction = {
        id: 'ext-fn-2',
        documentType: 'commercial_invoice',
        confidence: 0.85,
        fields: {},
      };
      const result = createDocumentExtractionCard(extraction);
      const filenameText = result.content.body[1].text;

      expect(filenameText).toBe('Uploaded document');
    });
  });
});

describe('createExtractionErrorCard', () => {
  it('displays extraction failed header', () => {
    const result = createExtractionErrorCard('doc.pdf', 'Parse error');

    expect(result.content.body[0].text).toBe('Extraction Failed');
    expect(result.content.body[0].color).toBe('attention');
    expect(result.content.body[0].weight).toBe('bolder');
  });

  it('displays filename', () => {
    const result = createExtractionErrorCard('invoice-scan.pdf', 'Unknown format');
    const filenameText = result.content.body[1].text;

    expect(filenameText).toBe('invoice-scan.pdf');
  });

  it('displays error message', () => {
    const result = createExtractionErrorCard('doc.pdf', 'File corrupted');
    const errorText = result.content.body[2].text;

    expect(errorText).toBe('File corrupted');
  });

  it('shows default error message when error not provided', () => {
    const result = createExtractionErrorCard('doc.pdf');
    const errorText = result.content.body[2].text;

    expect(errorText).toBe('Could not extract document data. Please try again or upload manually.');
  });

  it('shows default filename when not provided', () => {
    const result = createExtractionErrorCard(null, 'Some error');
    const filenameText = result.content.body[1].text;

    expect(filenameText).toBe('Document');
  });

  it('includes retry action button', () => {
    const result = createExtractionErrorCard('test.pdf', 'Error');
    const retryAction = result.content.actions[0];

    expect(retryAction.title).toBe('Retry');
    expect(retryAction.data).toEqual({
      action: 'retry',
      filename: 'test.pdf',
    });
  });

  it('includes manual upload action button', () => {
    const result = createExtractionErrorCard('test.pdf', 'Error');
    const manualAction = result.content.actions[1];

    expect(manualAction.title).toBe('Upload Manually');
    expect(manualAction.data).toEqual({
      action: 'manual_upload',
    });
  });

  it('returns valid adaptive card format', () => {
    const result = createExtractionErrorCard('doc.pdf', 'Error');

    expect(result.contentType).toBe('application/vnd.microsoft.card.adaptive');
    expect(result.content.type).toBe('AdaptiveCard');
    expect(result.content.$schema).toBe('http://adaptivecards.io/schemas/adaptive-card.json');
    expect(result.content.version).toBe('1.4');
  });
});
