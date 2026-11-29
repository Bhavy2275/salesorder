import axios from 'axios';

const api = axios.create({ baseURL: '/api', timeout: 60000 });
const refreshApi = axios.create({ baseURL: '/api', timeout: 60000 });
let refreshPromise;

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('ag_access_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use((response) => response, async (error) => {
  const original = error.config;
  const authEndpoint = /\/auth\/(login|refresh|logout|logout-all)/.test(original?.url || '');
  if (error.response?.status !== 401 || !original || original._retried || authEndpoint) {
    return Promise.reject(error);
  }

  original._retried = true;
  try {
    refreshPromise ||= refreshApi.post('/auth/refresh', {
      refreshToken: localStorage.getItem('ag_refresh_token'),
    }).then(({ data }) => {
      const { accessToken, refreshToken } = data.data;
      localStorage.setItem('ag_access_token', accessToken);
      if (refreshToken) localStorage.setItem('ag_refresh_token', refreshToken);
      return accessToken;
    }).finally(() => { refreshPromise = undefined; });
    const accessToken = await refreshPromise;
    original.headers = { ...original.headers, Authorization: `Bearer ${accessToken}` };
    return api(original);
  } catch (refreshError) {
    window.dispatchEvent(new Event('so:session-expired'));
    return Promise.reject(refreshError);
  }
});

export default api;
