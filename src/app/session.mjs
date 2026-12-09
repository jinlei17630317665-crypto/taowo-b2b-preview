import {operationsDirectory} from "../domain/operations-state.mjs";
import {accounts as initialAccounts,ends,publicActor} from "./accounts.mjs?v=taowo-b2b-admin1";
export {ends,getDirectory,roleNames} from "./accounts.mjs?v=taowo-b2b-admin1";

const keyPrefix = "taowo-b2b.session.";
const accountKey = "taowo-b2b.account-preferences.v1";
const fixedCredentialVersion = "fixed-admin-v1";
const fixedPasswordMessage = "该总管理员使用固定密码，请查看各端登录账号清单。";
const lifetime = 8 * 60 * 60 * 1000;
const defaultEnd = "buyer";
export const endPage = end => (Object.hasOwn(ends,end) ? end : defaultEnd) + ".html";

const memory = () => {
  const map = new Map();
  return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};
};
function browserStorage(name) {
  try { return globalThis[name] ?? memory(); }
  catch { return memory(); }
}
function json(storage,key) {
  try { return JSON.parse(storage.getItem(key)) ?? null; }
  catch { return null; }
}
export function loginDestination(end, next, origin = globalThis.location?.href) {
  const fallback = endPage(end);
  if (!next || !origin || !Object.hasOwn(ends,end) || /[\\\r\n\t]|^[\s/]*\/\//.test(next)) return fallback;
  try {
    const target = new URL(next,origin);
    const own = new URL(fallback,origin);
    const originalPath = next.split(/[?#]/,1)[0];
    if (target.origin !== own.origin || target.username || target.password || originalPath.startsWith("..")) return fallback;
    const allowed = target.pathname === own.pathname ||
      (end === "buyer" && ["index.html","public.html"].some(page=>target.pathname === new URL(page,origin).pathname));
    return allowed ? target.pathname.split("/").at(-1)+target.search+target.hash : fallback;
  } catch { return fallback; }
}
export function requireEnd(end, location = globalThis.location, actor = getActor(end)) {
  if (actor) return actor;
  const next = location.pathname.split("/").at(-1) + location.search + location.hash;
  location.replace("login.html?site=b2b&role="+encodeURIComponent(end)+"&next="+encodeURIComponent(next));
  return null;
}

export function createAuth({tab=browserStorage("sessionStorage"),shared=browserStorage("localStorage"),accounts=initialAccounts,clock=Date.now,directory=()=>operationsDirectory(json(shared,"taowo-b2b.workbench.v1") ?? {}),makeCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,"0")).join("")}={}) {
  function preferences() { return json(shared, accountKey) ?? {}; }
  function entries() {return [...accounts,...directory().accounts];}
  function status(entry) {return entry?.status === "active" ? directory().statusByCompany[entry.companyId] ?? "active" : entry?.status;}
  function lookup(end,account) {
    const value = String(account ?? "").trim().toLowerCase();
    return entries().find(item=>item.end===end&&(item.account?.toLowerCase()===value || (item.mobile??item.phone)===value));
  }
  function findSignedIn(end) {
    if (!Object.hasOwn(ends,end)) return null;
    const session = json(tab,keyPrefix+end);
    if (!session || session.end !== end || session.until <= clock()) return null;
    const entry = entries().find(item=>item.id===session.id&&item.end===end&&status(item)==="active");
    const current = entry && preferences()[entry.id];
    return entry && (entry.fixedPassword ? fixedCredentialVersion : current?.version ?? 0) === session.version ? entry : null;
  }
  function getActor(end) {
    const entry = findSignedIn(end);
    return entry ? publicActor(entry) : null;
  }
  function loginError(end,account) {
    const entry = lookup(end,account);
    if (status(entry)==="frozen") return "该企业账号已冻结，请与管理员联系。";
    if (status(entry)==="pending") return "该企业尚在准入审核中。";
    return "账号或密码不匹配，请核对后重试。";
  }
  function authenticate(end,account,password) {
    if (!Object.hasOwn(ends,end)) return null;
    const entry = lookup(end,account);
    if (status(entry)!=="active") return null;
    const data = preferences();
    const settings = entry.fixedPassword ? {} : data[entry.id] ?? {};
    if (password !== (settings.password ?? entry.password)) return null;
    const time = clock();
    settings.lastLoginAt = time;
    settings.device = globalThis.navigator?.userAgentData?.platform || "当前浏览器";
    data[entry.id] = settings;
    shared.setItem(accountKey, JSON.stringify(data));
    tab.setItem(keyPrefix+end,JSON.stringify({end,id:entry.id,until:time+lifetime,
      version:entry.fixedPassword ? fixedCredentialVersion : settings.version??0}));
    return publicActor(entry);
  }
  function logout(end) {
    if (Object.hasOwn(ends,end)) tab.removeItem(keyPrefix+end);
  }
  function accountInfo(end) {
    const entry = findSignedIn(end);
    if (!entry) return null;
    const last = preferences()[entry.id] ?? {};
    const phone=entry.mobile??entry.phone;
    const email=entry.email;
    return {account:entry.account,fixedPassword:entry.fixedPassword===true,lastLoginAt:last.lastLoginAt ?? null,device:last.device || "当前浏览器",
      phone:phone ? phone.slice(0,3)+"••••"+phone.slice(-4):"未绑定",
      email:email ? email.replace(/^([^@])[^@]*(?=@)/,"$1•••"):"未绑定"};
  }
  function changePassword(end,oldPassword,newPassword) {
    const entry = findSignedIn(end);
    if (!entry) throw new Error("请先登录当前端。");
    if (entry.fixedPassword) throw new Error(fixedPasswordMessage);
    const data = preferences();
    const prior = data[entry.id] ?? {};
    if (oldPassword !== (prior.password ?? entry.password)) throw new Error("原密码不正确。");
    if (typeof newPassword !== "string" || newPassword.length < 10 || newPassword.length > 64 ||
        !/[a-z]/i.test(newPassword) || !/\d/.test(newPassword) || newPassword === oldPassword) {
      throw new Error("请使用至少十位且含字母和数字的新密码。");
    }
    const version = (prior.version ?? 0) + 1;
    data[entry.id] = {...prior,password:newPassword,version};
    shared.setItem(accountKey,JSON.stringify(data));
    tab.setItem(keyPrefix+end,JSON.stringify({end,id:entry.id,until:clock()+lifetime,version}));
  }
  function issueRecovery(end, account) {
    if (findSignedIn("platform")?.role !== "superadmin") throw new Error("需要平台超级管理员授权。");
    const entry = lookup(end,account);
    if (status(entry) !== "active") throw new Error("未找到可用账号，请核对端别和账号。");
    if (entry.fixedPassword) throw new Error(fixedPasswordMessage);
    const data = preferences();
    const code = makeCode();
    data[entry.id] = {...data[entry.id],recovery:{code,until:clock()+15*60_000}};
    shared.setItem(accountKey,JSON.stringify(data));
    return code;
  }
  function redeemRecovery(end, account, code, password) {
    const entry = lookup(end,account);
    if (entry?.fixedPassword) throw new Error(fixedPasswordMessage);
    const data = preferences();
    const settings = entry && data[entry.id];
    if (status(entry) !== "active" || !settings?.recovery || settings.recovery.until <= clock() ||
        settings.recovery.code !== String(code).trim().toLowerCase()) {
      throw new Error("账号与找回码不匹配，或找回码已过期。");
    }
    if (typeof password !== "string" || password.length < 10 || password.length > 64 ||
        !/[a-z]/i.test(password) || !/\d/.test(password) || password === (settings.password ?? entry.password)) {
      throw new Error("请使用至少十位且含字母和数字的新密码。");
    }
    const {recovery,...prior} = settings;
    data[entry.id] = {...prior,password,version:(prior.version ?? 0)+1};
    shared.setItem(accountKey,JSON.stringify(data));
    logout(end);
  }
  return {getActor,authenticate,loginError,logout,accountInfo,changePassword,issueRecovery,redeemRecovery};
}
export const {getActor,authenticate,loginError,logout,accountInfo,changePassword,issueRecovery,redeemRecovery} = createAuth();
