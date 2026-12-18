# Villa LoL · Équilibrage du week-end

**[Lire le diagnostic sur LePalouf, les conflits entre défis et carte et le casse de Bilgewater](diagnostic-weekend.md).**
Le diagnostic compare les règles précédentes aux résultats du moteur actuel sur 16 parties.
Le casse est disponible à la Taverne, dans les défis, à la roue et avec un jeton de mode.

## Bilan du premier rééquilibrage

Un prêt rend possible une composition improbable et une capture change les choix de la partie suivante. L’Elo reste un
score de progression cumulatif. Il favorise aussi le temps de jeu. Il ne mesure pas à lui seul le niveau.

## Ce qui faussait les résultats

| Constat dans le moteur | Conséquence en partie | Règle appliquée |
| --- | --- | --- |
| Un kill valait deux assists. Il donnait aussi plus de chances de capture et faisait avancer seul la garantie. | Un support gagnait moins d’Elo et disposait de moins de cartes pour varier ses choix. | +1 par kill ou assist, jusqu’à +18. Capture à 6 % ou 5 %, garantie sur la 20e participation depuis la dernière capture. Les séries de kills conservent leur bonus. |
| Quatre objectifs de rôle et le stuff pouvaient s’additionner. | Un joueur à pool fixe pouvait gagner +48, contre +24 pour une carte classique. | +16 pour le stuff, ou +4 par objectif de rôle si le stuff échoue. Le pool fixe doit être respecté en mode collection, hors choix imposé. |
| La troisième partie avec le même champion divisait tous les gains par deux, même avec une seule carte. | Un mauvais tirage ou une première partie sans capture pénalisait aussi la victoire et les défis. | Participation à +20, +15 ou +10 pour des répétitions consécutives. Aucun malus si le joueur n’a qu’une carte, joue un choix imposé ou a un pool fixe. |
| Le KDA pouvait à lui seul dépasser les autres critères du MVP. | Une partie sans mort rendait les contributions moins visibles difficiles à valoriser. | Le KDA rapporte moins de 4 points de score MVP, la participation jusqu’à 4, les dégâts et la vision jusqu’à 1,5 chacun, la victoire 2. |
| Une partie hors collection participait au choix du MVP, au départage par victoires et aux trophées. | On pouvait obtenir une relance, un ordre, voire le bonus de rencontre avec un choix invalide. | Une partie non comptée reste consultable. Elle n’accorde aucun de ces avantages et ne consomme pas la rencontre. |
| Des contrats individuels favorisaient certains postes et pouvaient contredire le coffre. | Deux champions différents pouvaient être demandés. | Le casse de Bilgewater récompense les éliminations partagées à hauteur de +5 ou +10 Elo chacun. |
| Plusieurs arrivées au même lieu relançaient le mode collectif. Plusieurs rencontres pouvaient demander des stuffs incompatibles. | Un joueur pouvait perdre son tirage avant de le jouer. | Une activité collective à la fois, avec priorité aux étapes en attente. Une rencontre facultative rapporte +20 au lieu du bonus de stuff ou de rôle s’il est inférieur. |

Le score MVP utilise `4 × KDA / (KDA + 3)` et quatre fois la part des éliminations de l’équipe auxquelles
le joueur a participé. Les dégâts et la vision par minute sont divisés par les objectifs de son poste.
Le rôle inconnu utilise les objectifs du milieu. Une égalité générale laisse les deux titres vacants.
Une égalité partielle en tête ou en queue est départagée par tirage parmi les ex æquo concernés.

## Comparaison reproductible

Commande depuis la racine du dépôt

```sh
npm test -- tests/balance.test.ts --reporter verbose --silent=false
```

Le test rejoue 10 000 parties par profil, avec les mêmes tirages aléatoires avant et après. Chaque profil
compte 16 participations, 50 % de victoires et 50 % de stuffs validés. Le pool fixe réussit deux objectifs
par partie. Les cibles sont neutres. La garantie est reportée entre parties. Le test isole le barème et
les captures. Il exclut fatigue, défis, MVP, séries, coffres et rencontres.

| Profil | Elo moyen avant | Elo moyen après |
| --- | ---: | ---: |
| 12 kills, 4 assists | 76,10 | 58,43 |
| 2 kills, 14 assists | 59,68 | 58,15 |
| 8 kills, 8 assists | 69,53 | 58,31 |
| 8 kills, 8 assists, pool fixe | 77,87 | 59,05 |

