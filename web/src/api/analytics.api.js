/**
 * analytics.api.js — Dashboard analytics API client
 */
import api from './client';

export const analyticsApi = {
  getKPIs:         (days) => api.get('/dashboard/kpis',         { params: { days } }).then((r) => r.data.data?.[0] || r.data.data),
  getRevenueTrend: (days) => api.get('/dashboard/revenue-trend', { params: { days } }).then((r) => r.data.data),
  getTeam:         (days) => api.get('/dashboard/team',          { params: { days } }).then((r) => r.data.data),
  getTopProducts:  (days, sortBy) => api.get('/dashboard/top-products', { params: { days, sortBy } }).then((r) => r.data.data),
  getOrderStatus:  (days) => api.get('/dashboard/order-status',  { params: { days } }).then((r) => r.data.data),
};
