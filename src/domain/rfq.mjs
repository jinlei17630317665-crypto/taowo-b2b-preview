import {buyerContractRoles,canMaintainContractTemplate,supplierContractRoles} from "./roles.mjs";
import {contractSnapshot,contractText,executeContractLibrary} from "./trade-contracts.mjs";
import {operationsDirectory,operationsUnits} from "./operations-state.mjs";
import {logOrder,supplierOrderVisible} from "./trade-common.mjs";
import {scopedInvoiceTitle} from "./trade-profiles.mjs";

const DAY = 86_400_000;
const OPEN = ["待报价", "报价中"];
const FINAL = ["已撤回", "已关闭", "已转订单"];
const APPROVERS = { 待一级审核: "approver1", 待二级审核: "approver2" };

function guard(condition, message) {
  if (!condition) throw new Error(message);
}

function asText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function timestamp(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const date = Date.parse(asText(value));
  return Number.isFinite(date) ? date : null;
}

function nextId(prefix, records, now) {
  const prefixWithDate = prefix + "-" + new Date(now).toISOString().slice(0, 10).replaceAll("-", "") + "-";
  const next = records.reduce((max, item) => {
    const id = item.id ?? "";
    return id.startsWith(prefixWithDate) ? Math.max(max, Number(id.slice(prefixWithDate.length)) || 0) : max;
  }, 0) + 1;
  return prefixWithDate + String(next).padStart(4, "0");
}

function centsTotal(values) {
  const total = values.reduce((sum, value) => sum + value, 0);
  guard(Number.isSafeInteger(total), "报价合计超出可核算金额范围。");
  return total;
}

export function quoteAmount(quantity, unitPrice) {
  const [decimal, exponent = "0"] = String(quantity).split("e");
  const [whole, fraction = ""] = decimal.split(".");
  const scale = fraction.length - Number(exponent);
  const numerator = BigInt(whole + fraction) * BigInt(unitPrice);
  const factor = 10n ** BigInt(Math.abs(scale));
  const exact = scale > 0 ? (numerator + factor / 2n) / factor : numerator * factor;
  const total = Number(exact);
  guard(Number.isSafeInteger(total), "物料小计超出可核算金额范围。");
  return total;
}

function isBuyer(actor, inquiry, roles) {
  return actor?.end === "buyer" && actor.companyId === inquiry.companyId && roles.includes(actor.role);
}

function allowBuyer(actor, inquiry, roles) {
  guard(isBuyer(actor, inquiry, roles), "当前账号没有本企业该项采购操作权限。");
}

function sellerSees(actor, inquiry) {
  return actor?.end === "supplier" && actor.companyId !== inquiry.companyId &&
    inquiry.status !== "草稿" &&
    (inquiry.mode === "public" || inquiry.supplierIds.includes(actor.companyId));
}

function inquiryById(state, id) {
  const inquiry = state.inquiries.find(row => row.id === id);
  guard(inquiry, "询价单不存在或当前账号无查阅权限。");
  return inquiry;
}

function assignable(inquiry, actor, now) {
  guard(sellerSees(actor, inquiry), "当前供应商无该询价单操作权限。");
  guard(OPEN.includes(inquiry.status), "询价单已定标、撤回或关闭，无法追加报价。");
  guard(inquiry.deadlineAt > now, "报价截止时间已到，无法新增或变更报价。");
}

function canQuote(inquiry, actor, now) {
  assignable(inquiry, actor, now);
  const assignment = inquiry.assignments.find(row => row.companyId === actor.companyId);
  guard(actor.role === "sales" && assignment?.salesId === actor.id, "仅本企业受指派的跟单业务员有报价权限。");
  return assignment;
}

function ownOrder(state, id, actor, end, roles) {
  const order = state.orders.find(row => row.id === id);
  const company = end === "buyer" ? order?.buyerId : order?.supplierId;
  guard(order && actor?.end === end && actor.companyId === company && roles.includes(actor.role) &&
    (end!=="supplier"||supplierOrderVisible(order)), "当前账号没有该订单合同操作权限。");
  return order;
}

function inputQuantity(value) {
  return value === "" || value == null ? null : Number(value);
}

