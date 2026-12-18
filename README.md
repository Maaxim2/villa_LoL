# Villa LoL

Petite web app (pensée pour téléphone) pour pimenter un week-end League of Legends entre 5 potes :
collection de champions, carte de la villa, défis, gages, classement en Elo et trophées, le tout calculé
automatiquement à partir de l'historique Riot.

## Gérer les week-ends

Dans **Réglages → Week-ends**, tu peux donner un nom à la période en cours et ajuster sa date de début.
Une villa existante devient automatiquement **Week-end 1** avec ses résultats actuels.

Avant de clôturer, lance **Synchro** et vérifie que les dernières parties sont bien dans **Historique**.
Seuls les résultats déjà enregistrés seront archivés.

- **Clôturer** fige le bilan et suspend le jeu et la synchro pour toute la villa. Tu pourras choisir
  **Nouveau week-end** quand vous serez prêts.
- **Repartir à zéro** archive le week-end et ouvre le suivant immédiatement. Par défaut, on garde
  les joueurs, leurs comptes liés, icônes, rôles de départ, pools et anniversaires, ainsi que la région et
  la clé Riot. Tu peux aussi reprendre le groupe d’une autre archive.
- Chacun repart à **800 Elo**, sans cartes, jetons, défis ni découvertes. Dans **Collection**,
  relance le tirage de départ. La synchro prend les parties commencées à partir du nouveau départ.
  Tu peux ajuster cette date sans remonter avant la clôture précédente.

Dans **Classement**, **Historique** ou **Collection**, sélectionne un week-end pour revoir les stats,
les trophées, les parties et leurs bilans, ainsi que les cartes et leurs équipements. Le choix reste
sur ton appareil. **Retour au week-end en cours** ramène à la partie de la villa.

Dans **Réglages → Week-ends → Archives**, **Supprimer** puis **Supprimer définitivement** efface
le bilan choisi pour tout le groupe. Les autres périodes restent intactes. Même si tu supprimes la
dernière archive avant de redémarrer, les inscriptions sont conservées.

La gestion des week-ends utilise le mot de passe admin s’il est configuré. Sans `ADMIN_PASSWORD`,
toute personne ayant accès à la villa peut aussi clôturer ou supprimer une archive.

## L'Elo de la villa

Tout le monde part à 800 Elo, en Fer. Une fois la collection lancée, les parties éligibles font progresser
le classement jusqu'au sommet à 2 800 Elo. Au-delà, le classement continue. Les rangs sont espacés de 200 Elo.

| Gain | Elo |
| --- | ---: |
| Partie comptée | +20, +15 ou +10 selon la fatigue |
| Victoire | +16 |
| Kill ou assist | +1, maximum +18 par partie |
| Capture par kill ou assist | +5 |
| Stuff de la carte ou du prêt | +16 |
| Objectifs de rôle du pool fixe | +4 chacun si le stuff de la carte n'est pas validé |
| MVP | +8 |
| Point de défi | +5 |
| Stuff de rencontre facultatif | +20 |
| Secret de la carte ou trésor 3D inédit | +6 |

Le détail des gains est disponible dans **Historique**. Seules les répétitions consécutives
réduisent la participation. Rejouer le même champion rapporte +15 la deuxième fois, puis +10
à partir de la troisième. Un seul changement rétablit les +20. Les choix imposés, les prêts,
les pools fixes et les joueurs qui n'ont qu'une carte sont épargnés.

Le jeu retient **un seul gain d’équipement**, le meilleur entre la rencontre (+20), un stuff
de carte ou de prêt (+16) et les objectifs de poste du pool fixe (jusqu’à +16).
Pour réussir un stuff, prends la rune fondamentale indiquée si elle est connue de Riot et
termine avec les trois objets demandés, ou deux avant 25 minutes.

## L’atlas

La route traverse six régions. Les modes se déclenchent une seule fois pour le groupe, les rencontres une fois
par joueur. Avant la prochaine partie comptée, **Chasse régionale** permet de déplacer le bonus de capture ×2
vers l'une des cinq régions hors de la route. Le pion conserve sa position. Les dix secrets sont communs aux
vues Atlas et Relief 3D. Sur la carte en relief, fais glisser pour tourner, utilise la molette ou
pince pour zoomer. **Agrandir** occupe toute la fenêtre. Échap ou **Réduire** restaure la page.
Un premier appui sur le nom d’une région rapproche la caméra, le suivant ouvre ses champions.
La cible rétablit la vue d’ensemble. Le menu **Régions** donne accès aux rangs, aux étapes et au
paysage seul. **Pause** fige l’eau, les bateaux, les oiseaux et les effets des régions. **Animer** relance le mouvement, y compris
si la réduction des animations est activée sur l’appareil. Le lien `/?vue=relief&region=piltover` ouvre directement la cité.

