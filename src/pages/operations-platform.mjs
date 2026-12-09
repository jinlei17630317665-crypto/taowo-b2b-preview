import {admissionStages,editorialGroup,editorialTree,maskChannelIdentifier,paymentChannels} from "../domain/operations.mjs";
import {action,assetOptions,bar,buttons,check,dateInput,empty,facts,form,go,grid,h,input,link,money,number,page,panel,roles,select,status,submit,table,textarea,trail,unavailable,when} from "./operations-ui.mjs";
import {settlementType} from "../domain/trade-common.mjs";

const companyStatusLabels={buyer:"采购商",supplier:"供应商"};
const label=code=>companyStatusLabels[code]??code;
const find=(rows,id)=>rows.find(row=>row.id===id);

export function renderOverview(ctx,ops,local={}){
  const orders=ctx.state.orders??[],trade=ctx.state.trade??{},inquiries=ctx.state.inquiries??[];
  const today=new Date();today.setHours(0,0,0,0);
  const paid=orders.filter(row=>["待发货","待自提核销","已发货待收货","待确认收货","已完成"].includes(row.status));
  const sales=rows=>rows.reduce((total,row)=>total+Math.max(0,(row.paidCents??row.totalCents??0)-(row.refundedCents??0)),0);
  const todayPaid=paid.filter(row=>(row.paidAt??row.createdAt)>=today.getTime());
  const businesses=end=>ops.companies.filter(row=>row.end===end&&row.status==="已准入正常").length;
  const period=local.filters?.period??"week";
  const series=Array.from({length:period==="year"?12:period==="month"?5:7},(_,index)=>{
    const begin=new Date(today),end=new Date(today);
    if(period==="year"){
      begin.setMonth(begin.getMonth()+index-11,1);end.setMonth(end.getMonth()+index-10,1);
    }else{
      const stride=period==="month"?6:1;
      begin.setDate(begin.getDate()+stride*(index-(period==="month"?4:6)));
      end.setTime(begin.getTime());end.setDate(end.getDate()+stride);
    }
    const inRange=value=>value>=begin.getTime()&&value<end.getTime();
    const daily=paid.filter(row=>inRange(row.paidAt??row.createdAt));
    const buyers=ops.companies.filter(row=>row.end==="buyer"&&inRange(row.createdAt)).length;
    const suppliers=ops.companies.filter(row=>row.end==="supplier"&&inRange(row.createdAt)).length;
    return {label:period==="year"?String(begin.getMonth()+1)+"月":(begin.getMonth()+1)+"/"+begin.getDate(),amount:sales(daily),buyers,suppliers};
  });
  const max=Math.max(1,...series.map(row=>row.amount));
  const ordersById=new Map(orders.map(row=>[row.id,row]));
  const platformAfterSales=(trade.aftersales??[]).filter(row=>row.status==="待复核"||
    row.status==="待退款"&&ordersById.has(row.orderId)&&settlementType(ordersById.get(row.orderId))==="platform");
  const transferCount=orders.filter(row=>row.status==="待确认支付结果"&&row.proof?.status==="待核验"&&settlementType(row)==="platform").length;
  const pending=[
    ["admissions","待处理客商准入",ops.admissions.filter(row=>row.status.startsWith("待")).length],
    ["merchandise-review","商户商品审核",(ctx.state.catalogProducts??[]).filter(row=>row.status==="pending").length],
    ["platform-aftersales","待处理售后",platformAfterSales.length],
    ["transfers","待核验付款",transferCount],
    ["platform-clearing","待清分资金",trade.clearing?.filter(row=>row.status!=="已划转").length??0],
    ["platform-wallet","待资金处理",trade.withdrawals?.filter(row=>row.status.startsWith("待")).length??0]
  ];
  const merchandise=ctx.state.catalog?.products??ctx.state.catalogProducts??[];
  const last30=new Date(today);last30.setDate(last30.getDate()-29);
  const last7=new Date(today);last7.setDate(last7.getDate()-6);
  const since=from=>sales(paid.filter(row=>(row.paidAt??row.createdAt)>=from.getTime()));
  return page("平台经营总览",grid(panel("已支付成交金额",'<div class="ops-kpi"><strong class="num">'+money(todayPaid.length?sales(todayPaid):sales(paid))+
    '</strong><span>'+h(todayPaid.length?"今日净成交":"累计净成交 · 今日暂无付款")+'</span></div>'+
    facts([["当日成交单数",number(todayPaid.length)],["累计成交单数",number(paid.length)],["公开询价",number(inquiries.filter(row=>row.mode==="public").length)]]))+
    panel("入驻、供给与增长",facts([["已开通采购商",number(businesses("buyer"))],["已开通供应商",number(businesses("supplier"))],
      ["新增身份申请",number(ops.admissions.filter(row=>row.createdAt>=today.getTime()).length)],["进行中合作",number(ops.relationships.filter(row=>row.status==="已建立合作").length)],
      ["在售商品",number(merchandise.filter(row=>!row.status||["selling","销售中","已上架"].includes(row.status)).length)],
      ["待审商品",number(merchandise.filter(row=>row.status==="pending").length)]])))+
    grid(panel("净成交趋势",form("filters",buttons(select("统计跨度","period",[["week","最近一周"],["month","最近一个月"],["year","最近一年"]],period)+submit("更新趋势","filter")))+
      '<div class="ops-trend">'+series.map(row=>'<div class="ops-trend-row"><span>'+h(row.label)+
      '</span><meter value="'+row.amount+'" min="0" max="'+max+'">'+row.amount+'</meter><strong class="num">'+money(row.amount)+'</strong></div>').join("")+'</div>'+
      facts([["今日",money(sales(todayPaid))],["最近七日",money(since(last7))],["最近三十日",money(since(last30))],["累计",money(sales(paid))]]))+
      panel("重点待办",table(["处理队列","待处理数量","操作"],pending.map(([key,title,count])=>[h(title),number(count),
        ctx.actor.role==="finance"&&!["transfers","platform-wallet","platform-clearing","platform-aftersales"].includes(key)?"查看统计":
          go(key,"查看","",false,key==="transfers"?["待确认支付结果"]:[])]))))+
    panel("采购商与供应商新增",table(["统计期间","采购商数量","供应商数量"],series.map(row=>[h(row.label),number(row.buyers),number(row.suppliers)])))+
    panel("最近采购订单",table(["订单编号","采购企业","供应商","应付金额","订单状态","更新时间"],[...orders].sort((a,b)=>(b.updatedAt??b.createdAt)-(a.updatedAt??a.createdAt)).slice(0,8).map(row=>[
      h(row.id),h(row.buyerName??find(ops.companies,row.buyerId)?.name),h(row.supplierName??find(ops.companies,row.supplierId)?.name),money(row.totalCents),
      status(row.status),h(when(row.updatedAt??row.createdAt))
    ]))),{section:"平台经营"});
}

