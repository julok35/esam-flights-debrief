---
titre: Cahier des charges - Appli de debrief des vols drone ESAM
version: 0.11
date_maj: 2026-12-28
statut: Brouillon
responsable: Julien de Feydeau
questionnaire_version: 2.2
destinataire: Claude Code (développement)
---

# Cahier des charges : appli de debrief des vols drone ESAM

## 0. Mode d'emploi pour Claude Code

- Ce document est la référence fonctionnelle. Le questionnaire (section 6) a été validé question par question avec le responsable : ne pas ajouter, retirer ou reformuler de question sans validation.
- Les points marqués **[À CONFIRMER]** (section 13) doivent être tranchés avec le responsable avant d'être implémentés. En attendant, appliquer le comportement par défaut indiqué.
- Langue de l'interface, des fichiers produits et des commentaires : français.
- **Règle typographique absolue** : aucun tiret cadratin (U+2014) ni demi-cadratin (U+2013) dans le code, l'interface, les fichiers générés, les noms de fichiers et ce document. Utiliser uniquement le tiret classique (-, U+002D). Un test automatique doit le vérifier (section 11).

## 1. Contexte et objectifs

L'ESAM (Équipe de Secours Animalier en Montagne) utilise un drone DJI M30T (radiocommande RC Plus, batteries TB30, Power 2000) pour rechercher des animaux perdus en montagne.

Les interventions sont gérées dans Pat'rouille, outil interne peu adapté au retour d'expérience (RETEX) des télépilotes. Les logs de vol sont dans Airdata.

L'appli doit permettre un debrief rapide des vols drone, sans ressaisir ce qui existe déjà dans Pat'rouille ou Airdata, et produire une note Markdown pour le vault Obsidian.

Les réponses servent quatre usages, par ordre de priorité :

1. **Sécurité des vols** : faire évoluer la doctrine et la checklist.
2. **Efficacité de la recherche** : technique, questions au requérant, répartition des rôles.
3. **Matériel et financements** : achats, argumentaire auprès des financeurs.
4. **Prospective** : nouveaux usages, tests à réaliser, extension de l'utilité du drone en secours.

## 2. Utilisateurs et contexte d'usage

- **Utilisateurs** : télépilotes ESAM, puis les autres rôles présents au poste drone (copilote, auxiliaire).
- **Qui répond** : le pilote ouvre la fiche et répond à tout. Les autres rôles complètent ensuite en ajoutant des remarques, sans modifier les réponses du pilote.
- *Décision du responsable du 2026-11-29 (v0.4)* : pour l'instant, seul le pilote remplit. Le choix du rôle est mis de côté : une fiche s'ouvre directement en pilote, sans écran de rôle, et les remarques de fin de phase ne demandent plus de rôle. Le parcours à plusieurs rôles reste dans l'appli, désactivé par un réglage (`CHOIX_ROLE`, `js/config.js`), pour être rétabli sans redéveloppement.
- **Quand** : en deux temps.
  - **À chaud** : sur place, juste après le vol, en 1 à 2 minutes maximum.
  - **À froid** : plus tard, au calme.
- **Conditions terrain** : smartphone (Android en priorité, iOS à supporter), gants possibles, plein soleil ou nuit, froid, fatigue, réseau souvent absent.

## 3. Périmètre

**Dans le périmètre (v1)**

- Saisie du debrief à chaud et à froid (section 6).
- Gestion de plusieurs fiches sur l'appareil, reprise et complément d'une fiche.
- Export d'une note Markdown compatible Obsidian, et réimport de cette note pour compléter la fiche sur un autre appareil.
- Fonctionnement hors ligne.
- *Ajouts v0.2 (décision du responsable du 2026-11-04)* :
  - historique des debriefs : recherche, filtres par état et par année, tri, consultation d'une fiche en lecture ;
  - statistiques sur les debriefs (indicateurs clés, debriefs par mois, répartition des réponses de chaque question fermée) ;
  - import groupé de notes Obsidian déjà exportées (plusieurs fichiers ou un dossier) ;
  - synchronisation facultative entre appareils, par une base Supabase (section 4).
- *Ajouts v0.3 (décision du responsable du 2026-11-07, questionnaire 2.1)* :
  - contrôles de cohérence C1 / F7 et C2 / F9, et bloc « Fiches à vérifier » dans les statistiques (section 6.10) ;
  - obstacles repérés à l'installation (F6) ;
  - F12 : durée de vol approximative à la place du volume en Go (section 6.8).
- *Ajouts v0.4 (décision du responsable du 2026-11-29, questionnaire 2.2)* :
  - météo : conditions pendant le vol à chaud (C6), effet sur le vol et écart avec la prévision à froid (F15) ;
  - ce qu'il reste à faire pour clore un debrief, visible à l'accueil et dans la fiche (section 5.5) ;
  - tableau de bord à la place de l'écran des statistiques : tendances et récurrences (section 6.11) ;
  - choix du rôle mis de côté (section 2).
- *Ajout v0.6 (décision du responsable du 2026-12-25)* :
  - carte de couverture : zones regardées par la caméra du drone, à partir des SRT et des logs de vol (section 6.12).

**Hors périmètre (v1)**

- ~~Pas de serveur, pas de compte, pas de synchronisation en ligne entre appareils.~~ Levé en v0.2 : synchronisation facultative par Supabase, l'appli restant entièrement utilisable sans compte.
- Pas de ressaisie des données Pat'rouille (requérant, animal, chronologie, issue) ni Airdata (vols, durées, trajectoires, batteries par vol, alertes). Seule exception : la durée totale de vol de F12, estimée de mémoire par le pilote, qui sert uniquement à dimensionner les cartes SD et le boîtier de sauvegarde ; les durées exactes restent celles d'Airdata (section 9).
- Pas de calcul dans l'appli à partir des logs Airdata : ce post-traitement est fait par Claude, hors appli (section 9). Seule exception, depuis la v0.6 : la carte de couverture (section 6.12), page séparée qui ne modifie aucune fiche.
- Pas de nom de personne : uniquement des rôles.

## 4. Contraintes techniques

