module.exports = (req,res) => {
  res.setHeader("Cache-Control","private, no-store");
  res.setHeader("X-Content-Type-Options","nosniff");
  if(req.method !== "POST") return res.status(405).end();
  const data = typeof req.body === "string" ? Object.fromEntries(new URLSearchParams(req.body)) : req.body || {};
  const {name,phone} = data;
  if(typeof name !== "string" || !name.trim() || name.length > 100 || typeof phone !== "string" || !/^\+?\d{8,15}$/.test(phone)) return res.status(400).end();
  const esc = s => s.replace(/[\x00-\x1f\x7f]/g," ").replace(/[\\;,]/g,"\\$&");
  const card = ["BEGIN:VCARD","VERSION:3.0","N:;"+esc(name)+";;;","FN:"+esc(name),"TEL;TYPE=CELL,VOICE:"+phone];
  for(const key of ["instagram","telegram","whatsapp","2gis"]){
    const url=data[key];
    if(typeof url==="string" && /^https:\/\/[^\s]{1,2048}$/.test(url)) card.push((key==="whatsapp"?"NOTE:WhatsApp ":"URL:")+esc(url));
  }
  res.setHeader("Content-Type","text/vcard; charset=utf-8");
  res.setHeader("Content-Disposition",'inline; filename="ONETAP.vcf"');
  res.status(200).end([...card,"END:VCARD",""].join("\r\n"));
};
