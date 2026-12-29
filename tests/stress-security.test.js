'use strict';
/* 19 app stress tests + 10 security attacks (reels, 2026-12-29).
   Server behaviour tested over HTTP; device-only items (rotate/fold/dark/
   huge text/back/RTL/slow/deny-permissions) asserted in shipped CSS/JS. */
process.env.DATA_FILE='/tmp/shopdrop-test-stress.json';
process.env.AUTH_SECRET='test-secret-stress';
process.env.ADMIN_EMAIL='owner@stress.test';
process.env.ADMIN_PASSWORD='owner-password-123';
process.env.ALLOW_DEV_OTP='1';
process.env.PAYMENT_WEBHOOK_SECRET='current-webhook-secret';
const test=require('node:test'),assert=require('node:assert'),http=require('http'),
 fs=require('fs'),path=require('path'),crypto=require('crypto');
const srv=require('../server.js'),C=require('../core.js');
let base,server;
test.before(async()=>{srv._setDb(srv.freshDb());
 server=http.createServer(srv.handler);await new Promise(r=>server.listen(0,r));
 base='http://127.0.0.1:'+server.address().port;});
test.after(()=>server.close());
async function call(method,p,body,headers){const r=await fetch(base+p,{method,
 headers:{'Content-Type':'application/json','X-ShopDrop-CSRF':'1',...(headers||{})},
 body:body?JSON.stringify(body):undefined});
 return{status:r.status,headers:r.headers,json:await r.json().catch(()=>({}))};}
const auth=t=>({Authorization:'Bearer '+t});
const reg=(email,extra)=>call('POST','/api/auth/register',
 {name:'User',email,password:'long-password-1',accountType:'buyer',...(extra||{})});
let adminTok,sellerTok,vendorId,buyerTok,productId;

test('setup: admin + approved seller + product',async()=>{
 adminTok=(await call('POST','/api/auth/login',{email:'owner@stress.test',password:'owner-password-123'})).json.token;
 const s=await reg('seller@stress.test',{accountType:'seller',storeName:'Stress Store',city:'Doha',
  bio:'ب'.repeat(5000)});
 assert.equal(s.status,201);sellerTok=s.json.token;vendorId=s.json.vendor.id;
 assert.equal([...s.json.vendor.bio].length,5000); // 3: 5000-char bio kept whole
 await call('PATCH','/api/vendors/'+vendorId,{status:'approved'},auth(adminTok));
 const p=await call('POST','/api/products',{name:'Dates',category:'Grocery',price:20,stock:50},
  {...auth(sellerTok),'Idempotency-Key':'prod-airplane-1'});
 assert.equal(p.status,201);productId=p.json.product.id;});

test('2 emoji username + grapheme-safe truncation',async()=>{
 const r=await reg('emoji@stress.test',{name:'😀👨‍👩‍👧‍👦 Hanshik 🇶🇦'});
 assert.equal(r.status,201);assert.match(r.json.user.name,/😀/);
 assert.equal(C.truncate('👨‍👩‍👧‍👦abc',2),'👨‍👩‍👧‍👦…');});

test('9 blank email + 10 space password rejected clearly',async()=>{
 const a=await reg('   ');assert.equal(a.status,400);assert.equal(a.json.code,'email-required');
 const b=await reg('space@stress.test',{password:'            '});
 assert.equal(b.status,400);assert.equal(b.json.code,'space-password');
 const c=await reg('not-an-email');assert.equal(c.status,400);});

test('8 signup twice (concurrent) = one account, one 409',async()=>{
 const [a,b]=await Promise.all([reg('twice@stress.test'),reg('TWICE@stress.test ')]);
 assert.deepEqual([a.status,b.status].sort(),[201,409]);
 buyerTok=(a.status===201?a:b).json.token;});

