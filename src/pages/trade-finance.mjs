import {invoiceFree,availableCredit,settlementCandidates} from "../domain/trade.mjs";
import {CASH,PAYEE,PLATFORM_FINANCE,role} from "../domain/trade-common.mjs";
import {buyerFinanceProfiles,invoiceTypes} from "../domain/trade-profiles.mjs";
import {h,money,date,badge,nav,command,notice,box,detail,actions,present,table,input,textarea,select,currency,form,listTools,deny,check} from "./trade-ui.mjs";

const companyOptions=rows=>rows.map(row=>[row.id,row.name]);
const returnTo=key=>nav(key,"← 返回列表");
const viewButton=(ctx,row,label="查看")=>nav(ctx.view,label,row.id);
const actionForm=(ctx,title,inside)=>present(title,"资金与财务",box(title,inside),{back:returnTo(ctx.view)});
const buyerCanEdit=actor=>role(actor,"buyer",["owner","finance"]);
const buyerBanks=(ctx,id=ctx.actor.companyId)=>{
  const banks=buyerFinanceProfiles(ctx.state,id).banks;
  return banks.length?select("付款银行账户","bankId",[["","其他对公账户"],...banks.map(row=>[row.id,row.bank+" · "+row.beneficiary+" · 尾号 "+row.account.slice(-4)])],
    banks.find(row=>row.isDefault)?.id):"";
};
function buyerFinancePage(ctx) {
  const canEdit=buyerCanEdit(ctx.actor);
  const data=buyerFinanceProfiles(ctx.state,ctx.actor.companyId);
  if(ctx.id==="payee"){
    const controls=(row,category,commandType)=>canEdit?nav(ctx.view,"编辑",category+"~"+row.id)+
      (row.isDefault?"":command(commandType,"设为默认",row.id)):"";
    return present("企业财税档案","资金与财务",
      box("企业对公账户",(canEdit?actions(nav(ctx.view,"新增对公银行账户","bank~new",true)):"")+
        table([["开户名"],["开户银行"],["支行联行号"],["银行账号"],["默认账户"],["操作"]],data.banks.map(row=>[
          h(row.beneficiary),h(row.bank),h(row.branch),h("尾号 "+row.account.slice(-4)),row.isDefault?"默认":"",controls(row,"bank","buyer-bank.default")])))+
      box("开票抬头与资质",(canEdit?actions(nav(ctx.view,"新增开票资质","title~new",true)):"")+
        table([["企业抬头"],["发票类型"],["纳税人识别号"],["默认抬头"],["操作"]],data.titles.map(row=>[
          h(row.title),h(row.invoiceType),h(row.taxCode),row.isDefault?"默认":"",controls(row,"title","invoice-title.default")]))),
      {back:returnTo(ctx.view),subtitle:"默认抬头供采购结算选用，已开具与已提交的单据保留原始快照。"});
  }
  if(!canEdit)return deny(ctx,ctx.view);
  const [category,id]=ctx.id.split("~");
  const bank=category==="bank";
  const row=id==="new"?{}:(bank?data.banks:data.titles).find(item=>item.id===id);
  if(!row)return deny(ctx,ctx.view);
  const bankName=input("开户银行","bank",row.bank,"text",bank?'required maxlength="120"':'maxlength="120"');
  const bankAccount=input("银行账号","account",row.account,"text",'pattern="[0-9]{6,32}" inputmode="numeric"'+(bank?" required":""));
  const fields=bank?
    input("企业开户名","beneficiary",row.beneficiary??ctx.actor.companyName,"text",'required maxlength="120"')+
    bankName+input("支行联行号","branch",row.branch,"text",'pattern="[0-9]{12}" inputmode="numeric"')+bankAccount:
    input("发票抬头","title",row.title??ctx.actor.companyName,"text",'required maxlength="120"')+
    select("发票类型","invoiceType",invoiceTypes.map(value=>[value,value]),row.invoiceType)+
    input("纳税人识别号","taxCode",row.taxCode,"text",'required minlength="15" maxlength="20"')+
    input("注册地址","address",row.address)+input("注册电话","phone",row.phone,"tel")+bankName+bankAccount;
  const label=bank?"企业对公账户":"企业开票资质";
  return present((row.id?"编辑":"新增")+label,"资金与财务",box(label,
    form(bank?"buyer-bank.save":"invoice-title.save","保存",fields+check("设为默认","isDefault","1",Boolean(row.isDefault)),{id:row.id})),
    {back:nav(ctx.view,"← 返回财税档案","payee")});
}
const creditFields=row=>currency("申请额度（元）","amount",row?.requested)+
  input("账期（天）","days",row?.days??30,"number",'required min="1" max="180"')+
  input("上年营收（万元）","annualRevenue",row?.annualRevenue)+input("月均采购预估（万元）","monthlyPurchases",row?.monthlyPurchases)+
  textarea("采购用途","reason",row?.reason,'required maxlength="300"')+textarea("担保说明","guarantee",row?.guarantee,'maxlength="300"');
