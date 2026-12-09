import {initializeOperations} from "./domain/operations-state.mjs";
import {prepareCatalogState} from "./domain/catalog.mjs";
import {catalog} from "./domain/product-data.mjs";
import {directoryActors,getDirectory} from "./app/accounts.mjs";
import {executeRfq} from "./domain/rfq.mjs";
import {seedTrade} from "./seed-trade.mjs";
import {seedGovernance} from "./seed-governance.mjs";
const day=86_400_000;
const findActor=id=>directoryActors.find(actor=>actor.id===id);

export function createInitialState(now=Date.now()) {
  const directory=getDirectory();
  const state={
    version:3, inquiries:[], quotes:[], orders:[],
    accounts:directoryActors,
    suppliers:directory.suppliers,
    buyers:directory.buyers,
    contractTemplates:Object.fromEntries(directory.suppliers.map(company=>[company.id,{
      name:"产品购销合同", terms:"供方依约交货。需方收货后七日内提出质量异议。争议先由双方协商解决。",
      stampName:company.name+"合同专用章", stampEnabled:true
    }])),
    rules:{quoteApproval:2}, carts:{}, catalogProducts:structuredClone(catalog), scenario:"normal"
  };
  const buyer=findActor("buy-east");
  const newInquiry=(actor,attributes,time)=>{
    const draft=executeRfq(state,actor,{type:"rfq.save",...attributes},time);
    return executeRfq(state,actor,{type:"rfq.publish",rfqId:draft.id},time);
  };
  const inquiry=newInquiry(buyer,{
    title:"松江智造园配电及管路配件采购",mode:"public",
    deadlineAt:now+3*day,deliveryAt:now+12*day,tax:"含 13% 增值税专票",
    contact:buyer.name,phone:"10000000001",address:"上海市松江区智造产业园收货台",
    notes:"到货前联系收货台，随货附出厂检验单。",
    lines:[
      {name:"国标阻燃铜芯电力电缆",spec:"ZC-YJV 0.6/1 kV · 4×25+1×16 mm²",qty:20,unit:"卷"},
      {name:"不锈钢法兰浮动球阀",spec:"Q41F-16P · DN50",qty:56,unit:"台"}
    ]
  },now-40*60_000);
  const offers=[
    {key:"east",prices:[168000,23857],days:[3,4],score:4.9,expires:now+4*day},
    {key:"south",prices:[124000,31600],days:[4,2],score:4.7,expires:now+5*day},
    {key:"west",prices:[149800,22500],days:[6,4],score:4.5,expires:now-5*60_000}
  ];
  for (const offer of offers) {
    const supplier=findActor("manager-"+offer.key);
    const salesperson={...findActor("sales-"+offer.key),score:offer.score};
    const submittedAt=now-20*60_000;
    executeRfq(state,supplier,{type:"rfq.assign",rfqId:inquiry.id,salesId:salesperson.id},submittedAt);
    const quote=executeRfq(state,salesperson,{
      type:"quote.save",rfqId:inquiry.id,validUntil:offer.expires,warrantyMonths:12,
      notes:"含税发货，随货附检验单。",
      lines:inquiry.lines.map((item,index)=>({
        lineId:item.id,unitPrice:offer.prices[index],leadDays:offer.days[index],moq:index===0 ? 2 : 5,
        remark:index===0 ? "标准盘卷" : "法兰端面保护"
      }))
    },submittedAt);
    executeRfq(state,salesperson,{type:"quote.submit",rfqId:inquiry.id,quoteId:quote.id},submittedAt);
  }
  newInquiry(buyer,{
    title:"检修线三相断路器定向补采",mode:"directed",supplierIds:["supplier-west"],
    deadlineAt:now+2*day,deliveryAt:now+8*day,tax:"含运费到厂",
    contact:buyer.name,phone:"10000000001",address:"上海市松江区智造产业园收货台",
    lines:[{name:"高分断小型断路器",spec:"3P · D63A",qty:24,unit:"只"}]
  },now-50*60_000);
  const north=findActor("buy-north");
  newInquiry(north,{
    title:"设备维保紧固件采购",mode:"public",deadlineAt:now+5*day,deliveryAt:now+15*day,
    tax:"含 13% 增值税专票",contact:north.name,phone:"10000000002",
    address:"天津市滨海新区机电设备仓库",
    lines:[{name:"合金钢内六角螺栓",spec:"DIN 912 · M12×50",qty:30,unit:"盒"}]
  },now-6*60_000);
  initializeOperations(state,now);
  prepareCatalogState(state);
  seedTrade(state,now);
  seedGovernance(state,now);
  return state;
}
export function migrateInitialState(state) {
  state.catalogProducts ??= structuredClone(catalog);
  if ((state.version??1)<3) {
    const existing=new Set(state.catalogProducts.map(item=>item.code));
    state.catalogProducts.push(...structuredClone(catalog.filter(item=>item.id>=21&&!existing.has(item.code))));
    state.version=3;
  }
  initializeOperations(state);
  prepareCatalogState(state);
  return state;
}
