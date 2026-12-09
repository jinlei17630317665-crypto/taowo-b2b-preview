import {
  catalogRequired as need,catalogInteger as integer,prepareInventory,ensurePrimaryWarehouse,
  initializeInventory,executeInventory
} from "./catalog-inventory.mjs";
import {
  catalogModes,catalogCategories,categoryChain,attributesForCategory,catalogRelationships,
  agreementStatus,categoryActions,pricingActions,productTiers,imageAsset,makeRecord,own,stage,
  supplierRole,platformRole,values,str,moneyCents
} from "./catalog-rules.mjs";
import {logisticsActions} from "./catalog-logistics.mjs";
import {approverMatches,operationApprovers,assertCleanContent,operationsUnits,operationsDirectory,portalOperations,initializeOperations} from "./operations-state.mjs";
import {operationsLevel} from "./operations-business.mjs";
import {catalog as staticCatalog} from "./product-data.mjs";

export {catalogSku,reserveInventory,releaseInventory,shipInventory,receiveInventory} from "./catalog-inventory.mjs";
export {catalogAssets,catalogModes,catalogRegions,catalogCategories,categoryChain,attributesForCategory,storefrontCategories,catalogRelationships,agreementStatus,productTiers} from "./catalog-rules.mjs";
export {addressOptions,projectLogistics,freightEstimate,storefrontShop,shopCategories} from "./catalog-logistics.mjs";

export function prepareCatalogState(state,source=staticCatalog) {
  initializeOperations(state);
  state.catalogProducts ??= structuredClone(source);
  state.catalogCategories ??= catalogCategories(state);
  for (const key of ["catalogUpstream","catalogBrands","catalogMaterials","catalogAgreements","catalogAttributes","catalogAddresses","catalogFreight","catalogMedia","catalogShopCategories"]) state[key] ??= [];
  state.catalogWarehouses ??= [];
  const suppliers = new Set([
    ...(state.suppliers ?? []).map(row=>row.id),
    ...portalOperations(state).publicSuppliers.map(row=>row.id)
  ]);
  for (const supplierId of suppliers) ensurePrimaryWarehouse(state,supplierId);
  state.catalogPricingSettings ??= {};
  state.catalogShops ??= {};
  for (const product of state.catalogProducts) {
    product.categoryId ??= state.catalogCategories.find(category=>category.name===product.cat)?.id;
    product.sellMode ??= "现货";
    if (!product.supplierId) continue;
    const ownerId = product.supplierId;
    for (const sku of product.skus) {
      sku.unit ??= product.unit;
      sku.add ??= 0;
      if (!sku.materialCode && !state.catalogMaterials.some(material=>material.supplierId===ownerId && material.code===sku.code)) {
        sku.materialCode=sku.code;
        const approved = {name:product.name,code:sku.code,categoryId:product.categoryId,unit:sku.unit,spec:sku.spec,standard:product.std,composition:product.material,source:"自产"};
        state.catalogMaterials.push({id:"mat-"+ownerId+"-"+sku.code,supplierId:ownerId,status:"已生效",...approved,approved});
      }
    }
    if (product.brand && !product.brandId) {
      let brand = state.catalogBrands.find(row=>row.supplierId===ownerId && row.name===product.brand);
      if (!brand) {
        brand = {id:"brand-"+ownerId+"-"+product.id,supplierId:ownerId,name:product.brand,document:"品牌及授权资质已核验",logo:product.img,status:"已通过"};
        state.catalogBrands.push(brand);
      }
      product.brandId = brand.id;
    }
  }
  prepareInventory(state);
  return state;
}