Dans **Relief 3D**, sélectionne une région et choisis **Invoquer un personnage** pour explorer l’archipel
à la troisième personne. Tu peux marcher sur les quais et les ponts, survoler les reliefs et te poser sur
les îles. Le planeur s’ouvre automatiquement au-dessus de l’eau. La mini-carte permet de rejoindre
une région, le **récif englouti**, le **galion**, **Zaun**, un champion ou la porte d’un bâtiment principal.
Avant même d’invoquer ton personnage, tu peux choisir **Champions** dans les repères du relief
et cliquer sur un portrait pour arriver près du champion. En exploration, ouvre **Voyage rapide**
avec **M**. La vue **Régions** indique les six capitales et les six
sites côtiers numérotés. La vue **Champions** te dépose à portée de conversation, et la vue
**Bâtiments** devant les portes principales. Les points clairs sur la carte signalent les maisons
que tu peux visiter en chemin. Depuis la mer intérieure, suis les ponts jusqu’au palais du sud
ou à l’observatoire de l’est.

La cible de la vue 3D recadre tout l’archipel. L’Atlas illustré garde son tracé d’origine.
Les deux cartes partagent les mêmes étapes, seuils d’Elo et découvertes.

### Les huit trésors de l’exploration

Dans **Secrets de la carte**, choisis **Rejoindre Bilgewater en 3D**, puis **Invoquer**.
Sur le ponton, approche-toi de l’éclat doré à gauche. Appuie sur **E** ou touche le bouton
qui apparaît pour examiner la bouteille. Garde son message, il te servira sous l’eau.
Ouvre le **Carnet** sous la mini-carte (touche **B**) pour relire tes découvertes, demander un
indice ou rejoindre une zone. Pour les bâtiments, tu arrives devant la porte. Certains habitants
te donnent aussi des indices. Tu peux reprendre les énigmes sans pénalité.

Choisis ton profil en haut de la page ou directement dans le carnet. Chaque trésor rapporte
**+6 Elo** une seule fois par joueur, soit **+48 Elo** au total. Le quatrième donne aussi **un plan
de stuff** et le huitième **un choix du mode**. Les paliers d’Elo et les étapes de la route
fonctionnent comme pour les autres gains. Ces huit trésors et les dix secrets de l’atlas ont
des compteurs distincts et comptent tous pour le trophée **Explorateur**.
Sans joueur inscrit, tu peux essayer la chasse sans gain ni sauvegarde jusqu’à la fin de l’exploration.

### Explorer à plusieurs

Ouvrez la même villa sur deux appareils, choisissez chacun un profil différent et invoquez vos
personnages dans **Relief 3D**. Le bouton **Joueurs** (touche **P**) permet aussi de choisir son
profil. Dans une villa vide, quatre personnages d’essai sont disponibles sans inscription.

- **V** ou **Voir de face** permet de voir ton icône d’invocateur en relief sur le casque.
  Elle orne aussi la cape et donne ses couleurs à la tenue. Si l’image manque, tu gardes un
  casque et des couleurs propres au profil. Avance pour retrouver ta caméra de départ.
- Les **points turquoise** de la mini-carte indiquent tes amis. Touche leur nom dans le décor
  ou ouvre **Joueurs** pour les inviter ou les rejoindre, y compris à l’intérieur et sous l’eau.
- Tu peux saluer, applaudir et envoyer un message de 72 caractères aux joueurs à proximité.
  Le message reste visible huit secondes. Pour faire apparaître les cercles d’étoiles, placez-vous
  côte à côte au sol. L’un choisit **Danser** et l’autre **Danser ensemble**.
- Pour vous taper dans la main, placez-vous à quelques pas l’un de l’autre, sans obstacle.
  Sélectionne ton ami puis **Tope là !**. Il a dix secondes pour répondre ou décliner le geste.
- **Jouer en solo** masque ta présence. Le navigateur conserve ce choix pour les profils inscrits.
  Quitter l’exploration ou masquer l’onglet libère ton personnage. Si la connexion se coupe,
  ta position expire au bout de douze secondes. Chacun garde ses gains et son propre carnet.

