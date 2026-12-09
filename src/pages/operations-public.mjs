import {buyerAddresses, locateAdmission,portalOperations} from "../domain/operations.mjs";
import {action,assetOptions,bar,buttons,check,dateInput,editable,empty,facts,form,go,grid,h,input,link,money,number,page,panel,select,status,submit,table,textarea,trail,unavailable,when} from "./operations-ui.mjs";

export const accountLink=(end,target="")=>"login.html?site=b2b&role="+encodeURIComponent(end)+(target?"&next="+encodeURIComponent(target):"");
const endOptions=[["buyer","采购商注册"],["supplier","供应商开店"]];
export function renderRegistration(ctx,local){
  const admission=local.admission;
  if(ctx.id==="lookup") return page("查询准入进度",grid(panel("申请身份核验",form("registration.lookup",grid(
    input("申请受理号","reference",local.receipt?.id??"")+input("统一社会信用代码","code","", "text",'required maxlength="18"')+
    input("登记联系电话","phone","","tel"))+bar(submit("查询进度"))))
    +(admission?panel("准入审核进度",facts([["企业名称",admission.name],["申请受理号",admission.id],["审核状态",admission.status]])+trail(admission.trail)
      +(admission.status==="已驳回"?go("registration","修正材料并重新提交","resubmit",true):admission.status==="已准入正常"?link(accountLink(admission.end),"前往登录",true):"")
    ):panel("审核步骤",facts([["初审","核验主体与联系方式"],["复审","确认营业执照和银行资质"],["开通确认","通过后系统启用对应企业账号"]])))),{back:["registration"],section:"企业准入"});
  const row=ctx.id==="resubmit"?admission:null;
  if(ctx.id==="resubmit"&&!row) return unavailable("registration");
  if(local.receipt&&ctx.id===""&&!row) return page("申请已受理",panel("审核回执",facts([["受理号",local.receipt.id],["状态",local.receipt.status]])+
    buttons(go("registration","查询审核进度","lookup",true)+go("registration","提交另一企业申请","new"))),{section:"企业准入"});
  const kind=row?.end??"buyer";
  const document=(label,name)=>input(label,name,"","file",
    (row?.[name]?"":"required ")+'accept="application/pdf,image/png,image/jpeg"')+
    (row?.[name]?'<p>当前附件：'+h(row[name])+'</p>':"");
  const body=grid(panel("企业主体及资质",grid(select("申请类型","end",endOptions,kind)+input("企业全称","name",row?.name)+
    input("统一社会信用代码","code",row?.code,"text",'required maxlength="18"')+input("法定代表人","legalName",row?.legalName)+
    input("工商注册地址","address",row?.address)+document("营业执照","license")+
    document("开户证明","bankProof")+document("纳税资质","taxProof")+'<p class="ops-byline">PDF、JPG 或 PNG，单份文件最大 512 KB。</p>'))+
    panel("联系人和结算信息",grid(input("姓名","contact",row?.contact)+input("职务","position",row?.position)+
    input("联系电话","phone",row?.phone,"tel")+input("联系邮箱","email",row?.email,"email")+
    input("对公银行户名","bankHolder",row?.bankHolder)+input("开户银行","bankName",row?.bankName)+input("对公账号","bankNumber",row?.bankNumber,"text",'required inputmode="numeric"')+
    input("登录账号","account",row?.account,"text",'required autocomplete="username"')+input(row?"更换密码（选填）":"创建密码","password","","password",
      (row?"":"required ")+'minlength="10" maxlength="64" autocomplete="new-password"'))+
    '<div data-ops-supplier-fields'+(kind==="supplier"?"":" hidden")+'>'+grid(input("公开店铺名称","shopName",row?.shopName,"text",kind==="supplier"?"required":"")+
      input("主营类目（用顿号分隔）","categories",row?.categories?.join("、"),"text",kind==="supplier"?"required":"")+
      select("供货模式","supplyCapability",["生产厂家","品牌代理","贸易批发"],row?.supplyCapability)+
      textarea("经营简介","brandNotes",row?.brandNotes,false))+'</div>'));
  return page(row?"修正企业申请":"提交企业入驻申请",form(row?"registration.update":"registration.submit",body+
    '<details><summary>企业入驻服务条款</summary><p>企业须提交真实有效的工商与收款信息。平台仅将资质用于准入审核和交易合规。审核通过后，请在经营资料发生变化时及时更新。</p></details>'+
    check("我已阅读并同意企业入驻服务条款","accepted",false)+bar(submit("提交审核")),row?.id),{
    section:"企业准入",subtitle:"审核通过后，可使用登记账号进入对应业务端。",
    tools:go("registration","查询进度","lookup")+link(accountLink(kind),"前往登录"),back:row?["registration","lookup"]:null
  });
}

