# Debrief drone ESAM

Formulaire pour débriefer et capitaliser sur les vols drone de l'Équipe de Secours Animalier en Montagne (ESAM), DJI M30T.

## 👉 [Ouvrir l'appli : julok35.github.io/esam-flights-debrief](https://julok35.github.io/esam-flights-debrief/)

Sur le téléphone, ouvrir ce lien puis « Ajouter à l'écran d'accueil » pour l'installer : elle fonctionne ensuite sans réseau.

- **À chaud**, sur place, en moins de 2 minutes : 6 questions sur un écran, réponses à toucher.
- **À froid**, au calme : six phases (préparation, mise en place, vol, retour, dérushage, analyse), avancement par phase.
- Parcours court quand le drone n'a pas été engagé.
- **Ce qu'il reste à faire** : chaque debrief non terminé indique les questions sans réponse ou incomplètes, sur la carte de l'accueil et dans la fiche, avec un lien vers chacune et le bouton pour clore.
- Le pilote remplit seul pour l'instant : le choix du rôle (copilote, auxiliaire, remarques du second) est mis de côté, réglage `CHOIX_ROLE` de `js/config.js`.
- **Note Markdown pour Obsidian** : frontmatter YAML pour Dataview, corps lisible, section « Données Airdata » réservée, bloc de reprise pour compléter la fiche sur un autre téléphone.
- Export par copie, fichier .md ou partage natif (vers Obsidian sur Android) ; reprise d'une note par collage ou fichier.
- **Historique** : recherche (y compris dans les textes libres), filtres par état et par année, consultation d'une fiche en lecture.
- **Tableau de bord** : indicateurs clés avec leur tendance, évolution dans le temps, ce qui revient d'un debrief à l'autre (par thème, avec les debriefs concernés), fiches à vérifier, répartition des réponses de chaque question.
- **Carte de couverture** : zones scannées par la caméra (vol lent, proche, avec arrêts et caméras alternées), temps passé, zoom, thermique ou grand angle, à partir des SRT et des logs de vol (Airdata ou Open DroneLog), sur le relief LiDAR HD de l'IGN, en 3D. Voir [docs/CARTE_COUVERTURE.md](docs/CARTE_COUVERTURE.md).
- **Import groupé** de notes Obsidian déjà exportées : plusieurs fichiers ou un dossier entier.
- **Synchronisation facultative entre appareils** avec Supabase (connexion par code reçu par e-mail) : voir [docs/SUPABASE.md](docs/SUPABASE.md).
- Installable sur l'écran d'accueil, fonctionne sans réseau après une première ouverture. Sans synchronisation activée, aucune donnée ne quitte le téléphone sans export volontaire.

Cahier des charges : [docs/ESAM_CDC_Appli_Debrief_Drone.md](docs/ESAM_CDC_Appli_Debrief_Drone.md).

## Organisation

Site statique sans build, servi tel quel (GitHub Pages), sur le modèle de `julok35/esam-gps`.

