/**
 * orders.routes.js — Order Management API
 *
 * POST  /api/orders                      — Create and place order
 * GET   /api/orders                      — List orders (RBAC filtered)
 * GET   /api/orders/:id                  — Order detail
 * PATCH /api/orders/:id/cancel           — Cancel order
 */

import express from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { authorize, can } from '../middleware/rbac.js';
import { supabaseAdmin } from '../config/db.js';
import {
  createOrder,
  cancelOrder,
  getOrderList,
  getOrderDetail,
  updateOrderFinalAmount,
} from '../controllers/orders.controller.js';
import { sendSuccess, send400, send404 } from '../utils/response.js';

const router = express.Router();
router.use(authenticate);

// ─── Validation Schemas ───────────────────────────────────────────────────────

const orderItemSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.coerce.number().int().min(0),
  unitPrice: z.coerce.number().positive(),       // Sent for reference; server re-prices
  gstPercent: z.coerce.number().min(0).max(28),
  schemeId: z.string().uuid().optional().nullable(),
  schemeName: z.string().optional().nullable(),
  freeQty: z.coerce.number().int().min(0).default(0),
  discountAmount: z.coerce.number().min(0).default(0),
}).refine((item) => item.quantity + item.freeQty > 0, {
  message: 'Add at least one paid or free unit.',
  path: ['quantity'],
});

const createOrderSchema = z.object({
  clientId: z.string().uuid('Valid client ID required'),
  items: z.array(orderItemSchema).min(1, 'At least one item is required'),
  deliveryAddress: z.object({
    line1: z.string().min(1),
    line2: z.string().optional(),
    city: z.string().min(1),
    state: z.string().min(1),
    pincode: z.string().min(4).max(10),
    landmark: z.string().optional(),
  }).optional(),
  deliveryDate: z.string().date().optional().nullable(),
  paymentTerms: z.enum(['cash', 'online', 'net_7', 'net_15', 'net_30', 'net_45', 'net_60', 'credit']).optional(),
  notes: z.string().max(500).optional(),
  finalAmount: z.coerce.number().finite().min(0).optional(),
  localDraftId: z.string().max(100).optional(),
  createdOffline: z.boolean().default(false),
});

const cancelSchema = z.object({
  reason: z.string().min(5, 'Please provide a cancellation reason').max(300),
});
const finalAmountSchema = z.object({ finalAmount: z.coerce.number().finite().min(0) });

const legacyOrderSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  order_number: z.union([z.string(), z.number()]).optional(),
}).passthrough();

const legacyImportSchema = z.object({
  orders: z.array(legacyOrderSchema).max(500),
});

// ═══════════════════════════════════════════════
// POST /api/orders — Create order
// ═══════════════════════════════════════════════
router.post('/', can('create_order'), async (req, res, next) => {
  try {
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return send400(res, { error: 'Validation failed', details: parsed.error.flatten().fieldErrors });
    }

    const order = await createOrder(parsed.data, req.user.id);

    return sendSuccess(res, {
      data: order,
      message: `Order ${order.order_number} placed.`,
      statusCode: 201,
    });
  } catch (err) {
    // Surface stock-specific errors clearly to mobile UI
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        success: false,
        error: err.message,
        code: err.code,
      });
    }
    next(err);
  }
});

// Import browser-only orders as read-only history after a user upgrades to cloud storage.
router.post('/legacy/import', can('view_own_orders'), async (req, res, next) => {
  try {
    const parsed = legacyImportSchema.safeParse(req.body);
    if (!parsed.success) return send400(res, { error: 'Legacy order data is invalid.' });

    const rows = parsed.data.orders.map((order) => ({
      user_id: req.user.id,
      legacy_order_id: order.id,
      order_number: order.order_number == null ? null : String(order.order_number),
      order_data: order,
    }));
    if (rows.length) {
      const { error } = await supabaseAdmin.from('legacy_order_archives')
        .upsert(rows, { onConflict: 'user_id,legacy_order_id', ignoreDuplicates: true });
      if (error) throw error;
    }
    return sendSuccess(res, { data: { imported: rows.length } });
  } catch (err) {
    next(err);
  }
});

// ═══════════════════════════════════════════════
// GET /api/orders — List orders
// ═══════════════════════════════════════════════
router.get('/', async (req, res, next) => {
  try {
    const { status, page, limit } = req.query;
    const result = await getOrderList(req.user.id, req.user.role, {
      status,
      page: parseInt(page, 10) || 1,
      limit: parseInt(limit, 10) || 20,
    });

    let archivesQuery = supabaseAdmin.from('legacy_order_archives')
      .select('id, user_id, order_number, order_data, archived_at')
      .order('archived_at', { ascending: false });
    if (!['manager', 'admin'].includes(req.user.role)) archivesQuery = archivesQuery.eq('user_id', req.user.id);
    const { data: archivedRows, error: archivesError } = await archivesQuery.limit(500);
    if (archivesError) throw archivesError;
    const archivedOrders = (archivedRows || []).map((row) => ({
      ...row.order_data,
      id: `legacy-${row.id}`,
      order_number: row.order_number || row.order_data.order_number,
      status: 'archived',
      is_legacy_archive: true,
      archived_at: row.archived_at,
      salesperson: row.order_data.salesperson || { id: row.user_id, name: 'Legacy record' },
    }));

    return sendSuccess(res, {
      data: [...result.orders, ...archivedOrders],
      meta: { ...result.pagination, total: result.pagination.total + archivedOrders.length },
    });
  } catch (err) {
    next(err);
  }
});

// ═══════════════════════════════════════════════
// GET /api/orders/:id — Order detail
// ═══════════════════════════════════════════════
router.patch('/:id/final-amount', async (req, res, next) => {
  try {
    const parsed = finalAmountSchema.safeParse(req.body);
    if (!parsed.success) return send400(res, { error: parsed.error.flatten().fieldErrors });
    const updated = await updateOrderFinalAmount(req.params.id, parsed.data.finalAmount, req.user.id, req.user.role);
    return sendSuccess(res, { data: updated, message: 'Deal amount updated.' });
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ success: false, error: err.message });
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const order = await getOrderDetail(req.params.id, req.user.id, req.user.role);
    return sendSuccess(res, { data: order });
  } catch (err) {
    if (err.statusCode === 404) return send404(res, { error: err.message });
    next(err);
  }
});

// ═══════════════════════════════════════════════
// PATCH /api/orders/:id/cancel — Cancel order
// ═══════════════════════════════════════════════
router.patch('/:id/cancel', async (req, res, next) => {
  try {
    const parsed = cancelSchema.safeParse(req.body);
    if (!parsed.success) {
      return send400(res, { error: parsed.error.flatten().fieldErrors });
    }

    const result = await cancelOrder(
      req.params.id,
      req.user.id,
      parsed.data.reason,
      req.user.id,
      req.user.role
    );

    return sendSuccess(res, { data: result, message: 'Order cancelled.' });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, error: err.message });
    }
    next(err);
  }
});

export default router;