- **Application web statique**, hébergée sur GitHub Pages, sur le modèle du dépôt existant `julok35/esam-gps`.
- **PWA hors ligne** : manifest et service worker. Après une première ouverture avec réseau, l'appli doit s'ouvrir et fonctionner entièrement sans réseau, et être installable sur l'écran d'accueil.
- **Pas de framework lourd.** HTML, CSS et JavaScript simples, ou un outillage léger si justifié. Aucune dépendance chargée à l'exécution depuis un CDN : tout est embarqué dans le dépôt pour garantir le hors ligne.
- **Stockage local** : IndexedDB, ou localStorage avec gestion d'erreur. Aucune donnée ne quitte l'appareil, sauf par export volontaire de l'utilisateur ou par la synchronisation, une fois que l'utilisateur l'a activée en se connectant. La carte de couverture (section 6.12) demande en plus à l'IGN le relief et le fond de carte de la zone.
- **Synchronisation (v0.2)** : base Supabase hébergée en Europe, appelée directement par ses API REST, sans bibliothèque. Connexion sans mot de passe (code à usage unique ou lien reçu par e-mail). Tous les membres voient et modifient toutes les fiches ; un membre est une adresse de la table `membres`, protégée par les règles d'accès de la base (RLS). L'appareil reste la référence : saisie hors ligne, recopie dans les deux sens dès que le réseau revient, la fiche modifiée en dernier l'emporte, une suppression est transmise aux autres appareils. Mise en place : `docs/SUPABASE.md`.
- **Export** :
  - copie dans le presse-papiers ;
  - téléchargement du fichier .md ;
  - partage natif (Web Share API avec fichier), notamment vers Obsidian sur Android.
  - Chaque méthode doit avoir un repli si elle est indisponible.
- **Charte graphique ESAM** :
  - couleurs : Noir profond #111111, Blanc #FFFFFF, Bleu glacier #AFC8E8, Jaune alpin #FFD400, Rouge signal #E6332A ;
  - polices : Anton pour les titres, Montserrat pour les textes, embarquées localement, avec repli système ;
  - logo : badge rond ESAM, à fournir par le responsable.
- **Thème clair et sombre**, qui suit le réglage du système, avec bascule manuelle.

## 5. Parcours utilisateur

### 5.1 Écran d'accueil

- Liste des fiches enregistrées sur l'appareil (et synchronisées, le cas échéant). Pour chaque fiche : titre, numéro Pat'rouille, statut (à chaud fait, à froid en cours, terminé), résumé (engagement, apport, quasi-incident), dernière modification, et pour un debrief non terminé ce qu'il reste à renseigner (section 5.5).
- Recherche (sans tenir compte des accents ni des majuscules, y compris dans les textes libres), filtres par état et par année, tri par date d'intervention ou par dernière modification.
- Accès au tableau de bord, à la carte de couverture et à la synchronisation, état de la synchronisation.
- Actions :
  - nouvelle fiche ;
  - consulter (note affichée en lecture) ;
  - ouvrir (« Compléter » pour un debrief non terminé : la fiche s'ouvre sur la première phase incomplète, ou sur la note s'il ne reste qu'à clore) ;
  - supprimer, avec confirmation intégrée à la page, sans dialogue natif ;
  - importer des notes Obsidian : collage du texte, un ou plusieurs fichiers .md, ou un dossier. Pour une seule note, choix entre remplacer et ignorer si la fiche existe ; pour plusieurs, la version la plus récente de chaque fiche est gardée, puis un bilan s'affiche. Une note de l'appli dont le bloc de reprise a disparu est reprise depuis son frontmatter (réponses fermées seulement).

### 5.2 Debrief à chaud

- Un seul écran, les 6 questions C1 à C6 visibles d'un coup ou en défilement court.
- Réponses à toucher uniquement, sauf le commentaire facultatif de C4. Objectif : moins de 2 minutes.
- Le bouton « Terminer » enregistre la fiche et revient à l'accueil.

### 5.3 Debrief à froid

- Six phases dans l'ordre chronologique : 1. Préparation, 2. Mise en place, 3. Vol, 4. Retour, 5. Dérushage, 6. Analyse.
- Navigation par phase (onglets ou sections repliables), avec un indicateur d'avancement par phase.
- **Lien avec le debrief à chaud** :
  - ce qui a été coché à chaud est déjà ouvert à froid (par exemple une fiche de quasi-incident par catégorie cochée en C1) ;
  - chaque bloc garde un bouton « ajouter » pour ce qui n'a pas été vu sur le moment.
- **Remarques du second** : à la fin de chaque phase, un champ texte avec le choix du rôle (copilote, auxiliaire, autre). Plusieurs remarques possibles par phase.
- **Rôle courant** : l'utilisateur indique son rôle à l'ouverture de la fiche. Si le rôle n'est pas « pilote », les réponses du pilote sont en lecture seule et seules les remarques sont modifiables. *Mis de côté en v0.4 (section 2) : la fiche s'ouvre en pilote, les remarques sont de simples remarques du pilote.*

### 5.4 Parcours court « non engagé »

Si « non engagé » est coché en C2 :

- C3, C4, C5 et C6 sont masquées ;
- à froid, seules la question NE1 (section 6.3) et la question F14 sont proposées (F15 est masquée comme les autres questions de vol).

### 5.5 Reste à faire et clôture (v0.4)

Un debrief non terminé doit dire ce qu'il lui manque pour être clos.

- **Question attendue** : une question visible dont au moins un champ fermé demande une réponse. Ne sont jamais attendus : les commentaires libres, les champs facultatifs (obstacles repérés en F6), un champ sans objet (« Maîtrisable par l'ESAM » en F13 si rien n'aurait accéléré la recherche), F7 quand aucun quasi-incident n'est signalé.
- **Question complète** : tous ses champs attendus sont renseignés. Une case exclusive vaut réponse pour les champs qu'elle remplace (« Pas d'indice exploitable » en C3, « Pas emportée » en C5). Une grille est renseignée dès qu'une ligne est confirmée. Chaque quasi-incident ouvert en F7 doit être détaillé, et chaque option cochée en F14 ou parmi les obstacles de F6 doit avoir sa réponse.
- **Avancement par phase** : questions complètes sur questions attendues.
- **Où c'est affiché** : sur la carte de l'accueil (« Reste 7 questions (Vol 3, Retour 1, Dérushage 1, Analyse 2) », champs de la fiche encore vides compris) ; dans la consultation ; dans le tableau de bord, pour chaque debrief non terminé ; en tête de l'écran de la note, question par question (« Sans réponse », ou « À compléter : ... »), chaque ligne menant à la question.
- **Clore** : le bouton est en tête de l'écran de la note. « Clore le debrief » quand tout est renseigné ; sinon « Clore quand même », avec une confirmation intégrée à la page qui rappelle le nombre de réponses manquantes. Rien n'est bloquant : une question peut rester sans réponse.
- Ces règles s'appuient sur deux indications de `questionnaire.json`, sans effet sur la saisie ni sur l'export : `facultatif` et `sansObjetSi`.

