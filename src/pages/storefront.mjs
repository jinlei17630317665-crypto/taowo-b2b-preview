import {catalog,categoryData,regions,agreementFor,tierOf,unitPrice,selectProducts,nextQuantity,quoteSelection,mergeCart} from "../domain/product-data.mjs";
export {catalog,unitPrice,selectProducts,nextQuantity,quoteSelection,mergeCart};

const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
const money = cents => "¥" + (cents/100).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2});

const pageSize = 10;
const defaultFilters = () => ({
  query:"", scope:"goods", cat:"", group:"", type:"", leaf:"", attributes:{}, brand:[], standard:[],
  mode:[], material:[], min:null, max:null, inStock:false, agreement:false, sort:"default"
});
const arrow = '<svg viewBox="0 0 24 24" class="ico" aria-hidden="true"><path d="m12 5-7 7 7 7M5 12h14"/></svg>';

async function initStorefront() {
  const {getActor,authenticate,loginError,logout} = await import("../app/session.mjs?v=taowo-b2b-admin1");
  const {readRfq} = await import("../domain/rfq.mjs");
  const {store} = await import("../store.mjs");
  const {projectCatalog,storefrontCategories,freightEstimate} = await import("../domain/catalog.mjs");
  const {executeOperations,portalOperations} = await import("../domain/operations.mjs");
  const {paintAd,paintBrandInfo,paintSearchMeta} = await import("../app/store-brand.mjs");
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const media = matchMedia("(max-width: 680px)");
  const collapseMedia = matchMedia("(max-width: 860px)");
  const resultPanel = $("#catalogResults");
  const dialog = $("#storeDialog");
  const detailHost = $("#view-detail");
  let layout = media.matches ? "grid" : "table";
  let explicitLayout = false;
  let page = 1;
  let filters = defaultFilters();
  let detail;
  let activeTab = "photo";
  let quantities = {};
  let destination = "shanghai";
  let resume;
  let toastTimer;
  let banners=[];
  let bannerIndex=0;
  const actor = () => getActor("buyer");
  const projected = (state=store.get(),buyer=actor())=>projectCatalog(state,catalog,buyer).filter(row=>row.status==="selling"&&row.sellMode!=="询价");
  let visibleCatalog=projected();
  const cart = () => store.get().carts?.[actor()?.companyId] ?? [];
  const canEdit = buyer => buyer?.end === "buyer" && (buyer.role === "procurement" || buyer.role === "owner");
  const canOrder = buyer => buyer?.end === "buyer";
  const destinationKey="taowo-b2b.portal-region";
  const site=$("#siteRegion");
  const remembered=localStorage.getItem(destinationKey);
  if (Object.hasOwn(regions,remembered)) destination=remembered;
  site.innerHTML=Object.entries(regions).map(([key,[name]])=>'<option value="'+key+'">'+name+'</option>').join("");
  site.value=destination;
  site.onchange=()=>{
    destination=site.value;
    localStorage.setItem(destinationKey,destination);
    if(detail) renderDetail();
  };

  function notify(message) {
    const toast = $("#storeToast");
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; },3500);
  }
  const updateHeader = () => {
    const buyer = actor();
    const items = cart();
    $("#cartNum").textContent = String(items.reduce((sum,row)=>sum+row.qty,0));
    $("#signInBtn").textContent = buyer ? (buyer.name || "采购账号") : "登录";
    $("#signInBtn").title = buyer ? buyer.companyName || "采购账号" : "采购商登录";
    const note=$("#buyerNote");
    if (buyer) {
      const state=store.get();
      const {inquiries,orders}=readRfq(state,buyer);
      const company=state.operations?.companies?.find(row=>row.id===buyer.companyId);
      const approvalStates=["待一级审核","待二级审核"];
      const receiptStates=["待确认收货","待自提核销"];
      const orderReview=orders.filter(row=>approvalStates.includes(row.status)).length;
      const quoteReview=inquiries.filter(row=>approvalStates.includes(row.award?.status)).length;
      const receipt=orders.filter(row=>receiptStates.includes(row.status)).length;
      const signing=orders.filter(row=>row.status==="待确认电子合同").length;
      const payment=orders.filter(row=>row.status==="待支付").length;
      const unread=state.operations?.messages?.filter(row=>row.end==="buyer"&&row.companyId===buyer.companyId&&!row.readBy?.[buyer.id]).length??0;
      $("#portalMessages").textContent="站内消息"+(unread?" "+unread:"");
      const ordersAt=states=>"buyer.html?view=orders&amp;status="+encodeURIComponent(states.join("|"));
      const reviewLink=orderReview&&quoteReview?"buyer.html?view=buyer-home":orderReview?ordersAt(approvalStates):"buyer.html?view=approvals";
      note.innerHTML = '<span class="store-buyer-profile"><strong>'+esc(buyer.companyName||"采购企业")+'</strong>'+
        '<span class="tag tag-blue">'+esc(company?.tier??"企业会员")+'</span><span class="num">'+
        (state.points?.[buyer.companyId]??0).toLocaleString("zh-CN")+' 积分</span></span><span class="store-buyer-indicators">'+
        '<a href="'+reviewLink+'">待审核 <b class="num">'+(orderReview+quoteReview)+'</b></a>'+
        '<a href="'+ordersAt(["待确认电子合同"])+'">待签合同 <b class="num">'+signing+'</b></a>'+
        '<a href="'+ordersAt(["待支付"])+'">待支付 <b class="num">'+payment+'</b></a>'+
        '<a href="'+ordersAt(receiptStates)+'">待收货 <b class="num">'+receipt+'</b></a></span>';
    } else {
      note.innerHTML='<a href="login.html?site=b2b&amp;role=buyer">登录查看企业订单</a> · <a href="public.html?view=registration">企业注册与开店</a>';
      $("#portalMessages").textContent="站内消息";
    }
    $("#agreementFilter").hidden = !buyer;
  };
  function updateOpportunities() {
    const notices = readRfq(store.get(), {end:"guest"}).inquiries
      .sort((a,b)=>b.publishedAt-a.publishedAt).slice(0,3);
    const date = new Intl.DateTimeFormat("zh-CN",{month:"numeric",day:"numeric"});
    $("#openNotices").innerHTML = notices.length ? notices.map(row=>
      '<li><span class="notice-title"><b>'+esc(row.title)+'</b><small>'+esc(row.companyName)+' · '+row.lineCount+' 项物料</small></span>'+
      '<span>'+esc(row.status)+' · '+esc(date.format(row.deadlineAt))+' 截止 · '+esc(date.format(row.deliveryAt))+' 交付</span>'+
      '<a class="btn btn-sm" href="supplier.html?view=request&amp;id='+encodeURIComponent(row.id)+'">'+
      (["待报价","报价中"].includes(row.status)?"查看并报价":"查看")+'</a></li>'
    ).join("") : '<li>暂无公开寻源，可使用「发布询价」提交采购需求。</li>';
  }
  function renderDialog(title,content) {
    dialog.innerHTML = '<div class="store-dialog-content"><header><h2 id="storeDialogTitle">'+esc(title)+'</h2><button type="button" class="btn btn-sm" data-dialog-close aria-label="关闭">关闭</button></header>'+content+'</div>';
    if (!dialog.open) dialog.showModal();
  }
  function signIn(after) {
    resume = after;
    renderDialog("采购商登录", '<form id="storeLogin" class="store-login"><label for="storeAccount">账号或手机号</label><input id="storeAccount" name="account" autocomplete="username" required><label for="storePassword">登录密码</label><input id="storePassword" name="password" type="password" autocomplete="current-password" required><p class="store-inline-error" id="storeLoginError" role="alert" hidden></p><div class="dialog-actions"><button type="submit" class="btn btn-primary">登录</button></div></form>');
    $("#storeAccount").focus();
  }
  function withBuyer(next, purchasing = false) {
    const buyer = actor();
    if (!canOrder(buyer)) {
      signIn(() => withBuyer(next,purchasing));
      return;
    }
    if (purchasing && !canEdit(buyer)) {
      notify("当前岗位没有采购操作权限，请联系企业管理员。");
      return;
    }
    return next(buyer);
  }
  function modalLink(url) {
    const createsInquiry = new URL(url, location.href).searchParams.get("view") === "new";
    return withBuyer(buyer => {
      if (createsInquiry && buyer.role !== "procurement") {
        notify("当前岗位没有发起询价的权限。");
        return;
      }
      location.assign(url);
    });
  }
  function inquiryLink(product,sku) {
    const qs = new URLSearchParams({view:"new"});
    if (product) {
      qs.set("product",product.name);
      qs.set("sku",sku?.code || product.skus[0].code);
      qs.set("spec",sku?.spec || product.spec);
      if (product.supplierId) qs.set("supplier",product.supplierId);
    } else if (filters.query) qs.set("keyword",filters.query);
    return "buyer.html?"+qs.toString();
  }
  function setFilter(name,value) {
    filters[name] = value;
    page = 1;
    renderCatalog();
  }
  function fillSelect(selector,options,chosen,label) {
    const field = $(selector);
    field.innerHTML = '<option value="">'+esc(label)+'</option>'+options.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");
    field.value = chosen;
    field.disabled = !options.length;
  }
  function checks(selector,name,values) {
    $(selector).innerHTML = values.map(([value,count]) =>
      '<label class="facet-opt"><input type="checkbox" name="'+name+'" value="'+esc(value)+'"'+(filters[name].includes(value)?" checked":"")+'><span>'+esc(value)+'</span><span class="cnt num">'+count+'</span></label>'
    ).join("");
  }
  const frequencies = (items,key) => [...new Set(items.map(item=>item[key]))].sort().map(value=>[value,items.filter(item=>item[key]===value).length]);
  function renderFilterBoxes() {
    const subset = filters.cat ? visibleCatalog.filter(item=>item.cat===filters.cat) : visibleCatalog;
    const categories=storefrontCategories(store.get());
    const roots=categories.filter(item=>item.level===1);
    fillSelect("#categoryFilter",[...new Set([...roots.map(item=>item.name),...visibleCatalog.map(item=>item.cat)])],filters.cat,"全部类目");
    fillSelect("#subCategoryFilter",filters.cat ? [...new Set(subset.map(item=>item.group))] : [],filters.group,"不限子类目");
    fillSelect("#typeFilter",filters.group ? [...new Set(subset.map(item=>item.type))] : [],filters.type,"不限商品类型");
    const leafIds=new Set(subset.filter(item=>!filters.type||item.type===filters.type).map(item=>item.categoryPath?.at(3)));
    const leaves=categories.filter(item=>item.level===4&&leafIds.has(item.id));
    const leaf=$("#leafFilter");
    leaf.innerHTML='<option value="">不限细分类目</option>'+leaves.map(node=>'<option value="'+esc(node.id)+'">'+esc(node.name)+'</option>').join("");
    leaf.value=filters.leaf;
    leaf.disabled=!filters.type||!leaves.length;
    checks("#brandChecks","brand",frequencies(subset,"brand"));
    checks("#modeChecks","mode",frequencies(subset,"mode"));
    checks("#stdChecks","standard",frequencies(subset,"std"));
    checks("#techChecks","material",filters.cat ? frequencies(subset,"material") : []);
    $("#techFilterGroup").hidden = !filters.cat;
    if (filters.cat) $("#techFilterGroup .facet-head").textContent = categoryData[filters.cat]?.[1] ?? "技术属性";
    const selectedProducts=subset.filter(item=>(!filters.group||item.group===filters.group)&&(!filters.type||item.type===filters.type)&&(!filters.leaf||item.categoryPath?.includes(filters.leaf)));
    const attributes=new Map(categories.filter(node=>selectedProducts.some(item=>item.categoryPath?.includes(node.id))).flatMap(node=>node.attributes.map(attr=>[attr.id,attr])));
    for (const key of Object.keys(filters.attributes)) if(!attributes.has(key)) delete filters.attributes[key];
    $("#boundAttributes").innerHTML=[...attributes.values()].map(attr=>{
      const options=[...new Set(selectedProducts.flatMap(item=>item.attributes?.[attr.id]??[]).map(String))];
      return options.length?'<label class="field"><span>'+esc(attr.name)+'</span><select data-attribute="'+esc(attr.id)+'"><option value="">不限</option>'+
        options.map(value=>'<option'+(filters.attributes[attr.id]===value?' selected':'')+'>'+esc(value)+'</option>').join("")+'</select></label>':"";
    }).join("");
    $("#chkStock").checked = filters.inStock;
    $("#chkAgree").checked = filters.agreement;
    all("[data-cat]").forEach(button=>{
      const active = button.dataset.cat===filters.cat;
      button.classList.toggle("on",active);
      button.setAttribute("aria-pressed",String(active));
    });
  }
  function setCategory(category) {
    filters.cat = category;
    filters.group = "";
    filters.type = "";
    filters.leaf = "";
    filters.attributes = {};
    filters.material = [];
    // Category-specific attributes should not leave an invisible constraint.
    const subset = category ? visibleCatalog.filter(item=>item.cat===category) : visibleCatalog;
    for (const key of ["brand","standard","mode"]) filters[key] = filters[key].filter(value=>subset.some(row=>row[key==="standard"?"std":key]===value));
    page = 1;
    renderFilterBoxes();
    renderCatalog();
  }
  function clearFilters() {
    filters = defaultFilters();
    page = 1;
    for (const id of ["kwInput","minPriceInp","maxPriceInp"]) document.getElementById(id).value = "";
    $("#searchScope").value = "goods";
    renderFilterBoxes();
    renderCatalog();
  }
  const moveToResults = () => resultPanel.scrollIntoView({block:"start",behavior:"instant"});
  function updateChips() {
    const scalar = [
      ["query",filters.query],
      ["cat",filters.cat],["group",filters.group],["type",filters.type],
      ["min",filters.min==null?"":"最低 "+filters.min+" 元"],
      ["max",filters.max==null?"":"最高 "+filters.max+" 元"],
      ["inStock",filters.inStock?"仅看有货":""],["agreement",filters.agreement?"本企协议价":""]
    ];
    const selected = [...scalar,...["brand","mode","standard","material"].flatMap(key=>filters[key].map(v=>[key,v]))].filter(([,label])=>label);
    const chips = $("#selectedFilters");
    chips.hidden = !selected.length;
    chips.innerHTML = selected.map(([key,value])=>'<button type="button" class="btn btn-sm" data-chip="'+key+'" data-value="'+esc(value)+'" aria-label="移除 '+esc(value)+'">'+esc(value)+' <span aria-hidden="true">×</span></button>').join("") +
      '<button type="button" class="store-text-button" data-clear>清空</button>';
    const count = $("#filterCount");
    count.hidden = !selected.length;
    count.textContent = selected.length+" 项";
  }
  const detailHref = code => "index.html?product="+encodeURIComponent(code);
  const hasAgreement=(item,buyer)=>agreementFor(item,buyer)!=null||item.skus.some(sku=>sku.agreementCents != null);
  const priceBlock = (item,buyer) => item.priceVisible===false?'<span>登录查价</span>': '<b class="store-price num">'+money(unitPrice(item,item.skus[0],item.skus[0].moq,buyer))+'</b><small> /'+esc(item.unit)+'</small>'+(!hasAgreement(item,buyer)?"":'<span class="tag tag-amber">专属协议价</span>');
  const field = (label,value,klass="") => '<td class="'+klass+'" data-label="'+esc(label)+'"><span class="mobile-cell-value">'+value+'</span></td>';
  const quickAdd = item => item.skus[0].stock<item.skus[0].moq || item.priceVisible===false
    ? '<a class="btn btn-sm" href="'+esc(inquiryLink(item))+'" data-protected>转询价</a>'
    : '<button type="button" class="btn btn-sm" data-quick-add="'+item.code+'">加入进货单</button>';
  function renderCatalog() {
    const buyer = actor();
    const invalid = filters.min!=null && filters.max!=null && filters.min>filters.max;
    $("#priceFilterError").hidden = !invalid;
    $("#priceFilterError").textContent = invalid ? "最高价不得低于最低价。" : "";
    const items = invalid ? [] : selectProducts(filters,visibleCatalog,buyer);
    const storeMode = filters.scope==="shop" && Boolean(filters.query);
    const tableMode = layout==="table";
    const pages = Math.ceil(items.length/pageSize);
    page = Math.max(1,Math.min(page,pages));
    const current = items.slice((page-1)*pageSize,page*pageSize);
    $("#catalogAvailableCount").textContent = visibleCatalog.length+" 款在售商品";
    $("#skuTotal").textContent = String(items.length);
    $("#emptyInquiry").href = inquiryLink();
    $("#catalogEmpty").hidden = invalid || Boolean(items.length);
    $("#tableContainer").hidden = !tableMode || storeMode || !items.length;
    $("#gridContainer").hidden = tableMode || storeMode || !items.length;
    all("[data-layout]").forEach(button=> {
      button.classList.toggle("on",button.dataset.layout===layout);
      button.setAttribute("aria-pressed",String(button.dataset.layout===layout));
    });
    all("[data-sort]").forEach(button=> {
      button.classList.toggle("on",button.dataset.sort===filters.sort);
      button.setAttribute("aria-pressed",String(button.dataset.sort===filters.sort));
    });
    $("#catalogTableBody").innerHTML = current.map(item=>{
      const image = '<img class="thumb-52" src="'+esc(item.img)+'" alt="" width="52" height="52" loading="lazy">';
      const desc = '<div class="prod-cell">'+image+'<div><a class="prod-link" href="'+detailHref(item.code)+'" data-detail="'+item.code+'">'+esc(item.name)+'</a><div class="store-subline">'+esc(item.code)+' · '+esc(item.supplier)+'</div></div></div>';
      return '<tr>'+ [
        field("商品",desc,"cell-primary"),
        field("核心参数",esc(item.spec)+'<div class="store-subline">'+esc(item.std)+'</div>'),
        field("供货模式",'<span class="tag tag-blue">'+esc(item.mode)+'</span>'),
        field("起订 / 步长",item.moq+" / "+item.step,"t-right num"),
        field("含税起价",priceBlock(item,buyer),"t-right"),
        field("可售库存",item.stock>0?item.stock+" "+esc(item.unit):"缺货","t-right num"),
        field("操作",quickAdd(item),"t-right")
      ].join("")+'</tr>';
    }).join("");
    $("#gridContainer").innerHTML = current.map(item=>
      '<article class="sku-card"><a class="sku-card-img" href="'+detailHref(item.code)+'" data-detail="'+item.code+'"><img src="'+esc(item.img)+'" alt="'+esc(item.name)+'" loading="lazy" width="240" height="240"></a><div class="sku-card-body"><div class="store-card-label"><span class="tag tag-blue">'+esc(item.mode)+'</span><span class="num">'+(item.stock ? item.stock+" "+esc(item.unit)+"在库" : "缺货")+'</span></div><a class="prod-link" href="'+detailHref(item.code)+'" data-detail="'+item.code+'">'+esc(item.name)+'</a><div class="store-subline">'+esc(item.spec)+'</div><div class="store-subline">'+esc(item.supplier)+' · '+item.moq+esc(item.unit)+'起订</div><div class="store-grid-actions"><span>'+priceBlock(item,buyer)+'</span>'+quickAdd(item)+'</div></div></article>'
    ).join("");
    const shops = $("#storeFinder");
    shops.hidden = !storeMode || !items.length;
    shops.innerHTML = [...new Set(items.map(i=>i.supplier))].map(company=>{
      const goods = items.filter(i=>i.supplier===company);
      return '<section><h3>'+esc(company)+'</h3><p>'+goods.length+' 款商品 · '+esc(goods[0].region)+'</p><ul>'+goods.map(item=>'<li><a class="prod-link" data-detail="'+item.code+'" href="'+detailHref(item.code)+'">'+esc(item.name)+'</a></li>').join("")+'</ul></section>';
    }).join("");
    const pager = $("#catalogPager");
    pager.hidden = storeMode || pages <= 1;
    pager.innerHTML = '<button class="btn" type="button" data-page="'+(page-1)+'"'+(page<=1?" disabled":"")+'>上一页</button><span class="num">第 '+page+' / '+Math.max(1,pages)+' 页</span><button class="btn" type="button" data-page="'+(page+1)+'"'+(page>=pages?" disabled":"")+'>下一页</button>';
    updateChips();
  }

  function historyKey() { return "taowo-b2b-view-history:"+ (actor()?.companyId || "guest"); }
  function localItems(key) {
    try { const list=JSON.parse(localStorage.getItem(key)); return Array.isArray(list) ? list : []; }
    catch { return []; }
  }
  function track(key,id) {
    localStorage.setItem(key,JSON.stringify([id,...localItems(key).filter(value=>value!==id)].slice(0,12)));
  }
  function saveProduct(product) {
    return withBuyer(async buyer=>{
      try {
        await store.update(draft=>{
          if (!draft.operations?.saved?.[buyer.companyId]?.products?.includes(product.code)) {
            executeOperations(draft,buyer,{type:"favorite.toggle",kind:"products",id:product.code});
          }
        });
        notify("已添加到本企业常购收藏。");
      } catch(error) {notify(error.message);}
    });
  }
  function showListDialog(kind) {
    if (kind==="help") {
      const {brand,decor}=portalOperations(store.get(),actor());
      const phone=brand.hotline.replace(/[^\d]/g,"");
      return renderDialog("韬沃科技客户服务", (decor.hideHotline?'':'<p>采购及商务咨询请联系 <a class="prod-link" href="tel:'+phone+'">'+esc(brand.hotline)+'</a>。</p>')+
        '<p>'+esc(brand.address)+' · '+esc(brand.serviceHours)+'</p>');
    }
    const draw = buyer => {
      const keys = kind==="saved" ? [...new Set([...(store.get().operations?.saved?.[buyer.companyId]?.products??[]),...localItems("taowo-b2b-saved:"+buyer.companyId)])] : localItems(historyKey());
      const picked = keys.map(code=>visibleCatalog.find(product=>product.code===code)).filter(Boolean);
      renderDialog(kind==="saved"?"常购收藏":"最近浏览", picked.length
        ? '<ul class="store-utility-list">'+picked.map(item=>'<li><a class="prod-link" data-detail="'+item.code+'" href="'+detailHref(item.code)+'">'+esc(item.name)+'</a>'+quickAdd(item)+'</li>').join("")+'</ul>'
        : '<p class="store-empty">当前没有'+(kind==="saved"?"收藏商品":"浏览记录")+'。</p>');
    };
    return kind==="saved" ? withBuyer(draw) : draw();
  }

  function detailTabCopy(product,tab) {
    if (tab==="photo") return '<img src="'+esc(product.img)+'" alt="'+esc(product.name)+'" width="520" height="520">';
    if (tab==="reviews") {
      const reviews=(store.get().trade?.reviews??[]).filter(row=>row.status==="已发布"&&row.productCodes?.includes(product.code));
      return '<div class="store-reviews">'+(reviews.map(row=>'<article><strong>'+esc(row.stars)+' / 5</strong><p>'+esc(row.body)+'</p></article>').join("")||'<p>这款商品暂无公开采购评价。</p>')+'</div>';
    }
    const fields = tab==="spec" ? [["基本规格",product.spec],["物料编码",product.code],["采购单位",product.unit]]
      : tab==="standard" ? [["执行标准",product.std],["技术属性",product.material],["供应商",product.supplier]]
      : [["供货方式",product.mode],["发货地",product.region],["起订量",product.moq+" "+product.unit]];
    return '<dl class="store-tech-spec">'+fields.map(([key,value])=>'<div><dt>'+esc(key)+'</dt><dd>'+esc(value)+'</dd></div>').join("")+'</dl>';
  }
  function renderDetail() {
    detailHost.hidden = !detail;
    $("#view-portal").hidden = Boolean(detail);
    if (!detail) return;
    const item = detail;
    const buyer = actor();
    const rfq = esc(inquiryLink(item));
    detailHost.innerHTML = [
      '<div class="wrap store-detail-wrap"><nav class="detail-breadcrumb" aria-label="当前位置"><a href="index.html#catalogResults" data-back>'+arrow+' 返回现货选型</a><span>/</span><span>'+esc(item.cat)+'</span><span>/</span><span>'+esc(item.code)+'</span></nav>',
      '<section class="panel" aria-labelledby="detTitle"><div class="detail-top-grid"><div><div class="stage-box" id="detStage">'+detailTabCopy(item,activeTab)+'</div><div class="tech-tab-row" aria-label="商品信息">',
      ...[["photo","商品主图"],["spec","技术规格"],["standard","执行标准"],["shipping","供货信息"],["reviews","采购评价"]].map(([id,title])=>'<button type="button" data-tech="'+id+'"><b>'+title+'</b></button>'),
      '</div></div><div><div class="store-detail-tags"><span class="tag tag-blue">'+esc(item.mode)+'</span><span class="tag tag-neutral">'+esc(item.std)+'</span><span class="tag tag-neutral">'+esc(item.brand)+'</span></div><h1 id="detTitle">'+esc(item.name)+'</h1>',
      '<p class="store-subline num">物料编码 '+esc(item.code)+' · 计量单位 '+esc(item.unit)+' · 发货地 '+esc(item.region)+'</p>',
      '<div class="ladder-strip num"><div class="ladder-agree-head" id="detailAgreement">'+(!hasAgreement(item,buyer)?'<span>合并同商品规格数量，自动计算批发阶梯价。</span>':
        '<div class="store-ladder-caption"><span class="tag tag-amber">专属协议价</span><strong>标准阶梯参考价</strong><small>享协议价的规格按下方含税单价结算。</small></div>')+'</div>',
      '<div class="ladder-cols" id="detLadder">'+item.tiers.map((tier,i)=>'<div class="ladder-col" data-tier="'+tier.min+'"><div class="q">'+tier.min+(item.tiers[i+1]?"–"+(item.tiers[i+1].min-1):" 及以上")+" "+esc(item.unit)+'</div><div class="p">'+(item.priceVisible===false?'登录查价':money(tier.cents))+'</div></div>').join("")+'</div></div>',
      '<div class="store-supplier-info"><div><strong>'+esc(item.supplier)+'</strong><p>'+esc(item.group)+' · '+esc(item.region)+'</p></div><a class="btn btn-sm" href="public.html?view=shop&amp;id='+encodeURIComponent(item.supplierId)+'">进入供应商店铺</a><button type="button" class="btn btn-sm" data-save>加入常购收藏</button></div>',
      '</div></div><div class="detail-bottom-grid"><div class="sku-table-wrap"><table class="data-table"><thead><tr><th>规格 / SKU</th><th class="t-right">可售库存</th><th class="t-right">起订 / 步长</th><th class="t-right">含税单价</th><th class="t-right">采购数量</th></tr></thead><tbody id="detSkuBody">',
      ...item.skus.map(sku=>{
        const available = sku.stock>=sku.moq;
        return '<tr>'+ [
          field("规格",'<b>'+esc(sku.spec)+'</b><div class="num store-subline">'+sku.code+'</div>',"cell-primary"),
          field("可售库存", sku.stock+" "+esc(item.unit),"t-right num"), field("起订 / 步长",sku.moq+" / "+sku.step,"t-right num"),
          field("含税单价",'<b class="store-price num" data-sku-price="'+sku.code+'"></b>',"t-right"),
          field("采购数量",available?'<div class="stepper num"><button type="button" data-delta="-1" data-sku="'+sku.code+'" aria-label="减少 '+esc(sku.spec)+' 数量">−</button><input type="number" min="0" max="'+sku.stock+'" step="1" inputmode="numeric" value="'+(quantities[sku.code]||0)+'" data-qty="'+sku.code+'" aria-label="'+esc(sku.spec)+' 采购数量" aria-describedby="skuerr-'+sku.code+'"><button type="button" data-delta="1" data-sku="'+sku.code+'" aria-label="增加 '+esc(sku.spec)+' 数量">+</button></div><small class="store-inline-error" id="skuerr-'+sku.code+'"></small>':'<a class="btn btn-sm" data-protected href="'+esc(inquiryLink(item,sku))+'">缺货 · 转询价</a>',"t-right")
        ].join("")+'</tr>';
      }),
      '</tbody></table></div><aside class="summary-dock num"><h2>批量采购汇总</h2>',
      '<div class="sum-line"><span>已选规格 / 数量</span><strong id="sumKinds"></strong></div><div class="sum-line"><span>货款小计</span><strong id="sumGoods"></strong></div><div class="sum-line" id="sumDiscount"><span>较目录价节省</span><strong id="sumSaved"></strong></div>',
      '<div class="sum-line"><label for="destCity">配送地区</label><select id="destCity">'+Object.entries(regions).map(([key,[name]])=>'<option value="'+key+'"'+(key===destination?' selected':'')+'>'+name+'</option>').join("")+'</select></div>',
      '<div class="sum-line"><span>预估运费</span><strong id="sumFreight"></strong></div><div class="sum-line store-grand"><span>预计含税合计</span><strong id="sumGrand"></strong></div>',
      '<p id="detErr" class="store-inline-error" role="status"></p><div class="store-detail-actions"><button type="button" class="btn" id="detAddBtn" data-cart-add>加入进货单</button><button type="button" class="btn btn-primary" id="detBuyBtn" data-buy-now>立即采购</button><a class="btn" href="'+rfq+'" id="detailInquiry" data-protected>发起商品询价</a></div></aside></div></section></div>'
    ].join("");
    markTab();
    recalculate();
  }
  function markTab() {
    all("[data-tech]").forEach(b=>{
      b.classList.toggle("on",b.dataset.tech===activeTab);
      b.setAttribute("aria-pressed",String(b.dataset.tech===activeTab));
    });
  }
  function recalculate() {
    const buyer = actor();
    const result = quoteSelection(detail,quantities,destination,buyer);
    if (result.units) {
      const weight=result.lines.reduce((sum,line)=>sum+(Number(detail.skus.find(sku=>sku.code===line.code)?.weight)||0)*line.qty,0);
      const freight=freightEstimate(store.get(),detail.supplierId,{region:destination,quantity:result.units,weight:weight||undefined,templateId:detail.freightId,subtotalCents:result.goods});
      if (freight!=null) {result.freight=freight;result.total=result.goods+freight;}
    }
    all("[data-tier]").forEach(col=>col.classList.toggle("active",Number(col.dataset.tier)===result.tier.min));
    for (const sku of detail.skus) {
      const price = $("[data-sku-price='"+sku.code+"']");
      if (!price) continue;
      price.textContent = detail.priceVisible===false?"登录查价":money(unitPrice(detail,sku,result.units,buyer));
      const input = $("[data-qty='"+sku.code+"']");
      if (!input) continue;
      const error = result.errors.find(row=>row.code===sku.code);
      input.setAttribute("aria-invalid",String(Boolean(error)));
      $("#skuerr-"+sku.code).textContent = error ? error.message : "";
    }
    $("#sumKinds").textContent = result.lines.length+" 种 / "+result.units+" "+detail.unit;
    $("#sumGoods").textContent = detail.priceVisible===false?"登录查价":money(result.goods);
    $("#sumDiscount").hidden = detail.priceVisible===false || !result.saved;
    $("#sumSaved").textContent = detail.priceVisible===false?"登录查价":money(result.saved);
    $("#sumFreight").textContent = detail.priceVisible===false?"登录查价":money(result.freight);
    $("#sumGrand").textContent = detail.priceVisible===false?"登录查价":money(result.total);
    $("#detErr").textContent = result.errors.length ? "请修正上方标出的采购数量。" : "";
    $("#detAddBtn").disabled = Boolean(result.errors.length);
    $("#detBuyBtn").disabled = Boolean(result.errors.length);
    const selected = result.lines[0];
    $("#detailInquiry").href = inquiryLink(detail,selected ? detail.skus.find(s=>s.code===selected.code) : null);
    return result;
  }
  async function addToCart(item,selection,checkout=false) {
    return withBuyer(async buyer=>{
      const result = quoteSelection(item,selection,destination,buyer);
      if (result.errors.length || !result.lines.length) {
        notify(result.errors[0]?.message || "请先选择采购数量。");
        return;
      }
      try {
        const selected=await store.update(draft=>{
          const activeBuyer=actor();
          if (activeBuyer?.id!==buyer.id) throw Error("登录已失效，请重新登录。");
          const current=projected(draft,buyer).find(row=>row.code===item.code);
          if (!current || current.priceVisible===false) throw Error("该商品当前无法购买，请重新选择。");
          const quote=quoteSelection(current,selection,destination,buyer);
          if (quote.errors.length || !quote.lines.length) throw Error(quote.errors[0]?.message ?? "未选中可采购的规格。");
          draft.carts ??= {};
          draft.carts[buyer.companyId] = mergeCart(draft.carts[buyer.companyId]??[],current,quote.lines);
          return quote.lines.map(line=>line.code);
        });
        if (checkout) {
          location.assign("buyer.html?"+new URLSearchParams([["view","checkout"],...selected.map(code=>["buy",code])]));
          return;
        }
        updateHeader();
        notify("已加入进货单。");
        if (dialog.open && $("#cartList")) drawCart();
      } catch(error) { notify(error.message || "进货单保存失败。"); }
    },true);
  }
  function drawCart() {
    const buyer = actor();
    const items = cart();
    const rows = items.map(item=>{
      const product = visibleCatalog.find(row=>row.code===item.productCode);
      const sku = product?.skus.find(row=>row.code===item.skuCode);
      if (!sku) return '<li><div><strong>'+esc(item.productCode)+'</strong><p>该规格已下架</p></div><button class="btn btn-sm" type="button" data-remove="'+esc(item.skuCode)+'">移除</button></li>';
      return '<li><div><a class="prod-link" href="'+detailHref(product.code)+'" data-detail="'+product.code+'">'+esc(product.name)+'</a><p>'+esc(sku.spec)+'</p></div><strong class="num">'+item.qty+' '+esc(sku.unit)+'</strong>'+(canEdit(buyer)?'<button class="btn btn-sm" type="button" data-remove="'+sku.code+'">移除</button>':'')+'</li>';
    }).join("");
    renderDialog("进货单",'<ul class="store-utility-list" id="cartList">'+rows+'</ul>'+(rows?'':'<p class="store-empty">进货单暂无商品。</p>')+'<div class="dialog-actions"><button class="btn" type="button" data-dialog-close>继续选品</button>'+(rows&&canEdit(buyer)?'<a class="btn btn-primary" href="buyer.html?view=checkout">去结算</a>':"")+'</div>');
  }
  async function removeFromCart(skuCode) {
    return withBuyer(async buyer=>{
      try {
        await store.update(draft=>{
          draft.carts[buyer.companyId] = (draft.carts[buyer.companyId]||[]).filter(item=>item.skuCode!==skuCode);
        });
        updateHeader();
        drawCart();
      } catch(error) { notify(error.message || "暂时无法移除。"); }
    },true);
  }

  function showProduct(code) {
    detail = visibleCatalog.find(product=>product.code===code);
    quantities = {};
    activeTab = "photo";
    if (detail) track(historyKey(),detail.code);
    renderDetail();
    window.scrollTo(0,0);
  }
  function handleLocation() {
    const params = new URLSearchParams(location.search);
    const code = params.get("product");
    if (code) {
      showProduct(code);
      if (!detail) {
        history.replaceState(null,"","index.html#catalogResults");
        notify("该商品已下架或无法访问。");
      }
    } else {
      showProduct(null);
      if (params.get("category") && visibleCatalog.some(item=>item.cat===params.get("category"))) setCategory(params.get("category"));
      if (location.hash==="#catalogResults") requestAnimationFrame(moveToResults);
    }
  }
  function openProduct(code) {
    if (dialog.open) dialog.close();
    history.pushState(null,"",detailHref(code));
    showProduct(code);
  }
  $("#catalogSearch").addEventListener("submit",event=>{
    event.preventDefault();
    const kw = $("#kwInput").value.trim();
    const scope = $("#searchScope").value;
    if (scope==="shop") {
      if (kw) track("taowo-b2b-recent-search",kw);
      location.assign("public.html?"+new URLSearchParams({view:"shops",q:kw}));
      return;
    }
    if (detail) {
      history.pushState(null,"","index.html#catalogResults");
      showProduct(null);
    }
    page = 1;
    filters.scope=scope;
    filters.query=kw;
    if (kw) track("taowo-b2b-recent-search",kw);
    renderCatalog();
    moveToResults();
  });
  $("#catalogFilters").addEventListener("change",event=>{
    const field = event.target;
    if (field.matches("input[type=checkbox][name]")) {
      const active = new Set(filters[field.name]);
      field.checked ? active.add(field.value) : active.delete(field.value);
      setFilter(field.name,[...active]);
    } else if (field.dataset.attribute) setFilter("attributes",{...filters.attributes,[field.dataset.attribute]:field.value});
    else if (field.id==="categoryFilter") setCategory(field.value);
    else if (field.id==="subCategoryFilter") {
      filters.type = "";
      filters.leaf = "";
      filters.attributes = {};
      setFilter("group",field.value);
      renderFilterBoxes();
    } else if (field.id==="typeFilter") {
      filters.leaf = "";
      filters.attributes = {};
      setFilter("type",field.value);
      renderFilterBoxes();
    } else if (field.id==="leafFilter") {
      filters.attributes = {};
      setFilter("leaf",field.value);
      renderFilterBoxes();
    }
    else if (field.id==="chkStock") setFilter("inStock",field.checked);
    else if (field.id==="chkAgree") setFilter("agreement",field.checked);
  });
  for (const event of ["input","change"]) {
    for (const [id,key] of [["minPriceInp","min"],["maxPriceInp","max"]]) {
      $("#"+id).addEventListener(event,e=>setFilter(key,e.target.value===""?null:Math.max(0,Number(e.target.value))));
    }
    detailHost.addEventListener(event,e=>{
      if (!detail) return;
      if (e.target.matches("[data-qty]")) quantities[e.target.dataset.qty] = e.target.value;
      else if (e.target.id==="destCity") destination = e.target.value;
      else return;
      recalculate();
    });
  }
  document.addEventListener("click",event=>{
    const target = event.target.closest("button,a,[data-cat-pick]");
    if (!target || target.disabled || (target.matches("a")&&(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey))) return;
    const d = target.dataset;
    if (target.id==="signInBtn") {
      if (actor()) renderDialog("企业采购账号",'<p>'+esc(actor().companyName||"采购商")+' · '+esc(actor().name)+'</p><div class="dialog-actions"><button class="btn" type="button" data-sign-out>退出登录</button><a class="btn btn-primary" href="buyer.html">采购商中心</a></div>');
      else signIn();
    } else if (target.id==="openCartBtn") withBuyer(drawCart);
    else if ("signOut" in d) {
      logout("buyer");
      filters.agreement=false;
      dialog.close();
      updateHeader();
      renderFilterBoxes();
      renderCatalog();
      if (detail) renderDetail();
    } else if ("dialogClose" in d) dialog.close();
    else if ("protected" in d) { event.preventDefault(); modalLink(target.href); }
    else if ("hotWord" in d) {
      $("#kwInput").value=d.hotWord;
      $("#searchScope").value="goods";
      $("#catalogSearch").requestSubmit();
    }
    else if ("slide" in d) {
      bannerIndex=(bannerIndex+Number(d.slide)+banners.length)%banners.length;
      paintBanner();
    }
    else if ("detail" in d) { event.preventDefault(); openProduct(d.detail); }
    else if ("back" in d) {
      event.preventDefault();
      history.pushState(null,"","index.html#catalogResults");
      showProduct(null);
      moveToResults();
    } else if (d.recommend && /^(?:index|public)\.html(?:[?#][^<>:"']*)?$/.test(d.recommend)) {
      location.assign(d.recommend);
    } else if ("cat" in d || "catPick" in d) {
      setCategory(d.cat??d.catPick);
      moveToResults();
    } else if ("sort" in d) setFilter("sort",d.sort);
    else if ("layout" in d) {
      explicitLayout=true;
      layout=d.layout;
      renderCatalog();
    } else if ("page" in d) {
      page=Number(d.page);
      renderCatalog();
      moveToResults();
    } else if ("tech" in d && detail) {
      activeTab=d.tech;
      $("#detStage").innerHTML=detailTabCopy(detail,activeTab);
      markTab();
    } else if ("delta" in d && detail) {
      const sku=detail.skus.find(row=>row.code===d.sku);
      quantities[sku.code]=nextQuantity(sku,Number(quantities[sku.code])||0,Number(d.delta));
      $("[data-qty='"+sku.code+"']").value=quantities[sku.code];
      recalculate();
    } else if ("save" in d && detail) saveProduct(detail);
    else if (("cartAdd" in d || "buyNow" in d) && detail) {
      const item=detail;
      addToCart(item,{...quantities},"buyNow" in d);
    } else if ("quickAdd" in d) {
      const item=visibleCatalog.find(row=>row.code===d.quickAdd);
      if (item) addToCart(item,{[item.skus[0].code]:item.skus[0].moq});
    } else if ("remove" in d) removeFromCart(d.remove);
    else if ("utility" in d) showListDialog(d.utility);
    else if ("store" in d) {
      history.pushState(null,"","index.html#catalogResults");
      showProduct(null);
      clearFilters();
      $("#kwInput").value=d.store;
      $("#searchScope").value="shop";
      $("#catalogSearch").requestSubmit();
    } else if (target.id==="resetFacetBtn" || "clear" in d) clearFilters();
    else if ("chip" in d) {
      if (d.chip==="cat") setCategory("");
      else if (Array.isArray(filters[d.chip])) setFilter(d.chip,filters[d.chip].filter(v=>v!==d.value));
      else {
        if (d.chip==="group") filters.type="";
        setFilter(d.chip,["min","max"].includes(d.chip)?null:["inStock","agreement"].includes(d.chip)?false:"");
      }
      $("#kwInput").value=filters.query;
      $("#minPriceInp").value=filters.min??"";
      $("#maxPriceInp").value=filters.max??"";
      renderFilterBoxes();
    } else if (target.matches(".mobile-facet-toggle")) {
      target.setAttribute("aria-expanded",String(target.getAttribute("aria-expanded")!=="true"));
    } else if (target.matches(".mobile-facet-apply")) {
      $(".mobile-facet-toggle").setAttribute("aria-expanded","false");
      moveToResults();
    }
  });
  dialog.addEventListener("submit",event=>{
    if (event.target.id!=="storeLogin") return;
    event.preventDefault();
    const inputs=new FormData(event.target);
    const buyer=authenticate("buyer",String(inputs.get("account")).trim(),String(inputs.get("password")));
    if (!buyer) {
      const error=$("#storeLoginError");
      error.hidden=false;
      error.textContent=loginError("buyer",inputs.get("account"));
      return;
    }
    const next=resume;
    resume=null;
    dialog.close();
    refreshPortal();
    next?.();
  });
  dialog.addEventListener("click",event=>{ if (event.target===dialog) dialog.close(); });
  all("[data-cat-pick]").forEach(tile=>{
    tile.tabIndex=0;
    tile.setAttribute("role","button");
    tile.addEventListener("keydown",event=>{
      if (!["Enter"," "].includes(event.key)) return;
      event.preventDefault();
      tile.click();
    });
  });
  media.addEventListener("change",event=>{
    if (!explicitLayout) layout=event.matches?"grid":"table";
    renderCatalog();
  });
  collapseMedia.addEventListener("change",event=>{
    if (!event.matches) $(".mobile-facet-toggle").setAttribute("aria-expanded","false");
  });
  window.addEventListener("popstate",handleLocation);
  function paintBanner() {
    const banner=banners[bannerIndex]??banners[0];
    if (!banner) return;
    $("#heroTitle").textContent=banner.title;
    $("#heroSubtitle").textContent=banner.subtitle;
    const heroImage=$(".hero-showcase .hero-tile:last-child img");
    if (/^assets\/[a-z0-9_.-]+\.(?:jpg|jpeg|png|webp)$/i.test(banner.image)) {
      heroImage.src=banner.image;
      const tile=heroImage.closest(".hero-tile");
      const isCatalog=banner.image==="assets/prod_cable.jpg"&&banner.link==="index.html#catalogResults";
      heroImage.alt=isCatalog?"国标电力线缆":banner.title;
      tile.querySelector("span").textContent=isCatalog?"国标电力线缆":"本期推荐";
      tile.dataset.recommend=isCatalog?"":banner.link;
    }
    const carousel=$("#portalCarousel");
    carousel.hidden=banners.length<=1 && banner.link==="index.html#catalogResults";
    if (!carousel.hidden) {
      const local=/^(?:index|public)\.html(?:[?#][^<>:"']*)?$/.test(banner.link);
      const controls=banners.length>1?'<button type="button" class="btn btn-sm" data-slide="-1" aria-label="上一张推荐">‹</button>'+
        '<span class="num">'+(bannerIndex+1)+' / '+banners.length+'</span><button type="button" class="btn btn-sm" data-slide="1" aria-label="下一张推荐">›</button>':"";
      carousel.innerHTML=controls+(local?'<a class="btn btn-sm" href="'+esc(banner.link)+'">查看推荐</a>':"");
    }
  }
  function refreshPortal() {
    const state=store.get();
    const buyer=actor();
    visibleCatalog=projected(state,buyer);
    const portal=portalOperations(state,buyer);
    const decor=portal.decor;
    paintBrandInfo(document,portal.brand);
    paintSearchMeta(portal.seo?.[location.hash==="#catalogResults"?"catalog":"home"]);
    paintAd($("#homeAd"),portal.ads,"首页横幅");
    paintAd($("#catalogAd"),portal.ads,"选品频道页头");
    const activeBanners=decor.banners?.filter(item=>item.active).sort((a,b)=>a.sort-b.sort);
    banners=activeBanners?.length?activeBanners:[{title:decor.bannerTitle,subtitle:decor.bannerSubtitle,image:decor.bannerImage,link:"index.html#catalogResults"}];
    if (bannerIndex>=banners.length) bannerIndex=0;
    paintBanner();
    const links=[...$("#channels").querySelectorAll("a")];
    const admission=links.find(node=>node.textContent.trim()==="企业注册与入驻");
    for (const link of links) link.hidden=link!==admission&&Boolean(decor.headlineNav?.length)&&!decor.headlineNav.includes(link.textContent.trim());
    for (const label of decor.headlineNav??[]) {
      const link=links.find(node=>node.textContent.trim()===label);
      if (link) $("#channels").append(link);
    }
    if(admission) $("#channels").append(admission);
    const categories=$("#iconCatRow");
    for (const key of decor.categoryOrder??[]) {
      const tile=[...categories.children].find(node=>node.dataset.cat===key);
      if (tile) categories.append(tile);
    }
    $("#portalArticles").innerHTML=portal.news.slice(0,4).map(item=>'<a href="public.html?view=news&amp;id='+encodeURIComponent(item.id)+'">'+esc(item.title)+'</a>').join("")||"<p>暂无新公告。</p>";
    const keyword=$("#kwInput");
    if (decor.hotWords?.length) keyword.placeholder=decor.hotWords.join(" / ");
    $("#searchSuggestions").innerHTML=[...new Set([...(decor.hotWords??[]),...localItems("taowo-b2b-recent-search")])].slice(0,10)
      .map(value=>'<option value="'+esc(value)+'"></option>').join("");
    $("#portalHotWords").innerHTML=(decor.hotWords??[]).slice(0,4).map(word=>'<button type="button" class="btn btn-sm" data-hot-word="'+esc(word)+'">'+esc(word)+'</button>').join("");
    const floors=decor.categoryOrder?.length ? decor.categoryOrder : [...new Set(visibleCatalog.map(item=>item.cat))];
    const brands=[...new Set(visibleCatalog.map(item=>item.brand))].filter(Boolean).slice(0,8);
    $("#industryFloors").innerHTML='<h2>行业货源与合作品牌</h2><div class="portal-floor-products">'+brands.map(brand=>'<button type="button" class="btn btn-sm" data-hot-word="'+esc(brand)+'">'+esc(brand)+'</button>').join("")+'</div>'+
      floors.filter(name=>!decor.hiddenFloors?.includes(name)).map(name=>{
        const goods=visibleCatalog.filter(item=>item.cat===name);
        if (!goods.length) return "";
        return '<article class="portal-floor"><div><h3>'+esc(name)+'</h3><p>'+new Set(goods.map(item=>item.supplierId)).size+' 家供应商 · '+goods.length+' 款商品</p></div>'+
          '<div class="portal-floor-products">'+goods.slice(0,2).map(item=>'<a href="'+detailHref(item.code)+'" data-detail="'+esc(item.code)+'"><img src="'+esc(item.img)+'" alt=""><span><b>'+esc(item.name)+'</b><small>'+item.moq+esc(item.unit)+'起订</small></span></a>').join("")+'</div>'+
          '<button type="button" class="btn btn-sm" data-cat="'+esc(name)+'">查看全部</button></article>';
      }).join("");
    $("#portalGuarantees").innerHTML=(decor.guarantees??[]).map(label=>'<li><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l5 5L20 6"/></svg> '+esc(label)+'</li>').join("");
    updateHeader();
    updateOpportunities();
    renderFilterBoxes();
    renderCatalog();
    if (detail) {
      detail=visibleCatalog.find(row=>row.code===detail.code);
      if (!detail) notify("该商品已下架或无法访问。");
      renderDetail();
    }
    if (dialog.open && $("#cartList")) drawCart();
  }
  store.subscribe(refreshPortal);
  const reduceMotion=matchMedia("(prefers-reduced-motion: reduce)");
  const carouselTimer=setInterval(()=>{
    if (banners.length>1&&!detail&&!document.hidden&&!reduceMotion.matches&&!$(".hero-compact").matches(":hover,:focus-within")) {
      bannerIndex=(bannerIndex+1)%banners.length;
      paintBanner();
    }
  },6500);
  window.addEventListener("pagehide",()=>clearInterval(carouselTimer),{once:true});
  refreshPortal();
  handleLocation();
}
if (typeof document !== "undefined") {
  initStorefront().catch(error=>{
    console.error(error);
    const output = document.getElementById("storeToast");
    output.hidden=false;
    output.textContent="商城加载失败，请刷新页面重试。";
  });
}
