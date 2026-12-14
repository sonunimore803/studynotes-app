# StudyNotes (`https://studynotes.space`)

Mobile-first EdTech Web Application & Progressive Web App (PWA) built with an **Obsidian & Royal Gold** luxury aesthetic for selling **Classes 5th to 12th** school study notes, important board questions, and online MCQ mock tests.

## Key Features
- **Visual Theme & Sidebar Layout:** Obsidian Black (`#0B0A08` / `#12110E`), Rich Charcoal (`#171512`), Metallic Royal Gold (`#D4AF37` to `#E6C25A`), Crisp Ivory (`#F5F3EF`), and Crimson Sign Out (`#2A1215` / `#F87171`).
- **Authentication & 1st-Time Onboarding:** Email/Phone + Password login, Forgot Password / Reset Password via 6-digit OTP email (`support@studynotes.space`), and 1st-time student onboarding capturing Target Class (`5th`–`12th`), Marketing Attribution (`Instagram`, `YouTube`, `Friend/Teacher`, `Google`, `Other`), and optional Offer/Referral code.
- **Class-Based Pricing & 365-Day Validity:** Default ₹49 per class (all subjects), dynamically editable from Admin Panel, granting exactly **365 days** access from purchase date with countdown and automatic expiry lock + renewal prompt.
- **Razorpay Checkout & Webhook:** Full Razorpay integration (`https://studynotes.space/api/payments/webhook`) plus local Sandbox Checkout simulator when keys are omitted in development.
- **Anti-Piracy PDF Viewer:** PDFs stored outside web root, streamed via enrollment-verified API with `no-store` headers, rendered exclusively inside a custom **PDF.js Canvas Viewer** without download/print toolbars, featuring focus-loss blur shielding, blocked save/print/copy shortcuts, `@media print` suppression, and baked-in + moving student email/phone watermarks.
- **Mock Tests & Instant Results:** Timed & Untimed MCQ tests with auto-submit timer, instant score, percentage, and full Answer Key with explanations inside **My Results**.
- **Admin Dashboard:** Sales & marketing attribution analytics, dynamic class pricing & promo code manager, PDF content uploader/editor, MCQ Test Builder, student enrollment manager, and live app settings.

## Local Development
```bash
npm --prefix backend run seed
npm run dev
```
- Frontend (Vite PWA): `http://localhost:5173`
- Backend API: `http://localhost:5000`
- Automated Tests: `npm test`

## Seeded Demo Accounts
- **Admin:** `admin@studynotes.space` / `Admin@StudyNotes2026`
- **Active Student (Class 10th):** `aarav@studynotes.space` / `Student@123`
- **Expired Renewal Demo (Class 10th):** `rohan@studynotes.space` / `Student@123`
- **Locked Student (Class 8th):** `meera@studynotes.space` / `Student@123`