## 6. Questionnaire (version 2.2)

Version 2.2 (2026-11-29) : météo, avec deux questions validées par le responsable, C6 à chaud et F15 à froid. La météo n'apparaissait jusque-là que par morceaux (catégorie de quasi-incident en C1, raison de non-engagement en NE1, préparation en F3, brouillard en F4, abri et température en F6) : il manquait les conditions réelles du vol et leur effet. Les fiches saisies en 2.0 et 2.1 restent lisibles, modifiables, exportables et comptées ; les nouvelles clés (`c6`, `f15_effets`, `f15_prevision`) y sont simplement vides.

Version 2.1 (2026-11-07) : confirmation C1 / F7, aide sous « Sans apport » en C2, obstacles repérés en F6, bandeau C2 / F9, durée de vol en F12. Les fiches saisies en 2.0 restent lisibles, modifiables, exportables et comptées dans les statistiques : aucune clé ni valeur existante n'est renommée ou supprimée, les nouvelles clés sont facultatives, et une fiche garde sa `questionnaire_version` d'origine tant qu'elle n'est pas modifiée.

### 6.1 Conventions

- **Choix unique** : une seule option. Toucher l'option sélectionnée la désélectionne.
- **Choix multiple** : plusieurs options. Une option marquée **exclusive** désélectionne toutes les autres, et inversement.
- **Grille** : une valeur par ligne, avec une valeur par défaut. Les valeurs par défaut ne sont pas comptées comme réponses saisies.
- Chaque question a un identifiant stable (C1, F5...), repris dans les données exportées.
- Commentaires libres : texte multiligne, dictée du clavier possible.

### 6.2 En-tête de la fiche

| Champ | Type | Remarque |
|---|---|---|
| Date de l'intervention | Date | Aujourd'hui par défaut |
| Numéro Pat'rouille | Texte | Facultatif à chaud |
| Rôle de la personne qui saisit | Choix unique : pilote, copilote, auxiliaire, autre | Pilote par défaut |
| Version du questionnaire | Automatique | 2.2 (version d'origine gardée tant que la fiche n'est pas modifiée) |
| Identifiant de fiche | Automatique | Unique, stable, sert à la reprise |

### 6.3 À chaud

**C1. « Y a-t-il eu un moment où le drone aurait pu être perdu ou percuter quelque chose ? »**
- Usage : sécurité des vols.
- Réponse : choix unique oui ou non.
- Si oui, choix multiple : obstacle, perte de liaison, relief, météo, tiers, énergie, humain, autre.
- Effet : une fiche F7 est ouverte à froid pour chaque catégorie cochée.
- Cohérence (2.1) : si C1 passe à « Non » alors que F7 contient des quasi-incidents décrits, une confirmation intégrée à la page propose « Supprimer les N quasi-incidents décrits » ou « Garder et repasser C1 à Oui ». Rien n'est supprimé sans ce choix.

**C2. « Qu'est-ce que le drone a apporté ? »**
- Usage : efficacité de la recherche, financements, prospective.
- Choix multiple : localisation de l'animal, levée de doute, reconnaissance du terrain, voie d'accès, guidage de l'équipe, surveillance de l'animal, autre.
- Options exclusives : sans apport, non engagé.
- Aide sous « sans apport » (2.1) : « Le drone n'a rien changé, même pas une zone écartée ou une décision. Une recherche négative qui écarte une zone est une levée de doute. »
- Effet : « non engagé » déclenche le parcours court (5.4).

**C3. Dernier indice reçu avant la localisation**
- Usage : efficacité de la recherche, en particulier la précision des colliers GPS Garmin en montagne.
- Libellé à afficher : « le dernier indice reçu avant la localisation ».
- Source, choix unique : collier GPS, requérant, témoin, autre.
- Écart horizontal, choix unique : moins de 10 m, 10 à 30 m, 30 à 100 m, 100 à 500 m, plus de 500 m.
- Écart vertical, choix unique : moins de 10 m, 10 à 30 m, 30 à 100 m, plus de 100 m.
- Option exclusive : pas d'indice exploitable.
- Les écarts saisis ici sont des estimations de secours. L'écart de référence est calculé par Claude (section 9) quand les coordonnées sont disponibles. Les deux valeurs sont conservées, avec la source de l'écart retenu : calculé ou estimé.
- Condition d'affichage : **[À CONFIRMER]** (section 13, point 1).

**C4. « Qu'est-ce qui t'a le plus manqué avec le matériel actuel ? »**
- Usage : matériel et financements.
- Choix multiple, 2 au maximum : autonomie et énergie, portée et liaison, capteur (infrarouge, zoom, télémètre), écran déporté, protection pluie et froid.
- Option exclusive : rien.
- Plus un commentaire libre.
- Les capacités que l'ESAM ne possède pas encore ne sont pas demandées ici : elles relèvent de F14.

**C5. Énergie restante**
- Usage : matériel et financements.
- Niveau de la Power 2000 : curseur de 0 à 100 % par pas de 10, plus une option « pas emportée ».
- Paires de batteries TB30 encore chargées et opérationnelles : compteur avec + et -, de 0 à 20.
- Le nombre de batteries utilisées n'est pas demandé : il vient d'Airdata.

