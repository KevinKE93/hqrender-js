// Positive view Z is forward. The ground plane in eye space satisfies
// dot(point, groundNormal) + (eye.y - planeY) = 0.
export const groundShader = `
uniform vec3 groundNormal;
uniform vec4 ground; // eye height, strength, maximum travel, focal length

vec3 groundColor(vec3 color){
    if(ground.x<=0. || ground.y<=0. || ground.z<=0.) return color;
    vec2 projection=ground.w*vec2(1./aspect,1.);
    vec3 viewRay=vec3((uv*2.-1.)/projection,1.);
    float slope=dot(viewRay,groundNormal);
    if(slope>=-.0001) return color;
    float z=distanceAt(uv);
    vec2 texel=1./vec2(textureSize(depth,0));
    // MSAA depth may come from a subpixel sample. Bound the height error
    // by its projected footprint, then rule out walls crossing the plane.
    float tolerance=1.25*z*texel.y/ground.w;
    if(z>=planes.y*.999 || abs(ground.x+slope*z)>tolerance) return color;
    vec2 offset=abs(groundNormal.x)>abs(groundNormal.y) ?
        vec2(2.*texel.x,0.) : vec2(0.,2.*texel.y);
    float stepY=dot(2.*offset/projection,groundNormal.xy);
    if(abs(ground.x+(slope+stepY)*distanceAt(uv+offset))>tolerance &&
       abs(ground.x+(slope-stepY)*distanceAt(uv-offset))>tolerance) return color;

    vec3 ray=reflect(normalize(viewRay),groundNormal);
    float rise=dot(ray,groundNormal);
    float start=2.*tolerance/rise;
    if(start>=ground.z) return color;
    float origin=-ground.x/slope;
    // Reproject origin + t * ray. Only the perspective divide varies.
    vec2 travel=.5*projection*(ray.xy-viewRay.xy*ray.z);
    float lo=start, hi=0., gap=0.;
    vec2 hit=uv;
    for(int i=1;i<=12;i++){
        float f=float(i)/12.;
        float t=mix(start,ground.z,f*f);
        float d=origin+t*ray.z;
        if(d<=planes.x || d>=planes.y) return color;
        vec2 p=uv+travel*(t/d);
        if(any(lessThan(p,vec2(0.))) || any(greaterThan(p,vec2(1.)))) return color;
        float delta=d-distanceAt(p);
        if(delta>=0.){
            hi=t;
            hit=p;
            gap=delta;
            break;
        }
        lo=t;
    }
    if(hi<=lo) return color;
    // Refine the first crossing. A jump across a foreground silhouette
    // leaves a large residual even after the bracket has converged.
    for(int i=0;i<4;i++){
        float t=.5*(lo+hi);
        float d=origin+t*ray.z;
        vec2 p=uv+travel*(t/d);
        float delta=d-distanceAt(p);
        if(delta>=0.){
            hi=t;
            hit=p;
            gap=delta;
        } else lo=t;
    }
    float thickness=max(4.*tolerance,.009*origin)+(hi-lo)*abs(ray.z);
    if(gap>=thickness || hi*rise<=3.*tolerance) return color;
    vec2 edge=min(hit,1.-hit);
    float fade=smoothstep(0.,.045,min(edge.x,edge.y));
    fade*=1.-smoothstep(.65*ground.z,ground.z,hi);
    fade*=1.-smoothstep(.6*thickness,thickness,gap);
    // Small vertical footprint breaks up hard stair steps on distant road markings.
    vec2 t=texel*vec2(.78,1.6);
    vec4 reflected=.4*textureLod(art,hit,0.)+.15*(
        textureLod(art,hit+t,0.)+textureLod(art,hit-t,0.)+
        textureLod(art,hit+vec2(t.x,-t.y),0.)+textureLod(art,hit+vec2(-t.x,t.y),0.));
    if(reflected.a<.99) return color;
    float grazing=1.-clamp(rise,0.,1.);
    float weight=ground.y*fade*(.25+.75*grazing*grazing);
    // Both inputs have already been display encoded.
    return sqrt(mix(color*color,reflected.rgb*reflected.rgb,weight));
}
`;
