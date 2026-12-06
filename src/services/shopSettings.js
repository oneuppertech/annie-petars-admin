import ApiService from '@/services/api'

const un = (r) => r?.data ?? r

export const settingsApi = {
  get: async () => un(await ApiService.get('/shop-settings')),
  save: async (key, value) => un(await ApiService.post('/shop-settings', { key, value }))
}
export const errMsg = (e) =>
  e?.response?.data?.error || e?.message || 'Something went wrong'