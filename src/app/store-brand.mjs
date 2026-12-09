export function paintBrandInfo(root,brand) {
  if(!brand) return;
  for(const [field,value] of Object.entries(brand)) {
    if(!["hotline","address","serviceHours"].includes(field) || !value) continue;
    for(const element of root.querySelectorAll('[data-brand-field="'+field+'"]')) element.textContent=value;
  }
}

export function paintSearchMeta(meta) {
  if(!meta) return;
  if(meta.title) document.title=meta.title;
  for(const name of ["keywords","description"]){
    if(!meta[name]) continue;
    let element=document.head.querySelector('meta[name="'+name+'"]');
    if(!element){
      element=document.createElement("meta");
      element.name=name;
      document.head.append(element);
    }
    element.content=meta[name];
  }
}

export function paintAd(root,ads,slot,now=Date.now()) {
  if(!root) return;
  const ad=ads.find(row=>row.slot===slot&&row.validFrom<=now&&row.validUntil>now&&
    /^assets\/[a-z0-9_./-]+\.(?:png|jpe?g|webp|svg)$/i.test(row.path)&&!row.path.includes("..")&&
    /^(?:index|public|buyer|supplier|platform)\.html(?:[?#][^<>:"']*)?$/.test(row.target));
  root.replaceChildren();
  root.hidden=!ad;
  if(!ad) return;
  const link=document.createElement("a");
  link.href=ad.target;
  const image=document.createElement("img");
  image.src=ad.path;
  image.alt=ad.title;
  link.append(image);
  root.append(link);
}
