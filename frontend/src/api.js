const RAILWAY = 'https://web-production-ff26.up.railway.app'

// In dev, Vite proxies /api → localhost:8000 so BASE is empty.
// In production, use the Railway backend URL.
const BASE = import.meta.env.DEV ? '' : (import.meta.env.VITE_API_URL || RAILWAY)

export const apiUrl = (path) => `${BASE}${path}`
