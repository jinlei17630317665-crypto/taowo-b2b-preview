import {
  catalogCategories,categoryChain,catalogRegions,agreementStatus,catalogModes,catalogRelationships
} from "../domain/catalog.mjs";
import {
  h,price,yesNo,productStatus,keyButton,button,table,panel,bar,facts,badge,filterable,select,optional,
  page,tabs,selection,owned,byName,editKey,textQuery
} from "./catalog-ui.mjs";

const stageMatch = (filters,status)=>!filters.status || filters.status===status;
const st = status=>badge(status);
const quantity = count=>'<span class="rfq-number">'+h(count)+'</span>';
const moneyValue = cents=>quantity(price(cents));
const sub = (name,code)=>'<strong>'+h(name)+'</strong><small class="rfq-data-sub">'+h(code)+'</small>';
const reason = (value,label="")=>value ? '<small class="rfq-data-sub">'+h(label ? label+"："+value : value)+'</small>' : "";
const actions = (...items)=>'<div class="rfq-actions">'+items.join("")+'</div>';
const open = (entity,id,text="查看")=>keyButton(editKey(entity,id),text);
const edit = (entity,id)=>open(entity,id,"编辑");
const add = (entity,text)=>keyButton(editKey(entity,"new"),text,true);
const activeStates = ["启用中","已停用"];
const statuses = ["销售中","草稿","待平台审核","商家下架","平台驳回","平台违规强制下架"];
const supplierRoles = ["admin","manager","product"];
const platformRoles = ["superadmin","operator"];

export const catalogRoutes = [
  {key:"upstream",end:"supplier",label:"上游供货商",page:26,group:"商品库存",roles:supplierRoles},
  {key:"materials",end:"supplier",label:"物料与品牌",page:28,group:"商品库存",roles:supplierRoles},
  {key:"merchandise",end:"supplier",label:"商品管理",page:29,group:"商品库存",roles:supplierRoles},
  {key:"pricing",end:"supplier",label:"价格策略",page:30,group:"商品库存",roles:["admin","manager"]},
  {key:"inventory",end:"supplier",label:"仓位与进销存",page:31,group:"商品库存",roles:["admin","manager","warehouse"]},
  {key:"shop-decoration",end:"supplier",label:"旗舰店装修",page:32,group:"客户营销",roles:["admin","manager"]},
  {key:"logistics-settings",end:"supplier",label:"运费与素材",page:42,group:"系统设置",roles:["admin","manager"]},
  {key:"categories",end:"platform",label:"标准类目与属性",page:46,group:"商品管理",roles:platformRoles},
  {key:"merchandise-review",end:"platform",label:"品牌与商品审核",page:47,group:"商品管理",roles:platformRoles}
];

function supplierName(ctx,id) {
  return byName(ctx.directory.suppliers,id) || byName(ctx.state.operations?.companies ?? [],id) || id;
}

function buyerName(ctx,id) {
  return byName(ctx.directory.buyers,id) || byName(ctx.state.operations?.companies ?? [],id) || id;
}

function upstream(ctx,route,tab,filters) {
  const choices = [["ledger","入库台账"],["discovery","平台供货商发现"]];
  const rows = owned(ctx,"catalogUpstream");
  const discovery = tab==="discovery";
  const body = discovery ? table(["供货商","合作定位","操作"],ctx.directory.suppliers.filter(row=>row.id!==ctx.actor.companyId && textQuery(filters.keyword,[row.name])).map(row=>[
    h(row.name),h("平台已准入供应商"),open("invite",row.id,"发起合作邀请")
  ])) : table(["供货商","主营品类","合作供货模式","联系人","状态","操作"],rows.filter(row=>
    stageMatch(filters,row.status) && (!filters.kind || row.mode===filters.kind) && textQuery(filters.keyword,[row.name,row.creditCode,row.mainCategory,row.contact])
  ).map(row=>[
    sub(row.name,row.creditCode),h(row.mainCategory),h(row.mode),sub(row.contact,row.phone),st(row.status)+reason(row.reason,"驳回原因"),open("upstream",row.id,row.status==="待入库审查"?"核验资料":"查看")
  ]));
  return page(route,panel("",tabs(discovery?"discovery":"ledger",choices)+filterable(filters.keyword,filters.status,discovery?[]:["待入库审查","已入库合作","已驳回","已暂停合作"],discovery?"":select("供货模式","kind",optional("全部模式",["源头直采进货","寄存铺货","一件代发"]),filters.kind))+body),{
    subtitle:"核验厂商资质并维护直采、寄存、代发货源。",actions:add("upstream","代注册供货商")
  });
}

