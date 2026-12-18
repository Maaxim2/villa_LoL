import { WORLD } from "../trail";
import { capitals, type Capital } from "../../../lib/geography";
import { capePoint, capes } from "../capes";
import { lift } from "./lift";
import type { Pose } from "./movement";
import type { Surfaces } from "./surfaces";

export type Champion = "MissFortune" | "Yone" | "Urgot" | "Veigar" | "Leona" | "Udyr";
export type Resident = {
  id: Champion;
  region: Capital;
  name: string;
  place: string;
  tint: string;
  // Positions follow the same atlas axes as the traveller. Sample below
  // overhanging roofs, and approach along the open side of the street.
  x: number; z: number; head: number; angle: number;
  radius: number; height: number; underground?: boolean;
  greeting: string; question: string; answer: string;
};

function roadside(region:Capital) {
  const site=capes.find(site=>site.region===region)!;
  return {region, ...capePoint(site,4,34), angle:site.angle, head:Infinity};
}

export const residents: Resident[] = [
  {
    id:"MissFortune", name:"Miss Fortune", place:"Quais de Bilgewater", tint:"#ff956c",
    region:"bilgewater", x:capitals.bilgewater.x+50.1, z:capitals.bilgewater.z+97,
    head:17, angle:0, radius:1.55, height:9.1,
    greeting:"Tu sens cette odeur de cuivre ? Trois caisses de Piltover sont tombées à la mer. Le manifeste dit qu’elles étaient vides.",
    question:"Et tu le crois ?",
    answer:"Une caisse vide, ça flotte. Ouvre la bouteille sur le ponton. Son message te servira sous l’arche du récif englouti.",
  },
  {
    id:"Yone", name:"Yone", place:"Portes du Vent · Ionia", tint:"#ff867f",
    ...roadside("ionia"), radius:1.45, height:9.6,
    greeting:"Quand le vent s’arrête, un pétale continue de tourner au pied du temple. Il revient toujours au même endroit.",
    question:"Qu’est-ce qui le retient ?",
    answer:"Un souvenir. Au sud, dans le Temple des pétales, fais sonner la cloche près du bassin. Commence par le son le plus grave.",
  },
  {
    id:"Urgot", name:"Urgot", region:"piltover", place:"Fonderie de Zaun", tint:"#a9ef72",
    x:WORLD.w/2+9, z:WORLD.h/2-70, head:16, angle:-.24, radius:7.3, height:12.4, underground:true,
    greeting:"En haut, les horloges donnent l’heure. Ici, on compte les coups de la pompe. Quand elle se tait, tout le quartier retient son souffle.",
    question:"Qui la fait tourner ?",
    answer:"Ceux qui vivent sous les passerelles. Monte l’escalier à l’est du marché. Cette lueur violette, là-haut, ce n’est pas la pompe.",
  },
  {
    id:"Veigar", name:"Veigar", place:"Col des Cendres · Noxus", tint:"#d8a2ff",
    ...roadside("noxus"), radius:1.45, height:6.7,
    greeting:"J’ai gravi ce col pour capturer la nuit entière dans une fiole. Enfin… celle de mardi.",
    question:"Pourquoi mardi ?",
    answer:"Mercredi, j’avais déjà perdu la fiole sur une passerelle du marché de Zaun. Si tu vois une lueur violette là-haut, c’est à moi !",
  },
  {
    id:"Leona", name:"Leona", place:"Sentier de Targon", tint:"#ffcf69",
    region:"targon", x:capitals.targon.x+11, z:capitals.targon.z+55, head:99, angle:-.54, radius:1.85, height:9.65,
    greeting:"Au lever du jour, les vitres du sanctuaire s’allument une à une. C’est le signal du départ pour les pèlerins.",
    question:"Et ceux qui montent de nuit ?",
    answer:"Ils suivent l’étoile au nord du sentier. De jour, elle se tait. Attends que la lune se lève pour la toucher.",
  },
  {
    id:"Udyr", name:"Udyr", place:"Bois de Demacia", tint:"#8ceffa",
    ...roadside("demacia"), radius:2.05, height:10.2,
    greeting:"Regarde ces traces qui sortent des bois. Deux pistes, mais un seul voyageur.",
    question:"Tu n’étais pas seul ?",
    answer:"L’ours marche avec moi. Il a suivi une drôle de piste jusqu’au palais, au sud-ouest. Des pattes palmées, juste devant le trône…",
  },
];

export type Neighbour = Resident & { y: number };

// Zaun has its own local coordinates. Mark the lift on the surface maps.
export function residentPin(n:Resident) {
  return n.underground ? lift : n;
}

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
