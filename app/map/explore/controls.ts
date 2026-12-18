import { directionDelta } from "./movement";
import type { Exploration } from "./experience";

export type Panel = "travel" | "help" | "talk" | "journal" | "treasure" | "players";
type Point = { x: number; y: number };

/** Separate pointer ownership for the stick, lift button and camera so
 * the player can steer, climb and look around with several fingers. */
export function bindControls(
  player: Exploration, canvas: HTMLCanvasElement,
  stick: HTMLDivElement, lift: HTMLButtonElement, descend: HTMLButtonElement, open: (panel: Panel) => void,
) {
  const {input, pose} = player;
  const keys = new Set<string>();
  const pointers = new Map<number, Point>();
  let sensitivity = 0;
  const events = new AbortController();
  const options = {signal: events.signal};
  let steering: number | undefined, lifting: number | undefined, descending: number | undefined;
  let dx = 0, dy = 0;
  const pressed = (...list:string[]) => Number(list.some(k=>keys.has(k)));
  function sync() {
    input.forward = pressed("z","w","arrowup") - pressed("s","arrowdown") - dy;
    input.right = pressed("d","arrowright") - pressed("q","a","arrowleft") + dx;
    input.sprint = keys.has("shift") || Math.hypot(dx,dy) > .84;
    input.turn = pressed("l") - pressed("j");
    input.tilt = pressed("k") - pressed("i");
    input.held = keys.has(" ") || lifting !== undefined;
    input.descend = keys.has("c") || descending !== undefined;
  }
  function reset() {
    pointers.clear();
    keys.clear();
    steering = lifting = descending = undefined;
    dx = dy = 0;
    stick.style.removeProperty("--dx");
    stick.style.removeProperty("--dy");
    lift.removeAttribute("data-pressed");
    descend.removeAttribute("data-pressed");
    player.stop();
  }
  const commands = new Set(["z","q","s","d","w","a","arrowup","arrowdown","arrowleft","arrowright",
    "shift"," ","c","e","f","i","j","k","l","r","m","b","p","v","?","+","-","="]);
  function keyboard(e: KeyboardEvent) {
    const key = e.key.toLowerCase();
    if (!commands.has(key)) return;
    if (e.type==="keyup") { keys.delete(key); sync(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || player.suspended || document.querySelector("dialog[open]")) return;
    if ((e.target as Element)?.matches?.("input,textarea,select,[contenteditable=true]")) return;
    if (key===" " && e.target instanceof HTMLButtonElement && e.target.matches(":focus-visible")) return;
    e.preventDefault();
    if (e.repeat) return;
    keys.add(key);
    if (key==="m" || key==="?") { reset(); open(key==="m" ? "travel" : "help"); return; }
    if (key==="b") { reset(); open("journal"); return; }
    if (key==="p") { reset(); open("players"); return; }
    if (key==="v") { if(!player.vehicle) reset(); player.portrait(); return; }
    if (key==="e" && player.posing) player.portrait();
    if (key==="f" && (player.ship.action() || player.airship.piloting)) { reset(); player.disembark(); return; }
    if (key==="e" && (player.ship.action() || player.airship.piloting || player.airship.near())) { reset(); player.interact(); return; }
    if (key==="e" && player.neighbour) { reset(); open("talk"); return; }
    if (key==="e" && player.treasure) { reset(); open("treasure"); return; }
    if (key==="e" && (player.inside || player.door)) { reset(); player.interact(); return; }
    if (key===" ") input.jump = true;
    if (key==="c") input.dive = true;
    if (key==="r") {
      if (player.posing) player.portrait();
      const pitch=player.vehicle?.defaultPitch ?? .15;
      player.look(directionDelta(pose.yaw,pose.facing),pitch-pose.pitch);
    }
    if (key==="+" || key==="=" || key==="-") player.zoom(key==="-" ? 1.15 : 1/1.15);
    sync();
  }
  window.addEventListener("keydown",keyboard,options);
  window.addEventListener("keyup",keyboard,options);
  window.addEventListener("blur",reset,options);
  document.addEventListener("visibilitychange",reset,options);
  canvas.addEventListener("contextmenu",e=>e.preventDefault(),options);
  canvas.addEventListener("wheel",e=>{
    e.preventDefault();
    player.zoom(Math.exp(Math.sign(e.deltaY)*.11));
  },{...options,passive:false});
  canvas.addEventListener("pointerdown",e=>{
    // Measure once for the drag. Reading layout on every mouse move can
    // force the browser to flush the moving HUD before the next frame.
    sensitivity = Math.PI / Math.max(360, Math.min(canvas.clientWidth,canvas.clientHeight));
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  },options);
  canvas.addEventListener("pointermove",e=>{
    const old = pointers.get(e.pointerId);
    if (!old) return;
    if (pointers.size===1) {
      player.look((e.clientX-old.x)*sensitivity,(e.clientY-old.y)*sensitivity*.75);
    } else if (pointers.size===2) {
      const other = [...pointers.values()].find(p=>p!==old)!;
      const from = Math.hypot(other.x-old.x,other.y-old.y);
      const to = Math.hypot(other.x-e.clientX,other.y-e.clientY);
      if (from > 10 && to > 10) player.zoom(from/to);
    }
    old.x = e.clientX;
    old.y = e.clientY;
  },options);

  function steer(e: PointerEvent) {
    if (e.pointerId!==steering) return;
    const r = stick.getBoundingClientRect();
    const x = e.clientX-r.left-r.width/2, y = e.clientY-r.top-r.height/2;
    const limit = r.width*.345;
    const scale = Math.max(Math.hypot(x,y),limit);
    dx = x/scale;
    dy = y/scale;
    if (Math.hypot(dx,dy)<.1) dx = dy = 0;
    stick.style.setProperty("--dx",dx*limit+"px");
    stick.style.setProperty("--dy",dy*limit+"px");
    sync();
  }
  stick.addEventListener("pointerdown",e=>{
    if (steering!==undefined) return;
    stick.setPointerCapture(e.pointerId);
    steering = e.pointerId;
    steer(e);
  },options);
  stick.addEventListener("pointermove",steer,options);
  lift.addEventListener("pointerdown",e=>{
    if (lifting!==undefined) return;
    e.preventDefault();
    lift.setPointerCapture(e.pointerId);
    lift.dataset.pressed = "true";
    lifting = e.pointerId;
    input.jump = true;
    sync();
  },options);
  descend.addEventListener("pointerdown",e=>{
    if (descending!==undefined) return;
    e.preventDefault();
    descend.setPointerCapture(e.pointerId);
    descend.dataset.pressed = "true";
    descending = e.pointerId;
    input.dive = true;
    sync();
  },options);
  for (const event of ["pointerup","pointercancel","lostpointercapture"] as const) {
    canvas.addEventListener(event,e=>pointers.delete(e.pointerId),options);
    stick.addEventListener(event,e=>{
      if (e.pointerId!==steering) return;
      steering=undefined;
      dx=dy=0;
      stick.style.removeProperty("--dx");
      stick.style.removeProperty("--dy");
      sync();
    },options);
    lift.addEventListener(event,e=>{
      if (e.pointerId!==lifting) return;
      lifting=undefined;
      lift.removeAttribute("data-pressed");
      sync();
    },options);
    descend.addEventListener(event,e=>{
      if (e.pointerId!==descending) return;
      descending=undefined;
      descend.removeAttribute("data-pressed");
      sync();
    },options);
  }
  return () => { reset(); events.abort(); };
}
