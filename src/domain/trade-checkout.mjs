import {catalog,regions,unitPrice,agreementFor} from "./product-data.mjs";
import {projectCatalog,freightEstimate} from "./catalog.mjs";
import {reserveInventory,releaseInventory} from "./catalog-inventory.mjs";
import {buyerAddresses,defaultBuyerAddress,pickupStores,quoteCheckoutAssets,applyCheckoutAssets,returnCheckoutAssets,operationsLevel,operationApprovers} from "./operations.mjs";
import {guard,text,sum,entityId,role,BUY,SELL,creditFor,availableCredit,logOrder,paymentAllowed} from "./trade-common.mjs";
import {contractSnapshot} from "./trade-contracts.mjs";
import {scopedInvoiceTitle} from "./trade-profiles.mjs";

const allowedPayments=["online","transfer","credit"];
const allowedDelivery=["shipping","pickup"];
export const paymentLabels={online:"企业余额支付",transfer:"对公银行转账",credit:"授信账期支付"};
export const collectionLabels={platform:"平台代收",supplier:"供应商直收",credit:"账期结算"};
export const checkoutSource = (state,actor,now=Date.now()) => projectCatalog(state,state.catalogProducts??catalog,actor,now)
  .filter(product=>product.sellMode!=="询价"&&product.priceVisible!==false);
