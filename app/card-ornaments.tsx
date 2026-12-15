import { useId } from "react";

function Alloy({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" x2=".28" y1="0" y2="1">
      <stop stopColor="var(--shine)" />
      <stop offset=".14" stopColor="var(--metal)" />
      <stop offset=".28" stopColor="var(--patina)" />
      <stop offset=".46" stopColor="var(--shine)" />
      <stop offset=".64" stopColor="var(--metal)" />
      <stop offset=".81" stopColor="var(--patina)" />
      <stop offset="1" stopColor="var(--shine)" />
    </linearGradient>
  );
}

/** Etched circuit traces and a stepped housing, shared with the detail sheet. */
function Corner({ tier, alloy }: { tier: number; alloy: string }) {
  return (
    <g fill={alloy}>
      <path d="M1 62V21L21 1H62L55 6H24L6 24V55Z" />
      <path d="M4 23 23 4H49M4 45V23" fill="none" stroke="var(--shine)" strokeWidth=".8" />
      {tier >= 2 && <>
        <path d="M8 80V26L26 8H78L70 11H28L11 28V72Z" />
        <path d="M4 64V93L9 98V135" fill="none" stroke="var(--metal)" />
        <path d="M1 96 6 101V118L1 126Z" />
      </>}
      {tier >= 3 && <>
        <path d="M13 57V28L28 13H57L48 18H31L18 31V48Z" />
        <path d="M4 33 33 4 24 6 6 24Z" fill="#052332" />
        <path d="M4 31 30 5" stroke="var(--stone)" strokeWidth="2" />
        <path d="M3 141 8 136V183L3 188ZM3 194 8 189V198L3 203Z" />
      </>}
      {tier >= 4 && <>
        <path d="M3 26 26 3H47L31 11 11 31 3 48Z" fill="#061725" stroke={alloy} strokeWidth="2"/>
        <path d="M10 24 24 10 29 10 20 20 10 29Z" fill="var(--stone)"/>
        <path d="M5 68 13 54 13 102 5 119Z" stroke={alloy} fill="#071624"/>
      </>}
      {tier >= 5 && <>
        <path d="M17 37 37 17 58 11 44 24 32 29 18 55Z"/>
        <path d="M8 75 13 62 13 91 8 104Z" fill="var(--stone)"/>
      </>}
      {tier >= 6 && <>
        <path d="M3 3 18 5 27 17 16 28 5 18Z" stroke="var(--shine)" fill={alloy}/>
        <path d="M7 7 17 9 23 16 15 23 9 16Z" fill="var(--stone)"/>
        <path d="M7 7 15 15 15 23 9 16Z" fill="#123476" opacity=".62"/>
        <path d="M7 7 17 9 23 16 15 15Z" fill="#fff" opacity=".7"/>
      </>}
      {tier >= 7 && <>
        <path d="M5 51 24 35 14 65 6 72 19 89 7 131 2 113 10 90 2 77Z" stroke={alloy} fill="#161632"/>
        <path d="M8 58 18 45 11 64 6 69ZM6 78 15 90 7 115 10 91Z" fill="var(--stone)"/>
        <path d="M23 15 59 3 41 16 53 17 27 24Z"/>
      </>}
      {tier >= 8 && <>
        <path d="M6 4 33 4 57 13 31 10 38 20 20 13 14 20 17 33 7 26Z"/>
        <path d="M9 10 23 10 31 23 17 30Z" fill="var(--patina)" stroke="var(--shine)"/>
        <path d="M12 12 22 13 27 22 18 26Z" fill="var(--stone)"/>
        <path d="M17 31 42 21 24 38 30 37 15 56Z" fill={alloy}/>
      </>}
      {tier === 9 && <>
        <path d="M5 26 15 27 37 16 48 18 31 29 46 27 29 37 18 58 19 39 5 47Z" fill="#032644" stroke="var(--shine)"/>
        <path d="M8 30 16 31 35 21 23 32 34 31 21 38 21 34 9 42Z" fill="var(--stone)"/>
        <path d="M6 28 20 25 9 10 25 17 33 9 19 5 2 2Z" fill={alloy}/>
        <path d="M5 5 17 9 20 18 9 15Z" fill="var(--stone)" stroke="white"/>
      </>}
    </g>
  );
}

