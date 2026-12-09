import {catalogRequired as need,catalogInteger as integer,catalogId as nextId} from "./catalog-inventory.mjs";

const platforms = ["superadmin","operator"];
const supplierCatalogRoles = ["admin","manager","product","warehouse"];
export const catalogModes = ["自有现货","上游铺货","一件代发"];
export const catalogRegions = {shanghai:"上海市",jiangsu:"江苏省",zhejiang:"浙江省",anhui:"安徽省",sichuan:"四川省",default:"全国默认"};
export const catalogAssets = [
  ["assets/prod_cable.jpg","线缆产品图"],["assets/prod_valve.jpg","阀门产品图"],
  ["assets/prod_breaker.jpg","配电产品图"],["assets/prod_grinder.jpg","工具产品图"],
  ["assets/prod_fastener.jpg","紧固产品图"],["assets/prod_safety.jpg","劳保产品图"],
  ["assets/taowo_logo.png","品牌标识"]
];

export function moneyCents(value,label) {
  const raw = need(value,label);
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(raw)) throw new Error(label + "须为不超过两位小数的人民币金额。");
  const [yuan,decimal=""] = raw.split(".");
  return Number(yuan) * 100 + Number(decimal.padEnd(2,"0"));
}

export const values = value => String(value ?? "").split(/[，,、\r\n]+/).map(item=>item.trim()).filter(Boolean);
export const str = value => String(value ?? "").trim();

export function makeRecord(rows,state,id,prefix,fields) {
  if (id) return Object.assign(id,fields);
  const row = {id:nextId(state,prefix),...fields};
  rows.push(row);
  return row;
}

export function own(rows,supplierId,id,label) {
  const record = rows.find(row=>row.id===id && row.supplierId===supplierId);
  if (!record) throw new Error(label + "不存在或无权访问。");
  return record;
}

export function stage(row,allowed,message="当前状态不允许此操作。") {
  if (!allowed.includes(row.status)) throw new Error(message);
  return row;
}

export function platformRole(actor) {
  if (actor?.end !== "platform" || !platforms.includes(actor.role)) throw new Error("当前账号无平台商品管理权限。");
}

export function supplierRole(actor,type) {
  if (actor?.end !== "supplier" || !actor.companyId || !supplierCatalogRoles.includes(actor.role)) throw new Error("当前账号无此供应商业务权限。");
  if ((type.startsWith("catalog.inventory.") || type.startsWith("catalog.warehouse.") || type.startsWith("catalog.stock-type.")) && !["admin","manager","warehouse"].includes(actor.role)) throw new Error("当前账号无仓储操作权限。");
  if ((type.startsWith("catalog.pricing.") || type.startsWith("catalog.shop.") || type.startsWith("catalog.logistics.")) && !["admin","manager"].includes(actor.role)) throw new Error("当前账号无店铺经营配置权限。");
  if (type.startsWith("catalog.material.review") && !["admin","manager"].includes(actor.role)) throw new Error("当前账号无物料审核权限。");
  return actor.companyId;
}

export function imageAsset(state,supplierId,raw,fallback) {
  const image = str(raw) || fallback;
  const ownMedia = state.catalogMedia?.find(item=>item.supplierId===supplierId && item.image===image && item.active);
  if (!catalogAssets.some(([path])=>path===image) && !ownMedia) throw new Error("请选择素材库中有效的品牌标识或商品图片。");
  return image;
}

const categoryNames = ["电线电缆","流体阀门","低压配电","电动工具","紧固辅料"];
const branches = ["导体及附件","管路控制","开关保护","工程工具","五金与防护"];
export const categoryDepth = category => category?.level ?? 0;
export function catalogCategories(state) {
  return state.catalogCategories ?? categoryNames.flatMap((name,index)=>{
    const id = "category-"+ (index+1);
    return [
      {id,code:"CAT-"+(index+1),name,level:1,parentId:"",sort:index+1,active:true,bindings:[]},
      {id:id+"-family",code:"FAM-"+(index+1),name:branches[index],level:2,parentId:id,sort:1,active:true,bindings:[]}
    ];
  });
}

export function categoryChain(state,categoryId) {
  const chain = [];
  const rows = catalogCategories(state);
  let row = rows.find(category=>category.id===categoryId);
  while (row && !chain.includes(row)) {
    chain.unshift(row);
    row = rows.find(category=>category.id===row.parentId);
  }
  return chain;
}

export function attributesForCategory(state,categoryId) {
  const selectors = new Map();
  for (const category of categoryChain(state,categoryId)) for (const binding of category.bindings ?? []) selectors.set(binding.attributeId,binding);
  return Array.from(selectors.values(),binding=>{
    const attribute = state.catalogAttributes?.find(row=>row.id===binding.attributeId && row.active);
    return attribute ? {...attribute,...binding} : null;
  }).filter(Boolean);
}

