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
   **À chaque mise à jour du code** : Déployer › Gérer les déploiements › ✏️ › Version : *Nouvelle version* › Déployer
   (même adresse ; sans ça l'appli garde l'ancien code, alors que le tableur et les déclencheurs prennent le nouveau).
5. Coller l'URL `/exec` dans l'onglet Paramètres → menu **Liens personnels**.
6. Menu **📄 Créer / mettre à jour les tableurs par garde** (une fois) : un tableur en lecture seule par garde active
   (ses 12 mois, ses remplacements, ses compteurs), lien noté dans l'onglet Gardes, colonne N. Mis à jour à chaque recalcul.

## Rapidité

- L'appli lit les onglets de saisie via un cache (CacheService, 10 min max), vidé à chaque écriture
  (appli, modification du tableur, recalcul).
- Une écriture faite dans l'appli (déclaration, renfort, indisponibilité, réglages…) répond tout de suite ;
  les onglets dessinés (tableur principal + tableurs des gardes) sont redessinés en arrière-plan dans la minute
  (déclencheur ponctuel `repriseRecalcul`). Le recalcul prend le verrou du script, les écritures celui du document :
  une déclaration n'attend jamais la fin d'un recalcul.
- L'accueil est envoyé avec la page (un aller-retour de moins à l'ouverture).

## Infirmiers (ISP)

Pas de trinôme : ligne **ISP** sur chaque garde du planning, vide par défaut, hors armement des engins.
L'infirmier (grade ISP dans Effectif) se met disponible sur les gardes de sa garde : appli › 🩺 Mes disponibilités ISP
(le chef est prévenu par e-mail). Le chef / l'adjoint ajoute ou retire n'importe quel ISP : Tableau de bord › 🩺 Infirmiers (ISP).
Dans le tableur : onglet Remplacements, Absent = « 🩺 ISP disponible », Remplacé par = l'infirmier.
Un ISP n'est pas proposé comme remplaçant d'un sapeur-pompier.

## Ligne DISPO

Calculée toute seule : les agents de la garde (Effectif) qui ne sont ni de garde ni d'astreinte sur le créneau
(ex. le 10e quand les 3 trinômes sont complets, ou quelqu'un sorti des trinômes). Ni stagiaires, ni ISP, ni renforts,
ni indisponibles, ni agents déjà de service ce jour-là. Changements de garde planifiés (Mouvements) pris en compte à leur date.
Information seulement : ne compte pas dans l'armement des engins. Dans l'appli, un agent en dispo est proposé en premier
pour remplacer un absent de sa garde.

## Google Agenda

Dans l'appli (📅 Mes gardes dans mon agenda), l'agent donne l'adresse de son compte Google : ses gardes arrivent
dans son Google Agenda en invitations (sans e-mail), depuis un agenda dédié du propriétaire « Gardes · … (synchro) ».
Synchro quelques minutes après chaque recalcul et chaque nuit, de aujourd'hui à +120 jours (déclencheur `synchroAgendas`,
reprise automatique si le temps manque). Adresses dans les propriétés du script ; celle de l'agent est aussi recopiée
par l'appli dans la colonne **Mail** de l'onglet Effectif (créée au besoin). Elle marche dans les deux sens : une adresse tapée à la main inscrit l'agent, une case vidée le
désinscrit (synchro seulement, sans recalcul du planning ; adresse mal formée ignorée, adresse refusée effacée).
Les adresses des proches ne sont jamais écrites dans le classeur.
1re fois : menu **📅 Google Agenda : synchroniser maintenant** pour accepter l'accès à Google Agenda.
Le lien iCal (abonnement) reste pour ceux qui n'ont pas de compte Google.
L'agenda de synchro est masqué automatiquement chez le propriétaire (il contient les gardes de tous les inscrits).

