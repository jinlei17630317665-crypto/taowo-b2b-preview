import {getActor} from "./session.mjs?v=taowo-b2b-admin1";
import {store} from "../store.mjs";
import {readRfq} from "../domain/rfq.mjs";
import {catalog,unitPrice,categoryData} from "../domain/product-data.mjs";
import {projectCatalog,storefrontShop,shopCategories} from "../domain/catalog.mjs";
import {executeOperations,portalOperations} from "../domain/operations.mjs";
import {mountOperations} from "../pages/operations.mjs";
import {paintAd,paintBrandInfo,paintSearchMeta} from "./store-brand.mjs";

const params=new URLSearchParams(location.search);
const view=params.get("view")??"opportunities";
const id=params.get("id")??"";
const host=document.getElementById("channelContent");
const account=document.getElementById("channelAccount");
const h=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const image=(path,fallback="assets/prod_cable.jpg")=>/^assets\/[a-z0-9_.-]+\.(?:png|jpe?g|webp|svg)$/i.test(path) ||
  /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(path) ? path : fallback;
const date=value=>Number.isFinite(value) ? new Date(value).toLocaleDateString("zh-CN") : "待确认";
const money=value=>(value/100).toLocaleString("zh-CN",{style:"currency",currency:"CNY"});
const route=(key,recordId="")=>"public.html?view="+encodeURIComponent(key)+(recordId?"&id="+encodeURIComponent(recordId):"");
const productLink=code=>"index.html?product="+encodeURIComponent(code);
const quoteLink=(shop,product)=>"buyer.html?"+new URLSearchParams({view:"new",supplier:shop,product:product?.name??"",spec:product?.spec??"",sku:product?.code??""});
const login=()=>"login.html?site=b2b&role=buyer&next="+encodeURIComponent(route(view,id));
const active=()=>getActor("buyer");
const empty=message=>'<p class="rfq-empty">'+message+'</p>';
const field=(label,content)=>'<label class="field"><span>'+label+'</span>'+content+'</label>';
const optionList=(values,first)=>'<option value="">'+first+'</option>'+values.map(value=>'<option>'+h(value)+'</option>').join("");
const button=(label,href,primary=false)=>'<a class="btn'+(primary?' btn-primary':'')+'" href="'+h(href)+'">'+label+'</a>';
const intro=(label,title,body,actions="")=>'<header class="channel-intro"><div><small>'+label+'</small><h1>'+h(title)+'</h1><p>'+h(body)+'</p></div><div>'+actions+'</div></header>';
const byText=(needle,...values)=>!needle || values.join(" ").toLocaleLowerCase().includes(needle.toLocaleLowerCase());
function cards(items, render, message) {
  return items.length ? '<div class="channel-cards">'+items.map(render).join("")+'</div>' : empty(message);
}
function productCard(row,actor,inquiry=false) {
  const sku=row.skus[0];
  const price=row.priceVisible!==false && sku ? money(unitPrice(row,sku,sku.moq,actor))+" 起" : "按量议价";
  const link=inquiry ? quoteLink(row.supplierId,row) : productLink(row.code);
  return '<article class="channel-card"><a href="'+h(link)+'"><img src="'+image(row.img)+'" alt="'+h(row.name)+'" width="240" height="170"></a>'+
    '<div><small>'+h(row.cat)+' · '+h(row.supplier)+'</small><h2><a href="'+h(link)+'">'+h(row.name)+'</a></h2><p>'+h(row.spec)+'</p>'+
    '<div class="channel-card-actions"><strong class="num">'+(inquiry?"按量议价":price)+'</strong>'+button(inquiry?"立即询价":"选规格",link)+'</div></div></article>';
}
function filters(viewKey,controls,render) {
  host.insertAdjacentHTML("beforeend",'<form class="rfq-panel channel-filters" role="search">'+controls+
    field("关键词",'<input name="q" type="search" maxlength="80" placeholder="品名或关键词">')+
    '<button class="btn" type="submit">检索</button></form><section id="channelResults" aria-label="检索结果"></section>');
  const form=host.querySelector("form");
  const result=host.querySelector("#channelResults");
  const update=()=>{result.innerHTML=render(Object.fromEntries(new FormData(form)));};
  form.onsubmit=event=>{event.preventDefault();update();};
  form.onchange=update;
  form.oninput=event=>{if(!event.isComposing) update();};
  form.addEventListener("compositionend",update);
  const values=new URLSearchParams(location.search);
  for (const field of form.elements) if(field.name&&values.has(field.name)) field.value=values.get(field.name);
  update();
}

