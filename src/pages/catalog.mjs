import {prepareCatalogState} from "../domain/catalog.mjs";
import {catalogRoutes,renderCatalogList} from "./catalog-lists.mjs";
import {renderCommercial,attrFields,skuFields,readTiers,updateTierStatus} from "./catalog-commerce.mjs";
import {renderSettings} from "./catalog-settings.mjs";
import {page,panel,keyButton,owned,price} from "./catalog-ui.mjs";

export {catalogRoutes};
const endRoutes = {
  upstream:["upstream","upstream-edit","invite"],
  materials:["material","material-edit","brand","brand-edit","shop-category"],
  merchandise:["product","product-edit"],
  pricing:["pricing-agreement","pricing-visibility","pricing-sku","pricing-bulk"],
  inventory:["warehouse","stock-type","inventory-document","inventory-threshold"],
  "shop-decoration":["shop"],
  "logistics-settings":["freight","address","media"],
  categories:["category","attribute","binding"],
  "merchandise-review":["review-brand","review-product"]
};

const formDestinations = {
  "catalog.upstream.save":"upstream:",
  "catalog.material.save":"material:",
  "catalog.brand.save":"brand:",
  "catalog.merchandise.save":"product:",
  "catalog.pricing.agreement.save":"pricing-agreement:",
  "catalog.pricing.sku":"list:tiers",
  "catalog.pricing.bulk":"list:tiers",
  "catalog.pricing.visibility":"list:levels",
  "catalog.inventory.save":"inventory-document:",
  "catalog.inventory.threshold":"list:stock",
  "catalog.warehouse.save":"warehouse:",
  "catalog.stock-type.save":"stock-type:",
  "catalog.logistics.freight.save":"freight:",
  "catalog.logistics.address.save":"address:",
  "catalog.logistics.media.save":"media:",
  "catalog.category.save":"category:",
  "catalog.attribute.save":"attribute:",
  "catalog.category.bind":"list:bindings",
  "catalog.shop.category.save":"shop-category:"
};
const removedDestinations = {
  "catalog.material.delete":"list:material",
  "catalog.category.delete":"list:tree",
  "catalog.shop.category.delete":"list:shop-categories"
};

export function readCatalogForm(form,intent) {
  const data = new FormData(form);
  const type = form.dataset.cform;
  const fields = {...Object.fromEntries(data),type};
  if (form.dataset.cid) fields.id = form.dataset.cid;
  if (type==="catalog.material.save" || type==="catalog.merchandise.save") fields.submit = intent==="submit";
  if (type==="catalog.merchandise.save") {
    fields.attributes = {};
    for (const element of form.querySelectorAll('[name^="attr-"]')) {
      fields.attributes[element.name.slice(5)] = element.multiple ? [...element.selectedOptions].map(option=>option.value) : element.value;
    }
    fields.skus = [...form.querySelectorAll("[data-sku]")].map(element=>{
      const read = name=>element.querySelector('[name="sku-'+name+'"]').value;
      return {code:read("code"),materialCode:read("material"),spec:read("spec"),moq:read("moq"),step:read("step"),
        weight:read("weight"),stock:read("stock"),warehouseId:read("warehouse"),bin:read("bin"),tiers:readTiers(element)};
    });
  }
  if (type==="catalog.pricing.sku") fields.tiers = readTiers(form);
  if (type==="catalog.pricing.agreement.save") fields.lines = [...form.querySelectorAll("[data-agreement]")].map(row=>({
    skuCode:row.querySelector('[name="line-sku"]').value,price:row.querySelector('[name="line-price"]').value
  }));
  if (type==="catalog.inventory.save") fields.lines = [...form.querySelectorAll("[data-stock-line]")].map(row=>({
    skuCode:row.querySelector('[name="line-sku"]').value,quantity:row.querySelector('[name="line-quantity"]').value
  }));
  if (type==="catalog.category.bind") {
    fields.id = fields.categoryId;
    fields.required = data.has("required");
    fields.filter = data.has("filter");
    fields.unbind = intent==="unbind";
  }
  if (type==="catalog.shop.save") {
    fields.featured = data.getAll("featuredPick").join(",");
    fields.publish = intent==="publish";
  }
  if (type==="catalog.logistics.freight.save") fields.isDefault = data.has("isDefault");
  return fields;
}

function dataUrl(file) {
  if (file.size>350000) return Promise.reject(new Error("图片需要小于 350 KB。"));
  const reader = new FileReader();
  return new Promise((resolve,reject)=>{
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(new Error("无法读取所选图片。"));
    reader.readAsDataURL(file);
  });
}

function csvQuote(value) {
  const text = String(value ?? "");
  return '"'+(/^[=+\-@\t\r]/.test(text)?"'":"")+text.replaceAll('"','""')+'"';
}

