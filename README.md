# Villa LoL

Petite web app (pensée pour téléphone) pour pimenter un week-end League of Legends entre 5 potes :
collection de champions, carte de la villa, défis, gages, classement en Elo et trophées, le tout calculé
automatiquement à partir de l'historique Riot.

## L'Elo de la villa

Tout le monde part à 800 Elo (Fer). Tout ce qui fait progresser fait monter l'Elo, qui ne redescend jamais :
game jouée +20, victoire +10, kill +2, assist +1, capture +8, stuff de la carte respecté +24, MVP +12,
chaque point de défi +5, secret trouvé +6. Rangs tous les 200 Elo (Fer, Bronze, Argent, Or, Platine,
Émeraude, Diamant, Maître, Grand Maître, Challenger). Le classement suit l'Elo, et les pions avancent sur la
carte jusqu'au sommet à 2800 Elo. Code : `lib/elo.ts`.

## Les défis

| Défi | Principe | Points (1 point = +5 Elo) |
| --- | --- | --- |
| Roulette | Champion tiré au hasard pour ta prochaine game | +2 si joué, +3 en plus si victoire |
| Contrat secret | Objectif caché (visible que sur ton téléphone), révélé après la game | +4 si réussi |
| Thème | Yordles, mages, même lettre, 5 ADC… vérifié sur la compo | +3 chacun si respecté |
| Draft inversée | Chacun choisit le champion d'un autre | +3 si joué |
| MVP / Boulet | Calculés à chaque game à 2+ (KDA, dégâts, vision, victoire) | le MVP choisit le champion du Boulet, qui reçoit un gage |

Quadra +5, penta +10. Les games de moins de 5 min (remakes) et celles jouées avant le début du week-end sont
ignorées. Thèmes, MVP et Boulet ne se déclenchent que sur une game où au moins 2 joueurs de la villa sont présents.

## Trophées

Pas de vote : chaque trophée revient au meilleur chiffre du week-end (kills, assists, MVP, série de victoires,
pentakills, cartes, champions différents, secrets, morts, boulets), à égalité au meilleur Elo. Code : `lib/trophies.ts`.

## Déployer sur Vercel (gratuit, ~10 min)

1. Sur [vercel.com](https://vercel.com), « Add New → Project » et importe ce dépôt GitHub. Garde les réglages par défaut.
2. Dans le projet Vercel : **Storage → Create Database → Neon** (Serverless Postgres, plan **Free**), puis connecte-la
   au projet. La variable `DATABASE_URL` est ajoutée toute seule et la table est créée au premier lancement.
   (Upstash Redis reste supporté via `KV_REST_API_URL` / `KV_REST_API_TOKEN` si tu préfères.)
3. (Conseillé) **Settings → Environment Variables** : ajoute `ADMIN_PASSWORD` pour protéger les réglages
   (clé Riot, ajout/retrait de joueurs).
4. Redéploie, ouvre l'URL sur ton téléphone et « Ajouter à l'écran d'accueil ».

## Utilisation

1. Va sur [developer.riotgames.com](https://developer.riotgames.com), connecte-toi et copie la **Development API Key**.
2. Dans l'app, onglet **Réglages** : colle la clé, ajoute les 5 Riot IDs (`Pseudo#TAG`), choisis la région et la date
   de début du week-end.
3. Chacun choisit « qui il est » en haut de l'écran sur son téléphone.
4. Les games sont récupérées quand quelqu'un appuie sur « Synchro » (pense à le faire après chaque game).

⚠️ **La clé de dev Riot expire toutes les 24 h** : il faut la régénérer chaque jour (30 secondes) et la recoller
dans les réglages. Une clé peut aussi être mise en variable d'environnement `RIOT_API_KEY`.

## Développement

```bash
npm install
npm run dev     # http://localhost:3000 (données stockées dans .data/ en local)
npm test        # tests du moteur de défis
```

Le code des défis est dans `lib/challenges.ts` : ajouter un contrat, un thème ou un gage,
c'est une ligne.
