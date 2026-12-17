# Villa LoL · Identité visuelle

Le thème par défaut **Piltover** place l’interface devant une [cité au crépuscule](../public/piltover.webp).
Le laiton marque les récompenses. Les commandes actives et les réacteurs s’éclairent en cyan.
Le thème **Zaun** associe un [panorama industriel](../public/zaun.webp) à un [masque de cuivre](../app/city-emblem.tsx).
Les verres et les filtres pulsent plus vite pendant une synchronisation. Leur lueur devient dorée en série
de victoires et rouge en série de défaites. Les tons de maîtrise évoluent du vert au violet.
Le thème **Circuit** conserve le fond animé. La préférence locale `vl-theme` accepte les valeurs
`dark` (Piltover), `zaun` et `bright` (Circuit). Le paramètre de lien `style` prévaut le temps
de l’aperçu. Une sélection dans les réglages l’efface et enregistre le choix.

Les [styles communs](../app/expedition.css) utilisent Exo 2 pour les titres et les commandes,
Orbitron pour le nom du jeu et les niveaux de maîtrise. Le [cristal](../app/hextech.tsx)
réagit à la synchronisation et aux séries de victoires ou de défaites. Les rotations sont
désactivées au chargement si la réduction des animations est demandée. La navigation passe en
bas de l’écran jusqu’à 950 px. Les réglages et la synchronisation restent en haut. La vue 3D
est chargée sur demande uniquement.

| Usage | Piltover | Zaun | Circuit |
| --- | --- | --- | --- |
| Fond | `#080f19` | `#070f0e` | `#111920` |
| Surfaces | `#0c202e` | `#10221e` | `#1c2832` translucide |
| Texte | `#ebf5f9` | `#edf7e9` | `#e4e6e3` |
| Texte secondaire | `#aac3d0` | `#aec4b5` | `#9aa3a8` |
| Métal | `#efbe79` | `#ffb574` | `#e4d4a8` |
| Accent | `#61eafa` | `#b4fa63` | `#78d0da` |

## Carte

L’[illustration originale](../public/atlas.webp) mesure 1 536 × 1 024 pixels. Elle a été générée avec
l’outil intégré ImageGen et encodée en WebP. Les noms, pions, commandes, reflets et étapes sont ajoutés
par le jeu. [trail.ts](../app/map/trail.ts) définit les coordonnées du trajet. [secrets.ts](../app/map/secrets.ts)
partage les positions et les textes des dix découvertes avec la vue en relief.

[terrain.ts](../app/map/terrain.ts) construit six îles dans ce repère et calcule les hauteurs du
trajet. [render.ts](../app/map/render.ts) crée les volumes, la végétation et les ponts.
Les [quartiers](../app/map/cities.ts) s’appuient sur les mêmes hauteurs que les îles.
La [mer et les sept cascades](../app/map/water.ts) suivent le relief. Les reflets utilisent
la couleur du littoral. La [mise en cache du décor](../app/map/backdrop.ts) conserve aussi
sa profondeur afin que les falaises masquent l’eau quand on tourne autour de la carte.
À caméra fixe, le jeu réutilise ce rendu pour animer la houle, l’écume et les embruns.
Les [voiliers, oiseaux et dirigeable](../app/map/traffic.ts) partagent cette horloge avec
les [effets régionaux](../app/map/atmosphere.ts), les coulées de lave et les anneaux du cristal.
Le galion reste à l’ancre dans la zone cliquable du secret. Le bouton Pause suspend l’ensemble.
L’[observatoire de Piltover](../app/map/piltover.ts) reprend le cristal de la cité. Ses tours,
ses fenêtres et ses passerelles partagent leurs géométries. Le [cadrage](../app/map/framing.ts)
adapte l’inclinaison à la fenêtre et à la hauteur du sommet. Le mode agrandi conserve la scène,
ses commandes et la région choisie. La caméra de [scene.ts](../app/map/scene.ts) permet de tourner
autour des îles et de s’approcher d’une capitale en sélectionnant son nom. Les points du
parcours et les pions sont projetés ensemble à chaque mouvement. Les tests de
`tests/archipelago.test.ts` et `tests/balance.test.ts` vérifient les positions, les étapes et les secrets.

