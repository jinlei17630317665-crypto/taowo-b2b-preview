import {guard,text,required,role,own,sees,BUY,SELL,CASH,SHIP,RECEIVE,PAYEE,PLATFORM_FINANCE,tradeState,accessibleOrder,
  wallet,bookReference,logOrder,decision,isDeliveryReady,settlementType,entityId,paymentAllowed,walletLine,supplierOrderVisible,day,documentAttachment} from "./trade-common.mjs";
import {pay,verifyTransfer,fundingCommand} from "./trade-funding.mjs";
import {checkoutQuote,createCheckout,readyForPayment,resubmitCheckout,paymentLabels,collectionLabels,checkoutSource} from "./trade-checkout.mjs";
import {aftersalesCommand,tradeLineLimits,estimateAftersales} from "./trade-aftersales.mjs";
import {settlementCommand,adjustSettlement,settlementCandidates} from "./trade-settlement.mjs";
import {releaseInventory,shipInventory} from "./catalog-inventory.mjs";
import {returnCheckoutAssets,rewardOrderPoints,assertCleanContent,initializeOperations,approverMatches} from "./operations.mjs";
import {buyerFinanceProfiles} from "./trade-profiles.mjs";
export {checkoutQuote,paymentLabels,collectionLabels,checkoutSource,tradeLineLimits,estimateAftersales,settlementCandidates};
export {invoiceFree} from "./trade-funding.mjs";
export {isDeliveryReady,settlementType,availableCredit} from "./trade-common.mjs";

