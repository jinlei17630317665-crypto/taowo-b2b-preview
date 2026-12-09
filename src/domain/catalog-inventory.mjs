const transactionTypes = ["采购入库","退货入库","盘盈入库","销售出库","盘亏出库","仓间调拨"];
const directions = [1,1,1,-1,-1,0];

export const catalogRequired = (value,label) => {
  const normalized = String(value ?? "").trim();
  if (!normalized) throw new Error("请输入" + label + "。");
  return normalized;
};

export function catalogInteger(value,label,min=0,max=100000000) {
  const number = Number(catalogRequired(value,label));
  if (!Number.isSafeInteger(number) || number < min || number > max) throw new Error(label + "须为 " + min + " 至 " + max + " 的整数。");
  return number;
}

export function catalogId(state,prefix) {
  state.catalogSequence = (state.catalogSequence ?? 0) + 1;
  return prefix + String(state.catalogSequence).padStart(5,"0");
}

const sourceSku = (state,supplierId,skuCode) => state.catalogProducts?.find(record=>record.supplierId===supplierId && record.skus?.some(sku=>sku.code===skuCode));
const matchingBins = (state,supplierId,skuCode) => state.catalogWarehouseStock.filter(bin=>bin.supplierId===supplierId && bin.skuCode===skuCode);
export const catalogSku = (state,supplierId,skuCode) => sourceSku(state,supplierId,skuCode)?.skus.find(sku=>sku.code===skuCode);

export function prepareInventory(state) {
  state.catalogWarehouses ??= [];
  state.catalogWarehouseStock ??= [];
  state.catalogStockDocuments ??= [];
  state.catalogReservations ??= [];
  state.catalogStockTypes ??= [];
  for (const product of state.catalogProducts ?? []) {
    if (!product.supplierId) continue;
    ensurePrimaryWarehouse(state,product.supplierId);
    if (product.everPublished === false) continue;
    for (const sku of product.skus ?? []) {
      if (!matchingBins(state,product.supplierId,sku.code).length) {
        initializeInventory(state,product.supplierId,sku,sku.warehouseId);
      }
      updateAvailable(state,product.supplierId,sku.code);
    }
    product.stock = (product.skus ?? []).reduce((total,sku)=>total + sku.stock,0);
  }
}

export function ensurePrimaryWarehouse(state,supplierId) {
  state.catalogWarehouses ??= [];
  const owned = state.catalogWarehouses.filter(warehouse=>warehouse.supplierId===supplierId);
  if (owned.length) return owned.find(warehouse=>warehouse.active);
  const region = { "supplier-east":"江苏省 · 常州市","supplier-south":"浙江省 · 温州市","supplier-west":"四川省 · 成都市" };
  const main = {
    id:supplierId + "-main", supplierId, code:"WH-01", name:"中心仓",
    address:region[supplierId] ?? "上海市 · 徐汇区",
    contact:"仓储调度组", bin:"A-01", slots:["A-01"], active:true
  };
  state.catalogWarehouses.push(main);
  return main;
}

function getWarehouse(state,supplierId,warehouseId) {
  const warehouse = warehouseId ? state.catalogWarehouses.find(row=>row.id===warehouseId && row.supplierId===supplierId) : ensurePrimaryWarehouse(state,supplierId);
  if (!warehouse?.active) throw new Error("所选仓库未启用或不属于当前供应商。");
  return warehouse;
}

function getBin(state,supplierId,skuCode,warehouse,slot=warehouse.bin) {
  if (!(warehouse.slots ?? [warehouse.bin]).includes(slot)) throw new Error("仓位未配置或不属于所选仓库。");
  return matchingBins(state,supplierId,skuCode).find(bin=>bin.warehouseId===warehouse.id && (bin.bin ?? warehouse.bin)===slot) ?? {
    supplierId, skuCode, warehouseId:warehouse.id, bin:slot, physical:0, locked:0, threshold:0
  };
}

function saveBin(state,bin) {
  if (!state.catalogWarehouseStock.includes(bin)) state.catalogWarehouseStock.push(bin);
}

export function initializeInventory(state,supplierId,sku,warehouseId) {
  const warehouse = getWarehouse(state,supplierId,warehouseId);
  const bin = getBin(state,supplierId,sku.code,warehouse,sku.bin || warehouse.bin);
  const physical = catalogInteger(sku.stock ?? 0,"期初库存");
  if (!matchingBins(state,supplierId,sku.code).length) {
    bin.physical = physical;
    bin.threshold = Math.min(10,physical);
    saveBin(state,bin);
  }
}

function updateAvailable(state,supplierId,skuCode) {
  const product = sourceSku(state,supplierId,skuCode);
  if (!product) return;
  const sku = product.skus.find(entry=>entry.code===skuCode);
  sku.stock = matchingBins(state,supplierId,skuCode).reduce((total,bin)=>total + bin.physical - bin.locked,0);
  product.stock = product.skus.reduce((total,entry)=>total + entry.stock,0);
}

