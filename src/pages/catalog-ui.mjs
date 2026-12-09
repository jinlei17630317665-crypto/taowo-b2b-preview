export const h = value=>String(value ?? "").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
export const yuan = cents => Number.isFinite(cents) ? (cents/100).toFixed(2) : "";
export const price = cents => "¥" + yuan(cents);
export const yesNo = (value,on="启用中",off="已停用")=>value ? on : off;
export const productStatus = status=>({selling:"销售中",draft:"草稿",pending:"待平台审核",offline:"商家下架",forced:"平台违规强制下架",rejected:"平台驳回"})[status] ?? status;

export function keyButton(target,label,primary=false) {
  return '<button type="button" class="btn '+(primary?"btn-primary":"btn-sm")+'" data-cgo="'+h(target)+'">'+h(label)+'</button>';
}

export function button(type,label,id,reason="",confirmation="") {
  return '<button type="button" class="btn btn-sm" data-cmd="'+h(type)+'" data-cid="'+h(id)+'" data-reason="'+h(reason)+'" data-confirm="'+h(confirmation)+'">'+h(label)+'</button>';
}

export function table(headers,rows) {
  if (!rows.length) return '<div class="rfq-empty"><strong>暂无记录</strong><p>可调整查询条件或新增业务记录。</p></div>';
  const align = name=>/金额|含税价|单价|阈值|库存|起订量|锁定|操作数量|排序/.test(name) && !/状态|仓位/.test(name) ? ' class="rfq-numeric"' : "";
  const heads = headers.map(name=>'<th scope="col"'+align(name)+'>'+h(name)+'</th>').join("");
  const body = rows.map((row,index)=>'<tr data-row="'+index+'">'+row.map((value,j)=>'<td data-label="'+h(headers[j])+'"'+align(headers[j])+'><div>'+value+'</div></td>').join("")+'</tr>').join("");
  return '<div class="rfq-table-wrap"><table class="rfq-table"><thead><tr>'+heads+'</tr></thead><tbody>'+body+'</tbody></table></div>';
}

export const fieldset = contents=>'<div class="rfq-grid">'+contents+'</div>';
export const panel = (title,body)=>'<section class="rfq-panel">'+(title?'<h2>'+h(title)+'</h2>':"")+body+'</section>';
export const columns = (...parts)=>'<div class="rfq-page-columns">'+parts.join("")+'</div>';
export const bar = contents=>'<div class="rfq-action-bar">'+contents+'</div>';
export const submit = (label,intent="save",primary=true)=>'<button type="submit" class="btn'+(primary?" btn-primary":"")+'" name="intent" value="'+intent+'">'+h(label)+'</button>';
export const badge = status=>'<span class="tag '+(/待|驳回|预警|缺货|强制/.test(status)?"tag-amber":/生效|销售中|启用|通过|过账|入库|发布/.test(status)?"tag-teal":"tag-neutral")+'">'+h(status)+'</span>';
export const field = (label,name,value="",type="text",attrs="")=>'<label class="field"><span>'+h(label)+'</span><input name="'+h(name)+'" type="'+(type==="tel"?"text":type)+'" value="'+h(value)+'" '+(type==="tel"?'inputmode="tel" ':"")+attrs+'></label>';
export const bigField = (label,name,value="",attrs="")=>'<label class="field rfq-wide"><span>'+h(label)+'</span><textarea name="'+h(name)+'" rows="3" '+attrs+'>'+h(value)+'</textarea></label>';
export const check = (label,name,checked=false)=>'<label class="rfq-check"><input type="checkbox" name="'+h(name)+'" value="1" '+(checked?"checked":"")+'><span>'+h(label)+'</span></label>';
export const optional = (label,list)=>[["",label],...list];

export function select(label,name,options,value="",attrs="") {
  const entries = options.map(entry=>{
    const [key,text] = Array.isArray(entry) ? entry : [entry,entry];
    return '<option value="'+h(key)+'" '+(String(value)===String(key)?"selected":"")+'>'+h(text)+'</option>';
  }).join("");
  return '<label class="field"><span>'+h(label)+'</span><select name="'+h(name)+'" '+attrs+'>'+entries+'</select></label>';
}

export function facts(list) {
  return '<dl class="rfq-facts">'+list.map(([title,value])=>'<div><dt>'+h(title)+'</dt><dd>'+h(value || "未设置")+'</dd></div>').join("")+'</dl>';
}

export function form(type,contents,id="",actions=submit("保存")) {
  return '<form data-form="catalog" data-cform="'+h(type)+'" data-cid="'+h(id)+'">'+contents+bar(actions)+'</form>';
}

export function page(route,body,{title=route.label,back="",subtitle="",status="",actions=""}={}) {
  return '<div class="rfq-page"><header class="rfq-heading"><div class="rfq-heading-main">'+(back ? keyButton(back,"← 返回列表") : "")+
    '<p class="rfq-crumb">'+h(route.group)+' <span aria-hidden="true">/</span> '+h(route.label)+'</p><div class="rfq-title-line"><h1 tabindex="-1">'+h(title)+'</h1>'+
    (status?badge(status):"")+'</div>'+(subtitle?'<p class="rfq-subtitle">'+h(subtitle)+'</p>':"")+'</div><div class="rfq-actions">'+actions+
    '</div></header><p class="rfq-error" data-cerror role="alert" hidden></p>'+body+'</div>';
}

export function tabs(active,choices) {
  return '<nav class="rfq-tabs" aria-label="业务视图">'+choices.map(([key,label])=>'<button type="button" class="btn btn-sm" data-cgo="list:'+h(key)+'" aria-pressed="'+(active===key?"true":"false")+'">'+h(label)+'</button>').join("")+'</nav>';
}

export const selection = rows => rows.map(row=>[row.id,row.name]);
export const owned = (ctx,name) => ctx.state[name].filter(row=>row.supplierId===ctx.actor.companyId);
export const byId = (rows,id) => rows.find(row=>String(row.id)===String(id));
export const byName = (rows,id) => byId(rows,id)?.name ?? "";
export const editKey = (entity,id) => entity+":"+id;
export const textQuery = (query,row) => !query || row.some(value=>String(value ?? "").toLowerCase().includes(query.toLowerCase()));
export const filterable = (query,status,choices,extra="")=>'<form class="rfq-filters" data-cform="filter">'+field("关键词","keyword",query,"text",'placeholder="名称或编码" maxlength="100"')+
  select("状态","status",optional("全部状态",choices),status)+extra+'<div class="rfq-actions">'+submit("查询","search",false)+button("clear-filter","重置","")+'</div></form>';
