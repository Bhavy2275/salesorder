import api from './client';

export const productsApi = {
  async list() {
    const response = await api.get('/products', { params: { limit: 100, sort: 'newest' } });
    return response.data.data || [];
  },
  async categories() {
    const response = await api.get('/products/meta/categories');
    return response.data.data || [];
  },
  create: (payload) => api.post('/products', payload).then((r) => r.data.data),
  update: (id, payload) => api.patch(`/products/${id}`, payload).then((r) => r.data.data),
  remove: (id) => api.delete(`/products/${id}`),
};

export function toProductForm(product) {
  return {
    ...product,
    sku: product.sku_code,
    category: product.category?.name || 'Other',
    price: product.retailer_price,
    gst: product.gst_percent,
    stock: product.stock_qty,
    availableStock: product.available_qty ?? Math.max(0, (product.stock_qty || 0) - (product.reserved_qty || 0)),
    reservedStock: product.reserved_qty || 0,
    hsn: product.hsn_code || '',
    logoUrl: product.images?.[0] || '',
    image: product.icon_emoji || '📦',
  };
}

export function toProductPayload(form, categories) {
  const category = categories.find((item) => item.name === form.category);
  return {
    name: form.name.trim(),
    sku_code: form.sku.trim(),
    mrp: Number(form.mrp),
    retailer_price: Number(form.price),
    gst_percent: Number(form.gst),
    stock_qty: Number(form.stock),
    unit: form.unit,
    icon_emoji: form.image || '📦',
    ...(category ? { category_id: category.id } : {}),
    ...(form.hsn?.trim() ? { hsn_code: form.hsn.trim() } : {}),
    images: form.logoUrl?.trim() ? [form.logoUrl.trim()] : [],
  };
}