function saveDraft(state, actor, payload, now) {
  guard(actor?.end === "buyer" && actor.role === "procurement", "当前账号没有采购询价发布权限。");
  const current = payload.id ? inquiryById(state, payload.id) : null;
  if (current) {
    allowBuyer(actor, current, ["procurement"]);
    guard(current.status === "草稿", "仅草稿可以编辑。");
  }
  const id = current?.id ?? nextId("XJ", state.inquiries, now);
  const entries = payload.lines ?? [];
  guard(Array.isArray(entries) && entries.length <= 30, "询价明细最多 30 行。");
  const next = {
    ...current, id, title: asText(payload.title), status: "草稿", mode: payload.mode ?? "public",
    companyId: actor.companyId, companyName: actor.companyName, companyCreditCode: actor.creditCode ?? "", ownerId: current?.ownerId ?? actor.id,
    supplierIds: [...new Set(Array.isArray(payload.supplierIds) ? payload.supplierIds.filter(id => typeof id === "string") : [])],
    deadlineAt: timestamp(payload.deadlineAt), deliveryAt: timestamp(payload.deliveryAt), tax: asText(payload.tax), address: asText(payload.address),
    contact: asText(payload.contact), phone: asText(payload.phone), notes: asText(payload.notes),
    lines: entries.map((line, index) => ({
      id: id + "-" + String(index + 1).padStart(2, "0"), name: asText(line.name), spec: asText(line.spec),
      qty: inputQuantity(line.qty), unit: asText(line.unit), remark: asText(line.remark),
    })),
    createdAt: current?.createdAt ?? now, publishedAt: null, updatedAt: now,
    assignments: [], award: null, orderIds: [],
  };
  if (current) Object.assign(current, next);
  else state.inquiries.push(next);
  return current ?? next;
}

function publish(state, actor, inquiry, now) {
  allowBuyer(actor, inquiry, ["procurement"]);
  guard(inquiry.status === "草稿", "仅草稿可以发布。");
  guard(inquiry.title, "请填写询价标题。");
  guard(inquiry.deadlineAt > now, "报价截止时间须晚于当前时间。");
  guard(inquiry.deliveryAt > inquiry.deadlineAt, "期望交货时间须晚于报价截止时间。");
  guard(["public", "directed"].includes(inquiry.mode), "请选择公开或定向寻源。");
  if (inquiry.mode === "directed") {
    guard(inquiry.supplierIds.length, "请选中至少一家定向供应商。");
    const statuses=operationsDirectory(state).statusByCompany;
    const ids = new Set((state.accounts ?? []).filter(account => account.end === "supplier" && account.active !== false && (statuses[account.companyId]??"active")==="active").map(account => account.companyId));
    guard(inquiry.supplierIds.every(id => id !== inquiry.companyId && ids.has(id)), "定向邀约名单包含无效供应商。");
  }
  guard(inquiry.address, "请选择收货地址。");
  guard(inquiry.tax, "请选择报价要求。");
  guard(inquiry.contact && inquiry.phone, "请填写采购联系人与联系电话。");
  guard(inquiry.lines.length > 0, "请录入至少一行物料。");
  for (const [index, line] of inquiry.lines.entries()) {
    guard(line.name && line.spec && line.unit, "第 " + (index + 1) + " 行须填写物料、规格与单位。");
    guard(Number.isFinite(line.qty) && line.qty > 0, "第 " + (index + 1) + " 行采购数量须大于 0。");
    if (state.operations) guard(operationsUnits(state).includes(line.unit), "第 " + (index + 1) + " 行计量单位已停用，请重新选择。");
  }
  inquiry.status = "待报价";
  inquiry.publishedAt = now;
  inquiry.updatedAt = now;
  return inquiry;
}

function closeInquiry(state, actor, inquiry, payload, now, byPlatform) {
  if (byPlatform) guard(actor?.end === "platform" && ["operator","superadmin"].includes(actor.role), "当前账号没有关闭违规询价权限。");
  else allowBuyer(actor, inquiry, ["procurement"]);
  guard(inquiry.publishedAt != null && !FINAL.includes(inquiry.status), "该询价单已经结束，无法再次撤回或关闭。");
  const reason = asText(payload.reason);
  guard(reason, "请填写原因。");
  inquiry.status = byPlatform ? "已关闭" : "已撤回";
  inquiry.closeReason = reason;
  inquiry.updatedAt = now;
  for (const quote of state.quotes) {
    if (quote.rfqId === inquiry.id && ["草稿", "已提交"].includes(quote.status)) quote.status = "已撤回";
  }
  return inquiry;
}

