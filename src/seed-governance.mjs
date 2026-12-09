import {directoryActors} from "./app/accounts.mjs";
import {executeCatalog,prepareCatalogState} from "./domain/catalog.mjs";
import {DAY,executeOperations,initializeOperations,recordOperationEvent} from "./domain/operations.mjs";

const actor=id=>directoryActors.find(record=>record.id===id);
const minute=60_000;

function onboardingDocument(title,code){
  const content="BT /F1 18 Tf 52 750 Td ("+title+") Tj 0 -32 Td ("+code+") Tj ET";
  const objects=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length "+content.length+" >>\nstream\n"+content+"\nendstream"
  ];
  let pdf="%PDF-1.4\n";
  const offsets=objects.map((body,index)=>{
    const offset=pdf.length;
    pdf+=(index+1)+" 0 obj\n"+body+"\nendobj\n";
    return offset;
  });
  const xref=pdf.length;
  pdf+="xref\n0 6\n0000000000 65535 f \n"+
    offsets.map(offset=>String(offset).padStart(10,"0")+" 00000 n \n").join("")+
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  return {type:"application/pdf",base64:btoa(pdf)};
}

function admission(state,record,at){
  const {name,code}=record;
  if(state.operations.admissions.some(row=>row.code===code)||state.operations.companies.some(row=>row.code===code)) return null;
  return executeOperations(state,null,{
    type:"registration.submit",accepted:true,password:crypto.randomUUID(),legalName:record.contact,
    license:"营业执照及经营资料.pdf",bankProof:"企业账户登记.pdf",taxProof:"企业纳税登记.pdf",
    bankName:"中国银行企业服务中心",bankHolder:name,
    documents:{
      license:onboardingDocument("Company onboarding record",code),
      bankProof:onboardingDocument("Company bank registration record",code),
      taxProof:onboardingDocument("Company tax registration record",code)
    },...record
  },at);
}

function seedApplications(state,now,platform){
  admission(state,{
    end:"buyer",name:"嘉岚工程设备服务有限公司",code:"91330401MA07JL230Q",account:"jialan.purchase",
    contact:"苏婉宁",phone:"10000000021",email:"jialan-purchase@taowokeji.cn",bankNumber:"0000090172026121",
    address:"浙江省嘉兴市南湖区南湖工业服务园",position:"供应链主管"
  },now-27*minute);
  const supply=admission(state,{
    end:"supplier",name:"宁波启浦电气设备有限公司",code:"91330206MA08QP610U",account:"qipu.supply",
    contact:"陆远山",phone:"10000000022",email:"qipu-supply@taowokeji.cn",bankNumber:"0000090172026122",
    address:"浙江省宁波市北仑区临港工业园",position:"经营负责人",shopName:"启浦工业配电",
    categories:"低压配电、紧固辅料",brandNotes:"提供工业成套配电及设备检修用品。",supplyCapability:"宁波仓常备配电件，支持区域拼单配送。"
  },now-80*minute);
  if(supply) executeOperations(state,platform,{
    type:"admission.review",id:supply.id,passed:true,expectedStatus:"待平台初审",reason:"营业资质齐全，进入工商复审。"
  },now-41*minute);
}

function seedProduct(state,item,now){
  const seller=actor(item.owner);
  const material=state.catalogMaterials.find(row=>row.supplierId===seller.companyId&&row.approved&&row.unit===item.unit);
  const currentBrand=state.catalogBrands.find(row=>row.supplierId===seller.companyId&&row.status==="已通过");
  if(!material||!currentBrand) return;
  if(!state.catalogProducts.some(row=>row.code===item.code)){
    executeCatalog(state,seller,{
      type:"catalog.merchandise.save",code:item.code,name:item.name,categoryId:material.categoryId,brandId:currentBrand.id,
      mode:"自有现货",sellMode:"现货",submit:true,img:item.image,detail:item.detail,skus:[{
        code:item.code+"-A",spec:item.spec,materialCode:material.code,moq:2,step:2,stock:item.stock,weight:item.weight,
        tiers:[{min:2,max:19,price:item.prices[0]},{min:20,max:79,price:item.prices[1]},{min:80,price:item.prices[2]}]
      }]
    },now);
  }
  if(!state.catalogBrands.some(row=>row.supplierId===seller.companyId&&row.name===item.brand)){
    executeCatalog(state,seller,{
      type:"catalog.brand.save",name:item.brand,document:item.brandEvidence,logo:item.image
    },now-30*minute);
  }
}

