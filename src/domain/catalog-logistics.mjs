import {catalogRequired as need,catalogInteger as integer} from "./catalog-inventory.mjs";
import {str,values,imageAsset,makeRecord,own,moneyCents,catalogRegions} from "./catalog-rules.mjs";

function assetUri(data) {
  if (!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z\d+/=]+$/.test(data) || data.length > 480000) throw new Error("请上传不超过 350 KB 的 PNG、JPG 或 WebP 图片。");
  return data;
}

export function addressOptions(state,supplierId,type) {
  return (state.catalogAddresses ?? []).filter(row=>row.supplierId===supplierId && row.active && (!type || row.kind===type || row.kind==="发退共用"));
}

export function projectLogistics(state,supplierId) {
  return (state.catalogFreight ?? []).filter(row=>row.supplierId===supplierId && row.active);
}

export function freightEstimate(state,supplierId,{region,quantity,weight,subtotalCents,templateId,pickup}={}) {
  if (pickup) return 0;
  const rows = projectLogistics(state,supplierId);
  const templates = rows.filter(row=>!templateId || row.id===templateId);
  const area = Object.keys(catalogRegions).find(key=>catalogRegions[key]===region || key===region);
  const matching = templates.find(row=>row.region===area) ?? templates.find(row=>row.region==="default") ?? templates.find(row=>row.isDefault);
  if (!matching) return null;
  if (matching.freeAbove !== null && Number(subtotalCents) >= matching.freeAbove) return 0;
  const units = matching.mode==="按重量" ? Math.ceil(Number(weight ?? quantity ?? 1)) : Number(quantity ?? 1);
  if (!Number.isFinite(units) || units <= 0) throw new Error("运费计量所需的件数或重量不正确。");
  const extra = matching.mode==="固定运费" ? 0 : Math.max(0,Math.ceil((units - matching.baseUnits)/matching.extraUnits));
  return matching.baseCents + extra * matching.extraCents;
}

export function storefrontShop(state,supplierId) {
  const record = state.catalogShops?.[supplierId];
  if (!record?.published && record?.status!=="已发布") return null;
  return record.published ?? record;
}

export function shopCategories(state,supplierId) {
  return (state.catalogShopCategories ?? []).filter(row=>row.supplierId===supplierId).sort((a,b)=>a.sort-b.sort);
}

