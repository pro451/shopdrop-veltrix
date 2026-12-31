# Shop Drop — real multi-vendor marketplace (v3.4.0)

By Hanshik Raj Nagula, Founder of Veltrix Solutions. Crayon UI.

**Real app, no demo data.** The marketplace starts completely empty:
no seed products, vendors, orders, reviews or coupons. Products appear
only when approved sellers add them. (Old demo rows are purged once from
any existing DB on upgrade.)

## Accounts — separate signup
- **Buyer signup** (`accountType:"buyer"`): shop, cart, orders, wishlist, reviews.
- **Seller signup** (`accountType:"seller"`, store name + city): store starts
  **pending**; admin must approve before the seller can add products.
  Approved sellers add real products instantly from `#/sell`.
- **Admin / support: invite-only.** Public registration as admin/support is
  rejected (403). Admin is created only by Veltrix:
  1. Env seed — set `ADMIN_EMAIL` + `ADMIN_PASSWORD` (+ optional `ADMIN_NAME`)
     in Vercel env when selling/handing over; that account becomes admin.
  2. Or an existing admin issues a single-use invite: `POST /api/admin/invite`
     (Admin dashboard → "Invite admin / support"), invitee registers with
     `accountType:"admin"|"support"` + `inviteToken`.
- Coupons are admin-created only (Admin dashboard). No seed coupons.

## Run / deploy
```bash
npm test   # 98 tests incl. empty-start, buyer/seller, approval, invite-only admin
AUTH_SECRET=<long-random> ADMIN_EMAIL=owner@shop.example ADMIN_PASSWORD=<10+ chars> npm start
```
Vercel: import repo, set `AUTH_SECRET`, `MONGODB_URI` (db `shopdrop`),
`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ALLOWED_ORIGINS`. GitHub Pages serves the
crayon PWA shell and calls the Vercel API. 100 edge cases: EDGE-CASES.md.
Providers connect-required (never faked): OTP/reset delivery, card payment
+ webhook secret, courier verification, push. Security: SECURITY.md —
no system is 100% unhackable.

Stress/security: 19 app stress + 10 attacks + audit gaps in EDGE-CASES.md.
Dark mode + Arabic RTL toggles in header. Vercel serves only `public/`
(build: `node scripts/build-public.js`); server.js/tests never static-served.
Optional CAPTCHA: CAPTCHA_PROVIDER/SITE_KEY/SECRET env (fail-closed).

India commercial: Seller Studio, INR GST invoices, states/PIN, UPI/Razorpay
connect-required + COD, Hindi/English/Arabic, artisan categories, KYC/GST optional.

v3.4.0: eleven named micro-interactions (arrow relay, letter roll,
square fill, tracing outline, lift and tilt, closing brackets,
button becomes Sent, selection hop, plus to cross, pen underline,
cursor ring) — spring-timed, off under reduced-motion/low-power.
