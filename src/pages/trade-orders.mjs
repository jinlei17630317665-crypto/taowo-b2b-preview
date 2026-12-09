import {checkoutQuote,checkoutSource,collectionLabels,paymentLabels,readTrade,invoiceFree,settlementType,tradeLineLimits,isDeliveryReady} from "../domain/trade.mjs";
import {BUY,CASH,RECEIVE,SHIP,SELL,PAYEE,PLATFORM_FINANCE,role} from "../domain/trade-common.mjs";
import {buyerAddresses,pickupStores} from "../domain/operations.mjs";
import {buyerFinanceProfiles} from "../domain/trade-profiles.mjs";
import {h,money,date,badge,nav,command,notice,box,detail,actions,present,table,input,textarea,check,select,currency,submit,grid,form,listTools,deny,attachment,carrierChoices} from "./trade-ui.mjs";

export function orderTable(ctx,rows,{filter=true}={}){
  const tools=filter&&rows.length?listTools(rows):"";
  return tools+table([["采购单号"],["采购企业"],["供应商"],["采购来源"],["物流单号"],["状态"],["应付金额",1],["更新时间"],["操作"]],
    rows.map(row=>[h(row.id),h(row.buyerName),h(row.supplierName),h(row.source),h(row.delivery?.tracking??row.pickup?.name),badge(row.status),money(row.totalCents),date(row.updatedAt),
      nav(ctx.view==="orders"?"contract":ctx.view,"查看订单",row.id)]));
}
export function orderSummary(order){
  return box("采购信息",detail([["订单来源",order.source],["采购企业",order.buyerName],["供应商",order.supplierName],
    ["交付方式",order.fulfillment==="pickup"?"到店自提":"物流配送"],["交付地址",order.address],["收货联系人",order.contact],["电话",order.phone],["订单备注",order.note]]))+
    box("锁定采购明细",table([["商品"],["规格"],["数量",1],["单位"],["含税单价",1],["金额",1]],
      order.lines.map(line=>[h(line.name),h(line.spec),h(line.qty),h(line.unit),money(line.unitPrice),money(line.amountCents)])));
}
export function renderOrderTrade(ctx,order){
  const {actor,state,end}=ctx;
  const trade=readTrade(state,actor);
  const cash=role(actor,"buyer",CASH);
  const seller=role(actor,"supplier",SELL);
  const platform=role(actor,"platform",PLATFORM_FINANCE);
  const payee=role(actor,"supplier",PAYEE);
  const wallet=trade.wallets[0];
  const verify=settlementType(order)==="supplier"?payee:platform;
  const payeeInformation=state.trade?.payees?.[settlementType(order)==="supplier"?order.supplierId:"platform"];
  const notes=detail([["付款方式",paymentLabels[order.payment]??"未选择"],["结算方式",collectionLabels[settlementType(order)]],
    ["应付金额",money(order.totalCents)],["已付款",money(order.paidCents)],["已退款",money(order.refundedCents)],
    ["运费",money(order.freightCents)],["优惠金额",money(order.discountCents)],["取消原因",order.cancelReason],["退款流水号",order.cancelRefundReference],["审批驳回",order.rejectReason]]);
  const proof=order.proof?detail([["凭证流水号",order.proof.reference],["已上传文件",order.proof.filename],["状态",order.proof.status],["核验意见",order.proof.reason],
    ["付款账户",order.proof.bank?order.proof.bank.bank+" · 尾号 "+order.proof.bank.lastDigits:null],
    ["付款摘要",order.proof.memo]])+attachment(order.proof.filename,order.proof.document):"";
  const orderId=order.id;
  const availableInvoice=invoiceFree({invoices:trade.invoices},order);
  let payment="";
  let transaction="";
  let final="";
  if(order.status==="待支付"&&cash){
    const banks=buyerFinanceProfiles(state,actor.companyId).banks;
    const payingBank=banks.length?select("本企业付款账户","bankId",[["","其他对公账户"],...banks.map(row=>[row.id,row.bank+" · 尾号 "+row.account.slice(-4)])],
      banks.find(row=>row.isDefault)?.id):"";
    if(order.payment==="transfer") payment=(payeeInformation?
      detail([["收款银行",payeeInformation.bank],["收款账户",payeeInformation.account],["对公户名",payeeInformation.beneficiary]]):
      '<p>付款前请向收款方核对该单的对公账户。</p>')+form("proof","提交转账凭证",input("银行流水号","reference","","text",'required minlength="5" maxlength="64"')+
      payingBank+input("银行回执","attachment","","file",'accept=".pdf,.jpeg,.jpg,.png"')+textarea("凭证说明","memo","",'maxlength="200"'),{orderId});
    else payment=detail([["可用企业余额",order.payment==="online"?money(wallet?.balance):undefined]])+
      actions(command("pay","确认"+(order.payment==="credit"?"授信付款":"余额付款"),"",orderId,"",true));
  }
  if(order.status==="待确认支付结果"&&verify) payment=form("verify","确认到账",currency("实际到账金额（元）","matchedCents",order.totalCents),{orderId,
    close:command("verify","驳回凭证","",orderId,"reject")});
  if(isDeliveryReady(order)&&role(actor,"supplier",SHIP)){
    if(order.fulfillment==="pickup") transaction=actions(command("pickup.open","录入自提核销码","",orderId,"",true))+
      '<dialog class="confirmation" data-trade-pickup-dialog aria-label="核销到店自提"><h2>核销到店自提</h2>'+
      detail([["订单",order.id],["自提网点",order.pickup?.name]])+
      form("pickup","核销并确认交付",input("买家自提核销码","code","","text",'required inputmode="numeric" pattern="[0-9]{6}"')+
         input("实际提货人","recipient"),{orderId,close:command("pickup.close","返回")})+'</dialog>';
    else{
      const orderBins=[...new Set((state.catalogReservations??[]).filter(row=>row.reference===order.id)
        .flatMap(row=>row.allocations.filter(item=>item.remaining>0).map(item=>item.warehouseId)))];
      const warehouse=select("发货仓库","warehouseId",[["","按订单锁定仓自动出库"],...(state.catalogWarehouses??[])
        .filter(row=>row.active&&orderBins.length===1&&row.id===orderBins[0]).map(row=>[row.id,row.name+" · "+row.bin])]);
      const freight=order.freightDispatch;
      if(!freight||freight.status==="已确认承运")transaction=form("ship","确认发货",select("承运商","carrier",
        freight?[[freight.carrier,freight.carrier]]:carrierChoices(state,order.buyerId))+
        input("物流单号","tracking","","text",'required maxlength="64"')+warehouse,{orderId});
      if(!freight)transaction+=form("freight.request","发起大宗物流询价",textarea("大宗运输要求","note","","required"),{orderId});
      if(freight?.status==="待承运报价")transaction+=form("freight.quote","录入承运报价",input("承运企业","carrier","","text","required")+
        currency("承运报价（元）"),{orderId});
      if(freight?.status==="待确认承运")transaction+=detail([["承运企业",freight.carrier],["报价金额",money(freight.amount)],["交运要求",freight.note]])+
        actions(command("freight.confirm","确认承运报价","",orderId,"",true));
    }
  }
  if(end==="buyer"&&order.fulfillment==="pickup"&&order.pickupCode&&order.status==="待自提核销")
    transaction=detail([["核销码",order.pickupCode],["到店地址",order.address],["营业时间",order.pickup?.hours]]);
  if(order.delivery) transaction=detail([["承运商",order.delivery.carrier],["物流单号",order.delivery.tracking],["签收网点",order.delivery.pickupName],
    ["实际提货人",order.delivery.recipient],["交付时间",date(order.delivery.at)]]);
  if(order.status==="待确认收货"&&role(actor,"buyer",RECEIVE)) transaction+=actions(command("receive","确认收货","",orderId,"",true));
  if(["待一级审核","待二级审核"].includes(order.status)&&role(actor,"buyer",order.status==="待一级审核"?["approver1"]:["approver2"]))
    final+=actions(command("approve","驳回审批","",orderId,"reject")+command("approve","审核通过","",orderId,"approve",true));
  if(["待提交","审核驳回","商家驳回"].includes(order.status)&&role(actor,"buyer",BUY)){
    const quantities=order.lines.filter(line=>line.skuCode).map(line=>input(line.name+"采购数量","line:"+line.id,line.qty,"number",'required min="1" step="1"')).join("");
    final+=form("resubmit",order.status==="待提交"?"提交采购订单":"修改后重新提交",
      quantities+textarea("采购备注","note",order.note,'maxlength="300"'),{orderId});
  }
  if(seller&&(order.status==="待商家初审"||order.status==="待商家复核"&&order.firstSellerReviewer!==actor.id&&["admin","manager"].includes(actor.role)))
    final+=actions(command("sale-review","驳回销售单","",orderId,"reject")+command("sale-review","审核销售单","",orderId,"approve",true));
  const canCancel=["待提交","待支付","待一级审核","待二级审核","审核驳回","待商家初审","待商家复核","商家驳回","待确认电子合同","待确认支付结果","待发货","待自提核销"].includes(order.status);
  if(canCancel&&order.payment==="transfer"&&order.paidCents>0){
    if(verify) final+=form("cancel","登记对公退款并取消",input("退款银行流水号","reference","","text",'required minlength="5" maxlength="64"')+
      textarea("取消及退款原因","reason","","required"),{orderId});
  }else if(canCancel&&(role(actor,"buyer",BUY)||seller||(end==="platform"&&actor.role!=="finance")))
    final+=actions(command("cancel","取消订单","",order.id));
  if(cash&&availableInvoice>0&&order.status!=="已取消") final+=actions(nav("buyer-bills","申请发票",order.id+"~invoice"));
  if(["已完成","待确认收货","已发货"].includes(order.status)&&(role(actor,"buyer",BUY)||seller)){
    const allowed=tradeLineLimits({aftersales:trade.aftersales},order).some(line=>line.available>0);
    if(allowed) final+=actions(nav(seller?"supplier-aftersales":"buyer-aftersales","申请售后",order.id+"~new"));
  }
  if(role(actor,"buyer",BUY)&&order.status==="已完成"&&!order.reviewId) final+=
    form("review","发布采购评价",[["商品质量","quality"],["履约交期","delivery"],["服务评价","service"]].map(([label,key])=>
      select(label,key,[[5,"5 星"],[4,"4 星"],[3,"3 星"],[2,"2 星"],[1,"1 星"]],5)).join("")+
    textarea("评价内容","body","",'required maxlength="320"'),{orderId});
  return '<div data-trade-embedded><p class="rfq-error" data-trade-error role="alert" hidden></p>'+
    box("付款与财务",notes+proof+payment)+
    (transaction?box("配送与签收",transaction):"")+
    (final?box("后续处理",final):"")+
    (order.history?.length?box("流转记录",table([["业务节点"],["处理人"],["备注"],["操作时间"]],
      order.history.slice().reverse().map(event=>[h(event.event),h(event.actor),h(event.detail),date(event.at)]))):"")+"</div>";
}
function buyerCheckoutFields(ctx,groups,buyerId){
  const addresses=buyerAddresses(ctx.state,buyerId).filter(row=>row.type==="receive");
  const addressSelect=select("企业收货地址","addressId",[["","默认收货地址"],...addresses.map(row=>[row.id,[row.name,row.address,row.contact].filter(Boolean).join(" · ")])]);
  const paymentSelect=select("付款方式","payment",Object.entries(paymentLabels).filter(([key])=>(key!=="credit"||ctx.state.rules?.creditEnabled!==false)&&
    (key!=="online"||ctx.state.rules?.platformCollect!==false)&&
    (key!=="transfer"||ctx.state.rules?.platformCollect!==false||ctx.state.rules?.directCollect!==false)));
  const collection=select("对公收款方","collection",[["platform","平台收款账户"],["supplier","供应商收款账户"]]
    .filter(([key])=>key==="platform"?ctx.state.rules?.platformCollect!==false:ctx.state.rules?.directCollect!==false));
  const subForms=groups.map(group=>{
    const stores=pickupStores(ctx.state,group.supplierId);
    const coupons=(ctx.state.coupons??[]).filter(row=>row.buyerId===buyerId&&row.supplierId===group.supplierId&&row.status==="可使用");
    const id=group.supplierId;
    return '<section><h3>'+h(group.supplierName)+'</h3>'+grid(
      select("交付方式","fulfillment:"+id,[["shipping","物流配送"],...(stores.length?[["pickup","到店自提"]]:[])])+
      select("自提网点","pickup:"+id,[["","请选择网点"],...stores.map(row=>[row.id,row.name+" · "+row.address])])+
      select("优惠券","coupon:"+id,[["","不使用"],...coupons.map(row=>[row.id,(row.name??"企业优惠券")+" · "+money(row.thresholdCents)+" 起减 "+money(row.discountCents)])]))+"</section>";
  }).join("");
  const titles=buyerFinanceProfiles(ctx.state,buyerId).titles;
  const titleField=titles.length?select("发票抬头与资质","invoiceTitleId",[["","暂不指定"],...titles.map(row=>[row.id,row.title+" · "+row.invoiceType])],
    titles.find(row=>row.isDefault)?.id):input("发票抬头","invoiceTitle","","text",'maxlength="120"');
  return grid(addressSelect+paymentSelect+collection+titleField+textarea("订单备注","note","",'maxlength="300"'))+
    (ctx.end==="buyer"?actions(nav("addresses","维护收货地址")):"")+
    check("生成电子购销合同","useContract")+'<div class="rfq-checkout-groups" data-trade-checkout-groups>'+subForms+'</div>';
}
function cartQuote(groups){
  const total=groups.reduce((amount,row)=>amount+row.totalCents,0);
  if(!groups.length) return notice("请选择企业、规格和采购数量。");
  return groups.map(group=>'<section><h3>'+h(group.supplierName)+'</h3>'+
    (group.nextOffer?'<p>再购 '+money(group.nextOffer.missingCents)+' 可享 '+money(group.nextOffer.discountCents)+' 优惠</p>':
      group.promotionCents?'<p>已享店铺活动优惠 '+money(group.promotionCents)+'</p>':"")+
    table([["商品及规格"],["数量",1],["含税单价",1],["小计",1]],group.lines.map(line=>[
      h(line.name)+"<small> · "+h(line.spec)+"</small>",h(line.qty)+" "+h(line.unit),money(line.unitPrice)+"<small> · "+h(line.priceBasis)+"</small>",money(line.amountCents)]))+
    detail([["商品小计",money(group.goodsCents)],["运费",money(group.freightCents)],["优惠金额",money(group.discountCents)],["本供应商实付",money(group.totalCents)]])+
    '</section>').join("")+detail([["拆分订单",groups.length+" 笔"],["选购规格",groups.reduce((total,row)=>total+row.lines.length,0)+" 种"],
      ["货品数量",groups.reduce((total,row)=>total+row.lines.reduce((sum,line)=>sum+line.qty,0),0)],
      ["合计优惠",money(groups.reduce((sum,row)=>sum+row.discountCents,0))],["订单合计",money(total)]]);
}
function itemEditor(source){
  const suppliers=[...new Map(source.map(product=>[product.supplierId,product.supplier])).entries()];
  const row=(quantity,index)=>grid(select("商品规格","sku:"+index,[["","请选择规格"],...source.flatMap(product=>product.skus.map(sku=>[
    sku.code,product.name+" · "+sku.spec+"｜"+product.supplier+" · 起订 "+sku.moq]))])+input("订货数量","qty:"+index,quantity,"number",'min="1" step="1"'));
  return grid(select("合作供应商","selectedSupplier",[["","全部供应商"],...suppliers])+input("商品名称或编码","skuFilter","","search"))+
    '<div data-trade-item-rows>'+row(1,0)+'</div>'+
    '<template data-trade-item-template>'+row(1,"__row__")+'</template>'+actions(command("item.add","再添一行"));
}
function cartEditor(ctx,buyer,source,selection){
  const cart=ctx.state.carts?.[buyer.companyId]??[];
  const groups=new Map();
  for(const item of cart) {
    const product=source.find(row=>row.code===item.productCode);
    const sku=product?.skus.find(row=>row.code===item.skuCode);
    const group=product?.supplier??"商品待处理";
    const rows=groups.get(group)??[];
    rows.push({product,sku,item});
    groups.set(group,rows);
  }
  const tools='<div class="rfq-filters rfq-cart-filters">'+input("查找选购物料","cartQuery","","search",'placeholder="品名、规格或编号"')+
    '<div class="rfq-actions">'+command("cart.remove-selected","移除所选商品")+command("cart.cleanup","清理失效商品")+'</div></div>';
  return tools+[...groups].map(([supplier,rows])=>'<section data-trade-cart-group><h3>'+h(supplier)+'</h3>'+
    check("本供应商全部商品","cartGroup",supplier,rows.every(({item})=>selection.has(item.skuCode)))+
    table([["选购"],["商品"],["规格与起订"],["数量",1],["操作"]],rows.map(({product,sku,item})=>{
      const viable=sku&&product.priceVisible!==false&&sku.stock>=sku.moq;
      const marked=viable?check("选购 "+item.skuCode,"cartSelect",item.skuCode,selection.has(item.skuCode)):badge("已失效");
      const skuCode=h(item.skuCode);
      const stepButton=(direction,label,symbol)=>'<button type="button" data-trade-command="cart.step" data-id="'+skuCode+
        '" data-value="'+direction+'" aria-label="'+label+'">'+symbol+'</button>';
      const controls=viable?'<div class="stepper rfq-cart-quantity">'+stepButton(-1,"减少采购数量","−")+
        '<input name="cart:'+skuCode+'" type="number" inputmode="numeric" aria-label="采购数量" value="'+h(item.qty)+
        '" min="'+h(sku.moq)+'" max="'+h(sku.stock)+'" step="'+h(sku.step)+'">'+
        stepButton(1,"增加采购数量","+")+'</div>':"";
      return [marked,(product?.img?'<img src="'+h(product.img)+'" width="44" height="44" alt="" loading="lazy">':"")+h(product?.name??item.productCode),
        h(sku?sku.spec+" · "+sku.moq+" 起订":item.skuCode),controls,command("cart.remove","删除",item.skuCode)+
        (viable?command("cart.favorite","移入常购",item.skuCode):"")];
    }))+"</section>").join("");
}
export function checkoutHTML(ctx,deputy=false,direct=false){
  const buyer=ctx.actor;
  const manual=deputy||direct;
  const key=deputy?"supplier-sales":"checkout";
  const title=deputy?"新建代客订单":direct?"新增现货采购单":"提交采购订单";
  let groups=[];
  let initial="";
  const source=deputy?[]:checkoutSource(ctx.state,buyer);
  const ownCart=ctx.state.carts?.[buyer.companyId]??[];
  const requested=new URLSearchParams(globalThis.location?.search??"").getAll("buy");
  const selection=new Set(ownCart.filter(item=>!requested.length||requested.includes(item.skuCode)).map(item=>item.skuCode));
  if(!manual){
    const itemIsAvailable=item=>source.some(row=>row.code===item.productCode&&row.priceVisible!==false&&
      row.skus.some(sku=>sku.code===item.skuCode&&sku.stock>=sku.moq));
    try{groups=checkoutQuote(ctx.state,buyer,{items:ownCart.filter(item=>selection.has(item.skuCode)&&itemIsAvailable(item))});}catch(error){initial=error.message;}
    if(!ownCart.length) return present(title,"采购交易",box("进货单",notice(initial||"进货单暂无可结算商品。")+
      '<a class="btn btn-primary" href="index.html">继续选品</a>'));
  }
  const buyers=(ctx.directory?.buyers??ctx.state.buyers??[]);
  const buyerChoice=deputy?select("采购企业","buyerId",[["","选择采购企业"],...buyers.map(row=>[row.id,row.name])]):"";
  const checkoutSourceGroups=[...new Map(source.filter(row=>direct||ctx.state.carts?.[buyer.companyId]?.some(item=>item.productCode===row.code))
    .map(row=>[row.supplierId,{supplierId:row.supplierId,supplierName:row.supplier}])).values()];
  const editor=manual?box(deputy?"开单企业与采购规格":"选择供应商与现货规格",grid(buyerChoice)+
    '<div data-trade-deputy-items>'+(direct?itemEditor(source):"")+'</div>'):box("待结算商品",cartEditor(ctx,buyer,source,selection));
  return present(title,"采购交易",
    '<form data-trade-form="'+(deputy?"deputy":direct?"direct":"checkout")+'">'+
      '<input type="hidden" name="submissionId" value="'+crypto.randomUUID()+'">'+editor+
      box("交付与付款",'<div data-trade-order-config>'+buyerCheckoutFields(ctx,checkoutSourceGroups,deputy?"":buyer.companyId)+'</div>')+
      box("含税结算明细",'<div data-trade-totals>'+(initial?notice(initial):cartQuote(groups))+'</div>')+
      actions((deputy?nav(key,"取消并返回"):'<a class="btn" href="index.html">返回商城</a>')+
      (direct?'<button name="intent" value="draft" type="submit" class="btn">保存草稿</button>':"")+submit("确认创建订单"))+'</form>',
    {back:deputy?nav(key,"← 返回商家订单"):direct?nav("orders","← 返回采购订单"):'<a class="btn" href="index.html">← 返回商城</a>',subtitle:"按供应商拆分，核对交付方式与应付金额。"});
}
function deputyActor(ctx,companyId){
  const company=(ctx.directory?.buyers??ctx.state.buyers??[]).find(row=>row.id===companyId);
  return company?{end:"buyer",companyId:company.id,companyName:company.name,id:ctx.actor.id,role:"procurement"}:null;
}
export function checkoutForm(ctx,element,data,change=""){
  const deputy=element.dataset.tradeForm==="deputy";
  const direct=element.dataset.tradeForm==="direct";
  const manual=deputy||direct;
  const buyer=deputy?deputyActor(ctx,data.get("buyerId")):ctx.actor;
  if(!buyer) return null;
  if(change==="cartQuery"){
    const query=String(data.get("cartQuery")??"").trim().toLowerCase();
    for(const row of element.querySelectorAll("[data-trade-cart-group] tbody tr"))row.hidden=Boolean(query&&!row.textContent.toLowerCase().includes(query));
    return null;
  }
  const source=manual?checkoutSource(ctx.state,buyer).filter(row=>!deputy||row.supplierId===ctx.actor.companyId):[];
  if(deputy&&change==="buyerId"){
    element.querySelector("[data-trade-deputy-items]").innerHTML=itemEditor(source);
    element.querySelector("[data-trade-order-config]").innerHTML=buyerCheckoutFields(ctx,[{supplierId:ctx.actor.companyId,supplierName:ctx.actor.companyName}],buyer.companyId);
    element.querySelector("[data-trade-totals]").innerHTML=cartQuote([]);
    return null;
  }
  if(manual&&["selectedSupplier","skuFilter"].includes(change)){
    const filter=String(data.get("skuFilter")??"").trim().toLowerCase();
    const supplier=data.get("selectedSupplier");
    for(const field of element.querySelectorAll('select[name^="sku:"]'))
      for(const option of field.options) if(option.value){
        const product=source.find(row=>row.skus.some(sku=>sku.code===option.value));
        option.hidden=(!option.selected&&Boolean((supplier&&product?.supplierId!==supplier)||(filter&&
          ![product?.name,product?.code,option.value].some(value=>value?.toLowerCase().includes(filter)))));
      }
  }
  const items=manual?[...data.entries()].flatMap(([name,skuCode])=>{
    if(!name.startsWith("sku:")||!skuCode)return [];
    const product=source.find(row=>row.skus.some(sku=>sku.code===skuCode));
    const spec=product?.skus.find(sku=>sku.code===skuCode);
    if(!spec)return [];
    const key="qty:"+name.slice(4);
    const units=element.elements.namedItem(key);
    units.min=spec.moq;units.step=spec.step;units.max=spec.stock;
    if(change===name) {units.value=spec.moq;data.set(key,spec.moq);}
    return [{productCode:product.code,skuCode,qty:Number(data.get(key))}];
  }):(ctx.state.carts?.[buyer.companyId]??[]).filter(item=>data.getAll("cartSelect").includes(item.skuCode))
    .map(item=>({...item,qty:Number(data.get("cart:"+item.skuCode))}));
  const fulfillments={};
  for(const [name,value] of data.entries()){
    const [key,supplierId]=name.split(":");
    if(supplierId){
      const group=fulfillments[supplierId]??={};
      group[{fulfillment:"fulfillment",pickup:"pickupId",coupon:"couponId"}[key]]=value;
    }
  }
  const action={type:deputy?"trade.deputy":"trade.checkout",buyerId:buyer.companyId,addressId:data.get("addressId"),payment:data.get("payment"),
    collection:data.get("collection"),useContract:data.has("useContract"),note:data.get("note"),fulfillments,
    mode:direct?"direct":"cart",invoiceTitle:data.get("invoiceTitle"),invoiceTitleId:data.get("invoiceTitleId"),submissionId:data.get("submissionId"),items};
  if(change) {
    const board=element.querySelector("[data-trade-totals]");
    try {board.innerHTML=cartQuote(checkoutQuote(ctx.state,buyer,action));}
    catch(error){board.innerHTML=notice(error.message);}
  }
  return action;
}
export function ordersPage(ctx,trade,fulfillment=false){
  const key=ctx.view;
  const title=fulfillment?"仓储与订单履约":"商家销售订单";
  if(ctx.id==="new"&&!fulfillment) return checkoutHTML(ctx,true);
  if(ctx.id==="performance"&&fulfillment) return performancePage(ctx,trade);
  const order=ctx.id&&trade.orders.find(row=>row.id===ctx.id);
  if(ctx.id){
    if(!order) return deny(ctx,key);
    const detailLink=order.contract?actions(nav("contract","查看电子合同",order.id)):"";
    return present(order.id,"订单履约",orderSummary(order)+detailLink+renderOrderTrade(ctx,order),
      {back:nav(key,"← 返回订单列表"),status:order.status});
  }
  const records=fulfillment?trade.orders.filter(row=>["待发货","待自提核销","待确认收货","已完成"].includes(row.status)):trade.orders;
  return present(title,"订单履约",box("采购订单",orderTable(ctx,records)),
    {subtitle:fulfillment?"按配送或自提约定处理交付。":"查看本企业全部销售订单，含商城采购、询价转单和代客开单。",
     buttons:fulfillment?nav(key,"销售业绩统计","performance"):
       nav("orders","仅看询价转单")+nav(key,"新建代客订单","new",true)});
}
const salespersonOf=(ctx,order)=>{
  const relation=ctx.state.operations?.relationships?.find(row=>row.supplierId===order.supplierId&&row.buyerId===order.buyerId);
  const rfq=ctx.state.inquiries?.find(row=>row.id===order.rfqId);
  return relation?.salesId??rfq?.assignments?.find?.(row=>row.supplierId===order.supplierId)?.salesId??order.createdBy;
};
function performanceData(ctx,trade,data){
  const current=new Date();
  const reset=(year,month,day)=>new Date(year,month,day).getTime();
  const startOf=current=>reset(current.getFullYear(),current.getMonth(),current.getDate());
  const window=data?.get("period")??"all";
  const start=window==="week"?startOf(new Date(current.getTime()-((current.getDay()+6)%7)*86_400_000)):
    window==="month"?reset(current.getFullYear(),current.getMonth(),1):
      window==="quarter"?reset(current.getFullYear(),Math.floor(current.getMonth()/3)*3,1):
        data?.get("from")?Date.parse(data.get("from")):0;
  const stop=window==="custom"&&data?.get("through")?Date.parse(data.get("through"))+86_400_000:Infinity;
  const selectedSource=data?.get("source");
  const selectedUser=data?.get("salesperson");
  const members=(ctx.state.accounts??[]).filter(row=>row.end==="supplier"&&row.companyId===ctx.actor.companyId);
  const tradeRows=trade.orders.filter(row=>row.paidCents>0&&(row.paidAt??row.updatedAt)>=start&&(row.paidAt??row.updatedAt)<stop&&
    (!selectedSource||row.source===selectedSource)&&(!selectedUser||salespersonOf(ctx,row)===selectedUser));
  const groups=new Map();
  for(const order of tradeRows){
    const who=members.find(row=>row.id===salespersonOf(ctx,order));
    const key=who?.id??"team";
    const result=groups.get(key)??{name:who?.name??"企业交易",role:who?.role,orders:0,conversions:0,gross:0,refund:0,repaid:0,buyers:new Set()};
    result.orders++;result.conversions+=Boolean(order.rfqId);
    result.gross+=order.paidCents;result.refund+=order.refundedCents??0;result.repaid+=order.creditPaidCents??0;
    result.buyers.add(order.buyerId);groups.set(key,result);
  }
  const rows=[...groups.values()].sort((a,b)=>(b.gross-b.refund)-(a.gross-a.refund));
  const gross=rows.reduce((sum,row)=>sum+row.gross,0);
  const net=rows.reduce((sum,row)=>sum+row.gross-row.refund,0);
  const repaid=rows.reduce((sum,row)=>sum+row.repaid,0);
  return detail([["采购成交金额",money(gross)],["退后净销售额",money(net)],["成交单数",tradeRows.length],["平均成交额",money(Math.round(net/Math.max(tradeRows.length,1)))],
    ["授信已回款",money(repaid)]])+table([["排名"],["业务员"],["服务客户数",1],["报价转订单数",1],["有效销售单",1],["销售毛额",1],["退款冲减",1],["净销售额",1],["已回款金额",1]],
    rows.map((row,index)=>[h(index+1),h(row.name),h(row.buyers.size),h(row.conversions),h(row.orders),money(row.gross),money(row.refund),money(row.gross-row.refund),money(row.repaid)]));
}
export function updatePerformance(ctx,form){
  const target=form.parentElement.querySelector("[data-trade-performance-table]");
  if(target)target.innerHTML=performanceData(ctx,readTrade(ctx.state,ctx.actor),new FormData(form));
}
function performancePage(ctx,trade){
  const members=(ctx.state.accounts??[]).filter(row=>row.end==="supplier"&&row.companyId===ctx.actor.companyId).map(row=>[row.id,row.name]);
  const sources=[...new Set(trade.orders.map(row=>row.source).filter(Boolean))].map(value=>[value,value]);
  return present("销售业绩统计","订单履约",box("有效交易及回款",
    '<form data-trade-performance class="rfq-filters">'+select("统计周期","period",[["all","全部"],["week","本周"],["month","本月"],["quarter","本季度"],["custom","自定义"]])+
    select("业务员","salesperson",[["","全部业务员"],...members])+select("订单来源","source",[["","全部来源"],...sources])+
    input("开始日期","from","","date")+input("结束日期","through","","date")+command("export","导出业绩统计")+'</form>'+
    '<div data-trade-performance-table>'+performanceData(ctx,trade)+'</div>'),{back:nav("fulfillment","← 返回履约列表")});
}
