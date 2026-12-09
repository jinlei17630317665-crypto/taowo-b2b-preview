import {day,guard,text,required,integerCents,sum,entityId,role,own,availableCredit,creditFor,walletLine,bookReference,decision,CASH,PAYEE,PLATFORM_FINANCE,settlementType,invoiceCash} from "./trade-common.mjs";
import {invoiceTypes,scopedInvoiceTitle,recordBuyerFinance,buyerFinanceProfiles} from "./trade-profiles.mjs";

export function pay(data,order,actor,now) {
  guard(own(actor,"buyer",CASH,order.buyerId),"当前账号没有付款权限。");
  guard(order.status==="待支付","当前订单不能付款。");
  guard(order.payment!=="transfer","请上传对公转账凭证。");
  if(order.payment==="credit") {
    const credit=creditFor(data,order.buyerId,order.supplierId,now);
    guard(availableCredit(credit,now)>=order.totalCents,"商家可用授信额度不足或已冻结。");
    credit.used+=order.totalCents;
    const bill={id:entityId("ZD",data.bills,now),orderId:order.id,buyerId:order.buyerId,supplierId:order.supplierId,
       creditId:credit.id,status:"待还款",original:order.totalCents,remaining:order.totalCents,offset:0,repaid:0,dueAt:now+credit.days*day,records:[]};
    data.bills.push(bill);
    order.billId=bill.id;
  } else walletLine(data,order,"buyer",-order.totalCents,"采购消费",now);
  activateOrderPayment(order,now);
}
export function activateOrderPayment(order,now) {
  order.paidCents=order.totalCents;
  order.paidAt=now;
  order.status=order.fulfillment==="pickup" ? "待自提核销" : "待发货";
}
export function verifyTransfer(data,order,actor,action,now) {
  const direct=settlementType(order)==="supplier";
  guard(direct ? own(actor,"supplier",PAYEE,order.supplierId) : role(actor,"platform",PLATFORM_FINANCE),"当前账号无权核验本单收款。");
  guard(order.status==="待确认支付结果" && order.proof?.status==="待核验","当前水单无需核验。");
  const reason=decision(action);
  const matched=action.matchedCents==null ? order.totalCents : integerCents(action.matchedCents,"已到账金额");
  guard(!action.passed || matched===order.totalCents,"到账金额须与订单实付一致。");
  Object.assign(order.proof,{status:action.passed?"已确认到账":"已驳回",reason,handledAt:now,handledBy:actor.name??actor.id});
  if(action.passed) activateOrderPayment(order,now);
  else order.status="待支付";
}
function creditCommand(state,data,actor,action,now) {
  if(action.type==="trade.credit.apply"||action.type==="trade.credit.resubmit") {
    guard(role(actor,"buyer",CASH),"当前账号没有授信申请权限。");
    const prior=action.type==="trade.credit.resubmit"?data.credits.find(row=>row.id===action.id&&row.buyerId===actor.companyId&&["待提交","已驳回"].includes(row.status)):null;
    guard(action.type!=="trade.credit.resubmit"||prior,"该授信申请无权修改或当前状态不允许重提。");
    const supplier=(state.suppliers??[]).find(row=>row.id===(prior?.supplierId??action.supplierId));
    guard(supplier,"请选择供应商。");
    const amount=integerCents(action.amount,"申请额度");
    const days=Number(action.days);
    guard(Number.isInteger(days)&&days>=1&&days<=180,"账期须为 1 至 180 天。");
    const duplicate=data.credits.some(row=>row!==prior&&row.buyerId===actor.companyId&&row.supplierId===supplier.id&&
      (row.status.startsWith("待")||row.status==="已生效"&&row.validUntil>now));
    guard(!duplicate,"该供应商已有授信申请或生效额度。");
    const saved={id:prior?.id??entityId("SX",data.credits,now),buyerId:actor.companyId,buyerName:actor.companyName,supplierId:supplier.id,supplierName:supplier.name,
      status:action.draft===true?"待提交":"待销售初审",requested:amount,limit:0,used:0,days,reason:required(action.reason,"申请用途"),
      annualRevenue:text(action.annualRevenue),monthlyPurchases:text(action.monthlyPurchases),guarantee:text(action.guarantee),
      previousReviews:[...(prior?.previousReviews??[]),...(prior?.history??[])],history:[],createdAt:prior?.createdAt??now,updatedAt:now};
    if(prior)Object.assign(prior,saved);
    else data.credits.push(saved);
    return saved;
  }
  const row=data.credits.find(item=>item.id===action.id);
  guard(row && own(actor,"supplier",["admin","manager","sales","finance"],row.supplierId),"当前账号没有这笔授信的处理权限。");
  if(action.type==="trade.credit.freeze") {
    guard(own(actor,"supplier",PAYEE,row.supplierId)&&row.status==="已生效","当前账号或授信状态无法执行冻结操作。");
    const reason=required(action.reason,"额度冻结或恢复原因");
    row.frozen=action.frozen!==false;
    (row.changes??=[]).push({actor:actor.name??actor.id,kind:row.frozen?"冻结额度":"恢复额度",reason,at:now});
    return row;
  }
  if(action.type==="trade.credit.adjust"){
    guard(own(actor,"supplier",PAYEE,row.supplierId)&&row.status==="已生效","当前账号或授信状态无法执行调额。");
    const limit=integerCents(action.limit,"调整后额度");
    const extension=Number(action.days??0);
    const reason=required(action.reason,"调额与展期原因");
    guard(limit>=row.used&&Number.isInteger(extension)&&extension>=0&&extension<=365,"调整额度不得低于已占用金额，展期为 0 至 365 天。");
    row.limit=limit;
    if(extension)row.validUntil=Math.max(now,row.validUntil)+extension*day;
    (row.changes??=[]).push({actor:actor.name??actor.id,kind:"调额或展期",reason,at:now});
    return row;
  }
  const phases=["待销售初审","待财务复核","待管理终审"];
  const phase=phases.indexOf(row.status);
  const phaseRoles=[["sales","manager","admin"],["finance","manager","admin"],["admin"]];
  guard(phase>=0 && phaseRoles[phase].includes(actor.role),"当前岗位没有本审批阶段的权限。");
  guard(!row.history.some(item=>item.by===actor.id),"同一审核人不能处理多个授信审批环节。");
  const reason=decision(action);
  const limit=action.limit==null ? row.limit||row.requested : integerCents(action.limit,"核定额度");
  const days=action.days==null?row.days:Number(action.days);
  guard(limit<=row.requested,"核定额度不能高于申请额。");
  guard(Number.isInteger(days)&&days>=1&&days<=row.days,"核定账期不得超过申请账期。");
  row.history.push({phase:row.status,by:actor.id,decision:action.passed?"通过":"驳回",reason,at:now});
  if(!action.passed){ row.status="已驳回";row.rejectReason=reason;return row; }
  row.limit=limit;row.days=days;
  row.status=phases[phase+1]??"已生效";
  if (row.status==="已生效") row.validUntil=now+365*day;
  return row;
}
function billCommand(state,data,actor,action,now) {
  const bill=data.bills.find(row=>row.id===action.id);
  guard(bill,"应收应付账单不存在。");
  if(action.type==="trade.bill.repay"||action.type==="trade.bill.balance"){
    guard(own(actor,"buyer",CASH,bill.buyerId),"当前账号没有发起还款权限。");
    guard(!bill.proof || bill.proof.status!=="待核验","仍有一笔还款凭证待核验。");
    const amount=integerCents(action.amount,"还款金额");
    guard(amount<=bill.remaining,"还款金额超过账单未还余额。");
    if(action.type==="trade.bill.balance"){
      const order=state.orders.find(row=>row.id===bill.orderId);
      const credit=data.credits.find(row=>row.id===bill.creditId);
      guard(order&&credit?.used>=amount,"应付账单与授信余额无法核对。");
      walletLine(data,bill,"buyer",-amount,"企业余额还款",now);
      walletLine(data,bill,"supplier",amount,"账期还款入账",now);
      bill.remaining-=amount;bill.repaid+=amount;credit.used-=amount;
      order.creditPaidCents=(order.creditPaidCents??0)+amount;
      bill.records.push({status:"已核销",amount,method:"企业余额",recordedAt:now});
      bill.status=bill.remaining?"待还款":"已结清";
      return bill;
    }
    const bank=action.bankId?buyerFinanceProfiles(state,bill.buyerId).banks.find(row=>row.id===action.bankId):null;
    guard(!action.bankId||bank,"所选企业付款账户不属于本企业。");
    const reference=bookReference(data,action.reference,bill.id);
    guard(!bill.records.some(row=>row.reference===reference&&row.status==="已核销"),"该转账流水号已核销。");
    bill.proof={status:"待核验",amount,reference,at:now,bank:bank?{bank:bank.bank,beneficiary:bank.beneficiary,lastDigits:bank.account.slice(-4)}:null};
    bill.status="待商家核销";return bill;
  }
  guard(own(actor,"supplier",PAYEE,bill.supplierId) && bill.proof?.status==="待核验","当前账号没有还款核销权限，或凭证已处理。");
  const reason=decision(action);
  const amount=bill.proof.amount;
  const credit=data.credits.find(row=>row.id===bill.creditId);
  guard(!action.passed || amount<=bill.remaining && credit?.used>=amount,"账单余额已变化，请驳回后按新净额提交。");
  bill.records.push({...bill.proof,status:action.passed?"已核销":"已驳回",reason,recordedAt:now});
  bill.proof.status=action.passed?"已核销":"已驳回";
  bill.proof.reason=reason;
  if(action.passed){
    bill.remaining-=amount;bill.repaid+=amount;credit.used-=amount;
  }
  bill.status=bill.remaining===0?"已结清":"待还款";return bill;
}
export function invoiceFree(data,order) {
  return Math.max(0,invoiceCash(order)-sum(data.invoices.filter(row=>row.orderId===order.id&&["待开票","已开票","已寄出"].includes(row.status)),row=>row.amount));
}
function invoiceCommand(data,actor,action,state,order,now) {
  if(action.type==="trade.invoice.request") {
    guard(order && own(actor,"buyer",CASH,order.buyerId),"当前账号没有该订单开票权限。");
    const amount=integerCents(action.amount,"开票金额");
    guard(order.status!=="已取消" && amount<=invoiceFree(data,order),"申请金额超过订单当前可开票额度。");
    const profile=scopedInvoiceTitle(state,order.buyerId,action.titleId)??(action.useOrderProfile?order.invoiceProfile:null);
    const taxCode=profile?.taxCode??text(action.taxCode);
    guard(!taxCode || /^[A-Z0-9]{15,20}$/.test(taxCode),"请检查纳税人识别号。");
    const template=data.payees[order.buyerId];
    const type=profile?.invoiceType??action.invoiceType??invoiceTypes[0];
    guard(invoiceTypes.includes(type)&&(type!==invoiceTypes[1]||taxCode),"申请专用发票须填写纳税人识别号。");
    const invoice={id:entityId("FP",data.invoices,now),orderId:order.id,buyerId:order.buyerId,supplierId:order.supplierId,
      status:"待开票",amount,type,title:profile?.title??required(action.title,"开票抬头"),taxCode,
      address:profile?.address||(text(action.address)||template?.address),phone:profile?.phone,bank:profile?.bank,account:profile?.account,
      profileId:profile?.id,issuedAt:null,at:now};
    data.invoices.push(invoice);return invoice;
  }
  const invoice=data.invoices.find(row=>row.id===action.id);
  const paidOrder=invoice&&state.orders.find(row=>row.id===invoice.orderId);
  guard(invoice && (own(actor,"supplier",PAYEE,invoice.supplierId)||role(actor,"platform",PLATFORM_FINANCE)),"当前账号没有该申请的开票权限。");
  if(action.type==="trade.invoice.issue") {
    guard(invoice.status==="待开票","该申请不在待开票状态。");
    if(action.passed===false){invoice.status="已驳回";invoice.reason=required(action.reason,"驳回原因");return invoice;}
    const commitments=sum(data.invoices.filter(row=>row.orderId===invoice.orderId&&["待开票","已开票","已寄出"].includes(row.status)),row=>row.amount);
    guard(paidOrder && paidOrder.status!=="已取消" && commitments<=invoiceCash(paidOrder),"可开票净额已经变化。");
    invoice.reference=bookReference(data,action.reference,invoice.id);
    invoice.code=text(action.code);
    invoice.status="已开票";
    invoice.issuedAt=now;
  } else if(action.type==="trade.invoice.correct"){
    guard(["已开票","已寄出"].includes(invoice.status),"只有已开具发票可以更正。");
    invoice.correction=bookReference(data,action.reference,invoice.id);
    invoice.reason=required(action.reason,"红冲原因");
    invoice.correctedAt=now;
    invoice.status="已红冲";
  } else {
    guard(invoice.status==="已开票","只有已开票记录可以登记寄出。");
    invoice.tracking=required(action.tracking,"发票邮寄单号");invoice.status="已寄出";
  }
  return invoice;
}
export function fundingCommand(state,data,actor,action,order,now) {
  if(action.type.startsWith("trade.buyer-bank.")||action.type.startsWith("trade.invoice-title."))
    return recordBuyerFinance(state,data,actor,action,now);
  if(action.type.startsWith("trade.credit.")) return creditCommand(state,data,actor,action,now);
  if(action.type.startsWith("trade.invoice.")) return invoiceCommand(data,actor,action,state,order,now);
  if (action.type==="trade.bill.verify") {
    const record=billCommand(state,data,actor,action,now);
    const order=state.orders.find(row=>row.id===record.orderId);
    if(action.passed) order.creditPaidCents=(order.creditPaidCents??0)+record.proof.amount;
    return record;
  }
  if(action.type==="trade.bill.repay"||action.type==="trade.bill.balance") return billCommand(state,data,actor,action,now);
  if(action.type==="trade.wallet.topup") {
    guard(role(actor,"buyer",CASH),"当前账号没有企业充值权限。");
    const id=entityId("CZ",data.topups,now);
    const amount=integerCents(action.amount,"充值金额");
    const reference=bookReference(data,action.reference,id);
    const row={id,buyerId:actor.companyId,buyerName:actor.companyName,amount,reference,status:"待到账核验",createdAt:now};
    data.topups.push(row);return row;
  }
  if(action.type==="trade.wallet.verify"){
    const row=data.topups.find(item=>item.id===action.id);
    guard(role(actor,"platform",PLATFORM_FINANCE)&&row?.status==="待到账核验","当前账号没有充值核验权限或凭证已处理。");
    row.reason=decision(action);
    row.verifiedAt=now;
    row.status=action.passed?"已到账":"已驳回";
    if(action.passed)walletLine(data,row,"buyer",row.amount,"企业充值到账",now);
    return row;
  }
  if(action.type==="trade.payee.save") {
    guard(role(actor,"platform",PLATFORM_FINANCE)||role(actor,"supplier",PAYEE)||role(actor,"buyer",CASH),"当前账号没有企业财税配置权限。");
    const key=actor.end==="platform"?"platform":actor.companyId;
    const account=required(action.account,"银行账号");
    guard(/^\d{6,32}$/.test(account),"银行账号须为 6 至 32 位数字。");
    const taxCode=required(action.taxCode,"纳税人识别号");
    guard(/^[0-9A-Z]{15,20}$/.test(taxCode),"请检查纳税人识别号。");
    return data.payees[key]={companyId:actor.companyId,bank:required(action.bank,"开户行"),account,
      beneficiary:required(action.beneficiary,"对公户名"),branch:text(action.branch),taxCode,address:text(action.address),
      phone:text(action.phone),updatedAt:now};
  }
  if(action.type==="trade.payment-policy.save"){
    guard(role(actor,"supplier",PAYEE),"当前账号没有设置客户支付方式的权限。");
    guard(action.buyerId==="all"||(state.buyers??[]).some(row=>row.id===action.buyerId),"请选择有效采购企业。");
    const scope=data.paymentPolicy[actor.companyId]??={};
    const policy={online:action.online===true,transfer:action.transfer===true,credit:action.credit===true};
    guard(Object.values(policy).some(Boolean),"请至少保留一个支付通道。");
    return scope[action.buyerId]=policy;
  }
  return undefined;
}
