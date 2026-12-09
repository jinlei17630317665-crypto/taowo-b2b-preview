import {buyerAddresses,operationsUnits} from "../domain/operations-state.mjs";
import {buyerFinanceProfiles} from "../domain/trade-profiles.mjs";
import { compareRfq, quoteAmount, readRfq } from "../domain/rfq.mjs";
import { buyerContractRoles, canMaintainContractTemplate, supplierContractRoles } from "../domain/roles.mjs";
import {contractDictionary,contractKinds,contractLibrary,contractText,financialChinese} from "../domain/trade-contracts.mjs";

const currency = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY" });
const dateTime = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false
});
const openStatuses = ["待报价", "报价中"];
const approvalStatuses = { approver1: "待一级审核", approver2: "待二级审核" };
const payments = { online: "企业账户在线支付", transfer: "线下对公转账", credit: "授信账期支付" };
const unitOptions = ["件", "台", "套", "卷", "米", "箱", "个", "千克", "吨"];
const taxes = ["含13%增值税专票", "含税普票", "含运费到厂"];
const fieldOf = (form, name) => new FormData(form).get(name);
const h = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));
const money = cents => Number.isFinite(cents) ? currency.format(cents / 100) : "—";
const date = time => Number.isFinite(time) ? dateTime.format(time) : "—";
const day = time => {
  if (!Number.isFinite(time)) return "";
  const local = new Date(time);
  return [local.getFullYear(), local.getMonth() + 1, local.getDate()].map(part => String(part).padStart(2, "0")).join("-");
};
const closeOf = value => value ? new Date(value + "T23:59:59").getTime() : NaN;
const dateAfter = (length, now = Date.now()) => day(now + length * 86400000);
const isProcurement = ctx => ctx.end === "buyer" && ctx.actor.role === "procurement";
const isOpen = inquiry => openStatuses.includes(inquiry.status);
const inquiryStatus = row => row.award?.status ?? row.status;
const isInquiryOrder = row => Boolean(row.rfqId||row.source==="询价转单");

const isForm = (ctx, end, roles) => ctx.end === end && roles.includes(ctx.actor.role);

