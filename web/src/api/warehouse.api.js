/**
 * warehouse.api.js — Warehouse API client (Web Admin)
 */

import api from './client';

export const warehouseApi = {
  getStats: () =>
    api.get('/warehouse/stats').then((r) => r.data.data),

  getQueue: (params = {}) =>
    api.get('/warehouse/queue', { params }).then((r) => ({
      orders: r.data.data,
      pagination: r.data.meta,
    })),

  getOrderDetail: (orderId) =>
    api.get(`/warehouse/orders/${orderId}`).then((r) => r.data.data),

  transitionStatus: (orderId, status, { proofUrl, notes } = {}) =>
    api.patch(`/warehouse/orders/${orderId}/status`, { status, proofUrl, notes })
       .then((r) => r.data.data),
};
