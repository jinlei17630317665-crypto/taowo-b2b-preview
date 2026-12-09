import {approvalRoleOptions,availableCoupons,buyerAddresses,companyRoles,operationsDirectory,portalOperations,supplierActionGroups} from "../domain/operations.mjs";
import {action,bar,buttons,check,dateInput,editable,empty,facts,form,go,grid,h,input,link,money,number,page,panel,roles,select,status,submit,table,textarea,trail,unavailable,when} from "./operations-ui.mjs";
import {supplierOrderVisible} from "../domain/trade-common.mjs";

const buyerEditors=["owner","procurement","receiver"];
const sellerEditors=["admin","manager","sales"];
const saleRows=ctx=>ctx.state.orders.filter(row=>ctx.end==="buyer"?row.buyerId===ctx.actor.companyId:
  row.supplierId===ctx.actor.companyId&&supplierOrderVisible(row));
const byTenant=(ctx,rows)=>rows.filter(row=>ctx.end==="buyer"?row.buyerId===ctx.actor.companyId:row.supplierId===ctx.actor.companyId);
const enquiryMatches=(ctx,row)=>ctx.end==="buyer"?row.companyId===ctx.actor.companyId:
  row.mode==="public"||row.supplierIds?.includes(ctx.actor.companyId)||row.assignments?.some(item=>item.companyId===ctx.actor.companyId);
const flowLabels={sales:"销售订单",order:"采购订单",afterSales:"售后审批",material:"物料审核",marketing:"营销审批",customer:"客户准入"};
const flowReviewers={sales:["销售主管","企业管理员"],order:["采购一级审批","采购二级审批"],
  afterSales:["售后主管","企业管理员"],material:["主管或管理员","企业管理员"],marketing:["营销主管","企业管理员"],customer:["销售主管","企业管理员"]};
const conditions=["待一级审核","待确认电子合同","待支付","待确认支付结果","待发货","待自提核销","待确认收货"];

function memberKpis(metrics){
  return '<section class="kpi-board member-kpis" aria-label="核心经营指标">'+metrics.map(([label,value,note])=>
    '<div class="kpi-cell"><div class="kpi-label">'+h(label)+'</div><strong class="kpi-val num">'+h(value)+
    '</strong><div class="member-kpi-note">'+h(note)+'</div></div>').join("")+'</section>';
}

