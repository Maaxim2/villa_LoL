# Villa LoL · LePalouf, les défis et les étapes de la carte

## Règles appliquées

Le barème de base de LePalouf est conservé. Dans le scénario de référence, l’écart moyen face
à un joueur qui alterne deux cartes passe de **+81,5 à +11,5 Elo sur 16 parties**, soit environ
**+0,72 Elo par partie**. Les essais utilisent des parties fictives et un pool Veigar et Urgot.
Ils mesurent l’effet des règles à performances égales. Les résultats du groupe réel dépendront de
la réussite des objectifs, des captures et de la fréquence des combats à plusieurs.

| Situation après correction | Collection, Elo par partie | Pool fixe, Elo par partie | Écart du pool fixe |
|---|---:|---:|---:|
| Deux ou trois cartes en alternance | 58,28 | 59,00 | +0,72 |
| Draft réussie avec prêt | 73,28 | 74,00 | +0,72 |
| Thème réussi avec prêt | 73,28 | 74,00 | +0,72 |
| Coffre joué et une victoire sur deux | 75,78 | 76,50 | +0,72 |
| Rencontre réussie par les deux joueurs | 70,28 | 67,00 | −3,28 |

Le moteur attribue respectivement 52 et 56 Elo avant captures dans le cas libre, 67 et 71 en
draft et en thème, 69,5 et 73,5 au coffre. Sur une rencontre réussie, les deux profils obtiennent
64 Elo avant captures. Le gain de 20 remplace les autres bonus d’équipement. L’écart qui reste
vient des captures, plafonnées à un cadeau pour le pool fixe. Les cadeaux envoyés restent comptés
dans le trophée Grand collectionneur, sans apporter d’Elo en plus.

La draft paie le joueur à pool fixe si son allié joue son choix avec lui et qu’il joue lui-même
son pool. Le poste du coffre rapporte une relance facultative. Le prêt fournit un stuff temporaire
annoncé avant la partie si les statistiques sont disponibles. La fatigue ne touche que les répétitions
consécutives. Ajouter un pool après le premier tirage complète les cartes sans remplacer les acquis.

