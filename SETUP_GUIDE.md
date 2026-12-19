# SkillSwap — Complete Full-Stack Setup Guide (No XAMPP Required!)

Yeh project ab **complete working full-stack application** hai:
- **Frontend:** React 19 + Vite + React Router + Bootstrap 5
- **Backend:** Node.js 22 + Express REST API (`/api/*`)
- **Database:** Built-in SQLite (`node:sqlite`) — automatic file creation at `data/skillswap.db` (**zero XAMPP / zero MySQL setup!**)
- **Real-Time Engine:** WebSockets (`/ws`) for instant messaging, live online presence, real-time notifications, session/credit updates, and peer-to-peer WebRTC audio/video call signaling.

---

## 1. Run Locally (Sirf 2 Commands — Koi XAMPP Nahi!)

Requirements: **Node.js 22 or newer** (`node -v`).

```bash
npm install
npm run dev
```

Open your browser at:
`http://localhost:3000`

Database file `data/skillswap.db` pehli dafa start hone par khud ban jayegi aur initial sample accounts seed ho jayenge (passwords server par `scrypt` ke sath securely hashed store hote hain).

---

## 2. Production Build & Start (Live Hosting Ke Liye)

```bash
npm run build
npm start
```

### Free/Easy Live Hosting Options (Supports Node.js 22 + WebSockets + Persistent Disk):
- **Render.com:**
  - Build Command: `npm install && npm run build`
  - Start Command: `npm start`
  - Node Version: `22`
  - (Recommended) Attach a Persistent Disk at `/data` and set env `DB_DIR=/data` so your SQLite database stays saved across redeploys.
- **Railway.app:**
  - Connect your GitHub repo or upload this project.
  - Add a Volume mounted at `/data` with env `DB_DIR=/data`.
  - Railway runs `npm run build` and `npm start` automatically!
- **Fly.io / VPS (Ubuntu):**
  - Run with `pm2 start "npm start" --name skillswap`.

---

## 3. Built-In Demo Accounts
- **Member:** `ali.raza@skillswap.pk` / `SkillSwap@2026`
- **Partner (test real-time chat in 2 browsers):** `sara.khan@skillswap.pk` / `SkillSwap@2026`
- **Administrator:** `admin@skillswap.pk` / `Admin@2026`

*(Tip: Do different browsers/incognito windows mein `ali.raza@skillswap.pk` aur `sara.khan@skillswap.pk` se login karein — aapko instant real-time chat, live online status, aur session/credit updates nazar aayenge!)*

---

## 4. Key Backend API Endpoints
- `GET /api/health` — Server, DB & live WebSocket status
- `POST /api/auth/register` · `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me`
- `GET /api/bootstrap` — Authenticated user-scoped workspace snapshot
- `PATCH /api/profile` · `PATCH /api/profile/status` · `PATCH /api/profile/password`
- `POST /api/skills` · `DELETE /api/skills/:type/:name`
- `POST /api/sessions` · `PATCH /api/sessions/:id/status` · `PATCH /api/sessions/:id/reschedule` · `POST /api/sessions/:id/cancel`
- `POST /api/reviews`
- `GET /api/messages/:partnerId` · `POST /api/messages` (with personal-contact safety filter + live WS push)
- `POST /api/goals` · `PATCH /api/goals/:id` · `DELETE /api/goals/:id`
- `POST /api/resources` · `DELETE /api/resources/:id`
- `PATCH /api/notifications/:id/read` · `POST /api/notifications/read-all`
- `POST /api/reports` · `POST /api/blocks` · `DELETE /api/blocks/:userId`
- `POST /api/tickets` (works for both guests and signed-in users)
- `GET /api/download-project` — Downloads this full-stack project as a ZIP archive
- `WS /ws` — Authenticated WebSocket server for real-time chat, presence, notifications, session updates & WebRTC audio/video signaling

---

## 5. Built-In Security Safeguards
- Passwords hashed with Node `crypto.scryptSync` and random per-user salts (`timingSafeEqual` verification).
- Opaque session tokens stored as SHA-256 hashes in SQLite (`HttpOnly`, `SameSite`, and `Secure` on HTTPS).
- Origin / custom-header (`X-Requested-With: SkillSwap`) checks on state-changing routes.
- All SQLite queries use parameterized prepared statements (`?`).
- Role-based access control on all admin routes (`requireAdmin`).
- Safe URL validation (`http://` / `https://` only) for shared resources and contact-info filtering in messages.
