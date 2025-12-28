'use strict';

/**
 * Azure SQL Database Client
 *
 * Manages document extraction storage for Teams bot workflow.
 * Tables:
 *   - document_extractions (base table for all documents)
 *   - commercial_invoices (approved invoices with cargo intelligence)
 *   - bills_of_lading (approved B/Ls with routing data)
 *   - packing_lists (approved packing lists with item details)
 *
 * Schema: https://github.com/tropical/magellan/docs/plans/2025-12-26-teams-document-upload-design.md
 */

const sql = require('mssql');

class DatabaseClient {
  constructor() {
    this.pool = null;
    this.config = {
      server: process.env.AZURE_SQL_SERVER,
      database: process.env.AZURE_SQL_DATABASE || 'tropical_db',
      user: process.env.AZURE_SQL_USER,
      password: process.env.AZURE_SQL_PASSWORD,
      port: parseInt(process.env.AZURE_SQL_PORT || '1433', 10),
      options: {
        encrypt: true, // Required for Azure SQL
        trustServerCertificate: process.env.NODE_ENV === 'development',
        enableArithAbort: true
      },
      pool: {
        max: 10,
        min: 0,
        idleTimeoutMillis: 30000
      }
    };
  }

  /**
   * Connect to Azure SQL database
   */
  async connect() {
    if (this.pool) {
      return this.pool;
    }

    if (!this.config.server || !this.config.user || !this.config.password) {
      throw new Error('Missing Azure SQL configuration. Set AZURE_SQL_SERVER, AZURE_SQL_USER, AZURE_SQL_PASSWORD');
    }

    try {
      console.log(`[DatabaseClient] Connecting to ${this.config.server}/${this.config.database}...`);
      this.pool = await sql.connect(this.config);
      console.log('[DatabaseClient] Connected successfully');
      return this.pool;
    } catch (error) {
      console.error('[DatabaseClient] Connection failed:', error.message);
      throw error;
    }
  }

  /**
   * Close database connection
   */
  async close() {
    if (this.pool) {
      await this.pool.close();
      this.pool = null;
      console.log('[DatabaseClient] Connection closed');
    }
  }

  /**
   * Execute a SQL query with parameters
   *
   * @param {string} query - SQL query
   * @param {Object} params - Query parameters
   * @returns {Object} Query result
   */
  async query(query, params = {}) {
    const pool = await this.connect();
    const request = pool.request();

    // Add parameters
    for (const [key, value] of Object.entries(params)) {
      request.input(key, value);
    }

    return await request.query(query);
  }

  // ==========================================================================
  // DOCUMENT EXTRACTIONS
  // ==========================================================================

  /**
   * Save a new extraction to the database
   *
   * @param {Object} extraction - Extraction data
   * @returns {Object} Saved extraction with ID
   */
  async saveExtraction(extraction) {
    const {
      extractionId,
      filename,
      fileSizeBytes,
      mimeType,
      documentType,
      confidence,
      extractedFields,
      status = 'pending',
      teamsMessageId,
      teamsConversationId,
      teamsUserId,
      teamsUserName,
      bookingNumber
    } = extraction;

    const query = `
      INSERT INTO document_extractions (
        id, filename, file_size_bytes, mime_type, document_type, confidence,
        extracted_fields, status, teams_message_id, teams_conversation_id,
        teams_user_id, teams_user_name, booking_number, created_at, updated_at
      )
      OUTPUT INSERTED.id
      VALUES (
        @extractionId, @filename, @fileSizeBytes, @mimeType, @documentType, @confidence,
        @extractedFields, @status, @teamsMessageId, @teamsConversationId,
        @teamsUserId, @teamsUserName, @bookingNumber, GETUTCDATE(), GETUTCDATE()
      )
    `;

    try {
      const result = await this.query(query, {
        extractionId: extractionId || sql.TYPES.UniqueIdentifier,
        filename,
        fileSizeBytes: fileSizeBytes || null,
        mimeType,
        documentType,
        confidence: confidence || null,
        extractedFields: typeof extractedFields === 'string' ? extractedFields : JSON.stringify(extractedFields),
        status,
        teamsMessageId: teamsMessageId || null,
        teamsConversationId: teamsConversationId || null,
        teamsUserId: teamsUserId || null,
        teamsUserName: teamsUserName || null,
        bookingNumber: bookingNumber || this._extractBookingNumber(extractedFields)
      });

      console.log(`[DatabaseClient] Extraction saved: ${result.recordset[0]?.id}`);
      return { id: result.recordset[0]?.id, ...extraction };
    } catch (error) {
      console.error('[DatabaseClient] Save extraction failed:', error.message);
      throw error;
    }
  }