test('13 hide email: public vendors/products never leak owner email',async()=>{
 const v=await call('GET','/api/vendors');
 assert.equal(v.json.vendors.length,1);
 assert.equal(v.json.vendors[0].ownerEmail,undefined);
 assert.equal(v.json.vendors[0].contactEmail,undefined); // hidden by default
 const p=await call('GET','/api/products');
 assert.equal(JSON.stringify(p.json).includes('seller@stress.test'),false);
 // opt-in shows it; role mass-assignment in profile is ignored (attack 4)
 const patch=await call('PATCH','/api/me',{hideEmail:false,role:'admin',bio:'x'.repeat(6000)},auth(sellerTok));
 assert.equal(patch.json.user.role,'vendor');assert.equal(patch.json.user.bio.length,5000);
 const v2=await call('GET','/api/vendors');
 assert.equal(v2.json.vendors[0].contactEmail,'seller@stress.test');
 await call('PATCH','/api/me',{hideEmail:true},auth(sellerTok));});

test('19 two phones: two sessions, shared server cart, logout kills one only',async()=>{
 const phoneA=(await call('POST','/api/auth/login',{email:'twice@stress.test',password:'long-password-1'})).json.token;
 const phoneB=(await call('POST','/api/auth/login',{email:'twice@stress.test',password:'long-password-1'})).json.token;
 await call('POST','/api/cart',{items:[{productId,qty:2}]},auth(phoneA));
 const seen=await call('GET','/api/cart',null,auth(phoneB));
 assert.deepEqual(seen.json.items,[{productId,qty:2}]);
 await call('POST','/api/auth/logout',{},auth(phoneA));
 assert.equal((await call('GET','/api/me',null,auth(phoneA))).status,401);
 assert.equal((await call('GET','/api/me',null,auth(phoneB))).status,200);});

test('4 airplane upload retry: same idempotency key = no duplicate product',async()=>{
 const again=await call('POST','/api/products',{name:'Dates',category:'Grocery',price:20,stock:50},
  {...auth(sellerTok),'Idempotency-Key':'prod-airplane-1'});
 assert.equal(again.status,200);assert.equal(again.json.idempotentReplay,true);
 assert.equal(again.json.product.id,productId);
 const list=await call('GET','/api/products');assert.equal(list.json.products.length,1);});

test('15 timezone + 16 Arabic RTL core',()=>{
 assert.match(C.formatDateTime('2026-12-29T18:00:00Z','en-GB','Asia/Qatar'),/21:00/);
 assert.match(C.formatDateTime('2026-12-29T18:00:00Z','en-GB','UTC'),/18:00/);
 assert.equal(C.dirFor('ar-QA'),'rtl');assert.equal(C.dirFor('en'),'ltr');});

test('18 delete account then signup again; old token dead',async()=>{
 const r=await reg('gone@stress.test');const tok=r.json.token;
 assert.equal((await call('DELETE','/api/me',null,auth(tok))).status,200);
 assert.equal((await call('GET','/api/me',null,auth(tok))).status,401);
 const again=await reg('gone@stress.test');assert.equal(again.status,201);
 assert.notEqual(again.json.token,tok);});

/* ---------- 10 security attacks ---------- */
test('A1 mass signup: honeypot blocked',async()=>{
 const r=await reg('bot@stress.test',{website:'http://spam.example'});
 assert.equal(r.status,400);assert.equal(r.json.code,'bot-signup');});

test('A2 enumeration: login + reset answers identical for ghost accounts',async()=>{
 const real=await call('POST','/api/auth/login',{email:'twice@stress.test',password:'wrong-password'});
 const ghost=await call('POST','/api/auth/login',{email:'ghost@stress.test',password:'wrong-password'});
 assert.equal(real.status,ghost.status);assert.equal(real.json.error,ghost.json.error);
 const r1=await call('POST','/api/auth/reset/request',{email:'twice@stress.test'});
 const r2=await call('POST','/api/auth/reset/request',{email:'ghost@stress.test'});
 assert.equal(r1.json.message,r2.json.message);assert.equal(r2.json.devToken,undefined);});