function payeeForm(ctx){
  const key=ctx.end==="platform"?"platform":ctx.actor.companyId;
  const row=ctx.state.trade?.payees?.[key]??{};
  return form("payee.save","保存财税配置",input("对公户名","beneficiary",row.beneficiary??ctx.actor.companyName,"text",'required maxlength="120"')+
    input("开户银行","bank",row.bank,"text",'required maxlength="120"')+
    input("支行联行号","branch",row.branch,"text",'inputmode="numeric" maxlength="30"')+
    input("对公账号","account",row.account,"text",'required pattern="[0-9]{6,32}" inputmode="numeric"')+
    input("纳税人识别号","taxCode",row.taxCode,"text",'required pattern="[0-9A-Z]{15,20}"')+
    input("注册地址","address",row.address)+input("发票联系电话","phone",row.phone,"tel"));
}
function policyPage(ctx){
  const companies=ctx.directory?.buyers??[];
  const settings=ctx.state.trade?.paymentPolicy?.[ctx.actor.companyId]??{};
  return actionForm(ctx,"客户支付方式授权",
    form("payment-policy.save","保存客户授权",select("范围","buyerId",[["all","全部采购企业"],...companyOptions(companies)])+
      check("企业余额在线支付","online","1",true)+check("对公水单付款","transfer","1",true)+check("可使用已审批授信","credit","1",true))+
    table([["采购企业"],["余额支付"],["对公转账"],["账期支付"]],Object.entries(settings).map(([id,row])=>[
      h(id==="all"?"默认范围":companies.find(company=>company.id===id)?.name??id),
      row.online?"启用":"关闭",row.transfer?"启用":"关闭",row.credit?"启用":"关闭"])));
}
export function creditPage(ctx,trade){
  const buyer=ctx.end==="buyer";
  const key=ctx.view;
  if(!buyer&&ctx.id==="policy"&&role(ctx.actor,"supplier",PAYEE)) return policyPage(ctx);
  if(buyer&&ctx.id==="new"&&role(ctx.actor,"buyer",CASH)) return actionForm(ctx,"新建授信申请",
    form("credit.apply","提交授信申请",select("供应商","supplierId",companyOptions(ctx.directory?.suppliers??[]))+creditFields(),
      {close:'<button type="submit" class="btn" name="intent" value="draft">保存草稿</button>'}));
  if(ctx.id){
    const row=trade.credits.find(item=>item.id===ctx.id);
    if(!row) return deny(ctx,key);
    const reviewing=!buyer&&["待销售初审","待财务复核","待管理终审"].includes(row.status)&&
      (row.status==="待销售初审"?["sales","manager","admin"]:row.status==="待财务复核"?["finance","manager","admin"]:["admin"]).includes(ctx.actor.role)&&
      !row.history.some(item=>item.by===ctx.actor.id);
    const mayFreeze=!buyer&&role(ctx.actor,"supplier",PAYEE)&&row.status==="已生效";
    const mayResubmit=buyer&&role(ctx.actor,"buyer",CASH)&&["待提交","已驳回"].includes(row.status);
    return present(row.id,"账期授信",
      box("额度与账期",detail([["采购企业",row.buyerName],["供应商",row.supplierName],["申请额度",money(row.requested)],["授信额度",money(row.limit)],
      ["已占用",money(row.used)],["可用额度",money(availableCredit(row))],["账期",row.days+" 天"],["申请用途",row.reason],["驳回原因",row.rejectReason],
      ["上年营收（万元）",row.annualRevenue],["月均采购（万元）",row.monthlyPurchases],["担保说明",row.guarantee],
      ["有效期",date(row.validUntil)],["额度状态",row.frozen?"已冻结":row.status]]))+
      (mayResubmit?box("编辑授信申请",form("credit.resubmit","正式提交",creditFields(row),{id:row.id,
        close:'<button type="submit" class="btn" name="intent" value="draft">保存草稿</button>'})):"")+
      (reviewing?box("授信审批",form("credit.review","批准授信",currency("核定额度（元）","limit",row.limit||row.requested)+
        input("核定账期（天）","days",row.days,"number",'required min="1" max="'+row.days+'"'),{id:row.id,
          close:command("credit.review","驳回申请",row.id,"","reject")})):"")+
      (mayFreeze?box("额度管理",actions(command("credit.freeze",row.frozen?"恢复额度":"冻结额度",row.id,"",row.frozen?"0":"1"))+
        form("credit.adjust","保存额度及有效期",currency("调整后额度（元）","limit",row.limit)+
          input("展期天数","days",0,"number",'required min="0" max="365"')+textarea("变更理由","reason","","required"),{id:row.id})+
        table([["额度调整"],["经办人"],["原因"],["时间"]],(row.changes??[]).map(item=>[h(item.kind),h(item.actor),h(item.reason),date(item.at)]))):"")+
      box("审批轨迹",table([["审核环节"],["处理账号"],["结果"],["意见"],["处理时间"]],
        [...(row.previousReviews??[]),...row.history].map(item=>[h(item.phase),h(item.by),h(item.decision),h(item.reason),date(item.at)]))),{back:returnTo(key),status:row.status});
  }
  return present(buyer?"企业授信":"企业授信审批","账期授信",
    box("企业与供应商授信",listTools(trade.credits)+table([["授信单号"],[buyer?"供应商":"采购企业"],["审批状态"],["授信额度",1],["已占用",1],["可用额度",1],["操作"]],
      trade.credits.map(row=>[h(row.id),h(buyer?row.supplierName:row.buyerName),badge(row.frozen?"已冻结":row.status),money(row.limit),money(row.used),money(availableCredit(row)),viewButton(ctx,row)]))),
    {buttons:buyer&&role(ctx.actor,"buyer",CASH)?nav(key,"申请授信","new",true):
      !buyer&&role(ctx.actor,"supplier",PAYEE)?nav(key,"客户支付方式","policy"):""});
}
function invoiceList(ctx,trade){
  return box("发票台账",listTools(trade.invoices)+table([["发票申请号"],["采购订单"],["购方抬头"],["进度"],["金额",1],["操作"]],
    trade.invoices.map(row=>[h(row.id),h(row.orderId),h(row.title),badge(row.status),money(row.amount),nav(ctx.view,"查看发票",row.id+"~record")])));
}
function invoiceDetail(ctx,trade){
  const [id,sub]=ctx.id.split("~");
  if(sub==="invoice"&&ctx.end==="buyer"){
    const order=trade.orders.find(row=>row.id===id);
    if(!order) return deny(ctx,ctx.view);
    const free=invoiceFree({invoices:trade.invoices},order);
    if(!free) return actionForm(ctx,"订单开票",notice("当前订单没有可申请的发票金额。"));
    const titles=buyerFinanceProfiles(ctx.state,ctx.actor.companyId).titles;
    const profile=order.invoiceProfile??titles.find(row=>row.isDefault)??{};
    const choices=[...(order.invoiceProfile?[["order","按采购单抬头 · "+order.invoiceProfile.title]]:[]),
      ...titles.map(row=>[row.id,row.title+" · "+row.invoiceType]),["","填写本次开票抬头"]];
    return actionForm(ctx,"发票申请",detail([["采购订单",id],["可开票净额",money(free)]])+
      form("invoice.request","提交发票申请",currency("申请金额（元）","amount",free)+
      select("选用企业开票资质","titleId",choices,order.invoiceProfile?"order":profile.id)+
      input("本次开票抬头","title",order.invoiceTitle||profile.title||order.buyerName,"text",'maxlength="120"')+
      select("发票类型","invoiceType",invoiceTypes.map(value=>[value,value]),profile.invoiceType)+
      input("纳税人识别号","taxCode",profile.taxCode,"text",'minlength="15" maxlength="20"')+
      input("发票接收信息","address",profile.address,"text",'maxlength="200"'),{orderId:id}));
  }
  const row=trade.invoices.find(item=>item.id===id);
  if(!row) return deny(ctx,ctx.view);
  const issuer=role(ctx.actor,"supplier",PAYEE)||role(ctx.actor,"platform",PLATFORM_FINANCE);
  let next="";
  if(issuer&&row.status==="待开票") next=form("invoice.issue","确认已开具",input("发票代码","code","","text",'maxlength="30"')+
    input("发票号码","reference","","text",'required minlength="5" maxlength="64"'),
    {id,close:command("invoice.issue","驳回申请",id,"","reject")});
  if(issuer&&["已开票","已寄出"].includes(row.status)){
    if(row.status==="已开票")next=form("invoice.mail","登记已寄出",input("寄送单号","tracking","","text",'required maxlength="64"'),{id});
    next+=form("invoice.correct","登记发票红冲",input("红冲发票号码","reference","","text",'required minlength="5" maxlength="64"')+
      textarea("红冲原因","reason","","required"),{id});
  }
  return present(row.id,"资金与财务",box("发票申请",detail([["采购订单",row.orderId],["申请金额",money(row.amount)],
    ["发票类型",row.type],["购方抬头",row.title],["纳税人识别号",row.taxCode],["发票接收信息",row.address],["发票代码",row.code],["发票号码",row.reference],
    ["寄送单号",row.tracking],["开具时间",row.issuedAt?date(row.issuedAt):undefined],["红冲发票号码",row.correction],["处理意见",row.reason]])+next),
    {back:returnTo(ctx.view),status:row.status});
}
export function billsPage(ctx,trade,fragment=false){
  const buyer=ctx.end==="buyer";
  if(buyer&&(ctx.id==="payee"||ctx.id.startsWith("bank~")||ctx.id.startsWith("title~"))) return buyerFinancePage(ctx);
  if(buyer&&ctx.id==="topup") return actionForm(ctx,"企业余额入账",
    form("wallet.topup","登记企业充值",currency("充值金额（元）")+input("转账流水号","reference","","text",'required minlength="5" maxlength="64"')));
  if(ctx.id.includes("~")) return invoiceDetail(ctx,trade);
  if(ctx.id){
    const row=trade.bills.find(item=>item.id===ctx.id);
    if(!row) return deny(ctx,ctx.view);
    let operation="";
    if(buyer&&role(ctx.actor,"buyer",CASH)&&row.remaining&&row.proof?.status!=="待核验")
      operation=form("bill.repay","提交还款凭证",currency("还款金额（元）","amount",row.remaining)+
        input("转账流水号","reference","","text",'required minlength="5" maxlength="64"')+buyerBanks(ctx),{id:row.id})+
        form("bill.balance","确认企业余额还款",currency("余额支付金额（元）","amount",Math.min(row.remaining,trade.wallets[0]?.balance??0)),{id:row.id});
    if(!buyer&&role(ctx.actor,"supplier",PAYEE)&&row.proof?.status==="待核验")
      operation=actions(command("bill.verify","驳回凭证",row.id,"","reject")+command("bill.verify","核销到账",row.id,"","approve",true));
    return present(row.id,"账期账单",box("账单金额",detail([["采购订单",row.orderId],["账单金额",money(row.original)],["已还",money(row.repaid)],
      ["售后冲抵",money(row.offset)],["剩余应还",money(row.remaining)],["还款期限",date(row.dueAt)],["凭证流水号",row.proof?.reference],
      ["核销意见",row.proof?.reason]])+operation)+
      box("还款记录",table([["转账流水号"],["金额",1],["状态"],["核销时间"]],
        row.records.map(item=>[h(item.reference??item.method),money(item.amount),badge(item.status),date(item.recordedAt)]))),{back:returnTo(ctx.view),status:row.status});
  }
  const invitable=trade.orders.filter(order=>invoiceFree({invoices:trade.invoices},order)>0&&order.status!=="已取消");
  const billList=box(buyer?"企业应付账单":"企业授信应收",listTools(trade.bills)+table([["账单编号"],["采购订单"],["应付余额",1],["还款期限"],["状态"],["操作"]],
    trade.bills.map(row=>[h(row.id),h(row.orderId),money(row.remaining),date(row.dueAt),badge(row.status),viewButton(ctx,row)])));
  const unbilled=buyer&&role(ctx.actor,"buyer",CASH)?box("可申请发票",table([["采购订单"],["供应商"],["可开票净额",1],["操作"]],
    invitable.map(order=>[h(order.id),h(order.supplierName),money(invoiceFree({invoices:trade.invoices},order)),nav(ctx.view,"申请发票",order.id+"~invoice")]))):"";
  const wallet=buyer?box("企业资金账户",detail([["可用余额",money(trade.wallets[0]?.balance)]])+actions(nav(ctx.view,"企业余额入账","topup"))+
    table([["充值单号"],["充值金额",1],["银行流水号"],["核验状态"],["意见"]],
      trade.topups.map(row=>[h(row.id),money(row.amount),h(row.reference),badge(row.status),h(row.reason)]))+
    table([["业务事项"],["金额",1],["交易后余额",1],["记账时间"]],
      trade.ledger.map(row=>[h(row.action),money(row.delta),money(row.balance),date(row.at)]))):"";
  const content=wallet+billList+invoiceList(ctx,trade)+unbilled;
  if(fragment)return content;
  return present(buyer?"账单与发票":"清分对账与开票","资金与财务",content,
    {buttons:buyer?nav(ctx.view,"企业财税档案","payee"):""});
}
export function clearingPage(ctx,trade){
  const platform=ctx.end==="platform";
  const key=ctx.view;
  if(!platform&&ctx.id==="payee"&&role(ctx.actor,"supplier",PAYEE)) return actionForm(ctx,"商家对公与结算配置",payeeForm(ctx));
  if(!platform&&ctx.id&&(ctx.id.includes("~")||trade.bills.some(row=>row.id===ctx.id)))return billsPage(ctx,trade);
  const candidate=ctx.directory?.suppliers?.filter(row=>settlementCandidates(ctx.state,row.id).length||
    ctx.state.operations?.redemptions?.some(item=>item.supplierId===row.id&&item.status==="已完成"&&!item.settled&&!item.clearingId))??[];
  if(platform&&ctx.id==="new") return actionForm(ctx,"生成清分批次",candidate.length?
    form("settle.create","生成清分单",select("供应商","supplierId",companyOptions(candidate))+
      select("清分类型","kind",[["all","货款及积分"],["orders","代收账款"],["points","积分兑换"]])+
      input("交易开始日期","from","","date")+input("交易结束日期","to","","date")):
    notice("当前没有符合清分条件的订单。"));
  if(ctx.id&&ctx.id!=="receivables"){
    const row=trade.clearing.find(item=>item.id===ctx.id);
    if(!row) return deny(ctx,key);
    let buttons="";
    if(!platform&&role(ctx.actor,"supplier",PAYEE)&&row.status==="待商家对账") buttons=actions(
      command("settle.dispute","提交对账异议",row.id)+command("settle.confirm","确认对账",row.id,"","",true));
    if(platform&&row.status==="待平台划转") buttons=actions(command("settle.transfer","执行划转",row.id,"","",true));
    if(platform&&row.status==="待平台复核") buttons=actions(command("settle.reconcile","登记复核结论",row.id,"","",true));
    return present(row.id,"平台清分",box("清分金额",detail([["供应商",row.supplierName],["清分类型",row.kind],["可清分净交易",money(row.grossCents)],["平台服务费",money(row.feeCents)],
      ["商家应收",money(row.netCents)],["对账异议",row.dispute],["复核结论",row.resolution]])+buttons)+
      box("清分明细",table([["采购或兑换单"],["退后实付",1],["平台服务费",1],["结算金额",1]],
        row.items.map(item=>[h(item.orderId??item.redemptionId),money(item.amount),money(item.fee),money(item.net)]))),{back:returnTo(key),status:row.status});
  }
  if(ctx.id==="receivables") return billsPage({...ctx,id:""},trade);
  return present(platform?"平台清分与划转":"供应商结算","资金与财务",box("清分批次",listTools(trade.clearing)+
    table([["批次编号"],["供应商"],["清分类型"],["交易金额",1],["平台服务费",1],["应收",1],["状态"],["操作"]],
      trade.clearing.map(row=>[h(row.id),h(row.supplierName),h(row.kind),money(row.grossCents),money(row.feeCents),money(row.netCents),badge(row.status),viewButton(ctx,row)])))+
    (!platform?billsPage(ctx,trade,true):""),
      {buttons:platform?nav(key,"生成清分批次","new",true):role(ctx.actor,"supplier",PAYEE)?nav(key,"对公与结算配置","payee"):""});
}
export function walletPage(ctx,trade){
  const platform=ctx.end==="platform";
  const key=ctx.view;
  if(platform&&ctx.id==="payee") return actionForm(ctx,"平台对公收款与开票主体",payeeForm(ctx));
  if(ctx.id==="new"&&!platform&&role(ctx.actor,"supplier",PAYEE)){
    const payee=ctx.state.trade?.payees?.[ctx.actor.companyId]??{};
    return actionForm(ctx,"申请企业提现",detail([["可提金额",money(trade.wallets[0]?.balance)]])+
      form("withdraw.apply","提交提现申请",currency("提现金额（元）")+input("开户银行","bank",payee.bank,"text",'required maxlength="120"')+
        input("企业账户名称","beneficiary",payee.beneficiary??ctx.actor.companyName,"text",'required maxlength="120"')+
        input("银行账户","account",payee.account,"text",'required inputmode="numeric" pattern="[0-9]{6,32}"')+
        textarea("财务备注","memo"),{close:nav("supplier-settlement","维护企业对公账户","payee")}));
  }
  if(ctx.id){
    const row=trade.withdrawals.find(item=>item.id===ctx.id);
    if(!row) return deny(ctx,key);
    let next="";
    if(platform&&row.status==="待平台审核") next=actions(command("withdraw.review","驳回申请",row.id,"","reject")+command("withdraw.review","审核通过",row.id,"","approve",true));
    if(platform&&row.status==="待出纳打款"&&ctx.actor.id!==row.reviewer) next=form("withdraw.transfer","确认对公打款",
      input("打款流水号","reference","","text",'required minlength="5" maxlength="64"'),{id:row.id});
    return present(row.id,"企业提现",box("提现单据",detail([["公司",row.supplierName],["金额",money(row.amount)],["开户银行",row.bank],
      ["收款账户名称",row.beneficiary],["收款账号",row.account],["审核意见",row.reason],["打款凭证号",row.reference]])+next),{back:returnTo(key),status:row.status});
  }
  const wallet=trade.wallets[0];
  const firms=[...(ctx.directory?.buyers??[]),...(ctx.directory?.suppliers??[])];
  const overview=platform?box("企业资金余额",table([["企业"],["账户类型"],["可用余额",1],["冻结金额",1]],
    trade.wallets.map(row=>[h(firms.find(item=>item.id===row.companyId)?.name??row.companyId),row.end==="buyer"?"采购商":"供应商",money(row.balance),money(row.frozen)]))):
    box("我的资金",detail([["可用余额",money(wallet?.balance)],["提现冻结",money(wallet?.frozen)],
      ["待结算资金",money(trade.clearing.filter(row=>row.status!=="已划转").reduce((sum,row)=>sum+row.netCents,0))],
      ["累计提现",money(trade.withdrawals.filter(row=>row.status==="已打款").reduce((sum,row)=>sum+row.amount,0))]]));
  return present(platform?"平台提现审核":"企业资金账户","资金与财务",overview+
    (platform?box("采购商充值核验",listTools(trade.topups)+table([["充值单号"],["采购企业"],["金额",1],["银行流水号"],["核验状态"],["操作"]],
      trade.topups.map(row=>[h(row.id),h(row.buyerName),money(row.amount),h(row.reference),badge(row.status),row.status==="待到账核验"?
        command("wallet.verify","驳回",row.id,"","reject")+command("wallet.verify","确认到账",row.id,"","approve"):""]))):"")+
    box("企业提现台账",listTools(trade.withdrawals)+table([["提现单号"],["供应商"],["提现金额",1],["状态"],["申请时间"],["操作"]],
      trade.withdrawals.map(row=>[h(row.id),h(row.supplierName),money(row.amount),badge(row.status),date(row.createdAt),viewButton(ctx,row)])))+
    box("资金流水明细",listTools(trade.ledger)+table([["流水号"],["来源单据"],["变动类型"],["金额",1],["变动后可用余额",1],["记账时间"]],
      trade.ledger.map(row=>[h(row.id),h(row.reference),h(row.action),money(row.delta),money(row.balance),date(row.at)]))),
    {buttons:platform?nav(key,"平台对公与开票主体","payee"):role(ctx.actor,"supplier",PAYEE)?nav(key,"申请提现","new",true):""});
}
