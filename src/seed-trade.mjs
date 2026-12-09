import {executeTrade} from "./domain/trade.mjs";
import {executeRfq} from "./domain/rfq.mjs";

const minute=60_000;

function historicalTime(now,daysAgo,hour) {
  const date=new Date(now);
  date.setDate(date.getDate()-daysAgo);
  date.setHours(hour,0,0,0);
  return date.getTime();
}

function seedQuotedOrder(state,actor,now,sameDay) {
  const purchaser=actor("buy-east");
  const buyerAddress=state.operations.addresses.find(row=>row.companyId===purchaser.companyId&&row.type==="receive"&&row.default);
  const rfq=(who,type,fields,minutes)=>executeRfq(state,who,{type,...fields},sameDay(minutes));
  const draft=rfq(purchaser,"rfq.save",{
    title:"华东项目机房耐火控制电缆采购",mode:"directed",supplierIds:["supplier-east"],
    deadlineAt:historicalTime(now,-2,14),deliveryAt:historicalTime(now,-6,14),
    tax:"含增值税专票",contact:buyerAddress.contact,phone:buyerAddress.phone,
    address:[buyerAddress.province,buyerAddress.district,buyerAddress.address].join(" "),
    lines:[{name:"耐火低烟无卤阻燃控制电缆 WDZN-KVV",spec:"7芯×1.5 mm² · 100米/卷",qty:14,unit:"卷"}],
    notes:"动力分区布线，配套提供耐火等级检测资料。"
  },57);
  const inquiry=rfq(purchaser,"rfq.publish",{rfqId:draft.id},56);
  const sales=actor("sales-east");
  rfq(actor("manager-east"),"rfq.assign",{rfqId:inquiry.id,salesId:sales.id},53);
  const quote=rfq(sales,"quote.save",{
    rfqId:inquiry.id,validUntil:historicalTime(now,-4,18),warrantyMonths:18,
    lines:[{lineId:inquiry.lines[0].id,unitPrice:52_380,leadDays:3,moq:4,remark:"原厂标准盘卷"}]
  },49);
  rfq(sales,"quote.submit",{rfqId:inquiry.id,quoteId:quote.id},48);
  rfq(purchaser,"award.submit",{rfqId:inquiry.id,mode:"whole",reason:"供应等级、导体规格和承诺交期符合项目要求。",
    choices:[{lineId:inquiry.lines[0].id,quoteId:quote.id}]},44);
  rfq(actor("approve-east-1"),"award.approve",{rfqId:inquiry.id,reason:"已复核规格与采购预算。"},41);
  rfq(actor("approve-east-2"),"award.approve",{rfqId:inquiry.id,reason:"同意按有效报价转入合同。"},38);
  rfq(purchaser,"award.convert",{rfqId:inquiry.id,invoiceTitle:purchaser.companyName,useContract:true},36);
}

