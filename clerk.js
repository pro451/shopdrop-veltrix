(function(){'use strict';
// Reuses the Launchable Clerk development instance for the demo.
// Production: create a Shop Drop Clerk app and replace this publishable key.
var KEY='pk_test_cXVhbGl0eS1qYWNrYWwtMzc2OS5jbGVyay5hY2NvdW50cy5kZXYk';
var DOMAIN='quality-jackal-3769.clerk.accounts.dev';
var loaded=null;
function load(){if(loaded)return loaded;loaded=new Promise(function(res,rej){
 var s=document.createElement('script');s.async=true;s.crossOrigin='anonymous';
 s.setAttribute('data-clerk-publishable-key',KEY);
 s.src='https://'+DOMAIN+'/npm/@clerk/clerk-js@6/dist/clerk.browser.js';
 s.onload=function(){window.Clerk.load().then(res).catch(rej);};s.onerror=rej;document.head.appendChild(s);});return loaded;}
function hosted(){location.href='https://'+DOMAIN+'/sign-in?redirect_url='+encodeURIComponent(location.href);}
window.ShopDropAuth={signIn:function(provider){
 if(provider==='email'){hosted();return;}
 var race=setTimeout(hosted,4000);
 load().then(function(){clearTimeout(race);
   return window.Clerk.client.signIn.authenticateWithRedirect({strategy:provider,redirectUrl:location.href,redirectUrlComplete:location.href});
 }).catch(function(){clearTimeout(race);hosted();});
}};
document.addEventListener('click',function(e){var b=e.target.closest('[data-clerk-provider]');if(b)window.ShopDropAuth.signIn(b.dataset.clerkProvider);});
})();
