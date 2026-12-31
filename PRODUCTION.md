# ShopDrop production handover — v3.3.0

Live: https://shopdrop-veltrix.vercel.app/ · Health: /health
Repo: pro451/shopdrop-veltrix (main) · Tests: `npm test` (92/92 at v3.3.0)

## Verified live (2026-12-31)
- /health: version 3.3.0, database mongodb, persistent true,
  products/vendors/orders 0, empty true — no demo/seed data.
- /api/products: empty list. Source exposure blocked:
  /server.js, /package.json, /.env, /tests/* all 404.
- Security headers live: CSP, HSTS, X-Frame-Options DENY, nosniff.
- Buyer crayon UI + Seller Studio, separate signup, sellers pending
  approval, admin invite-only / env-seeded (public signup can never
  create admin), INR/GST, Hindi/English/Arabic, interruption-proof
  state/resume/idempotent retry (v3.3).

## NOT sell-ready until client/Veltrix sets these (env names only,
## values go in Vercel env, never in chat or git)
1. ADMIN_EMAIL + ADMIN_PASSWORD (+ ADMIN_NAME) — first admin account.
2. Razorpay: RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET +
   PAYMENT_WEBHOOK_SECRET (until then: COD only, payment provider off).
3. OTP/SMS provider keys (OTP_PROVIDER) — phone OTP delivery off.
4. CAPTCHA_PROVIDER + CAPTCHA_SITE_KEY + CAPTCHA_SECRET (optional,
   fail-closed when set).
5. Courier provider (COURIER_PROVIDER) — shipping is manual until set.
6. Client domain + ALLOWED_ORIGINS update, legal entity/GST details,
   privacy contact, real catalogue, support WhatsApp.
7. MongoDB backups + restore drill on the client's cluster;
   consider making the repo private at handover.

Health `providers` flags show exactly what is connected:
otp/payment/courier/captcha/razorpay are false until keys are set.
No system is 100% unhackable; this build is hardened and tested,
not guaranteed.