export function checkoutQuote(state,buyer,options={},now=Date.now()){
  const source=checkoutSource(state,buyer,now);
  const items=options.items??state.carts?.[buyer.companyId]??[];
  guard(items.length,"请在进货单中选择要结算的商品。");
  guard(new Set(items.map(row=>row.skuCode)).size===items.length,"所选规格存在重复，请先合并数量。");
  const groups=new Map();const quantities=new Map();
  for(const item of items) quantities.set(item.productCode,(quantities.get(item.productCode)??0)+Number(item.qty));
  for(const item of items){
    const product=source.find(row=>row.code===item.productCode);
    const sku=product?.skus.find(row=>row.code===item.skuCode);
    const qty=Number(item.qty);
    guard(sku && product.supplierId && product.priceVisible!==false,"进货单包含已下架或不可采购的商品。");
    guard(Number.isSafeInteger(qty)&&qty>=sku.moq&&(qty-sku.moq)%sku.step===0&&qty<=sku.stock,
      product.name+" 的采购数量不符合起订、步进或可用库存要求。");
    const group=groups.get(product.supplierId)??{supplierId:product.supplierId,supplierName:product.supplier,lines:[]};
    const price=unitPrice(product,sku,quantities.get(product.code),buyer);
    const amount=price*qty;
    guard(Number.isSafeInteger(amount)&&amount>=0,"商品金额超出可核算范围。");
    group.lines.push({id:sku.code,productCode:product.code,skuCode:sku.code,name:product.name,spec:sku.spec,unit:sku.unit??product.unit,
      priceBasis:sku.agreementCents!=null||agreementFor(product,buyer)!=null?"专属协议价":"阶梯价",
      weight:sku.weight??product.weight??0,freightId:product.freightId,qty,unitPrice:price,amountCents:amount});
    groups.set(group.supplierId,group);
  }
  const defaultAddress=defaultBuyerAddress(state,buyer.companyId);
  const addresses=buyerAddresses(state,buyer.companyId);
  const address=options.addressId?addresses.find(row=>row.id===options.addressId&&row.type==="receive"):defaultAddress;
  if(options.addressId) guard(address,"该收货地址不属于当前企业或已停用。");
  return [...groups.values()].map(group=>{
    const fulfill=options.fulfillments?.[group.supplierId]??{};
    const goodsCents=sum(group.lines,line=>line.amountCents);
    const fulfillment=fulfill.fulfillment??"shipping";
    guard(allowedDelivery.includes(fulfillment),"请选择有效交付方式。");
    const pickup=fulfillment==="pickup"?pickupStores(state,group.supplierId).find(row=>row.id===fulfill.pickupId):null;
    if(fulfillment==="pickup" && (fulfill.pickupId||options.requireAddress)) guard(pickup,"请选择该供应商启用的自提点。");
    const region=Object.keys(regions).find(key=>address?.province===regions[key][0])??"shanghai";
    const [,base,step,free]=regions[region];
    const freightGroups=new Map();
    for(const line of group.lines){
      const key=line.freightId??"";
      const band=freightGroups.get(key)??{quantity:0,weight:0,subtotalCents:0};
      band.quantity+=line.qty;band.weight+=(line.weight||1)*line.qty;band.subtotalCents+=line.amountCents;
      freightGroups.set(key,band);
    }
    const freightCents=fulfillment==="pickup"?0:[...freightGroups].reduce((amount,[templateId,band])=>
      amount+(freightEstimate(state,group.supplierId,{region,...band,templateId})??
        (band.subtotalCents>=free?0:base+Math.max(0,band.quantity-1)*step)),0);
    const discount=quoteCheckoutAssets(state,buyer,{couponId:fulfill.couponId,goodsCents,supplierId:group.supplierId,lines:group.lines,now});
    const nextOffer=(state.promotions??[]).filter(row=>row.supplierId===group.supplierId&&row.status==="已启用"&&row.enabled&&
      ["reduction","full-reduction"].includes(row.kind??row.type)&&(row.validFrom??0)<=now&&(row.validUntil??Infinity)>now&&row.thresholdCents>goodsCents)
      .sort((a,b)=>a.thresholdCents-b.thresholdCents)[0];
    const totalCents=goodsCents-discount.discountCents+freightCents;
    guard(Number.isSafeInteger(totalCents)&&totalCents>0,"订单应付金额须大于零。");
    if(options.requireAddress && fulfillment==="shipping") guard(address,"请先维护并选择企业收货地址。");
    const addressText=pickup?pickup.name+" · "+pickup.address:[address?.province,address?.city,address?.district,address?.address].filter(Boolean).filter((value,index,list)=>index===0||list[index-1]!==value).join(" ");
    return {...group,goodsCents,freightCents,...discount,totalCents,
      nextOffer:nextOffer?{missingCents:nextOffer.thresholdCents-goodsCents,discountCents:nextOffer.discountCents}:null,
      addressId:address?.id,address:addressText,contact:address?.contact,phone:address?.phone,pickup,
      fulfillment,receiver:pickup?{contact:address?.contact,phone:address?.phone}:address};
  });
}
function contractFor(state,data,row,now) {
  const contracts=state.orders.filter(order=>order.contract).map(order=>order.contract);
  return {id:entityId("HT",contracts,now),status:"待买方确认",...contractSnapshot(state,row),
    sellerSignedAt:now,buyerSignedAt:null,revisionReason:"",trail:[]};
}
export function readyForPayment(state,data,order,now) {
  order.status=order.useContract?"待确认电子合同":"待支付";
  if(order.useContract) order.contract=contractFor(state,data,order,now);
  else order.paymentDueAt=now+(state.rules?.unpaidHours??24)*3_600_000;
}
export function createCheckout(state,data,actor,action,now) {
  const deputy=action.type==="trade.deputy";
  const direct=action.mode==="direct";
  guard(deputy?role(actor,"supplier",SELL):role(actor,"buyer",BUY),"当前角色没有开单权限。");
  const account=deputy?(state.buyers??[]).find(row=>row.id===action.buyerId):null;
  guard(!deputy||account,"请选择有效采购企业。");
  const buyer=deputy?{id:actor.id,end:"buyer",role:"procurement",companyId:account.id,companyName:account.name}:actor;
  const invoiceProfile=scopedInvoiceTitle(state,buyer.companyId,action.invoiceTitleId);
  const cart=state.carts?.[buyer.companyId]??[];
  const submissionId=text(action.submissionId);
  if(submissionId){
    const previous=state.orders.filter(row=>row.submitKey===submissionId&&row.createdBy===actor.id&&row.buyerId===buyer.companyId);
    if(previous.length) return previous;
  }
  if(!deputy && !direct && action.items) guard(action.items.every(item=>cart.some(row=>row.productCode===item.productCode&&row.skuCode===item.skuCode)),"进货单已变动，请重新确认商品。");
  const groups=checkoutQuote(state,buyer,{...action,requireAddress:true},now);
  const payment=action.payment??"online";
  guard(allowedPayments.includes(payment),"请选择有效付款方式。");
  let collection=action.collection??"platform";
  if(payment==="credit") collection="credit";
  if(payment==="online") collection="platform";
  const rules=state.rules??{};
  guard(deputy?groups.every(row=>row.supplierId===actor.companyId):true,"代客开单只能选择本企业商品。");
  guard(groups.every(row=>paymentAllowed(state,row.supplierId,buyer.companyId,payment)),"部分供应商未对该采购企业开放所选付款方式。");
  guard(["platform","supplier","credit"].includes(collection)&&
    !(collection==="platform"&&rules.platformCollect===false)&&
    !(collection==="supplier"&&rules.directCollect===false)&&
    !(payment==="credit"&&rules.creditEnabled===false),"该交易结算渠道未启用。");
  if(payment==="credit") for(const group of groups)
    guard(availableCredit(creditFor(data,buyer.companyId,group.supplierId,now),now)>=group.totalCents,"可用授信额度不足，请选择其他付款方式。");
  const policy=rules.purchaseApproval?.[buyer.companyId];
  const result=groups.map(group=>{
    const roles=(state.accounts??[]).filter(row=>row.companyId===buyer.companyId).map(row=>row.role);
    const defaultLevels=direct&&actor.role==="procurement"&&roles.includes("approver1")?(roles.includes("approver2")?2:1):0;
    const levels=policy?.enabled===false?0:Number(policy?.levels??policy?.approvalLevels??
      operationsLevel(state,buyer.companyId,"order",group.totalCents)??defaultLevels);
    const salesLevels=Number(operationsLevel(state,group.supplierId,"sales",group.totalCents)??(deputy?1:0));
    const order={...group,id:entityId("CG",state.orders,now),buyerId:buyer.companyId,buyerName:buyer.companyName,
      source:deputy?"供应商代客开单":direct?"现货采购":"进货单下单",payment,collection,createdAt:now,updatedAt:now,createdBy:actor.id,submitKey:submissionId,
      note:text(action.note),invoiceTitle:invoiceProfile?.title??text(action.invoiceTitle),invoiceProfile,approvalSteps:[],approvalLevels:levels,
      salesLevels,reviewerRoles:operationApprovers(state,group.supplierId,"sales"),useContract:Boolean(action.useContract),contract:null};
    if(action.draft&&direct){order.status="待提交";order.stockReserved=false;}
    else{
      for(const line of order.lines) reserveInventory(state,order.supplierId,line.skuCode,line.qty,order.id);
      order.stockReserved=true;
      applyCheckoutAssets(state,buyer,{couponId:order.couponId,goodsCents:order.goodsCents,supplierId:order.supplierId,orderId:order.id,lines:order.lines,now});
      if(levels) order.status="待一级审核";
      else if(salesLevels) order.status="待商家初审";
      else readyForPayment(state,data,order,now);
    }
    logOrder(order,action.draft&&direct?"保存采购单草稿":"创建采购订单",actor,now);
    state.orders.push(order);
    return order;
  });
  if(!deputy && !direct && state.carts) state.carts[buyer.companyId]=cart.filter(item=>!result.some(order=>order.lines.some(line=>line.skuCode===item.skuCode)));
  return result;
}
export function resubmitCheckout(state,data,actor,action,order,now){
  const maybeChanges=action.lines??[];
  const hasSku=order.lines.some(line=>line.skuCode);
  if(hasSku){
    const existing=order.lines.filter(row=>row.skuCode);
    const items=existing.map(line=>({
      productCode:line.productCode,skuCode:line.skuCode,qty:Number(maybeChanges.find(row=>row.lineId===line.id)?.qty??line.qty)
    }));
    if(order.stockReserved){
      for(const line of existing)releaseInventory(state,order.supplierId,line.skuCode,line.qty,order.id);
      state.catalogReservations=state.catalogReservations.filter(row=>row.reference!==order.id||row.shipped!==0||row.reserved!==0);
      returnCheckoutAssets(state,order.id,now);
    }
    const options={items,addressId:order.addressId,requireAddress:true,fulfillments:{[order.supplierId]:{
      fulfillment:order.fulfillment,pickupId:order.pickup?.id,couponId:order.couponId}}};
    const [updated]=checkoutQuote(state,actor,options,now);
    guard(updated.supplierId===order.supplierId,"规格的供应商已变动，请重新采购。");
    for(const line of updated.lines)reserveInventory(state,order.supplierId,line.skuCode,line.qty,order.id);
    applyCheckoutAssets(state,actor,{couponId:updated.couponId,goodsCents:updated.goodsCents,supplierId:order.supplierId,orderId:order.id,lines:updated.lines,now});
    Object.assign(order,updated,{stockReserved:true});
  }
  if(action.note!==undefined)order.note=text(action.note);
  if(order.approvalLevels>0)order.status="待一级审核";
  else if(order.salesLevels>0)order.status="待商家初审";
  else readyForPayment(state,data,order,now);
  logOrder(order,"提交采购订单",actor,now);
}
