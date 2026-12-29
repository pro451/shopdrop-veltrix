'use strict';
/* Etsy-India commercial + legal audit (2026-12-29 reels). */
process.env.DATA_FILE='/tmp/shopdrop-test-india.json';
process.env.AUTH_SECRET='test-secret-india';
process.env.ADMIN_EMAIL='owner@india.test';
process.env.ADMIN_PASSWORD='owner-password-123';
const test=require('node:test'),assert=require('node:assert'),http=require('http'),
 fs=require('fs'),path=require('path');
const srv=require('../server.js'),C=require('../core.js');
let base,server,adminTok,sellerTok,vendorId,buyerTok,productId,orderId;
test.before(async()=>{srv._setDb(srv.freshDb());
 server=http.createServer(srv.handler);await new Promise(r=>server.listen(0,r));
 base='http://127.0.0.1:'+server.address().port;});
test.after(()=>server.close());
async function call(method,p,body,headers){const r=await fetch(base+p,{method,
 headers:{'Content-Type':'application/json','X-ShopDrop-CSRF':'1',...(headers||{})},
 body:body?JSON.stringify(body):undefined});
 return{status:r.status,json:await r.json().catch(()=>({}))};}
const auth=t=>({Authorization:'Bearer '+t});

test('setup: artisan seller + buyer, kids/parent + seller-adult rules',async()=>{
 adminTok=(await call('POST','/api/auth/login',{email:'owner@india.test',password:'owner-password-123'})).json.token;
 const kid=await call('POST','/api/auth/register',{name:'Kid',email:'kid@india.test',
  password:'long-password-1',accountType:'buyer',isMinor:true});
 assert.equal(kid.status,400);assert.equal(kid.json.code,'parent-consent-required');
 const kidSeller=await call('POST','/api/auth/register',{name:'Kid',email:'kids@india.test',
  password:'long-password-1',accountType:'seller',storeName:'Kid Store',city:'Pune',
  isMinor:true,parentConsent:true});
 assert.equal(kidSeller.status,400);assert.equal(kidSeller.json.code,'seller-adult-only');
 const s=await call('POST','/api/auth/register',{name:'Asha Artisan',email:'asha@india.test',
  password:'long-password-1',accountType:'seller',storeName:'Asha Handloom',city:'Pune',
  ageConfirmed:true,smsConsent:true});
 assert.equal(s.status,201);sellerTok=s.json.token;vendorId=s.json.vendor.id;
 await call('PATCH','/api/vendors/'+vendorId,{status:'approved'},auth(adminTok));
 const p=await call('POST','/api/products',{name:'Handwoven Scarf',category:'Textiles & Weaving',
  price:1180,stock:10,desc:'Handmade in Maharashtra'},auth(sellerTok));
 assert.equal(p.status,201);productId=p.json.product.id;
 const b=await call('POST','/api/auth/register',{name:'Buyer',email:'buyer@india.test',
  password:'long-password-1',accountType:'buyer',ageConfirmed:true});
 buyerTok=b.json.token;});

test('KYC/GST optional, validated, masked, never public',async()=>{
 const bad=await call('PATCH','/api/vendors/me/kyc',{gstin:'NOT-A-GSTIN'},auth(sellerTok));
 assert.equal(bad.status,400);
 const ok=await call('PATCH','/api/vendors/me/kyc',{state:'Maharashtra',
  gstin:'27ABCDE1234F1Z5',pan:'ABCDE1234F',upiId:'asha@okhdfc'},auth(sellerTok));
 assert.equal(ok.status,200);assert.equal(ok.json.kyc.panMasked,'••••234F');
 assert.ok(!JSON.stringify(ok.json).includes('ABCDE1234F'.slice(0,5)+'ABCDE'));
 const pub=await call('GET','/api/vendors');
 assert.ok(!JSON.stringify(pub.json).includes('ABCDE1234F'));
 assert.ok(!JSON.stringify(pub.json).includes('asha@okhdfc'));});

