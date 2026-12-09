import { canMaintainContractTemplate } from "../domain/roles.mjs";

const rfq = [
  {end:"buyer",key:"new",label:"发布采购询价",page:5,group:"采购交易",parent:"inquiries"},
  {end:"buyer",key:"inquiries",label:"采购询价与比价",page:15,group:"采购交易"},
  {end:"buyer",key:"approvals",label:"定标审批",page:16,group:"采购交易"},
  {end:"buyer",key:"orders",label:"采购订单",page:17,group:"采购交易"},
  {end:"buyer",key:"contract",label:"采购订单详情",page:18,group:"采购交易",parent:"orders"},
  {end:"supplier",key:"inquiries",label:"询价分配与报价",page:33,group:"订单履约"},
  {end:"supplier",key:"templates",label:"电子签章与合同模板",page:34,group:"订单履约",guard:canMaintainContractTemplate},
  {end:"supplier",key:"orders",label:"询价转单订单",group:"订单履约"},
  {end:"supplier",key:"contract",label:"销售订单详情",group:"订单履约",parent:"supplier-sales"},
  {end:"supplier",key:"quote",label:"填报采购报价",group:"订单履约",parent:"inquiries"},
  {end:"platform",key:"inquiries",label:"询报价监管",page:48,group:"交易监管"},
  {end:"platform",key:"orders",label:"采购订单监管",group:"交易监管"},
  {end:"platform",key:"contract",label:"订单穿透详情",group:"交易监管",parent:"transfers"},
];
const ends = ["buyer","supplier","platform"];
for (const end of ends) {
  rfq.push({end,key:"request",label:"采购询价详情",parent:"inquiries"});
  rfq.push({end,key:"account",label:"账户安全",group:end==="supplier"?"系统设置":"账户设置"});
}
export const rfqRoutes = rfq;
export const portalRoutes = [
  {key:"home",page:1,href:"index.html"},
  {key:"goods",page:2,href:"index.html#catalogResults"},
  {key:"product",page:3,href:"index.html?product=MAT-EL-20481"},
  {key:"opportunities",page:4,href:"public.html?view=opportunities"},
  {key:"shops",page:6,href:"public.html?view=shops"},
  {key:"shop",page:7,href:"public.html?view=shop&id=supplier-east"},
  {key:"login",page:11,href:"login.html?site=b2b"}
];

export const defaultView = {buyer:"buyer-home",supplier:"seller-home",platform:"overview"};

const groupOrder = {
  buyer:["经营概况","采购交易","企业设置","资金财务","账户设置"],
  supplier:["经营概况","商品库存","订单履约","客户营销","资金财务","系统设置"],
  platform:["经营概况","交易监管","商品管理","资金财务","平台运营","系统设置","账户设置"]
};

export function availableRoutes(actor, additions = []) {
  return [...rfqRoutes,...additions].filter(route=>route.end===actor.end &&
    (!route.roles?.length || route.roles.includes(actor.role)) &&
    (!route.guard || route.guard(actor)));
}

export function routeGroups(routes) {
  const groups = new Map();
  for (const route of routes) {
    if (route.parent || route.hidden) continue;
    const group = routeGroup(route);
    const items = groups.get(group) ?? [];
    items.push(route);
    groups.set(group,items);
  }
  const order=groupOrder[routes[0]?.end]??[];
  const priority=key=>order.includes(key)?order.indexOf(key):order.length;
  return new Map([...groups].sort(([a],[b])=>priority(a)-priority(b)));
}

export const routeGroup = route => route?.group;