export function renderMemberHome(ctx,ops){
  const buyer=ctx.end==="buyer",who=ctx.actor;
  const orders=saleRows(ctx),quotes=ctx.state.quotes??[],inquiries=ctx.state.inquiries??[];
  const ownInquiries=inquiries.filter(row=>enquiryMatches(ctx,row));
  const quoteCount=ownInquiries.filter(item=>item.status==="报价中"&&item.deadlineAt>Date.now()&&
    quotes.some(row=>row.rfqId===item.id&&row.status==="已提交"&&row.validUntil>Date.now())).length;
  const pendingAwards=ownInquiries.filter(item=>["待一级审核","待二级审核"].includes(item.award?.status)).length;
  const trade=ctx.state.trade??{};
  const related=byTenant(ctx,ops.relationships);
  const credit=byTenant(ctx,trade.credits??[]).filter(row=>row.status==="已生效"&&!row.frozen&&row.validUntil>Date.now())
    .reduce((sum,row)=>sum+Math.max(0,row.limit-row.used),0);
  const count=(...states)=>orders.filter(row=>states.includes(row.status)).length;
  const rowItems=buyer?[
    ["inquiries","待比价询价",quoteCount,["报价中"]],["orders","待内部审批",count(conditions[0],"待二级审核"),[conditions[0],"待二级审核"]],
    ["orders","待确认合同",count(conditions[1]),[conditions[1]]],["orders","待支付",count(...conditions.slice(2,4)),conditions.slice(2,4)],
    ["orders","待确认收货",count(conditions[6]),[conditions[6]]],["buyer-bills","待还应付账单",byTenant(ctx,trade.bills??[]).filter(row=>row.status!=="已结清").length]
  ]:[
    ["inquiries","待报价",ownInquiries.filter(row=>["待报价","报价中"].includes(row.status)).length],
    ["supplier-sales","销售待审",count("待商家初审","待商家复核"),["待商家初审","待商家复核"]],["fulfillment","待发货与自提",count(...conditions.slice(4,6)),conditions.slice(4,6)],
    ["supplier-aftersales","待处理售后",byTenant(ctx,trade.aftersales??[]).filter(row=>!["售后完成","已完成","已驳回","已撤回"].includes(row.status)).length],
    ["supplier-credit","待审授信",byTenant(ctx,trade.credits??[]).filter(row=>row.status.startsWith("待")).length],
    ["inventory","库存预警",(ctx.state.catalogProducts??[]).filter(row=>row.supplierId===who.companyId&&(row.stock??99)<16).length],
    ["marketing","待审活动",(ctx.state.promotions??[]).filter(row=>row.supplierId===who.companyId&&row.status.startsWith("待")).length],
    ["supplier-settlement","待结算",byTenant(ctx,trade.clearing??[]).filter(row=>!["已划转","已入账"].includes(row.status)).length]
  ];
  const shortcuts=ops.shortcuts[who.id]??[];
  const quick=buyer?[["inquiries","采购询价"],["addresses","收发货地址"],["benefits","企业权益"],["messages","站内消息"],["buyer-credit","授信中心"],["orders","采购订单"]]:
    [["merchandise","商品管理"],["inventory","库存管理"],["marketing","商家营销"],["organization","流程与组织"],["clients","客商管理"],["point-orders","积分履约"]];
  const data=portalOperations(ctx.state,ctx.actor);
  const tier=ops.companies.find(row=>row.id===who.companyId)?.tier??"标准企业";
  const done=orders.filter(row=>row.status==="已完成");
  const sales=done.reduce((sum,row)=>sum+Math.max(0,(row.paidCents??row.totalCents??0)-(row.refundedCents??0)),0);
  const metrics=buyer?[
    ["可用采购授信",money(credit),"有效合作供应商授信余额"],
    ["采购待审核",number(count(conditions[0],"待二级审核")+pendingAwards),"采购订单与定标"],
    ["待支付订单",number(count(...conditions.slice(2,4))),"含对公凭证核验中"],
    ["可用企业积分",number(ctx.state.points?.[who.companyId]),tier]
  ]:[
    ["已完成销售额",money(sales),number(done.length)+" 笔已完成订单"],
    ["合作采购商",number(related.filter(row=>row.status==="已建立合作").length),"已建立供采合作"],
    ["已生效授信余额",money(credit),"未占用的可用额度"],
    ["待发货与自提",number(count(...conditions.slice(4,6))),"待仓储或门店处理"]
  ];
  return page(buyer?"采购工作台":"供应商经营工作台",memberKpis(metrics)
    +panel("待办与督办",grid(rowItems.map(([key,label,value,status])=>'<div class="ops-summary"><strong class="num">'+number(value)+'</strong>'+
      go(key,label,"",false,status)+'</div>').join("")))
    +grid(panel("常用功能",buttons(quick.filter(([key])=>!shortcuts.length||shortcuts.includes(key)).map(([key,label])=>go(key,label)).join(""))+
      '<details><summary>设置常用入口</summary>'+form("shortcuts.save",grid(quick.map(([key,label])=>check(label,key,shortcuts.includes(key))).join(""))+bar(submit("保存常用入口")))+'</details>')+
      panel("最新公告",data.news.filter(row=>row.kind==="announcement").map(row=>'<article class="ops-news-row"><div><h3>'+
        link("public.html?view=news&id="+encodeURIComponent(row.id),row.title)+'</h3><p>'+h(row.summary)+'</p><p>'+h(when(row.issuedAt))+'</p></div></article>').join("")||
        empty("暂无平台公告","新公告发布后会显示在本企业工作台。")))+
    (buyer?renderRecentlyViewed(ctx):""),{section:"企业工作台",subtitle:who.companyName+" · "+(roles[who.role]??who.role)});
}

function renderRecentlyViewed(ctx){
  const codes=browserList("taowo-b2b-view-history:"+ctx.actor.companyId);
  const suppliers=operationsDirectory(ctx.state).statusByCompany;
  const products=new Map((ctx.state.catalogProducts??[]).filter(row=>row.status==="selling"&&
    (!suppliers[row.supplierId]||suppliers[row.supplierId]==="active")).map(row=>[row.code,row]));
  const recent=[...new Set(codes)].map(code=>products.get(code)).filter(Boolean).slice(0,6);
  const summary=recent.length?table(["商品","规格","供应商","操作"],recent.map(row=>[
    h(row.name),h(row.spec),h(row.supplier),link("index.html?product="+encodeURIComponent(row.code),"再次查看")
  ])):empty("暂无最近浏览","在商城查看商品规格后，最近浏览会显示在此。");
  return panel("最近浏览",summary+buttons(link("index.html#catalogResults","前往商城选型")));
}

export function renderCompany(ctx,ops){
  const company=ops.companies.find(row=>row.id===ctx.actor.companyId);
  if(!company) return unavailable("buyer-home");
  const allowed=ctx.actor.role==="owner";
  const pending=company.pendingChange;
  const card=panel("工商主体档案",facts([["企业全称",company.name],["统一社会信用代码",company.code],["法定代表人",company.legalName],
    ["工商注册地址",company.address],["营业执照",company.license],["资料变更",pending?.status??"无在途申请"]])+
    (pending?facts([["待审名称",pending.name],["提交原因",pending.reason],["审批意见",pending.outcome]]):"")+
    (allowed&&pending?.status!=="待审"?go("company","申请变更工商资料","change"):""));
  if(ctx.id==="change"&&allowed) return page("申请变更工商资料",form("company.change",grid(card+panel("新档案",grid(
    input("企业名称","name",company.name)+input("统一社会信用代码","code",company.code,"text",'required maxlength="18"')+
    input("法定代表人","legalName",company.legalName)+input("工商注册地址","address",company.address)+
    input("营业执照文件名","license",company.license)+textarea("变更缘由","reason"))))+bar(submit("提交审核"))),{back:["company"],section:"企业信息"});
  const profile=panel("采购联系人",allowed?form("company.contact",grid(input("联系人","contact",company.contact)+input("联系电话","phone",company.phone,"tel")+
    input("联系邮箱","email",company.email,"email"))+bar(submit("保存联系人"))):facts([["联系人",company.contact],["联系电话",company.phone],["邮箱",company.email]]));
  return page("企业档案",grid(card+profile)+renderRelationships(ctx,ops,true),{section:"企业信息",tools:go("company","成员与岗位","employees")});
}

