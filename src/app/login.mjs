import {authenticate,ends,loginDestination,loginError,redeemRecovery} from "./session.mjs?v=taowo-b2b-admin1";
import {paintBrandInfo} from "./store-brand.mjs";
import {store} from "../store.mjs";

const tabs = Array.from(document.querySelectorAll("[data-end]"));
const params = new URLSearchParams(location.search);
const title = document.getElementById("loginTitle");
const scope = document.getElementById("loginScope");
const form = document.getElementById("loginForm");
const error = document.getElementById("loginError");
const password = document.getElementById("secret");
const account = document.getElementById("account");
const toggle = document.getElementById("togglePassword");
const descriptions = {
  buyer:"登录后继续企业采购与审批。",
  supplier:"登录后分配询价、填报报价与处理合同。",
  platform:"登录后查看采购需求、报价与成交进展。"
};
let end = params.get("role");
if (!Object.hasOwn(ends,end)) end="buyer";

function select(role) {
  end = role;
  title.textContent = ends[end];
  scope.textContent = descriptions[end];
  tabs.forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.end===end)));
  error.hidden = true;
}
tabs.forEach(button=>button.addEventListener("click",()=>select(button.dataset.end)));
form.addEventListener("input",()=>{error.hidden=true;});
toggle.addEventListener("click",()=>{
  const visible = password.type === "password";
  password.type = visible ? "text" : "password";
  toggle.textContent = visible ? "隐藏" : "显示";
  toggle.setAttribute("aria-label",visible ? "隐藏密码" : "显示密码");
  toggle.setAttribute("aria-pressed",String(visible));
});
form.addEventListener("submit",event=>{
  event.preventDefault();
  try {
    if (authenticate(end,account.value,password.value)) {
      location.replace(loginDestination(end,params.get("next")));
      return;
    }
    error.textContent=loginError(end,account.value);
  } catch {
    error.textContent="浏览器未允许保存会话，请检查站点存储设置。";
  }
  error.hidden=false;
});
select(end);
paintBrandInfo(document,store.get().operations?.platformBrand);
const recoveryForm = document.getElementById("recoveryForm");
const recoveryToggle = document.getElementById("toggleRecovery");
const recoveryError = document.getElementById("recoveryError");
const recoveryDone = document.getElementById("recoveryDone");
const setRecovery = open => {
  form.hidden = open;
  recoveryForm.hidden = !open;
  recoveryToggle.textContent = open ? "返回登录" : "忘记密码";
  recoveryError.hidden = true;
  recoveryDone.hidden = true;
};
recoveryToggle.onclick = () => {
  setRecovery(recoveryForm.hidden);
  if (!recoveryForm.hidden) document.getElementById("recoveryAccount").value = account.value;
};
recoveryForm.onsubmit = event => {
  event.preventDefault();
  const recoveryAccount = document.getElementById("recoveryAccount");
  try {
    redeemRecovery(end,recoveryAccount.value,document.getElementById("recoveryCode").value,document.getElementById("recoveryPassword").value);
    account.value = recoveryAccount.value;
    recoveryForm.reset();
    setRecovery(false);
    recoveryDone.textContent = "新密码已保存，请重新登录。";
    recoveryDone.hidden = false;
    password.focus();
  } catch (error) {
    recoveryError.textContent = error.message;
    recoveryError.hidden = false;
  }
};
