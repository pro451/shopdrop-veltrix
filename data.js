(function(root){'use strict';
/* REAL APP — intentionally EMPTY. No demo/seed products, vendors, orders,
   reviews or coupons. The marketplace starts empty; approved sellers add
   real products. Kept only for the static shell's category list. */
var empty={vendors:[],products:[],orders:[],reviews:[],users:[],coupons:{},
 categories:['Grocery','Home','Fashion','Electronics','Beauty','Sports','Other']};
if(typeof module!=='undefined')module.exports=empty; root.SHOPDROP_SEED=empty;
})(typeof window!=='undefined'?window:globalThis);
