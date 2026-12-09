import {accountInfo,changePassword,ends,endPage,getActor,getDirectory,issueRecovery,logout,requireEnd,roleNames} from "./session.mjs?v=taowo-b2b-admin1";
import {availableRoutes,defaultView,routeGroup,routeGroups} from "./routes.mjs";
import {paintBrandInfo} from "./store-brand.mjs";

const end = document.body.dataset.end;
const actor = requireEnd(end);
if (actor) start(actor).catch(error => {
  console.error(error);
  const root = document.getElementById("workbench");
  root.hidden = false;
  root.textContent = "工作区暂时无法加载。请刷新页面后重试。";
});

const iconPaths = {
  menu:"M4 6h16M4 12h16M4 18h16",
  close:"m6 6 12 12M6 18 18 6",
  gauge:"M4 19a9 9 0 1 1 16 0H4zm8-5 4-5m-9 7h.01m1-6h.01m10 6h.01",
  box:"m12 3 9 5-9 5-9-5 9-5zm-9 5v8l9 5 9-5V8m-9 5v8M7.5 5.5l9 5",
  cart:"M3 4h2l2.3 10.5a2 2 0 0 0 2 1.5h8a2 2 0 0 0 1.9-1.5L21 7H5.8M10 20h.01m7 0h.01",
  order:"M5 4h14v16H5zM8 8h8M8 12h8M8 16h5",
  people:"M14.5 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM5 20v-2a4 4 0 0 1 4-4h5a4 4 0 0 1 4 4v2M19 5a3 3 0 0 1 0 6m2 9v-2a4 4 0 0 0-1.5-3",
  wallet:"M19 7V5H6a2 2 0 0 0 0 4h13a2 2 0 0 1 2 2v8H6a2 2 0 0 1-2-2V7m17 6h-5a1.5 1.5 0 0 0 0 3h5m-4-1.5h.01",
  shield:"M12 3c2.6 2 5.1 2.7 8 3v5c0 4.7-2.9 8-8 10-5.1-2-8-5.3-8-10V6c2.9-.3 5.4-1 8-3zm-3 9 2 2 4-4",
  layout:"M3 5h18v14H3zm0 4h18m-12 0v10m3-6h6m-6 3h4",
  building:"M4 20h16M7 20V9l5-4 5 4v11m-7-8h4m-4 4h4m2-10h3v14",
  lock:"M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3",
  settings:"M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm-2-5h4l.6 2.4 1.3.7 2.4-.6 2 3.5-1.8 1.7v1.6l1.8 1.7-2 3.5-2.4-.6-1.3.7-.6 2.4h-4l-.6-2.4-1.3-.7-2.4.6-2-3.5 1.8-1.7v-1.6L3.7 9.5l2-3.5 2.4.6 1.3-.7z"
};
const groupIcons = {
  "经营概况":"gauge","商品库存":"box","商品管理":"box","订单履约":"order","采购交易":"cart",
  "客户营销":"people","企业设置":"building","资金财务":"wallet","交易监管":"shield",
  "平台运营":"layout","系统设置":"settings","账户设置":"lock"
};
const svg=(name)=>'<svg class="wb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="'+iconPaths[name]+'"/></svg>';
const esc=(value)=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
const asLabel=(which)=>ends[which];
const footer=document.getElementById("officialFooter").innerHTML;

