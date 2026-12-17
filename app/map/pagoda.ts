import * as THREE from "three";

// Coordinates run from 0 at the centre to 1 on each edge. The flat crown
// carries the next storey. Both faces turn up together at the four corners.
export function soffitHeight(a:number,b:number) {
  return .37*(a*b)**4;
}

export function roofHeight(a:number,b:number) {
  const slope=Math.min(1,(1-Math.max(a,b))/.5625);
  return soffitHeight(a,b)+.088+.912*slope*slope;
}

/** The four hips share a closed cornice. Keep the two faces separate at
 * the drip edge so the normals don't turn underneath the roof tiles. */
export function pagodaRoof() {
  const g=new THREE.BufferGeometry(), points:number[]=[], indices:number[]=[];
  const n=32;
  for(const height of [roofHeight,soffitHeight]) {
    for(let j=0;j<=n;j++) for(let i=0;i<=n;i++) {
      const a=i*2/n-1,b=j*2/n-1;
      const k=points.length/3;
      points.push(a/2,height(Math.abs(a),Math.abs(b))-.5,b/2);
      if(i===n || j===n) continue;
      if(height===roofHeight) indices.push(k,k+n+1,k+n+2,k,k+n+2,k+1);
      else indices.push(k,k+n+2,k+n+1,k,k+1,k+n+2);
    }
  }
  g.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/** A continuous gilt fascia and four rolled hip flashings. The bands
 * share the exact samples used for the upturned tips and the shadow line. */
export function pagodaTrim() {
  const g=new THREE.BufferGeometry(), points:number[]=[], indices:number[]=[];
  for(const side of [-1,1]) {
    for(const cross of [false,true]) for(let i=0;i<=32;i++) {
      const u=i/16-1, h=soffitHeight(Math.abs(u),1)-.5;
      const k=points.length/3;
      for(const [offset,dy] of [[0,0],[.005,.014],[.005,.044],[.002,.058],[.002,.089],[0,.089]]) {
        const edge=side*(.5+offset);
        points.push(cross?edge:u*.5,h+dy,cross?u*.5:edge);
      }
      if(i<32) for(let j=k;j<k+5;j++) indices.push(j,j+1,j+6,j+1,j+7,j+6);
    }
    for(const sign of [-1,1]) for(let i=7;i<=16;i++) {
      const r=i/16, k=points.length/3;
      for(const d of [-1,0,1]) points.push(side*(r*.5+.006*d),roofHeight(r,r)-.5+(d?-.016:.04),sign*(r*.5-.006*d));
      if(i<16) for(let j=k;j<k+2;j++) indices.push(j,j+1,j+3,j+1,j+4,j+3);
    }
  }
  g.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
