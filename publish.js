const baseUrl = "https://generator-official.vercel.app";
const online = location.origin === baseUrl;
let currentId = "", version = "", busy = false, pending = null, dirty = false;
let signedIn=false;
try {
  sessionStorage.removeItem("onetapKey");
  signedIn=online && Number(sessionStorage.getItem("onetapSession"))>Date.now();
} catch {}
function remember(active) {
  signedIn=!!active;
  el("logout").hidden=!signedIn;accessState();
  try {
    if(signedIn) sessionStorage.setItem("onetapSession",String(Date.now()+43140000));
    else sessionStorage.removeItem("onetapSession");
  } catch {}
}
el("logout").hidden=!signedIn;
let currentSlug="";
const urlFor = (id,slug) => baseUrl + (slug?"/"+slug:"/c/"+id);
const slugHint=el("slug-help").textContent;
function paintSlug(){
  const slug=el("slug").value.trim().toLowerCase();
  el("slug-preview").textContent=slug?baseUrl+"/"+slug:"";
  el("slug-help").textContent=currentSlug?"Адрес закреплён за визиткой.":slug? "После сохранения изменить адрес нельзя.":slugHint;
}
el("slug").oninput=paintSlug;
async function request(action, id, extra={}) {
  const response = await fetch("/api/cards" + (id ? "?id="+encodeURIComponent(id) : ""), {
    method:"POST", headers:{"Content-Type":"application/json","X-OneTap":"editor"},
    body:JSON.stringify({action,...extra})
  });
  const body = await response.json().catch(()=>({}));
  if(response.status===401) remember("");
  if(response.status===409) throw Error(body.error || "Версия устарела. Откройте визитку заново.");
  if(response.status===413) throw Error("Файл слишком большой. Уменьшите изображение QR.");
  if(!response.ok) throw Error(body.error || "Сервис недоступен. Повторите позже.");
  return body;
}
function run(task) {
  if(!online) {
    el("status").textContent="Для публикации откройте онлайн-генератор.";
    window.open(baseUrl,"_blank","noopener");
    return;
  }
  if(signedIn) return task();
  pending=task;
  el("login-error").textContent="";
  el("login").showModal();
}
el("cancel-login").onclick=()=>el("login").close();
el("login").onclose=()=>{el("secret").value="";};
el("credentials").onsubmit=async event=>{
  event.preventDefault();
  const submit=event.submitter;
  if(submit) submit.disabled=true;
  try {
    const pin=el("secret").value.trim();
    el("secret").value="";
    await request("login",null,{pin});
    if(!el("login").open){ remember(""); return; }
    remember(true);
    el("login").close();
    pending();
  }catch(e){ remember(""); el("login-error").textContent=e.message; }
  finally{if(submit)submit.disabled=false;}
};
el("logout").onclick=async()=>{try{await request("logout");remember(false);location.reload();}catch(e){el("access-info").textContent=e.message;}};
function mode(id="",etag="",slug=""){
  currentSlug=slug;el("slug").value=slug;el("slug").readOnly=!!slug;paintSlug();
  currentId=id;version=etag;
  el("heading").textContent=id?"Редактирование":"Новая визитка";
  el("publish").textContent=id?"Сохранить изменения":"Создать ссылку";
  el("result").hidden=!id;
  el("public-url").href=el("public-url").textContent=id?urlFor(id,slug):"";
  el("copy-link").textContent="Копировать";
  dirty=false;
}
el("form").addEventListener("reset",e=>{if(!e.defaultPrevented){mode();setTimeout(()=>{el("order").value=el("preferred").value;paintSlug();update()},0)}});
el("form").addEventListener("input",()=>{dirty=true});
for(const id of ["same","remove","clear-qr"])el(id).addEventListener("click",()=>{dirty=true});
el("new-card").onclick=()=>{el("form").reset();if(!currentId)window.scrollTo(0,0)};
async function copyLink(button,url){
  try{await navigator.clipboard.writeText(url);button.textContent="Скопировано";}
  catch{window.prompt("Скопируйте ссылку",url)}
}
el("copy-link").onclick=()=>copyLink(el("copy-link"),urlFor(currentId,currentSlug));
function ready(){
  if(photoLoading||qrLoading)throw Error("Дождитесь обработки изображений.");
  const profile=readProfile(true);
  if(/[<>]/.test(profile.name))throw Error("Уберите угловые скобки из имени.");
  return profile;
}
async function publish(){
  if(busy)return;
  const status=el("status");
  try{
    const data=cardData(ready());
    const slug=el("slug").value.trim().toLowerCase();
    if(slug&&!/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(slug))throw Error("Адрес должен содержать 3–32 латинские буквы или цифры. Дефис допустим только внутри.");
    if(!confirm((currentId?"Обновить визитку по прежней ссылке?":"Опубликовать визитку по открытой ссылке?")+"\n"+data.profile.name+" · "+data.profile.phone+(slug?"\n"+urlFor("",slug):"")))return;
    busy=true;
    status.textContent="Сохраняем…";
    el("form").inert=true;
    const saved=await request("save",currentId,{data,version,slug});
    mode(saved.id,saved.version,saved.slug);
    status.textContent="Готово. Ссылку можно записать на NFC-чип.";
    el("result").scrollIntoView({block:"center"});
  } catch(e){status.textContent=e.message;}
  finally{el("form").inert=false;busy=false;}
}
el("form").onsubmit=e=>{
  e.preventDefault();
  try{ready();run(publish)}catch(error){el("status").textContent=error.message;}
};
el("download").onclick=()=>{
  try{
    const html=makePage(ready());
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));
    link.download="index.html";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }catch(e){el("status").textContent=e.message;}
};
async function edit(item){
  if(dirty&&!confirm("Заменить несохранённые данные в редакторе?"))return;
  const result=await request("load",item.id);
  const data=result.data,p=data.profile;
  clearQr();clearPhoto();
  for(const [id,value] of Object.entries({name:p.name,role:p.role,phone:p.phone,ig:p.links.instagram,tg:p.links.telegram,wa:p.links.whatsapp?.split("/").pop(),gis:p.links["2gis"],order:data.order}))el(id).value=value||"";
  portraitDataUrl=data.portraitDataUrl;
  el("remove").hidden=portraitDataUrl===DEFAULT_PHOTO;
  el("photo-label").textContent=el("remove").hidden?"Добавить фото":"Заменить фото";
  qrDataUrl=data.qrDataUrl;paymentUrl=data.paymentUrl;
  if(qrDataUrl){
    el("clear-qr").disabled=false;
    el("qr-label").textContent="Заменить QR-код";
    el("qr-status").textContent=paymentUrl?"ELQR подключён":"QR-код добавлен";
  }
  mode(item.id,result.version,data.slug);
  update();navigate("editor");
}
function entry(item){
  const row=document.createElement("div");row.className="entry";
  const title=document.createElement("strong");title.textContent=item.name;
  const info=document.createElement("p");info.textContent=(item.slug?"/"+item.slug+"  ·  ":"")+"Открытий · "+item.views;
  const bar=document.createElement("div");bar.className="tools";
  function button(label,action){
    const b=document.createElement("button");b.textContent=label;
    b.onclick=async()=>{b.disabled=true;try{await action(b)}catch(e){el("library-error").textContent=e.message}finally{b.disabled=false}};
    bar.append(b);
  }
  button("Изменить",()=>edit(item));
  button("Ссылка",b=>copyLink(b,urlFor(item.id,item.slug)));
  button("Удалить",async()=>{
    if(!confirm("Удалить «"+item.name+"»? Ссылка на NFC-чипе перестанет работать."))return;
    await request("remove",item.id);row.remove();
    if(item.id===currentId)mode();
  });
  row.append(title,info,bar);el("cards").append(row);
}
el("search").oninput=()=>{
  for(const row of el("cards").children)row.hidden=!row.firstChild.textContent.toLowerCase().includes(el("search").value.trim().toLowerCase());
};
el("library").onclick=()=>run(async()=>{
  navigate("collection");const seq=++listSequence;el("cards").replaceChildren();el("search").value="";
  const status=el("library-error");status.textContent="Загружаем…";
  try{
    let cursor;
    do{
      const page=await request("list",null,{cursor});
      if(seq!==listSequence)return;page.items.forEach(entry);cursor=page.cursor;
    }while(cursor&&!el("collection").hidden);
    el("search").oninput();
    status.textContent=el("cards").children.length?"":"Здесь появятся визитки, созданные через этот генератор.";
  }catch(e){status.textContent=e.message}
});