test('India checkout: state+PIN, UPI pending, INR, shipping ₹49',async()=>{
 const badPin=await call('POST','/api/orders',{customer:'B',phone:'9876543210',country:'IN',
  state:'Delhi',pin:'0123',address:'CP',payment:'upi',items:[{productId,qty:1}]},auth(buyerTok));
 assert.equal(badPin.status,400);assert.equal(badPin.json.code,'bad-pin');
 const o=await call('POST','/api/orders',{customer:'Buyer',phone:'9876543210',country:'IN',
  state:'Delhi',pin:'110001',address:'Connaught Place',payment:'upi',
  items:[{productId,qty:1}]},{...auth(buyerTok),'Idempotency-Key':'india-1'});
 assert.equal(o.status,201);orderId=o.json.order.id;
 assert.equal(o.json.order.currency,'INR');assert.equal(o.json.order.payment,'upi');
 assert.equal(o.json.order.paymentStatus,'pending');
 assert.equal(o.json.order.shippingMinor,0); // ₹1180 ≥ ₹999 free shipping
 assert.equal(o.json.payment.provider,'connect-required'); // Razorpay keys not set, honest
 const cod=await call('POST','/api/orders',{customer:'Buyer',phone:'9876543210',country:'IN',
  state:'Maharashtra',pin:'411001',address:'FC Road',payment:'COD',
  items:[{productId,qty:1}]},{...auth(buyerTok),'Idempotency-Key':'india-cod'});
 assert.equal(cod.json.order.status,'Placed');assert.equal(cod.json.order.paymentStatus,'cod');});

test('GST invoice: IGST inter-state, fees transparent, ownership RLS',async()=>{
 const inv=await call('GET','/api/orders/'+orderId+'/invoice',null,auth(buyerTok));
 assert.equal(inv.status,200);
 const v=inv.json.invoice.vendors[0];
 assert.equal(v.gstin,'27ABCDE1234F1Z5');
 assert.equal(v.gst.taxableMinor,100000);assert.equal(v.gst.igstMinor,18000); // MH -> Delhi
 assert.equal(v.fees.commissionMinor,11800);
 assert.equal(v.fees.gstOnCommissionMinor,2124);
 const stranger=await call('POST','/api/auth/register',{name:'S',email:'s@india.test',
  password:'long-password-1',accountType:'buyer',ageConfirmed:true});
 const denied=await call('GET','/api/orders/'+orderId+'/invoice',null,auth(stranger.json.token));
 assert.equal(denied.status,403); // RLS ownership
 const fees=await call('GET','/api/vendors/me/fees',null,auth(sellerTok));
 assert.equal(fees.json.example.sellerReceivesMinor,88200);});

test('spending cap server-enforced',async()=>{
 await call('PATCH','/api/me',{spendingCapMinor:10000},auth(buyerTok)); // ₹100 cap
 const o=await call('POST','/api/orders',{customer:'B',phone:'9876543210',country:'IN',
  state:'Delhi',pin:'110001',address:'CP',payment:'COD',items:[{productId,qty:1}]},
  {...auth(buyerTok),'Idempotency-Key':'cap-1'});
 assert.equal(o.status,409);assert.equal(o.json.code,'spending-cap');
 await call('PATCH','/api/me',{spendingCapMinor:null},auth(buyerTok));});

test('SMS consent required + STOP opt-out',async()=>{
 const no=await call('POST','/api/auth/otp/request',{phone:'+919876543210'});
 assert.equal(no.status,400);assert.equal(no.json.code,'sms-consent-required');
 await call('POST','/api/sms/optout',{phone:'+919876543210'});
 const stopped=await call('POST','/api/auth/otp/request',{phone:'+919876543210',smsConsent:true});
 assert.equal(stopped.status,403);assert.equal(stopped.json.code,'sms-opted-out');});

test('chatbot disclaimer, no promises; privacy export',async()=>{
 const bot=await call('POST','/api/chatbot',{message:'promise me a refund tomorrow'});
 assert.match(bot.json.reply,/cannot promise a refund/);
 assert.match(bot.json.disclaimer,/no promise/);
 assert.match(bot.json.disclaimer,/No face recognition/);
 const exp=await call('GET','/api/me/export',null,auth(buyerTok));
 assert.equal(exp.status,200);assert.ok(exp.json.orders.length>=2);});

test('frontend: no secret keys, self-host/system fonts, studio vs buyer, Hindi',()=>{
 const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,'..','styles.css'),'utf8');
 for(const src of[app,html,css]){
  assert.ok(!/rzp_(live|test)_|sk_live|PAYMENT_WEBHOOK_SECRET|CAPTCHA_SECRET/.test(src));
  assert.ok(!/fonts\.googleapis|fonts\.gstatic/.test(src),'no third-party fonts');}
 assert.ok(app.includes('Seller Studio')&&app.includes('Buyer Marketplace'));
 assert.ok(app.includes('हस्तनिर्मित')&&html.includes('Handmade'));
 assert.ok(html.includes('parent/guardian consents'));
 assert.ok(html.includes('Bot disclaimer'));
 assert.ok(css.includes('.studio'));});