Un seul serveur Next local suffit pour jouer sur le même réseau. Pour partager les positions entre
plusieurs instances, utilise la configuration Neon ou Upstash de la villa. Les échanges passent
par `/api/voyage`, séparément du classement. Comme ailleurs dans la villa, le choix du profil repose
sur la confiance entre les participants.

### Piloter le galion de Bilgewater

Dans **Relief 3D**, invoque ton personnage. Ouvre la mini-carte avec **M**, choisis
**Monter sur le galion**, puis **Prendre la barre**. Tu peux aussi approcher la coque
en planant et appuyer sur **E**, ou embarquer directement depuis la fiche du galion
sur l’atlas. La proue est orientée vers la passe qui mène au large.

| Action | Clavier | Écran tactile |
| --- | --- | --- |
| Avancer ou reculer | Z ou W / S | Joystick vers le haut ou le bas |
| Virer | Q ou A / D | Joystick à gauche ou à droite |
| Mettre toutes les voiles | Maintenir Maj en avançant | Joystick à fond |
| Freiner | Maintenir Espace | Maintenir l’ancre |
| Alterner vue extérieure et vue de proue | V | Bouton de vue |
| Prendre ou lâcher la barre | E | Bouton de la barre |
| Quitter le pont en planeur | F | Débarquer |

Le navire garde son élan. Si le passage est bloqué, recule ou pivote sur place.
Pour embarquer en cours de route, ouvre **Joueurs** puis **Rejoindre** à côté du nom
du capitaine. Tu peux marcher sur le pont pendant qu’il navigue. Quand il lâche la barre,
le galion s’immobilise et un autre joueur peut prendre le relais.

### Se déplacer et rencontrer les habitants

Pour descendre dans les **bas-fonds de Zaun**, suis l’aqueduc de Piltover jusqu’à l’enseigne verte
de l’ascenseur. Appuie sur **E** ou **Descendre**. Tu peux aussi choisir **Descendre à Zaun** dans
le voyage rapide. Traverse le canal pour trouver Urgot devant la fonderie.
Tu peux aussi appuyer sur **M**, choisir **Urgot** puis
appuyer sur **E** pour le voir en entier pendant le dialogue. **Remonter** te ramène
devant l’ascenseur à Piltover.

Miss Fortune se trouve sur les quais de Bilgewater. Yone garde les portes du Vent au nord d’Ionia
et Udyr suit les traces qui mènent aux remparts du sud de Demacia. Veigar t’attend au col des
Cendres, à Noxus, et Leona sur le sentier de Targon. Approche-toi et appuie sur **E** ou sur
**Parler à…** pour lancer le dialogue. **Échap** ferme la conversation.

Le bouton **Ray tracing** (**RT** sur petit écran) active les ombres de contact, un rebond de lumière
colorée et les reflets sur l’eau. Les rayons utilisent la profondeur des objets visibles à l’écran
dans WebGL. Un objet hors champ peut donc disparaître des reflets. L’option est désactivée par défaut.

- **Clavier et souris** — Déplace-toi avec ZQSD, WASD ou les flèches. Maintiens Maj pour accélérer.
  Appuie sur Espace pour sauter, maintiens pour voler et relâche pour planer. C accélère la descente.
  Fais glisser pour tourner la caméra, tourne la molette pour zoomer et appuie sur R pour recentrer.
- **Écran tactile** — Pousse le joystick à fond pour courir, maintiens les ailes pour voler et utilise
  la double flèche pour descendre. Glisse sur le paysage pour regarder autour de toi et pince pour zoomer.
- **Plongée** — Au ras de l’eau, quand « Plonger » apparaît, appuie sur **C** ou sur la double flèche.
  Maintiens pour descendre, relâche pour nager à profondeur constante et maintiens **Espace** ou
  **Remonter** pour sortir de l’eau. Sous un quai ou une voûte, nage d’abord à découvert.
- **Sons d’ambiance** — Le haut-parleur en haut à droite permet de couper ou de réactiver le son.
  Ouvre **Commandes** avec **?** pour régler le volume. Le navigateur mémorise ce réglage.
  Le ressac, les cascades et le vent s’atténuent à mesure que tu plonges.
- **Bâtiments** — Approche-toi d’une porte au losange turquoise puis appuie sur **E** ou **Entrer**.
  Tu peux marcher et sauter dans la salle. **Sortir** te ramène devant la même porte.
  La touche **E** permet aussi de sortir si aucun trésor ni habitant n’est à portée.
