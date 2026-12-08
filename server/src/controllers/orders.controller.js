/**
 * orders.controller.js — Order Lifecycle Business Logic
 *
 * Responsibilities:
 *  - Create and place orders with reserved stock
 *  - Cancel order and release stock reservations
 *  - Fetch order list and detail
 *
 * Stock lifecycle:
 *  placed           → stock reserved per item
 *  dispatched       → confirm_stock_sale() called (stock_qty reduced)
 *  cancelled        → release_stock_reservation() called
 */

import { supabaseAdmin } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { generatePDFInBackground } from './pdf.controller.js';
import { invalidateProductCaches } from './products.controller.js';

// ─── CREATE ORDER ─────────────────────────────────────────────────────────────

/**
 * Create a new order in 'placed' status and reserve stock.
 * Called when salesperson taps "Proceed" on Step 1 of checkout.
 *
 * @param {object} payload - Validated order data
 * @param {string} salespersonId
 * @returns {object} Created order
 */
export async function createOrder(payload, salespersonId) {
  const {
    clientId,
    items,            // [{ productId, quantity, unitPrice, gstPercent, schemeId, schemeName, freeQty }]
    deliveryAddress,
    deliveryDate,
    paymentTerms,
    notes,
    localDraftId,     // WatermelonDB local ID for dedup
    createdOffline,
    finalAmount: requestedFinalAmount,
    managerId,
  } = payload;

  // ── 1. Deduplicate offline-created drafts ─────────────────────────────────
  // If the same draft was synced multiple times (poor connectivity), don't create duplicates
  if (localDraftId) {
    const { data: existing } = await supabaseAdmin
      .from('orders')
      .select('id, order_number, status')
      .eq('local_draft_id', localDraftId)
      .eq('salesperson_id', salespersonId)
      .single();

    if (existing) {
      logger.info(`Duplicate draft detected (local_draft_id: ${localDraftId}). Returning existing.`);
      return existing;
    }
  }

  // ── 2. Verify client exists and is assigned to this salesperson ───────────
  const { data: client, error: clientError } = await supabaseAdmin
    .from('clients')
    .select('id, business_name, mobile_primary, delivery_address, payment_terms, price_tier, assigned_salesperson_id')
    .eq('id', clientId)
    .is('deleted_at', null)
    .single();

  if (clientError || !client) {
    throw Object.assign(new Error('Client not found.'), { statusCode: 404 });
  }

  if (client.assigned_salesperson_id !== salespersonId) {
    throw Object.assign(new Error('This client is not assigned to your account.'), { statusCode: 403 });
  }

  // ── 3. Validate and price each item ───────────────────────────────────────
  const productIds = items.map((i) => i.productId);
  const { data: products, error: prodError } = await supabaseAdmin
    .from('products')
    .select('id, name, sku_code, hsn_code, stock_qty, reserved_qty, allow_backorder, retailer_price, distributor_price, wholesale_price, vip_price, gst_percent, unit')
    .in('id', productIds)
    .eq('is_active', true)
    .is('deleted_at', null);

  if (prodError) throw prodError;

  const productMap = Object.fromEntries((products || []).map((p) => [p.id, p]));

  // Validate stock availability for each item
  const enrichedItems = [];
  for (const item of items) {
    const product = productMap[item.productId];
    if (!product) {
      throw Object.assign(
        new Error(`Product ${item.productId} not found or inactive.`),
        { statusCode: 400 }
      );
    }

    const requestedUnits = item.quantity + (item.freeQty || 0);
    const available = product.stock_qty - product.reserved_qty;
    if (!product.allow_backorder && available < requestedUnits) {
      throw Object.assign(
        new Error(`Insufficient stock for "${product.name}". Available: ${available}, Requested: ${requestedUnits} including free units`),
        { statusCode: 409 }
      );
    }

    // Use server-side prices (never trust client-sent prices)
    const priceKey = {
      retailer: 'retailer_price',
      distributor: 'distributor_price',
      wholesale: 'wholesale_price',
      vip: 'vip_price',
    }[client.price_tier] || 'retailer_price';

    const unitPrice = product[priceKey] || product.retailer_price;
    const gstAmount = (unitPrice * item.quantity * product.gst_percent) / 100;
    const lineTotal = (unitPrice * item.quantity) + gstAmount - (item.discountAmount || 0);

    enrichedItems.push({
      product_id: item.productId,
      product_name: product.name,
      sku_code: product.sku_code,
      hsn_code: product.hsn_code || null,
      quantity: item.quantity,
      unit: product.unit,
      unit_price: unitPrice,
      gst_percent: product.gst_percent,
      gst_amount: Math.round(gstAmount * 100) / 100,
      discount_amount: item.discountAmount || 0,
      line_total: Math.round(lineTotal * 100) / 100,
      scheme_id: item.schemeId || null,
      scheme_name: item.schemeName || null,
      free_qty: item.freeQty || 0,
    });
  }

  // ── 4. Compute order totals ────────────────────────────────────────────────
  const subtotal = enrichedItems.reduce((s, i) => s + (i.unit_price * i.quantity), 0);
  const totalGst = enrichedItems.reduce((s, i) => s + i.gst_amount, 0);
  const lineDiscounts = enrichedItems.reduce((s, i) => s + i.discount_amount, 0);
  const calculatedTotal = subtotal + totalGst - lineDiscounts;
  const grandTotal = requestedFinalAmount == null ? calculatedTotal : Math.round(requestedFinalAmount * 100) / 100;
  if (grandTotal > calculatedTotal) {
    throw Object.assign(new Error('Final bill amount cannot exceed the calculated order total.'), { statusCode: 400 });
  }
  // Keep the order-level discount and payable total consistent with the amount
  // chosen by the salesperson; retain each item's own scheme discount snapshot.
  const discountAmount = subtotal + totalGst - grandTotal;

  // ── 5. Create order + items in a single transaction ───────────────────────
  // Supabase doesn't expose raw transactions via JS client,
  // so we use a DB function for atomicity
  const hasFreeUnits = enrichedItems.some((item) => item.free_qty > 0);
  const { data: order, error: orderError } = await supabaseAdmin
    .rpc(hasFreeUnits ? 'create_order_with_free_units' : 'create_order_with_items', {
      p_salesperson_id: salespersonId,
      p_client_id: clientId,
      p_manager_id: managerId || null,
      p_delivery_address: deliveryAddress || client.delivery_address,
      p_delivery_date: deliveryDate || null,
      p_payment_terms: paymentTerms || client.payment_terms,
      p_notes: notes || null,
      p_local_draft_id: localDraftId || null,
      p_created_offline: createdOffline || false,
      p_subtotal: Math.round(subtotal * 100) / 100,
      p_total_gst: Math.round(totalGst * 100) / 100,
      p_discount_amount: Math.round(discountAmount * 100) / 100,
      p_grand_total: Math.round(grandTotal * 100) / 100,
      p_items: enrichedItems,
    });

  if (orderError) {
    logger.error('create_order_with_items RPC error:', orderError);
    if (hasFreeUnits && orderError.code === 'PGRST202' && /create_order_with_free_units/i.test(orderError.message || '')) {
      throw Object.assign(
        new Error('Free-item deals are not enabled in the database yet. Apply Supabase migration 022_reserve_free_order_units.sql and reload the API schema, then retry this order.'),
        { statusCode: 503, code: 'FREE_UNITS_MIGRATION_REQUIRED' },
      );
    }
    throw orderError;
  }

  // The order RPC reserves stock; clear cached catalogue availability now.
  await invalidateProductCaches();

  logger.info(`Order ${order.order_number} placed for client ${client.business_name}`);
  generatePDFInBackground(order.id);
  return {
    ...order,
    items: enrichedItems.map((item) => ({
      ...item,
      name: item.product_name,
      hsn: item.hsn_code || '',
      price: item.unit_price,
      gst: item.gst_percent,
    })),
  };
}

