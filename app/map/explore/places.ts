import type { Capital } from "@/lib/geography";

// The first building is the landmark shown in the film and at each arrival.
export const buildingNames:Record<Capital,[string,string]> = {
  bilgewater:["Taverne des marées","Maison du port"],
  ionia:["Temple des pétales","Pavillon de thé"],
  demacia:["Salle du trône","Tour de garde"],
  noxus:["Grande forge","Fonderie"],
  piltover:["Observatoire","Atelier d’horlogerie"],
  targon:["Sanctuaire des étoiles","Refuge des cimes"],
};