export function renderAddresses(ctx,ops){
  const addresses=buyerAddresses(ctx.state,ctx.actor.companyId);
  const canEdit=editable(ctx,"buyer",buyerEditors);
  const row=addresses.find(value=>value.id===ctx.id);
  if(ctx.id&& !row&&ctx.id!=="new") return unavailable("addresses");
  if(ctx.id){
    if(!canEdit) return unavailable("addresses");
    return page(row?"编辑收发货地址":"新增收发货地址",form("address.save",grid(panel("地址用途",grid(
      input("地址名称","name",row?.name)+select("用途","addressType",[["receive","采购收货"],["return","售后寄件"]],row?.type)+
      input("联系人","contact",row?.contact)+input("联系电话","phone",row?.phone,"tel")+check("作为该用途的默认地址","default",row?.default)))+
      panel("配送信息",grid(input("省份","province",row?.province)+input("城市","city",row?.city)+input("区县","district",row?.district)+
      input("详细地址","address",row?.address)+input("邮政编码","zip",row?.zip,"text",'maxlength="6" inputmode="numeric"'))))+
      bar(go("addresses","取消")+submit("保存地址")),row?.id),{back:["addresses"],section:"企业信息"});
  }
  return page("收发货地址与承运商",panel("企业地址簿",table(["地址名称","用途","联系人","电话","地址","默认","操作"],addresses.map(a=>[
    h(a.name),a.type==="receive"?"采购收货":"售后寄件",h(a.contact),h(a.phone),h(a.province+a.city+a.district+a.address),a.default?"默认":"可选",
    canEdit?buttons(go("addresses","编辑",a.id)+(!a.default?action("address.default","设为默认",a.id):"")+action("address.delete","删除",a.id)):"只读"
  ])))+panel("常用物流承运商",canEdit?form("carrier.save",textarea("承运商名称（每行一个）","names",ops.carrierPreferences[ctx.actor.companyId]?.join("\n")??"")+
    bar(submit("保存常用承运商"))):h(ops.carrierPreferences[ctx.actor.companyId]?.join("、"))),{section:"企业信息",tools:canEdit?go("addresses","新增地址","new",true):""});
}

function browserList(key){
  try{
    const items=JSON.parse(globalThis.localStorage?.getItem(key)??"[]");
    return Array.isArray(items)?items.filter(row=>typeof row==="string"):[];
  }catch{return [];}
}

export function renderMessages(ctx,ops){
  const who=ctx.actor,saved=ops.saved[who.companyId]??{products:[],shops:[]};
  const alerts=[...ops.messages.filter(row=>row.companyId===who.companyId&&row.end===who.end),
    ...(ctx.state.notices??[]).filter(row=>row.companyId===who.companyId)];
  if(ctx.id&&ctx.id!=="saved"){
    const row=alerts.find(record=>record.id===ctx.id);
    if(!row) return unavailable("messages");
    return page(row.title,panel("消息正文",facts([["收到时间",when(row.at??row.createdAt)],["关联单据",row.reference??row.rfqId??""]],
    )+'<p>'+h(row.preview??row.content??row.message??row.title)+'</p>'+bar(action("message.read","标记为已读",row.id))),{back:["messages"],section:"消息中心"});
  }
  const productCodes=[...new Set([...saved.products,...browserList("taowo-b2b-saved:"+who.companyId)])];
  const products=productCodes.map(code=>(ctx.state.catalogProducts??[]).find(row=>row.code===code)).filter(Boolean);
  const shops=portalOperations(ctx.state,ctx.actor).publicSuppliers.filter(row=>saved.shops.includes(row.id));
  if(ctx.id==="saved") return page("常购收藏",panel("收藏商品",table(["商品编码","名称","操作"],products.map(row=>[
    h(row.code),h(row.name),buttons(link("index.html?product="+encodeURIComponent(row.code),"查看商品")+action("favorite.toggle","移除收藏",row.code,{kind:"products",remove:true}))
  ])))+panel("收藏店铺",table(["企业","店铺","操作"],shops.map(row=>[h(row.name),h(row.shopName),
    buttons(link("public.html?view=shop&id="+encodeURIComponent(row.id),"查看店铺")+action("favorite.toggle","移除收藏",row.id,{kind:"shops",remove:true}))]))),{back:["messages"],section:"消息与收藏"});
  return page("企业站内信",panel("通知与业务进展",table(["消息","关联单据","时间","阅读状态","操作"],alerts.map(row=>[
    h(row.title),h(row.reference??row.rfqId??"应用通知"),h(when(row.at??row.createdAt)),row.readBy?.[who.id]?"已读":"未读",go("messages","查看",row.id)
  ]))),{section:"消息与收藏",tools:go("messages","常购收藏","saved")+action("message.read","全部标为已读")});
}