  /**
   * Update extraction status
   *
   * @param {string} extractionId - Extraction ID
   * @param {string} status - New status
   * @param {Object} metadata - Additional fields to update
   * @returns {boolean} Success
   */
  async updateExtractionStatus(extractionId, status, metadata = {}) {
    const {
      tropicalDocumentId,
      tropicalResponse,
      submittedAt,
      reason
    } = metadata;

    const query = `
      UPDATE document_extractions
      SET status = @status,
          tropical_document_id = COALESCE(@tropicalDocumentId, tropical_document_id),
          tropical_response = COALESCE(@tropicalResponse, tropical_response),
          submitted_at = COALESCE(@submittedAt, submitted_at),
          updated_at = GETUTCDATE()
      WHERE id = @extractionId
    `;

    try {
      await this.query(query, {
        extractionId,
        status,
        tropicalDocumentId: tropicalDocumentId || null,
        tropicalResponse: tropicalResponse ? JSON.stringify(tropicalResponse) : null,
        submittedAt: submittedAt ? new Date(submittedAt) : null
      });

      console.log(`[DatabaseClient] Extraction ${extractionId} updated to status: ${status}`);
      return true;
    } catch (error) {
      console.error('[DatabaseClient] Update status failed:', error.message);
      throw error;
    }
  }

  /**
   * Get extraction by ID
   *
   * @param {string} extractionId - Extraction ID
   * @returns {Object|null} Extraction or null
   */
  async getExtraction(extractionId) {
    const query = `
      SELECT * FROM document_extractions WHERE id = @extractionId
    `;

    try {
      const result = await this.query(query, { extractionId });
      const row = result.recordset[0];

      if (!row) return null;

      return {
        ...row,
        extractedFields: row.extracted_fields ? JSON.parse(row.extracted_fields) : {}
      };
    } catch (error) {
      console.error('[DatabaseClient] Get extraction failed:', error.message);
      return null;
    }
  }

  /**
   * Get extractions by conversation ID
   *
   * @param {string} conversationId - Teams conversation ID
   * @param {number} limit - Max results
   * @returns {Array} Extractions
   */
  async getExtractionsByConversation(conversationId, limit = 50) {
    const query = `
      SELECT TOP (@limit) * FROM document_extractions
      WHERE teams_conversation_id = @conversationId
      ORDER BY created_at DESC
    `;

    try {
      const result = await this.query(query, { conversationId, limit });
      return result.recordset.map(row => ({
        ...row,
        extractedFields: row.extracted_fields ? JSON.parse(row.extracted_fields) : {}
      }));
    } catch (error) {
      console.error('[DatabaseClient] Get by conversation failed:', error.message);
      return [];
    }
  }

  // ==========================================================================
  // TYPE-SPECIFIC TABLES (Approved Documents)
  // ==========================================================================

  /**
   * Save approved document to type-specific table
   *
   * Routes to appropriate table based on document type.
   *
   * @param {string} extractionId - Extraction ID (foreign key)
   * @param {string} documentType - Document type
   * @param {Object} fields - Extracted fields
   * @returns {Object} Saved record
   */
  async saveApprovedDocument(extractionId, documentType, fields) {
    switch (documentType) {
      case 'commercial_invoice':
        return this._saveCommercialInvoice(extractionId, fields);
      case 'bill_of_lading':
        return this._saveBillOfLading(extractionId, fields);
      case 'packing_list':
        return this._savePackingList(extractionId, fields);
      default:
        console.warn(`[DatabaseClient] Unknown document type: ${documentType}`);
        return null;
    }
  }