function materials(ctx,route,tab,filters) {
  const mode = ["brand","shop-categories"].includes(tab)?tab:"material";
  const material = mode==="material";
  const brand = mode==="brand";
  const dataset = owned(ctx,material?"catalogMaterials":brand?"catalogBrands":"catalogShopCategories");
  const shown = dataset.filter(row=>stageMatch(filters,row.status) && textQuery(filters.keyword,[row.code,row.name,row.spec,row.englishName]) && (!filters.kind || row.categoryId===filters.kind));
  const body = material ? table(["物料","标准类目","规格型号","单位","审核状态","操作"],shown.map(row=>[
    sub(row.name,row.code),h(byName(catalogCategories(ctx.state),row.categoryId)),h(row.spec),h(row.unit),st(row.status)+reason(row.reason,"驳回原因"),open("material",row.id,/待.*审/.test(row.status)?"查看审批":"查看")
  ])):brand?table(["品牌","英文名称","授权材料","平台审核","操作"],shown.map(row=>[
    h(row.name),h(row.englishName || "未填写"),h(row.document),st(row.status)+reason(row.reason,"驳回原因"),open("brand",row.id,row.status==="已驳回"?"修订提报":"查看")
  ])):table(["店内分类","上级","关联标准分类","排序","操作"],shown.sort((a,b)=>a.sort-b.sort).map(row=>[
    h(row.name),h(byName(dataset,row.parentId)||"一级分类"),h(byName(catalogCategories(ctx.state),row.categoryId)||"未绑定"),quantity(row.sort),edit("shop-category",row.id)
  ]));
  const choices = material?["待编辑草稿","待一级审核","待二级审核","已生效","变更待一审","变更待二审","已驳回"]:brand?["待审核","已通过","已驳回"]:[];
  return page(route,panel("",tabs(mode,[["material","物料主数据"],["brand","品牌商标申请"],["shop-categories","店内分类与属性"]])+
    filterable(filters.keyword,filters.status,choices,material?select("标准品类","kind",optional("全部分类",selection(catalogCategories(ctx.state))),filters.kind):"")+body),
    {subtitle:"物料按企业审批规则生效后，可用于商品发布与采购入库。",actions:add(material?"material":brand?"brand":"shop-category",material?"新建物料":brand?"申请品牌":"新增店内分类")});
}

function merchandise(ctx,route,tab,filters,review=false) {
  const brandTab = review && tab==="brand";
  const state = ctx.state;
  const brands = review ? state.catalogBrands : [];
  const products = review ? state.catalogProducts : owned(ctx,"catalogProducts");
  const query = row=>textQuery(filters.keyword,[row.name,row.code,row.brand,row.englishName,supplierName(ctx,row.supplierId)]);
  const body = brandTab ? table(["品牌","提报供应商","授权材料","审核状态","操作"],brands.filter(row=>stageMatch(filters,row.status)&&query(row)).map(row=>[
    sub(row.name,row.englishName),h(supplierName(ctx,row.supplierId)),h(row.document),st(row.status)+reason(row.reason,"驳回原因"),open("review-brand",row.id,row.status==="待审核"?"审核":"查看")
  ])) : table(["商品","供货与交易","首档含税价","可售库存","状态","操作"],products.filter(row=>
    stageMatch(filters,productStatus(row.status)) && query(row) && (!filters.kind || row.mode===filters.kind) && (!filters.sellMode || row.sellMode===filters.sellMode) && (!filters.category || [row.categoryId,...categoryChain(state,row.categoryId).map(category=>category.id)].includes(filters.category)) && (!filters.shopCategory || row.shopCategoryId===filters.shopCategory)
  ).map(row=>[
    sub(row.edit?.name ?? row.name,row.code+" · "+supplierName(ctx,row.supplierId)),h(row.mode+" / "+row.sellMode),moneyValue((row.skus[0].tiers ?? row.tiers)[0].cents),quantity(row.stock),
    st(productStatus(row.status))+reason(row.reason,row.status==="forced"?"违规下架原因":"驳回原因"),open(review?"review-product":"product",row.id,row.status==="pending" && review?"审核":"查看")
  ]));
  const filterOptions = brandTab ? "" : select("供货模式","kind",optional("全部供货方式",catalogModes),filters.kind)+
    select("销售模式","sellMode",optional("全部销售方式",["现货","询价"]),filters.sellMode)+
    select(review?"标准类目":"店内分类",review?"category":"shopCategory",optional("全部分类",selection(review?catalogCategories(state):owned(ctx,"catalogShopCategories"))),review?filters.category:filters.shopCategory);
  return page(route,panel("",(review?tabs(brandTab?"brand":"product",[["product","商品审核"],["brand","商标审核"]]):"")+
    filterable(filters.keyword,filters.status,brandTab?["待审核","已通过","已驳回"]:statuses,filterOptions)+body),
    {subtitle:review?"核验商家商品参数与品牌资质，监管前台上架。":"管理店铺现货、询价与供货规格，平台审核后可见。",actions:review?"":add("product","新建商品")});
}

