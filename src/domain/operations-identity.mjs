import {admissionStages, assertCleanContent} from "./operations-state.mjs";
import {accounts as builtInAccounts} from "../app/accounts.mjs";
import {supplierActionGroups} from "./operations-access.mjs";
import {entityId, guard, required, role, text} from "./trade-common.mjs";

const buyers=["owner","procurement","approver1","approver2","legal","finance","receiver"];
const suppliers=["admin","manager","sales","warehouse","finance","clerk"];
const validPhone=value=>/^\+?[\d -]{7,20}$/.test(value);
export const companyEnds=["buyer","supplier"];
export const companyRoles=end=>end==="buyer"?buyers:suppliers;
export const contacts=(ops,actor)=>ops.companies.find(company=>company.id===actor?.companyId);
const salesRoster=(state,companyId)=>(state.accounts??[]).filter(row=>row.companyId===companyId&&row.role==="sales"&&row.status!=="disabled")
  .map(({id,name})=>({id,name}));

function syncCompany(state,company){
  const key=company.end==="supplier"?"suppliers":"buyers";
  state[key]??=[];
  const existing=state[key].find(row=>row.id===company.id);
  const sales=company.end==="supplier"?{sales:salesRoster(state,company.id)}:{};
  if(existing) Object.assign(existing,{name:company.name,...sales});
  else state[key].push({id:company.id,name:company.name,...sales});
}

function syncActor(state,entry){
  const {password,...safe}=entry;
  state.accounts??=[];
  const existing=state.accounts.find(row=>row.id===safe.id);
  if(existing) Object.assign(existing,safe);
  else state.accounts.push(safe);
}

function applicationFields(state,action,previous){
  const end=action.end??previous?.end;
  guard(companyEnds.includes(end),"请选择采购企业或供应商。");
  const name=required(action.name,"企业全称");
  const code=required(action.code,"统一社会信用代码").toUpperCase();
  const contact=required(action.contact,"联系人");
  const phone=required(action.phone,"联系电话");
  const email=required(action.email,"联系邮箱");
  const address=required(action.address,"工商注册地址");
  const legalName=required(action.legalName,"法定代表人");
  const license=required(action.license,"营业执照文件名");
  const bankProof=required(action.bankProof,"开户证明文件名");
  const taxProof=required(action.taxProof,"纳税资质文件名");
  const bankName=required(action.bankName,"开户银行");
  const bankHolder=required(action.bankHolder,"对公银行户名");
  const bankNumber=required(action.bankNumber,"对公银行账号").replace(/\s/g,"");
  const documents={...previous?.documents,...action.documents};
  guard(/^[0-9A-Z]{18}$/.test(code),"统一社会信用代码须为 18 位数字或大写字母。");
  guard(validPhone(phone)&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email),"联系电话或联系邮箱格式有误。");
  guard(/^\d{8,30}$/.test(bankNumber),"对公银行账号须为 8 至 30 位数字。");
  guard([license,bankProof,taxProof].every(path=>/^[^\\/<>]+\.(pdf|jpe?g|png)$/i.test(path)),"资质文件仅支持本机 PDF、JPG 或 PNG 文件名。");
  for(const [key,file] of Object.entries(documents)){
    guard(["license","bankProof","taxProof"].includes(key)&&file&&["application/pdf","image/png","image/jpeg"].includes(file.type)&&
      typeof file.base64==="string"&&file.base64.length<=699056&&/^[A-Za-z0-9+/=]+$/.test(file.base64),"资质附件格式或单个文件大小不合规。");
  }
  assertCleanContent(state,[name,contact,address,action.shopName,action.brandNotes].join(" "));
  const shopName=end==="supplier"?required(action.shopName,"店铺名称"):"";
  const categories=end==="supplier"?required(action.categories,"主营类目").split(/[，,、]/).map(v=>v.trim()).filter(Boolean):[];
  return {end,name,code,contact,phone,email,address,legalName,license,bankProof,taxProof,documents,bankName,bankHolder,bankNumber,
    position:text(action.position),supplyCapability:end==="supplier"?text(action.supplyCapability):"",
    shopName,categories,brandNotes:text(action.brandNotes)};
}

