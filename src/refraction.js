// V and N are in the rotating lighting frame. Trace both interfaces in
// view space (+Z forward), with the rear plane perpendicular to local +Z.
export const refractionShader = `
#ifdef LENS
uniform highp sampler2D opaqueColor, opaqueDepth;
uniform mat3 view, lights, orientation;
uniform vec4 projection;
uniform float scale;
uniform vec4 lens; // IOR, local rear Z, thickness scale, transmission
uniform vec2 coating; // reflection multiplier, red-to-blue IOR spread

// Recover a scene-linear estimate from the already encoded opaque pass.
// Invert the rational curve (a*x^2+b*x)/(c*x^2+d*x+e) per channel.
// A clipped white sample maps to the onset of clipping, not the lost peak.
vec3 decodeLens(vec3 c){
#ifdef FILMIC
    vec3 y=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
    vec3 a=2.51-2.43*y, b=.03-.59*y;
    vec3 x=(sqrt(b*b+.56*a*y)-b)/max(2.*a,.0001);
    // Undo the small neutral mix in tone() before tone mapping the result.
    float peak=max(x.r,max(x.g,x.b));
    float luma=dot(x,vec3(.2126,.7152,.0722));
    float gray=.12*smoothstep(.32,2.1,peak);
    gray=.12*smoothstep(.32,2.1,(peak-luma*gray)/(1.-gray));
    return max((x-luma*gray)/(1.-gray),vec3(0.));
#else
    vec3 y=pow(c,vec3(2.2));
    vec3 a=2.25-2.12*y, b=.04-.68*y;
    return (sqrt(b*b+.52*a*y)-b)/(2.*a);
#endif
}
float sceneZ(float depth){
    return projection.w/(2.*depth-1.-projection.z);
}
vec4 throughLens(vec3 p,vec3 incident,vec3 normal,vec3 axis,float thickness,
                 float eta,float z,vec3 mirror){
    vec3 inside=refract(incident,normal,1./eta);
    float approach=-dot(inside,axis);
    if(approach<=.001) return vec4(0.);
    vec3 exitPoint=p+inside*(thickness/approach);
    vec3 ray=refract(inside,axis,eta);
    if(dot(ray,ray)<.5) return vec4(tone(mirror),1.); // total internal reflection
    if(ray.z<=.001) return vec4(0.);
    // Refine against opaque depth once. Reject foreground and off-screen hits.
    vec2 q;
    float minZ=exitPoint.z-.00001*p.z;
    if(z<minZ) return vec4(0.);
    for(int i=0;i<2;i++){
        vec3 hit=exitPoint+ray*((z-exitPoint.z)/ray.z);
        q=.5+.5*projection.xy*hit.xy/hit.z;
        if(any(lessThan(q,vec2(0.)))||any(greaterThan(q,vec2(1.)))) return vec4(0.);
        float depth=textureLod(opaqueDepth,q,0.).r;
        z=sceneZ(depth);
        if(depth>=1. || z<minZ) return vec4(0.);
    }
    vec4 sampleColor=textureLod(opaqueColor,q,0.);
    // The resolve contains premultiplied coverage at silhouettes.
    return vec4(sampleColor.rgb/max(sampleColor.a,.75),smoothstep(.75,1.,sampleColor.a));
}
vec4 shadeLens(vec3 normal,vec3 sky,float ndv){
    float f0=(lens.x-1.)/(lens.x+1.);
    float F=clamp(coating.x*mix(f0*f0,1.,pow(1.-clamp(ndv,0.,1.),5.)),0.,1.);
    vec3 mirror=sky*tint*exposure;
    ivec2 coord=ivec2(gl_FragCoord.xy);
    vec4 original=texelFetch(opaqueColor,coord,0);
    // The background is composed later. Preserve it and partially covered
    // MSAA samples with the renderer's normal straight-alpha blend.
    if(original.a<1.){
        float alpha=1.-(1.-F)*lens.w;
        return vec4(tone(mirror)*(F/max(alpha,.00001)),alpha);
    }
    mat3 toView=view*transpose(lights);
    vec3 p=toView*(-V),axis=view*orientation[2],n=toView*normal;
    vec3 incident=normalize(p);
    float thickness=(-localPos.x-lens.y)*scale*lens.z;
    float z=sceneZ(texelFetch(opaqueDepth,coord,0).r);
    vec4 hit=throughLens(p,incident,n,axis,thickness,lens.x,z,mirror);
    vec3 transmitted=mix(original.rgb,hit.rgb,hit.a);
    if(coating.y>0. && hit.a>0.){
        // A missing side ray falls back to the central sample, avoiding
        // coloured seams where one wavelength crosses the edge of the frame.
        float red=max(1.,lens.x-.5*coating.y),blue=min(3.,lens.x+.5*coating.y);
        vec4 r=throughLens(p,incident,n,axis,thickness,red,z,mirror);
        vec4 b=throughLens(p,incident,n,axis,thickness,blue,z,mirror);
        transmitted.r=mix(transmitted.r,r.r,r.a*hit.a);
        transmitted.b=mix(transmitted.b,b.b,b.a*hit.a);
    }
    // Preserve HDR reflections until Fresnel weighting has taken place.
    vec3 linear=mix(decodeLens(transmitted)*lens.w,mirror,F);
    return vec4(tone(linear),1.);
}
#endif
`;