function seedCooperation(state,now){
  const ops=state.operations;
  const east=actor("admin-east");
  const north=actor("owner-north");
  const south=actor("admin-south");
  const eastBuyer=actor("owner-east");
  const invite=(from,to,notes,at,extra={})=>{
    if(ops.relationships.some(row=>
      row.supplierId===(from.end==="supplier"?from.companyId:to.companyId)&&row.buyerId===(from.end==="buyer"?from.companyId:to.companyId)
    )) return null;
    return executeOperations(state,from,{type:"relationship.invite",partnerId:to.companyId,contact:from.name,reason:notes,...extra},at);
  };
  const partner=invite(east,north,"北方项目维保集采协议，双方按项目周期滚动备货。",now-5*DAY,{tier:"长期协作",discountBps:9800});
  if(partner){
    executeOperations(state,north,{type:"relationship.reply",id:partner.id,passed:true},now-4*DAY);
    executeOperations(state,east,{type:"relationship.visit",id:partner.id,reason:"核对设备库签收地址，确认按验收批次归档质保记录。"},now-2*DAY);
  }
  invite(south,eastBuyer,"松江园区管路改造项目拟纳入重点供货范围，支持阀门批次追溯。",now-2*DAY,{tier:"项目合作",discountBps:9700});
  invite(eastBuyer,east,"申请签订配电耗材年度供货协议，按月核对到货与开票台账。",now-44*minute);
}

function seedSupplierSettings(state,now){
  const sources=[
    ["admin-east","江南启程电工材料有限公司","91320509MA08QC365W","电线电缆","谢景舟","10000000023","江苏省苏州市吴江区配电材料产业园"],
    ["admin-south","台州启恒流体装备有限公司","91331003MA08QH361L","流体阀门","顾锦然","10000000024","浙江省台州市黄岩区机电产业园"],
    ["admin-west","绵阳恒睿工业配件有限公司","91510703MA08HR360H","紧固辅料","罗远峰","10000000025","四川省绵阳市高新区装配工业园"]
  ];
  for(const [owner,name,creditCode,mainCategory,contact,phone,business] of sources){
    const seller=actor(owner);
    if(state.catalogUpstream.some(row=>row.supplierId===seller.companyId&&row.creditCode===creditCode)) continue;
    const source=executeCatalog(state,seller,{
      type:"catalog.upstream.save",name,creditCode,mainCategory,contact,phone,business,
      mode:"源头直采进货",document:"营业登记及质检资料已归档，按批次提供出厂质量记录。",settlement:"按单结算"
    },now-5*DAY);
    executeCatalog(state,seller,{type:"catalog.upstream.approve",id:source.id},now-4*DAY);
  }
}

export function seedGovernance(state,now){
  const ops=initializeOperations(state,now);
  prepareCatalogState(state);
  const platform=actor("platform-admin");
  seedApplications(state,now,platform);
  seedProduct(state,{
    owner:"admin-east",code:"TW-EL-75016",name:"低烟无卤柔性动力电缆 WDZ-YJY 5×16",unit:"卷",image:"assets/prod_cable.jpg",
    detail:"用于设备配电支路与成套控制柜布线。绕线分段有规格标牌，随货附材料合格记录。",
    spec:"5 芯 × 16 mm² · 100 米/卷",stock:64,weight:52,prices:["1568.00","1500.00","1450.00"],
    brand:"远航智缆",brandEvidence:"商标登记号 YH-75016，核对线缆品类与使用授权。"
  },now-38*minute);
  seedProduct(state,{
    owner:"admin-south",code:"TW-VL-82100",name:"双向密封对夹蝶阀 D71X DN100",unit:"台",image:"assets/prod_valve.jpg",
    detail:"面向循环水管路和工业冷却回路，支持逐台核对压力等级、阀体规格与安装孔距。",
    spec:"DN100 · PN16 · 球墨铸铁阀体",stock:48,weight:11,prices:["565.00","538.00","512.00"],
    brand:"精工流川",brandEvidence:"商标登记号 JG-82100，核对管路设备品牌授权及声明。"
  },now-88*minute);
  seedCooperation(state,now);
  seedSupplierSettings(state,now);

  if(!state.promotions.some(row=>row.title==="年末配电项目备货券")){
    executeOperations(state,actor("admin-east"),{
      type:"promotion.save",kind:"coupon",title:"年末配电项目备货券",thresholdCents:500_000,
      discountCents:20_000,quantity:60,validFrom:now,validUntil:now+14*DAY,submit:true,
      notes:"面向新建工程项目，采购满 5,000 元抵扣 200 元。"
    },now-53*minute);
  }
  if(!ops.ads.some(row=>row.title==="冬季检修备货指南")){
    executeOperations(state,platform,{
      type:"content.ad",title:"冬季检修备货指南",slot:"资讯频道侧栏",path:"assets/prod_safety.jpg",
      target:"public.html?view=news&id=news-copper",validFrom:now-DAY,validUntil:now+9*DAY,active:true
    },now-2*DAY);
  }
  const inquiry=state.inquiries?.find(row=>row.companyId==="buyer-east"&&row.mode==="public");
  const quote=state.quotes?.find(row=>row.rfqId===inquiry?.id&&row.companyId==="supplier-east");
  if(inquiry&&quote){
    recordOperationEvent(state,actor("sales-east"),{type:"quote.submit",rfqId:inquiry.id},{
      id:quote.id,rfqId:inquiry.id
    },now-20*minute);
  }
}