const pointRoles=["owner","procurement","receiver"];
export function renderPoints(ctx,ops,local){
  const data=portalOperations(ctx.state,ctx.actor),actor=ctx.actor,balance=ctx.state.points?.[actor?.companyId]??0;
  const permitted=actor?.end==="buyer"&&pointRoles.includes(actor.role);
  const signed=actor?.end==="buyer";
  const rows=ops.redemptions.filter(row=>row.buyerId===actor?.companyId);
  if(ctx.id==="orders"){
    return page("积分兑换记录",panel("本企业兑换订单",table(["兑换单号","商品","积分","收货与运单","状态","操作"],rows.map(row=>[
      h(row.id),h(row.name)+" × "+number(row.quantity),number(row.points),
      h([row.address?.city,row.address?.address,row.carrier,row.tracking].filter(Boolean).join(" · ")),status(row.status),
      permitted&&row.status==="待发货"?action("redemption.cancel","取消并退回积分",row.id):permitted&&row.status==="待确认收货"?action("redemption.receive","确认收货",row.id):"查看状态"
    ]))),{back:["points"],section:"积分商城"});
  }
  const product=data.pointProducts.find(row=>row.id===ctx.id);
  if(product){
    const addresses=buyerAddresses(ctx.state,actor?.companyId).filter(row=>row.type==="receive");
    const controls=!signed?link(accountLink("buyer","public.html?view=points&id="+encodeURIComponent(product.id)),"登录后兑换",true):
      !permitted?empty("当前采购角色无兑换权限","请联系本企业负责人。"):
      !addresses.length?link("buyer.html?view=addresses","维护收货地址",true):
      form("redemption.create",grid(input("兑换数量","quantity",1,"number",`required min="1" max="${product.stock}" step="1"`)+
        select("收货地址","addressId",addresses.map(row=>[row.id,row.name+" · "+row.contact+" · "+row.address]),addresses.find(row=>row.default)?.id)+
        textarea("收货备注","remarks","",false))+ '<p>所需积分 <strong class="num" data-ops-points="'+product.points+'">'+number(product.points)+'</strong></p>'+
        bar(submit("确认兑换")),product.id);
    return page(product.name,grid(panel("兑换商品",'<img class="ops-cover" width="320" height="240" src="'+h(product.image)+'" alt="'+h(product.name)+'">'+
      facts([["供货企业",titleFor(data,product.supplierId)],["兑换价",number(product.points)+" 积分"],["市场参考价",money(product.referenceCents)],["可兑换库存",number(product.stock)]]))+
      panel("确认兑换",controls)),{back:["points"],section:"积分商城"});
  }
  const filters=local.filters??{};
  const categories=[...new Set(data.pointProducts.map(row=>row.category))];
  const products=data.pointProducts.filter(row=>(!filters.category||row.category===filters.category)&&(!filters.available||signed&&row.points<=balance&&row.stock>0)&&
    (!filters.range||filters.range==="low"&&row.points<=1000||filters.range==="mid"&&row.points>1000&&row.points<=5000||filters.range==="high"&&row.points>5000));
  return page("企业积分商城",
    panel("采购积分概览",facts([["可用企业积分",signed?number(balance):"登录查看"],["累计已兑换单数",signed?number(rows.filter(row=>row.status!=="已取消").length):"登录查看"],
      ["获取规则","确认收货后，每实付 1 元获 "+number(ctx.state.rules?.pointsPerYuan??1)+" 积分"]])+
      (signed?go("points","查看兑换记录","orders"):link(accountLink("buyer","public.html?view=points"),"采购商登录")))+
    panel("工业辅料与采购权益",form("filters",grid(
      select("兑换分类","category",[["","全部分类"],...categories],filters.category,"")+
      select("积分范围","range",[["","全部积分"],["low","1,000 以内"],["mid","1,001–5,000"],["high","5,000 以上"]],filters.range,"")+
      (signed?check("仅看我可兑换","available",filters.available):""))+buttons(submit("应用筛选","filter")))+
      (products.length?grid(products.map(row=>'<article class="ops-item"><img class="ops-cover" src="'+h(row.image)+'" alt="'+h(row.name)+'" width="160" height="120">'+
        '<div><p>'+h(row.category)+' · '+h(titleFor(data,row.supplierId))+'</p><h3>'+h(row.name)+'</h3><p><strong class="num">'+number(row.points)+
        ' 积分</strong> · 库存 '+number(row.stock)+'</p>'+go("points","查看并兑换",row.id,products.length===1)+'</div></article>').join("")):
        empty("无符合条件的兑换商品","请调整分类或积分范围。"))),{section:"采购权益"});
}
function titleFor(data,id){return data.publicSuppliers.find(row=>row.id===id)?.name??id;}