export function CardFrame({ tier }: { tier: number }) {
  const id = useId();
  const alloy = `url(#${id})`;
  return (
    <svg className="card-frame" viewBox="0 0 240 388" fill="none" aria-hidden="true">
      <defs>
        <Alloy id={id} />
        <g id={id+"trim"}><Corner tier={tier} alloy={alloy}/></g>
      </defs>
      <path d="M22 2H218L238 22V366L218 386H22L2 366V22Z" stroke={alloy} strokeWidth="2" />
      <path className="frame-base" d="M7 221 28 242H212L233 221V363L215 381H25L7 363Z" fill="#041421" fillOpacity=".87" />
      {[-1,1].map(side => <g key={side} transform={side < 0 ? "translate(240 0) scale(-1 1)" : undefined}>
        <use href={"#"+id+"trim"} />
        <use href={"#"+id+"trim"} transform="translate(0 388) scale(1 -1)" />
        <path d="M3 214 27 238H76L83 245H120" stroke={alloy} strokeWidth="2" />
        <path d="M12 235 25 248H72L79 255H95" stroke="var(--metal)" strokeOpacity=".8" />
        <path d="M29 242H74L76 244H31Z" fill="var(--aura)" />
        <path d="M26 377H91L96 382H120" stroke={alloy} />
        {tier > 1 && <path d="M13 259V281M13 286V293M13 298V301" stroke="var(--metal)" strokeWidth="2" />}
        {tier >= 6 && <>
          <path d="M3 119 11 137 11 173 4 194 10 211 36 237 25 231 3 208Z" fill={alloy}/>
          <path d="M5 130 8 140 8 170 5 180Z" fill="var(--stone)"/>
        </>}
        {tier >= 7 && <path d="M11 211 32 225 71 233 58 237 32 233Z M22 216 46 222 62 229 35 223Z" fill={alloy}/>}
        {tier === 9 && <>
          <path d="M22 208 51 221 98 229 84 238 41 225Z M28 238 68 244 86 256 49 250Z" fill={alloy}/>
          <path d="M34 216 85 231 62 232 46 225Z M35 241 64 246 74 251 54 248Z" fill="var(--stone)" className="apex-gem"/>
        </>}
      </g>)}
      <path d="M45 2H195L170 26H70Z" fill="#031523" stroke={alloy} strokeWidth="1.5" />
      {tier >= 4 && <path d="M63 22 72 29H106L120 35 134 29H168L177 22 168 26H72Z" fill={alloy}/>}
      {tier >= 7 && <path d="M111 27 120 22 129 27 120 39Z" fill="var(--stone)" stroke={alloy} strokeWidth="1.6" />}
      {tier === 9 && <path d="M57 8H183L165 24H75Z" fill="none" stroke="var(--stone)" strokeOpacity=".25" />}
      {Array.from({ length:tier }, (_,i) =>
        <path key={i} d="M-5 376 0 371 5 376 0 381Z" transform={`translate(${120+(i-(tier-1)/2)*13})`} fill={alloy} />
      )}
    </svg>
  );
}

export function MasterySeal({ level }: { level: number }) {
  const id = useId();
  return <span className="mastery-seal" title={`Maîtrise ${level}`} aria-hidden="true">
    <svg viewBox="-76 -42 152 84" fill="none">
      <defs>
        <Alloy id={id} />
        <radialGradient id={id+"s"}>
          <stop offset=".25" stopColor="#041423" />
          <stop offset="1" stopColor="var(--aura)" stopOpacity=".52" />
        </radialGradient>
      </defs>
      <path d="M-31 0 -16 -27H16L31 0 16 27H-16Z" fill="#041423" stroke={`url(#${id})`} strokeWidth="2.5" />
      <circle r="21.5" fill={`url(#${id}s)`} stroke="var(--aura)" />
      {level >= 2 && <circle r="24.5" stroke="var(--aura)" strokeDasharray="1 3.28" strokeWidth="2" />}
      {level >= 3 && <path d="M-41 -1H-34L-24 -18M41 -1H34L24 -18" stroke="var(--aura)" strokeWidth="2"/>}
      {level >= 4 && <circle className="mastery-orbit" r="31" stroke="var(--aura)" strokeWidth="2" strokeDasharray="24 4 4 16.7" />}
      {level >= 5 && <path d="M-10 -30 0 -36 10 -30M-10 30 0 36 10 30" stroke={`url(#${id})`} strokeWidth="3" />}
      {level >= 6 && <circle r="36" stroke="var(--aura)" opacity=".8" strokeDasharray="1 3.71" strokeWidth="3" />}
      {level >= 7 && <circle className="mastery-orbit" r="40" stroke="#fff" strokeWidth="1.5" strokeDasharray="12 4 6 40.83" />}
    </svg>
    <b>{level}</b>
  </span>;
}

export function MasteryLight({ level }: { level: number }) {
  // Fixed positions leave the centre of the portrait unobstructed.
  const sparks = [[13,32],[86,18],[77,42],[21,12],[9,63],[92,57],[33,28],[69,10],[80,73],[16,79]];
  return <span aria-hidden="true" className="mastery-light">
    {sparks.slice(0, Math.max(0,level-2)*2).map(([x,y],i) =>
      <i key={i} style={{left:x+"%", bottom:y+"%", animationDelay:-(i*1.17+.8)+"s"}} />)}
  </span>;
}

/** The sheet keeps a flexible width, so only the corners are mirrored. */
export function SheetFrame({ tier }: { tier: number }) {
  const id = useId();
  return <span className="sheet-frame" aria-hidden="true">
    <svg viewBox="0 0 88 88">
      <defs><Alloy id={id} /></defs>
      <g id={id+"corner"}><Corner tier={tier} alloy={`url(#${id})`} /></g>
    </svg>
    <svg viewBox="0 0 88 88"><use href={"#"+id+"corner"} /></svg>
  </span>;
}