export function projectCatalog(state,source=staticCatalog,actor=null,now=Date.now()) {
  const companies = operationsDirectory(state).statusByCompany;
  const buyerId = actor?.end==="buyer" && (!companies[actor.companyId] || companies[actor.companyId]==="active") ? actor.companyId : null;
  return (state.catalogProducts ?? source).filter(product=>
    product.status==="selling" && (!companies[product.supplierId] || companies[product.supplierId]==="active") &&
    categoryChain(state,product.categoryId).every(category=>category.active)
  ).map(product=>{
    const relationship = buyerId ? catalogRelationships(state,product.supplierId,buyerId)[0] : null;
    const rate = relationship?.discountBps;
    const visibility = state.catalogPricingSettings?.[product.supplierId] ?? "public";
    const contracts = (state.catalogAgreements ?? []).filter(row=>row.supplierId===product.supplierId && row.buyerId===buyerId);
    const legacy = buyerId ? product.agreements?.[buyerId] : undefined;
    const skus = product.skus.map(sku=>{
      const prices = contracts.flatMap(row=>row.lines.filter(line=>line.skuCode===sku.code).map(line=>({row,cents:line.cents})));
      const current = prices.find(entry=>agreementStatus(entry.row,now)==="生效中");
      const active = relationship && current;
      const legacyPrice = !prices.length && legacy!=null ? legacy + sku.add : null;
      return {...sku,add:sku.tiers?.length ? 0 : sku.add,agreementCents:active ? current.cents : legacyPrice};
    });
    const {agreements,agree,edit, ...publicFields} = product;
    const path = categoryChain(state,product.categoryId);
    return {
      ...publicFields,skus,agreements:{},sellMode:product.sellMode ?? "现货",priceVisible:visibility==="public" || (visibility==="buyer" ? Boolean(buyerId) : Boolean(relationship)),
      rebate:rate ? rate/10000 : undefined,
      cat:path[0]?.name ?? product.cat, group:path[1]?.name ?? product.group, type:path[2]?.name ?? product.type,
      categoryPath:path.map(row=>row.id)
    };
  });
}

function creditCode(value) {
  const code = need(value,"统一社会信用代码").toUpperCase();
  if (!/^[A-HJ-NP-RTUWXY0-9]{18}$/.test(code)) throw new Error("统一社会信用代码须为 18 位标准字母或数字。");
  return code;
}

function upstreamAction(state,supplierId,actor,action,now) {
  const list = state.catalogUpstream;
  const previous = action.id ? own(list,supplierId,action.id,"上游供货商") : null;
  const kind = action.type.split(".").at(-1);
  if (kind==="save") {
    if (previous) stage(previous,["待入库审查","已驳回"],"已入库或暂停商户无需重新提交。");
    const registered = action.platformId && portalOperations(state).publicSuppliers.find(row=>row.id===action.platformId && row.id!==supplierId);
    if (action.platformId && !registered) throw new Error("合作邀请的供货商不在可发现名单。");
    const legalName = need(registered?.name ?? action.name,"厂家全称");
    const credit = creditCode(action.creditCode);
    if (list.some(row=>row.id!==action.id && row.supplierId===supplierId && row.creditCode===credit)) throw new Error("该信用代码的供货商已有记录，请在原记录上维护。");
    if (!["源头直采进货","寄存铺货","一件代发"].includes(action.mode)) throw new Error("请选择供货合作模式。");
    const phone = need(action.phone,"联系人电话");
    if (!/^[\d\-()+\s]{7,20}$/.test(phone)) throw new Error("联系人电话格式不正确。");
    return makeRecord(list,state,previous,"UP-",{
      supplierId,name:legalName,creditCode:credit,mainCategory:need(action.mainCategory,"主营品类"),mode:action.mode,phone,
      contact:need(action.contact,"联系人"),business:need(action.business,"工商资料"),document:need(action.document,"资质资料摘要"),
      settlement:need(action.settlement,"供货结算模式"),platformId:registered?.id ?? "",status:"待入库审查",reason:"",
      submittedAt:new Date(now).toISOString()
    });
  }
  if (!previous) throw new Error("请先选择上游供货商。");
  if (!["admin","manager"].includes(actor.role)) throw new Error("当前账号不能审查上游供货商。");
  if (kind==="approve" || kind==="reject") {
    stage(previous,["待入库审查"]);
    previous.reason = kind==="reject" ? need(action.reason,"驳回原因") : str(action.reason);
    previous.status = kind==="approve" ? "已入库合作" : "已驳回";
    return previous;
  }
  if (kind==="toggle") {
    stage(previous,["已入库合作","已暂停合作"]);
    previous.status = previous.status==="已入库合作" ? "已暂停合作" : "已入库合作";
    return previous;
  }
  throw new Error("当前不支持此上游供货商操作。");
}

function approvedSource(state,supplierId,sourceId,mode) {
  if (!sourceId) throw new Error("请关联已通过审查的上游货源。");
  const row = stage(own(state.catalogUpstream,supplierId,sourceId,"上游货源"),["已入库合作"],"该货源尚未通过入库审查或合作已暂停。");
  if (mode==="一件代发" && row.mode!=="一件代发") throw new Error("请为代发商品选择具备一件代发资质的货源。");
  if (mode==="上游铺货" && row.mode!=="寄存铺货") throw new Error("请为铺货商品选择具备寄存铺货资质的货源。");
  return row;
}