En exploration, un éclat doré distingue les [trésors](../app/map/explore/treasureModels.ts) des
losanges turquoise des portes. Le carnet et la commande de proximité utilisent les mêmes couleurs.
L’éclat reste visible même quand les animations sont suspendues. Il s’éteint une fois le trésor découvert.
Les [positions](../lib/treasures.ts) sont exprimées dans le repère de l’atlas en extérieur et par
rapport au centre de la salle en intérieur. Les tests de parcours utilisent les vrais sols et escaliers.

Le [personnage](../app/map/explore/summoner.ts) reprend les deux teintes dominantes de son
icône d’invocateur. Sa luminosité module le relief du masque, également porté au dos de la cape.
La visière aux yeux clairs prend le relais si le portrait est absent. Les [autres joueurs](../app/map/explore/companions.ts)
portent leur nom au-dessus du casque et un point turquoise sur la mini-carte. Un message
hors champ se range sous les commandes à droite. Les gestes restent lisibles sous forme de
poses fixes quand les animations sont réduites.

Le rayon de l’orbite reste constant, même après un zoom excentré. La brume de mer se dissipe
entre les facteurs de zoom 1 et 1,9. Les [médaillons de rencontre](../app/map/Encounter.tsx)
sont partagés par les deux cartes. Leur diamètre augmente avec le zoom. Sur la carte en relief,
il plafonne à 216 px et à 38 % du plus petit côté de la vue. Le mode Étapes donne accès
à toutes les rencontres. **Voir en relief** centre la caméra à un zoom de 3,25.

## Bilan de partie

Le [bilan](../app/match-report.tsx) utilise les données déjà enregistrées avec la partie.
L’animation d’ouverture peut être passée ou rejouée. Le mode de réduction des animations
affiche immédiatement les statistiques. L’aperçu fictif reste local et n’écrit aucun résultat.
Dans l’aperçu, le paramètre `issue` accepte `victoire` ou `defaite`. Cliquer sur le résultat
déjà choisi relance la séquence.

## Cartes

L’aperçu utilise les mêmes composants `CardTile` et `ChampSheet` que la collection. Les cinq
exemples de [card-preview.ts](../app/card-preview.ts) n’existent que dans le navigateur.
Ils illustrent le rang, la maîtrise, la fatigue et la sélection de plusieurs équipements.
Dans l’aperçu, les statistiques et équipements sont fictifs. L’interface récupère les libellés et les
icônes avec Data Dragon et désactive la dépense de plans.

Les [ornements SVG](../app/card-ornaments.tsx) et les [styles des cartes](../app/champions.css)
représentent deux progressions indépendantes.

- Les marques font évoluer le cadre de Bronze à Challenger. Les neuf rangs ont chacun leur palette,
  leurs ornements et un nombre de losanges en bas de carte. L’écusson bleu et or distingue Challenger.
- Les points de maîtrise allument jusqu’à sept segments. Les premières étincelles apparaissent au
  niveau 3. Un anneau tourne dès le niveau 4 et un second s’ajoute au niveau 7.

La réduction des animations du système conserve les ornements fixes. Le comparateur reprend les
seuils de points de la collection. Il présente trois rangs à la fois. Chaque carte donne accès à la
fiche et à tous ses équipements. Le [simulateur](../app/card-progression.tsx) est réservé à l’aperçu.
Il appelle le [même calcul](../lib/card-rank.ts) que la synchronisation, sans modifier la maîtrise,
les équipements ou la sauvegarde. Les bilans utilisent le gain enregistré au moment du match.

## Décor de Zaun

[Panorama original](../public/zaun.webp) généré avec l’outil intégré ImageGen, encodé en WebP.