function pricing(ctx,route,tab,filters) {
  const mode = ["tiers","levels"].includes(tab)?tab:"agreements";
  const id = ctx.actor.companyId;
  const state = ctx.state;
  const products = owned(ctx,"catalogProducts");
  const policy = state.catalogPricingSettings[id] ?? "public";
  let body, header;
  if (mode==="tiers") {
    header = add("pricing-bulk","按类目调价");
    body = table(["商品规格","起订量","现行阶梯含税价","操作"],products.filter(row=>textQuery(filters.keyword,[row.name,row.code,...row.skus.map(sku=>sku.code)]))
      .flatMap(row=>row.skus.map(sku=>[
        sub(row.name,sku.code+" · "+sku.spec),quantity(sku.moq),
        h((sku.tiers ?? row.tiers).map(tier=>tier.min+" 起 "+price(tier.cents+(sku.tiers ? 0 : sku.add))).join(" / ")),
        open("pricing-sku",row.id+"~"+sku.code,"修改阶梯价")
      ])));
  } else if (mode==="levels") {
    const rows = catalogRelationships(state,id);
    header = keyButton("pricing-visibility:new","调整看价权限",true);
    body = facts([["目录价格可见性",({public:"访客可见",buyer:"已登录采购商可见",partner:"已合作客户可见"})[policy]]])+
      table(["准入企业","客户等级","采购折扣","操作"],rows.filter(row=>textQuery(filters.keyword,[row.buyerId,buyerName(ctx,row.buyerId)])).map(row=>[
        h(buyerName(ctx,row.buyerId)),h(row.tier || "合作客户"),quantity((row.discountBps??10000)/100+"%"),'<a class="btn btn-sm" href="supplier.html?view=clients">客户等级配置</a>'
      ]));
  } else {
    header = add("pricing-agreement","新建一客一价");
    body = table(["协议编号","采购企业","有效区间","SKU 条目","状态","操作"],owned(ctx,"catalogAgreements").filter(row=>
      stageMatch(filters,agreementStatus(row))&&textQuery(filters.keyword,[row.id,buyerName(ctx,row.buyerId),...row.lines.map(line=>line.skuCode)])
    ).map(row=>[
      h(row.id),h(buyerName(ctx,row.buyerId)),h(row.start+" 至 "+row.end),quantity(row.lines.length),st(agreementStatus(row)),edit("pricing-agreement",row.id)
    ]));
  }
  return page(route,panel("",tabs(mode,[["agreements","一客一价协议"],["levels","客户等级与看价"],["tiers","快捷修改单价"]])+
    filterable(filters.keyword,filters.status,mode==="agreements"?["生效中","待生效","已失效","已停用"]:[])+body),{
      subtitle:"协议价优先于客户等级折扣及目录阶梯价，已下单的价格保持锁定。",actions:header
    });
}