const approvalRoles={"待一级审核":"approver1","待二级审核":"approver2"};
function approve(state,data,actor,action,order,now){
  if (action.type==="trade.resubmit"){
    guard(own(actor,"buyer",BUY,order.buyerId)&&["待提交","审核驳回","商家驳回"].includes(order.status),"当前账号不能提交该订单。");
    resubmitCheckout(state,data,actor,action,order,now);
    return;
  }
  const approver=approvalRoles[order.status];
  guard(approver && own(actor,"buyer",[approver],order.buyerId),"当前账号没有本级订单审批权限。");
  const reason=decision(action);
  (order.approvalSteps??=[]).push({status:order.status,approver:actor.name??actor.id,reason,passed:action.passed,at:now});
  if(!action.passed) {
    order.status="审核驳回";order.rejectReason=reason;
  } else if(approver==="approver1" && order.approvalLevels>=2) order.status="待二级审核";
  else if(order.salesLevels) order.status="待商家初审";
  else readyForPayment(state,data,order,now);
}
function sellerApprove(state,data,actor,action,order,now){
  guard(own(actor,"supplier",["admin","manager","sales"],order.supplierId)&&
    (order.status==="待商家初审"||order.status==="待商家复核"&&actor.id!==order.firstSellerReviewer&&["admin","manager"].includes(actor.role)),
    "当前账号没有该销售审批节点权限。");
  guard(approverMatches(order,actor.role,order.status==="待商家复核"),"当前岗位无法审核此节点。");
  const reason=decision(action);
  if(!action.passed) {
    order.status="商家驳回";order.rejectReason=reason;
  } else if(order.status==="待商家初审"&&order.salesLevels>=2) {
    order.status="待商家复核";order.firstSellerReviewer=actor.id;
  } else readyForPayment(state,data,order,now);
  logOrder(order,action.passed?"商家审批通过":"商家审批驳回",actor,now,reason);
}
function cancel(state,data,actor,action,order,now){
  const paidTransfer=order.payment==="transfer"&&order.paidCents>0;
  const permitted=paidTransfer?(settlementType(order)==="supplier"?own(actor,"supplier",PAYEE,order.supplierId):role(actor,"platform",PLATFORM_FINANCE)):
    own(actor,"buyer",BUY,order.buyerId)||own(actor,"supplier",SELL,order.supplierId)||role(actor,"platform",["operator","superadmin"]);
  guard(permitted,"当前账号没有取消权限。");
  guard(["待提交","待支付","待一级审核","待二级审核","审核驳回","待商家初审","待商家复核","商家驳回","待确认电子合同","待确认支付结果","待发货","待自提核销"].includes(order.status),"已履约订单须通过售后处理。");
  const reason=required(action.reason,"取消原因");
  if(order.paidCents>0) {
    guard(!data.invoices.some(item=>item.orderId===order.id&&["已开票","已寄出"].includes(item.status)),"已开票订单需先更正发票。");
    if(paidTransfer){
      order.cancelRefundReference=bookReference(data,action.reference,order.id+"/refund");
    } else if(order.payment==="credit"){
      const bill=data.bills.find(row=>row.orderId===order.id);
      const credit=data.credits.find(row=>row.id===bill?.creditId);
      guard(credit && bill && credit.used>=bill.remaining,"账期订单未生成有效账单。");
      guard(bill.proof?.status!=="待核验","请先核对已提交的还款凭证。");
      credit.used-=bill.remaining;bill.offset+=bill.remaining;bill.remaining=0;bill.status="已结清";
      if(order.creditPaidCents>0)walletLine(data,order,"buyer",order.creditPaidCents,"取消订单退回还款",now);
      order.creditPaidCents=0;
    } else walletLine(data,order,"buyer",order.paidCents,"取消退回余额",now);
    order.refundedCents=order.paidCents;
    for(const invoice of data.invoices.filter(item=>item.orderId===order.id&&item.status==="待开票")){
      invoice.status="已驳回";invoice.reason="订单已取消，无法开票。";
    }
  }
  if(order.stockReserved) for(const line of order.lines) if(line.skuCode)
    releaseInventory(state,order.supplierId,line.skuCode,line.qty,order.id);
  order.stockReserved=false;
  returnCheckoutAssets(state,order.id,now);
  if(order.proof?.status==="待核验") order.proof={...order.proof,status:"已取消",reason};
  if(order.contract && order.contract.status!=="双方已签署生效") order.contract.status="订单已取消";
  if(!supplierOrderVisible(order))order.internalOnly=true;
  order.status="已取消";order.cancelReason=reason;
  logOrder(order,"取消订单",actor,now,reason);
}
function delivery(state,actor,action,order,now){
  guard(own(actor,"supplier",SHIP,order.supplierId),"当前账号没有发货或核销权限。");
  guard(isDeliveryReady(order),"只有已付款且待发货或待自提的订单才能履约。");
  const pickup=action.type==="trade.pickup";
  guard(pickup===(order.fulfillment==="pickup"),"提交的履约方式与订单约定不符。");
  let delivery;
  if(pickup) {
    const code=required(action.code,"自提核销码");
    guard(order.pickupCode===code,"自提核销码不正确。");
    delivery={pickupId:order.pickup?.id,pickupName:order.pickup?.name,recipient:text(action.recipient),at:now};
  } else delivery={carrier:required(action.carrier,"承运商"),tracking:required(action.tracking,"物流单号"),
    warehouseId:text(action.warehouseId),at:now};
  if(order.freightDispatch) {
    guard(!pickup&&order.freightDispatch.status==="已确认承运","大宗运输报价未确认，暂不能创建正式运单。");
    delivery.carrier=order.freightDispatch.carrier;
    order.freightDispatch.status="已生成运单";
    order.freightDispatch.tracking=delivery.tracking;
  }
  if(order.stockReserved) for(const line of order.lines) if(line.skuCode)
    shipInventory(state,order.supplierId,line.skuCode,line.qty,order.id,delivery.warehouseId||undefined,now);
  order.stockReserved=false;
  order.delivery=delivery;
  order.status=pickup?"已完成":"待确认收货";
  if(pickup)completeReceipt(state,order,now);
  else order.automaticReceiptAt=now+(state.rules?.receiveDays??7)*day;
  logOrder(order,pickup?"自提核销":"登记发货",actor,now,pickup?delivery.pickupName:delivery.tracking);
}
function completeReceipt(state,order,now) {
  order.status="已完成";
  order.receivedAt=now;
  order.afterSalesUntil=now+(state.rules?.afterSalesDays??15)*day;
  order.clearingEligibleAt=now+(state.rules?.clearingDays??0)*day;
  rewardOrderPoints(state,order,now);
}
function due(state,order,now){
  if(order.status==="待支付"&&!order.paidCents&&order.proof?.status!=="待核验"){
    const opened=order.contract?.buyerSignedAt??order.updatedAt??order.createdAt;
    const deadline=order.paymentDueAt??(opened?opened+(state.rules?.unpaidHours??24)*3_600_000:Infinity);
    if(deadline<=now)return "cancel";
  }
  if(order.status==="待确认收货"&&order.delivery?.at){
    const deadline=order.automaticReceiptAt??order.delivery.at+(state.rules?.receiveDays??7)*day;
    if(deadline<=now)return "receive";
  }
  return "";
}
export function tradeDeadlineDue(state,now=Date.now()) {
  return (state.orders??[]).some(order=>due(state,order,now));
}
export function advanceTradeDeadlines(state,now=Date.now()){
  const rows=(state.orders??[]).map(order=>[order,due(state,order,now)]).filter(([,next])=>next);
  if(!rows.length)return [];
  const system={id:"system",name:"系统",end:"platform",role:"superadmin",companyId:"platform"};
  const data=tradeState(state);
  for(const [order,next] of rows){
    if(next==="cancel")cancel(state,data,system,{reason:"未在付款期限内完成付款"},order,now);
    else {completeReceipt(state,order,now);logOrder(order,"到期自动确认收货",system,now);}
  }
  return rows.map(([row])=>row.id);
}
function freightDispatch(actor,action,order,now){
  guard(own(actor,"supplier",SHIP,order.supplierId)&&isDeliveryReady(order)&&order.fulfillment!=="pickup","当前账号或订单无物流派单权限。");
  if(action.type==="trade.freight.request"){
    guard(!order.freightDispatch,"该订单已提交承运询价。");
    order.freightDispatch={status:"待承运报价",note:required(action.note,"运输货物及交付要求"),createdAt:now};
  }else if(action.type==="trade.freight.quote"){
    guard(order.freightDispatch?.status==="待承运报价","当前派单不在报价阶段。");
    const cents=Number(action.amount);
    guard(Number.isSafeInteger(cents)&&cents>0,"请输入有效承运报价。");
    Object.assign(order.freightDispatch,{status:"待确认承运",carrier:required(action.carrier,"承运企业"),amount:cents,quotedAt:now});
  }else{
    guard(order.freightDispatch?.status==="待确认承运","该报价暂不能确认承运。");
    order.freightDispatch.status="已确认承运";order.freightDispatch.confirmedAt=now;
  }
  logOrder(order,order.freightDispatch.status,actor,now);
}
function review(state,data,actor,action,order,now){
  guard(own(actor,"buyer",BUY,order.buyerId)&&order.status==="已完成","当前账号或订单无法发布采购评价。");
  guard(!data.reviews.some(row=>row.orderId===order.id),"订单已评价。");
  const ratings=Object.fromEntries(["quality","delivery","service"].map(key=>[key,Number(action[key]??action.stars)]));
  const stars=Math.round(Object.values(ratings).reduce((sum,value)=>sum+value,0)/3);
  const body=required(action.body,"采购评价");
  guard(Object.values(ratings).every(value=>Number.isInteger(value)&&value>=1&&value<=5),"请选择 1 至 5 星评价。");
  assertCleanContent(state,body);
  const entry={id:entityId("PJ",data.reviews,now),orderId:order.id,buyerId:order.buyerId,supplierId:order.supplierId,
    stars,ratings,body,status:"已发布",at:now,buyerName:order.buyerName,supplierName:order.supplierName,
    productNames:order.lines.map(line=>line.name),productCodes:order.lines.map(line=>line.productCode).filter(Boolean)};
  data.reviews.push(entry);order.reviewId=entry.id;return entry;
}
export function executeTrade(state,actor,action,now=Date.now()){
  guard(actor?.companyId && actor?.id,"请先登录当前业务端。");
  state.orders??=[];
  const data=tradeState(state);
  if(["trade.cart.remove","trade.cart.favorite","trade.cart.cleanup","trade.cart.remove-selected"].includes(action.type)){
    guard(role(actor,"buyer",BUY),"当前账号没有进货单操作权限。");
    state.carts??={};
    const cart=state.carts?.[actor.companyId]??[];
    const current=cart.find(row=>row.skuCode===action.id);
    if(action.type==="trade.cart.cleanup"){
      const source=checkoutSource(state,actor,now);
      state.carts[actor.companyId]=cart.filter(item=>source.some(product=>product.code===item.productCode&&
        product.skus.some(sku=>sku.code===item.skuCode&&sku.stock>=sku.moq)));
      return {removed:cart.length-state.carts[actor.companyId].length};
    }
    const selected=action.type==="trade.cart.remove-selected"?action.skuCodes??[]:[current?.skuCode];
    guard(selected.some(code=>cart.some(row=>row.skuCode===code)),"请选择进货单内需要移除的商品。");
    if(action.type==="trade.cart.favorite"){
      const saved=initializeOperations(state,now).saved[actor.companyId]??={products:[],shops:[],categories:[]};
      saved.products??=[];
      if(!saved.products.includes(current.productCode))saved.products.push(current.productCode);
    }
    state.carts[actor.companyId]=cart.filter(row=>!selected.includes(row.skuCode));
    return {skuCode:action.id};
  }
  if(action.type==="trade.review.moderate"){
    const row=data.reviews.find(item=>item.id===action.id);
    guard(row&&role(actor,"platform",["superadmin","operator"]),"当前账号没有评价监管权限。");
    row.reason=required(action.reason,"处理依据");
    row.status=action.passed?"已发布":"已屏蔽";
    row.moderatedAt=now;row.moderator=actor.id;return row;
  }
  if(["trade.checkout","trade.deputy"].includes(action.type)) return createCheckout(state,data,actor,action,now);
  const order=action.orderId?accessibleOrder(state,actor,action.orderId):undefined;
  guard(!order||actor.end!=="supplier"||supplierOrderVisible(order),"当前订单尚未向供应商发布。");
  if(action.type.startsWith("trade.after.")) {
    const row=aftersalesCommand(state,data,actor,action,order,now);
    if(action.type==="trade.after.refund") adjustSettlement(data,state.orders.find(item=>item.id===row.orderId),row.id,row.amount,now);
    return row;
  }
  if(action.type.startsWith("trade.freight.")){
    guard(order,"请选择订单。");
    freightDispatch(actor,action,order,now);return order;
  }
  if(action.type.startsWith("trade.settle.")||action.type.startsWith("trade.withdraw.")) return settlementCommand(state,data,actor,action,now);
  const funding=fundingCommand(state,data,actor,action,order,now);
  if(funding!==undefined) return funding;
  guard(order,"请选择订单。");
  switch(action.type){
    case "trade.approve":
    case "trade.resubmit":approve(state,data,actor,action,order,now);break;
    case "trade.sale-review":sellerApprove(state,data,actor,action,order,now);break;
    case "trade.cancel":cancel(state,data,actor,action,order,now);break;
    case "trade.pay":
      guard(due(state,order,now)!=="cancel","订单已超过付款期限。");
      guard(paymentAllowed(state,order.supplierId,order.buyerId,order.payment),"供应商未开放该付款方式。");
      if(order.payment==="online") guard(state.rules?.platformCollect!==false,"平台代收通道已关闭。");
      if(order.payment==="credit") guard(state.rules?.creditEnabled!==false,"账期结算通道已关闭。");
      pay(data,order,actor,now);
      if(order.fulfillment==="pickup") order.pickupCode=String(100000+(now%900000));
      logOrder(order,"确认付款",actor,now);
      break;
    case "trade.proof":
      guard(due(state,order,now)!=="cancel","订单已超过付款期限。");
      guard(paymentAllowed(state,order.supplierId,order.buyerId,"transfer"),"供应商未开放线下付款。");
      guard(own(actor,"buyer",CASH,order.buyerId),"当前账号没有提交付款凭证权限。");
      guard(order.payment==="transfer" && order.status==="待支付","当前订单不接受转账凭证。");
      if(settlementType(order)==="supplier") guard(state.rules?.directCollect!==false,"供应商直收通道已关闭。");
      else guard(state.rules?.platformCollect!==false,"平台代收通道已关闭。");
      {
        const bank=action.bankId?buyerFinanceProfiles(state,order.buyerId).banks.find(row=>row.id===action.bankId):null;
        guard(!action.bankId||bank,"所选企业付款账户不属于本企业。");
        order.proof={reference:bookReference(data,action.reference,order.id),memo:text(action.memo),filename:text(action.filename),
          document:documentAttachment(action.document),status:"待核验",submittedAt:now,
          bank:bank?{bank:bank.bank,beneficiary:bank.beneficiary,lastDigits:bank.account.slice(-4)}:null};
      }
      (order.proofHistory??=[]).push({...order.proof,document:undefined});
      order.status="待确认支付结果";
      logOrder(order,"上传转账凭证",actor,now,order.proof.reference);
      break;
    case "trade.verify":
      verifyTransfer(data,order,actor,action,now);
      if(!action.passed)order.paymentDueAt=now+(state.rules?.unpaidHours??24)*3_600_000;
      if(action.passed && order.fulfillment==="pickup") order.pickupCode=String(100000+(now%900000));
      (order.proofHistory??=[]).push({...order.proof,document:undefined});
      logOrder(order,action.passed?"确认转账到账":"驳回转账凭证",actor,now,order.proof.reason);
      break;
    case "trade.ship":
    case "trade.pickup":delivery(state,actor,action,order,now);break;
    case "trade.receive":
      guard(own(actor,"buyer",RECEIVE,order.buyerId)&&order.status==="待确认收货","当前账号或订单状态无法确认收货。");
      completeReceipt(state,order,now);
      logOrder(order,"确认收货",actor,now);
      break;
    case "trade.review":return review(state,data,actor,action,order,now);
    default:throw Error("未知交易指令。");
  }
  return order;
}
export function readTrade(state,actor){
  const view=tradeState({trade:structuredClone(state.trade??{})});
  const empty={orders:[],credits:[],bills:[],aftersales:[],invoices:[],clearing:[],withdrawals:[],topups:[],ledger:[],wallets:[],reviews:[]};
  if(!actor?.companyId) return empty;
  const visible=row=>sees(actor,row);
  const company=row=>actor.end==="platform"||row.companyId===actor.companyId;
  if(actor.end!=="platform") wallet(view,actor.companyId,actor.end);
  return {...empty,orders:(state.orders??[]).filter(row=>visible(row)&&(actor.end!=="supplier"||supplierOrderVisible(row))),
    credits:view.credits.filter(row=>visible(row)&&(actor.end!=="supplier"||row.status!=="待提交")),
    bills:view.bills.filter(visible).map(row=>({...row,status:row.status==="待还款"&&row.dueAt<Date.now()?"已逾期":row.status})),
    aftersales:view.aftersales.filter(visible),invoices:view.invoices.filter(visible),clearing:view.clearing.filter(visible),
    withdrawals:view.withdrawals.filter(visible),topups:view.topups.filter(visible),ledger:view.ledger.filter(company),wallets:Object.values(view.wallets).filter(company),
    reviews:view.reviews.filter(visible)};
}
