# Shop Drop — 100 bugs & edge cases: where each is handled
Server checks everything again; the app can be bypassed. Tests: `tests/edge-cases.test.js` (per category) + `tests/shopdrop.test.js` (security pentest).
Legend: ✅ implemented · 🔌 connect-required provider key (honest 503 until set, never faked)

## Accounts 1–10 ✅
1 duplicate email/phone 409 + login/reset hint · 2 trim/lowercase email, phone normalized ·
3 OTP single-use + 5-min expiry · 4 resend 60s + 5/day · 5 lockout 5 fails/15min ·
6 reset token hashed, single-use, 30-min · 7 session-expired code, cart kept client-side, return to checkout ·
8 deletion blocked with open orders/payouts · 9 role checked every request · 10 ownership checks (vendor/customer)
🔌 OTP/reset delivery needs OTP_PROVIDER (SMS/email) key; ALLOW_DEV_OTP=1 only for local dev.

## Search & products 11–20 ✅
11 empty search suggestions=popular · 12 no-results hint + clear filters · 13 symbols/emoji = plain text ·
14 conflicting filters empty state · 15 stable sort + cursor paging · 16 deleted product 404 + similar ·
17 image placeholder field · 18 upload type/5MB guard (compress client-side) · 19 name truncated ·
20 sold-out disabled UI + server stock check; variants field supported

## Cart 21–30 ✅
21 zero removed/rejected · 22 negative rejected · 23 whole numbers only · 24 cap stock + 20/order ·
25 price-change 409 old/new, accept flag · 26 stock-out blocks checkout · 27 suspended seller blocked ·
28 guest cart merge on login · 29 server cart per account · 30 own-item purchase blocked + flagged

## Checkout 31–40 ✅
31 empty cart rejected · 32 button disable + idempotency key · 33 stock reserved atomically in-request, 15-min hold ·
34 address/area validation · 35 unsupported area before payment · 36 per-vendor shipping ·
37 server totals only · 38 integer minor units · 39 currency decimals table (QAR/USD/JPY/KWD…) ·
40 confirmation state, pending order checked on reopen

## Payments 41–50 ✅/🔌
41 decline keeps cart (status PaymentFailed, retry) · 42 abandoned verification expires + releases stock ·
43 pending order created before payment + /api/admin/reconcile · 44 never ship unpaid ·
45 idempotency + duplicate-charge auto-refund queued · 46 pending/processing state ·
47 webhook event-id dedupe · 48 HMAC signature verify · 49 failed refund recorded + admin reconcile ·
50 refunds capped at paid. 🔌 Card capture needs PAYMENT_PROVIDER + PAYMENT_WEBHOOK_SECRET.

## Coupons & commission 51–60 ✅
51 server-time expiry · 52 per-account use · 53 atomic redeem in-request · 54 discount capped ·
55 partial-cancel recalculates discount/shipping + refunds difference · 56 self-referral blocked, reward after delivery ·
57 points deducted atomically · 58 points reversed on refund · 59 commission on net-of-refunds ·
60 payout unique ID + ledger, orders marked paid-out per vendor

## Orders & delivery 61–70 ✅/🔌
61 version-checked transitions (cancel-vs-ship race 409) · 62 silent seller 48h auto-cancel+refund (non-COD) ·
63 partial cancellation recalc · 64 per-vendor shipments · 65 tracking stored, payout note until courier verifies 🔌 COURIER_PROVIDER ·
66 dispute + proof field · 67 14-day return deadline (local law note) · 68 return photos required, inspection-pending ·
69 COD refusal counted on order+customer · 70 transition machine only

## Network & devices 71–80 ✅
71 offline banner + retry · 72 loading/disable + 12s timeout · 73 retry same idempotency key ·
74 pending checkout resumed on reopen · 75 checkout state in localStorage · 76 SW cache versioned, image size guard ·
77 responsive CSS · 78 wrapping text, reachable buttons · 79 API versioned fields, additive ·
80 serverTime in /health + /api/me. PWA: manifest + service worker + install prompt (Android installable).

## Chat, reviews, notifications 81–90 ✅
81 report + block · 82 blocked sender rejected server-side · 83 off-app payment flagged + warning ·
84 safe file types/size · 85 delivered-order reviews only · 86 one review/item, editable ·
87 rating recalculated · 88 device token removed at logout · 89 notification event-id dedupe ·
90 deep links on notifications. 🔌 Push delivery needs FCM/APNs keys; in-app notifications work now.

## Security & admin 91–100 ✅
91 no SQL; NoSQL operator/prototype keys rejected · 92 output escaping + CSP · 93 secrets env-only ·
94 HTTPS/HSTS (hosting) · 95 rate limits + per-order caps · 96 audit never logs passwords/cards ·
97 optimistic version on orders/disputes · 98 audit log who/what/when · 99 scripts/load-test.js + idempotent retries ·
100 backup export checksum + restore-drill endpoint; enable Atlas backups at launch

## Honest limits
- Single-instance atomicity: stock/coupon/payout mutations are atomic within one server
  instance. Multi-instance production needs Mongo transactions / per-document collections.
- No seed/demo data: marketplace starts empty; approved sellers add real products. Buyer/seller signup separate; admin invite-only/env-seeded by Veltrix.
- No system is 100% unhackable; this is defence in depth + Aegis scan evidence.