| Fichier | Rôle |
| --- | --- |
| `questionnaire.json` | Questionnaire (version 2.2) : phases, questions, options, conditions, préremplissages. Seul fichier à modifier pour le faire évoluer |
| `index.html`, `app.css` | Page et styles (charte ESAM, thème clair et sombre) |
| `js/app.js` | Écrans, navigation, enregistrement automatique, import, reste à faire, synchronisation |
| `js/form.js` | Moteur de formulaire : dessine les questions du questionnaire |
| `js/model.js` | Règles sans DOM : options exclusives, maximum de choix, conditions, F7 depuis C1, grilles, avancement, ce qui reste à renseigner, statut |
| `js/markdown.js` | Note Obsidian : frontmatter YAML, corps, bloc de reprise, nom de fichier |
| `js/store.js` | Stockage sur l'appareil (IndexedDB, repli localStorage, copie de secours, suppressions à transmettre) |
| `js/history.js` | Historique : recherche, filtres, tri, résumé d'une fiche |
| `js/stats.js` | Indicateurs clés avec tendance, répartition des réponses par question |
| `js/tendances.js` | Tableau de bord, calculs : tendance, récurrences par thème (liste des signaux suivis), évolution dans le temps |
| `js/tableau.js` | Tableau de bord, affichage : indicateurs, graphique d'évolution, ce qui revient, fiches à vérifier |
| `js/coherence.js` | Cohérence entre réponses (C1 / F7, C2 / F9) : bandeaux du formulaire, fiches à vérifier |
| `js/importer.js` | Import de notes : bloc de reprise, ou reconstruction depuis le frontmatter |
| `js/view.js` | Consultation : la note affichée en page |
| `js/sync.js` | Plan de synchronisation (la plus récente l'emporte, suppressions) |
| `js/cloud.js` | Supabase : connexion par code e-mail, appels REST, synchronisation |
| `js/config.js` | Adresse et clé publique du projet Supabase ; débit d'enregistrement du drone pour F12 (à calibrer : [docs/CALIBRAGE_DEBIT.md](docs/CALIBRAGE_DEBIT.md)) ; choix du rôle (`CHOIX_ROLE`) |
| `supabase/migrations/` | Tables, règles d'accès et déclencheur de la base ; fonction `battement()` |
| `scripts/battement.js`, `.github/workflows/battement-supabase.yml` | Requêtes planifiées (4 passages par jour) qui évitent la mise en pause du projet Supabase ([docs/SUPABASE.md](docs/SUPABASE.md)) |
| `carte.html`, `carte.css`, `js/carte.js` | Carte de couverture : page séparée, avec sa propre règle de sécurité (accès à l'IGN) |
| `js/couverture.js` | Carte de couverture, calculs : lecture des SRT et des CSV, phases de vol, optique, projection sur le relief |
| `js/cartes.js` | Cartes enregistrées sur l'appareil, lien avec les debriefs, trajectoires compactées |
| `js/calcul.js` | Carte de couverture : calcul réparti sur plusieurs fils d'exécution |
| `js/scene.js` | Carte de couverture : vue 3D et vue de dessus (WebGL 2) |
| `js/ign.js` | Relief et fonds de carte de l'IGN |
| `js/geo.js` | Position du téléphone pour préremplir le lieu (GPS de l'appareil, sans service tiers) |
| `js/exporter.js` | Copie, téléchargement, partage natif, avec replis |
| `sw.js`, `manifest.webmanifest` | Hors ligne et installation |
| `test/` | Tests Node (`node --test`) |
| `e2e/` | Tests Playwright des critères d'acceptation |
| `vendor/fonts/` | Anton et Montserrat (licence SIL OFL 1.1) |

## La note exportée

`Debrief_Drone_AAAA-MM-JJ_<numéro Pat'rouille>.md`

- Titre (`titre` et titre de la note) combiné depuis l'en-tête : date, nom des animaux, espèce, lieu, par exemple « 20/10/2026 - Rex, Max - Chien - Lac Blanc ». Ordre réglé par `titre_fiche` dans `questionnaire.json`.
- Frontmatter : `type: debrief-vol-drone`, `debrief_id`, `questionnaire_version`, `app_version`, `statut`, `titre`, `date`, `patrouille`, `animaux` (liste), `espece`, `lieu`, `date_maj`, `tags`, puis un champ par réponse fermée, dans l'ordre du questionnaire. Valeurs normalisées (`perte-liaison`), listes YAML pour les choix multiples, une clé par ligne de grille (`f8_autonomie`), `f7_incidents` (liste), `f14_issue` (capacité : oui / peut-etre / non). Un champ non renseigné ou masqué est vide.
- Une grille jamais touchée est exportée vide, pour ne pas compter ses valeurs par défaut dans les tableaux de bord ; dès qu'une ligne est saisie (ou préremplie depuis C4), toutes les lignes sont exportées.
- C3 : estimations saisies, `c3_ecart_source: estime` ; `c3_ecart_h_calcule` et `c3_ecart_v_calcule` sont laissés vides pour le calcul fait par Claude après coup.
- Bloc de reprise en fin de note, dans un commentaire Obsidian `%% esam-debrief-data:v1 ... %%` : l'état complet de la fiche (JSON en base64). Ne pas le modifier ; l'import ne lit que lui.

## Développer

```
npm ci
npm start           # http://localhost:8000
npm test            # règles, export, cohérence du dépôt
npm run test:e2e    # Playwright (Chromium) ; PW_CHROMIUM=/chemin/vers/chromium si le navigateur est installé ailleurs
npm run lint && npm run format:check
```

Le service worker sert l'appli depuis son cache : après une modification, changer la version (voir `CLAUDE.md`) ou cocher « Bypass for network » dans les outils de développement.

## Publication

GitHub Pages, depuis la branche principale, dossier racine (`.nojekyll` présent) : https://julok35.github.io/esam-flights-debrief/
