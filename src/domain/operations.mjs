import {executeBusiness, operationNotice} from "./operations-business.mjs";
import {executeContent} from "./operations-content.mjs";
import {executeIdentity} from "./operations-identity.mjs";
import {initializeOperations} from "./operations-state.mjs";
import {operationsActionAllowed} from "./operations-access.mjs";
import {guard} from "./trade-common.mjs";

export * from "./operations-state.mjs";
export * from "./operations-assets.mjs";
export * from "./operations-access.mjs";
export {operationsLevel, recordOperationEvent} from "./operations-business.mjs";
export {companyRoles,locateAdmission} from "./operations-identity.mjs";

export function executeOperations(state,actor,action,now=Date.now()){
  guard(typeof action?.type==="string","操作指令无效。");
  guard(operationsActionAllowed(state,actor,action.type),"本企业岗位未开放该操作。");
  const ops=initializeOperations(state,now);
  if(action.type==="favorite.toggle"){
    guard(actor?.end==="buyer","请登录采购企业账号。");
    let valid=false;
    if(action.kind==="products") valid=(state.catalogProducts??[]).some(row=>row.code===action.id);
    if(action.kind==="shops") valid=ops.companies.some(row=>row.id===action.id&&row.end==="supplier"&&row.status==="已准入正常");
    if(action.remove&&["products","shops"].includes(action.kind)) valid=Boolean(ops.saved[actor.companyId]?.[action.kind]?.includes(action.id))||valid;
    guard(valid,"找不到对应商品或店铺。");
    const items=(ops.saved[actor.companyId]??={products:[],shops:[]})[action.kind];
    const index=items.indexOf(action.id);
    if(index>=0) items.splice(index,1);
    else if(!action.remove) items.unshift(action.id);
    return {id:action.id,saved:index<0&&!action.remove};
  }
  const result=executeIdentity(state,ops,actor,action,now)??executeBusiness(state,ops,actor,action,now)??
    executeContent(state,ops,actor,action,now);
  guard(result!==undefined,"没有此业务操作。");
  if(action.type==="relationship.invite"){
    const end=actor.end==="buyer"?"supplier":"buyer";
    operationNotice(state,end,end==="buyer"?result.buyerId:result.supplierId,"收到新的企业合作邀请",result.notes,result.id,now);
  }
  if(action.type==="redemption.ship"){
    operationNotice(state,"buyer",result.buyerId,"积分兑换商品已发货",result.carrier+" · "+result.tracking,result.id,now);
  }
  return result;
}
