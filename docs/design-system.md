# Design system

Référence visuelle : https://claude.ai/artifact/CDBbtt4b76Ui2SpPzaEMWi (tokens, composants, règles).

- **Dark · mat circuit** (défaut) : `app/dark.css` sous `html[data-theme="dark"]`, fond `CircuitBackground` (`app/theme.tsx`, dessin SVG dans `public/circuit-*.svg` rendu en canvas par `app/circuit.ts` : ne jamais réafficher ce SVG animé en direct, ses flous animés font ramer les téléphones), cristal HexCore en sarcelle mate au repos (`dark` prop).
- **Bright · hextech** : `app/globals.css` tel quel, fond `ClientBackground`.
- Thème choisi dans Réglages › Apparence, stocké par appareil (`localStorage` `vl-theme`), posé avant le premier rendu par `app/theme-script.ts`.
- Les couleurs translucides de `globals.css` passent par `--cyan-rgb`, `--gold-rgb`, `--zaun-rgb`, `--ink-rgb`, `--deep-rgb` (valeur bright en repli) : n'ajoute pas de `rgba()` cyan/or en dur, utilise `rgb(var(--cyan-rgb, 79 240 255) / a)`.
- Pas de lueur, de verre ni de clignotement en dark ; l'humeur ne colore que le fond et le logo.
