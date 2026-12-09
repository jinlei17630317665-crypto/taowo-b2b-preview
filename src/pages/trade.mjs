import {readTrade,settlementType,estimateAftersales} from "../domain/trade.mjs";
import {nextQuantity} from "../domain/product-data.mjs";
import {BUY,CASH,PLATFORM_FINANCE,role} from "../domain/trade-common.mjs";
import {renderOrderTrade,checkoutHTML,checkoutForm,orderSummary,orderTable,ordersPage,updatePerformance} from "./trade-orders.mjs";
import {creditPage,billsPage,walletPage,clearingPage} from "./trade-finance.mjs";
import {aftersalesPage} from "./trade-after.mjs";
import {csv,money,h,nav,badge,notice,detail,box,table,present,deny} from "./trade-ui.mjs";
export {renderOrderTrade};
export const tradeRoutes=[
  {end:"buyer",key:"checkout",label:"进货单结算",page:10,group:"采购交易",roles:BUY,parent:"orders"},
  {end:"buyer",key:"buyer-direct",label:"新建采购订单",group:"采购交易",roles:BUY,parent:"orders"},
  {end:"buyer",key:"buyer-credit",label:"企业授信",page:19,group:"资金财务"},
  {end:"buyer",key:"buyer-aftersales",label:"退货退款与售后",page:20,group:"采购交易"},
  {end:"buyer",key:"buyer-bills",label:"账单与发票",page:21,group:"资金财务",roles:CASH},
  {end:"supplier",key:"supplier-sales",label:"商家销售订单",page:35,group:"订单履约"},
  {end:"supplier",key:"fulfillment",label:"仓储与订单履约",page:36,group:"订单履约"},
  {end:"supplier",key:"supplier-credit",label:"企业授信审批",page:37,group:"资金财务"},
  {end:"supplier",key:"supplier-wallet",label:"企业资金账户",page:38,group:"资金财务"},
  {end:"supplier",key:"supplier-aftersales",label:"商家售后处理",page:40,group:"订单履约"},
  {end:"supplier",key:"supplier-settlement",label:"结算与票据",page:41,group:"资金财务"},
  {end:"platform",key:"transfers",label:"对公水单核验",page:49,group:"交易监管"},
  {end:"platform",key:"platform-aftersales",label:"平台售后仲裁",page:50,group:"交易监管"},
  {end:"platform",key:"platform-clearing",label:"平台清分与划转",page:51,group:"资金财务",roles:PLATFORM_FINANCE},
  {end:"platform",key:"platform-wallet",label:"平台提现审核",page:52,group:"资金财务",roles:PLATFORM_FINANCE}
];
function transfersPage(ctx,trade){
  const orders=trade.orders.filter(row=>row.payment==="transfer"&&settlementType(row)==="platform"&&row.proof);
  if(ctx.id){
    const row=trade.orders.find(order=>order.id===ctx.id);
    if(!row) return deny(ctx,ctx.view);
    return present(row.id,"对公清结算",orderSummary(row)+(row.contract?nav("contract","查看合同",row.id):"")+renderOrderTrade(ctx,row),
      {back:nav(ctx.view,"← 返回核验列表"),status:row.status});
  }
  return present("对公水单核验","交易监管",box("平台代收凭证",orderTable(ctx,orders))+box("全平台采购订单",orderTable(ctx,trade.orders)));
}
const pages={
  checkout:ctx=>checkoutHTML(ctx),"buyer-direct":ctx=>checkoutHTML(ctx,false,true),"buyer-credit":creditPage,
  "buyer-aftersales":aftersalesPage,"buyer-bills":billsPage,"supplier-sales":ordersPage,
  fulfillment:(ctx,data)=>ordersPage(ctx,data,true),"supplier-credit":creditPage,"supplier-wallet":walletPage,
  "supplier-aftersales":aftersalesPage,"supplier-settlement":clearingPage,transfers:transfersPage,
  "platform-aftersales":aftersalesPage,"platform-clearing":clearingPage,"platform-wallet":walletPage
};
export function mountTrade(host,ctx){
  const render=pages[ctx.view];
  const data=readTrade(ctx.state,ctx.actor);
  const states=ctx.search?.get("status")?.split("|");
  if(!ctx.id&&states?.length&&["transfers","supplier-sales","fulfillment"].includes(ctx.view)) {
    data.orders=data.orders.filter(row=>states.includes(row.status));
  }
  host.innerHTML=render?render(ctx,data):deny(ctx,"orders");
  return bindTrade(host,ctx);
}
const confirmLabels={pay:"确认付款",receive:"确认收货",cancel:"取消订单",resubmit:"重提审批",
  "after.refund":"确认退款","after.confirm":"确认售后完成","after.cancel":"撤回申请",
  "settle.confirm":"确认清分对账","settle.transfer":"执行资金划转","settle.dispute":"提交对账异议","settle.reconcile":"登记复核结论",
  "credit.freeze":"变更授信状态","withdraw.review":"审核提现"};