export function renderBenefits(ctx,ops){
  const owned=(ctx.state.coupons??[]).filter(row=>row.buyerId===ctx.actor.companyId);
  const offers=availableCoupons(ctx.state).filter(row=>!owned.some(coupon=>coupon.offerId===row.id));
  return page("企业优惠券与积分",panel("企业采购权益",facts([["企业可用积分",number(ctx.state.points?.[ctx.actor.companyId])],["可用优惠券",number(owned.filter(row=>row.status==="可使用"&&(row.validUntil??Infinity)>Date.now()).length)]])+
    link("public.html?view=points","前往积分商城"))
    +panel("我的券包",table(["优惠券","使用条件","减免金额","有效期","状态"],owned.map(row=>[
      h(row.title),h("满 "+money(row.thresholdCents)),money(row.discountCents),h(when(row.validUntil)),status(row.validUntil<Date.now()&&row.status==="可使用"?"已过期":row.status)
    ])))+panel("商家领券中心",table(["活动","订单门槛","减免金额","有效期","操作"],offers.map(row=>[
      h(row.title),money(row.thresholdCents),money(row.discountCents),h(when(row.validUntil)),action("coupon.claim","领取优惠券",row.id)
    ]))),{section:"采购权益"});
}

export function renderRelationships(ctx,ops,embedded=false){
  const kind=ctx.end==="buyer"?"company":"clients",isBuyer=ctx.end==="buyer";
  const owned=byTenant(ctx,ops.relationships);
  const editableRow=isBuyer?editable(ctx,"buyer",["owner","procurement"]):editable(ctx,"supplier",sellerEditors);
  const contacts=ops.companies.filter(row=>row.end===(isBuyer?"supplier":"buyer")&&row.status==="已准入正常");
  const names=Object.fromEntries(contacts.map(row=>[row.id,row.name]));
  if(ctx.id==="preregister"&&!isBuyer&&editableRow){
    return page("代录新采购企业",form("supplier.preregister",grid(panel("采购企业资料",grid(
      input("采购企业全称","name")+input("统一社会信用代码","code","","text",'required maxlength="18"')+
      input("企业负责人","contact")+input("登记电话","phone","","tel")))+
      panel("拟合作条件",grid(input("拟授予等级","tier","标准企业")+
      input("拟授予折扣基点","discountBps",10000,"number",'required min="1" max="10000"')+
      textarea("合作说明","notes"))+
      '<p>采购企业负责人须以相同信用代码和电话提交资质及创建账号。平台审核通过后，采购企业可自行确认合作。</p>'))+
      bar(submit("保存代录档案"))),{back:[kind],section:"客商合作"});
  }
  if(ctx.id==="invite"&&editableRow) return page("发起企业合作",form("relationship.invite",grid(panel("合作对象",grid(
    select("合作企业","partnerId",contacts.map(row=>[row.id,row.name]))+input("对接联系人","contact")+
    (!isBuyer?input("拟授予客户等级","tier","标准企业")+input("拟授予折扣基点","discountBps",10000,"number",'required min="1" max="10000"'):"")))+
    panel("合作说明",textarea("合作范围与原因","reason")))+bar(submit("发送合作邀请"))),{back:[kind],section:"客商合作"});
  const row=owned.find(record=>record.id===ctx.id);
  if(row){
    const mark=isBuyer?row.supplierId:row.buyerId;
    const supplierManager=!isBuyer&&["admin","manager"].includes(ctx.actor.role);
    const due=editableRow&&row.status==="待对方确认"&&row.initiatedBy!==ctx.end;
    const approve=supplierManager&&["待一级审核","待二级审核"].includes(row.status);
    const review=due?"relationship.reply":"relationship.review";
    const retry=editableRow&&row.initiatedBy===ctx.end&&["已拒绝","已驳回"].includes(row.status);
    const active=row.status==="已建立合作";
    const rating=supplierManager&&active?form("relationship.rate",grid(input("客户等级","tier",row.tier)+
      input("折扣基点（10000 为原价）","discountBps",row.discountBps,"number",'required min="1" max="10000"')+
      input("考评分","score",row.score,"number",'required min="0" max="100"'))+bar(submit("保存客户评级")),row.id):"";
    return page(names[mark]??mark,grid(panel("当前合作",facts([["合作状态",row.status],["对接人",row.contact],["合作范围",row.notes],["客户等级",row.tier],["采购折扣","按原价 "+(row.discountBps/100)+"% 计价"],["考评分",row.score]])+
      bar((due||approve?action(review,"通过",row.id,{passed:true})+action(review,"驳回",row.id,{passed:false,ask:true}):"")+
        (retry?action("relationship.resubmit","修正并重提",row.id,{ask:true}):"")+(active&&editableRow?action("relationship.end","终止合作",row.id,{ask:true}):"")))+
      panel("考察评级",rating+(!isBuyer&&editableRow&&active?form("relationship.visit",textarea("现场考察结论","reason")+bar(submit("登记考察结论")),row.id):"")+
      table(["考察结论","经办人","时间"],ops.visits.filter(record=>record.relationshipId===row.id).map(record=>[h(record.conclusion),h(record.name),h(when(record.at))]))))+
      panel("合作审批轨迹",trail(row.history))+
      panel("合作问题与投诉",table(["提交人","问题","状态","处理结果","操作"],ops.complaints.filter(record=>record.relationshipId===row.id).map(record=>[
        h(record.reporter),h(record.reason),status(record.status),h(record.reply??"待回复"),
        supplierManager&&record.status==="待处理"?action("complaint.resolve","登记处理",record.id,{ask:true}):"查看记录"
      ]))+(active&&editableRow?form("complaint.create",input("合作编号","relationshipId",row.id,"hidden","")+
        textarea("说明遇到的问题","reason")+bar(submit("提交合作问题")),row.id):"")),{back:[kind],section:"客商合作"});
  }
  const content=panel("客商合作关系",buttons(editableRow?go(kind,"发起合作邀请","invite",true)+
    (!isBuyer?go(kind,"代录新采购企业","preregister"):""):"")+
    table(["合作企业","对接联系人","客户等级","考评分","状态","操作"],owned.map(row=>[
      h(names[isBuyer?row.supplierId:row.buyerId]??(isBuyer?row.supplierId:row.buyerId)),h(row.contact),h(row.tier),number(row.score),status(row.status),go(kind,"查看合作",row.id)
    ])));
  const referrals=(ops.buyerReferrals??[]).filter(row=>row.supplierId===ctx.actor.companyId);
  return embedded?content:page("下游客户 CRM",content+(!isBuyer?panel("新企业代录进度",table(["采购企业","负责人","联系电话","准入状态","操作"],referrals.map(row=>[
    h(row.name),h(row.contact),h(row.phone),status(ops.admissions.find(admission=>admission.id===row.reference)?.status??"待客户提交"),
    row.relationshipId?go(kind,"查看待确认合作",row.relationshipId):"查看准入进度"
  ]))):""),{section:"客商合作"});
}

