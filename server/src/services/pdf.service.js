/**
 * pdf.service.js — Puppeteer PDF generation + Supabase Storage upload
 *
 * Flow:
 *  1. buildOrderPDF(order) → HTML string
 *  2. renderPDF(html) → Buffer (via Puppeteer)
 *  3. uploadPDFToSupabaseStorage(buffer, orderId) → private signed URL
 *  4. Store URL in orders.pdf_url column
 *
 * Performance:
 *  - Browser instance is reused across requests (singleton with reconnect)
 *  - Lazy-launch: browser only starts on first PDF request
 *  - Timeout: 30s per render to prevent hang
 */

import puppeteer from 'puppeteer';
import { buildOrderPDF } from './pdf/orderTemplate.js';
import { supabaseAdmin } from '../config/db.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

const PDF_BUCKET = 'order-pdfs';

// ─── Browser singleton ────────────────────────────────────────────────────────
let browserInstance = null;

async function getBrowser() {
  if (browserInstance) {
    try {
      // Test if browser is still alive
      await browserInstance.version();
      return browserInstance;
    } catch {
      logger.warn('Puppeteer browser crashed. Relaunching...');
      browserInstance = null;
    }
  }

  browserInstance = await puppeteer.launch({
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',    // Critical for Docker/Linux
      '--disable-gpu',
      '--no-first-run',
      '--no-zygote',
      '--single-process',           // Required for some deployment envs
    ],
    timeout: 30000,
  });

  // Auto-cleanup on crash
  browserInstance.on('disconnected', () => {
    logger.warn('Puppeteer browser disconnected.');
    browserInstance = null;
  });

  logger.info('Puppeteer browser launched.');
  return browserInstance;
}

// ─── renderPDF ────────────────────────────────────────────────────────────────

/**
 * Render an HTML string to a PDF Buffer using Puppeteer.
 *
 * @param {string} html
 * @returns {Promise<Buffer>}
 */
async function renderPDF(html) {
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    // Set viewport to A4-like width
    await page.setViewport({ width: 1000, height: 1414 });

    await page.setContent(html, {
      waitUntil: 'networkidle0',  // Wait for Google Fonts to load
      timeout: 20000,
    });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,      // Needed for coloured backgrounds and gradients
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
      displayHeaderFooter: false,
    });

    logger.info('PDF rendered successfully.');
    return Buffer.from(pdfBuffer);

  } finally {
    await page.close(); // Always close the page (not the browser)
  }
}

// ─── Supabase Storage ────────────────────────────────────────────────────────

/**
 * Upload a PDF buffer to the private Supabase Storage bucket.
 *
 * @param {Buffer} pdfBuffer
 * @param {string} orderId
 * @param {string} orderNumber
 * @returns {Promise<{ pdfUrl: string, publicId: string }>}
 */
async function uploadPDFToSupabaseStorage(pdfBuffer, orderId, orderNumber) {
  const path = `orders/${orderNumber}-${orderId}.pdf`;
  const { error: uploadError } = await supabaseAdmin.storage.from(PDF_BUCKET).upload(path, pdfBuffer, {
    contentType: 'application/pdf',
    cacheControl: '3600',
    upsert: true,
  });
  if (uploadError) throw uploadError;

  const pdfUrl = await generateSignedDownloadUrl(path);
  logger.info(`Order PDF stored in Supabase Storage for order ${orderNumber}.`);
  return { pdfUrl, publicId: path };
}

// ─── generateSignedUrl ────────────────────────────────────────────────────────

/**
 * Generate a short-lived signed URL for a private Supabase Storage PDF.
 * Required for private resource_type.
 *
 * @param {string} publicId - e.g., "salesorder/orders/order_ORD-001_uuid"
 * @returns {string} Signed download URL (valid for 24 hours)
 */
export async function generateSignedDownloadUrl(path) {
  const { data, error } = await supabaseAdmin.storage.from(PDF_BUCKET).createSignedUrl(path, 86400, { download: true });
  if (error) throw error;
  return data.signedUrl;
}

// ─── generateOrderPDF ────────────────────────────────────────────────────────

/**
 * Main entry point — generate order PDF, upload, and return URL.
 *
 * @param {object} order - Full order object with client, salesperson, items
 * @returns {Promise<{ pdfUrl: string, publicId: string }>}
 */
export async function generateOrderPDF(order) {
  // In development, skip real PDF generation if flag is set
  if (env.NODE_ENV !== 'production' && env.SKIP_PDF_IN_DEV === 'true') {
    logger.warn('[DEV] SKIP_PDF_IN_DEV=true — skipping Puppeteer render.');
    return { pdfUrl: `http://localhost:5000/api/orders/${order.id}/pdf-preview`, publicId: null };
  }

  logger.info(`Generating PDF for order ${order.order_number}...`);

  const html = buildOrderPDF(order);
  const pdfBuffer = await renderPDF(html);
  return uploadPDFToSupabaseStorage(pdfBuffer, order.id, order.order_number);
}

// ─── Graceful shutdown ────────────────────────────────────────────────────────

export async function closeBrowser() {
  if (browserInstance) {
    await browserInstance.close();
    browserInstance = null;
    logger.info('Puppeteer browser closed.');
  }
}
