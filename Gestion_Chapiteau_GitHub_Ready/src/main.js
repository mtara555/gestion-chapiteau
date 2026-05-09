import './css/app.css';
import { chapStore } from './js/store.js';
import { saveToOPFS, loadFromOPFS, applyBackupData } from './js/storage.js';
import { initSync, push as pushSync } from './js/sync.js';
import './js/core.js';

// Service
window.addEventListener('pagehide',()=>saveToOPFS());
window.addEventListener('beforeunload',()=>saveToOPFS());
setInterval(()=>saveToOPFS(),3*60*1000);

// Init sync au démarrage (corrigé bug #3)
(async()=>{
  const hasData = localStorage.getItem('chap_moutons');
  if(!hasData){ const d=await loadFromOPFS(); if(d) applyBackupData(d); }
  await initSync();
  setTimeout(pushSync,2000);
})();
