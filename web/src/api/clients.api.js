import api from './client';

export const clientsApi = {
  createOrGet: (payload) => api.post('/clients', payload).then((response) => response.data.data),
};
