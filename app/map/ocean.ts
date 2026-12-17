import { beamAt, HALF_LENGTH, SHIP_SCALE } from "../../lib/deck";
import { capillaryWaves, surfaceWaves } from "./swell";

// Both the overview and the walking camera sample the same height field.
// In exploration the grid travels with the camera, the waves with the wind.
export const oceanVertex = `
  uniform float elapsed;
  uniform sampler2D depths;
  uniform vec2 span;
  varying vec2 at;
  varying vec3 wave;
  ${surfaceWaves}
  void main() {
    at=position.xy*vec2(1.,-1.);
    wave=vec3(0.);
    if(!isOrthographic) {
      float range=length(at);
      at+=cameraPosition.xz;
      vec2 uv=at*(1.-1./vec2(textureSize(depths,0)))/span+.5;
      float depth=72.-85.*textureLod(depths,uv,0.).x;
      float shoal=.16+.84*smoothstep(-1.,15.,depth);
      wave=seaState(at,elapsed)*shoal*(1.-smoothstep(100.,390.,range));
    }
    gl_Position=projectionMatrix*viewMatrix*vec4(at.x,wave.x,at.y,1.);
  }
`;

export const oceanLight = `
  ${capillaryWaves}
  varying vec3 wave;
  uniform sampler2D caustics;
  uniform vec4 impact;
  uniform vec4 ship;
  uniform float splash;

  // The moving galleon is drawn after the opaque depth buffer. Sample
  // the same tapered cross sections as the physical hull at sea level.
  float waterlineDistance(vec2 point) {
    float along=dot(point,ship.zw);
    float across=abs(dot(point,vec2(-ship.w,ship.z)));
    float x=abs(along)/${(HALF_LENGTH*SHIP_SCALE).toFixed(3)};
    float taper=1.-x*x*x*x*(along>0.? .994 : .33);
    float beam=${(beamAt(0)*SHIP_SCALE).toFixed(3)}*taper;
    return max(abs(along)-${(HALF_LENGTH*SHIP_SCALE).toFixed(3)},across-beam*.936);
  }

  vec2 projectEye(vec3 point) {
    vec4 clip=projectionMatrix*vec4(point,1.);
    return clip.xy*.5/max(.001,clip.w)+.5;
  }
  float inView(vec2 uv) {
    vec2 edge=min(uv,1.-uv);
    return smoothstep(.0,.046,min(edge.x,edge.y));
  }
  vec3 oceanColor(float shelf) {
    vec3 surface=vec3(at.x,wave.x,at.y);
    vec3 eye=(viewMatrix*vec4(surface,1.)).xyz;
    vec3 view=normalize(cameraPosition-surface);
    float range=length(eye);
    float depth=max(0.,72.-85.*shelf+wave.x);
    vec2 screen=gl_FragCoord.xy/viewport;
    float gap=max(0.,eyeDistance(textureLod(distances,screen,0.).x)+eye.z);
    float local=1.-smoothstep(85.,350.,range);
    vec2 wind=vec2(-.049,-.078)*elapsed;
    vec2 gradient=wave.yz+seaRipples(at,elapsed);
    vec2 radial=at-impact.xz;
    float radius=length(radial);
    float age=elapsed-impact.w;
    float ring=radius-age*11.-2.;
    float wash=splash*exp(-abs(ring)*.55)*(1.-smoothstep(.0,1.42,age));
    gradient+=radial/max(.01,radius)*sin(ring*2.7)*wash*.28;
    vec3 n=normalize(vec3(-gradient.x,1.,-gradient.y));
    float facing=clamp(dot(n,view),0.,1.);
    vec3 light=normalize(source);
    vec3 reflected=reflect(-view,n);
    vec3 refracted=refract(-view,n,.7502);
    float fresnel=.0204+.9796*pow(1.-facing,5.);
    // The projected refracted sample must be behind the interface. In
    // particular, a foreground pier cannot be refracted through itself.
    float path=min(depth/max(.52,-refracted.y),gap*1.35);
    vec3 wetRay=mat3(viewMatrix)*refracted;
    vec2 uv=projectEye(eye+wetRay*min(26.,path));
    vec2 offset=uv-screen;
    uv=screen+offset*min(.93,.095/max(.001,length(offset)));
    float dz=eyeDistance(textureLod(distances,uv,0.).x);
    float valid=inView(uv)*smoothstep(.0,1.4,dz+eye.z);
    uv=mix(screen,uv,valid);
    vec4 floorColor=textureLod(coast,uv,.42+.61*(1.-local));
    float floorZ=eyeDistance(textureLod(distances,uv,0.).x);
    vec2 lens=vec2(projectionMatrix[0].x,projectionMatrix[1].y);
    vec3 bottomRay=vec3((uv*2.-1.+projectionMatrix[2].xy)/lens,-1.);
    vec3 bottom=cameraPosition+(vec4(bottomRay*floorZ,0.)*viewMatrix).xyz;
    float behind=smoothstep(.04,.82,wave.x-bottom.y)*(1.-smoothstep(115.,170.,floorZ+eye.z));
    float bedPath=length(bottom-surface);
    // Red light is absorbed closest to the surface. The sand, colonies
    // and caustics disappear with optical path length, even in a shoal.
    vec3 transmit=exp(-bedPath*vec3(.143,.064,.046))*behind*floorColor.a;
    vec2 sheet=(bottom.xz-bottom.y*light.xz/light.y)*.021;
    vec2 phase=vec2(.016,-.009)*elapsed;
    vec2 warped=sheet+.052*texture2D(caustics,sheet*.46+phase).gr;
    float lace=texture2D(caustics,warped+phase).r+texture2D(caustics,warped.yx*1.35-phase*.67).r;
    vec3 bed=floorColor.rgb*(.82+.6*lace*local);
    float shelfLight=exp(-.044*depth);
    vec3 volume=mix(vec3(.0018,.045,.099),vec3(.009,.337,.313),shelfLight);
    volume*=mix(vec3(1.),vec3(.34,.24,.43),night)*(.81+.22*dot(n,light)+.16*wave.x);
    vec3 color=mix(volume,bed,transmit);
    vec3 horizon=horizonColor(-view,source);
    vec3 sky=cloudsAt(reflected,source,1.7+1.6*(1.-local));
    // A downward-facing reflection hits the back of the next wave.
    sky=mix(volume*.74,sky,smoothstep(-.13,.14,reflected.y));
    vec3 mirror=sky;
    if(local>0.) {
      vec3 direction=mat3(viewMatrix)*reflected;
      vec3 hit;
      if(tracing) {
        hit=traceRay(eye+mat3(viewMatrix)*n*.14,direction,135.+range*.31,2.4);
      } else {
        // A cheap projected sample for the non-RT path. Check its world
        // height so the submerged floor can never reflect as a headland.
        vec2 sampleUV=projectEye(eye+direction*min(32.,3.+gap*.64));
        float z=eyeDistance(textureLod(distances,sampleUV,0.).x);
        vec3 ray=vec3((sampleUV*2.-1.+projectionMatrix[2].xy)/lens,-1.);
        float y=cameraPosition.y+(vec4(ray*z,0.)*viewMatrix).y;
        hit=vec3(sampleUV,inView(sampleUV)*smoothstep(.0,1.,y)*(1.-smoothstep(0.,18.,-eye.z-z)));
      }
      vec4 coastColor=textureLod(coast,hit.xy,1.2);
      mirror=mix(sky,coastColor.rgb,hit.z*local*coastColor.a);
      if(tracing && range<175.) {
        color*=1.-.61*travellerShade(eye,0);
        color+=lanternLight(eye,mat3(viewMatrix)*n,.55)*.12*(1.-smoothstep(115.,175.,range));
      }
    }
    color=mix(color,mirror,fresnel);
    // A microfacet sun glitter path. Broaden the lobe as the smallest
    // waves drop below a pixel, preserving light without distant sparks.
    float nh=max(0.,dot(n,normalize(view+light)));
    float rough=mix(.022,.0038,local);
    float lobe=rough/pow(1.+(rough-1.)*nh*nh,2.);
    vec3 sunColor=mix(vec3(1.,.79,.52),vec3(.31,.53,.9),night);
    color+=sunColor*min(3.,.012*lobe)*smoothstep(.0,.38,dot(n,light));
    // Shoaling fronts wrap around the depth contours. Contact foam
    // follows the actual depth buffer, including piles and overhangs.
    float patchiness=swell(at*.32+wind*3.);
    float foamGrain=swell(at*1.62+wind*8.+patchiness*2.)*.62+swell(at*4.-wind*12.)*.38;
    float front=sin(depth*1.05+elapsed*2.36+patchiness*4.);
    float breaker=smoothstep(.55,1.,front)*(1.-smoothstep(1.,10.,depth));
    float swash=1.-smoothstep(.0,1.2+patchiness*3.2,min(depth,gap));
    float crest=smoothstep(.72,1.23,wave.x)*smoothstep(.46,.86,patchiness);
    float bubbles=smoothstep(.42,.85,foamGrain+.29*patchiness);
    float foam=swash*(.25+bubbles*.87)+(.61*breaker+.45*crest+wash)*bubbles;
    vec2 delta=at-ship.xy;
    if(dot(delta,delta)<6400. && dot(ship.zw,ship.zw)>.5) {
      float hull=waterlineDistance(delta);
      float shadow=waterlineDistance(delta+light.xz*12./light.y);
      float shade=(1.-smoothstep(-2.,6.,shadow))*.36+(1.-smoothstep(.0,8.,hull))*.33;
      color*=1.-shade;
      // Short, broken amber reflections beneath the gunwale.
      float mirrorHull=waterlineDistance(delta+reflected.xz*min(21.,7./max(.1,reflected.y)));
      float weight=(1.-smoothstep(-.4,.9,mirrorHull))*smoothstep(.0,.2,reflected.y);
      color=mix(color,vec3(.096,.049,.027)*(.68+patchiness),weight*(.11+.72*fresnel)*(1.-.6*night));
      foam+=(1.-smoothstep(.16,1.3+1.6*foamGrain,hull))*(.15+.62*bubbles);
    }
    vec3 white=mix(vec3(.72,.91,.94),vec3(.1,.23,.38),night);
    color=mix(color,white,clamp(foam,0.,.97));
    return mix(color,horizon,smoothstep(540.,1950.,range));
  }
`;
