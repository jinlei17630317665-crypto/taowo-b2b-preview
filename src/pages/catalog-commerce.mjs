import {catalogModes,catalogAssets,catalogCategories,categoryChain,attributesForCategory,catalogRelationships,agreementStatus,productTiers} from "../domain/catalog.mjs";
import {
  h,yuan,price,productStatus,keyButton,button,table,panel,columns,bar,facts,fieldset,field,bigField,check,select,optional,
  page,form,submit,selection,owned,byId,byName
} from "./catalog-ui.mjs";

const required = "required";
const number = 'min="0" step="1"';
const positive = 'min="1" step="1" required';
const rate = 'min="0.01" step="0.01" required';
const assetOptions = ctx=>[...catalogAssets,...owned(ctx,"catalogMedia").filter(row=>row.active).map(row=>[row.image,row.name])];

export function categoryOptions(ctx) {
  return catalogCategories(ctx.state).filter(row=>row.active).map(row=>[
    row.id,categoryChain(ctx.state,row.id).map(category=>category.name).join(" › ")
  ]);
}

export function attrFields(ctx,categoryId,values={}) {
  const fields = attributesForCategory(ctx.state,categoryId);
  if (!fields.length) return '<p class="rfq-note">该分类目前未绑定技术参数。</p>';
  return fieldset(fields.map(ap=>{
    const attrs = ap.required ? required : "";
    if (ap.inputKind==="数值") return field(ap.name,"attr-"+ap.attributeId,values[ap.attributeId] ?? "","number",'step="any" '+attrs);
    if (ap.inputKind==="多选") {
      const options = ap.options.map(option=>'<option value="'+h(option)+'" '+((values[ap.attributeId] ?? []).includes(option)?"selected":"")+'>'+h(option)+'</option>').join("");
      return '<label class="field"><span>'+h(ap.name)+'</span><select name="attr-'+h(ap.attributeId)+'" multiple '+attrs+'>'+options+'</select></label>';
    }
    return select(ap.name,"attr-"+ap.attributeId,optional("请选择",ap.options),values[ap.attributeId],attrs);
  }).join(""));
}

function tierRead(tier,index,all) {
  return [h(tier.min+" — "+(tier.max ?? (all[index+1] ? all[index+1].min-1:"不限"))),h(price(tier.cents))];
}

export function tierFields(tiers,moq,addon=0) {
  const preset = tiers ?? [{min:moq},{min:Math.max(moq+1,50)},{min:Math.max(moq+2,200)}];
  const source = [...preset,...Array.from({length:Math.max(0,4-preset.length)},()=>({}))];
  return '<div data-tiers>'+source.map((tier,index)=>{
    const start = index===0 ? moq : tier.min;
    const max = tier.max ?? (preset[index+1] ? Number(preset[index+1].min)-1 : "");
    return '<fieldset class="rfq-material" data-tier><legend>第 '+(index+1)+' 档'+(index===3?" · 可选":"")+'</legend>'+fieldset(
      field("起订数量","tier-min",start,"number",index<3?positive:'min="1" step="1"')+
      field("截止数量","tier-max",max,"number",'min="1" step="1" placeholder="末档不限"')+
      field("含税单价（元）","tier-price",yuan(tier.cents == null ? undefined : tier.cents+addon),"number",index<3?rate:'min="0.01" step="0.01"')
    )+'</fieldset>';
  }).join("")+'</div><p class="rfq-note" data-tier-status aria-live="polite"></p>';
}

