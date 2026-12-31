'use strict';
/* v3.4 reel @thedzianis DhLe7ZJpwJT — eleven named micro-interactions.
   Each must exist in shipped CSS/JS, mapped to a real control, and all
   must die under reduced-motion / low-power. */
const test=require('node:test'),assert=require('node:assert');
const fs=require('fs'),path=require('path');
const R=path.join(__dirname,'..');
const css=fs.readFileSync(path.join(R,'styles.css'),'utf8');
const js=fs.readFileSync(path.join(R,'app.js'),'utf8');
const html=fs.readFileSync(path.join(R,'index.html'),'utf8');

test('reel 1-6: arrow relay, letter roll, square fill, tracing outline, lift/tilt, closing brackets',()=>{
  for(const needle of ['.mi-arrow','.mi-roll','inset 0 0 0 60px',
    'outline:3px dashed transparent','.product:hover','nav a::before'])
    assert.ok(css.includes(needle),'missing '+needle);
  assert.ok(js.includes('decorateMicro')&&js.includes('letterRoll'));
  assert.ok(js.includes("closest('.product')"),'tilt wired to product cards');
});
test('reel 7: button becomes Sent on OTP, coupon and checkout success',()=>{
  assert.ok(js.includes("sentButton(req,'Sent'"));
  assert.ok(js.includes("sentButton(ver,'Verified'"));
  assert.ok(js.includes("sentButton(btn,'Order sent'"));
  assert.ok(js.includes("'Applied'"));
  assert.ok(css.includes('button.mi-sent'));
});
test('reel 8-9: selection hop and plus-to-cross toggles',()=>{
  assert.ok(css.includes('@keyframes miHop')&&css.includes('.tab.active{animation:miHop'));
  assert.ok(js.includes('hopCount'));
  assert.ok(css.includes('.mi-toggle.open .mi-plus{transform:rotate(45deg)}'));
  assert.ok(js.includes("'#botBtn'")&&js.includes("'#otpBox summary'"));
});
test('reel 10-11: pen underline and desktop-only cursor ring',()=>{
  assert.ok(css.includes('background-size:100% 6px'));
  assert.ok(css.includes('@media(pointer:fine)')&&css.includes('#cursorRing'));
  assert.ok(js.includes("matchMedia('(pointer: fine)')"));
  assert.ok(!css.includes('cursor:none'),'native cursor must stay visible');
});
test('accessibility: reduced-motion and low-power kill every interaction',()=>{
  assert.ok(css.includes('@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}'));
  assert.ok(css.includes('.low-power *'));
  assert.ok(css.includes('.low-power #cursorRing{display:none!important}'));
  assert.ok(js.includes('function motionOk()'));
  assert.ok(css.includes(':focus-visible'));
});
test('v3.5.0 visible version + cache-busted assets',()=>{
  assert.ok(html.includes('v3.5.0'));
  assert.ok(html.includes('styles.css?v=34')&&html.includes('app.js?v=34'));
  assert.ok(fs.readFileSync(path.join(R,'sw.js'),'utf8').includes('shopdrop-v5'));
});

test('premium effects reel: all 10 named effects present + served',()=>{
  const js=fs.readFileSync(path.join(R,'premium-effects.js'),'utf8');
  const css=fs.readFileSync(path.join(R,'premium-effects.css'),'utf8');
  for(const s of ['parallax','scroll video','link preview','rising lines','hero zoom','circle reveal','film grain','curved text','logo','sticky section']) assert.ok((js+css).toLowerCase().includes(s),s);
  assert.ok(html.includes('premium-effects.css')&&html.includes('premium-effects.js'));
  assert.ok(fs.readFileSync(path.join(R,'scripts/build-public.js'),'utf8').includes('premium-effects.js'));
  assert.ok(css.includes('prefers-reduced-motion'));
});