function activateMaterial(state,supplierId,record) {
  const {code,name,categoryId,unit,spec,standard,composition,source,sourceId} = record;
  if (source==="上游厂家") approvedSource(state,supplierId,sourceId);
  record.approved = {code,name,categoryId,unit,spec,standard,composition,source,sourceId};
  record.status = "已生效";
  return record;
}

function materialAction(state,supplierId,actor,action) {
  const list = state.catalogMaterials;
  const previous = action.id ? own(list,supplierId,action.id,"企业物料") : null;
  const kind = action.type.split(".").at(-1);
  if (kind==="save") {
    if (previous) stage(previous,["待编辑草稿","已生效","已驳回"]);
    const code = need(action.code,"物料编码");
    if (previous?.approved && code!==previous.approved.code) throw new Error("物料已生效，编码不可变更。");
    if (list.some(row=>row.supplierId===supplierId && row.id!==action.id && row.code===code)) throw new Error("本店物料编码不可重复。");
    const unit = need(action.unit,"计量单位");
    if (!operationsUnits(state).includes(unit)) throw new Error("请选择平台启用的标准计量单位。");
    if (!["自产","外采","上游厂家"].includes(action.source)) throw new Error("请选择默认货源类型。");
    if (action.source==="上游厂家") approvedSource(state,supplierId,action.sourceId);
    const category = state.catalogCategories.find(row=>row.id===action.categoryId && row.active);
    if (!category) throw new Error("请选择已启用的标准品类。");
    const estimatedCents = str(action.estimatedValue) ? moneyCents(action.estimatedValue,"审批计价金额") : 0;
    const levels = action.submit ? operationsLevel(state,supplierId,"material",estimatedCents) ?? 2 : null;
    const fields = {
      supplierId,code,name:need(action.name,"物料名称"),categoryId:category.id,unit,spec:need(action.spec,"规格型号"),
      standard:need(action.standard,"执行标准"),composition:need(action.composition,"材质"),source:action.source,sourceId:action.sourceId ?? "",
      submittedBy:actor.id,firstReviewer:"",reason:"",approvalLevels:levels,estimatedCents,reviewerRoles:operationApprovers(state,supplierId,"material")
    };
    const status = action.submit ? (previous?.approved ? "变更待一审" : "待一级审核") : "待编辑草稿";
    const record = makeRecord(list,state,previous,"MT-",{...fields,status});
    return levels===0 ? activateMaterial(state,supplierId,record) : record;
  }
  if (!previous) throw new Error("请先选中企业物料。");
  if (kind==="delete") {
    stage(previous,["待编辑草稿","已驳回","已生效"]);
    if (state.catalogProducts.some(product=>product.supplierId===supplierId && product.skus.some(sku=>sku.materialCode===previous.code)) || state.catalogStockDocuments.some(row=>row.supplierId===supplierId && row.skuCode===previous.code) || state.catalogWarehouseStock.some(bin=>bin.supplierId===supplierId && bin.skuCode===previous.code)) throw new Error("有商品或库存单据引用该物料，请先做迁移。");
    list.splice(list.indexOf(previous),1);
    return previous;
  }
  if (action.type==="catalog.material.review.first") {
    stage(previous,["待一级审核","变更待一审"]);
    if(!approverMatches(previous,actor.role,false)) throw new Error("当前岗位无法审核此节点。");
    if (actor.id===previous.submittedBy) throw new Error("提报人与一级审核人须为不同账号。");
    if (previous.approvalLevels===1) {
      activateMaterial(state,supplierId,previous);
      previous.firstReviewer = actor.id;
      return previous;
    }
    previous.firstReviewer = actor.id;
    previous.status = previous.approved ? "变更待二审" : "待二级审核";
    return previous;
  }
  if (action.type==="catalog.material.review.final") {
    stage(previous,["待二级审核","变更待二审"]);
    if(!approverMatches(previous,actor.role,true)) throw new Error("当前岗位无法审核此节点。");
    if (actor.role!=="admin" || actor.id===previous.firstReviewer) throw new Error("二级审核须由另一位供应商管理员执行。");
    return activateMaterial(state,supplierId,previous);
  }
  if (action.type==="catalog.material.review.reject") {
    stage(previous,["待一级审核","待二级审核","变更待一审","变更待二审"]);
    const final = /二/.test(previous.status);
    if(!approverMatches(previous,actor.role,final)) throw new Error("当前岗位无法审核此节点。");
    if (final && (actor.role!=="admin" || actor.id===previous.firstReviewer)) throw new Error("二级审核须由另一位供应商管理员执行。");
    if (!final && actor.id===previous.submittedBy) throw new Error("提报人与一级审核人须为不同账号。");
    previous.reason = need(action.reason,"驳回原因");
    previous.status = "已驳回";
    return previous;
  }
  throw new Error("未找到企业物料操作。");
}

