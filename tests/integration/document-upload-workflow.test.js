'use strict';

/**
 * Integration Tests: Document Upload Workflow
 *
 * Tests the end-to-end document processing flow:
 * - Magellan API integration (mocked external, real integration logic)
 * - Azure SQL integration (mocked database, real query building)
 * - Full workflow orchestration
 *
 * These tests verify the integration contracts between services.
 *
 * NOTE: These tests use vi.doMock() with dynamic imports to mock CommonJS modules.
 * The mocks are applied within each test using the setupMocks() helper before
 * dynamically importing the modules under test.
 *
 * Test categories:
 * 1. Magellan API Integration - Tests LuigiApiClient communication with Magellan
 * 2. Azure SQL Integration - Tests DatabaseClient query construction and execution
 * 3. Workflow Integration - Tests full document processing flows
 * 4. Contract Verification - Tests integration contracts between services
 *
 * SKIP REASON: Vitest's vi.mock() doesn't properly mock CommonJS node-fetch in dynamic imports.
 * These tests require the msw (Mock Service Worker) library for proper HTTP mocking,
 * or running with actual services available.
 *
 * To run these tests:
 * 1. Start Magellan backend: cd /Users/ma/Projects/Tropical/magellan && npm run dev:backend
 * 2. Set RUN_INTEGRATION_TESTS=true
 * 3. npm test tests/integration/
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Skip integration tests unless explicitly enabled
const runIntegration = process.env.RUN_INTEGRATION_TESTS === 'true';
const describeIntegration = runIntegration ? describe : describe.skip;

// =============================================================================
// TEST DATA
// =============================================================================

const createMockPdfBuffer = () => Buffer.from('%PDF-1.4 mock pdf content');
const createMockImageBuffer = () => Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]); // JPEG magic bytes

const MOCK_EXTRACTION_RESULT = {
  extractionId: 'ext-123456',
  documentType: 'commercial_invoice',
  confidence: 0.95,
  fields: {
    invoice_number: { value: 'INV-2025-001', confidence: 0.98 },
    invoice_date: { value: '2025-12-26', confidence: 0.95 },
    booking_number: { value: 'BK-123456', confidence: 0.92 },
    seller_name: { value: 'Acme Corp', confidence: 0.90 },
    seller_country: { value: 'US', confidence: 0.88 },
    buyer_name: { value: 'Caribbean Imports Ltd', confidence: 0.91 },
    buyer_country: { value: 'JM', confidence: 0.89 },
    commodity_description: { value: 'Electronic Components', confidence: 0.87 },
    hs_code: { value: '8542.31', confidence: 0.85 },
    currency: { value: 'USD', confidence: 0.99 },
    total_amount: { value: '15000.00', confidence: 0.94 },
    incoterms: { value: 'FOB', confidence: 0.88 }
  }
};

const MOCK_BOL_EXTRACTION = {
  extractionId: 'ext-789012',
  documentType: 'bill_of_lading',
  confidence: 0.92,
  fields: {
    bl_number: { value: 'TSBL2025001', confidence: 0.97 },
    booking_number: { value: 'BK-123456', confidence: 0.94 },
    shipper_name: { value: 'Acme Corp', confidence: 0.91 },
    consignee_name: { value: 'Caribbean Imports Ltd', confidence: 0.89 },
    port_of_loading: { value: 'MIA', confidence: 0.93 },
    port_of_discharge: { value: 'KGN', confidence: 0.92 },
    vessel_name: { value: 'TROPIC SUN', confidence: 0.95 },
    voyage_number: { value: 'V2025-001', confidence: 0.88 },
    container_numbers: { value: ['TCLU1234567'], confidence: 0.90 },
    gross_weight_kg: { value: '5000', confidence: 0.86 }
  }
};

const MOCK_TEAMS_ATTACHMENT = {
  name: 'invoice-2025.pdf',
  contentType: 'application/pdf',
  contentUrl: 'https://teams.microsoft.com/attachments/invoice-2025.pdf'
};

const MOCK_TEAMS_CONTEXT = {
  conversationId: 'conv-123',
  userId: 'user-456',
  userName: 'John Doe',
  messageId: 'msg-789',
  bearerToken: 'mock-bearer-token'
};

// =============================================================================
// TEST SUITES
// =============================================================================

describeIntegration('Document Upload Workflow Integration Tests', () => {

  // Shared mocks
  let mockFetch;
  let mockRequest;
  let mockPool;

  beforeEach(() => {
    vi.resetModules();

    // Set required environment variables
    process.env.MAGELLAN_API_URL = 'http://localhost:3000';
    process.env.ENABLE_LUIGI_INTEGRATION = 'true';
    process.env.AZURE_SQL_SERVER = 'test-server.database.windows.net';
    process.env.AZURE_SQL_DATABASE = 'test_db';
    process.env.AZURE_SQL_USER = 'test_user';
    process.env.AZURE_SQL_PASSWORD = 'test_password';

    // Create fresh mocks for each test
    mockFetch = vi.fn();
    mockRequest = {
      input: vi.fn().mockReturnThis(),
      query: vi.fn()
    };
    mockPool = {
      request: vi.fn(() => mockRequest),
      close: vi.fn()
    };
  });

  afterEach(() => {
    vi.resetModules();
    delete process.env.MAGELLAN_API_URL;
    delete process.env.ENABLE_LUIGI_INTEGRATION;
    delete process.env.AZURE_SQL_SERVER;
    delete process.env.AZURE_SQL_DATABASE;
    delete process.env.AZURE_SQL_USER;
    delete process.env.AZURE_SQL_PASSWORD;
  });

  /**
   * Helper to setup mocks and get fresh module imports
   */
  async function setupMocks() {
    // Mock node-fetch
    vi.doMock('node-fetch', () => mockFetch);

    // Mock mssql
    vi.doMock('mssql', () => ({
      default: {
        connect: vi.fn(async () => mockPool),
        TYPES: { UniqueIdentifier: 'UniqueIdentifier' }
      },
      connect: vi.fn(async () => mockPool),
      TYPES: { UniqueIdentifier: 'UniqueIdentifier' }
    }));

    // Mock graph-client
    vi.doMock('../../src/services/graph-client', () => ({
      graphClient: vi.fn()
    }));
  }

  // ===========================================================================
  // 1. MAGELLAN API INTEGRATION
  // ===========================================================================

  describe('Magellan API Integration', () => {

    describe('analyzeDocumentWithMagellan', () => {

      it('sends document to Magellan /api/analyze-document endpoint with correct payload', async () => {
        await setupMocks();
        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => MOCK_EXTRACTION_RESULT
        });

        const { LuigiApiClient } = await import('../../src/services/luigi-api-client');
        const client = new LuigiApiClient();

        const buffer = createMockPdfBuffer();
        const result = await client.analyzeDocumentWithMagellan(buffer, 'test.pdf', 'application/pdf');

        // Verify fetch was called correctly
        expect(mockFetch).toHaveBeenCalledTimes(1);
        const [url, options] = mockFetch.mock.calls[0];

        expect(url).toBe('http://localhost:3000/api/analyze-document');
        expect(options.method).toBe('POST');
        expect(options.headers['Content-Type']).toBe('application/json');
        expect(options.headers['User-Agent']).toBe('TeamsBot/1.0.0');

        // Verify payload structure
        const payload = JSON.parse(options.body);
        expect(payload).toHaveProperty('file');
        expect(payload.file).toBe(buffer.toString('base64'));
        expect(payload.filename).toBe('test.pdf');
        expect(payload.mimeType).toBe('application/pdf');
        expect(payload.source).toBe('teams-bot');

        // Verify result
        expect(result.success).toBe(true);
        expect(result.extractionId).toBe('ext-123456');
        expect(result.documentType).toBe('commercial_invoice');
        expect(result.confidence).toBe(0.95);
      });

      it('handles timeout errors gracefully', async () => {
        await setupMocks();
        mockFetch.mockRejectedValueOnce(new Error('network timeout at: http://localhost:3000/api/analyze-document'));

        const { LuigiApiClient } = await import('../../src/services/luigi-api-client');
        const client = new LuigiApiClient();

        const buffer = createMockPdfBuffer();
        const result = await client.analyzeDocumentWithMagellan(buffer, 'test.pdf', 'application/pdf');

        expect(result.success).toBe(false);
        expect(result.error).toContain('timeout');
        expect(result.filename).toBe('test.pdf');
        expect(result.processingTime).toBeGreaterThanOrEqual(0);
      });

      it('handles 500 server errors', async () => {
        await setupMocks();
        mockFetch.mockResolvedValueOnce({
          ok: false,
          status: 500,
          statusText: 'Internal Server Error',
          text: async () => 'Claude Vision API rate limited'
        });

        const { LuigiApiClient } = await import('../../src/services/luigi-api-client');
        const client = new LuigiApiClient();

        const buffer = createMockPdfBuffer();
        const result = await client.analyzeDocumentWithMagellan(buffer, 'test.pdf', 'application/pdf');

        expect(result.success).toBe(false);
        expect(result.error).toContain('500');
      });

      it('handles 401 unauthorized errors', async () => {
        await setupMocks();
        mockFetch.mockResolvedValueOnce({
          ok: false,
          status: 401,
          statusText: 'Unauthorized',
          text: async () => 'Invalid API key'
        });

        const { LuigiApiClient } = await import('../../src/services/luigi-api-client');
        const client = new LuigiApiClient();

        const buffer = createMockPdfBuffer();
        const result = await client.analyzeDocumentWithMagellan(buffer, 'test.pdf', 'application/pdf');

        expect(result.success).toBe(false);
        expect(result.error).toContain('401');
      });

      it('handles malformed JSON response', async () => {
        await setupMocks();
        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => { throw new SyntaxError('Unexpected token'); }
        });

        const { LuigiApiClient } = await import('../../src/services/luigi-api-client');
        const client = new LuigiApiClient();

        const buffer = createMockPdfBuffer();
        const result = await client.analyzeDocumentWithMagellan(buffer, 'test.pdf', 'application/pdf');

        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      });

      it('measures processing time accurately', async () => {
        await setupMocks();
        mockFetch.mockImplementationOnce(async () => {
          await new Promise(resolve => setTimeout(resolve, 100));
          return {
            ok: true,
            json: async () => MOCK_EXTRACTION_RESULT
          };
        });

        const { LuigiApiClient } = await import('../../src/services/luigi-api-client');
        const client = new LuigiApiClient();

        const buffer = createMockPdfBuffer();
        const result = await client.analyzeDocumentWithMagellan(buffer, 'test.pdf', 'application/pdf');

        expect(result.processingTime).toBeGreaterThanOrEqual(100);
        expect(result.processingTime).toBeLessThan(500);
      });
    });

    describe('submitToTropical', () => {

      it('submits approved document to Tropical API', async () => {
        await setupMocks();
        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            tropicalDocumentId: 'TROP-DOC-001',
            status: 'submitted',
            message: 'Document received'
          })
        });

        const { LuigiApiClient } = await import('../../src/services/luigi-api-client');
        const client = new LuigiApiClient();

        const result = await client.submitToTropical('ext-123', 'commercial_invoice', {
          invoice_number: 'INV-001'
        });

        expect(result.success).toBe(true);
        expect(result.tropicalDocumentId).toBe('TROP-DOC-001');

        const [url, options] = mockFetch.mock.calls[0];
        expect(url).toBe('http://localhost:3000/api/submit-document');
        const payload = JSON.parse(options.body);
        expect(payload.extractionId).toBe('ext-123');
        expect(payload.documentType).toBe('commercial_invoice');
        expect(payload.action).toBe('submit');
      });

      it('handles Tropical API rejection', async () => {
        await setupMocks();
        mockFetch.mockResolvedValueOnce({
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          text: async () => 'Missing required field: booking_number'
        });

        const { LuigiApiClient } = await import('../../src/services/luigi-api-client');
        const client = new LuigiApiClient();

        const result = await client.submitToTropical('ext-123', 'commercial_invoice', {});

        expect(result.success).toBe(false);
        expect(result.error).toContain('400');
      });
    });

    describe('updateExtractionStatus', () => {

      it('updates extraction status with metadata', async () => {
        await setupMocks();
        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => ({ message: 'Status updated' })
        });

        const { LuigiApiClient } = await import('../../src/services/luigi-api-client');
        const client = new LuigiApiClient();

        const result = await client.updateExtractionStatus('ext-123', 'approved', {
          approvedBy: 'user-456',
          approvedByName: 'John Doe'
        });

        expect(result.success).toBe(true);
        expect(result.status).toBe('approved');

        const [url, options] = mockFetch.mock.calls[0];
        expect(url).toBe('http://localhost:3000/api/extraction-status');
        expect(options.method).toBe('PATCH');

        const payload = JSON.parse(options.body);
        expect(payload.extractionId).toBe('ext-123');
        expect(payload.status).toBe('approved');
        expect(payload.approvedBy).toBe('user-456');
        expect(payload.updatedAt).toBeDefined();
      });
    });
  });

  // ===========================================================================
  // 2. AZURE SQL INTEGRATION
  // ===========================================================================

  describe('Azure SQL Integration', () => {

    describe('saveExtraction', () => {

      it('inserts extraction into document_extractions table', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({
          recordset: [{ id: 'ext-123456' }]
        });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        const extraction = {
          extractionId: 'ext-123456',
          filename: 'invoice.pdf',
          fileSizeBytes: 1024000,
          mimeType: 'application/pdf',
          documentType: 'commercial_invoice',
          confidence: 0.95,
          extractedFields: MOCK_EXTRACTION_RESULT.fields,
          status: 'pending',
          teamsMessageId: 'msg-789',
          teamsConversationId: 'conv-123',
          teamsUserId: 'user-456',
          teamsUserName: 'John Doe',
          bookingNumber: 'BK-123456'
        };

        const result = await dbClient.saveExtraction(extraction);

        expect(mockRequest.query).toHaveBeenCalledTimes(1);
        const queryCall = mockRequest.query.mock.calls[0][0];

        expect(queryCall).toContain('INSERT INTO document_extractions');
        expect(queryCall).toContain('@extractionId');
        expect(queryCall).toContain('@filename');
        expect(queryCall).toContain('@documentType');
        expect(queryCall).toContain('OUTPUT INSERTED.id');

        expect(result.id).toBe('ext-123456');
        expect(result.filename).toBe('invoice.pdf');
      });

      it('stores extracted fields as JSON string', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({
          recordset: [{ id: 'ext-123' }]
        });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        const extraction = {
          extractionId: 'ext-123',
          filename: 'test.pdf',
          mimeType: 'application/pdf',
          documentType: 'commercial_invoice',
          confidence: 0.90,
          extractedFields: { invoice_number: { value: 'INV-001', confidence: 0.95 } }
        };

        await dbClient.saveExtraction(extraction);

        const inputCalls = mockRequest.input.mock.calls;
        const extractedFieldsInput = inputCalls.find(c => c[0] === 'extractedFields');
        expect(extractedFieldsInput).toBeDefined();
        expect(typeof extractedFieldsInput[1]).toBe('string');
        expect(JSON.parse(extractedFieldsInput[1])).toEqual(extraction.extractedFields);
      });

      it('extracts booking number from fields when not provided', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({
          recordset: [{ id: 'ext-123' }]
        });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        const extraction = {
          extractionId: 'ext-123',
          filename: 'test.pdf',
          mimeType: 'application/pdf',
          documentType: 'commercial_invoice',
          extractedFields: {
            booking_number: { value: 'BK-AUTO-EXTRACT', confidence: 0.88 }
          }
        };

        await dbClient.saveExtraction(extraction);

        const inputCalls = mockRequest.input.mock.calls;
        const bookingInput = inputCalls.find(c => c[0] === 'bookingNumber');
        expect(bookingInput).toBeDefined();
        expect(bookingInput[1]).toBe('BK-AUTO-EXTRACT');
      });
    });

    describe('updateExtractionStatus', () => {

      it('updates extraction status with tropical response', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({ rowsAffected: [1] });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        const result = await dbClient.updateExtractionStatus('ext-123', 'submitted', {
          tropicalDocumentId: 'TROP-001',
          tropicalResponse: { status: 'received', timestamp: '2025-12-26T10:00:00Z' },
          submittedAt: '2025-12-26T10:00:00Z'
        });

        expect(result).toBe(true);

        const queryCall = mockRequest.query.mock.calls[0][0];
        expect(queryCall).toContain('UPDATE document_extractions');
        expect(queryCall).toContain('status = @status');
        expect(queryCall).toContain('tropical_document_id');
      });

      it('handles status transitions: pending -> approved', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({ rowsAffected: [1] });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        await dbClient.updateExtractionStatus('ext-123', 'approved', {});

        const inputCalls = mockRequest.input.mock.calls;
        const statusInput = inputCalls.find(c => c[0] === 'status');
        expect(statusInput[1]).toBe('approved');
      });

      it('handles status transitions: pending -> rejected', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({ rowsAffected: [1] });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        await dbClient.updateExtractionStatus('ext-123', 'rejected', {
          reason: 'Document illegible'
        });

        const inputCalls = mockRequest.input.mock.calls;
        const statusInput = inputCalls.find(c => c[0] === 'status');
        expect(statusInput[1]).toBe('rejected');
      });
    });

    describe('getExtraction', () => {

      it('retrieves extraction by ID', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({
          recordset: [{
            id: 'ext-123',
            filename: 'test.pdf',
            document_type: 'commercial_invoice',
            extracted_fields: JSON.stringify({ invoice_number: 'INV-001' }),
            status: 'pending'
          }]
        });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        const result = await dbClient.getExtraction('ext-123');

        expect(result).toBeDefined();
        expect(result.id).toBe('ext-123');
        expect(result.extractedFields).toEqual({ invoice_number: 'INV-001' });
      });

      it('returns null for non-existent extraction', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({ recordset: [] });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        const result = await dbClient.getExtraction('non-existent');

        expect(result).toBeNull();
      });

      it('parses extracted_fields JSON correctly', async () => {
        await setupMocks();
        const complexFields = {
          invoice_number: { value: 'INV-001', confidence: 0.95 },
          line_items: [
            { description: 'Widget A', quantity: 10, price: 100 },
            { description: 'Widget B', quantity: 5, price: 200 }
          ]
        };

        mockRequest.query.mockResolvedValueOnce({
          recordset: [{
            id: 'ext-123',
            extracted_fields: JSON.stringify(complexFields)
          }]
        });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        const result = await dbClient.getExtraction('ext-123');

        expect(result.extractedFields).toEqual(complexFields);
        expect(result.extractedFields.line_items).toHaveLength(2);
      });
    });

    describe('saveApprovedDocument', () => {

      it('routes commercial_invoice to correct table', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({
          recordset: [{ id: 'ci-001' }]
        });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        const result = await dbClient.saveApprovedDocument('ext-123', 'commercial_invoice', {
          invoice_number: { value: 'INV-001', confidence: 0.95 },
          invoice_date: { value: '2025-12-26', confidence: 0.90 },
          total_amount: { value: '15000.00', confidence: 0.94 },
          currency: { value: 'USD', confidence: 0.99 }
        });

        const queryCall = mockRequest.query.mock.calls[0][0];
        expect(queryCall).toContain('INSERT INTO commercial_invoices');
        expect(queryCall).toContain('@invoiceNumber');
        expect(queryCall).toContain('@totalAmount');
        expect(result).toBeDefined();
      });

      it('routes bill_of_lading to correct table', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({
          recordset: [{ id: 'bol-001' }]
        });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        const result = await dbClient.saveApprovedDocument('ext-123', 'bill_of_lading', {
          bl_number: { value: 'TSBL001', confidence: 0.97 },
          vessel_name: { value: 'TROPIC SUN', confidence: 0.95 },
          container_numbers: ['TCLU1234567']
        });

        const queryCall = mockRequest.query.mock.calls[0][0];
        expect(queryCall).toContain('INSERT INTO bills_of_lading');
        expect(queryCall).toContain('@blNumber');
        expect(queryCall).toContain('@vesselName');
        expect(result).toBeDefined();
      });

      it('routes packing_list to correct table', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({
          recordset: [{ id: 'pl-001' }]
        });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        const result = await dbClient.saveApprovedDocument('ext-123', 'packing_list', {
          packing_list_number: { value: 'PL-001', confidence: 0.92 },
          total_packages: { value: '50', confidence: 0.88 },
          items: [{ description: 'Boxes of widgets', quantity: 50 }]
        });

        const queryCall = mockRequest.query.mock.calls[0][0];
        expect(queryCall).toContain('INSERT INTO packing_lists');
        expect(result).toBeDefined();
      });

      it('returns null for unknown document type', async () => {
        await setupMocks();

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        const result = await dbClient.saveApprovedDocument('ext-123', 'unknown_type', {});

        expect(result).toBeNull();
        expect(mockRequest.query).not.toHaveBeenCalled();
      });

      it('extracts value from field objects with confidence', async () => {
        await setupMocks();
        mockRequest.query.mockResolvedValueOnce({
          recordset: [{ id: 'ci-001' }]
        });

        const { DatabaseClient } = await import('../../src/services/database-client');
        const dbClient = new DatabaseClient();

        await dbClient.saveApprovedDocument('ext-123', 'commercial_invoice', {
          invoice_number: { value: 'INV-001', confidence: 0.95 },
          total_amount: { value: '15000.00', confidence: 0.94 }
        });

        const inputCalls = mockRequest.input.mock.calls;
        const invoiceInput = inputCalls.find(c => c[0] === 'invoiceNumber');
        const amountInput = inputCalls.find(c => c[0] === 'totalAmount');

        expect(invoiceInput[1]).toBe('INV-001');
        expect(amountInput[1]).toBe(15000);
      });
    });
  });

  // ===========================================================================
  // 3. WORKFLOW INTEGRATION (Full Flow)
  // ===========================================================================

  describe('Workflow Integration', () => {

    describe('Full Document Processing Flow', () => {

      it('completes full flow: attachment -> download -> analyze -> store -> result', async () => {
        await setupMocks();

        // 1. Mock Teams file download
        mockFetch.mockResolvedValueOnce({
          ok: true,
          buffer: async () => createMockPdfBuffer(),
          headers: {
            get: (name) => name === 'content-type' ? 'application/pdf' : null
          }
        });

        // 2. Mock Magellan analysis
        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => MOCK_EXTRACTION_RESULT
        });

        // 3. Mock database save
        mockRequest.query.mockResolvedValueOnce({
          recordset: [{ id: 'ext-123456' }]
        });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.processDocument(MOCK_TEAMS_ATTACHMENT, MOCK_TEAMS_CONTEXT);

        expect(result.success).toBe(true);
        expect(result.id).toBe('ext-123456');
        expect(result.documentType).toBe('commercial_invoice');
        expect(result.confidence).toBe(0.95);
        expect(result.fields).toBeDefined();
        expect(result.processingTime).toBeGreaterThan(0);

        expect(mockFetch).toHaveBeenCalledTimes(2); // Download + Analyze
      });

      it('validates unsupported file types before processing', async () => {
        await setupMocks();

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const unsupportedAttachment = {
          name: 'document.docx',
          contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          contentUrl: 'https://teams.microsoft.com/attachments/document.docx'
        };

        const result = await processor.processDocument(unsupportedAttachment, MOCK_TEAMS_CONTEXT);

        expect(result.success).toBe(false);
        expect(result.error).toContain('Unsupported file type');
        expect(mockFetch).not.toHaveBeenCalled();
      });

      it('validates file size before analysis', async () => {
        await setupMocks();

        const oversizedBuffer = Buffer.alloc(60 * 1024 * 1024);
        mockFetch.mockResolvedValueOnce({
          ok: true,
          buffer: async () => oversizedBuffer,
          headers: {
            get: () => 'application/pdf'
          }
        });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.processDocument(MOCK_TEAMS_ATTACHMENT, MOCK_TEAMS_CONTEXT);

        expect(result.success).toBe(false);
        expect(result.error).toContain('File too large');
        expect(mockFetch).toHaveBeenCalledTimes(1);
      });

      it('continues processing when database is unavailable', async () => {
        await setupMocks();

        mockFetch.mockResolvedValueOnce({
          ok: true,
          buffer: async () => createMockPdfBuffer(),
          headers: { get: () => 'application/pdf' }
        });

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => MOCK_EXTRACTION_RESULT
        });

        mockRequest.query.mockRejectedValueOnce(new Error('Database unavailable'));

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.processDocument(MOCK_TEAMS_ATTACHMENT, MOCK_TEAMS_CONTEXT);

        expect(result.success).toBe(true);
        expect(result.extractionId).toBe('ext-123456');
      });

      it('handles download failures gracefully', async () => {
        await setupMocks();

        mockFetch.mockResolvedValueOnce({
          ok: false,
          status: 403,
          statusText: 'Forbidden'
        });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.processDocument(MOCK_TEAMS_ATTACHMENT, MOCK_TEAMS_CONTEXT);

        expect(result.success).toBe(false);
        expect(result.error).toContain('Download failed');
      });
    });

    describe('Batch Processing', () => {

      it('processes multiple documents in parallel', async () => {
        await setupMocks();

        const attachments = [
          { name: 'invoice1.pdf', contentType: 'application/pdf', contentUrl: 'https://teams/a1.pdf' },
          { name: 'invoice2.pdf', contentType: 'application/pdf', contentUrl: 'https://teams/a2.pdf' },
          { name: 'bol.pdf', contentType: 'application/pdf', contentUrl: 'https://teams/a3.pdf' }
        ];

        for (let i = 0; i < 3; i++) {
          mockFetch.mockResolvedValueOnce({
            ok: true,
            buffer: async () => createMockPdfBuffer(),
            headers: { get: () => 'application/pdf' }
          });
        }

        for (let i = 0; i < 3; i++) {
          const extraction = i < 2 ? MOCK_EXTRACTION_RESULT : MOCK_BOL_EXTRACTION;
          mockFetch.mockResolvedValueOnce({
            ok: true,
            json: async () => ({ ...extraction, extractionId: `ext-${i}` })
          });
        }

        mockRequest.query.mockResolvedValue({ recordset: [{ id: 'ext-saved' }] });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.processBatch(attachments, MOCK_TEAMS_CONTEXT);

        expect(result.total).toBe(3);
        expect(result.processed).toBe(3);
        expect(result.successCount).toBe(3);
        expect(result.failCount).toBe(0);
        expect(result.results).toHaveLength(3);
        expect(result.batchId).toBeDefined();
      });

      it('filters out unsupported file types from batch', async () => {
        await setupMocks();

        const attachments = [
          { name: 'invoice.pdf', contentType: 'application/pdf', contentUrl: 'https://teams/a1.pdf' },
          { name: 'readme.txt', contentType: 'text/plain', contentUrl: 'https://teams/a2.txt' },
          { name: 'photo.jpg', contentType: 'image/jpeg', contentUrl: 'https://teams/a3.jpg' }
        ];

        mockFetch
          .mockResolvedValueOnce({ ok: true, buffer: async () => createMockPdfBuffer(), headers: { get: () => 'application/pdf' } })
          .mockResolvedValueOnce({ ok: true, json: async () => MOCK_EXTRACTION_RESULT })
          .mockResolvedValueOnce({ ok: true, buffer: async () => createMockImageBuffer(), headers: { get: () => 'image/jpeg' } })
          .mockResolvedValueOnce({ ok: true, json: async () => MOCK_EXTRACTION_RESULT });

        mockRequest.query.mockResolvedValue({ recordset: [{ id: 'ext-saved' }] });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.processBatch(attachments, MOCK_TEAMS_CONTEXT);

        expect(result.total).toBe(3);
        expect(result.processed).toBe(2);
        expect(result.unsupported).toContain('readme.txt');
      });

      it('reports partial failures in batch', async () => {
        await setupMocks();

        const attachments = [
          { name: 'good.pdf', contentType: 'application/pdf', contentUrl: 'https://teams/good.pdf' },
          { name: 'bad.pdf', contentType: 'application/pdf', contentUrl: 'https://teams/bad.pdf' }
        ];

        mockFetch
          .mockResolvedValueOnce({ ok: true, buffer: async () => createMockPdfBuffer(), headers: { get: () => 'application/pdf' } })
          .mockResolvedValueOnce({ ok: true, json: async () => MOCK_EXTRACTION_RESULT });

        mockFetch
          .mockResolvedValueOnce({ ok: false, status: 404, statusText: 'Not Found' });

        mockRequest.query.mockResolvedValue({ recordset: [{ id: 'ext-saved' }] });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.processBatch(attachments, MOCK_TEAMS_CONTEXT);

        expect(result.successCount).toBe(1);
        expect(result.failCount).toBe(1);
        expect(result.results[0].success).toBe(true);
        expect(result.results[1].success).toBe(false);
      });
    });

    describe('Approval/Rejection Workflow', () => {

      it('approves extraction and submits to Tropical', async () => {
        await setupMocks();

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            extractionId: 'ext-123',
            documentType: 'commercial_invoice',
            fields: MOCK_EXTRACTION_RESULT.fields
          })
        });

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            tropicalDocumentId: 'TROP-001',
            status: 'submitted',
            message: 'Document received'
          })
        });

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => ({ message: 'Status updated' })
        });

        mockRequest.query.mockResolvedValue({ rowsAffected: [1], recordset: [{ id: 'ci-001' }] });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.approveExtraction('ext-123', 'commercial_invoice', null, {
          userId: 'user-456',
          userName: 'John Doe'
        });

        expect(result.success).toBe(true);
        expect(result.tropicalDocumentId).toBe('TROP-001');
      });

      it('rejects extraction with reason', async () => {
        await setupMocks();

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => ({ message: 'Status updated' })
        });

        mockRequest.query.mockResolvedValue({ rowsAffected: [1] });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.rejectExtraction('ext-123', 'Document is illegible', {
          userId: 'user-456',
          userName: 'John Doe'
        });

        expect(result.success).toBe(true);
        expect(result.message).toContain('rejected');

        const fetchCall = mockFetch.mock.calls[0];
        const payload = JSON.parse(fetchCall[1].body);
        expect(payload.reason).toBe('Document is illegible');
      });

      it('handles approval failure when extraction not found', async () => {
        await setupMocks();

        mockFetch.mockResolvedValueOnce({
          ok: false,
          status: 404,
          statusText: 'Not Found',
          text: async () => 'Extraction not found'
        });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.approveExtraction('non-existent', 'commercial_invoice', null, {});

        expect(result.success).toBe(false);
        expect(result.error).toBeDefined();
      });

      it('handles Tropical API rejection during approval', async () => {
        await setupMocks();

        mockFetch.mockResolvedValueOnce({
          ok: true,
          json: async () => ({
            extractionId: 'ext-123',
            documentType: 'commercial_invoice',
            fields: MOCK_EXTRACTION_RESULT.fields
          })
        });

        mockFetch.mockResolvedValueOnce({
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          text: async () => 'Invalid booking number'
        });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.approveExtraction('ext-123', 'commercial_invoice', null, {});

        expect(result.success).toBe(false);
        expect(result.error).toContain('400');
      });
    });

    describe('Error Recovery', () => {

      it('retries failed document in batch after individual error', async () => {
        await setupMocks();

        mockFetch
          .mockResolvedValueOnce({ ok: false, status: 503, statusText: 'Service Unavailable' })
          .mockResolvedValueOnce({ ok: true, buffer: async () => createMockPdfBuffer(), headers: { get: () => 'application/pdf' } })
          .mockResolvedValueOnce({ ok: true, json: async () => MOCK_EXTRACTION_RESULT });

        mockRequest.query.mockResolvedValue({ recordset: [{ id: 'ext-saved' }] });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const firstResult = await processor.processDocument(MOCK_TEAMS_ATTACHMENT, MOCK_TEAMS_CONTEXT);
        expect(firstResult.success).toBe(false);

        const retryResult = await processor.processDocument(MOCK_TEAMS_ATTACHMENT, MOCK_TEAMS_CONTEXT);
        expect(retryResult.success).toBe(true);
      });

      it('isolates errors between documents in batch processing', async () => {
        await setupMocks();

        const attachments = [
          { name: 'a.pdf', contentType: 'application/pdf', contentUrl: 'https://teams/a.pdf' },
          { name: 'b.pdf', contentType: 'application/pdf', contentUrl: 'https://teams/b.pdf' },
          { name: 'c.pdf', contentType: 'application/pdf', contentUrl: 'https://teams/c.pdf' }
        ];

        mockFetch
          .mockResolvedValueOnce({ ok: true, buffer: async () => createMockPdfBuffer(), headers: { get: () => 'application/pdf' } })
          .mockResolvedValueOnce({ ok: true, json: async () => ({ ...MOCK_EXTRACTION_RESULT, extractionId: 'ext-a' }) });

        mockFetch
          .mockResolvedValueOnce({ ok: true, buffer: async () => createMockPdfBuffer(), headers: { get: () => 'application/pdf' } })
          .mockRejectedValueOnce(new Error('Analysis timeout'));

        mockFetch
          .mockResolvedValueOnce({ ok: true, buffer: async () => createMockPdfBuffer(), headers: { get: () => 'application/pdf' } })
          .mockResolvedValueOnce({ ok: true, json: async () => ({ ...MOCK_EXTRACTION_RESULT, extractionId: 'ext-c' }) });

        mockRequest.query.mockResolvedValue({ recordset: [{ id: 'saved' }] });

        const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
        const processor = new MaritimeDocumentProcessor();

        const result = await processor.processBatch(attachments, MOCK_TEAMS_CONTEXT);

        expect(result.results[0].success).toBe(true);
        expect(result.results[1].success).toBe(false);
        expect(result.results[2].success).toBe(true);
        expect(result.successCount).toBe(2);
        expect(result.failCount).toBe(1);
      });
    });
  });

  // ===========================================================================
  // 4. CONTRACT VERIFICATION
  // ===========================================================================

  describe('Integration Contract Verification', () => {

    it('LuigiApiClient and DatabaseClient use consistent extractionId format', async () => {
      await setupMocks();

      const extractionId = `ext-${Date.now()}`;

      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ...MOCK_EXTRACTION_RESULT, extractionId })
      });

      mockRequest.query.mockResolvedValueOnce({ recordset: [{ id: extractionId }] });

      const { LuigiApiClient } = await import('../../src/services/luigi-api-client');
      const { DatabaseClient } = await import('../../src/services/database-client');

      const luigiClient = new LuigiApiClient();
      const dbClient = new DatabaseClient();

      const analysisResult = await luigiClient.analyzeDocumentWithMagellan(
        createMockPdfBuffer(), 'test.pdf', 'application/pdf'
      );

      const saveResult = await dbClient.saveExtraction({
        extractionId: analysisResult.extractionId,
        filename: 'test.pdf',
        mimeType: 'application/pdf',
        documentType: analysisResult.documentType,
        extractedFields: analysisResult.fields
      });

      expect(analysisResult.extractionId).toBe(extractionId);
      expect(saveResult.id).toBe(extractionId);
    });

    it('MaritimeDocumentProcessor correctly maps Teams attachment to Magellan payload', async () => {
      await setupMocks();

      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          buffer: async () => createMockPdfBuffer(),
          headers: { get: () => 'application/pdf' }
        })
        .mockResolvedValueOnce({
          ok: true,
          json: async () => MOCK_EXTRACTION_RESULT
        });

      mockRequest.query.mockResolvedValue({ recordset: [{ id: 'ext-123' }] });

      const { MaritimeDocumentProcessor } = await import('../../src/services/maritime-document-processor');
      const processor = new MaritimeDocumentProcessor();

      await processor.processDocument(MOCK_TEAMS_ATTACHMENT, MOCK_TEAMS_CONTEXT);

      const magellanCall = mockFetch.mock.calls[1];
      const magellanPayload = JSON.parse(magellanCall[1].body);

      expect(magellanPayload.filename).toBe(MOCK_TEAMS_ATTACHMENT.name);
      expect(magellanPayload.mimeType).toBe('application/pdf');
      expect(magellanPayload.source).toBe('teams-bot');
      expect(magellanPayload.file).toBeDefined();
    });

    it('DatabaseClient correctly maps extraction fields to type-specific columns', async () => {
      await setupMocks();

      mockRequest.query.mockResolvedValueOnce({ recordset: [{ id: 'ci-001' }] });

      const { DatabaseClient } = await import('../../src/services/database-client');
      const dbClient = new DatabaseClient();

      await dbClient.saveApprovedDocument('ext-123', 'commercial_invoice', {
        invoice_number: { value: 'INV-001', confidence: 0.95 },
        invoice_date: { value: '2025-12-26', confidence: 0.90 },
        seller_name: { value: 'Acme Corp', confidence: 0.88 },
        buyer_name: { value: 'Caribbean Imports', confidence: 0.87 },
        total_amount: { value: '15000.00', confidence: 0.94 },
        currency: { value: 'USD', confidence: 0.99 }
      });

      const inputCalls = mockRequest.input.mock.calls;
      const fieldMap = Object.fromEntries(inputCalls);

      expect(fieldMap.invoiceNumber).toBe('INV-001');
      expect(fieldMap.sellerName).toBe('Acme Corp');
      expect(fieldMap.buyerName).toBe('Caribbean Imports');
      expect(fieldMap.totalAmount).toBe(15000);
      expect(fieldMap.currency).toBe('USD');
    });
  });
});