function movement(state,supplierId,type,skuCode,quantity,reference,warehouseId,now,bin) {
  state.catalogStockDocuments.push({
    id:catalogId(state,"ST-"),supplierId,type,skuCode,quantity,reference,warehouseId,bin,
    status:"已审核过账",postedAt:new Date(now).toISOString(),automatic:true
  });
}

function reservation(state,supplierId,skuCode,ref) {
  return state.catalogReservations.find(row=>row.supplierId===supplierId && row.skuCode===skuCode && row.reference===ref);
}

export function reserveInventory(state,supplierId,skuCode,quantity,reference) {
  prepareInventory(state);
  quantity = catalogInteger(quantity,"锁定数量",1);
  reference = catalogRequired(reference,"业务单号");
  const existing = reservation(state,supplierId,skuCode,reference);
  if (existing) {
    if (existing.original === quantity && existing.reserved === quantity) return existing;
    throw new Error("订单规格的库存已锁定或已处理，请刷新订单。");
  }
  if (!catalogSku(state,supplierId,skuCode)) throw new Error("当前货源无此规格。");
  const bins = matchingBins(state,supplierId,skuCode).filter(bin=>state.catalogWarehouses.some(warehouse=>warehouse.id===bin.warehouseId && warehouse.active));
  if (bins.reduce((sum,bin)=>sum + bin.physical - bin.locked,0) < quantity) throw new Error("该规格可售库存不足，无法锁定。");
  const row = {supplierId,skuCode,reference,original:quantity,reserved:quantity,shipped:0,returned:0,allocations:[]};
  let remaining = quantity;
  for (const bin of bins) {
    const allocated = Math.min(remaining,bin.physical - bin.locked);
    if (allocated) {
      bin.locked += allocated;
      remaining -= allocated;
      row.allocations.push({warehouseId:bin.warehouseId,bin:bin.bin,quantity:allocated,remaining:allocated,shipped:0,returned:0});
    }
  }
  state.catalogReservations.push(row);
  updateAvailable(state,supplierId,skuCode);
  return row;
}

function processReservation(state,supplierId,skuCode,quantity,reference,ship,warehouseId,now) {
  prepareInventory(state);
  quantity = catalogInteger(quantity,ship ? "发货数量" : "解锁数量",1);
  const row = reservation(state,supplierId,skuCode,reference);
  if (!row) throw new Error("该订单没有可处理的库存锁定。");
  const allocations = row.allocations.filter(allocation=>!warehouseId || allocation.warehouseId===warehouseId);
  if (allocations.reduce((sum,allocation)=>sum + allocation.remaining,0) < quantity) throw new Error("所选仓库的订单锁定数量不足。");
  const bins = matchingBins(state,supplierId,skuCode);
  const updates = [];
  let remaining = quantity;
  for (const allocation of allocations) {
    const actual = Math.min(remaining,allocation.remaining);
    if (!actual) continue;
    const bin = bins.find(entry=>entry.warehouseId===allocation.warehouseId && (!allocation.bin || allocation.bin===entry.bin));
    if (!bin || bin.locked < actual || bin.physical < actual) throw new Error("仓库物理库存与订单锁定数量不一致。");
    updates.push({allocation,bin,actual});
    remaining -= actual;
  }
  for (const {allocation,bin,actual} of updates) {
    bin.locked -= actual;
    allocation.remaining -= actual;
    if (ship) {
      bin.physical -= actual;
      allocation.shipped += actual;
      movement(state,supplierId,"销售出库",skuCode,actual,reference,bin.warehouseId,now,bin.bin);
    }
  }
  row.reserved -= quantity;
  if (ship) row.shipped += quantity;
  updateAvailable(state,supplierId,skuCode);
  return row;
}

export const releaseInventory = (state,supplierId,skuCode,quantity,reference) =>
  processReservation(state,supplierId,skuCode,quantity,reference,false);

export const shipInventory = (state,supplierId,skuCode,quantity,reference,warehouseId,now=Date.now()) =>
  processReservation(state,supplierId,skuCode,quantity,reference,true,warehouseId,now);

