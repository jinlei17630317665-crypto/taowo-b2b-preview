const ITEMS = [
  { id: 1, cat: "电线电缆", name: "国标阻燃无氧铜芯电力电缆 ZC-YJV 0.6/1kV", code: "MAT-EL-20481", spec: "3×4+1×2.5 mm² · 100米/卷", std: "国标 GB/T", mode: "自有现货", supplier: "江苏远航线缆制造有限公司", moq: 2, step: 2, unit: "卷", list: 680.0, agree: 668.0, stock: 420, img: "assets/prod_cable.jpg" },
  { id: 2, cat: "流体阀门", name: "304不锈钢国标法兰浮动球阀 Q41F-16P", code: "MAT-VL-30450", spec: "DN50 · PN16 · 聚四氟乙烯密封", std: "304不锈钢", mode: "自有现货", supplier: "温州精工流体阀门厂", moq: 5, step: 5, unit: "台", list: 268.0, agree: 246.0, stock: 185, img: "assets/prod_valve.jpg" },
  { id: 3, cat: "低压配电", name: "导轨式高分断小型塑壳断路器 3P D63A", code: "MAT-EP-06330", spec: "3极 · 额定63A · 分断10kA", std: "3C认证", mode: "自有现货", supplier: "上海正泰配电供应链有限公司", moq: 10, step: 10, unit: "只", list: 54.5, agree: 49.0, stock: 1260, img: "assets/prod_breaker.jpg" },
  { id: 4, cat: "电动工具", name: "工业级大功率无刷角向磨光机 125mm 调速型", code: "MAT-TL-12508", spec: "1400W · 11000rpm · 防重启", std: "3C认证", mode: "上游铺货", supplier: "宁波东成机电工具有限公司", moq: 4, step: 2, unit: "台", list: 385.0, agree: null, stock: 96, img: "assets/prod_grinder.jpg" },
  { id: 5, cat: "紧固辅料", name: "12.9级高强度合金钢内六角圆柱头螺栓组", code: "MAT-FS-12912", spec: "M12×50 · DIN912 · 200套/箱", std: "国标 GB/T", mode: "自有现货", supplier: "无锡高强标准件制造厂", moq: 2, step: 1, unit: "箱", list: 176.0, agree: 162.4, stock: 310, img: "assets/prod_fastener.jpg" },
  { id: 6, cat: "紧固辅料", name: "ABS防砸工程安全帽与5级防割劳保手套套装", code: "MAT-SF-08120", spec: "GB2811抗冲击帽壳 · 丁腈耐磨", std: "国标 GB/T", mode: "一件代发", supplier: "上海安盾工业劳保用品有限公司", moq: 10, step: 10, unit: "套", list: 46.0, agree: 41.5, stock: 850, img: "assets/prod_safety.jpg" },
  { id: 7, cat: "电线电缆", name: "耐火低烟无卤阻燃控制电缆 WDZN-KVV 7×1.5", code: "MAT-EL-20612", spec: "7芯×1.5 mm² · 100米/卷", std: "国标 GB/T", mode: "自有现货", supplier: "江苏远航线缆制造有限公司", moq: 4, step: 2, unit: "卷", list: 548.5, agree: 521.8, stock: 280, img: "assets/prod_cable.jpg" },
  { id: 8, cat: "流体阀门", name: "铸钢法兰手动涡轮硬密封蝶阀 D343H-16C", code: "MAT-VL-34380", spec: "DN150 · PN16 · WCB碳钢", std: "国标 GB/T", mode: "自有现货", supplier: "温州精工流体阀门厂", moq: 2, step: 1, unit: "台", list: 765.0, agree: 718.5, stock: 74, img: "assets/prod_valve.jpg" },
  { id: 9, cat: "低压配电", name: "带漏电保护小型断路器 RCBO 4P C40A 30mA", code: "MAT-EP-04040", spec: "4极 · 额定40A · 0.1s脱扣", std: "3C认证", mode: "自有现货", supplier: "上海正泰配电供应链有限公司", moq: 10, step: 5, unit: "只", list: 128.6, agree: 116.4, stock: 690, img: "assets/prod_breaker.jpg" },
  { id: 10, cat: "电动工具", name: "20V锂电无刷大扭矩冲击扳手风炮组 5.0Ah双电", code: "MAT-TL-20650", spec: "650N·m大扭矩 · 含快充塑箱", std: "3C认证", mode: "自有现货", supplier: "宁波东成机电工具有限公司", moq: 2, step: 1, unit: "套", list: 896.0, agree: 842.0, stock: 85, img: "assets/prod_grinder.jpg" },
  { id: 11, cat: "流体阀门", name: "304不锈钢Y型管道过滤器法兰排污阀 GL41W", code: "MAT-VL-41065", spec: "DN65 · 80目双层不锈钢滤网", std: "304不锈钢", mode: "上游铺货", supplier: "温州精工流体阀门厂", moq: 2, step: 2, unit: "台", list: 358.4, agree: 332.0, stock: 136, img: "assets/prod_valve.jpg" },
  { id: 12, cat: "电线电缆", name: "铠装阻燃铜芯地埋电力电缆 ZC-YJV22 4×16+1×10", code: "MAT-EL-20519", spec: "4×16+1×10 mm² · 钢带铠装", std: "阻燃 ZR-YJV", mode: "一件代发", supplier: "江苏远航线缆制造有限公司", moq: 1, step: 1, unit: "卷", list: 2190.0, agree: 2080.0, stock: 64, img: "assets/prod_cable.jpg" }
];


