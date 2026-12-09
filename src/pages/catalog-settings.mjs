import {
  catalogAssets,catalogRegions,catalogCategories,storefrontShop,addressOptions
} from "../domain/catalog.mjs";
import {operationsUnits,portalOperations} from "../domain/operations-state.mjs";
import {transactionTypes} from "../domain/catalog-inventory.mjs";
import {categoryOptions} from "./catalog-commerce.mjs";
import {
  h,yuan,price,yesNo,keyButton,button,panel,columns,bar,facts,fieldset,field,bigField,check,select,optional,table,
  page,form,submit,selection,owned,byId,byName
} from "./catalog-ui.mjs";

const nr = 'min="0" step="1"';
const required = "required";
const cash = 'min="0" step="0.01"';
const telephone = 'maxlength="20" required';
const inputFile = '<label class="field"><span>上传图片（PNG、JPG、WebP，350 KB 内）</span><input type="file" name="mediaFile" accept="image/png,image/jpeg,image/webp"></label>';
const assets = ctx=>[...catalogAssets,...owned(ctx,"catalogMedia").filter(row=>row.active).map(row=>[row.image,row.name])];
const thumbnail = (path,label="")=>path?'<img src="'+h(path)+'" alt="'+h(label)+'" width="140" height="100" loading="lazy">':"";
const editLink = (entity,id,label="编辑资料")=>keyButton(entity+"-edit:"+id,label,true);

function kind(entity,suffix) {
  return "catalog."+entity+"."+suffix;
}

function viewPolicy(ctx,roleList) {
  return roleList.includes(ctx.actor.role);
}

function addressFields(r) {
  return fieldset(field("地址名称","name",r.name,"text",required)+
    select("用途","kind",["发货地址","退货地址","发退共用"],r.kind)+
    field("收发货联系人","contact",r.contact,"text",required)+field("联系人电话","phone",r.phone,"tel",telephone)+
    bigField("省市区与详细地址","address",r.address,required));
}

function upstream(ctx,route,entity,id) {
  const existing = id!=="new" && entity!=="invite";
  const editing = !existing || entity==="upstream-edit";
  const row = existing ? byId(owned(ctx,"catalogUpstream"),id) : {};
  const directory = entity==="invite" ? byId(ctx.directory.suppliers,id) : null;
  if (!row || (entity==="invite" && !directory)) return null;
  if (!editing) {
    const status = row.status;
    let controls = status==="已驳回" || status==="待入库审查" ? editLink("upstream",row.id) : "";
    if (viewPolicy(ctx,["admin","manager"]) && status==="待入库审查") controls += button(kind("upstream","reject"),"驳回申请",row.id,"驳回原因")+
      button(kind("upstream","approve"),"确认入库合作",row.id,"","批准后可在商品和物料中关联此上游货源。");
    if (viewPolicy(ctx,["admin","manager"]) && ["已入库合作","已暂停合作"].includes(status)) controls += button(kind("upstream","toggle"),status==="已入库合作"?"暂停合作":"恢复合作",row.id,"","确认修改入库合作状态。");
    return page(route,columns(panel("企业与联系信息",facts([["厂家全称",row.name],["统一社会信用代码",row.creditCode],["联系人",row.contact],["联系电话",row.phone],["主供品类",row.mainCategory]])),
      panel("资质结算及审查",facts([["合作模式",row.mode],["供货结算",row.settlement],["企业工商资料",row.business],["生产/质检资质摘要",row.document],["驳回原因",row.reason]])))+
      bar(controls),{title:"供货商入库审查",back:"list:ledger",status});
  }
  const company = panel("厂家资质",fieldset(
    field("厂家全称","name",directory?.name ?? row.name,"text",required+(directory?" readonly":""))+
    field("统一社会信用代码","creditCode",row.creditCode,"text",'maxlength="18" minlength="18" required')+
    field("主供品类","mainCategory",row.mainCategory,"text",required)+field("联系人","contact",row.contact,"text",required)+
    field("联系人电话","phone",row.phone,"tel",telephone)+bigField("企业工商资料","business",row.business,required)
  ));
  const terms = panel("供应合作与生产资质",fieldset(
    select("合作供货模式","mode",["源头直采进货","寄存铺货","一件代发"],row.mode)+
    select("约定结算模式","settlement",["预付进货","月结对账","按单结算"],row.settlement)+
    bigField("生产许可证与质检资料摘要","document",row.document,required)
  )+(directory?'<input type="hidden" name="platformId" value="'+h(directory.id)+'">':""));
  return page(route,form(kind("upstream","save"),columns(company,terms),row.id,submit("提交入库审查")),{
    title:directory?"邀请上游供货商":row.id?"修改上游供货商资料":"代注册上游供货商",back:directory?"list:discovery":"list:ledger"
  });
}