export function locateAdmission(state,form){
  const code=text(form.code).toUpperCase();
  const phone=text(form.phone);
  const row=(state.operations?.admissions??[]).find(a=>a.code===code&&a.phone===phone&&a.id===text(form.reference));
  if(!row) return null;
  return Object.fromEntries(Object.entries(row).filter(([key])=>key!=="password"));
}

export function executeIdentity(state,ops,actor,a,now){
  if(a.type==="registration.submit"||a.type==="registration.update"){
    const old=a.type.endsWith("update")?ops.admissions.find(row=>row.id===a.reference&&row.code===text(a.priorCode).toUpperCase()&&row.phone===text(a.priorPhone)):null;
    if(a.type.endsWith("update")) guard(old?.status==="已驳回","该记录不可重提。");
    guard(a.accepted===true,"请阅读并同意企业入驻服务协议。");
    const fields=applicationFields(state,a,old);
    const account=required(a.account??old?.account,"登录账号").toLowerCase();
    const password=a.password||old?.password;
    guard(/^[\w.@+-]{5,40}$/.test(account),"登录账号须为 5 至 40 位字母、数字或常用符号。");
    guard(typeof password==="string"&&password.length>=10&&password.length<=64,"密码须为 10 至 64 位。");
    guard(!ops.admissions.some(row=>row!==old&&row.code===fields.code)&&
      !ops.companies.some(row=>row.code===fields.code),"该统一社会信用代码已登记。");
    guard(![...builtInAccounts,...state.accounts??[],...ops.accounts,...ops.employees,...ops.admissions.filter(row=>row!==old)]
      .some(row=>row.account?.toLowerCase()===account&&row.end===fields.end),"登录账号已被使用。");
    const row={...old,...fields,account,password,id:old?.id??entityId("QY",ops.admissions,now),status:admissionStages[0],
      createdAt:old?.createdAt??now,updatedAt:now,trail:[...(old?.trail??[]),{name:fields.contact,decision:old?"重新提交":"提交申请",at:now}]};
    if(old) Object.assign(old,row); else ops.admissions.unshift(row);
    for(const referral of ops.buyerReferrals){
      if(fields.end==="buyer"&&referral.code===row.code&&referral.phone===row.phone) referral.reference=row.id;
      else if(referral.reference===row.id) delete referral.reference;
    }
    return {id:row.id,status:row.status};
  }
  if(a.type==="admission.review"){
    guard(role(actor,"platform",["superadmin","operator"]),"当前角色没有企业准入审核权限。");
    const row=ops.admissions.find(record=>record.id===a.id);
    guard(row&&typeof a.passed==="boolean","找不到待审核申请。");
    if(row.status===admissionStages[3]&&a.passed) return {id:row.id,status:row.status};
    const index=admissionStages.indexOf(row.status);
    guard(index>=0&&index<=2,"申请不处于可审核节点。");
    if(a.expectedStatus) guard(a.expectedStatus===row.status,"申请已更新，请核对当前审核节点。");
    const note=a.passed?text(a.reason):required(a.reason,"驳回原因");
    if(a.passed&&index===2&&row.end==="supplier") {
      const commissionBps=Number(a.commissionBps);
      guard(Number.isInteger(commissionBps)&&commissionBps>=0&&commissionBps<=3000,"供应商佣金率必须在 0% 至 30% 之间。");
      row.commissionBps=commissionBps;
    }
    row.status=a.passed?admissionStages[index+1]:"已驳回";
    row.trail.push({name:actor.name,decision:a.passed?"审核通过":"驳回",stage:admissionStages[index],reason:note,at:now});
    row.updatedAt=now;
    if(row.status===admissionStages[3]){
      const companyId=row.end+"-"+row.id.toLowerCase();
      const {password,account,trail,...profile}=row;
      const company={...profile,id:companyId,sourceId:row.id,trail:structuredClone(trail),tier:"标准企业",
        commissionBps:row.commissionBps??0,discountBps:10000};
      ops.companies.push(company);
      const entry={account,password,id:companyId+"-master",end:row.end,name:row.contact,companyId,companyName:row.name,
        role:row.end==="supplier"?"admin":"owner",status:"active"};
      ops.accounts.push(entry);
      syncActor(state,entry);
      syncCompany(state,company);
      row.companyId=companyId;
      delete row.password;
      for(const referral of ops.buyerReferrals.filter(value=>value.reference===row.id&&
        ops.companies.some(supplier=>supplier.id===value.supplierId&&supplier.status==="已准入正常"))){
        const relation={id:entityId("HZ",ops.relationships,now),supplierId:referral.supplierId,buyerId:companyId,initiatedBy:"supplier",
          contact:referral.contact,notes:referral.notes,levels:0,discountBps:referral.discountBps,tier:referral.tier,score:0,status:"待对方确认",
          createdAt:now,history:[{at:now,name:referral.author,decision:"代录客户开通后发起合作"}]};
        ops.relationships.unshift(relation);
        referral.relationshipId=relation.id;
      }
    }
    return {id:row.id,status:row.status};
  }
  if(a.type==="company.freeze"){
    const company=ops.companies.find(row=>row.id===a.id);
    guard(role(actor,"platform",["superadmin","operator"])&&company,"没有企业状态维护权限。");
    guard(typeof a.frozen==="boolean","冻结操作无效。");
    const reason=required(a.reason,a.frozen?"冻结原因":"解冻依据");
    company.status=a.frozen?"已冻结停用":"已准入正常";
    company.trail.push({name:actor.name,decision:a.frozen?"冻结":"解冻",reason,at:now});
    return {id:company.id,status:company.status};
  }
  if(a.type==="company.contact"||a.type==="company.change"){
    const company=contacts(ops,actor);
    guard(company&&((actor.end==="buyer"&&actor.role==="owner")||(actor.end==="supplier"&&actor.role==="admin")),"仅企业主账号可维护档案。");
    if(a.type==="company.contact"){
      const phone=required(a.phone,"联系电话");
      const email=required(a.email,"邮箱");
      guard(validPhone(phone)&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email),"联系电话或联系邮箱格式有误。");
      Object.assign(company,{contact:required(a.contact,"联系人"),phone,email});
    } else {
      guard(company.pendingChange?.status!=="待审","已有待审核的档案变更。");
      const name=required(a.name,"企业全称");
      const code=required(a.code,"统一社会信用代码").toUpperCase();
      const license=required(a.license,"营业执照文件名");
      guard(/^[0-9A-Z]{18}$/.test(code)&&/^[^\\/<>]+\.(pdf|jpe?g|png)$/i.test(license),"请检查统一社会信用代码与执照文件名。");
      guard(!ops.companies.some(row=>row.id!==company.id&&row.code===code),"该统一社会信用代码已登记。");
      assertCleanContent(state,name);
      company.pendingChange={name,code,address:required(a.address,"注册地址"),legalName:required(a.legalName,"法人代表"),
        license,status:"待审",reason:required(a.reason,"变更缘由"),at:now};
    }
    return {id:company.id};
  }
  if(a.type==="company.review"){
    const company=ops.companies.find(row=>row.id===a.id);
    const pending=company?.pendingChange;
    guard(role(actor,"platform",["superadmin","operator"])&&pending?.status==="待审"&&typeof a.passed==="boolean","无待审档案变更权限。");
    const {name,code,address,legalName,license}=pending;
    if(a.passed){
      guard(!ops.companies.some(row=>row.id!==company.id&&row.code===code),"该统一社会信用代码已被其他企业使用。");
      Object.assign(company,{name,code,address,legalName,license});
      for(const row of [...ops.accounts,...ops.employees]) if(row.companyId===company.id){row.companyName=name;syncActor(state,row);}
      syncCompany(state,company);
    }
    pending.outcome=a.passed?text(a.reason):required(a.reason,"驳回原因");
    pending.status=a.passed?"已通过":"已驳回";
    return {id:company.id};
  }
  if(a.type==="employee.save"||a.type==="employee.status"){
    const company=contacts(ops,actor);
    guard(company&&(role(actor,"supplier",["admin"])||role(actor,"buyer",["owner"])),"仅本企业主账号可管理成员。");
    const current=ops.employees.find(row=>row.id===a.id&&row.companyId===actor.companyId);
    if(a.id) guard(current,"成员不存在或不属于本企业。");
    let entry=current;
    if(a.type==="employee.save"){
      guard(companyRoles(actor.end).includes(a.role)&&a.role!==(actor.end==="buyer"?"owner":"admin"),"请选择有效的内部岗位。");
      const account=required(a.account,"登录账号").toLowerCase();
      guard(/^[\w.@+-]{5,40}$/.test(account),"登录账号格式不正确。");
      guard(![...builtInAccounts,...state.accounts??[],...ops.accounts,...ops.employees].some(row=>row.id!==a.id&&row.account?.toLowerCase()===account&&row.end===actor.end),"该登录账号已使用。");
      const password=a.password||current?.password;
      guard(typeof password==="string"&&password.length>=10&&password.length<=64,"密码须为 10 至 64 位。");
      const name=required(a.name,"成员姓名"),department=required(a.department,"所属部门");
      const phone=text(a.phone);
      guard(!phone||validPhone(phone),"请检查成员手机格式。");
      entry={id:current?.id??entityId("MB",ops.employees,now),name,account,end:actor.end,status:current?.status??"active",
        companyId:actor.companyId,companyName:company.name,role:a.role,password,department,phone};
      if(current) Object.assign(current,entry); else ops.employees.push(entry);
    } else {
      guard(current&&typeof a.enabled==="boolean","成员启停操作无效。");
      current.status=a.enabled?"active":"disabled";
    }
    syncActor(state,entry);
    syncCompany(state,company);
    return {id:entry.id,status:entry.status};
  }
  if(a.type==="department.save"){
    guard(role(actor,"supplier",["admin"]),"仅供应商管理员可管理部门。");
    const current=ops.departments.find(row=>row.id===a.id&&row.companyId===actor.companyId);
    if(a.id) guard(current,"部门不存在或无维护权限。");
    const name=required(a.name,"部门名称");
    guard(!ops.departments.some(row=>row.companyId===actor.companyId&&row.name===name&&row!==current),"部门名称已存在。");
    const parentId=text(a.parentId);
    const lineage=new Set([current?.id]);
    let parent=parentId;
    while(parent){
      guard(!lineage.has(parent),"部门不能隶属于自身或下级部门。");
      lineage.add(parent);
      const record=ops.departments.find(row=>row.id===parent&&row.companyId===actor.companyId);
      guard(record,"父级部门不存在或无维护权限。");
      parent=record.parentId;
    }
    const row={id:current?.id??entityId("BM",ops.departments,now),companyId:actor.companyId,name,parentId};
    if(current) Object.assign(current,row);else ops.departments.push(row);
    return row;
  }
  if(a.type==="organization.permissions"){
    guard(role(actor,"supplier",["admin"])&&suppliers.includes(a.role)&&a.role!=="admin","仅供应商管理员可维护受限岗位。");
    guard(Array.isArray(a.permissions)||typeof a.permissions==="string","岗位权限格式不正确。");
    const keys=Array.isArray(a.permissions)?a.permissions:a.permissions.split(/[,，\n]+/);
    let actionPermissions;
    if(a.actionRestricted!==undefined){
      guard(typeof a.actionRestricted==="boolean"&&Array.isArray(a.actionGroups)&&a.actionGroups.every(key=>
        supplierActionGroups.some(group=>group.id===key)),"请选择明确列出的供应商业务动作。");
      actionPermissions=a.actionRestricted?[...new Set(a.actionGroups)]:null;
    }
    (ops.companyRolePermissions[actor.companyId]??={})[a.role]=[...new Set(keys.map(text).filter(value=>/^[a-z][a-z-]{1,29}$/.test(value)))];
    if(actionPermissions!==undefined) (ops.companyActionPermissions[actor.companyId]??={})[a.role]=actionPermissions;
    return {id:a.role};
  }
  return undefined;
}