const supplierIds = {
  "江苏远航线缆制造有限公司": "supplier-east",
  "温州精工流体阀门厂": "supplier-south",
  "成都兴工工业品供应有限公司": "supplier-west"
};
export const categoryData = {
  电线电缆: ["电力线缆与附件", "导体规格", ["铜芯", "铠装", "低烟阻燃"]],
  流体阀门: ["管路控制", "阀体材质", ["不锈钢", "碳钢", "铸铁"]],
  低压配电: ["低压保护", "额定极数", ["3极", "4极", "2极"]],
  电动工具: ["工程工具", "动力规格", ["交流供电", "锂电驱动", "气动"]],
  紧固辅料: ["五金与防护", "使用类别", ["紧固件", "头手防护", "现场辅材"]]
};

const additions = [
  [13, "电线电缆", "低烟无卤阻燃电线 WDZ-BYJ 2.5", "MAT-EL-21625", "2.5 mm² · 100米/卷", "国标 GB/T", "自有现货", "江苏远航线缆制造有限公司", 3, 1, "卷", 298, 285, 72, "assets/prod_cable.jpg"],
  [14, "低压配电", "双极漏电保护断路器 2P C32A", "MAT-EP-03220", "2极 · 额定32A · 30mA", "3C认证", "自有现货", "成都兴工工业品供应有限公司", 5, 5, "只", 105, null, 148, "assets/prod_breaker.jpg"],
  [15, "流体阀门", "铸铁静音止回阀 H41X-16 DN80", "MAT-VL-41880", "DN80 · PN16 · 法兰连接", "国标 GB/T", "自有现货", "温州精工流体阀门厂", 1, 1, "台", 422, null, 38, "assets/prod_valve.jpg"],
  [16, "紧固辅料", "镀锌通丝吊杆 M10×1000", "MAT-FS-10100", "M10 × 1米 · 20支/箱", "国标 GB/T", "上游铺货", "无锡高强标准件制造厂", 1, 1, "箱", 118, null, 210, "assets/prod_fastener.jpg"],
  [17, "电动工具", "工业气动棘轮扳手 1/2 英寸", "MAT-TL-28120", "12.7mm · 压力6.3bar", "企业标准", "上游铺货", "成都兴工工业品供应有限公司", 2, 1, "台", 570, null, 16, "assets/prod_grinder.jpg"],
  [18, "紧固辅料", "耐磨防滑丁腈涂层工装手套 L", "MAT-SF-19320", "L码 · 12双/包 · 干湿工况", "国标 GB/T", "一件代发", "上海安盾工业劳保用品有限公司", 5, 5, "包", 88, null, 125, "assets/prod_safety.jpg"],
  [19, "低压配电", "导轨小型断路器 DZ47 3P C25A", "MAT-EP-02530", "3极 · 额定25A · 6kA", "3C认证", "自有现货", "上海正泰配电供应链有限公司", 10, 5, "只", 48, null, 68, "assets/prod_breaker.jpg"],
  [20, "紧固辅料", "黑色高强度尼龙扎带 5×300", "MAT-FS-50300", "5 × 300 mm · 100条/包", "企业标准", "上游铺货", "成都兴工工业品供应有限公司", 2, 2, "包", 35, null, 0, "assets/prod_fastener.jpg"],
  [21, "电线电缆", "工程定尺阻燃电缆 ZC-YJV 0.6/1kV", "MAT-EL-08251", "截面 16–95 mm² · 可按盘定尺", "国标 GB/T", "自有现货", "江苏远航线缆制造有限公司", 5, 1, "卷", 2200, null, 0, "assets/prod_cable.jpg"],
  [22, "流体阀门", "耐腐蚀法兰球阀 316L 非标工况", "MAT-VL-31658", "DN50–DN200 · 按介质配阀座", "316L不锈钢", "自有现货", "温州精工流体阀门厂", 2, 1, "台", 680, null, 0, "assets/prod_valve.jpg"],
  [23, "低压配电", "成套低压配电柜与进线保护模块", "MAT-EP-08063", "按回路数、断路容量与接线要求配置", "3C认证", "上游铺货", "成都兴工工业品供应有限公司", 1, 1, "套", 3000, null, 0, "assets/prod_breaker.jpg"],
  [24, "电线电缆", "交联聚乙烯绝缘电力电缆 YJV 3×16", "MAT-EL-31610", "3×16 mm² · 100米/卷", "国标 GB/T", "自有现货", "江苏远航线缆制造有限公司", 2, 1, "卷", 1680, null, 90, "assets/prod_cable.jpg"],
  [25, "电线电缆", "消防联动耐火控制电缆 NH-KVV 4×1.5", "MAT-EL-40115", "4芯×1.5 mm² · 100米/卷", "国标 GB/T", "自有现货", "江苏远航线缆制造有限公司", 3, 1, "卷", 496, null, 126, "assets/prod_cable.jpg"],
  [26, "流体阀门", "暖通系统304不锈钢法兰平衡阀 DN80", "MAT-VL-68080", "DN80 · PN16 · 手动调节", "304不锈钢", "自有现货", "温州精工流体阀门厂", 2, 1, "台", 760, null, 52, "assets/prod_valve.jpg"],
  [27, "流体阀门", "消防给水碳钢法兰闸阀 Z41H DN100", "MAT-VL-41010", "DN100 · PN16 · 明杆结构", "国标 GB/T", "自有现货", "温州精工流体阀门厂", 2, 1, "台", 1130, null, 63, "assets/prod_valve.jpg"],
  [28, "低压配电", "三极导轨微型断路器 C32A", "MAT-EP-03325", "3极 · 额定32A · 6kA", "3C认证", "自有现货", "成都兴工工业品供应有限公司", 5, 5, "只", 66, null, 450, "assets/prod_breaker.jpg"],
  [29, "电动工具", "带防重启调速工业角磨机 150mm", "MAT-TL-15022", "1500W · 交流供电 · 带护罩", "3C认证", "自有现货", "成都兴工工业品供应有限公司", 2, 1, "台", 428, null, 83, "assets/prod_grinder.jpg"],
  [30, "紧固辅料", "热镀锌35CrMo法兰连接螺栓组件 M16", "MAT-FS-16080", "M16×80 · 螺栓配平垫及螺母", "国标 GB/T", "自有现货", "成都兴工工业品供应有限公司", 2, 1, "箱", 228, null, 180, "assets/prod_fastener.jpg"],
  [31, "紧固辅料", "配电检修防护头盔与绝缘手套组合", "MAT-SF-15021", "头盔带下颌带 · 手套 L 码", "国标 GB/T", "自有现货", "成都兴工工业品供应有限公司", 5, 5, "套", 109, null, 132, "assets/prod_safety.jpg"]
].map(([id, cat, name, code, spec, std, mode, supplier, moq, step, unit, list, agree, stock, img]) => (
  { id, cat, name, code, spec, std, mode, supplier, moq, step, unit, list, agree, stock, img }
));

