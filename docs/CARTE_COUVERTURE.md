# Carte de couverture

Page `carte.html` : ce que la caméra du drone a scanné pendant une intervention, projeté sur le relief.

## Fichiers à déposer

| Fichier | Apport |
| --- | --- |
| `DJI_..._S.SRT` (flux Screen) | **Caméra affichée sur la radiocommande**, lue dans la focale : 24 mm grand angle, 40 mm thermique, au-delà zoom |
| `DJI_..._T.SRT`, `_W`, `_Z`, `_V` | Ce que chaque caméra enregistrait, affichée ou non |
| CSV de chaque vol, exporté d'Open DroneLog ou d'Airdata | Facultatif. Cale l'altitude quand aucun film ne commence ni ne finit au sol, et donne l'orientation de la nacelle quand rien n'enregistrait |

Les vidéos ne sont pas lues. Les logs DJI d'origine (`.txt`) sont chiffrés : exporter les vols en CSV depuis Open DroneLog (export groupé des vols filtrés, dans un ZIP à décompresser) ou depuis Airdata.

## Enregistrement et debrief

Une carte est enregistrée sur l'appareil dès sa première ouverture, avec les bornes de recherche corrigées par le pilote. Elle se relie à un debrief depuis la carte ou depuis la fiche. Des fichiers d'une intervention déjà enregistrée (mêmes heures de vol) complètent sa carte. Une fois connecté, elle est synchronisée avec les autres membres : voir [SUPABASE.md](SUPABASE.md).

## Phases de vol

L'aller finit dès que le drone ralentit en l'air (moins de 3 m/s en moyenne sur 10 s) ou revient vers le décollage ; le retour est trouvé de la même façon, en partant de la fin. Tant que le drone est à moins de la moitié de sa distance médiane au décollage, une pause ou un demi-tour ne compte pas. C'est une estimation : les bornes se déplacent sur la frise de chaque vol. Si presque rien ne reste entre l'aller et le retour, le vol est gardé en entier.

**Zone choisie** : le pilote entoure au doigt une partie des trajectoires, sur la vue affichée. Sont comptés les moments où le drone apparaît dans le tracé (une sortie de moins de 5 secondes ne coupe pas le moment). La zone remplace alors le repérage automatique, et le trajet hors de la zone reste affiché, en trait léger. Elle est notée en moments de vol : un vol ajouté ensuite à la carte garde le repérage automatique jusqu'au prochain tracé. C'est la position du drone qui est filtrée, pas le terrain vu : depuis la zone, la caméra a pu regarder loin.

## Zone scannée

Passer à l'image ne suffit pas. Critères donnés par le responsable le 2026-12-27, tous exigés au départ, chacun pouvant être décoché (`SEUILS` et `evaluer` de `js/couverture.js`) :

| Critère | Calcul |
| --- | --- |
| Drone lent | Moins de 10 m/s, mesuré sur 2 secondes, montée comprise |
| Arrêts réguliers | Un arrêt (moins de 1 m/s pendant au moins 3 s) dans la minute d'avant ou d'après |
| Caméras alternées | Au moins deux caméras affichées parmi grand angle, thermique et zoom, à moins d'une minute |
| Drone près du sol | Moins de 200 m au-dessus du relief IGN à la verticale du drone, pas du décollage |
| Terrain proche | Moins de 200 m entre la caméra et la case de terrain vue |

- Les seuils de 10 m/s et 200 m viennent du responsable. La définition d'un arrêt et la fenêtre d'une minute sont des choix de calcul, à ajuster sur des vols réels.
- La distance est calculée sur le relief, pas lue au télémètre : aucune mesure du télémètre n'est lue dans les SRT ni dans les logs. Elle se juge case par case : quand le centre de l'image est à 300 m, le bas de l'image, plus proche, peut compter.
- Un critère invérifiable n'écarte rien. Sans fichier `_S`, l'alternance des caméras n'est pas vérifiée, et la page le dit.
- Affichage partagé (thermique et visible côte à côte) : une seule caméra est lue, donc l'alternance peut paraître absente. Décocher alors « Caméras alternées ».

## Couleurs

- **Durée** : cinq classes fixes, d'une seule teinte, comparables d'une intervention à l'autre.
- **Dégradé** : du bleu (zones les moins regardées) au rouge (les plus regardées), durées de toutes les caméras cochées additionnées. L'échelle s'adapte à la carte affichée : elle change avec les vols, les caméras, les critères et la partie des vols comptée. Elle est logarithmique, et les 2 % de cases les moins et les plus regardées sont ramenés aux bornes : sans cela, un seul point fixé longtemps laisserait tout le reste en bleu (`bornesDegrade` et `degre` de `js/couverture.js`).
- **Caméra** : la caméra qui a regardé chaque zone le plus longtemps.
- **Zoom** : le plus fort grossissement utilisé.

## Calcul

1. Position, cap et inclinaison de la nacelle, focale : quatre mesures par seconde. Un regard immobile n'est projeté qu'une fois, avec sa durée.
2. Altitude du drone, dans cet ordre : relief IGN sous le drone posé (film ou log qui commence ou finit au sol) + hauteur au-dessus du décollage ; sinon altitude absolue, corrigée de l'erreur mesurée sur les autres vols ; sinon altitude absolue telle quelle (signalé sur la page).
3. Relief : LiDAR HD (MNT) de l'IGN, complété par le RGE ALTI là où il manque. Cases de 1 m ou plus selon l'étendue. Téléchargé par morceaux de 400 cases de côté, retentés en cas de coupure.
4. Pour chaque regard, balayage du drone vers le lointain : une case compte si elle est dans le champ, à portée, et pas cachée par une crête.
5. Portée : distance où un animal de 50 cm fait encore 1 pixel (réglable), soit environ 370 m en thermique et 1 300 m au grand angle ; 3 km au plus.

## Limites

- **Forêt** : le relief est celui du sol nu. Sous les arbres, une case comptée comme vue peut n'avoir montré que la cime.
- « Scanné » veut dire que le vol avait l'allure d'une recherche et que la case était à l'image, pas qu'elle a été examinée. Une zone colorée n'est pas une zone écartée.
- Affichage partagé (thermique et visible côte à côte) : une seule focale est écrite, une seule caméra est donc comptée.
- Optique : focales équivalentes 24 x 36, vidéo 16/9 sur toute la largeur du capteur, thermique 640 x 512.

## À vérifier sur un vol du M30T

Vérifié le 2026-12-25 sur un log Airdata réel du M30T (20 min, 445 m de montée). Le 2026-12-25, le responsable a chargé les SRT de trois vols du M30T (24 fichiers) : lus, avec les trois caméras reconnues. L'accord entre la caméra affichée sur la radiocommande et la focale du flux Screen reste à confirmer, ainsi qu'un export Open DroneLog de l'ESAM.

La bascule de focale dans le fichier `_S` a été constatée dans le détail sur les SRT publics d'un autre drone DJI à plusieurs capteurs.