export function storefrontCategories(state) {
  return catalogCategories(state).filter(row=>row.active && categoryChain(state,row.id).every(category=>category.active))
    .map(row=>({...row,attributes:attributesForCategory(state,row.id).filter(attribute=>attribute.filter)}));
}

export function categoryActions(state,action) {
  const {type,id} = action;
  const categories = state.catalogCategories;
  const attrs = state.catalogAttributes;
  if (type === "catalog.category.save") {
    const previous = id ? categories.find(row=>row.id===id) : null;
    if (id && !previous) throw new Error("标准类目不存在。");
    const parent = action.parentId ? categories.find(row=>row.id===action.parentId) : null;
    if (action.parentId && !parent?.active) throw new Error("上级类目未启用。");
    if (id && categoryChain(state,parent?.id).some(row=>row.id===id)) throw new Error("选择的上级类目形成循环。");
    const level = categoryDepth(parent)+1;
    if (level > 4) throw new Error("标准类目最多四级。");
    if (previous && previous.level !== level && categories.some(row=>row.parentId===id)) throw new Error("请先迁移子类目再调整当前类目的层级。");
    const code = need(action.code,"类目编码");
    const name = need(action.name,"类目名称");
    if (categories.some(row=>row.id!==id && (row.code===code || (row.parentId===(parent?.id ?? "") && row.name===name)))) throw new Error("类目编码或同级名称已存在。");
    return makeRecord(categories,state,previous,"CAT-",{
      code,name,parentId:parent?.id ?? "",level,sort:integer(action.sort || 0,"前台排序"),active:previous?.active ?? true,bindings:previous?.bindings ?? []
    });
  }
  if (type === "catalog.category.toggle" || type === "catalog.category.delete") {
    const row = categories.find(item=>item.id===id);
    if (!row) throw new Error("标准类目不存在。");
    if ((row.active || type.endsWith(".delete")) && (categories.some(item=>item.parentId===id) || state.catalogProducts.some(item=>item.categoryId===id))) {
      throw new Error("此类目仍有子类目或商品引用，请先迁移后再操作。");
    }
    if (type.endsWith(".delete")) categories.splice(categories.indexOf(row),1);
    else row.active = !row.active;
    return row;
  }
  if (type === "catalog.attribute.save") {
    const previous = attrs.find(row=>row.id===id);
    if (id && !previous) throw new Error("技术属性不存在。");
    const name = need(action.name,"属性名称");
    const code = need(action.code,"属性编码");
    if (attrs.some(item=>item.id!==id && (item.name===name || item.code===code))) throw new Error("属性编码或名称重复。");
    if (!["销售规格属性","技术参数属性"].includes(action.attributeKind) || !["单选","多选","数值"].includes(action.inputKind)) throw new Error("请选择受支持的属性类型与录入方式。");
    const options = [...new Set(values(action.options))];
    if (action.inputKind !== "数值" && !options.length) throw new Error("请为选择型属性补充至少一个标准属性值。");
    return makeRecord(attrs,state,previous,"ATTR-",{name,code,attributeKind:action.attributeKind,inputKind:action.inputKind,options,active:previous?.active ?? true});
  }
  if (type === "catalog.attribute.toggle") {
    const row = attrs.find(item=>item.id===id);
    if (!row) throw new Error("技术属性不存在。");
    if (row.active && categories.some(category=>category.bindings.some(binding=>binding.attributeId===id))) throw new Error("请先解除现有类目绑定。");
    row.active = !row.active;
    return row;
  }
  if (type === "catalog.category.bind") {
    const category = categories.find(row=>row.id===id && row.active);
    const attribute = attrs.find(row=>row.id===action.attributeId && row.active);
    if (!category || !attribute) throw new Error("类目与标准属性必须处于启用状态。");
    category.bindings = category.bindings.filter(row=>row.attributeId!==attribute.id);
    if (!action.unbind) category.bindings.push({attributeId:attribute.id,required:Boolean(action.required),filter:Boolean(action.filter)});
    return category;
  }
  throw new Error("没有对应的品类设置操作。");
}

export function productTiers(raw,moq) {
  if (!Array.isArray(raw) || raw.length < 3 || raw.length > 4) throw new Error("请配置 3 至 4 档阶梯价格。");
  const tiers = raw.map((tier,index)=>{
    const min = integer(tier.min,"第 "+(index+1)+" 档起订数量",1);
    const max = str(tier.max) ? integer(tier.max,"第 "+(index+1)+" 档截止数量",min) : null;
    const cents = tier.cents !== undefined ? integer(tier.cents,"含税单价",1,9999999999) : moneyCents(tier.price,"含税单价");
    if (cents <= 0) throw new Error("阶梯含税单价必须大于零。");
    return {min,max,cents};
  });
  if (tiers[0].min !== moq) throw new Error("第一档起订数量应等于规格最小起订量。");
  for (let index=1;index<tiers.length;index++) {
    const previous = tiers[index-1];
    const current = tiers[index];
    if (current.min <= previous.min || (previous.max !== null && current.min !== previous.max + 1)) throw new Error("各档数量区间须连续且不能重叠。");
    if (current.cents >= previous.cents) throw new Error("起订数量增加后，阶梯含税单价必须降低。");
  }
  if (tiers.at(-1).max !== null) throw new Error("最后一档不设置数量上限。");
  return tiers;
}