export function renderAdmissions(ctx,ops,local){
  const applications=ops.admissions,companies=ops.companies;
  const row=find(applications,ctx.id),company=find(companies,ctx.id);
  const active=row??company;
  if(ctx.id&&!active) return unavailable("admissions");
  if(active){
    const change=company?.pendingChange;
    const pending=row&&admissionStages.slice(0,3).includes(row.status);
    const commission=ctx.state.rules?.commissionBps??300;
    const controls=pending?form("admission.review",input("当前审核节点","expectedStatus",row.status,"hidden","")+
      (row.status===admissionStages[2]&&row.end==="supplier"?input("平台佣金率（%）","commission",commission/100,"number",'required min="0" max="30" step="0.01"'):"")+
      textarea("审批意见（驳回必填）","reason","",false)+bar(submit("通过本节点","approve")+submit("驳回申请","reject")),row.id):
      company?bar(action("company.freeze",company.status==="已冻结停用"?"解除冻结":"冻结该企业",company.id,{frozen:company.status!=="已冻结停用",ask:true})+
        (change?.status==="待审"?action("company.review","通过资料变更",company.id,{passed:true})+
          action("company.review","驳回资料变更",company.id,{passed:false,ask:true}):"")):"";
    return page(active.name,grid(panel("工商与结算档案",facts([["企业类别",label(active.end)],["申请受理编号",active.sourceId??active.id],
      ["统一社会信用代码",active.code],["法定代表人",active.legalName],["工商注册地址",active.address],
      ["对公银行户名",active.bankHolder],["开户银行",active.bankName],["对公账号",active.bankNumber],["供应商佣金率",active.commissionBps===undefined?null:active.commissionBps/100+"%"]]))+
      panel("资质与审批",facts([["当前状态",active.status],["联系人",active.contact],["联系电话",active.phone],
        ["店铺名称",active.shopName],["主营类目",active.categories?.join(" / ")],["供货模式",active.supplyCapability],["营业执照",active.license],
        ["开户证明",active.bankProof],["纳税证明",active.taxProof]])+
        (row?buttons([["license","营业执照"],["bankProof","开户证明"],["taxProof","纳税证明"]].filter(([key])=>row.documents?.[key]).map(([key,label])=>
          '<button type="button" class="btn btn-sm" data-ops-download="'+key+'" data-record="'+h(row.id)+'">'+label+'</button>').join("")):"")+controls))+
      (change?panel("企业资料变更",facts([["申请后名称",change.name],["信用代码",change.code],["变更状态",change.status],["变更说明",change.reason],["审核意见",change.outcome]])):"")+
      panel("处理轨迹",trail(active.trail)),{back:["admissions"],section:"客商治理"});
  }
  const filters=local.filters??{},needle=(filters.keyword??"").trim().toLowerCase();
  const matches=row=>(!filters.end||row.end===filters.end)&&(!filters.status||row.status===filters.status)&&
    (!needle||(row.name+" "+row.id+" "+(row.code??"")).toLowerCase().includes(needle));
  return page("平台客商准入与档案",panel("入驻审核队列",form("filters",grid(
    input("企业名称、编号或信用代码","keyword",filters.keyword,"search","")+
    select("企业类型","end",[["","所有企业"],...Object.entries(companyStatusLabels)],filters.end,"")+
    select("准入状态","status",[["","所有状态"],...admissionStages,"已驳回","已冻结停用"],filters.status,""))+buttons(submit("查询","filter")))+
    table(["受理号","企业名称","企业类型","联系人","状态","操作"],applications.filter(matches).map(row=>[
      h(row.id),h(row.name),h(label(row.end)),h(row.contact),status(row.status),go("admissions","审核详情",row.id)
    ])))+panel("已建档企业与店铺",table(["企业名称","类型","联系人","准入状态","资料变更","操作"],companies.filter(matches).map(row=>[
      h(row.name),h(label(row.end)),h(row.contact),status(row.status),h(row.pendingChange?.status??"无变更"),go("admissions","查看档案",row.id)
    ]))),{section:"客商治理"});
}

