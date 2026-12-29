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
    if (strict) throw Error("Укажите " + label + ".");
    return "";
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
  if (strict && (!name || phone.length < 8 || wa.length < 8)) {
    throw Error("Заполните имя, номер телефона и WhatsApp.");
  }
  const telegram = el("tg").value.trim();
  const gis = el("gis").value.trim();
  const profile = {
    name: name || "Имя Фамилия",
    photo: "portrait.jpg",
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
  delete pageProfile.photo;
  const json = JSON.stringify(pageProfile, null, 2).replace(/</g, "\\u003c");
  script.textContent = script.textContent
    .replace(/const profile = \{[\s\S]*?\n\s*\};/, () => "const profile = " + json + ";")
    .replace('document.getElementById("portrait").src = profile.photo;', '');
  return "<!doctype html>\n" + doc.documentElement.outerHTML;
}

function update() {
  try {
    el("preview").srcdoc = makePage(readProfile(false));
    el("status").textContent = "";
  } catch (error) {
    el("status").textContent = error.message;
  }
}

el("form").addEventListener("input", update);
el("form").addEventListener("reset", () => {
  portraitDataUrl = DEFAULT_PHOTO;
  photoLoading = false;
  qrDataUrl = "";
  qrLoading = false;
  ++qrToken;
  setTimeout(update, 0);
});

el("photo").addEventListener("change", () => {
  const file = el("photo").files[0];
  if (!file) {
    portraitDataUrl = DEFAULT_PHOTO;
    photoLoading = false;
    update();
    return;
  }
  photoLoading = true;
  const reader = new FileReader();
  reader.onload = () => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#080808";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      portraitDataUrl = canvas.toDataURL("image/jpeg", 0.92);
      photoLoading = false;
      update();
    };
    image.onerror = () => {
      photoLoading = false;
      el("status").textContent = "Не удалось открыть фото.";
    };
    image.src = reader.result;
  };
  reader.onerror = () => {
    photoLoading = false;
    el("status").textContent = "Не удалось прочитать фото.";
  };
  reader.readAsDataURL(file);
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