- **M** ouvre le voyage rapide, **B** le carnet et **?** les commandes. **Quitter** ou **Échap** ramène à la vue
  précédente avec son cadrage et ses repères.

Dans **Réglages → Apparence**, choisis Piltover, Zaun ou Circuit. Le lien `/?style=zaun` permet
d’essayer Zaun sans changer la préférence enregistrée. Sur l’atlas, active **Étapes** pour voir
les médaillons des champions. Sur le relief, sélectionne **Étapes** dans le menu des repères
ou ouvre `/?vue=relief&style=zaun&reperes=etapes`. Les portraits grandissent avec le zoom sur
les deux cartes. Choisis une rencontre puis **Voir en relief** pour l’afficher en gros plan.

Dans **Historique**, ouvre une partie et sélectionne **Rejouer le bilan**. Pour lancer un
exemple fictif, ouvre `/?vue=bilan&style=zaun&issue=victoire` ou `/?vue=bilan&style=zaun&issue=defaite`.
Choisis un résultat en haut de l’écran pour rejouer son animation. Le bilan ne recalcule aucune récompense.

Les liens locaux `/?vue=relief` et `/?vue=cartes` ouvrent ces vues directement. Dans **Collection**,
cinq cartes de démonstration sont consultables avant le tirage. Après le tirage, ouvre **Voir des
exemples de cartes**. Ces exemples ne modifient ni les gains ni les collections des joueurs.

Dans **Comparer les cadres** (`/?vue=cartes&cadres=1`), choisis un champion, sa maîtrise de 1 à 7
et un groupe de trois rangs. Le lien `/?vue=cartes&cadres=1&rang=challenger&style=zaun` montre les trois
derniers rangs. Ouvre une carte fictive pour simuler des parties ou regarder les objets et les runes.

## Champions de départ

Dans **Réglages → Tirage de départ**, choisis **Top**, **Jungle**, **Mid**, **ADC**, **Support**
ou **Tirage libre** pour chaque joueur. Le choix est enregistré immédiatement pour toute la villa.
Avant de lancer la collection, **Modifier les rôles** permet de rejoindre directement ces réglages.

**Par défaut** reprend le rôle associé au pseudo ou à un compte lié. Manounet joue Top,
DjSourcière Support, Shadowsworde Jungle et Calvasse ADC. Les autres joueurs ont un tirage libre.
Un pool fixe reste prioritaire tant qu’il est actif. Le rôle choisi est conservé si tu retires le pool.
Modifier le pool après le départ crée les cartes manquantes et garde les cartes, rangs et gains existants.
Pour une ancienne sauvegarde incomplète, **Créer mes cartes** complète le pool.

Le rôle s’applique au prochain tirage de départ du joueur, même s’il rejoint la collection en retard.
Le modifier ne remplace jamais un champion déjà tiré. Le groupe conserve ses rôles d’un week-end
à l’autre, y compris quand tu reprends les joueurs d’une archive. Les [sélections par poste](lib/starters.ts)
ne limitent ni les captures ni les coffres.

## Rangs des cartes

Chaque champion a son propre rang. Une partie comptée avec sa carte vaut une marque, une victoire en
ajoute une et un objectif réussi en ajoute une troisième. Pour l’objectif, respecte un stuff de la
carte, du prêt ou de la rencontre, ou cumule au moins dix kills et assists. Remplir les deux conditions donne le bonus une seule fois.
Les marques ne se perdent jamais. La fatigue touche uniquement l’XP de participation.

| Rang | Marques cumulées | Récompense |
|---|---:|---|
| Bronze | 0 | Premier stuff |
| Argent | 2 | Tirage de stuff |
| Or | 4 | Nouveau cadre |
| Platine | 6 | Tirage de stuff |
| Émeraude | 8 | Nouveau cadre |
| Diamant | 10 | Tirage de stuff |
| Maître | 12 | Nouveau cadre |
| Grand Maître | 15 | Tirage de stuff |
| Challenger | 18 et 3 victoires avec le champion | Plan de stuff pour la carte de ton choix |

Chaque promotion change le cadre. Un tirage débloque un stuff si un équipement inédit reste disponible
pour ce champion. Si tu franchis deux rangs dans la même partie, tu gardes les deux récompenses.
L’XP de maîtrise et l’Elo de la villa restent indépendants des marques.