function material(ctx,route,entity,id) {
  const row = id==="new" ? {} : byId(owned(ctx,"catalogMaterials"),id);
  if (!row) return null;
  if (row.id && entity==="material") {
    const status = row.status;
    const initial = ["待一级审核","变更待一审"].includes(status);
    const final = ["待二级审核","变更待二审"].includes(status);
    let controls = !initial && !final ? editLink("material",row.id,status==="已生效"?"发起物料变更":"编辑物料") : "";
    if (!initial && !final) controls += button("catalog.material.delete","删除物料",row.id,"","确认删除该物料记录。");
    if ((initial && ctx.actor.id!==row.submittedBy && viewPolicy(ctx,["admin","manager"])) ||
       (final && ctx.actor.id!==row.firstReviewer && viewPolicy(ctx,["admin"]))) {
      controls += button("catalog.material.review.reject","驳回",row.id,"驳回原因")+button("catalog.material.review."+(initial?"first":"final"),
        initial ? (row.approvalLevels===1 ? "一级审核生效" : "一级审核通过") : "二级审核生效",row.id,"","确认完成当前级别审核。");
    }
    return page(route,columns(panel("物料标准信息",facts([["物料编码",row.code],["物料名称",row.name],["标准类别",byName(catalogCategories(ctx.state),row.categoryId)],["规格型号",row.spec],["计量单位",row.unit],["材质",row.composition],["执行标准",row.standard]])),
      panel("货源与审核",facts([["货源类型",row.source],["关联上游",byName(owned(ctx,"catalogUpstream"),row.sourceId)],["审核状态",status],
        ["适用审批规则",["免审直通","一级审批","二级审批"][row.approvalLevels ?? 2]],["审批计价金额",row.estimatedCents ? price(row.estimatedCents) : ""],
        ["驳回原因",row.reason],["当前生效规格",row.approved?.spec],["当前生效标准",row.approved?.standard]])))+bar(controls),
      {title:"物料档案与审核",back:"list:material",status});
  }
  const choices = [...new Set([...operationsUnits(ctx.state),row.unit].filter(Boolean))];
  return page(route,form("catalog.material.save",columns(panel("物料编码与标准",fieldset(
    field("物料编码","code",row.code,"text",required+(row.approved?" readonly":""))+
    field("物料名称","name",row.name,"text",required)+select("标准分类","categoryId",optional("选择品类",categoryOptions(ctx)),row.categoryId,required)+
    select("标准计量单位","unit",optional("选择标准单位",choices),row.unit,required)+field("规格型号","spec",row.spec,"text",required)+
    field("执行标准","standard",row.standard,"text",required)
  )),panel("材质与货源",fieldset(
    field("材质","composition",row.composition,"text",required)+select("默认货源类型","source",["自产","外采","上游厂家"],row.source ?? "自产")+
    field("审批计价金额（元，选填）","estimatedValue",row.estimatedCents ? yuan(row.estimatedCents) : "","number",cash)+
    select("批准合作的上游厂家","sourceId",optional("无需关联",selection(owned(ctx,"catalogUpstream").filter(row=>row.status==="已入库合作"))),row.sourceId)
  ))),row.id,submit("保存草稿","draft",false)+submit("提交物料","submit")),{title:row.id?"修订企业物料":"新建企业物料",back:"list:material"});
}

function brand(ctx,route,entity,id) {
  const platform = entity==="review-brand";
  const row = id==="new" ? {} : byId(platform ? ctx.state.catalogBrands : owned(ctx,"catalogBrands"),id);
  if (!row) return null;
  if (!row.id || entity==="brand-edit") {
    return page(route,form("catalog.brand.save",columns(panel("品牌与商标",fieldset(
      field("品牌中文名","name",row.name,"text",required)+field("品牌英文名","englishName",row.englishName)+
      select("品牌标识","logo",assets(ctx),row.logo ?? "assets/taowo_logo.png")
    )),panel("权属资质",bigField("商标注册号或授权说明","document",row.document,required))),row.id,submit("提交平台审核")),
    {title:row.id?"修订品牌授权":"新增品牌商标申请",back:"list:brand"});
  }
  let controls = "";
  if (platform && row.status==="待审核") controls = button("catalog.review.brand.reject","驳回品牌",row.id,"驳回原因")+
    button("catalog.review.brand.approve","审核通过",row.id,"","批准后，提报供应商可关联该品牌发布商品。");
  if (!platform && row.status==="已驳回") controls = editLink("brand",row.id,"修订并重新提报");
  return page(route,columns(panel("品牌档案",thumbnail(row.logo,row.name)+facts([["品牌名称",row.name],["品牌英文名",row.englishName],["提报供应商",byName(ctx.directory.suppliers,row.supplierId)]])),
    panel("授权与审核",facts([["权属核验材料",row.document],["驳回原因",row.reason],["审核人",row.reviewer]])))+bar(controls),
    {title:platform?"品牌资质审核":"品牌资质详情",back:"list:brand",status:row.status});
}