// ─── CANCEL ORDER ─────────────────────────────────────────────────────────────

export async function cancelOrder(orderId, actorId, reason, cancelledBy, actorRole = 'salesperson') {
  const { data: order, error } = await supabaseAdmin
    .from('orders')
    .select('id, order_number, status, salesperson_id')
    .eq('id', orderId)
    .single();

  if (error || !order) {
    throw Object.assign(new Error('Order not found.'), { statusCode: 404 });
  }

  // Only salesperson (own orders) or manager/admin can cancel
  const isOwner = order.salesperson_id === actorId;
  if (!isOwner && !['manager', 'admin'].includes(actorRole)) {
    throw Object.assign(new Error('Not authorised to cancel this order.'), { statusCode: 403 });
  }

  // Can only cancel before warehouse starts picking
  if (['picking', 'packed', 'dispatched', 'delivered'].includes(order.status)) {
    throw Object.assign(
      new Error(`Cannot cancel order in '${order.status}' status. Contact warehouse.`),
      { statusCode: 400 }
    );
  }

  if (order.status === 'cancelled') {
    throw Object.assign(new Error('Order is already cancelled.'), { statusCode: 400 });
  }

  // Release stock reservations + update status in one RPC
  const { error: rpcError } = await supabaseAdmin.rpc('cancel_order_and_release_stock', {
    p_order_id: orderId,
    p_reason: reason,
    p_cancelled_by: cancelledBy,
  });

  if (rpcError) throw rpcError;

  logger.info(`Order ${order.order_number} cancelled. Reason: ${reason}`);
  return { orderId, status: 'cancelled' };
}

