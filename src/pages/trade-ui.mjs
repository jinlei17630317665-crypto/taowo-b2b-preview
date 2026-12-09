export const h = value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
export const money = value=>new Intl.NumberFormat("zh-CN",{style:"currency",currency:"CNY"}).format((value??0)/100);
export const date = value=>value?new Intl.DateTimeFormat("zh-CN",{dateStyle:"medium",timeStyle:"short",hour12:false}).format(value):"—";
export const badge = value=>'<span class="rfq-state">'+h(value)+'</span>';
export const nav = (key,label,id="",primary=false)=>'<button type="button" class="btn'+(primary?' btn-primary':'')+'" data-trade-nav="'+h(key)+'" data-id="'+h(id)+'">'+h(label)+'</button>';
export const command = (type,label,id="",orderId="",data="",primary=false)=>'<button type="button" class="btn'+(primary?' btn-primary':'')+'" data-trade-command="'+h(type)+'" data-id="'+h(id)+'" data-order="'+h(orderId)+'" data-value="'+h(data)+'">'+h(label)+'</button>';
export const notice = text=>'<div class="rfq-empty"><p>'+h(text)+'</p></div>';
export const attachment = (name,url)=>/^data:(?:application\/pdf|image\/(?:png|jpeg));base64,[A-Za-z\d+/=]+$/.test(url??"")?
  '<a class="btn" href="'+h(url)+'" download="'+h(name||"凭证")+'">下载凭证</a>':"";
export const box = (title,inside)=>'<section class="rfq-panel"><h2>'+h(title)+'</h2>'+inside+'</section>';
export const detail = values=>'<dl class="rfq-facts">'+values.map(([label,value])=>'<div><dt>'+h(label)+'</dt><dd>'+h(value??"—")+'</dd></div>').join("")+'</dl>';
export const actions = (buttons)=>'<div class="rfq-action-bar">'+buttons+'</div>';
export function present(title,group,body,{back="",subtitle="",status="",buttons=""}={}){
  return '<div class="rfq-page"><header class="rfq-heading"><div class="rfq-heading-main">'+back+
    '<p class="rfq-crumb">'+h(group)+' / '+h(title)+'</p><div class="rfq-title-line"><h1>'+h(title)+'</h1>'+(status?badge(status):'')+
    '</div>'+(subtitle?'<p class="rfq-subtitle">'+h(subtitle)+'</p>':'')+'</div><div class="rfq-actions">'+buttons+
    '</div></header><p class="rfq-error" data-trade-error role="alert" hidden></p>'+body+'</div>';
}
export function table(columns,rows,empty="没有符合条件的业务记录。"){
  if(!rows.length) return notice(empty);
  const head=columns.map(([label,numeric])=>'<th scope="col"'+(numeric?' class="rfq-numeric"':'')+'>'+h(label)+'</th>').join("");
  const body=rows.map((row)=>'<tr data-trade-row>'+row.map((value,index)=>'<td data-label="'+h(columns[index][0])+'"'+
    (columns[index][1]?' class="rfq-numeric"':'')+'><div>'+value+'</div></td>').join("")+'</tr>').join("");
  return '<div class="rfq-table-wrap"><table class="rfq-table"><thead><tr>'+head+'</tr></thead><tbody>'+body+'</tbody></table></div>';
}
export const input = (label,name,value="",type="text",attrs="")=>'<label class="field"><span>'+h(label)+
  '</span><input name="'+h(name)+'" type="'+type+'" value="'+h(value)+'" '+attrs+'></label>';
export const textarea = (label,name,value="",attrs="")=>'<label class="field rfq-wide"><span>'+h(label)+
  '</span><textarea name="'+h(name)+'" rows="3" '+attrs+'>'+h(value)+'</textarea></label>';
export const check = (label,name,value="1",checked=false)=>'<label><input type="checkbox" name="'+h(name)+'" value="'+h(value)+'"'+
  (checked?' checked':'')+'>'+h(label)+'</label>';
export const select = (label,name,options,current="")=>'<label class="field"><span>'+h(label)+'</span><select name="'+h(name)+'">'+
  options.map(([value,text])=>'<option value="'+h(value)+'"'+(value===current?' selected':'')+'>'+h(text)+'</option>').join("")+'</select></label>';
export function carrierChoices(state,buyerId){
  const first=state.operations?.carrierPreferences?.[buyerId]??[];
  return [...new Set([...first,"顺丰速运","京东物流","德邦快递","企业自配送","其他承运商"])].map(name=>[name,name]);
}
export const currency = (label="金额（元）",name="amount",cents)=>input(label,name,cents===undefined?"":(cents/100).toFixed(2),"number",'required min="0.01" step="0.01"');
export const submit = label=>'<button type="submit" class="btn btn-primary">'+h(label)+'</button>';
export const grid = fields=>'<div class="rfq-grid">'+fields+'</div>';
export function form(type,label,fields,{id="",orderId="",close=""}={}){
  return '<form data-trade-form="'+h(type)+'" data-id="'+h(id)+'" data-order="'+h(orderId)+'">'+grid(fields)+
    actions(close+submit(label))+'</form>';
}
export const labeled = (label, content)=>'<div class="field"><span>'+h(label)+'</span>'+content+'</div>';
export function listTools(rows,exportLabel="导出当前表"){
  return '<div class="rfq-filters" data-trade-filter>'+input("搜索", "keyword", "", "search", 'placeholder="单号、企业或关键字"')+
    select("业务状态","status",[["","全部状态"],...[...new Set(rows.map(row=>row.status).filter(Boolean))].map(value=>[value,value])])+
    command("export",exportLabel)+'</div>';
}
export const deny=(ctx,key)=>present("记录不可访问","业务单据",box("未找到记录",notice("请核对单号和当前企业。")),
  {back:nav(key,"← 返回列表")});
export function csv(element,title){
  const grid=element.closest(".rfq-panel")?.querySelector("table")??element.closest(".rfq-page")?.querySelector("table");
  if(!grid) return;
  const headers=[...grid.querySelectorAll("thead th")].map(cell=>cell.textContent.trim());
  if(headers.at(-1)==="操作") headers.pop();
  const clean=value=>{
    const flat=value.trim().replace(/\s+/g," ");
    const safe=/^[=+@-]/.test(flat)&&!/^-[\d.]+$/.test(flat)?"'"+flat:flat;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  const rows=[headers,...[...grid.querySelectorAll("tbody tr:not([hidden])")].map(row=>[...row.cells].slice(0,headers.length).map(cell=>cell.textContent))];
  const blob=new Blob(["\uFEFF"+rows.map(row=>row.map(clean).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
  const address=URL.createObjectURL(blob);
  const anchor=document.createElement("a");
  anchor.href=address;anchor.download=(title||"业务清单")+".csv";
  anchor.click();setTimeout(()=>URL.revokeObjectURL(address),0);
}
