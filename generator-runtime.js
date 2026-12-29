const el = id => document.getElementById(id);
let portraitDataUrl = DEFAULT_PHOTO;
let photoLoading = false;
let qrDataUrl = "";
let paymentUrl = "";
let qrLoading = false;
let qrToken = 0;
const digits = value => value.replace(/\D/g, "");
const GIS_HOST = /^(?:(?:www|catalog)\.)?2gis\.[a-z]{2,}$/i;

function serviceUrl(value, hosts, label, strict) {
  if (!value) {
    
    return "";
  }
  if (label !== "2ГИС") {
    if (/^@?[a-zA-Z0-9_][a-zA-Z0-9_.]*$/.test(value) && !hosts.includes(value))
      value = "https://" + hosts[0] + "/" + value.replace(/^@/, "");
    else if (hosts.includes(value.split("/")[0])) value = "https://" + value;
  }
  try {
    const url = new URL(value);
    const matchesHost = Array.isArray(hosts) ? hosts.includes(url.hostname) : hosts.test(url.hostname);
    if (url.protocol !== "https:" || !matchesHost || url.pathname === "/") throw Error();
    return url.href;
  } catch {
    if (strict) throw Error("Укажите корректную HTTPS-ссылку на " + label + ".");
    return "";
  }
}

function readProfile(strict) {
  const name = el("name").value.trim();
  const phone = digits(el("phone").value);
  const wa = digits(el("wa").value);
  if (strict && (!name || phone.length < 8 || phone.length > 15 || (el("wa").value.trim() && (wa.length < 8 || wa.length > 15)))) {
    throw Error("Укажите имя и проверьте номера с кодом страны (8–15 цифр).");
  }
  const telegram = el("tg").value.trim();
  const gis = el("gis").value.trim();
  const profile = {
    name: name || "Имя Фамилия",
    role: el("role").value.trim(),
    phone: phone ? "+" + phone : "",
    links: {
      instagram: serviceUrl(el("ig").value.trim(), ["instagram.com", "www.instagram.com"], "Instagram", strict),
      whatsapp: wa ? "https://wa.me/" + wa : "",
      telegram: telegram ? serviceUrl(telegram, ["t.me", "www.t.me", "telegram.me", "www.telegram.me"], "Telegram", strict) : "",
      "2gis": gis ? serviceUrl(gis, GIS_HOST, "2ГИС", strict) : ""
    }
  };
  for (const key of Object.keys(profile.links)) {
    if (!profile.links[key]) delete profile.links[key];
  }
  return profile;
}

function cardData(profile) {
  return {profile, portraitDataUrl, qrDataUrl, paymentUrl, order: el("order").value};
}
function makePage(profile) {
  return renderCard(cardData(profile), {DOMParser,TEMPLATE,FONT,FONT_LICENSE});
}

let editorScroll = 0;
function switchMode(preview) {
  if (document.body.classList.contains("previewing") === preview) return;
  if (preview) editorScroll = window.scrollY;
  document.body.classList.toggle("previewing", preview);
  el("edit-tab").setAttribute("aria-pressed", String(!preview));
  el("view-tab").setAttribute("aria-pressed", String(preview));
  window.scrollTo(0, preview ? 0 : editorScroll);
}
el("edit-tab").onclick = () => switchMode(false);
el("view-tab").onclick = () => switchMode(true);

function update() {
  try {
    el("avatar").src = portraitDataUrl;
    el("preview").srcdoc = makePage(readProfile(false));
    el("status").textContent = "";
  } catch (error) {
    el("status").textContent = error.message;
  }
}

el("form").addEventListener("input", event => { if (!["range","file"].includes(event.target.type)) update(); });
el("form").addEventListener("reset", event => {
  if (!window.confirm("Очистить все поля, фото и QR-код?")) { event.preventDefault(); return; }
  clearPhoto();
  photoLoading = false;
  clearQr();
  setTimeout(update, 0);
});

