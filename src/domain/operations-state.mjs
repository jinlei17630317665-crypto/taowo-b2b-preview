export const DAY = 86400000;
const editorFallback="editor-market";
const editorialDefaults=()=>({
  categories:[{id:editorFallback,name:"采购与行业",sort:10},{id:"editor-platform",name:"平台规则",sort:20}],
  columns:{"行业行情":{categoryId:editorFallback,sort:10},"选型指南":{categoryId:editorFallback,sort:20},
    "平台公告":{categoryId:"editor-platform",sort:10}}
});
export const admissionStages = ["待平台初审", "待平台复审", "待确认开通","已准入正常"];
export const transactionPolicy = {
  unpaidHours:24, receiveDays:7, afterSalesDays:15, pointsPerYuan:1, pointClearingCents:1,
  platformCollect:true, directCollect:true, creditEnabled:true, clearingDays:7, commissionBps:300
};
export const paymentChannels = {
  platform:{label:"平台代收",enabledKey:"platformCollect",identifierLabel:"平台收款商户号"},
  supplier:{label:"商家直收",enabledKey:"directCollect",identifierLabel:"直收登记机构号"},
  credit:{label:"授信账期",enabledKey:"creditEnabled",identifierLabel:"授信结算机构号"}
};

export function maskChannelIdentifier(value){
  return typeof value==="string"&&value.length>=6?"•••• "+value.slice(-4):"尚未登记";
}

