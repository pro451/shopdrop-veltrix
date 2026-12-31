# ShopDrop production handover — v3.5.0

Live: https://shopdrop-veltrix.vercel.app/ · Health: /health
Repo: pro451/shopdrop-veltrix (main) · Tests: `npm test` (99/99 at v3.5.0)

## v3.5.0 — micro-interactions reel (@thedzianis DhLe7ZJpwJT)
All eleven named interactions on real controls: arrow relay (CTAs),
letter roll (logo/nav), square fill (ghost/tab buttons), tracing
outline (cards), lift and tilt (product cards, fine pointer),
closing brackets + pen underline (nav), button becomes Sent
(OTP/coupon/checkout success), selection hop (auth tabs, cart/
wishlist counts, selects), plus to cross (help bot, OTP toggle),
cursor ring (desktop fine-pointer only, native cursor kept).
Spring timing cubic-bezier(.34,1.56,.64,1); every interaction is
off under prefers-reduced-motion and low-power/save-data mode.
Tests: tests/micro-interactions.test.js (99/99 total).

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

## v3.5.0 — premium effects reel (@arshan.adili Dha1yV5uhTb Part 3)
All 10: parallax layers, scroll video (badge canvas + real video scrub), link preview, rising lines, hero zoom, circle reveal, film grain, curved text, logo-to-menu badge, sticky section titles. Reduced-motion/save-data respected.