export function catalogRelationships(state,supplierId,buyerId) {
  const rows = state.operations?.relationships ?? [];
  return rows.filter(row=>row.supplierId===supplierId && row.status==="已建立合作" && (!buyerId || row.buyerId===buyerId));
}

export function agreementStatus(row,now=Date.now()) {
  const current = new Date(now).toISOString().slice(0,10);
  if (!row.enabled) return "已停用";
  if (current < row.start) return "待生效";
  if (current > row.end) return "已失效";
  return "生效中";
}

export function pricingActions(state,supplierId,action) {
  const {type,id} = action;
  const agreements = state.catalogAgreements;
  if (type === "catalog.pricing.agreement.save") {
    const previous = id ? own(agreements,supplierId,id,"协议价") : null;
    const buyerId = need(action.buyerId,"已准入采购企业");
    if (!catalogRelationships(state,supplierId,buyerId).length) throw new Error("采购企业尚未与本店建立合作。");
    const start = need(action.start,"生效日期");
    const end = need(action.end,"到期日期");
    if (![start,end].every(date=>/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date) || start > end) throw new Error("协议价有效期不正确。");
    const lines = (action.lines ?? []).map(line=>{
      const skuCode = need(line.skuCode,"商品规格");
      const sku = state.catalogProducts.some(product=>product.supplierId===supplierId && product.skus.some(item=>item.code===skuCode));
      if (!sku) throw new Error("协议价包含无权访问的规格。");
      const cents = moneyCents(line.price,"协议含税单价");
      if (cents <= 0) throw new Error("协议单价必须大于零。");
      return {skuCode,cents};
    });
    if (!lines.length || new Set(lines.map(row=>row.skuCode)).size!==lines.length) throw new Error("请至少选择一个不重复的商品规格。");
    const record = {supplierId,buyerId,start,end,lines,enabled:previous?.enabled ?? true};
    assertAgreement(agreements,id,record);
    return makeRecord(agreements,state,previous,"AG-",record);
  }
  if (type === "catalog.pricing.agreement.toggle") {
    const row = own(agreements,supplierId,id,"协议价");
    assertAgreement(agreements,id,{...row,enabled:!row.enabled});
    row.enabled = !row.enabled;
    return row;
  }
  if (type === "catalog.pricing.visibility") {
    if (!["public","buyer","partner"].includes(action.visibility)) throw new Error("请选择访客价格权限策略。");
    state.catalogPricingSettings[supplierId] = action.visibility;
    return {id:supplierId};
  }
  if (type === "catalog.pricing.sku") {
    const product = own(state.catalogProducts,supplierId,id,"商品");
    const sku = product.skus.find(row=>row.code===action.skuCode);
    if (!sku) throw new Error("商品规格不存在。");
    sku.tiers = productTiers(action.tiers,sku.moq);
    return product;
  }
  if (type === "catalog.pricing.bulk") {
    const percent = Number(need(action.percent,"批量调价比例"));
    if (!Number.isFinite(percent) || percent <= -100 || percent > 500 || percent===0) throw new Error("请输入大于 -100% 且不高于 500% 的非零比例。");
    const rows = state.catalogProducts.filter(row=>row.supplierId===supplierId && (!action.categoryId || row.categoryId===action.categoryId));
    if (!rows.length) throw new Error("本店所选分类下没有可调整的商品。");
    const updates = [];
    for (const product of rows) {
      for (const sku of product.skus) {
        const tiers = sku.tiers ?? product.tiers.map((tier,index)=>({...tier,min:index===0 ? sku.moq : tier.min,cents:tier.cents+(sku.add ?? 0)}));
        updates.push([sku,productTiers(tiers.map(tier=>({...tier,cents:Math.round(tier.cents*(1+percent/100))})),sku.moq)]);
      }
    }
    for (const [sku,tiers] of updates) sku.tiers=tiers;
    return {count:updates.length};
  }
  throw new Error("没有对应的价格策略操作。");
}

function assertAgreement(agreements,id,record) {
  if (record.enabled && agreements.some(row=>row.id!==id && row.enabled && row.supplierId===record.supplierId && row.buyerId===record.buyerId && row.start<=record.end && row.end>=record.start && row.lines.some(line=>record.lines.some(item=>item.skuCode===line.skuCode)))) throw new Error("该采购企业的相同规格已有有效期重叠的启用协议。");
}