export function initialOperations(state, now=Date.now()) {
  const companyRecords = new Map((state.accounts ?? []).filter(a=>a.end==="supplier" || a.end==="buyer").map(a=>[
    a.companyId,{id:a.companyId,name:a.companyName,end:a.end,contact:a.name,status:"已准入正常",
      tier:"标准企业",discountBps:10000,commissionBps:300,createdAt:now-3*DAY,trail:[]}
  ]));
  const profiles={
    "buyer-east":["91310117MA1J2TB729","谭启宁","上海市松江区智造产业园","10000000001","purchase-east@taowokeji.cn"],
    "buyer-north":["91110115MA020J9R83","孟修平","北京市大兴区京南装备园","10000000005","purchase-north@taowokeji.cn"],
    "supplier-east":["91320000MA1WQZDD30","程远舟","江苏省苏州市高新区线缆产业园","10000000003","supply-east@taowokeji.cn"],
    "supplier-south":["91330324MA285FJQ93","朱晏明","浙江省温州市永嘉县阀门制造园","10000000007","supply-south@taowokeji.cn"],
    "supplier-west":["91510100MA6CPRBQ52","蒋泽宇","四川省成都市高新区工业设备产业园","10000000008","supply-west@taowokeji.cn"]
  };
  for(const [id,[code,contact,address,phone,email]] of Object.entries(profiles)){
    const company=companyRecords.get(id);
    if(company) Object.assign(company,{code,contact,legalName:contact,address,phone,email,license:"营业执照.pdf"});
  }
  return {
    companies:[...companyRecords.values()],admissions:[],accounts:[],employees:[],
    addresses:[
      {id:"address-east-main",companyId:"buyer-east",name:"项目总仓",contact:"谭启宁",phone:"10000000001",province:"上海市",city:"上海市",district:"松江区",address:"智造产业园收货台",zip:"201600",type:"receive",default:true},
      {id:"address-east-return",companyId:"buyer-east",name:"华东返件中心",contact:"周明轩",phone:"10000000004",province:"上海市",city:"上海市",district:"松江区",address:"智造产业园售后仓",zip:"201600",type:"return",default:true},
      {id:"address-north-main",companyId:"buyer-north",name:"华北工程设备库",contact:"孟修平",phone:"10000000005",province:"北京市",city:"北京市",district:"大兴区",address:"京南装备园二号库收货口",zip:"102600",type:"receive",default:true},
      {id:"address-north-return",companyId:"buyer-north",name:"华北返件库",contact:"孟思齐",phone:"10000000006",province:"北京市",city:"北京市",district:"大兴区",address:"京南装备园二号库售后收发处",zip:"102600",type:"return",default:true}
    ],
    stores:[
      {id:"pickup-east-main",supplierId:"supplier-east",name:"远航线缆上海自提点",address:"上海市松江区智造产业园物流区",hours:"09:00–18:00",phone:"10000000003",pickup:true,active:true}
    ],
    relationships:[],buyerReferrals:[],visits:[],complaints:[],levels:{},carrierPreferences:{},shortcuts:{},departments:[],companyRolePermissions:{},companyActionPermissions:{},
    saved:{},messages:[],redemptions:[],pointLedger:[],campaigns:[
      {id:"event-winter-maintenance",title:"冬季工业检修联合采购",description:"电力辅料、配电与工业用品联合备货，审核后的活动商品可在活动清单中查看。",
        validFrom:now-DAY,validUntil:now+14*DAY,active:true}
    ],campaignApplications:[],
    pointProducts:[
      {id:"gift-insulation",name:"电工防护手套与绝缘组合",category:"安全劳保",supplierId:"supplier-east",points:2000,referenceCents:6800,stock:30,image:"assets/prod_safety.jpg",active:true},
      {id:"gift-maintenance",name:"检修紧固件组合",category:"紧固辅料",supplierId:"supplier-south",points:800,referenceCents:2800,stock:45,image:"assets/prod_fastener.jpg",active:true},
      {id:"gift-testing",name:"配电检修工具组",category:"电工配电",supplierId:"supplier-west",points:6500,referenceCents:19800,stock:12,image:"assets/prod_grinder.jpg",active:true}
    ],
    news:[
      {id:"news-copper",kind:"article",title:"本周铜缆与配电辅料选型要点",column:"行业行情",tags:["电线电缆","铜材"],summary:"常用低压电缆的准备量、交期和检测资料核对。",body:"备料前先核对阻燃等级及截面。跨项目采购时，可按单位、供货承诺和出厂检验证明比较。",category:"电线电缆",cover:"assets/prod_cable.jpg",status:"已发布",issuedAt:now-2*DAY,audience:"public",reads:0},
      {id:"public-sourcing",kind:"announcement",title:"采购询价与交付信息填写规范",column:"平台公告",tags:["采购规则"],summary:"报价截止、交期与采购单位应分别填写。",body:"同一询价可提交多行物料。发布前请核对交期与数量，定向采购应确认供应商名单。",status:"已发布",issuedAt:now-DAY,audience:"all",pinned:true,reads:0}
    ],
    columns:["行业行情","选型指南","平台公告"], editorial:editorialDefaults(), tags:["电线电缆","铜材","采购规则"],
    ads:[],seo:{},assets:[
      {id:"image-cable",title:"电力线缆",path:"assets/prod_cable.jpg"},
      {id:"image-valve",title:"工业阀门",path:"assets/prod_valve.jpg"},
      {id:"image-breaker",title:"低压配电",path:"assets/prod_breaker.jpg"},
      {id:"image-safety",title:"安全防护",path:"assets/prod_safety.jpg"},
      {id:"image-tools",title:"检修工具",path:"assets/prod_grinder.jpg"},
      {id:"image-fastener",title:"紧固辅料",path:"assets/prod_fastener.jpg"}
    ],
    decor:{
      bannerTitle:"按工程规格找现货",bannerSubtitle:"合单阶梯锁协议价",bannerImage:"assets/prod_cable.jpg",
      hotWords:["国标铜芯电缆","不锈钢球阀","低压断路器"],hideHotline:false,
      headlineNav:["现货商品","询价商品","优选店铺","积分商城","行情资讯"],
      categoryOrder:["电线电缆","流体阀门","低压配电","电动工具","紧固辅料"],
      banners:[], hiddenFloors:[],
      guarantees:["企业采购","规范报价","按单履约","专属售后"],
      templates:[{id:"template-precise",name:"工业精密型",active:true,default:true},{id:"template-show",name:"品牌展厅型",active:true}]
    },
    units:[
      ["件","pcs",0],["卷","roll",0],["米","m",3],["台","unit",0],["只","ea",0],["套","set",0],["千克","kg",3],["吨","t",3],["箱","box",0],["盒","pack",0]
    ].map(([name,code,precision],index)=>({id:"unit-"+(index+1),name,code,precision,active:true})),
    words:[{id:"word-best",name:"绝对第一",category:"极限广告词",active:true}],
    templates:[
      {id:"notice-quote",event:"quote.submit",title:"收到新的供应商报价",text:"询价单 {{id}} 已收到报价，请进入比价页查看。",active:true},
      {id:"notice-dispatch",event:"trade.ship",title:"采购订单已发货",text:"采购订单 {{id}} 已发货，可在订单页查看。",active:true},
      {id:"notice-credit",event:"trade.credit.review",title:"企业授信有新进展",text:"您的授信申请 {{id}} 状态已更新。",active:true}
    ],
    flows:{},rolePermissions:{},audit:[],platformBrand:{name:"韬沃 B2B 供应链商城系统",company:"韬沃科技",
      hotline:"400-616-2108",address:"上海市徐汇区桂平路555号",email:"service@taowokeji.cn",icp:"沪ICP备17015232号-3",serviceHours:"工作日 09:00–18:00"}
  };
}

export function initializeOperations(state, now=Date.now()) {
  state.operations ??= initialOperations(state,now);
  state.operations.departments ??= [];
  state.operations.companyRolePermissions ??= {};
  state.operations.companyActionPermissions ??= {};
  state.operations.campaignApplications ??= [];
  state.operations.editorial ??= editorialDefaults();
  state.operations.buyerReferrals ??= [];
  const priorCreditTemplate=state.operations.templates?.find(row=>row.id==="notice-credit"&&row.event==="trade.credit.approve");
  if(priorCreditTemplate) priorCreditTemplate.event="trade.credit.review";
  state.points ??= {"buyer-east":224375,"buyer-north":520};
  state.promotions ??= [];
  state.coupons ??= [];
  state.rules ??= {};
  for (const [key,value] of Object.entries(transactionPolicy)) state.rules[key] ??= value;
  return state.operations;
}

