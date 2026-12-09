export const day=86_400_000;
export const BUY = ["owner","procurement"];
export const CASH = ["owner","finance","procurement"];
export const RECEIVE = ["owner","procurement","receiver"];
export const SELL = ["admin","manager","sales"];
export const PAYEE = ["admin","finance"];
export const SHIP = ["admin","warehouse","manager","clerk"];
export const PLATFORM_FINANCE = ["finance","superadmin"];
export const validCents = value => Number.isSafeInteger(value) && value >= 0;
export function guard(condition,message) { if(!condition) throw Error(message); }
export function text(value) {return typeof value==="string" ? value.trim() : "";}
export function required(value,label) {
  const input=text(value);
  guard(input && input.length <= 1000,"请填写"+label+"。");
  return input;
}
export function documentAttachment(value) {
  if(!value)return "";
  guard(typeof value==="string"&&value.length<=480000&&/^data:(?:application\/pdf|image\/(?:png|jpeg));base64,[A-Za-z\d+/=]+$/.test(value),
    "凭证须为不超过 350 KB 的 PDF、PNG 或 JPG 文件。");
  return value;
}
export function integerCents(value,label,allowZero=false) {
  const amount=Number(value);
  guard(validCents(amount) && (allowZero || amount > 0),label+"须为有效金额。");
  return amount;
}
export function sum(rows,amount) {
  const total=rows.reduce((value,row)=>value+amount(row),0);
  guard(validCents(total),"金额合计超出可核算范围。");
  return total;
}
export function entityId(prefix,records,now) {
  const dayId=new Date(now).toISOString().slice(0,10).replaceAll("-","");
  const head=prefix+"-"+dayId+"-";
  const sequence=records.reduce((max,row)=>row.id?.startsWith(head) ?
    Math.max(max,Number(row.id.slice(head.length))||0):max,0)+1;
  return head+String(sequence).padStart(4,"0");
}
export function tradeState(state) {
  state.trade ??= {};
  for (const key of ["credits","bills","aftersales","invoices","clearing","withdrawals","topups","ledger","reviews","references"])
    state.trade[key] ??= [];
  state.trade.wallets ??= {};
  state.trade.payees ??= {};
  state.trade.paymentPolicy ??= {};
  return state.trade;
}
export function role(actor,end,roles) {return actor?.end===end && roles.includes(actor.role);}
export function own(actor,end,roles,companyId) {return role(actor,end,roles) && actor.companyId===companyId;}
export const supplierOrderVisible = order => !order.internalOnly&&
  !["待提交","待一级审核","待二级审核","审核驳回"].includes(order.status);
export function sees(actor,record) {
  if (!actor?.companyId) return false;
  return actor.end==="platform" || (actor.end==="buyer" && record.buyerId===actor.companyId) ||
      (actor.end==="supplier" && record.supplierId===actor.companyId);
}
export function accessibleOrder(state,actor,id) {
  const order=state.orders.find(row=>row.id===id);
  guard(order && sees(actor,order),"订单不存在或无查看权限。");
  return order;
}
export function wallet(data,companyId,end) {
  return data.wallets[companyId] ??= {companyId,end,balance:end==="buyer"?500_000_00:0,frozen:0};
}
export function walletLine(data,record,end,delta,action,now) {
  const id=record.companyId ?? (end==="buyer"?record.buyerId:record.supplierId);
  const account=wallet(data,id,end);
  guard(validCents(account.balance+delta),"账户可用余额不足。");
  account.balance+=delta;
  if (delta) data.ledger.push({
    id:entityId("LS",data.ledger,now),companyId:id,end,reference:record.id,
    action,delta,balance:account.balance,at:now
  });
  return account;
}
export function bookReference(data,value,referenceId) {
  const number=required(value,"凭证流水号").toUpperCase();
  guard(/^[A-Z0-9-]{5,64}$/.test(number),"凭证流水号须为 5 至 64 位字母、数字或短横线。");
  guard(!data.references.some(row=>row.number===number && row.referenceId!==referenceId),"该流水号已用于其他单据。");
  if(!data.references.some(row=>row.number===number)) data.references.push({number,referenceId});
  return number;
}
export function decision(action) {
  guard(typeof action.passed==="boolean","请选择通过或驳回。");
  return action.passed ? text(action.reason) : required(action.reason,"驳回原因");
}
export function creditFor(data,buyerId,supplierId,now) {
  return data.credits.find(row=>row.buyerId===buyerId && row.supplierId===supplierId && row.status==="已生效" && row.validUntil>now);
}
export function availableCredit(row,now=Date.now()) {
  return row?.status==="已生效"&&!row.frozen&&row.validUntil>now ? Math.max(0,row.limit-row.used) : 0;
}
export function logOrder(order,event,actor,now,detail=""){
  (order.history ??=[]).push({event,actor:actor.name??actor.id,at:now,detail});
  order.updatedAt=now;
}
export const isDeliveryReady = order => (order.status==="待发货" || order.status==="待自提核销") && (order.paidCents??0) === order.totalCents;
export const freightOf = order => order.fulfillment==="pickup" ? "到店自提" : "物流配送";
export const settlementType = order => order.collection ?? (order.payment==="credit" ? "credit" : "platform");
export const invoiceCash = order => order.payment==="credit" ? (order.creditPaidCents??0) : Math.max(0,(order.paidCents??0)-(order.refundedCents??0));
export const paymentAllowed = (state,supplierId,buyerId,payment) =>
  state.trade?.paymentPolicy?.[supplierId]?.[buyerId]?.[payment]!==false &&
  state.trade?.paymentPolicy?.[supplierId]?.["all"]?.[payment]!==false;