async function start(actor) {
  const [{store,stateKey},{executeRfq},{mountRfq},trade,catalog,operations,tradeUI,catalogUI,operationsUI] = await Promise.all([
    import("../store.mjs"),import("../domain/rfq.mjs"),import("../pages/rfq.mjs"),
    import("../domain/trade.mjs"),import("../domain/catalog.mjs"),import("../domain/operations.mjs"),
    import("../pages/trade.mjs"),import("../pages/catalog.mjs"),import("../pages/operations.mjs")
  ]);
  const tradeRoutes=tradeUI.tradeRoutes;
  const catalogRoutes=catalogUI.catalogRoutes;
  const operationsRoutes=operationsUI.operationsRoutes;
  const routeSets=[tradeRoutes,catalogRoutes,operationsRoutes];
  const recovery={end:"platform",key:"account-recovery",label:"账号找回授权",group:"账户设置",roles:["superadmin"]};
  const initialState=store.get();
  const routes=availableRoutes(actor,[...routeSets.flat(),recovery])
    .filter(entry=>operations.operationRouteAllowed(initialState,actor,entry.parent??entry.key));
  const menu=routeGroups(routes);
  const byKey=new Map(routes.map(route=>[route.key,route]));
  const root=document.getElementById("workbench");
  const route=new URLSearchParams(location.search);
  const fallback=byKey.has(defaultView[end]) ? defaultView[end] : "inquiries";
  const requested=route.get("view")??fallback;
  const selected=byKey.get(requested);
  const view=selected?.key ?? requested;
  const id=route.get("id")??"";
  const current=selected?.parent??view;
  const activeGroup=routeGroup(byKey.get(current));
  const label=asLabel(end);
  const pageLink=(key)=>endPage(end)+"?view="+encodeURIComponent(key);
  const link=entry=>'<a class="rail-2-link" href="'+pageLink(entry.key)+'"'+(entry.key===current?' aria-current="page"':'')+'>'+esc(entry.label)+'</a>';
  const rail=[...menu.entries()].map(([name,items])=>'<a class="rail-1-item" href="'+pageLink(items[0].key)+'" aria-label="'+esc(name)+'"'+
    (name===activeGroup?' aria-current="page"':'')+'>'+svg(groupIcons[name])+'<span>'+esc(name)+'</span></a>').join("");
  const nav=()=>[...menu.entries()].map(([name,items])=>'<section class="wb-nav-group"><h2>'+esc(name)+'</h2>'+items.map(link).join("")+'</section>').join("");
  const tabs=(menu.get(activeGroup)??menu.values().next().value??[]).map(link).join("");
  const otherLinks='<a href="index.html">采购商城</a>'+Object.keys(ends).filter(key=>key!==end)
    .map(key=>'<a href="'+endPage(key)+'">'+asLabel(key)+'</a>').join("");
  const outButton='<button type="button" class="btn btn-sm" data-logout>退出登录</button>';
  root.innerHTML='<div class="dual-rail-shell">'+
    '<aside class="rails-wrap" aria-label="工作台导航"><nav class="rail-1" aria-label="业务模块">'+rail+'</nav>'+
    '<nav class="rail-2" aria-label="模块菜单"><div class="rail-2-title">'+label+'</div>'+nav()+'</nav></aside>'+
    '<div class="console-main"><header class="console-topbar">'+
    '<div class="wb-brand"><button type="button" id="openNavigation" class="btn hamburger-btn" aria-label="打开导航" aria-controls="mobileNavigation" aria-expanded="false">'+svg("menu")+'</button>'+
    '<a href="index.html" class="wb-logo"><img src="assets/taowo_logo.png" alt="韬沃科技"></a><span class="role-badge">'+label+'</span></div>'+
    '<div class="wb-actions"><span class="wb-identity">'+esc(actor.companyName)+' · '+(roleNames[actor.role]??"企业成员")+'</span>'+
    '<details class="wb-switch"><summary class="btn btn-sm">前往其他端</summary><div>'+otherLinks+'</div></details>'+outButton+'</div></header>'+
    '<nav class="workbench-mobile-tabs" aria-label="快捷入口">'+tabs+'</nav>'+
    '<main id="workArea" class="console-body" aria-label="业务工作区"></main>'+footer+'</div></div>'+
    '<dialog class="workbench-mobile-drawer" id="mobileNavigation" aria-labelledby="navTitle"><div class="workbench-drawer-head"><strong id="navTitle">'+label+'</strong>'+
    '<button class="btn workbench-drawer-close" type="button" aria-label="关闭导航">'+svg("close")+'</button></div><nav>'+nav()+'</nav>'+
    '<div class="wb-menu-secondary"><div class="wb-identity">'+esc(actor.name)+' · '+(roleNames[actor.role]??"企业成员")+'</div>'+
    '<details><summary>前往其他端</summary>'+otherLinks+'</details>'+outButton+'</div></dialog>'+
    '<dialog id="confirmation" class="confirmation" aria-labelledby="confirmTitle" aria-describedby="confirmText">'+
    '<form method="dialog"><h2 id="confirmTitle"></h2><p id="confirmText"></p><div class="confirmation-actions">'+
    '<button class="btn" value="cancel" formnovalidate autofocus>返回</button><button class="btn btn-primary" value="ok">确认</button></div></form></dialog>'+
    '<button type="button" id="systemEntry" class="wb-tools" aria-label="系统工具" title="系统工具">'+svg("settings")+'</button>'+
    '<dialog id="systemTools" class="confirmation" aria-labelledby="toolTitle"><form method="dialog"><h2 id="toolTitle">系统工具</h2>'+
    '<div class="field"><label for="scenario">场景开关</label><select id="scenario"><option value="normal">经营数据</option><option value="empty">空数据</option></select></div>'+
    '<div class="confirmation-actions"><button class="btn" id="restoreData" type="button">恢复初始数据</button><button class="btn">关闭</button></div></form></dialog>';
  const main=document.getElementById("workArea");
  const navigation=document.getElementById("mobileNavigation");
  const open=document.getElementById("openNavigation");
  const dialogEl=document.getElementById("confirmation");
  const tools=document.getElementById("systemTools");
  const scenario=document.getElementById("scenario");
  const go=(key,recordId,status)=>{
    const target=new URL(pageLink(byKey.has(key) ? key : fallback),location.href);
    if (recordId) target.searchParams.set("id",recordId);
    if (status) target.searchParams.set("status",status);
    location.assign(target.href);
  };
  function dialog(title,text,request={}) {
    document.getElementById("confirmTitle").textContent=title;
    document.getElementById("confirmText").textContent=text;
    const field=dialogEl.querySelector(".confirm-reason");
    if(field) field.remove();
    let input;
    if(request.reason) {
      input=document.createElement("textarea");
      input.className="confirm-reason";
      input.required=true;
      input.maxLength=240;
      input.placeholder="请输入原因";
      input.setAttribute("aria-label","原因");
      dialogEl.querySelector(".confirmation-actions").before(input);
    }
    dialogEl.returnValue="";
    dialogEl.showModal();
    return new Promise(resolve=>{
      dialogEl.addEventListener("close",()=>resolve(dialogEl.returnValue==="ok" ? input?.value.trim()??true : false),{once:true});
    });
  }

  function displayState() {
    const state=store.get();
    return state.scenario==="empty" ? {...state,inquiries:[],quotes:[],orders:[]} : state;
  }
  const run = action=>store.update(draft=>{
    const active=getActor(end);
    if (!active || active.id!==actor.id) throw new Error("登录已失效，请重新登录。");
    if (!operations.operationRouteAllowed(draft,active,selected?.parent??view)) {
      throw new Error("当前岗位权限已变更，请返回工作台。");
    }
    if (!operations.operationsActionAllowed(draft,active,action.type)) {
      throw new Error("本企业岗位未开放该操作。");
    }
    const executor=action.type.startsWith("trade.") ? trade.executeTrade :
      action.type.startsWith("catalog.") ? catalog.executeCatalog :
      action.type.startsWith("rfq.") || action.type.startsWith("quote.") ||
      action.type.startsWith("award.") || action.type.startsWith("contract.") || action.type.startsWith("rule.") ?
        executeRfq : operations.executeOperations;
    const result=executor(draft,active,action);
    operations.recordOperationEvent?.(draft,active,action,result);
    return result;
  });
  let cleanView;
  let viewController;
  function refresh() {
    if (!requireEnd(end)) return;
    if (typeof cleanView==="function") cleanView();
    viewController?.abort();
    viewController=new AbortController();
    const state=displayState();
    paintBrandInfo(root,state.operations?.platformBrand);
    const origin=getDirectory();
    const allowedCompanies=operations.operationsDirectory(state).statusByCompany;
    const directory={
      buyers:(state.buyers??origin.buyers).filter(company=>!allowedCompanies[company.id]||allowedCompanies[company.id]==="active"),
      suppliers:(state.suppliers??origin.suppliers).filter(company=>!allowedCompanies[company.id]||allowedCompanies[company.id]==="active")
    };
    const ctx={end,actor,view,id,state,directory,go,refresh,dialog,run,search:route,signal:viewController.signal};
    if (!selected || !operations.operationRouteAllowed(state,actor,selected?.parent??view)) {
      main.innerHTML='<section class="rfq-panel"><h1>当前账号无法进入该页面</h1><a class="btn" href="'+pageLink(fallback)+'">返回工作台</a></section>';
      return;
    }
    if (view==="account") return renderAccount(main);
    if (view==="account-recovery") return renderRecovery(main);
    const index=routeSets.findIndex(set=>set.includes(selected));
    if (index >= 0) {
      const mounts=[tradeUI.mountTrade,catalogUI.mountCatalog,operationsUI.mountOperations];
      cleanView=mounts[index](main,ctx);
      syncActionControls(main,state,actor,operations.operationsActionAllowed);
      return;
    }
    ctx.renderOrderTrade=tradeUI.renderOrderTrade;
    ctx.newDirectOrder=byKey.has("buyer-direct");
    const stopRfq=mountRfq(main,ctx);
    const stopTrade=view==="contract" ? tradeUI.bindTrade?.(main,ctx) : null;
    cleanView=()=>{stopRfq?.();if(typeof stopTrade==="function") stopTrade();};
    syncActionControls(main,state,actor,operations.operationsActionAllowed);
  }
  open.addEventListener("click",()=>{navigation.showModal();open.setAttribute("aria-expanded","true");});
  navigation.querySelector(".workbench-drawer-close").onclick=()=>navigation.close();
  navigation.addEventListener("click",event=>{if(event.target===navigation)navigation.close();});
  navigation.addEventListener("close",()=>open.setAttribute("aria-expanded","false"));
  const narrow=matchMedia("(max-width: 860px)");
  narrow.addEventListener("change",event=>{if(!event.matches&&navigation.open)navigation.close();});
  root.querySelectorAll("[data-logout]").forEach(button=>button.addEventListener("click",()=>{
    logout(end);
    location.replace("login.html?site=b2b&role="+end);
  }));
  const showTools=()=>{scenario.value=store.get().scenario;tools.showModal();};
  document.getElementById("systemEntry").onclick=showTools;
  document.addEventListener("keydown",event=>{
    if (event.ctrlKey && event.shiftKey && event.code==="KeyD") {
      event.preventDefault();
      if (tools.open) tools.close();
      else showTools();
    }
  });
  scenario.onchange=async()=>{await store.update(draft=>{draft.scenario=scenario.value;});refresh();};
  document.getElementById("restoreData").onclick=async()=>{
    tools.close();
    if(await dialog("恢复初始数据？","当前浏览器中的业务记录会被替换，账号会话继续有效。")){
      await store.reset();refresh();
    }
  };
  window.addEventListener("storage",event=>{
    if(event.key!==stateKey)return;
    if(!main.querySelector("form:focus-within") && !["quote","new"].includes(view)) refresh();
  });
  refresh();
  root.hidden=false;
  async function updateDeadlines() {
    if (!getActor(end) || !trade.tradeDeadlineDue(store.get())) return;
    await store.update(draft=>trade.advanceTradeDeadlines(draft));
    if (!main.querySelector("form:focus-within") && !["quote","new"].includes(view)) refresh();
  }
  const resolveDeadlines=()=>updateDeadlines().catch(error=>console.error(error));
  resolveDeadlines();
  window.addEventListener("focus",resolveDeadlines);
  const checkTimer=setInterval(()=>{if(!document.hidden) resolveDeadlines();},60_000);
  window.addEventListener("pagehide",()=>clearInterval(checkTimer),{once:true});
}

