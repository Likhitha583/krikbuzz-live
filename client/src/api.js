const BASE=import.meta.env.VITE_API_URL||"http://localhost:4000";
export function getToken(){return localStorage.getItem("krikbuzz-token")}
export async function api(path,opts={}){const headers={"Content-Type":"application/json",...(opts.headers||{})};if(getToken())headers.Authorization=`Bearer ${getToken()}`;const r=await fetch(`${BASE}/api${path}`,{...opts,headers});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||`Request failed (${r.status})`);return data}
export const wsUrl=()=>BASE.replace(/^http/,"ws")+"/ws";
export const API_BASE=BASE;
