import {settlementType,tradeLineLimits} from "../domain/trade.mjs";
import {role,BUY,SELL,PLATFORM_FINANCE} from "../domain/trade-common.mjs";
import {h,money,date,badge,nav,command,notice,box,detail,actions,present,table,input,textarea,select,form,listTools,deny,attachment,carrierChoices} from "./trade-ui.mjs";

const states=["已完成","待确认收货","已发货"];
const returnTo=ctx=>nav(ctx.view,"← 返回售后列表");
const logistics=(state,buyerId)=>select("物流公司","carrier",carrierChoices(state,buyerId))+input("物流单号","tracking","","text",'required maxlength="64"');
export function aftersalesPage(ctx,trade){
  const {actor,end,state}=ctx;
  const buyer=role(actor,"buyer",BUY);
  const seller=role(actor,"supplier",SELL);
  const platform=role(actor,"platform",["operator","finance","superadmin"]);
  const platformFinance=role(actor,"platform",PLATFORM_FINANCE);
  if(ctx.id.endsWith("~new")&&(buyer||seller)){
    const orderId=ctx.id.split("~")[0];
    const order=trade.orders.find(row=>row.id===orderId&&states.includes(row.status));
    if(!order) return deny(ctx,ctx.view);
    const lines=tradeLineLimits({aftersales:trade.aftersales},order).filter(line=>line.available>0);
    if(!lines.length) return present("创建售后","售后服务",box("可处理明细",notice("该订单各规格已达到可处理上限。")),{back:returnTo(ctx)});
    const list=table([["商品"],["规格"],["订单数量",1],["剩余数量",1],["申请数量",1]],lines.map(line=>[
      h(line.name),h(line.spec),h(line.qty),h(line.available),input(line.name+"数量","line:"+line.id,0,"number",'min="0" step="1" max="'+line.available+'"')]));
    return present("创建售后申请","售后服务",box("需要处理的商品",
      '<form data-trade-form="after.open" data-order="'+h(orderId)+'">'+list+
      '<div class="rfq-grid">'+select("申请类型","kind",[["退款","仅退款"],["退货退款","退货退款"],["换货","换货"],["维修","维修"]])+
      textarea("问题说明","reason","",'required maxlength="400"')+input("现场图片或凭证","attachment","","file",'accept=".pdf,.jpg,.jpeg,.png"')+
      '</div><p data-trade-refund-preview aria-live="polite"></p>'+actions(nav(ctx.view,"取消")+'<button type="submit" class="btn btn-primary">提交售后申请</button>')+'</form>'),
      {back:returnTo(ctx),subtitle:"订单 "+order.id+" · "+order.supplierName});
  }
  if(ctx.id){
    const row=trade.aftersales.find(item=>item.id===ctx.id);
    if(!row) return deny(ctx,ctx.view);
    const order=trade.orders.find(item=>item.id===row.orderId);
    const stage=row.status;
    const opts={id:row.id};
    let next="";
    const decision=(type,label)=>actions(command(type,"驳回",row.id,"","reject")+command(type,label,row.id,"","approve",true));
    if(seller&&(stage==="待商家审核"||stage==="待商家复核"&&row.firstReviewer!==actor.id&&["manager","admin"].includes(actor.role)))
      next+=decision("after.review","审核通过");
    if(buyer&&stage==="待买家退回") next+=form("after.return","提交回寄物流",logistics(state,row.buyerId),opts);
    if(seller&&stage==="待验收") next+=decision("after.inspect","验收通过");
    if(seller&&stage==="待商家处理") next+=form("after.reship","登记处理后寄出",logistics(state,row.buyerId),opts);
    if(platform&&["待复核","待商家审核","待退款"].includes(stage))
      next+=actions(command("after.arbitrate","仲裁驳回",row.id,"","reject")+command("after.arbitrate","仲裁支持售后",row.id,"","approve"));
    if(stage==="待退款"&&order&&(settlementType(order)==="platform"?platformFinance:seller))
      next+=order.payment==="transfer"?form("after.refund","登记原路退款",input("退款流水号","reference","","text",'required minlength="5" maxlength="64"'),opts):
        actions(command("after.refund","确认退款",row.id,"","",true));
    if(buyer&&stage==="待买家确认") next+=actions(command("after.confirm","确认售后完成",row.id,"","",true));
    if(buyer&&["待商家审核","待买家退回","已驳回"].includes(stage)) next+=actions(command("after.cancel","撤回申请",row.id));
    return present(row.id,"售后服务",box("处理单据",detail([["采购单号",row.orderId],["采购企业",row.buyerName],["供应商",row.supplierName],
      ["售后类型",row.kind],["申请原因",row.reason],["凭证资料",row.evidence],["预计退款",money(row.amount)],["审核意见",row.reviewReason],
      ["验收意见",row.inspection?.reason],["退回物流",row.returnShipment?row.returnShipment.carrier+" "+row.returnShipment.tracking:null],
      ["退件地址",row.returnAddress?.address],["退件联系人",row.returnAddress?.contact],["退件联系电话",row.returnAddress?.phone],
      ["补发物流",row.replacement?row.replacement.carrier+" "+row.replacement.tracking:null],["退款去向",row.refund?.method]])+
      attachment(row.evidence,row.document)+next)+
      box("申请处理的商品",table([["商品"],["规格"],["数量",1],["金额",1]],row.lines.map(line=>[h(line.name),h(line.spec),h(line.qty),money(line.amount)])))+
      box("售后流转记录",table([["处理节点"],["经办人"],["处理意见"],["时间"]],row.history.map(record=>[h(record.event),h(record.actor),h(record.detail),date(record.at)]))),
      {back:returnTo(ctx),status:stage});
  }
  const orders=trade.orders.filter(row=>row.paidCents>0&&states.includes(row.status)&&tradeLineLimits({aftersales:trade.aftersales},row).some(line=>line.available>0));
  const reviews=platform?box("交易评价监管",listTools(trade.reviews)+table([["采购单号"],["商品"],["采购企业"],["供应商"],["质量 · 交期 · 服务"],["评价"],["状态"],["操作"]],
    trade.reviews.map(row=>[h(row.orderId),h(row.productNames?.join("、")),h(row.buyerName),h(row.supplierName),
      h(Object.values(row.ratings??{overall:row.stars}).join(" · ")),h(row.body),badge(row.status),
      actor.role!=="finance"?command("review.moderate",row.status==="已屏蔽"?"恢复展示":"屏蔽评价",row.id,"",row.status==="已屏蔽"?"approve":"reject"):""]))):"";
  return present(platform?"平台售后仲裁":buyer?"退货退款与售后":"商家售后处理","售后服务",
    box("售后单据",listTools(trade.aftersales)+table([["售后单号"],["采购订单"],["售后类型"],["申请退款",1],["状态"],["申请时间"],["操作"]],
      trade.aftersales.map(row=>[h(row.id),h(row.orderId),h(row.kind),money(row.amount),badge(row.status),date(row.createdAt),nav(ctx.view,"查看售后",row.id)])))+
    (buyer||seller?box("可申请售后的订单",table([["采购订单"],["采购企业"],["供应商"],["净实付",1],["操作"]],
      orders.map(order=>[h(order.id),h(order.buyerName),h(order.supplierName),money(order.paidCents-(order.refundedCents??0)),nav(ctx.view,"申请售后",order.id+"~new")]))):"")+reviews);
}