function showOpportunities(state,products) {
  host.innerHTML=intro("企业寻源","询价商品与采购商机","按类别寻找定制货源，参与公开采购项目。",button("发布采购询价","buyer.html?view=new",true));
  const goods=id!=="open";
  const general=route("opportunities");
  host.insertAdjacentHTML("beforeend",'<nav class="channel-view-tabs" aria-label="询价频道">'+
    '<a href="'+general+'"'+(goods?' aria-current="page"':'')+'>可询价商品</a><a href="'+route("opportunities","open")+'"'+(!goods?' aria-current="page"':'')+'>公开采购商机</a></nav>');
  const inquiries=readRfq(state,{end:"guest"}).inquiries;
  const categories=[...new Set([...Object.keys(categoryData),...products.map(item=>item.cat)])];
  const category=field("行业类目",'<select name="cat">'+optionList(categories,"全部类目")+'</select>');
  if (goods) {
    filters(view,category,({cat,q})=>cards(products.filter(item=>item.sellMode!=="现货"&&(!cat||item.cat===cat)&&byText(q,item.name,item.spec,item.supplier)),item=>productCard(item,active(),true),"暂未找到可询价商品。"));
    return;
  }
  filters(view,category+field("收货地区",'<select name="region">'+optionList([...new Set(inquiries.map(row=>row.region))],"全部地区")+'</select>')+
    field("状态",'<select name="status"><option value="">全部状态</option><option>报价中</option><option>已截止</option><option>已定标</option></select>'),values=>{
      const rows=inquiries.filter(row=>{
        const status=["待报价","报价中"].includes(row.status)?"报价中":row.status==="已转订单"||row.status==="已定标"?"已定标":"已截止";
        row.channelStatus=status;
        const detail=row.lines.map(line=>line.name+" "+line.spec).join(" ");
        const keywords={"电线电缆":/电线|电缆|线缆|线材/,"流体阀门":/阀|管件|法兰|流体/,"低压配电":/断路|配电|漏电|电工/,"电动工具":/磨|扳手|电钻|工具/,"紧固辅料":/螺|紧固|防护|劳保/};
        const byCategory=keywords[values.cat];
        return (!values.status||values.status===status)&&(!values.region||values.region===row.region)&&
          (!values.cat||(byCategory ? byCategory.test(detail) : detail.includes(values.cat)))&&byText(values.q,row.title,row.id,detail);
      });
      return rows.length?rows.map(row=>'<article class="rfq-panel channel-opportunity"><div><small>'+h(row.id)+' · '+h(row.region)+'</small><h2>'+h(row.title)+'</h2><p>'+
        h(row.companyName)+' · '+row.lineCount+' 项物料 · '+h(row.lines[0]?.spec)+'</p><p class="num">交期 '+date(row.deliveryAt)+' · 截止 '+date(row.deadlineAt)+' · '+row.quoteCount+' 家已报价</p></div>'+
        '<div><span class="tag tag-blue">'+row.channelStatus+'</span>'+
        (row.channelStatus==="报价中"?button("立即参与报价","supplier.html?view=request&id="+encodeURIComponent(row.id)):"")+'</div></article>').join(""):empty("暂无符合条件的采购商机。");
    });
}