**C6. « Quelles conditions météo pendant le vol ? »** (2.2, drone engagé seulement)
- Usage : sécurité des vols, efficacité de la recherche.
- Choix multiple : vent fort ou rafales, pluie, neige, brouillard ou nuages bas, froid (0 °C ou moins), forte chaleur, fort ensoleillement (sol chaud, peu de contraste thermique).
- Option exclusive : rien de notable.
- Notée à chaud, tant que le pilote l'a en tête : les relevés météo d'Airdata sont peu fiables en montagne. L'effet sur le vol est demandé à froid (F15).

**NE1. « Pourquoi le drone n'a-t-il pas volé ? »** (uniquement si « non engagé »)
- Choix multiple : météo ; réglementation (zone interdite, hélistation, autorisation) ; matériel indisponible ou en panne ; pas de télépilote disponible ; pas nécessaire ; contre-indiqué (risque pour l'équipe ou l'animal, hélicoptère en vol) ; autre.
- Plus un commentaire libre.

### 6.4 À froid, phase 1 : Préparation

**F1. « Au moment du départ, le matériel était-il prêt et complet ? »**
- Option exclusive : tout était prêt.
- Choix multiple : batteries pas toutes chargées, Power 2000 pas pleine, carte SD pleine ou absente, mise à jour à faire au départ (drone ou radiocommande), élément oublié ou manquant, matériel abîmé ou douteux, autre.
- Commentaire libre.

**F2. « Avant de partir, qu'est-ce qui manquait dans les informations reçues pour préparer le vol ? »**
- Option exclusive : rien, tout était là.
- Choix multiple : coordonnées exploitables (format, conversion), zone de recherche délimitée, accès véhicule et point de rendez-vous, description ou photo de l'animal, présence d'un collier GPS et moyen d'y accéder, contact du requérant sur place, autre.
- Commentaire libre.

**F3. « Ta préparation de pilote a-t-elle pu être faite avant le décollage ? »**
- Choix unique : complète, partielle ou pas faite.
- Si partielle ou pas faite :
  - ce qui manquait, choix multiple : zones aériennes et autorisations, météo, relief et obstacles sur carte, plan de vol ;
  - pourquoi, choix multiple : manque de temps, pas de réseau, outil indisponible, manque d'information, autre.

### 6.5 À froid, phase 2 : Mise en place

**F4. « Depuis le point de décollage, quelle vue directe avais-tu sur la zone de recherche ? »**
- Choix unique : totale, partielle, nulle.
- Si partielle ou nulle, ce qui masquait, choix multiple : crête, forêt, paroi, brouillard ou nuages, autre.

**F5. Choix du point de décollage et repositionnements**
- Objectif : repérer les points de décollage mal choisis ou non choisis, qui provoquent des pertes de liaison quand le relief masque le signal entre la radiocommande et le drone.
- « Comment le point de décollage initial a-t-il été choisi ? », choix unique : choisi en analysant le relief (carte ou terrain), choisi par commodité (parking, accès, proximité de l'équipe), imposé (accès, sécurité, chef d'intervention), pas de choix (décollage là où on est arrivé).
- « T'es-tu repositionné en cours de mission ? », choix unique non ou oui. Si oui :
  - nombre de repositionnements : compteur, à partir de 1 ;
  - pourquoi, choix multiple : perte ou dégradation de la liaison, vue masquée, zone de recherche déplacée, rapprochement de l'animal ou de l'équipe, sécurité, autre ;
  - « Le nouveau point a-t-il résolu le problème ? », choix unique : oui, en partie, non.
- « Avec du recul, un meilleur point initial existait-il ? », choix unique oui ou non, plus un commentaire libre.

**F6. Grille des conditions du poste de pilotage**
- Valeurs : bien, neutre, pas bien. Valeur par défaut : neutre.
- Lignes : accès et portage ; surface de décollage (neige, boue, herbe haute, mouillée) ; pente ou irrégularités ; obstacles (arbres, câbles, rochers autour du point) ; abri (pluie, vent) ; température (pilote et matériel) ; lisibilité de l'écran (soleil, reflets) ; éclairage (nuit, pénombre) ; réseau (RTK, FlightHub) ; tiers.
- *Obstacles repérés à l'installation* (2.1, facultatif) : choix multiple : ligne électrique, câble (téléphérique, remontée, forestier), arbre ou végétation haute, paroi, autre. Pour chaque obstacle coché, choix unique : sur la trajectoire, hors trajectoire. Un obstacle présent dans le secteur mais hors trajectoire n'est pas un quasi-incident (F7). Clés exportées : `f6_obstacles_reperes`, `f6_obstacles_trajectoire` (la ligne « obstacles » de la grille reste `f6_obstacles`).
- Commentaire libre.

### 6.6 À froid, phase 3 : Vol

**F7. Détail de chaque quasi-incident** (une fiche par catégorie cochée en C1, plus le bouton « ajouter »)
- Catégorie : reprise de C1, modifiable.
- Faits : texte libre, sans interprétation.
- Moment, choix unique : décollage, transit, recherche, retour, atterrissage.
- Ce qui a évité l'accident, choix multiple : vigilance du pilote, alerte d'un équipier, RTH automatique, capteurs anticollision, chance, autre.
- Gravité potentielle, choix unique : dommage léger, perte du drone, danger pour une personne.
- Cause immédiate : texte court.
- Cause racine : texte court.

**F8. Grille du matériel**
- Valeurs : bien, neutre, pas bien, non utilisé.
- Lignes et valeur par défaut :
  - infrarouge : non utilisé ;
  - zoom : non utilisé ;
  - télémètre et PinPoint : non utilisé ;
  - liaison vidéo et commande : neutre ;
  - étanchéité : neutre ;
  - hot swap des batteries : neutre ;
  - écran de la RC Plus : neutre ;
  - autonomie : neutre.
- Préremplissage depuis C4 : « autonomie et énergie » met Autonomie à « pas bien » ; « portée et liaison » met Liaison à « pas bien » ; « capteur » met en évidence les trois lignes capteur sans changer leur valeur (**[À CONFIRMER]**, section 13, point 3).
- Si une ligne est à « pas bien », un champ d'observation s'ouvre pour cette ligne.
- Commentaire libre.