function brandAction(state,supplierId,action) {
  const list = state.catalogBrands;
  const previous = action.id ? own(list,supplierId,action.id,"品牌申请") : null;
  if (action.type==="catalog.brand.save") {
    if (previous) stage(previous,["已驳回"],"该品牌已通过或正在审核中。");
    const name = need(action.name,"品牌名称");
    if (list.some(row=>row.id!==action.id && row.supplierId===supplierId && row.name===name)) throw new Error("本店已经提报该品牌。");
    assertCleanContent(state,name);
    return makeRecord(list,state,previous,"BR-",{
      supplierId,name,englishName:str(action.englishName),logo:imageAsset(state,supplierId,action.logo,"assets/taowo_logo.png"),
      document:need(action.document,"商标证或品牌授权说明"),status:"待审核",reason:""
    });
  }
  throw new Error("未找到品牌申请操作。");
}

function productValues(state,supplierId,actor,action,previous) {
  const path = categoryChain(state,action.categoryId);
  if (!path.length || path.some(category=>!category.active)) throw new Error("请选择已启用的标准类目。");
  const category = path.at(-1);
  const brand = stage(own(state.catalogBrands,supplierId,action.brandId,"品牌"),["已通过"],"发品应关联已通过平台审核的品牌。");
  const shopCategory = action.shopCategoryId ? own(state.catalogShopCategories,supplierId,action.shopCategoryId,"店内分类") : null;
  if (!catalogModes.includes(action.mode) || !["现货","询价"].includes(action.sellMode)) throw new Error("请选择供货方式与销售模式。");
  const upstream = action.mode==="自有现货" ? null : approvedSource(state,supplierId,action.upstreamId,action.mode);
  const name = need(action.name,"商品标题");
  const detail = str(action.detail);
  assertCleanContent(state,name+" "+detail);
  const code = need(action.code,"SPU 编码");
  if (previous && code!==previous.code) throw new Error("请通过已有商品编码维护当前商品。");
  if (state.catalogProducts.some(row=>row.id!==previous?.id && row.code===code)) throw new Error("商品编码已存在。");
  if (action.freightId) {
    const freight = own(state.catalogFreight,supplierId,action.freightId,"运费模板");
    if (!freight.active) throw new Error("请选择已启用的运费模板。");
  }
  const attributes = {};
  for (const attribute of attributesForCategory(state,category.id)) {
    const raw = action.attributes?.[attribute.id];
    const value = Array.isArray(raw) ? raw.map(str).filter(Boolean) : str(raw);
    if (attribute.required && !value.length) throw new Error("请填写技术属性「" + attribute.name + "」。");
    if (!value.length) continue;
    const supported = attribute.inputKind==="数值" ? Number.isFinite(Number(value)) : (Array.isArray(value) ? value : [value]).every(option=>attribute.options.includes(option));
    if (!supported) throw new Error("技术属性「" + attribute.name + "」不符合标准属性值范围。");
    attributes[attribute.id] = value;
  }
  if (!Array.isArray(action.skus) || !action.skus.length || action.skus.length>20) throw new Error("每款商品至少需要一个、最多二十个规格。");
  const retained = new Set();
  const skus = action.skus.map((row,index)=>{
    const skuCode = need(row.code,"规格编码");
    if (retained.has(skuCode) || state.catalogProducts.some(product=>product.id!==previous?.id && (product.skus.some(sku=>sku.code===skuCode) || product.edit?.skus?.some(sku=>sku.code===skuCode)))) throw new Error("规格编码已存在，请输入唯一编码。");
    retained.add(skuCode);
    const material = state.catalogMaterials.find(item=>item.supplierId===supplierId && item.code===row.materialCode && item.approved);
    if (!material) throw new Error("请选择已按企业审批规则生效的物料。");
    const moq = integer(row.moq,"最小起订量",1);
    const old = previous?.skus.find(sku=>sku.code===skuCode);
    const warehouseId = row.warehouseId || ensurePrimaryWarehouse(state,supplierId)?.id;
    const warehouse = state.catalogWarehouses.find(record=>record.id===warehouseId && record.supplierId===supplierId && record.active);
    if (!old && !warehouse) throw new Error("请选择当前供应商已启用的期初库存仓。");
    const bin = row.bin || warehouse?.bin;
    if (!old && !(warehouse.slots ?? [warehouse.bin]).includes(bin)) throw new Error("请选择该仓已启用的期初仓位。");
    return {
      code:skuCode,spec:need(row.spec ?? material.approved.spec,"规格型号"),moq,step:integer(row.step,"订购递增步长",1),
      stock:old?.stock ?? integer(row.stock || 0,"期初库存"),warehouseId:old?.warehouseId ?? warehouseId,bin:old?.bin ?? bin,materialCode:material.code,
      unit:material.approved.unit,add:0,
      tiers:productTiers(row.tiers ?? action.tiers,moq),
      weight:row.weight ? Number(row.weight) : 1,order:index
    };
  });
  if (skus.some(row=>!Number.isFinite(row.weight) || row.weight<=0)) throw new Error("发货计费重量须大于零。");
  if (previous?.skus.some(sku=>!retained.has(sku.code) && state.catalogWarehouseStock.some(bin=>bin.supplierId===supplierId && bin.skuCode===sku.code && (bin.physical>0 || bin.locked>0)))) throw new Error("待删除规格仍有实物库存或订单占用，请先完成出入库处理。");
  const first = skus[0];
  const material = state.catalogMaterials.find(row=>row.supplierId===supplierId && row.code===first.materialCode)?.approved;
  return {
    supplierId,supplier:actor.companyName,code,name,detail,cat:path[0].name,categoryId:category.id,shopCategoryId:shopCategory?.id ?? "",
    group:path[1]?.name ?? "",type:path[2]?.name ?? name.slice(0,16),brandId:brand.id,brand:brand.name,
    mode:action.mode,sellMode:action.sellMode,freightId:action.freightId || "",upstreamId:upstream?.id ?? "",
    manufacturer:upstream?.name ?? actor.companyName,
    img:imageAsset(state,supplierId,action.img,"assets/prod_cable.jpg"),spec:first.spec,
    std:material.standard,material:material.composition,moq:first.moq,step:first.step,unit:first.unit,
    tiers:first.tiers,skus,attributes,stock:skus.reduce((sum,row)=>sum+row.stock,0),
    list:first.tiers[0].cents/100,agreements:previous?.agreements ?? {},region:previous?.region ?? String(actor.companyName ?? "").slice(0,2),
    popularity:previous?.popularity ?? 0
  };
}