export function renderPointOrders(ctx,ops){
  const rows=byTenant(ctx,ops.redemptions),row=rows.find(record=>record.id===ctx.id);
  if(ctx.id&&!row) return unavailable("point-orders");
  if(row) return page("积分兑换履约",grid(panel("收货与商品",facts([["兑换单",row.id],["订单状态",row.status],
    ["兑换商品",row.name+" × "+number(row.quantity)],["收货人",row.address.contact],["收货电话",row.address.phone],["收货地址",row.address.city+row.address.district+row.address.address]]))+
    panel("物流交接",row.status==="待发货"&&editable(ctx,"supplier",["admin","manager","warehouse","clerk"])?
      form("redemption.ship",grid(input("承运商","carrier")+input("运单号","tracking"))+bar(submit("确认发货")),row.id):
      facts([["承运商",row.carrier],["运单号",row.tracking],["积分结算金额",money(row.settlementCents)],["结算状态",row.settled?"已结算":"待结算"]]))),{back:["point-orders"],section:"商家履约"});
  return page("积分兑换履约",panel("本供应商兑换订单",table(["兑换单号","商品","兑换积分","收货联系人","状态","操作"],rows.map(record=>[
    h(record.id),h(record.name),number(record.points),h(record.address.contact),status(record.status),go("point-orders","处理订单",record.id)
  ]))),{section:"商家履约"});
}

