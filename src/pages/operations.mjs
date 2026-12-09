import {editorialGroup, locateAdmission, operationsState} from "../domain/operations.mjs";
import {renderNews,renderPoints,renderRegistration} from "./operations-public.mjs";
import {renderAddresses,renderBenefits,renderCompany,renderMarketing,renderMemberHome,renderMessages,renderOrganization,renderPointOrders,renderRelationships} from "./operations-members.mjs";
import {renderAdmissions,renderContent,renderDecor,renderDictionaries,renderOverview,renderPolicy} from "./operations-platform.mjs";
import {grid,number} from "./operations-ui.mjs";

export const operationsRoutes = [
  {key:"points",end:"public",label:"积分商城",page:8,group:"采购商城"},
  {key:"news",end:"public",label:"行情资讯",page:9,group:"采购商城"},
  {key:"registration",end:"public",label:"企业准入申请",page:12,group:"企业准入"},
  {key:"buyer-home",end:"buyer",label:"采购工作台",page:13,group:"经营概况"},
  {key:"company",end:"buyer",label:"企业档案与合作",page:14,group:"企业设置"},
  {key:"addresses",end:"buyer",label:"地址簿与物流",page:22,group:"企业设置"},
  {key:"messages",end:"buyer",label:"消息与收藏",page:23,group:"企业设置"},
  {key:"benefits",end:"buyer",label:"优惠券与积分",page:24,group:"企业设置"},
  {key:"seller-home",end:"supplier",label:"供应商工作台",page:25,group:"经营概况"},
  {key:"clients",end:"supplier",label:"下游客户管理",page:27,group:"客户营销"},
  {key:"marketing",end:"supplier",label:"营销活动",page:39,group:"客户营销"},
  {key:"point-orders",end:"supplier",label:"积分兑换履约",group:"订单履约"},
  {key:"organization",end:"supplier",label:"流程与组织",page:43,group:"系统设置"},
  {key:"overview",end:"platform",label:"平台运营总览",page:44,group:"经营概况"},
  {key:"admissions",end:"platform",label:"客商准入与档案",page:45,group:"交易监管",roles:["superadmin","operator"]},
  {key:"decor",end:"platform",label:"多端门户装修",page:53,group:"平台运营",roles:["superadmin","operator"]},
  {key:"content",end:"platform",label:"内容与频道管理",page:54,group:"平台运营",roles:["superadmin","operator"]},
  {key:"policy",end:"platform",label:"交易与支付规则",page:55,group:"系统设置",roles:["superadmin"]},
  {key:"dictionaries",end:"platform",label:"消息与字典",page:56,group:"系统设置",roles:["superadmin"]}
];

const publicState=new Map();
const date=(value,last=false)=>value?new Date(value+(last?"T23:59:59.999":"T00:00:00")).getTime():NaN;
const checkedKeys=input=>Array.from(input.keys()).filter(key=>key!=="intent"&&input.get(key)==="on");
const cents=value=>Math.round(Number(value)*100);
const registrationHandoff="taowo-b2b.admission.handoff";
const registrationReceipt="taowo-b2b.admission.receipt";
function readSession(key){
  try{return JSON.parse(sessionStorage.getItem(key)??"null");}catch{return null;}
}
function writeSession(key,value){
  try{
    if(value) sessionStorage.setItem(key,JSON.stringify(value));
    else sessionStorage.removeItem(key);
  }catch{}
}
const conversions={
  "redemption.create":v=>({...v,quantity:Number(v.quantity)}),
  "promotion.save":v=>({...v,thresholdCents:cents(v.threshold),discountCents:cents(v.discount),rateBps:cents(v.rate),validFrom:date(v.validFrom),
    validUntil:date(v.validUntil,true),submit:v.intent==="submit"}),
  "flow.save":v=>({...v,escalateCents:cents(v.escalate)}),
  "content.ad":v=>({...v,validFrom:date(v.validFrom),validUntil:date(v.validUntil,true)}),
  "campaign.offer":v=>({...v,validFrom:date(v.validFrom),validUntil:date(v.validUntil,true)}),
  "campaign.apply":v=>({...v,specialCents:cents(v.special),submit:v.intent==="submit"}),
  "pointproduct.save":v=>({...v,referenceCents:cents(v.reference)}),
  "admission.review":v=>({...v,passed:v.intent!=="reject",commissionBps:cents(v.commission)})
};

