import { useEffect, useRef, useState } from "react";
import type { Capital } from "@/lib/geography";
import { REGION_NAMES } from "@/lib/regions";
import { buildingNames } from "./places";

type Region=Capital | "zaun";

export function regionTitle(id:Region) {
  return id==="piltover" ? "Piltover" : id==="zaun" ? "Zaun" : REGION_NAMES[id];
}

/** Let brief crossings settle. Open water has no new title, so a narrow
 * channel between two islets never interrupts or restarts the fade. */
export function RegionTitle({region,hidden=false}:{region?:Region;hidden?:boolean}) {
  const last=useRef<Region>(undefined);
  const [title,setTitle]=useState<Region>();
  useEffect(()=>{
    if (!region || region===last.current) return;
    const timer=window.setTimeout(()=>{
      last.current=region;
      setTitle(region);
    },180);
    return ()=>window.clearTimeout(timer);
  },[region]);
  useEffect(()=>{
    if(!title) return;
    const timer=window.setTimeout(()=>setTitle(undefined),3250);
    return ()=>window.clearTimeout(timer);
  },[title]);
  const obscured=hidden || (region && region!==title);
  return <div role="status" aria-atomic="true" style={obscured ? {visibility:"hidden"} : undefined}>
    {title && <div className="voyage-title" key={title}>
      <span>{title==="zaun" ? "Fonderie de Zaun" : buildingNames[title][0]}</span>{regionTitle(title)}
    </div>}
  </div>;
}
