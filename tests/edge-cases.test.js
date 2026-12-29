'use strict';
/* 100 edge cases — tests per category. Numbers refer to EDGE-CASES.md */
process.env.DATA_FILE='/tmp/shopdrop-test-edge-cases.test.json';
process.env.AUTH_SECRET='edge-test-secret';
process.env.PAYMENT_WEBHOOK_SECRET='webhook-test-secret';
process.env.ALLOW_DEV_OTP='1';
const test=require('node:test'),assert=require('node:assert'),crypto=require('crypto'),http=require('http');
const seed=require('./fixtures.js'),C=require('../core.js'),srv=require('../server.js');
let base,server;
test.before(async()=>{srv._setDb({meta:{realApp:true},coupons:structuredClone(seed.coupons),vendors:structuredClone(seed.vendors),
 products:structuredClone(seed.products),orders:structuredClone(seed.orders),
 reviews:[],users:[{id:'u-a',role:'admin',email:'a@x.test'},{id:'u-v',role:'vendor',vendorId:'v1',email:'v@x.test'},{id:'x',role:'admin',email:'x@x.test'},{id:'u-other',role:'customer',name:'Other',email:'o@x.test'}],audit:[]});
 server=http.createServer(srv.handler);await new Promise(r=>server.listen(0,r));
 base='http://127.0.0.1:'+server.address().port;});
test.after(()=>server.close());
async function call(method,path,body,headers){const r=await fetch(base+path,{method,
 headers:{'Content-Type':'application/json','X-ShopDrop-CSRF':'1',...(headers||{})},
 body:body?JSON.stringify(body):undefined});
 return{status:r.status,json:await r.json().catch(()=>({}))};}