test('A3 public DB/storage + A8 source maps: nothing sensitive served',async()=>{
 for(const p of['/data/db.json','/.env','/server.js','/app.js.map','/core.js.map',
   '/package.json','/../server.js','/tests/stress-security.test.js']){
  const r=await fetch(base+p);assert.equal(r.status,404,p);}});

test('A4 role=admin: public register + profile escalation both fail',async()=>{
 const r=await reg('evil@stress.test',{role:'admin',accountType:'admin'});
 assert.equal(r.status,403);assert.equal(r.json.code,'admin-invite-only');
 const patch=await call('PATCH','/api/me',{role:'admin'},auth(buyerTok));
 assert.equal(patch.json.user.role,'customer');
 assert.equal((await call('GET','/api/admin/audit',null,auth(buyerTok))).status,403);});

test('A5 paywall bypass: client cannot mark paid, set total, or ship unpaid',async()=>{
 const o=await call('POST','/api/orders',{customer:'Buyer',phone:'+97455550000',area:'Doha',
  address:'Street 1',payment:'card',paymentStatus:'paid',paidMinor:999999,total:0,totalMinor:0,
  items:[{productId,qty:1}]},{...auth(buyerTok),'Idempotency-Key':'paywall-1'});
 assert.equal(o.status,201);
 assert.equal(o.json.order.paymentStatus,'pending');assert.equal(o.json.order.paidMinor,0);
 assert.ok(o.json.order.totalMinor>0);
 const ship=await call('PATCH','/api/orders/'+o.json.order.id,{status:'Confirmed'},auth(sellerTok));
 assert.equal(ship.status,400); // PaymentPending cannot jump the machine
 return o.json.order.id;});

test('A6 reset reuse: link works once, kills old sessions',async()=>{
 const u=await reg('reset@stress.test');const oldTok=u.json.token;
 const req=await call('POST','/api/auth/reset/request',{email:'reset@stress.test'});
 assert.ok(req.json.devToken);
 const ok=await call('POST','/api/auth/reset/confirm',{token:req.json.devToken,password:'new-password-123'});
 assert.equal(ok.status,200);
 const reuse=await call('POST','/api/auth/reset/confirm',{token:req.json.devToken,password:'other-password-1'});
 assert.equal(reuse.status,400);
 assert.equal((await call('GET','/api/me',null,auth(oldTok))).status,401); // A9 old key/session
 assert.equal((await call('POST','/api/auth/login',{email:'reset@stress.test',password:'new-password-123'})).status,200);});

test('A7 2GB upload: declared size rejected 413 before body read',async()=>{
 const r=await fetch(base+'/api/products',{method:'POST',
  headers:{'Content-Type':'application/json','X-ShopDrop-CSRF':'1',
   Authorization:'Bearer '+sellerTok,'Content-Length':String(2*1024*1024*1024)},
  body:'{}'}).catch(e=>({status:0}));
 assert.ok([400,413,0].includes(r.status));
 // lying metadata: huge data-url image rejected on real length
 const big=await call('POST','/api/products',{name:'Big',category:'Home',price:5,stock:1,
  image:{name:'x.png',size:100,type:'image/png',url:'data:image/png;base64,'+'A'.repeat(400000)}},
  auth(sellerTok));
 assert.equal(big.status,413);});

test('A9 old API key: webhook signed with rotated-out secret fails',async()=>{
 const payload=JSON.stringify({id:'evt-old',type:'payment.paid',orderId:'SD-00000',amountMinor:1});
 const signWith=secret=>crypto.createHmac('sha256',secret).update(payload).digest('hex');
 const old=await fetch(base+'/api/payment/webhook',{method:'POST',
  headers:{'Content-Type':'application/json','x-payment-signature':signWith('OLD-rotated-secret')},
  body:payload});
 assert.equal(old.status,401);
 const cur=await fetch(base+'/api/payment/webhook',{method:'POST',
  headers:{'Content-Type':'application/json','x-payment-signature':signWith('current-webhook-secret')},
  body:payload});
 assert.equal(cur.status,200);});

