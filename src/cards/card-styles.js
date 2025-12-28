'use strict';

/**
 * Tropical Shipping - Adaptive Card Style Constants
 *
 * Brand colors and consistent styling for Teams Adaptive Cards.
 * Matches the Tropical UI design system used in magellan.
 */

// Tropical brand colors (from design system)
const COLORS = {
  // Primary palette
  tropicalLime: '#4ADE80',      // Primary accent
  oceanCurrent: '#0EA5E9',      // Secondary blue
  caribbeanBright: '#06B6D4',   // Teal accent

  // Status colors
  success: 'good',              // Teams built-in green
  warning: 'warning',           // Teams built-in yellow
  error: 'attention',           // Teams built-in red

  // Neutral
  dark: '#0F172A',              // Ocean abyss
  light: '#F8FAFC',             // Light text
  muted: '#94A3B8',             // Muted text
};

// Document type icons (emoji fallback for Teams)
const DOC_TYPE_ICONS = {
  commercial_invoice: '📄',
  bill_of_lading: '🚢',
  packing_list: '📦',
  customs_declaration: '📋',
  certificate_of_origin: '🏛️',
  unknown: '📎',
};

// Document type labels (human-readable)
const DOC_TYPE_LABELS = {
  commercial_invoice: 'Commercial Invoice',
  bill_of_lading: 'Bill of Lading',
  packing_list: 'Packing List',
  customs_declaration: 'Customs Declaration',
  certificate_of_origin: 'Certificate of Origin',
  cargo_manifest: 'Cargo Manifest',
  booking_confirmation: 'Booking Confirmation',
  delivery_order: 'Delivery Order',
  other: 'Document',
  unknown: 'Unknown Document',
};

// Field labels (convert snake_case to Title Case)
function formatFieldLabel(fieldName) {
  return fieldName
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

// Confidence color based on threshold
function getConfidenceColor(confidence) {
  if (confidence >= 0.85) return COLORS.success;
  if (confidence >= 0.65) return COLORS.warning;
  return COLORS.error;
}

// Confidence text
function formatConfidence(confidence) {
  const pct = Math.round(confidence * 100);
  if (pct >= 85) return `${pct}% confident`;
  if (pct >= 65) return `${pct}% - verify`;
  return `${pct}% - needs review`;
}

// Route formatting
function formatRoute(pol, pod) {
  const from = pol || '?';
  const to = pod || '?';
  return `${from} → ${to}`;
}

module.exports = {
  COLORS,
  DOC_TYPE_ICONS,
  DOC_TYPE_LABELS,
  formatFieldLabel,
  getConfidenceColor,
  formatConfidence,
  formatRoute,
};
