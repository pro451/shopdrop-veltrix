# Shop Drop security

Honest first: **no system is 100% unhackable.** Shop Drop is hardened in depth
and monitored, so attacks are hard, limited, and visible in the audit log.

## Implemented
- Auth: scrypt password hashing, HMAC-signed expiring tokens, roles
  (admin/vendor/support/customer). Registration can never self-assign admin/vendor.
- Vendor isolation: vendors create products and touch orders only for their own
  `vendorId`, enforced server-side (tested).
- Input validation: NoSQL operator keys (`$where`), dotted keys and prototype
  pollution rejected; string/number bounds; body size cap 64 KB.
- XSS: all user text escaped in the frontend (`esc()`); CSP `default-src 'self'`,
  `frame-ancestors 'none'`, nosniff, DENY framing, HSTS, referrer/permissions policy.
- SQL injection: no SQL; Mongo queries use fixed shapes, never user-built operators.
- CSRF: state-changing API calls require `X-ShopDrop-CSRF: 1` custom header.
- CORS: origin allowlist via `ALLOWED_ORIGINS` env.
- Rate limiting: per-IP per-route (auth stricter).
- Price tampering: order totals recomputed from server-side prices (tested).
- Payment webhook: HMAC-SHA256 signature verified with timing-safe compare;
  unconfigured webhook returns 503, never trusts claims.
- Secrets: env only (`AUTH_SECRET`, `MONGODB_URI`, `PAYMENT_WEBHOOK_SECRET`),
  `.env.example` has placeholders, `.env` gitignored.
- Static allowlist: server.js/.env/package.json/traversal all 404 (tested).
- Audit log: register/login/order/vendor/product/status/webhook events,
  admin-only read endpoint.
- Aegis scan (aegis-trust-firewall@21.12.0): tool-surface drift ALLOW 100/100,
  payload inspection ALLOW 100/100. Evidence, not a guarantee.

## Pentest tests
`npm test` — 18/18 including traversal, CSRF, role escalation, vendor isolation,
price tampering, webhook forgery, token tamper, NoSQL injection.

## Operations (client launch)
- Backups: Atlas continuous backup or daily export + restore drill.
- Rotate secrets if leaked; least-privilege Mongo user; 2FA on GitHub/Vercel/Clerk.
- Keep dependencies updated; review audit log weekly; incident contact on WhatsApp.

## 14 Hindi security risks (2026-12-29, tests/hindi-security.test.js)
Admin route 401/403 all endpoints; IDOR order/invoice/cancel + seller product ownership; no keys in frontend/config; negative/zero/huge price+qty rejected; fake payment client flags ignored + forged webhook rejected; coupon admin-only, single-use per account, pct 0-90; admin signup/mass-assignment blocked; OTP wrong/reused fail; chatbot prompt-injection never promises/refunds/reveals; XSS escape+CSP; upload SVG/HTML/data-uri/huge/quote-breakout URLs rejected (SVG removed from allowed types, string-image bypass closed); .env/server/tests/maps not served; SQL/NoSQL/prototype injection fail safe; scrypt password hashing + brute lockout. 80/80 tests.