function badge(text) {
  const tones = /已转|生效|已审定|已中标/.test(text) ? "tag-teal" :
    /待|驳回/.test(text) ? "tag-amber" : /已撤|已过期|已关闭/.test(text) ? "tag-neutral" : "tag-blue";
  return `<span class="tag ${tones}">${h(text)}</span>`;
}
function nav(view, label, id = "", primary = false) {
  return `<button type="button" class="btn ${primary ? "btn-primary" : "btn-sm"}" data-go="${view}" data-id="${h(id)}">${h(label)}</button>`;
}
function command(name, label, { primary = false, id = "", disabled = false } = {}) {
  return `<button type="button" class="btn${primary ? " btn-primary" : ""}" data-act="${name}" data-id="${h(id)}"${disabled ? " disabled" : ""}>${h(label)}</button>`;
}
function page(title, body, { back, subtitle = "", stage = "采购协同", status = "", actions = "" } = {}) {
  const backButton = back ? nav(back.view, "← 返回" + back.label, back.id) : "";
  return `<div class="rfq-page">
    <header class="rfq-heading">
      <div class="rfq-heading-main">
        ${backButton}<p class="rfq-crumb">${h(stage)} <span aria-hidden="true">/</span> ${h(title)}</p>
        <div class="rfq-title-line"><h1 tabindex="-1">${h(title)}</h1>${status ? badge(status) : ""}</div>
        ${subtitle ? `<p class="rfq-subtitle">${h(subtitle)}</p>` : ""}
      </div>
      ${actions ? `<div class="rfq-actions">${actions}</div>` : ""}
    </header>
    <p class="rfq-error" role="alert" data-error hidden></p>
    ${body}
  </div>`;
}
function panel(title, contents, extra = "") {
  return `<section class="rfq-panel ${extra}"><h2>${h(title)}</h2>${contents}</section>`;
}
function actions(content) {
  return `<div class="rfq-action-bar">${content}</div>`;
}
function empty(title, message, action = "") {
  return `<div class="rfq-empty"><strong>${h(title)}</strong><p>${h(message)}</p>${action}</div>`;
}
function unavailable() {
  return page("找不到这条记录", panel("记录无法查看", empty(
    "请检查单号和当前身份", "记录可能已关闭，或不在当前账号的可访问范围。", nav("inquiries", "返回询价列表")
  )));
}
function table(columns, rows, message = "当前没有符合条件的记录。") {
  if (!rows.length) return empty("暂无记录", message);
  const head = columns.map(([label, align]) => `<th scope="col" class="${align ?? ""}">${h(label)}</th>`).join("");
  const body = rows.map(row => `<tr>${row.map((value, i) => `<td data-label="${h(columns[i][0])}" class="${columns[i][1] ?? ""}"><div>${value}</div></td>`).join("")}</tr>`).join("");
  return `<div class="rfq-table-wrap"><table class="rfq-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
function select(label, name, entries, selected, attr = "") {
  return `<label class="field"><span>${h(label)}</span><select name="${name}" ${attr}>${entries.map(entry => {
    const [value, text] = Array.isArray(entry) ? entry : [entry, entry];
    return `<option value="${h(value)}"${value === selected ? " selected" : ""}>${h(text)}</option>`;
  }).join("")}</select></label>`;
}
function input(label, name, value = "", attrs = "", type = "text") {
  return `<label class="field"><span>${h(label)}</span><input name="${name}" value="${h(value)}" type="${type}" ${attrs}></label>`;
}
function textarea(label, name, value = "", attrs = "") {
  return `<label class="field rfq-wide"><span>${h(label)}</span><textarea name="${name}" rows="3" ${attrs}>${h(value)}</textarea></label>`;
}
function fields(values) {
  return `<dl class="rfq-facts">${values.map(([key, value]) => value ? `<div><dt>${h(key)}</dt><dd>${h(value)}</dd></div>` : "").join("")}</dl>`;
}
function submit(label, value, primary = true) {
  return `<button class="btn${primary ? " btn-primary" : ""}" type="submit" name="intent" value="${value}"${value === "draft" ? " formnovalidate" : ""}>${h(label)}</button>`;
}
function listFilter(keyword, status, options, dated = false) {
  return `<form class="rfq-filters" data-form="list-filter">
    ${input("关键词", "keyword", keyword, 'placeholder="搜索单号、名称或企业" maxlength="120"')}
    ${select("状态", "status", [["", "全部状态"], ...(status&&!options.includes(status)?[[status,status.replaceAll("|","、")]]:[]), ...options], status)}
    ${dated ? input("发布开始日期", "from", dated.from, "", "date") : ""}
    ${dated ? input("发布结束日期", "through", dated.through, "", "date") : ""}
    <div class="rfq-actions">${submit("查询", "filter", false)}${command("filter-clear", "重置")}</div>
  </form>`;
}
function listMatch(row, keyword, status, from, through, state, searchKeys) {
  const matchesText = !keyword || searchKeys.some(key => String(row[key] ?? "").toLocaleLowerCase().includes(keyword));
  const rowDay = day(row.publishedAt ?? row.createdAt);
  return matchesText && (!status || status.split("|").includes(state)) && (!from || rowDay >= from) && (!through || rowDay <= through);
}
function assignment(inquiry, actor) {
  return (inquiry.assignments ?? []).find(row => row.companyId === actor.companyId);
}
function getSalesEntry(ctx, salesId) {
  return ctx.directory?.suppliers?.find(company => company.id === ctx.actor.companyId)?.sales?.find(sales => sales.id === salesId);
}
function list(ctx, data, filtered) {
  const { keyword = "", status = "", from = "", through = "", tab = "" } = filtered;
  const needle = keyword.trim().toLocaleLowerCase();
  const isApproval = ctx.view === "approvals";
  const isOrders = ctx.view === "orders";
  const supplier = ctx.end === "supplier";
  const quoteList = tab === "quotes" && ctx.end !== "buyer";
  const matching = row => !isApproval || Boolean(row.award);
  const active = deadline => Number.isFinite(deadline) && deadline > Date.now();
  const ownQuotes = new Map();
  for (const quote of data.quotes) if (!ownQuotes.has(quote.rfqId)) ownQuotes.set(quote.rfqId, quote);
  const countQuotes = rfq => new Set(data.quotes.filter(row => row.rfqId === rfq.id && row.status !== "草稿").map(row => row.companyId)).size;
  const supplierStatus = row => {
    const own = ownQuotes.get(row.id);
    if (own && own.status !== "已撤回") return own.status;
    if (!isOpen(row) || !active(row.deadlineAt)) return row.status;
    return assignment(row, ctx.actor) ? "已分配待报价" : "待分配";
  };
  const statusOf = row => isOrders || quoteList ? row.status : supplier ? supplierStatus(row) : inquiryStatus(row);
  const source = (isOrders ? supplier ? data.orders.filter(isInquiryOrder) : data.orders :
    quoteList ? data.quotes : data.inquiries.filter(matching))
    .filter(row => !supplier || !tab || quoteList || statusOf(row) === tab);
  const options = [...new Set(source.map(statusOf))];
  const rows = source.filter(row => {
    const quoteSuppliers = isApproval ? data.quotes.filter(quote=>quote.rfqId===row.id).map(quote=>quote.companyName).join(" ") : "";
    const augmented = {...row,awardId:row.award?.id,quoteSuppliers,items:(row.lines ?? []).map(item=>item.name).join(" ")};
    return listMatch(augmented,needle,status,from,through,statusOf(row),
      ["id","title","companyName","buyerName","supplierName","rfqId","invoiceTitle","awardId","quoteSuppliers","items"]);
  });

  let title, heads, contents;
  if (isOrders) {
    title = supplier ? "询价转单订单" : ctx.end === "platform" ? "采购订单监管" : "采购订单";
    heads = [["采购订单"],["来源询价单"],["采购企业"],["供应商"],["含税金额","rfq-numeric"],["结算方式"],["状态"],["操作"]];
    contents = rows.map(row => [h(row.id),h(row.rfqId),h(row.buyerName),h(row.supplierName),money(row.totalCents),
      h(payments[row.payment] ?? row.payment),badge(row.status),nav("contract", "查看", row.id)]);
  } else if (quoteList) {
    title = ctx.end === "platform" ? "询报价监管" : "我的询价业务";
    heads = [["报价单"],["来源询价单"],["报价企业"],["含税金额","rfq-numeric"],["有效期"],["状态"],["操作"]];
    contents = rows.map(row => [h(row.id),h(row.rfqId),h(row.companyName),money(row.totalCents),date(row.validUntil),badge(row.status),
      nav("request", "查看", row.rfqId)]);
  } else {
    title = isApproval ? "定标与报价审核" : ctx.end === "platform" ? "询报价监管" : supplier ? "我的询价业务" : "采购询价单";
    heads = [["询价单"],["寻源方式"],["物料","rfq-numeric"],["发布时间"],["报价截止"],supplier ? ["负责业务员"] : ["报价家数","rfq-numeric"],["状态"],["操作"]];
    contents = rows.map(row => [
      `<strong>${h(row.title)}</strong><small class="rfq-data-sub">${h(isApproval ? row.award.id : row.id)} ${h(isApproval ? row.id : row.companyName ?? "")}</small>`,
      row.mode === "directed" ? "定向邀请" : "公开寻源", String(row.lines.length), date(row.publishedAt), date(row.deadlineAt),
      supplier ? h(getSalesEntry(ctx, assignment(row, ctx.actor)?.salesId)?.name ?? "—") : String(row.quoteCount ?? countQuotes(row)),
      badge(statusOf(row)), nav("request", row.status === "草稿" && isProcurement(ctx) ? "查看草稿" : "查看", row.id)
    ]);
  }
  let tabs = "";
  if (!isOrders && !isApproval && ctx.end !== "buyer") {
    const choices = supplier ? [["", "全部询价"],["待分配","待分配询价单"],["已分配待报价","待新增报价"],["quotes","我的报价单"]]
      : [["","询价单"],["quotes","报价单"]];
    tabs = `<nav class="rfq-tabs" aria-label="列表分类">${choices.map(([id, label]) =>
      `<button type="button" class="btn btn-sm" data-act="list-tab" data-id="${id}" aria-pressed="${id === tab}">${h(label)}</button>`
    ).join("")}</nav>`;
  }
  return page(title,
    panel(isOrders ? "订单列表" : isApproval ? "审核列表" : quoteList ? "报价单列表" : "询价单列表",
      tabs + listFilter(keyword, status, options, !quoteList && { from, through }) +
      (isOrders && rows.length ? '<div class="rfq-actions">'+command("export-orders","导出当前订单")+'</div>' : "") + table(heads, contents)), {
      stage: ctx.end === "platform" ? "交易监管" : "采购协同",
      subtitle: isApproval ? "查看定标说明、报价与审批轨迹。" :
        isOrders ? (supplier?"仅查看询价定标后转为本企业销售订单的单据。":"按企业、单号或状态查询，查看锁价明细及合同。") :
          supplier ? "领取可访问的公开商机或定向邀约，提交本企业报价。" : "筛选询价与报价，跟进寻源、审核及转单结果。",
      actions: isOrders && supplier ? nav("supplier-sales","查看全部销售订单") :
        isOrders && ctx.newDirectOrder ? nav("buyer-direct", "新建采购单", "", true) :
        !isApproval && !isOrders && isProcurement(ctx) ? nav("new", "新建采购询价单", "", true) : ""
    });
}
function lineRow(line, n, units = unitOptions) {
  return `<fieldset class="rfq-material" data-line data-line-id="${h(line.id ?? "")}">
    <legend>物料 <span data-line-index>${n}</span></legend>
    <div class="rfq-grid">
      ${input("物料或商品名称", "name", line.name, "required maxlength=120")}
      ${input("规格型号与技术要求", "spec", line.spec, "required maxlength=240")}
      ${input("采购数量", "qty", line.qty ?? 1, 'required min="0.01" max="99999" step="0.01" inputmode="decimal"', "number")}
      ${select("计量单位", "unit", [...new Set([...units, ...(line.unit ? [line.unit] : [])])], line.unit ?? units[0])}
      ${textarea("行备注或附件说明", "remark", line.remark, 'maxlength="240"')}
    </div>
    <div class="rfq-actions">${command("copy-line", "复制本行")}${command("remove-line", "删除本行")}</div>
  </fieldset>`;
}
function prefill(ctx) {
  const source = ctx.prefill ?? new URLSearchParams(globalThis.location?.search || "");
  const get = key => typeof source.get === "function" ? source.get(key) : source[key];
  const supplier = String(get("supplier") ?? "");
  const match = ctx.directory?.suppliers?.some(row => row.id === supplier);
  const name = get("product") || get("keyword") || "";
  const spec = get("spec") || "";
  const sku = get("sku") || "";
  return {
    title: name ? (name + "采购询价").slice(0, 120) : "",
    mode: match ? "directed" : "public",
    supplierIds: match ? [supplier] : [], lines: [{ name, spec, remark: sku ? "物料编码 " + sku : "" }]
  };
}
function inquiryForm(ctx, existing) {
  const row = existing ?? prefill(ctx);
  const units = operationsUnits(ctx.state);
  const addresses = buyerAddresses(ctx.state,ctx.actor.companyId).filter(item=>item.type==="receive");
  const saved = ctx.state.operations?.saved?.[ctx.actor.companyId]?.products ?? [];
  const products = (ctx.state.catalogProducts ?? []).filter(item=>saved.includes(item.code)&&item.status==="selling");
  const first = addresses.find(item=>item.default) ?? addresses[0];
  const suppliers = (ctx.directory?.suppliers ?? []).map(supplier => `<label class="rfq-check">
    <input type="checkbox" name="supplierIds" value="${h(supplier.id)}"${row.supplierIds?.includes(supplier.id) ? " checked" : ""}>
    <span>${h(supplier.name)}</span></label>`).join("");
  return page(existing ? "编辑采购询价" : "新建采购询价单",
    `<form data-form="inquiry" data-record-id="${h(existing?.id ?? "")}">
        <div class="rfq-page-columns">
          ${panel("寻源与交付要求", `<div class="rfq-grid">
            ${input("询价标题", "title", row.title, "required maxlength=120")}
            ${select("寻源方式", "mode", [["public","公开寻源"],["directed","定向邀请已合作供应商"]], row.mode)}
            <fieldset class="rfq-wide rfq-supplier-field" data-suppliers${row.mode === "directed" ? "" : " hidden"}>
              <legend>选择供应商</legend>
              ${input("搜索供应商", "supplier-search", "", 'placeholder="按企业名称筛选" autocomplete="off"')}
              <div class="rfq-supplier-list">${suppliers || "<p>目前没有可邀请的供应商。可选择公开寻源。</p>"}</div>
            </fieldset>
            ${input("报价截止日期", "deadlineAt", day(row.deadlineAt) || dateAfter(4), "required", "date")}
            ${input("期望交货日期", "deliveryAt", day(row.deliveryAt) || dateAfter(10), "required", "date")}
            ${select("报价要求", "tax", taxes, row.tax ?? taxes[0])}
            ${addresses.length ? select("从地址簿选取","savedAddress",[["","手动填写"],...addresses.map(item=>[item.id,item.name+" · "+item.address])],"") : ""}
            ${input("收货地址", "address", row.address ?? (first ? first.province + first.district + first.address : ""), 'required maxlength="160" autocomplete="street-address"')}
          </div>`)}
          ${panel("联系人与补充条款", `<div class="rfq-grid">
            ${input("联系人姓名", "contact", row.contact ?? ctx.actor.name, 'required maxlength="40" autocomplete="name"')}
            ${input("联系电话", "phone", row.phone, 'required maxlength="25" autocomplete="tel"', "tel")}
            ${textarea("质保、包装与交付说明", "notes", row.notes, 'maxlength="500"')}
            <p class="rfq-note rfq-wide">联系人和电话仅向定向供应商及平台运营展示。</p>
          </div>`)}
        </div>
        ${panel("采购物料明细", `<div data-lines>${(row.lines?.length ? row.lines : [{}]).map((line, i) => lineRow(line, i + 1, units)).join("")}</div>
          <div class="rfq-actions rfq-lines-actions">${command("add-line", "＋ 添加询价明细行")}
          ${products.length ? select("收藏物料","savedProduct",[["","选择常购物料"],...products.map(item=>[item.code,item.name])],"") + command("import-product","导入常购清单") : ""}</div>`)}
        ${actions(nav("inquiries", "取消返回") + submit("保存草稿", "draft", false) + submit("正式发布询价单", "publish"))}
    </form>`,
    { back: { view:"inquiries", label:"询价列表" }, subtitle:"填写 1–30 行采购物料。发布后锁定采购需求，供应商据此报价。" });
}

function makeQuoteCells(offer, line, chosen, interactive, presentation) {
  if (!offer) return ["—","—","—","—"];
  const end = date(offer.validUntil);
  const price = `<strong class="rfq-number">${money(offer.unitPrice)}</strong> / ${h(line.unit)}
    <small class="rfq-data-sub">含税小计 ${money(offer.amountCents)}</small>
    ${offer.lowest ? badge("最低价") : ""}
    ${offer.risk ? `<span class="rfq-risk">低于有效均价 30% 或以上，核对规格与交期</span>` : ""}`;
  const delivery = `<strong>${offer.leadDays} 天</strong> ${offer.fastest ? badge("最快") : ""}
    <small class="rfq-data-sub">起订量 ${offer.moq} ${h(line.unit)}</small>`;
  const terms = `${end} <small class="rfq-data-sub">${h([offer.warrantyMonths ? `质保 ${offer.warrantyMonths} 个月` : "", offer.remark, offer.notes].filter(Boolean).join(" · ") || "无补充备注")}</small>`;
  const pick = interactive ? `<label class="rfq-check">
    <input name="${presentation}-line-${h(line.id)}" type="radio" data-pick data-line-id="${h(line.id)}"
      value="${h(offer.quoteId)}"${chosen === offer.quoteId ? " checked" : ""}${!offer.eligible ? " disabled" : ""}>
      <span>${offer.eligible ? "选定此报价" : "当前报价不可选"}</span></label>` :
    chosen === offer.quoteId ? badge("已选定") : "—";
  return [price, delivery, terms, pick];
}
function comparisonMarkup(matrix, chosen, interactive) {
  return matrix.lines.map((line, i) => {
    const columns = line.offers.map(offer => ({
      offer, cells: makeQuoteCells(offer, line, chosen.get(line.id), interactive, "desktop"),
      status: offer.expired ? "报价已过期" : offer.eligible ? "报价可选" : offer.status
    }));
    const labels = ["含税单价 / 小计", "交期 / 起订量", "有效期 / 备注", interactive ? "选商" : "定标结果"];
    if (!columns.length) return `<section class="rfq-compare-line"><h3>${i+1}. ${h(line.name)}</h3><p class="rfq-note">${h(line.spec)} · ${line.qty} ${h(line.unit)}</p>
      ${empty("尚未收到报价", "供应商提交后，将按物料汇总在此显示。")}</section>`;
    return `<section class="rfq-compare-line">
      <h3>${i+1}. ${h(line.name)}</h3><p class="rfq-note">${h(line.spec)} · 采购量 ${line.qty} ${h(line.unit)}</p>
      <div class="rfq-compare-desktop">
        <table class="cmp-table"><thead><tr><th scope="col" class="dim">报价企业</th>${columns.map(({ offer, status }) =>
          `<th scope="col" class="${status === "报价已过期" ? "expired" : ""}"><strong>${h(offer.companyName)}</strong>
            <small class="rfq-data-sub">${h(offer.quoteId)} · ${h(status)}${offer.score == null ? "" : " · 履约 " + h(offer.score) + " / 5"}</small></th>`).join("")}
        </tr></thead><tbody>${labels.map((label, index) => `<tr><th scope="row" class="dim">${label}</th>
          ${columns.map(({offer,cells,status}) => `<td data-label="${label}" data-offer="${h(offer.quoteId)}" data-offer-line="${h(line.id)}"
            class="${status === "报价已过期" ? "expired" : ""}${chosen.get(line.id) === offer.quoteId ? " picked" : ""}">${cells[index]}</td>`).join("")}
          </tr>`).join("")}</tbody></table>
      </div>
      <div class="rfq-compare-mobile">
        ${columns.map(({ offer, status }) => `<article class="rfq-offer-card${status === "报价已过期" ? " rfq-offer-inactive" : ""}${chosen.get(line.id) === offer.quoteId ? " picked" : ""}"
              data-offer="${h(offer.quoteId)}" data-offer-line="${h(line.id)}">
          <header><strong>${h(offer.companyName)}${offer.score == null ? "" : `<small class="rfq-data-sub">履约 ${h(offer.score)} / 5</small>`}</strong> ${badge(status)}</header>
          <div class="rfq-offer-data">${makeQuoteCells(offer, line, chosen.get(line.id), interactive, "mobile").map((cell, j) =>
            `<div><span>${labels[j]}</span><div>${cell}</div></div>`).join("")}</div>
          </article>`).join("")}
      </div>
    </section>`;
  }).join("");
}
function compareSummary(matrix) {
  return `<span>已选物料 <strong>${matrix.selectedCount} / ${matrix.lines.length}</strong></span>
    <span>供应商 <strong>${matrix.supplierCount} 家</strong></span>
    <span>最晚交期 <strong>${matrix.leadDays || "—"}${matrix.leadDays ? " 天" : ""}</strong></span>
    <span>定标含税合计 <strong class="rfq-number">${money(matrix.totalCents)}</strong></span>`;
}
function approvalTimeline(award) {
  const steps = award.steps ?? [];
  return panel("定标与审批记录",
    fields([["定标方式", award.mode === "whole" ? "整单定标" : "逐行定标"], ["定标理由", award.reason],
      ["锁定含税金额", money(award.totalCents)], ["预计齐套交期", award.leadDays ? `${award.leadDays} 天` : "—"]]) +
    (steps.length ? `<ol class="rfq-timeline">${steps.map(step =>
      `<li><strong>${h(step.action)}</strong><small>${h(step.name ?? step.role)} · ${date(step.at)}</small>
        ${step.reason ? `<p>${h(step.reason)}</p>` : ""}</li>`).join("")}</ol>` : ""));
}
function inquiryDetail(ctx, inquiry, data) {
  const quotes = data.quotes.filter(row => row.rfqId === inquiry.id);
  const current = inquiry.award;
  const pickOpen = isProcurement(ctx) && isOpen(inquiry) && inquiry.deadlineAt > Date.now() && (!current || current.status === "已驳回");
  const assignments = inquiry.assignments ?? [];
  const assigned = assignment(inquiry, ctx.actor);
  const own = quotes.find(quote => quote.companyId === ctx.actor.companyId);
  const approve = ctx.end === "buyer" && current && approvalStatuses[ctx.actor.role] === current.status;
  const matrix = compareRfq(inquiry, quotes, current?.choices ?? []);
  const displaySummary = current && !pickOpen ? {
    ...matrix, selectedCount:current.choices.length,
    supplierCount:new Set(current.choices.map(choice=>quotes.find(quote=>quote.id===choice.quoteId)?.companyId).filter(Boolean)).size,
    totalCents:current.totalCents, leadDays:current.leadDays
  } : matrix;
  const chosen = new Map((current?.choices ?? []).map(row => [row.lineId,row.quoteId]));
  const active = isOpen(inquiry) && inquiry.deadlineAt > Date.now();
  let ctas = "";
  if (isProcurement(ctx) && inquiry.status === "草稿") ctas += nav("new", "编辑草稿", inquiry.id, true);
  if (isProcurement(ctx) && inquiry.status === "已撤回") ctas += command("copy", "复制重发", { id:inquiry.id, primary:true });
  if (isProcurement(ctx) && (isOpen(inquiry) || inquiry.status === "已选商定标")) ctas += command("withdraw", "撤回重询", { id:inquiry.id });
  if (ctx.end === "platform" && ["operator","superadmin"].includes(ctx.actor.role) && (isOpen(inquiry) || inquiry.status === "已选商定标")) ctas += command("close", "关闭询价", { id:inquiry.id });
  if (ctx.end === "supplier" && active) {
    if (ctx.actor.role === "manager") {
      const name = assigned ? "重新指派" : "指派业务员";
      ctas += command("assign", name, { id:inquiry.id, primary:true });
    }
    if (assigned?.salesId === ctx.actor.id || own) {
      const editable = assigned?.salesId === ctx.actor.id && (!own || ["草稿","已撤回"].includes(own.status));
      ctas += nav("quote", editable ? "填报报价" : "查看本方报价", inquiry.id, !ctas);
    }
  }
  if (ctx.end === "supplier" && own && !active) ctas += nav("quote", "查看本方报价", inquiry.id);
  const progress = inquiry.status === "已转订单" ? 4 : current ? 3 : quotes.some(quote => quote.status === "已提交") ? 2 : 1;
  const timeline = `<ol class="rfq-stages" aria-label="询价进度">${["提交询价", "供应商报价", "采购定标", "转采购订单"].map((label, i) =>
    `<li${i+1 === progress ? ' aria-current="step"' : ""}><span>${i+1}</span>${label}</li>`).join("")}</ol>`;
  const overview = panel("询价需求",
    fields([["询价单号",inquiry.id],["采购企业",inquiry.companyName],["寻源方式",inquiry.mode === "directed" ? "定向邀请" : "公开寻源"],
      ["报价截止",date(inquiry.deadlineAt)],["期望交货",date(inquiry.deliveryAt)],["报价要求",inquiry.tax],["收货地址",inquiry.address],
      ["采购联系人",inquiry.contact],["联系电话",inquiry.phone],["补充要求",inquiry.notes]]) +
    (ctx.end === "supplier" ? fields([["负责业务员",getSalesEntry(ctx, assigned?.salesId)?.name ?? "待分配"],["本方报价",own?.status]]) :
      assignments.length ? fields([["已分配供应商",`${assignments.length} 家`]]) : ""));
  const isSupplier = ctx.end === "supplier";
  const materials = panel("采购物料",
    table([["物料"],["规格要求"],["数量","rfq-numeric"],["单位"],["备注"]],
      inquiry.lines.map(line => [h(line.name),h(line.spec),h(line.qty),h(line.unit),h(line.remark || "—")])));
  const comparison = isSupplier ? "" : panel("供应商横向比价",
    comparisonMarkup(matrix, chosen, pickOpen) +
    (pickOpen ? `<form data-form="award" data-record-id="${h(inquiry.id)}">
      <div class="rfq-grid rfq-award-setup">
        ${select("定标方式", "mode", [["split","逐行选择供应商"],["whole","整单选择一家供应商"]], current?.mode ?? "split", "data-award-mode")}
        ${select("整单供应商", "whole", [["","请选择报价"],...quotes.filter(quote =>
          matrix.lines.length > 0 && matrix.lines.every(line => line.offers.some(offer => offer.quoteId === quote.id && offer.eligible))
        ).map(quote => [quote.id,quote.companyName])], current?.mode === "whole" ? current.choices[0]?.quoteId : "", 'data-whole-select')}
        ${textarea("定标理由", "reason", current?.reason, 'required placeholder="说明价格、交期和供货能力等选商依据" maxlength="400"')}
      </div>
      <div class="rfq-award-summary" data-sum aria-live="polite">${compareSummary(matrix)}</div>
      ${actions(`<button type="submit" class="btn btn-primary" data-award-submit${matrix.complete ? "" : " disabled"}>确认选商并提交定标</button>`)}
    </form>` : `<div class="rfq-award-summary">${compareSummary(displaySummary)}</div>`));
  const approvalButtons = approve ? actions(
    command("award-reject", "驳回", {id:inquiry.id}) + command("award-approve", "审核通过", {id:inquiry.id,primary:true})
  ) : "";
  let conversion = "";
  if (current?.status === "已审定待转单" && isProcurement(ctx)) {
    const titles=buyerFinanceProfiles(ctx.state,ctx.actor.companyId).titles;
    const chosen=titles.find(item=>item.isDefault);
    conversion = panel("转采购订单", `<form data-form="convert" data-record-id="${h(inquiry.id)}">
      <p class="rfq-note">物料、数量及含税单价按审核通过的报价锁定。</p>
      <div class="rfq-grid">
        ${input("收货地址", "address", inquiry.address, 'required maxlength="160"')}
        ${titles.length ? select("企业开票资质","invoiceTitleId",[["","手动填写发票抬头"],...titles.map(item=>[item.id,item.title+" · "+item.invoiceType])],chosen?.id??"") : ""}
        ${input("发票抬头", "invoiceTitle", inquiry.companyName, 'required maxlength="120"')}
        ${select("支付结算方式", "payment", Object.entries(payments), "online")}
        <label class="rfq-check"><input type="checkbox" name="useContract" checked><span>生成电子购销合同</span></label>
      </div>
      ${actions(submit("一键转为询价采购订单", "convert"))}
    </form>`);
  }
  const related = data.orders.filter(row => row.rfqId === inquiry.id);
  const orderLinks = related.length ? panel("已生成采购订单",
    `<div class="rfq-actions">${related.map(row => nav("contract", "查看 " + row.id, row.id)).join("")}</div>`) : "";
  return page(inquiry.title, timeline + overview + (isSupplier || inquiry.status === "草稿" ? materials : comparison) +
    (current && !isSupplier ? approvalTimeline(current) + approvalButtons : "") + conversion + orderLinks, {
    back:{view:"inquiries",label:"询价列表"}, status:isSupplier ? inquiry.status : inquiryStatus(inquiry),
    subtitle:inquiry.id, actions:ctas
  });
}
function quoteForm(ctx, inquiry, data) {
  if (ctx.end !== "supplier") return unavailable();
  const own = data.quotes.find(row => row.rfqId === inquiry.id && row.companyId === ctx.actor.companyId);
  const assigned = assignment(inquiry, ctx.actor);
  const active = isOpen(inquiry) && inquiry.deadlineAt > Date.now();
  const authorized = isForm(ctx, "supplier", ["sales"]) && assigned?.salesId === ctx.actor.id;
  const editable = authorized && active && (!own || ["草稿", "已撤回"].includes(own.status));
  const back = {view:"request",label:"询价详情",id:inquiry.id};
  if (!editable) {
    if (!own) return unavailable();
    const allowWithdraw = authorized && active && own.status === "已提交";
    return page("报价单详情",
      panel("报价摘要", fields([["报价单",own.id],["关联询价单",inquiry.id],["含税总金额",money(own.totalCents)],
        ["报价有效期",date(own.validUntil)],["交付说明",own.notes]]))
      + panel("本企业报价明细", table([["物料"],["含税单价","rfq-numeric"],["承诺交期"],["最小起订量"],["行备注"]],
        own.lines.map(item => [h(inquiry.lines.find(line => line.id === item.lineId)?.name ?? item.lineId),
          money(item.unitPrice), item.leadDays + " 天", h(item.moq),h(item.remark || "—")]))),
      {back,status:own.status,subtitle:inquiry.title,actions:allowWithdraw ? command("quote-withdraw","撤回并修订",{id:own.id}) : ""});
  }

  const lookup = new Map(own?.lines.map(item => [item.lineId,item]) ?? []);
  const rows = inquiry.lines.map((line, index) => {
    const entry = lookup.get(line.id);
    return `<fieldset class="rfq-material" data-quote-line data-line-id="${h(line.id)}" data-quantity="${line.qty}">
      <legend>物料 ${index + 1}</legend>
      ${fields([["采购品名",line.name],["规格与要求",line.spec],["询价数量",line.qty + " " + line.unit],["采购方备注",line.remark]])}
      <div class="rfq-grid">
        ${input("含税单价（元）", "unitPrice", entry?.unitPrice == null ? "" : (entry.unitPrice / 100).toFixed(2),
          'min="0.01" max="999999999" step="0.01" inputmode="decimal" required', "number")}
        ${input("承诺交期（天）", "leadDays", entry?.leadDays ?? "", 'min="1" max="365" step="1" inputmode="numeric" required', "number")}
        ${input("起订量", "moq", entry?.moq ?? 1, 'min="1" max="99999" step="1" inputmode="numeric" required', "number")}
        ${input("行备注", "remark", entry?.remark ?? "", 'maxlength="240"')}
      </div>
      <p class="rfq-quote-subtotal">预计行小计 <output data-line-total>${money(quoteAmount(line.qty,entry?.unitPrice ?? 0))}</output></p>
    </fieldset>`;
  });
  return page(own ? "编辑报价单" : "新建报价单",
    `<form data-form="quote" data-record-id="${h(inquiry.id)}" data-quote-id="${h(own?.id ?? "")}">
    ${panel("询价需求", fields([["询价单号",inquiry.id],["采购企业",inquiry.companyName],["报价截止",date(inquiry.deadlineAt)],
      ["期望交期",date(inquiry.deliveryAt)],["票税要求",inquiry.tax]]))}
    ${panel("逐行填报报价", rows.join(""))}
    ${panel("报价有效期与条款", `<div class="rfq-grid">
      ${input("报价有效期至","validUntil",day(own?.validUntil) || dateAfter(7), 'required', "date")}
      ${input("质保月数","warrantyMonths", own?.warrantyMonths ?? 12, 'min="0" max="120" step="1" inputmode="numeric" required', "number")}
      ${textarea("交付说明","notes",own?.notes,'maxlength="500"')}
      </div>`)}
    <div class="rfq-award-summary">报价含税合计 <strong data-total aria-live="polite">${money(own?.totalCents ?? 0)}</strong></div>
    ${actions(nav("request", "取消返回", inquiry.id) + submit("暂存草稿","draft",false) + submit("正式提交报价单","submit"))}
    </form>`, {back,subtitle:inquiry.title,status:own?.status ?? "待报价"});
}
function contractDetail(ctx, order) {
  const contract = order.contract;
  const buyer = ctx.end === "buyer";
  const canSign = buyer && buyerContractRoles.includes(ctx.actor.role) && contract?.status === "待买方确认";
  const canRevise = ctx.end === "supplier" && supplierContractRoles.includes(ctx.actor.role) && contract?.status === "待卖方修订";
  const orderOverview = panel("订单信息", fields([
    ["采购订单",order.id],["来源询价单",order.rfqId],["采购企业",order.buyerName],["供应商",order.supplierName],
    ["收货地址",order.address],["发票抬头",order.invoiceTitle],["结算方式",payments[order.payment]],["含税合计",money(order.totalCents)]
  ]));
  const lines = panel("锁定采购明细",table([["标的物"],["规格"],["单位"],["数量","rfq-numeric"],["含税单价","rfq-numeric"],["金额","rfq-numeric"]],
    order.lines.map(item => [h(item.name),h(item.spec),h(item.unit),String(item.qty),money(item.unitPrice),money(item.amountCents)])));
  let contents = "";
  if (contract) {
    contents = panel("电子购销合同", fields([
      ["合同号",contract.id],["合同状态",contract.status],["模板",typeof contract.template === "string" ? contract.template : contract.template?.name],
      ["甲方",order.buyerName],["甲方信用代码",order.buyerCreditCode],["需方收货地址",order.address],
      ["乙方",order.supplierName],["乙方信用代码",contract.sellerCreditCode],["乙方开户行",contract.sellerBank],["印章校验编码",contract.sellerSealCode],
      ["人民币大写合计",financialChinese(order.totalCents)],
      ["交付及结算条款",contract.terms],["最近修订意见",contract.revisionReason]
    ]) + `<div class="rfq-signatures">
        <div class="rfq-signature${contract.sellerSignedAt ? " signed" : ""}"><span>乙方合同签章</span>
          <strong>${h(contract.sellerStamp ?? order.supplierName)}</strong><small>${date(contract.sellerSignedAt)}</small></div>
        <div class="rfq-signature${contract.buyerSignedAt ? " signed" : ""}"><span>甲方签署</span>
          <strong>${h(order.buyerName)}</strong><small>${contract.buyerSignedAt ? h(contract.buyerSigner) + " · " + date(contract.buyerSignedAt) : "待签署"}</small></div>
      </div>`);
  }
  const buttons = canSign ? `<form data-form="sign" data-record-id="${h(order.id)}">
    <label class="rfq-check rfq-sign-accept"><input type="checkbox" name="confirmed" required><span>已核对合同标的、金额与交期无误</span></label>
    ${actions(command("contract-revise","退回商家修订条款",{id:order.id}) + submit("签署确认电子合同","sign"))}
  </form>` : canRevise ? panel("修订并重新发送合同",`<form data-form="refresh-contract" data-record-id="${h(order.id)}">
    ${textarea("交付及结算条款","terms",contract.terms,'required maxlength="1500"')}
    ${actions(submit("重发合同","refresh"))}</form>`) :
  contract?.status === "双方已签署生效" ? actions(command("print-contract","打印或保存合同",{id:order.id})) : "";
  return page(contract ? "订单与电子合同" : "采购订单详情", orderOverview + lines + contents + buttons + (ctx.renderOrderTrade?.(ctx,order) ?? ""),
    {back:ctx.end==="supplier"&&!isInquiryOrder(order)?
      {view:"supplier-sales",label:"销售订单列表"}:{view:"orders",label:"订单列表"},status:order.status,subtitle:order.id});
}


function templateForm(ctx) {
  if (!canMaintainContractTemplate(ctx.actor)) {
    return page("合同模板",panel("模板维护权限",empty("请由供应商系统管理员或法务操作",
      "合同模板维护只向具备权限的供应商账号开放。",nav("inquiries","返回询报价"))));
  }
  const data=contractLibrary(ctx.state,ctx.actor.companyId,ctx.actor.companyName);
  const {seal,rows}=data;
  const back={view:"templates",label:"签章与模板"};
  if(ctx.id==="seal"){
    const sample='<svg width="148" height="148" viewBox="0 0 148 148" role="img" aria-label="企业签章印模"><circle cx="74" cy="74" r="65" fill="none" stroke="#AE3D3F" stroke-width="2"/>'+
      '<circle cx="74" cy="74" r="57" fill="none" stroke="#AE3D3F" stroke-width="1"/><text x="74" y="70" text-anchor="middle" fill="#AE3D3F" font-size="16">合同专用章</text>'+
      '<text x="74" y="96" text-anchor="middle" fill="#AE3D3F" font-size="10">'+h(seal.sealCode||"企业印模")+'</text></svg>';
    return page("企业签章档案",panel("签章与印模",`<form data-form="seal"><div class="rfq-grid">${sample}
       ${input("签章名称","name",seal.name,'required maxlength="120"')}
       ${input("统一社会信用代码","sellerCreditCode",seal.sellerCreditCode,'required pattern="[A-Za-z0-9]{18}"')}
       ${input("印章校验编码","sealCode",seal.sealCode,'placeholder="留空按信用代码生成" maxlength="20"')}
       ${input("开户行","sellerBank",seal.sellerBank,'maxlength="120"')}</div>
       ${actions(submit(seal.status==="未申请"?"申请并启用签章":"保存并启用签章","seal"))}</form>`),
      {back,stage:"合同管理",status:seal.status});
  }
  if(ctx.id){
    const record=ctx.id==="new"?{kind:"goods"}:rows.find(row=>row.id===ctx.id);
    if(!record)return unavailable();
    const editor=`<form data-form="contract-library" data-record-id="${h(record.id)}"><div class="rfq-grid">
      ${input("模板名称","name",record.name,'required maxlength="120"')}
      ${select("适用交易类型","kind",contractKinds,record.kind)}
      ${textarea("购销条款 · 质量、违约与争议","terms",record.terms??"", 'required maxlength="6000"')}
      <label class="rfq-check"><input type="checkbox" name="enabled"${record.status==="已启用"?" checked":""}><span>启用模板</span></label>
      <label class="rfq-check"><input type="checkbox" name="isDefault"${record.isDefault?" checked":""}><span>设为默认模板</span></label></div>
      ${actions(command("contract-preview","查看套打预览")+submit("保存合同模板","contract-library"))}</form>
      <dialog class="confirmation" data-contract-preview aria-label="合同套打预览"><h2>合同套打预览</h2><pre data-contract-preview-text style="white-space:pre-wrap"></pre>
      ${actions(command("contract-preview-close","返回编辑"))}</dialog>`;
    const variables=table([["业务参数"],["业务含义"],["填充值"],["操作"]],contractDictionary.map(([key,label,example])=>
      ["<code>{{"+h(key)+"}}</code>",h(label),h(example),command("contract-variable","插入参数",{id:key})]));
    return page(record.id?"编辑购销合同模板":"新建购销合同模板",panel("模板条款",editor)+panel("合同变量字典",variables),
      {back,stage:"合同管理",status:record.status??"草稿"});
  }
  return page("电子签章与合同模板",
    panel("企业电子签章",fields([["签章名称",seal.name],["信用代码",seal.sellerCreditCode],["校验编码",seal.sealCode],["状态",seal.status]])+
      actions(nav("templates",seal.status==="未申请"?"申请企业签章":"维护签章资料","seal")+
        (seal.status==="未申请"?"":command("contract-seal-toggle",seal.status==="已启用"?"停用签章":"启用签章"))))+
    panel("模板库",table([["模板名称"],["适用类型"],["状态"],["默认模板"],["操作"]],rows.map(row=>[
      h(row.name),h(contractKinds.find(item=>item[0]===row.kind)?.[1]),badge(row.status),h(row.isDefault?"当前默认":""),
      nav("templates","编辑",row.id)+(row.isDefault?"":command("contract-template-delete","删除",{id:row.id}))]))),
    {actions:nav("templates","新建模板","new",true),stage:"合同管理",subtitle:"模板和签章变更应用于新订单。已签合同保留签署时的条款与印模。"});
}

export function renderRfqPage(ctx, filters = {}) {
  if (!ctx.actor) return unavailable();
  const data = readRfq(ctx.state,ctx.actor);
  const inquiry = data.inquiries.find(row => row.id === ctx.id);
  if (ctx.view === "inquiries" || ctx.view === "orders" || (ctx.end === "buyer" && ctx.view === "approvals")) {
    return list(ctx,data,filters);
  }
  if (ctx.view === "templates") return templateForm(ctx);
  if (ctx.view === "new") {
    if (ctx.end === "buyer" && !isProcurement(ctx)) {
      return page("采购询价", panel("发布权限", empty("请使用采购员账号发起询价",
        "当前账号可以查看本企业已保存的询价单。", nav("inquiries", "查看本企业询价"))));
    }
    return isProcurement(ctx) && (!ctx.id || inquiry?.status === "草稿") ? inquiryForm(ctx,inquiry) : unavailable();
  }
  if (ctx.view === "request") return inquiry ? inquiryDetail(ctx,inquiry,data) : unavailable();
  if (ctx.view === "quote") return inquiry ? quoteForm(ctx,inquiry,data) : unavailable();
  if (ctx.view === "contract") {
    const order = data.orders.find(row => row.id === ctx.id);
    return order ? contractDetail(ctx,order) : unavailable();
  }
  return unavailable();
}
const readMaterial = row => {
  const value = name => row.querySelector(`[name="${name}"]`).value.trim();
  return { id:row.dataset.lineId || undefined, name:value("name"), spec:value("spec"),
    qty:Number(value("qty")), unit:value("unit"), remark:value("remark") };
};
function readInquiry(form) {
  const data = new FormData(form);
  return { id:form.dataset.recordId || undefined, title:data.get("title"), mode:data.get("mode"),
    supplierIds:data.getAll("supplierIds"),deadlineAt:closeOf(data.get("deadlineAt")),deliveryAt:closeOf(data.get("deliveryAt")),
    tax:data.get("tax"),address:data.get("address"),contact:data.get("contact"),phone:data.get("phone"),notes:data.get("notes"),
    lines:[...form.querySelectorAll("[data-line]")].map(readMaterial) };
}
function validateInquiry(form, value) {
  const deadline = form.elements.deadlineAt;
  const delivery = form.elements.deliveryAt;
  deadline.setCustomValidity(value.deadlineAt > Date.now() ? "" : "报价截止日期必须晚于当前时间。");
  delivery.setCustomValidity(value.deliveryAt > value.deadlineAt ? "" : "期望交货日期应晚于报价截止日期。");
  if (!form.reportValidity()) return false;
  if (value.mode === "directed" && !value.supplierIds.length) {
    form.querySelector("[data-suppliers] input")?.focus();
    throw new Error("请至少选择一家定向供应商。");
  }
  return true;
}
function readQuote(form) {
  const formData = new FormData(form);
  const rows = [...form.querySelectorAll("[data-quote-line]")];
  const lines = rows.map(row => {
    const get = name => row.querySelector(`[name="${name}"]`).value.trim();
    return { lineId:row.dataset.lineId, unitPrice:get("unitPrice") === "" ? null : Math.round(Number(get("unitPrice")) * 100),
      leadDays:get("leadDays") === "" ? undefined : Number(get("leadDays")),moq:Number(get("moq")),remark:get("remark") };
  });
  return {rfqId:form.dataset.recordId,quoteId:form.dataset.quoteId || undefined,validUntil:closeOf(formData.get("validUntil")),
    warrantyMonths:Number(formData.get("warrantyMonths")),notes:formData.get("notes"),lines};
}
function refreshQuote(form) {
  const action = readQuote(form);
  const rows = [...form.querySelectorAll("[data-quote-line]")];
  let total = 0;
  for (const [i, entry] of action.lines.entries()) {
    const value = quoteAmount(Number(rows[i].dataset.quantity),Number.isSafeInteger(entry.unitPrice) ? entry.unitPrice : 0);
    rows[i].querySelector("[data-line-total]").textContent = money(value);
    total += value;
  }
  form.querySelector("[data-total]").textContent = money(total);
}
function updateLines(list) {
  const rows = [...list.querySelectorAll("[data-line]")];
  list.parentElement.querySelector('[data-act="add-line"]').disabled = rows.length >= 30;
  for (const [i, row] of rows.entries()) {
    row.querySelector("[data-line-index]").textContent = i + 1;
    row.querySelector('[data-act="copy-line"]').disabled = rows.length >= 30;
    row.querySelector('[data-act="remove-line"]').disabled = rows.length <= 1;
  }
}
function requestInput(host,title,label,choices) {
  const dialog = document.createElement("dialog");
  dialog.className = "rfq-dialog";
  dialog.setAttribute("aria-label",title);
  dialog.innerHTML = `<form method="dialog">
    <h2>${h(title)}</h2>${choices ? select(label,"answer",choices,choices[0][0],"required") :
    textarea(label,"answer","",'required maxlength="400"')}
    <div class="rfq-actions">
      <button type="submit" class="btn" value="cancel" formnovalidate>取消</button>
      <button type="submit" class="btn btn-primary" value="ok">确认</button>
    </div></form>`;
  host.append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener("close",() => {
      const answer = dialog.returnValue === "ok" ? dialog.querySelector('[name="answer"]').value.trim() : "";
      dialog.remove();
      resolve(answer);
    },{once:true});
    dialog.showModal();
    dialog.querySelector('[name="answer"]').focus();
  });
}

export function mountRfq(host,ctx) {
  let filters = {status:ctx.search?.get("status")??""};
  let busy = false;
  let picks = new Map();
  const signal = ctx.signal;
  const listenerOptions = signal ? { signal } : undefined;
  const state = () => typeof ctx.state === "function" ? ctx.state() : ctx.state;
  const visible = () => readRfq(state(),ctx.actor);
  const inquiry = () => visible().inquiries.find(row => row.id === ctx.id);
  function error(message) {
    const notice = host.querySelector("[data-error]");
    if (!notice) return;
    notice.textContent = message || "";
    notice.hidden = !message;
    if (message) notice.scrollIntoView({block:"nearest"});
  }
  function syncAward(form) {
    const mode = fieldOf(form,"mode");
    const whole = form.querySelector("[data-whole-select]");
    whole.closest(".field").hidden = mode !== "whole";
    whole.disabled = mode !== "whole";
    whole.required = mode === "whole";
    const row = inquiry();
    if (!row) return;
    if (mode === "whole") {
      picks.clear();
      if (whole.value) for (const line of row.lines) picks.set(line.id,whole.value);
    }
    const choices = [...picks.entries()].map(([lineId,quoteId]) => ({lineId,quoteId}));
    const matrix = compareRfq(row,visible().quotes.filter(quote => quote.rfqId === row.id),choices);
    form.querySelector("[data-sum]").innerHTML = compareSummary(matrix);
    form.querySelector("[data-award-submit]").disabled = !matrix.complete || (mode === "whole" && !whole.value);
    for (const radio of host.querySelectorAll("[data-pick]")) {
      radio.checked = picks.get(radio.dataset.lineId) === radio.value;
      if (radio.dataset.unavailable === undefined) radio.dataset.unavailable = radio.disabled ? "true" : "false";
      radio.disabled = mode === "whole" || radio.dataset.unavailable === "true";
    }
    for (const offer of host.querySelectorAll("[data-offer]")) {
      offer.classList.toggle("picked",picks.get(offer.dataset.offerLine) === offer.dataset.offer);
    }
  }
  function render() {
    host.innerHTML = renderRfqPage({ ...ctx, state:state() },filters);
    const newForm = host.querySelector('[data-form="inquiry"]');
    if (newForm) updateLines(newForm.querySelector("[data-lines]"));
    const awardForm = host.querySelector('[data-form="award"]');
    const initial = ctx.view === "request" ? inquiry()?.award?.choices : null;
    picks = new Map((initial ?? []).map(row => [row.lineId,row.quoteId]));
    if (awardForm) syncAward(awardForm);
  }
  async function mutation(operation) {
    if (busy) return;
    busy = true;
    error("");
    try { await operation(); }
    catch (cause) { error(cause?.message || "无法完成操作，请重试。"); }
    finally { busy = false; }
  }
  function onClick(event) {
    const button = event.target.closest("button[data-go],button[data-act]");
    if (!button || !host.contains(button)) return;
    if (button.dataset.go) {
      ctx.go(button.dataset.go,button.dataset.id || undefined);
      return;
    }
    const {act,id} = button.dataset;
    if (act === "list-tab" || act === "filter-clear") {
      filters = act === "list-tab" ? {tab:id} : {tab:filters.tab};
      render();
      return;
    }
    if (["add-line","remove-line","copy-line","import-product"].includes(act)) {
      const list = button.form.querySelector("[data-lines]");
      const count = list.querySelectorAll("[data-line]").length;
      if (act === "remove-line") {
        if (count <= 1) return;
        button.closest("[data-line]").remove();
      } else {
        if (count >= 30) return;
        let row = act === "copy-line" ? readMaterial(button.closest("[data-line]")) : {};
        if (act==="import-product") {
          const product=(state().catalogProducts??[]).find(item=>item.code===fieldOf(button.form,"savedProduct"));
          if (!product) return error("请先选择收藏物料。");
          row={name:product.name,spec:product.spec,unit:product.unit,qty:product.moq,remark:"物料编码 "+product.code};
          if(count===1 && !readMaterial(list.firstElementChild).name) list.firstElementChild.remove();
        }
        row.id = "";
        list.insertAdjacentHTML("beforeend",lineRow(row,list.children.length + 1,operationsUnits(state())));
        list.lastElementChild.querySelector("input").focus();
      }
      updateLines(list);
      return;
    }
    if (act === "print-contract") {
      globalThis.print();
      return;
    }
    if (act==="contract-preview" || act==="contract-preview-close") {
      const preview=host.querySelector("[data-contract-preview]");
      if(act==="contract-preview-close"){preview.close();return;}
      const editor=host.querySelector('[data-form="contract-library"]');
      preview.querySelector("[data-contract-preview-text]").textContent=contractText(fieldOf(editor,"terms"));
      preview.showModal();
      return;
    }
    if(act==="contract-variable"){
      const editor=host.querySelector('[data-form="contract-library"] textarea[name="terms"]');
      editor.setRangeText("{{"+id+"}}",editor.selectionStart,editor.selectionEnd,"end");
      editor.focus();return;
    }
    if(act==="contract-template-delete"||act==="contract-seal-toggle"){
      mutation(async()=>{
        const deleting=act==="contract-template-delete";
        if(!await ctx.dialog(deleting?"删除合同模板":"变更签章状态","请确认生效范围。"))return;
        await ctx.run(deleting?{type:"contract.library.delete",id}:{type:"contract.seal.toggle"});ctx.refresh();
      });
      return;
    }
    if (act === "export-orders") {
      const table=host.querySelector(".rfq-table");
      const headers=Array.from(table.tHead.rows[0].cells,cell=>cell.textContent.trim());
      const columns=headers.at(-1)==="操作" ? headers.length-1 : headers.length;
      const rows=[headers,...Array.from(table.tBodies[0].rows,row=>Array.from(row.cells,cell=>cell.textContent.trim()))];
      const csv=rows.map(row=>row.slice(0,columns).map(value=>'"'+value.replace(/^([=+@-])/,"'$1").replaceAll('"','""')+'"').join(",")).join("\r\n");
      const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));
      const link=document.createElement("a");
      link.href=url;
      link.download="采购订单.csv";
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),2000);
      return;
    }
    mutation(async () => {
      if (act === "copy") {
        const result = await ctx.run({ type:"rfq.copy",rfqId:id });
        return ctx.go("new",result.id);
      }
      if (act === "assign") {
        const company = ctx.directory?.suppliers?.find(row => row.id === ctx.actor.companyId);
        if (!company?.sales?.length) throw new Error("本企业暂无可指派的业务员。");
        const salesId = await requestInput(host,"指派业务员","负责销售",company.sales.map(row => [row.id,row.name]));
        if (!salesId) return;
        await ctx.run({ type:"rfq.assign",rfqId:id,salesId });
      }
      if (act === "withdraw" || act === "close" || act === "award-reject" || act === "contract-revise") {
        const variants = {
          withdraw:["rfq.withdraw","撤回重询","撤回原因","rfqId"], close:["rfq.close","关闭询价","关闭原因","rfqId"],
          "award-reject":["award.reject","驳回定标","驳回原因","rfqId"],
          "contract-revise":["contract.revise","退回商家修订","修订意见","orderId"]
        };
        const [type,title,label,key] = variants[act];
        const reason = await requestInput(host,title,label);
        if (!reason) return;
        await ctx.run({ type,[key]:id,reason });
      }
      if (act === "quote-withdraw") {
        if (!(await ctx.dialog("撤回报价","撤回后，采购商将无法采纳此报价。可修订后重新提交。"))) return;
        await ctx.run({ type:"quote.withdraw",rfqId:ctx.id,quoteId:id });
        return ctx.go("quote",ctx.id);
      }
      if (act === "award-approve") {
        if (!(await ctx.dialog("确认通过","通过后定标单会自动进入下一审批环节或待转单。"))) return;
        await ctx.run({ type:"award.approve",rfqId:id });
      }
      await ctx.refresh();
    });
  }
  function onChange(event) {
    if (event.target.name==="savedAddress") {
      const address=buyerAddresses(state(),ctx.actor.companyId).find(row=>row.id===event.target.value);
      if (address) {
        event.target.form.elements.address.value=[...new Set([address.province,address.city,address.district,address.address].filter(Boolean))].join(" ");
        event.target.form.elements.contact.value=address.contact;
        event.target.form.elements.phone.value=address.phone;
      }
    }
    const field = event.target;
    const form = field.closest("form[data-form]");
    if (event.type === "input" && (field.name === "deadlineAt" || field.name === "deliveryAt")) field.setCustomValidity("");
    if (field.matches("[data-pick]") && event.type === "change" && field.checked) {
      picks.set(field.dataset.lineId,field.value);
      const award = host.querySelector('[data-form="award"]');
      if (award) syncAward(award);
    }
    if (!form) return;
    if (form.dataset.form === "quote") refreshQuote(form);
    if (form.dataset.form === "award" && (field.hasAttribute("data-award-mode") || field.hasAttribute("data-whole-select"))) syncAward(form);
    if (field.name === "mode" && form.dataset.form === "inquiry") form.querySelector("[data-suppliers]").hidden = field.value !== "directed";
    if (field.name === "supplier-search") {
      const needle = field.value.trim().toLocaleLowerCase();
      for (const row of form.querySelectorAll(".rfq-supplier-list label")) row.hidden = !row.textContent.toLocaleLowerCase().includes(needle);
    }
  }
  function onSubmit(event) {
    const form = event.target;
    if (!form.matches("form[data-form]")) return;
    event.preventDefault();
    const formType = form.dataset.form;
    const intent = event.submitter?.value;
    if (formType === "list-filter") {
      const data = Object.fromEntries(new FormData(form));
      filters = {...filters,...data};
      render();
      return;
    }
    mutation(async () => {
      if (formType === "inquiry") {
        const values = readInquiry(form);
        if (intent === "publish" && !validateInquiry(form,values)) return;
        if (values.mode === "public") values.supplierIds = [];
        const row = await ctx.run({type:"rfq.save",...values});
        form.dataset.recordId = row.id;
        if (intent === "publish") await ctx.run({type:"rfq.publish",rfqId:row.id});
        return ctx.go("request",row.id);
      }
      if (formType === "quote") {
        const values = readQuote(form);
        const quote = await ctx.run({type:"quote.save",...values});
        form.dataset.quoteId = quote.id;
        if (intent === "submit") await ctx.run({type:"quote.submit",rfqId:values.rfqId,quoteId:quote.id});
        return ctx.go("request",values.rfqId);
      }
      if (formType === "award") {
        const values = new FormData(form);
        await ctx.run({type:"award.submit",rfqId:form.dataset.recordId,mode:values.get("mode"),reason:values.get("reason"),
          choices:[...picks.entries()].map(([lineId,quoteId]) => ({lineId,quoteId}))});
      }
      if (formType === "convert") {
        const values = new FormData(form);
        const rows = await ctx.run({type:"award.convert",rfqId:form.dataset.recordId,address:values.get("address"),
          invoiceTitle:values.get("invoiceTitle"),invoiceTitleId:values.get("invoiceTitleId"),
          payment:values.get("payment"),useContract:values.has("useContract")});
        return rows.length === 1 ? ctx.go("contract",rows[0].id) : ctx.go("orders");
      }
      if (formType === "seal") {
        const values = new FormData(form);
        await ctx.run({type:"contract.seal.save",name:values.get("name"),sellerCreditCode:values.get("sellerCreditCode"),
          sellerBank:values.get("sellerBank"),sealCode:values.get("sealCode")});
        return ctx.go("templates");
      }
      if(formType==="contract-library"){
        const values=new FormData(form);
        await ctx.run({type:"contract.library.save",id:form.dataset.recordId||undefined,name:values.get("name"),kind:values.get("kind"),
          terms:values.get("terms"),enabled:values.has("enabled"),isDefault:values.has("isDefault")});
        return ctx.go("templates");
      }
      if (formType === "sign") {
        await ctx.run({type:"contract.sign",orderId:form.dataset.recordId,confirmed:new FormData(form).has("confirmed")});
      }
      if (formType === "refresh-contract") {
        await ctx.run({type:"contract.refresh",orderId:form.dataset.recordId,terms:fieldOf(form,"terms")});
      }
      await ctx.refresh();
    });
  }
  render();
  host.addEventListener("click",onClick,listenerOptions);
  host.addEventListener("change",onChange,listenerOptions);
  host.addEventListener("input",onChange,listenerOptions);
  host.addEventListener("submit",onSubmit,listenerOptions);
  return () => {
    host.removeEventListener("click",onClick);
    host.removeEventListener("change",onChange);
    host.removeEventListener("input",onChange);
    host.removeEventListener("submit",onSubmit);
  };
}