function openShops(state,products) {
  const shopImage=(path,fallback)=>/^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(path??"") && path.length<480000 ? path : image(path,fallback);
  const shops=portalOperations(state,active()).publicSuppliers.flatMap(record=>{
    const shop=storefrontShop(state,record.id)??{};
    if (["已停用","暂停营业","关闭","下线","suspended"].includes(shop.status)) return [];
    const goods=products.filter(item=>item.supplierId===record.id);
    const groups=shopCategories(state,record.id);
    const featured=new Map((shop.featured??[]).map((code,index)=>[code,index]));
    goods.sort((a,b)=>(featured.get(a.code)??Number.MAX_SAFE_INTEGER)-(featured.get(b.code)??Number.MAX_SAFE_INTEGER));
    return [{...record,...shop,name:shop.name||record.shopName,goods,score:record.score??(record.id==="supplier-east"?4.9:4.7),
      groups,featured,categories:[...new Set([...groups.map(item=>item.name),...goods.map(item=>item.cat)])],region:record.region||goods[0]?.region||"中国"}];
  });
  if (view==="shops") {
    host.innerHTML=intro("认证货源","优选供应商","按主营品类、所在地和履约服务查找供应商。");
    const categories=[...new Set([...Object.keys(categoryData),...shops.flatMap(shop=>shop.goods.map(item=>item.cat))])];
    filters(view,field("主营品类",'<select name="cat">'+optionList(categories,"全部类目")+'</select>')+
      field("所在地",'<select name="region">'+optionList([...new Set(shops.map(row=>row.region))],"全部地区")+'</select>')+
      field("排序",'<select name="sort"><option value="">默认</option><option value="score">评分从高到低</option></select>'),values=>{
        const rows=shops.filter(shop=>(!values.cat||shop.categories.includes(values.cat))&&(!values.region||shop.region===values.region)&&byText(values.q,shop.name,shop.categories));
        if (values.sort==="score") rows.sort((a,b)=>b.score-a.score);
        return cards(rows,shop=>'<article class="channel-card"><div><div class="channel-shop-identity"><img class="channel-shop-logo" src="'+image(shop.logo,"assets/taowo_logo.png")+'" alt="">'+
          '<div><small>'+h(shop.goods.some(row=>row.manufacturer===shop.name&&/制造|厂/.test(shop.name))?"实力源头厂家":/经销|授权/.test(shop.certifications??"")?"授权经销商":"已认证企业")+' · '+h(shop.region)+'</small>'+
          '<h2><a href="'+route("shop",shop.id)+'">'+h(shop.name)+'</a></h2></div></div><p>'+h(shop.banner||shop.categories.join(" · ")||"工业品供应")+'</p>'+
          '<div class="channel-shop-thumbs">'+shop.goods.slice(0,3).map(item=>'<a href="'+route("shop",shop.id)+'"><img src="'+image(item.img)+'" alt="'+h(item.name)+'" width="96" height="80"></a>').join("")+'</div>'+
          '<div class="channel-card-actions"><strong class="num">'+shop.goods.length+' 款在售　'+shop.score.toFixed(1)+' 分</strong>'+button("进入店铺",route("shop",shop.id))+'</div></div></article>',"暂未找到符合条件的店铺。");
      });
    return;
  }
  const shop=shops.find(row=>row.id===id);
  if (!shop) {
    host.innerHTML=intro("优选店铺","当前店铺不可访问","店铺尚未开通或已暂停营业。",button("返回店铺列表",route("shops")));
    return;
  }
  if (shop.title) document.title=shop.title+"｜韬沃 B2B 供应链商城系统";
  for (const key of ["description","keywords"]) {
    if (!shop[key]) continue;
    let meta=document.head.querySelector('meta[name="'+key+'"]');
    if (!meta) {
      meta=document.createElement("meta");
      meta.name=key;
      document.head.append(meta);
    }
    meta.content=shop[key];
  }
  host.dataset.shopTheme=/展厅|品牌|旗舰/.test(shop.style??"") ? "showroom" : "industrial";
  host.innerHTML=intro("优选店铺 · 企业认证",shop.portalTitle||shop.name,shop.banner||shop.about||shop.description||"供货品类与交付能力",button("向本店询价",quoteLink(shop.id),true));
  const buyer=active();
  const saved=state.operations?.saved?.[buyer?.companyId]?.shops?.includes(shop.id);
  const now=Date.now();
  const offers=(state.promotions??[]).filter(row=>row.supplierId===shop.id&&row.kind==="coupon"&&row.enabled&&row.status==="已启用"&&
    (row.validFrom??0)<=now&&(row.validUntil??Infinity)>now);
  const assets=shop.bannerImage?'<img class="channel-shop-banner" src="'+shopImage(shop.bannerImage)+'" alt="'+h(shop.name)+'">':"";
  const logo=shop.logo?'<img class="channel-shop-logo" src="'+shopImage(shop.logo,"assets/taowo_logo.png")+'" alt="'+h(shop.name)+'标识">':"";
  const phone=shop.hotline?'<p><strong>客服热线</strong> <a href="tel:'+h(shop.hotline.replace(/[^\d+]/g,""))+'">'+h(shop.hotline)+'</a></p>':"";
  host.insertAdjacentHTML("beforeend",assets+'<section class="rfq-panel channel-shop-profile"><div class="channel-shop-identity">'+logo+
    '<div><h2>店铺资质与服务</h2><p>'+h(shop.name)+' · '+h(shop.region)+' · 履约评分 '+shop.score.toFixed(1)+'</p></div></div>'+
    '<p>'+h(shop.about||shop.description||shop.categories.join(" · "))+'</p>'+phone+
    (shop.certifications?'<p><strong>资质荣誉</strong> '+h(shop.certifications)+'</p>':"")+
    '<div class="channel-card-actions"><button type="button" class="btn" data-shop-save>'+ (saved?"取消收藏":"收藏店铺")+'</button>'+
    '<p id="shopActionStatus" role="status"></p></div>'+
    (offers.length?'<div class="channel-coupon-list">'+offers.map(offer=>{
      const held=state.coupons?.some(row=>row.offerId===offer.id&&row.buyerId===buyer?.companyId);
      const soldOut=(offer.claimed??0)>=(offer.quantity??Infinity);
      return '<div><strong>'+h(offer.name||offer.title)+'</strong><p class="num">满 '+money(offer.thresholdCents??0)+' 减 '+money(offer.discountCents??0)+'</p>'+
        '<button class="btn btn-sm" data-coupon="'+h(offer.id)+'" type="button"'+(held?' disabled>已领取':soldOut?' disabled>已抢光':'>领取店铺券')+'</button></div>';
    }).join("")+'</div>':'')+'</section>');
  const categoryOptions=['<option value="">全部商品</option>',
    ...shop.groups.map(group=>'<option value="'+h(group.id)+'">'+(group.parentId?"　":"")+h(group.name)+'</option>'),
    ...[...new Set(shop.goods.map(item=>item.cat))].map(cat=>'<option>'+h(cat)+'</option>')].join("");
  filters(view,field("店内分类",'<select name="cat">'+categoryOptions+'</select>')+
    field("排序",'<select name="sort"><option value="">主推商品</option><option value="asc">价格从低到高</option><option value="desc">价格从高到低</option></select>'),values=>{
      const price=item=>item.priceVisible===false ? Number.MAX_SAFE_INTEGER : unitPrice(item,item.skus[0],item.moq,buyer);
      const group=shop.groups.find(row=>row.id===values.cat);
      const matchingGroup=item=>item.shopCategoryId===group.id || shop.groups.find(row=>row.id===item.shopCategoryId)?.parentId===group.id ||
        (!item.shopCategoryId && group.categoryId && item.categoryPath?.includes(group.categoryId));
      const rows=shop.goods.filter(item=>(!values.cat||(group?matchingGroup(item):item.cat===values.cat))&&byText(values.q,item.name,item.code,item.spec));
      if (values.sort) rows.sort((a,b)=>a.priceVisible===false||b.priceVisible===false ? Number(a.priceVisible===false)-Number(b.priceVisible===false) :
        (values.sort==="asc"?1:-1)*(price(a)-price(b)));
      return cards(rows,item=>productCard(item,buyer,item.sellMode==="询价"),"店内暂无符合条件的商品。");
    });
}