**F9. « Qu'est-ce que le drone a changé dans cette intervention ? »**
- Effets, choix multiple : temps gagné, risque évité pour l'équipe ou les cordistes, zone écartée sans y envoyer personne, itinéraire plus sûr ou plus court, stress de l'animal limité, décision prise plus vite (engager, arrêter, changer de zone), autre.
- Gain de temps total, choix unique : aucun, moins de 30 min, 30 min à 1 h, plus de 1 h, impossible à dire.
- Commentaire libre.
- Cohérence (2.1) : si C2 vaut « sans apport » et que des effets sont cochés, un bandeau propose de revoir C2 (lien vers la phase À chaud). Rien n'est modifié automatiquement.

**F10. « Le pilote était-il secondé ? »**
- Choix unique : oui ; non, mais ça aurait été préférable ; non, et ce n'était pas indispensable.
- Si oui, libellé « Quelles tâches le second a-t-il couvertes ? ». Si « aurait été préférable », libellé « Quelles tâches auraient dû être couvertes ? ».
- Choix multiple : analyse de l'image (infrarouge, zoom) ; vue directe sur le drone et surveillance de l'espace aérien ; liaison radio avec l'équipe ou la régulation ; gestion des batteries et du hot swap ; navigation (carte, coordonnées, PinPoint) ; gestion des tiers et du requérant ; autre.
- Commentaire libre.

**F15. « Quel effet la météo a-t-elle eu sur le vol ? »** (2.2)
- Usage : sécurité des vols, efficacité de la recherche.
- Effets, choix multiple : décollage retardé, vol écourté ou interrompu, zone non couverte, hauteur ou distance réduites, image dégradée (infrarouge, zoom), autonomie réduite.
- Option exclusive : aucun effet.
- « La météo correspondait-elle à la prévision ? », choix unique : oui ; non, pire ; non, meilleure ; pas de prévision consultée.
- Commentaire libre.
- L'identifiant suit la numérotation existante (F15), mais la question est placée en phase 3, après F10.

### 6.7 À froid, phase 4 : Retour

**F11. « Au retour, as-tu constaté un dommage ou une anomalie sur le matériel ? »**
- Option exclusive : rien.
- Choix multiple : hélice abîmée, choc ou rayure, humidité ou condensation, batterie anormale (gonflement, chauffe, autonomie), nacelle ou optique, radiocommande, autre.
- Commentaire libre.

### 6.8 À froid, phase 5 : Dérushage

**F12. Volume enregistré par le drone**
- Usage (inchangé) : dimensionner les cartes SD et le futur boîtier de sauvegarde terrain.
- Saisie (2.1) : « Durée totale de vol, approximative », compteur en minutes par pas de 5 (`f12_duree_min`). Drone uniquement, pas les smartphones. Le pilote ne connaît pas le volume en Go, mais a une idée de la durée de vol.
- La durée saisie est une estimation du pilote, qui sert seulement à dimensionner les cartes SD et le boîtier de sauvegarde. Les durées exactes restent celles d'Airdata (section 9).
- Affiché sous le compteur : le volume estimé, durée (min) x débit (Go/min). Tous les vols sont enregistrés en 4 flux (Screen, Wide, Thermal, Zoom) : le débit des 4 flux est une constante de l'appli (`DEBIT_GO_PAR_MIN`, `js/config.js`), à calibrer selon `docs/CALIBRAGE_DEBIT.md`. Exporté avec la durée : `f12_volume_estime` et `f12_debit_go_min`.
- Compatibilité 2.0 : une fiche qui a `f12_volume` (jauge de 0 à 512 Go de la version 2.0) et pas `f12_duree_min` affiche « Volume saisi : X Go (ancienne version) » en lecture seule, sans rien demander. Les statistiques de volume prennent `f12_volume` s'il existe, sinon l'estimation.
- Plus le champ « remarques » de la phase.

### 6.9 À froid, phase 6 : Analyse

**F13. « Avec du recul, qu'est-ce qui aurait le plus accéléré la recherche ? »**
- Levier principal, choix unique : information (indice plus tôt ou plus précis, questions au requérant) ; engagement (déclenchement, délai d'arrivée) ; technique de recherche (zone prioritaire, fenêtre horaire) ; matériel (capteur, autonomie, capacité absente) ; organisation (rôles, coordination avec l'équipe au sol) ; rien, la recherche a été menée au mieux.
- Maîtrisable par l'ESAM, choix unique : oui, en partie, non.
- Commentaire libre : ce qui aurait concrètement accéléré.

**F14. Prospective**
- « Quelle capacité, aujourd'hui absente, aurait servi sur cette intervention ? »
- Choix multiple : largage ou treuil, éclairage embarqué, haut-parleur, relais des colliers Garmin, cartographie (photogrammétrie, lidar), livestream vers la régulation, relais radio ou Meshtastic, vol de nuit, second drone, autre.
- Option exclusive : aucune.
- Pour chaque capacité cochée : « aurait-elle changé l'issue ? », choix unique oui, peut-être, non.
- Test ou nouvel usage à essayer : texte libre.

### 6.10 Statistiques : fiches à vérifier (2.1)

- Indicateur « Avec quasi-incident » : une fiche compte si C1 est à « oui » ou si F7 contient au moins un quasi-incident décrit, y compris pour les fiches déjà saisies, sans les modifier.
- Bloc « Fiches à vérifier », avec un lien vers chaque fiche : incohérences C1 / F7 (C1 à « non » et quasi-incidents décrits en F7) et C2 / F9 (« sans apport » et effets cochés en F9) ; debriefs non terminés (statut autre que terminé).
- Rien n'est corrigé automatiquement.

### 6.11 Tableau de bord : tendances et récurrences (v0.4)

Le tableau de bord remplace l'écran des statistiques. Il est calculé sur l'appareil, à partir des fiches présentes, et ne modifie aucune fiche.