export function renderDecor(ctx,ops){
  const tabs=buttons(go("decor","公共框架")+go("decor","商城轮播","banners")+go("decor","店铺模板","templates")+link("index.html","查看商城门户"));
  const config=ops.decor;
  const initialBanner={id:"home-hero",title:config.bannerTitle,subtitle:config.bannerSubtitle,image:config.bannerImage,link:"index.html#catalogResults",active:true,sort:0};
  const banners=config.banners?.length ? config.banners : [initialBanner];
  if(ctx.id==="banners") return page("商城首页轮播",panel("门户首页首屏",table(["标题","排序","跳转","状态","操作"],[...banners].sort((a,b)=>a.sort-b.sort).map(row=>[
    h(row.title),String(row.sort),h(row.link),status(row.active?"已启用":"已停用"),go("decor","编辑横幅","banner~"+row.id)
  ]))),{section:"门户装修",tools:tabs+go("decor","新增横幅","banner~new",true)});
  if(ctx.id?.startsWith("banner~")){
    const row=find(banners,ctx.id.split("~")[1]);
    return page(row?"编辑商城横幅":"新增商城横幅",form("decor.banner",grid(panel("展示内容",grid(
      input("横幅标题","title",row?.title)+input("横幅副标题","subtitle",row?.subtitle)+select("图库素材","image",assetOptions(ops),row?.image)))+
      panel("跳转与可见性",grid(input("站内跳转页面","link",row?.link??"index.html#catalogResults")+
        input("排序","sort",row?.sort??0,"number",'required min="0" max="999"')+check("在商城首页显示","active",row?.active??true))))+
      bar(submit("发布横幅")),row?.id),{back:["decor","banners"],section:"门户装修"});
  }
  if(ctx.id==="templates") return page("装修模板管理",panel("多端装修模板",table(["模板名称","布局","启用状态","默认","操作"],config.templates.map(row=>[
    h(row.name),row.layout==="showcase"?"品牌展厅":"工业选型",status(row.active?"已启用":"已停用"),row.default?"默认":"可选",
    go("decor","编辑模板","template~"+row.id)
  ]))),{section:"门户装修",tools:tabs+go("decor","新增模板","template~new",true)});
  if(ctx.id?.startsWith("template~")){
    const row=find(config.templates,ctx.id.split("~")[1]);
    return page(row?"编辑装修模板":"新增装修模板",form("decor.template",grid(panel("模板发布信息",grid(
      input("模板名称","name",row?.name)+select("布局类型","layout",[["precise","工业选型"],["showcase","品牌展厅"]],row?.layout)))+
      panel("生效方式",grid(check("启用模板","active",row?.active??true)+check("设为默认模板","default",row?.default))))+
      bar(submit("保存模板")),row?.id),{back:["decor","templates"],section:"门户装修"});
  }
  return page("平台与商城门户装修",form("decor.save",grid(panel("首屏主图与搜索",grid(
    input("横幅主标题","bannerTitle",config.bannerTitle)+input("横幅副标题","bannerSubtitle",config.bannerSubtitle)+
    select("横幅图片","bannerImage",assetOptions(ops),config.bannerImage)+textarea("热搜词（每行一个）","hotWords",config.hotWords.join("\n"))+
    check("隐藏热线入口","hideHotline",config.hideHotline)))+
    panel("导航、类目与服务承诺",grid(textarea("主导航顺序（每行一个）","headlineNav",config.headlineNav.join("\n"))+
    textarea("推荐类目顺序（每行一个）","categoryOrder",config.categoryOrder.join("\n"))+
    textarea("隐藏的行业楼层（每行一个）","hiddenFloors",(config.hiddenFloors??[]).join("\n"),false)+
    textarea("底部服务承诺（每行一个）","guarantees",config.guarantees.join("\n")))))+
    bar(submit("发布商城门户配置"))),{section:"门户装修",tools:tabs});
}