let sourcePhoto = null;
let photoToken = 0;
function clearPhoto() {
  ++photoToken;
  el("photo-status").textContent="";
  sourcePhoto = null;
  portraitDataUrl = DEFAULT_PHOTO;
  photoLoading = false;
  el("photo").value = "";
  el("crop").hidden = el("remove").hidden = true;
  el("photo-label").textContent = "Добавить фото";
}
function cropPhoto() {
  if (!sourcePhoto) return;
  const {width, height} = sourcePhoto;
  const side = Math.min(width, height) / Number(el("zoom").value);
  const canvas = document.createElement("canvas");
  const size = canvas.width = canvas.height = Math.max(1, Math.min(720, Math.round(side)));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#080808";
  ctx.fillRect(0,0,size,size);
  ctx.drawImage(sourcePhoto, (width-side)*el("x").value/100, (height-side)*el("y").value/100, side,side,0,0,size,size);
  const jpeg = canvas.toDataURL("image/jpeg", .92);
  if (!jpeg.startsWith("data:image/jpeg;base64,")) throw Error("canvas");
  portraitDataUrl = jpeg;
  el("avatar").src = portraitDataUrl;
}
for (const key of ["x","y","zoom"]) {
  el(key).addEventListener("input", cropPhoto);
  el(key).addEventListener("change", update);
}
el("remove").onclick = () => { clearPhoto(); update(); };
el("same").onclick = () => { el("wa").value = el("phone").value; update(); };
function imageFromFile(file) {
  return new Promise((resolve,reject) => {
    const reader=new FileReader();
    reader.onerror=reader.onabort=()=>reject(Error("read"));
    reader.onload=()=>{
      const image=new Image();
      image.onload=()=>resolve(image);
      image.onerror=()=>reject(Error("format"));
      image.src=reader.result;
    };
    reader.readAsDataURL(file);
  });
}

let heicLoader;
async function convertHeic(file) {
  if (!window.HeicTo) {
    if (!heicLoader) heicLoader=new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="https://cdn.jsdelivr.net/npm/heic-to@1.6.7/dist/iife/heic-to.js";
      script.integrity="sha384-f0j56i/85T2+bZ9Y5sSaw7lvxHImEr3LuncAm2tNkfvJdhfcNBPj7ES//QWvXCYC";
      script.crossOrigin="anonymous";
      script.referrerPolicy="no-referrer";
      script.onload=resolve;
      script.onerror=()=>{heicLoader=null;reject(Error("heic"));};
      document.head.append(script);
    });
    await heicLoader;
  }
  return window.HeicTo({blob:file,type:"image/jpeg",quality:.94});
}

async function preparePhoto(file,token) {
  let image;
  if (typeof createImageBitmap==="function") {
    try { image=await createImageBitmap(file); } catch {}
  }
  if (!image) {
    try { image=await imageFromFile(file); }
    catch(error) {
      if (!/hei[cf]/i.test(file.type+" "+file.name) || token!==photoToken) throw error;
      el("photo-status").textContent="Преобразуем HEIC на устройстве…";
      image=await imageFromFile(await convertHeic(file));
    }
  }
  try {
    if(token!==photoToken)return;
    const w=image.naturalWidth||image.width, h=image.naturalHeight||image.height;
    if(!w||!h)throw Error("format");
    const factor=Math.min(1,1800/Math.max(w,h));
    const reduced=document.createElement("canvas");
    reduced.width=Math.max(1,Math.round(w*factor));
    reduced.height=Math.max(1,Math.round(h*factor));
    const ctx=reduced.getContext("2d");
    ctx.drawImage(image,0,0,reduced.width,reduced.height);
    return reduced;
  } finally { image.close?.(); }
}

