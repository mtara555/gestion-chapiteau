# Gestion Chapiteau PRO v9 - Modular + Vite

## 1. Modularisation propre
- `chapStore` remplace l'ancien `store` (plus de conflit)
- `src/js/store.js`, `storage.js`, `sync.js`, `core.js` séparés
- Code original conservé à 99%

## 2. Build Vite
```bash
npm install
npm run dev    # http://localhost:5173
npm run build  # génère dist/ minifié
```
Le build compresse JS/CSS (~70% plus léger), prêt pour production.

## 3. Bugs corrigés
- **Bug #1** : double déclaration `store` → remplacé par `chapStore` unique
- **Bug #2** : `getAllData` dupliqué avec `ion:2` et `ion:3` → uniformisé à ion:3
- **Bug #3** : sync ne se déclenchait pas après restauration OPFS → `schedule()` maintenant patché sur chapStore.set

Structure prête pour évolutions futures (Firebase, multi-user).
