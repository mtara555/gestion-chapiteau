import { chapStore } from './store.js';
import { getAllData, saveToOPFS, loadFromOPFS, applyBackupData } from './storage.js';
import { push as pushSync, pull as pullSync, initSync, schedule } from './sync.js';

// CORE ORIGINAL (nettoyé)
(function(){
  const $=s=>document.querySelector(s), $$=s=>document.querySelectorAll(s);
  function toast(msg,type='ok'){let t=document.createElement('div');t.className=`toast-item toast-${type}`;t.textContent=msg;let c=$('#toastContainer');if(c){c.appendChild(t);setTimeout(()=>{t.style.opacity='0';t.style.transform='translateX(40px)';setTimeout(()=>t.remove(),300);},3000);}}
  function fmtDH(n){return (n||0).toLocaleString('fr-MA')+' DH';}
  function todayStr(){return new Date().toISOString().slice(0,10);}
  /* store remplacé */

  

  // Sauvegarde à la fermeture (silencieuse)
  window.addEventListener('pagehide',()=>saveToOPFS());
  window.addEventListener('beforeunload',()=>saveToOPFS());
  // Sauvegarde aussi toutes les 3 minutes en fond (sécurité)
  setInterval(()=>saveToOPFS(), 3*60*1000);

  function updateBackupInfo(msg){
    let el=$('#backupInfo');
    if(el) el.textContent=msg;
    localStorage.setItem('chap_last_backup',msg);
  }

  // Export JSON manuel (téléchargement)
  function manuelleSauvegarde(){
    const data=JSON.stringify(getAllData(),null,2);
    const blob=new Blob([data],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download='chapiteau_sauvegarde_'+todayStr()+'.json';
    a.click();
    URL.revokeObjectURL(url);
    toast('💾 Fichier exporté');
    saveToOPFS();
  }

  function restoreFromFile(file){
    if(!file)return;
    let reader=new FileReader();
    reader.onload=e=>{
      try{
        let data=JSON.parse(e.target.result);
        if(!data.chap_moutons && !data.chap_params){toast('Fichier invalide','err');return;}
        if(!confirm('Restaurer effacera les données actuelles. Continuer ?'))return;
        applyBackupData(data);
        toast('✅ Données restaurées !');
        setTimeout(()=>location.reload(),800);
      }catch(err){toast('Erreur lecture fichier','err');}
    };
    reader.readAsText(file);
  }
  let params=chapStore.get('chap_params',{nom:'',ville:'',adresse:'',tel:'',resp:'',chap:'',ice:''});
  let races=chapStore.get('chap_races',['Sardi','Beni Guil','Timahdite',"D'man",'Boujaad']);
  let moutons=chapStore.get('chap_moutons',[]);
  let achatsGroupes=chapStore.get('chap_achats_groupes',[]);
  let archives=chapStore.get('chap_archives',[]);
  let fournisseurs=chapStore.get('chap_fournisseurs',[]);
  let selectionSortie=[];
  let recItems=[{race:races[0],poidsTotal:'',prixKg:'',total:0}];
  let currentImageVente=null;
  function initIcons(){try{if(window.lucide) lucide.createIcons();}catch(e){}}
  function updateRaceSelects(){let opts=races.map(r=>`<option value="${r}">${r}</option>`).join('');if($('#fRace')) $('#fRace').innerHTML='<option value="">Toutes</option>'+opts;}
  function fillRaceSelects(){let opts=races.map(r=>`<option value="${r}">${r}</option>`).join('');if($('#venteRaceSelect')) $('#venteRaceSelect').innerHTML=opts;}
  function renderRaces(){let c=$('#racesList');if(!c)return;c.innerHTML=races.map((r,i)=>`<span class="tag-pill">${r}<span class="close" data-idx="${i}" style="cursor:pointer;">✕</span></span>`).join('');$$('.close').forEach(btn=>btn.addEventListener('click',e=>{let idx=parseInt(e.target.dataset.idx);if(races.length<=1){toast('Minimum 1 race','warn');return;}races.splice(idx,1);chapStore.set('chap_races',races);renderRaces();updateRaceSelects();renderPrixJour();fillRaceSelects();}));}
  function addRace(){let v=$('#newRace').value.trim();if(!v)return;if(races.includes(v)){toast('Race existante','warn');return;}races.push(v);chapStore.set('chap_races',races);renderRaces();updateRaceSelects();renderPrixJour();fillRaceSelects();toast('Race ajoutée');$('#newRace').value='';}
  // Réception groupée
  function renderRecTable(){
    let tbody=$('#recTableBody'); if(!tbody) return;
    let html='';
    for(let i=0;i<recItems.length;i++){
      let it=recItems[i];
      let raceOpts=races.map(r=>`<option value="${r}" ${it.race===r?'selected':''}>${r}</option>`).join('');
      let total=(parseFloat(it.poidsTotal)||0)*(parseFloat(it.prixKg)||0);
      html+=`<tr><td><select class="input-std text-xs field-race" data-idx="${i}">${raceOpts}</select></td><td class="text-right"><input type="number" step="0.1" value="${it.poidsTotal||''}" class="w-24 text-right input-std text-xs field-poids" data-idx="${i}"></td><td class="text-right"><input type="number" step="0.01" value="${it.prixKg||''}" class="w-24 text-right input-std text-xs field-prix" data-idx="${i}"></td><td class="text-right font-bold text-emerald-400 cell-total">${fmtDH(total)}</td><td><button class="del-btn text-red-400 p-1" data-idx="${i}">✕</button></td></tr>`;
    }
    tbody.innerHTML=html;
    $$('.field-race').forEach(s=>s.addEventListener('change',e=>{let idx=parseInt(e.target.dataset.idx);recItems[idx].race=e.target.value;renderRecTable();}));
    $$('.field-poids').forEach(inp=>inp.addEventListener('input',e=>{let idx=parseInt(e.target.dataset.idx);recItems[idx].poidsTotal=e.target.value;updateRecRowTotal(idx);}));
    $$('.field-prix').forEach(inp=>inp.addEventListener('input',e=>{let idx=parseInt(e.target.dataset.idx);recItems[idx].prixKg=e.target.value;updateRecRowTotal(idx);}));
    $$('.del-btn').forEach(btn=>btn.addEventListener('click',e=>{let idx=parseInt(e.currentTarget.dataset.idx);recItems.splice(idx,1);renderRecTable();}));
    updateRecGrandTotal();
  }
  function updateRecRowTotal(idx){let total=(parseFloat(recItems[idx].poidsTotal)||0)*(parseFloat(recItems[idx].prixKg)||0);let row=$('#recTableBody')?.querySelectorAll('tr')[idx];if(row) row.querySelector('.cell-total').textContent=fmtDH(total);updateRecGrandTotal();}
  function updateRecGrandTotal(){let grand=recItems.reduce((s,i)=>s+(parseFloat(i.poidsTotal)||0)*(parseFloat(i.prixKg)||0),0);$('#recTotal').textContent='Total: '+fmtDH(grand);}
  function saveReception(){
    if(recItems.length===0||recItems.every(i=>!parseFloat(i.poidsTotal))){toast('Ajoutez au moins une race avec un poids >0','warn');return;}
    let bon=$('#recBon').value.trim(), date=$('#recDate').value||todayStr(), fournisseur=$('#recFournisseur').value.trim();
    let details=[];
    for(let it of recItems){let poids=parseFloat(it.poidsTotal)||0, prix=parseFloat(it.prixKg)||0;if(poids>0 && prix>0) details.push({race:it.race,poidsTotal:poids,prixKg:prix,total:poids*prix});}
    if(details.length===0){toast('Aucune ligne valide','warn');return;}
    let recId=Date.now();
    let achatGroup={id:recId,type:'achat_groupe',bon,date,fournisseur,details,total:details.reduce((s,d)=>s+d.total,0)};
    achatsGroupes.push(achatGroup); chapStore.set('chap_achats_groupes',achatsGroupes);
    archives.push({id:recId,type:'achat_groupe',bon,date,fournisseur,moutons:details.length,total:achatGroup.total,details,image:''}); chapStore.set('chap_archives',archives);
    // Mise à jour des prix d'achat des ventes du jour
    let updated=0;
    for(let vente of moutons){if(vente.statut==='vendu' && vente.dateSortie===date){let match=details.find(d=>d.race===vente.race);if(match){vente.prixAchat=match.prixKg;updated++;}}}
    chapStore.set('chap_moutons',moutons);
    toast(`Réception enregistrée (${details.length} races). ${updated} ventes mises à jour avec coût d'achat.`);
    let pbtn=$('#btnPrintLastRec');
    if(pbtn){pbtn.style.display='inline-flex';pbtn.onclick=()=>window.printArchive(recId);}
    let blbtn=$('#btnPrintBLFrn');
    if(blbtn){blbtn.style.display='inline-flex';blbtn.dataset.recid=recId;}
    recItems=[{race:races[0]||'',poidsTotal:'',prixKg:'',total:0}]; renderRecTable();
    $('#recBon').value=''; $('#recFournisseur').value=''; $('#recDate').value=todayStr();
    renderStock(); renderRapports(); renderArchives();
  }
  // Ventes
  function renderPrixJour(){let c=$('#prixJourList'); if(!c)return; let today=todayStr(), pj=chapStore.get(`chap_prix_jour_${today}`,{}); c.innerHTML=races.map(r=>`<div class="flex items-center gap-2"><span class="text-xs font-medium w-20 text-gray-300">${r}</span><input type="number" step="0.01" value="${pj[r]||''}" class="input-std text-xs flex-1 prix-jour-input" data-race="${r}" placeholder="DH/kg"></div>`).join('');}
  function fixerPrixJour(){let today=todayStr(), pj={}; $$('.prix-jour-input').forEach(i=>{pj[i.dataset.race]=parseFloat(i.value)||0;}); chapStore.set(`chap_prix_jour_${today}`,pj); toast('Prix du jour fixés !');}
  function getPrixJourRace(race){let today=todayStr();return chapStore.get(`chap_prix_jour_${today}`,{})[race]||0;}
  function calcVenteTotal(){let p=parseFloat($('#ventePoidsInput').value)||0, race=$('#venteRaceSelect').value, prix=getPrixJourRace(race), total=p*prix; let disp=$('#venteTotalDisplay');if(disp){if(prix>0) disp.textContent=`Prix/kg: ${fmtDH(prix)} → Total: ${fmtDH(total)}`; else {disp.textContent='⚠️ Fixez le prix du jour pour cette race';disp.style.color='#f59e0b';}if(prix>0) disp.style.color='';}}
  function addTagToSelection(){
    let tag=$('#venteTagSearch').value.trim(), race=$('#venteRaceSelect').value, poids=parseFloat($('#ventePoidsInput').value)||0, prixVente=getPrixJourRace(race);
    if(!tag||!race||!poids){toast('Remplissez TAG, race et poids','warn');return;} if(!prixVente){toast('Prix du jour non fixé pour cette race','warn');return;}
    if(selectionSortie.some(s=>s.tag===tag)){toast('TAG déjà dans le panier','warn');return;}
    selectionSortie.push({tag,race,poids,prixVente,totalVente:poids*prixVente,prixAchat:0});
    $('#venteTagSearch').value=''; $('#ventePoidsInput').value=''; $('#venteTotalDisplay').textContent='';
    renderSorties();
  }
  function renderSorties(){
    let selBody=$('#selBody'); if(!selBody) return; selBody.innerHTML='';
    let totalVente=0;
    for(let i=0;i<selectionSortie.length;i++){
      let s=selectionSortie[i];
      let tr=document.createElement('tr');
      tr.innerHTML=`<td class="font-mono">${s.tag}</td><td>${s.race}</td><td class="text-right">${s.poids} kg</td><td class="text-right">${fmtDH(s.prixVente)}/kg</td><td class="text-right font-bold text-emerald-400">${fmtDH(s.totalVente)}</td><td><button class="del-sel-btn text-red-400 p-1" data-sidx="${i}">✕</button></td>`;
      selBody.appendChild(tr);
      totalVente+=s.totalVente;
    }
    $$('.del-sel-btn').forEach(btn=>btn.addEventListener('click',e=>{let idx=parseInt(e.target.dataset.sidx);selectionSortie.splice(idx,1);renderSorties();}));
    $('#selCount').textContent=selectionSortie.length;
    $('#selMarge').textContent=`Total: ${fmtDH(totalVente)}`;
    // Historique du jour
    let today=todayStr();
    let histBody=$('#histBody'); if(histBody) histBody.innerHTML=moutons.filter(m=>m.statut==='vendu' && m.dateSortie===today).map(m=>`<tr><td>${m.tag}</td><td>${m.client||'-'}</td><td class="text-right">${fmtDH(m.prixVente)}</td><td class="badge ${m.livraison==='livree'?'badge-livred':'badge-waiting'}">${m.livraison==='livree'?'✅ Livrée':'🕐 Attente'}</td></tr>`).join('');
  }
  function validerVente(){
    if(!selectionSortie.length){toast('Aucun mouton','warn');return;}
    let date=$('#venteDate').value||todayStr(), client=$('#venteClient').value, tel=$('#venteTel').value, livraison=$('#venteLivraison').value;
    for(let s of selectionSortie){
      moutons.push({tag:s.tag, race:s.race, poids:s.poids, prixAchat:0, dateEntree:date, bonNumero:'VENTE_DIRECTE', fournisseur:'-', statut:'vendu', dateSortie:date, prixVenteKg:s.prixVente, prixVente:s.totalVente, client, telephone:tel, livraison});
    }
    let venteId=Date.now();
    archives.push({id:venteId,type:'vente',bon:'VNT-'+date.replace(/-/g,''),date,client,telephone:tel,livraison,moutons:selectionSortie.length,total:selectionSortie.reduce((a,b)=>a+b.totalVente,0),details:selectionSortie.map(s=>({tag:s.tag,race:s.race,poids:s.poids,prixVente:s.prixVente,totalVente:s.totalVente,livraison})),image:currentImageVente?URL.createObjectURL(currentImageVente):''});
    chapStore.set('chap_archives',archives); chapStore.set('chap_moutons',moutons);
    toast(`${selectionSortie.length} vente(s) enregistrée(s)`);
    selectionSortie=[]; $('#venteClient').value=''; $('#venteTel').value=''; $('#venteTagSearch').value=''; $('#ventePoidsInput').value=''; $('#venteTotalDisplay').textContent='';
    currentImageVente=null; let pv=$('#previewVente'); if(pv){pv.style.display='none';pv.src='';} $('#dropPlaceholderVente').style.display='block'; $('#btnOCRvente').disabled=true; $('#venteScanResult').style.display='none';
    renderSorties(); renderStock(); renderRapports(); renderLivraisons(); renderArchives();
  }
  // Stock / Vendus
  function renderStock(){
    let filtered=moutons.filter(m=>m.statut==='vendu');
    let raceF=$('#fRace').value, livF=$('#fStatut').value, search=$('#fSearch').value.trim().toLowerCase();
    if(raceF) filtered=filtered.filter(m=>m.race===raceF);
    if(livF) filtered=filtered.filter(m=>m.livraison===livF);
    if(search) filtered=filtered.filter(m=>m.tag.toLowerCase().includes(search)||m.race.toLowerCase().includes(search));
    let html=filtered.map(m=>`<tr><td class="font-mono">${m.tag}</td><td>${m.race}</td><td class="text-right">${m.poids}</td><td class="text-right">${fmtDH(m.prixVenteKg)}</td><td class="text-right">${fmtDH(m.prixAchat||0)}</td><td>${m.client||'-'}</td><td><span class="badge ${m.livraison==='livree'?'badge-livred':'badge-waiting'}">${m.livraison==='livree'?'Livrée':'Attente'}</span></td></tr>`).join('');
    $('#stockBody').innerHTML=html||'<tr><td colspan="7" class="text-center">Aucune vente</td></tr>';
    let totalVendus=moutons.filter(m=>m.statut==='vendu').length;
    let caTotal=moutons.reduce((s,m)=>s+(m.prixVente||0),0);
    let poidsTotal=moutons.reduce((s,m)=>s+m.poids,0);
    let ventesAuj=moutons.filter(m=>m.dateSortie===todayStr()).length;
    $('#stTotal').textContent=totalVendus; $('#stValue').textContent=fmtDH(caTotal); $('#stPoids').textContent=poidsTotal.toFixed(1)+' kg'; $('#stToday').textContent=ventesAuj;
  }
  function exportStockXLS(){let data=moutons.filter(m=>m.statut==='vendu').map(m=>({TAG:m.tag,Race:m.race,Poids:m.poids,'Prix vente/kg':m.prixVenteKg,'Prix achat/kg':m.prixAchat||0,Client:m.client||'',Livraison:m.livraison}));if(!data.length){toast('Aucune donnée','warn');return;}let ws=XLSX.utils.json_to_sheet(data);let wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Vendus');XLSX.writeFile(wb,'ventes_'+todayStr()+'.xlsx');toast('Export OK');}
  function exportStockPDF(){if(typeof window.jspdf==='undefined')return;let doc=new window.jspdf.jsPDF();doc.text(params.nom||'Chapiteau',14,15);let data=moutons.filter(m=>m.statut==='vendu').map(m=>[m.tag,m.race,m.poids,m.prixVenteKg,m.prixAchat||0,m.client||'']);doc.autoTable({startY:20,head:[['TAG','Race','Poids','Prix vente/kg','Prix achat/kg','Client']],body:data,styles:{fontSize:8}});doc.save('ventes_'+todayStr()+'.pdf');toast('PDF OK');}
  // Livraisons
  function renderLivraisons(){
    let filtre=$('#livFiltre').value, search=$('#livSearch').value.trim().toLowerCase();
    let filtered=moutons.filter(m=>m.statut==='vendu' && (!filtre || m.livraison===filtre) && (!search || m.tag.includes(search)||(m.client||'').toLowerCase().includes(search)));
    $('#livBody').innerHTML=filtered.map(m=>`<tr><td class="font-mono">${m.tag}</td><td>${m.client||'-'}</td><td>${m.telephone||'-'}</td><td class="text-right">${fmtDH(m.prixVente)}</td><td><span class="badge ${m.livraison==='livree'?'badge-livred':'badge-waiting'}">${m.livraison==='livree'?'Livrée':'Attente'}</span></td><td><button class="btn-emerald btn-sm" onclick="window.toggleLivraison('${m.tag}')">${m.livraison==='livree'?'🔄 Attente':'✅ Livrée'}</button></td></tr>`).join('');
    if(filtered.length===0) $('#livBody').innerHTML='<tr><td colspan="6" class="text-center">Aucune livraison</td></tr>';
  }
  window.toggleLivraison=function(tag){let m=moutons.find(m=>m.tag===tag);if(m){m.livraison=m.livraison==='livree'?'en_attente':'livree';chapStore.set('chap_moutons',moutons);renderLivraisons();renderSorties();toast('Statut mis à jour');}};
  // Archives
  function renderArchives(){
    let from=$('#archDateFrom').value, to=$('#archDateTo').value, search=$('#archSearch').value.trim().toLowerCase();
    let all=[...archives,...achatsGroupes.map(a=>({...a,type:'achat_groupe'}))];
    let filtered=all.filter(a=>{if(from && a.date<from) return false; if(to && a.date>to) return false; if(search && !(a.bon?.toLowerCase().includes(search)||a.fournisseur?.toLowerCase().includes(search)||a.client?.toLowerCase().includes(search))) return false; return true;}).sort((a,b)=>b.id-a.id);
    let container=$('#archivesList'); if(!container)return;
    container.innerHTML=filtered.map(a=>{
      let detailsHtml='';
      if(a.type==='achat_groupe' && a.details) detailsHtml=`<div class="mt-2 text-xs text-gray-400"><strong>Détail par race:</strong> ${a.details.map(d=>`${d.race}: ${d.poidsTotal}kg x ${fmtDH(d.prixKg)} = ${fmtDH(d.total)}`).join(' · ')}</div>`;
      const isCancelled=!!a.annule;
      const blBtn=a.type==='achat_groupe'?`<button class="btn-outline btn-sm text-blue-400" onclick="window.printBLFrn(${a.id},false)">🧾 BL/Facture</button><button class="btn-outline btn-sm text-red-400" onclick="window.printBLFrn(${a.id},true)" title="Facture BL Annulé — en-tête fournisseur">🚫 BL Annulé</button>`:'';
      const cancelBadge=isCancelled?`<span class="badge" style="background:#7f1d1d;color:#fca5a5;margin-left:6px">ANNULÉ</span>`:'';
      return `<div class="card" style="${isCancelled?'border-left:3px solid #dc2626;opacity:.85':''}">
        <div class="flex justify-between items-start mb-2">
          <div><span class="font-bold text-white">${a.bon||'-'}</span>${cancelBadge}<span class="text-xs text-gray-400 ml-2">${a.date}</span></div>
          <div class="flex gap-1 flex-wrap justify-end">
            <button class="btn-outline btn-sm" onclick="window.viewArchive(${a.id})">👁️ Voir</button>
            <button class="btn-outline btn-sm" onclick="window.printArchive(${a.id})">🖨️ Imprimer</button>
            ${blBtn}
            ${a.type==='achat_groupe'?`<button class="btn-outline btn-sm ${isCancelled?'text-emerald-400':'text-amber-400'}" onclick="window.toggleAnnuleBL(${a.id})">${isCancelled?'✅ Rétablir':'🚫 Marquer annulé'}</button>`:''}
            <button class="btn-danger btn-sm" onclick="window.deleteArchive(${a.id})">✕</button>
          </div>
        </div>
        <div class="flex gap-4 text-xs text-gray-400 flex-wrap">
          <span>Type: ${a.type==='achat_groupe'?'Réception groupée':'Vente'}</span>
          <span>${a.fournisseur||a.client||'-'}</span>
          <span>Montant: ${fmtDH(a.total)}</span>
        </div>
        ${detailsHtml}
        ${a.image?`<img src="${a.image}" class="max-h-24 rounded-lg mt-2">`:''}
      </div>`;
    }).join('');
  }
  /* ─────────────────────────────────────────────────────────────────
     NOMBRE EN LETTRES (Français – Dirhams Marocains)
  ───────────────────────────────────────────────────────────────── */
  function nombreEnLettres(n){
    if(isNaN(n)||n<0) return '';
    n=Math.round(n*100)/100;
    const entier=Math.floor(n);
    const centimes=Math.round((n-entier)*100);
    const u=['','un','deux','trois','quatre','cinq','six','sept','huit','neuf','dix','onze','douze','treize','quatorze','quinze','seize','dix-sept','dix-huit','dix-neuf'];
    const d=['','','vingt','trente','quarante','cinquante','soixante','soixante','quatre-vingt','quatre-vingt'];
    function dizaine(n){
      if(n<20) return u[n];
      let q=Math.floor(n/10), r=n%10;
      if(q===7||q===9){
        return d[q]+(r===0?'':(q===9&&r===0?'':''))+'-'+u[10+r];
      }
      return d[q]+(r===0?'':(r===1&&q!==8?' et un':'-'+u[r]));
    }
    function centaine(n){
      if(n===0) return '';
      let c=Math.floor(n/100), r=n%100;
      if(c===0) return dizaine(r);
      if(c===1) return 'cent'+(r>0?' '+dizaine(r):'');
      return u[c]+' cent'+(r>0?' '+dizaine(r):c>1&&r===0?'s':'');
    }
    function millier(n){
      if(n===0) return 'zéro';
      let mil=Math.floor(n/1000), r=n%1000, res='';
      if(mil>0){
        if(mil===1) res='mille';
        else res=centaine(mil)+' mille';
        if(r>0) res+=' '+centaine(r);
      } else res=centaine(r);
      return res;
    }
    let res=millier(entier);
    if(entier===0) res='zéro';
    res=res.charAt(0).toUpperCase()+res.slice(1)+' Dirham'+(entier>1?'s':'');
    if(centimes>0) res+=' et '+dizaine(centimes)+' Centime'+(centimes>1?'s':'');
    return res;
  }

  /* ─────────────────────────────────────────────────────────────────
     SHARED CSS injected into every bon window
  ───────────────────────────────────────────────────────────────── */
  const BON_BASE_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap');
*{font-family:'Inter',sans-serif;box-sizing:border-box;margin:0;padding:0}
body{background:#f1f5f9;min-height:100vh;display:flex;flex-direction:column;align-items:center;padding:28px 16px 40px}
.page{width:780px;max-width:100%;background:#fff;border-radius:24px;overflow:hidden;box-shadow:0 32px 80px rgba(0,0,0,.16)}
/* ── actions bar ── */
.actions{display:flex;gap:10px;justify-content:center;padding:16px 24px;border-top:1px solid #e2e8f0}
.btn-print{padding:11px 32px;border-radius:12px;font-size:14px;font-weight:700;cursor:pointer;border:none;color:#fff;display:flex;align-items:center;gap:8px;letter-spacing:.2px}
.btn-pdf{padding:11px 24px;border-radius:12px;font-size:14px;font-weight:700;cursor:pointer;border:none;color:#fff;background:linear-gradient(135deg,#dc2626,#ef4444);display:flex;align-items:center;gap:8px}
.btn-close{padding:11px 24px;border-radius:12px;font-size:14px;cursor:pointer;border:1px solid #cbd5e1;background:#fff;color:#64748b;font-weight:600}
.montant-lettres{background:#f0fdf4;border:1.5px solid #bbf7d0;border-radius:12px;padding:12px 18px;margin-top:16px;display:flex;gap:10px;align-items:flex-start}
.montant-lettres-lbl{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#16a34a;white-space:nowrap;padding-top:2px}
.montant-lettres-val{font-size:13px;font-weight:700;color:#166534;font-style:italic;line-height:1.4}
/* ── footer ── */
.bon-foot{display:flex;justify-content:space-between;align-items:center;padding:14px 32px;background:#f8fafc;border-top:1px solid #e2e8f0}
.bon-foot-brand{font-size:11px;color:#94a3b8}
.bon-foot-total{font-size:20px;font-weight:900}
/* ── signatures ── */
.sigs{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:4px}
.sig{border:1.5px dashed;border-radius:14px;padding:18px 20px;min-height:110px;display:flex;flex-direction:column}
.sig-lbl{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:1px}
.sig-who{font-size:13px;font-weight:600;margin-top:5px;color:#374151}
.sig-line{margin-top:auto;padding-top:12px;border-top:1px dashed #d1d5db;font-size:10px;color:#cbd5e1;text-align:center}
/* ── table shared ── */
table{width:100%;border-collapse:collapse;border-radius:14px;overflow:hidden;border:1px solid}
th{padding:11px 14px;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.6px}
th:not(:first-child){text-align:right}
td{padding:12px 14px;font-size:13px;border-bottom:1px solid}
td:not(:first-child){text-align:right}
tr:nth-child(even) td{background:#fafafa}
tr:last-child td{border-bottom:none}
.tot-row td{font-weight:800!important;font-size:14px!important;border:none!important}
@media print{body{background:#fff;padding:0}.page{box-shadow:none;border-radius:0;width:100%}.actions{display:none!important}}
`;

  const BON_PDF_SCRIPTS = `
<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"><\/script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js"><\/script>
<script>
/* Strip all emoji / non-latin characters so jsPDF renders cleanly */
function cleanText(s){
  return (s||'').replace(/[\\u{1F000}-\\u{1FFFF}|\\u{2600}-\\u{27BF}|\\u{2300}-\\u{23FF}|\\u{FE00}-\\u{FEFF}|\\u{1F300}-\\u{1F9FF}]/gu,'').replace(/[^\\u0000-\\u00FF\\u0100-\\u024F]/g,'').trim();
}

function exportBonPDF(){
  if(typeof window.jspdf==='undefined'){
    alert('Bibliothèque PDF en cours de chargement, veuillez réessayer dans 2 secondes.');
    return;
  }
  const {jsPDF}=window.jspdf;
  const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
  const PW=210, PH=297;
  const ML=14, MR=14, TW=PW-ML-MR; // margins & text width

  // ── Palette selon type de document ──
  const page=document.querySelector('.page');
  const isFacture=!!page.querySelector('.parties');
  const isVente=document.title.toLowerCase().includes('vente');
  // couleur principale : bleu marine, vert, ou ambre
  const C1 = isFacture ? [15,52,110]  : isVente ? [120,53,15]  : [4,47,46];
  const C2 = isFacture ? [29,78,216]  : isVente ? [180,83,9]   : [5,95,70];
  const C3 = isFacture ? [219,234,254]: isVente ? [254,243,199]: [209,250,229];
  const CT = isFacture ? [29,78,216]  : isVente ? [146,64,14]  : [6,95,70];

  const docTitle=cleanText(document.title)||'Document';

  // ═══════════════════════════════════════════════════════════════
  // HEADER BAND
  // ═══════════════════════════════════════════════════════════════
  // Fond dégradé simulé par deux rectangles
  doc.setFillColor(...C1); doc.rect(0,0,PW,38,'F');
  doc.setFillColor(...C2); doc.rect(0,32,PW,6,'F');

  // Barre latérale décorative
  doc.setFillColor(255,255,255); doc.setGState&&doc.setGState(doc.GState?doc.GState({opacity:.15}):{});
  doc.rect(PW-52,0,52,38,'F');
  // reset opacity
  try{doc.setGState(doc.GState({opacity:1}));}catch(e){}

  // Nom organisme
  const orgName=cleanText(page.querySelector('.org-name')?.textContent||'');
  doc.setTextColor(255,255,255);
  doc.setFontSize(17);doc.setFont(undefined,'bold');
  doc.text(orgName,ML,13);

  // Meta organisme (adresse, tel, ICE)
  const rawMeta=(page.querySelector('.org-meta')?.textContent||'').replace(/\\s+/g,' ').trim();
  const orgMeta=cleanText(rawMeta).substring(0,100);
  doc.setFontSize(7.5);doc.setFont(undefined,'normal');
  doc.setTextColor(200,220,255);
  doc.text(orgMeta,ML,20,{maxWidth:130});

  // Badge type + numéro (coin supérieur droit)
  const bonType=cleanText(page.querySelector('.bon-type,.doc-type')?.textContent||'');
  const bonNum=cleanText(page.querySelector('.bon-num,.doc-num')?.textContent||'');
  doc.setTextColor(255,255,255);
  doc.setFontSize(7);doc.setFont(undefined,'bold');
  doc.text(bonType.toUpperCase(),PW-ML,9,{align:'right'});
  doc.setFontSize(14);doc.setFont(undefined,'bold');
  doc.text(bonNum,PW-ML,19,{align:'right'});

  let y=46;

  // ═══════════════════════════════════════════════════════════════
  // CHIPS — Date / N° BL / Nb races
  // ═══════════════════════════════════════════════════════════════
  const chips=[...page.querySelectorAll('.chip')];
  if(chips.length){
    const cw=(TW/Math.min(chips.length,4))-2;
    chips.slice(0,4).forEach((c,i)=>{
      const bx=ML+i*(cw+2);
      doc.setFillColor(...C3);doc.setDrawColor(...C2);
      doc.roundedRect(bx,y,cw,13,2,2,'FD');
      const lbl=cleanText(c.querySelector('.chip-lbl')?.textContent||'').toUpperCase();
      const val=cleanText(c.querySelector('.chip-val')?.textContent||'');
      doc.setTextColor(...CT);doc.setFontSize(6.5);doc.setFont(undefined,'bold');
      doc.text(lbl.substring(0,22),bx+3,y+5);
      doc.setTextColor(30,41,59);doc.setFontSize(8);doc.setFont(undefined,'bold');
      doc.text(val.substring(0,22),bx+3,y+10.5);
    });
    y+=18;
  }

  // ═══════════════════════════════════════════════════════════════
  // PARTIES — Acheteur / Fournisseur (Facture seulement)
  // ═══════════════════════════════════════════════════════════════
  const partyBoxes=[...page.querySelectorAll('.party-box')];
  if(partyBoxes.length===2){
    // Titre section
    doc.setFillColor(...C2);doc.rect(ML,y,TW,0.7,'F');
    doc.setTextColor(...CT);doc.setFontSize(7);doc.setFont(undefined,'bold');
    doc.text('INTERVENANTS',ML,y-1.5);
    y+=5;
    const bw=(TW-4)/2;
    partyBoxes.forEach((pb,pi)=>{
      const bx=ML+pi*(bw+4);
      doc.setFillColor(248,250,252);doc.setDrawColor(210,218,230);
      doc.roundedRect(bx,y,bw,30,2,2,'FD');
      // En-tête colorée de la boite
      doc.setFillColor(...C2);doc.roundedRect(bx,y,bw,7,2,2,'F');
      doc.rect(bx,y+5,bw,2,'F'); // Carré bas pour joindre au rectangle
      const lbl=cleanText(pb.querySelector('.party-lbl')?.textContent||'');
      doc.setTextColor(255,255,255);doc.setFontSize(7);doc.setFont(undefined,'bold');
      doc.text(lbl.replace(/acheteur/i,'ACHETEUR').replace(/fournisseur/i,'FOURNISSEUR').substring(0,28),bx+3,y+5);
      const pname=cleanText(pb.querySelector('.party-name')?.textContent||'');
      doc.setTextColor(15,23,42);doc.setFontSize(9);doc.setFont(undefined,'bold');
      doc.text(pname.substring(0,30),bx+3,y+14);
      const pmeta=cleanText((pb.querySelector('.party-meta')?.textContent||'').replace(/\\s+/g,' ').trim());
      doc.setFontSize(7);doc.setFont(undefined,'normal');doc.setTextColor(80,96,108);
      doc.text(pmeta.substring(0,40),bx+3,y+19,{maxWidth:bw-5});
      const ice=cleanText(pb.querySelector('.party-ice')?.textContent||'');
      if(ice){
        doc.setFillColor(...C3);doc.roundedRect(bx+3,y+24,bw-6,5,1,1,'F');
        doc.setTextColor(...CT);doc.setFontSize(7);doc.setFont(undefined,'bold');
        doc.text(ice.substring(0,32),bx+5,y+27.5);
      }
    });
    y+=36;
  }

  // ═══════════════════════════════════════════════════════════════
  // LIGNE SÉPARATRICE SECTION
  // ═══════════════════════════════════════════════════════════════
  function sectionTitle(title,yPos){
    doc.setFillColor(...C2);doc.rect(ML,yPos,3,5,'F');
    doc.setFillColor(...C3);doc.rect(ML+3,yPos,TW-3,5,'F');
    doc.setTextColor(...CT);doc.setFontSize(7.5);doc.setFont(undefined,'bold');
    doc.text(title.toUpperCase(),ML+6,yPos+3.8);
    return yPos+9;
  }

  y=sectionTitle('Detail de la commande',y);

  // ═══════════════════════════════════════════════════════════════
  // TABLEAU PRINCIPAL
  // ═══════════════════════════════════════════════════════════════
  const tables=[...page.querySelectorAll('table')];
  tables.forEach(table=>{
    const headRow=table.querySelector('thead tr');
    if(!headRow) return;
    const heads=[...headRow.querySelectorAll('th')].map(th=>cleanText(th.textContent));
    const rows=[...table.querySelectorAll('tbody tr')].map(tr=>
      [...tr.querySelectorAll('td')].map(td=>cleanText(td.textContent))
    );
    if(!heads.length||!rows.length) return;
    // Separate total row (last row with special class)
    const isTotRow=(row)=>row.some(c=>c.toUpperCase().includes('TOTAL'));
    const dataRows=rows.filter(r=>!isTotRow(r));
    const totRows=rows.filter(r=>isTotRow(r));

    doc.autoTable({
      startY:y,
      head:[heads],
      body:dataRows,
      foot:totRows.length?[totRows[0]]:[],
      margin:{left:ML,right:MR},
      styles:{fontSize:8.5,cellPadding:{top:3.5,bottom:3.5,left:4,right:4},textColor:[30,41,59]},
      headStyles:{
        fillColor:C2,
        textColor:[255,255,255],
        fontStyle:'bold',
        fontSize:7.5,
        halign:'right'
      },
      columnStyles:{0:{halign:'left',fontStyle:'bold'}},
      footStyles:{
        fillColor:C1,
        textColor:[255,255,255],
        fontStyle:'bold',
        fontSize:9,
        halign:'right'
      },
      alternateRowStyles:{fillColor:[248,250,252]},
      rowPageBreak:'auto',
      didDrawCell:(data)=>{
        // Ligne d'accentuation sous l'en-tête
        if(data.section==='head'&&data.row.index===0){
          doc.setFillColor(...C3);
        }
      }
    });
    y=doc.lastAutoTable.finalY+5;
  });

  // ═══════════════════════════════════════════════════════════════
  // MONTANT EN LETTRES
  // ═══════════════════════════════════════════════════════════════
  const montantLettres=cleanText(page.querySelector('.montant-lettres-val')?.textContent||'');
  if(montantLettres){
    doc.setFillColor(...C3);doc.setDrawColor(...C2);
    doc.roundedRect(ML,y,TW,11,2,2,'FD');
    doc.setTextColor(...C1);doc.setFontSize(7.5);doc.setFont(undefined,'bold');
    doc.text('Arrete a :',ML+3,y+4.5);
    doc.setFont(undefined,'italic');doc.setFontSize(8);doc.setTextColor(...CT);
    // wrap si long
    const lines=doc.splitTextToSize(montantLettres,TW-36);
    doc.text(lines[0]||'',ML+26,y+4.5);
    if(lines[1]) doc.text(lines[1],ML+26,y+9);
    y+=16;
  }

  // ═══════════════════════════════════════════════════════════════
  // TOTAL NET À PAYER (grand total)
  // ═══════════════════════════════════════════════════════════════
  const footTotal=cleanText(page.querySelector('.bon-foot-total')?.textContent||'');
  if(footTotal){
    doc.setFillColor(...C2);
    doc.roundedRect(PW-ML-72,y,72,14,2,2,'F');
    doc.setTextColor(255,255,255);doc.setFontSize(9);doc.setFont(undefined,'normal');
    doc.text('Net a payer',PW-ML-68,y+5.5);
    doc.setFontSize(12);doc.setFont(undefined,'bold');
    doc.text(footTotal,PW-ML-3,y+11,{align:'right'});
    y+=20;
  }

  // ═══════════════════════════════════════════════════════════════
  // SIGNATURES
  // ═══════════════════════════════════════════════════════════════
  const sigs=[...page.querySelectorAll('.sig')];
  if(sigs.length){
    y=sectionTitle('Signatures et validation',y);
    const sw=(TW-(sigs.length-1)*5)/sigs.length;
    sigs.forEach((sig,si)=>{
      const bx=ML+si*(sw+5);
      doc.setFillColor(252,253,254);doc.setDrawColor(...C2);
      doc.setLineDashPattern([2,1.5],0);
      doc.roundedRect(bx,y,sw,26,2,2,'FD');
      doc.setLineDashPattern([],0);
      // label
      const slbl=cleanText(sig.querySelector('.sig-lbl')?.textContent||'');
      doc.setFillColor(...C2);doc.roundedRect(bx,y,sw,6,2,2,'F');
      doc.rect(bx,y+4,sw,2,'F');
      doc.setTextColor(255,255,255);doc.setFontSize(7);doc.setFont(undefined,'bold');
      doc.text(slbl.substring(0,26),bx+3,y+4.8);
      // who
      const swho=cleanText(sig.querySelector('.sig-who')?.textContent||'');
      doc.setTextColor(15,23,42);doc.setFontSize(8.5);doc.setFont(undefined,'bold');
      doc.text(swho.substring(0,26),bx+3,y+13);
      // line
      doc.setDrawColor(210,220,230);doc.setLineDashPattern([1.5,1],0);
      doc.line(bx+4,y+21,bx+sw-4,y+21);
      doc.setLineDashPattern([],0);
      const sline=cleanText(sig.querySelector('.sig-line')?.textContent||'');
      doc.setTextColor(170,180,190);doc.setFontSize(6.5);doc.setFont(undefined,'normal');
      doc.text(sline.substring(0,28),bx+sw/2,y+24.5,{align:'center'});
    });
    y+=32;
  }

  // ═══════════════════════════════════════════════════════════════
  // PIED DE PAGE
  // ═══════════════════════════════════════════════════════════════
  doc.setFillColor(...C1);doc.rect(0,PH-12,PW,12,'F');
  doc.setTextColor(180,200,230);doc.setFontSize(7);doc.setFont(undefined,'normal');
  doc.text(cleanText(orgName)+' — '+cleanText(bonType)+' '+cleanText(bonNum),ML,PH-5);
  doc.text('Page 1/1  |  Genere le '+new Date().toLocaleDateString('fr-MA'),PW-ML,PH-5,{align:'right'});

  doc.save(docTitle.replace(/\\s+/g,'_')+'.pdf');
}
<\/script>`;

  /* ─────────────────────────────────────────────────────────────────
     BON DE RÉCEPTION
  ───────────────────────────────────────────────────────────────── */
  function buildBonReception(a, autoPrint){
    const p = params;
    const details = a.details || [];
    const total = a.total || details.reduce((s,d)=>s+d.total,0);
    const rows = details.map(d=>`
      <tr>
        <td><strong>${d.race}</strong></td>
        <td>${(d.poidsTotal||0).toLocaleString('fr-MA')} kg</td>
        <td>${(d.prixKg||0).toLocaleString('fr-MA')} DH</td>
        <td><strong style="color:#065f46">${(d.total||0).toLocaleString('fr-MA')} DH</strong></td>
      </tr>`).join('');

    return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Bon Réception ${a.bon||''}</title>
<style>
${BON_BASE_CSS}
/* ── RÉCEPTION palette verte ── */
.hd{background:linear-gradient(135deg,#052e16 0%,#065f46 55%,#059669 100%);color:#fff;padding:30px 32px 24px}
.hd-row{display:flex;justify-content:space-between;align-items:flex-start;gap:20px}
.org-logo{width:48px;height:48px;border-radius:14px;background:rgba(255,255,255,.15);display:flex;align-items:center;justify-content:center;font-size:26px;flex-shrink:0;border:2px solid rgba(255,255,255,.25)}
.org-info{flex:1}
.org-name{font-size:21px;font-weight:900;letter-spacing:-.5px;line-height:1.1}
.org-meta{font-size:11px;opacity:.75;margin-top:5px;line-height:1.7}
.bon-badge{text-align:right;flex-shrink:0}
.bon-type{font-size:9px;font-weight:700;letter-spacing:2px;text-transform:uppercase;opacity:.7;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);border-radius:8px;padding:4px 10px;display:inline-block;margin-bottom:6px}
.bon-num{font-size:26px;font-weight:900;letter-spacing:-1px}
.divider{height:1px;background:rgba(255,255,255,.2);margin:20px 0}
.chips{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.chip{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:12px;padding:10px 14px}
.chip-lbl{font-size:9px;opacity:.65;text-transform:uppercase;letter-spacing:.8px;font-weight:700}
.chip-val{font-size:13px;font-weight:700;margin-top:4px;line-height:1.2}
/* body */
.bon-body{padding:28px 32px}
.sec{margin-bottom:24px}
.sec-title{font-size:10px;font-weight:800;color:#6b7280;text-transform:uppercase;letter-spacing:1px;margin-bottom:12px;display:flex;align-items:center;gap:8px}
.sec-title::after{content:'';flex:1;height:1px;background:#e5e7eb}
table{border-color:#d1fae5}
th{background:linear-gradient(135deg,#ecfdf5,#d1fae5);color:#065f46;border-bottom:2px solid #a7f3d0}
td{color:#374151;border-bottom-color:#f0fdf4}
.tot-row td{background:linear-gradient(135deg,#052e16,#059669)!important;color:#fff!important}
.sig{border-color:#a7f3d0}
.sig-lbl{color:#059669}
.bon-foot-total{color:#065f46}
.btn-print{background:linear-gradient(135deg,#059669,#10b981)}
.actions{background:#f0fdf4;border-color:#d1fae5}
.montant-lettres{background:#f0fdf4;border-color:#a7f3d0}
.montant-lettres-lbl{color:#059669}
.montant-lettres-val{color:#065f46}
</style></head><body>
<div class="page">
  <!-- HEADER -->
  <div class="hd">
    <div class="hd-row">
      <div style="display:flex;align-items:flex-start;gap:14px;flex:1">
        <div class="org-logo">🐑</div>
        <div class="org-info">
          <div class="org-name">${p.nom||'Chapiteau Moutons Mtara'}</div>
          <div class="org-meta">
            ${p.ville?'📍 '+p.ville+(p.chap?' — Chapiteau N° '+p.chap:''):''}
            ${p.adresse?'<br>'+p.adresse:''}
            ${p.tel?'<br>☎ '+p.tel:''}
            ${p.ice?'<br>ICE: <strong>'+p.ice+'</strong>':''}
            ${p.resp?'<br>👤 Responsable : <strong>'+p.resp+'</strong>':''}
          </div>
        </div>
      </div>
      <div class="bon-badge">
        <div class="bon-type">Bon de Réception</div>
        <div class="bon-num">${a.bon||'—'}</div>
      </div>
    </div>
    <div class="divider"></div>
    <div class="chips">
      <div class="chip">
        <div class="chip-lbl">Date</div>
        <div class="chip-val">${a.date||'—'}</div>
      </div>
      <div class="chip">
        <div class="chip-lbl">Fournisseur</div>
        <div class="chip-val">${a.fournisseur||'—'}</div>
      </div>
      <div class="chip">
        <div class="chip-lbl">Nb races</div>
        <div class="chip-val">${details.length} race(s)</div>
      </div>
    </div>
  </div>

  <!-- BODY -->
  <div class="bon-body">
    <div class="sec">
      <div class="sec-title">Detail des achats par race</div>
      <table>
        <thead>
          <tr>
            <th>Race</th>
            <th>Poids total (kg)</th>
            <th>Prix unitaire (DH/kg)</th>
            <th>Total (DH)</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
          <tr class="tot-row">
            <td colspan="3" style="padding-left:14px;letter-spacing:.5px">TOTAL GÉNÉRAL</td>
            <td>${total.toLocaleString('fr-MA')} DH</td>
          </tr>
        </tbody>
      </table>
      <div class="montant-lettres">
        <span class="montant-lettres-lbl">Arrêté à :</span>
        <span class="montant-lettres-val">${nombreEnLettres(total)}</span>
      </div>
    </div>

    <div class="sec">
      <div class="sec-title">Signatures & Validation</div>
      <div class="sigs">
        <div class="sig">
          <div class="sig-lbl">Fournisseur</div>
          <div class="sig-who">${a.fournisseur||'.....................'}</div>
          <div class="sig-line">Signature &amp; Cachet</div>
        </div>
        <div class="sig">
          <div class="sig-lbl">Responsable</div>
          <div class="sig-who">${p.resp||'.....................'}</div>
          <div class="sig-line">Signature &amp; Cachet</div>
        </div>
      </div>
    </div>
  </div>

  <!-- FOOTER -->
  <div class="bon-foot">
    <div class="bon-foot-brand">${p.nom||'Chapiteau'} • ${a.bon||'—'} • ${a.date||''}</div>
    <div class="bon-foot-total">Total : ${total.toLocaleString('fr-MA')} DH</div>
  </div>

  <!-- ACTIONS -->
  <div class="actions">
    <button class="btn-print" onclick="window.print()">&#128438; Imprimer</button>
    <button class="btn-pdf" onclick="exportBonPDF()">&#128229; Exporter PDF</button>
    <button class="btn-close" onclick="window.close()">&#10005; Fermer</button>
  </div>
</div>
${BON_PDF_SCRIPTS}
${autoPrint?'<script>window.onload=function(){setTimeout(function(){window.print();},500);}<\/script>':''}
</body></html>`;
  }

  /* ─────────────────────────────────────────────────────────────────
     BON DE VENTE / LIVRAISON
  ───────────────────────────────────────────────────────────────── */
  function buildBonVente(a, autoPrint){
    const p = params;
    const details = a.details || [];
    const total = a.total || details.reduce((s,d)=>s+(d.totalVente||0),0);
    const livLabel = (s)=> s==='livree'?'✅ Livrée':'🕐 En attente';
    const livClass = (s)=> s==='livree'?'color:#065f46;background:#d1fae5':'color:#92400e;background:#fef3c7';

    const rows = details.map(d=>`
      <tr>
        <td><span style="font-family:monospace;font-weight:700;color:#1e293b">${d.tag||'—'}</span></td>
        <td>${d.race||'—'}</td>
        <td>${(d.poids||0).toLocaleString('fr-MA')} kg</td>
        <td>${(d.prixVente||0).toLocaleString('fr-MA')} DH/kg</td>
        <td><strong style="color:#b45309">${(d.totalVente||0).toLocaleString('fr-MA')} DH</strong></td>
        <td><span style="padding:3px 10px;border-radius:99px;font-size:11px;font-weight:700;${livClass(d.livraison||a.livraison)}">${livLabel(d.livraison||a.livraison)}</span></td>
      </tr>`).join('');

    const hasRows = details.length > 0;

    return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>Bon de Vente ${a.bon||''}</title>
<style>
${BON_BASE_CSS}
/* ── VENTE palette ambrée ── */
.hd{background:linear-gradient(135deg,#451a03 0%,#92400e 55%,#d97706 100%);color:#fff;padding:30px 32px 24px}
.hd-row{display:flex;justify-content:space-between;align-items:flex-start;gap:20px}
.org-logo{width:48px;height:48px;border-radius:14px;background:rgba(255,255,255,.15);display:flex;align-items:center;justify-content:center;font-size:26px;flex-shrink:0;border:2px solid rgba(255,255,255,.25)}
.org-info{flex:1}
.org-name{font-size:21px;font-weight:900;letter-spacing:-.5px;line-height:1.1}
.org-meta{font-size:11px;opacity:.75;margin-top:5px;line-height:1.7}
.bon-badge{text-align:right;flex-shrink:0}
.bon-type{font-size:9px;font-weight:700;letter-spacing:2px;text-transform:uppercase;opacity:.7;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);border-radius:8px;padding:4px 10px;display:inline-block;margin-bottom:6px}
.bon-num{font-size:26px;font-weight:900;letter-spacing:-1px}
.divider{height:1px;background:rgba(255,255,255,.2);margin:20px 0}
.chips{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.chip{background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:12px;padding:10px 14px}
.chip-lbl{font-size:9px;opacity:.65;text-transform:uppercase;letter-spacing:.8px;font-weight:700}
.chip-val{font-size:13px;font-weight:700;margin-top:4px;line-height:1.2}
/* body */
.bon-body{padding:28px 32px}
.sec{margin-bottom:24px}
.sec-title{font-size:10px;font-weight:800;color:#6b7280;text-transform:uppercase;letter-spacing:1px;margin-bottom:12px;display:flex;align-items:center;gap:8px}
.sec-title::after{content:'';flex:1;height:1px;background:#e5e7eb}
table{border-color:#fde68a}
th{background:linear-gradient(135deg,#fffbeb,#fef3c7);color:#92400e;border-bottom:2px solid #fcd34d}
td{color:#374151;border-bottom-color:#fffbeb}
.tot-row td{background:linear-gradient(135deg,#451a03,#d97706)!important;color:#fff!important}
.sig{border-color:#fcd34d}
.sig-lbl{color:#d97706}
.bon-foot-total{color:#92400e}
.btn-print{background:linear-gradient(135deg,#d97706,#f59e0b)}
.actions{background:#fffbeb;border-color:#fef3c7}
/* client block */
.client-block{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:24px}
.info-field{background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 16px}
.info-lbl{font-size:10px;font-weight:700;color:#6b7280;text-transform:uppercase;letter-spacing:.5px}
.info-val{font-size:14px;font-weight:600;color:#0f172a;margin-top:4px}
</style></head><body>
<div class="page">
  <!-- HEADER -->
  <div class="hd">
    <div class="hd-row">
      <div style="display:flex;align-items:flex-start;gap:14px;flex:1">
        <div class="org-logo">🛒</div>
        <div class="org-info">
          <div class="org-name">${p.nom||'Chapiteau Moutons Mtara'}</div>
          <div class="org-meta">
            ${p.ville?'📍 '+p.ville+(p.chap?' — Chapiteau N° '+p.chap:''):''}
            ${p.adresse?'<br>'+p.adresse:''}
            ${p.tel?'<br>☎ '+p.tel:''}
            ${p.resp?'<br>👤 Responsable : <strong>'+p.resp+'</strong>':''}
          </div>
        </div>
      </div>
      <div class="bon-badge">
        <div class="bon-type">Bon de Vente / Livraison</div>
        <div class="bon-num">${a.bon||'—'}</div>
      </div>
    </div>
    <div class="divider"></div>
    <div class="chips">
      <div class="chip">
        <div class="chip-lbl">Date</div>
        <div class="chip-val">${a.date||'—'}</div>
      </div>
      <div class="chip">
        <div class="chip-lbl">Client</div>
        <div class="chip-val">${a.client||'—'}</div>
      </div>
      <div class="chip">
        <div class="chip-lbl">Telephone</div>
        <div class="chip-val">${a.telephone||'—'}</div>
      </div>
      <div class="chip">
        <div class="chip-lbl">Livraison</div>
        <div class="chip-val">${a.livraison==='livree'?'Livree':'En attente'}</div>
      </div>
    </div>
  </div>

  <!-- BODY -->
  <div class="bon-body">
    ${hasRows?`
    <div class="sec">
      <div class="sec-title">Détail de la vente</div>
      <table>
        <thead>
          <tr>
            <th>N° TAG</th>
            <th>Race</th>
            <th>Poids (kg)</th>
            <th>Prix unitaire</th>
            <th>Total (DH)</th>
            <th>Statut</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
          <tr class="tot-row">
            <td colspan="4" style="padding-left:14px;letter-spacing:.5px">TOTAL GÉNÉRAL</td>
            <td>${total.toLocaleString('fr-MA')} DH</td>
            <td></td>
          </tr>
        </tbody>
      </table>
      <div class="montant-lettres" style="background:#fffbeb;border-color:#fcd34d">
        <span class="montant-lettres-lbl" style="color:#d97706">Arrêté à :</span>
        <span class="montant-lettres-val" style="color:#92400e">${nombreEnLettres(total)}</span>
      </div>
    </div>`:`<p style="color:#94a3b8;text-align:center;padding:24px 0;font-size:13px">Aucun détail disponible pour ce bon.</p>`}

    ${a.image?`<div class="sec"><div class="sec-title">Bon scanné</div><img src="${a.image}" style="max-width:100%;border-radius:12px;border:1px solid #e2e8f0"></div>`:''}

    <div class="sec">
      <div class="sec-title">Signatures & Validation</div>
      <div class="sigs">
        <div class="sig">
          <div class="sig-lbl">Client</div>
          <div class="sig-who">${a.client||'.....................'}</div>
          <div class="sig-line">Signature du client</div>
        </div>
        <div class="sig">
          <div class="sig-lbl">Responsable</div>
          <div class="sig-who">${p.resp||'.....................'}</div>
          <div class="sig-line">Signature &amp; Cachet</div>
        </div>
      </div>
    </div>
  </div>

  <!-- FOOTER -->
  <div class="bon-foot">
    <div class="bon-foot-brand">${p.nom||'Chapiteau'} • ${a.bon||'—'} • ${a.date||''}</div>
    <div class="bon-foot-total">Total : ${total.toLocaleString('fr-MA')} DH</div>
  </div>

  <!-- ACTIONS -->
  <div class="actions">
    <button class="btn-print" onclick="window.print()">&#128438; Imprimer</button>
    <button class="btn-pdf" onclick="exportBonPDF()">&#128229; Exporter PDF</button>
    <button class="btn-close" onclick="window.close()">&#10005; Fermer</button>
  </div>
</div>
${BON_PDF_SCRIPTS}
${autoPrint?'<script>window.onload=function(){setTimeout(function(){window.print();},500);}<\/script>':''}
</body></html>`;
  }

  /* ─────────────────────────────────────────────────────────────────
     DISPATCH viewArchive / printArchive
  ───────────────────────────────────────────────────────────────── */
  function openBon(id, autoPrint){
    let a=[...archives,...achatsGroupes].find(x=>x.id===id);
    if(!a){toast('Bon introuvable','err');return;}
    let html = a.type==='achat_groupe' ? buildBonReception(a,autoPrint) : buildBonVente(a,autoPrint);
    let w=window.open('','_blank','width=860,height=860,scrollbars=yes');
    if(w){w.document.open();w.document.write(html);w.document.close();}
  }
  window.viewArchive=function(id){openBon(id,false);};
  window.printArchive=function(id){openBon(id,true);};
  window.deleteArchive=function(id){if(!confirm('Supprimer ?'))return;archives=archives.filter(a=>a.id!==id);achatsGroupes=achatsGroupes.filter(a=>a.id!==id);chapStore.set('chap_archives',archives);chapStore.set('chap_achats_groupes',achatsGroupes);renderArchives();toast('Supprimé');};

  // Marquer/démarquer un BL comme annulé
  window.toggleAnnuleBL=function(id){
    let a=achatsGroupes.find(x=>x.id===id);
    let ar=archives.find(x=>x.id===id);
    if(a) a.annule=!a.annule;
    if(ar) ar.annule=!ar.annule;
    chapStore.set('chap_achats_groupes',achatsGroupes);
    chapStore.set('chap_archives',archives);
    renderArchives();
    toast((a?.annule||ar?.annule)?'BL marqué ANNULÉ':'BL rétabli');
  };

  // Imprimer BL/Facture depuis les archives (normal ou annulé)
  window.printBLFrn=function(id, annule){
    let a=[...achatsGroupes,...archives].find(x=>x.id===id);
    if(!a){toast('Bon introuvable','err');return;}
    let w=window.open('','_blank','width=900,height=900,scrollbars=yes');
    if(w){w.document.open();w.document.write(buildBonLivraisonFournisseur(a,false,annule));w.document.close();}
  };
  function exportArchivesPDF(){let doc=new window.jspdf.jsPDF();doc.text('Archives',14,15);let data=archives.map(a=>[a.bon,a.date,a.fournisseur||a.client||'-',a.moutons||'-',fmtDH(a.total)]);doc.autoTable({startY:20,head:[['Bon','Date','Client/Fournisseur','Nb articles','Total']],body:data});doc.save('archives.pdf');toast('PDF OK');}
  function exportArchivesXLS(){let data=archives.map(a=>({Bon:a.bon,Date:a.date,ClientFournisseur:a.fournisseur||a.client||'',Montant:a.total}));let ws=XLSX.utils.json_to_sheet(data);let wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Archives');XLSX.writeFile(wb,'archives.xlsx');toast('Excel OK');}
  // Rapports
  let chartV,chartP,chartA;
  function renderRapports(){
    let d=$('#rDate').value||todayStr();
    let ventes=moutons.filter(m=>m.statut==='vendu' && m.dateSortie===d);
    let CA=ventes.reduce((s,m)=>s+(m.prixVente||0),0);
    let totalAchat=ventes.reduce((s,m)=>s+((m.prixAchat||0)*m.poids),0);
    let marge=CA-totalAchat;
    $('#kVentes').textContent=ventes.length; $('#kCA').textContent=fmtDH(CA); $('#kMarge').textContent=fmtDH(marge); $('#kPoids').textContent=ventes.reduce((s,m)=>s+m.poids,0).toFixed(1)+' kg';
    let rBody=$('#rBody'); rBody.innerHTML=ventes.map(m=>`<tr><td>${m.dateSortie}</td><td class="font-mono">${m.tag}</td><td>${m.race}</td><td class="text-right">${m.poids} kg</td><td class="text-right">${fmtDH(m.prixVenteKg)}</td><td class="text-right text-emerald-400">${fmtDH(m.prixVente)}</td><td class="text-right">${fmtDH(m.prixAchat||0)}</td><td class="text-right ${(m.prixVente-(m.prixAchat||0)*m.poids)>=0?'text-emerald-400':'text-red-400'}">${fmtDH(m.prixVente-(m.prixAchat||0)*m.poids)}</td><td>${m.client||''}</td></tr>`).join('');
    let last7=[...Array(7)].map((_,i)=>{let d2=new Date();d2.setDate(d2.getDate()-6+i);return d2.toISOString().slice(0,10);});
    let counts=last7.map(day=>moutons.filter(m=>m.statut==='vendu' && m.dateSortie===day).length);
    if(chartV) chartV.destroy(); chartV=new Chart($('#chartVentes'),{type:'bar',data:{labels:last7.map(d=>d.slice(5)),datasets:[{label:'Ventes',data:counts,backgroundColor:'#10b981'}]},options:{plugins:{legend:{display:false}}}});
    let byRace={}; ventes.forEach(v=>byRace[v.race]=(byRace[v.race]||0)+1);
    if(chartP) chartP.destroy(); if(Object.keys(byRace).length) chartP=new Chart($('#chartRaces'),{type:'doughnut',data:{labels:Object.keys(byRace),datasets:[{data:Object.values(byRace),backgroundColor:['#10b981','#34d399','#6ee7b7','#a7f3d0']}]}});
  }
  function renderRapportsAchats(){
    let d=$('#rDateAchat').value||todayStr();
    let achats=achatsGroupes.filter(a=>a.date===d);
    let nbRaces=achats.reduce((s,a)=>s+a.details.length,0);
    let totalAchats=achats.reduce((s,a)=>s+a.total,0);
    let poidsTotal=achats.reduce((s,a)=>s+a.details.reduce((ss,dd)=>ss+dd.poidsTotal,0),0);
    let moyKg=poidsTotal>0?totalAchats/poidsTotal:0;
    $('#kNbAchats').textContent=nbRaces; $('#kTotalAchats').textContent=fmtDH(totalAchats); $('#kPoidsAchats').textContent=poidsTotal.toFixed(1)+' kg'; $('#kMoyAchats').textContent=fmtDH(moyKg)+'/kg';
    let rBody=$('#rBodyAchats'); rBody.innerHTML=achats.flatMap(a=>a.details.map(d=>`<tr><td>${a.date}</td><td class="font-mono">${a.bon}</td><td>${a.fournisseur||'-'}</td><td>${d.race}</td><td class="text-right">${d.poidsTotal} kg</td><td class="text-right">${fmtDH(d.prixKg)}</td><td class="text-right font-bold text-amber-400">${fmtDH(d.total)}</td></tr>`)).join('');
    let last7=[...Array(7)].map((_,i)=>{let d2=new Date();d2.setDate(d2.getDate()-6+i);return d2.toISOString().slice(0,10);});
    let countsA=last7.map(day=>achatsGroupes.filter(a=>a.date===day).reduce((s,a)=>s+a.details.length,0));
    if(chartA) chartA.destroy(); chartA=new Chart($('#chartAchats'),{type:'bar',data:{labels:last7.map(d=>d.slice(5)),datasets:[{label:'Achats (nb races)',data:countsA,backgroundColor:'#f59e0b'}]},options:{plugins:{legend:{display:false}}}});
  }
  function exportVentesXLS(){let data=moutons.filter(m=>m.statut==='vendu').map(m=>({Date:m.dateSortie,TAG:m.tag,Race:m.race,Poids:m.poids,'Prix vente/kg':m.prixVenteKg,'Total vente':m.prixVente,'Prix achat/kg':m.prixAchat||0,Marge:(m.prixVente||0)-((m.prixAchat||0)*m.poids),Client:m.client}));let ws=XLSX.utils.json_to_sheet(data);let wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Ventes');XLSX.writeFile(wb,'rapport_ventes.xlsx');toast('Export Ventes OK');}
  function exportAchatsXLS(){let data=achatsGroupes.flatMap(a=>a.details.map(d=>({Date:a.date,Bon:a.bon,Fournisseur:a.fournisseur,Race:d.race,'Poids total':d.poidsTotal,'Prix/kg':d.prixKg,'Total':d.total})));let ws=XLSX.utils.json_to_sheet(data);let wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Achats');XLSX.writeFile(wb,'rapport_achats.xlsx');toast('Export OK');}
  function exportAllXLS(){let wb=XLSX.utils.book_new(); let ventes=moutons.map(m=>({TAG:m.tag,Race:m.race,Poids:m.poids,'Prix vente/kg':m.prixVenteKg,'Prix achat/kg':m.prixAchat,Client:m.client,Date:m.dateSortie}));XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(ventes),'Ventes'); let achats=achatsGroupes.flatMap(a=>a.details.map(d=>({Date:a.date,Bon:a.bon,Fournisseur:a.fournisseur,Race:d.race,'Poids total':d.poidsTotal,'Prix/kg':d.prixKg,'Total':d.total})));XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(achats),'Achats');XLSX.writeFile(wb,'export_complet.xlsx');toast('Export complet');}
  function resetData(){if(confirm('Effacer TOUTES les données ?')){localStorage.clear();location.reload();}}
  // Scanner OCR (simplifié)
  function handleFile(file){if(!file)return;currentImageVente=file; let pv=$('#previewVente'); pv.src=URL.createObjectURL(file);pv.style.display='block';$('#dropPlaceholderVente').style.display='none';$('#btnOCRvente').disabled=false;}
  function doOCR(){if(!currentImageVente)return; toast('Scan simulé','warn'); $('#venteOCRText').value='[SIMULATION] Race: Sardi, 3 têtes 150kg'; $('#venteScanResult').style.display='block';}
  function analyserVente(){let txt=$('#venteOCRText').value; if(txt.includes('Sardi')){for(let i=0;i<3;i++) selectionSortie.push({tag:'SCAN_'+Date.now()+'_'+i,race:'Sardi',poids:50,prixVente:getPrixJourRace('Sardi'),totalVente:50*getPrixJourRace('Sardi'),prixAchat:0}); renderSorties(); toast('3 moutons Sardi ajoutés (simulation)');} else toast('Aucune donnée reconnue','warn');}
  // ── FOURNISSEURS ──────────────────────────────────────────────────
  function renderFournisseurs(){
    let search=($('#frnSearch')?.value||'').trim().toLowerCase();
    let filtered=fournisseurs.filter(f=>!search||(f.cnuf||'').toLowerCase().includes(search)||(f.nom||'').toLowerCase().includes(search)||(f.ice||'').toLowerCase().includes(search));
    let tbody=$('#frnTableBody'); if(!tbody) return;
    tbody.innerHTML=filtered.map(f=>`<tr>
      <td class="font-mono text-emerald-400">${f.cnuf||'—'}</td>
      <td class="font-semibold">${f.nom||'—'}</td>
      <td>${f.tel||'—'}</td>
      <td class="font-mono text-xs">${f.ice||'—'}</td>
      <td>${f.ville||'—'}</td>
      <td class="flex gap-1">
        <button class="btn-outline btn-sm frn-edit-btn" data-id="${f.id}">✏️</button>
        <button class="btn-danger btn-sm frn-del-btn" data-id="${f.id}">✕</button>
      </td>
    </tr>`).join('') || '<tr><td colspan="6" class="text-center text-gray-500">Aucun fournisseur enregistré</td></tr>';
    document.querySelectorAll('.frn-edit-btn').forEach(btn=>btn.addEventListener('click',e=>{
      let f=fournisseurs.find(x=>x.id==e.target.dataset.id); if(!f)return;
      $('#frnCNUF').value=f.cnuf||''; $('#frnNom').value=f.nom||''; $('#frnTel').value=f.tel||''; $('#frnVille').value=f.ville||''; $('#frnAdresse').value=f.adresse||''; $('#frnICE').value=f.ice||''; $('#frnRC').value=f.rc||''; $('#frnEditId').value=f.id;
      toast('Fournisseur chargé pour modification');
    }));
    document.querySelectorAll('.frn-del-btn').forEach(btn=>btn.addEventListener('click',e=>{
      if(!confirm('Supprimer ce fournisseur ?'))return;
      fournisseurs=fournisseurs.filter(x=>x.id!=e.target.dataset.id); chapStore.set('chap_fournisseurs',fournisseurs); renderFournisseurs(); toast('Fournisseur supprimé');
    }));
  }
  function saveFournisseur(){
    let cnuf=$('#frnCNUF').value.trim(), nom=$('#frnNom').value.trim();
    if(!cnuf||!nom){toast('CNUF et Nom obligatoires','warn');return;}
    let editId=$('#frnEditId').value;
    if(editId){
      let f=fournisseurs.find(x=>x.id==editId);
      if(f){f.cnuf=cnuf;f.nom=nom;f.tel=$('#frnTel').value.trim();f.ville=$('#frnVille').value.trim();f.adresse=$('#frnAdresse').value.trim();f.ice=$('#frnICE').value.trim();f.rc=$('#frnRC').value.trim();}
    } else {
      if(fournisseurs.find(x=>x.cnuf===cnuf)){toast('CNUF déjà existant','warn');return;}
      fournisseurs.push({id:Date.now(),cnuf,nom,tel:$('#frnTel').value.trim(),ville:$('#frnVille').value.trim(),adresse:$('#frnAdresse').value.trim(),ice:$('#frnICE').value.trim(),rc:$('#frnRC').value.trim()});
    }
    chapStore.set('chap_fournisseurs',fournisseurs); renderFournisseurs(); clearFrnForm(); toast('Fournisseur enregistré ✅');
  }
  function clearFrnForm(){
    ['frnCNUF','frnNom','frnTel','frnVille','frnAdresse','frnICE','frnRC'].forEach(id=>{let el=$('#'+id);if(el)el.value='';});
    $('#frnEditId').value='';
  }
  // Picker fournisseur depuis réception
  function openFrnPicker(){
    if(!fournisseurs.length){toast('Aucun fournisseur enregistré. Allez dans l\'onglet Fournisseurs.','warn');return;}
    let modal=document.createElement('div');
    modal.style.cssText='position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,.7);display:flex;align-items:flex-end;justify-content:center;padding:16px';
    modal.innerHTML=`<div style="background:#1e293b;border:1px solid #334155;border-radius:18px;width:100%;max-width:480px;max-height:70vh;overflow-y:auto;padding:20px">
      <div style="font-weight:700;color:#fff;margin-bottom:12px;font-size:15px">📋 Choisir un fournisseur</div>
      ${fournisseurs.map(f=>`<div class="frn-pick-item" data-cnuf="${f.cnuf}" data-nom="${f.nom}" data-ice="${f.ice||''}" data-tel="${f.tel||''}" data-ville="${f.ville||''}" style="padding:12px;border:1px solid #334155;border-radius:12px;margin-bottom:8px;cursor:pointer">
        <div style="font-weight:700;color:#10b981">${f.cnuf} — ${f.nom}</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:3px">${f.tel||''}${f.ville?' • '+f.ville:''}${f.ice?' • ICE: '+f.ice:''}</div>
      </div>`).join('')}
      <button onclick="this.closest('[style]').remove()" style="width:100%;margin-top:8px;padding:10px;border-radius:10px;border:1px solid #475569;background:transparent;color:#94a3b8;cursor:pointer">✕ Annuler</button>
    </div>`;
    modal.querySelectorAll('.frn-pick-item').forEach(item=>item.addEventListener('click',()=>{
      let d=item.dataset;
      $('#recFournisseur').value=d.nom+' ('+d.cnuf+')';
      let infoEl=$('#recFrnInfo'), infoContent=$('#recFrnInfoContent');
      if(infoEl && infoContent){
        infoContent.innerHTML=`<strong class="text-emerald-400">${d.nom}</strong> — CNUF: <span class="font-mono">${d.cnuf}</span>${d.ice?' — ICE: <span class="font-mono">'+d.ice+'</span>':''}${d.tel?' — ☎ '+d.tel:''}${d.ville?' — 📍'+d.ville:''}`;
        infoEl.style.display='block';
      }
      modal.remove();
    }));
    document.body.appendChild(modal);
  }

  // ── BON DE LIVRAISON / FACTURE FOURNISSEUR ────────────────────────
  function buildBonLivraisonFournisseur(a, autoPrint, annule=false){
    const p = params;
    const details = a.details || [];
    const total = a.total || details.reduce((s,d)=>s+d.total,0);
    const frnName = (a.fournisseur||'').replace(/\s*\(.*\)/,'').trim();
    const frnCnuf = (a.fournisseur||'').match(/\(([^)]+)\)/)?.[1]||'';
    const frnObj = fournisseurs.find(f=>f.cnuf===frnCnuf||f.nom===frnName)||null;

    // ── EN-TÊTE : toujours le FOURNISSEUR (émetteur de la facture)
    // L'organisme (acheteur) apparaît uniquement dans le bloc "Acheteur"
    const hdName    = frnObj ? frnObj.nom    : (a.fournisseur||'Fournisseur');
    const hdVille   = frnObj ? (frnObj.ville||'')   : '';
    const hdChap    = '';
    const hdAdresse = frnObj ? (frnObj.adresse||'') : '';
    const hdTel     = frnObj ? (frnObj.tel||'')     : '';
    const hdICE     = frnObj ? (frnObj.ice||'')     : '';
    const hdCNUF    = frnObj ? (frnObj.cnuf||'')    : '';
    const hdRC      = frnObj ? (frnObj.rc||'')      : '';

    const docTypeTxt = annule ? 'BON DE RETOUR / AVOIR ANNULÉ' : 'Bon de Livraison / Facture';
    const annuleBand = annule ? `
      <div style="background:linear-gradient(90deg,#dc2626,#ef4444);color:#fff;text-align:center;padding:10px;font-size:15px;font-weight:900;letter-spacing:3px;text-transform:uppercase;">
        &#10060; DOCUMENT ANNULÉ — BON DE RETOUR / AVOIR
      </div>` : '';
    const hdGrad = annule
      ? 'linear-gradient(135deg,#450a0a 0%,#991b1b 55%,#dc2626 100%)'
      : 'linear-gradient(135deg,#134e4a 0%,#0f766e 55%,#14b8a6 100%)';

    const rows = details.map((d,i)=>`
      <tr>
        <td style="text-align:center;color:#6b7280">${i+1}</td>
        <td><strong>${d.race}</strong></td>
        <td style="text-align:right">${(d.poidsTotal||0).toLocaleString('fr-MA')} kg</td>
        <td style="text-align:right">${(d.prixKg||0).toLocaleString('fr-MA')} DH</td>
        <td style="text-align:right"><strong style="color:#1d4ed8">${(d.total||0).toLocaleString('fr-MA')} DH</strong></td>
      </tr>`).join('');

    const numFacture = 'FAC-'+(a.bon||Date.now());

    return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>${annule?'BL Annule - Avoir':'Facture'} ${numFacture}</title>
<style>
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap');
*{font-family:'Inter',sans-serif;box-sizing:border-box;margin:0;padding:0}
body{background:#f1f5f9;min-height:100vh;display:flex;flex-direction:column;align-items:center;padding:28px 16px 40px}
.page{width:800px;max-width:100%;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.14)}
.hd{background:${hdGrad};color:#fff;padding:28px 32px 22px}
.hd-top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px}
.org-logo{width:52px;height:52px;border-radius:14px;background:rgba(255,255,255,.15);display:flex;align-items:center;justify-content:center;font-size:28px;flex-shrink:0;border:2px solid rgba(255,255,255,.3)}
.org-info{flex:1}
.org-name{font-size:20px;font-weight:900;letter-spacing:-.4px}
.org-meta{font-size:11px;opacity:.8;margin-top:5px;line-height:1.8}
.doc-badge{text-align:right;flex-shrink:0}
.doc-type{font-size:9px;font-weight:700;letter-spacing:2px;text-transform:uppercase;opacity:.75;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.3);border-radius:8px;padding:4px 10px;display:inline-block;margin-bottom:6px}
.doc-num{font-size:24px;font-weight:900;letter-spacing:-1px}
.divider{height:1px;background:rgba(255,255,255,.2);margin:18px 0}
.meta-chips{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.chip{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.2);border-radius:12px;padding:10px 14px}
.chip-lbl{font-size:9px;opacity:.65;text-transform:uppercase;letter-spacing:.8px;font-weight:700}
.chip-val{font-size:13px;font-weight:700;margin-top:3px}
/* two-column parties */
.parties{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:24px 32px;border-bottom:1px solid #f1f5f9}
.party-box{background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:14px 18px}
.party-lbl{font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:#94a3b8;margin-bottom:8px}
.party-name{font-size:15px;font-weight:800;color:#1e293b}
.party-meta{font-size:11px;color:#64748b;margin-top:4px;line-height:1.7}
.party-ice{display:inline-block;margin-top:6px;padding:3px 10px;border-radius:6px;font-size:11px;font-weight:700;${annule?'background:#fee2e2;color:#b91c1c':'background:#dbeafe;color:#1d4ed8'};font-family:monospace}
/* body */
.bon-body{padding:24px 32px}
.sec-title{font-size:10px;font-weight:800;color:#6b7280;text-transform:uppercase;letter-spacing:1px;margin-bottom:12px;display:flex;align-items:center;gap:8px}
.sec-title::after{content:'';flex:1;height:1px;background:#e5e7eb}
table{width:100%;border-collapse:collapse;border-radius:12px;overflow:hidden;border:1px solid ${annule?'#fecaca':'#dbeafe'}}
th{padding:10px 14px;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.6px;background:${annule?'#fef2f2':'#eff6ff'};color:${annule?'#b91c1c':'#1d4ed8'};border-bottom:2px solid ${annule?'#fca5a5':'#bfdbfe'}}
td{padding:11px 14px;font-size:13px;border-bottom:1px solid ${annule?'#fff5f5':'#f0f9ff'};color:#374151}
tr:last-child td{border-bottom:none}
.tot-row td{font-weight:800!important;font-size:14px!important;background:${annule?'linear-gradient(135deg,#450a0a,#dc2626)':'linear-gradient(135deg,#1e3a8a,#1d4ed8)'}!important;color:#fff!important}
/* totals box */
.totals{margin-top:16px;display:flex;justify-content:flex-end}
.totals-box{background:${annule?'#fff5f5':'#eff6ff'};border:1px solid ${annule?'#fca5a5':'#bfdbfe'};border-radius:14px;padding:16px 24px;min-width:260px}
.tot-line{display:flex;justify-content:space-between;font-size:13px;color:#374151;padding:4px 0}
.tot-line.main{font-size:17px;font-weight:900;color:${annule?'#b91c1c':'#1d4ed8'};border-top:1px solid ${annule?'#fca5a5':'#bfdbfe'};margin-top:8px;padding-top:10px}
/* signatures */
.sigs{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:20px}
.sig{border:1.5px dashed ${annule?'#fca5a5':'#bfdbfe'};border-radius:14px;padding:16px 18px;min-height:100px;display:flex;flex-direction:column}
.sig-lbl{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:${annule?'#dc2626':'#1d4ed8'}}
.sig-who{font-size:13px;font-weight:600;margin-top:5px;color:#374151}
.sig-line{margin-top:auto;padding-top:10px;border-top:1px dashed #d1d5db;font-size:10px;color:#cbd5e1;text-align:center}
/* footer */
.bon-foot{display:flex;justify-content:space-between;align-items:center;padding:14px 32px;background:#f8fafc;border-top:1px solid #e2e8f0}
.bon-foot-brand{font-size:11px;color:#94a3b8}
.bon-foot-total{font-size:18px;font-weight:900;color:${annule?'#b91c1c':'#1d4ed8'}}
/* actions */
.actions{display:flex;gap:10px;justify-content:center;padding:16px 24px;border-top:1px solid #e2e8f0;background:${annule?'#fff5f5':'#f0f9ff'}}
.btn-print{padding:11px 32px;border-radius:12px;font-size:14px;font-weight:700;cursor:pointer;border:none;color:#fff;background:${annule?'linear-gradient(135deg,#dc2626,#ef4444)':'linear-gradient(135deg,#1d4ed8,#3b82f6)'};display:flex;align-items:center;gap:8px}
.btn-pdf{padding:11px 24px;border-radius:12px;font-size:14px;font-weight:700;cursor:pointer;border:none;color:#fff;background:linear-gradient(135deg,#dc2626,#ef4444);display:flex;align-items:center;gap:8px}
.btn-close{padding:11px 24px;border-radius:12px;font-size:14px;cursor:pointer;border:1px solid #cbd5e1;background:#fff;color:#64748b;font-weight:600}
.montant-lettres{background:${annule?'#fff5f5':'#f0fdf4'};border:1.5px solid ${annule?'#fca5a5':'#bbf7d0'};border-radius:12px;padding:12px 18px;margin-top:12px;display:flex;gap:10px;align-items:flex-start}
.montant-lettres-lbl{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:${annule?'#dc2626':'#16a34a'};white-space:nowrap;padding-top:2px}
.montant-lettres-val{font-size:13px;font-weight:700;color:${annule?'#7f1d1d':'#166534'};font-style:italic;line-height:1.4}
@media print{body{background:#fff;padding:0}.page{box-shadow:none;border-radius:0;width:100%}.actions{display:none!important}}
</style></head><body>
<div class="page">
  ${annuleBand}
  <div class="hd">
    <div class="hd-top">
      <div style="display:flex;align-items:flex-start;gap:14px;flex:1">
        <div class="org-logo">${annule?'&#9888;':'&#128016;'}</div>
        <div class="org-info">
          <div class="org-name">${hdName}</div>
          <div class="org-meta">
            ${hdVille?hdVille:''}
            ${hdAdresse?'<br>'+hdAdresse:''}
            ${hdTel?'<br>Tel: '+hdTel:''}
            ${hdCNUF?'<br>CNUF: <strong>'+hdCNUF+'</strong>':''}
            ${hdRC?'<br>RC: '+hdRC:''}
            ${hdICE?'<br>ICE: <strong>'+hdICE+'</strong>':''}
          </div>
        </div>
      </div>
      <div class="doc-badge">
        <div class="doc-type">${docTypeTxt}</div>
        <div class="doc-num">${numFacture}</div>
      </div>
    </div>
    <div class="divider"></div>
    <div class="meta-chips">
      <div class="chip"><div class="chip-lbl">Date</div><div class="chip-val">${a.date||'—'}</div></div>
      <div class="chip"><div class="chip-lbl">N° BL Reception</div><div class="chip-val">${a.bon||'—'}</div></div>
      <div class="chip"><div class="chip-lbl">Nb races</div><div class="chip-val">${details.length} race(s)</div></div>
    </div>
  </div>

  <div class="parties">
    <div class="party-box">
      <div class="party-lbl">${annule?'Retourne par (Expediteur)':'Fournisseur (Expediteur)'}</div>
      <div class="party-name">${frnObj?frnObj.nom:(a.fournisseur||'—')}</div>
      <div class="party-meta">
        ${frnObj?((frnObj.adresse||'')+(frnObj.ville?'<br>'+frnObj.ville:'')+(frnObj.tel?'<br>Tel: '+frnObj.tel:'')+(frnObj.cnuf?'<br>CNUF: <strong>'+frnObj.cnuf+'</strong>':'')+(frnObj.rc?'<br>RC: '+frnObj.rc:'')):''}
      </div>
      ${frnObj&&frnObj.ice?'<span class="party-ice">ICE: '+frnObj.ice+'</span>':''}
    </div>
    <div class="party-box">
      <div class="party-lbl">${annule?'Destinataire (Acheteur)':'Acheteur (Destinataire)'}</div>
      <div class="party-name">${p.nom||'—'}</div>
      <div class="party-meta">
        ${(p.adresse||'')}${p.ville?'<br>'+p.ville:''}${p.tel?'<br>Tel: '+p.tel:''}
        ${p.chap?'<br>Chapiteau N° '+p.chap:''}
      </div>
      ${p.ice?'<span class="party-ice">ICE: '+p.ice+'</span>':''}
    </div>
  </div>

  <div class="bon-body">
    <div class="sec-title">Détail de la livraison par race</div>
    <table>
      <thead><tr>
        <th style="width:40px;text-align:center">#</th>
        <th>Désignation (Race)</th>
        <th style="text-align:right">Poids total (kg)</th>
        <th style="text-align:right">Prix unitaire (DH/kg)</th>
        <th style="text-align:right">Montant (DH)</th>
      </tr></thead>
      <tbody>
        ${rows}
        <tr class="tot-row">
          <td colspan="4" style="padding-left:14px;letter-spacing:.5px;text-align:right">TOTAL GÉNÉRAL TTC</td>
          <td style="text-align:right">${total.toLocaleString('fr-MA')} DH</td>
        </tr>
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-box">
        <div class="tot-line"><span>Total HT</span><span>${total.toLocaleString('fr-MA')} DH</span></div>
        <div class="tot-line"><span>TVA (0%)</span><span>0,00 DH</span></div>
        <div class="tot-line main"><span>NET À PAYER</span><span>${total.toLocaleString('fr-MA')} DH</span></div>
      </div>
    </div>
    <div class="montant-lettres" style="margin-top:12px">
      <span class="montant-lettres-lbl">Arrêté à :</span>
      <span class="montant-lettres-val">${nombreEnLettres(total)}</span>
    </div>

    <div class="sec-title" style="margin-top:24px">Signatures & Validation</div>
    <div class="sigs">
      <div class="sig">
        <div class="sig-lbl">${annule?'Retour par':'Fournisseur / Livreur'}</div>
        <div class="sig-who">${annule?p.resp||'.....................':(frnObj?frnObj.nom:(a.fournisseur||'.....................'))}</div>
        <div class="sig-line">Signature &amp; Cachet</div>
      </div>
      <div class="sig">
        <div class="sig-lbl">${annule?'Recu par le Fournisseur':'Receptionne par'}</div>
        <div class="sig-who">${annule?(frnObj?frnObj.nom:(a.fournisseur||'.....................')):p.resp||'.....................'}</div>
        <div class="sig-line">Signature &amp; Cachet</div>
      </div>
    </div>
  </div>

  <div class="bon-foot">
    <div class="bon-foot-brand">${hdName} &bull; ${numFacture} &bull; ${a.date||''}</div>
    <div class="bon-foot-total">${annule?'Avoir : ':'Total : '}${total.toLocaleString('fr-MA')} DH</div>
  </div>

  <div class="actions">
    <button class="btn-print" onclick="window.print()">&#128438; Imprimer</button>
    <button class="btn-pdf" onclick="exportBonPDF()">&#128229; Exporter PDF</button>
    <button class="btn-close" onclick="window.close()">&#10005; Fermer</button>
  </div>
</div>
${BON_PDF_SCRIPTS}
${autoPrint?'<script>window.onload=function(){setTimeout(function(){window.print();},500);}<\/script>':''}
</body></html>`;
  }

  // Gestion des onglets (CORRECTION)
  function switchTab(tabId){
    $$('.tab-content').forEach(c=>c.classList.remove('active'));
    let activeContent=document.getElementById('tab-'+tabId);
    if(activeContent) activeContent.classList.add('active');
    $$('.tab-btn').forEach(btn=>{
      let btnTab=btn.getAttribute('data-tab');
      if(btnTab===tabId){ btn.classList.add('tab-active'); let dot=btn.querySelector('.tab-dot'); if(dot) dot.style.display='block';}
      else{ btn.classList.remove('tab-active'); let dot=btn.querySelector('.tab-dot'); if(dot) dot.style.display='none';}
    });
    if(tabId==='stock') renderStock();
    if(tabId==='ventes'){ renderSorties(); renderPrixJour(); }
    if(tabId==='livraisons') renderLivraisons();
    if(tabId==='archives') renderArchives();
    if(tabId==='rapports') renderRapports();
    if(tabId==='fournisseurs') renderFournisseurs();
  }
  // Initialisation
  function init(){
    initIcons(); updateRaceSelects(); renderRaces(); fillRaceSelects();
    $('#pNom').value=params.nom; $('#pVille').value=params.ville; $('#pAdresse').value=params.adresse; $('#pTel').value=params.tel; $('#pResp').value=params.resp; $('#pChap').value=params.chap; if($('#pICE')) $('#pICE').value=params.ice||'';
    $('#btnSaveParams').addEventListener('click',()=>{params.nom=$('#pNom').value;params.ville=$('#pVille').value;params.adresse=$('#pAdresse').value;params.tel=$('#pTel').value;params.resp=$('#pResp').value;params.chap=$('#pChap').value;params.ice=($('#pICE')?.value||'').trim();chapStore.set('chap_params',params);$('#headerOrg').textContent=params.nom||'Non configuré';toast('Paramètres enregistrés');});
    $('#btnAddRace').addEventListener('click',addRace);
    $('#recDate').value=todayStr(); $('#venteDate').value=todayStr(); $('#archDateFrom').value=todayStr(); $('#archDateTo').value=todayStr(); $('#rDate').value=todayStr(); $('#rDateAchat').value=todayStr();
    $('#btnAddRecLine').addEventListener('click',()=>{recItems.push({race:races[0],poidsTotal:'',prixKg:'',total:0});renderRecTable();});
    $('#btnClearRec').addEventListener('click',()=>{recItems=[{race:races[0],poidsTotal:'',prixKg:'',total:0}];renderRecTable();});
    $('#btnSaveRec').addEventListener('click',saveReception);
    // Fournisseurs
    if($('#btnSaveFrn')) $('#btnSaveFrn').addEventListener('click',saveFournisseur);
    if($('#btnClearFrn')) $('#btnClearFrn').addEventListener('click',clearFrnForm);
    if($('#frnSearch')) $('#frnSearch').addEventListener('input',renderFournisseurs);
    if($('#btnPickFrn')) $('#btnPickFrn').addEventListener('click',openFrnPicker);
    // BL/Facture Fournisseur button
    if($('#btnPrintBLFrn')) $('#btnPrintBLFrn').addEventListener('click',()=>{
      let lastId=$('#btnPrintBLFrn').dataset.recid;
      if(!lastId){toast('Enregistrez d\'abord une réception','warn');return;}
      let a=achatsGroupes.find(x=>x.id==lastId)||archives.find(x=>x.id==lastId);
      if(!a){toast('Réception introuvable','warn');return;}
      let w=window.open('','_blank'); w.document.write(buildBonLivraisonFournisseur(a,false,false)); w.document.close();
    });
    $('#btnAddTagVente').addEventListener('click',addTagToSelection);
    $('#btnValiderVente').addEventListener('click',validerVente);
    $('#venteTagSearch').addEventListener('input',()=>{let tag=$('#venteTagSearch').value.trim();let found=moutons.find(m=>m.tag===tag && m.statut==='vendu');if(found){$('#ventePoidsInput').value=found.poids;$('#venteRaceSelect').value=found.race;calcVenteTotal();}});
    $('#ventePoidsInput').addEventListener('input',calcVenteTotal);
    $('#venteRaceSelect').addEventListener('change',calcVenteTotal);
    $('#btnFixerPrix').addEventListener('click',fixerPrixJour);
    $('#btnOCRvente').addEventListener('click',doOCR);
    $('#btnAnalyserVente').addEventListener('click',analyserVente);
    $$('#fileCamera, #fileGallery').forEach(i=>i.addEventListener('change',e=>handleFile(e.target.files[0])));
    $('#dropzoneVente').addEventListener('dragover',e=>{e.preventDefault();$('#dropzoneVente').classList.add('dragover');});
    $('#dropzoneVente').addEventListener('dragleave',()=>$('#dropzoneVente').classList.remove('dragover'));
    $('#dropzoneVente').addEventListener('drop',e=>{e.preventDefault();$('#dropzoneVente').classList.remove('dragover');handleFile(e.dataTransfer.files[0]);});
    $$('#fRace, #fStatut, #fSearch').forEach(i=>i.addEventListener('input',renderStock));
    $('#btnExpStockXLS').addEventListener('click',exportStockXLS);
    $('#btnExpStockPDF').addEventListener('click',exportStockPDF);
    $$('#livFiltre, #livSearch').forEach(i=>i.addEventListener('input',renderLivraisons));
    $$('#archDateFrom, #archDateTo, #archSearch').forEach(i=>i.addEventListener('input',renderArchives));
    $('#btnExportArchPDF').addEventListener('click',exportArchivesPDF);
    $('#btnExportArchXLS').addEventListener('click',exportArchivesXLS);
    $('#btnRapVentes').addEventListener('click',()=>{$('#rapVentesSection').style.display='block';$('#rapAchatsSection').style.display='none';$('#btnRapVentes').className='flex-1 btn-emerald btn-sm';$('#btnRapAchats').className='flex-1 btn-outline btn-sm';renderRapports();});
    $('#btnRapAchats').addEventListener('click',()=>{$('#rapVentesSection').style.display='none';$('#rapAchatsSection').style.display='block';$('#btnRapAchats').className='flex-1 btn-amber btn-sm';$('#btnRapVentes').className='flex-1 btn-outline btn-sm';renderRapportsAchats();});
    $('#btnRefreshRap').addEventListener('click',renderRapports);
    $('#btnRefreshAchat').addEventListener('click',renderRapportsAchats);
    $('#rDate').addEventListener('change',renderRapports);
    $('#rDateAchat').addEventListener('change',renderRapportsAchats);
    $('#btnExpVentesXLS').addEventListener('click',exportVentesXLS);
    $('#btnExpAchatsXLS').addEventListener('click',exportAchatsXLS);
    $('#btnExportAllXLS').addEventListener('click',exportAllXLS);
    $('#btnResetData').addEventListener('click',resetData);
    $('#btnSauvegarder').addEventListener('click',manuelleSauvegarde);
    $('#fileRestore').addEventListener('change',e=>restoreFromFile(e.target.files[0]));
    document.getElementById('fileBannerRestore').addEventListener('change',e=>restoreFromFile(e.target.files[0]));
    let lastBackup=localStorage.getItem('chap_last_backup');
    if(lastBackup&&$('#backupInfo')) $('#backupInfo').textContent=lastBackup;
    // Attacher les écouteurs des onglets
    $$('.tab-btn').forEach(btn=>btn.addEventListener('click',function(){switchTab(this.getAttribute('data-tab'));}));
    switchTab('reception');
    renderRecTable(); renderStock(); renderSorties(); renderPrixJour(); renderArchives(); renderLivraisons(); renderRapports(); renderRapportsAchats();
  }
  // ── Sync cloud AUTOMATIQUE (sans code) ───────────────────────────
  // L'ID est dérivé des caractéristiques stables de l'appareil :
  // résolution écran + fuseau horaire + langue → même résultat sur
  // Chrome ET Safari du même téléphone.
  const BLOB_API = 'https://jsonblob.com/api/jsonBlob';
  const SYNC_STORE_KEY = 'chap_blob_id'; // ID JSONBlob mémorisé
  let syncTimer = null;

  // Hash djb2 → chaîne alphanum de 10 caractères
  function hashStr(s){
    let h=5381;
    for(let i=0;i<s.length;i++) h=((h<<5)+h)^s.charCodeAt(i);
    return (h>>>0).toString(36).padStart(7,'0');
  }

  // Empreinte déterministe : même appareil = même empreinte sur tous les navigateurs
  function deviceFingerprint(){
    const tz  = Intl.DateTimeFormat().resolvedOptions().timeZone||'';
    const lang= navigator.language||'';
    const sw  = screen.width||0;
    const sh  = screen.height||0;
    const pdr = Math.round((devicePixelRatio||1)*10);
    return hashStr(tz+lang+sw+sh+pdr);
  }

  function getSyncId(){ return localStorage.getItem(SYNC_STORE_KEY)||''; }
  function setSyncId(id){ localStorage.setItem(SYNC_STORE_KEY,id); }

  function setSyncUI(status, msg, time){
    // status: 'ok'|'warn'|'off'
    const colors={ok:'#22c55e',warn:'#f59e0b',off:'#94a3b8'};
    const dot=$('#syncDot');
    const txt=$('#syncStatusText');
    const lt =$('#syncLastTime');
    if(dot) dot.style.background=colors[status]||colors.off;
    if(txt) txt.textContent=msg;
    if(lt&&time) lt.textContent=time;
  }

  function getAllData(){
    let prixJours={};
    for(let i=0;i<localStorage.length;i++){
      let k=localStorage.key(i);
      if(k&&k.startsWith('chap_prix_jour_')) prixJours[k]=JSON.parse(localStorage.getItem(k));
    }
    return {
      ion:3,
      savedAt:new Date().toISOString(),
      fingerprint:deviceFingerprint(),
      chap_params:chapStore.get('chap_params',{}),
      chap_races:chapStore.get('chap_races',[]),
      chap_moutons:chapStore.get('chap_moutons',[]),
      chap_achats_groupes:chapStore.get('chap_achats_groupes',[]),
      chap_archives:chapStore.get('chap_archives',[]),
      chap_fournisseurs:chapStore.get('chap_fournisseurs',[]),
      prixJours
    };
  }

  // Créer un nouveau blob et mémoriser son ID
  async function createBlob(){
    try{
      const r=await fetch(BLOB_API,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(getAllData())
      });
      if(!r.ok) throw new Error(r.status);
      const loc=r.headers.get('Location')||'';
      const id=loc.split('/').pop();
      if(!id) throw new Error('no id');
      setSyncId(id);
      setSyncUI('ok','☁️ Synchronisation active','Premier sync effectué');
      return id;
    }catch(e){
      setSyncUI('warn','⚠️ Sync indisponible (hors ligne ?)','');
      return null;
    }
  }

  // Pousser les données  le cloud (silencieux)
  async function pushSync(){
    let id=getSyncId();
    if(!id) id=await createBlob();
    if(!id) return;
    try{
      const r=await fetch(BLOB_API+'/'+id,{
        method:'PUT',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(getAllData())
      });
      if(r.status===404){ id=await createBlob(); return; }
      if(!r.ok) throw new Error(r.status);
      const now=new Date().toLocaleTimeString('fr-MA',{hour:'2-digit',minute:'2-digit'});
      localStorage.setItem('chap_last_cloud_sync',now);
      setSyncUI('ok','☁️ Synchronisation active','Dernière sync : '+now);
    }catch(e){ setSyncUI('warn','⚠️ Sync échouée','Vérifiez la connexion'); }
  }

  // Tirer les données depuis le cloud
  async function pullSync(){
    const id=getSyncId();
    if(!id) return false;
    try{
      const r=await fetch(BLOB_API+'/'+id);
      if(!r.ok) return false;
      const data=await r.json();
      if(!data.savedAt) return false;
      const remote=new Date(data.savedAt).getTime();
      const localSaved=localStorage.getItem('chap_last_save')||'2000-01-01';
      const local=new Date(localSaved).getTime();
      if(remote>local){
        applyBackupData(data);
        localStorage.setItem('chap_last_save',data.savedAt);
        return true;
      }
      return false;
    }catch(e){ return false; }
  }

  // Déclenché après chaque chapStore.set (debounce 4s)
  function schedulePush(){
    clearTimeout(syncTimer);
    syncTimer=setTimeout(()=>pushSync(),4000);
    localStorage.setItem('chap_last_save',new Date().toISOString());
  }

  // Patch chapStore.set pour auto-push
  const _origStoreSet=chapStore.set.bind(store);
  chapStore.set=(k,v)=>{ _origStoreSet(k,v); schedulePush(); };

  function reloadState(){
    params=chapStore.get('chap_params',{nom:'',ville:'',adresse:'',tel:'',resp:'',chap:'',ice:''});
    races=chapStore.get('chap_races',['Sardi','Beni Guil','Timahdite',"D'man",'Boujaad']);
    moutons=chapStore.get('chap_moutons',[]);
    achatsGroupes=chapStore.get('chap_achats_groupes',[]);
    archives=chapStore.get('chap_archives',[]);
    fournisseurs=chapStore.get('chap_fournisseurs',[]);
  }

  (async()=>{
    setSyncUI('off','Connexion en cours...','');

    // 1) Si localStorage vide → essayer OPFS local
    const lsEmpty=!localStorage.getItem('chap_moutons')&&!localStorage.getItem('chap_params');
    if(lsEmpty){ const ok=await restoreFromOPFS(); if(ok) reloadState(); }

    // 2) Pull cloud : toujours vérifier si ion plus récente existe
    const newer=await pullSync();
    if(newer){ reloadState(); }

    // 3) Si toujours pas d'ID blob → en créer un (premier lancement)
    if(!getSyncId()){ await createBlob(); }
    else {
      const now=localStorage.getItem('chap_last_cloud_sync')||'';
      setSyncUI('ok','☁️ Synchronisation active', now?'Dernière sync : '+now:'');
    }

    init();

    if(!moutons.length&&!achatsGroupes.length&&!params.nom)
      document.getElementById('bannerRestore').style.display='flex';

    saveToOPFS();
    // Push initial pour assurer la fraîcheur du cloud
    setTimeout(()=>pushSync(), 2000);
  })();
})();