function merchandiseAction(state,supplierId,actor,action) {
  const list = state.catalogProducts;
  const previous = action.id != null ? own(list,supplierId,action.id,"商家商品") : null;
  if (action.type==="catalog.merchandise.save") {
    if (previous) stage(previous,["selling","draft","rejected","offline","forced"],"商品正在审核中，请先撤回审核。");
    const fields = productValues(state,supplierId,actor,action,previous);
    if (previous) {
      previous.edit = fields;
      if (action.submit) {
        previous.previousStatus = previous.status;
        previous.status = "pending";
        previous.reason = "";
      }
      return previous;
    }
    return makeRecord(list,state,null,"SPU-",{...fields,status:action.submit ? "pending" : "draft",reason:"",everPublished:false});
  }
  if (!previous) throw new Error("请先选中商品。");
  if (action.type==="catalog.merchandise.withdraw") {
    stage(previous,["pending"]);
    previous.status = previous.previousStatus ?? "draft";
    return previous;
  }
  if (action.type==="catalog.merchandise.toggle") {
    stage(previous,["selling","offline"],"须完成平台审核才能上架，强制下架商品须整改重提。");
    if (previous.status==="offline" && previous.upstreamId) approvedSource(state,supplierId,previous.upstreamId,previous.mode);
    previous.status = previous.status==="selling" ? "offline" : "selling";
    return previous;
  }
  throw new Error("未找到商家商品操作。");
}