function categories(ctx,route,entity,id) {
  const state = ctx.state;
  const categories = catalogCategories(state);
  if (entity==="category") {
    const category = id==="new" ? {} : byId(categories,id);
    if (!category) return null;
    const parent = categories.filter(row=>row.active && row.level<4 && row.id!==id);
    const controls = category.id ? button("catalog.category.toggle",category.active?"停用类目":"启用类目",id,"","确认变更该类目启停状态。")+
      button("catalog.category.delete","删除空类目",id,"","删除后商城不再展示该类目。") : "";
    return page(route,form("catalog.category.save",columns(panel("品类档案",fieldset(
      field("标准品类名称","name",category.name,"text",required)+field("类目编码","code",category.code,"text",required)+
      select("上级标准类目","parentId",optional("一级品类",selection(parent)),category.parentId)+
      field("前台展示顺序","sort",category.sort ?? 1,"number",nr)
    )),panel("关联业务",facts([["所在层级",category.level?"第 "+category.level+" 级":""],["已挂载属性",String(category.bindings?.length ?? 0)],
      ["关联商品",String(state.catalogProducts.filter(row=>row.categoryId===id).length)]]))),category.id),{
      title:category.id?"编辑标准品类":"新增标准品类",back:"list:tree",actions:controls,status:category.id?yesNo(category.active):""
    });
  }
  if (entity==="attribute") {
    const row = id==="new" ? {} : byId(state.catalogAttributes,id);
    if (!row) return null;
    return page(route,form("catalog.attribute.save",columns(panel("标准技术属性",fieldset(
      field("属性名称","name",row.name,"text",required)+field("属性编码","code",row.code,"text",required)+
      select("属性类型","attributeKind",["技术参数属性","销售规格属性"],row.attributeKind)+select("录入方式","inputKind",["单选","多选","数值"],row.inputKind)
    )),panel("标准属性值库",bigField("标准值（用逗号或换行分隔）","options",row.options?.join("\n"))+
      '<p class="rfq-note">数值属性由供应商直接输入。选择型属性至少保留一个可选标准值。</p>')),row.id),{
      title:row.id?"编辑标准属性":"新增标准属性",back:"list:attributes",actions:row.id?button("catalog.attribute.toggle",row.active?"停用属性":"启用属性",id,"","确认变更属性状态。"):""
    });
  }
  const [categoryId,attributeId] = id==="new" ? ["",""] : id.split("~");
  const bind = byId(categories,categoryId)?.bindings.find(row=>row.attributeId===attributeId);
  return page(route,form("catalog.category.bind",columns(panel("品类与属性",fieldset(
    select("标准类目","categoryId",optional("选择品类",categoryOptions(ctx)),categoryId,required)+
    select("标准属性","attributeId",optional("选择启用的属性",selection(state.catalogAttributes.filter(row=>row.active))),attributeId,required)
  )),panel("前后台同步",fieldset(check("商家发品时必填","required",bind?.required)+check("前台显示筛选项","filter",bind?.filter)))),
    "",(bind?submit("解除绑定","unbind",false):"")+submit("保存绑定")),{title:"品类属性绑定",back:"list:bindings"});
}

