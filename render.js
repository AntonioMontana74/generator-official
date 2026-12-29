function renderCard({profile, portraitDataUrl, qrDataUrl, paymentUrl, order}, {DOMParser,TEMPLATE,FONT,FONT_LICENSE}) {
  const doc = new DOMParser().parseFromString(TEMPLATE, "text/html");
  const get = id => doc.getElementById(id);
  doc.querySelector("title").textContent = "ONETAP — " + profile.name.replace(/[<>]/g,"");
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
  const first = get(order);
  if (first) first.parentNode.prepend(first);
  if (profile.role) {
    const role = doc.createElement("p");
    role.style.cssText = "margin:8px 0 0;color:#aaa;font:14px/1.4 system-ui;overflow-wrap:anywhere";
    role.textContent = profile.role;
    get("name").after(role);
  }
  get("name").style.overflowWrap = "anywhere";
  const pay = get("pay-elqr");
  if (paymentUrl) {
    pay.href = paymentUrl;
    pay.hidden = false;
  } else pay.remove();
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

if (typeof module !== "undefined") module.exports = renderCard;
