# Gestion Chapiteau PRO v9 – Déploiement GitHub Pages

## Déployer en 3 minutes

1. Crée un repo GitHub (ex: `gestion-chapiteau`)
2. Upload tout le contenu de ce dossier
```bash
git init
git add .
git commit -m "init v9"
git branch -M main
git remote add origin https://github.com/TON_USER/gestion-chapiteau.git
git push -u origin main
```
3. Va dans **Settings > Pages**
   - Source: **GitHub Actions**
4. Le workflow se lance automatiquement → ton app sera en ligne à :
   `https://TON_USER.github.io/gestion-chapiteau/`

## Développement local
```bash
npm install
npm run dev
```

## Build manuel
```bash
npm run build
# dossier dist/ à uploader n'importe où
```

Le `vite.config.js` utilise `base: './'` pour que ça marche sur GitHub Pages sans configurer le nom du repo.