function copyInquiry(state, actor, inquiry, now) {
  allowBuyer(actor, inquiry, ["procurement"]);
  guard(inquiry.status === "已撤回", "仅已撤回询价允许复制重发。");
  return saveDraft(state, actor, {
    ...inquiry, id: null, title: inquiry.title, deadlineAt: null, deliveryAt: null,
  }, now);
}

function assignInquiry(state, actor, inquiry, payload, now) {
  assignable(inquiry, actor, now);
  guard(actor.role === "manager", "仅销售主管有分派权限。");
  const employee = (state.accounts ?? []).find(item => item.id === payload.salesId &&
    item.end === "supplier" && item.companyId === actor.companyId && item.role === "sales" && item.active !== false);
  guard(employee, "请选择本企业的跟单业务员。");
  const assignment = inquiry.assignments.find(row => row.companyId === actor.companyId);
  const fields = { companyId: actor.companyId, salesId: employee.id, salesName: employee.name, assignedAt: now };
  if (assignment) Object.assign(assignment, fields);
  else inquiry.assignments.push(fields);
  const draft = state.quotes.find(q => q.rfqId === inquiry.id && q.companyId === actor.companyId && q.status === "草稿");
  if (draft) draft.salesId = employee.id;
  return inquiry;
}

function saveQuote(state, actor, inquiry, payload, now) {
  canQuote(inquiry, actor, now);
  const all = state.quotes.filter(row => row.rfqId === inquiry.id && row.companyId === actor.companyId);
  const explicit = asText(payload.quoteId);
  const target = explicit ? all.find(row => row.id === explicit) : all.find(row => row.status === "草稿");
  guard(!explicit || target, "报价单不存在或无权限编辑。");
  guard(!target || ["草稿", "已提交", "已撤回"].includes(target.status), "该报价单状态禁止修订。");
  const current = target?.status === "草稿" ? target : all.find(row => row.status === "草稿");
  const id = current?.id ?? nextId("BJ", state.quotes, now);
  const rows = payload.lines ?? [];
  guard(Array.isArray(rows) && rows.length <= inquiry.lines.length && new Set(rows.map(line => line.lineId)).size === rows.length &&
    rows.every(row => inquiry.lines.some(line => line.id === row.lineId)), "报价物料行与询价单不一致。");
  const fields = {
    ...current, id, rfqId: inquiry.id, companyId: actor.companyId, companyName: actor.companyName,
    salesId: actor.id, score: actor.score ?? target?.score ?? 4.8, status: "草稿",
    validUntil: payload.validUntil == null ? now + DAY * 7 : timestamp(payload.validUntil),
    warrantyMonths: inputQuantity(payload.warrantyMonths), notes: asText(payload.notes),
    lines: rows.map(line => ({
      lineId: line.lineId, unitPrice: inputQuantity(line.unitPrice), leadDays: inputQuantity(line.leadDays),
      moq: line.moq == null || line.moq === "" ? 1 : inputQuantity(line.moq), remark: asText(line.remark),
    })),
    totalCents: 0, createdAt: current?.createdAt ?? now, updatedAt: now, submittedAt: null,
  };
  if (current) Object.assign(current, fields);
  else state.quotes.push(fields);
  return current ?? fields;
}

function editableQuote(state, actor, inquiry, payload, now) {
  canQuote(inquiry, actor, now);
  const quote = state.quotes.find(row => row.id === payload.quoteId && row.rfqId === inquiry.id && row.companyId === actor.companyId);
  guard(quote?.salesId === actor.id, "报价单不存在或当前账号无操作权限。");
  return quote;
}