export function renderNews(ctx,ops,local) {
  const data=portalOperations(ctx.state,ctx.actor);
  const index=data.news.findIndex(row=>row.id===ctx.id);
  if(ctx.id&&index<0) return unavailable("news");
  if(index>=0){
    const row=data.news[index];
    const prev=data.news[index-1],next=data.news[index+1];
    return page(row.title,panel("阅读正文",`<article class="ops-article"><p class="ops-byline">${h(row.column)} · ${h(when(row.issuedAt))} · 韬沃科技 · ${number(row.reads)} 次阅读</p>
      ${row.cover?'<img class="ops-cover" width="320" height="180" src="'+h(row.cover)+'" alt="">':""}<p><strong>${h(row.summary)}</strong></p>
      ${row.body.split("\n").map(line=>`<p>${h(line)}</p>`).join("")}</article>`+
      bar((row.category?link("index.html?category="+encodeURIComponent(row.category)+"#catalog","选购"+row.category,true):"")+
        (prev?go("news","上一篇",prev.id):"")+(next?go("news","下一篇",next.id):""))),{back:["news"],section:row.column});
  }
  const filters=local.filters??{};
  const needle=(filters.keyword??"").trim().toLowerCase();
  const rows=data.news.filter(row=>(!filters.editorialCategory||row.editorialCategory===filters.editorialCategory)&&
    (!filters.column||row.column===filters.column)&&(!filters.tag||row.tags.includes(filters.tag))&&
    (!needle||(row.title+" "+row.summary).toLowerCase().includes(needle)));
  return page("行情资讯与平台公告",panel("资讯频道",form("filters",grid(input("标题 / 摘要","keyword",filters.keyword,"search","")+
    select("资讯分类","editorialCategory",[["","全部资讯分类"],...data.editorial.map(group=>[group.id,group.name+"（"+group.count+"）"])],filters.editorialCategory,"")+
    select("栏目","column",[["","全部栏目"],...data.editorial.flatMap(group=>group.columns.map(column=>column.name))],filters.column,"")+
    select("标签","tag",[["","全部标签"],...ops.tags],filters.tag,""))+buttons(submit("搜索资讯","filter")))+
    (rows.length?rows.map(row=>'<article class="ops-news-row">'+(row.cover?'<img class="ops-cover" src="'+h(row.cover)+'" alt="" width="126" height="80">':"")+
      '<div><p>'+h(row.column)+' · '+h(row.tags.join(" / "))+'</p><h3>'+go("news",row.title,row.id)+'</h3><p>'+h(row.summary)+'</p><p>'+
      h(when(row.issuedAt))+' · '+number(row.reads)+' 次阅读</p></div></article>').join(""):empty("暂无匹配资讯","请更换检索关键词或栏目。"))),
    {section:"采购商城"});
}
