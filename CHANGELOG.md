# Changelog

Versions de l'appli (semver). La version du questionnaire est suivie à part (`questionnaire.json`, champ `version`) ; les deux figurent dans chaque note exportée.

## 1.13.0 - 2026-12-31

Refonte de l'interface, questionnaire inchangé (2.2) : aucune question ajoutée, retirée ni reformulée.

- Suppression d'un debrief, d'une carte, d'un quasi-incident ou d'une remarque : la confirmation ne tombe plus sous le même doigt (« Annuler » d'abord), elle écrit la conséquence (« sur tous les appareils » une fois connecté) et se termine par « Supprimer définitivement ».
- Accueil : un seul bouton principal (« Nouveau debrief »), « Tableau de bord » et « Cartes » côte à côte, l'état de la synchronisation sur une ligne. Dans la liste, une ligne par debrief avec ses informations sur une ligne, « Compléter » ou « Consulter » en premier, « Ouvrir » devient « Modifier », la corbeille en retrait. État vide expliqué.
- Fiche : titre et heure d'enregistrement en tête, onglets des phases calés sous le bandeau avec l'onglet courant toujours visible, bloc « Fiche » compact (date et espèce côte à côte, « Ma position »). Choix unique en pastilles rondes, choix multiples en rectangles, options exclusives sur leur ligne. Compteur vide : « Non renseigné ».
- Note : « Clore » en tête, ce qui reste à faire replié par phase, un seul bouton principal d'export (« Partager » quand l'appareil le permet, sinon « Télécharger »), le texte de la note replié.
- Consultation : la note juste sous le résumé de ce qui reste ; le détail question par question reste sur l'écran de la note.
- Tableau de bord : indicateurs en liste avec les nombres alignés à droite, « Ce qui revient » avant « Évolution », flèches de tendance dessinées, accord au singulier (« 1 sur 1 renseigné »).
- Carte de couverture : sur grand écran, la carte reste à gauche et les réglages défilent à droite ; sur téléphone, la carte reste en haut de l'écran pendant les réglages. L'avertissement « une zone colorée a été vue, pas écartée » est sous la légende. Le thème choisi dans l'appli s'applique aussi à la carte.
- États : échec d'enregistrement expliqué avec l'issue (garder l'appli ouverte, exporter la note), messages en bas d'écran sur toute la largeur et affichés plus longtemps quand ils sont longs, bandeau « Hors ligne » sous l'en-tête, bouton d'envoi du lien de connexion occupé pendant l'envoi.
- Visuel : plus de boîte dans une boîte (les sections se séparent par l'espace, un titre et un filet), bordures des champs à 3:1 de contraste, texte à 16 px au moins partout, icônes dessinées à la place des caractères, bandeau sombre en thème sombre, couleurs par tokens sémantiques (`--color-[élément]-[priorité]-[état]`).
- « Cet appareil » remplace « ce téléphone » dans tous les messages.
- Écran large : tous les onglets des phases sont visibles (ils passent à la ligne), l'onglet courant n'est plus hors champ.
- Thème sombre : une option cochée est claire, le jaune plein reste réservé au bouton principal.
- Accueil sur téléphone : l'état du debrief passe au-dessus du titre, le numéro Pat'rouille manquant n'est dit qu'une fois, « Compléter » ou « Modifier » toujours à gauche de « Consulter ».
- Consultation : titre et état une seule fois en tête, section vide non affichée. Écran de la note : résumé court (« Reste 19 questions et 2 champs de la fiche »), le détail étant dans les volets.
- Grilles : une valeur par défaut est teintée et dite sur sa ligne (« par défaut ») tant qu'elle n'est pas confirmée, sans légende ni pointillé.
- Tableau de bord, « Ce qui revient » : libellé sur toute la largeur, nombre à droite de la barre. Carte : part du temps écartée par chaque critère alignée à droite, fichier refusé signalé comme ignoré.
- Carte : debrief à relier choisi par boutons radio quand il y en a peu. Bascule de thème dans le bandeau de la carte. Tableau de bord : colonnes du graphique d'au moins 44 px, valeur écrite sur chacune, défilement calé sur la période la plus récente.
- Clavier : le lien « Aller au contenu » ne renvoie plus à l'accueil et ne ferme plus une carte ouverte ; après un changement d'écran ou une suppression, le focus revient dans le contenu ; les choix de fichiers sont de vrais boutons.
- Messages et états vides : lien de connexion non envoyé hors ligne, erreur du serveur avec la marche à suivre, fichier refusé à l'import nommé, « Nouveau debrief » sur un tableau de bord vide, « Effacer les filtres » après une recherche sans résultat.
- Écran large et finitions : actions de la consultation à largeur égale, accueil de la page carte limité à 720 px, lignes plus courtes, libellés des boutons rouges plus grands, ponctuation des questions qui ne passe plus seule à la ligne, un seul filet avant « Note Obsidian ».

## 1.12.0 - 2026-12-28

Cahier des charges v0.11, questionnaire inchangé (2.2).

- Carte de couverture, nouveau choix de couleurs « Dégradé » : du bleu, les zones les moins regardées, au rouge, les plus regardées. Les durées de toutes les caméras cochées s'additionnent. L'échelle s'adapte aux durées de la carte affichée et figure sous le dégradé, à l'écran comme dans l'image enregistrée. Pour comparer deux interventions, « Durée » garde ses classes fixes.
- Numéro de version affiché dans l'en-tête de la carte de couverture, comme sur l'accueil.

## 1.11.1 - 2026-12-28

- Correction : une carte pouvait rester bloquée sur la barre de chargement, puis afficher « Failed to fetch ». Le service de l'IGN laisse parfois une demande sans réponse, et le relief (jusqu'à 10 Mo, parfois deux fois) était demandé d'un seul bloc. Il arrive maintenant par morceaux ; une demande muette est coupée après 8 secondes et relancée, comme pour la photo aérienne. La barre avance avec le téléchargement.
- Le relief de complément (RGE ALTI) n'est demandé que là où le LiDAR manque.
- En cas d'échec, un message en français et un bouton « Réessayer ».

## 1.11.0 - 2026-12-27

Cahier des charges v0.10, questionnaire inchangé (2.2).

- Carte de couverture : seules les zones scannées sont colorées, et non plus tout ce qui passe devant la caméra. Cinq critères du responsable, tous exigés au départ : moins de 10 m/s, des arrêts réguliers, des caméras alternées, moins de 200 m au-dessus du sol survolé, moins de 200 m entre la caméra et le terrain vu.
- Chaque critère se décoche et indique la part du temps qu'il écarte ; tout décocher redonne l'ancienne carte. Le choix est gardé avec la carte et partagé. Les cartes déjà enregistrées s'ouvrent avec les cinq critères.
- Un point touché distingue « Scanné », « Pas scanné : passé à l'image » et « Pas regardé ». Sur la frise des vols, la bande des caméras est pâle quand les critères ne sont pas remplis. L'image enregistrée indique les critères.
- Zone de vol entourée : seul ce qui a été vu depuis la zone est coloré, et un message indique la durée gardée. Tous les trajets restent affichés, en trait léger hors de la zone. « Entourer une autre zone » recule la vue pour montrer tout le trajet, le temps du choix.

## 1.10.0 - 2026-12-25

Cahier des charges v0.9, questionnaire inchangé (2.2).

- Carte de couverture, zone de vol : bouton « Choisir la zone de vol », puis tracé au doigt autour de la partie des trajectoires à garder, en 3D ou vu de dessus. Seuls les moments où le drone était dans la zone comptent ; la vue se recadre dessus. La zone est gardée avec la carte et partagée, avec le choix de la partie à compter (recherche, zone choisie, vol entier).
- Repérage automatique de l'aller et du retour : une pause ou un demi-tour près du décollage ne fait plus commencer la recherche.

## 1.9.0 - 2026-12-25

Cahier des charges v0.8, questionnaire inchangé (2.2). **Script SQL à exécuter une fois** : `supabase/migrations/20261225170000_cartes.sql` (voir `docs/SUPABASE.md`).

- Cartes de couverture enregistrées sur l'appareil : liste « Mes cartes », nom, bornes de recherche gardées, réouverture sans redonner les fichiers. Des fichiers d'une intervention déjà enregistrée complètent sa carte au lieu d'en créer une autre.
- Lien entre carte et debrief, dans les deux sens : choix du debrief sous la carte (celui du même jour en premier), bouton « Carte » sur l'accueil, et dans la fiche consultée : voir la carte, relier celle du même jour ou en ajouter une.
- Cartes synchronisées avec Supabase, comme les fiches (table `cartes`). Seules partent la trajectoire, l'orientation des caméras, la focale, l'heure et le nom des fichiers, compactés (environ 70 Ko pour 20 minutes et quatre caméras). Elles ne redescendent qu'à l'ouverture d'une carte. Si la table manque, les fiches se synchronisent quand même.
- Correction : à date égale, chaque fiche repartait vers la base à chaque synchronisation (la base écrit « +00:00 », l'appli « Z »).

## 1.8.0 - 2026-12-25

Carte de couverture revue après un premier essai sur trois vols réels. Cahier des charges v0.7, questionnaire inchangé (2.2).

- Vue 3D du relief (déplacer, tourner, incliner, zoomer), avec bascule en vue de dessus. Affichage WebGL 2, sans bibliothèque.
- Image nette : limites des zones calculées à chaque niveau de zoom, photo aérienne rechargée en pleine résolution (20 cm) là où l'on regarde, relief au pas de 1 m quand l'étendue le permet. Fonds de carte lus en tuiles, plus rapides.
- Phases de vol : le décollage, l'aller, le retour et l'atterrissage sont repérés et mis de côté. Une frise par vol (hauteur, caméra affichée) permet de déplacer les bornes de la recherche ; « Vol entier » garde tout.
- Menus réécrits : la carte d'abord, une question par réglage avec son explication, choix unique et cases à cocher distincts. « Caméra principale » devient « Caméra » ; la limite « animal de 50 cm » devient une distance, dans les réglages avancés. Intensité des couleurs réglable.
- Altitude du drone sans log de vol : calée sur le film qui commence ou finit au sol, et sur les autres vols de l'intervention à défaut.
- Calcul réparti sur plusieurs cœurs.

## 1.7.1 - 2026-12-25

- Carte de couverture : rappel sous la carte qu'une zone colorée est passée à l'image, sans être écartée pour autant.
- Cahier des charges v0.6 : carte de couverture (section 6.12), avec les exceptions correspondantes (calcul à partir des logs de vol, demande de la zone à l'IGN).

## 1.7.0 - 2026-12-25

Questionnaire inchangé (2.2).

- Carte de couverture (page `carte.html`, bouton sur l'accueil) : dépôt des SRT et des logs CSV d'Airdata ou d'Open DroneLog de tous les vols d'une intervention, projection de ce que voyait la caméra sur le relief LiDAR HD de l'IGN, en tenant compte de ce que le relief cache.
  - Couleur selon le temps passé, le zoom maximal ou la caméra ; filtres par caméra et par vol ; surface vue et durée par caméra.
  - « Affiché à l'écran » : la caméra regardée sur la radiocommande est lue dans la focale du SRT du flux Screen (`_S`). « Enregistré par les caméras » : ce que chaque caméra a filmé.
  - Un point touché indique quand il a été vu, et le rush et l'instant où le revoir.

## 1.6.1 - 2026-12-05

- Connexion : message clair quand la limite d'envoi d'e-mails de Supabase est atteinte (2 par heure pour tout le projet sans serveur d'envoi personnel), au lieu de « attends une minute ».

## 1.6.0 - 2026-12-04

Cahier des charges v0.5, questionnaire inchangé (2.2).

- Tableau de bord, indicateurs clés revus avec le responsable : ils mesurent le résultat des missions, la sécurité et la préparation plutôt que l'usage de l'appli.
  - Ajoutés : animal localisé par le drone (C2), quasi-incident grave (F7, perte du drone ou danger pour une personne), départ mal préparé (F1 ou F3), frein maîtrisable par l'ESAM (F13), heures de vol cumulées (F12).
  - Retirés : drone engagé et vols avec apport, proches de 100 % par construction ; debriefs terminés, déjà suivis dans « Fiches à vérifier ».
  - Conservés : debriefs, avec quasi-incident, gain de 30 min ou plus. Les tendances restent affichées.

## 1.5.0 - 2026-11-29

Cahier des charges v0.4, questionnaire 2.2. Les fiches saisies en 2.0 et 2.1 restent lisibles, modifiables, exportables et comptées : aucune clé ni valeur existante n'est renommée ou supprimée.

- Questionnaire 2.2, météo (deux questions validées par le responsable le 2026-11-29, drone engagé seulement) :
  - C6, à chaud : « Quelles conditions météo pendant le vol ? », choix multiple (vent fort ou rafales, pluie, neige, brouillard ou nuages bas, froid, forte chaleur, fort ensoleillement), option exclusive « Rien de notable ». Le debrief à chaud reste sous 15 touches.
  - F15, à froid, phase Vol : « Quel effet la météo a-t-elle eu sur le vol ? », choix multiple (décollage retardé, vol écourté ou interrompu, zone non couverte, hauteur ou distance réduites, image dégradée, autonomie réduite), option exclusive « Aucun effet » ; « La météo correspondait-elle à la prévision ? » (oui ; non, pire ; non, meilleure ; pas de prévision consultée) ; commentaire.
  - Note exportée : `c6`, `f15_effets` et `f15_prevision` ajoutés au frontmatter.
  - Tableau de bord : thème Météo (conditions, effets, écart avec la prévision), avec le rappel de la météo citée ailleurs (quasi-incidents, non-engagement, préparation, vue masquée).

- Ce qu'il reste à faire pour clore un debrief : chaque fiche non terminée indique les questions sans réponse ou incomplètes, phase par phase, et les champs de la fiche encore vides. Sur la carte de l'accueil (« Reste 7 questions (Vol 3, Retour 1...) »), dans la consultation, dans le tableau de bord, et en tête de l'écran de la note, où chaque ligne mène à la question. Le bouton pour clore est à cet endroit : « Clore le debrief » quand tout est renseigné, « Clore quand même » avec confirmation dans la page sinon. Rien n'est bloquant.
- Avancement par phase : une question compte quand tous ses champs fermés attendus sont renseignés (une case « Pas d'indice exploitable » ou « Pas emportée » vaut réponse, une ligne de grille confirmée suffit). F7 n'est plus comptée quand aucun quasi-incident n'est signalé, ce qui laissait la phase Vol incomplète pour toujours. Deux indications ajoutées à `questionnaire.json` pour ce calcul, sans effet sur la saisie ni sur l'export : `facultatif` (obstacles repérés en F6) et `sansObjetSi` (« Maîtrisable par l'ESAM » en F13 quand rien n'aurait accéléré la recherche).
- « Ouvrir » devient « Compléter » pour un debrief non terminé, et mène à la première phase incomplète, ou à la note s'il ne reste qu'à clore.
- Tableau de bord, à la place de l'écran Statistiques :
  - indicateurs clés avec leur tendance (les derniers debriefs comparés aux précédents, à partir de 6 debriefs ; hausse ou baisse seulement pour un écart d'au moins 2 debriefs et 20 points) ;
  - évolution : debriefs par mois, par trimestre ou par année selon l'étendue, avec la part des quasi-incidents ou des non-engagements mise en avant, valeur de chaque colonne au toucher, et les chiffres en liste ;
  - « Ce qui revient » : les points signalés dans au moins 2 debriefs, du plus fréquent au moins fréquent, chacun avec sa part, sa tendance, sa série en cours et la liste des debriefs concernés ;
  - récurrences par thème (sécurité des vols, météo, préparation et mise en place, recherche, matériel, prospective), lues dans les réponses de C1, C2, C4, C6, NE1, F1 à F11 et F13 à F15 ;
  - période : tout, 12 derniers mois, ou une année ;
  - fiches à vérifier et détail de chaque question, comme avant.
- Choix du rôle mis de côté : seul le pilote remplit les debriefs pour l'instant. Une fiche s'ouvre directement, sans écran de rôle ni pastille « Rôle », et les remarques de fin de phase ne demandent plus de rôle (elles sont notées « Pilote » dans la note). Le parcours à plusieurs rôles reste dans le code et dans les tests : réglage `CHOIX_ROLE` de `js/config.js`.

## 1.4.0 - 2026-11-07

Questionnaire 2.1, cahier des charges v0.3. Les fiches saisies en 2.0 restent lisibles, modifiables, exportables et comptées dans les statistiques : aucune clé ni valeur existante n'est renommée ou supprimée, et une fiche garde sa version de questionnaire tant qu'elle n'est pas modifiée.

- C1 / F7 : passer C1 à « Non » alors que F7 décrit des quasi-incidents affiche une confirmation dans la page (supprimer les quasi-incidents décrits, ou garder et repasser C1 à « Oui »). L'indicateur « Avec quasi-incident » compte une fiche si C1 est à « Oui » ou si F7 décrit un quasi-incident, anciennes fiches comprises.
- Mise en place (F6) : nouveau champ facultatif « Obstacles repérés à l'installation » (ligne électrique, câble, arbre ou végétation haute, paroi, autre), avec pour chacun « Sur la trajectoire » ou « Hors trajectoire ». Repris dans la note (`f6_obstacles_reperes`, `f6_obstacles_trajectoire`) et dans les statistiques.
- C2 : aide sous « Sans apport ». F9 : si C2 vaut « Sans apport » et que des effets sont cochés, bandeau qui propose de revoir C2 (lien vers la phase À chaud).
- Statistiques : bloc « Fiches à vérifier » (incohérences C1 / F7 et C2 / F9, debriefs non terminés), avec un lien vers chaque fiche. Rien n'est corrigé automatiquement.
- F12 : la saisie du volume en Go est remplacée par la durée totale de vol, approximative (`f12_duree_min`, compteur par pas de 5 min), avec le volume estimé affiché dessous (durée x débit des 4 flux, `DEBIT_GO_PAR_MIN` dans `js/config.js`, valeur provisoire à calibrer : `docs/CALIBRAGE_DEBIT.md`). Une fiche 2.0 affiche « Volume saisi : X Go (ancienne version) » en lecture seule ; les statistiques de volume prennent ce volume s'il existe, sinon l'estimation.
- Note exportée : `f12_duree_min`, `f12_volume_estime` et `f12_debit_go_min` ajoutés au frontmatter, `f12_volume` gardé.

## 1.3.2 - 2026-11-04

- Connexion : le lien de l'e-mail devient la voie principale (Supabase n'ajoute le code à l'e-mail qu'avec un serveur d'envoi personnel). Le champ du code reste disponible pour un e-mail qui en contient un.

## 1.3.1 - 2026-11-04

- Projet Supabase de l'ESAM branché par défaut (`js/config.js`) : sur chaque appareil, il suffit de se connecter avec son adresse e-mail (écran Synchronisation).

## 1.3.0 - 2026-11-04

Cahier des charges v0.2. Questionnaire inchangé (version 2.0).

- Historique des debriefs à l'accueil : recherche sans accents ni majuscules (titre, numéro, textes libres, remarques), filtres par état et par année, tri par date d'intervention ou par dernière modification, résumé de chaque fiche (engagement, apport, quasi-incident).
- Consultation d'une fiche en lecture, sans choisir de rôle : la note affichée en page.
- Statistiques : indicateurs clés (drone engagé, vols avec apport, quasi-incidents, gain de temps, debriefs terminés), debriefs par mois, répartition des réponses de chaque question fermée par phase (lue dans `questionnaire.json`), filtre par année.
- Import groupé de notes Obsidian : plusieurs fichiers .md ou un dossier entier, la version la plus récente de chaque fiche est gardée, bilan affiché. Une note de l'appli sans bloc de reprise est reprise depuis son frontmatter (réponses fermées ; textes libres et remarques non récupérés).
- Synchronisation facultative entre appareils avec Supabase : connexion par code ou lien reçu par e-mail, fiches recopiées dans les deux sens dès que le réseau revient, la plus récente l'emporte, suppressions transmises. Saisie toujours possible hors ligne. Mise en place : `docs/SUPABASE.md` et `supabase/migrations/`.
- Sans connexion, rien ne change : aucune requête ne sort de l'appli.

## 1.2.0 - 2026-10-20

- Espèce préremplie avec « Chien » (espèce la plus courante), modifiable.
- Lieu prérempli avec la position du téléphone à la création de la fiche (degrés décimaux WGS84, par exemple « 45.12346, 5.87654 »), modifiable ; bouton « Utiliser ma position » pour la reprendre. GPS du téléphone uniquement : fonctionne hors réseau, rien n'est envoyé à un service tiers.

## 1.1.0 - 2026-10-20

- Titre de chaque debrief, combiné à partir de la date, du nom des animaux, de l'espèce et du lieu : affiché dans l'en-tête de la fiche, la liste d'accueil, le titre de la note et le champ `titre` du frontmatter.
- Nouveaux champs d'en-tête : nom des animaux (plusieurs, séparés par des virgules), espèce, lieu ; exportés dans le frontmatter (`animaux` en liste, `espece`, `lieu`).
- Questionnaire inchangé (version 2.0) : seules les données d'en-tête s'enrichissent.

## 1.0.0 - 2026-10-20

Première version, questionnaire 2.0 (cahier des charges v0.1).

- Debrief à chaud sur un écran (C1 à C5), en touches seulement, bouton « Terminer ».
- Debrief à froid en six phases (Préparation, Mise en place, Vol, Retour, Dérushage, Analyse), avancement par phase.
- Parcours court « non engagé » : C3 à C5 masquées, NE1 et F14 seulement à froid.
- Fiches F7 ouvertes depuis les catégories cochées en C1, bouton « ajouter ».
- Grilles F6 et F8 avec valeurs par défaut ; préremplissage et mise en évidence de F8 depuis C4.
- Rôle choisi à l'ouverture de la fiche : hors pilote, réponses en lecture seule, remarques du second par phase.
- Plusieurs fiches sur l'appareil (IndexedDB, repli localStorage, copie de secours à chaque saisie), suppression confirmée dans la page.
- Note Markdown pour Obsidian : frontmatter YAML pour Dataview, corps par phase, section Données Airdata, bloc de reprise.
- Export : copie, téléchargement du .md, partage natif, avec replis ; reprise d'une note par collage ou fichier .md.
- PWA hors ligne installable, thème clair et sombre (suit le système, bascule manuelle), polices embarquées.