export function skuFields(ctx,sku={},product={}) {
  const materialOptions = owned(ctx,"catalogMaterials").filter(row=>row.approved).map(row=>[row.code,row.code+" · "+row.approved.name]);
  const warehouses = owned(ctx,"catalogWarehouses").filter(row=>row.active);
  const isExisting = Boolean(sku.code && product.id);
  const existingWarehouse = warehouses.find(row=>row.id===sku.warehouseId) ?? warehouses[0];
  const positions = existingWarehouse?.slots ?? (existingWarehouse?.bin ? [existingWarehouse.bin] : []);
  return '<fieldset class="rfq-material" data-sku><legend>商品销售规格</legend>'+fieldset(
    field("规格编码","sku-code",sku.code,"text",'maxlength="50" required')+
    select("关联物料","sku-material",optional("请选择生效物料",materialOptions),sku.materialCode,'required data-material-picker')+
    field("规格型号","sku-spec",sku.spec,"text",required)+field("最小起订量","sku-moq",sku.moq ?? 1,"number",positive)+
    field("订购递增步长","sku-step",sku.step ?? 1,"number",positive)+field("计费重量（kg）","sku-weight",sku.weight ?? 1,"number",'min="0.001" step="0.001" required')+
    select("库存仓","sku-warehouse",selection(warehouses),existingWarehouse?.id,required+' data-bin-picker="sku-bin"')+
    select("期初仓位","sku-bin",positions,sku.bin ?? existingWarehouse?.bin,required)+
    field(isExisting?"当前可售库存":"期初库存","sku-stock",sku.stock ?? 0,"number",number+(isExisting?" readonly":""))
  )+tierFields(sku.tiers ?? product.tiers,sku.moq ?? 1,sku.tiers ? 0 : (sku.add ?? 0))+
  '<div class="rfq-actions">'+button("remove-sku","移除规格","")+'</div></fieldset>';
}

function merchandiseForm(ctx,route,record) {
  const r = record?.edit ? {...record,...record.edit} : record ?? {};
  const available = owned(ctx,"catalogUpstream").filter(row=>row.status==="已入库合作");
  const assets = assetOptions(ctx);
  const brands = owned(ctx,"catalogBrands").filter(row=>row.status==="已通过");
  const headings = panel("商品信息",fieldset(
    field("商品标题","name",r.name,"text",required)+field("SPU 编码","code",r.code,"text",required+(r.id?" readonly":""))+
    select("标准类目","categoryId",optional("请选择标准类目",categoryOptions(ctx)),r.categoryId,'required data-category-picker')+
    select("店内分类","shopCategoryId",optional("不关联店内分类",selection(owned(ctx,"catalogShopCategories"))),r.shopCategoryId)+
    select("已审核品牌","brandId",optional("请选择品牌",selection(brands)),r.brandId,required)+
    select("主图素材","img",assets,r.img ?? assets[0][0])+bigField("商品详情与交易说明","detail",r.detail)
  ));
  const supply = panel("供货与配送",fieldset(
    select("供货模式","mode",catalogModes,r.mode ?? "自有现货",'data-source-mode')+
    select("销售模式","sellMode",["现货","询价"],r.sellMode ?? "现货")+
    select("上游货源","upstreamId",optional("自有现货无需选",selection(available)),r.upstreamId,'data-upstream-picker')+
    select("运费模板","freightId",optional("使用默认模板",selection(owned(ctx,"catalogFreight").filter(row=>row.active))),r.freightId)
  )+'<p class="rfq-note">代发与寄存铺货须关联对应合作资质。可在上游供货商页面核验厂家。</p>');
  const technical = panel("标准技术属性",'<div data-catalog-attributes>'+attrFields(ctx,r.categoryId,r.attributes)+'</div>');
  const bulk = '<details class="rfq-material"><summary>按两种规格维度批量生成</summary>'+fieldset(
    field("第一维度（逗号分隔）","bulkDimension1","","text",'placeholder="如 DN25，DN50"')+
    field("第二维度（逗号分隔）","bulkDimension2","","text",'placeholder="如 PN10，PN16"')
  )+'<div class="rfq-actions">'+button("generate-skus","生成组合规格","")+'</div></details>';
  const skus = panel("销售规格与阶梯价",bulk+'<div data-skus>'+(r.skus?.length ? r.skus.map(sku=>skuFields(ctx,sku,r)).join("") : skuFields(ctx))+'</div>'+
    '<div class="rfq-lines-actions">'+button("add-sku","新增规格","")+'</div>');
  return page(route,form("catalog.merchandise.save",columns(headings,supply)+technical+skus,r.id,
    submit("保存草稿","draft",false)+submit("提交平台审核","submit")),{
      back:"list:",title:r.id?"编辑商品与规格":"新建商品",subtitle:"确认品类技术参数、起订步长及连续阶梯价后，提交平台审核。"
    });
}