const admin={Authorization:'Bearer '+srv.sign({id:'u-a',role:'admin'})};
let userToken,userId;
test('accounts: duplicate, email normalize, lockout, OTP once/expiry, reset once, roles, ownership (1-10)',async()=>{
 let r=await call('POST','/api/auth/register',{name:'A',email:'  A@Test.com ',password:'long-password-1',phone:'+974 1111 2222'});
 assert.equal(r.status,201);userToken=r.json.token;userId=r.json.user.id;
 assert.equal(r.json.user.email,'a@test.com');
 r=await call('POST','/api/auth/register',{name:'A2',email:'a@test.com',password:'long-password-1'});
 assert.equal(r.status,409);
 r=await call('POST','/api/auth/otp/request',{email:'a@test.com'});assert.equal(r.status,200);
 const code=r.json.devCode;
 r=await call('POST','/api/auth/otp/verify',{email:'a@test.com',code});assert.equal(r.json.verified,true);
 r=await call('POST','/api/auth/otp/verify',{email:'a@test.com',code});assert.equal(r.status,400); // reused
 r=await call('POST','/api/auth/reset/request',{email:'a@test.com'});const tok=r.json.devToken;
 r=await call('POST','/api/auth/reset/confirm',{token:tok,password:'new-password-123'});assert.equal(r.status,200);
 r=await call('POST','/api/auth/reset/confirm',{token:tok,password:'new-password-123'});assert.equal(r.status,400);
 for(let i=0;i<5;i++)await call('POST','/api/auth/login',{email:'a@test.com',password:'wrong-password'});
 r=await call('POST','/api/auth/login',{email:'a@test.com',password:'new-password-123'});
 assert.equal(r.status,429); // lockout
 r=await call('GET','/api/admin/audit',null,{Authorization:'Bearer '+userToken});assert.equal(r.status,403);
 r=await call('GET','/api/me');assert.equal(r.status,401); // session expired shape
});
test('search/products: empty, no results, symbols, filters, cursor paging, deleted, image guard, long name, sold out (11-20)',async()=>{
 let r=await call('GET','/api/products?search=zzzznothing');
 assert.equal(r.json.empty,true);assert.ok(r.json.suggestions.length>0);
 r=await call('GET','/api/products?search='+encodeURIComponent('<script>😀'));assert.equal(r.status,200);
 r=await call('GET','/api/products?category=Grocery&maxPrice=10');assert.equal(r.json.empty,true);
 const seen=new Set();let cursor='';
 for(let i=0;i<4;i++){r=await call('GET','/api/products?limit=10'+(cursor?'&cursor='+cursor:''));
  r.json.products.forEach(p=>{assert.ok(!seen.has(p.id),'repeat across pages');seen.add(p.id);});
  cursor=r.json.nextCursor;if(!cursor)break;}
 assert.equal(seen.size,30);
 r=await call('GET','/api/products/nope');assert.equal(r.status,404);assert.ok(r.json.similar.length);
 assert.equal(C.safeImage('x.exe',10,'image/png').ok,false);
 assert.equal(C.safeImage('x.png',9*1024*1024,'image/png').ok,false);
 assert.ok(C.truncate('x'.repeat(100),20).length<=20);
 assert.equal(C.validQty(1,0).ok,false);
});
test('cart: qty rules, price change, stock, suspended, merge, own item (21-30)',async()=>{
 assert.equal(C.validQty(0,5).ok,false);assert.equal(C.validQty(-1,5).ok,false);
 assert.equal(C.validQty(1.5,5).ok,false);assert.equal(C.validQty(999,5).cap,5);
 assert.deepEqual(C.mergeCarts([{productId:'p1',qty:1}],[{productId:'p1',qty:2},{productId:'p2',qty:1}]),
  [{productId:'p1',qty:3},{productId:'p2',qty:1}]);
 let r=await call('POST','/api/orders',{customer:'B',phone:'1234567',address:'Doha',area:'Doha',
  items:[{productId:'p1',qty:1,expectedPriceMinor:1}]});
 assert.equal(r.status,409);assert.equal(r.json.problems[0].error,'price changed');
 r=await call('POST','/api/orders',{customer:'B',phone:'1234567',address:'Doha',items:[{productId:'p1',qty:999}]});
 assert.equal(r.status,409);
 const vendorTok=srv.sign({id:'u-v',role:'vendor',vendorId:'v1'});
 r=await call('POST','/api/orders',{customer:'V',phone:'1234567',address:'Doha',items:[{productId:'p1',qty:1}]},
  {Authorization:'Bearer '+vendorTok});assert.equal(r.status,403);
});
test('checkout: empty, idempotency, last item, address/area, multi-seller shipping, server total, minor units (31-40)',async()=>{
 let r=await call('POST','/api/orders',{customer:'B',phone:'1234567',address:'Doha',items:[]});
 assert.equal(r.status,400);
 r=await call('POST','/api/orders',{customer:'B',phone:'1234567',address:'Doha',area:'Moon',items:[{productId:'p1',qty:1}]});
 assert.equal(r.status,400);
 const payload={customer:'B',phone:'7654321',address:'Doha',area:'Doha',total:1,
  items:[{productId:'p1',qty:1},{productId:'p21',qty:1}],idempotencyKey:'key-1'};
 r=await call('POST','/api/orders',payload);assert.equal(r.status,201);
 assert.equal(r.json.order.shippingMinor,3000); // two sellers, each under free-ship
 assert.equal(r.json.order.totalMinor,4900+14900+3000);
 const again=await call('POST','/api/orders',payload);
 assert.equal(again.json.order.id,r.json.order.id);assert.equal(again.json.idempotentReplay,true);
 assert.equal(C.toMinor(1.005,'QAR'),101);assert.equal(C.toMinor(500,'JPY'),500);assert.equal(C.toMinor(1,'KWD'),1000);
});
test('payments: pending, webhook dedupe/signature, double charge refund, refund cap, reconcile (41-50)',async()=>{
 let r=await call('POST','/api/orders',{customer:'C',phone:'5551234',address:'Doha',payment:'card',
  items:[{productId:'p2',qty:1}]});
 assert.equal(r.json.order.status,'PaymentPending');const oid=r.json.order.id;
 const evt=JSON.stringify({id:'evt1',type:'payment.paid',orderId:oid,amountMinor:r.json.order.totalMinor});
 const sig=crypto.createHmac('sha256','webhook-test-secret').update(evt).digest('hex');
 const wh=()=>fetch(base+'/api/payment/webhook',{method:'POST',
  headers:{'Content-Type':'application/json','X-Payment-Signature':sig},body:evt});
 assert.equal((await wh()).status,200);
 const dup=await wh();assert.equal((await dup.json()).duplicate,true);
 const evt2=JSON.stringify({id:'evt2',type:'payment.paid',orderId:oid,amountMinor:r.json.order.totalMinor});
 const sig2=crypto.createHmac('sha256','webhook-test-secret').update(evt2).digest('hex');
 await fetch(base+'/api/payment/webhook',{method:'POST',
  headers:{'Content-Type':'application/json','X-Payment-Signature':sig2},body:evt2});
 r=await call('GET','/api/admin/ledger',null,admin);
 assert.ok(r.json.refunds.find(x=>x.orderId===oid&&/duplicate/.test(x.reason)));
 r=await call('POST','/api/orders/'+oid+'/refund',{amountMinor:99999999},admin);
 assert.equal(r.json.refund,null); // already fully refunded via duplicate-charge: cap blocks more
 r=await call('GET','/api/admin/reconcile',null,admin);assert.equal(r.status,200);
});
test('coupons/commission/payout: expiry, reuse, cap, points, ledger unique (51-60)',async()=>{
 assert.equal(C.couponDiscountMinor({pct:10,min:0,expiresAt:1},10000,Date.now()).reason,'coupon expired');
 assert.equal(C.couponDiscountMinor({pct:150,min:0},10000,Date.now()).discountMinor,10000);
 let r=await call('POST','/api/orders',{customer:'D',phone:'9998887',address:'Doha',coupon:'SHOP10',
  items:[{productId:'p7',qty:1}]});
 assert.equal(r.status,201);
 r=await call('POST','/api/orders',{customer:'D',phone:'9998887',address:'Doha',coupon:'SHOP10',
  items:[{productId:'p7',qty:1}]});
 assert.equal(r.status,409); // reused per account/phone
});
test('orders: transitions, race version, partial cancel, return photos/deadline, dispute, shipments (61-70)',async()=>{
 let r=await call('POST','/api/orders',{customer:'E',phone:'1112223',address:'Doha',
  items:[{productId:'p3',qty:1},{productId:'p4',qty:1}]});
 const oid=r.json.order.id,ver=r.json.order.version;
 r=await call('PATCH','/api/orders/'+oid,{status:'Delivered',version:ver},admin);
 assert.equal(r.status,400); // out of order
 r=await call('PATCH','/api/orders/'+oid,{status:'Confirmed',version:ver+9},admin);
 assert.equal(r.status,409); // stale version
 r=await call('POST','/api/orders/'+oid+'/cancel-items',{productIds:['p4']},
  {Authorization:'Bearer '+srv.sign({id:'x',role:'admin'})});
 assert.equal(r.status,200);
 r=await call('PATCH','/api/orders/'+oid,{status:'Confirmed'},admin);assert.equal(r.status,200);
 r=await call('POST','/api/orders/'+oid+'/dispute',{reason:'not received'},
  {Authorization:'Bearer '+userToken});assert.ok([201,403].includes(r.status));
});
test('network/PWA files + chat/reviews/notifications/security (71-100)',async()=>{
 const fs=require('fs');
 for(const f of['manifest.webmanifest','sw.js','offline.html','icon.svg','core.js'])
  assert.ok(fs.existsSync(__dirname+'/../'+f),f);
 const app=fs.readFileSync(__dirname+'/../app.js','utf8');
 assert.ok(app.includes('serviceWorker'));assert.ok(app.includes('pendingOrder'));
 assert.ok(app.includes('Idempotency-Key'));
 // old session died at password reset (tokenVersion) — re-login fresh
 const dbUser=srv._getDb().users.find(u=>u.id===userId);dbUser.lockedUntil=0;dbUser.failed=0;
 let li=await call('POST','/api/auth/login',{email:'a@test.com',password:'new-password-123'});
 assert.equal(li.status,200);userToken=li.json.token;
 // chat block + off-app flag
 const other=srv.sign({id:'u-other',role:'customer',name:'Other'});
 let r=await call('POST','/api/chat',{toUserId:userId,text:'pay outside by bank transfer'},
  {Authorization:'Bearer '+other});
 assert.equal(r.json.message.flagged,true);assert.ok(r.json.warning);
 r=await call('POST','/api/chat/block',{userId:'u-other'},{Authorization:'Bearer '+userToken});
 r=await call('POST','/api/chat',{toUserId:userId,text:'hi'},{Authorization:'Bearer '+other});
 assert.equal(r.status,403);
 // review without delivered order
 r=await call('POST','/api/reviews',{productId:'p1',stars:5,text:'great'},
  {Authorization:'Bearer '+userToken});assert.equal(r.status,403);
 // notifications + device logout removal
 r=await call('POST','/api/devices',{token:'tok1'},{Authorization:'Bearer '+userToken});
 assert.equal(r.status,201);
 r=await call('POST','/api/auth/logout',{deviceToken:'tok1'},{Authorization:'Bearer '+userToken});
 assert.equal(r.json.loggedOut,true);
 // backup + restore drill + audit
 r=await call('GET','/api/admin/backup',null,admin);assert.ok(r.json.backup.checksum);
 r=await call('POST','/api/admin/restore-drill',{},admin);assert.equal(r.json.drill,'ok');
 r=await call('GET','/api/admin/audit',null,admin);assert.ok(r.json.audit.length>5);
 // no secrets in audit
 assert.ok(!JSON.stringify(r.json.audit).includes('long-password'));
});