  /**
   * Save commercial invoice
   * @private
   */
  async _saveCommercialInvoice(extractionId, fields) {
    const query = `
      INSERT INTO commercial_invoices (
        id, extraction_id, invoice_number, invoice_date, booking_number,
        seller_name, seller_country, buyer_name, buyer_country,
        commodity_description, hs_code, item_category, country_of_origin,
        currency, total_amount, incoterms, line_items, created_at
      )
      OUTPUT INSERTED.id
      VALUES (
        NEWID(), @extractionId, @invoiceNumber, @invoiceDate, @bookingNumber,
        @sellerName, @sellerCountry, @buyerName, @buyerCountry,
        @commodityDescription, @hsCode, @itemCategory, @countryOfOrigin,
        @currency, @totalAmount, @incoterms, @lineItems, GETUTCDATE()
      )
    `;

    const result = await this.query(query, {
      extractionId,
      invoiceNumber: this._getValue(fields, 'invoice_number'),
      invoiceDate: this._getDateValue(fields, 'invoice_date'),
      bookingNumber: this._getValue(fields, 'booking_number'),
      sellerName: this._getValue(fields, 'seller_name'),
      sellerCountry: this._getValue(fields, 'seller_country'),
      buyerName: this._getValue(fields, 'buyer_name'),
      buyerCountry: this._getValue(fields, 'buyer_country'),
      commodityDescription: this._getValue(fields, 'commodity_description'),
      hsCode: this._getValue(fields, 'hs_code'),
      itemCategory: this._getValue(fields, 'item_category'),
      countryOfOrigin: this._getValue(fields, 'country_of_origin'),
      currency: this._getValue(fields, 'currency') || 'USD',
      totalAmount: this._getNumericValue(fields, 'total_amount'),
      incoterms: this._getValue(fields, 'incoterms'),
      lineItems: fields.line_items ? JSON.stringify(fields.line_items) : null
    });

    console.log(`[DatabaseClient] Commercial invoice saved: ${result.recordset[0]?.id}`);
    return result.recordset[0];
  }

  /**
   * Save bill of lading
   * @private
   */
  async _saveBillOfLading(extractionId, fields) {
    const query = `
      INSERT INTO bills_of_lading (
        id, extraction_id, bl_number, booking_number, bl_type,
        shipper_name, shipper_address, shipper_country,
        consignee_name, consignee_address, consignee_country, notify_party,
        place_of_receipt, port_of_loading, port_of_discharge, place_of_delivery,
        origin_country, destination_country,
        vessel_name, voyage_number, carrier_name,
        cargo_description, commodity_type, hs_codes, is_hazmat, is_refrigerated,
        container_numbers, container_count, container_types,
        gross_weight_kg, net_weight_kg, volume_cbm, package_count, package_type,
        created_at
      )
      OUTPUT INSERTED.id
      VALUES (
        NEWID(), @extractionId, @blNumber, @bookingNumber, @blType,
        @shipperName, @shipperAddress, @shipperCountry,
        @consigneeName, @consigneeAddress, @consigneeCountry, @notifyParty,
        @placeOfReceipt, @portOfLoading, @portOfDischarge, @placeOfDelivery,
        @originCountry, @destinationCountry,
        @vesselName, @voyageNumber, @carrierName,
        @cargoDescription, @commodityType, @hsCodes, @isHazmat, @isRefrigerated,
        @containerNumbers, @containerCount, @containerTypes,
        @grossWeightKg, @netWeightKg, @volumeCbm, @packageCount, @packageType,
        GETUTCDATE()
      )
    `;

    const result = await this.query(query, {
      extractionId,
      blNumber: this._getValue(fields, 'bl_number'),
      bookingNumber: this._getValue(fields, 'booking_number'),
      blType: this._getValue(fields, 'bl_type'),
      shipperName: this._getValue(fields, 'shipper_name'),
      shipperAddress: this._getValue(fields, 'shipper_address'),
      shipperCountry: this._getValue(fields, 'shipper_country'),
      consigneeName: this._getValue(fields, 'consignee_name'),
      consigneeAddress: this._getValue(fields, 'consignee_address'),
      consigneeCountry: this._getValue(fields, 'consignee_country'),
      notifyParty: this._getValue(fields, 'notify_party'),
      placeOfReceipt: this._getValue(fields, 'place_of_receipt'),
      portOfLoading: this._getValue(fields, 'port_of_loading'),
      portOfDischarge: this._getValue(fields, 'port_of_discharge'),
      placeOfDelivery: this._getValue(fields, 'place_of_delivery'),
      originCountry: this._getValue(fields, 'origin_country'),
      destinationCountry: this._getValue(fields, 'destination_country'),
      vesselName: this._getValue(fields, 'vessel_name'),
      voyageNumber: this._getValue(fields, 'voyage_number'),
      carrierName: this._getValue(fields, 'carrier_name'),
      cargoDescription: this._getValue(fields, 'cargo_description'),
      commodityType: this._getValue(fields, 'commodity_type'),
      hsCodes: fields.hs_codes ? JSON.stringify(fields.hs_codes) : null,
      isHazmat: this._getBoolValue(fields, 'is_hazmat'),
      isRefrigerated: this._getBoolValue(fields, 'is_refrigerated'),
      containerNumbers: fields.container_numbers ? JSON.stringify(fields.container_numbers) : null,
      containerCount: this._getNumericValue(fields, 'container_count'),
      containerTypes: this._getValue(fields, 'container_types'),
      grossWeightKg: this._getNumericValue(fields, 'gross_weight_kg'),
      netWeightKg: this._getNumericValue(fields, 'net_weight_kg'),
      volumeCbm: this._getNumericValue(fields, 'volume_cbm'),
      packageCount: this._getNumericValue(fields, 'package_count'),
      packageType: this._getValue(fields, 'package_type')
    });

    console.log(`[DatabaseClient] Bill of lading saved: ${result.recordset[0]?.id}`);
    return result.recordset[0];
  }