function inbound(ctx,route,entity,id) {
  const r = entity==="inventory-document" ? (id==="new" ? {} : byId(owned(ctx,"catalogStockDocuments"),id)) : null;
  if (entity==="inventory-document" && !r) return null;
  const warehouses = owned(ctx,"catalogWarehouses");
  if (entity==="warehouse") {
    const row = id==="new" ? {} : byId(warehouses,id);
    if (!row) return null;
    const summary = owned(ctx,"catalogWarehouseStock").filter(bin=>bin.warehouseId===id);
    return page(route,form("catalog.warehouse.save",columns(panel("仓库地址与负责人",fieldset(
      field("仓库编码","code",row.code,"text",required)+field("仓库名称","name",row.name,"text",required)+
      field("负责人","contact",row.contact,"text",required)+bigField("省市与详细地址","address",row.address,required)
    )),panel("仓位与占用概览",field("库区仓位号（逗号分隔）","bin",row.slots?.join(", ") ?? row.bin,"text",required)+facts([
      ["物料规格数",String(summary.length)],["物理总库存",String(summary.reduce((sum,bin)=>sum+bin.physical,0))],["锁定数量",String(summary.reduce((sum,bin)=>sum+bin.locked,0))]
    ]))),row.id),{title:row.id?"修改仓库仓位":"新增仓库仓位",back:"list:warehouses",
      status:row.id?yesNo(row.active):"",actions:row.id?button("catalog.warehouse.toggle",row.active?"停用仓库":"启用仓库",row.id,"","确认变更仓库启停状态。"):""});
  }
  if (entity==="stock-type") {
    const row = id==="new" ? {} : byId(owned(ctx,"catalogStockTypes"),id);
    if (!row) return null;
    return page(route,form("catalog.stock-type.save",panel("单据类型名称与方向",fieldset(
      field("类型名称","name",row.name,"text",required)+select("操作方向","direction",[[1,"入库"],[-1,"出库"],[0,"仓间调拨"]],row.direction ?? 1)
    )),row.id),{title:row.id?"修改单据类型":"新增单据类型",back:"list:stock-types",actions:row.id?button("catalog.stock-type.toggle",row.active?"停用类型":"启用类型",row.id,"","确认变更业务单据类型的状态。"):""});
  }
  if (entity==="inventory-threshold") {
    const [warehouseId,skuCode,slot] = id.split("~");
    const row = owned(ctx,"catalogWarehouseStock").find(bin=>bin.warehouseId===warehouseId && bin.skuCode===skuCode && (!slot || slot===bin.bin));
    if (!row) return null;
    return page(route,form("catalog.inventory.threshold",columns(panel("仓位与库存",facts([
      ["仓库",byName(warehouses,warehouseId)],["仓位",row.bin],["规格",skuCode],["当前可售",String(row.physical-row.locked)]
    ])),panel("安全库存阈值",field("安全库存","threshold",row.threshold,"number",nr+" required")+
      '<input type="hidden" name="warehouseId" value="'+h(warehouseId)+'"><input type="hidden" name="skuCode" value="'+h(skuCode)+'"><input type="hidden" name="bin" value="'+h(row.bin)+'">'))),
    {title:"仓位库存预警阈值",back:"list:stock"});
  }
  if (r.id && r.status!=="待审核") {
    return page(route,columns(panel("出入库单档案",facts([["单据编码",r.id],["单据类型",r.type],["业务单号",r.reference],["过账时间",r.postedAt]])),
      panel("执行仓位",facts([["源或目标仓库",byName(warehouses,r.warehouseId)],["出入库仓位",r.bin],["调拨目标",byName(warehouses,r.destinationId)],["调拨目标仓位",r.destinationBin]])))+
      panel("物料与出入库数量",table(["库存 SKU","物料编码","操作数量"],
        (r.lines ?? [r]).map(line=>[h(line.skuCode),h(line.materialCode ?? line.skuCode),h(line.quantity)]))),
      {title:"出入库单据详情",back:"list:documents",status:r.status});
  }
  const skuOptions = [...new Map(owned(ctx,"catalogProducts").flatMap(product=>product.skus.map(sku=>[sku.code,sku.code+" · "+sku.spec]))
    .concat(owned(ctx,"catalogMaterials").filter(row=>row.approved).map(row=>[row.code,row.code+" · "+row.approved.spec]))).entries()];
  const active = selection(warehouses.filter(row=>row.active));
  const locationsIn = warehouseId => {
    const warehouse = byId(warehouses,warehouseId);
    return warehouse?.slots ?? (warehouse?.bin ? [warehouse.bin] : []);
  };
  const tools = r.id?button("catalog.inventory.void","作废",r.id,"","确认作废待审核单。")+button("catalog.inventory.post","审核过账",r.id,"","审核后即时更新物理与可售库存。"):"";
  const rowEditor = line=>'<fieldset class="rfq-material" data-stock-line><legend>出入库明细</legend>'+fieldset(
    select("物料或规格","line-sku",optional("选择生效物料或 SKU",skuOptions),line.skuCode,required)+
    field("出入库数量","line-quantity",line.quantity,"number",'min="1" step="1" required')
  )+'<div class="rfq-actions">'+button("remove-stock-line","删除该行","")+'</div></fieldset>';
  const stockLines = r.lines ?? (r.skuCode ? [r] : [{}]);
  const lineBlock = panel("物料与出入库明细",'<div data-stock-lines>'+stockLines.map(rowEditor).join("")+
    '</div><template data-stock-template>'+rowEditor({})+'</template><div class="rfq-lines-actions">'+button("add-stock-line","增加物料明细","")+'</div>');
  return page(route,form("catalog.inventory.save",columns(panel("业务与出入库单据",fieldset(
    select("单据类型","kind",[...transactionTypes,...selection(owned(ctx,"catalogStockTypes").filter(row=>row.active))],r.kind,'data-stock-kind')+
    field("关联业务单号","reference",r.reference,"text",required)
  )),panel("执行仓库",fieldset(
    select("出入库仓库","warehouseId",active,r.warehouseId,required+' data-bin-picker="bin"')+
    select("出入库仓位","bin",locationsIn(r.warehouseId ?? active[0]?.[0]),r.bin,required)+
    select("调拨目标仓库","destinationId",optional("仅调拨单选择",active),r.destinationId,'data-bin-picker="destinationBin"')+
    select("调拨目标仓位","destinationBin",optional("随目标仓库更新",locationsIn(r.destinationId)),r.destinationBin)
  )))+lineBlock,r.id,submit(r.id?"保存单据":"提交待审核")),{
    title:r.id?"编辑与审核出入库单":"新建出入库单",back:"list:documents",status:r.status,actions:tools
  });
}