function materialOf(row) {
  if (row.cat === "电线电缆") return /铠装/.test(row.name) ? "铠装" : /低烟/.test(row.name) ? "低烟阻燃" : "铜芯";
  if (row.cat === "流体阀门") return /不锈钢/.test(row.name) ? "不锈钢" : /铸铁/.test(row.name) ? "铸铁" : "碳钢";
  if (row.cat === "低压配电") return row.spec.split(" ")[0];
  if (row.cat === "电动工具") return /锂/.test(row.name) ? "锂电驱动" : /气动/.test(row.name) ? "气动" : "交流供电";
  return /帽|手套/.test(row.name) ? "头手防护" : /扎带/.test(row.name) ? "现场辅材" : "紧固件";
}

export const catalog = [...ITEMS, ...additions].map(row => {
  const material = materialOf(row);
  const cents = Math.round(row.list * 100);
  const moq = row.moq;
  const primary = { code: row.code + "-A", spec: row.spec, stock: row.stock, moq, step: row.step, add: 0, unit: row.unit };
  const skus = row.id === 1 ? [
    { ...primary, code:"SKU-YJV-304" },
    { ...primary, code:"SKU-YJV-306", spec:"3×6 + 1×4.0 mm² · 100米/卷", stock:260, add:18500 },
    { ...primary, code:"SKU-YJV-410", spec:"4×10 + 1×6.0 mm² · 100米/卷", stock:115, add:54000, moq:1, step:1 },
    { ...primary, code:"SKU-YJV-416", spec:"4×16 + 1×10 mm² · 100米/卷", stock:0, add:98000, moq:1, step:1 }
  ] : row.id === 2 ? [
    primary,
    { ...primary, code:row.code + "-B", spec:"DN65 · PN16 · 聚四氟乙烯密封", stock:102, add:5300 },
    { ...primary, code:row.code + "-C", spec:"DN80 · PN16 · 聚四氟乙烯密封", stock:24, add:9800 }
  ] : [primary];
  const brand = row.supplier.match(/(?:江苏|温州|上海|宁波|无锡|成都)(.{2})/)?.[1] ?? row.supplier.slice(0, 3);
  const region = row.supplier.slice(0, 2);
  return {
    ...row, skus, material, brand, region, supplierId:supplierIds[row.supplier] ?? "supplier-west", manufacturer:row.supplier,
    supplier:supplierIds[row.supplier] ? row.supplier : "成都兴工工业品供应有限公司",
    group:categoryData[row.cat][0], type:row.name.split(" ")[0].replace(/^国标|^工业级/g, "").slice(0, 16),
    popularity: row.stock * 2 + 35 - row.id,
    status:"selling", sellMode:[21,22,23].includes(row.id) ? "询价" : "现货",
    tiers:[{min:moq,cents},{min:50,cents:Math.round(cents*.94)},{min:200,cents:Math.round(cents*.9)}],
    agreements: row.agree == null ? {} : { "buyer-east":Math.round(row.agree * 100) }
  };
});
export const regions = { shanghai:["上海市",1800,160,300000], jiangsu:["江苏省",2300,220,350000], zhejiang:["浙江省",2600,240,400000], anhui:["安徽省",3000,260,450000] };