export function logisticsActions(state,supplierId,action) {
  const {type,id} = action;
  const rows = state.catalogFreight;
  const addresses = state.catalogAddresses;
  const media = state.catalogMedia;
  const shops = state.catalogShops;
  if (type==="catalog.logistics.freight.save") {
    const previous = id ? own(rows,supplierId,id,"运费模板") : null;
    const name = need(action.name,"模板名称");
    if (!Object.hasOwn(catalogRegions,action.region) || !["按重量","按件数","固定运费"].includes(action.mode)) throw new Error("请选择计费区域与计费模式。");
    if (action.fromId) {
      const from = own(addresses,supplierId,action.fromId,"发货地址");
      if (!from.active || from.kind==="退货地址") throw new Error("请选择已启用的发货地址。");
    }
    if (action.returnId) {
      const returns = own(addresses,supplierId,action.returnId,"退货地址");
      if (!returns.active || returns.kind==="发货地址") throw new Error("请选择已启用的退货地址。");
    }
    const isDefault = Boolean(action.isDefault);
    const fields = {
      supplierId,name,region:action.region,mode:action.mode,baseUnits:integer(action.baseUnits || 1,"首重或首件",1),
      extraUnits:integer(action.extraUnits || 1,"续重或续件",1),
      baseCents:moneyCents(action.base,"起步运费"),extraCents:moneyCents(action.extra || "0","续费"),
      freeAbove:str(action.freeAbove) ? moneyCents(action.freeAbove,"包邮门槛") : null,
      fromId:action.fromId || "",returnId:action.returnId || "",active:previous?.active ?? true,isDefault
    };
    if (isDefault) for (const row of rows) if (row.supplierId===supplierId) row.isDefault=false;
    return makeRecord(rows,state,previous,"FT-",fields);
  }
  if (type==="catalog.logistics.freight.toggle") {
    const row = own(rows,supplierId,id,"运费模板");
    if (row.active && state.catalogProducts.some(product=>product.supplierId===supplierId && product.freightId===id && ["selling","pending"].includes(product.status))) throw new Error("运费模板仍被在售或待审商品使用，请先更换模板。");
    row.active = !row.active;
    return row;
  }
  if (type==="catalog.logistics.address.save") {
    const previous = id ? own(addresses,supplierId,id,"收发货地址") : null;
    const phone = need(action.phone,"联系电话");
    if (!/^[\d\-()+\s]{7,20}$/.test(phone)) throw new Error("联系电话格式不正确。");
    if (!["发货地址","退货地址","发退共用"].includes(action.kind)) throw new Error("请选择地址用途。");
    const fields = {
      supplierId,name:need(action.name,"地址名称"),address:need(action.address,"省市区及详细地址"),contact:need(action.contact,"收发货联系人"),phone,
      kind:action.kind,active:previous?.active ?? true
    };
    return makeRecord(addresses,state,previous,"AD-",fields);
  }
  if (type==="catalog.logistics.address.toggle") {
    const row = own(addresses,supplierId,id,"收发货地址");
    if (row.active && rows.some(template=>template.active && template.supplierId===supplierId && (template.fromId===id || template.returnId===id))) throw new Error("地址仍设置于启用的运费模板，先更新模板再停用地址。");
    row.active = !row.active;
    return row;
  }
  if (type==="catalog.logistics.media.save") {
    const previous = id ? own(media,supplierId,id,"图片素材") : null;
    const image = str(action.upload) ? assetUri(action.upload) : imageAsset(state,supplierId,action.image,previous?.image ?? "assets/prod_cable.jpg");
    return makeRecord(media,state,previous,"IMG-",{
      supplierId,name:need(action.name,"素材名称"),folder:need(action.folder,"文件夹"),image,active:previous?.active ?? true
    });
  }
  if (type==="catalog.logistics.media.toggle") {
    const row = own(media,supplierId,id,"图片素材");
    row.active = !row.active;
    return row;
  }
  if (type==="catalog.shop.save") {
    const previous = shops[supplierId] ?? {};
    const fields = {
      name:need(action.name,"店铺名称"),hotline:need(action.hotline,"客服热线"),
      logo:imageAsset(state,supplierId,action.logo,"assets/taowo_logo.png"),banner:str(action.banner),
      bannerImage:action.bannerImage ? imageAsset(state,supplierId,action.bannerImage) : "",
      style:need(action.style,"店铺风格"),portalTitle:str(action.portalTitle),
      about:str(action.about),certifications:str(action.certifications),title:str(action.title),keywords:str(action.keywords),description:str(action.description),
      featured:[...new Set(values(action.featured))]
    };
    if (!/^[\d\-()+\s]{7,20}$/.test(fields.hotline)) throw new Error("客服热线格式不正确。");
    if (fields.featured.some(code=>!state.catalogProducts.some(item=>item.supplierId===supplierId && item.code===code && item.status==="selling"))) throw new Error("主推商品须为本店在售商品。");
    shops[supplierId] = {id:supplierId,...fields,published:action.publish ? fields : previous.published,status:action.publish ? "已发布" : "编辑草稿"};
    return shops[supplierId];
  }
  if (type==="catalog.shop.category.save") {
    const categories = state.catalogShopCategories;
    const previous = id ? own(categories,supplierId,id,"店内分类") : null;
    const parent = action.parentId ? own(categories,supplierId,action.parentId,"上级店内分类") : null;
    if (parent && (parent.id===id || parent.parentId || categories.some(row=>row.supplierId===supplierId && row.parentId===id))) throw new Error("店内分类支持两级，请选择有效的上级分类。");
    const name = need(action.name,"店内分类名称");
    if (categories.some(row=>row.supplierId===supplierId && row.id!==id && row.name===name)) throw new Error("本店已经存在同名分类。");
    return makeRecord(categories,state,previous,"SC-",{
      supplierId,name,parentId:parent?.id ?? "",sort:integer(action.sort || 0,"陈列顺序"),categoryId:action.categoryId || ""
    });
  }
  if (type==="catalog.shop.category.delete") {
    const rows = state.catalogShopCategories;
    const row = own(rows,supplierId,id,"店内分类");
    if (rows.some(item=>item.parentId===id) || state.catalogProducts.some(product=>product.shopCategoryId===id)) throw new Error("分类仍有商品或子分类，请先迁移。");
    rows.splice(rows.indexOf(row),1);
    return row;
  }
  throw new Error("未找到此供应商经营配置操作。");
}