function store(ctx,route,entity,id) {
  if (entity==="shop-category") {
    const shopCats = owned(ctx,"catalogShopCategories");
    const row = id==="new" ? {} : byId(shopCats,id);
    if (!row) return null;
    return page(route,form("catalog.shop.category.save",columns(panel("店铺展示分类",fieldset(
      field("分类名称","name",row.name,"text",required)+field("排序","sort",row.sort ?? 1,"number",nr)+
      select("上级店内分类","parentId",optional("一级展示分类",selection(shopCats.filter(item=>!item.parentId && item.id!==id))),row.parentId)
    )),panel("平台采购类目映射",select("标准类目","categoryId",optional("不关联",categoryOptions(ctx)),row.categoryId))),row.id),
      {title:row.id?"编辑店内分类":"新增店内分类",back:"list:shop-categories",actions:row.id?button("catalog.shop.category.delete","删除分类",id,"","确认删除未被引用的店铺分类。"):""});
  }
  const row = ctx.state.catalogShops[ctx.actor.companyId] ?? {name:ctx.actor.companyName,hotline:"400-616-2108"};
  const published = storefrontShop(ctx.state,ctx.actor.companyId);
  const themes = portalOperations(ctx.state).decor.templates.filter(theme=>theme.active).map(theme=>[theme.name,theme.name]);
  const listing = owned(ctx,"catalogProducts").filter(item=>item.status==="selling");
  const selected = new Set(row.featured ?? []);
  const picked = [...listing.filter(product=>selected.has(product.code)).sort((a,b)=>row.featured.indexOf(a.code)-row.featured.indexOf(b.code)),...listing.filter(product=>!selected.has(product.code))];
  const order = '<div data-featured>'+picked.map(product=>{
    const mark = '<label class="rfq-check"><input type="checkbox" name="featuredPick" value="'+h(product.code)+'" '+(selected.has(product.code)?"checked":"")+'><span>'+h(product.name)+'</span></label>';
    return '<div data-feature class="rfq-material">'+mark+'<div class="rfq-actions">'+button("feature-up","上移","")+button("feature-down","下移","")+'</div></div>';
  }).join("")+'</div>';
  const display = panel("平台旗舰店与模板",fieldset(
    field("店铺名称","name",row.name,"text",required)+field("客服热线","hotline",row.hotline,"tel",telephone)+
    select("店铺标识","logo",assets(ctx),row.logo ?? "assets/taowo_logo.png")+
    select("横幅图片","bannerImage",optional("使用模板默认图",assets(ctx)),row.bannerImage)+
    select("风格模板","style",themes,row.style ?? themes[0]?.[0],required)+field("横幅标语","banner",row.banner)
  ));
  const portal = panel("专属自营门户与 SEO",fieldset(
    field("自营门户抬头","portalTitle",row.portalTitle)+field("SEO 标题","title",row.title)+field("SEO 关键词","keywords",row.keywords)+
    bigField("SEO 描述","description",row.description)+bigField("关于我们","about",row.about)+bigField("资质荣誉","certifications",row.certifications)
  ));
  return page(route,form("catalog.shop.save",columns(display,portal)+panel("主推爆品陈列",order),row.id,submit("保存草稿","draft",false)+submit("保存并发布至前台","publish")),
    {title:"旗舰店与独立门户装修",status:row.status,actions:'<a class="btn" target="_blank" rel="noopener" href="public.html?view=shop&id='+h(ctx.actor.companyId)+'">预览前台店铺</a>',
    subtitle:published?"当前商城展示最近一次发布的装修版本。":"完成配置后可在采购商城查看更新。"});
}

