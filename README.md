# FixLink: backend, Chrome extension, mobile app

## 1. Backend (Node 18+)
    cd backend && npm install && cp .env.example .env
    export $(cat .env | xargs) && npm start      # API + WebSocket signaling on :3000
- Set ADMIN_EMAIL to the email you register with to unlock /api/marketing.
- Set STRIPE_SECRET_KEY to charge the client's saved card automatically when a session ends (client adds a card via POST /api/billing/setup + Stripe SDK). Without it, invoices are created as "unpaid".
- Technician viewer for web: log in, set localStorage fl_token to your JWT, open /viewer.html?code=SESSIONCODE
- Production: put behind HTTPS (wss), add a TURN server (e.g. coturn) to the iceServers lists, and the backend uses Postgres (tables are created automatically on start).

## 2. Chrome extension
chrome://extensions → Developer mode → Load unpacked → select /extension.
Change API in popup.js and share.js to your production URL and update host_permissions in manifest.json.
Clients log in, enter the 6-digit code from their dashboard, and share their screen. Fallback button opens Chrome Remote Desktop.

## 3. Mobile app (Expo dev build, not Expo Go: WebRTC is native)
    cd mobile && npm install
    npx expo prebuild && npx expo run:android      # or run:ios on a Mac
Android screen sharing works through MediaProjection. iOS needs a ReplayKit Broadcast Upload Extension for system-wide sharing (see react-native-webrtc docs); in-app only otherwise.

## Known limits
- Browsers and phones cannot inject mouse/keyboard input into the OS, so extension and mobile are view + voice only. For full remote control, use Chrome Remote Desktop, or build native desktop agents (Windows/macOS) with input injection.
- Add rate limiting, email verification, password reset, and technician vetting before launch.

## Configuration (replaces all placeholders)
| Where | Setting | Value |
|---|---|---|
| backend/.env | JWT_SECRET, ADMIN_EMAIL, PLATFORM_FEE | your secret, your admin email, e.g. 0.10 |
| backend/.env | ANTHROPIC_API_KEY, CHAT_MODEL | enables FixBot (POST /api/chat); key never leaves the server |
| backend/.env | STRIPE_SECRET_KEY | automatic card charging |
| mobile/.env | EXPO_PUBLIC_API_URL | your deployed API, e.g. https://api.yourcompany.com |
| mobile/app.json | ios.bundleIdentifier, android.package | your own reverse-domain app IDs |
| extension/config.js + manifest.json host_permissions | API / your domain | your deployed API |

## Free-tier demo deploy (Render + Supabase)
1. **Database:** create a free project at supabase.com (or neon.tech). Copy the Postgres connection string (use the pooled/"session" URL) as `DATABASE_URL`. Use this rather than Render's own free Postgres, which expires after 30 days.
2. **API:** push this folder to GitHub, then in Render choose New > Blueprint and select the repo. `render.yaml` sets everything up; fill in `DATABASE_URL` and `ADMIN_EMAIL` (optionally `ANTHROPIC_API_KEY`). `JWT_SECRET` is generated for you.
3. **Point the clients at it:** set `EXPO_PUBLIC_API_URL` in `mobile/.env` and `API` in `extension/config.js` to your Render URL (https://fixlink-api.onrender.com or similar), and add that domain to `extension/manifest.json` host_permissions.
4. **Know the limits:** Render's free service sleeps after about 15 idle minutes (the first request takes a while to wake it, and sleeping drops live WebSocket sessions). Use it for demos and testing. For real paying sessions move to a paid instance (about $7/mo) or a small VPS, and add a TURN server.
