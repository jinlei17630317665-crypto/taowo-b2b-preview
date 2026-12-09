import {roleNames} from "../app/accounts.mjs";

export const h=value=>String(value??"").replace(/[&<>"']/g,letter=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[letter]));
export const number=value=>new Intl.NumberFormat("zh-CN").format(Number(value??0));
export const money=value=>new Intl.NumberFormat("zh-CN",{style:"currency",currency:"CNY"}).format(Number(value??0)/100);
export const when=value=>Number.isFinite(value)?new Intl.DateTimeFormat("zh-CN",{dateStyle:"short",timeStyle:"short"}).format(value):"";
export function dateInput(value){
  if(!Number.isFinite(value)) return "";
  const local=new Date(value-new Date(value).getTimezoneOffset()*60000);
  return local.toISOString().slice(0,10);
}
export const roles={...roleNames,receiver:"收货人",warehouse:"仓管",clerk:"门店店员"};
export const status=value=>'<span class="tag '+(/^已(启用|生效|通过|完成|准入|发布)|^可使用/.test(value)?"tag-teal":/^待|冻结|驳回/.test(value)?"tag-amber":"tag-neutral")+'">'+h(value)+'</span>';
export const go=(key,label,id="",primary=false,states=[])=>`<button type="button" class="btn ${primary?"btn-primary":"btn-sm"}" data-ops-go="${h(key)}" data-id="${h(id)}"${states.length?' data-ops-status="'+h(states.join("|"))+'"':""}>${h(label)}</button>`;
export const action=(type,label,id="",fields={})=>`<button type="button" class="btn btn-sm" data-ops-action="${h(JSON.stringify({type,id,...fields}))}">${h(label)}</button>`;
export const submit=(label,value="save")=>`<button type="submit" class="btn ${["draft","reject"].includes(value)?"":"btn-primary"}" name="intent" value="${h(value)}">${h(label)}</button>`;
export const link=(url,label,primary=false)=>`<a class="btn ${primary?"btn-primary":"btn-sm"}" href="${h(url)}">${h(label)}</a>`;
export const empty=(title="暂无记录",message="发生业务变更后将在此显示。")=>`<div class="rfq-empty ops-empty"><strong>${h(title)}</strong><p>${h(message)}</p></div>`;
export const grid=body=>`<div class="rfq-grid ops-grid">${body}</div>`;
export const panel=(title,body)=>`<section class="rfq-panel ops-panel"><h2>${h(title)}</h2>${body}</section>`;
export const bar=body=>`<div class="rfq-action-bar ops-actions">${body}</div>`;
export const buttons=body=>`<div class="rfq-actions ops-inline">${body}</div>`;
export const form=(type,body,id="")=>`<form data-ops-form="${h(type)}" data-id="${h(id)}">${body}</form>`;
export function page(title,content,{back,section="业务中心",subtitle="",tools=""}={}){
  return `<div class="rfq-page ops-page"><header class="rfq-heading"><div class="rfq-heading-main">${back?go(back[0],"← 返回上一页",back[1]??""):""}
    <p class="rfq-crumb">${h(section)} <span aria-hidden="true">/</span> ${h(title)}</p><h1>${h(title)}</h1>
    ${subtitle?`<p class="rfq-subtitle">${h(subtitle)}</p>`:""}</div>${tools?buttons(tools):""}</header>
    <p data-ops-error role="alert" class="rfq-error" hidden></p>${content}</div>`;
}
export function table(columns,rows){
  if(!rows.length) return empty();
  return `<div class="rfq-table-wrap"><table class="rfq-table ops-table"><thead><tr>${columns.map(col=>`<th scope="col">${h(col)}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>
    `<tr>${row.map((cell,index)=>`<td data-label="${h(columns[index])}"${/金额|积分|库存|数量|销售额/.test(columns[index])?' class="num"':""}><div>${cell}</div></td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
export function facts(pairs){
  return `<dl class="rfq-facts ops-facts">${pairs.map(([key,value])=>`<div><dt>${h(key)}</dt><dd>${h(value??"未填写")}</dd></div>`).join("")}</dl>`;
}
export function input(label,name,value="",type="text",attr="required"){
  return `<label class="field"><span>${h(label)}</span><input name="${h(name)}" type="${h(type)}" value="${h(value)}" ${attr}></label>`;
}
export function textarea(label,name,value="",required=true){
  return `<label class="field rfq-wide"><span>${h(label)}</span><textarea name="${h(name)}" rows="4"${required?" required":""}>${h(value)}</textarea></label>`;
}
export function check(label,name,on){
  return `<label class="ops-check"><input type="checkbox" name="${h(name)}"${on?" checked":""}> ${h(label)}</label>`;
}
export function select(label,name,options,value,attr="required"){
  return `<label class="field"><span>${h(label)}</span><select name="${h(name)}" ${attr}>${options.map(option=>{
    const [key,caption]=Array.isArray(option)?option:[option,option];
    return `<option value="${h(key)}"${String(key)===String(value)?" selected":""}>${h(caption)}</option>`;
  }).join("")}</select></label>`;
}
export const editable=(ctx,end,roles)=>ctx.end===end&&roles.includes(ctx.actor?.role);
export const title=(ctx,key,fallback)=>ctx.state.operations?.companies.find(row=>row.id===key)?.name??fallback??key;
export const unavailable=key=>page("找不到该业务记录",panel("记录不可访问",empty("请核对企业身份与业务单号","记录可能已关闭，或不在当前企业授权范围。",key)),{back:[key]});
export const assetOptions=(ops,allowEmpty=false)=>[...(allowEmpty?[["","不显示图片"]]:[]),...ops.assets.map(row=>[row.path,row.title])];
export const trail=(rows=[])=>table(["处理人","处理结果","处理依据","处理时间"],rows.map(row=>[
  h(row.name),h(row.decision),h(row.reason||"按规定流程处理"),h(when(row.at))
]));