export function seedTrade(state,now) {
  const actor=id=>state.accounts.find(row=>row.id===id);
  const east=actor("owner-east"),north=actor("owner-north"),purchaser=actor("buy-east");
  const seller=actor("admin-east"),platform=actor("platform-finance");
  const products=new Map(state.catalogProducts.map(row=>[row.code,row]));
  const sameDay=minutesAgo=>Math.max(historicalTime(now,0,0),now-minutesAgo*minute);
  const run=(who,type,fields,at)=>executeTrade(state,who,{type:"trade."+type,...fields},at);
  const forOrder=(who,type,order,at,fields={})=>run(who,type,{orderId:order.id,...fields},at);

  function requestCredit(who,region,amount,stages,when,reason) {
    const record=run(who,"credit.apply",{supplierId:"supplier-"+region,amount,days:45,
      reason,annualRevenue:"3200",monthlyPurchases:"24.5",guarantee:"经核验的框架采购协议及近三月回款记录"},when);
    for(const [index,role] of ["sales","manager","admin"].slice(0,stages).entries()){
      run(actor(role+"-"+region),"credit.review",{id:record.id,passed:true},when+(index+1)*minute);
    }
    return record;
  }

  requestCredit(east,"east",20_000_000,3,historicalTime(now,6,8),"松江施工配套物料季度备库");
  requestCredit(east,"south",12_000_000,3,historicalTime(now,5,8),"生产管路检修及改造备件采购");
  requestCredit(east,"west",8_000_000,0,sameDay(27),"项目机电工具和工厂防护用品集采");
  requestCredit(north,"east",9_000_000,1,historicalTime(now,2,10),"华北仓电缆按月补货");
  requestCredit(north,"west",6_500_000,2,historicalTime(now,1,10),"维保工单配套附件及工具");

  function checkout(who,code,qty,note,at,options={}) {
    const product=products.get(code);
    const {deputy=false,...details}=options;
    const [order]=run(who,deputy?"deputy":"checkout",{mode:"direct",items:[{productCode:code,skuCode:product.skus[0].code,qty}],
      note,invoiceTitle:(deputy?east:who).companyName,...details},at);
    return order;
  }
  const historicalOrders=[
    {buyer:east,code:"MAT-EL-20481",qty:12,note:"产线扩容首批动力电缆",hour:9},
    {buyer:north,code:"MAT-EL-21625",qty:3,note:"检修库阻燃线补货",hour:14},
    {buyer:east,code:"MAT-VL-34380",qty:6,note:"冷却水系统改造阀组",hour:10},
    {buyer:east,code:"MAT-EP-06330",qty:40,note:"配电柜断路保护备库",hour:15},
    {buyer:east,code:"MAT-EL-31610",qty:8,note:"自动化车间改造动力干线",hour:9,payment:"credit"},
    {buyer:east,code:"MAT-VL-41065",qty:8,note:"循环水主管过滤备件",hour:13,payment:"credit"}
  ];
  const currentCycle=state.rules.clearingDays;
  const paid=historicalOrders.map(({buyer,code,qty,note,hour,payment},index)=>{
    const created=historicalTime(now,historicalOrders.length-index,hour);
    const order=checkout(buyer,code,qty,note,created,{payment});
    forOrder(buyer,"pay",order,created+16*minute);
    const supplier=actor("admin-"+order.supplierId.split("-").at(-1));
    const carrier=["顺丰速运","德邦物流","京东物流"][index%3];
    forOrder(supplier,"ship",order,created+67*minute,{carrier,tracking:"HB"+String(72826093108+index)});
    // The earliest cleared consignments were contracted on a three-day clearing cycle.
    if(index<2) state.rules.clearingDays=3;
    forOrder(buyer,"receive",order,created+142*minute);
    state.rules.clearingDays=currentCycle;
    return order;
  });
  const firstBatch=run(platform,"settle.create",{supplierId:seller.companyId,orderIds:[paid[0].id]},historicalTime(now,2,15));
  run(seller,"settle.confirm",{id:firstBatch.id},historicalTime(now,1,11));
  run(platform,"settle.transfer",{id:firstBatch.id},historicalTime(now,1,14));
  run(platform,"settle.create",{supplierId:seller.companyId,orderIds:[paid[1].id]},sameDay(28));
  run(seller,"withdraw.apply",{amount:280_000,bank:"商业银行苏州工业园区支行",
    account:"100000001627804",beneficiary:seller.companyName,memo:"项目交付阶段回款"},sameDay(18));
  run(east,"wallet.topup",{amount:600_000,reference:"BC202612080019"},sameDay(13));

  const bill=state.trade.bills.find(row=>row.orderId===paid[4].id);
  run(east,"bill.balance",{id:bill.id,amount:150_000},sameDay(31));
  const issued=forOrder(east,"invoice.request",paid[2],historicalTime(now,3,9),{
    amount:paid[2].totalCents,title:east.companyName,taxCode:"91310117MA1J2TB729"
  });
  run(actor("admin-south"),"invoice.issue",{id:issued.id,reference:"5086273108407",code:"033002600111"},historicalTime(now,2,9));
  forOrder(east,"invoice.request",paid[4],sameDay(19),{
    amount:100_000,title:east.companyName,taxCode:"91310117MA1J2TB729"
  });
  forOrder(east,"review",paid[0],historicalTime(now,4,15),{
    quality:5,delivery:5,service:4,body:"整批线盘规格一致，检测资料齐全，适合项目机房分区施工。"
  });
  forOrder(east,"review",paid[2],historicalTime(now,2,16),{
    quality:5,delivery:4,service:5,body:"阀体批次与证书可核对，供应商已提前沟通卸货安排。"
  });

  const returned=forOrder(east,"after.open",paid[0],historicalTime(now,2,12),{
    kind:"退货退款",lines:[{lineId:paid[0].lines[0].id,qty:1}],reason:"一盘电缆外护套划伤，申请退回该盘"
  });
  run(seller,"after.review",{id:returned.id,passed:true},historicalTime(now,2,14));
  run(east,"after.return",{id:returned.id,carrier:"顺丰速运",tracking:"SF623711684512"},historicalTime(now,1,10));
  run(seller,"after.inspect",{id:returned.id,passed:true},sameDay(24));
  forOrder(east,"after.open",paid[4],sameDay(12),{
    kind:"换货",lines:[{lineId:paid[4].lines[0].id,qty:1}],reason:"其中一卷外包装在运输中压坏，申请原规格换货"
  });

  checkout(purchaser,"MAT-EP-03325",20,"园区配电箱备件，需主管核对预算",sameDay(10));
  seedQuotedOrder(state,actor,now,sameDay);
  checkout(east,"MAT-VL-68080",4,"暖通支路阀组补货",sameDay(34));
  const proof=checkout(east,"MAT-EL-20519",4,"地埋改造项目补采，按银行回执核对",sameDay(41),{payment:"transfer"});
  forOrder(east,"proof",proof,sameDay(30),{reference:"B2B202612080356",memo:"对公采购付款，待平台财务核验"});
  const shipping=checkout(east,"MAT-EL-40115",9,"分站检修用耐火控制线，工作日交付",sameDay(37));
  forOrder(east,"pay",shipping,sameDay(35));
  const pickup=checkout(north,"MAT-EL-21625",6,"上海项目班组到仓自提",sameDay(31),{
    fulfillments:{"supplier-east":{fulfillment:"pickup",pickupId:"pickup-east-main"}}
  });
  forOrder(north,"pay",pickup,sameDay(29));
  const incoming=checkout(east,"MAT-FS-16080",16,"安装班组螺栓组件二批补库",sameDay(43));
  forOrder(east,"pay",incoming,sameDay(40));
  forOrder(actor("admin-west"),"ship",incoming,sameDay(32),{carrier:"德邦物流",tracking:"DB8653195001"});
  checkout(seller,"MAT-EL-20481",6,"工地零星补采，待商家审核",sameDay(9),{deputy:true,buyerId:east.companyId});
}
