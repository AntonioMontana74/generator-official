const { get, put, list, del } = require("@vercel/blob");
const { randomBytes, timingSafeEqual } = require("node:crypto");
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
const aliasFile = name => "addresses/"+name+".json";
const validName = name => typeof name==="string" && /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(name) && !["api","admin","template","login","settings","index","assets","static","clients","create"].includes(name);
const stats = id => "views/"+id+".json";
async function read(path) {
  const blob=await get(path,{access:"private",useCache:false});
  if(!blob) return null;
  return {value:await new Response(blob.stream).json(),etag:blob.blob.etag.replace(/^W\//,"")};
}
const {createHmac,scrypt} = require("node:crypto");
const derive = require("node:util").promisify(scrypt);
const [salt,digest,secret]=(process.env.ONETAP_ADMIN_HASH||"").split(":");
const sign = value => createHmac("sha256",secret).update(value).digest("hex");
function authorized(req) {
  const m=(req.headers.cookie||"").match(/(?:^|;\s*)__Host-onetap=(\d{13}\.[a-f0-9]{32})\.([a-f0-9]{64})(?:;|$)/);
  return secret && m && Number(m[1].slice(0,13))>Date.now() &&
    timingSafeEqual(Buffer.from(sign(m[1]),"hex"),Buffer.from(m[2],"hex"));
}
const cookie = (value,age) => "__Host-onetap="+value+"; Max-Age="+age+"; HttpOnly; Secure; SameSite=Strict; Path=/";
async function login(req,res) {
  const pin=req.body.pin;
  if(!secret || !/^[a-f0-9]{64}$/.test(digest))return res.status(503).end();
  if(typeof pin!=="string" || !/^[0-9]{8}$/.test(pin))return res.status(401).json({error:"Введите 8 цифр."});
  const ip=(req.headers["x-vercel-forwarded-for"]||req.headers["x-forwarded-for"]||"local").split(",")[0].trim();
  const path="login/"+sign("ip:"+ip).slice(0,32)+".json";
  const previous=await read(path);
  const now=Date.now();
  const attempt=previous?.value.until>now?previous.value:{count:0,until:now+300000};
  if(attempt.count>=5)return res.status(429).json({error:"Слишком много попыток. Подождите 5 минут."});
  const next=await put(path,JSON.stringify({...attempt,count:attempt.count+1}),{...opts,...(previous?{allowOverwrite:true,ifMatch:previous.etag}:{})});
  const check=await derive(pin,salt,32,{N:32768,maxmem:67108864});
  if(!timingSafeEqual(check,Buffer.from(digest,"hex")))return res.status(401).json({error:"Неверный PIN-код."});
  await del(path,{ifMatch:next.etag});
  const value=(Date.now()+43200000)+"."+randomBytes(16).toString("hex");
  res.setHeader("Set-Cookie",cookie(value+"."+sign(value),43200));
  return res.json({ok:true});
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
  let id=req.query.id;
  try {
    if(req.method==="GET" || req.method==="HEAD"){
      const alias=req.query.alias;
      if(alias!==undefined){
        if(!validName(alias))return res.status(404).end();
        id=(await read(aliasFile(alias)))?.value;
      }
      if(!validId(id)) return res.status(404).end();
      const item=await read(file(id));
      if(!item || (alias && item.value.slug!==alias)) return res.status(404).send("Визитка не найдена");
      const {DOMParser}=await import("linkedom");
      const html=render(item.value,{...assets,DOMParser}).replace("</head>", '<link rel="manifest" href="/api/manifest?id='+id+'"></head>');
      if(req.method==="GET" && !/bot|preview|crawler|spider/i.test(req.headers["user-agent"]||"")) {
        try { await count(id); } catch { /* Counters are best effort. */ }
      }
      res.setHeader("Content-Type","text/html; charset=utf-8");
      return res.end(html);
    }
    if(req.method!=="POST")return res.status(405).end();
    if(req.headers["x-onetap"]!=="editor" || !req.headers["content-type"]?.startsWith("application/json"))return res.status(401).end();
    const {action,data,version,cursor}=req.body||{};
    if(action==="login")return await login(req,res);
    if(action==="logout"){res.setHeader("Set-Cookie",cookie("",0));return res.json({ok:true});}
    if(!authorized(req))return res.status(401).json({error:"Войдите снова с PIN-кодом."});
    if(action==="list"){
      const page=await list({prefix:"cards/",limit:12,cursor});
      const items=await Promise.all(page.blobs.map(async b=>{
        const key=b.pathname.slice(6,-5);
        const [card,views]=await Promise.all([read(b.pathname),read(stats(key))]);
        return card && {id:key,name:card.value.profile.name,slug:card.value.slug||"",views:views?.value||0};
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
      const old=id?await read(file(id)):null;
      if(id && old?.etag!==version)return res.status(409).end();
      const slug=String(req.body.slug||old?.value.slug||"").trim().toLowerCase();
      if(slug && !validName(slug))return res.status(400).json({error:"Выберите адрес из 3–32 латинских букв, цифр и дефисов. Дефис допустим только внутри."});
      if(old?.value.slug && old.value.slug!==slug)return res.status(400).json({error:"Адрес уже закреплён за визиткой."});
      card.slug=slug;
      let claim;
      if(slug && !old?.value.slug){
        const path=aliasFile(slug);
        if(await read(path))return res.status(409).json({error:"Адрес уже занят. Выберите другой."});
        try{
          claim=await put(path,JSON.stringify(key),{...opts,allowOverwrite:false});
        }catch(error){
          if(await read(path))return res.status(409).json({error:"Адрес уже занят. Выберите другой."});
          throw error;
        }
      }
      let saved;
      try{
        saved=await put(file(key),JSON.stringify(card),{...opts,...(id?{allowOverwrite:true,ifMatch:version}:{})});
      }catch(error){
        if(claim && (await read(file(key)))?.value.slug!==slug) await del(aliasFile(slug),{ifMatch:claim.etag});
        throw error;
      }
      return res.json({id:key,slug,version:saved.etag.replace(/^W\//,"")});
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
