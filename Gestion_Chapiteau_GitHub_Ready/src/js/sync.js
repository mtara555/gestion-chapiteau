import { chapStore } from './store.js';
import { getAllData, applyBackupData } from './storage.js';

const BLOB_API='https://jsonblob.com/api/jsonBlob';
const KEY='chap_blob_id';
let timer;

const hash=s=>{let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h)^s.charCodeAt(i);return (h>>>0).toString(36).padStart(7,'0')};
const fp=()=>hash((Intl.DateTimeFormat().resolvedOptions().timeZone||'')+navigator.language+screen.width+screen.height+Math.round((devicePixelRatio||1)*10));

export const getId=()=>localStorage.getItem(KEY)||'';
const setId=id=>localStorage.setItem(KEY,id);

function ui(st,msg,time){ const c={ok:'#22c55e',warn:'#f59e0b',off:'#94a3b8'}; const d=document.querySelector('#syncDot'); if(d)d.style.background=c[st]; const t=document.querySelector('#syncStatusText'); if(t)t.textContent=msg; const l=document.querySelector('#syncLastTime'); if(l&&time)l.textContent=time; }

async function create(){ try{ const r=await fetch(BLOB_API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...getAllData(),fingerprint:fp()})}); const id=r.headers.get('Location')?.split('/').pop(); if(id){setId(id);ui('ok','☁️ Sync active','');return id} }catch{} ui('warn','⚠️ Sync off',''); return null }

export async function push(){ let id=getId()||await create(); if(!id)return; try{ const r=await fetch(`${BLOB_API}/${id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({...getAllData(),fingerprint:fp()})}); if(r.status===404){await create();return} const now=new Date().toLocaleTimeString('fr-MA',{hour:'2-digit',minute:'2-digit'}); localStorage.setItem('chap_last_cloud_sync',now); ui('ok','☁️ Sync active','Dernière: '+now) }catch{ ui('warn','⚠️ Échec sync','') } }

export async function pull(){ const id=getId(); if(!id)return false; try{ const r=await fetch(`${BLOB_API}/${id}`); if(!r.ok)return false; const d=await r.json(); if(!d.savedAt)return false; if(new Date(d.savedAt)>new Date(localStorage.getItem('chap_last_save')||0)){ applyBackupData(d); localStorage.setItem('chap_last_save',d.savedAt); return true } }catch{} return false }

export function schedule(){ clearTimeout(timer); timer=setTimeout(push,4000); localStorage.setItem('chap_last_save',new Date().toISOString()) }

// patch chapStore.set
const orig=chapStore.set.bind(chapStore);
chapStore.set=(k,v)=>{ orig(k,v); schedule() };

export async function initSync(){ ui('off','Connexion...',''); const newer=await pull(); if(!getId())await create(); return newer }