À participation égale, l’écart entre les deux premiers profils passe de 16,42 à 0,28 Elo par partie.
La comparaison entre les deux profils à 8 kills passe de 8,35 à 0,73. Le test échoue si l’écart
maximal des quatre profils atteint 2 Elo. Ces chiffres décrivent le scénario simulé, sans historique
Riot de la villa.

## Ce que la carte apporte au jeu

- L’atlas montre le trajet et le prochain objectif sans exiger WebGL. Les onglets de la vue 3D séparent
  régions, rangs et étapes pour limiter les superpositions. Le même identifiant de secret ne peut donner
  sa récompense qu’une fois par joueur, quelle que soit la vue.
- L’exploration à la troisième personne ajoute huit trésors à 30 XP (+6 Elo) chacun. La série complète
  vaut 48 Elo, un plan de stuff au quatrième et un choix de mode au huitième, en plus des gains de
  palier habituels. Elle ne modifie pas les seuils des dix secrets de l’atlas. Le trophée Explorateur
  additionne les deux séries. Les essais ratés et les visites répétées ne changent aucun score.
- La chasse permet de cibler les champions du Freljord, de Shurima, d’Ixtal, des Îles Obscures ou du Néant
  avant de lancer la partie. Le bonus remplace celui de la région du pion pour une seule partie comptée.
  Une chasse choisie après le début du match attend un autre match.
- Les cartes et les secrets restent acquis. Les gains historiques ne sont pas recalculés. Les anciens
  compteurs de kills sans capture sont conservés comme participations déjà accumulées. Les statistiques
  dérivées et les trophées écartent aussi les anciennes parties explicitement marquées hors collection.

## Rangs de carte et durée de progression

Les captures remplacent les doublons en priorité. Quand ceux-ci servaient aussi à changer de cadre,
un joueur pouvait rester Bronze tout le week-end. Désormais, seul le champion joué gagne des marques.
Le bonus de stuff ou de dix participations laisse une voie aux supports et aux cartes sans équipement
disponible. Le dernier rang demande trois victoires sur le champion, même quand les 18 marques sont acquises.

Estimation en partant de Bronze, avec 50 % de victoires et une probabilité de réussite de l’objectif
indépendante du résultat. À chaque partie, on pondère les quatre scénarios par leur probabilité et on
additionne celles des états identiques (rang, marques, victoires). Les parties indiquées sont celles
jouées avec **le même champion**. Ces scénarios théoriques restent à confronter aux parties de la villa.

| Objectif réussi | Parties médianes pour Challenger | Probabilité après 10 parties |
|---|---:|---:|
| Jamais | 12 | 5,5 % |
| Une partie sur deux | 9 | 85,0 % |
| Toujours | 7 | 94,5 % |

Une ancienne carte conserve son rang, ses équipements et sa maîtrise. Elle repart du seuil de son rang
(0, 2 ou 4 marques). Ses victoires enregistrées comptent pour Challenger. Les anciens matchs ne sont
pas rejoués et les récompenses déjà obtenues ne sont pas distribuées une deuxième fois.

## À surveiller pendant le week-end

1. **Durée.** À 58 Elo par partie, le sommet demande environ 35 parties hors défis. À ce rythme, après
   15 parties, un joueur atteint environ 1 670 Elo et entre à Noxus. Si la villa joue peu, les dernières
   étapes resteront rares. Le sommet reste un objectif long. Pour un format court, je raccourcirais la
   route en fonction du nombre de parties visé, sans gonfler les gains par kill.
2. **Rôles et modes.** Comparer Elo par partie comptée, participation, fréquence des MVP et délai avant
   la deuxième carte par poste. Examiner séparément les modes sans poste fiable et les parties où les
   statistiques d’objets n’étaient pas disponibles. Le modèle ne simule ni les décisions des joueurs ni
   le comportement des cinq postes en situation réelle.
3. **Contraintes concurrentes.** Une seule partie peut consommer plusieurs consignes incompatibles.
   Le [diagnostic des conflits](diagnostic-weekend.md#quand-les-défis-et-la-carte-se-marchent-dessus)
   précise les cas reproduits et l’ordre de priorité proposé. Les gages devraient rester facultatifs.
4. **Temps de jeu.** Cinq parties de plus valent environ 290 Elo dans cette simulation. Si les temps de
   présence sont très différents, comparer aussi les gains moyens avant d’interpréter le classement
   comme une mesure de performance. La progression personnelle et la collection collective permettent
   de participer même en arrivant tard.
