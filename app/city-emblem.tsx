"use client";

import { useId } from "react";
import { HexCore, type CoreMood } from "./hextech";
import type { Theme } from "./theme";

/** The liquid, bubbles and rotor are separate from the stationary copper shell. */
export function ChemCore({mood="calm"}:{mood?:CoreMood}) {
  const id = useId();
  return <svg viewBox="-50 -50 100 100" className="chem-core" data-mood={mood} aria-hidden="true" fill="none">
    <defs>
      <linearGradient id={id+"c"} x1="0" x2=".42" y1="0" y2="1">
        <stop stopColor="#ffe9ad"/><stop offset=".23" stopColor="#aa6130"/>
        <stop offset=".52" stopColor="#ffdc8a"/><stop offset=".76" stopColor="#724325"/>
        <stop offset="1" stopColor="#ffa75d"/>
      </linearGradient>
      <radialGradient id={id+"v"}>
        <stop stopColor="currentColor"/><stop offset=".53" stopColor="currentColor" stopOpacity=".33"/>
        <stop offset="1" stopColor="#031814"/>
      </radialGradient>
      <clipPath id={id+"b"}><rect x="-18" y="-30" width="36" height="60" rx="10"/></clipPath>
    </defs>
    <circle r="41" fill="#051916" stroke={`url(#${id}c)`} strokeWidth="2"/>
    <g className="chem-rotor">
      <circle r="41" stroke={`url(#${id}c)`} strokeWidth="10" strokeDasharray="9 7.1"/>
      <circle r="35" stroke="currentColor" strokeDasharray="22 5.49" strokeWidth="2"/>
    </g>
    <circle r="34" fill={`url(#${id}v)`}/>
    {[-1,1].map(s=><g key={s} transform={`scale(${s},1)`} strokeLinejoin="round">
      <path d="M10 -31 Q30 -32 30 -17 V-10 L38 -3 V11 Q38 23 14 29" stroke="#291c13" strokeWidth="10"/>
      <path d="M10 -31 Q30 -32 30 -17 V-10 L38 -3 V11 Q38 23 14 29" stroke={`url(#${id}c)`} strokeWidth="6"/>
      <path d="M19 -21 V17 M38 0 V10" stroke="currentColor" strokeWidth="3.5"/>
      <path d="M16 -29 V29 M32 -2 H44 M32 12 H44" stroke={`url(#${id}c)`} strokeWidth="4"/>
      <circle cx="30" cy="-19" r="4" fill="currentColor" stroke="#2b3123" strokeWidth="2"/>
    </g>)}
    <rect x="-15" y="-32" width="30" height="64" rx="9" fill="#04321d" fillOpacity=".72"/>
    <g clipPath={`url(#${id}b)`}>
      <path d="M-15 -13 Q-8 -19 0 -12 T15 -13 V34 H-15Z" fill="currentColor" opacity=".38" className="chem-liquid"/>
      {[-9,6,-3,10,1,-7].map((x,i)=><circle key={i} cx={x} cy={21-i*7} r={1.1+i%3*.65} className="chem-air"
        style={{animationDelay:-i*.61+"s"}} fill="currentColor" stroke="#f8ffe3" strokeWidth=".45"/>)}
    </g>
    <path d="M-13 -23 V21 M13 -23 V21" stroke="#d8ffbc" opacity=".65" strokeWidth="1.5"/>
    {[-1,1].map(s=><path key={s} transform={`scale(1,${s})`} d="M-20 23 H20 L16 32 H10 L6 39 H-6 L-10 32 H-16Z"
      fill={`url(#${id}c)`} stroke="#372113" strokeWidth="1.3"/>)}
    <path d="M-13 -15 H16 L-4 9 H13 L10 16 H-17 L3 -8 H-16 Z" stroke="#092419" strokeWidth="4" fill="currentColor" paintOrder="stroke"/>
    <path d="M-12 -14 H13 L-6 10 H11" stroke="#fbffdc" strokeWidth="1.6"/>
  </svg>;
}

export function CityEmblem({theme,mood="calm"}:{theme:Theme; mood?:CoreMood}) {
  return <span className="artifact" data-city={theme} aria-hidden="true">
    {theme==="zaun" ? <ChemCore mood={mood}/> : <>
      <svg viewBox="-32 -32 64 64" fill="none" stroke="currentColor">
        <circle r="26" strokeDasharray="9 3 2 3 9 14.84" strokeWidth="2" />
        <circle r="29" strokeDasharray="1 3.14" />
        <path d="M-31 0 -16 -26H16L31 0 16 26H-16Z" strokeOpacity=".64" />
      </svg>
      <HexCore size={64} mood={mood} />
    </>}
  </span>;
}
