import api from './client';

function addressText(address) {
  if (!address) return '';
  if (typeof address === 'string') return address;
  return [address.line1, address.line2, address.city, address.state, address.pincode]
    .filter(Boolean).join(', ');
}

export function toOrderSummary(row) {
  return {
    ...row,
    id: row.id,
    placed_at: row.placed_at || row.created_at,
    client: {
      name: row.client_name || row.client?.business_name || 'Customer',
      mobile: row.client_mobile || row.client?.mobile_primary || '',
      alternate_mobile: row.client?.mobile_secondary || '',
      gstin: row.gst_number || row.client?.gst_number || '',
      address: addressText(row.delivery_address || row.client?.delivery_address),
    },
    salesperson: {
      id: row.salesperson_id || row.salesperson?.id,
      name: row.salesperson_name || row.salesperson?.name || '',
    },
    items: row.items || [],
    item_count: Number(row.item_count ?? row.items?.length ?? 0),
  };
}

export function toOrderDetail(row) {
  return toOrderSummary({
    ...row,
    client_name: row.client?.business_name,
    client_mobile: row.client?.mobile_primary,
    salesperson_name: row.salesperson?.name,
    salesperson_id: row.salesperson?.id,
    items: (row.items || []).map((item) => ({
      ...item,
      name: item.product_name || item.name,
      sku: item.sku_code || item.sku,
      price: Number(item.unit_price ?? item.price ?? 0),
      gst: Number(item.gst_percent ?? item.gst ?? 0),
      total: Number(item.line_total ?? (Number(item.unit_price || item.price || 0) * Number(item.quantity || 0))),
    })),
    placed_at: row.placed_at || row.created_at,
  });
}

export const ordersApi = {
  async importLegacy(orders) {
    const { data } = await api.post('/orders/legacy/import', { orders });
    return data.data;
  },
  async list({ page = 1, limit = 100 } = {}) {
    const { data } = await api.get('/orders', { params: { page, limit } });
    return (data.data || []).map(toOrderSummary);
  },
  async detail(id) {
    const { data } = await api.get(`/orders/${id}`);
    return toOrderDetail(data.data);
  },
  create: (payload) => api.post('/orders', payload).then((response) => response.data.data),
  sendOtp: (id) => api.post(`/orders/${id}/otp/send`, { channel: 'sms' }).then((response) => response.data.data),
  verifyOtp: (id, otp) => api.post(`/orders/${id}/otp/verify`, { otp }).then((response) => response.data.data),
  cancel: (id, reason) => api.patch(`/orders/${id}/cancel`, { reason }).then((response) => response.data.data),
};
