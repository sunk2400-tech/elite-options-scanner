// In development, Vite proxies /api → localhost:8000
// In production (Vercel), VITE_API_URL points to the Railway backend
const BASE = import.meta.env.VITE_API_URL || ''

export const apiUrl = (path) => `${BASE}${path}`