const reasonCommands=["cancel","settle.dispute","settle.reconcile","after.arbitrate","review.moderate","credit.freeze"];
function moneyFields(action){
  for(const key of ["amount","matchedCents","limit"]){
    if(action[key]!==undefined&&action[key]!==""){
      const raw=String(action[key]);
      if(!/^\d+(\.\d{1,2})?$/.test(raw)) throw Error("金额最多保留两位小数。");
      action[key]=Math.round(Number(raw)*100);
    }
  }
}
function afterLines(data) {
  return [...data.entries()].filter(([name,value])=>name.startsWith("line:")&&Number(value)>0)
    .map(([key,value])=>({lineId:key.slice(5),qty:Number(value)}));
}
function readAttachment(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=()=>reject(Error("凭证读取失败，请重新选择文件。"));
    reader.readAsDataURL(file);
  });
}
function filterList(form){
  const table=form.closest(".rfq-panel")?.querySelector("table");
  const key=form.querySelector('[name="keyword"]')?.value.trim().toLowerCase();
  const status=form.querySelector('[name="status"]')?.value;
  for(const row of table?.tBodies[0]?.rows??[]){
    row.hidden=Boolean((key&&!row.textContent.toLowerCase().includes(key))||(status&&![...row.children].some(cell=>cell.textContent.trim()===status)));
  }
}
function suggestRefund(ctx,form,data){
  const out=form.querySelector("[data-trade-refund-preview]");
  if(!out)return;
  if(!afterLines(data).length){out.textContent="";return;}
  try{
    const order=readTrade(ctx.state,ctx.actor).orders.find(row=>row.id===form.dataset.order);
    const estimate=estimateAftersales({aftersales:ctx.state.trade?.aftersales??[]},order,data.get("kind"),afterLines(data));
    out.textContent=estimate.amount?"按订单实付分摊，预计退款 "+money(estimate.amount):"本次申请不含退款。";
  }catch(error){out.textContent=error.message;}
}
export function bindTrade(host,ctx){
  const controller=new AbortController();
  if(ctx.signal?.aborted) return ()=>{};
  ctx.signal?.addEventListener("abort",()=>controller.abort(),{once:true});
  const options={signal:controller.signal};
  const report=(message,node)=>{
    const modal=node?.closest("[data-trade-pickup-dialog]");
    let status=modal?.querySelector("[data-trade-error]")??node?.closest("[data-trade-embedded]")?.querySelector("[data-trade-error]")??host.querySelector("[data-trade-error]");
    if(modal&&!modal.contains(status)){
      status=document.createElement("p");
      status.dataset.tradeError="";status.className="rfq-error";status.setAttribute("role","alert");
      modal.querySelector("form")?.before(status);
    }
    if(status){status.textContent=message;status.hidden=!message; if(message) status.scrollIntoView({block:"nearest"});}
  };
  const current=async (action,trigger)=>{
    if(trigger?.disabled)return;
    report("",trigger);
    if(trigger)trigger.disabled=true;
    try{
      const result=await ctx.run(action);
      if(action.type==="trade.checkout") return ctx.go("contract",result[0]?.id);
      if(action.type==="trade.deputy") return ctx.go("supplier-sales",result[0]?.id);
      if(action.type==="trade.after.open") return ctx.go(ctx.view,result.id);
      if(action.type==="trade.credit.apply"||action.type==="trade.settle.create"||action.type==="trade.withdraw.apply") return ctx.go(ctx.view,result.id);
      if(action.type==="trade.invoice.request") return ctx.go("buyer-bills",result.id+"~record");
      if(action.type==="trade.buyer-bank.save"||action.type==="trade.invoice-title.save") return ctx.go("buyer-bills","payee");
      ctx.refresh();
    }catch(error){report(error.message,trigger);}
    finally{if(trigger)trigger.disabled=false;}
  };
  host.addEventListener("click",async event=>{
    const route=event.target.closest("[data-trade-nav]");
    if(route){event.preventDefault();ctx.go(route.dataset.tradeNav,route.dataset.id);return;}
    const button=event.target.closest("[data-trade-command]");
    if(!button)return;
    event.preventDefault();
    const {tradeCommand:type,id,order:orderId,value}=button.dataset;
    if(type==="export"){csv(button);return;}
    if(type==="pickup.open"){button.closest("[data-trade-embedded]").querySelector("[data-trade-pickup-dialog]").showModal();return;}
    if(type==="pickup.close"){button.closest("[data-trade-pickup-dialog]").close();return;}
    const checkout=button.closest("[data-trade-form]");
    if(type==="item.add"&&checkout){
      const rows=checkout.querySelector("[data-trade-item-rows]");
      const template=checkout.querySelector("[data-trade-item-template]");
      if(rows.children.length>=50){report("每笔录单最多添加 50 行规格。",checkout);return;}
      rows.insertAdjacentHTML("beforeend",template.innerHTML.replaceAll("__row__",rows.children.length));
      const focus=rows.lastElementChild.querySelector("select");
      focus.focus();focus.dispatchEvent(new Event("change",{bubbles:true}));
      return;
    }
    if(type==="cart.step"&&checkout){
      const units=checkout.elements.namedItem("cart:"+id);
      const sku={moq:Number(units.min),stock:Number(units.max),step:Number(units.step)};
      units.value=Math.max(sku.moq,nextQuantity(sku,units.valueAsNumber||sku.moq,Number(value)));
      units.dispatchEvent(new Event("input",{bubbles:true}));
      return;
    }
    const askReason=value==="reject"||reasonCommands.includes(type);
    const title=confirmLabels[type]??button.textContent;
    const choice=await ctx.dialog(title,askReason?"请输入处理说明并确认。":"请核对业务单据与金额。",{reason:askReason});
    if(!choice)return;
    const action={type:"trade."+type,id,orderId};
    if(type==="cart.remove-selected")action.skuCodes=new FormData(checkout).getAll("cartSelect");
    if(value==="reject"||value==="approve") action.passed=value==="approve";
    if(askReason) action.reason=choice;
    if(type==="credit.freeze") action.frozen=value==="1";
    await current(action,button);
  },options);
  host.addEventListener("submit",async event=>{
    if(event.target.matches("[data-trade-performance]")){event.preventDefault();updatePerformance(ctx,event.target);return;}
    const node=event.target.closest("[data-trade-form]");
    if(!node)return;
    event.preventDefault();
    const data=new FormData(node);
    const name=node.dataset.tradeForm;
    const button=event.submitter;
    try{
      let action;
      if(["checkout","direct","deputy"].includes(name)){
        action=checkoutForm(ctx,node,data);
        if(!action)throw Error("请选择有效企业和商品规格。");
        if(name==="direct")action.draft=button?.value==="draft";
      }else{
        action={...Object.fromEntries(data),type:"trade."+name,id:node.dataset.id,orderId:node.dataset.order};
        const file=action.attachment;
        const filename=file?.name;
        delete action.attachment;
        if(filename && !/\.(pdf|jpe?g|png)$/i.test(filename)) throw Error("附件须为 PDF、JPG 或 PNG 文件。");
        if(filename && file.size>350*1024) throw Error("附件大小须在 350 KB 以内。");
        if(filename){
          action.filename=filename;action.evidence=filename;action.document=await readAttachment(file);
        }
        if(name==="after.open"||name==="resubmit")action.lines=afterLines(data);
        if(name==="buyer-bank.save"||name==="invoice-title.save")action.isDefault=data.has("isDefault");
        if(name==="invoice.request"&&action.titleId==="order"){action.useOrderProfile=true;delete action.titleId;}
        if(["credit.apply","credit.resubmit"].includes(name))action.draft=button?.value==="draft";
        if(name==="verify"||name==="credit.review")action.passed=true;
        if(name==="payment-policy.save"){
          for(const key of ["online","transfer","credit"]) action[key]=data.has(key);
        }
        moneyFields(action);
      }
      await current(action,button);
    }catch(error){report(error.message,node);}
  },options);
  for(const type of ["input","change"])host.addEventListener(type,event=>{
    const reporting=event.target.closest("[data-trade-performance]");
    if(reporting)updatePerformance(ctx,reporting);
    const list=event.target.closest("[data-trade-filter]");
    if(list)filterList(list);
    const form=event.target.closest("[data-trade-form]");
    if(!form)return;
    const name=form.dataset.tradeForm;
    if(event.target.name==="cartGroup"){
      for(const row of event.target.closest("[data-trade-cart-group]").querySelectorAll('[name="cartSelect"]'))
        row.checked=event.target.checked;
    }
    if(name==="after.open")suggestRefund(ctx,form,new FormData(form));
    if(["checkout","direct","deputy"].includes(name)){
      try{checkoutForm(ctx,form,new FormData(form),event.target.name);}
      catch(error){report(error.message,form);}
    }
  },options);
  return ()=>controller.abort();
}