- **Période** : tout, les 12 derniers mois, ou une année.
- **Indicateurs clés** (v0.5, choisis par le responsable le 2026-12-04) : ils portent sur le résultat des missions, la sécurité et la préparation, pas sur l'usage de l'appli. Chaque taux porte sa tendance ; un indicateur sans aucune réponse sur la période n'est pas affiché.
  - debriefs ;
  - animal localisé par le drone : C2 contient « localisation de l'animal », sur les vols engagés où C2 est renseignée ;
  - avec quasi-incident (section 6.10) ;
  - quasi-incident grave : au moins un quasi-incident décrit en F7 de gravité potentielle « perte du drone » ou « danger pour une personne », sur la même base ;
  - départ mal préparé : matériel pas prêt au départ (F1 autre que « tout était prêt ») ou préparation du pilote partielle ou pas faite (F3), sur les debriefs où F1 ou F3 est renseignée ;
  - frein maîtrisable par l'ESAM : un levier aurait accéléré la recherche (F13) et il est maîtrisable, en tout ou en partie ;
  - heures de vol cumulées : somme des durées de vol (F12), sans tendance ;
  - gain de 30 min ou plus (F9).
  - Retirés en v0.5 : drone engagé et vols avec apport (proches de 100 % par construction), debriefs terminés (suivi des fiches, déjà dans « Fiches à vérifier »).
- **Tendance** : les k derniers debriefs comparés aux k précédents (k = la moitié des fiches concernées, 10 au plus). Elle n'est affichée qu'à partir de 6 fiches. « En hausse » ou « En baisse » seulement si l'écart est d'au moins 2 debriefs et 20 points ; sinon « Stable ». Les chiffres comparés sont toujours écrits (« 3 des 5 derniers, contre 1 des 5 précédents »).
- **Évolution** : debriefs par mois, puis par trimestre au-delà de 18 mois et par année au-delà de 16 trimestres, périodes vides comprises. La part des debriefs avec quasi-incident, ou sans engagement du drone, peut être mise en avant. Chaque valeur se lit au toucher, et la liste des chiffres est disponible sous le graphique.
- **Ce qui revient** : les points à surveiller signalés dans au moins 2 debriefs, du plus fréquent au moins fréquent (8 au plus), chacun avec sa part des debriefs renseignés, sa tendance, sa série en cours (« les 3 derniers debriefs de suite »), la date du dernier, et la liste des debriefs concernés avec un lien vers chacun.
- **Récurrences par thème**, lues dans les réponses fermées :
  - sécurité des vols : quasi-incidents par catégorie (C1 et F7), moment, gravité potentielle, ce qui a évité l'accident, obstacles repérés (F6) ;
  - météo : conditions pendant le vol (C6), effet sur le vol et écart avec la prévision (F15), et le rappel de la météo citée ailleurs (quasi-incident de catégorie météo, non-engagement, météo absente de la préparation, vue masquée par le brouillard), sans la compter deux fois dans « Ce qui revient » ;
  - préparation et mise en place : matériel pas prêt (F1), informations manquantes (F2), préparation du pilote (F3), point de décollage et repositionnements (F5), vue masquée (F4), conditions du poste jugées « pas bien » (F6) ;
  - recherche : apports (C2), effets et gain de temps (F9), leviers pour accélérer (F13), pilote seul et tâches non couvertes (F10), raisons de non-engagement (NE1) ;
  - matériel : manques (C4), lignes jugées « pas bien » (F8), anomalies au retour (F11) ;
  - prospective : capacités absentes (F14), dont celles qui auraient changé l'issue.
- Les réponses « rien », « tout était prêt » ou « aucune » ne sont pas des points à surveiller ; elles comptent dans la base. Une réponse masquée par le parcours ne compte pas.
- La liste des signaux suivis est dans `js/tendances.js` : toute question fermée ajoutée au questionnaire doit y être reprise.
- **Fiches à vérifier** (section 6.10) et répartition des réponses de chaque question : inchangées.

### 6.12 Carte de couverture (v0.6)

Page séparée (`carte.html`), ouverte depuis l'accueil. Elle répond à quatre questions après une intervention : quelles zones ont été scannées, combien de temps, avec quel zoom, avec quelle caméra. Fonctionnement et limites : `docs/CARTE_COUVERTURE.md`.

- **Entrées** : SRT de la carte SD et logs de vol en CSV (Airdata ou Open DroneLog), de tous les vols de l'intervention, déposés ensemble. Les vidéos ne sont pas lues.
- **Calcul** : champ de la caméra projeté sur le relief LiDAR HD de l'IGN, complété par le RGE ALTI ; ce que le relief cache n'est pas compté. Au-delà d'une certaine distance, une zone n'est pas comptée : un animal de 50 cm y serait trop petit à l'image (réglable).
- **Caméra** : « Affiché à l'écran » (caméra regardée sur la radiocommande, lue dans la focale du SRT du flux Screen) ou « Enregistré par les caméras ». Sans SRT, la caméra est indiquée comme inconnue.
- **Phases de vol (v0.7)** : par défaut, seule la recherche compte. Le décollage, l'aller, le retour et l'atterrissage sont repérés automatiquement et mis de côté ; le pilote peut déplacer les bornes de chaque vol, ou garder le vol entier.
- **Zone de vol (v0.9)** : le pilote peut entourer au doigt, sur la carte, la partie des trajectoires à considérer ; seul ce que le drone a vu depuis cette zone est coloré ; tous les trajets restent affichés (v0.10).
- **Zone scannée (v0.10)** : passer à l'image ne suffit pas. Une zone est comptée si le drone vole à moins de 10 m/s, fait des arrêts réguliers, alterne les caméras (grand angle, thermique, zoom), reste à moins de 200 m au-dessus du sol survolé, et si le terrain vu est à moins de 200 m de la caméra. Les cinq critères sont exigés au départ ; chacun peut être décoché et indique la part du temps qu'il écarte.
- **Affichage** : carte en 3D sur le relief, ou vue de dessus (v0.7) ; image nette à tous les niveaux de zoom. Couleur selon la durée, la caméra ou le zoom, ou en dégradé du bleu (zones les moins regardées, toutes caméras cochées additionnées) au rouge (les plus regardées) (v0.11) ; filtres par caméra et par vol ; photo aérienne, plan IGN ou relief ; intensité des couleurs réglable ; durée et surface vue par caméra ; image à enregistrer.
- **Menus (v0.7)** : la carte d'abord, puis une question par réglage, en langage courant et avec son explication ; les réglages techniques sont repliés.
- **Détail d'un point** : passages de la caméra, avec le rush et l'instant où les revoir.
- **Enregistrement (v0.8)** : la carte est gardée sur l'appareil et se rouvre sans redonner les fichiers, avec les bornes de recherche corrigées par le pilote.
- **Lien avec le debrief (v0.8)** : une carte se relie à un debrief, et s'ouvre depuis la fiche ; le debrief du même jour est proposé en premier. Une carte peut rester sans debrief.
- **Synchronisation (v0.8)** : une fois l'utilisateur connecté, les cartes sont partagées avec tous les membres, comme les fiches.
- **Confidentialité** : ni les vidéos ni les fichiers d'origine ne quittent l'appareil. Partent vers la base partagée, seulement si l'utilisateur est connecté : la trajectoire, l'orientation et la focale des caméras, l'heure et le nom des fichiers. Partent vers l'IGN : les emprises de carte. La page a sa propre règle de sécurité ; le reste de l'appli n'a pas accès à l'IGN.
- **Hors ligne** : la page s'ouvre sans réseau, mais le calcul demande une connexion.
- **Avertissement affiché** : une zone colorée a été parcourue par la caméra, elle n'est pas pour autant écartée ; en forêt, la caméra a pu ne voir que la cime des arbres.

