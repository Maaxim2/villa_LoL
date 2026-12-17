import { limits } from "../../../lib/geography";
import { CELL, GRID, PAD, type Terrain } from "../terrain";

const width=limits.east-limits.west, height=limits.south-limits.north;
export const chartRatio=width/height;

export function chartPosition(x:number,z:number) {
  return {x:(x-limits.west)/width,z:(z-limits.north)/height};
}

/** A shaded nautical chart, cropped to exactly the same navigable bounds
 * as the markers. Keep the pixels for both sizes and subsequent visits. */
export function nauticalChart(t:Terrain) {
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
        pixels.data[offset]=tint[0]*light+beach*139;
        pixels.data[offset+1]=tint[1]*light+beach*99;
        pixels.data[offset+2]=tint[2]*light+beach*62;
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
  };
}