function productDetails(ctx,route,row,review) {
  const r = row.edit && ["pending","rejected"].includes(row.status) ? {...row,...row.edit} : row;
  const ownedRow = ctx.actor.end==="supplier";
  const preview = '<img src="'+h(r.img)+'" alt="'+h(r.name)+'" width="128" height="128" loading="lazy">';
  const detail = panel("商品档案",preview+facts([
    ["商品标题",r.name],["商品编码",r.code],["品牌",r.brand],["标准类目",categoryChain(ctx.state,r.categoryId).map(category=>category.name).join(" › ")],
    ["店铺",r.supplier],["销售模式",r.sellMode],["供货模式",r.mode],["实际供货方",r.manufacturer || r.supplier],["商品说明",r.detail],
    ["最后审核人",row.reviewer],[row.status==="forced"?"违规下架原因":"驳回原因",row.reason]
  ]));
  const technical = panel("技术参数",facts([
    ["执行标准",r.std],["材质",r.material],...attributesForCategory(ctx.state,r.categoryId).map(ap=>[ap.name,[r.attributes?.[ap.attributeId]].flat().filter(Boolean).join(" / ")])
  ]));
  const sku = panel("规格、起订量与阶梯价",r.skus.map(entry=>{
    const tiers = entry.tiers ?? r.tiers.map(tier=>({...tier,cents:tier.cents+entry.add}));
    return '<section class="rfq-material"><h3>'+h(entry.code+" · "+entry.spec)+'</h3>'+
      facts([["MOQ",entry.moq],["递增步长",entry.step],["当前可售",entry.stock || "0"],["计量单位",entry.unit],["物料编码",entry.materialCode]])+
      table(["数量区间","含税单价"],tiers.map((row,index)=>tierRead(row,index,tiers)))+'</section>';
  }).join(""));
  let footer = "";
  if (review && row.status==="pending") footer = button("catalog.review.product.reject","驳回修改",row.id,"驳回原因")+button("catalog.review.product.approve","审核通过并上架",row.id,"","通过后商品即时进入采购商城。");
  if (review && row.status==="selling") footer = button("catalog.review.product.force","违规强制下架",row.id,"违规下架原因");
  if (ownedRow && row.status==="pending") footer = button("catalog.merchandise.withdraw","撤回平台审核",row.id,"","撤回后可继续编辑，平台停止此次审核。");
  if (ownedRow && row.status!=="pending") {
    footer = keyButton("product-edit:"+row.id,"编辑商品",true);
    if (["selling","offline"].includes(row.status)) footer += button("catalog.merchandise.toggle",row.status==="selling"?"商家下架":"重新上架",row.id,"","确认变更该商品的销售状态。");
  }
  return page(route,columns(detail,technical)+sku+bar(footer),{title:review?"商品上架审核":"商品与规格详情",back:"list:",status:productStatus(row.status)});
}

