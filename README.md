# Planning CIS Pont-de-Veyle

Code du planning de garde et de l'appli mobile (Google Sheets + Apps Script), pour tout le centre : un classeur, une appli, les 4 gardes.

**Dépôt privé** : le code et les documents contiennent des noms et des compétences d'agents.

| Dossier | Contenu |
|---|---|
| `src/` | Version centre : `Code.gs` (moteur, onglets mois), `Init.gs` (initialisation, effectif, mouvements, historique), `AppliServeur.gs` (serveur de l'appli), `Appli.html` (appli mobile) |
| `test/` | Maquette Node de Google Sheets (`maquette.js`), tests (`scenario.js`), captures d'écran (`captures.js`) |
| `garde2-original/` | Version en service de la garde 2 (référence, ne plus modifier) |
| `docs/` | Tableaux officiels « Équipe de garde » |

## Installation

1. Nouveau Google Sheet → Extensions › Apps Script.
2. Créer 4 fichiers : `Code`, `Init`, `AppliServeur` (script) et `Appli` (HTML), y coller le contenu de `src/`.
3. Recharger le classeur → menu **Planning › Initialiser le classeur**, puis **Générer toute l'année**.
4. Apps Script › Déployer › Nouveau déploiement › Application Web (exécuter en tant que moi, accès : tout le monde).
5. Coller l'URL `/exec` dans l'onglet Paramètres → menu **Liens personnels**.

## Tests

```bash
node test/scenario.js
node test/captures.js /chemin/sortie   # nécessite Playwright
```

## Cycle de vie (depuis l'appli, « Mon équipe »)

- Fiche agent : grade, fonction, permis, compétences, stagiaire, remarque.
- Nouvelle recrue, changement de garde (immédiat ou daté), départ (« Parti »).
- Trinômes datés (« À partir du »), réglages de la garde.
- Tout est tracé dans l'onglet **Historique**, le super admin est prévenu par e-mail.
- Les changements datés vont dans **Mouvements** et sont appliqués automatiquement chaque nuit.