Une capture est tentée à chaque kill (6 %) ou assist (5 %). La 20e participation depuis la dernière capture
est garantie, dans la limite de trois captures par partie. Un pool fixe divise les probabilités par deux et
limite les captures à une carte à offrir par partie. La garantie reste la même. La carte d'un coffre gagné
est un bonus distinct. Une capture en double donne en priorité un champion manquant. Si aucun
remplaçant n’est disponible, ou si tu reçois en cadeau une carte déjà possédée, tu gagnes un plan de stuff.

### De l’overlay à la collection

Lance `VillaLoL-Overlay.exe` sous Windows. Dans les réglages, saisis l’adresse du serveur
mis à jour, sélectionne ton joueur et clique sur **Enregistrer**. Le bouton **Tester sans League**
permet de vérifier l’affichage. Les gains sont validés uniquement à la synchro.

Pour créer une version portable séparée depuis la racine du dépôt avec les dépendances
de `overlay` installées, exécute la commande suivante.

```sh
npm --prefix overlay run dist -- --config.directories.output=dist/bilgewater
```

L’exécutable se trouve dans `overlay/dist/bilgewater/`. La version de `overlay/dist/` reste intacte.

L’overlay enregistre les tirages sur le serveur. Dès cinq minutes de jeu, **Collection → En attente
de synchro** affiche les captures de ta partie. Après la fin, lance **Synchro**. Il faut que Riot
ait publié la partie et que le compte utilisé soit inscrit, comme compte principal ou secondaire.
Si le détail des kills manque et que l’overlay ne couvre pas toutes les participations, relance
la synchro un peu plus tard. Après 45 minutes, les tirages disponibles sont pris en compte.
Le serveur conserve les 30 dernières parties suivies par joueur. Il rapproche les événements par
champion et temps de jeu pour conserver les captures annoncées, même si Riot en corrige l’ordre.

Avec un pool fixe, LePalouf joue avec ses champions habituels. Ses chances de base sont de 3 % par
kill et 2,5 % par assist. Une fois la partie validée, il retrouve son cadeau dans **Collection →
Cartes à offrir**. Choisis la carte et un coéquipier sans pool fixe. L’app indique ce qu’il recevra
avant l’envoi et confirme le résultat après l’enregistrement. La carte offerte continue de compter une fois
dans le total du donneur pour le classement et le trophée Grand collectionneur, sans modifier son Elo.

[Lire l’analyse, les simulations et les limites](docs/equilibrage.md).

## Les défis

| Défi | Principe | Points (1 point = +5 Elo) |
| --- | --- | --- |
| Roulette | Joue ton champion du coffre. Si tu as un pool fixe, le poste tiré est facultatif et rapporte une relance | +2 si joué, +3 supplémentaires si victoire |
| Casse de Bilgewater | Partage des éliminations avec chaque allié de la villa | +1 ou +2 pour chacun |
| Thème | Respectez la composition annoncée. Les joueurs à pool fixe jouent leur pool | +3 chacun |
| Draft inversée | Joue le champion choisi pour toi. Avec un pool fixe, joue ton pool avec l’allié qui suit ton choix | +3 chacun si la condition est remplie |
| MVP / Boulet | Dès deux joueurs éligibles, selon KDA, participation, dégâts et vision par rôle, victoire | Le MVP choisit pour le Boulet, qui reçoit un gage. Pas de titre si tous sont ex æquo |

Quadra +5, penta +10. Les parties de moins de 5 minutes et celles commencées avant le week-end sont ignorées.

### Quel défi jouer ?

La carte, la roue, le choix manuel et le jeton partagent **un seul défi collectif**. Après
l’ouverture de la collection, les étapes de carte attendent leur tour par ordre d’Elo et passent avant
un nouveau tirage. Un refus ne dépense aucune relance ni aucun jeton. Jouer seul conserve le défi de groupe.
Pour libérer les choix des absents, utilisez **Terminer la draft** ou **Terminer les coffres du groupe**.

Le thème, la draft et le coffre collectif mettent en attente les coffres personnels et les ordres
du MVP ou d’un jeton. Un coffre personnel ou une consigne déjà annoncée empêche un nouvel ordre.
Un coffre, un ordre ou un choix de draft laisse un champion disponible pour chaque pool fixe.
Si un seul champion de ton pool reste libre, la relance du coffre change au moins le poste bonus.
Le casse reste compatible avec ces consignes. Un stuff imposé reporte une rencontre de carte.
La chasse régionale, les secrets et les trésors restent indépendants.