function submitQuote(state, actor, inquiry, payload, now) {
  const quote = editableQuote(state, actor, inquiry, payload, now);
  guard(quote.status === "草稿", "仅报价草稿可以提交。");
  guard(quote.lines.length === inquiry.lines.length, "请填写全部物料报价。");
  guard(quote.validUntil > now, "报价有效期须晚于当前时间。");
  guard(quote.warrantyMonths == null || Number.isInteger(quote.warrantyMonths) && quote.warrantyMonths >= 0, "质保月数须为非负整数。");
  const amounts = quote.lines.map(row => {
    const material = inquiry.lines.find(line => line.id === row.lineId);
    guard(Number.isSafeInteger(row.unitPrice) && row.unitPrice > 0, material.name + "含税单价须为正整数分。");
    guard(Number.isInteger(row.leadDays) && row.leadDays > 0, material.name + "承诺交期须为正整数天。");
    guard(Number.isFinite(row.moq) && row.moq > 0, material.name + "起订量须大于 0。");
    return quoteAmount(material.qty, row.unitPrice);
  });
  quote.totalCents = centsTotal(amounts);
  for (const older of state.quotes) {
    if (older !== quote && older.rfqId === inquiry.id && older.companyId === actor.companyId && older.status === "已提交") {
      older.status = "已撤回";
      older.withdrawReason = "已更新报价版本";
    }
  }
  quote.status = "已提交";
  quote.submittedAt = now;
  quote.updatedAt = now;
  inquiry.status = "报价中";
  inquiry.updatedAt = now;
  state.notices?.push({
    id: quote.id + "-notice", companyId: inquiry.companyId, title: "收到供应商报价",
    message: quote.companyName + "已提交询价单 " + inquiry.id + " 的报价", createdAt: now,
  });
  return quote;
}

function withdrawQuote(state, actor, inquiry, payload, now) {
  const quote = editableQuote(state, actor, inquiry, payload, now);
  guard(["草稿", "已提交"].includes(quote.status), "该报价不能再次撤回。");
  quote.status = "已撤回";
  quote.updatedAt = now;
  return quote;
}

function offersFor(line, quotes, now) {
  const offers = [];
  for (const quote of quotes) {
    if (!["已提交", "已过期", "已中标转订单", "未中标"].includes(quote.status)) continue;
    const entry = quote.lines.find(row => row.lineId === line.id);
    if (!entry) continue;
    const expired = quote.status === "已过期" || (quote.status === "已提交" && quote.validUntil <= now);
    const eligible = quote.status === "已提交" && !expired && entry.moq <= line.qty;
    offers.push({
      ...entry, quoteId: quote.id, companyId: quote.companyId, companyName: quote.companyName,
      validUntil: quote.validUntil, score: quote.score ?? null, status: quote.status, expired, eligible,
      warrantyMonths: quote.warrantyMonths, notes: quote.notes, amountCents: quoteAmount(line.qty, entry.unitPrice),
    });
  }
  const valid = offers.filter(entry => entry.eligible);
  const validPriceSum = valid.reduce((sum, entry) => sum + BigInt(entry.unitPrice), 0n);
  const offerCount = BigInt(valid.length);
  const lowest = valid.length ? Math.min(...valid.map(entry => entry.unitPrice)) : null;
  const fastest = valid.length ? Math.min(...valid.map(entry => entry.leadDays)) : null;
  return offers.map(entry => ({
    ...entry,
    lowest: entry.eligible && entry.unitPrice === lowest,
    fastest: entry.eligible && entry.leadDays === fastest,
    risk: entry.eligible && offerCount > 1n && BigInt(entry.unitPrice) * offerCount * 10n <= validPriceSum * 7n,
  }));
}

export function compareRfq(inquiry, quotes, choices = [], now = Date.now()) {
  const related = quotes.filter(row => row.rfqId === inquiry.id);
  const selected = new Map(choices.map(choice => [choice.lineId, choice.quoteId]));
  const lines = inquiry.lines.map(line => {
    const offers = offersFor(line, related, now);
    const picked = offers.find(row => row.quoteId === selected.get(line.id) && row.eligible) ?? null;
    return { ...line, offers, picked };
  });
  const picks = lines.flatMap(line => line.picked ? [line.picked] : []);
  return {
    lines,
    selectedCount: picks.length,
    supplierCount: new Set(picks.map(q => q.companyId)).size,
    totalCents: centsTotal(picks.map(q => q.amountCents)),
    leadDays: picks.length ? Math.max(...picks.map(q => q.leadDays)) : 0,
    complete: lines.length > 0 && picks.length === lines.length && choices.length === lines.length && selected.size === lines.length,
  };
}

function verifyChoices(state, inquiry, choices, now) {
  guard(Array.isArray(choices) && choices.length === inquiry.lines.length, "请选齐全部必采物料的报价。");
  const summary = compareRfq(inquiry, state.quotes, choices, now);
  guard(summary.complete, "存在已过期、不满足起订量或无效报价，请重新选商。");
  return summary;
}