function pricingRecord(ctx,route,entity,id) {
  const state = ctx.state;
  const records = owned(ctx,"catalogAgreements");
  const peers = catalogRelationships(state,ctx.actor.companyId).map(row=>[row.buyerId,byName(ctx.directory.buyers,row.buyerId)||row.buyerId]);
  const products = owned(ctx,"catalogProducts");
  if (entity==="pricing-visibility") {
    return page(route,form("catalog.pricing.visibility",panel("访客与企业采购商权限",fieldset(
      select("商品价格可见性","visibility",[["public","公开目录价"],["buyer","已登录采购商可见"],["partner","仅已合作客户可见"]],state.catalogPricingSettings[ctx.actor.companyId] ?? "public")
    ))),{title:"配置价格可见性",back:"list:levels"});
  }
  if (entity==="pricing-bulk") {
    return page(route,form("catalog.pricing.bulk",columns(panel("适用范围",fieldset(
      select("标准类目","categoryId",optional("本店所有类目",categoryOptions(ctx)))+
      field("变动比例（%）","percent","","number",'step="0.01" min="-99.99" max="500" required')
    )),panel("调整预估",'<p class="rfq-note">调整目录含税价。可以输入 3 或 -5。活动协议价和历史订单不受影响。</p><p data-bulk-status aria-live="polite"></p>'))),{title:"按类目批量调价",back:"list:tiers"});
  }
  if (entity==="pricing-sku") {
    const [productId,skuCode] = id.split("~");
    const product = byId(products,productId);
    const sku = product?.skus.find(entry=>entry.code===skuCode);
    if (!sku) return null;
    return page(route,form("catalog.pricing.sku",columns(panel("商品规格",facts([["商品",product.name],["规格与编码",sku.spec+" · "+sku.code],["起订量",sku.moq]])+
      '<input type="hidden" name="skuCode" value="'+h(skuCode)+'">'),panel("阶梯含税单价",tierFields(sku.tiers ?? product.tiers,sku.moq,sku.tiers ? 0 : sku.add))),product.id),{title:"修改规格阶梯价",back:"list:tiers"});
  }
  const r = id==="new" ? {} : byId(records,id);
  if (!r) return null;
  const skuOptions = products.flatMap(product=>product.skus.map(sku=>[sku.code,product.name+" · "+sku.code]));
  const selectionLine = line=>'<fieldset class="rfq-material" data-agreement><legend>协议商品规格</legend>'+fieldset(
    select("规格","line-sku",optional("选择规格",skuOptions),line.skuCode,required)+field("专属含税单价（元）","line-price",yuan(line.cents),"number",rate)
  )+'<div class="rfq-actions">'+button("remove-agreement","移除规格","")+'</div></fieldset>';
  const lines = panel("专属含税单价",'<div data-agreements>'+(r.lines?.length?r.lines.map(selectionLine).join(""):selectionLine({}))+
    '</div><template data-agreement-template>'+selectionLine({})+'</template><div class="rfq-lines-actions">'+button("add-agreement","增加规格","")+'</div>');
  const dates = panel("协议对象与有效期",fieldset(
    select("已准入采购企业","buyerId",optional("选择合作采购企业",peers),r.buyerId,required)+
    field("起始日期","start",r.start,"date",required)+field("截止日期","end",r.end,"date",required)
  )+(peers.length?"":'<p class="rfq-note">已通过准入审核的客户会同步至此处。</p>'));
  return page(route,form("catalog.pricing.agreement.save",columns(dates,lines),r.id),{
    title:r.id?"编辑一客一价协议":"新建一客一价协议",back:"list:agreements",status:r.id?agreementStatus(r):"",
    actions:r.id ? button("catalog.pricing.agreement.toggle",r.enabled?"停用协议":"启用协议",r.id,"","确认变更该协议的启停状态。") : ""
  });
}

export function renderCommercial(ctx,route,entity,id) {
  if (entity.startsWith("pricing-")) return pricingRecord(ctx,route,entity,id);
  const products = entity==="review-product" ? ctx.state.catalogProducts : owned(ctx,"catalogProducts");
  const r = id==="new" ? null : byId(products,id);
  if (entity==="product-edit" || (id==="new" && entity==="product")) return id==="new" || r ? merchandiseForm(ctx,route,r) : null;
  if (!r) return null;
  return productDetails(ctx,route,r,entity==="review-product");
}

export function readTiers(container) {
  return [...container.querySelectorAll("[data-tier]")].map((row,index)=>{
    const min = row.querySelector('[name="tier-min"]').value;
    const max = row.querySelector('[name="tier-max"]').value;
    const price = row.querySelector('[name="tier-price"]').value;
    return index<3 || min || max || price ? {min,max,price} : null;
  }).filter(Boolean);
}

export function updateTierStatus(element) {
  const box = element.closest("[data-tiers]");
  if (!box) return;
  const tiers = readTiers(box);
  const sku = box.closest("[data-sku]");
  const moq = Number(sku?.querySelector('[name="sku-moq"]').value || tiers[0]?.min || 0);
  const target = box.nextElementSibling;
  try {
    productTiers(tiers,moq);
    target.textContent = "数量区间连续，阶梯含税价逐档递减。";
  } catch (error) {
    target.textContent = error.message;
  }
}