const newsKinds=[["article","行业文章"],["announcement","平台公告"]];
const audiences=[["all","全员可见"],["buyer","采购商工作台"],["supplier","供应商工作台"],["public","公开资讯"]];
const channels=[["home","商城首页"],["catalog","选品商城"],["news","行情资讯"],["points","积分商城"]];
const adSlots=["首页横幅","选品频道页头","资讯频道侧栏"];
export function renderContent(ctx,ops,local){
  const [view,id]=(ctx.id??"").split("~");
  const taxonomy=editorialTree(ops);
  const columnNames=taxonomy.flatMap(group=>group.columns.map(column=>column.name));
  const categories=taxonomy.map(group=>[group.id,group.name]);
  const menu=buttons(go("content","行业文章")+go("content","平台公告","announcements")+go("content","栏目与标签","taxonomy")+
    go("content","广告与图库","assets")+go("content","频道 SEO","seo")+go("content","积分商品","point-products")+go("content","联合采购","campaigns"));
  if(view==="campaigns"){
    return page("平台联合采购活动",panel("活动与报名统计",table(["活动名称","报名时间","参与企业数","状态","操作"],ops.campaigns.map(row=>[
      h(row.title),h(when(row.validFrom)+" ～ "+when(row.validUntil)),number((ops.campaignApplications??[]).filter(value=>value.campaignId===row.id&&value.status==="已启用").length),
      status(row.active?"已启用":"已停用"),go("content","编辑","campaign~"+row.id)
    ]))),{section:"内容运营",tools:menu+go("content","发布新活动","campaign~new",true)});
  }
  if(view==="campaign"){
    const row=find(ops.campaigns,id);
    return page(row?"编辑联合采购":"发布联合采购",form("campaign.offer",grid(panel("活动名称与说明",input("活动名称","title",row?.title)+
      textarea("活动与报名说明","description",row?.description))+panel("开放报名时间",
        input("报名开始日期","validFrom",dateInput(row?.validFrom??Date.now()),"date")+
        input("报名截止日期（含当日）","validUntil",dateInput(row?.validUntil??Date.now()+1209600000),"date")+
        check("开放供应商报名","active",row?.active??true)))+bar(submit("保存联合采购")),row?.id),{back:["content","campaigns"],section:"内容运营"});
  }
  if(view==="article"||view==="announcement"){
    const row=find(ops.news,id);
    const back=view==="announcement"?"announcements":"";
    const column=row?.column??(view==="announcement"&&ops.columns.includes("平台公告")?"平台公告":columnNames[0]);
    return page(row?"编辑"+(view==="announcement"?"平台公告":"行业文章"):"发布"+(view==="announcement"?"平台公告":"行业文章"),form("news.save",
      input("内容类型","kind",view,"hidden","")+grid(panel("内容与关联",grid(input("内容标题","title",row?.title)+
        select("资讯分类","editorialCategory",categories,editorialGroup(ops,column))+
        select("所属栏目","column",columnNames,column)+
        input("标签（用顿号分隔）","tags",row?.tags?.join("、"),"text","")+input("关联商品类目","category",row?.category,"text","")+
        select("封面素材","cover",assetOptions(ops,true),row?.cover,""))+
        textarea("阅读摘要","summary",row?.summary)+textarea("正文","body",row?.body))+
        panel("发布设置",grid(select("发布状态","status",["草稿","已发布","已下线"],row?.status??"草稿")+
          select("受众范围","audience",audiences,row?.audience??(view==="announcement"?"all":"public"))+
          check("置顶显示","pinned",row?.pinned))+
          facts([["发布时间",when(row?.issuedAt)],["已收录标签",ops.tags.join("、")],["累计阅读",number(row?.reads)]])))+
      bar(go("content","取消",back)+submit("保存内容")),row?.id),{back:["content",back],section:"内容运营"});
  }
  if(view==="taxonomy"){
    return page("资讯分类、栏目与标签",panel("资讯分类与栏目层级",taxonomy.map(group=>'<section class="ops-news-row"><div><h3>'+
      h(group.name)+' · '+number(group.count)+' 篇</h3>'+buttons(
        go("content","编辑分类","editor-category~"+group.id)+go("content","新增栏目","editor-column~"+group.id)+
        action("content.taxonomy","移除空分类",group.id,{kind:"category",remove:true}))+
      table(["栏目","排序","文章数量","操作"],group.columns.map(column=>[h(column.name),number(column.sort),number(column.count),buttons(
        go("content","编辑栏目","editor-column~"+group.id+"~"+column.name)+
        action("content.taxonomy","移除栏目","",{kind:"column",name:column.name,remove:true}))]))+'</div></section>').join(""))+
    grid(panel("主题标签",table(["标签","文章数量","操作"],ops.tags.map(name=>[h(name),
      number(ops.news.filter(row=>row.tags.includes(name)).length),action("content.taxonomy","移除标签","",{kind:"tag",name,remove:true})])))+
      panel("添加主题标签",form("content.taxonomy",input("字典类型","kind","tag","hidden","")+input("标签名称","name")+bar(submit("添加标签"))))),
    {section:"内容运营",tools:menu+go("content","新增资讯分类","editor-category~new",true)});
  }
  if(view==="editor-category"){
    const row=taxonomy.find(group=>group.id===id);
    if(id!=="new"&&!row) return unavailable("content");
    return page(row?"编辑资讯分类":"新增资讯分类",form("content.taxonomy",grid(panel("分类信息",input("资讯分类名称","name",row?.name))+
      panel("分类顺序",input("显示顺序","sort",row?.sort??100,"number",'required min="0" max="9999"')+
      input("字典类型","kind","category","hidden","")))+bar(submit("保存分类")),row?.id),{back:["content","taxonomy"],section:"内容运营"});
  }
  if(view==="editor-column"){
    const name=ctx.id.split("~").slice(2).join("~"),group=taxonomy.find(value=>value.id===id);
    const row=group?.columns.find(column=>column.name===name);
    if(!group||name&&!row) return unavailable("content");
    return page(row?"编辑资讯栏目":"新增资讯栏目",form("content.taxonomy",grid(panel("栏目信息",input("栏目名称","name",row?.name)+
      select("所属资讯分类","categoryId",categories,id))+panel("栏目排序",input("显示顺序","sort",row?.sort??100,"number",'required min="0" max="9999"')+
      input("字典类型","kind","column","hidden","")+input("原栏目名称","priorName",row?.name,"hidden","")))+
      bar(submit("保存栏目"))),{back:["content","taxonomy"],section:"内容运营"});
  }
  if(view==="assets"){
    return page("广告与公共图库",panel("渠道广告",buttons(go("content","新增广告","ad~new",true))+
      table(["名称","投放位置","跳转目标","投放截止","状态","操作"],ops.ads.map(row=>[
        h(row.title),h(row.slot),h(row.target),h(when(row.validUntil)),status(row.active?"已启用":"已停用"),go("content","编辑","ad~"+row.id)
      ])))+panel("公共素材图库",buttons(go("content","添加素材","image~new"))+
      table(["素材名称","图片","资源路径","操作"],ops.assets.map(row=>[
        h(row.title),'<img src="'+h(row.path)+'" width="90" height="60" class="ops-cover" alt="">',h(row.path),go("content","编辑","image~"+row.id)
      ]))),{section:"内容运营",tools:menu});
  }
  if(view==="ad"){
    const row=find(ops.ads,id);
    return page(row?"编辑广告":"新增广告",form("content.ad",grid(panel("广告内容",grid(input("广告名称","title",row?.title)+
      select("投放位置","slot",adSlots,row?.slot)+select("图片素材","path",assetOptions(ops),row?.path)+input("站内跳转地址","target",row?.target??"index.html#catalog")))+
      panel("投放时段",grid(input("开始日期","validFrom",dateInput(row?.validFrom??Date.now()),"date")+
        input("截止日期（含当日）","validUntil",dateInput(row?.validUntil??Date.now()+2592000000),"date")+
        check("启用此广告","active",row?.active??true))))+bar(submit("保存广告")),row?.id),{back:["content","assets"],section:"内容运营"});
  }
  if(view==="image"){
    const row=find(ops.assets,id);
    return page(row?"编辑图库素材":"添加图库素材",form("content.asset",grid(panel("素材信息",grid(
      input("素材名称","title",row?.title)+input("站内图片路径","path",row?.path,"text",'required placeholder="assets/产品图片.jpg"')))+
      panel("素材预览",row?'<img src="'+h(row.path)+'" width="260" height="160" class="ops-cover" alt="">':facts([["使用位置","商城横幅、资讯封面与频道广告"]])))+
      bar(submit("保存素材")),row?.id),{back:["content","assets"],section:"内容运营"});
  }
  if(view==="seo"){
    const channel=channels.some(([key])=>key===id)?id:"home",row=ops.seo[channel];
    return page("频道搜索摘要",grid(panel("选择频道",buttons(channels.map(([key,label])=>go("content",label,"seo~"+key)).join("")))+
      panel("编辑频道元信息",form("content.seo",input("频道编码","channel",channel,"hidden","")+
      input("网页标题","title",row?.title)+input("关键词","keywords",row?.keywords)+textarea("搜索摘要","description",row?.description)+
      bar(submit("保存频道 SEO"))))),{section:"内容运营",tools:menu});
  }
  if(view==="point-products"){
    return page("积分商品管理",panel("兑换商品",table(["商品","供货企业","所需积分","库存","展示状态","操作"],ops.pointProducts.map(row=>[
      h(row.name),h(find(ops.companies,row.supplierId)?.name),number(row.points),number(row.stock),status(row.active?"已启用":"已停用"),go("content","编辑","point-product~"+row.id)
    ]))),{section:"内容运营",tools:menu+go("content","添加积分商品","point-product~new",true)});
  }
  if(view==="point-product"){
    const row=find(ops.pointProducts,id);
    return page(row?"编辑积分商品":"新增积分商品",form("pointproduct.save",grid(panel("兑换商品",grid(input("商品名称","name",row?.name)+
      input("分类","category",row?.category)+select("商品图片","image",assetOptions(ops),row?.image)+
      select("供货企业","supplierId",ops.companies.filter(row=>row.end==="supplier"&&row.status==="已准入正常").map(row=>[row.id,row.name]),row?.supplierId)))+
      panel("积分与可兑数量",grid(input("所需积分","points",row?.points,"number",'required min="1"')+
      input("市场参考价（元）","reference",row?row.referenceCents/100:"","number",'required min="0" step="0.01"')+
      input("可兑库存","stock",row?.stock,"number",'required min="0"')+check("启用商品","active",row?.active??true))))+
      bar(submit("保存兑换商品")),row?.id),{back:["content","point-products"],section:"内容运营"});
  }
  const kind=view==="announcements"?"announcement":"article",filters=local.filters??{},needle=String(filters.keyword??"").toLowerCase();
  const rows=ops.news.filter(row=>row.kind===kind&&(!filters.status||filters.status===row.status)&&(!filters.column||filters.column===row.column)&&
    (!filters.editorialCategory||filters.editorialCategory===editorialGroup(ops,row.column))&&
    (!needle||(row.title+" "+row.summary).toLowerCase().includes(needle)));
  return page(kind==="announcement"?"平台公告发布":"行情资讯管理",panel(kind==="announcement"?"公告记录":"文章记录",
    form("filters",grid(input("标题与摘要","keyword",filters.keyword,"search","")+
      select("资讯分类","editorialCategory",[["","全部资讯分类"],...categories],filters.editorialCategory,"")+
      select("栏目","column",[["","全部栏目"],...columnNames],filters.column,"")+
      select("发布状态","status",[["","全部状态"],"草稿","已发布","已下线"],filters.status,""))+buttons(submit("筛选","filter")))+
    table(["标题","栏目","发布范围","阅读数","状态","操作"],rows.map(row=>[
      h(row.title),h(row.column),h(audiences.find(([value])=>value===row.audience)?.[1]),number(row.reads),status(row.status),go("content","编辑",kind+"~"+row.id)
    ]))),{section:"内容运营",tools:menu+go("content",kind==="announcement"?"新建公告":"新建行业文章",kind+"~new",true)});
}