export function receiveInventory(state,supplierId,skuCode,quantity,reference,warehouseId,now=Date.now()) {
  prepareInventory(state);
  quantity = catalogInteger(quantity,"退货入库数量",1);
  const row = reservation(state,supplierId,skuCode,reference);
  if (!row || row.shipped - row.returned < quantity) throw new Error("退货入库数量不能超过该订单已发且未入库的数量。");
  const targets = row.allocations.filter(allocation=>allocation.shipped > allocation.returned);
  const providedWarehouse = warehouseId ? getWarehouse(state,supplierId,warehouseId) : null;
  let remaining = quantity;
  for (const allocation of targets) {
    const actual = Math.min(remaining,allocation.shipped - allocation.returned);
    if (!actual) continue;
    const former = state.catalogWarehouses.find(item=>item.id===allocation.warehouseId && item.supplierId===supplierId && item.active);
    const warehouse = providedWarehouse ?? former ?? getWarehouse(state,supplierId);
    const slot = warehouse.id===allocation.warehouseId && (warehouse.slots ?? [warehouse.bin]).includes(allocation.bin) ? allocation.bin : warehouse.bin;
    const bin = getBin(state,supplierId,skuCode,warehouse,slot);
    allocation.returned += actual;
    bin.physical += actual;
    saveBin(state,bin);
    movement(state,supplierId,"退货入库",skuCode,actual,reference,warehouse.id,now,bin.bin);
    remaining -= actual;
  }
  row.returned += quantity;
  updateAvailable(state,supplierId,skuCode);
  return row;
}

function ownRecord(rows,supplierId,id,label) {
  const record = rows.find(row=>row.supplierId===supplierId && row.id===id);
  if (!record) throw new Error(label + "不存在或不属于当前供应商。");
  return record;
}

