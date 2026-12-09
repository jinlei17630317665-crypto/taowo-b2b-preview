import {assertCleanContent, editorialGroup, maskChannelIdentifier, paymentChannels, portalOperations} from "./operations-state.mjs";
import {entityId, guard, required, role, text} from "./trade-common.mjs";

const contentRoles=["superadmin","operator"];
const list=value=>[...new Set(String(value??"").split(/[,，、\n]+/).map(text).filter(Boolean))];
const localImage=value=>/^(assets\/)[a-zA-Z0-9_./-]+\.(png|jpe?g|webp|svg)$/i.test(value)&&!value.includes("..");
const localTarget=value=>/^(?:index|public|buyer|supplier|platform)\.html(?:[?#][^<>:"']*)?$/.test(value);
function integer(value,min,max,label){
  const parsed=Number(value);
  guard(Number.isSafeInteger(parsed)&&parsed>=min&&parsed<=max,label+"须为 "+min+" 至 "+max+" 的整数。");
  return parsed;
}
function audit(ops,actor,type,record,now){
  ops.audit.unshift({id:entityId("LJ",ops.audit,now),type,record,name:actor.name,at:now});
}
function update(rows,row){
  const old=rows.find(record=>record.id===row.id);
  if(old) Object.assign(old,row); else rows.unshift(row);
  return row;
}

export function executeContent(state,ops,actor,a,now){
  if(a.type==="news.read"){
    const record=portalOperations(state,actor).news.find(row=>row.id===a.id);
    guard(record,"资讯未发布或无查看权。");
    const row=ops.news.find(item=>item.id===a.id);
    row.reads=(row.reads??0)+1;
    return {id:row.id,reads:row.reads};
  }
  if(!/^(news|content|decor|policy|dictionary|brand|pointproduct)\./.test(a.type)) return undefined;
  guard(role(actor,"platform",contentRoles),"当前角色没有平台配置权限。");
  if(/^(policy|dictionary|brand)\./.test(a.type)) guard(actor.role==="superadmin","仅平台超级管理员可更改系统规则。");
  if(a.type==="news.save"){
    guard(["article","announcement"].includes(a.kind),"请选择资讯或公告。");
    guard(["草稿","已发布","已下线"].includes(a.status),"请选择有效发布状态。");
    const prior=ops.news.find(row=>row.id===a.id);
    if(a.id) guard(prior,"资讯记录不存在。");
    const title=required(a.title,"标题"), summary=required(a.summary,"摘要"), body=required(a.body,"正文");
    assertCleanContent(state,[title,summary,body].join(" "));
    guard(ops.columns.includes(a.column),"请选择已存在的栏目。");
    if(a.editorialCategory) guard(editorialGroup(ops,a.column)===a.editorialCategory,"所选栏目不属于该资讯分类。");
    const tags=list(a.tags);
    guard(tags.every(tag=>ops.tags.includes(tag)),"请选择已维护的内容标签。");
    const audience=a.kind==="announcement"?a.audience:"public";
    guard(["all","public","buyer","supplier"].includes(audience),"请选择有效受众。");
    const cover=text(a.cover);
    guard(!cover||localImage(cover)&&ops.assets.some(row=>row.path===cover),"请选择图库图片。");
    const row=update(ops.news,{id:prior?.id??entityId("ZX",ops.news,now),kind:a.kind,title,summary,body,column:a.column,tags,audience,cover,
      category:text(a.category),pinned:Boolean(a.pinned),status:a.status,issuedAt:prior?.issuedAt??now,updatedAt:now,reads:prior?.reads??0});
    audit(ops,actor,a.type,row.id,now);
    return row;
  }
  if(a.type==="content.taxonomy"){
    const tree=ops.editorial;
    if(a.kind==="category"){
      const row=tree.categories.find(value=>value.id===a.id);
      if(a.id) guard(row,"资讯分类不存在。");
      if(a.remove){
        guard(row&&tree.categories.length>1&&!ops.columns.some(name=>editorialGroup(ops,name)===row.id),"请先迁移栏目并保留至少一个资讯分类。");
        tree.categories=tree.categories.filter(value=>value.id!==row.id);
        audit(ops,actor,a.type,row.name,now);
        return {id:row.id};
      }
      const name=required(a.name,"资讯分类名称"), sort=integer(a.sort??100,0,9999,"排序");
      assertCleanContent(state,name);
      guard(!tree.categories.some(value=>value.name===name&&value!==row),"资讯分类名称不可重复。");
      const saved=update(tree.categories,{id:row?.id??entityId("FL",tree.categories,now),name,sort});
      audit(ops,actor,a.type,name,now);
      return saved;
    }
    const targets={column:"columns",tag:"tags"};
    guard(targets[a.kind],"请选择栏目或标签。");
    const target=targets[a.kind], name=required(a.name,"栏目或标签名称");
    if(a.remove) {
      guard(!ops.news.some(row=>row.status==="已发布"&&(a.kind==="column"?row.column===name:(row.tags??[]).includes(name))),"已有已发布资讯使用该名称，不能移除。");
      ops[target]=ops[target].filter(value=>value!==name);
      if(a.kind==="column") delete tree.columns[name];
    }else{
      assertCleanContent(state,name);
      guard(!["__proto__","constructor","prototype"].includes(name),"名称不能用于字典项。");
      if(a.kind==="column"){
        const editing=text(a.priorName);
        const categoryId=a.categoryId||tree.categories[0]?.id;
        guard(tree.categories.some(value=>value.id===categoryId),"请选择栏目所属资讯分类。");
        const sort=integer(a.sort??100,0,9999,"排序");
        guard(!editing||ops.columns.includes(editing),"待修改栏目不存在。");
        guard(!ops.columns.includes(name)||editing===name,"栏目名称不可重复。");
        if(editing&&editing!==name){
          ops.columns=ops.columns.map(value=>value===editing?name:value);
          for(const row of ops.news) if(row.column===editing) row.column=name;
          delete tree.columns[editing];
        }else if(!editing) ops.columns.push(name);
        tree.columns[name]={categoryId,sort};
      }else{
        guard(!ops[target].includes(name),"标签名称不可重复。");
        ops[target].push(name);
      }
    }
    audit(ops,actor,a.type,name,now);
    return {id:name};
  }
  if(a.type==="content.asset"){
    const path=required(a.path,"素材路径");
    guard(localImage(path),"素材路径须指向 assets 下的站内图片。");
    const asset=update(ops.assets,{id:a.id||entityId("TK",ops.assets,now),title:required(a.title,"素材名称"),path});
    audit(ops,actor,a.type,asset.id,now);
    return asset;
  }
  if(a.type==="content.ad"){
    const nowEnd=Number(a.validUntil), nowStart=Number(a.validFrom);
    const path=required(a.path,"广告图片");
    const target=required(a.target,"站内跳转目标");
    guard(localImage(path)&&ops.assets.some(row=>row.path===path)&&localTarget(target),"请选择图库图片和站内跳转目标。");
    guard(Number.isFinite(nowEnd)&&Number.isFinite(nowStart)&&nowEnd>nowStart,"广告起止日期有误。");
    const ads=update(ops.ads,{id:a.id||entityId("AD",ops.ads,now),title:required(a.title,"广告名称"),
      slot:required(a.slot,"投放位置"),path,target,validFrom:nowStart,validUntil:nowEnd,active:Boolean(a.active)});
    audit(ops,actor,a.type,ads.id,now);
    return ads;
  }
  if(a.type==="content.seo"){
    const channel=required(a.channel,"频道");
    guard(["home","catalog","news","points"].includes(channel),"频道不在维护范围内。");
    const title=required(a.title,"网页标题"), keywords=required(a.keywords,"关键词"), description=required(a.description,"页面摘要");
    assertCleanContent(state,[title,keywords,description].join(" "));
    ops.seo[channel]={title,keywords,description};
    audit(ops,actor,a.type,channel,now);
    return {id:channel};
  }
  if(a.type==="decor.save"){
    const bannerTitle=required(a.bannerTitle,"门户主标题"),bannerSubtitle=required(a.bannerSubtitle,"门户副标题");
    const bannerImage=required(a.bannerImage,"门户横幅素材");
    guard(localImage(bannerImage)&&ops.assets.some(row=>row.path===bannerImage),"请从图库选择横幅图片。");
    const hotWords=list(a.hotWords),headlineNav=list(a.headlineNav),categoryOrder=list(a.categoryOrder),guarantees=list(a.guarantees);
    guard(hotWords.length&&hotWords.length<=12&&headlineNav.length&&headlineNav.length<=8&&categoryOrder.length&&guarantees.length,"请核对导航、热词、保证服务和类目顺序。");
    assertCleanContent(state,[bannerTitle,bannerSubtitle,...hotWords,...headlineNav,...categoryOrder,...guarantees].join(" "));
    Object.assign(ops.decor,{bannerTitle,bannerSubtitle,bannerImage,hotWords,headlineNav,categoryOrder,guarantees,hideHotline:Boolean(a.hideHotline)});
    const homeBanner=ops.decor.banners?.find(row=>row.id==="home-hero");
    if(homeBanner) Object.assign(homeBanner,{title:bannerTitle,subtitle:bannerSubtitle,image:bannerImage});
    ops.decor.hiddenFloors=list(a.hiddenFloors);
    audit(ops,actor,a.type,"商城首页",now);
    return {id:"home"};
  }
  if(a.type==="decor.banner"){
    const config=ops.decor;
    const records=config.banners??=[];
    const original={id:"home-hero",title:config.bannerTitle,subtitle:config.bannerSubtitle,image:config.bannerImage,link:"index.html#catalogResults",active:true,sort:0};
    if (!records.some(row=>row.id===original.id)) records.push(original);
    const current=records.find(row=>row.id===a.id);
    if(a.id) guard(current,"横幅记录不存在。");
    const active=Boolean(a.active);
    guard(active||records.some(row=>row.active&&row.id!==a.id),"商城必须保留至少一张可见横幅。");
    const title=required(a.title,"横幅标题");
    const subtitle=required(a.subtitle,"横幅副标题");
    const target=required(a.link,"跳转页面");
    assertCleanContent(state,title+" "+subtitle);
    guard(localTarget(target),"横幅链接须使用站内页面。");
    guard(localImage(a.image)&&ops.assets.some(row=>row.path===a.image),"请从图库选择横幅图片。");
    const row=update(records,{id:current?.id??entityId("WF",records,now),title,subtitle,link:target,image:a.image,active,
      sort:integer(a.sort??0,0,999,"排序")});
    if(row.id==="home-hero") Object.assign(config,{bannerTitle:title,bannerSubtitle:subtitle,bannerImage:a.image});
    audit(ops,actor,a.type,row.id,now);
    return row;
  }
  if(a.type==="decor.template"){
    const current=ops.decor.templates.find(row=>row.id===a.id);
    if(a.id) guard(current,"模板不存在。");
    const name=required(a.name,"模板名称");
    assertCleanContent(state,name);
    guard(a.active||!current?.default,"请先另设一个启用的默认模板。");
    guard(!a.default||a.active,"默认模板须保持启用。");
    if(a.default) for(const row of ops.decor.templates) row.default=false;
    const row=update(ops.decor.templates,{id:current?.id??entityId("MB",ops.decor.templates,now),name,active:Boolean(a.active),
      default:Boolean(a.default),layout:a.layout==="showcase"?"showcase":"precise"});
    audit(ops,actor,a.type,row.id,now);
    return row;
  }
  if(a.type==="policy.save"){
    const next={};
    for(const [key,label,max] of [["unpaidHours","未付取消小时",720],["receiveDays","自动收货日",90],["afterSalesDays","售后申请天数",120],
      ["clearingDays","结算账期天数",120],["pointsPerYuan","每元积分",1000],["pointClearingCents","单积分结算分值",100],["commissionBps","默认佣金基点",3000]]) {
      next[key]=integer(a[key],["commissionBps","pointsPerYuan"].includes(key)?0:1,max,label);
    }
    for(const key of ["platformCollect","directCollect","creditEnabled"]) next[key]=Boolean(a[key]);
    guard(next.platformCollect||next.directCollect||next.creditEnabled,"至少保留一种交易收款方式。");
    Object.assign(state.rules,next);
    audit(ops,actor,a.type,"交易规则",now);
    return {id:"rules"};
  }
  if(a.type==="policy.permissions"){
    const key=required(a.role,"岗位角色");
    const allowed={buyer:["finance","procurement","approver1","approver2","receiver","legal"],supplier:["manager","sales","warehouse","clerk","finance"],platform:["finance","operator"]};
    const end=a.end??Object.keys(allowed).find(item=>allowed[item].includes(key));
    guard(allowed[end]?.includes(key),"不支持覆盖该业务端的岗位。");
    (ops.rolePermissions[end]??={})[key]=list(a.permissions).filter(value=>/^[a-z][a-z-]{1,29}$/.test(value));
    audit(ops,actor,a.type,end+"/"+key,now);
    return {id:key};
  }
  if(a.type==="policy.channel"){
    guard(Object.hasOwn(paymentChannels,a.channel),"请选择已支持的收款通道。");
    const last=state.rules.paymentChannels?.[a.channel];
    const identifier=text(a.identifier);
    guard(a.clear===true||/^[A-Z0-9][A-Z0-9-]{5,31}$/i.test(identifier),"机构号须为 6 至 32 位字母、数字或短横线。");
    guard(!(a.clear&&identifier),"清除机构号和设置新机构号只能选择一项。");
    const current={identifier:a.clear?"":identifier.toUpperCase(),updatedAt:now};
    (state.rules.paymentChannels??={})[a.channel]=current;
    audit(ops,actor,a.type,paymentChannels[a.channel].label+"："+maskChannelIdentifier(last?.identifier)+" → "+maskChannelIdentifier(current.identifier),now);
    return {id:a.channel,identifier:maskChannelIdentifier(current.identifier),updatedAt:now};
  }
  if(a.type==="dictionary.word"||a.type==="dictionary.unit"||a.type==="dictionary.message"){
    const kind=a.type.split(".")[1];
    const rows=kind==="word"?ops.words:kind==="unit"?ops.units:ops.templates;
    const old=rows.find(row=>row.id===a.id);
    if(a.id) guard(old,"配置项不存在。");
    const value={id:old?.id??entityId("ZD",rows,now),active:Boolean(a.active)};
    if(kind==="word"){
      value.name=required(a.name,"拦截词");value.category=required(a.category,"拦截类别");
    }else if(kind==="unit"){
      value.name=required(a.name,"中文单位");value.code=required(a.code,"英文代号");
      value.precision=integer(a.precision,0,6,"数量小数位");
    }else{
      value.event=required(a.event,"事件编码");value.title=required(a.title,"站内信标题");value.text=required(a.text,"站内信正文");
      guard(/^[a-z]+(?:\.[a-z-]+)+$/.test(value.event),"事件编码格式有误。");
      assertCleanContent(state,value.title+" "+value.text);
    }
    const key=kind==="message"?"event":"name";
    guard(!rows.some(row=>row!==old&&row[key]===value[key]),"名称或事件编码不可重复。");
    if(kind==="unit"&&!value.active) guard(rows.some(row=>row!==old&&row.active),"至少保留一个可用单位。");
    update(rows,value);
    audit(ops,actor,a.type,value[key],now);
    return value;
  }
  if(a.type==="brand.save"){
    const hotline=required(a.hotline,"服务电话"),email=required(a.email,"客服邮箱");
    guard(/^[\d -]{7,20}$/.test(hotline)&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email),"客服电话或邮箱格式有误。");
    Object.assign(ops.platformBrand,{hotline,email,address:required(a.address,"办公地址"),serviceHours:required(a.serviceHours,"服务时间")});
    audit(ops,actor,a.type,"平台基础参数",now);
    return {id:"brand"};
  }
  if(a.type==="pointproduct.save"){
    const prior=ops.pointProducts.find(row=>row.id===a.id);
    const name=required(a.name,"兑换商品名称"),category=required(a.category,"分类");
    guard(ops.companies.some(row=>row.id===a.supplierId&&row.end==="supplier"&&row.status==="已准入正常"),"请选择有效供货企业。");
    const image=required(a.image,"兑换商品图片");
    guard(localImage(image)&&ops.assets.some(row=>row.path===image),"请选择图库图片。");
    assertCleanContent(state,name);
    const product=update(ops.pointProducts,{id:prior?.id??entityId("LP",ops.pointProducts,now),name,category,image,supplierId:a.supplierId,
      points:integer(a.points,1,100000000,"所需积分"),referenceCents:integer(a.referenceCents,0,100000000,"参考价"),
      stock:integer(a.stock,0,1000000,"兑换库存"),active:Boolean(a.active)});
    audit(ops,actor,a.type,product.id,now);
    return product;
  }
  return undefined;
}
