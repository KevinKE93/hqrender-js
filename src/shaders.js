import { groundShader } from './ground.js';
import { physicalShader } from './pbr.js';
import { refractionShader } from './refraction.js';
import { environmentShader } from './environment.js';

export const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 texcoord;
#ifdef INSTANCING
layout(location=3) in mat3 instanceOrientation;
layout(location=6) in vec4 instancePose;
uniform bool instanced;
#endif
#ifdef SHADOWS
uniform mat4 shadowMatrix;
out vec3 lightPosition;
#endif
uniform mat3 orientation, view, lights;
uniform vec3 offset, eye;
uniform vec4 projection;
uniform float scale;
out vec3 N, V, localPos;
out vec2 st;
void main() {
    mat3 basis = orientation;
    vec4 pose = vec4(offset,scale);
#ifdef INSTANCING
    if(instanced){
        basis=instanceOrientation;
        pose=instancePose;
    }
#endif
    vec3 world = basis * (position * pose.w) + pose.xyz;
#ifdef SHADOWS
    lightPosition = (shadowMatrix * vec4(world,1.)).xyz*.5+.5;
#endif
    vec3 p = world - eye;
    vec3 c = view * p;
    gl_Position = vec4(c.xy * projection.xy, c.z * projection.z + projection.w, c.z);
    V = lights * -p;
    N = lights * (basis * normal);
    localPos = vec3(-position.z, position.xy);
    st = texcoord;
}`;

export const surface = `#version 300 es
precision highp float;
precision highp int;
in vec3 N;
in vec3 V;
in vec3 localPos;
in vec2 st;
uniform vec4 material, intensity;
#ifdef RESPONSE
// Indirect diffuse, total diffuse, direct specular, reflected environment.
uniform vec4 response;
#endif
uniform vec3 tint;
uniform float exposure, roughness;
uniform int kind;
uniform sampler2D albedo;
uniform bool mapped;
#ifdef ENVIRONMENT
${environmentShader}
uniform float environmentIntensity;
#endif
#ifdef SHADOWS
in vec3 lightPosition;
uniform highp sampler2DShadow shadowMap;
uniform vec2 shadowParams;
float keyVisibility(float cosine){
    vec3 p=lightPosition;
#ifdef LOCAL_SHADOW
    vec3 dist=abs(p-.5);
    float edge=max(max(dist.x,dist.y),dist.z);
    if(edge>=.5) return 1.;
    float strength=shadowParams.y*(1.-smoothstep(.39,.5,edge));
#else
    float strength=shadowParams.y;
#endif
    p.z-=shadowParams.x*(.12+.55*(1.-cosine));
    // Each lookup averages four depth comparisons. Rotate the four taps
    // about the centre to avoid axis-aligned edges at low map resolutions.
    vec3 d=shadowParams.x*vec3(.81,.31,0.);
    float lit=texture(shadowMap,p+vec3(d.x,d.y,0.))+texture(shadowMap,p-vec3(d.x,d.y,0.))
             +texture(shadowMap,p+vec3(d.y,-d.x,0.))+texture(shadowMap,p-vec3(d.y,-d.x,0.));
    return mix(1.,.25*lit,strength);
}
#endif
#ifdef MATERIAL_MAPS
uniform sampler2D normalMap, metallicRoughnessMap, occlusionMap, emissiveMap;
uniform vec2 mapFactors;
uniform vec3 emissive;
uniform int mapMask;

// -V is the position in the same lighting basis as N. Recover the UV axes
// from derivatives and retain the sign of mirrored texture islands.
vec3 detailNormal(vec3 n) {
    vec3 map=texture(normalMap,st).rgb*2.-1.;
    vec2 ux=dFdx(st), uy=dFdy(st);
    vec3 px=-dFdx(V), py=-dFdy(V);
    float det=ux.x*uy.y-ux.y*uy.x;
    vec3 t=px*uy.y-py*ux.y;
    t-=n*dot(t,n);
    float hand=dot(cross(n,t),py*ux.x-px*uy.x);
    if(abs(det)<=1e-6*length(ux)*length(uy) || abs(hand)<1e-28 || dot(t,t)<1e-28) return n;
    t=normalize(t)*sign(det);
    vec3 b=cross(n,t)*sign(hand);
    vec3 perturbed=(map.x*t+map.y*b)*mapFactors.x+map.z*n;
    return dot(perturbed,perturbed)>1e-12 ? normalize(perturbed) : n;
}
#endif
out vec4 pixel;

