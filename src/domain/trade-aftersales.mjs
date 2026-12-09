import {guard,text,required,entityId,decision,own,role,sees,walletLine,settlementType,BUY,SELL,PLATFORM_FINANCE,invoiceCash,logOrder,sum,day,bookReference,documentAttachment} from "./trade-common.mjs";
import {receiveInventory} from "./catalog-inventory.mjs";
import {approverMatches,operationApprovers,operationsLevel} from "./operations.mjs";
import {addressOptions} from "./catalog-logistics.mjs";

const openStates=["已完成","待确认收货","已发货"];
const platformRoles=["operator","finance","superadmin"];
const kinds=["退款","退货退款","换货","维修"];
const refundableKinds=["退款","退货退款"];
export function tradeLineLimits(data,order){
  const cases=data.aftersales.filter(row=>row.orderId===order.id&&!["已驳回","已取消","已关闭"].includes(row.status));
  return (order.lines??[]).map((line,index)=>{
    const id=line.id??String(index);
    const taken=cases.flatMap(row=>row.lines).filter(row=>row.lineId===id).reduce((count,row)=>count+row.qty,0);
    return {...line,id,available:Math.max(0,line.qty-taken)};
  });
}
export function estimateAftersales(data,order,kind,selections){
  guard(order&&kinds.includes(kind),"请选择有效售后类型。");
  const available=tradeLineLimits(data,order);
  guard(selections.length>0 && new Set(selections.map(row=>row.lineId)).size===selections.length,"请选择待处理的商品及数量。");
  const gross=sum(available,line=>line.amountCents??line.qty*line.unitPrice);
  const net=Math.max(0,order.totalCents-(order.freightCents??order.freight??0));
  const lines=selections.map(({lineId,qty})=>{
    const line=available.find(row=>row.id===lineId);
    const units=Number(qty);
    guard(line && Number.isSafeInteger(units) && units>0 && units<=line.available,"售后数量超出所选商品剩余上限。");
    const lineGross=line.amountCents??line.qty*line.unitPrice;
    const consumed=line.qty-line.available;
    const share=ordered=>Math.floor(lineGross*ordered*net/line.qty/Math.max(1,gross));
    const amount=refundableKinds.includes(kind)?share(consumed+units)-share(consumed):0;
    return {lineId,skuCode:line.skuCode,name:line.name,spec:line.spec,qty:units,amount};
  });
  const amount=sum(lines,line=>line.amount);
  const reserved=sum(data.aftersales.filter(row=>row.orderId===order.id&&!["已驳回","已取消","已关闭","待买家确认","已完成"].includes(row.status)),row=>row.amount);
  guard(amount<=order.paidCents-(order.refundedCents??0)-reserved,"申请金额超过订单剩余可退款金额。");
  return {lines,amount};
}
function open(data,actor,action,order,now,state){
  guard(order && (own(actor,"buyer",BUY,order.buyerId)||own(actor,"supplier",SELL,order.supplierId)),"当前账号没有该订单的售后申请权限。");
  const maxDays=Number(state.rules?.afterSalesDays??30);
  guard(openStates.includes(order.status) && order.paidCents>0 &&
    (!order.receivedAt||now<=(order.afterSalesUntil??order.receivedAt+maxDays*day)),"订单未达到售后申请条件或已超过售后期限。");
  const reason=required(action.reason,"申请原因");
  const {lines,amount}=estimateAftersales(data,order,action.kind,action.lines??[]);
  const row={id:entityId("SH",data.aftersales,now),orderId:order.id,buyerId:order.buyerId,supplierId:order.supplierId,
    buyerName:order.buyerName,supplierName:order.supplierName,kind:action.kind,lines,amount,reason,
    status:"待商家审核",reviewLevels:operationsLevel(state,order.supplierId,"afterSales",amount)??1,
    reviewerRoles:operationApprovers(state,order.supplierId,"afterSales"),
    evidence:text(action.evidence),document:documentAttachment(action.document),createdAt:now,history:[]};
  if(row.reviewLevels===0) {
    row.status=row.kind==="退款"?"待退款":"待买家退回";
    if(row.status==="待买家退回") setReturnAddress(state,row);
    row.reviewReason="按企业已发布的审批规则免审通过";
  }
  data.aftersales.push(row);
  return row;
}
function setReturnAddress(state,row,id){
  const addresses=addressOptions(state,row.supplierId,"退货地址");
  const address=(id?addresses.find(item=>item.id===id):addresses[0])??
    state.catalogWarehouses?.find(item=>item.supplierId===row.supplierId&&item.active);
  if(address) row.returnAddress={address:address.address,contact:address.contact,phone:address.phone};
}
function refund(data,row,order,actor,now){
  const credited=order.payment==="credit";
  const bill=credited&&data.bills.find(item=>item.orderId===order.id);
  const offset=bill ? Math.min(bill.remaining,row.amount):0;
  const cash=row.amount-offset;
  const cashAfter=Math.max(0,invoiceCash(order)-cash);
  const invoiced=sum(data.invoices.filter(item=>item.orderId===order.id&&["已开票","已寄出"].includes(item.status)),item=>item.amount);
  guard(invoiced<=cashAfter,"已开票金额大于退款后的净实付，请先更正发票。");
  for(const invoice of data.invoices.filter(item=>item.orderId===order.id&&item.status==="待开票")) {
    invoice.status="已驳回";
    invoice.reason="订单发生退款，请按退款后的净实付重新申请。";
  }
  guard(row.amount<=order.paidCents-(order.refundedCents??0),"退款不得超过剩余实付。");
  if(bill && offset) {
    const credit=data.credits.find(item=>item.id===bill.creditId);
    guard(credit && credit.used>=offset,"无法核销授信差额。");
    credit.used-=offset;bill.remaining-=offset;bill.offset+=offset;
    if(bill.remaining===0 && bill.proof?.status==="待核验"){
      bill.proof.status="已驳回";bill.proof.reason="售后冲减后账单已结清。";
    }
    bill.status=bill.remaining===0?"已结清":bill.proof?.status==="待核验"?"待商家核销":"待还款";
  }
  if(cash && (order.payment==="online" || credited)) walletLine(data,order,"buyer",cash,"售后退款",now);
  if(credited) order.creditPaidCents=cashAfter;
  order.refundedCents=(order.refundedCents??0)+row.amount;
  order.refunds??=[];
  order.refunds.push({id:row.id,amount:row.amount,cash,creditOffset:offset,at:now});
  row.refund={cash,creditOffset:offset,method:credited?"账期冲减或余额退回":order.payment==="transfer"?"原对公账户":"企业余额",at:now};
  row.status="待买家确认";
  logOrder(order,"售后退款",actor,now,row.id);
}
export function aftersalesCommand(state,data,actor,action,order,now){
  if(action.type==="trade.after.open") return open(data,actor,action,order,now,state);
  const row=data.aftersales.find(item=>item.id===action.id);
  guard(row && sees(actor,row),"售后单不存在或没有权限。");
  order=state.orders.find(item=>item.id===row.orderId);
  const buyer=own(actor,"buyer",BUY,row.buyerId);
  const seller=own(actor,"supplier",SELL,row.supplierId);
  const platform=role(actor,"platform",platformRoles);
  const platformMoney=role(actor,"platform",PLATFORM_FINANCE);
  let detail="";
  switch(action.type){
    case "trade.after.review": {
      const second=row.status==="待商家复核";
      guard(seller && (row.status==="待商家审核"||second&&row.firstReviewer!==actor.id&&["manager","admin"].includes(actor.role)),
        "当前账号没有售后审核权限或该单已处理。");
      guard(approverMatches(row,actor.role,second),"当前岗位无法审核此节点。");
      detail=decision(action);
      if(action.passed && !second && row.reviewLevels>1) {
        row.firstReviewer=actor.id;row.status="待商家复核";
      } else row.status=action.passed ? row.kind==="退款"?"待退款":"待买家退回" : "已驳回";
      if(row.status==="待买家退回"){
        setReturnAddress(state,row,action.returnAddressId);
      }
      row.reviewReason=detail;
      break;
    }
    case "trade.after.return":
      guard(buyer && row.status==="待买家退回","当前售后单不能登记买家退货。");
      row.returnShipment={carrier:required(action.carrier,"承运商"),tracking:required(action.tracking,"退货单号"),at:now};
      row.status="待验收";
      break;
    case "trade.after.inspect":
      guard(seller && row.status==="待验收","当前账号没有验收权限或该单不在待验收状态。");
      detail=decision(action);
      row.status=action.passed ? refundableKinds.includes(row.kind)?"待退款":"待商家处理" : "待复核";
      row.inspection={passed:action.passed,reason:detail,at:now};
      if(action.passed && row.kind==="退货退款") for(const line of row.lines)
        if(line.skuCode) receiveInventory(state,row.supplierId,line.skuCode,line.qty,row.orderId,undefined,now);
      break;
    case "trade.after.arbitrate":
      guard(platform && ["待复核","待商家审核","待退款"].includes(row.status),"当前售后单无法执行平台仲裁。");
      detail=required(action.reason,"仲裁依据");
      decision(action);
      row.status=action.passed?(row.kind==="退款"?"待退款":row.inspection?.passed?
        refundableKinds.includes(row.kind)?"待退款":"待商家处理":"待买家退回"):"已驳回";
      row.arbitration={passed:action.passed,reason:detail,at:now};
      break;
    case "trade.after.refund":
      guard(row.status==="待退款" && (settlementType(order)==="platform"?platformMoney:seller),"当前账号没有此退款权限或退款已处理。");
      if(order.payment==="transfer") detail=bookReference(data,action.reference,row.id);
      refund(data,row,order,actor,now);
      break;
    case "trade.after.reship":
      guard(seller && row.status==="待商家处理","当前售后单不能登记补发。");
      row.replacement={carrier:required(action.carrier,"承运商"),tracking:required(action.tracking,"补发单号"),at:now};
      row.status="待买家确认";
      break;
    case "trade.after.confirm":
      guard(buyer && row.status==="待买家确认","当前账号无法确认此售后结果。");
      row.status="已完成";row.closedAt=now;
      break;
    case "trade.after.cancel":
      guard(buyer && ["待商家审核","待买家退回","已驳回"].includes(row.status),"当前售后状态不能撤回。");
      row.status="已取消";row.closedAt=now;
      break;
    default:throw Error("未知售后操作。");
  }
  row.history.push({event:row.status,actor:actor.name??actor.id,detail,at:now});
  row.updatedAt=now;
  return row;
}
