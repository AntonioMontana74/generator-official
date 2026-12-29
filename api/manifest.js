module.exports = (req,res) => {
  const id=req.query.id;
  if(id!==undefined && (typeof id!=="string" || !/^[a-zA-Z0-9_-]{16}$/.test(id))) return res.status(400).end();
  const start=id?"/c/"+id:"/";
  res.setHeader("Content-Type","application/manifest+json; charset=utf-8");
  res.end(JSON.stringify({
    name:"OneTap",short_name:"OneTap",id:start,start_url:start,scope:start,
    display:"standalone",theme_color:"#080808",background_color:"#080808",
    icons:[192,512].map(size=>({src:"/onetap-"+size+".png",sizes:size+"x"+size,type:"image/png",purpose:"any maskable"}))
  }));
};