function submitAward(state, actor, inquiry, payload, now) {
  allowBuyer(actor, inquiry, ["procurement"]);
  guard(OPEN.includes(inquiry.status), "当前询价单不能提交定标。");
  const reason = asText(payload.reason);
  guard(reason, "请填写定标理由。");
  const mode = payload.mode ?? "whole";
  guard(mode === "whole" || mode === "split", "请选择整单或逐行定标方式。");
  const chosen = verifyChoices(state, inquiry, payload.choices, now);
  guard(mode !== "whole" || chosen.supplierCount === 1, "整单定标须选择同一家供应商。");
  const configured = state.rules?.quoteApproval;
  const approvalLevels = [0, 1, 2].includes(configured) ? configured : 2;
  const status = approvalLevels ? "待一级审核" : "已审定待转单";
  const historical = inquiry.award?.steps ?? [];
  inquiry.award = {
    id: "DB-" + inquiry.id.slice(3), status, mode, reason, choices: payload.choices.map(choice => ({ ...choice })),
    totalCents: chosen.totalCents, leadDays: chosen.leadDays, approvalLevels,
    steps: [...historical, { role: actor.role, action: "提交定标", reason, at: now, name: actor.name }],
  };
  inquiry.status = "已选商定标";
  inquiry.updatedAt = now;
  return inquiry;
}

function decideAward(state, actor, inquiry, payload, now, reject) {
  const award = inquiry.award;
  const role = APPROVERS[award?.status];
  guard(inquiry.status === "已选商定标" && role, "该询价单没有待处理的定标审核。");
  allowBuyer(actor, inquiry, [role]);
  const reason = asText(payload.reason);
  if (reject) guard(reason, "请填写审核驳回原因。");
  else verifyChoices(state, inquiry, award.choices, now);
  award.steps.push({ role, action: reject ? "驳回" : "审核通过", reason, at: now, name: actor.name });
  if (reject) {
    award.status = "已驳回";
    award.rejectReason = reason;
    inquiry.status = "报价中";
  } else award.status = role === "approver1" && award.approvalLevels === 2 ? "待二级审核" : "已审定待转单";
  inquiry.updatedAt = now;
  return inquiry;
}

function createContract(state, order, records, now) {
  return {
    id: nextId("HT", records, now),
    status: "待买方确认",
    ...contractSnapshot(state,order),
    sellerSignedAt: now, buyerSignedAt: null, revisionReason: "", trail: [],
  };
}

function convertAward(state, actor, inquiry, payload, now) {
  allowBuyer(actor, inquiry, ["procurement"]);
  if (inquiry.status === "已转订单") return state.orders.filter(order => inquiry.orderIds.includes(order.id));
  guard(inquiry.status === "已选商定标" && inquiry.award?.status === "已审定待转单", "定标审核通过后才可转为采购订单。");
  const summary = verifyChoices(state, inquiry, inquiry.award.choices, now);
  const payment = payload.payment ?? "online";
  guard(["online", "transfer", "credit"].includes(payment), "请选择订单结算方式。");
  const address = asText(payload.address ?? inquiry.address);
  guard(address, "请填写订单收货地址。");
  const invoiceProfile=scopedInvoiceTitle(state,actor.companyId,payload.invoiceTitleId);
  const contractRequested = payload.useContract !== false;
  const grouped = new Map();
  for (const line of summary.lines) {
    const quote = line.picked;
    const group = grouped.get(quote.companyId) ?? { supplierId: quote.companyId, supplierName: quote.companyName, leadDays: 0, lines: [] };
    group.leadDays = Math.max(group.leadDays, quote.leadDays);
    group.lines.push({
      id: line.id, name: line.name, spec: line.spec, unit: line.unit, qty: line.qty, unitPrice: quote.unitPrice,
      amountCents: quote.amountCents, leadDays: quote.leadDays, quoteId: quote.quoteId,
    });
    grouped.set(quote.companyId, group);
  }
  const staged = [];
  for (const group of grouped.values()) {
    const order = {
      ...group,
      id: nextId("CG", [...state.orders, ...staged], now), rfqId: inquiry.id, source: "询价转单",
      buyerId: inquiry.companyId, buyerName: inquiry.companyName, buyerCreditCode: inquiry.companyCreditCode ?? "",
      status: contractRequested ? "待确认电子合同" : "待支付",
      address, contact:inquiry.contact, phone:inquiry.phone, invoiceTitle: invoiceProfile?.title ?? asText(payload.invoiceTitle), invoiceProfile, payment, createdAt: now, updatedAt: now,
      totalCents: centsTotal(group.lines.map(line => line.amountCents)), contract: null,
    };
    if (contractRequested) {
      const existing = [...state.orders, ...staged].flatMap(previous => previous.contract ? [previous.contract] : []);
      order.contract = createContract(state, order, existing, now);
    }
    logOrder(order,"询价定标转采购订单",actor,now,inquiry.id);
    staged.push(order);
  }
  state.orders.push(...staged);
  inquiry.orderIds = staged.map(order => order.id);
  inquiry.status = "已转订单";
  inquiry.updatedAt = now;
  inquiry.award.status = "已转订单";
  inquiry.award.steps.push({ role: actor.role, action: "锁价转单", reason: "", at: now, name: actor.name });
  const winning = new Set(summary.lines.map(line => line.picked.quoteId));
  for (const quote of state.quotes) {
    if (quote.rfqId === inquiry.id && quote.status === "已提交") {
      quote.status = winning.has(quote.id) ? "已中标转订单" : quote.validUntil <= now ? "已过期" : "未中标";
    }
  }
  return staged;
}

