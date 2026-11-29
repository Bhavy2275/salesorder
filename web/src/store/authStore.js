import axios from 'axios';

// Render's free instance can take longer to wake up after inactivity; keep
// mobile logins from timing out while the API starts.
const api = axios.create({ baseURL: '/api', timeout: 60000 });

export const authStore = {
  async login(identifier, password) {
    try {
      const { data: response } = await api.post('/auth/login', { identifier, password, platform: 'web' });
      const { accessToken, user } = response.data;
      const session = { ...user, avatar: user.role === 'admin' ? '👑' : '📦' };
      localStorage.setItem('ag_access_token', accessToken);
      localStorage.setItem('so_session', JSON.stringify(session));
      return { success: true, user: session };
    } catch (error) {
      return { success: false, error: error.response?.data?.error || 'Could not sign in. Check your connection and credentials.' };
    }
  },

  logout() {
    localStorage.removeItem('so_session');
    localStorage.removeItem('ag_access_token');
    localStorage.removeItem('so_products');
  },

  getUser() {
    try {
      const raw = localStorage.getItem('so_session');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  isLoggedIn() {
    return Boolean(this.getUser());
  },
};
