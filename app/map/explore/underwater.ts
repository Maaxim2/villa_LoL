import * as THREE from "three";
import { mulberry32 } from "../terrain";

/** Periodic cell borders refract light into a moving network of caustics.
 * Compute the two closest cells once, not for every fragment every frame. */
export function refractionField() {
  const size=256,n=12,rng=mulberry32(6394);
  const bytes=new Uint8Array(size*size*4);
  const sites=Array.from({length:n*n},()=>[.1+rng()*.8,.1+rng()*.8]);
  for(let i=0;i<size*size;i++) {
    const x=i%size*n/size,y=Math.floor(i/size)*n/size;
    let a=4,b=4;
    for(let v=Math.floor(y)-1;v<=Math.floor(y)+1;v++) {
      for(let u=Math.floor(x)-1;u<=Math.floor(x)+1;u++) {
        const [cx,cy]=sites[((v+n)%n)*n+(u+n)%n];
        const d=Math.hypot(u+cx-x,v+cy-y);
        if(d<a){b=a;a=d;} else if(d<b) b=d;
      }
    }
    bytes[4*i]=Math.round(255*Math.exp(-14*(b-a)));
    bytes[4*i+1]=Math.min(255,255*a);
    bytes[4*i+2]=rng()*255;
    bytes[4*i+3]=255;
  }
  const field=new THREE.DataTexture(bytes,size,size);
  field.wrapS=field.wrapT=THREE.RepeatWrapping;
  field.generateMipmaps=true;
  field.magFilter=THREE.LinearFilter;
  field.minFilter=THREE.LinearMipmapLinearFilter;
  field.needsUpdate=true;
  return field;
}

export const underwater = `
  uniform sampler2D refraction;
  uniform float seconds;
  uniform vec2 inverseLens;
  vec3 waterLight(vec3 c, float eye) {
    vec3 d=vec3((at*2.-1.)*inverseLens,-1.);
    vec3 ray=normalize((vec4(d,0.)*viewMatrix).xyz);
    float dist=eye*length(d);
    float surfaceDistance=-cameraPosition.y/max(.0001,ray.y);
    float reach=min(dist,surfaceDistance);
    vec3 p=cameraPosition+ray*reach;
    vec3 sun=normalize(vec3(-.26,.78,-.42));
    float glow=max(0.,dot(ray,sun));
    float above=clamp(ray.y+.05,0.,1.);
    vec3 deep=mix(vec3(.002,.047,.128),vec3(.001,.006,.035),night);
    vec3 marine=mix(vec3(.006,.305,.38),vec3(.008,.073,.199),night);
    vec3 base=mix(deep,marine,clamp(.17+above*.91+glow*.23,0.,1.));
    vec2 shift=vec2(.016,-.009)*seconds;
    vec2 q=(p.xz-p.y*sun.xz/sun.y)*.021;
    q+=.052*texture2D(refraction,q*.46+shift).gr;
    vec2 cell=texture2D(refraction,q+shift).rg;
    vec2 alt=texture2D(refraction,q.yx*1.35-shift*.67).rg;
    float caustic=(cell.r+alt.r)*(.24+cell.g+alt.g);
    vec3 aqua=mix(vec3(.18,.86,.92),vec3(.11,.32,.78),night);
    if (surfaceDistance<=dist) {
      // The underside of the moving swell catches the sky in broken rings.
      float sheen=clamp(.22+.39*above+.23*(cell.g+alt.g)+.24*caustic,0.,1.);
      float spark=pow(glow,44.)+.76*pow(glow,9.);
      c=mix(marine*.7,aqua,sheen*above)+aqua*caustic*.14;
      c+=mix(vec3(1.,.98,.71),vec3(.36,.69,1.),night)*spark*sheen;
    } else {
      float attenuation=exp(min(0.,p.y)*.012);
      vec3 tint=mix(vec3(.45,.84,.96),vec3(.23,.48,.72),night);
      c*=tint*(.61+attenuation*.74);
      c+=aqua*(.07+.45*caustic)*attenuation*(.27+c);
    }
    // Beer-Lambert absorption. Warm wavelengths vanish sooner at distance.
    vec3 transmit=exp(-max(0.,reach-9.)*vec3(.041,.019,.015))*(1.-smoothstep(158.,210.,reach));
    c=mix(base,c,transmit);
    // Integrate light shafts along the view ray, projecting each sample
    // back onto the moving surface in the direction of the sun.
    vec3 section=ray*min(reach,105.)/8.;
    float column=0.;
    for(int i=0;i<8;i++){
      vec3 point=cameraPosition+section*(.5+float(i));
      vec2 uv=(point.xz-point.y*sun.xz/sun.y)*.0042;
      float streak=textureLod(refraction,uv+shift*.16,.5).g;
      column+=smoothstep(.38,.82,streak)*exp(point.y*.02);
    }
    c+=aqua*(.013+.044*glow)*column*smoothstep(0.,27.,reach);
    float edge=dot(at-.5,at-.5);
    return c*(1.-edge*.48);
  }
`;
