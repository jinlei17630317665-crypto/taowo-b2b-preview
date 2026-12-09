import {campaignPrice, DAY, initializeOperations} from "./operations-state.mjs";

const activeAt=(row, now)=>row&&(row.validFrom??0)<=now&&(row.validUntil??Infinity)>now;
const discount=(row, goods)=>Math.min(goods, row.kind==="percent"?goods-Math.ceil(goods*row.rateBps/10000):row.discountCents??0);

export function quoteCheckoutAssets(state,actor,{couponId,goodsCents,supplierId,lines=[],now=Date.now()}) {
  if (!Number.isSafeInteger(goodsCents)||goodsCents<0) throw Error("商品小计无效。");
  const possible=(state.promotions??[]).filter(row=>row.supplierId===supplierId&&row.enabled&&row.status==="已启用"&&
    ["reduction","full-reduction","percent"].includes(row.kind??row.type)&&activeAt(row,now)&&goodsCents>=row.thresholdCents);
  const promotion=possible.sort((a,b)=>discount(b,goodsCents)-discount(a,goodsCents))[0];
  const standardPromotion=promotion?discount(promotion,goodsCents):0;
  const campaign=lines.reduce((total,line)=>{
    const activity=campaignPrice(state,supplierId,line.productCode,now);
    if(activity===null||!Number.isInteger(line.qty)||!Number.isInteger(line.unitPrice)||line.qty<=0||line.unitPrice<=0) return total;
    return total+Math.max(0,line.unitPrice-activity)*line.qty;
  },0);
  const promotionCents=Math.min(goodsCents,Math.max(standardPromotion,campaign));
  const coupon=couponId?(state.coupons??[]).find(row=>row.id===couponId&&row.buyerId===actor?.companyId&&row.supplierId===supplierId):null;
  if(couponId&&(!coupon||coupon.status!=="可使用"||!activeAt(coupon,now)||goodsCents<coupon.thresholdCents)) {
    throw Error("该优惠券不可用、已到期或商品金额未达门槛。");
  }
  const couponCents=coupon?discount(coupon,goodsCents-promotionCents):0;
  return {discountCents:promotionCents+couponCents,promotionCents,couponCents,
    promotionId:standardPromotion>=campaign?promotion?.id??null:null,campaignCents:campaign>standardPromotion?promotionCents:0,couponId:couponCents?coupon.id:null};
}

export function applyCheckoutAssets(state,actor,details) {
  const result=quoteCheckoutAssets(state,actor,details);
  if(result.couponId){
    if(!details.orderId) throw Error("优惠券占用须关联采购单。");
    const coupon=state.coupons.find(row=>row.id===result.couponId);
    coupon.status="已锁定使用";
    coupon.orderId=details.orderId;
    coupon.reservedAt=details.now??Date.now();
  }
  return result;
}

export function returnCheckoutAssets(state,orderId,now=Date.now()) {
  for(const coupon of state.coupons??[]){
    if(coupon.orderId!==orderId||coupon.status!=="已锁定使用") continue;
    coupon.status=activeAt(coupon,now)?"可使用":"已过期";
    delete coupon.orderId;
    delete coupon.reservedAt;
  }
}

export function rewardOrderPoints(state,order,now=Date.now()) {
  if(order.status!=="已完成"||!order.buyerId||!order.id) return 0;
  const ops=initializeOperations(state,now);
  if(ops.pointLedger.some(row=>row.orderId===order.id&&row.type==="采购订单奖励")) return 0;
  const net=Math.max(0,(order.paidCents??order.totalCents??0)-(order.refundedCents??0));
  const points=Math.floor(net*(state.rules.pointsPerYuan??1)/100);
  state.points[order.buyerId]=(state.points[order.buyerId]??0)+points;
  ops.pointLedger.push({buyerId:order.buyerId, orderId:order.id,type:"采购订单奖励", points, at:now});
  for(const coupon of state.coupons??[]){
    if(coupon.orderId===order.id&&coupon.status==="已锁定使用") {coupon.status="已核销";coupon.usedAt=now;}
  }
  return points;
}

export function availableCoupons(state, supplierId, now=Date.now()) {
  return (state.promotions??[]).filter(row=>row.kind==="coupon"&&row.enabled&&row.status==="已启用"&&
    (!supplierId||row.supplierId===supplierId)&&activeAt(row,now)&&(row.claimed??0)<(row.quantity??Infinity));
}

export function claimCoupon(state,actor,offerId,now=Date.now()) {
  initializeOperations(state,now);
  if(actor?.end!=="buyer") throw Error("仅采购企业可以领券。");
  const offer=availableCoupons(state,null,now).find(row=>row.id===offerId);
  if(!offer) throw Error("该优惠券已领完或不可领取。");
  if(state.coupons.some(row=>row.offerId===offerId&&row.buyerId===actor.companyId)) throw Error("本企业已领取过该券。");
  const coupon={id:offerId+"-"+actor.companyId,offerId,buyerId:actor.companyId,supplierId:offer.supplierId,
    title:offer.title,thresholdCents:offer.thresholdCents,discountCents:offer.discountCents,status:"可使用",
    validFrom:now,validUntil:offer.validUntil??now+30*DAY};
  state.coupons.push(coupon);
  offer.claimed=(offer.claimed??0)+1;
  return coupon;
}
