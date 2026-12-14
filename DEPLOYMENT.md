# StudyNotes (`https://studynotes.space`) — Production Deployment Guide

## 1. Domain & DNS Setup
Point both A records to your VPS IP address:
- `@` (`studynotes.space`) -> `<YOUR_SERVER_IP>`
- `www` (`www.studynotes.space`) -> `<YOUR_SERVER_IP>`

`nginx.conf` enforces HTTP -> HTTPS and `www.studynotes.space` -> `https://studynotes.space` (301 Permanent Redirect). Express also enforces `domainRedirectMiddleware` in production.

## 2. Environment Variables (`backend/.env`)
Copy `backend/.env.example` to `backend/.env` and set production secrets:
```env
NODE_ENV=production
PORT=5000
DATABASE_URL=postgresql://USER:PASSWORD@HOST/DB?sslmode=require
APP_URL=https://studynotes.space
WWW_URL=https://www.studynotes.space
JWT_SECRET=<64-char-random-hex>
SEED_ADMIN_EMAIL=admin@studynotes.space
SEED_ADMIN_PASSWORD=<unique-12+-char-strong-password>
GEMINI_API_KEY=<your-gemini-api-key>

RAZORPAY_KEY_ID=rzp_live_xxxxx
RAZORPAY_KEY_SECRET=xxxxx
RAZORPAY_WEBHOOK_SECRET=xxxxx

EMAIL_FROM="StudyNotes <support@studynotes.space>"
SUPPORT_EMAIL=support@studynotes.space
SMTP_HOST=smtp.yourprovider.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=support@studynotes.space
SMTP_PASS=<smtp-password>
```

## 3. Razorpay Webhook Configuration
In the Razorpay Dashboard -> **Webhooks**:
- **Webhook URL:** `https://studynotes.space/api/payments/webhook`
- **Secret:** Same value as `RAZORPAY_WEBHOOK_SECRET`
- **Active Events:** `payment.captured`, `order.paid`

## 4. Build & Start
```bash
npm install
npm --prefix backend install
npm --prefix frontend install
npm run build
npm --prefix backend run seed
NODE_ENV=production npm start
```
In production, Express automatically serves `frontend/dist` (including the PWA manifest, service worker, `robots.txt`, and `sitemap.xml`).
