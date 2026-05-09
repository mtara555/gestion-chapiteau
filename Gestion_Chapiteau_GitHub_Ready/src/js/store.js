// src/js/store.js - chapStore unique
export const chapStore = {
  get(k,d){ try{ const v=localStorage.getItem(k); return v!==null?JSON.parse(v):d }catch(e){ return d } },
  set(k,v){ localStorage.setItem(k, JSON.stringify(v)); window.dispatchEvent(new CustomEvent('chap:changed',{detail:{k}})) }
};