function inventory(ctx,route,tab,filters) {
  const mode = ["documents","warehouses","stock-types"].includes(tab)?tab:"stock";
  const ownedWarehouses = owned(ctx,"catalogWarehouses");
  const warehouseOptions = select("仓库","warehouse",optional("全部仓库",selection(ownedWarehouses)),filters.warehouse);
  let body, header, options=[], extras="";
  if (mode==="warehouses") {
    header = add("warehouse","新增仓库");
    options = activeStates;
    body = table(["仓库","地址","负责人","仓位","状态","操作"],ownedWarehouses.filter(row=>stageMatch(filters,yesNo(row.active))&&textQuery(filters.keyword,[row.code,row.name,row.address,row.bin])).map(row=>[
      sub(row.name,row.code),h(row.address),h(row.contact),h((row.slots ?? [row.bin]).join(" / ")),st(yesNo(row.active)),edit("warehouse",row.id)
    ]));
  } else if (mode==="stock-types") {
    header = add("stock-type","自定义单据类型");
    options = activeStates;
    body = table(["单据类型","方向","状态","操作"],owned(ctx,"catalogStockTypes").filter(row=>stageMatch(filters,yesNo(row.active))&&textQuery(filters.keyword,[row.name])).map(row=>[
      h(row.name),h(["出库","调拨","入库"][row.direction+1]),st(yesNo(row.active)),edit("stock-type",row.id)
    ]));
  } else if (mode==="documents") {
    header = add("inventory-document","新建出入库单");
    options = ["待审核","已审核过账","已作废"];
    extras = warehouseOptions+select("单据类型","kind",optional("全部单据",[...new Set(owned(ctx,"catalogStockDocuments").map(row=>row.type))]),filters.kind);
    body = table(["单据","仓库","物料与数量","业务单号","状态","操作"],owned(ctx,"catalogStockDocuments").filter(row=>
      stageMatch(filters,row.status) && (!filters.kind || row.type===filters.kind) && (!filters.warehouse || row.warehouseId===filters.warehouse || row.destinationId===filters.warehouse) && textQuery(filters.keyword,[row.id,row.reference,...(row.lines ?? [row]).map(line=>line.skuCode)])
    ).map(row=>[
      sub(row.type,row.id),h(byName(ownedWarehouses,row.warehouseId)+(row.bin?" · "+row.bin:"")+(row.destinationId?" → "+byName(ownedWarehouses,row.destinationId)+" · "+(row.destinationBin ?? ""):"")),sub(row.lines?.length>1 ? row.lines.length+" 项物料" : row.skuCode,"数量 "+row.quantity),h(row.reference),st(row.status),open("inventory-document",row.id,"查看")
    ]));
  } else {
    header = button("download-stock","导出补货清单","");
    options = ["库存充足","低库存预警","缺货"];
    extras = warehouseOptions;
    const specifications = owned(ctx,"catalogProducts").flatMap(product=>product.skus);
    const inventoryRows = owned(ctx,"catalogWarehouseStock").filter(row=>!filters.warehouse || row.warehouseId===filters.warehouse).map(row=>{
      const available = row.physical-row.locked;
      const spec = specifications.find(sku=>sku.code===row.skuCode)?.spec ?? owned(ctx,"catalogMaterials").find(material=>material.code===row.skuCode)?.spec;
      const status = available<=0 ? "缺货":available <= row.threshold ? "低库存预警":"库存充足";
      return {...row,available,spec,status,warehouse:byName(ownedWarehouses,row.warehouseId)};
    }).filter(row=>stageMatch(filters,row.status)&&textQuery(filters.keyword,[row.skuCode,row.spec,row.warehouse]));
    body = table(["物料或规格","仓库仓位","物理库存","订单锁定","当前可售","安全库存","库存状态","操作"],inventoryRows.map(row=>[
      sub(row.skuCode,row.spec),sub(row.warehouse,row.bin),quantity(row.physical),quantity(row.locked),quantity(row.available),quantity(row.threshold),st(row.status),open("inventory-threshold",[row.warehouseId,row.skuCode,row.bin].join("~"),"设定警戒线")
    ]));
  }
  return page(route,panel("",tabs(mode,[["stock","实时库存与预警"],["documents","出入库单据"],["warehouses","仓库仓位"],["stock-types","单据类型"]])+
    filterable(filters.keyword,filters.status,options,extras)+body),{
    subtitle:"物理库存扣除订单锁定量后，得到商城可售库存。",actions:header
  });
}

