const el = id => document.getElementById(id);
let portraitDataUrl = DEFAULT_PHOTO;
let photoLoading = false;
let qrDataUrl = "";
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

function makePage(profile) {
  const doc = new DOMParser().parseFromString(TEMPLATE, "text/html");
  const get = id => doc.getElementById(id);
  doc.title = "ONETAP — " + profile.name;
  get("name").textContent = profile.name;
  get("portrait").src = portraitDataUrl;
  get("phone-number").textContent = profile.phone || "Телефон";
  if (profile.phone) get("phone").href = "tel:" + profile.phone;
  else get("phone").removeAttribute("href");
  for (const service of ["instagram", "whatsapp", "telegram", "2gis"]) {
    const node = get(service);
    if (!node) continue;
    if (profile.links[service]) node.setAttribute("href", profile.links[service]);
    else node.remove();
  }
  const first = get(el("order").value);
  if (first) first.parentNode.prepend(first);
  if (profile.role) {
    const role = doc.createElement("p");
    role.style.cssText = "margin:8px 0 0;color:#aaa;font:14px/1.4 system-ui;overflow-wrap:anywhere";
    role.textContent = profile.role;
    get("name").after(role);
  }
  get("name").style.overflowWrap = "anywhere";
  const qrNode = get("bank-qr");
  const qrOverlay = get("qr-overlay");
  if (qrDataUrl && qrNode && qrOverlay) {
    get("qr-thumb").src = qrDataUrl;
    get("qr-full").src = qrDataUrl;
    qrNode.hidden = false;
  } else {
    if (qrNode) qrNode.remove();
    if (qrOverlay) qrOverlay.remove();
  }
  const saveNode = get("save-contact");
  if (saveNode) saveNode.setAttribute("aria-label", "Сохранить контакт " + profile.name);
  const style = doc.querySelector("style");
  style.textContent = style.textContent.replace('url("montserrat-cyrillic.woff2")', 'url("data:font/woff2;base64,' + FONT + '")');
  const script = doc.querySelector("script");
  doc.head.appendChild(doc.createComment('\n' + FONT_LICENSE + '\n'));
  const pageProfile = Object.assign({}, profile);

  const json = JSON.stringify(pageProfile, null, 2).replace(/</g, "\\u003c");
  script.textContent = script.textContent
    .replace(/const profile = \{[\s\S]*?\n\s*\};/, () => "const profile = " + json + ";")
    .replace('document.getElementById("portrait").src = profile.photo;', '');
  return "<!doctype html>\n" + doc.documentElement.outerHTML;
}

function update() {
  try {
    el("avatar").src = portraitDataUrl;
    el("preview").srcdoc = makePage(readProfile(false));
    el("status").textContent = "";
  } catch (error) {
    el("status").textContent = error.message;
  }
}

el("form").addEventListener("input", event => { if (event.target.type !== "range") update(); });
el("form").addEventListener("reset", () => {
  clearPhoto();
  photoLoading = false;
  qrDataUrl = "";
  qrLoading = false;
  ++qrToken;
  setTimeout(update, 0);
});

let sourcePhoto = null;
let photoToken = 0;
function clearPhoto() {
  ++photoToken;
  sourcePhoto = null;
  portraitDataUrl = DEFAULT_PHOTO;
  photoLoading = false;
  el("photo").value = "";
  el("crop").hidden = true;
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
  portraitDataUrl = canvas.toDataURL("image/jpeg", .92);
  el("avatar").src = portraitDataUrl;
}
for (const key of ["x","y","zoom"]) {
  el(key).addEventListener("input", cropPhoto);
  el(key).addEventListener("change", update);
}
el("remove").onclick = () => { clearPhoto(); update(); };
el("same").onclick = () => { el("wa").value = el("phone").value; update(); };
el("photo").addEventListener("change", async () => {
  const file = el("photo").files[0];
  if (!file) { clearPhoto(); update(); return; }
  const token = ++photoToken;
  photoLoading = true;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (token !== photoToken) return;
    sourcePhoto = img;
    el("zoom").value = 1;
    el("x").value = el("y").value = 50;
    el("crop").hidden = false;
    cropPhoto();
    update();
  } catch {
    if (token !== photoToken) return;
    clearPhoto(); update();
    el("status").textContent = "Не удалось открыть фото.";
  } finally {
    URL.revokeObjectURL(url);
    if (token === photoToken) photoLoading = false;
  }
});

function readQrImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(Error("Не удалось прочитать QR-код."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(Error("Не удалось открыть QR-код."));
      image.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/png"));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

el("qr").addEventListener("change", () => {
  const file = el("qr").files[0];
  const token = ++qrToken;
  if (!file) {
    qrDataUrl = "";
    qrLoading = false;
    update();
    return;
  }
  qrLoading = true;
  el("status").textContent = "Загружаем QR-код…";
  readQrImage(file).then(url => {
    if (token !== qrToken) return;
    qrDataUrl = url;
    qrLoading = false;
    update();
  }).catch(error => {
    if (token !== qrToken) return;
    qrLoading = false;
    el("status").textContent = error.message;
  });
});

el("form").addEventListener("submit", event => {
  event.preventDefault();
  try {
    if (photoLoading || qrLoading) throw Error("Дождитесь загрузки изображений.");
    const html = makePage(readProfile(true));
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "index.html";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    el("status").textContent = "index.html скачан. Это один готовый файл — его можно сразу загрузить в GitHub/Vercel.";
  } catch (error) {
    el("status").textContent = error.message;
  }
});

update();
