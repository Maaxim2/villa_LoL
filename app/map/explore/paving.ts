// Reconstruct the ground in world space so the puddles stay put as the
// camera moves. Most of the light comes from the four bridge lamps and
// the market. With ray tracing on, also reflect the visible architecture.
export const paving = `
  vec3 wetPaving(vec3 color, float eye) {
    vec3 pixel=vec3((at*2.-1.+projectionMatrix[2].xy)*inverseLens,-1.)*eye;
    vec3 ray=(vec4(pixel,0.)*viewMatrix).xyz;
    vec3 p=cameraPosition+ray;
    if(abs(p.y-6.)>.049 || abs(p.x)>43. || p.z>30. || ray.y>-.1) return color;
    vec2 uv=p.xz*vec2(.0042,.0061);
    vec2 grain=textureLod(refraction,uv*2.7,0.).gb-.5;
    float field=textureLod(refraction,uv+grain*.004,0.).g;
    field+=textureLod(refraction,uv*3.3,1.).g*.36+grain.y*.12;
    float damp=smoothstep(.57,.85,field);
    float wet=smoothstep(.75,.83,field);
    vec3 n=normalize(vec3(grain.x*.042,1.,grain.y*.086));
    vec3 reflected=reflect(normalize(ray),n);
    color*=.81+grain.y*.22+.33*field-.49*damp;
    if(reflected.y<.02) return color;
    vec2 slope=reflected.xz/reflected.y;
    vec2 lamps=p.xz+slope*6.41;
    float bridge=length(vec2(abs(lamps.x)-9.5,abs(lamps.y+21.)-9.)*vec2(1.,.51));
    vec2 market=p.xz+slope*10.9;
    float stall=length(vec2(market.x+30.88,abs(market.y-6.)-8.)*vec2(.51,1.));
    vec2 factory=p.xz+slope*8.6;
    float tanks=length(vec2(abs(factory.x)-26.,(factory.y+89.)*.39));
    vec3 light=vec3(.32,.68,.038)*exp(-bridge*.33)
      +vec3(.4,.1,.61)*exp(-stall*.31)+vec3(.14,.46,.085)*exp(-tanks*.12);
    float fresnel=pow(1.-clamp(reflected.y,0.,1.),3.);
    vec3 sky=vec3(.022,.095,.075)*(.39+fresnel);
    color+=light*(.036+.58*wet+.33*damp)+sky*(.16+.76*damp);
    if(tracing && damp>.12) {
      vec3 up=mat3(viewMatrix)*vec3(0.,1.,0.);
      vec3 hit=traceRay(pixel+up*.17,mat3(viewMatrix)*reflected,107.,2.);
      vec3 image=textureLod(terrain,hit.xy,2.4-wet).rgb;
      color=mix(color,image,hit.z*damp*(.19+.44*fresnel));
    }
    return color;
  }
`;
