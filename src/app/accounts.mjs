const columns = [
  ["owner-east","east.owner","buyer","owner","buyer-east","谭启宁","华东机电安装工程有限公司"],
  ["buy-east","east.purchase","buyer","procurement","buyer-east","周明轩","华东机电安装工程有限公司"],
  ["approve-east-1","east.lead","buyer","approver1","buyer-east","林芮","华东机电安装工程有限公司"],
  ["approve-east-2","east.director","buyer","approver2","buyer-east","陈景然","华东机电安装工程有限公司"],
  ["legal-east","east.legal","buyer","legal","buyer-east","顾清和","华东机电安装工程有限公司"],
  ["owner-north","north.owner","buyer","owner","buyer-north","孟修平","北方工业设备服务有限公司"],
  ["buy-north","north.purchase","buyer","procurement","buyer-north","孟思齐","北方工业设备服务有限公司"],
  ["admin-east","cable.admin","supplier","admin","supplier-east","程远舟","江苏远航线缆制造有限公司"],
  ["manager-east","cable.manager","supplier","manager","supplier-east","许承志","江苏远航线缆制造有限公司"],
  ["sales-east","cable.sales","supplier","sales","supplier-east","张知行","江苏远航线缆制造有限公司"],
  ["admin-south","valve.admin","supplier","admin","supplier-south","朱晏明","温州精工流体阀门厂"],
  ["manager-south","valve.manager","supplier","manager","supplier-south","梁亦宁","温州精工流体阀门厂"],
  ["sales-south","valve.sales","supplier","sales","supplier-south","施嘉文","温州精工流体阀门厂"],
  ["admin-west","industrial.admin","supplier","admin","supplier-west","蒋泽宇","成都兴工工业品供应有限公司"],
  ["manager-west","industrial.manager","supplier","manager","supplier-west","康予安","成都兴工工业品供应有限公司"],
  ["sales-west","industrial.sales","supplier","sales","supplier-west","叶晏宁","成都兴工工业品供应有限公司"],
  ["platform-admin","taowo.admin","platform","superadmin","taowo","宋远宁","韬沃科技"],
  ["platform-ops","taowo.operations","platform","operator","taowo","唐意","韬沃科技"],
  ["platform-finance","taowo.finance","platform","finance","taowo","韩舒","韬沃科技"]
];

export const roleNames = Object.freeze({
  procurement: "采购员", approver1: "一级审批", approver2: "二级审批", legal: "企业法务",
  owner: "采购企业主账号", admin: "供应商系统管理员", superadmin: "平台超级管理员",
  manager: "销售主管", sales: "跟单销售", operator: "交易运营", finance: "平台财务"
});
export const ends = Object.freeze({buyer:"采购商中心",supplier:"供应商中心",platform:"平台运营后台"});
const fixedAdministratorIds = new Set(["owner-east","admin-east","platform-admin"]);
const directory = columns.map(([id,account,end,role,companyId,name,companyName]) =>
  ({id,account,end,role,companyId,name,companyName}));
export const accounts = directory.filter(row=>fixedAdministratorIds.has(row.id)).map(row=>
  Object.freeze({...row,status:"active",password:"taowo123",fixedPassword:true}));
export function publicActor(account) {
  const {id,end,role,companyId,name,companyName} = account;
  return {id,end,role,companyId,name,companyName};
}
export const directoryActors = directory.map(publicActor);
export function getDirectory() {
  function companiesFor(end) {
    return [...new Map(directoryActors.filter(row=>row.end===end).map(row=>[
      row.companyId,{id:row.companyId,name:row.companyName}
    ])).values()];
  }
  const suppliers = companiesFor("supplier").map(company => ({
    ...company,
    sales:directoryActors.filter(row=>row.companyId===company.id&&row.role==="sales")
      .map(({id,name})=>({id,name}))
  }));
  return {buyers:companiesFor("buyer"),suppliers};
}