update();

let listSequence=0;
function accessState(){
  el("sign-in").hidden=signedIn;
  el("access-info").textContent=signedIn?"Вы вошли как владелец.":"Для управления визитками нужен PIN-код.";
}
function navigate(page){
  if(busy)return;
  if(document.body.classList.contains("previewing"))switchMode(false);
  document.body.dataset.page=page;
  for(const b of document.querySelectorAll("[data-go]")){
    const active=b.dataset.go===page;
    el(b.dataset.go).hidden=!active;
    if(active)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
  }
  el("start").textContent=currentId||dirty?"Продолжить редактирование":"Создать визитку";
  accessState();
  window.scrollTo(0,0);
}
for(const button of document.querySelectorAll("[data-go]")){
  button.onclick=()=>{
    if(busy)return;
    const page=button.dataset.go;
    if(page==="collection")return el("library").click();
    navigate(page);
  };
}
el("start").onclick=()=>navigate("editor");
el("browse").onclick=el("refresh").onclick=()=>el("library").click();
el("sign-in").onclick=()=>run(accessState);
el("preferred").onchange=()=>{
  if(!currentId&&!dirty){el("order").value=el("preferred").value;update();}
  try{localStorage.setItem("onetap-first",el("preferred").value);el("preference-info").textContent="Сохранено на этом устройстве."}
  catch{el("preference-info").textContent="Настройка действует до закрытия страницы."}
};
try{
  const saved=localStorage.getItem("onetap-first");
  if([...el("order").options].some(o=>o.value===saved))el("preferred").value=el("order").value=saved;
}catch{}
navigate("home");