export const operationsState = state=>state.operations ?? initialOperations(state);
export const approvalRoleOptions={
  sales:[["manager","admin","sales"],["admin","manager"]],
  afterSales:[["manager","admin","sales"],["admin","manager"]],
  material:[["manager","admin"],["admin"]],
  marketing:[["manager","admin"],["admin","manager"]]
};
export const operationApprovers=(state,companyId,kind)=>operationsState(state).flows[companyId]?.[kind]?.approvers;
export const approverMatches=(record,role,second)=>!record?.reviewerRoles?.[Number(second)]||
  record.reviewerRoles[Number(second)]===role;
export function editorialGroup(ops,column){
  const tree=ops.editorial??editorialDefaults();
  return (Object.hasOwn(tree.columns,column)?tree.columns[column]?.categoryId:null)??tree.categories[0]?.id;
}
export function editorialTree(ops,news=ops.news){
  const tree=ops.editorial??editorialDefaults();
  const sort=(a,b)=>a.sort-b.sort||a.name.localeCompare(b.name,"zh-CN");
  return [...tree.categories].sort(sort).map(group=>{
    const columns=ops.columns.filter(name=>editorialGroup(ops,name)===group.id).map(name=>({
      name,sort:Object.hasOwn(tree.columns,name)?tree.columns[name].sort:1000,count:news.filter(row=>row.column===name).length
    })).sort(sort);
    return {...group,columns,count:columns.reduce((sum,row)=>sum+row.count,0)};
  });
}
export function campaignPrice(state,supplierId,productCode,now=Date.now()){
  const ops=state.operations;
  if(!ops) return null;
  const active=new Set((ops.campaigns??[]).filter(offer=>offer.active&&offer.validFrom<=now&&offer.validUntil>now).map(offer=>offer.id));
  const prices=(ops.campaignApplications??[]).filter(row=>row.status==="已启用"&&row.supplierId===supplierId&&
    active.has(row.campaignId)&&row.codes.includes(productCode)).map(row=>row.specialCents);
  return prices.length?Math.min(...prices):null;
}
export function operationRouteAllowed(state, actor, key){
  if(!actor||["account","account-recovery","overview","buyer-home","seller-home"].includes(key)) return true;
  if(actor.end==="platform"&&actor.role==="superadmin"&&key==="policy") return true;
  const ops=operationsState(state);
  const global=ops.rolePermissions?.[actor.end]?.[actor.role]??ops.rolePermissions?.[actor.role];
  return [global,ops.companyRolePermissions?.[actor.companyId]?.[actor.role]]
    .every(restrictions=>!Array.isArray(restrictions)||!restrictions.length||restrictions.includes(key));
}
export function buyerAddresses(state, companyId) {
  return operationsState(state).addresses.filter(a=>a.companyId===companyId);
}
export function defaultBuyerAddress(state, companyId) {
  return buyerAddresses(state,companyId).find(a=>a.default&&a.type==="receive") ?? null;
}
export function pickupStores(state,supplierId) {
  return operationsState(state).stores.filter(a=>a.supplierId===supplierId&&a.active&&a.pickup);
}
export function operationsDirectory(state) {
  const ops=operationsState(state);
  return {
    accounts:[...ops.accounts,...ops.employees],
    statusByCompany:Object.fromEntries(ops.companies.map(c=>[c.id,c.status==="已冻结停用"?"frozen":c.status==="已准入正常"?"active":"pending"]))
  };
}
export function operationsUnits(state) {
  return operationsState(state).units.filter(a=>a.active).map(a=>a.name);
}
export function assertCleanContent(state, text) {
  const hit = operationsState(state).words.find(word=>word.active&&word.name&&String(text).toLowerCase().includes(word.name.toLowerCase()));
  if(hit) throw new Error("内容命中敏感词「"+hit.name+"」，请修正后提交。");
}

export function portalOperations(state, actor=null) {
  const ops=operationsState(state);
  const active=new Set(ops.companies.filter(c=>c.status==="已准入正常").map(c=>c.id));
  const end=actor?.end??"guest";
  const news=ops.news.filter(row=>row.status==="已发布"&&(["all","public",end].includes(row.audience??"public")))
    .sort((a,b)=>Number(Boolean(b.pinned))-Number(Boolean(a.pinned))||b.issuedAt-a.issuedAt)
    .map(row=>({...row,editorialCategory:editorialGroup(ops,row.column)}));
  return structuredClone({
    decor:ops.decor, brand:ops.platformBrand, seo:ops.seo, ads:ops.ads.filter(a=>a.active&&(a.validFrom??0)<=Date.now()&&(a.validUntil??Infinity)>Date.now()),
    news, editorial:editorialTree(ops,news),
    pointProducts:ops.pointProducts.filter(p=>p.active&&active.has(p.supplierId)),
    publicSuppliers:ops.companies.filter(c=>c.end==="supplier"&&c.status==="已准入正常")
      .map(c=>({id:c.id,name:c.name,shopName:c.shopName||c.name,category:c.categories||[],description:c.brandNotes||""})),
    coupons:state.promotions?.filter(row=>row.kind==="coupon"&&row.status==="已启用"&&row.enabled)??[]
  });
}
