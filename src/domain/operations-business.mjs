import {claimCoupon} from "./operations-assets.mjs";
import {approvalRoleOptions,approverMatches,assertCleanContent,buyerAddresses,DAY,operationApprovers,operationsState} from "./operations-state.mjs";
import {entityId, guard, integerCents, required, role, text} from "./trade-common.mjs";

const buyers=["owner","procurement","receiver"];
const sellers=["admin","manager","sales"];
const pointWork=["admin","manager","warehouse","clerk"];
const companyOf=(ops,id,end)=>ops.companies.find(row=>row.id===id&&row.end===end&&row.status==="已准入正常");
const note=(a,label)=>required(a.reason,label);
const flowKinds=["sales","afterSales","material","marketing","customer","order"];

export function operationsLevel(state,supplierId,kind,totalCents=0){
  const flow=operationsState(state).flows[supplierId]?.[kind];
  if(!flow) return undefined;
  return flow.levels===1&&flow.escalateCents>0&&totalCents>=flow.escalateCents?2:flow.levels;
}

export function executeBusiness(state,ops,actor,a,now){
  const buyerId=actor?.companyId;
  if(a.type==="coupon.claim") return claimCoupon(state,actor,a.id,now);
  if(a.type==="address.save"||a.type==="address.delete"||a.type==="address.default"){
    guard(role(actor,"buyer",buyers),"当前角色没有收发货地址权限。");
    const old=ops.addresses.find(row=>row.id===a.id&&row.companyId===buyerId);
    if(a.id) guard(old,"地址不存在或不属于本企业。");
    const orderRows=buyerAddresses(state,buyerId);
    if(a.type==="address.delete"){
      guard(old,"地址不存在。");
      ops.addresses=ops.addresses.filter(row=>row.id!==old.id);
      if(old.default){
        const replacement=orderRows.find(row=>row.id!==old.id&&row.type===old.type);
        if(replacement) replacement.default=true;
      }
      return {id:old.id};
    }
    if(a.type==="address.default"){
      guard(old,"地址不存在。");
      for(const row of orderRows) if(row.type===old.type) row.default=row.id===old.id;
      return {id:old.id};
    }
    guard(["receive","return"].includes(a.addressType),"请选择地址用途。");
    const address={id:old?.id??entityId("DZ",ops.addresses,now),companyId:buyerId,type:a.addressType,
      name:required(a.name,"地址名称"),contact:required(a.contact,"联系人"),phone:required(a.phone,"手机号"),
      province:required(a.province,"省份"),city:required(a.city,"城市"),district:required(a.district,"区县"),
      address:required(a.address,"详细地址"),zip:text(a.zip),default:Boolean(a.default)};
    guard(/^\+?[\d -]{7,20}$/.test(address.phone)&&(!address.zip||/^\d{6}$/.test(address.zip)),"请检查手机号和邮编。");
    if(!orderRows.some(row=>row.id!==address.id&&row.type===address.type)) address.default=true;
    const changingDefault=old?.default&&old.type!==address.type;
    if(address.default) for(const row of orderRows) if(row.type===address.type) row.default=false;
    if(changingDefault){
      const replacement=orderRows.find(row=>row.id!==address.id&&row.type===old.type);
      if(replacement) replacement.default=true;
    }
    if(old) Object.assign(old,address); else ops.addresses.push(address);
    const sameType=ops.addresses.filter(row=>row.companyId===buyerId&&row.type===address.type);
    if(sameType.length&&!sameType.some(row=>row.default)) sameType[0].default=true;
    return address;
  }
  if(a.type==="carrier.save"){
    guard(role(actor,"buyer",buyers),"当前角色没有物流配置权限。");
    ops.carrierPreferences[buyerId]=Array.from(new Set(required(a.names,"常用物流").split(/[,，、\n]+/).map(text).filter(Boolean))).slice(0,20);
    return {id:buyerId};
  }
  if(a.type==="message.read"){
    guard(["buyer","supplier"].includes(actor?.end),"仅企业账号可查看站内信。");
    const rows=[...ops.messages,...state.notices??[]].filter(row=>row.companyId===buyerId&&
      (row.end===actor.end||!row.end&&actor.end==="buyer")&&(!a.id||row.id===a.id));
    if(a.id) guard(rows.length,"找不到该站内信。");
    for(const row of rows) (row.readBy??={})[actor.id]=now;
    return {id:a.id};
  }
  if(a.type==="shortcuts.save"){
    guard(["buyer","supplier"].includes(actor?.end),"请先登录企业账号。");
    guard(Array.isArray(a.keys)&&a.keys.length<=6,"最多选择 6 个常用入口。");
    ops.shortcuts[actor.id]=[...new Set(a.keys.filter(key=>/^[a-z][a-z-]{1,29}$/.test(key)))];
    return {id:actor.id};
  }
  if(a.type==="redemption.create"){
    guard(role(actor,"buyer",buyers),"当前角色不能兑换采购积分。");
    const product=ops.pointProducts.find(row=>row.id===a.id&&row.active&&companyOf(ops,row.supplierId,"supplier"));
    const address=buyerAddresses(state,buyerId).find(row=>row.type==="receive"&&row.id===a.addressId);
    const quantity=Number(a.quantity);
    guard(product&&address&&Number.isSafeInteger(quantity)&&quantity>0&&quantity<=product.stock,"请选择有效收货地址及可兑换数量。");
    const points=product.points*quantity;
    guard(Number.isSafeInteger(points)&&points<=(state.points[buyerId]??0),"企业积分不足。");
    const settlementCents=points*(state.rules.pointClearingCents??1);
    guard(Number.isSafeInteger(settlementCents),"积分清分金额超限。");
    const row={id:entityId("JF",ops.redemptions,now),buyerId,supplierId:product.supplierId,productId:product.id,name:product.name,
      quantity,points,settlementCents,status:"待发货",settled:false,address:structuredClone(address),createdAt:now,updatedAt:now,remarks:text(a.remarks)};
    state.points[buyerId]-=points;
    product.stock-=quantity;
    ops.redemptions.unshift(row);
    ops.pointLedger.unshift({buyerId,orderId:row.id,points:-points,type:"积分兑换",at:now});
    return row;
  }
  if(["redemption.ship","redemption.cancel","redemption.receive"].includes(a.type)){
    const row=ops.redemptions.find(record=>record.id===a.id);
    guard(row,"找不到积分兑换单。");
    if(a.type==="redemption.ship"){
      guard(role(actor,"supplier",pointWork)&&row.supplierId===buyerId&&row.status==="待发货","只有供货企业可发出待发货的兑换单。");
      row.carrier=required(a.carrier,"承运商");
      row.tracking=required(a.tracking,"运单号");
      row.status="待确认收货";
    } else if(a.type==="redemption.cancel"){
      guard(role(actor,"buyer",buyers)&&row.buyerId===buyerId&&row.status==="待发货","仅可取消本企业尚未发货的兑换单。");
      const product=ops.pointProducts.find(record=>record.id===row.productId);
      if(product) product.stock+=row.quantity;
      state.points[buyerId]=(state.points[buyerId]??0)+row.points;
      row.status="已取消";
      ops.pointLedger.unshift({buyerId,orderId:row.id,points:row.points,type:"取消兑换返还",at:now});
    } else {
      guard(role(actor,"buyer",buyers)&&row.buyerId===buyerId&&row.status==="待确认收货","仅收货方可确认该兑换单。");
      row.status="已完成";
      row.completedAt=now;
    }
    row.updatedAt=now;
    return row;
  }
  if(a.type==="relationship.invite"){
    guard(role(actor,"supplier",sellers)||role(actor,"buyer",["owner","procurement"]),"没有发起客商合作的权限。");
    const supplierId=actor.end==="supplier"?buyerId:a.partnerId, customerId=actor.end==="buyer"?buyerId:a.partnerId;
    guard(companyOf(ops,supplierId,"supplier")&&companyOf(ops,customerId,"buyer"),"请选择已开通企业。");
    guard(!ops.relationships.some(row=>row.supplierId===supplierId&&row.buyerId===customerId&&
      !["已拒绝","已终止","已驳回"].includes(row.status)),"双方已有合作关系或在途申请。");
    const levels=actor.end==="supplier"?0:operationsLevel(state,supplierId,"customer")??2;
    const discountBps=actor.end==="supplier"?Number(a.discountBps??10000):10000;
    guard(Number.isInteger(discountBps)&&discountBps>0&&discountBps<=10000,"拟合作折扣须为 1 至 10000 基点。");
    const row={id:entityId("HZ",ops.relationships,now),supplierId,buyerId:customerId,initiatedBy:actor.end,
      contact:required(a.contact,"合作联系人"),notes:note(a,"合作说明"),levels,discountBps,
      tier:actor.end==="supplier"?text(a.tier)||"标准企业":"标准企业",score:0,status:"待对方确认",createdAt:now,history:[{at:now,name:actor.name,decision:"发起合作"}]};
    ops.relationships.unshift(row);
    return row;
  }
  if(a.type==="supplier.preregister"){
    guard(role(actor,"supplier",sellers),"当前角色不可代录采购企业资质。");
    const name=required(a.name,"采购企业全称"),code=required(a.code,"统一社会信用代码").toUpperCase();
    const contact=required(a.contact,"企业负责人"),phone=required(a.phone,"登记电话");
    const discountBps=Number(a.discountBps),tier=required(a.tier,"拟授予等级");
    guard(/^[0-9A-Z]{18}$/.test(code)&&/^\+?[\d -]{7,20}$/.test(phone),"请检查企业信用代码或登记电话。");
    guard(Number.isInteger(discountBps)&&discountBps>0&&discountBps<=10000,"拟合作折扣须为 1 至 10000 基点。");
    guard(!ops.companies.some(row=>row.code===code),"该企业已建档，请直接发起合作邀请。");
    guard(!ops.buyerReferrals.some(row=>row.supplierId===buyerId&&row.code===code),"本企业已代录该客户。");
    assertCleanContent(state,name+" "+tier);
    const summary=required(a.notes,"合作说明");
    const row={id:entityId("DK",ops.buyerReferrals,now),supplierId:buyerId,name,code,contact,phone,tier,discountBps,
      notes:summary,author:actor.name,createdAt:now};
    ops.buyerReferrals.unshift(row);
    return row;
  }
  if(a.type==="complaint.create"||a.type==="complaint.resolve"){
    const relation=ops.relationships.find(row=>row.id===a.relationshipId);
    if(a.type==="complaint.create"){
      guard(relation?.status==="已建立合作"&&((role(actor,"buyer",buyers)&&relation.buyerId===buyerId)||
        (role(actor,"supplier",sellers)&&relation.supplierId===buyerId)),"只可对生效合作提交问题。");
      const reason=note(a,"投诉或问题描述");
      assertCleanContent(state,reason);
      const complaint={id:entityId("TS",ops.complaints,now),relationshipId:a.relationshipId,reason,
        reporter:actor.name,reporterEnd:actor.end,status:"待处理",createdAt:now};
      ops.complaints.unshift(complaint);return complaint;
    }
    const complaint=ops.complaints.find(row=>row.id===a.id);
    const owned=ops.relationships.find(row=>row.id===complaint?.relationshipId);
    guard(role(actor,"supplier",["admin","manager"])&&owned?.supplierId===buyerId&&complaint?.status==="待处理","当前没有可处理的投诉记录。");
    Object.assign(complaint,{reply:note(a,"处理结果"),processor:actor.name,status:"已处理",resolvedAt:now});return complaint;
  }
  if(a.type.startsWith("relationship.")){
    const row=ops.relationships.find(record=>record.id===a.id);
    guard(row&&((role(actor,"supplier",sellers)&&row.supplierId===buyerId)||(role(actor,"buyer",["owner","procurement"])&&row.buyerId===buyerId)),"客商关系不存在或无权限。");
    const authorizedManagers=actor.end==="supplier"&&["admin","manager"].includes(actor.role);
    let reason=text(a.reason);
    if(a.type==="relationship.reply"){
      guard(row.status==="待对方确认"&&actor.end!==row.initiatedBy&&typeof a.passed==="boolean","没有待确认合作邀请。");
      row.status=a.passed?(row.levels>0?"待一级审核":"已建立合作"):"已拒绝";
      if(!a.passed) reason=note(a,"拒绝原因");
    } else if(a.type==="relationship.review"){
      guard(authorizedManagers&&["待一级审核","待二级审核"].includes(row.status)&&typeof a.passed==="boolean","没有待审核客商申请。");
      if(!a.passed) reason=note(a,"驳回原因");
      row.status=a.passed?(row.status==="待一级审核"&&row.levels===2?"待二级审核":"已建立合作"):"已驳回";
    } else if(a.type==="relationship.end"){
      guard(row.status==="已建立合作","仅可终止已生效合作。");
      reason=note(a,"终止原因"); row.status="已终止";
    } else if(a.type==="relationship.rate"){
      const bps=Number(a.discountBps), score=Number(a.score);
      guard(authorizedManagers&&row.status==="已建立合作"&&Number.isInteger(bps)&&bps>0&&bps<=10000&&Number.isInteger(score)&&score>=0&&score<=100,"评分或折扣有误。");
      Object.assign(row,{discountBps:bps,score,tier:required(a.tier,"客户等级")});
    } else if(a.type==="relationship.visit"){
      guard(actor.end==="supplier"&&row.status==="已建立合作","仅合作供应商可登记考察。");
      ops.visits.unshift({id:entityId("KC",ops.visits,now),relationshipId:row.id,name:actor.name,conclusion:note(a,"考察结论"),at:now});
    } else if(a.type==="relationship.resubmit"){
      guard(actor.end===row.initiatedBy&&["已拒绝","已驳回"].includes(row.status),"仅发起方可重新提交未通过的合作。");
      row.notes=note(a,"更新合作说明");
      row.status="待对方确认";
    } else throw Error("不支持此客商操作。");
    row.history.push({at:now,name:actor.name,decision:row.status,reason});
    return row;
  }
  if(a.type==="flow.save"){
    guard((role(actor,"supplier",["admin"])&&flowKinds.includes(a.kind))||
      (role(actor,"buyer",["owner"])&&a.kind==="order"),"仅企业主账号可配置该审批流程。");
    const levels=Number(a.levels),escalateCents=Number(a.escalateCents??0);
    guard([0,1,2].includes(levels)&&Number.isSafeInteger(escalateCents)&&escalateCents>=0,"审批级别或升级门槛不合法。");
    const choices=approvalRoleOptions[a.kind];
    const approvers=choices&&(a.firstApprover||a.secondApprover)?[a.firstApprover,a.secondApprover]:undefined;
    if(approvers&&levels>0) guard(choices[0].includes(approvers[0])&&
      (!(levels===2||escalateCents>0)||choices[1].includes(approvers[1])),"请选择各审批节点的有效岗位。");
    (ops.flows[buyerId]??={})[a.kind]={levels,escalateCents,approvers,updatedAt:now};
    return {id:a.kind};
  }
  if(a.type==="store.save"||a.type==="store.status"){
    guard(role(actor,"supplier",["admin"]),"只有供应商管理员可设置门店。");
    const old=ops.stores.find(row=>row.id===a.id&&row.supplierId===buyerId);
    if(a.id) guard(old,"门店不存在或无权限。");
    if(a.type==="store.status"){
      guard(old&&typeof a.enabled==="boolean","门店操作无效。");
      old.active=a.enabled;return old;
    }
    const row={id:old?.id??entityId("MD",ops.stores,now),supplierId:buyerId,active:old?.active??true,
      name:required(a.name,"门店名称"),address:required(a.address,"门店地址"),hours:required(a.hours,"营业时间"),
      phone:required(a.phone,"电话"),pickup:Boolean(a.pickup)};
    if(old) Object.assign(old,row); else ops.stores.push(row);
    return row;
  }
  if(a.type==="promotion.save"){
    guard(role(actor,"supplier",sellers),"当前角色不可创建商家营销。");
    const old=state.promotions.find(row=>row.id===a.id&&row.supplierId===buyerId);
    if(a.id) guard(old&&["草稿","已驳回","已停用"].includes(old.status),"该营销单当前不能修改。");
    guard(["coupon","reduction","percent"].includes(a.kind),"请选择满减、满折或优惠券。");
    const title=required(a.title,"活动名称"), thresholdCents=integerCents(a.thresholdCents,"订单门槛");
    const discountCents=a.kind==="percent"?0:integerCents(a.discountCents,"减免金额");
    const rateBps=a.kind==="percent"?Number(a.rateBps):null;
    const quantity=Number(a.quantity||1), validFrom=Number(a.validFrom),validUntil=Number(a.validUntil);
    assertCleanContent(state,title);
    guard((a.kind==="percent"?Number.isInteger(rateBps)&&rateBps>0&&rateBps<10000:discountCents<thresholdCents)&&
      Number.isInteger(quantity)&&quantity>0&&quantity<=100000,"减免额度或库存不合法。");
    guard(Number.isFinite(validFrom)&&Number.isFinite(validUntil)&&validFrom<validUntil&&validUntil>now,"活动开始和截止时间有误。");
    const levels=operationsLevel(state,buyerId,"marketing",thresholdCents)??1;
    const submit=a.submit===true;
    const status=submit?(levels===0?"已启用":"待一级审核"):"草稿";
    const row={id:old?.id??entityId("YX",state.promotions,now),supplierId:buyerId,kind:a.kind,type:a.kind,title,
      thresholdCents,discountCents,rateBps,quantity,validFrom,validUntil,levels,status,enabled:status==="已启用",
      reviewerRoles:operationApprovers(state,buyerId,"marketing"),
      claimed:old?.claimed??0,notes:text(a.notes),history:[...(old?.history??[]),{at:now,name:actor.name,decision:status}]};
    if(old) Object.assign(old,row); else state.promotions.unshift(row);
    return row;
  }
  if(a.type==="promotion.review"||a.type==="promotion.disable"||a.type==="promotion.withdraw"){
    const row=state.promotions.find(record=>record.id===a.id&&record.supplierId===buyerId);
    guard(row&&role(actor,"supplier",["admin","manager"]),"没有该营销单的审批权限。");
    let reason="";
    if(a.type==="promotion.disable"){
      guard(row.status==="已启用","仅可停用当前有效活动。");
      reason=note(a,"停用原因");row.status="已停用";
    } else if(a.type==="promotion.withdraw"){
      guard(["待一级审核","待二级审核"].includes(row.status),"仅可撤回待审批活动。");
      row.status="草稿";
    } else{
      guard(["待一级审核","待二级审核"].includes(row.status)&&typeof a.passed==="boolean","营销单不在可审核节点。");
      guard(approverMatches(row,actor.role,row.status==="待二级审核"),"当前岗位无法审核此节点。");
      if(!a.passed) reason=note(a,"驳回原因");
      row.status=a.passed?(row.status==="待一级审核"&&row.levels===2?"待二级审核":"已启用"):"已驳回";
    }
    row.enabled=row.status==="已启用";
    row.history.push({at:now,name:actor.name,decision:row.status,reason});
    return row;
  }
  if(a.type==="campaign.offer"){
    guard(role(actor,"platform",["superadmin","operator"]),"只有平台运营可发布联合采购活动。");
    const previous=ops.campaigns.find(row=>row.id===a.id);
    if(a.id) guard(previous,"活动不存在。");
    const validFrom=Number(a.validFrom),validUntil=Number(a.validUntil);
    guard(Number.isFinite(validFrom)&&Number.isFinite(validUntil)&&validUntil>validFrom,"活动时间范围不合法。");
    const title=required(a.title,"活动名称"),description=required(a.description,"活动说明");
    assertCleanContent(state,title+" "+description);
    const offer={id:previous?.id??entityId("LH",ops.campaigns,now),title,description,validFrom,validUntil,active:Boolean(a.active)};
    if(previous) Object.assign(previous,offer); else ops.campaigns.unshift(offer);
    return offer;
  }
  if(a.type==="campaign.apply"){
    guard(role(actor,"supplier",sellers),"没有联合营销报名权限。");
    const offer=ops.campaigns.find(row=>row.id===a.campaignId&&row.active&&row.validFrom<=now&&row.validUntil>now);
    guard(offer,"该联合活动报名已关闭。");
    const previous=ops.campaignApplications.find(row=>row.campaignId===offer.id&&row.supplierId===buyerId);
    if(a.id) guard(previous?.id===a.id,"报名记录不属于本企业。");
    guard(!previous||["草稿","已驳回"].includes(previous.status),"本企业已提交活动报名。");
    const codes=Array.isArray(a.codes)?[...new Set(a.codes)]:[];
    const products=codes.map(code=>state.catalogProducts?.find(row=>row.code===code&&row.supplierId===buyerId&&row.status==="selling"));
    const specialCents=integerCents(a.specialCents,"联合活动含税单价");
    guard(products.length&&products.every(Boolean),"请选择当前企业至少一个有效在售商品。");
    const levels=operationsLevel(state,buyerId,"marketing",specialCents)??1;
    const status=a.submit===true?(levels===0?"已启用":"待一级审核"):"草稿";
    const row={id:previous?.id??entityId("BM",ops.campaignApplications,now),supplierId:buyerId,campaignId:offer.id,
      codes,specialCents,status,levels,reviewerRoles:operationApprovers(state,buyerId,"marketing"),history:[...previous?.history??[],{at:now,name:actor.name,decision:status}]};
    if(previous) Object.assign(previous,row); else ops.campaignApplications.unshift(row);
    return row;
  }
  if(a.type==="campaign.review"){
    const row=ops.campaignApplications.find(record=>record.id===a.id&&record.supplierId===buyerId);
    guard(row&&role(actor,"supplier",["admin","manager"]),"无联合活动审批权限。");
    guard(["待一级审核","待二级审核"].includes(row.status),"报名不在审核状态。");
    guard(approverMatches(row,actor.role,row.status==="待二级审核"),"当前岗位无法审核此节点。");
    guard(typeof a.passed==="boolean","请选择审核结果。");
    const reason=a.passed?"":note(a,"驳回原因");
    row.status=a.passed?(row.status==="待一级审核"&&row.levels===2?"待二级审核":"已启用"):"已驳回";
    row.history.push({at:now,name:actor.name,decision:row.status,reason});
    return row;
  }
  return undefined;
}