float strip(float x,float a,float b,float blur){
    return smoothstep(a-blur,a+blur,x)*(1.0-smoothstep(b-blur,b+blur,x));
}
float grain(vec2 p){
    uvec2 ij = uvec2(ivec2(floor(p)));
    uint h = ij.x * 36969u + ij.y * 18000u;
    h = (h ^ (h >> 16u)) * 2246822519u;
    return float(h & 1023u)/1023. - .5;
}
// Softboxes reflected in the case, polished screws and beveled hand edges.
vec3 studio(vec3 r,float rough){
    float a=r.y*.896+r.z*.444,b=r.z*.895-r.y*.446;
    float w=rough*.39+.008;
    vec3 light=vec3(.074,.086,.12)+vec3(.10,.12,.17)*(.5+.5*r.z);
    light+=vec3(1.86,1.97,2.19)*strip(a,.37,.71,w)*(.74+.26*r.z);
    light+=vec3(3.32,3.03,2.74)*strip(-a,.715,.81,w);
    light+=vec3(.98,.93,.89)*strip(-b,.28,.53,w);
    light+=vec3(2.8,3.05,3.5)*pow(abs(b),12.);
    light+=vec3(3.2,2.83,2.40)*strip(a,-.48,-.44,w*.5)*smoothstep(-.31,.37,b);
    light+=vec3(.60,.65,.78)*strip(b,.08,.6,w*1.5)*smoothstep(.09,.84,-r.x);
    light+=vec3(.54,.47,.44)*pow(max(r.x,0.),6.);
    return mix(light,vec3(.67,.70,.73),min(1.,rough*rough*2.8));
}
vec3 tone(vec3 x){
#ifdef FILMIC
    // Gently mix highlights towards neutral as the brightest channel rolls off.
    float peak=max(x.r,max(x.g,x.b));
    float y=dot(x,vec3(.2126,.7152,.0722));
    x=mix(x,vec3(y),.12*smoothstep(.32,2.1,peak));
    x=clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);
    return mix(x*12.92,1.055*pow(x,vec3(1./2.4))-.055,step(vec3(.0031308),x));
#else
    return pow(clamp(x*(2.25*x+.04)/(x*(2.12*x+.68)+.13),0.,1.),vec3(.45455));
