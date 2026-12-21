import * as T from 'three';

// Same indexed buffers, pose, linear material values and Gallery environment in both viewers.
export function stillLife(){
 const turn=profile=>new T.LatheGeometry(profile.map(p=>new T.Vector2(...p)),160);
 const cyl=turn([[0,0],[.685,0],[.707,.003],[.724,.012],[.735,.028],[.74,.055],[.74,.12],[.74,1.86],[.74,1.933],[.735,1.953],[.724,1.969],[.707,1.978],[.685,1.981],[.58,1.981],[0,1.981]]);
 const cone=turn([[0,0],[.77,0],[.784,.002],[.795,.009],[.8,.018],[.8,.027],[.794,.045],[.743,.186],[.029,2.16],[.01,2.209],[.005,2.215],[0,2.217]]);
 const sphere=new T.SphereGeometry(.898,192,96);
 const xyz=[],norm=[],indices=[];
 const arc=[[-.001,7,0]];
 for(let i=0;i<=48;i++) {const a=i/48*Math.PI*.5;arc.push([2*(1-Math.cos(a)),-2.4-2*Math.sin(a),a])}
 arc.push([7,-4.4,Math.PI*.5]);
 for(const [i,[y,z,a]] of arc.entries()){
  for(const x of [-10,10]){xyz.push(x,y,z);norm.push(0,Math.cos(a),Math.sin(a))}
  if(i>0){const j=2*i;indices.push(j-2,j-1,j,j,j-1,j+1)}
 }
 const sweep=new T.BufferGeometry();sweep.setAttribute('position',new T.Float32BufferAttribute(xyz,3));sweep.setAttribute('normal',new T.Float32BufferAttribute(norm,3));sweep.setIndex(indices);
 const pose={pitch:14,yaw:0,roll:0,distance:9.35,target:[0,.93,0],fov:21};
 const coords=[[-1.916,0,-.13],[0,.898,.38],[1.86,0,-.10],[0,0,0]];
 const parts=[cyl,sphere,cone,sweep].map((g,i)=>{
  const indices=g.index.array;
  const n=g.getAttribute('normal').array;
  return {id:'obj'+i,material:'m'+i,position:coords[i],positions:g.getAttribute('position').array,normals:n,indices};
 });
 return {parts,pose,geometries:[cyl,sphere,cone,sweep]};
}

export function samples() {
  const m=(color,metalness,roughness)=>({color,metalness,roughness});
  const paint=m([.91,.026,.009],.21,.29);
  const gold=m([1,.66,.264],1,.15);
  const porcelain=m([.72,.74,.73],0,.19);
  const blue=m([.047,.152,.205],0,.675);
  return {
    mix:[blue,gold,porcelain], paint:[paint,paint,paint],
    metal:[m([.59,.645,.72],1,.365),m([.94,.49,.27],1,.22),m([.77,.8,.83],1,.08)],
    neutral:Array(3).fill(m([.41,.397,.37],0,.75)),
    coated:Array(3).fill({...paint,clearcoat:.82,clearcoatRoughness:.17}),
    rough:[.1,.36,.78].map(r=>m([.53,.63,.73],1,r)),
    gold:[gold,gold,gold],rotate:[gold,porcelain,blue],rotate2:[porcelain,blue,gold]
  };
}
