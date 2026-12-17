import { WORLD } from "../trail";
import type { Pose } from "./movement";
import type { Surfaces } from "./surfaces";

export type Champion = "MissFortune" | "Yone" | "Urgot" | "Veigar" | "Leona" | "Udyr";
export type Resident = {
  id: Champion;
  name: string;
  place: string;
  tint: string;
  // Positions follow the same atlas axes as the traveller. Sample below
  // overhanging roofs, and approach along the open side of the street.
  x: number; z: number; head: number; angle: number;
  radius: number; height: number; underground?: boolean;
  greeting: string; question: string; answer: string;
};

export const residents: Resident[] = [
  {
    id:"MissFortune", name:"Miss Fortune", place:"Quais de Bilgewater", tint:"#ff956c",
    x:277.1, z:839, head:17, angle:0, radius:1.55, height:9.1,
    greeting:"Tu sens cette odeur de cuivre ? Trois caisses de Piltover sont tombées à la mer. Le manifeste dit qu’elles étaient vides.",
    question:"Et tu le crois ?",
    answer:"Une caisse vide, ça flotte. Ouvre la bouteille sur le ponton. Son message te servira sous l’arche du récif englouti.",
  },
  {
    id:"Yone", name:"Yone", place:"Jardins d’Ionia", tint:"#ff867f",
    x:324, z:400, head:71, angle:-.25, radius:1.45, height:9.6,
    greeting:"Quand le vent s’arrête, un pétale continue de tourner au pied du temple. Il revient toujours au même endroit.",
    question:"Qu’est-ce qui le retient ?",
    answer:"Un souvenir. Dans le Temple des pétales, fais sonner la cloche près du bassin. Commence par le son le plus grave.",
  },
  {
    id:"Urgot", name:"Urgot", place:"Fonderie de Zaun", tint:"#a9ef72",
    x:WORLD.w/2+9, z:WORLD.h/2-70, head:16, angle:-.24, radius:7.3, height:12.4, underground:true,
    greeting:"En haut, les horloges donnent l’heure. Ici, on compte les coups de la pompe. Quand elle se tait, tout le quartier retient son souffle.",
    question:"Qui la fait tourner ?",
    answer:"Ceux qui vivent sous les passerelles. Monte l’escalier à l’est du marché. Cette lueur violette, là-haut, ce n’est pas la pompe.",
  },
  {
    id:"Veigar", name:"Veigar", place:"Marché de Zaun", tint:"#d8a2ff",
    x:WORLD.w/2-22, z:WORLD.h/2+6, head:14, angle:1.14, radius:1.45, height:6.7, underground:true,
    greeting:"Ne touche pas à la fiole violette ! Elle contient la nuit entière. Enfin… celle de mardi.",
    question:"Pourquoi mardi ?",
    answer:"Parce que mercredi, ils ont rallumé les lampes du marché. Et maintenant j’ai oublié la fiole en haut de la passerelle !",
  },
  {
    id:"Leona", name:"Leona", place:"Sentier de Targon", tint:"#ffcf69",
    x:1326, z:229, head:86, angle:-.54, radius:1.85, height:9.65,
    greeting:"Au lever du jour, les vitres du sanctuaire s’allument une à une. C’est le signal du départ pour les pèlerins.",
    question:"Et ceux qui montent de nuit ?",
    answer:"Ils suivent l’étoile au nord du sentier. De jour, elle se tait. Attends que la lune se lève pour la toucher.",
  },
  {
    id:"Udyr", name:"Udyr", place:"Col des neiges", tint:"#8ceffa",
    x:1342, z:154, head:130, angle:.3, radius:2.05, height:10.2,
    greeting:"Cette neige me rappelle le Freljord. Regarde les traces qui montent du col. Deux pistes, mais un seul voyageur.",
    question:"Tu n’étais pas seul ?",
    answer:"L’ours marche avec moi. Il a senti une étoile tomber dans la neige, en contrebas du col, vers le sud.",
  },
];

export type Neighbour = Resident & { y: number };

export function locateResidents(underground:boolean, surface:Surfaces):Neighbour[] {
  return residents.filter(r=>!!r.underground===underground).map(r=>({
    ...r, y:surface(r.x,r.z,r.head).floor,
  }));
}

export function approach(n:Neighbour) {
  const d=n.radius+7, side=n.id==="Urgot" ? -8.45 : -5.15;
  return {
    x:n.x + d*Math.sin(n.angle) + side*Math.cos(n.angle),
    z:n.z + d*Math.cos(n.angle) - side*Math.sin(n.angle),
    yaw:-n.angle+.03,
  };
}

export function nearby(people:Neighbour[],p:Pose,surface:Surfaces) {
  if (!p.grounded || p.swimming) return;
  return people.find(n=>{
    const dx=n.x-p.x, dz=n.z-p.z;
    if (Math.abs(n.y-p.y)>4.8 || dx*dx+dz*dz>(n.radius+11)**2) return false;
    // Do not speak through the underside of a walk or the wall of a shop.
    for(let i=1;i<6;i++) {
      const eye=p.y+(n.y-p.y)*i/6+5;
      if (surface(p.x+dx*i/6,p.z+dz*i/6,eye).floor>eye) return false;
    }
    return true;
  });
}

/** Stand clear of people and objects while retaining flight above them. */
type Obstacle = Pick<Neighbour,"x"|"y"|"z"|"radius"|"height"> & { submerged?: boolean };
export function occupied(surface:Surfaces,obstacles:Obstacle[]):Surfaces {
  return (x,z,head,radius=0,wet)=>{
    const s=surface(x,z,head,radius,wet);
    for (const n of obstacles) {
      if (!!wet !== !!n.submerged) continue;
      if ((n.x-x)**2+(n.z-z)**2>=(n.radius+radius)**2) continue;
      if (head<n.y) s.ceiling=Math.min(s.ceiling,n.y);
      else s.floor=Math.max(s.floor,n.y+n.height);
    }
    return s;
  };
}
