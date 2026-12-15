"use client";

import { useId } from "react";
import { HexCore, type CoreMood } from "./hextech";
import type { Theme } from "./theme";

/** Zaun's copper respirator. The lenses and air intakes react to the game. */
export function ChemCore({mood="calm"}:{mood?:CoreMood}) {
  const id = useId();
  const copper = `url(#${id}-copper)`;
  const glass = `url(#${id}-glass)`;
  return <svg viewBox="-50 -50 100 100" className="chem-core" data-mood={mood} aria-hidden="true"
    fill="none" strokeLinejoin="round">
    <defs>
      <linearGradient id={id+"-copper"} x1="0" x2=".28" y1="0" y2="1">
        <stop stopColor="#fff0bd"/><stop offset=".23" stopColor="#e9a65a"/>
        <stop offset=".45" stopColor="#a35229"/><stop offset=".62" stopColor="#ffdc91"/>
        <stop offset="1" stopColor="#995129"/>
      </linearGradient>
      <linearGradient id={id+"-glass"} x1="0" y1=".1" x2=".3" y2="1">
        <stop stopColor="#ffffe9"/><stop offset=".44" stopColor="currentColor"/>
        <stop offset="1" stopColor="currentColor" stopOpacity=".55"/>
      </linearGradient>
    </defs>

    {/* Stepped helmet and the central pressure gauge. */}
    <path d="M0 -46 13 -38 24 -38 35 -27 35 -21 46 -29 39 -1 46 9 44 24 31 33 23 32 11 43 0 48 -11 43 -23 32 -31 33 -44 24 -46 9 -39 -1 -46 -29 -35 -21 -35 -27 -24 -38 -13 -38Z"
      fill="#061813" stroke="#031511" strokeWidth="4"/>
    {[-1,1].map(side=><g key={side} transform={`scale(${side},1)`}>
      <path d="M0 -46 15 -37 24 -37 35 -26 35 -16 29 -15 29 -24 21 -31 13 -31 0 -39Z" fill={copper}/>
      <path d="M8 -24 15 -29 23 -26 28 -19 11 -10Z" fill="#29604f"/>
      <path d="M10 -23 17 -26 22 -23 12 -18Z" fill="currentColor" opacity=".8"/>
      {/* The brow breaks away from the crown at small sizes. */}
      <path d="M1 -6 46 -31 40 -7 32 1 36 -15 8 -2Z" fill={copper}/>
      <path d="M2 -6 46 -31 38 -22Z" fill="#ffe5aa"/>
      <path d="M4 -2 32 -15 29 -1 18 7 11 6Z" fill="#00120f" stroke="#00120f" strokeWidth="3"/>
      <g className="chem-lens">
        <path d="M6 -1 31 -12 27 -1 18 5 11 4Z" fill={glass}/>
        <path d="M9 -1 29 -10 18 0Z" fill="#fbffe0"/>
      </g>
      <path d="M9 10 20 8 33 -2 40 -1 27 12 16 24Z" fill="#37745b"/>
      <path d="M3 6 13 13 24 30 12 43 0 48 0 42 13 35 16 28Z" fill={copper}/>
      <path d="M2 7 14 19 13 32 2 40Z" fill="#113c30"/>
      <path d="M6 17 10 22 10 31 6 34Z" fill={glass}/>
      {/* Replaceable side cartridges with louvres. */}
      <g transform="translate(32 16) rotate(-32)">
        <path d="M-14 -7 -7 -15H8L15 -7V8L7 15H-7L-14 8Z" fill={copper} stroke="#041b15" strokeWidth="3"/>
        <circle r="10.8" fill="#041b15"/>
        <path d="M-5 -5H5 M-8 0H8 M-5 5H5" stroke="currentColor" strokeWidth="2.7" className="chem-intake"/>
        <path d="M-12 -6 -6 -12H6" stroke="#ffe0a2" strokeWidth="1.5"/>
      </g>
    </g>)}
    <path d="M0 -40 10 -30 0 -6 -10 -30Z" fill={copper} stroke="#071a16" strokeWidth="2"/>
    <path d="M0 -35 5 -29 0 -16 -5 -29Z" fill="#153827"/>
    <path d="M0 -34 3 -29 0 -21 -3 -29Z" fill={glass}/>
    <path d="M0 9 2 14 2 36 0 39 -2 36 -2 14Z" fill={glass} className="chem-intake"/>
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
