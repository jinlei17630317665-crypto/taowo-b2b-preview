import {entityId,guard,required,role,text} from "./trade-common.mjs";

export const invoiceTypes=["增值税普通发票","增值税专用发票"];
export function buyerFinanceProfiles(state,companyId) {
  const saved=state.trade?.buyerFinance?.[companyId];
  if(saved)return saved;
  const old=state.trade?.payees?.[companyId];
  if(!old)return {banks:[],titles:[]};
  return {
    banks:old.account?[{id:"legacy-bank",beneficiary:old.beneficiary,bank:old.bank,branch:old.branch,account:old.account,isDefault:true}]:[],
    titles:old.beneficiary?[{id:"legacy-title",title:old.beneficiary,invoiceType:invoiceTypes[0],taxCode:old.taxCode,address:old.address,
      phone:old.phone,bank:old.bank,account:old.account,isDefault:true}]:[]
  };
}
function accountNumber(input,optional=false){
  const value=text(input);
  guard(optional&&!value||/^\d{6,32}$/.test(value),"银行账号须为 6 至 32 位数字。");
  return value;
}
export function recordBuyerFinance(state,data,actor,action,now){
  guard(role(actor,"buyer",["owner","finance"]),"当前角色没有企业财税资料维护权限。");
  data.buyerFinance??={};
  const group=data.buyerFinance[actor.companyId]??=structuredClone(buyerFinanceProfiles(state,actor.companyId));
  const isBank=action.type.startsWith("trade.buyer-bank.");
  const rows=isBank?group.banks:group.titles;
  const previous=action.id?rows.find(row=>row.id===action.id):null;
  guard(!action.id||previous,"该财税记录不存在或不属于当前企业。");
  if(action.type.endsWith(".default")){
    guard(previous,"请选择要设为默认的记录。");
    for(const row of rows)row.isDefault=row===previous;
    return previous;
  }
  const id=previous?.id??entityId(isBank?"AC":"ZT",rows,now);
  const isDefault=action.isDefault===true||previous?.isDefault===true||!rows.length;
  let next;
  if(isBank){
    const branch=text(action.branch);
    const account=accountNumber(action.account);
    guard(!branch||/^\d{12}$/.test(branch),"支行联行号须为 12 位数字。");
    guard(!rows.some(row=>row!==previous&&row.account===account),"该对公账户已经登记。");
    next={id,isDefault,account,branch,beneficiary:required(action.beneficiary,"对公开户名"),bank:required(action.bank,"开户银行")};
  }else{
    const invoiceType=action.invoiceType;
    const taxCode=text(action.taxCode).toUpperCase();
    guard(invoiceTypes.includes(invoiceType)&&/^[A-Z0-9]{15,20}$/.test(taxCode),"请选择发票类型并填写 15 至 20 位税号。");
    const title=required(action.title,"企业发票抬头");
    const address=text(action.address);
    const phone=text(action.phone);
    const bank=text(action.bank);
    const account=accountNumber(action.account,true);
    if(invoiceType===invoiceTypes[1])guard(address&&phone&&bank&&account,"增值税专用发票须填写注册地址、电话、开户银行和账号。");
    guard(!rows.some(row=>row!==previous&&row.title===title&&row.invoiceType===invoiceType&&row.taxCode===taxCode),"该发票资质已登记。");
    next={id,isDefault,title,invoiceType,taxCode,address,phone,bank,account};
  }
  if(isDefault)for(const row of rows)row.isDefault=false;
  if(previous)Object.assign(previous,next);
  else rows.push(next);
  return next;
}
export function scopedInvoiceTitle(state,companyId,id){
  if(!id)return null;
  const title=buyerFinanceProfiles(state,companyId).titles.find(row=>row.id===id);
  guard(title,"所选发票抬头不属于当前企业或已失效。");
  return structuredClone(title);
}
