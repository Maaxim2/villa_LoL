import * as THREE from "three";
import { mulberry32 } from "../terrain";
import { capillaryWaves, surfaceWaves } from "../swell";
import { skySample } from "./sky";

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
  uniform vec3 source;
  ${surfaceWaves}
  ${capillaryWaves}
  ${skySample}
  // Total internal reflection. Reproject a submerged patch onto the
  // underside of the wave, fading to deep water outside the viewport.
  vec3 reflectedBed(vec3 origin,vec3 bounce,vec3 deep,vec3 marine) {
    float down=clamp(-bounce.y,0.,1.);
    vec3 veil=mix(marine*.8,deep,.14+down*.82);
    vec3 dir=mat3(viewMatrix)*bounce;
    vec3 hit;
    if(tracing) {
      hit=traceRay(origin,dir,88.,2.2);
    } else {
      vec3 samplePoint=origin+dir*min(42.,14./max(.1,down));
      vec2 uv=.5-.5*samplePoint.xy/(inverseLens*min(-.01,samplePoint.z));
      vec2 edge=min(uv,1.-uv);
      hit=vec3(uv,smoothstep(.0,.09,min(edge.x,edge.y)));
    }
    if(hit.z<=0.) return veil;
    float z=eyeDistance(textureLod(distances,hit.xy,0.).x);
    vec3 point=vec3((hit.xy*2.-1.)*inverseLens,-1.)*z;
    float y=cameraPosition.y+(vec4(point,0.)*viewMatrix).y;
    // Exclude the dry sky and geometry between the eye and the wave.
    float visibility=hit.z*smoothstep(-.4,1.8,-y)*smoothstep(-2.,1.,z+origin.z);
    vec3 bottom=textureLod(terrain,hit.xy,.78).rgb;
    vec3 tint=mix(vec3(.48,.91,1.),vec3(.27,.58,.86),night);
    vec3 transmittance=exp(-length(point-origin)*vec3(.052,.026,.021));
    return mix(veil,bottom*tint+marine*.15,transmittance*visibility);
  }
  vec3 waterLight(vec3 c, float eye) {
    vec3 d=vec3((at*2.-1.)*inverseLens,-1.);
    vec3 ray=normalize((vec4(d,0.)*viewMatrix).xyz);
    float dist=eye*length(d);
    // During a split view the optical centre can still be in the air.
    // Project the submerged part of the lens just below the nearest wave.
    float surfaceDistance=ray.y>0. ? max(.24,-cameraPosition.y)/ray.y : 1.e6;
    if(surfaceDistance<min(dist+25.,240.)) {
      // One Newton step against the local tangent. Limit the correction
      // at grazing angles where the ray can skim several wave crests.
      vec3 crossing=cameraPosition+surfaceDistance*ray;
      vec3 wave=seaState(crossing.xz,seconds);
      float rise=ray.y-dot(wave.yz,ray.xz);
      float correction=(wave.x-crossing.y)/max(max(.075,.6*ray.y),rise);
      surfaceDistance+=clamp(correction,-surfaceDistance*.65,14.);
    }
    float reach=min(dist,surfaceDistance);
    vec3 p=cameraPosition+ray*reach;
    vec3 sun=normalize(source);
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
    // At a grazing angle the lens sees both the moving underside and
    // the submerged pilings. Resolve their narrow overlap in world units
    // so the waterline never leaves a second, ruler-straight seam.
    float width=clamp(.015*dist,.15,1.7);
    float interfaceWeight=smoothstep(-width,width,(dist-surfaceDistance)*max(ray.y,.035));
    if(interfaceWeight<1.) {
      float attenuation=exp(min(0.,p.y)*.012);
      vec3 tint=mix(vec3(.45,.84,.96),vec3(.23,.48,.72),night);
      c*=tint*(.61+attenuation*.74);
      c+=aqua*(.07+.45*caustic)*attenuation*(.27+c);
    }
    if(interfaceWeight>0.) {
      // Snell's window. Outside the critical angle the underside mirrors
      // the ocean; waves bend the edge of the opening onto the sky.
      vec2 slope=seaState(p.xz,seconds).yz+seaRipples(p.xz,seconds);
      vec3 n=normalize(vec3(slope.x,-1.,slope.y));
      vec3 exitRay=refract(ray,n,1.333);
      float windowLight=smoothstep(.655,.748,-dot(ray,n));
      vec3 ceiling=reflectedBed(d*(reach/length(d)),reflect(ray,n),deep,marine);
      vec3 sky=cloudsAt(exitRay+vec3(.0001),source,1.65);
      float spark=pow(max(0.,dot(exitRay,sun)),92.);
      sky=sky*vec3(.46,.93,.97)+aqua*.29+spark*vec3(1.,.98,.78);
      float scatter=.046+.061*max(0.,dot(n.xz,sun.xz))+.018*caustic;
      c=mix(c,mix(ceiling+aqua*scatter,sky,windowLight),interfaceWeight);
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

/** Only the submerged view needs a second colour buffer. Blend it over
 * the dry canvas along a refracting meniscus while the lens crosses. */
export const waterline = `
  varying vec2 at;
  uniform sampler2D reef;
  uniform sampler2D refraction;
  uniform float seconds, immersion, night;
  void main() {
    float u=at.x;
    float t=seconds;
    float swell=.029*sin(10.*u+3.1*t)+.014*sin(25.*u-3.8*t)+.006*sin(56.*u+t);
    vec2 slip=texture2D(refraction,at*vec2(.34,.21)+t*vec2(.021,-.11)).gr-.35;
    float edge=immersion*1.24-.12+swell+.013*slip.x-at.y;
    float rim=exp(-abs(edge)*188.);
    float lens=exp(-abs(edge)*29.);
    vec2 offset=(slip*.026+vec2(.0,.026))*lens;
    vec3 c=texture2D(reef,clamp(at+offset,.0,1.)).rgb;
    vec3 glint=mix(vec3(.74,1.,1.),vec3(.17,.48,.74),night);
    c=c*(1.-.48*lens)+glint*(.55*rim+.095*lens*slip.y);
    gl_FragColor=vec4(c,smoothstep(-.015,.009,edge));
    #include <colorspace_fragment>
  }
`;
