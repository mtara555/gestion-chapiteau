import { chapStore } from './store.js';
export const OPFS_FILE = 'chapiteau_backup.json';

export function getAllData(){
  const prixJours={};
  for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(k?.startsWith('chap_prix_jour_')) prixJours[k]=JSON.parse(localStorage.getItem(k)); }
  return {
    ion:3,
    savedAt:new Date().toISOString(),
    chap_params:chapStore.get('chap_params',{}),
    chap_races:chapStore.get('chap_races',[]),
    chap_moutons:chapStore.get('chap_moutons',[]),
    chap_achats_groupes:chapStore.get('chap_achats_groupes',[]),
    chap_archives:chapStore.get('chap_archives',[]),
    chap_fournisseurs:chapStore.get('chap_fournisseurs',[]),
    prixJours
  };
}

export async function saveToOPFS(){
  try{
    const root=await navigator.storage.getDirectory();
    const fh=await root.getFileHandle(OPFS_FILE,{create:true});
    const w=await fh.createWritable();
    await w.write(JSON.stringify(getAllData()));
    await w.close();
    localStorage.setItem('chap_last_backup','🟢 '+new Date().toLocaleString('fr-MA'));
  }catch(e){ console.warn(e) }
}

export async function loadFromOPFS(){
  try{
    const root=await navigator.storage.getDirectory();
    const fh=await root.getFileHandle(OPFS_FILE);
    return JSON.parse(await fh.getFile().then(f=>f.text()));
  }catch{ return null }
}

export function applyBackupData(d){
  if(d.chap_params) chapStore.set('chap_params',d.chap_params);
  if(d.chap_races) chapStore.set('chap_races',d.chap_races);
  if(d.chap_moutons) chapStore.set('chap_moutons',d.chap_moutons);
  if(d.chap_achats_groupes) chapStore.set('chap_achats_groupes',d.chap_achats_groupes);
  if(d.chap_archives) chapStore.set('chap_archives',d.chap_archives);
  if(d.chap_fournisseurs) chapStore.set('chap_fournisseurs',d.chap_fournisseurs);
  if(d.prixJours) Object.entries(d.prixJours).forEach(([k,v])=>localStorage.setItem(k,JSON.stringify(v)));
}
