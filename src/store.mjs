import {createInitialState,migrateInitialState} from "./seed.mjs";

export const stateKey = "taowo-b2b.workbench.v1";
const memory = new Map();
const fallback = {getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value)};
function availableStorage() {
  try { return globalThis.localStorage ?? fallback; }
  catch { return fallback; }
}

export function createStore({storage=availableStorage(),seed=createInitialState,key=stateKey,serialize,migrate=state=>state}={}) {
  const listeners=new Set();
  let initial;
  let pending=Promise.resolve();
  function get() {
    const value=storage.getItem(key);
    if (value) {
      try { return migrate(JSON.parse(value)); }
      catch { return structuredClone(seed()); }
    }
    initial ??= seed();
    return structuredClone(initial);
  }
  function update(change) {
    const work=async () => {
      const draft=get();
      const result=change(draft);
      if (result && typeof result.then === "function") throw new Error("业务写入必须在一个事务内完成。");
      storage.setItem(key,JSON.stringify(draft));
      notify();
      return structuredClone(result);
    };
    const operation=pending.then(()=>serialize ? serialize(work) : work());
    pending=operation.catch(()=>{});
    return operation;
  }
  function subscribe(listener) {
    listeners.add(listener);
    return ()=>listeners.delete(listener);
  }
  function notify() {
    for(const listener of listeners) listener(get());
  }
  const reset=()=>update(draft=>{
    for(const field of Object.keys(draft)) delete draft[field];
    Object.assign(draft,seed());
  });
  return {get,update,subscribe,refresh:notify,reset};
}

const locks=globalThis.navigator?.locks;
export const store=createStore({migrate:migrateInitialState,serialize:locks ? task=>locks.request(stateKey,task) : undefined});
globalThis.window?.addEventListener("storage",event=>{
  if (event.key===stateKey || event.key===null) store.refresh();
});