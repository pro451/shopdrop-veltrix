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

## 19 app stress tests (2026-12-29 reel) ✅
1 back at checkout: draft saved, back closes drawer, confirmation replaces payment form ·
2 emoji username (grapheme-safe) · 3 bio 5000 chars kept, display truncated ·
4 airplane upload: product queue + idempotent retry, no duplicate ·
5 rotate landscape CSS · 6 huge text wrap/minmax · 7 dark mode (system + toggle) ·
8 signup twice: client guard + concurrent duplicate 409 generic ·
9 blank email clear error · 10 space-only password rejected ·
11 fold/tiny screens 420px · 12 deny permissions graceful ·
13 hide email default, public vendor view strips ownerEmail ·
14 quit onboarding: draft saved (never password), resume ·
15 timezone: Intl local time, server UTC · 16 Arabic RTL toggle + dir ·
17 slow data: timeout/retry-GET/stale catalogue cache ·
18 delete then signup same email, old token dead ·
19 two phones: shared server cart, per-session logout

## 10 security attacks (2026-12-29 reel) ✅
1 mass signup honeypot + burst cap + register rate limit ·
2 enumeration: login/reset/register generic, equal hash work ·
3 public DB/storage: static allowlist, Vercel public/ output only, Pages exclude ·
4 role=admin invite-only + profile mass-assignment ignored ·
5 paywall: client paid/total ignored, webhook-only paid, no ship unpaid ·
6 reset reuse single-use + all sessions/links killed ·
7 2GB upload 413 on declared + real size · 8 source maps never served ·
9 old API key/session: rotated webhook secret + tokenVersion + revoked sid ·
10 rate limit 429+Retry-After, shared Mongo counter across instances

## Audit gaps (2026-12-29)
- server.js not in Vercel static output (`scripts/build-public.js` → `public/`
  allowlist); GitHub Pages `_config.yml` excludes server/tests/config.
  Repo source itself is public on GitHub — no secrets in code, env only.
- Security headers on Vercel static via `vercel.json` + Node handler.
- Registration duplicate answer generic (`signup-unavailable`).
- Rate limits shared via Mongo `rate_limits` collection (atomic $inc,
  fixed window) when MONGODB_URI set; in-memory fallback otherwise.
- CAPTCHA hook: `CAPTCHA_PROVIDER=turnstile|hcaptcha` + `CAPTCHA_SECRET` +
  `CAPTCHA_SITE_KEY`, fail-closed when configured, widget loads from /api/config.

## Legal audit (2026-12-29 reel) ✅
Privacy page + data export + delete; no secret keys in frontend (tested);
SMS consent required + STOP opt-out + rate limits; RLS-style ownership on
orders/cart/invoice/KYC; kids: parent consent, sellers 18+; system/self-host
fonts only (no Google Fonts); user monthly spending cap server-enforced;
no face recognition, camera/mic disabled; chatbot disclaimer, no promises.

## Etsy-India commercial (2026-12-29) ✅
Seller Studio (#/studio, distinct navy UI) vs Buyer Marketplace (crayon);
INR ₹ GST-inclusive; GST invoice CGST/SGST intra-state, IGST inter-state;
India states + 6-digit PIN; UPI/Razorpay (connect-required keys server-side)
+ COD; Hindi/English/Arabic toggle; artisan/handmade categories;
shipping ₹49/seller free ≥₹999; seller KYC/GST optional, PAN/bank masked;
fees transparent: commission % + 18% GST on commission, ₹1000 example in Studio.

## Interruption checklist (2026-12-29) ✅
Call/alarm/banner/control-center/app-switch: state persisted on
visibilitychange/pagehide/freeze/blur (cart, checkout incl. state/PIN/payment,
auth + all form drafts, route/scroll/search); resume on visible/focus/pageshow
(bfcache) retries pending order + uploads (in-flight guards, idempotency keys,
queue dedupe — no double charge/product). Battery saver/low power
(getBattery ≤20% unplugged or Save-Data): animations off, catalogue refresh
deferred, checkout/retries never deferred; WakeLock during checkout/upload.
2FA copy: OTP UI with one-time-code autofill + WebOTP, switch-app-safe,
5-min countdown persisted, code itself never saved. Screen lock/Face ID:
optional WebAuthn platform device lock after 60s away (local lock, password
fallback = logout; server auth unchanged). Headphones/devicechange, visual
viewport (banner/keyboard), notification-tap + background-sync resume via SW,
storage.persist() against eviction. SW cache v3 (removed deleted clerk.js
that broke install). Honest: WebAuthn lock is local-only, not server-verified
passkey login; OTP delivery still provider connect-required.


## Reel 6 — micro-interactions (@thedzianis DhLe7ZJpwJT, v3.4.0)
Arrow relay, letter roll, square fill, tracing outline, lift and tilt,
closing brackets, button becomes Sent, selection hop, plus to cross,
pen underline, cursor ring — all implemented on real controls, tested
in tests/micro-interactions.test.js, disabled under reduced-motion
and low-power/save-data. Cursor ring desktop fine-pointer only.
