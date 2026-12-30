// Salt Creek. Primary, contact, direct visibility and reflection rays all
// traverse the same packed, depth-first BVH. World units are metres.
struct Item { center:vec4f, halfsize:vec4f, inverse:vec4f, paint:vec4f }
struct Node { low:vec3f, skip:u32, high:vec3f, leaf:u32 }
struct Camera { eye:vec4f, forward:vec4f, right:vec4f, up:vec4f, tile:vec4f }
struct Hit { t:f32, id:u32 }
@group(0) @binding(0) var<storage,read> solids:array<Item>;
@group(0) @binding(1) var<storage,read> bvh:array<Node>;
@group(0) @binding(2) var<storage,read> lights:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> pixels:array<u32>;
@group(0) @binding(4) var<uniform> cam:Camera;
const none=0xffffffffu;
const far=500.0;
const tau=6.2831853;
var<private> seed:u32;
fn rand()->f32 {
 seed=seed*747796405u+2891336453u;
 let word=((seed>>((seed>>28u)+4u))^seed)*277803737u;
 return f32((word>>22u)^word)*2.3283064e-10;
}
fn random_unit()->vec3f{
 let phi=rand()*tau;
 let y=rand()*2.-1.;
 let r=sqrt(max(0.,1.-y*y));
 return vec3f(cos(phi)*r,y,sin(phi)*r);
}
fn hash(p:vec3f)->f32 {
 var q=fract(p*vec3f(.1031,.1030,.0973));
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
fn noise(p:vec2f)->f32{
 let a=floor(p);var f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(vec3f(a,1.)),hash(vec3f(a+vec2f(1,0),1.)),f.x),
   mix(hash(vec3f(a+vec2f(0,1),1.)),hash(vec3f(a+1.,1.)),f.x),f.y);
}
fn rotate(q:vec4f,v:vec3f)->vec3f{return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
fn reciprocal(d:vec3f)->vec3f {return 1./select(d,vec3f(1.e-8),abs(d)<vec3f(1.e-8));}
fn mx(v:vec3f)->f32{return max(v.x,max(v.y,v.z));}
fn mn(v:vec3f)->f32{return min(v.x,min(v.y,v.z));}
fn interval(lo:vec3f,hi:vec3f,o:vec3f,iv:vec3f)->vec2f{
 let t0=(lo-o)*iv;let t1=(hi-o)*iv;
 return vec2f(mx(min(t0,t1)),mn(max(t0,t1)));
}
struct Vertex { p:vec3f, oct:u32 }
struct Triangle { a:Vertex,b:Vertex,c:Vertex }
@group(0) @binding(8) var<storage,read> mesh:array<Triangle>;
fn unpack_normal(encoded:u32)->vec3f{
 let v=unpack2x16snorm(encoded);
 let z=1.-abs(v.x)-abs(v.y);
 let xy=select(v,(1.-abs(v.yx))*select(vec2f(-1.),vec2f(1.),v>=vec2f(0.)),z<0.);
 return normalize(vec3f(xy,z));
}
fn mesh_normal(t:Triangle,point:vec3f)->vec3f{
 let e=t.b.p-t.a.p;let f=t.c.p-t.a.p;let g=point-t.a.p;
 let area=cross(e,f);let weight=area/dot(area,area);
 let b=dot(cross(g,f),weight);let c=dot(cross(e,g),weight);
 return normalize(unpack_normal(t.a.oct)*(1.-b-c)+unpack_normal(t.b.oct)*b+unpack_normal(t.c.oct)*c);
}
// Two-sided Moller-Trumbore. Cloth and thin glass are open surfaces.
fn mesh_time(t:Triangle,o:vec3f,d:vec3f)->f32{
 let e=t.b.p-t.a.p;let f=t.c.p-t.a.p;let g=o-t.a.p;
 let h=cross(d,f);let det=dot(e,h);
 if abs(det)<1.e-10{return far;}
 let u=dot(g,h)/det;let q=cross(g,e);
 let v=dot(d,q)/det;let dist=dot(f,q)/det;
 if min(u,v)< -.00001 || u+v>1.00001 || dist<.00015{return far;}
 return dist;
}
fn hit_time(s:Item,o:vec3f,d:vec3f)->f32{
 if s.center.w==3.{return mesh_time(mesh[u32(s.halfsize.w)],o,d);}
 let p=rotate(s.inverse,o-s.center.xyz);
 let v=rotate(s.inverse,d);
 let h=s.halfsize.xyz;
 var t=interval(-h,h,p,reciprocal(v));
 if t.y<max(t.x,.00015){return far;}
 if s.center.w>0.5{
  let a=p/h;let b=v/h;
  let axes=select(vec3f(1.),vec3f(1,0,1),s.center.w<1.5);
  let aa=dot(b*axes,b);
  let bb=dot(a*axes,b);
  let cc=dot(a*axes,a)-1.;
  let disc=bb*bb-aa*cc;
  if disc<0.|| (aa<1.e-10 && cc>0.){return far;}
  if aa>1.e-10{
   let root=sqrt(disc);
   t=vec2f(max(t.x,(-bb-root)/aa),min(t.y,(-bb+root)/aa));
  }
 }
 if t.y<max(.00015,t.x){return far;}
 return select(t.y,t.x,t.x>.00015);
}
// Secondary visibility rays traverse glass and lamp chimneys.
fn trace(o:vec3f,d:vec3f,limit:f32,shadow:bool)->Hit{
 return intersect(o,d,limit,shadow,false);
}
fn intersect(o:vec3f,d:vec3f,limit:f32,shadow:bool,glass:bool)->Hit{
 var best=Hit(limit,none);
 let iv=reciprocal(d);
 var i=0u;
 let end=arrayLength(&bvh);
 while i<end{
  let n=bvh[i];
  let times=interval(n.low,n.high,o,iv);
  if times.y<max(0.,times.x)||times.x>best.t {i=n.skip;continue;}
  i++;
  if n.leaf==0u{continue;}
  let id=n.leaf-1u;
  let s=solids[id];
  if s.paint.w==4. && (!glass ||cam.up.w!=3.){continue;}
  if !glass && s.paint.w==8.{continue;}
  if shadow && s.paint.w==3.{continue;}
  let t=hit_time(s,o,d);
  if t<best.t{
   if s.paint.w==20.{
    // A twig carries a loose spray of leaves. Evaluate the same cutout
    // at world scale for visibility, shadow, reflection and probe rays.
    let pos=o+t*d;
    let q=pos.xz+pos.y*vec2f(.83,-.71);
    let clump=noise(q*5.7)*.32+noise((pos.xy-pos.z*.47)*12.)*.26+noise(q*32.)*.42;
    let edge=abs(dot(normalize(pos-s.center.xyz),d));
    if clump<.644-.15*edge{continue;}
   }
   if s.paint.w==18.{
    // Use the same sparse leaf mask for camera and shadow rays.
    let pos=o+t*d;
    let q=pos.xz+pos.y*vec2f(.57,-.64);
    let density=noise(q*16.)*.67+noise(q*68.)*.33;
    let facing=abs(dot(normalize(pos-s.center.xyz),d));
    if density<.64-.21*facing{continue;}
   }
   best=Hit(t,id);if shadow{return best;}
  }
 }
 return best;
}
fn normal(s:Item,p:vec3f)->vec3f{
 if s.center.w==3.{return mesh_normal(mesh[u32(s.halfsize.w)],p+s.center.xyz);}
 let u=p/s.halfsize.xyz;
 let a=abs(u);
 var n=vec3f(0.);
 if s.center.w==0.{
  if a.x>=max(a.y,a.z){n.x=sign(u.x);}
  else if a.y>=a.z{n.y=sign(u.y);}
  else{n.z=sign(u.z);}
 }else if s.center.w==1. {
  n=select(vec3f(u.x,0.,u.z),vec3f(0.,sign(u.y),0.),a.y>.999);
 }else{n=u/s.halfsize.xyz;}
 return normalize(rotate(s.inverse*vec4f(-1,-1,-1,1),n));
}
// Round the shading normal at milled edges while keeping visibility rays
// on the geometric face. Radius is limited by the thinnest dimension.
fn finish(s:Item,p:vec3f,n:vec3f)->vec3f{
 let h=s.halfsize.xyz;
 let r=min(mn(h)*.42,select(.008,.014,s.paint.w==7.));
 var q=rotate(s.inverse,n);
 if s.center.w==0.{
  let inset=h-r;
  q=normalize(p-clamp(p,-inset,inset));
 }else if s.center.w==1.{
  let v=max(vec2f(length(p.xz),abs(p.y))-h.xy+r,vec2f(0.));
  let side=p.xz/max(.00001,length(p.xz));
  q=normalize(vec3f(side.x*v.x,sign(p.y)*v.y,side.y*v.x));
 }
 let world=rotate(s.inverse*vec4f(-1,-1,-1,1),q);
 return select(world,-world,dot(world,n)<0.);
}
@group(0) @binding(6) var tiles:texture_2d_array<f32>;
@group(0) @binding(7) var repeat_filter:sampler;
struct Surface { tint:vec3f, normal:vec3f, rough:f32 }
// Explicit footprint for compute rays. Slopes are filtered before normalizing.
fn tile(uv:vec2f,layer:i32,foot:f32)->vec4f{
 return textureSampleLevel(tiles,repeat_filter,uv,layer,max(0.,log2(512.*foot)));
}
fn surface(s:Item,p:vec3f,n:vec3f,foot:f32)->Surface{
 let kind=s.paint.w;
 var c=s.paint.xyz;
 var rough=select(.49,.127,kind==4.||kind==5.);
 var bump=vec2f(0.);
 let h=s.halfsize.xyz;
 let ln=rotate(s.inverse,n);
 let a=abs(ln);
 let x=vec3f(1.,0.,0.);let y=x.zxy;let z=x.yzx;
 var u=x;var v=z;
 if a.x>=max(a.y,a.z){u=z;v=y;}
 else if a.z>a.y{v=y;}
 if dot(h,v)>dot(h,u){let swap=u;u=v;v=swap;}
 let uv=vec2f(dot(u,p),dot(v,p));
 let key=hash(vec3f(s.halfsize.w,3.,1.));
 let offset=vec2f(key,fract(19.*key));
 if kind==1. || kind==7. || kind==9. || kind==10.{
  // Keep floorboards within one plank of the rough timber scan. Varnished
  // grain runs vertically in its source and must follow the long local axis.
  let world=s.center.xyz+rotate(s.inverse*vec4f(-1,-1,-1,1),p);
  let outside=s.center.z< -.044 || s.center.x>12.83;
  let floorboard=kind==10.;
  let plank=vec2f(uv.x*.59+key,uv.y*.093/max(.03,2.*dot(h,v))+.11+floor(key*8.)*.106);
  let st=select(uv.yx*vec2f(1.21,.79)+offset,plank,floorboard);
  let wood=tile(st,select(3,0,floorboard),foot);
  let detail=tile(st,select(6,4,floorboard),foot).xyz*2.-1.;
  let relative=wood.rgb/select(vec3f(.054,.013,.004),vec3f(.139,.057,.026),floorboard);
  let age=tile(uv*1.35+offset,1,foot*1.35);
  let edge=h-abs(p);
  let bevel=max(min(edge.x,edge.y),min(max(edge.x,edge.y),edge.z));
  let exposed=select(0.,1.-smoothstep(.0,.016,bevel),s.center.w==0.);
  let wear=smoothstep(.51,.84,1.-age.r+exposed*.24);
  let grain=clamp(relative.r,.24,2.1);
  let modulation=mix(vec3f(grain),clamp(relative,vec3f(.29),vec3f(1.96)),.19);
  c*=mix(vec3f(1.),modulation,select(.68,.46,floorboard))*(.79+.33*key);
  bump=select(detail.yx*3.2,detail.xy*1.58,floorboard);
  rough=clamp(wood.a+.154,.19,.68);
  if kind==9.{
   // A worn coat of paint exposes grey timber along edges and flakes.
   let flakes=tile(uv*vec2f(2.,6.)+offset,1,foot*3.);
   let thin=smoothstep(.62,.89,1.-flakes.r*.72-age.r*.28+exposed*.26);
   c=mix(s.paint.rgb*(.82+.31*grain),vec3f(.31,.205,.127)*grain,thin);
   c*=.61+.36*age.r+.22*key;
   bump=.58*bump+.14*(flakes.gb-.5);
  }else if kind==7.{
   c*=.86+age.r*.26;
   bump*=.24;
   rough=.047+.41*wood.a+.11*wear;
   if n.y>.9{
    // Partial glass rings and fine scuffs break up reflections in the varnish.
    let q=world.xz;
    let dist=min(abs(length(q-vec2f(2.731,5.482))-.042),
                 abs(length(q-vec2f(2.599,5.046))-.037));
    let ring=(1.-smoothstep(.001,.004+min(foot,.005),dist))*
              smoothstep(.22,.69,noise(q*61.));
    let scuff=smoothstep(.68,.94,noise(vec2f(uv.x*16.,(uv.y+.19*uv.x)*370.)+offset));
    let mark=(ring*.69+scuff*.49)*(1.-smoothstep(.002,.012,foot));
    c=mix(c,vec3f(.43,.22,.08),mark*.62);
    rough=clamp(rough+.32*mark+.071*age.r,.055,.75);
    bump+=vec2f(.021,-.093)*mark;
   }
  }else if kind==10.{
   let nails=length(vec2f(abs(uv.x)-dot(h,u)+.035,abs(uv.y)-dot(h,v)+.025));
   c=mix(c,vec3f(.043,.031,.025),1.-smoothstep(.003,.008,nails));
   c*=.68+.45*age.r;
   rough=.044+.81*wood.a+.079*age.a;
   if !outside && n.y>.8{
    // Traffic between the entry and the bar polishes the middle of boards.
    let aisle=abs(length(world.xz-vec2f(9.7,6.9))-6.32);
    let tread=(1.-smoothstep(.28,1.39,aisle+.36*(age.r-.5)))*select(.25,1.,world.y<1.1);
    let dirt=smoothstep(.19,.77,noise(world.xz*1.58)+.51*age.r-.21);
    c*=.78+.36*age.r+.22*tread-.17*dirt;
    c=mix(c,vec3f(.29,.168,.082),.22*dirt*(1.-tread));
    rough=clamp(rough-.112*tread+.132*dirt,.16,.94);
   }
  }
  c=mix(c,vec3f(.43,.242,.117)*grain,wear*exposed*.73);
  // Broad rain stains align across adjacent boards, while splits, peeling
  // paint, and abrasion follow each board's own grain and sawn edges.
  if outside{
   let wall=vec2f(world.x+world.z,world.y);
   let runs=noise(wall*vec2f(3.6,.48))*.57+noise(wall*vec2f(17.,.91))*.43;
   let grain_uv=uv*vec2f(2.3,57.)+offset;
   let split=noise(grain_uv+age.r*.7);
   let stain=smoothstep(.35,.87,runs+.17*(key-.5));
   let base=1.-smoothstep(.05,1.1,world.y+age.r*.32);
   let bare=vec3f(.242,.165,.102)*(.34+.89*grain)*(.61+.63*split);
   let scar=smoothstep(.61,.89,split*.51+age.r*.49+exposed*.18);
   let gray=vec3f(.213,.177,.134)*(.56+.43*grain);
   if kind==9.{
    let loss=smoothstep(.52,.79,.42*split+.28*age.r+.30*stain+exposed*.23+base*.24);
    c=mix(c,mix(bare,gray,stain),loss*.86);
    c*=.95+.26*key-.26*stain;
   }else{
    c=mix(c,gray,.15+.37*stain+.25*scar);
    c*=.74+.38*split;
   }
   c*=1.-.39*base-.13*scar;
   rough=clamp(rough+.16+.21*stain,.43,.94);
   bump+=vec2f(0.,split-.5)*.27;
  }
  if s.center.w==0.{c*=.42+.58*smoothstep(.0,select(.003,.006,outside),bevel);}
 }else if kind==20.{
  let leaf=tile((p.xz+p.y)*2.8,1,foot*2.8);
  let variation=noise((p.xy+p.z*.65)*18.);
  c*=(.22+leaf.r)*(.85+.19*p.y/h.y)*(.45+variation);
  bump=(leaf.gb-.5)*2.6+vec2f(variation-.5,noise(p.zy*17.)-.5);
  rough=.78;
 }else if kind==21.{
  let bark=vec2f(p.x+p.z,p.y*.11);
  let ridges=noise(bark*36.)+.43*noise(bark*95.);
  c*=.38+.91*smoothstep(.32,.91,ridges);
  bump=vec2f(ridges-.69,.03)*.68;
  rough=.91;
 }else if kind==18.{
  let leaf=tile((p.xz+p.y)*3.,1,foot);
  c*=(.26+.81*leaf.r)*(.54+.42*(p.y/h.y));
  bump=(leaf.gb-.5)*1.12;
 }else if kind==11.{
  // Flocked paper above the dado, registered across adjacent wall panels.
  let world=s.center.xyz+rotate(s.inverse*vec4f(-1,-1,-1,1),p);
  let paper=vec2f(world.x+world.z,world.y);
  let t=paper*vec2f(3.7,2.8)*tau;
  let leaf=abs(sin(t.x+.46*sin(t.y*2.)))*abs(cos(t.y));
  let stripe=smoothstep(.93,1.,cos(t.x*2.));
  let stain=tile(paper*.68,1,foot).r;
  c*=vec3f(.91,.98,.95)*(.75+.36*stain-.31*smoothstep(.58,.84,leaf)-stripe*.12);
 }else if kind==12.{
  // Gilt border and nap on the card cloth.
  let r=length(p.xz);
  let grain=tile(p.xz*3.,1,foot*3.);
  let border=min(abs(r-.591),abs(r-.603));
  c=mix(c*(.71+.56*grain.r),vec3f(.68,.43,.133),1.-smoothstep(.001,.004,border));
  bump=(grain.gb-.5)*.32;
  rough=.78;
 }else if kind==13.{
  // Diamond print on the card backs.
  let q=p.xz*vec2f(146.,106.)*tau;
  let crest=length(p.xz*vec2f(125.,86.));
  c=mix(c,vec3f(.93,.73,.46),.67*smoothstep(.72,.96,cos(q.x)*cos(q.y)));
  if crest<.79 || abs(crest-1.)<.095 {c=vec3f(.92,.69,.41);}
 }else if kind==14.{
  // Wrapped letterpress rye label. The type follows the cylinder.
  let arc=fract((-atan2(p.z,p.x)-.8)*2./tau+.5)-.5;
  let t=vec2f(arc,p.y/.076);
  let a=abs(t);
  let ink=vec3f(.032,.007,.002);
  c*=.46+tile(t*.64,1,foot*12.).r*.57;
  if a.x>.384{c=vec3f(.061,.018,.004);}
  if abs(a.y-.434)<.022 || abs(a.y-.37)<.009 || abs(a.x-.34)<.014{c=ink;}
  let r=length(t*vec2f(3.16,3.39));
  if r<1. || abs(r-1.08)<.028{c=ink;}
  let g=vec2f((t.x+.239)*18.8,(.154-t.y)*16.);
  if all(g>=vec2f(0.))&&all(g<vec2f(9.,5.)){
   // R Y E in nine columns, top row first.
   let row=array<u32,5>(0x1afu,0x16cu,0x197u,0x154u,0x157u);
   let bits=row[u32(g.y)];
   if (bits&(256u>>u32(g.x)))!=0u{c=vec3f(.58,.389,.176);}
  }
  if a.x+a.y<.289&&a.y>.191{c=vec3f(.55,.352,.117);}
  let rule=abs(a.y-.262-.048*cos(t.x*8.));
  if (rule<.009||abs(rule-.029)<.005)&&a.x<.29{c=vec3f(.44,.21,.059);}
  if abs(a.y-.4)<.011&&cos(117.*t.x)>.0{c=ink;}
  if abs(a.x-.3)+abs(a.y-.31)<.043{c=ink;}
  if abs(a.x-.3)+abs(a.y-.31)<.022{c=vec3f(.53,.268,.094);}
 }else if kind==15.{
  let tarnish=tile(uv*.88,1,foot).r;
  c=vec3f(.81,.71,.52)*(.24+.76*smoothstep(.14,.55,tarnish));
  rough=.062;
 }else if kind==2.{
  let metal_uv=select(uv+offset,(p+s.center.xyz).xy+(p.z+s.center.z)*vec2f(.51,.73),s.center.w==3.);
  let oxide=tile(metal_uv*5.3,1,foot*5.3);
  let brass=c.x>.32;
  let pit=1.-smoothstep(.161,.369,oxide.r);
  c=mix(c*(.39+.87*oxide.r),select(vec3f(.091,.038,.012),vec3f(.059,.096,.062),brass),pit*.48);
  rough=select(.31,.071,brass)+oxide.a*.235+pit*.12;
  bump=(oxide.gb-.5)*select(.28,.092,brass);
 }else if kind==22.{
  let stone=tile((p.xy+p.z)*4.+offset,2,foot*4.);
  c*=(.38+1.62*stone.r);
  rough=.83;
  bump=(stone.gb-.25)*1.5;
 }else if kind==6.{
  // Continue the same soil texture across triangles and the flat lots.
  let g=(s.center.xyz+p).xz;
  let variation=noise(g*.42);
  let patches=noise(g*1.73);
  let warp=vec2f(noise(g*.75),noise(g*.53+4.))*.083;
  let st=g*.268+warp;
  let earth=tile(st,2,foot*.079);
  let gravel=tile(g.yx*.61-warp,2,foot*.36);
  let slope=tile(st,5,foot*.079).xy*2.-1.;
  let grit=tile(g.yx*.61-warp,5,foot*.36).yx*2.-1.;
  let mix_stones=smoothstep(.18,.83,patches*.68+variation*.32);
  let road=g.y+6.8+sin(g.x*.27)*.28-sin(g.x*.93)*.064;
  let crumb=(noise(g*7.)-.5)*.064;
  let rut=min(abs(abs(road)-.76),abs(abs(road-.48)-.76))+crumb;
  let packed=(1.-smoothstep(.038,.152,rut))*smoothstep(-14.,-10.,g.x)*(1.-smoothstep(22.,26.,g.x));
  let lane=1.-smoothstep(1.45,2.4,abs(road-.23)+variation*.44);
  let clay=smoothstep(.27,.79,.34*patches+.66*variation);
  let wet=packed*(.55+.45*smoothstep(.17,.72,noise(g*.63)));
  let dust=mix(vec3f(.65,.63,.65),vec3f(1.14,1.24,1.39),clay);
  let fine=mix(earth.rgb,gravel.rgb,mix_stones*.57);
  c=fine*dust*(.79+.36*noise(g*.15))*(1.-.16*lane);
  c=mix(c,c*vec3f(.48,.39,.33),wet);
  let grit_mask=noise(g*22.);
  c*=.61+.64*grit_mask+.16*noise(g*6.);
  c*=1.-.26*packed;
  rough=mix(clamp(earth.a+.1,.58,.99),.38,wet);
  // Terrain UVs always follow XZ, including the steeper wheel banks.
  u=x;v=z;
  bump=(slope*1.32+grit*.73*mix_stones)*(1.-.55*packed);
  let range=smoothstep(13.,57.,length(g-vec2f(6.,0.)));
  let pasture=vec3f(.245,.172,.087)*(.31+noise(g*.138)+noise(g*.88)*.52);
  c=mix(c,pasture,range*.72);
 }else if s.paint.w==0.{c*=.83+.29*noise(vec2f(p.x+p.z,p.y+p.z)*159.);}
 let tangent=u*bump.x+v*bump.y;
 let norm=normalize(ln+tangent-ln*dot(tangent,ln));
 return Surface(c,rotate(s.inverse*vec4f(-1,-1,-1,1),norm),rough);
}
@group(0) @binding(9) var environment:texture_2d<f32>;
fn sky(d:vec3f,night:bool)->vec3f{
 if night{return vec3f(.026,.041,.079);}
 let sun=solar();
 // Align the panorama's bright disk in azimuth with the camera's sun.
 let azimuth=atan2(d.z*sun.x-d.x*sun.z,d.x*sun.x+d.z*sun.z);
 let uv=vec2f(.60034+azimuth/tau,clamp(.509-asin(clamp(d.y,-1.,1.))*2./tau,.001,.999));
 let color=textureSampleLevel(environment,repeat_filter,uv,0.).rgb;
 let tint=select(vec3f(1.18,1.12,1.07),vec3f(1.54,1.12,.85),cam.up.w==1.);
 return min(color,vec3f(6.))*tint;
}
fn glint(n:vec3f,v:vec3f,l:vec3f,rough:f32)->f32{
 let h=normalize(v+l);
 let nh=max(0.,dot(h,n));
 let a=rough*rough;
 let f=nh*nh*(a-1.)+1.;
 let nv=max(.001,dot(n,v));
 let nl=max(.001,dot(n,l));
 let masking=nl*sqrt(nv*nv*(1.-a)+a)+nv*sqrt(nl*nl*(1.-a)+a);
 // Height-correlated Smith visibility times GGX distribution, scaled
 // by pi because direct lighting already includes the Lambert factor.
 return min(64.,a/(2.*masking*f*f+.00001));
}
// First-order directional irradiance, in linear RGB. Each workgroup gathers
// one location. A probe records light returned from the first opaque hit,
// including off-screen surfaces, and daylight arriving through openings.
struct Probe { mean:vec4f, x:vec4f, y:vec4f, z:vec4f }
@group(0) @binding(5) var<storage,read_write> probes:array<Probe>;
var<workgroup> moments:array<Probe,64>;
const dims=vec3u(22,12,23);
const cells=dims.x*dims.y*dims.z;
const origin=vec3f(.27,1.19,.29);
const pitch=vec3f(.58,.61,.58);
fn cell(ix:vec3u)->u32{return ix.x+dims.x*(ix.y+dims.y*ix.z);}
fn solar()->vec3f {
 return normalize(select(select(vec3f(.57,.305,-.98),vec3f(.98,.285,-.34),cam.up.w==1.),vec3f(.95,.52,-.51),cam.up.w==3.));
}
fn sun_color()->vec3f {
 return select(vec3f(3.34,2.84,2.32),vec3f(5.3,3.17,1.39),cam.up.w==1.);
}
fn lamp_color()->vec3f{return vec3f(1.,.585,.268);}
fn lamp_power(power:f32,sq:f32)->f32{
 return power*select(.043,.84,cam.up.w==2.)/(.13+sq*1.1+sq*sq*.109);
}
fn gather(o:vec3f,d:vec3f)->vec4f{
 let h=trace(o,d,34.,false);
 let night=cam.up.w==2.;
 if h.id==none {
  if night{return vec4f(.029,.055,.122,1.);}
  // The solar disc is handled by the direct visibility pass. Limit its
  // contribution in the diffuse environment estimate to avoid double counting.
  return vec4f(min(sky(d,false),vec3f(1.75)),1.);
 }
 let s=solids[h.id];
 let p=o+h.t*d;
 let n=normal(s,rotate(s.inverse,p-s.center.xyz));
 // Backfaces imply an origin inside a solid, including ceiling or post.
 if (dot(n,d)>0. && s.center.w!=3.) || h.t<.035{return vec4f(0.);}
 if s.paint.w==3.{return vec4f(s.paint.xyz*select(.34,1.9,night),1.);}
 let bias=p+n*.002;
 let sun=solar();
 var flux=vec3f(0.);
 if !night && dot(n,sun)>0. && trace(bias,sun,60.,true).id==none {
  flux+=sun_color()*dot(n,sun);
 }
 if night {
  for(var k=0u;k<arrayLength(&lights);k++){
   let lamp=lights[k];
   let delta=lamp.xyz-p;
   let sq=dot(delta,delta);
   if sq>12. || dot(n,delta)<=0.{continue;}
   let l=normalize(delta);
   let amount=lamp_power(lamp.w,sq)*dot(n,l);
   if amount>.012 && trace(bias,l,sqrt(sq)-.075,true).id==none{
    flux+=lamp_color()*amount;
   }
  }
 }
 if !night && s.paint.w==6.{
  let distant=smoothstep(17.,34.,h.t);
  flux=mix(flux*s.paint.rgb,sky(d,false),distant);
  return vec4f(min(flux,vec3f(1.64)),1.);
 }
 let reflected=flux*s.paint.rgb*select(.8,.16,s.paint.w==2.||s.paint.w==15.);
 return vec4f(min(reflected,vec3f(1.85)),1.);
}
// Reuse the first pass directions. Only diffuse surface returns contribute
// here. Sky, direct lamps and emissive geometry are already in bank zero.
fn secondary(o:vec3f,d:vec3f)->vec3f{
 let h=trace(o,d,22.,false);
 if h.id==none || h.t<.035{return vec3f(0.);}
 let p=o+h.t*d;
 if any(p<vec3f(0.,.9,0.)) || any(p>vec3f(12.81,8.3,13.5)){return vec3f(0.);}
 let s=solids[h.id];
 if s.paint.w==3.{return vec3f(0.);}
 var n=normal(s,rotate(s.inverse,p-s.center.xyz));
 if dot(n,d)>0.{
  if s.center.w!=3.{return vec3f(0.);}
  n=-n;
 }
 let specular=s.paint.w==2.||s.paint.w==15.||s.paint.w==16.;
 let diffuse=clamp(s.paint.rgb,vec3f(0.),vec3f(.8))*select(.85,.1,specular);
 return sample_grid(p,n,0u)*diffuse;
}
fn integrate(ix:vec3u,k:u32,second:bool){
 let o=origin+vec3f(ix)*pitch;
 var sum=Probe();
 for(var i=k;i<128u;i+=64u){
  let y=1.-(f32(i)+.5)/64.;
  let phi=f32(i)*2.39996323+hash(vec3f(ix))*tau;
  let r=sqrt(1.-y*y);
  let dir=vec3f(r*cos(phi),y,r*sin(phi));
  var incoming=vec4f(0.);
  if second {incoming=vec4f(secondary(o,dir),0.);}else{incoming=gather(o,dir);}
  sum.mean+=incoming;
  sum.x+=incoming*dir.x;
  sum.y+=incoming*dir.y;
  sum.z+=incoming*dir.z;
 }
 moments[k]=sum;
 workgroupBarrier();
 for(var stride=32u;stride>0u;stride/=2u){
  if k<stride{
   let b=moments[k+stride];
   moments[k].mean+=b.mean;
   moments[k].x+=b.x;
   moments[k].y+=b.y;
   moments[k].z+=b.z;
  }
  workgroupBarrier();
 }
 if k==0u{
  let a=moments[0];
  if second{
   // w remains the original probe validity, including rejected backfaces.
   let j=cell(ix);
   let b=probes[j];
   probes[cells+j]=Probe(b.mean+a.mean/128.,b.x+a.x/128.,b.y+a.y/128.,b.z+a.z/128.);
   return;
  }
  let inv=1./max(1.,a.mean.w);
  probes[cell(ix)]=Probe(vec4f(a.mean.rgb*inv,smoothstep(62.,112.,a.mean.w)),a.x*inv,a.y*inv,a.z*inv);
 }
}
@compute @workgroup_size(64)
fn bake(@builtin(workgroup_id) ix:vec3u,@builtin(local_invocation_index) k:u32){
 integrate(ix,k,false);
}
@compute @workgroup_size(64)
fn propagate(@builtin(workgroup_id) ix:vec3u,@builtin(local_invocation_index) k:u32){
 integrate(ix,k,true);
}
fn irradiance(p:vec3f,n:vec3f)->vec3f{
 return sample_grid(p,n,select(0u,cells,cam.tile.z>1.));
}
fn sample_grid(p:vec3f,n:vec3f,bank:u32)->vec3f{
 let grid=clamp((p+n*.16-origin)/pitch,vec3f(0.),vec3f(dims)-1.001);
 let f=fract(grid);
 var total=vec3f(0.);
 var weight=0.;
 for(var i=0u;i<8u;i++){
  let side=vec3u(i,i>>1u,i>>2u)&vec3u(1u);
  let w=mix(1.-f,f,vec3f(side));
  let ix=vec3u(grid)+side;
  let q=probes[bank+cell(ix)];
  let facing=smoothstep(-.19,.055,dot(origin+vec3f(ix)*pitch-p,n));
  let amount=w.x*w.y*w.z*q.mean.w*facing;
  let first=q.x.rgb*n.x+q.y.rgb*n.y+q.z.rgb*n.z;
  total+=amount*max(q.mean.rgb*.14,q.mean.rgb+1.72*first);
  weight+=amount;
 }
 return total/max(.08,weight);
}
fn fresnel(f0:vec3f,v:vec3f,h:vec3f)->vec3f{
 return f0+(1.-f0)*pow(1.-clamp(dot(v,h),0.,1.),5.);
}
// A local parallel slab at each glass wall. Snell refraction moves the
// outgoing ray sideways. The second interface restores the incident angle.
fn glass_shift(d:vec3f,n:vec3f,thickness:f32)->vec3f{
 let facing=select(n,-n,dot(n,d)>0.);
 let inside=refract(d,facing,1./1.51);
 let delta=inside*(thickness/max(.25,-dot(inside,facing)));
 return delta-d*dot(delta,d);
}
fn shade(eye:vec3f,d:vec3f,phase:f32,angle:f32)->vec3f{
 var o=eye;
 let night=cam.up.w==2.;
 let street=cam.up.w==3.;
 var ray=intersect(o,d,far,false,true);
 var rim=0.;
 var glass_light=vec3f(0.);
 if ray.id!=none && solids[ray.id].paint.w==8.{
  let shell=solids[ray.id];
  let local=rotate(shell.inverse,o+d*ray.t-shell.center.xyz);
  let raw=normal(shell,local);
  let sn=select(raw,-raw,dot(raw,d)>0.);
  let incidence=abs(dot(sn,d));
  rim=.041+.959*pow(1.-min(1.,incidence),4.);
  if shell.center.w==1.&&abs(sn.y)<.9{
   let cut=.5+.5*cos(atan2(sn.z,sn.x)*18.);
   rim+=.29*cut*cut*smoothstep(-.01,.043,-local.y);
  }
  let rd=reflect(d,sn);
  let start=o+d*ray.t+sn*.0005;
  let rh=trace(start,rd,16.,false);
  if rh.id!=none{
   let b=solids[rh.id];
   glass_light=b.paint.xyz*select(.12,3.8,b.paint.w==3.);
   if cam.tile.w>0.{glass_light+=gather(start,rd).rgb;}
  }else{
   glass_light=sky(rd,night);
  }
  for(var i=0u;i<arrayLength(&lights);i++){
   let q=lights[i].xyz-start;
   let ratio=max(0.,dot(rd,normalize(q)));
   glass_light+=lamp_color()*(3.*pow(ratio,387.)+.13*pow(ratio,32.))*lights[i].w/(1.+dot(q,q));
  }
  let thick=select(.00155,.0028,shell.center.w==1.);
  let front=ray.t;
  o+=glass_shift(d,sn,thick);
  let entry=o+d*(front+thick*1.25);
  let back=intersect(entry,d,.18,false,true);
  if back.id!=none && solids[back.id].paint.w==8.{
   let wall=solids[back.id];
   let bn=normal(wall,rotate(wall.inverse,entry+back.t*d-wall.center.xyz));
   if dot(bn,d)>0.{
    o+=glass_shift(d,bn,thick);
    rim=1.-(1.-rim)*(1.-fresnel(vec3f(.041),d,bn).x);
   }
  }
  ray=trace(o,d,far,false);
 }
 if ray.id==none{return sky(d,night);}
 let s=solids[ray.id];let kind=s.paint.w;
 let p=o+d*ray.t;
 let local=rotate(s.inverse,p-s.center.xyz);
 var n=normal(s,local);
 if dot(n,d)>0.{n= -n;}
 let bias=p+.0017*n;
 n=finish(s,local,n);
 let v= -d;
 let footprint=ray.t*cam.eye.w/cam.right.w/max(.24,abs(dot(n,v)));
 let mat=surface(s,local,n,footprint);
 let c=mat.tint;n=mat.normal;
 let metal=kind==2.||kind==15.;
 let bottle=kind==16.||kind==17.;
 let polished=metal||kind==5.||kind==4.||kind==7.||bottle;
 let rough=select(mat.rough,.048,bottle);
 let spec=select(vec3f(.037),c,metal);
 let indoor=p.z>-.08 && p.x>0. && p.x<12.81 && p.z<22.;
 let sun=solar();
 let sunlight=sun_color();
 let win=vec3f(12.76,3.18,clamp(p.z,4.,11.))-p;
 let front=vec3f(clamp(p.x,2.,10.),3.,.05)-p;
 let side=normalize(win);let face=normalize(front);
 var fill=vec3f(.054,.044,.041)+vec3f(.026,.026,.025)*n.y;
 fill+=vec3f(.37,.49,.745)*(.24+.76*max(0.,dot(n,face)))/(1.+.114*dot(front,front));
 fill+=vec3f(.71,.60,.531)*(.21+.79*max(0.,dot(n,side)))/(1.+.12*dot(win,win));
 if night{fill=vec3f(.017,.010,.008)+vec3f(.014,.029,.091)*(.5+.5*max(0.,dot(n,side)));}
 if indoor && !street{
  fill*=select(.405,.54,night);
  if cam.tile.z>0. && p.z<13.5{fill+=irradiance(p,n)*select(1.05,1.45,night);}
 }
 if !indoor && !night{
  let dome=sky(normalize(n+vec3f(0.,1.18,0.)),false);
  fill=(vec3f(.134,.175,.24)+.44*min(dome,vec3f(.65)))*(.78+.28*n.y);
 }
 var contact=0.;
 for(var k=0;k<2;k++){
  let hemi=normalize(n+random_unit());
  let h=trace(bias,hemi,.86,false);
  contact+=smoothstep(.0,.68,h.t);
 }
 let ao=.10+.45*contact;
 let facing=clamp(dot(v,n),0.,1.);
 let absorption=exp(-vec3f(1.35,2.56,3.32)*facing);
 var diffuse=c*select(1.,select(.23,.025,kind==15.),metal);
 if bottle{
  diffuse=c*select(.18,.31,kind==17.)*(.32+absorption*2.9);
  if kind==17. && n.y>.99{diffuse=c*.048;}
 }
 if kind==19.{
  let weave=tile((p.xy+p.z)*3.7,1,footprint*3.7);
  diffuse*=.81+.37*weave.r;
  diffuse+=vec3f(.14,.031,.023)*pow(1.-facing,3.);
 }
 var col=diffuse*fill*ao;
 if !night{
  let axis=normalize(cross(sun,vec3f(0.,1.,0.)));
  let disk=axis*cos(angle)+cross(sun,axis)*sin(angle);
  let l=normalize(sun+disk*(.00465*sqrt(phase)));
  let nl=max(0.,dot(n,l));
  if kind==20.{
   // A thin leaf transmits some sun toward the shaded side.
   if trace(p+l*.003,l,60.,true).id==none{
    col+=sunlight*diffuse*(.29+.65*nl+.23*max(0.,-dot(n,l)));
   }
  }else if nl>0. && trace(bias,l,60.,true).id==none{
   col+=sunlight*nl*(diffuse+fresnel(spec,v,normalize(v+l))*glint(n,v,l,rough)*.64);
  }
 }
 if !street{
  for(var i=0u;i<arrayLength(&lights);i++){
   let bulb=lights[i];
   let delta=bulb.xyz-p;
   let sq=dot(delta,delta);
   if sq>42.{continue;}
   // Stratify the finite wick over the samples of each camera ray.
   let offset=vec3f(cos(angle)*.018,(phase-.5)*.061,sin(angle)*.018);
   let l=normalize(delta+offset);
   let nl=max(0.,dot(l,n));
   let energy=lamp_power(bulb.w,sq);
   if energy<.005{continue;}
   let radiance=lamp_color()*energy;
   var intensity=.125*ao;
   if nl>.001 && (energy<.053 || trace(bias,l,sqrt(sq)-.083,true).id==none){
    intensity+=nl;
    let width=sqrt(rough*rough+select(.0016,.00022,bottle)/max(.001,sq));
    col+=radiance*fresnel(spec,v,normalize(v+l))*glint(n,v,l,width)*nl*select(.73,.079,kind==15.);
   }
   col+=radiance*diffuse*intensity;
  }
 }
 if polished{
  let refl=reflect(d,n);
  let r=trace(bias,refl,42.,false);
  var reflected=sky(refl,night);
  if r.id!=none{
   let b=solids[r.id];
   reflected=b.paint.xyz*select(.29,.104,night);
   if kind==15.||kind==7.||bottle||metal{
    let point=bias+refl*r.t;
    let bn=normal(b,rotate(b.inverse,point-b.center.xyz));
    let direct=gather(bias,refl).rgb;
    reflected=direct+b.paint.xyz*vec3f(.072,.059,.047);
    if cam.tile.z>0.{reflected+=b.paint.xyz*irradiance(point,bn);}
   }
   if b.paint.w==3.{reflected=b.paint.xyz*4.;}
  }
  if bottle {
   var l=lights[0].xyz-p;
   var power=lights[0].w;
   for(var i=1u;i<arrayLength(&lights);i++){
    let delta=lights[i].xyz-p;
    if dot(delta,delta)<dot(l,l){l=delta;power=lights[i].w;}
   }
   let axis=normalize(l);
   let strength=power*select(.075,.5,night)/(1.+dot(l,l));
   let path=abs(dot(normalize(l.xz+vec2f(.00001)),normalize(n.xz+vec2f(.00001))));
   let glimmer=pow(max(0.,dot(refl,axis)),244.);
   col+=lamp_color()*(glimmer+.037*pow(path,15.))*strength;
   if kind==17.{
    // Follow the refracted path through the finite cylinder of liquid.
    let inside=refract(d,n,1./1.36);
    let depth=clamp(hit_time(s,p+inside*.0003,inside),.0005,.079);
    let trans=exp(-vec3f(16.,61.,156.)*depth);
    let exit_pos=p+inside*(depth+.0006);
    let backlight=gather(exit_pos,inside).rgb;
    col+=trans*(backlight*.78+lamp_color()*(.14+.12*dot(d,axis))*strength);
   }
  }
  col+=reflected*fresnel(spec,v,n)*select(.84,.35,rough>.3);
 }
 if kind==3.{
  let core=smoothstep(.05,.92,dot(v,n));
  col=mix(vec3f(1.,.204,.018),vec3f(1.,.75,.39),core)*select(2.,5.3,night);
 }
 col=mix(col,vec3f(.114,.118,.127)+glass_light,min(rim,1.));
 if kind==4.{
  let reflected=sky(reflect(d,n),night);
  let dirt=tile(local.xy+local.zy,1,footprint).r;
  let behind=gather(p+d*.012+glass_shift(d,n,.009),d).rgb;
  col=col*.15+reflected*vec3f(.179,.227,.25)*(.83+.27*dirt);
  col+=behind*vec3f(.56,.49,.38)+vec3f(.012,.016,.021)*dirt;
 }
 let dist=min(19.,ray.t);
 if !street{
  if !night{
   var lit=0.;
   for(var i=0;i<3;i++){
    let g=o+d*dist*((f32(i)+phase)/3.);
    if trace(g,sun,32.,true).id==none{lit+=1.;}
   }
   col+=sunlight*lit*.00079*dist;
  }
  col+=select(vec3f(.044,.043,.046),vec3f(.032,.018,.011),night)*(1.-exp(-dist*.032));
  for(var i=0u;i<arrayLength(&lights);i++){
   let q=lights[i].xyz-o;
   let t=dot(q,d);
   if t>.1 && t<ray.t+.11{
    let r=q-t*d;
    col+=vec3f(1.,.44,.12)*lights[i].w*select(.011,.071,night)*(exp(-dot(r,r)*17.)+1.73*exp(-dot(r,r)*291.));
   }
  }
 }else{
  let haze=1.-exp(-max(ray.t-24.,0.)*.006);
  col=mix(col,vec3f(.44,.416,.39),haze);
 }
 if kind==6. && !night {
  col=mix(col,sky(d,false),smoothstep(28.,76.,ray.t));
 }
 return col;
}
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) gid:vec3u){
 let xy=gid.xy+vec2u(0u,u32(cam.tile.y));
 let size=vec2f(cam.forward.w,cam.right.w);
 if any(xy>=vec2u(size)){return;}
 let index=xy.y*u32(size.x)+xy.x;
 seed=index*1093u+37111u;
 var col=vec3f(0.);
 let count=u32(cam.tile.x);
 let spin=rand();
 for(var k=0u;k<count;k++){
  let sample=vec2f((f32(k)+rand())/f32(count),fract(f32(k)*.618+rand()/sqrt(f32(count))));
  let uv=(2.*(vec2f(xy)+sample)-size)/size.y;
  let ray=normalize(cam.forward.xyz+cam.eye.w*(uv.x*cam.right.xyz-uv.y*cam.up.xyz));
  let phase=(f32(k)+rand())/f32(count);
  let angle=tau*fract(spin+f32(k)*.618034);
  if cam.tile.w>0.{
   // A thin lens only on the counter detail. Rotate the aperture pattern
   // independently of the light samples to avoid correlated shadow edges.
   let phi=angle+tau*hash(vec3f(vec2f(xy),1.));
   let lens=.0075*sqrt(fract(phase+.5))*(cam.right.xyz*cos(phi)+cam.up.xyz*sin(phi));
   let target_pos=ray*(cam.tile.w/dot(ray,cam.forward.xyz));
   col+=shade(cam.eye.xyz+lens,normalize(target_pos-lens),phase,angle);
  }else{
   col+=shade(cam.eye.xyz,ray,phase,angle);
  }
 }
 let pos=(vec2f(xy)/size-.5)*2.;
 col*=select(select(1.08,.84,cam.up.w==2.),.697,cam.up.w==3.)*(1.-.153*dot(pos,pos))/f32(count);
 // Filmic shoulder. Encode a single 8-bit sRGB frame for readback.
 let mapped=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
 pixels[index]=pack4x8unorm(vec4f(pow(clamp(mapped,vec3f(0.),vec3f(1.)),vec3f(.454545)),1.));
}