Les sections suivantes conservent le diagnostic **avant correction** pour expliquer les écarts.
Les [règles jouables](../README.md#les-défis) et les [tests du moteur](../tests/weekend-balance.test.ts)
décrivent le fonctionnement actuel.

## Avant correction · ce que valait le pool fixe

Le scénario de référence donne à chacun 8 kills et 8 assists par partie, 8 victoires et 8 stuffs réussis
en 16 parties. LePalouf remplit deux objectifs de poste quand son stuff échoue. Les joueurs ont le même
score MVP. Les cibles sont neutres, sans série de kills, multikill, défi ni exploration.

| Choix du champion | Avant captures, par partie | Captures en Elo | Total par partie | Avance de LePalouf sur 16 parties |
|---|---:|---:|---:|---:|
| Trois cartes en rotation, A-B-C | 52,00 | 6,28 | 58,28 | +11,5 |
| Deux cartes en alternance, A-B | 47,63 | 6,28 | 53,91 | +81,5 |
| Même carte malgré d’autres choix | 42,94 | 6,28 | 49,22 | +156,5 |
| LePalouf, Veigar et Urgot | 56,00 | 3,00 | 59,00 | — |

Sans fatigue, la participation (+20), les victoires (+8 en moyenne) et les kills et assists (+16)
valent ensemble 44 Elo. Le stuff ajoute 8 Elo pour un collectionneur et 12 pour LePalouf, grâce aux
objectifs de poste qui prennent le relais en cas d’échec. LePalouf reçoit aussi +5 Elo par capture
à offrir, mais gagne en moyenne 3,28 Elo de moins sur les captures avec des chances divisées par deux
et un plafond d’un cadeau par partie. Son avantage net tombe
à **+0,72 Elo par partie** quand l’autre joueur évite la fatigue.

- **Le nombre d’objectifs peut inverser le résultat.** Avec un seul objectif réussi sur quatre
  quand le stuff échoue, l’écart passe à −1,28. Avec trois, il monte à +2,72. Si les deux joueurs
  réussissent tous leurs stuffs, il ne reste que le désavantage des captures, soit −3,28.
- **Le plafond se sent dans les grosses parties.** À 8, 16, 24 et 32 participations, réparties
  à parts égales entre kills et assists, l’écart dû aux seules captures vaut respectivement
  −1,18, −3,28, −4,14 et −6,44 Elo par partie. La garantie à la 20e participation est commune.
- **Avec une seule carte, personne ne subit de fatigue.** Dans 2 000 séries où un joueur démarre
  avec une carte et choisit toujours la moins fatiguée parmi ses captures inédites, le coût moyen
  est de 0,18 Elo sur tout le week-end. Ce modèle suppose chaque capture jouable immédiatement.
  Si seuls deux champions conviennent au poste, alterner A-B fait perdre 5 Elo à partir de la troisième
  partie, soit 70 Elo en 16 parties. Je réserverais la fatigue aux répétitions consécutives.
- **Un cadeau envoyé réduit le compteur de cartes du donneur.** Le [trophée Grand collectionneur](../lib/trophies.ts)
  compte le stock restant. Pour valoriser l’entraide, compter aussi les cadeaux déjà envoyés une seule
  fois, ou afficher un palmarès de donateur. Les dons ne retirent aucun Elo.

## Avant correction · effets des modes

Chaque ligne isole une situation, à performances égales et sans fatigue. Le score inclut la moyenne
des captures du scénario précédent. Un prêt désigne ici un champion que le collectionneur ne possède
pas au départ. LePalouf garde ses cartes équipées.

| Situation | Collection | LePalouf | Écart de LePalouf |
|---|---:|---:|---:|
| Libre sur carte équipée | 58,28 | 59,00 | +0,72 |
| Draft respectée avec prêt | 65,28 | 59,00 | −6,28 |
| Thème réussi avec prêt | 65,28 | 74,00 | +8,72 |
| Coffre inédit, poste du pool respecté une fois sur cinq | 67,78 | 62,50 | −5,28 |
| Rencontre réussie, stuff de carte incompatible | 70,28 | 75,00 | +4,72 |

En **draft**, LePalouf désigne un champion pour un ami. Seul le joueur qui reçoit le choix peut
toucher les 15 Elo. En **thème**, les deux joueurs reçoivent 15 Elo si le groupe réussit, mais seul
LePalouf peut valider son stuff dans ce scénario. Un emprunt prive aussi le collectionneur de marques
sur sa propre carte. À quatre parties avec prêt et douze parties libres, l’écart cumulé est de
**−16,5 Elo avec quatre drafts** ou **+43,5 avec quatre thèmes**.

Au **coffre**, le champion tiré est toujours joué dans cet essai. À 50 % de victoires, le bonus vaut
17,5 Elo en moyenne pour le collectionneur. Si LePalouf garde un poste déterminé à l’avance, un seul
des cinq postes tirés convient et son bonus tombe à 3,5. S’il peut échanger les postes à chaque fois,
il gagne aussi 17,5. Si Riot renvoie un poste vide, la condition de poste échoue systématiquement.

### Trois réglages retenus ensemble

1. Joindre un stuff temporaire à un champion prêté, annoncé avant la partie, sans créer de carte permanente.
   Avec 50 % de réussite, cela restitue les 8 Elo moyens perdus sur un prêt.
2. En draft, accorder les 15 Elo à LePalouf s’il joue son pool et que son coéquipier joue son choix
   dans la même partie comptée. Ne jamais ajouter ce bonus à celui d’un joueur déjà ciblé par la draft.
3. Au coffre, payer le champion joué et la victoire comme pour les autres. Réserver le poste aléatoire
   à un bonus facultatif sans Elo. Si les postes sont inconnus, ignorer cette option.

Appliqués ensemble, ces trois réglages donnent un écart théorique de +0,72 dans les trois modes
pour ce profil. Appliquer seulement le troisième donnerait à LePalouf +8,72 face au champion emprunté.
Les taux de victoire et de réussite du stuff sur un champion inhabituel restent à mesurer.

## Conflits reproduits avant correction

Le [serveur](../app/api/action/route.ts) verrouille les écritures simultanées. La [carte](../lib/collection-server.ts)
mémorise le premier passage collectif, garde les modes bloqués en attente et limite les rencontres
à une par joueur. Le [moteur](../lib/challenges.ts) conserve le thème sur une partie solo et
les impositions sur une partie hors collection. Ces protections fonctionnent.

Les conflits apparaissent aussi avec des actions **successives**. La [synchro](../lib/sync.ts) traite
tous les matchs récupérés avant de résoudre les étapes. En franchissant 900 et 1 000 Elo dans le même lot,
on peut donc obtenir à la fois un contrat de la Taverne et le stuff des Quais pour la prochaine partie.
Voici les principaux cas reproduits avec des états de test, sans service externe.

| Action | Effet observé | Conséquence |
|---|---|---|
| Franchir 900 par l’exploration avant le tirage initial | La Taverne lance les contrats. Une partie peut en valider un dans le journal sans verser d’Elo. | Attendre l’ouverture de la collection pour lancer la première activité de carte. |
| Atteindre le Temple à 1 150, puis choisir un autre thème manuellement | L’annonce peut rester « Yordles » alors que le moteur valide « Même lettre ». | Le groupe suit la mauvaise consigne. |
| Recevoir Teemo au Temple, Ahri au coffre, Garen à la draft, Jinx du MVP et Zed par jeton | En jouant Garen avec LePalouf, la draft rapporte +15. Le coffre, le thème et les deux ordres disparaissent aussi. | Quatre consignes impossibles à honorer en même temps sont perdues. |
| Faire coïncider coffre gagné, contrat, thème et draft | Les bonus se cumulent jusqu’à 25 + 20 + 15 + 15 = **75 Elo**. Un stuff compatible peut encore rapporter 16 et une rencontre 20. | Choisir le même champion dans plusieurs modes rapporte plus qu’une partie libre moyenne. |
| Jouer seul avec LePalouf après l’Arène à 1 850 | L’annonce de draft disparaît alors que les choix sont toujours là. | Un autre mode peut se superposer. |
| Annuler le thème de la roue ou appuyer sur « Terminé » pour le mode | Annuler le thème peut laisser la roue occupée. « Terminé » laisse la consigne active. | Le libellé et la règle divergent dans les deux sens. |
| Donner un stuff par jeton, puis franchir les Quais à 1 000 | Deux runes fondamentales différentes peuvent être exigées. Si le service des stuffs échoue entièrement, la rencontre est marquée vue sans nouvel essai. | Une récompense peut devenir inaccessible. |
| Tirer « Même lettre » ou « Même région » avec uniquement Lux et Darius côté collection | Aucun prêt de groupe. Pour les thèmes individuels, les prêts sont tirés indépendamment. | Le thème peut être impossible. Avec quatre prêts parmi les 15 Yordles, le risque de doublon est de 35,3 %. |
| Ouvrir un coffre après le début du match alors qu’une draft était prête | L’[overlay](../lib/live.ts) affiche le coffre et omet la draft. La synchro valide la draft et garde le coffre. | L’objectif suivi en direct peut être celui du match suivant. |

### Ordre de passage appliqué

1. **Une activité collective active.** Carte, roue, choix manuel et jeton passent par la même
   vérification. La première activité annoncée garde sa place. L’étape de carte attend son tour
   avant un nouveau tirage. Un refus ne dépense ni jeton ni relance.
2. **Une seule consigne de champion par joueur.** Thème, draft et coffre occupent cette place.
   Une consigne individuelle déjà tirée attend si elle entre en concurrence avec le groupe.
   Un nouvel ordre du MVP ou d’un jeton ne peut ni remplacer un choix ni ajouter un second bonus
   sur le même champion. Les prêts tiennent compte des cartes des autres et réservent des champions
   distincts. Pour les lettres et régions, choisir d’abord un groupe réalisable.
3. **Une seule consigne de stuff.** Reporter la rencontre si un stuff est imposé ou si ses données
   manquent. La rendre facultative et payer le meilleur résultat entre rencontre (+20), stuff de carte
   (+16) et objectifs de poste (jusqu’à +16). L’exploration et la chasse régionale restent indépendantes.
4. **Une seule résolution.** La roue, l’atlas, les défis et l’overlay affichent les mêmes décisions
   actives et les étapes en attente. Seules les consignes jouables au début du match sont évaluées.
   Un solo ne clôt pas une activité de groupe. Une annulation retire aussi l’annonce correspondante.
   Prévoir une option explicite pour terminer une draft incomplète si un ami s’absente.

Avec ces règles, le joueur de l’exemple du Temple voit Teemo comme objectif actif.
Son coffre Ahri reste disponible pour la suite, les nouveaux ordres sont refusés avant toute dépense
et personne ne peut lancer une draft en parallèle.

## Le casse de Bilgewater remplace les contrats secrets

Le jeu proposait 14 contrats généraux. Le pool fixe en avait 6 pour Veigar et 6 pour Urgot.
Chaque contrat du pool exige le champion exact. Sur les **24 couples** possibles entre champion du coffre
et contrat initial, **12 demandent deux champions différents**. Ce taux est conditionnel aux deux tirages
simultanés, avant relance. Le contrat accorde +20 Elo et une relance, donc davantage que les +16 d’une victoire.
Les missions de farm, de vision ou de dégâts n’offrent pas les mêmes chances à tous les postes.

**À la Taverne, à 900 Elo, chaque duo de la villa doit participer ensemble à plusieurs éliminations.**
Le butin est commun. Si LePalouf et DjSourcière aident Calvasse à éliminer un ennemi,
les trois duos avancent d’un cran. Chacun peut regarder quel duo a encore besoin d’aide avant
le prochain combat. Aucun champion, poste, stuff ou résultat de partie n’est imposé.

| Alliés éligibles dans la partie | Duos | Petit butin, +5 Elo chacun | Casse réussi, +10 Elo chacun |
|---:|---:|---:|---:|
| 2 | 1 | 5 éliminations par duo | 6 |
| 3 | 3 | 4 | 5 |
| 4 | 6 | 3 | 4 |
| 5 | 10 | 3 | 4 |

Les paliers ne se cumulent pas. Le duo le moins avancé détermine le butin. Tous les participants
doivent être éligibles et du même côté. En solo, avec des joueurs de la villa dans les deux camps
ou sans journal fiable des éliminations, le casse attend la prochaine partie exploitable.
Le casse est disponible à la Taverne, dans les défis, à la roue et avec un jeton de mode.
Les contrats en cours peuvent se terminer une dernière fois. Leurs anciens résultats sont conservés.
Les secrets d’exploration restent indépendants.

### Simulation avec le calcul des duos utilisé en jeu

Chaque scénario rejoue 5 000 parties. Pour chaque élimination, on tire uniformément les participants
parmi cinq alliés au nombre indiqué. Les mêmes combats servent aux groupes de deux à cinq.

| Combats simulés | Gain moyen à 2 | À 3 | À 4 | À 5 | Casse complet à 5 |
|---|---:|---:|---:|---:|---:|
| 20 éliminations, groupes de 1 à 5 joueurs | 4,55 | 3,87 | 4,99 | 3,17 | 6,8 % |
| 30 éliminations, 10 à deux et 20 à trois | 8,02 | 7,55 | 8,10 | 7,00 | 55,7 % |
| 30 éliminations, dont 3 à cinq | 9,85 | 9,93 | 9,99 | 9,98 | 99,5 % |

Les deux dernières lignes donnent 16 participations par joueur en moyenne. La façon de se regrouper
change donc le résultat même à volume égal. À cinq, sur le scénario court, 49,7 % des groupes
touchent le petit butin en plus des 6,8 % qui touchent le gros. Le casse devient presque automatique
si toute l’équipe se regroupe souvent. Les seuils restent
à ajuster avec de vraies parties, où les binômes de lane participent rarement de façon uniforme.

## Vérifier sur votre week-end

À 58 Elo par partie, sans extras, le Temple arrive vers la 7e partie, les Remparts vers la 12e,
l’Arène vers la 19e et le Sanctuaire vers la 34e. Les modes dépendent du premier arrivé.
Les 10 secrets et 8 trésors valent jusqu’à 108 Elo par personne. Ils peuvent donc ouvrir la Taverne
avant même le premier match. Cinq parties de plus valent environ 290 Elo, bien plus que l’écart
entre les deux profils de référence.

Comparer les gains **par partie comptée**, sur les mêmes parties du groupe. Séparer les gains de carte,
les objectifs de poste, la fatigue, les captures et les défis dans les bilans. Relever les prêts sans stuff,
les postes absents, les défis abandonnés et les conflits de consignes. Comparer les gains avec et sans
défis avant de retoucher les taux de capture. Les résultats passés doivent rester inchangés.

Les tests se relancent depuis la racine du dépôt.

```sh
npm test -- tests/weekend-balance.test.ts tests/braquage.test.ts --reporter verbose --silent=false
```

Le [test du barème](../tests/weekend-balance.test.ts) exécute le moteur pour les gains hors captures.
Il calcule à part la distribution exacte des captures sur 16 parties, garantie initiale à zéro,
kills puis assists, puis la vérifie avec les tirages du moteur. Les défis isolés utilisent des matchs
indépendants pour qu’une victoire au coffre ne transforme pas le prochain prêt en carte possédée.
La [simulation coopérative](../tests/braquage.test.ts) utilise des combats fictifs.
Les [tests du casse](../tests/heist.test.ts) vérifient les gains, les cas de report et le direct.
Les [tests des activités](../tests/activity-flow.test.ts) rejouent les conflits et les annulations via l’API.
La [comparaison historique](equilibrage.md) porte sur 10 000 parties consécutives par profil.
