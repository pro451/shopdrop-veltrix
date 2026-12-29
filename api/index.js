const {handler,ensureMongo}=require('../server.js');
/* Vercel serverless: connect Mongo (lazy, once) BEFORE handling, otherwise
   MONGODB_URI is set but never used and data stays ephemeral local-json. */
module.exports=async(req,res)=>{await ensureMongo();return handler(req,res);};
module.exports.config={api:{bodyParser:false}};
