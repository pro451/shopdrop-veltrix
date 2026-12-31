'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const C=require('../core.js');const root=path.join(__dirname,'..');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
const css=fs.readFileSync(path.join(root,'styles.css'),'utf8');

test('battery saver / low power policy',()=>{
 assert.equal(C.interruptionPolicy({level:.15,charging:false}).lowPower,true);
 assert.equal(C.interruptionPolicy({level:.15,charging:true}).lowPower,false);
 assert.equal(C.interruptionPolicy({level:.9,saveData:true}).lowPower,true);
 assert.equal(C.interruptionPolicy({hidden:true}).deferRefresh,true);
 assert.equal(C.interruptionPolicy({effectiveType:'2g'}).timeoutMs,30000);});
test('screen lock threshold',()=>{
 assert.equal(C.shouldLock({enabled:true,hiddenAt:0,now:61000}),true);
 assert.equal(C.shouldLock({enabled:true,hiddenAt:0,now:30000}),false);
 assert.equal(C.shouldLock({enabled:false,hiddenAt:0,now:999999}),false);});
test('drafts never persist secrets',()=>{
 const d=C.sanitizeDraft({name:'Asha',password:'x',otp:'123456',cardNumber:'4111',cvv:'123',token:'t',pin:'411001'});
 assert.deepEqual(d,{name:'Asha',pin:'411001'});});
test('upload queue dedupe by idempotency key',()=>{
 assert.equal(C.dedupeQueue([{idempotencyKey:'a'},{idempotencyKey:'a'},{idempotencyKey:'b'}]).length,2);});
test('resume actions after call/switch',()=>{
 assert.deepEqual(C.resumeActions({pendingOrder:'{}',uploadQueue:[{}],checkoutDraft:{phone:'9'},authDraft:{email:'a@b.in'}}),
  ['retry-order','retry-uploads','restore-checkout','restore-auth']);
 assert.deepEqual(C.resumeActions({}),[]);});
test('app wires interruption events',()=>{
 for(const ev of ['visibilitychange','pagehide','freeze','blur','pageshow','focus','visualViewport','devicechange'])
  assert.ok(app.includes(ev),ev);
 assert.ok(app.includes('getBattery')&&app.includes('wakeLock'));
 assert.ok(app.includes('navigator.storage.persist'));});
test('checkout draft keeps state PIN payment',()=>{
 assert.ok(app.includes("'customer','phone','address','state','pin','payment'"));});
test('retry guards prevent double order/upload',()=>{
 assert.ok(app.includes('uploadsBusy')&&app.includes('pendingBusy'));});
test('2FA copy UI: one-time-code, timer, code never saved',()=>{
 assert.ok(html.includes('autocomplete="one-time-code"'));
 assert.ok(app.includes('otpUntil')&&app.includes("OTPCredential"));
 assert.ok(!/localStorage\.setItem\('shopdrop\.otpCode'/.test(app));});
test('Face ID device lock via WebAuthn platform',()=>{
 assert.ok(app.includes('authenticatorAttachment')&&app.includes("userVerification:'required'"));
 assert.ok(app.includes('lockScreen')&&css.includes('.lock-screen'));});
test('low-power CSS kills animation',()=>assert.ok(css.includes('.low-power *')));
test('SW: no deleted clerk.js, notification+sync resume',()=>{
 assert.ok(!sw.includes('clerk.js'));assert.ok(sw.includes('notificationclick'));
 assert.ok(sw.includes("'sync'")&&sw.includes('shopdrop-resume'));});
