export const supplierActionGroups=[
  {id:"quotes",label:"分配询价与修改、提交、撤回报价",actions:["rfq.assign","quote.save","quote.submit","quote.withdraw"]},
  {id:"pricing",label:"设置协议价格、阶梯价和可见范围",actions:["catalog.pricing.agreement.save","catalog.pricing.agreement.toggle","catalog.pricing.visibility","catalog.pricing.sku","catalog.pricing.bulk"]},
  {id:"goods",label:"新增、编辑、撤回或启停商品与物料",actions:["catalog.material.save","catalog.material.delete",
    "catalog.brand.save","catalog.merchandise.save","catalog.merchandise.withdraw","catalog.merchandise.toggle"]},
  {id:"approvals",label:"审批销售单、物料、授信与营销",actions:["trade.sale-review","trade.credit.review","trade.credit.adjust","trade.credit.freeze",
    "catalog.material.review.first","catalog.material.review.final","catalog.material.review.reject","promotion.review","campaign.review","relationship.review"]},
  {id:"fulfillment",label:"排运、发货、自提核销和积分发货",actions:["trade.freight.request","trade.freight.quote","trade.ship","trade.pickup","redemption.ship"]},
  {id:"aftersales",label:"申请、处理、验货与换修补发",actions:["trade.after.open","trade.after.review","trade.after.inspect","trade.after.reship","trade.after.cancel"]},
  {id:"refund",label:"执行交易退款",actions:["trade.after.refund"]},
  {id:"finance",label:"确认收款、对账、发票和提现",actions:["trade.verify","trade.settle.confirm","trade.settle.dispute","trade.withdraw.apply","trade.invoice.issue","trade.invoice.correct","trade.bill.verify"]},
  {id:"policy",label:"维护合作政策、营销规则、店铺和物流配置",actions:["relationship.rate","relationship.end","promotion.save","promotion.disable",
    "promotion.withdraw","campaign.apply","catalog.shop.save","catalog.shop.category.save","catalog.shop.category.delete","catalog.logistics.freight.save",
    "catalog.logistics.freight.toggle","trade.payment-policy.save","contract.template.save","contract.library.save","contract.library.delete",
    "contract.seal.save","contract.seal.toggle"]}
];
const groupsByAction=new Map(supplierActionGroups.flatMap(group=>group.actions.map(action=>[action,group.id])));

export function operationsActionAllowed(state,actor,type){
  if(actor?.end!=="supplier"||actor.role==="admin") return true;
  const group=groupsByAction.get(type);
  if(!group) return true;
  const selection=state.operations?.companyActionPermissions?.[actor.companyId]?.[actor.role];
  return !Array.isArray(selection)||selection.includes(group);
}
