'use strict';
/* Vercel output = ONLY these public assets. server.js, tests/, package.json,
   *.md and data/ are never in the static output, so they cannot be served.
   The API function (api/index.js) still bundles server.js server-side. */
const fs=require('fs'),path=require('path');
const ROOT=path.join(__dirname,'..'),OUT=path.join(ROOT,'public');
const PUBLIC=['index.html','styles.css','app.js','data.js','store.js','core.js',
 'logo.svg','icon.svg','manifest.webmanifest','sw.js','offline.html','alternative.html','premium-effects.css','premium-effects.js','sitemap.xml','robots.txt','llms.txt'];
fs.rmSync(OUT,{recursive:true,force:true});fs.mkdirSync(OUT,{recursive:true});
for(const f of PUBLIC)fs.copyFileSync(path.join(ROOT,f),path.join(OUT,f));
console.log('public output:',PUBLIC.join(' '));
