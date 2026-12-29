# Shop Drop — full multi-vendor marketplace app

By Hanshik Raj Nagula, Founder of Veltrix Solutions.

Full app (100 edge cases, see EDGE-CASES.md): PWA installable, accounts/OTP/reset, server cart, idempotent checkout with stock reservation, payments/refunds, coupons/points, payouts ledger, shipments/returns/disputes, chat block/report, reviews, notifications, audit/backup. Starter catalogue: storefront (30 seed products, search/filters/wishlist/cart/coupons),
checkout COD or payment link, vendor registration/storefronts/products/orders/commission
& payouts, admin dashboard (3 team roles), order tracking, returns, reviews,
WhatsApp chat button, legal pages, logo.

## Run
```bash
npm test
AUTH_SECRET=<long-random> npm start   # http://localhost:8790
```
GitHub Pages serves the PWA shell; full features need the backend (Vercel). Backend: Node stdlib server,
MongoDB Atlas when `MONGODB_URI` is set, local JSON otherwise. Vercel-ready
(`vercel.json` + `api/index.js`). Clerk sign-in buttons (GitHub/Google/email);
production needs its own Clerk app key.

## Before client launch (honest checklist)
- Replace starter vendors/products/prices with the client's real catalogue.
- Set real WhatsApp number, payment-link provider + webhook secret, domain.
- Create production Clerk app; set `AUTH_SECRET`, `MONGODB_URI` in Vercel env.
- Backups: enable Atlas backups / scheduled export; test restore.
- Legal pages are templates — client should have them reviewed.

Security: see SECURITY.md. No system is 100% unhackable.
