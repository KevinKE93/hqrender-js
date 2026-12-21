// Incident light strengths are calibrated in diffuse units (radiance / pi).
// The optional response controls remain independent under either model.
export const physicalShader = `
#ifdef RESPONSE
#define SPEC_GAIN response.z
#define DIFF_GAIN response.y
#define REF_GAIN response.w
#else
#define SPEC_GAIN 1.
#define DIFF_GAIN 1.
#define REF_GAIN 1.
#endif
#ifdef CLEARCOAT
uniform vec2 coat;
#endif
#ifdef COOK_TORRANCE
// Hoist all view- and roughness-only Smith terms outside the light loop.
vec3 lobe(float r,float nv){
    float a=r*r;
    float k=(r+1.)*(r+1.)*.125;
    return vec3(a*a,k,.25/(nv*(1.-k)+k));
}
float ggx(vec3 p,float nh2,float nl){
    float d=(1.-nh2)+nh2*p.x;
    return (p.z*p.x)/(d*d*(nl*(1.-p.y)+p.y));
}
vec3 illuminate(vec3 n,vec3 v,vec3 l,float power,vec3 albedo,vec3 f0,vec3 shape
#ifdef CLEARCOAT
    ,vec3 top
#endif
){
    float nl=dot(n,l);
    if(nl<=0. || power<=0.) return vec3(0.);
    vec3 h=normalize(v+l);
    float nh=clamp(dot(n,h),0.,1.);
    float x=1.-clamp(dot(v,h),0.,1.);
    float edge=x*x*x*x*x;
    vec3 fresnel=f0+(1.-f0)*edge;
    vec3 rgb=(1.-fresnel)*albedo+fresnel*(ggx(shape,nh*nh,nl)*SPEC_GAIN);
#ifdef CLEARCOAT
    if(coat.x>0.){
        float layer=coat.x*(.04+.96*edge);
        rgb=mix(rgb,vec3(ggx(top,nh*nh,nl)*SPEC_GAIN),layer);
    }
#endif
    return rgb*(power*nl);
}
#endif
#if defined(GGX_IBL) && defined(ENVIRONMENT)
uniform float reflectionCompression;
// Optional photographic shoulder on bright specular IBL only, in linear RGB.
vec3 rollOffReflection(vec3 rgb){
    float y=dot(rgb,vec3(.2126,.7152,.0722));
    float excess=max(y-.055,0.);
    float roll=excess/(excess+.035);
    return rgb*(1.-reflectionCompression*roll*excess/max(y,.0001));
}
// Lazarov's analytic approximation to the split-sum BRDF lookup.
vec3 envBRDF(vec3 f0,float r,float nv){
    vec4 p=r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);
    float a=min(p.x*p.x,exp2(-9.28*nv))*p.x+p.y;
    vec2 ab=vec2(-1.04,1.04)*a+p.zw;
    return max(vec3(0.),f0*ab.x+ab.y);
}
#endif
`;
