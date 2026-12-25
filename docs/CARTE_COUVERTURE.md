# Carte de couverture

Page `carte.html` : ce que la caméra du drone a regardé pendant une intervention, projeté sur le relief.

## Fichiers à déposer

| Fichier | Apport |
| --- | --- |
| `DJI_..._S.SRT` (flux Screen) | **Caméra affichée sur la radiocommande**, lue dans la focale : 24 mm grand angle, 40 mm thermique, au-delà zoom |
| `DJI_..._T.SRT`, `_W`, `_Z`, `_V` | Ce que chaque caméra enregistrait, affichée ou non |
| CSV de chaque vol, exporté d'Open DroneLog ou d'Airdata | Point de décollage (sert à caler l'altitude) et orientation de la nacelle quand rien n'enregistrait |

Les vidéos ne sont pas lues. Les logs DJI d'origine (`.txt`) sont chiffrés : exporter les vols en CSV depuis Open DroneLog (export groupé des vols filtrés, dans un ZIP à décompresser) ou depuis Airdata.

## Calcul

1. Position, cap et inclinaison de la nacelle, focale : quatre mesures par seconde. Un regard immobile n'est projeté qu'une fois, avec sa durée.
2. Altitude du drone : relief IGN au point de décollage + hauteur au-dessus du décollage. Sans décollage connu, altitude absolue du drone, moins sûre (signalé sur la page).
3. Relief : LiDAR HD (MNT) de l'IGN, complété par le RGE ALTI là où il manque. Cases de 2 m ou plus selon l'étendue.
4. Pour chaque regard, balayage du drone vers le lointain : une case compte si elle est dans le champ, à portée, et pas cachée par une crête.
5. Portée : distance où un animal de 50 cm fait encore 1 pixel (réglable), soit environ 370 m en thermique et 1 300 m au grand angle ; 3 km au plus.

## Limites

- **Forêt** : le relief est celui du sol nu. Sous les arbres, une case comptée comme vue peut n'avoir montré que la cime.
- « Vu » veut dire « passé dans l'image avec assez de détail », pas « examiné ». Une zone colorée n'est pas une zone écartée.
- Affichage partagé (thermique et visible côte à côte) : une seule focale est écrite, une seule caméra est donc comptée.
- Optique : focales équivalentes 24 x 36, vidéo 16/9 sur toute la largeur du capteur, thermique 640 x 512.

## À vérifier sur un vol du M30T

Vérifié le 2026-12-25 sur un log Airdata réel du M30T (20 min, 445 m de montée). Pas encore vérifié avec un SRT ni avec un export Open DroneLog de l'ESAM.

La bascule de focale dans le fichier `_S` a été constatée sur les SRT publics d'un autre drone DJI à plusieurs capteurs, pas encore sur un SRT de l'ESAM. À contrôler : présence d'un SRT pour le flux Screen, valeurs de focale (équivalentes ou réelles, les deux sont gérées), heure locale.