#endif
}
${physicalShader}
${refractionShader}
void main(){
    vec3 n=normalize(N),v=normalize(V);
    vec4 c=material;
    if(mapped) c.rgb*=texture(albedo,st).rgb;
    float metal=c.a, rough=roughness;
    float ao=1.;
    vec3 emission=vec3(0.);
#ifdef MATERIAL_MAPS
    float face=dot(n,v)<0. ? -1. : 1.;
    if((mapMask & 2)!=0 && mapFactors.x!=0.) n=detailNormal(n);
    n*=face;
    if((mapMask & 4)!=0) {
        vec2 mr=texture(metallicRoughnessMap,st).bg;
        metal*=mr.x;
        rough*=mr.y;
    }
    if((mapMask & 8)!=0) ao=mix(1.,texture(occlusionMap,st).r,mapFactors.y);
    emission=emissive;
    if((mapMask & 16)!=0) emission*=texture(emissiveMap,st).rgb;
#else
    if(dot(n,v)<0.) n=-n;
#endif
#ifdef FINISHES
    vec2 p=localPos.yz+localPos.x*vec2(.231,.617);
    // Fade fine procedural marks near the sampling limit. Unfiltered lines
    // and grain would otherwise turn into moving moiré when orbiting.
    float footprint=max(fwidth(p.x),fwidth(p.y));
    float fleck=grain(p*35.)*(1.-smoothstep(.011,.045,footprint));
#endif
    float ndv=max(0.,dot(v,n)),f=pow(max(1.-ndv,0.),5.);
    vec3 refl=reflect(-v,n);
    float spread=min(.18,.11*length(fwidth(refl)));
    float blur=min(1.,rough+spread);
#ifdef ENVIRONMENT
    vec3 sky=sampleEnvironment(refl,blur)*environmentIntensity*intensity.w*ao;
#ifdef GGX_IBL
    vec3 ambient=sampleEnvironment(n,-1.)*environmentIntensity*ao;
#else
    vec3 ambient=.30*sampleEnvironment(n,1.)*environmentIntensity*ao;
#endif
#else
    vec3 sky=studio(refl,blur)*intensity.w*ao;
    vec3 ambient=vec3((.19+.085*n.z)*ao);
#endif
#ifdef RESPONSE
    sky*=response.w;
    ambient*=response.x;
#endif
    if(kind==4){
#ifdef LENS
        if(lens.x>1. && lens.z>0. && -localPos.x>lens.y && dot(n,lights*orientation[2])>.01){
            pixel=shadeLens(n,sky,ndv);
            return;
        }
#endif
        float panel=strip(refl.y*.91+refl.z*.41,-.58,-.22,.20);
        pixel=vec4(tone((.4+sky)*mix(vec3(.28,.5,.82),c.rgb,.22)*tint*exposure+emission*exposure),.028+panel*.055+.55*f);
        return;
    }
    vec3 base=c.rgb;
#ifdef FINISHES
    float lines=sin(44.*p.y+sin(4.*p.x))*(1.-smoothstep(.025,.09,fwidth(p.y)));
    if(kind==1){
        float band=cos(p.x*2.73);
        base*=(.87+.215*band+.038*fleck+.031*lines);
        sky*=.86+.245*band;
    }
    if(kind==2){
        float s=sin(1.055*p.x+.6*sin(.87*p.y));
        float t=sin(1.9*p.y+.54*cos(.7*p.x));
        float seam=smoothstep(.78,1.,max(s,t));
        base*=(.94+.30*fleck-.36*seam+.07*cos(.6*p.y+.4*sin(p.x)));
        n=normalize(n+vec3(0.,.05*(s+fleck),.05*(t+fleck)));
    }
    if(kind==3) base*=.89+.14*sin(29.*p.x+sin(23.*p.y))+.14*fleck;
    if(kind==9 || kind==10) base*=.98+.03*lines+.026*fleck;
#endif
    vec3 key=normalize(vec3(-.88,-.57,.85));
    vec3 side=normalize(vec3(.76,-.29,.67));
    vec3 rim=normalize(vec3(.25,.83,-.4));
    float mainLight=intensity.x;
#ifdef SHADOWS
    mainLight*=keyVisibility(clamp(dot(n,key),0.,1.));
#endif
#ifdef COOK_TORRANCE
#ifdef FINISHES
    // Keep deliberately stylised finishes on their established lighting path.
    if(kind==0 || kind==1 || kind==3 || kind==9 || kind==10){
#endif
        float r=clamp(rough,.045,1.);
        float nv=min(ndv,1.);
        vec3 shape=lobe(r,nv);
        vec3 f0=mix(vec3(.04),base,metal);
        vec3 albedo=base*((1.-metal)*DIFF_GAIN);
#ifdef CLEARCOAT
        float cr=max(.045,coat.y);
        vec3 top=lobe(cr,nv);
#define TOP_LAYER ,top
#else
#define TOP_LAYER
#endif
        vec3 direct=illuminate(n,v,key,1.24*mainLight,albedo,f0,shape TOP_LAYER)
                   +illuminate(n,v,side,1.04*intensity.y,albedo,f0,shape TOP_LAYER)
                   +illuminate(n,v,rim,.74*intensity.z,albedo,f0,shape TOP_LAYER);
#if defined(GGX_IBL) && defined(ENVIRONMENT)
        vec3 indirect=albedo*ambient*(1.-f0)+rollOffReflection(envBRDF(f0,r,nv)*sky);
#else
        vec3 indirect=albedo*ambient+(f0+f*(1.-f0))*sky;
#endif
#ifdef CLEARCOAT
        if(coat.x>0.){
            float topBlur=min(1.,cr+spread);
#ifdef ENVIRONMENT
            vec3 shine=sampleEnvironment(refl,topBlur)*environmentIntensity;
#else
            vec3 shine=studio(refl,topBlur);
#endif
            shine*=intensity.w*ao*REF_GAIN;
#if defined(GGX_IBL) && defined(ENVIRONMENT)
            shine=rollOffReflection(shine);
#endif
            indirect=mix(indirect,shine,coat.x*(.04+.96*f));
        }
#endif
        pixel=vec4(tone(max(direct+indirect,vec3(0.))*exposure*tint+emission*exposure),1.);
        return;
#ifdef FINISHES
    }
#endif
#endif
#if !defined(COOK_TORRANCE) || defined(FINISHES)
    float front=max(dot(n,key),0.)*mainLight,back=max(dot(n,side),0.)*intensity.y,edge=max(dot(n,rim),0.)*intensity.z;
    vec3 diff=base*(ambient+1.24*front+1.04*back+.74*edge);
    vec3 F=mix(vec3(.035),base,metal);
    F+=f*(1.-F);
#if defined(GGX_IBL) && defined(ENVIRONMENT)
    vec3 spec=rollOffReflection(envBRDF(mix(vec3(.04),base,metal),rough,ndv)*sky);
#else
    vec3 spec=F*sky;
#endif
    float power=mix(360.,28.,rough);
    float highlights=2.7*mainLight*pow(max(dot(n,normalize(key+v)),0.),power)
                    +1.9*intensity.y*pow(max(dot(n,normalize(side+v)),0.),power)
                    +2.2*intensity.z*pow(max(dot(n,normalize(rim+v)),0.),power);
#ifdef RESPONSE
    diff*=response.y;
    highlights*=response.z;
#endif
    vec3 rgb=spec+F*highlights+diff*(1.-metal);
#ifdef FINISHES
    if(kind==5)rgb=diff*1.20+spec*.34+base*.51;
#endif
    // Keep intermediate diffuse and specular values live to preserve rounding
    // across plain and patterned draws on drivers that contract instructions.
    if(kind==2)rgb=diff+spec*.33+highlights*.014;
#ifdef FINISHES
    if(kind==6)rgb=base*(1.05+.33*front);
    if(kind==7)rgb=base*(.82+sky*.87+highlights);
    if(kind==8)rgb=base*(.43+.84*sky+.65*ndv)+highlights*.27+f*vec3(.8,.27,.36);
    if(kind==11)rgb=base*(.25+.64*sky);
#endif
    vec3 outColor=tone(max(rgb,vec3(0.))*exposure*tint+emission*exposure);
#ifdef FINISHES
    if(kind==5)outColor=mix(outColor,vec3(1.,.985,.962),.29);
#endif
    pixel=vec4(outColor,1.);
#endif
}`;

export const quad = `#version 300 es
out vec2 uv;
void main() {
    uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    gl_Position=vec4(uv*2.-1.,0.,1.);
}`;

export const composite = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D art;
uniform sampler2D depth;
uniform vec2 planes;
uniform float aspect;
uniform vec4 backdrop;
uniform vec2 kernel;
uniform bool detail;
out vec4 pixel;
float distanceAt(vec2 p){
    float z=textureLod(depth,p,0.).r;
    return planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
}
#ifdef GROUND
${groundShader}
#endif
void main(){
    vec2 d=uv-vec2(.47,.59);
    d.x*=aspect*.92;
    vec3 bg=vec3(.009,.018,.036)+vec3(.151,.208,.256)*exp(-4.55*dot(d,d));
    bg+=vec3(.019,.026,.036)*exp(-26.*pow(abs(uv.y-.38*uv.x-.64),2.));
    vec4 paint=texelFetch(art,ivec2(gl_FragCoord.xy),0);
    if(backdrop.a>=0.) bg=backdrop.rgb;
    float alpha=backdrop.a==0. ? paint.a : 1.;
    vec3 color=paint.rgb+bg*(alpha-paint.a);
    if(detail&&paint.a>0.){
        float z=texelFetch(depth,ivec2(gl_FragCoord.xy),0).r;
        if(z>=1.) { pixel=vec4(clamp(color,0.,alpha),alpha); return; }
        float dist=planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
        // Opposite samples cancel the slope of a continuous, tilted surface.
        vec2 dp=vec2(1./aspect,1.)*kernel.x/dist;
        float occ=0.;
        for(int j=0;j<6;j++){
            float a=float(j)*2.40;
            float span=(.18+float(j)*.104)*kernel.y;
            vec2 t=vec2(cos(a),sin(a))*span*dp;
            float left=dist-distanceAt(uv-t),right=dist-distanceAt(uv+t);
            float slope=clamp(left/span,-1.,1.)+clamp(right/span,-1.,1.);
            float attenuation=1.-smoothstep(.34,2.45,max(left,right)/kernel.y);
            occ+=clamp(slope-.04,0.,1.)*attenuation;
        }
        color*=1.-occ*.065;
    }
#ifdef GROUND
    if(paint.a>.99) color=groundColor(color);
#endif
    pixel=vec4(clamp(color,0.,alpha),alpha);
}`;