let cleanup;
const go=(key,record)=>location.assign(route(key,record));
const run=action=>store.update(draft=>executeOperations(draft,active(),action));
function dialog(title,text,{reason=false}={}) {
  const popup=document.getElementById("channelConfirmation");
  popup.querySelector("h2").textContent=title;
  popup.querySelector("p").textContent=text;
  const input=popup.querySelector("textarea");
  input.closest("label").hidden=!reason;
  input.value="";
  input.required=reason;
  popup.returnValue="";
  popup.showModal();
  return new Promise(resolve=>popup.addEventListener("close",()=>resolve(popup.returnValue==="ok" ? reason ? input.value.trim() : true : false),{once:true}));
}
function paint() {
  if (typeof cleanup==="function") cleanup();
  const buyer=active();
  account.textContent=buyer?"采购商中心":"采购商登录";
  account.href=buyer?"buyer.html":login();
  const state=store.get();
  const portal=portalOperations(state,buyer??getActor("supplier"));
  paintBrandInfo(document,portal.brand);
  if (view==="news"||view==="points") paintSearchMeta(portal.seo?.[view]);
  paintAd(document.getElementById("channelAd"),portal.ads,view==="news"?"资讯频道侧栏":"");
  const products=projectCatalog(state,catalog,buyer).filter(row=>row.status==="selling");
  if (view==="opportunities") return showOpportunities(state,products);
  if (["shops","shop"].includes(view)) return openShops(state,products);
  if (["points","news","registration"].includes(view)) {
    cleanup=mountOperations(host,{view,id,state,actor:buyer??getActor("supplier"),end:"public",go,run,refresh:paint,login,dialog});
    return;
  }
  host.innerHTML=intro("商城频道","当前页面不可访问","请返回商城继续选型。",button("返回现货商品","index.html#catalogResults"));
}

host.addEventListener("click",async event=>{
  const control=event.target.closest("[data-shop-save],[data-coupon]");
  if (!control) return;
  if (!active()) return location.assign(login());
  try {
    await run(control.hasAttribute("data-shop-save")?
      {type:"favorite.toggle",kind:"shops",id}:{type:"coupon.claim",id:control.dataset.coupon});
    paint();
    host.querySelector("#shopActionStatus").textContent="已保存到采购商中心。";
  } catch(error) {
    host.querySelector("#shopActionStatus").textContent=error.message;
  }
});
window.addEventListener("storage",()=>{if(!host.querySelector("form:focus-within"))paint();});
paint();
