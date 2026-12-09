import {canMaintainContractTemplate} from "./roles.mjs";
import {entityId,guard,required,text} from "./trade-common.mjs";
export const contractKinds=[
  ["goods","通用现货购销"],["rfq","询价定制合同"],["credit","授信账期框架合同"]
];
export const contractDictionary=[
  ["buyer_company","采购企业","华东机电安装工程有限公司"],["seller_company","供应企业","江苏远航线缆制造有限公司"],
  ["order_id","采购单号","CG-20261208-0001"],["order_lines_table","锁定商品规格及数量","阻燃铜芯电缆，4×25 mm²，20 卷"],
  ["total_amount_cn","含税应付金额","壹万陆仟捌佰元整"],["delivery_days","承诺交期","3 天"],
  ["payment_terms","结算条款","企业余额支付"],["delivery_address","交付地址","上海市松江区智造产业园"]
];
const standardTerms="按本单列明规格、数量和交货要求交付。到货后按双方约定验收。";
export function financialChinese(cents) {
  if (!Number.isSafeInteger(cents) || cents < 0) return "—";
  const digits = "零壹贰叁肆伍陆柒捌玖";
  const places = ["", "拾", "佰", "仟"];
  const groupPlaces = ["", "万", "亿", "兆"];
  const groups = Math.floor(cents / 100).toString().match(/\d{1,4}(?=(\d{4})*$)/g) ?? ["0"];
  let whole = "";
  let missing = false;
  for (const [index, group] of groups.entries()) {
    const n = Number(group);
    if (!n) {
      if (whole) missing = true;
      continue;
    }
    if (whole && (missing || n < 1000)) whole += digits[0];
    const segment = n.toString();
    let innerZero = false;
    for (const [pos, value] of [...segment].entries()) {
      if (value === "0") {
        innerZero = true;
      } else {
        if (innerZero) whole += digits[0];
        whole += digits[value] + places[segment.length - 1 - pos];
        innerZero = false;
      }
    }
    whole += groupPlaces[groups.length - 1 - index];
    missing = false;
  }
  const jiao = Math.floor(cents % 100 / 10);
  const fen = cents % 10;
  return (whole || digits[0]) + "元" + (jiao ? digits[jiao] + "角" : fen ? digits[0] : "") + (fen ? digits[fen] + "分" : "整");
}
export function contractLibrary(state,supplierId,companyName=""){
  if(state.contractLibraries?.[supplierId])return state.contractLibraries[supplierId];
  const legacy=state.contractTemplates?.[supplierId];
  const seal={name:legacy?.stampName??companyName+"合同专用章",sellerCreditCode:legacy?.sellerCreditCode??"",
    sellerBank:legacy?.sellerBank??"",sealCode:legacy?.sealCode??"",status:legacy?(legacy.stampEnabled===false?"已停用":"已启用"):"未申请"};
  const rows=legacy?[{id:"legacy-default",name:legacy.name,kind:"goods",terms:legacy.terms,status:"已启用",isDefault:true}]:[];
  return {seal,rows};
}
export function contractText(terms,order){
  const values=order?{
    buyer_company:order.buyerName,seller_company:order.supplierName,order_id:order.id,
    order_lines_table:(order.lines??[]).map(row=>[row.name,row.spec,row.qty+" "+(row.unit??"")].filter(Boolean).join(" · ")).join("；"),
    total_amount_cn:financialChinese(order.totalCents),
    delivery_days:(order.leadDays??order.lines?.reduce((max,row)=>Math.max(max,row.leadDays??0),0))?`${order.leadDays??order.lines.reduce((max,row)=>Math.max(max,row.leadDays??0),0)} 天`:"按订单约定",
    payment_terms:{online:"企业余额支付",transfer:"对公银行转账",credit:"授信账期结算"}[order.payment],
    delivery_address:order.address
  }:Object.fromEntries(contractDictionary.map(([name,,example])=>[name,example]));
  return text(terms).replace(/\{\{\s*([a-z_]+)\s*\}\}/g,(_,name)=>String(values[name]??"按订单约定"));
}
export function contractSnapshot(state,order){
  const managed=state.contractLibraries?.[order.supplierId];
  const legacy=state.contractTemplates?.[order.supplierId];
  if(!managed&&!legacy)return{template:"标准购销合同",terms:standardTerms,sellerStamp:order.supplierName+"合同专用章",sellerCreditCode:"",sellerBank:""};
  const collection=contractLibrary(state,order.supplierId,order.supplierName);
  const kind=order.payment==="credit"?"credit":order.rfqId?"rfq":"goods";
  const templates=collection.rows.filter(row=>row.status==="已启用");
  const selection=templates.find(row=>row.kind===kind&&row.isDefault)??templates.find(row=>row.kind===kind)??templates.find(row=>row.isDefault);
  guard(collection.seal.status==="已启用"&&text(selection?.terms),"供应商电子签章或默认合同模板未生效。");
  return {template:selection.name,templateId:selection.id,terms:contractText(selection.terms,order),sellerStamp:collection.seal.name,
    sellerCreditCode:collection.seal.sellerCreditCode,sellerBank:collection.seal.sellerBank,sellerSealCode:collection.seal.sealCode};
}
export function executeContractLibrary(state,actor,payload,now){
  guard(canMaintainContractTemplate(actor),"当前账号没有供应商合同模板维护权限。");
  state.contractLibraries??={};
  const collection=state.contractLibraries[actor.companyId]??=contractLibrary(state,actor.companyId,actor.companyName);
  const {seal,rows}=collection;
  if(payload.type==="contract.seal.save"){
    const name=required(payload.name,"签章名称");
    const sellerCreditCode=required(payload.sellerCreditCode,"企业信用代码").toUpperCase();
    guard(/^[A-Z0-9]{18}$/.test(sellerCreditCode),"请输入 18 位企业信用代码。");
    const sealCode=text(payload.sealCode)||sellerCreditCode.slice(-13);
    guard(/^[A-Z0-9]{6,20}$/.test(sealCode),"印章校验编码须为 6 至 20 位大写字母或数字。");
    Object.assign(seal,{name,sellerCreditCode,sealCode,sellerBank:text(payload.sellerBank),status:"已启用",updatedAt:now});
    return seal;
  }
  if(payload.type==="contract.seal.toggle"){
    guard(["已启用","已停用"].includes(seal.status),"请先提交企业签章申请。");
    seal.status=seal.status==="已启用"?"已停用":"已启用";seal.updatedAt=now;
    return seal;
  }
  const previous=rows.find(row=>row.id===payload.id);
  if(payload.id)guard(previous,"该合同模板不存在或无权查看。");
  if(payload.type==="contract.library.delete"){
    guard(previous&&!previous.isDefault,"不能删除当前默认合同模板，请先设置其他默认模板。");
    collection.rows=rows.filter(row=>row!==previous);return previous;
  }
  const name=required(payload.name,"模板名称");
  const terms=text(payload.terms);
  guard(terms&&terms.length<=6000,"请填写 6,000 字以内的合同条款。");
  guard(contractKinds.some(([key])=>key===payload.kind),"请选择适用交易类型。");
  const unknown=[...terms.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].filter(([,key])=>!contractDictionary.some(row=>row[0]===key));
  guard(!unknown.length,"请从业务参数字典选择模板变量。");
  guard(!rows.some(row=>row!==previous&&row.name===name),"合同模板名称已存在。");
  const enabled=payload.enabled===true||payload.isDefault===true;
  guard(enabled||!previous?.isDefault,"不能停用当前默认合同模板，请先指定其他默认模板。");
  const isDefault=enabled&&(payload.isDefault===true||previous?.isDefault===true||!rows.some(row=>row.isDefault));
  const row={id:previous?.id??entityId("HTMB",rows,now),name,kind:payload.kind,terms,
    status:enabled?"已启用":"草稿",isDefault,updatedAt:now};
  if(isDefault)for(const other of rows)other.isDefault=false;
  if(previous)Object.assign(previous,row);
  else rows.push(row);
  return row;
}