function logistics(ctx,route,entity,id) {
  const existing = id!=="new";
  const name = ({freight:"catalogFreight",address:"catalogAddresses",media:"catalogMedia"})[entity];
  const row = existing ? byId(owned(ctx,name),id) : {};
  if (!row) return null;
  const tab = entity==="freight"?"freight":entity==="address"?"addresses":"media";
  const title = ({freight:"运费模板",address:"收发货地址",media:"图片素材"})[entity];
  const toggler = existing ? button("catalog.logistics."+entity+".toggle",row.active?"停用":"启用",id,"","确认变更"+title+"启停状态。") : "";
  const state = ctx.state;
  const supplierId = ctx.actor.companyId;
  let body = "";
  if (entity==="address") body = columns(panel("地址档案",addressFields(row)),panel("引用说明",
    '<p class="rfq-note">启用后的地址可设置为默认发货或退货仓地址。</p>'));
  if (entity==="media") body = columns(panel("选图与上传",fieldset(
    field("素材名称","name",row.name,"text",required)+field("文件夹归类","folder",row.folder ?? "商品图片","text",required)+
    select("已有素材","image",assets(ctx),row.image ?? assets(ctx)[0]?.[0])+inputFile
  )),panel("当前图片",thumbnail(row.image,row.name)||'<p class="rfq-note">保存或选择图片后可在商品与店铺装修中引用。</p>'));
  if (entity==="freight") body = columns(panel("计费地区与运费",fieldset(
    field("模板名称","name",row.name,"text",required)+select("计费区域","region",Object.entries(catalogRegions),row.region ??"default")+
    select("计费方式","mode",["按重量","按件数","固定运费"],row.mode ?? "按件数")+
    field("首重、首件单位","baseUnits",row.baseUnits ?? 1,"number",'min="1" step="1"')+
    field("续重、续件单位","extraUnits",row.extraUnits ?? 1,"number",'min="1" step="1"')+
    field("起步运费（元）","base",yuan(row.baseCents ?? 0),"number",cash+" required")+
    field("续费（元）","extra",yuan(row.extraCents ?? 0),"number",cash)+
    field("满额包邮（元）","freeAbove",yuan(row.freeAbove),"number",cash)
  )),panel("收发货与默认模板",fieldset(
    select("默认发货仓地址","fromId",optional("无需指定",selection(addressOptions(state,supplierId,"发货地址"))),row.fromId)+
    select("默认退货仓地址","returnId",optional("无需指定",selection(addressOptions(state,supplierId,"退货地址"))),row.returnId)+
    check("设为默认模板","isDefault",row.isDefault))+
    '<p class="rfq-note" data-freight-status aria-live="polite">起步运费 '+h(price(row.baseCents??0))+'</p>'));
  return page(route,form("catalog.logistics."+entity+".save",body,row.id),{title:(existing?"编辑":"新增")+title,back:"list:"+tab,actions:toggler,status:existing?yesNo(row.active):""});
}

export function renderSettings(ctx,route,entity,id) {
  if (entity==="upstream" || entity==="upstream-edit" || entity==="invite") return upstream(ctx,route,entity,id);
  if (entity==="material" || entity==="material-edit") return material(ctx,route,entity,id);
  if (["brand","brand-edit","review-brand"].includes(entity)) return brand(ctx,route,entity,id);
  if (["category","attribute","binding"].includes(entity)) return categories(ctx,route,entity,id);
  if (["warehouse","stock-type","inventory-document","inventory-threshold"].includes(entity)) return inbound(ctx,route,entity,id);
  if (entity==="shop" || entity==="shop-category") return store(ctx,route,entity,id);
  if (["freight","address","media"].includes(entity)) return logistics(ctx,route,entity,id);
  return null;
}
