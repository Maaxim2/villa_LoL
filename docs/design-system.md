# Design system

Référence visuelle : https://claude.ai/artifact/CDBbtt4b76Ui2SpPzaEMWi (tokens, composants, règles).

- **Dark · mat circuit** (défaut) : `app/dark.css` sous `html[data-theme="dark"]`, fond `CircuitBackground` (`app/theme.tsx`, dessin SVG dans `public/circuit-*.svg` rendu en canvas par `app/circuit.ts` : ne jamais réafficher ce SVG animé en direct, ses flous animés font ramer les téléphones), cristal HexCore en sarcelle mate au repos (`dark` prop).
- **Bright · hextech adouci** : `app/globals.css`. Même fond circuit que le dark (allumé en cyan doux, or en série de victoires, rouge en série de défaites), mêmes couleurs de texte que le dark (titres laiton pâle `#e4d4a8` / `#f0e5c3`, texte `#e4e6e3`, gris `#9aa3a8`). Ce qui reste propre au bright : le verre légèrement teinté, les reflets holo au survol, les boutons cyan/or en dégradé, des lueurs discrètes. Pas de crochets dorés dans les coins des cartes ni de scanlines. `ClientBackground` ne sert plus que dans `/labo`.
- Thème choisi dans Réglages › Apparence, stocké par appareil (`localStorage` `vl-theme`), posé avant le premier rendu par `app/theme-script.ts`.
- Les couleurs translucides de `globals.css` passent par `--cyan-rgb`, `--gold-rgb`, `--zaun-rgb`, `--ink-rgb`, `--deep-rgb` (valeur bright en repli) : n'ajoute pas de `rgba()` cyan/or en dur, utilise `rgb(var(--cyan-rgb, 79 240 255) / a)`.
- Pas de lueur, de verre ni de clignotement en dark ; l'humeur ne colore que le fond et le logo.
- Lisibilité des cartes en dark : fond `#131619`, cartes `#232b31` (bord blanc 8,5 %, liseré clair en haut, ombre portée), éléments en creux `#171b1f`, éléments en relief `#2a3239`. Garde au moins cet écart si tu touches aux tons.

## Jetons par thème

| Jeton | Dark (mat circuit) | Bright (hextech adouci) |
| --- | --- | --- |
| `--bg` fond | `#131619` | `#111920` |
| `--glass` carte | `#232b31` plein | `#1c2832` à 78 % + voile cyan |
| `--deep` relief | `#2a3239` | `#1c2832` |
| `--text` | `#e4e6e3` | `#e4e6e3` |
| `--muted` | `#9aa1a5` | `#9aa3a8` |
| `--gold` / `--gold-hi` titres | `#e4d4a8` / `#f0e5c3` | `#e4d4a8` / `#f0e5c3` |
| `--cyan` accent | `#8dbcc1` | `#78d0da` |
| `--zaun` | `#9b86b8` | `#a989d6` |
| `--win` / `--lose` | `#86c3a2` / `#c98a84` | `#7ccfa8` / `#dc8790` |
| Circuit au repos / victoires / défaites / synchro | `#8fa3a6` / `#c8b07a` / `#b0706a` / `#82b1b8` | `#6fbfca` / `#dcc386` / `#d17c86` / `#8edbe4` |