export function renderPolicy(ctx,ops){
  const cfg=ctx.state.rules??{};
  const roleOptions=Object.entries({buyer:["finance","procurement","approver1","approver2","receiver","legal"],
    supplier:["manager","sales","warehouse","clerk","finance"],platform:["finance","operator"]}).flatMap(([end,entries])=>
      entries.map(role=>[end,role,(end==="platform"?"平台":label(end))+" · "+(role==="finance"?"财务":roles[role]??role)]));
  if(ctx.id==="channels"){
    return page("支付通道参数",panel("已支持收款通道",table(["通道","启用状态","已登记识别号","更新时间","操作"],Object.entries(paymentChannels)
      .map(([id,item])=>[h(item.label),status(cfg[item.enabledKey]?"已启用":"已停用"),h(maskChannelIdentifier(cfg.paymentChannels?.[id]?.identifier)),
        h(when(cfg.paymentChannels?.[id]?.updatedAt)||"未更新"),go("policy","登记识别号","channel~"+id)]))),
      {back:["policy"],section:"全局规则"});
  }
  if(ctx.id?.startsWith("channel~")){
    const id=ctx.id.split("~")[1],channel=Object.hasOwn(paymentChannels,id)?paymentChannels[id]:null;
    if(!channel) return unavailable("policy");
    const current=cfg.paymentChannels?.[id];
    return page(channel.label+"参数",form("policy.channel",grid(panel("当前参数",facts([[channel.identifierLabel,maskChannelIdentifier(current?.identifier)],
      ["通道状态",cfg[channel.enabledKey]?"已启用":"已停用"],["更新时间",when(current?.updatedAt)||"未更新"]]))+
      panel("登记新识别号",input("通道","channel",id,"hidden","")+
      input(channel.identifierLabel,"identifier","","text",'maxlength="32" autocomplete="off" autocapitalize="characters" spellcheck="false"')+
      (current?.identifier?check("清除已登记的识别号","clear",false):"")+
      '<p>修改后仅展示识别号最后 4 位。请在交易规则中单独维护启用状态。</p>'))+
      bar(submit("保存通道参数"))),{back:["policy","channels"],section:"全局规则"});
  }
  if(ctx.id==="permissions"){
    return page("平台角色路由权限",grid(panel("当前细分角色",table(["角色","限制后的路由","操作"],roleOptions.map(([end,code,name])=>[
      h(name),h(ops.rolePermissions[end]?.[code]?.join("、")||"沿用岗位菜单权限"),go("policy","配置路由","role~"+end+"~"+code)
    ])))+panel("权限边界",facts([["账号有效性","按业务端及租户归属校验"],["路由可见性","只能收紧岗位原有可见范围"],
      ["超级管理员","保留平台设置与审核管理员权限"]]))),{back:["policy"],section:"全局规则"});
  }
  if(ctx.id?.startsWith("role~")){
    const [,end,code]=ctx.id.split("~");
    const selected=roleOptions.find(([itemEnd,itemRole])=>itemEnd===end&&itemRole===code);
    if(!selected) return unavailable("policy");
    return page("细分岗位路由权限",panel(selected[2],form("policy.permissions",
      input("业务端","end",end,"hidden","")+input("岗位","role",code,"hidden","")+
      textarea("允许访问的路由键（每行一个；清空即恢复岗位默认）","permissions",ops.rolePermissions[end]?.[code]?.join("\n")??"",false)+
      bar(submit("保存岗位权限")))),{back:["policy","permissions"],section:"全局规则"});
  }
  return page("全局交易规则与支付",form("policy.save",grid(panel("订单与售后时限",grid(
    input("未付款自动关闭时限（小时）","unpaidHours",cfg.unpaidHours,"number",'required min="1" max="720"')+
    input("发货后自动收货（天）","receiveDays",cfg.receiveDays,"number",'required min="1" max="90"')+
    input("售后申请窗口（天）","afterSalesDays",cfg.afterSalesDays,"number",'required min="1" max="120"')+
    input("清分周期（天）","clearingDays",cfg.clearingDays,"number",'required min="1" max="120"')))+
    panel("收款与积分清分",grid(check("启用平台代收","platformCollect",cfg.platformCollect)+check("启用商家直收","directCollect",cfg.directCollect)+
      check("启用授信账期","creditEnabled",cfg.creditEnabled)+
      input("每实付 1 元赠积分","pointsPerYuan",cfg.pointsPerYuan,"number",'required min="0" max="1000"')+
      input("单积分结算分值","pointClearingCents",cfg.pointClearingCents,"number",'required min="1" max="100"')+
      input("新商家默认佣金（基点）","commissionBps",cfg.commissionBps,"number",'required min="0" max="3000"'))))+
    bar(submit("发布全局规则"))),{section:"全局规则",tools:go("policy","管理岗位权限","permissions")+go("policy","支付通道参数","channels")});
}