export function mountOperations(host,ctx){
  const key=ctx.actor?.id??"public";
  const localKey=key+":"+ctx.view;
  const local=publicState.get(localKey)??{};
  publicState.set(localKey,local);
  if(ctx.view==="registration"){
    local.receipt??=readSession(registrationReceipt);
    const handoff=readSession(registrationHandoff);
    if(!local.admission&&handoff&&Date.now()-handoff.at<300000) local.admission=locateAdmission(ctx.state,handoff);
    if(ctx.id==="resubmit") writeSession(registrationHandoff,null);
    if(ctx.id==="new"){local.receipt=null;local.admission=null;writeSession(registrationReceipt,null);}
  }
  const ops=operationsState(ctx.state);
  const views={
    points:()=>renderPoints(ctx,ops,local),news:()=>renderNews(ctx,ops,local),registration:()=>renderRegistration(ctx,local),
    "buyer-home":()=>renderMemberHome(ctx,ops),"seller-home":()=>renderMemberHome(ctx,ops),company:()=>ctx.id==="employees"||ctx.id?.startsWith("employee~")||ctx.id==="flow~order"?
      renderOrganization(ctx,ops,true):ctx.id&&ctx.id!=="change"?renderRelationships(ctx,ops):renderCompany(ctx,ops),
    addresses:()=>renderAddresses(ctx,ops),messages:()=>renderMessages(ctx,ops),benefits:()=>renderBenefits(ctx,ops),
    clients:()=>renderRelationships(ctx,ops),marketing:()=>renderMarketing(ctx),"point-orders":()=>renderPointOrders(ctx,ops),
    organization:()=>renderOrganization(ctx,ops),overview:()=>renderOverview(ctx,ops,local),admissions:()=>renderAdmissions(ctx,ops,local),
    decor:()=>renderDecor(ctx,ops),content:()=>renderContent(ctx,ops,local),policy:()=>renderPolicy(ctx,ops),dictionaries:()=>renderDictionaries(ctx,ops)
  };
  host.innerHTML=views[ctx.view]?.()??"";
  const onError=error=>{
    const feedback=host.querySelector("[data-ops-error]");
    if(feedback){feedback.hidden=false;feedback.textContent=error.message;feedback.scrollIntoView?.({block:"nearest"});}
  };
  const run=async payload=>{
    try{ return {result:await ctx.run(payload)}; }
    catch(error){onError(error);return null;}
  };
  const click=async event=>{
    const target=event.target.closest?.("[data-ops-go],[data-ops-action],[data-ops-download]");
    if(!target||!host.contains(target)) return;
    if(target.dataset.opsDownload){
      if(ctx.end!=="platform"||!["superadmin","operator"].includes(ctx.actor?.role)) return;
      const record=ops.admissions.find(row=>row.id===target.dataset.record);
      const key=target.dataset.opsDownload,file=record?.documents?.[key];
      if(!file) return;
      const bytes=Uint8Array.from(atob(file.base64),character=>character.charCodeAt(0));
      const url=URL.createObjectURL(new Blob([bytes],{type:file.type}));
      const anchor=document.createElement("a");
      anchor.href=url;anchor.download=record[key];anchor.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      return;
    }
    if(target.hasAttribute("data-ops-go")){
      const view=target.dataset.opsGo,id=target.dataset.id;
      if(view==="registration"&&id==="resubmit"&&local.admission)
        writeSession(registrationHandoff,{reference:local.admission.id,code:local.admission.code,phone:local.admission.phone,at:Date.now()});
      if(view==="news"&&id){
        const opened=await run({type:"news.read",id});
        if(!opened) return;
      }
      ctx.go(view,id,target.dataset.opsStatus);
      return;
    }
    const {ask,remove,...payload}=JSON.parse(target.dataset.opsAction);
    const confirming=ask||["address.delete","redemption.cancel","employee.status","store.status","company.freeze"].includes(payload.type);
    if(confirming){
      const response=ctx.dialog?await ctx.dialog("确认"+target.textContent,"请核对当前业务记录。",ask?{reason:true}:{}):
        !ask&&globalThis.confirm("确认"+target.textContent+"？");
      if(!response) return;
      if(ask) payload.reason=response;
    }
    if(remove) payload.remove=true;
    const output=await run(payload);
    if(output){
      if(remove&&payload.type==="favorite.toggle"&&payload.kind==="products"){
        const name="taowo-b2b-saved:"+ctx.actor.companyId;
        try{localStorage.setItem(name,JSON.stringify(JSON.parse(localStorage.getItem(name)??"[]").filter(code=>code!==payload.id)));}catch{}
      }
      ctx.refresh();
    }
  };
  const submit=async event=>{
    const current=event.target.closest?.("[data-ops-form]");
    if(!current||!host.contains(current)) return;
    event.preventDefault();
    const fields=new FormData(current,event.submitter);
    const type=current.dataset.opsForm,id=current.dataset.id;
    const values=Object.fromEntries(fields);
    for(const checkbox of current.querySelectorAll('input[type="checkbox"]')) values[checkbox.name]=checkbox.checked;
    if(type==="filters"){local.filters=values;ctx.refresh();return;}
    if(type==="registration.lookup"){
      local.admission=locateAdmission(ctx.state,values);
      if(!local.admission){onError(Error("申请不存在，或登记信息不匹配。"));return;}
      ctx.refresh();return;
    }
    if(type==="shortcuts.save") values.keys=checkedKeys(fields);
    if(type==="campaign.apply") values.codes=fields.getAll("codes");
    if(type==="organization.permissions"){
      const checked=checkedKeys(fields);
      values.permissions=checked.filter(key=>key!=="actionRestricted"&&!key.startsWith("allow-"));
      values.actionGroups=checked.filter(key=>key.startsWith("allow-")).map(key=>key.slice(6));
    }
    if(type==="registration.update") Object.assign(values,{reference:id,priorCode:local.admission?.code,priorPhone:local.admission?.phone});
    if(type.startsWith("registration.")){
      const files={};
      try{
        for(const name of ["license","bankProof","taxProof"]){
          const file=values[name];
          if(!file?.size){values[name]=local.admission?.[name]??"";continue;}
          if(file.size>524288||!["application/pdf","image/png","image/jpeg"].includes(file.type))
            throw Error("请上传 PDF、JPG 或 PNG，单份文件最大 512 KB。");
          values[name]=file.name;
          files[name]={type:file.type,base64:new Uint8Array(await file.arrayBuffer()).toBase64()};
        }
      }catch(error){onError(error);return;}
      values.documents=files;
    }
    const data=conversions[type]?.(values)??values;
    const outcome=await run({type,id,...data});
    if(!outcome) return;
    if(type.startsWith("registration.")){
      local.receipt=outcome.result;local.admission=null;
      writeSession(registrationReceipt,outcome.result);writeSession(registrationHandoff,null);
      ctx.go("registration","");
    }else if(type==="redemption.create") ctx.go("points","orders");
    else if(type==="relationship.invite") ctx.go(ctx.view,outcome.result?.id??"");
    else if(type==="supplier.preregister") ctx.go("clients","");
    else if(type==="employee.save") ctx.go(ctx.view,ctx.end==="buyer"?"employees":"");
    else if(type==="promotion.save") ctx.go("marketing",outcome.result?.id??"");
    else if(type==="campaign.apply") ctx.go("marketing","application~"+(outcome.result?.id??""));
    else if(type==="campaign.offer") ctx.go("content","campaigns");
    else if(type==="news.save") ctx.go("content",values.kind==="announcement"?"announcements":"");
    else if(type==="content.taxonomy"&&["category","column"].includes(values.kind)) ctx.go("content","taxonomy");
    else if(type==="decor.banner") ctx.go("decor","banners");
    else if(["content.ad","content.asset"].includes(type)) ctx.go("content","assets");
    else if(type==="pointproduct.save") ctx.go("content","point-products");
    else if(type==="policy.channel") ctx.go("policy","channels");
    else if(type==="decor.template") ctx.go("decor","templates");
    else if(type.startsWith("dictionary.")) ctx.go("dictionaries",type.split(".")[1]);
    else if(["address.save","store.save","department.save","flow.save","company.change"].includes(type)) ctx.go(ctx.view,type==="flow.save"&&ctx.end==="buyer"?"employees":"");
    else ctx.refresh();
  };
  const updateColumns=category=>{
    const column=category.form?.elements.column;
    if(!column) return;
    for(const option of column.options){
      const mismatch=Boolean(option.value&&category.value&&editorialGroup(ops,option.value)!==category.value);
      option.disabled=mismatch;
      option.hidden=mismatch;
    }
    if(column.selectedIndex<0||column.options[column.selectedIndex].disabled)
      column.selectedIndex=Array.from(column.options).findIndex(option=>!option.disabled);
  };
  for(const field of host.querySelectorAll?.('select[name="editorialCategory"]')??[]) updateColumns(field);
  const update=event=>{
    if(event.target.name==="editorialCategory") updateColumns(event.target);
    if(event.target.name==="end"){
      const supplier=host.querySelector("[data-ops-supplier-fields]");
      if(supplier){
        const visible=event.target.value==="supplier";
        supplier.hidden=!visible;
        for(const field of supplier.querySelectorAll("input,select")) field.required=visible;
      }
    }
    if(event.target.name==="quantity"){
      const total=host.querySelector("[data-ops-points]");
      if(total) total.textContent=number(Number(total.dataset.opsPoints)*Math.max(1,Number(event.target.value)||1));
    }
    if(event.target.closest?.('[data-ops-form="promotion.save"]')&&["kind","threshold","discount","rate"].includes(event.target.name)){
      const form=event.target.form, target=host.querySelector("[data-ops-promo-preview]");
      if(target){
        const value=Number(form.elements.threshold.value)||0;
        const net=form.elements.kind.value==="percent"?value*(Number(form.elements.rate.value)||0)/100:
          value-(Number(form.elements.discount.value)||0);
        target.textContent=number(Math.max(0,net));
      }
    }
  };
  host.addEventListener("click",click);
  host.addEventListener("submit",submit);
  host.addEventListener("change",update);
  host.addEventListener("input",update);
  return ()=>{
    host.removeEventListener("click",click);host.removeEventListener("submit",submit);
    host.removeEventListener("change",update);host.removeEventListener("input",update);
  };
}