function syncActionControls(main,state,actor,allowed) {
  if(actor.end!=="supplier"||actor.role==="admin") return;
  const rfqCommands={assign:"rfq.assign","quote-withdraw":"quote.withdraw","contract-seal-toggle":"contract.seal.toggle",
    "contract-library-delete":"contract.library.delete"};
  const rfqForms={quote:"quote.save",template:"contract.template.save","contract-library":"contract.library.save",seal:"contract.seal.save"};
  for(const button of main.querySelectorAll("button")) {
    const data=button.dataset;
    const form=button.type==="submit"?button.form?.dataset:undefined;
    const operation=data.cmd??rfqCommands[data.act]??form?.cform??form?.opsForm??rfqForms[form?.form]??
      (data.tradeCommand ? "trade."+data.tradeCommand : form?.tradeForm ? "trade."+form.tradeForm : undefined) ??
      (data.opsAction ? JSON.parse(data.opsAction).type : undefined);
    if(operation&&!allowed(state,actor,operation)) {
      button.disabled=true;
      button.title="当前岗位权限受限";
    }
  }
}

function renderAccount(main) {
  const info=accountInfo(end);
  const passwordControls=info?.fixedPassword ? '<p>密码设置 · 固定密码</p>' :
    '<form><div class="field"><label for="priorPassword">原密码</label><input type="password" id="priorPassword" autocomplete="current-password" required></div>'+
    '<div class="field"><label for="newPassword">新密码</label><input type="password" id="newPassword" autocomplete="new-password" required minlength="10" maxlength="64"></div>'+
    '<p id="accountMessage" role="status"></p><button type="submit" class="btn btn-primary">保存新密码</button></form>';
  main.innerHTML='<section class="panel wb-account"><h1>账户安全</h1>'+
    '<p>登录账号 <strong>'+esc(info?.account)+'</strong></p>'+
    '<p>绑定手机 <span class="num">'+esc(info?.phone)+'</span> · 联系邮箱 '+esc(info?.email)+'</p>'+
    '<p>最近登录 <span class="num">'+esc(info?.lastLoginAt ? new Date(info.lastLoginAt).toLocaleString("zh-CN") : "无记录")+'</span> · '+esc(info?.device)+'</p>'+
    passwordControls+'</section>';
  if(info?.fixedPassword)return;
  main.querySelector("form").onsubmit=event=>{
    event.preventDefault();
    const message=main.querySelector("#accountMessage");
    try {
      changePassword(end,main.querySelector("#priorPassword").value,main.querySelector("#newPassword").value);
      event.currentTarget.reset();
      message.textContent="新密码已保存。";
    } catch(error) {message.textContent=error.message;}
  };
}

function renderRecovery(main) {
  main.innerHTML='<section class="panel wb-account"><h1>账号找回授权</h1><p>确认企业及账号归属后，可签发一次性找回码。</p>'+
    '<form><div class="field"><label for="recoveryEnd">账号端别</label><select id="recoveryEnd"><option value="buyer">采购商</option><option value="supplier">供应商</option><option value="platform">平台运营</option></select></div>'+
    '<div class="field"><label for="recoveryTarget">账号或手机号</label><input id="recoveryTarget" autocomplete="off" required></div>'+
    '<p id="issuedRecovery" role="status"></p><button type="submit" class="btn btn-primary">签发找回码</button></form></section>';
  main.querySelector("form").onsubmit=event=>{
    event.preventDefault();
    const message=main.querySelector("#issuedRecovery");
    try {
      const code=issueRecovery(main.querySelector("#recoveryEnd").value,main.querySelector("#recoveryTarget").value);
      message.textContent="找回码 "+code+" · 15 分钟内有效";
    } catch(error) {message.textContent=error.message;}
  };
}