const dictTypes={word:"敏感词",unit:"计量单位",message:"消息模板"};
export function renderDictionaries(ctx,ops){
  const [kind,id]=(ctx.id??"").split("~");
  const rows={word:ops.words,unit:ops.units,message:ops.templates};
  const menu=buttons(go("dictionaries","系统消息模板")+go("dictionaries","内容敏感词","word")+go("dictionaries","计量单位","unit")+
    go("dictionaries","发送记录","deliveries")+go("dictionaries","基础参数","brand")+go("dictionaries","配置审计","audit"));
  if(kind==="deliveries"){
    const template=ops.templates.find(row=>row.id===id);
    const deliveries=ops.messages.filter(row=>row.delivery&&(!id||row.delivery.templateId===id));
    return page(template?template.title+" · 发送记录":"站内消息发送记录",panel("业务事件投递",table(["消息标题","触发事件","接收企业","关联单据","发送状态","发送时间"],
      deliveries.map(row=>[h(row.title),h(row.delivery.event),h(find(ops.companies,row.companyId)?.name??row.companyId),h(row.reference),
        status(row.delivery.status),h(when(row.at))]))),{section:"系统设置",tools:menu,back:template?["dictionaries"]:null});
  }
  if(kind==="brand"){
    const brand=ops.platformBrand;
    return page("平台基础参数",form("brand.save",grid(panel("平台主体",facts([["品牌主体",brand.company],["系统名称",brand.name],["ICP备案","沪ICP备17015232号-3"]]))+
      panel("服务信息",grid(input("服务热线","hotline",brand.hotline,"tel")+input("客服邮箱","email",brand.email,"email")+
      input("公司地址","address",brand.address)+input("服务时间","serviceHours",brand.serviceHours))))+bar(submit("保存基础参数"))),{section:"系统设置",tools:menu});
  }
  if(kind==="audit"){
    return page("配置变更审计",panel("最新配置修改",table(["记录号","设置项","经办人","更新时间"],ops.audit.map(row=>[
      h(row.id),h(row.record),h(row.name),h(when(row.at))
    ]))),{section:"系统设置",tools:menu});
  }
  const active=dictTypes[kind]?kind:"message";
  const selected=rows[active],title=dictTypes[active];
  if(id){
    const row=find(selected,id);
    const fields=active==="word"?input("词语","name",row?.name)+input("敏感类别","category",row?.category):
      active==="unit"?input("计量单位名称","name",row?.name)+input("标准英文代号","code",row?.code)+
        input("数量小数位","precision",row?.precision??0,"number",'required min="0" max="6"'):
        input("业务事件","event",row?.event,"text",'placeholder="quote.submit" required')+
        input("通知标题","title",row?.title)+textarea("正文（可用 {{id}} 插入业务单号）","text",row?.text);
    return page(row?"编辑"+title:"新增"+title,form("dictionary."+active,grid(panel("配置内容",grid(fields))+
      panel("可用状态",check("启用此配置","active",row?.active??true)))+bar(submit("保存配置")),row?.id),{back:["dictionaries",active],section:"系统设置"});
  }
  return page(title+"管理",panel(title+"配置",table(["名称","分类或用途","状态","操作"],selected.map(row=>[
    h(row.name??row.title),h(row.category??row.code??row.event),status(row.active?"已启用":"已停用"),
    buttons(go("dictionaries","编辑",active+"~"+row.id)+(active==="message"?go("dictionaries","查看发送记录","deliveries~"+row.id):""))
  ]))),{section:"系统设置",tools:menu+go("dictionaries","新增"+title,active+"~new",true)});
}
