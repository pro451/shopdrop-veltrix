'use strict';
/* Load smoke: node scripts-load-test.js [baseUrl] [requests] — read-only product list. */
const base=process.argv[2]||'http://localhost:8790',n=+process.argv[3]||200;
(async()=>{const t0=Date.now();let ok=0;
 await Promise.all(Array.from({length:n},async()=>{
  try{const r=await fetch(base+'/api/products?limit=20');if(r.ok)ok++;}catch(e){}}));
 console.log(ok+'/'+n+' ok in '+(Date.now()-t0)+'ms');})();