function logistics(ctx,route,tab,filters) {
  const mode = ["addresses","media"].includes(tab)?tab:"freight";
  const name = mode==="addresses"?"address":mode==="media"?"media":"freight";
  const rows = owned(ctx,mode==="addresses"?"catalogAddresses":mode==="media"?"catalogMedia":"catalogFreight").filter(row=>
    stageMatch(filters,yesNo(row.active))&&textQuery(filters.keyword,[row.name,row.address,row.contact,row.folder,row.mode,catalogRegions[row.region]])
  );
  let body;
  if (mode==="addresses") body = table(["地址名称","用途","省市区与收发地址","联系人","状态","操作"],rows.map(row=>[
    h(row.name),h(row.kind),h(row.address),sub(row.contact,row.phone),st(yesNo(row.active)),edit("address",row.id)
  ]));
  if (mode==="media") body = table(["素材名称","缩略图","文件夹","状态","操作"],rows.map(row=>[
    h(row.name),'<img src="'+h(row.image)+'" width="64" height="48" alt="'+h(row.name)+'">',h(row.folder),st(yesNo(row.active)),edit("media",row.id)
  ]));
  if (mode==="freight") body = table(["模板","计费区域","计费方式","起步及续费","包邮门槛","状态","操作"],rows.map(row=>[
    sub(row.name,row.isDefault?"默认模板":""),h(catalogRegions[row.region]),h(row.mode),moneyValue(row.baseCents)+"/ "+moneyValue(row.extraCents),
    row.freeAbove===null?"未设置":moneyValue(row.freeAbove),st(yesNo(row.active)),edit("freight",row.id)
  ]));
  return page(route,panel("",tabs(mode,[["freight","运费模板"],["addresses","收发货地址"],["media","图片素材库"]])+
    filterable(filters.keyword,filters.status,activeStates)+body),{
    subtitle:"维护不同区域的货运计费、默认收发地址与商品素材。",actions:add(name,{freight:"新增运费模板",address:"新增地址",media:"添加素材"}[name])
  });
}

function platformCategories(ctx,route,tab,filters) {
  const mode = ["attributes","options","bindings"].includes(tab)?tab:"tree";
  const categories = catalogCategories(ctx.state);
  const attributes = ctx.state.catalogAttributes;
  const sorted = (parentId="")=>categories.filter(row=>row.parentId===parentId).sort((a,b)=>a.sort-b.sort).flatMap(row=>[row,...sorted(row.id)]);
  let body, header;
  if (mode==="attributes" || mode==="options") {
    header = add("attribute","新增标准属性");
    const rows = attributes.filter(row=>stageMatch(filters,yesNo(row.active))&&textQuery(filters.keyword,[row.name,row.code,...row.options]));
    body = mode==="options" ? table(["标准属性","录入方式","标准属性值","操作"],rows.map(row=>[
      sub(row.name,row.code),h(row.inputKind),h(row.options.join(" / ")||"允许录入数值"),edit("attribute",row.id)
    ])):table(["标准属性","属性类型","录入方式","属性值","状态","操作"],rows.map(row=>[
      sub(row.name,row.code),h(row.attributeKind),h(row.inputKind),quantity(row.options.length),st(yesNo(row.active)),edit("attribute",row.id)
    ]));
  } else {
    const rows = sorted().filter(row=>stageMatch(filters,yesNo(row.active))&&textQuery(filters.keyword,[row.name,row.code]));
    if (mode==="bindings") {
      header = add("binding","挂载类目属性");
      body = table(["标准类目","挂载属性","发布必填","选型筛选","操作"],rows.flatMap(row=>row.bindings.map(binding=>[
        h(row.name),h(byName(attributes,binding.attributeId)),h(yesNo(binding.required,"必填","选填")),h(yesNo(binding.filter,"启用","关闭")),
        open("binding",row.id+"~"+binding.attributeId,"编辑绑定")
      ])));
    } else {
      header = add("category","新增标准类目");
      body = table(["标准类目","级别","上级类目","前台排序","关联商品","状态","操作"],rows.map(row=>[
        sub(row.name,row.code),h("第 "+row.level+" 级"),h(byName(categories,row.parentId)||"一级类目"),quantity(row.sort),
        quantity(ctx.state.catalogProducts.filter(product=>product.categoryId===row.id).length),st(yesNo(row.active)),edit("category",row.id)
      ]));
    }
  }
  return page(route,panel("",tabs(mode,[["tree","标准品类树"],["attributes","属性列表"],["options","属性值维护"],["bindings","类目属性绑定"]])+
    filterable(filters.keyword,filters.status,activeStates)+body),{
    subtitle:"标准数据同步到商家发品表单与采购商城参数筛选。",actions:header
  });
}

export function renderCatalogList(ctx,route,tab,filters) {
  switch (ctx.view) {
    case "upstream": return upstream(ctx,route,tab,filters);
    case "materials": return materials(ctx,route,tab,filters);
    case "merchandise": return merchandise(ctx,route,tab,filters);
    case "merchandise-review": return merchandise(ctx,route,tab,filters,true);
    case "pricing": return pricing(ctx,route,tab,filters);
    case "inventory": return inventory(ctx,route,tab,filters);
    case "logistics-settings": return logistics(ctx,route,tab,filters);
    case "categories": return platformCategories(ctx,route,tab,filters);
    default: return "";
  }
}
