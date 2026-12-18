import { limits } from "../../../lib/geography";
import { bridges, CELL, GRID, PAD, type Terrain } from "../terrain";
import type { Door } from "./doorways";

const width=limits.east-limits.west, height=limits.south-limits.north;
export const chartRatio=width/height;

export function chartPosition(x:number,z:number) {
  return {x:(x-limits.west)/width,z:(z-limits.north)/height};
}

/** A shaded nautical chart, cropped to exactly the same navigable bounds
 * as the markers. Keep the pixels for both sizes and subsequent visits. */
export function nauticalChart(t:Terrain, doors:Door[]) {
  let chart:ImageData | undefined;
  const land=[[128,146,69],[176,99,106],[100,143,89],[141,67,48],[80,136,112],[154,183,197]];
  function paint(ctx:CanvasRenderingContext2D) {
    const w=width/CELL, h=height/CELL;
    const pixels=ctx.createImageData(w,h);
    for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
      const k=((limits.north+PAD)/CELL+j)*GRID.w+(limits.west+PAD)/CELL+i;
      const y=t.height[k];
      const slope=t.height[k+1]+t.height[k+GRID.w]-t.height[k-1]-t.height[k-GRID.w];
      const light=Math.max(.42,Math.min(1.63,.93+slope*.04+y*.002));
      const grid=(!(i%48) || !(j%48)) ? 14 : 0;
      const offset=4*(j*w+i);
      if(y>0) {
        const tint=land[t.zone[k]], beach=Math.max(0,1-y/12);
        const path=(t.streets?.[k]??0)/255*.57;
        pixels.data[offset]=(tint[0]*light+beach*139)*(1-path)+245*path;
        pixels.data[offset+1]=(tint[1]*light+beach*99)*(1-path)+202*path;
        pixels.data[offset+2]=(tint[2]*light+beach*62)*(1-path)+125*path;
      } else {
        const reef=Math.exp(y*.052);
        const contour=Math.abs(y+18)<1 || Math.abs(y+40)<1 ? 18 : 0;
        pixels.data[offset]=5+reef*36+grid;
        pixels.data[offset+1]=32+reef*136+contour+grid;
        pixels.data[offset+2]=56+reef*137+contour+grid;
      }
      pixels.data[offset+3]=255;
    }
    return pixels;
  }
  return (canvas:HTMLCanvasElement)=>{
    const ctx=canvas.getContext("2d");
    if(!ctx) return;
    chart ??= paint(ctx);
    canvas.width=chart.width;
    canvas.height=chart.height;
    ctx.putImageData(chart,0,0);
    ctx.save();
    ctx.scale(1/CELL,1/CELL);
    ctx.translate(-limits.west,-limits.north);
    ctx.beginPath();
    for (const [x,z,x2,z2] of Object.values(bridges)) {
      ctx.moveTo(x,z);
      ctx.lineTo(x2,z2);
    }
    ctx.lineWidth=7;
    ctx.strokeStyle="#ffe5aa";
    ctx.stroke();
    // Plot only actual entrances. The dots remain legible as a cluster
    // on the small compass even when the individual streets disappear.
    for (const {x,z} of doors) {
      ctx.fillStyle="#674732";
      ctx.fillRect(x-7,z-7,14,14);
      ctx.fillStyle="#ffe0a6";
      ctx.fillRect(x-5,z-5,10,9);
    }
    ctx.restore();
  };
}