export function agreementFor(product, actor) {
  return actor?.end === "buyer" && Object.hasOwn(product.agreements ?? {}, actor.companyId) ? product.agreements[actor.companyId] : null;
}
export function tierOf(product, units) {
  return product.tiers.findLast(tier => units >= tier.min) ?? product.tiers[0];
}
export function unitPrice(product, sku, units, actor) {
  const agreement = agreementFor(product, actor);
  const tier = tierOf(sku.tiers?.length ? sku : product, units);
  if (sku.agreementCents != null) return sku.agreementCents;
  if (agreement != null) return agreement + sku.add;
  const rebate = product.rebate ?? (actor?.end === "buyer" && actor.companyId === "buyer-north" ? .98 : 1);
  return Math.round(tier.cents * rebate) + sku.add;
}
export function selectProducts(filters, source, actor) {
  const query = String(filters.query ?? "").trim().toLocaleLowerCase();
  const included = (list, value) => !list?.length || list.includes(value);
  const price = product => unitPrice(product, product.skus[0], product.skus[0].moq, actor);
  const result = source.filter(item => {
    const text = filters.scope === "shop" ? item.supplier : [item.name,item.code,item.spec,item.brand,item.supplier].join(" ");
    const value = price(item)/100;
    return item.status === "selling" && item.sellMode!=="询价" && (!query || text.toLocaleLowerCase().includes(query)) &&
      (!filters.cat || item.cat === filters.cat) && (!filters.group || item.group === filters.group) &&
      (!filters.type || item.type === filters.type) && (!filters.leaf || item.categoryPath?.includes(filters.leaf)) &&
      Object.entries(filters.attributes ?? {}).every(([key,value])=>!value||item.attributes?.[key]?.some(entry=>String(entry)===value)) &&
      included(filters.brand,item.brand) &&
      included(filters.standard,item.std) && included(filters.material,item.material) && included(filters.mode,item.mode) &&
      (!filters.inStock || item.skus.some(sku => sku.stock >= sku.moq)) &&
      (!filters.agreement || (item.priceVisible !== false && (agreementFor(item,actor) != null || item.skus.some(sku => sku.agreementCents != null)))) &&
      (filters.min == null && filters.max == null || item.priceVisible !== false && (filters.min == null || value >= filters.min) && (filters.max == null || value <= filters.max));
  });
  const comparators = { priceAsc:(a,b)=>price(a)-price(b), priceDesc:(a,b)=>price(b)-price(a), salesDesc:(a,b)=>b.popularity-a.popularity };
  const compare = comparators[filters.sort];
  if (filters.sort?.startsWith("price")) return result.sort((a,b)=>Number(a.priceVisible === false)-Number(b.priceVisible === false) || (a.priceVisible === false ? 0 : compare(a,b)));
  return compare ? result.sort(compare) : result;
}

