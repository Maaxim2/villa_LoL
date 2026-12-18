import type { EggId } from "@/lib/eggs";

export const illustratedSecrets = {
  baron: { title: "Le nid du Baron", text: "Un trou violet au bord de la rivière. Personne n'y va à quatre, promis.", x: 83, y: 284 },
  dragon: { title: "L'antre du dragon", text: "Encore un drake des nuages. Celui dont personne ne veut.", x: 1084, y: 714 },
  poros: { title: "Une famille de poros", text: "Trois poros dans la neige du Freljord. Ne leur donnez pas tous les biscuits.", x: 1452, y: 167 },
  mushrooms: { title: "Des champignons suspects", text: "Un yordle est passé par là. Regarde bien où tu marches.", x: 505, y: 332 },
  ship: { title: "Un galion de Bilgewater", text: "Il sent l'orange et la poudre à canon. Le capitaine n'est jamais loin.", x: 445, y: 777 },
  ward: { title: "Une balise de contrôle", text: "Quelqu'un a enfin posé une ward. On ne saura jamais qui.", x: 819, y: 913 },
  sword: { title: "Une épée dans la pierre", text: "Une grande épée demacienne plantée là. Son propriétaire tournait sur lui-même.", x: 748, y: 739 },
  disc: { title: "Le disque solaire", text: "Shurima se relève. Le sable, lui, ne bouge pas.", x: 411, y: 106 },
  void: { title: "Une faille du Néant", text: "Des cristaux violets poussent ici. Évitez de les toucher, ils mordent.", x: 644, y: 162 },
  lantern: { title: "Une lanterne verte", text: "Quelqu'un l'a oubliée sur les Îles Obscures. Ne clique pas dessus… trop tard.", x: 450, y: 933 },
} satisfies Record<EggId, { title: string; text: string; x: number; y: number }>;

export const secrets = {
  ...illustratedSecrets,
  baron: { ...illustratedSecrets.baron, x: -263, y: -86 },
  dragon: { ...illustratedSecrets.dragon, x: 1945, y: 1456 },
  poros: { ...illustratedSecrets.poros, x: 2034, y: 113 },
  mushrooms: { ...illustratedSecrets.mushrooms, x: -434, y: 258 },
  sword: { ...illustratedSecrets.sword, x: 1057, y: 1512 },
  void: { ...illustratedSecrets.void, x: 1061, y: -341 },
  lantern: { ...illustratedSecrets.lantern, x: -437, y: 1171 },
};