  /**
   * Save packing list
   * @private
   */
  async _savePackingList(extractionId, fields) {
    const query = `
      INSERT INTO packing_lists (
        id, extraction_id, packing_list_number, booking_number,
        total_packages, total_gross_weight_kg, total_net_weight_kg, total_volume_cbm,
        items, container_numbers, created_at
      )
      OUTPUT INSERTED.id
      VALUES (
        NEWID(), @extractionId, @packingListNumber, @bookingNumber,
        @totalPackages, @totalGrossWeightKg, @totalNetWeightKg, @totalVolumeCbm,
        @items, @containerNumbers, GETUTCDATE()
      )
    `;

    const result = await this.query(query, {
      extractionId,
      packingListNumber: this._getValue(fields, 'packing_list_number'),
      bookingNumber: this._getValue(fields, 'booking_number'),
      totalPackages: this._getNumericValue(fields, 'total_packages'),
      totalGrossWeightKg: this._getNumericValue(fields, 'total_gross_weight_kg'),
      totalNetWeightKg: this._getNumericValue(fields, 'total_net_weight_kg'),
      totalVolumeCbm: this._getNumericValue(fields, 'total_volume_cbm'),
      items: fields.items ? JSON.stringify(fields.items) : null,
      containerNumbers: fields.container_numbers ? JSON.stringify(fields.container_numbers) : null
    });

    console.log(`[DatabaseClient] Packing list saved: ${result.recordset[0]?.id}`);
    return result.recordset[0];
  }

  // ==========================================================================
  // HELPER METHODS
  // ==========================================================================

  /**
   * Extract value from field object (handles {value, confidence} structure)
   * @private
   */
  _getValue(fields, key) {
    const field = fields[key];
    if (!field) return null;
    return typeof field === 'object' ? field.value : field;
  }

  /**
   * Extract numeric value
   * @private
   */
  _getNumericValue(fields, key) {
    const value = this._getValue(fields, key);
    if (value === null || value === undefined) return null;
    const num = parseFloat(String(value).replace(/[^0-9.-]/g, ''));
    return isNaN(num) ? null : num;
  }

  /**
   * Extract date value
   * @private
   */
  _getDateValue(fields, key) {
    const value = this._getValue(fields, key);
    if (!value) return null;
    const date = new Date(value);
    return isNaN(date.getTime()) ? null : date;
  }

  /**
   * Extract boolean value
   * @private
   */
  _getBoolValue(fields, key) {
    const value = this._getValue(fields, key);
    if (value === null || value === undefined) return false;
    if (typeof value === 'boolean') return value;
    return ['true', 'yes', '1'].includes(String(value).toLowerCase());
  }

  /**
   * Extract booking number from fields JSON
   * @private
   */
  _extractBookingNumber(extractedFields) {
    try {
      const fields = typeof extractedFields === 'string'
        ? JSON.parse(extractedFields)
        : extractedFields;
      return this._getValue(fields, 'booking_number');
    } catch {
      return null;
    }
  }
}

// Export class and singleton
const databaseClient = new DatabaseClient();

module.exports = {
  DatabaseClient,
  databaseClient,
  // Convenience methods
  saveExtraction: (extraction) => databaseClient.saveExtraction(extraction),
  updateExtractionStatus: (id, status, metadata) => databaseClient.updateExtractionStatus(id, status, metadata),
  getExtraction: (id) => databaseClient.getExtraction(id),
  saveApprovedDocument: (extractionId, type, fields) => databaseClient.saveApprovedDocument(extractionId, type, fields)
};