function reviewAction(state,actor,action,now) {
  const brand = action.type.startsWith("catalog.review.brand.");
  const list = brand ? state.catalogBrands : state.catalogProducts;
  const row = list.find(item=>item.id===action.id);
  if (!row) throw new Error("待审核业务记录不存在。");
  const mode = action.type.split(".").at(-1);
  if (mode==="force" && !brand) {
    stage(row,["selling"]);
    row.reason = need(action.reason,"违规下架原因");
    row.status = "forced";
  } else {
    stage(row,brand ? ["待审核"] : ["pending"]);
    if (mode==="reject") {
      row.reason = need(action.reason,"驳回原因");
      row.status = brand ? "已驳回" : "rejected";
    } else if (mode==="approve") {
      if (!brand) {
        const product = row.edit ?? row;
        if (product.upstreamId) approvedSource(state,row.supplierId,product.upstreamId,product.mode);
        const materialIds = product.skus.map(sku=>sku.materialCode);
        if (materialIds.some(code=>!state.catalogMaterials.some(material=>material.supplierId===row.supplierId && material.code===code && material.approved))) throw new Error("存在未生效物料，请退回供应商复核后重提。");
        if (!state.catalogBrands.some(brand=>brand.id===product.brandId && brand.supplierId===row.supplierId && brand.status==="已通过")) throw new Error("商品品牌还未完成资质审核。");
        assertCleanContent(state,product.name+" "+product.detail);
        const chain = categoryChain(state,product.categoryId);
        if (!chain.length || chain.some(category=>!category.active)) throw new Error("商品类目未启用，请退回修改。");
        for (const attribute of attributesForCategory(state,product.categoryId)) if (attribute.required && !product.attributes?.[attribute.id]?.length) throw new Error("缺少最新类目必填参数「"+attribute.name+"」。");
        for (const sku of product.skus) initializeInventory(state,row.supplierId,sku,sku.warehouseId);
        if (row.edit) {
          Object.assign(row,row.edit);
          delete row.edit;
        }
      }
      row.status = brand ? "已通过" : "selling";
      if (!brand) row.everPublished=true;
      row.reason = "";
    } else throw new Error("未找到此审核操作。");
  }
  row.reviewedAt = new Date(now).toISOString();
  row.reviewer = actor.name;
  if (!brand) prepareInventory(state);
  const owner = state.accounts?.find(account=>account.end==="supplier" && account.role==="admin" && account.companyId===row.supplierId);
  if (owner && Array.isArray(state.operations?.messages)) state.operations.messages.push({
    id:"catalog-message-"+row.id+"-"+row.reviewedAt,accountId:owner.id,end:"supplier",companyId:row.supplierId,title:brand ? "品牌审核结果" : "商品审核结果",
    text:row.name+" · "+(row.reason || row.status),event:action.type,read:false,at:now,createdAt:now
  });
  return row;
}

export function executeCatalog(state,actor,action,now=Date.now()) {
  const type = action?.type ?? "";
  if (!type.startsWith("catalog.")) throw new Error("未找到对应的商品供应操作。");
  const accepted = operationsDirectory(state).statusByCompany[actor?.companyId];
  if (accepted && accepted!=="active") throw new Error("当前企业尚未开通或已被冻结。");
  if (["catalog.category.","catalog.attribute.","catalog.review."].some(prefix=>type.startsWith(prefix))) {
    platformRole(actor);
    prepareCatalogState(state);
    const actionId = action.id == null ? action.id : state.catalogProducts.find(row=>String(row.id)===String(action.id))?.id ?? action.id;
    return type.startsWith("catalog.review.") ? reviewAction(state,actor,{...action,id:actionId},now) : categoryActions(state,action);
  }
  const supplierId = supplierRole(actor,type);
  prepareCatalogState(state);
  const actionId = action.id == null ? action.id : state.catalogProducts.find(row=>String(row.id)===String(action.id))?.id ?? action.id;
  if (type.startsWith("catalog.upstream.")) return upstreamAction(state,supplierId,actor,action,now);
  if (type.startsWith("catalog.material.")) return materialAction(state,supplierId,actor,action);
  if (type.startsWith("catalog.brand.")) return brandAction(state,supplierId,action);
  if (type.startsWith("catalog.merchandise.")) return merchandiseAction(state,supplierId,actor,{...action,id:actionId});
  if (type.startsWith("catalog.pricing.")) return pricingActions(state,supplierId,{...action,id:actionId});
  if (type.startsWith("catalog.logistics.") || type.startsWith("catalog.shop.")) {
    if (type==="catalog.shop.save") assertCleanContent(state,[action.name,action.banner,action.about,action.portalTitle,action.title,action.keywords,action.description].map(str).join(" "));
    return logisticsActions(state,supplierId,action);
  }
  return executeInventory(state,supplierId,action,now);
}
