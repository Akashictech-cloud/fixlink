// Set EXPO_PUBLIC_API_URL in mobile/.env, e.g. EXPO_PUBLIC_API_URL=https://api.yourcompany.com
export const API=process.env.EXPO_PUBLIC_API_URL||'http://10.0.2.2:3000'; // fallback = Android emulator → local backend