<details>
<summary>Instruction de génération du panorama</summary>

Original fantasy game environment painting, panoramic 21:9 background for the city of an underground chemist guild. Inside a vast industrial canyon at night, exquisite art nouveau tenements with glowing golden windows, tarnished copper pipes, catwalks and suspension bridges, stacked slender smokestacks, mint green glowing glass distillation towers. Luminous toxic chartreuse green light pouring from a vertical cylindrical reactor high in the upper RIGHT third, deep malachite and charcoal shadows, curling green vapour rising from below, a few tiny violet shop lights down in the depths. Atmospheric perspective, atmospheric painterly brush strokes, beautifully detailed production concept art, cinematic rim light. Silhouettes against luminous green mist in the top quarter, important skyline across the TOP edge of frame, top LEFT darker to overlay UI. Full bleed landscape, no text, no writing, no characters, no logos, no frame.

</details>

## Décor de Piltover

Le fichier [piltover.webp](../public/piltover.webp) a été généré avec l’outil intégré ImageGen et encodé en WebP.

<details>
<summary>Instruction de génération du décor</summary>

```text
Use case: stylized-concept
Asset type: wide full-bleed environment illustration for a game interface backdrop
Create an original opulent futuristic art deco city skyline from a high terrace at blue hour. Panoramic ultrawide 2.5:1 horizontal composition. Monumental vertical towers with elegant stepped silhouettes and polished brass ribs over dark blue slate and ivory, architectural bridges with glowing elevated glass trains, high-tech cyan crystal energy inlays, warm glowing windows. A grand gilded armillary ring housing a luminous faceted turquoise crystal crowns a tower on the upper RIGHT third at around 70% x, 30% y. A sleek distant brass airship at left in luminous cloud veil. Cinematic teal twilight sky, distant hazy layers, copper highlights, almost photographic matte painting, extraordinary depth, precision engineering, sweeping diagonals. Lower half falls into petrol-blue shadow, middle left quiet and spacious for foreground interface that will be added later. Strong elegant silhouettes, restrained glowing accents. No UI, no lettering, no icons, no logos, no characters, no border, no recognizable landmarks, no neon cyberpunk signs.
```

</details>

## Illustration de référence

<details>
<summary>Instruction de génération de l’illustration</summary>

Use case: stylized-concept. A highly polished, original full-bleed fantasy RPG adventure world map background illustration for a premium strategy game, landscape 3:2. NO text, NO letters or symbols, NO dotted lines, NO UI elements, NO markers, NO borders. High bird's eye looking obliquely down over a miniature archipelago at blue hour, horizonless sea to all edges, stunning hand-painted stylized video game splash art, distinct chunky rock shapes, expressive painterly brush strokes, layered atmospheric mist. Rich midnight petrol blue and turquoise ocean, glowing white foam delicately outlining rugged indented shorelines, many tiny jagged islets, coves, a few ancient high arched stone bridges between lands. Lush forests and cliffs, tiny amber lights, warm jewel colors, high contrast with pools of light, inviting to explore. Six distinct, readable landmarks with open space between them, all visible, arranged in an ascending winding zigzag across the map: lower left near x16% y75% a seaside pirate village with warmly lit houses around a harbor with a small sailing ship, then left middle x25% y42% pink flowering trees and a vermilion pagoda on a jade green island, center x47% y60% a tall exquisite white castle on a forested plateau with waterfalls, upper middle x54% y24% a formidable black citadel in a red volcanic landscape glowing with lava, on right x76% y57% a steampunk golden city of clockwork towers with glowing teal crystals, and in the far upper right x84% y20% a majestic alpine snowy peak with small bright star above the summit, lavender atmospheric light. Sea visible between each biome. Subtle luminous mist drifting over sea in corners. Composition has no sky, no people, no creatures, no straight roads, no typographic elements, no compass, no map pin, no game UI. All places fully original, intricate and cinematic.

</details>
