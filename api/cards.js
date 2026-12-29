const { get, put, list, del } = require("@vercel/blob");
const { randomBytes, createHash, timingSafeEqual } = require("node:crypto");
const fs = require("node:fs");

const render = require("../render");
const assets = {

  TEMPLATE: fs.readFileSync("template/index.html","utf8").replace(/\r\n/g,"\n"),
  FONT: fs.readFileSync("template/montserrat-cyrillic.woff2","base64"),
  FONT_LICENSE: fs.readFileSync("template/Montserrat-OFL.txt","utf8")
};
const opts = {access:"private",addRandomSuffix:false,contentType:"application/json"};
const validId = id => typeof id==="string" && /^[a-zA-Z0-9_-]{16}$/.test(id);
const file = id => "cards/"+id+".json";
const stats = id => "views/"+id+".json";
async function read(path) {
  const blob=await get(path,{access:"private",useCache:false});
  if(!blob) return null;
  return {value:await new Response(blob.stream).json(),etag:blob.blob.etag.replace(/^W\//,"")};
}
function authorized(req) {
  const hash=process.env.ONETAP_ADMIN_HASH;
  const key=req.headers.authorization?.match(/^Bearer ([a-f0-9]{40})$/)?.[1];
  return !!key && /^[a-f0-9]{64}$/.test(hash||"") &&
    timingSafeEqual(createHash("sha256").update(key).digest(),Buffer.from(hash,"hex"));
}
function validate(data) {
  const {profile:p,portraitDataUrl:photo,qrDataUrl:qr,paymentUrl:pay,order}=data;
  if(typeof p?.name!=="string" || !p.name.trim() || p.name.length>80 || /[<>]/.test(p.name) ||
     typeof p.role!=="string" || p.role.length>70 || !/^\+\d{8,15}$/.test(p.phone) ||
     !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo) ||
     (qr!=="" && !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(qr)) ||
     (pay!=="" && (!qr || !/^https:\/\/pay\.payqr\.kg\/qr\/#000201[^\s#<>"]{10,2048}6304[a-fA-F0-9]{4}$/.test(pay)))) throw Error();
  const hosts=new Map([["instagram",/^(www\.)?instagram\.com$/],["whatsapp",/^wa\.me$/],["telegram",/^(www\.)?(t\.me|telegram\.me)$/],["2gis",/^((www|catalog)\.)?2gis\.[a-z]{2,}$/]]);
  if(!hosts.has(order)) throw Error();
  const links={};
  for(const [k,v] of Object.entries(p.links)){
    const u=new URL(v);
    if(!hosts.get(k)?.test(u.hostname)||u.protocol!=="https:"||u.username||u.password||u.port||v.length>2048) throw Error();
    links[k]=u.href;
  }
  return {profile:{name:p.name,role:p.role,phone:p.phone,links},portraitDataUrl:photo,qrDataUrl:qr,paymentUrl:pay,order};
}
async function count(id) {
  const old=await read(stats(id));
  await put(stats(id),JSON.stringify((old?.value||0)+1),{...opts,...(old?{allowOverwrite:true,ifMatch:old.etag}:{})});
}
module.exports=async(req,res)=>{
  res.setHeader("Cache-Control","private, no-store");
  res.setHeader("X-Robots-Tag","noindex, nofollow");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("X-Content-Type-Options","nosniff");
  const id=req.query.id;
  try {
    if(req.method==="GET" || req.method==="HEAD"){
      if(!validId(id)) return res.status(404).end();
      const item=await read(file(id));
      if(!item) return res.status(404).send("Визитка не найдена");
      const {DOMParser}=await import("linkedom");
      const html=render(item.value,{...assets,DOMParser}).replace("</head>", '<link rel="manifest" href="/api/manifest?id='+id+'"></head>');
      if(req.method==="GET" && !/bot|preview|crawler|spider/i.test(req.headers["user-agent"]||"")) {
        try { await count(id); } catch { /* Counters are best effort. */ }
      }
      res.setHeader("Content-Type","text/html; charset=utf-8");
      return res.end(html);
    }
    if(req.method!=="POST")return res.status(405).end();
    if(!authorized(req))return res.status(401).json({error:"Проверьте ключ доступа."});
    const {action,data,version,cursor}=req.body||{};
    if(action==="login")return res.json({ok:true});
    if(action==="list"){
      const page=await list({prefix:"cards/",limit:12,cursor});
      const items=await Promise.all(page.blobs.map(async b=>{
        const key=b.pathname.slice(6,-5);
        const [card,views]=await Promise.all([read(b.pathname),read(stats(key))]);
        return card && {id:key,name:card.value.profile.name,views:views?.value||0};
      }));
      return res.json({items:items.filter(Boolean),cursor:page.cursor||null});
    }
    if(id!==undefined && !validId(id))return res.status(400).end();
    if(action==="save"){
      let card;
      try {card=validate(data)} catch {return res.status(400).json({error:"Проверьте поля и ссылки."})}
      if(Buffer.byteLength(JSON.stringify(card))>3000000)return res.status(413).end();
      if(id && (typeof version!=="string" || !/^"[a-zA-Z0-9_-]+"$/.test(version)))return res.status(409).end();
      const key=id||randomBytes(12).toString("base64url");
      const saved=await put(file(key),JSON.stringify(card),{...opts,...(id?{allowOverwrite:true,ifMatch:version}:{})});
      return res.json({id:key,version:saved.etag.replace(/^W\//,"")});
    }
    if(!id)return res.status(400).end();
    if(action==="load"){
      const item=await read(file(id));
      if(!item)return res.status(404).end();
      return res.json({data:item.value,version:item.etag});
    }
    if(action==="remove"){
      await del([file(id),stats(id)]);
      return res.json({ok:true});
    }
    return res.status(400).end();
  }catch(e){
    console.error("Cards:",e.name,e.statusCode);
    res.status(/Precondition/.test(e.name)?409:503).json({error:"Не удалось выполнить запрос. Обновите список и повторите."});
  }
};