function actOnContract(state, actor, payload, now) {
  const related = payload.type === "contract.refresh"
    ? ownOrder(state, payload.orderId, actor, "supplier", supplierContractRoles)
    : ownOrder(state, payload.orderId, actor, "buyer", buyerContractRoles);
  const contract = related.contract;
  guard(contract && related.status === "待确认电子合同", "当前订单没有待签或待修订合同。");
  if (payload.type === "contract.refresh") {
    guard(contract.status === "待卖方修订", "仅待卖方修订的合同可重发。");
    const terms = asText(payload.terms ?? payload.template?.terms);
    guard(terms, "请填写修订后的合同条款。");
    contract.terms = contractText(terms,related);
    contract.sellerSignedAt = now;
    contract.status = "待买方确认";
    contract.trail.push({ action: "卖方修订重发", at: now, name: actor.name, reason: terms });
  } else {
    guard(contract.status === "待买方确认", "合同处于修订中，请等待供应商重发。");
    if (payload.type === "contract.revise") {
      const reason = asText(payload.reason);
      guard(reason, "请填写修订意见。");
      contract.status = "待卖方修订";
      contract.revisionReason = reason;
      contract.trail.push({ action: "买方退回修订", at: now, name: actor.name, reason });
    } else {
      guard(payload.confirmed === true, "请先勾选已核对合同标的、金额与交期。");
      contract.buyerSignedAt = now;
      contract.buyerSigner = actor.name;
      contract.status = "双方已签署生效";
      contract.trail.push({ action: "买方签署确认", at: now, name: actor.name, reason: "" });
      related.status = "待支付";
      related.paymentDueAt = now + (state.rules?.unpaidHours ?? 24)*3_600_000;
    }
  }
  related.updatedAt = now;
  return related;
}

function saveContractTemplate(state, actor, payload) {
  guard(canMaintainContractTemplate(actor), "当前账号没有供应商合同模板维护权限。");
  const template = {
    name: asText(payload.name), terms: asText(payload.terms), stampName: asText(payload.stampName),
    sellerCreditCode: asText(payload.sellerCreditCode), sellerBank: asText(payload.sellerBank),
    stampEnabled: payload.stampEnabled !== false,
  };
  guard(template.name && template.terms && template.stampName, "请填写合同模板名称、条款及印章名称。");
  state.contractTemplates ??= {};
  state.contractTemplates[actor.companyId] = template;
  return template;
}