## 7. Données et export

### 7.1 Note Markdown

- **Nom de fichier** : `Debrief_Drone_AAAA-MM-JJ_<numéro Pat'rouille>.md`, sans accents ni espaces.
- **Frontmatter YAML**, pensé pour Dataview :
  - un champ par réponse fermée ;
  - des listes YAML pour les choix multiples ;
  - des valeurs normalisées en minuscules sans accents, par exemple `perte-liaison` (le libellé affiché reste accentué) ;
  - plus les champs `type: debrief-vol-drone`, `debrief_id`, `questionnaire_version`, `statut`, `date_maj`, `tags: [esam/debrief-drone]`.
- **Corps** : une section par phase (À chaud, puis phases 1 à 6), en phrases courtes ou en tableaux. Les grilles sont rendues en tableau. Les remarques du second apparaissent avec leur rôle.
- **Section réservée « Données Airdata »**, vide, complétée par Claude (section 9).
- **Bloc de données de reprise**, en fin de note, dans un commentaire Obsidian `%% ... %%` : l'état complet de la fiche en JSON encodé en base64. Il permet de réimporter la fiche exactement.

### 7.2 Reprise et complément

- L'import d'une note relit uniquement le bloc de données. Si `debrief_id` existe déjà sur l'appareil, l'utilisateur choisit entre remplacer la fiche et l'ignorer.
- Le scénario multi-rôles fonctionne sans serveur :
  1. le pilote exporte la note ;
  2. le second l'importe sur son téléphone, ajoute ses remarques et réexporte ;
  3. la note dans Obsidian est remplacée.

### 7.3 Compatibilité avec le prototype

Un prototype (`Debrief_Drone_ESAM.html`, v1.1, questionnaire antérieur) existe. Il peut servir de référence pour l'interface et l'export, mais son questionnaire est obsolète. Aucune migration de ses fiches n'est demandée.

## 8. Interface

- Cibles tactiles de 48 px minimum, contraste élevé, texte de 16 px minimum.
- Choix unique et choix multiple sous forme de boutons-pastilles plutôt que de listes déroulantes. Une pastille sélectionnée doit être lisible au soleil comme de nuit.
- Grilles : une ligne par élément, trois ou quatre boutons segmentés.
- Enregistrement automatique à chaque modification, avec l'heure du dernier enregistrement affichée.
- Aucun dialogue natif (`alert`, `confirm`, `prompt`) : toutes les confirmations sont intégrées à la page.
- Affichage conditionnel sans saut de mise en page brutal.

## 9. Post-traitement par Claude (hors appli)

Ces traitements sont faits par Claude à partir des notes exportées. L'appli doit seulement produire des données exploitables pour eux.

1. **Écarts C3** : calcul de l'écart horizontal et vertical entre les coordonnées de l'indice et celles de l'animal, quand elles sont disponibles. Sources possibles : coordonnées reçues par la régulation ou lues avec esam-gps, photo PinPoint, photo géolocalisée prise sur place. Écriture dans la note avec `ecart_source: calcule`. Sinon, l'estimation saisie est conservée avec `ecart_source: estime`.
2. **Section Données Airdata** : vols, durées, distance maximale, hauteur maximale, batteries utilisées, alertes.
3. **Agrégation** : tableaux de bord Dataview sur l'ensemble des fiches (fréquence des quasi-incidents par catégorie, obstacles repérés par type, points de décollage subis contre choisis, manques récurrents, capacités demandées, volumes enregistrés : `f12_volume` pour les fiches 2.0, sinon `f12_volume_estime`, recalculable avec `f12_duree_min` une fois le débit calibré).
4. **Revue du questionnaire** après 5 debriefs : identifier les questions qui reçoivent toujours la même réponse et celles qui ont fait émerger une action.

## 10. Exigences non fonctionnelles

- **Hors ligne** : toutes les fonctions sauf la première installation et le calcul de la carte de couverture (section 6.12).
- **Performance** : ouverture en moins de 2 secondes sur un smartphone récent, saisie sans latence perceptible.
- **Compatibilité** : Chrome Android (cible principale : Samsung Galaxy S24 Ultra), Safari iOS récent.
- **Robustesse** : aucune perte de saisie en cas de fermeture de l'onglet, de mise en veille ou de batterie faible.
- **Confidentialité** : aucune donnée envoyée à un service tiers, sauf l'emprise de la carte de couverture demandée à l'IGN (section 6.12) ; aucun outil d'analyse d'audience.
- **Accessibilité** : focus visible, libellés associés aux champs, respect de `prefers-reduced-motion`.