export function renderMarketing(ctx){
  if(["campaigns","campaign","application"].includes(ctx.id?.split("~")[0])) return renderCampaigns(ctx);
  const owned=(ctx.state.promotions??[]).filter(row=>row.supplierId===ctx.actor.companyId),row=owned.find(record=>record.id===ctx.id);
  const canEdit=editable(ctx,"supplier",sellerEditors),approve=editable(ctx,"supplier",["admin","manager"]);
  const draft=!row||["草稿","已驳回","已停用"].includes(row.status);
  if(ctx.id&&ctx.id!=="new"&&!row) return unavailable("marketing");
  if(ctx.id&&draft&&canEdit){
    return page(row?"编辑商家营销":"创建商家营销",form("promotion.save",grid(panel("活动主体",grid(
      input("活动名称","title",row?.title)+select("活动类型","kind",[["coupon","企业优惠券"],["reduction","店铺订单满减"],["percent","店铺订单满折"]],row?.kind)+
      input("开始日期","validFrom",dateInput(row?.validFrom??Date.now()),"date")+
      input("截止日期（含当日）","validUntil",dateInput(row?.validUntil??Date.now()+2592000000),"date")+
      textarea("使用说明","notes",row?.notes,false)))+
      panel("订单门槛与发放",grid(input("满额门槛（元）","threshold",row?row.thresholdCents/100:"","number",'required min="0.01" step="0.01"')+
      input("减免金额（元，满减和优惠券使用）","discount",row?row.discountCents/100:"","number",'min="0" step="0.01"')+
      input("折扣后实付百分比（满折使用）","rate",row?.rateBps?row.rateBps/100:95,"number",'min="0.01" max="99.99" step="0.01"')+
      input("优惠券发放上限","quantity",row?.quantity??50,"number",'required min="1" max="100000"')+
      '<p>起用时订单实付 ¥<strong data-ops-promo-preview class="num">'+h(row?((row.thresholdCents-(row.kind==="percent"?
        row.thresholdCents*(1-row.rateBps/10000):row.discountCents))/100).toFixed(2):"0.00")+'</strong></p>'+
      (row?facts([["当前状态",row.status],["已发券量",number(row.claimed)]]):""))+
      (row?trail(row.history):"")))+bar(go("marketing","取消")+submit("保存草稿","draft")+submit("提交审批","submit")),row?.id),{back:["marketing"],section:"商家营销"});
  }
  if(row){
    const awaiting=["待一级审核","待二级审核"].includes(row.status);
    return page(row.title,grid(panel("活动规则",facts([["活动类型",promotionName(row)],["状态",row.status],
      ["满额门槛",money(row.thresholdCents)],["减免",promotionValue(row)],["已发券量",number(row.claimed)],["截止时间",when(row.validUntil)]]))+
      panel("审批轨迹",trail(row.history)))+bar(approve&&awaiting?action("promotion.review","通过",row.id,{passed:true})+
        action("promotion.review","驳回",row.id,{passed:false,ask:true})+action("promotion.withdraw","撤回",row.id):
        approve&&row.status==="已启用"?action("promotion.disable","停用活动",row.id,{ask:true}):""),{back:["marketing"],section:"商家营销"});
  }
  return page("营销活动与优惠券",panel("本企业活动",table(["活动名称","活动类型","优惠金额","有效期","状态","操作"],owned.map(record=>[
    h(record.title),promotionName(record),promotionValue(record),h(when(record.validUntil)),status(record.status),
    go("marketing",["草稿","已驳回","已停用"].includes(record.status)&&canEdit?"编辑":"查看",record.id)
  ]))),{section:"商家营销",tools:go("marketing","平台活动报名","campaigns")+(canEdit?go("marketing","新建活动","new",true):"")});
}

const promotionName=row=>({coupon:"企业优惠券",reduction:"店铺订单满减",percent:"店铺订单满折"}[row.kind]??row.kind);
const promotionValue=row=>row.kind==="percent"?(row.rateBps/100)+"% 实付":money(row.discountCents);

function renderCampaigns(ctx){
  const ops=ctx.state.operations;
  const [view,id]=ctx.id.split("~"),editableCampaign=editable(ctx,"supplier",sellerEditors);
  const submissions=(ops?.campaignApplications??[]).filter(row=>row.supplierId===ctx.actor.companyId);
  const offer=ops?.campaigns.find(row=>row.id===id);
  const application=view==="application"?submissions.find(row=>row.id===id):submissions.find(row=>row.campaignId===id);
  const offers=ops?.campaigns??[];
  if(view==="application"){
    if(!application) return unavailable("marketing");
    const linked=offers.find(row=>row.id===application.campaignId);
    const step=["待一级审核","待二级审核"].includes(application.status);
    return page(linked.title+" · 报名记录",grid(panel("本企业报名",facts([["当前状态",application.status],["申报含税单价",money(application.specialCents)],
      ["活动商品",application.codes.join("、")],["活动截止时间",when(linked.validUntil)]]))+
      panel("审批记录",trail(application.history)))+
      bar(step&&editable(ctx,"supplier",["admin","manager"])?action("campaign.review","审核通过",application.id,{passed:true})+
        action("campaign.review","驳回报名",application.id,{passed:false,ask:true}):
        editableCampaign&&["草稿","已驳回"].includes(application.status)?go("marketing","编辑报名","campaign~"+linked.id,true):""),
      {back:["marketing","campaigns"],section:"联合采购活动"});
  }
  if(view==="campaign"){
    if(!offer||!editableCampaign||offer.validFrom>Date.now()||offer.validUntil<=Date.now()||!offer.active) return unavailable("marketing");
    const products=(ctx.state.catalogProducts??[]).filter(row=>row.supplierId===ctx.actor.companyId&&row.status==="selling");
    const checkboxes=products.map(item=>'<label class="ops-check"><input type="checkbox" name="codes" value="'+h(item.code)+'"'+
      (application?.codes.includes(item.code)?" checked":"")+'> '+h(item.name)+'</label>').join("");
    return page(offer.title,form("campaign.apply",grid(panel("报名规则",facts([["活动说明",offer.description],["报名截止时间",when(offer.validUntil)]])+
      input("活动含税单价（元）","special",application?application.specialCents/100:"","number",'required min="0.01" step="0.01"')+
      input("活动标识","campaignId",offer.id,"hidden",""))+panel("选择提报商品",checkboxes||empty("本店暂无在售商品","请上架商品后再报名该活动。")))+
      (products.length?bar(submit("保存草稿","draft")+submit("提交审批","submit")):""),application?.id),{back:["marketing","campaigns"],section:"联合采购活动"});
  }
  return page("平台联合采购报名",panel("可参与活动",table(["活动名称","说明","截止时间","状态","操作"],offers.map(row=>{
    const record=submissions.find(item=>item.campaignId===row.id);
    const open=row.active&&row.validFrom<=Date.now()&&row.validUntil>Date.now();
    return [h(row.title),h(row.description),h(when(row.validUntil)),status(record?.status??(open?"报名中":"已截止")),
      record?go("marketing","查看本店报名","application~"+record.id):open&&editableCampaign?go("marketing","报名","campaign~"+row.id):"查看活动规则"];
  }))),{back:["marketing"],section:"联合采购活动"});
}

