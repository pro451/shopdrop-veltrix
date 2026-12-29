'use strict';
process.env.DATA_FILE='/tmp/shopdrop-test-shopdrop.test.json';
process.env.AUTH_SECRET='test-secret-long-random-value-for-tests-only';
process.env.PAYMENT_WEBHOOK_SECRET='webhook-test-secret';
const test=require('node:test'),assert=require('node:assert'),crypto=require('crypto');
const seed=require('./fixtures.js'),S=require('../store.js'),srv=require('../server.js');
test('app ships EMPTY — no seed/demo data',()=>{const data=require('../data.js');assert.equal(data.products.length,0);assert.equal(data.vendors.length,0);assert.equal(data.orders.length,0);assert.deepEqual(data.coupons,{});});
test('cart coupon shipping totals',()=>{const t=S.cartTotals([{productId:'p1',qty:3}],seed.products,seed.coupons.SHOP10);
 assert.equal(t.subtotal,147);assert.equal(t.discount,14.7);assert.equal(t.total,181.3);}); // India shipping 49
test('free shipping over ₹999 India',()=>{assert.equal(S.cartTotals([{productId:'p23',qty:4}],seed.products,null).shipping,0);});
test('commission payout',()=>{const c=S.commissionFor({items:[{price:100,qty:2}]},{commission:10});assert.equal(c.commission,20);assert.equal(c.payout,180);});
test('filter search category sort',()=>{assert.ok(S.filterProducts(seed.products,{search:'earbuds'}).length===1);
 assert.ok(S.filterProducts(seed.products,{category:'Grocery'}).every(p=>p.category==='Grocery'));});
test('NoSQL injection keys rejected',()=>{assert.throws(()=>srv.clean({$where:'1'}));assert.throws(()=>srv.clean({'a.b':1}));
 assert.throws(()=>srv.clean(JSON.parse('{"__proto__":{"x":1}}')));});
test('password hashing verify',()=>{const h=srv.hashPw('correct horse battery');assert.ok(srv.verifyPw('correct horse battery',h));assert.ok(!srv.verifyPw('wrong',h));});
test('token tamper rejected',()=>{const t=srv.sign({id:'u1',role:'customer'});
 const req={headers:{authorization:'Bearer '+t}};assert.equal(srv.auth(req).role,'customer');
 const bad={headers:{authorization:'Bearer '+t.slice(0,-2)+'xx'}};assert.equal(srv.auth(bad),null);});
/* HTTP pentest against real handler */
const http=require('http');
let base,server;
test.before(async()=>{srv._setDb({meta:{realApp:true},coupons:structuredClone(seed.coupons),vendors:structuredClone(seed.vendors),products:structuredClone(seed.products),orders:structuredClone(seed.orders),reviews:[],users:[{id:'u1',role:'customer',email:'u1@x.test'},{id:'u-v',role:'vendor',vendorId:'v2',email:'v@x.test'},{id:'u-a',role:'admin',email:'a@x.test'}],audit:[]});
 server=http.createServer(srv.handler);await new Promise(r=>server.listen(0,r));base='http://127.0.0.1:'+server.address().port;});
test.after(()=>server.close());
async function call(method,path,body,headers){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json','X-ShopDrop-CSRF':'1',...(headers||{})},body:body?JSON.stringify(body):undefined});
 return{status:r.status,json:await r.json().catch(()=>({})),headers:r.headers};}
test('health + security headers',async()=>{const r=await fetch(base+'/health');assert.equal(r.status,200);
 assert.ok(r.headers.get('content-security-policy').includes("frame-ancestors 'none'"));
 assert.equal(r.headers.get('x-content-type-options'),'nosniff');});
test('static traversal and source exposure blocked',async()=>{
 for(const p of ['/../server.js','/server.js','/.env','/package.json','/%2e%2e/server.js']){const r=await fetch(base+p);assert.equal(r.status,404,p);}});
test('CSRF header required for writes',async()=>{const r=await fetch(base+'/api/orders',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});assert.equal(r.status,403);});
test('register cannot self-assign admin — invite only',async()=>{const r=await call('POST','/api/auth/register',{name:'Eve',email:'eve@test.com',password:'long-password-1',role:'admin'});
 assert.equal(r.status,403);assert.equal(r.json.code,'admin-invite-only');});
test('order price tampering ignored — server prices',async()=>{const r=await call('POST','/api/orders',{customer:'A',phone:'1234567',address:'Doha',payment:'COD',items:[{productId:'p1',qty:1,price:1}],total:1});
 assert.equal(r.status,201);assert.equal(r.json.order.total,64);}); // 49+15 shipping
test('XSS payload stored as data, frontend escapes',async()=>{
 const reg=await call('POST','/api/auth/register',{name:'Eve',email:'eve2@test.com',password:'long-password-1',accountType:'seller',storeName:'<script>alert(1)</script>',city:'Doha'});
 assert.equal(reg.status,201);assert.equal(reg.json.vendor.status,'pending');const app=require('fs').readFileSync(__dirname+'/../app.js','utf8');assert.ok(app.includes('function esc'));});
test('vendor isolation: vendor cannot touch other vendor order',async()=>{
 const token=srv.sign({id:'u-v',role:'vendor',vendorId:'v2'});
 const r=await call('PATCH','/api/orders/SD-1001',{status:'Delivered'},{Authorization:'Bearer '+token});
 assert.equal(r.status,403);});
test('unauthenticated admin audit blocked',async()=>{const r=await call('GET','/api/admin/audit');assert.equal(r.status,403);});
test('payment webhook bad signature rejected, good accepted',async()=>{
 const payload=JSON.stringify({type:'payment.paid',orderId:'SD-1001'});
 let r=await fetch(base+'/api/payment/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-Payment-Signature':'deadbeef'},body:payload});
 assert.equal(r.status,401);
 const sig=crypto.createHmac('sha256','webhook-test-secret').update(payload).digest('hex');
 r=await fetch(base+'/api/payment/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-Payment-Signature':sig},body:payload});
 assert.equal(r.status,200);});
test('audit log records actions',async()=>{const token=srv.sign({id:'u-a',role:'admin'});
 const r=await call('GET','/api/admin/audit',null,{Authorization:'Bearer '+token});
 assert.equal(r.status,200);assert.ok(r.json.audit.length>0);});