export function operationNotice(state,end,companyId,title,preview,reference,now=Date.now(),delivery){
  const ops=state.operations;
  if(!ops||!companyId||!end) return;
  const message={id:entityId("XX",ops.messages,now),end,companyId,title,preview,reference,at:now,readBy:{},...(delivery?{delivery}:{} )};
  ops.messages.unshift(message);
  return message;
}

export function recordOperationEvent(state,actor,action,result,now=Date.now()){
  const ops=state.operations;
  const template=ops?.templates.find(row=>row.active&&row.event===action.type);
  if(!template) return;
  const id=result?.orderId??result?.rfqId??result?.id??action.orderId??action.rfqId??action.id;
  const row=(state.orders??[]).find(record=>record.id===id)??(state.inquiries??[]).find(record=>record.id===id)??result;
  if(!row||!id) return;
  const end=actor?.end==="buyer"?"supplier":"buyer";
  const buyerId=row.buyerId??row.buyerCompanyId??(action.type.startsWith("quote.")?row.companyId:undefined);
  const companyId=end==="buyer"?buyerId:(row.supplierId??row.supplierCompanyId);
  const deliveryKey=[action.type,result?.id??id,action.type==="trade.credit.review"?result?.status??"":""].join(":");
  if(ops.messages.some(message=>message.companyId===companyId&&message.delivery?.key===deliveryKey)) return;
  operationNotice(state,end,companyId,template.title,template.text.replaceAll("{{id}}",id),id,now,
    {key:deliveryKey,templateId:template.id,event:template.event,status:"已发送"});
}
