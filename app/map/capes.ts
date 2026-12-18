// The approach is measured in each site's local +Z direction. The map,
// landing, clearing and architecture all use the same point and bearing.
export const capes = [
  {id:"beacon", name:"Phare des Brisants", region:"bilgewater", x:-194, z:1178, angle:.25, pitch:-.24},
  {id:"gates", name:"Portes du Vent", region:"ionia", x:-170, z:-201, angle:1.04, pitch:-.09},
  {id:"rampart", name:"Remparts du Sud", region:"demacia", x:834, z:1182, angle:-1.38, pitch:-.12},
  {id:"brazier", name:"Col des Cendres", region:"noxus", x:897, z:-451, angle:1.65, pitch:-.14},
  {id:"orrery", name:"Cap des Horlogers", region:"piltover", x:1688, z:920, angle:-1.63, pitch:-.1},
  {id:"spire", name:"Aiguilles de Givre", region:"targon", x:1633, z:130, angle:-1.53, pitch:-.18},
] as const;

export function capePoint(site:typeof capes[number], side:number, along:number) {
  const sin=Math.sin(site.angle), cos=Math.cos(site.angle);
  return {x:site.x+sin*along+cos*side, z:site.z+cos*along-sin*side};
}

export function approachCape(site:typeof capes[number]) {
  return capePoint(site,0,62);
}

export function clearing(site:typeof capes[number], x:number, z:number) {
  const dx=x-site.x, dz=z-site.z;
  const along=dx*Math.sin(site.angle)+dz*Math.cos(site.angle);
  const cross=dx*Math.cos(site.angle)-dz*Math.sin(site.angle);
  return Math.min(Math.hypot(dx,dz)-32, Math.hypot(cross,Math.max(0,along-76,-along))-12);
}