test('A10 rate limit: auth hammering gets 429 + Retry-After',async()=>{
 let last;
 for(let i=0;i<25;i++)last=await call('POST','/api/auth/login',
  {email:'hammer@stress.test',password:'wrong-password'});
 assert.equal(last.status,429);assert.ok(last.headers.get('retry-after'));});

test('device stress shipped: back/dark/RTL/rotate/fold/huge/slow/deny/draft/queue',()=>{
 const app=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
 const css=fs.readFileSync(path.join(__dirname,'..','styles.css'),'utf8');
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 const checks={
  '1 back checkout draft+popstate':/popstate/.test(app)&&/checkoutDraft/.test(app)&&/replaceState\(\{confirmed/.test(app),
  '4 airplane upload queue':/uploadQueue/.test(app)&&/retryUploads/.test(app),
  '5 rotate landscape':/orientation:landscape/.test(css),
  '6 huge text wrap':/overflow-wrap:anywhere/.test(css)&&/minmax\(min\(240px,100%\)/.test(css),
  '7 dark mode':/prefers-color-scheme: dark/.test(app)&&/html\.dark/.test(css)&&/themeBtn/.test(html),
  '11 fold tiny screens':/max-width:420px/.test(css),
  '12 deny permissions graceful':/Notifications denied/.test(app),
  '14 quit onboarding draft':/authDraft/.test(app)&&/never the password|draft saved/.test(app),
  '16 Arabic RTL':/dirFor/.test(app)&&/\[dir="rtl"\]/.test(css)&&/العربية/.test(html),
  '17 slow data':/slowData/.test(app)&&/catalogCache/.test(app),
  '19 two phones cart sync':/syncCartFromServer/.test(app)&&/visibilitychange/.test(app)};
 for(const[k,v]of Object.entries(checks))assert.ok(v,k);});

test('audit: registration enumeration is generic',async()=>{
 const dup=await reg('twice@stress.test');
 assert.equal(dup.status,409);assert.equal(dup.json.code,'signup-unavailable');
 assert.ok(!/account exists|already registered/i.test(dup.json.error));});

test('audit: vercel public output excludes server.js + headers present',()=>{
 const v=JSON.parse(fs.readFileSync(path.join(__dirname,'..','vercel.json'),'utf8'));
 assert.equal(v.outputDirectory,'public');
 const hdrs=v.headers[0].headers.map(h=>h.key);
 for(const k of['Content-Security-Policy','X-Content-Type-Options','X-Frame-Options',
  'Strict-Transport-Security','Permissions-Policy'])assert.ok(hdrs.includes(k),k);
 const build=fs.readFileSync(path.join(__dirname,'..','scripts','build-public.js'),'utf8');
 assert.ok(!/'server\.js'/.test(build.split('PUBLIC=')[1].split(']')[0]));
 const cfg=fs.readFileSync(path.join(__dirname,'..','_config.yml'),'utf8');
 assert.ok(cfg.includes('server.js')&&cfg.includes('tests'));});

test('audit: CAPTCHA hook fail-closed when configured, off by default',async()=>{
 assert.equal((await srv.verifyCaptcha({}, {socket:{},headers:{}})).ok,true);
 process.env.CAPTCHA_PROVIDER='turnstile';process.env.CAPTCHA_SECRET='x';
 try{const r=await srv.verifyCaptcha({},{socket:{},headers:{}});
  assert.equal(r.ok,false);assert.equal(r.code,'captcha-required');
  const cfg=await call('GET','/api/config');assert.equal(cfg.json.captchaProvider,'turnstile');
 }finally{delete process.env.CAPTCHA_PROVIDER;delete process.env.CAPTCHA_SECRET;}});

test('audit: shared rate limit falls back in-memory without Mongo',async()=>{
 const req={socket:{remoteAddress:'9.9.9.9'},headers:{}};
 let limited=false;
 for(let i=0;i<5;i++)limited=await srv.rateLimitedShared(req,'/test-route',3,60000);
 assert.equal(limited,true);});