function invalidQuantity(sku, qty) {
  if (!Number.isInteger(qty) || qty < sku.moq) return "至少采购 " + sku.moq + " " + sku.unit;
  if (qty > sku.stock) return "当前最多可采购 " + sku.stock + " " + sku.unit;
  if ((qty-sku.moq)%sku.step !== 0) return "从起订量 " + sku.moq + " 按 " + sku.step + " 递增";
  return "";
}
export function nextQuantity(sku, qty, delta) {
  if (sku.stock < sku.moq) return 0;
  if (delta < 0 && (!qty || qty <= sku.moq)) return 0;
  const capped = sku.moq + Math.floor((sku.stock-sku.moq)/sku.step)*sku.step;
  const offset = (qty-sku.moq)/sku.step;
  const stepIndex = delta > 0 ? Math.floor(offset)+1 : Math.ceil(offset)-1;
  return Math.min(capped, Math.max(sku.moq, sku.moq + stepIndex*sku.step));
}
export function quoteSelection(product, quantities, region, actor) {
  const errors = [];
  const valid = product.skus.flatMap(sku => {
    const qty = Number(quantities[sku.code] || 0);
    if (qty === 0) return [];
    const error = invalidQuantity(sku,qty);
    if (error) {
      errors.push({ code:sku.code, message:error });
      return [];
    }
    return [{ sku, qty }];
  });
  const units = valid.reduce((sum,row) => sum+row.qty, 0);
  const tier = tierOf(product, units);
  const lines = valid.map(({sku,qty}) => ({ code:sku.code, qty, cents:unitPrice(product,sku,units,actor) }));
  const goods = lines.reduce((sum,line) => sum+line.cents*line.qty,0);
  const saved = valid.reduce((sum,{sku,qty},i) => sum + Math.max(0,tier.cents+sku.add-lines[i].cents)*qty,0);
  const [,first,extra,free] = regions[region] ?? regions.shanghai;
  const freight = !units || goods >= free ? 0 : first + (units-1)*extra;
  return { units, lines, tier, goods, freight, saved, total:goods+freight, errors };
}
export function mergeCart(items, product, lines) {
  const next = items.map(item => ({ ...item }));
  for (const line of lines) {
    const sku = product.skus.find(row => row.code===line.code);
    if (!sku) throw Error("该规格已不可购买");
    const current = next.find(item => item.productCode===product.code&&item.skuCode===sku.code);
    const qty = (current?.qty ?? 0) + line.qty;
    const error = invalidQuantity(sku,qty);
    if (error) throw Error(error.includes("最多") ? "合并数量超过可用库存。" : error+"。");
    if (current) current.qty = qty;
    else next.push({ productCode:product.code, skuCode:sku.code, qty });
  }
  return next;
}