el("photo").addEventListener("change", async event => {
  const file=event.target.files[0];
  if (!file) return;
  event.target.value="";
  const token=++photoToken;
  const status=el("photo-status");
  photoLoading=true;
  status.textContent="Обрабатываем фото…";
  const old=sourcePhoto;
  try {
    const image=await preparePhoto(file,token);
    if (token!==photoToken) return;
    sourcePhoto=image;
    el("zoom").value=1;
    el("x").value=el("y").value=50;
    cropPhoto();
    el("crop").hidden=el("remove").hidden=false;
    el("photo-label").textContent="Заменить фото";
    status.textContent="";
    update();
  } catch (error) {
    if (token!==photoToken) return;
    sourcePhoto=old;
    status.textContent=error.message==="read" ?
      "Не удалось прочитать фото. Сохраните снимок на телефон и выберите его снова." :
      "Не удалось открыть фото. Выберите JPEG, PNG или скриншот снимка.";
  } finally {
    if (token===photoToken) photoLoading=false;
  }
});

function scan(canvas) {
  const {width, height} = canvas;
  return jsQR(canvas.getContext("2d").getImageData(0,0,width,height).data, width, height);
}

function decodePayment(image) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 2000 / Math.max(image.width,image.height));
  canvas.width = Math.max(1,Math.round(image.width*scale));
  canvas.height = Math.max(1,Math.round(image.height*scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const result = scan(canvas);
  if (!result) throw Error("Код не распознан. Загрузите чёткое изображение одного QR-кода.");
  const corners = Object.entries(result.location).filter(([key]) => key.endsWith("Corner")).map(([,point]) => point);
  const xs = corners.map(p=>p.x), ys = corners.map(p=>p.y);
  const left = Math.floor(Math.min(...xs)), top = Math.floor(Math.min(...ys));
  const w = Math.ceil(Math.max(...xs))-left, h = Math.ceil(Math.max(...ys))-top;
  const pad = Math.ceil(Math.max(w,h)*.12);
  const crop = document.createElement("canvas");
  crop.width = w+2*pad; crop.height = h+2*pad;
  const out = crop.getContext("2d");
  out.fillStyle = "#fff";
  out.fillRect(0,0,crop.width,crop.height);
  out.drawImage(canvas,left-3,top-3,w+6,h+6,pad-3,pad-3,w+6,h+6);
  if (scan(crop)?.data !== result.data) throw Error("Проверьте границы QR-кода и загрузите его ещё раз.");
  const valid = /^https:\/\/pay\.payqr\.kg\/qr\/#000201[^\s#<>"]{10,2048}6304[a-fA-F0-9]{4}$/.test(result.data);
  return {image:crop.toDataURL("image/png"), url:valid ? result.data : ""};
}

const qrHint = el("qr-status").textContent;
function clearQr() {
  ++qrToken;
  paymentUrl = qrDataUrl = el("qr").value = "";
  qrLoading = false;
  el("clear-qr").disabled = true;
  el("qr-label").textContent = "Добавить QR-код";
  el("qr-status").textContent = qrHint;
}
el("clear-qr").onclick = () => { clearQr(); update(); };
el("qr").addEventListener("change", async () => {
  const file = el("qr").files[0];
  const token = ++qrToken;
  paymentUrl = qrDataUrl = "";
  update();
  if (!file) { clearQr(); update(); return; }
  el("clear-qr").disabled = false;
  el("qr-label").textContent = "Заменить QR-код";
  qrLoading = true;
  el("qr-status").textContent = "Распознаём QR-код…";
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    if (token !== qrToken) return;
    const result = decodePayment(img);
    qrDataUrl = result.image;
    paymentUrl = result.url;
    el("qr-status").textContent = paymentUrl
      ? "ELQR распознан. Нажмите «Оплатить» в предпросмотре и проверьте получателя перед публикацией."
      : "Ссылка PayQR не найдена. Будет доступна только кнопка «Показать QR». Проверьте код перед публикацией.";
    update();
  } catch (error) {
    if (token === qrToken) el("qr-status").textContent = error instanceof Error && error.name === "Error" ? error.message : "Не удалось прочитать изображение.";
  } finally {
    URL.revokeObjectURL(src);
    if (token === qrToken) qrLoading = false;
  }
});