## 11. Critères d'acceptation

Tests automatisés (Playwright, navigateur Chromium) au minimum :

1. Le debrief à chaud complet (C1 à C6) se remplit en 15 touches au plus pour un cas avec un quasi-incident.
2. Cocher « non engagé » masque C3 à C6 et réduit le debrief à froid à NE1 et F14.
3. Une option exclusive désélectionne les autres options de sa question, et inversement.
4. C4 refuse un troisième choix.
5. Une catégorie cochée en C1 ouvre une fiche F7 correspondante à froid ; le bouton « ajouter » crée une fiche F7 vide.
6. Les grilles F6 et F8 ont les bonnes valeurs par défaut ; le préremplissage depuis C4 fonctionne.
7. En rôle autre que pilote, les réponses du pilote sont en lecture seule et les remarques sont modifiables. (v0.4 : testé avec le choix du rôle réactivé.)
8. Export puis réimport sur un navigateur vierge : la fiche est restituée à l'identique.
9. Le frontmatter exporté est du YAML valide et contient tous les champs prévus.
10. Hors ligne, après une première visite : l'appli s'ouvre, enregistre et exporte.
11. Aucun caractère U+2014 ni U+2013 dans les sources du dépôt ni dans une note exportée.
12. (v0.4) Un debrief non terminé affiche ce qu'il reste à renseigner à l'accueil et dans la note ; une ligne mène à la question ; clore avec des réponses manquantes demande une confirmation dans la page.
13. (v0.4) Une fiche s'ouvre sans écran de rôle.
14. (v0.4) Le tableau de bord affiche les indicateurs avec leur tendance, l'évolution dans le temps, et les points récurrents avec les debriefs concernés.
15. (v0.6) La carte de couverture lit les fichiers de plusieurs vols, distingue les caméras, met de côté l'aller et le retour (bornes modifiables), ne colore que les zones scannées (v0.10, critères modifiables), se rouvre sans les fichiers, se relie à un debrief, indique pour un point vu le rush et l'instant ; aucune requête ne part avant le calcul, et seules des emprises de carte sont demandées à l'IGN.

## 12. Livrables et organisation

- **Dépôt GitHub** dédié, nom **[À CONFIRMER]** (section 13, point 4), publié sur GitHub Pages.
- Un fichier `CLAUDE.md` à la racine qui reprend les règles de ce document : langue, typographie, charte, pas de dépendance CDN.
- Le questionnaire est décrit dans un **fichier de configuration unique** (par exemple `questionnaire.json`), séparé du code. Ça permet de le faire évoluer à chaque revue sans toucher au moteur de formulaire.
- Versionnage semver de l'appli et version propre du questionnaire. Les deux numéros figurent dans chaque note exportée.
- `CHANGELOG.md` tenu à jour.
- Tests automatisés de la section 11, lancés en intégration continue.

## 13. Points à confirmer

1. **Affichage de C3** : l'option « sans objet » doit-elle être ajoutée pour un animal non retrouvé, ou C3 n'est-elle affichée que si l'animal a été localisé ? Il n'existe pas de question « animal retrouvé » dans le questionnaire. *Par défaut : C3 toujours affichée, avec l'option exclusive « pas d'indice exploitable ».*
2. **Saisie des coordonnées pour le calcul de C3** : faut-il dans l'appli deux champs facultatifs à froid (coordonnées de l'indice, coordonnées de l'animal), ou Claude va-t-il chercher ces coordonnées ailleurs (Pat'rouille, photos) ? *Par défaut : pas de champ dans l'appli.*
3. **Préremplissage F8 depuis C4** pour « capteur » (trois lignes possibles) et « protection pluie et froid » (aucune ligne correspondante). *Par défaut : mise en évidence sans changer les valeurs.*
4. **Nom du dépôt et adresse de publication.**
5. **Logo** : fichier source du badge ESAM à fournir.

## Changelog

| Version | Date | Changements |
|---|---|---|
| 0.1 | 2026-10-19 | Création à partir du questionnaire v2.0 validé question par question. |
| 0.2 | 2026-11-04 | Historique, statistiques, import groupé de notes Obsidian, synchronisation facultative entre appareils (Supabase). Questionnaire inchangé. |
| 0.3 | 2026-11-07 | Questionnaire 2.1 : confirmation C1 / F7, aide « sans apport » en C2, obstacles repérés en F6, bandeau C2 / F9, F12 en durée de vol avec volume estimé, fiches à vérifier dans les statistiques. Compatibilité des fiches 2.0. |
| 0.4 | 2026-11-29 | Questionnaire 2.2 : météo (C6 à chaud, F15 à froid). Reste à faire et clôture, tableau de bord (tendances, récurrences), choix du rôle mis de côté. |
| 0.5 | 2026-12-04 | Indicateurs clés du tableau de bord revus : animal localisé, quasi-incident grave, départ mal préparé, frein maîtrisable, heures de vol ; drone engagé, vols avec apport et debriefs terminés retirés. Questionnaire inchangé. |
| 0.6 | 2026-12-25 | Carte de couverture (section 6.12) : zones regardées par la caméra, à partir des SRT et des logs de vol, sur le relief de l'IGN. Exceptions correspondantes aux sections 3, 4 et 10. Questionnaire inchangé. |
| 0.7 | 2026-12-25 | Carte de couverture après un premier essai du responsable : vue 3D, netteté, phases de vol, menus en langage courant (section 6.12). Questionnaire inchangé. |
| 0.8 | 2026-12-25 | Cartes de couverture enregistrées, reliées aux debriefs et synchronisées (section 6.12). Questionnaire inchangé. |
| 0.9 | 2026-12-25 | Carte de couverture : choix de la zone de vol au doigt (section 6.12). Questionnaire inchangé. |
| 0.10 | 2026-12-27 | Carte de couverture : critères d'une zone scannée, donnés par le responsable (section 6.12). Questionnaire inchangé. |
| 0.11 | 2026-12-28 | Carte de couverture : couleurs en dégradé, du moins au plus regardé (section 6.12). Questionnaire inchangé. |
