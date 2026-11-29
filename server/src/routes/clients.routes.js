/** Lightweight client lookup used by the mobile checkout client picker. */
import express from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/authenticate.js';
import { authorize, can } from '../middleware/rbac.js';
import { supabaseAdmin } from '../config/db.js';
import { sendSuccess } from '../utils/response.js';

const router = express.Router();
router.use(authenticate, authorize('salesperson', 'manager', 'admin'));

const createClientSchema = z.object({
  businessName: z.string().trim().min(1).max(255),
  contactPerson: z.string().trim().max(200).optional(),
  mobilePrimary: z.string().trim().regex(/^\d{10,15}$/),
  mobileSecondary: z.string().trim().max(15).optional().nullable(),
  gstNumber: z.string().trim().max(20).optional().nullable(),
  address: z.string().trim().max(1000).optional().default(''),
  paymentTerms: z.enum(['cash', 'online', 'net_7', 'net_15', 'net_30', 'net_45', 'net_60', 'credit']).optional().default('cash'),
});

router.post('/', can('manage_own_clients'), async (req, res, next) => {
  try {
    const parsed = createClientSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'Check the customer name and mobile number.' });
    }

    const { businessName, contactPerson, mobilePrimary, mobileSecondary, gstNumber, address, paymentTerms } = parsed.data;
    const { data: existing, error: lookupError } = await supabaseAdmin
      .from('clients')
      .select('id, business_name, contact_person, mobile_primary, mobile_secondary, delivery_address, payment_terms, price_tier')
      .eq('assigned_salesperson_id', req.user.id)
      .eq('mobile_primary', mobilePrimary)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) return sendSuccess(res, { data: existing });

    const addressSnapshot = address ? { line1: address } : {};
    const { data: client, error } = await supabaseAdmin.from('clients').insert({
      business_name: businessName,
      contact_person: contactPerson || businessName,
      mobile_primary: mobilePrimary,
      mobile_secondary: mobileSecondary || null,
      gst_number: gstNumber || null,
      billing_address: addressSnapshot,
      delivery_address: addressSnapshot,
      payment_terms: paymentTerms,
      assigned_salesperson_id: req.user.id,
    }).select('id, business_name, contact_person, mobile_primary, mobile_secondary, delivery_address, payment_terms, price_tier').single();
    if (error) throw error;
    return sendSuccess(res, { data: client, statusCode: 201 });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req, res, next) => {
  try {
    const queryText = String(req.query.q || '').trim().slice(0, 80);
    let query = supabaseAdmin
      .from('clients')
      .select('id, business_name, contact_person, mobile_primary, delivery_address, payment_terms, price_tier')
      .is('deleted_at', null)
      .order('business_name', { ascending: true })
      .limit(Math.max(1, Math.min(parseInt(req.query.limit, 10) || 10, 25)));

    if (req.user.role === 'salesperson') query = query.eq('assigned_salesperson_id', req.user.id);
    if (queryText) {
      const safeText = queryText.replace(/[(),.%_\\]/g, ' ');
      query = query.or(`business_name.ilike.%${safeText}%,contact_person.ilike.%${safeText}%,mobile_primary.ilike.%${safeText}%`);
    }

    const { data, error } = await query;
    if (error) throw error;
    return sendSuccess(res, { data: data || [] });
  } catch (err) {
    return next(err);
  }
});

export default router;