function downloadInventory(ctx) {
  const warehouses = owned(ctx,"catalogWarehouses");
  const lines = [["仓库","仓位","规格编码","当前可售","安全库存","建议补货"]];
  for (const bin of owned(ctx,"catalogWarehouseStock")) {
    const available = bin.physical-bin.locked;
    if (available>bin.threshold) continue;
    lines.push([warehouses.find(row=>row.id===bin.warehouseId)?.name,bin.bin,bin.skuCode,available,bin.threshold,Math.max(0,bin.threshold+1-available)]);
  }
  const blob = new Blob(["\uFEFF",lines.map(line=>line.map(csvQuote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = "补货库存预警.csv";
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(href),1);
}

export function mountCatalog(host,ctx) {
  const localController = ctx.signal ? null : new AbortController();
  const signal = ctx.signal ?? localController.signal;
  const state = prepareCatalogState(structuredClone(ctx.state));
  const workspace = {...ctx,state};
  const route = catalogRoutes.find(item=>item.end===ctx.end && item.key===ctx.view);
  const source = ctx.id ?? "";
  const separator = source.indexOf(":");
  const entity = separator<0 ? "list" : source.slice(0,separator);
  const value = separator<0 ? "" : source.slice(separator+1);
  let filters = {};
  const send = path=>ctx.go(ctx.view,path);
  const failure = error=>{
    const region = host.querySelector("[data-cerror]");
    if (!region) return;
    region.hidden = false;
    region.textContent = error.message;
    region.scrollIntoView({block:"nearest"});
  };

  function render() {
    try {
      if (route.key==="shop-decoration" && entity==="list") host.innerHTML = renderSettings(workspace,route,"shop","");
      else if (entity==="list") host.innerHTML = renderCatalogList(workspace,route,value,filters);
      else if (endRoutes[route.key]?.includes(entity)) host.innerHTML = (
        entity.startsWith("pricing-") || ["product","product-edit","review-product"].includes(entity) ?
          renderCommercial(workspace,route,entity,value) : renderSettings(workspace,route,entity,value)
      ) ?? unavailable();
      else host.innerHTML = unavailable();
      host.querySelectorAll("[data-tiers]").forEach(updateTierStatus);
    } catch (error) {
      host.innerHTML = unavailable();
      failure(error);
    }
  }

  function unavailable() {
    return page(route,panel("无法查看该记录",'<p class="rfq-note">请核对记录或返回业务列表。</p>'+keyButton("list:","返回列表")));
  }

  render();
  host.addEventListener("click",async event=>{
    const node = event.target.closest("[data-cgo],[data-cmd]");
    if (!node || !host.contains(node)) return;
    if (node.hasAttribute("data-cgo")) return send(node.dataset.cgo);
    const command = node.dataset.cmd;
    switch (command) {
      case "clear-filter":
        filters = {};
        render();
        return;
      case "add-sku": {
        const list = host.querySelector("[data-skus]");
        if (list.childElementCount>=20) return failure(new Error("每款商品最多二十个规格。"));
        list.insertAdjacentHTML("beforeend",skuFields(workspace));
        list.lastElementChild.querySelector("input").focus();
        return;
      }
      case "generate-skus": {
        const form = node.closest("form");
        const prefix = form.elements.code.value.trim();
        const terms = field=>[...new Set(form.elements[field].value.split(/[,，]+/).map(item=>item.trim()).filter(Boolean))];
        const sizes = terms("bulkDimension1");
        const grades = terms("bulkDimension2");
        if (!prefix || !sizes.length || !grades.length) return failure(new Error("请填写 SPU 编码和两种规格维度。"));
        const list = host.querySelector("[data-skus]");
        const replaceable = list.childElementCount===1 && !list.querySelector('[name="sku-code"]').value;
        const count = sizes.length*grades.length;
        if (count + list.childElementCount - Number(replaceable)>20) return failure(new Error("每款商品最多二十个规格，请缩小组合范围。"));
        if (replaceable) list.replaceChildren();
        let index = list.childElementCount + 1;
        const existing = new Set([...list.querySelectorAll('[name="sku-code"]')].map(field=>field.value));
        for (const size of sizes) for (const grade of grades) {
          let code = prefix+"-"+index++;
          while (existing.has(code)) code = prefix+"-"+index++;
          existing.add(code);
          list.insertAdjacentHTML("beforeend",skuFields(workspace,{code,spec:size+" · "+grade}));
        }
        list.lastElementChild.querySelector("input").focus();
        return;
      }
      case "remove-sku": {
        const row = node.closest("[data-sku]");
        if (row.parentElement.childElementCount<2) return failure(new Error("每款商品至少一个规格。"));
        row.remove();
        return;
      }
      case "add-agreement": {
        const template = host.querySelector("[data-agreement-template]");
        host.querySelector("[data-agreements]").append(template.content.cloneNode(true));
        return;
      }
      case "remove-agreement": {
        const row = node.closest("[data-agreement]");
        if (row.parentElement.childElementCount<2) return failure(new Error("请保留一个协议规格。"));
        row.remove();
        return;
      }
      case "add-stock-line": {
        const template = host.querySelector("[data-stock-template]");
        const list = host.querySelector("[data-stock-lines]");
        if (list.childElementCount>=50) return failure(new Error("一张出入库单最多 50 条物料。"));
        list.append(template.content.cloneNode(true));
        list.lastElementChild.querySelector("select").focus();
        return;
      }
      case "remove-stock-line": {
        const row = node.closest("[data-stock-line]");
        if (row.parentElement.childElementCount<2) return failure(new Error("请保留一条物料明细。"));
        row.remove();
        return;
      }
      case "feature-up":
      case "feature-down": {
        const row = node.closest("[data-feature]");
        const near = command==="feature-up" ? row.previousElementSibling : row.nextElementSibling;
        if (!near) return;
        if (command==="feature-up") near.before(row);
        else near.after(row);
        node.focus();
        return;
      }
      case "download-stock":
        downloadInventory(workspace);
        return;
    }
    if (!command.startsWith("catalog.")) return;
    node.disabled = true;
    try {
      const reason = node.dataset.reason;
      const warning = node.dataset.confirm;
      const confirmation = reason || warning ? await ctx.dialog(node.textContent,reason || warning,{reason:Boolean(reason)}) : true;
      if (!confirmation) return;
      await ctx.run({type:command,id:node.dataset.cid,reason:reason?confirmation:undefined});
      const destination = removedDestinations[command];
      if (destination) send(destination);
      else ctx.refresh();
    } catch (error) {
      failure(error);
    } finally {
      node.disabled = false;
    }
  },{signal});

  host.addEventListener("submit",async event=>{
    const form = event.target;
    if (!form.matches("[data-cform]")) return;
    event.preventDefault();
    const intent = event.submitter?.value;
    const fields = readCatalogForm(form,intent);
    if (fields.type==="filter") {
      filters = fields;
      render();
      return;
    }
    const submitter = event.submitter;
    if (submitter) submitter.disabled = true;
    try {
      const file = fields.mediaFile;
      if (file?.size) fields.upload = await dataUrl(file);
      delete fields.mediaFile;
      const result = await ctx.run(fields);
      const dest = formDestinations[fields.type];
      if (dest) send(dest==="list:bindings" || !dest.endsWith(":") ? dest : dest+result.id);
      else ctx.refresh();
    } catch (error) {
      failure(error);
    } finally {
      if (submitter) submitter.disabled = false;
    }
  },{signal});

  function update(event) {
    const target = event.target;
    if (target.matches("[data-category-picker]")) {
      host.querySelector("[data-catalog-attributes]").innerHTML=attrFields(workspace,target.value);
    }
    if (target.matches("[data-material-picker]")) {
      const material = owned(workspace,"catalogMaterials").find(row=>row.code===target.value);
      const field = target.closest("[data-sku]").querySelector('[name="sku-spec"]');
      if (material?.approved && !field.value) field.value = material.approved.spec;
    }
    if (target.matches("[data-bin-picker]")) {
      const warehouse = owned(workspace,"catalogWarehouses").find(row=>row.id===target.value);
      const holder = target.closest("[data-sku]") ?? target.form;
      const select = holder.querySelector('[name="'+target.dataset.binPicker+'"]');
      const slots = warehouse?.slots ?? (warehouse?.bin ? [warehouse.bin] : []);
      select.replaceChildren(...slots.map(slot=>new Option(slot,slot)));
    }
    if (target.matches('[name="sku-moq"]')) {
      const sku = target.closest("[data-sku]");
      const min = sku.querySelector('[name="tier-min"]');
      min.value = target.value;
      updateTierStatus(min);
    }
    if (target.closest("[data-tiers]")) updateTierStatus(target);
    if (target.matches('[name="percent"]')) {
      const result = host.querySelector("[data-bulk-status]");
      if (result) result.textContent = "现行含税价 ¥100.00 → ¥"+(100+Number(target.value || 0)).toFixed(2);
    }
    if (target.closest('form[data-cform="catalog.logistics.freight.save"]')) {
      const form = target.form;
      const amount = name=>Math.round(Number(form.elements[name].value||0)*100);
      const start = amount("base");
      const extra = amount("extra");
      const threshold = form.elements.freeAbove.value ? " · 满 "+price(amount("freeAbove"))+" 包邮" : "";
      const suffix = form.elements.mode.value==="固定运费" ? "" : " · 续费 "+price(extra);
      host.querySelector("[data-freight-status]").textContent = "起步运费 "+price(start)+suffix+threshold;
    }
  }
  host.addEventListener("input",update,{signal});
  host.addEventListener("change",update,{signal});
  return ()=>localController?.abort();
}