Les thèmes privilégient les cartes possédées et suggèrent une composition sans doublon. Une lettre ou
une région commune est annoncée avant la partie. Si le champion demandé est nouveau, un prêt
permet de le jouer et de gagner le bonus de stuff sans acquérir de carte permanente. Un stuff
indisponible est redemandé à la synchro et compte uniquement s’il était annoncé au début de la partie.
Gagner avec le champion du coffre conserve la récompense de capture pour les collectionneurs.

### Casse de Bilgewater

Le premier passage à la **Taverne des contrebandiers, à 900 Elo**, lance le casse pour la villa.
On peut aussi le lancer depuis Défis, la roue ou un jeton de mode. Chaque élimination d’un champion
ennemi avance tous les duos qui y ont participé, y compris deux joueurs en assist.
Le duo le moins avancé détermine le butin de chacun. Les paliers ne se cumulent pas.

| Alliés de la villa en jeu | Duos | +5 Elo par joueur | +10 Elo par joueur |
| ---: | ---: | ---: | ---: |
| 2 | 1 | 5 par duo | 6 par duo |
| 3 | 3 | 4 par duo | 5 par duo |
| 4 | 6 | 3 par duo | 4 par duo |
| 5 | 10 | 3 par duo | 4 par duo |

L’overlay et **Défis** montrent la progression provisoire quand un joueur utilise l’overlay.
**Synchro** confirme le résultat dans **Historique**. Une partie solo, des joueurs de la villa
dans les deux équipes ou une partie non comptée pour l’un d’eux laissent le casse en attente.
Si le journal est incomplet, la synchro attend jusqu’à 45 minutes après la fin du match, puis
publie la partie et reporte le casse. Un groupe éligible sous les seuils avec un journal complet
termine le casse sans gain.

Les contrats secrets déjà tirés peuvent se terminer une dernière fois. Leurs anciens résultats restent
dans l’historique. Aucun nouveau tirage ou échange de contrat n’est proposé.

## Trophées

Pas de vote : chaque trophée revient au meilleur chiffre du week-end (kills, assists, MVP, série de victoires,
pentakills, cartes, champions différents, secrets, morts, boulets), à égalité au meilleur Elo. Code : `lib/trophies.ts`.

## Déployer sur Vercel (gratuit, ~10 min)

1. Sur [vercel.com](https://vercel.com), « Add New → Project » et importe ce dépôt GitHub. Garde les réglages par défaut.
2. Dans le projet Vercel : **Storage → Create Database → Neon** (Serverless Postgres, plan **Free**), puis connecte-la
   au projet. La variable `DATABASE_URL` est ajoutée toute seule et la table est créée au premier lancement.
   (Upstash Redis reste supporté via `KV_REST_API_URL` / `KV_REST_API_TOKEN` si tu préfères.)
3. (Conseillé) **Settings → Environment Variables** : ajoute `ADMIN_PASSWORD` pour protéger les réglages
   (clé Riot, ajout/retrait de joueurs, clôture, redémarrage et suppression d’archives).
4. Redéploie, ouvre l'URL sur ton téléphone et « Ajouter à l'écran d'accueil ».

## Utilisation

1. Va sur [developer.riotgames.com](https://developer.riotgames.com), connecte-toi et copie la **Development API Key**.
2. Dans l'app, onglet **Réglages** : colle la clé, ajoute les 5 Riot IDs (`Pseudo#TAG`), choisis la région et la date
   de début du week-end.
3. Chacun choisit « qui il est » en haut de l'écran sur son téléphone.
4. Dans **Collection**, vérifie les rôles et lance le tirage des champions de départ avant la première partie.
5. Les games sont récupérées quand quelqu'un appuie sur « Synchro » (pense à le faire après chaque game).

⚠️ **La clé de dev Riot expire toutes les 24 h** : il faut la régénérer chaque jour (30 secondes) et la recoller
dans les réglages. Une clé peut aussi être mise en variable d'environnement `RIOT_API_KEY`.

## Développement

```bash
npm install
npm run dev     # http://localhost:3000 (données stockées dans .data/ en local)
npm test        # tests du moteur de défis
```

Les règles de priorité sont dans [game-plan.ts](lib/game-plan.ts), le calcul du casse dans
[heist.ts](lib/heist.ts) et l’attribution des gains dans [challenges.ts](lib/challenges.ts)
et [collection.ts](lib/collection.ts).
