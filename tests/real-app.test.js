'use strict';
/* Real app: empty marketplace, separate buyer/seller signup, seller approval,
   admin invite-only / env-seeded by Veltrix. */
process.env.DATA_FILE='/tmp/shopdrop-test-real-app.test.json';
process.env.AUTH_SECRET='test-secret-real-app';
process.env.ADMIN_EMAIL='owner@shopdrop.test';
process.env.ADMIN_PASSWORD='owner-password-123';
const test=require('node:test'),assert=require('node:assert'),http=require('http');
const srv=require('../server.js');
let base,server;
test.before(async()=>{srv._setDb(srv.freshDb());
 server=http.createServer(srv.handler);await new Promise(r=>server.listen(0,r));
 base='http://127.0.0.1:'+server.address().port;});
test.after(()=>server.close());
async function call(method,path,body,headers){const r=await fetch(base+path,{method,
 headers:{'Content-Type':'application/json','X-ShopDrop-CSRF':'1',...(headers||{})},
 body:body?JSON.stringify(body):undefined});
 return{status:r.status,json:await r.json().catch(()=>({}))};}
const auth=t=>({Authorization:'Bearer '+t});
let buyerTok,sellerTok,sellerVendorId,adminTok;

test('marketplace starts EMPTY: no products/vendors/orders/coupons',async()=>{
 const h=await call('GET','/health');
 assert.equal(h.json.products,0);assert.equal(h.json.vendors,0);assert.equal(h.json.orders,0);
 assert.equal(h.json.empty,true);assert.equal(h.json.version,'3.3.0');
 const p=await call('GET','/api/products');
 assert.deepEqual(p.json.products,[]);assert.deepEqual(p.json.vendors,[]);assert.equal(p.json.empty,true);
 const db=srv._getDb();assert.deepEqual(db.coupons,{});assert.equal(db.reviews.length,0);});

test('old demo seed is purged from an existing DB',()=>{
 const d=srv.normalizeDb({vendors:[{id:'v1',name:'Doha Daily Goods',status:'approved'},{id:'v-real',name:'Real',status:'approved'}],
  products:[{id:'p1',vendorId:'v1',price:49,stock:5},{id:'p-real',vendorId:'v-real',price:10,stock:1}],
  orders:[{id:'SD-1001',total:113,items:[]}],reviews:[{id:'r1'}],
  coupons:{SHOP10:{code:'SHOP10'}},users:[],audit:[]});
 assert.deepEqual(d.vendors.map(v=>v.id),['v-real']);
 assert.deepEqual(d.products.map(p=>p.id),['p-real']);
 assert.equal(d.orders.length,0);assert.equal(d.reviews.length,0);assert.deepEqual(d.coupons,{});
 assert.equal(d.meta.realApp,true);});

test('buyer signup is separate and cannot add products',async()=>{
 const r=await call('POST','/api/auth/register',{name:'Buyer One',email:'buyer@test.com',
  password:'long-password-1',accountType:'buyer'});
 assert.equal(r.status,201);assert.equal(r.json.user.role,'customer');
 assert.equal(r.json.user.accountType,'buyer');buyerTok=r.json.token;
 const p=await call('POST','/api/products',{name:'X',category:'Home',price:10,stock:1},auth(buyerTok));
 assert.equal(p.status,403);});

test('seller signup creates PENDING store; products blocked until approval',async()=>{
 const r=await call('POST','/api/auth/register',{name:'Seller One',email:'seller@test.com',
  password:'long-password-1',accountType:'seller',storeName:'Real Store',city:'Doha',tagline:'Real goods'});
 assert.equal(r.status,201);assert.equal(r.json.user.role,'vendor');
 assert.equal(r.json.user.accountType,'seller');assert.equal(r.json.user.vendorStatus,'pending');
 assert.equal(r.json.vendor.status,'pending');sellerTok=r.json.token;sellerVendorId=r.json.vendor.id;
 const p=await call('POST','/api/products',{name:'Early',category:'Home',price:10,stock:1},auth(sellerTok));
 assert.equal(p.status,403);assert.equal(p.json.code,'seller-not-approved');
 const list=await call('GET','/api/products');assert.equal(list.json.products.length,0);
 const shops=await call('GET','/api/vendors');assert.equal(shops.json.vendors.length,0);});

test('nobody can register as admin/support (403 invite-only)',async()=>{
 for(const role of['admin','support']){
  const r=await call('POST','/api/auth/register',{name:'Eve',email:'eve-'+role+'@test.com',
   password:'long-password-1',role});
  assert.equal(r.status,403);assert.equal(r.json.code,'admin-invite-only');}
 const r2=await call('POST','/api/auth/register',{name:'Eve',email:'eve2@test.com',
  password:'long-password-1',accountType:'admin',inviteToken:'fake-token'});
 assert.equal(r2.status,403);});

test('admin exists only via Veltrix env seed; approves seller; product goes live',async()=>{
 const login=await call('POST','/api/auth/login',{email:'owner@shopdrop.test',password:'owner-password-123'});
 assert.equal(login.status,200);assert.equal(login.json.user.role,'admin');adminTok=login.json.token;
 const ap=await call('PATCH','/api/vendors/'+sellerVendorId,{status:'approved'},auth(adminTok));
 assert.equal(ap.status,200);assert.equal(ap.json.vendor.status,'approved');
 const me=await call('GET','/api/me',null,auth(sellerTok));
 assert.equal(me.json.user.vendorStatus,'approved');
 const p=await call('POST','/api/products',{name:'Real Dates 1kg',category:'Grocery',price:49,stock:10,desc:'First real product'},auth(sellerTok));
 assert.equal(p.status,201);
 const list=await call('GET','/api/products');
 assert.equal(list.json.products.length,1);assert.equal(list.json.products[0].name,'Real Dates 1kg');
 assert.equal(list.json.vendors.length,1);assert.equal(list.json.empty,false);});

test('admin invite creates support once; reuse and non-admin invite rejected',async()=>{
 const inv=await call('POST','/api/admin/invite',{role:'support'},auth(adminTok));
 assert.equal(inv.status,201);assert.ok(inv.json.inviteToken);
 const reg=await call('POST','/api/auth/register',{name:'Helper',email:'helper@test.com',
  password:'long-password-1',accountType:'support',inviteToken:inv.json.inviteToken});
 assert.equal(reg.status,201);assert.equal(reg.json.user.role,'support');
 const reuse=await call('POST','/api/auth/register',{name:'Helper2',email:'helper2@test.com',
  password:'long-password-1',accountType:'admin',inviteToken:inv.json.inviteToken});
 assert.equal(reuse.status,403);
 const no=await call('POST','/api/admin/invite',{role:'admin'},auth(buyerTok));
 assert.equal(no.status,403);});

test('coupons are admin-created only (no seed coupons)',async()=>{
 const bad=await call('POST','/api/admin/coupons',{code:'HACK10',pct:10},auth(buyerTok));
 assert.equal(bad.status,403);
 const ok=await call('POST','/api/admin/coupons',{code:'WELCOME10',pct:10,min:50},auth(adminTok));
 assert.equal(ok.status,201);assert.equal(ok.json.coupon.code,'WELCOME10');});