export function executeRfq(state, actor, payload, now = Date.now()) {
  switch (payload.type) {
    case "rfq.save": return saveDraft(state, actor, payload, now);
    case "contract.sign":
    case "contract.revise":
    case "contract.refresh": return actOnContract(state, actor, payload, now);
    case "contract.template.save": return saveContractTemplate(state, actor, payload);
    case "contract.library.save":
    case "contract.library.delete":
    case "contract.seal.save":
    case "contract.seal.toggle": return executeContractLibrary(state,actor,payload,now);
    default: break;
  }
  const inquiry = inquiryById(state, payload.rfqId);
  switch (payload.type) {
    case "rfq.publish": return publish(state, actor, inquiry, now);
    case "rfq.withdraw": return closeInquiry(state, actor, inquiry, payload, now, false);
    case "rfq.close": return closeInquiry(state, actor, inquiry, payload, now, true);
    case "rfq.copy": return copyInquiry(state, actor, inquiry, now);
    case "rfq.assign": return assignInquiry(state, actor, inquiry, payload, now);
    case "quote.save": return saveQuote(state, actor, inquiry, payload, now);
    case "quote.submit": return submitQuote(state, actor, inquiry, payload, now);
    case "quote.withdraw": return withdrawQuote(state, actor, inquiry, payload, now);
    case "award.submit": return submitAward(state, actor, inquiry, payload, now);
    case "award.approve": return decideAward(state, actor, inquiry, payload, now, false);
    case "award.reject": return decideAward(state, actor, inquiry, payload, now, true);
    case "award.convert": return convertAward(state, actor, inquiry, payload, now);
    default: throw new Error("无法识别当前业务操作。");
  }
}

function publicInquiry(row, quoteCount, now) {
  return {
    id: row.id, title: row.title, mode: row.mode, status: row.deadlineAt <= now && OPEN.includes(row.status) ? "已截止" : row.status,
    companyName: row.companyName ? row.companyName.slice(0, 2) + "••企业" : "采购企业",
    lineCount: row.lines.length, lines: row.lines.map(({ id, name, spec, qty, unit }) => ({ id, name, spec, qty, unit })),
    region: String(row.address ?? "").match(/^[\u4e00-\u9fff]{2,7}?(?:省|市|自治区)/)?.[0] ?? "以单据为准",
    quoteCount, deadlineAt: row.deadlineAt, publishedAt: row.publishedAt, deliveryAt: row.deliveryAt,
  };
}

function supplierProjection(row, actor, quoteCount, now) {
  const directed = row.mode === "directed";
  return {
    ...publicInquiry(row, quoteCount, now),
    companyName: directed ? row.companyName : publicInquiry(row, quoteCount, now).companyName,
    address: directed ? row.address : "",
    tax: row.tax, contact: directed ? row.contact : "", phone: directed ? row.phone : "", notes: directed ? row.notes : "",
    lines: row.lines.map(({ id, name, spec, qty, unit, remark }) => ({ id, name, spec, qty, unit, remark })),
    assignments: row.assignments.filter(assignment => assignment.companyId === actor.companyId),
    award: null, orderIds: [], supplierIds: [actor.companyId], createdAt: row.createdAt,
  };
}

export function readRfq(state, actor, now = Date.now()) {
  const end = actor?.end ?? "guest";
  const source = state.inquiries.filter(row => {
    if (end === "platform") return row.status !== "草稿";
    if (end === "buyer") return row.companyId === actor.companyId;
    if (end === "supplier") return sellerSees(actor, row);
    return row.mode === "public" && row.publishedAt != null && !["已撤回", "已关闭"].includes(row.status);
  });
  const ids = new Set(source.map(row => row.id));
  const scoped = state.quotes.filter(row => ids.has(row.rfqId) && (
    end === "supplier" ? row.companyId === actor.companyId :
      end === "platform" || end === "buyer" ? row.submittedAt != null || ["已提交", "已中标转订单", "未中标"].includes(row.status) : false
  ));
  const quotes = scoped.reverse().map(row => ({
    ...row, status: row.status === "已提交" && row.validUntil <= now ? "已过期" : row.status,
  }));
  const withCounts = source.map(row => {
    const responded = state.quotes.filter(quote => quote.rfqId === row.id &&
      ["已提交", "已中标转订单", "未中标"].includes(quote.status) &&
      (quote.status !== "已提交" || quote.validUntil > now));
    const count = new Set(responded.map(quote => quote.companyId)).size;
    if (end === "buyer" || end === "platform") return { ...row, quoteCount: count, lineCount: row.lines.length };
    if (end === "supplier") return supplierProjection(row, actor, count, now);
    return publicInquiry(row, count, now);
  });
  const orders = state.orders.filter(order =>
    end === "platform" || (end === "buyer" && order.buyerId === actor.companyId) ||
    (end === "supplier" && order.supplierId === actor.companyId && supplierOrderVisible(order))
  );
  return structuredClone({ inquiries: withCounts, quotes, orders });
}