**Partage avec un proche** (même écran) : une adresse Google en plus, qui reçoit les gardes de l'agent avec son prénom
(« 🚒 Kevin · AST 2 · Nuit »), et/ou un lien iCal en lecture seule `?partage=…` (propriété `AGENDA_PARTAGES`),
révocable : il ne donne jamais accès à l'appli. Le lien personnel `?id=…&agenda=1` ne doit pas être partagé
(il contient le code de l'appli).

## Adresses e-mail : une seule source, Effectif › Mail

- **Effectif › Mail** : l'adresse de chacun (carnet du centre). L'appli l'écrit quand un agent donne son Gmail.
- **Effectif › Agenda Google** (case) : cochée = ses gardes arrivent dans son Google Agenda. Décochée = désinscrit
  (l'adresse reste). Modifier ces deux colonnes ne relance que la synchro, pas le recalcul du planning.
- **Prévenus des absences** : case **Effectif › Prévenu des absences** (après le menu « Tout régler dans Effectif »),
  sinon des **noms** dans Gardes › Prévenus. L'adresse est prise dans Effectif › Mail ; dans l'appli, un nom sans adresse est signalé.
- **Paramètres › E-mail du super admin** : vide = l'adresse du super admin dans Effectif › Mail.

## Tout dans Effectif (trinômes, rôles, prévenus)

Menu **🚒 Planning › 🧩 Tout régler dans Effectif** (une seule fois) : ajoute à la fin d'Effectif
- **Trinôme** : T1, T2 ou T3 dans sa garde ; vide = hors trinôme (DISPO) ;
- **Rôle** : Chef de garde, Adjoint (ils gèrent la garde dans l'appli) ou Stagiaire de garde (stagiaire par défaut) ;
- **Prévenu des absences** : case cochée = e-mail à chaque absence ou renfort de sa garde.

Les valeurs sont reprises des onglets Gardes et Trinômes, puis ces deux onglets sont **masqués** : Gardes ne garde que
« garde active », l'AST1 du mardi / mercredi / jeudi (réglée dans l'appli) et le lien du tableur de la garde ; Trinômes
devient l'historique calculé (le passé n'est jamais recalculé). Avant d'écrire, le menu vérifie en mémoire que les trinômes
de toutes les dates restent identiques : sinon il n'écrit rien et dit pourquoi. Planning et invitations Google Agenda ne
bougent donc pas (aucun e-mail aux agents).

Ensuite :
- changer un trinôme : la colonne Trinôme (effet immédiat), ou l'appli › Mon équipe › Trinômes (à partir d'une date :
  mouvements « Trinôme » datés, visibles dans l'onglet Mouvements) ;
- changer de garde : l'agent sort de son trinôme, de son rôle et des prévenus de l'ancienne garde (à la date prévue) ;
  dans sa nouvelle garde, il est hors trinôme jusqu'à ce qu'on le place ;
- chef, adjoint, stagiaire de garde, prévenus : colonne Rôle / case Prévenu, ou l'appli › Réglages.

## Qui voit quoi

- **Tableur principal** : super admin(s) uniquement (toutes les gardes).
- **Tableur de la garde** : la garde seulement, en lecture (lien « lisible par toute personne ayant le lien », réglable dans Paramètres).
- **Appli** : chacun ne voit que sa garde ; les compétences sont partagées pour les remplacements et les renforts.

## Tests

```bash
node test/scenario.js
node test/effectif.js   # tout dans Effectif : passage, trinômes, réglages, changement de garde
node test/echange.js    # échange de week-end entre deux gardes
node test/liens.js      # écran « Liens de l'appli » (chefs, super admin)
node test/demandes.js   # demandes de remplacement (l'agent reste sur sa garde tant qu'il n'a pas choisi)
node test/captures.js /chemin/sortie   # nécessite Playwright
node test/tutos.js /chemin/sortie    # captures des tutos, équipe fictive (refuse toute image contenant un vrai nom)
GARDE=1 node test/apercu.js /chemin/sortie "Janvier 2027"   # aperçu du tableur de la garde 1 (hors dépôt : contient des noms)
```

## Cycle de vie (depuis l'appli, « Mon équipe »)

- Fiche agent : grade, fonction, permis, compétences, stagiaire, remarque.
- Nouvelle recrue, changement de garde (immédiat ou daté), départ (« Parti »).
- Trinômes datés (« À partir du »), réglages de la garde.
- Tout est tracé dans l'onglet **Historique**, le super admin est prévenu par e-mail.
- Les changements datés vont dans **Mouvements** et sont appliqués automatiquement chaque nuit.