// Update the deal amount on an order while it is still waiting to be picked.
export async function updateOrderFinalAmount(orderId, amount, actorId, actorRole = 'salesperson') {
  const { data: order, error } = await supabaseAdmin
    .from('orders')
    .select('id, order_number, salesperson_id, client_id, status, subtotal, total_gst, grand_total')
    .eq('id', orderId)
    .maybeSingle();

  if (error) throw error;
  if (!order) throw Object.assign(new Error('Order not found.'), { statusCode: 404 });
  if (order.salesperson_id !== actorId && !['manager', 'admin'].includes(actorRole)) {
    throw Object.assign(new Error('Not authorised to modify this order.'), { statusCode: 403 });
  }
  if (order.status !== 'placed') {
    throw Object.assign(new Error('This deal can only be changed before warehouse picking starts.'), { statusCode: 409 });
  }

  const finalAmount = Math.round(amount * 100) / 100;
  const maximum = Math.round((Number(order.subtotal) + Number(order.total_gst)) * 100) / 100;
  if (finalAmount < 0 || finalAmount > maximum) {
    throw Object.assign(new Error(`Final amount must be between ₹0 and ₹${maximum.toFixed(2)}.`), { statusCode: 400 });
  }

  let { data: updated, error: updateError } = await supabaseAdmin
    .rpc('update_order_final_amount', { p_order_id: orderId, p_final_amount: finalAmount });

  // A newly deployed RPC can be temporarily absent from PostgREST's schema
  // cache. Keep deal editing available during that window with a guarded
  // update; the migration RPC remains the atomic path once it is visible.
  const rpcMissing = updateError?.code === 'PGRST202'
    || /could not find the function .*schema cache/i.test(updateError?.message || '');
  if (rpcMissing) {
    logger.warn('Order deal update RPC is not in the schema cache; using guarded update fallback.');
    const fallback = await supabaseAdmin
      .from('orders')
      .update({ grand_total: finalAmount, discount_amount: maximum - finalAmount })
      .eq('id', orderId)
      .eq('status', 'placed')
      .select('id, order_number, grand_total, discount_amount')
      .maybeSingle();
    if (fallback.error) throw fallback.error;
    updated = fallback.data;

    if (updated) {
      const { data: client, error: clientReadError } = await supabaseAdmin
        .from('clients').select('total_revenue').eq('id', order.client_id).single();
      if (clientReadError) throw clientReadError;
      const revenueDelta = finalAmount - Number(order.grand_total);
      const { error: clientUpdateError } = await supabaseAdmin
        .from('clients')
        .update({ total_revenue: Math.max(0, Number(client.total_revenue) + revenueDelta) })
        .eq('id', order.client_id);
      if (clientUpdateError) throw clientUpdateError;
    }
  } else if (updateError) {
    throw updateError;
  }

  if (!updated) {
    throw Object.assign(new Error('Warehouse picking started before the deal could be saved.'), { statusCode: 409 });
  }

  generatePDFInBackground(orderId);
  logger.info(`Order ${order.order_number} deal updated by user ${actorId}.`);
  return updated;
}

// ─── GET ORDER LIST ───────────────────────────────────────────────────────────

export async function getOrderList(salespersonId, role, filters = {}) {
  const { status, page = 1, limit = 20 } = filters;
  const offset = (page - 1) * limit;

  let query = supabaseAdmin
    .from('order_summary')   // Use the view from migration 008
    .select('*', { count: 'exact' });

  // RBAC: salesperson sees only their orders
  if (role === 'salesperson') {
    query = query.eq('salesperson_id', salespersonId);
  }

  if (status) {
    query = query.eq('status', status);
  }

  query = query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  const { data, error, count } = await query;
  if (error) throw error;

  return {
    orders: data || [],
    pagination: {
      total: count || 0,
      page,
      limit,
      totalPages: Math.ceil((count || 0) / limit),
      hasNext: offset + limit < (count || 0),
    },
  };
}

// ─── GET ORDER DETAIL ─────────────────────────────────────────────────────────

export async function getOrderDetail(orderId, salespersonId, role) {
  let query = supabaseAdmin
    .from('orders')
    .select(`
      id, order_number, status, grand_total, subtotal, total_gst,
      discount_amount, payment_terms, delivery_date, notes,
      placed_at, dispatched_at, delivered_at,
      cancelled_at, cancel_reason, created_at, pdf_url,
      client:client_id (
        id, business_name, contact_person, mobile_primary, mobile_secondary, gst_number,
        billing_address, delivery_address, geo_lat, geo_lng
      ),
      salesperson:salesperson_id (id, name, mobile, employee_code),
      items:order_items (
        id, product_name, sku_code, quantity, unit,
        unit_price, gst_percent, gst_amount, discount_amount,
        line_total, free_qty, scheme_name,
        product:product_id (id, hsn_code, images)
      )
    `)
    .eq('id', orderId);

  if (role === 'salesperson') {
    query = query.eq('salesperson_id', salespersonId);
  }

  const { data, error } = await query.single();
  if (error || !data) throw Object.assign(new Error('Order not found.'), { statusCode: 404 });

  return data;
}
