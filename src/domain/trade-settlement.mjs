import {guard,required,integerCents,sum,entityId,role,own,wallet,walletLine,decision,bookReference,settlementType,PAYEE,PLATFORM_FINANCE} from "./trade-common.mjs";

const platformFinance=actor=>role(actor,"platform",PLATFORM_FINANCE);
export function settlementCandidates(state,supplierId,now=Date.now()){
  return (state.orders??[]).filter(row=>row.supplierId===supplierId && row.status==="已完成" && !row.clearingId &&
    row.paidCents>0 && settlementType(row)==="platform"&&(row.clearingEligibleAt??0)<=now&&
    !(state.trade?.aftersales??[]).some(item=>item.orderId===row.id&&!["待买家确认","已完成","已驳回","已取消"].includes(item.status)));
}
function createSettlement(state,data,actor,action,now){
  guard(platformFinance(actor),"当前账号没有清分权限。");
  const supplier=state.suppliers?.find(row=>row.id===action.supplierId);
  guard(supplier,"请选择有效供应商。");
  const from=action.from?Date.parse(action.from):0;
  const to=action.to?Date.parse(action.to)+86_400_000:Infinity;
  guard(from<to,"请选择有效清分日期范围。");
  const eligible=action.kind==="points"?[]:settlementCandidates(state,supplier.id,now).filter(row=>(row.receivedAt??row.updatedAt??now)>=from&&(row.receivedAt??row.updatedAt??now)<to);
  const orderIds=action.orderIds??eligible.map(row=>row.id);
  const rows=eligible.filter(row=>orderIds.includes(row.id));
  const points=(action.kind==="orders"?[]:state.operations?.redemptions??[]).filter(row=>row.supplierId===supplier.id && row.status==="已完成" && !row.settled && !row.clearingId &&
    row.updatedAt>=from&&row.updatedAt<to);
  guard(rows.length+points.length>0 && rows.length===new Set(orderIds).size,"没有可清分的订单，或订单已加入其他清分批次。");
  const supplierRate=state.operations?.companies?.find(row=>row.id===supplier.id&&row.end==="supplier")?.commissionBps;
  const commission=Number(supplierRate??state.rules?.commissionBps??500);
  guard(Number.isInteger(commission)&&commission>=0&&commission<=10000,"平台费率配置有误。");
  const items=rows.map(row=>{
    const amount=row.paidCents-(row.refundedCents??0);
    const fee=Math.round(amount*commission/10000);
    return {orderId:row.id,amount,fee,net:amount-fee};
  });
  for(const row of points) items.push({redemptionId:row.id,amount:row.settlementCents,fee:0,net:row.settlementCents});
  const batch={id:entityId("QF",data.clearing,now),supplierId:supplier.id,supplierName:supplier.name,items,commission,
    kind:rows.length&&points.length?"代收及积分结算":points.length?"积分兑换结算":"代收账款结算",
    grossCents:sum(items,row=>row.amount),feeCents:sum(items,row=>row.fee),netCents:sum(items,row=>row.net),
    status:"待商家对账",createdAt:now,from:action.from??"",to:action.to??"",history:[]};
  for(const row of [...rows,...points]) row.clearingId=batch.id;
  data.clearing.push(batch);
  return batch;
}
export function adjustSettlement(data,order,refundId,amount,now) {
  const batch=data.clearing.find(row=>row.id===order.clearingId);
  if(!batch) return;
  const line=batch.items.find(row=>row.orderId===order.id);
  if(!line) return;
  const gross=line.amount-amount;
  const fee=Math.round(gross*batch.commission/10000);
  const net=gross-fee;
  guard(gross>=0,"退款后的清分净额超出本单原清分金额。");
  if(batch.status==="已划转") walletLine(data,{id:refundId,supplierId:order.supplierId},"supplier",net-line.net,"清分售后冲减",now);
  line.amount=gross;line.fee=fee;line.net=net;
  batch.grossCents=sum(batch.items,item=>item.amount);
  batch.feeCents=sum(batch.items,item=>item.fee);
  batch.netCents=sum(batch.items,item=>item.net);
  batch.history.push({event:"售后冲减",reference:refundId,at:now});
  if(batch.status==="待平台划转") batch.status="待商家对账";
}
function settle(state,data,actor,action,now) {
  if(action.type==="trade.settle.create") return createSettlement(state,data,actor,action,now);
  const batch=data.clearing.find(row=>row.id===action.id);
  guard(batch,"清分批次不存在。");
  if(action.type==="trade.settle.confirm"){
    guard(own(actor,"supplier",PAYEE,batch.supplierId)&&batch.status==="待商家对账","当前账号没有对账权限或批次已确认。");
    batch.status="待平台划转";batch.confirmedAt=now;
  } else if(action.type==="trade.settle.dispute"){
    guard(own(actor,"supplier",PAYEE,batch.supplierId)&&batch.status==="待商家对账","不能提出对账异议。");
    batch.dispute=required(action.reason,"对账异议");batch.status="待平台复核";
  } else if(action.type==="trade.settle.reconcile"){
    guard(platformFinance(actor)&&batch.status==="待平台复核","当前批次不在复核状态。");
    batch.resolution=required(action.reason,"复核结论");batch.status="待商家对账";
  } else if(action.type==="trade.settle.transfer"){
    guard(platformFinance(actor)&&batch.status==="待平台划转","当前账号没有划转权限或批次尚未对账。");
    walletLine(data,batch,"supplier",batch.netCents,"清分划转",now);
    for(const item of batch.items.filter(row=>row.redemptionId)){
      const redemption=state.operations.redemptions.find(row=>row.id===item.redemptionId);
      redemption.settled=true;
    }
    batch.status="已划转";batch.transferredAt=now;
  } else throw Error("未知清分操作。");
  batch.history.push({event:batch.status,actor:actor.name??actor.id,at:now});
  return batch;
}
function withdraw(data,actor,action,now) {
  if(action.type==="trade.withdraw.apply"){
    guard(role(actor,"supplier",PAYEE),"当前账号没有提现申请权限。");
    const amount=integerCents(action.amount,"提现金额");
    const row={id:entityId("TX",data.withdrawals,now),supplierId:actor.companyId,supplierName:actor.companyName,
      amount,bank:required(action.bank,"开户银行"),account:required(action.account,"银行账号"),beneficiary:required(action.beneficiary,"账户名称"),
      status:"待平台审核",memo:typeof action.memo==="string"?action.memo.trim().slice(0,300):"",createdAt:now};
    guard(/^\d{6,32}$/.test(row.account),"银行账号须填写 6 至 32 位数字。");
    const balance=walletLine(data,row,"supplier",-amount,"提现冻结",now);
    balance.frozen+=amount;
    data.withdrawals.push(row);return row;
  }
  const row=data.withdrawals.find(item=>item.id===action.id);
  guard(row && platformFinance(actor),"当前账号没有该提现的审核或出纳权限。");
  const account=wallet(data,row.supplierId,"supplier");
  guard(account.frozen>=row.amount,"提现冻结金额异常或已处理。");
  if(action.type==="trade.withdraw.review"){
    guard(row.status==="待平台审核","当前提现单无需审核。");
    row.reason=decision(action);row.reviewer=actor.id;row.reviewedAt=now;
    row.status=action.passed?"待出纳打款":"已驳回";
    if(!action.passed) {
      account.frozen-=row.amount;
      walletLine(data,row,"supplier",row.amount,"提现驳回解冻",now);
    }
    return row;
  }
  guard(action.type==="trade.withdraw.transfer" && row.status==="待出纳打款" && row.reviewer!==actor.id,"提现单须由不同的审核人与出纳处理。");
  row.reference=bookReference(data,action.reference,row.id);
  account.frozen-=row.amount;
  row.status="已打款";row.paidAt=now;row.cashier=actor.id;
  return row;
}
export function settlementCommand(state,data,actor,action,now) {
  return action.type.startsWith("trade.settle.") ? settle(state,data,actor,action,now):withdraw(data,actor,action,now);
}