export function renderOrganization(ctx,ops,memberOnly=false){
  const key=memberOnly?"company":"organization";
  const companyId=ctx.actor.companyId;
  const canEdit=editable(ctx,"supplier",["admin"])||editable(ctx,"buyer",["owner"]);
  const members=(ctx.state.accounts??[]).filter(row=>row.companyId===companyId);
  const stores=ops.stores.filter(row=>row.supplierId===companyId);
  const departments=(ops.departments??[]).filter(row=>row.companyId===companyId);
  const [kind,recordId]=(ctx.id??"").split("~");
  if(kind==="department"&&!memberOnly&&canEdit){
    const row=departments.find(record=>record.id===recordId);
    if(recordId!=="new"&&!row) return unavailable(key);
    return page(row?"编辑企业部门":"新增企业部门",form("department.save",grid(panel("部门资料",input("部门名称","name",row?.name))+
      panel("组织归属",select("上级部门","parentId",[["","公司直属"],...departments.filter(record=>record.id!==row?.id)
        .map(record=>[record.id,record.name])],row?.parentId,"")))+bar(submit("保存企业部门")),row?.id),{back:[key],section:"组织与岗位"});
  }
  if(kind==="permissions"&&!memberOnly&&canEdit){
    const options=companyRoles("supplier").filter(role=>role!=="admin").map(role=>[role,roles[role]??role]);
    if(recordId&&!options.some(([roleId])=>roleId===recordId)) return unavailable(key);
    const pairs=[["inquiries","询价分配与报价"],["supplier-sales","销售订单"],["fulfillment","订单履约"],["point-orders","积分履约"],
      ["supplier-credit","授信审批"],["supplier-wallet","资金账户"],["supplier-aftersales","售后处理"],["supplier-settlement","交易结算"],
      ["clients","客商合作"],["marketing","营销活动"],["upstream","上游厂商"],["materials","物料与品牌"],["merchandise","商品与规格"],
      ["pricing","客户定价"],["inventory","多仓进销存"],["shop-decoration","店铺装修"],["logistics-settings","物流与素材"]];
    const existing=ops.companyRolePermissions?.[companyId]?.[recordId]??[];
    const existingActions=ops.companyActionPermissions?.[companyId]?.[recordId];
    return page("岗位菜单与操作权限",grid(panel("选择岗位",buttons(options.map(([role,value])=>go(key,value,"permissions~"+role)).join("")))+
      panel("岗位权限",recordId?form("organization.permissions",input("岗位","role",recordId,"hidden","")+
        '<h3>可见菜单</h3>'+
        grid(pairs.map(([route,name])=>check(name,route,existing.includes(route))).join(""))+
        '<p>菜单全部取消时恢复岗位默认菜单。</p><h3>业务操作</h3>'+
        check("按以下范围限制业务操作","actionRestricted",Array.isArray(existingActions))+
        grid(supplierActionGroups.map(group=>check(group.label,"allow-"+group.id,existingActions?.includes(group.id)??true)).join(""))+
        '<p>启用限制后，取消勾选即可禁用对应操作。所有动作仍按既有岗位、归属与单据状态校验。</p>'+bar(submit("保存岗位范围"))):
        facts([["默认范围","执行企业角色的默认菜单权限"],["企业管理员","保留组织与权限维护资格"]]))),{back:[key],section:"组织与岗位"});
  }
  if(kind==="employee"&&canEdit){
    const row=ops.employees.find(record=>record.id===recordId&&record.companyId===companyId);
    if(recordId!=="new"&&!row) return unavailable(key);
    const options=companyRoles(ctx.end).filter(role=>!["owner","admin"].includes(role)).map(role=>[role,roles[role]??role]);
    return page(row?"编辑组织成员":"新增组织成员",form("employee.save",grid(panel("基本资料",grid(
      input("成员姓名","name",row?.name)+(departments.length?select("所属部门","department",departments.map(item=>item.name),row?.department):input("所属部门","department",row?.department))+
      select("岗位角色","role",options,row?.role)+input("联系电话","phone",row?.phone,"tel","")))+
      panel("登录账号",grid(input("登录账号","account",row?.account,"text",'required autocomplete="username"')+
        input("设置密码","password","","password",(row?"":"required ")+'minlength="10" maxlength="64" autocomplete="new-password"'))))+
      bar(go(key,"取消",memberOnly?"employees":"")+submit("保存组织成员")),row?.id),{back:[key,memberOnly?"employees":""],section:"组织与岗位"});
  }
  if(kind==="store"&&canEdit){
    const row=stores.find(record=>record.id===recordId);
    if(recordId!=="new"&&!row) return unavailable("organization");
    return page(row?"编辑营业门店":"新增营业门店",form("store.save",grid(panel("门店资料",grid(
      input("门店名称","name",row?.name)+input("营业地址","address",row?.address)))+
      panel("营业与自提",grid(input("联系电话","phone",row?.phone,"tel")+input("营业时段","hours",row?.hours??"09:00–18:00")+
      check("允许到店自提","pickup",row?.pickup))))+bar(go("organization","取消")+submit("保存门店")),row?.id),{back:["organization"],section:"组织与岗位"});
  }
  if(kind==="flow"&&canEdit){
    const flow=ops.flows[companyId]?.[recordId];
    if(!flowLabels[recordId]||(memberOnly&&recordId!=="order")) return unavailable(key);
    const assignments=approvalRoleOptions[recordId]?.map((choices,index)=>select(index?"二级审批岗位":"一级审批岗位",
      index?"secondApprover":"firstApprover",[["","按现有岗位规则"],...choices.map(role=>[role,roles[role]??role])],flow?.approvers?.[index]??"","")).join("")??"";
    return page(flowLabels[recordId]+"流程",form("flow.save",grid(panel("审批规则",grid(
      select("审批级数","levels",[[0,"免审直通"],[1,"一级审批"],[2,"二级审批"]],flow?.levels??(recordId==="material"?2:1))+
      input("一级流程升二级的门槛（元）","escalate",flow?flow.escalateCents/100:0,"number",'required min="0" step="0.01"')+assignments))+
      panel("规则适用范围",facts([["业务对象",flowLabels[recordId]],["适用范围","仅本企业新提交的业务"],
        ["一级审核岗位",flowReviewers[recordId][0]],["二级审核岗位",flowReviewers[recordId][1]]]))+
      '<input type="hidden" name="kind" value="'+h(recordId)+'">')+bar(go(key,"取消",memberOnly?"employees":"")+submit("发布审批规则"))),{back:[key,memberOnly?"employees":""],section:"流程引擎"});
  }
  const ownDynamic=new Set(ops.employees.map(row=>row.id));
  const memberSection=panel("成员与岗位",buttons(canEdit?go(key,"新增成员","employee~new",true):"")+
    table(["成员","所属部门","联系电话","登录账号","岗位","状态","操作"],members.map(row=>[
      h(row.name),h(row.department??"企业组织"),h(row.phone??"联系本企业管理员"),h(row.account??ops.employees.find(record=>record.id===row.id)?.account??"已登记"),h(roles[row.role]??row.role),
      status(row.status==="disabled"?"已停用":"已启用"),
      canEdit&&ownDynamic.has(row.id)?buttons(go(key,"编辑","employee~"+row.id)+action("employee.status",row.status==="disabled"?"启用":"停用",row.id,{enabled:row.status==="disabled"})):"已配置"
    ])));
  return page(memberOnly?"企业成员与岗位":"流程引擎与组织设置",memberSection+(memberOnly?
    panel("采购订单审批",facts([["当前规则",["免审直通","一级审批","二级审批"][ops.flows[companyId]?.order?.levels]??"沿用采购默认权限"]])+
      (canEdit?go(key,"设置采购单流程","flow~order"):"")):
    panel("部门与岗位权限",buttons(canEdit?go(key,"新增部门","department~new",true)+go(key,"设置岗位权限","permissions"):"")+
      table(["部门","上级组织","操作"],departments.map(row=>[
        h(row.name),h(departments.find(value=>value.id===row.parentId)?.name??"公司直属"),
        canEdit?go(key,"编辑部门","department~"+row.id):"只读"
      ])))+
    panel("业务审批流程",table(["业务对象","当前规则","升级门槛","操作"],Object.entries(flowLabels).map(([name,label])=>{
      const value=ops.flows[companyId]?.[name];
      return [h(label),value?["免审直通","一级审批","二级审批"][value.levels]:"行业默认",value?.escalateCents?money(value.escalateCents):"无升级门槛",
        canEdit?go("organization","设置审批规则","flow~"+name):"只读"];
    })))+
    panel("营业门店与自提点",buttons(canEdit?go("organization","新增门店","store~new",true):"")+
      table(["门店","地址","联系电话","营业时段","自提","状态","操作"],stores.map(row=>[
        h(row.name),h(row.address),h(row.phone),h(row.hours),row.pickup?"支持":"未开通",status(row.active?"已启用":"已停用"),
        canEdit?buttons(go("organization","编辑","store~"+row.id)+action("store.status",row.active?"停用":"启用",row.id,{enabled:!row.active})):"只读"
      ])))),{section:"组织与岗位",back:memberOnly?["company"]:null});
}