export function executeInventory(state,supplierId,action,now) {
  const {type,id} = action;
  const warehouses = state.catalogWarehouses;
  const documents = state.catalogStockDocuments;
  if (type === "catalog.warehouse.save") {
    const previous = id ? ownRecord(warehouses,supplierId,id,"仓库") : null;
    const code = catalogRequired(action.code,"仓库编码");
    if (warehouses.some(row=>row.supplierId===supplierId && row.id!==id && row.code===code)) throw new Error("本商家已存在相同仓库编码。");
    const slots = [...new Set(catalogRequired(action.bin,"库区仓位").split(/[,，\s]+/).filter(Boolean))];
    if (!slots.length || slots.length>30 || slots.some(slot=>! /^[A-Za-z\d\u4e00-\u9fa5_-]{1,20}$/.test(slot))) throw new Error("请用逗号分隔最多 30 个仓位，仓位编码支持中英文、数字及短线。");
    const oldBins = state.catalogWarehouseStock.filter(bin=>bin.warehouseId===id && !slots.includes(bin.bin));
    if (oldBins.some(bin=>bin.physical>0 || bin.locked>0)) throw new Error("仓位仍有库存或订单占用，请先移出后再删除仓位。");
    const values = {supplierId,code,name:catalogRequired(action.name,"仓库名称"),address:catalogRequired(action.address,"省市及详细地址"),contact:catalogRequired(action.contact,"仓库负责人"),bin:slots[0],slots,active:previous?.active ?? true};
    if (!previous) {
      const record = {id:catalogId(state,"WH-"),...values};
      warehouses.push(record);
      return record;
    }
    state.catalogWarehouseStock = state.catalogWarehouseStock.filter(bin=>!oldBins.includes(bin));
    return Object.assign(previous,values);
  }
  if (type === "catalog.warehouse.toggle") {
    const warehouse = ownRecord(warehouses,supplierId,id,"仓库");
    if (warehouse.active && (state.catalogWarehouseStock.some(bin=>bin.warehouseId===id && (bin.physical > 0 || bin.locked > 0)) || warehouses.filter(row=>row.supplierId===supplierId && row.active).length <= 1)) throw new Error("锁定、实物库存尚未清空或当前仓库为唯一启用仓，无法停用。");
    warehouse.active = !warehouse.active;
    return warehouse;
  }
  if (type === "catalog.stock-type.save") {
    const types = state.catalogStockTypes;
    const previous = id ? ownRecord(types,supplierId,id,"单据类型") : null;
    const name = catalogRequired(action.name,"类型名称");
    if (transactionTypes.includes(name) || types.some(row=>row.supplierId===supplierId && row.id!==id && row.name===name)) throw new Error("单据类型名称已存在。");
    const direction = catalogInteger(action.direction,"出入库方向",-1,1);
    const values = {supplierId,name,direction,active:previous?.active ?? true};
    if (previous) return Object.assign(previous,values);
    const row = {id:catalogId(state,"STT-"),...values};
    types.push(row);
    return row;
  }
  if (type === "catalog.stock-type.toggle") {
    const row = ownRecord(state.catalogStockTypes,supplierId,id,"单据类型");
    row.active = !row.active;
    return row;
  }
  if (type === "catalog.inventory.threshold") {
    if (!catalogSku(state,supplierId,action.skuCode) && !state.catalogMaterials?.some(row=>row.supplierId===supplierId && row.code===action.skuCode && row.approved)) throw new Error("本店没有该规格或生效物料。");
    const threshold = catalogInteger(action.threshold,"安全库存");
    const bin = getBin(state,supplierId,action.skuCode,getWarehouse(state,supplierId,action.warehouseId),action.bin || undefined);
    bin.threshold = threshold;
    saveBin(state,bin);
    return bin;
  }
  if (type === "catalog.inventory.save") {
    const previous = id ? ownRecord(documents,supplierId,id,"出入库单") : null;
    if (previous && previous.status !== "待审核") throw new Error("已过账或作废的单据不可修改，请录入反向调整单。");
    const custom = state.catalogStockTypes.find(row=>row.supplierId===supplierId && row.id===action.kind && row.active);
    const builtin = transactionTypes.indexOf(action.kind);
    if (!custom && builtin < 0) throw new Error("请选择有效的出入库单据类型。");
    const direction = custom?.direction ?? directions[builtin];
    const warehouse = getWarehouse(state,supplierId,action.warehouseId);
    const destination = direction === 0 ? getWarehouse(state,supplierId,catalogRequired(action.destinationId,"调拨目标仓")) : null;
    const bin = action.bin || warehouse.bin;
    const destinationBin = destination ? action.destinationBin || destination.bin : undefined;
    if (destination?.id===warehouse.id && bin===destinationBin) throw new Error("调拨的源仓位与目标仓位不能相同。");
    const requested = action.lines ?? [{skuCode:action.skuCode,quantity:action.quantity}];
    if (requested.length<1 || requested.length>50) throw new Error("一张单据须包含 1 至 50 条物料明细。");
    const lines = requested.map(line=>{
      const skuCode = catalogRequired(line.skuCode,"物料规格");
      if (!catalogSku(state,supplierId,skuCode) && !state.catalogMaterials?.some(row=>row.supplierId===supplierId && row.code===skuCode && row.approved)) throw new Error("请选择本店已生效物料或商品规格。");
      const materialSku = state.catalogProducts.filter(product=>product.supplierId===supplierId && product.everPublished!==false)
        .flatMap(product=>product.skus).filter(sku=>sku.materialCode===skuCode);
      if (!catalogSku(state,supplierId,skuCode) && materialSku.length>1) throw new Error("该物料映射多个规格，请选择实际库存 SKU。");
      const stockCode = catalogSku(state,supplierId,skuCode) ? skuCode : (materialSku[0]?.code ?? skuCode);
      getBin(state,supplierId,stockCode,warehouse,bin);
      if (destination) getBin(state,supplierId,stockCode,destination,destinationBin);
      return {skuCode:stockCode,materialCode:stockCode===skuCode ? undefined : skuCode,quantity:catalogInteger(line.quantity,"出入库数量",1)};
    });
    if (new Set(lines.map(line=>line.skuCode)).size!==lines.length) throw new Error("单据存在重复库存规格，请合并数量后保存。");
    const values = {
      supplierId,type:custom?.name ?? action.kind,kind:action.kind,direction,skuCode:lines[0].skuCode,
      warehouseId:warehouse.id,destinationId:destination?.id,bin,destinationBin,lines,
      quantity:lines.reduce((sum,line)=>sum+line.quantity,0),reference:catalogRequired(action.reference,"关联业务单号"),status:"待审核"
    };
    if (previous) return Object.assign(previous,values);
    const row = {id:catalogId(state,"ST-"),createdAt:new Date(now).toISOString(),...values};
    documents.push(row);
    return row;
  }
  if (type === "catalog.inventory.post" || type === "catalog.inventory.void") {
    const row = ownRecord(documents,supplierId,id,"出入库单");
    if (row.status !== "待审核") throw new Error("只有待审核单可以过账或作废。");
    if (type.endsWith(".void")) {
      row.status = "已作废";
      return row;
    }
    const from = getWarehouse(state,supplierId,row.warehouseId);
    const to = row.direction===0 ? getWarehouse(state,supplierId,row.destinationId) : null;
    const updates = (row.lines ?? [{skuCode:row.skuCode,quantity:row.quantity}]).map(line=>{
      const bin = getBin(state,supplierId,line.skuCode,from,row.bin);
      const destination = to ? getBin(state,supplierId,line.skuCode,to,row.destinationBin) : null;
      if (row.direction <= 0 && line.quantity > bin.physical - bin.locked) throw new Error("规格 "+line.skuCode+" 调出或出库数量超过源仓可用库存，订单锁定量不可出库。");
      return {line,bin,destination};
    });
    for (const {line,bin,destination} of updates) {
      bin.physical += row.direction===1 ? line.quantity : -line.quantity;
      saveBin(state,bin);
      if (destination) {
        destination.physical += line.quantity;
        saveBin(state,destination);
      }
      updateAvailable(state,supplierId,line.skuCode);
    }
    row.status = "已审核过账";
    row.postedAt = new Date(now).toISOString();
    return row;
  }
  throw new Error("出入库操作不存在。");
}

export {transactionTypes};
