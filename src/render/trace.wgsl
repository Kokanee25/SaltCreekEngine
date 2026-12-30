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
fn hit_time(s:Item,o:vec3f,d:vec3f)->f32{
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
  if s.paint.w==4. && (shadow ||cam.up.w!=3.){continue;}
  if shadow && s.paint.w==3.{continue;}
  let t=hit_time(s,o,d);
  if t<best.t{best=Hit(t,id);if shadow{return best;}}
 }
 return best;
}
fn normal(s:Item,p:vec3f)->vec3f{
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
// Board grain follows each member's long axis in its own space.
fn base(s:Item,p:vec3f,n:vec3f)->vec3f{
 var c=s.paint.xyz;
 if s.paint.w==1.{
  let h=s.halfsize.xyz;
  let key=hash(vec3f(s.halfsize.w,1.,3.));
  var uv=vec2f(p.x,p.y+p.z);
  if h.y>max(h.z,h.x){uv=vec2f(p.y,p.x+p.z);}
  if h.z>max(h.y,h.x){uv=vec2f(p.z,p.x+p.y);}
  uv+=vec2f(key*15.,key*2.);
  let warp=noise(uv*vec2f(2.1,6.));
  let knots=noise(uv*vec2f(1.67,3.88));
  let grain=uv.y*87.+warp*1.6+knots*3.8+1.3*sin(uv.x*2.4);
  let rings=.5+.5*sin(grain*2.2+sin(grain*.63));
  let lines=noise(vec2f(uv.x*7.,grain*3.8));
  let tint=.73+key*.32+warp*.29+(lines-.5)*.39-.23*pow(rings,4.);
  c*=tint*(1.-.38*smoothstep(.815,.98,knots));
  c*=.78+.34*noise(uv*vec2f(.75,8.3));
  let edge=h-abs(p);
  let edge2=max(min(edge.x,edge.y),min(max(edge.x,edge.y),edge.z));
  if s.center.w==0.{c*=.47+.53*smoothstep(.0,.005,edge2);}
 }else if s.paint.w==6.{
  c*=.32+noise(p.xz*1.1)*.52+noise(p.xz*48.)*.29+noise(p.xz*7.)*.32;
  c*=.63+.37*smoothstep(.0,.108,abs(abs(p.z+7.6+sin(p.x*.27)*.21)-.79));
 }else if s.paint.w==0.{c*=.83+.29*noise(vec2f(p.x+p.z,p.y+p.z)*159.);}
 return c;
}
fn sky(d:vec3f,night:bool)->vec3f{
 if night{return vec3f(.026,.041,.079);}
 let uv=d.xz/max(d.y,.015);
 let cloud=smoothstep(.36,.76,noise(uv*.74)*.56+noise(uv*2.5)*.28+noise(uv*8.)*.16);
 let haze=exp(-d.y*7.);
 var result=mix(vec3f(.121,.316,.626),vec3f(1.88,1.56,1.25),haze);
 result=mix(result,vec3f(1.8,1.64,1.51),cloud*.57);
 for(var i=0;i<3;i++){
  let p=normalize(d.xz+vec2f(1.e-7))+f32(i)*6.;
  let slope=.105-.043*f32(i)+.081*(noise(p*7.)-.5)+.039*(noise(p*21.)-.5)+.011*(noise(p*88.)-.5)+.004*noise(p*413.);
  let land=mix(vec3f(.53,.52,.54),vec3f(.179,.134,.108),f32(i)*.5)*(.92+.19*noise(p*127.));
  result=mix(result,land,1.-smoothstep(slope-.002,slope+.003,d.y));
 }
 return result;
}
fn glint(n:vec3f,v:vec3f,l:vec3f,rough:f32)->f32{
 let h=normalize(v+l);
 let nh=max(0.,dot(h,n));
 let a=rough*rough;
 let f=nh*nh*(a-1.)+1.;
 return a/(3.14159*f*f+.0001);
}
fn shade(o:vec3f,d:vec3f)->vec3f{
 let night=cam.up.w==2.;
 let street=cam.up.w==3.;
 let late=cam.up.w==1.;
 let ray=trace(o,d,far,false);
 if ray.id==none{return sky(d,night);}
 let s=solids[ray.id];let kind=s.paint.w;
 let p=o+d*ray.t;
 let local=rotate(s.inverse,p-s.center.xyz);
 var n=normal(s,local);
 if dot(n,d)>0.{n= -n;}
 let bias=p+.0017*n;
 let v= -d;
 let c=base(s,local,n);
 let metal=kind==2.;
 let polished=metal||kind==5.||kind==4.;
 let rough=select(.53,.184,polished);
 let spec=select(vec3f(.037),c,metal);
 let indoor=p.z>-.08 && p.x>0. && p.x<12.81 && p.z<22.;
 let sun=normalize(select(select(vec3f(.57,.305,-.98),vec3f(.98,.285,-.34),late),vec3f(.95,.52,-.51),street));
 let sunlight=select(vec3f(3.55,2.93,2.33),vec3f(6.2,3.35,1.27),late);
 let win=vec3f(12.76,3.18,clamp(p.z,4.,11.))-p;
 let front=vec3f(clamp(p.x,2.,10.),3.,.05)-p;
 let side=normalize(win);let face=normalize(front);
 var fill=vec3f(.054,.044,.041)+vec3f(.026,.026,.025)*n.y;
 fill+=vec3f(.37,.49,.745)*(.24+.76*max(0.,dot(n,face)))/(1.+.114*dot(front,front));
 fill+=vec3f(.71,.60,.531)*(.21+.79*max(0.,dot(n,side)))/(1.+.12*dot(win,win));
 if night{fill=vec3f(.017,.010,.008)+vec3f(.014,.029,.091)*(.5+.5*max(0.,dot(n,side)));}
 if !indoor && !night{fill=vec3f(.192,.264,.391)*(.78+.28*n.y);}
 var contact=0.;
 for(var k=0;k<2;k++){
  let hemi=normalize(n+random_unit());
  let h=trace(bias,hemi,.86,false);
  contact+=smoothstep(.0,.68,h.t);
 }
 let ao=.10+.45*contact;
 var col=c*fill*ao;
 if !night{
  let l=normalize(sun+random_unit()*.007);
  let nl=max(0.,dot(n,l));
  if nl>0. && trace(bias,l,60.,true).id==none{
   col+=sunlight*nl*(c+spec*glint(n,v,l,rough)*.28);
  }
 }
 if !street{
  for(var i=0u;i<arrayLength(&lights);i++){
   let bulb=lights[i];
   let delta=bulb.xyz-p;
   let sq=dot(delta,delta);
   if sq>42.{continue;}
   let l=normalize(delta);
   let nl=max(0.,dot(l,n));
   let energy=bulb.w*select(.062,.72,night)/(.13+sq*1.1+sq*sq*.109);
   if energy<.005{continue;}
   let radiance=vec3f(1.,.62,.314)*energy;
   var intensity=.125*ao;
   if nl>.001 && (energy<.053 || trace(bias,l,sqrt(sq)-.083,true).id==none){
    intensity+=nl;
    col+=radiance*spec*glint(n,v,l,rough)*nl*.58;
   }
   col+=radiance*c*intensity;
  }
 }
 if polished{
  let refl=reflect(d,n);
  let r=trace(bias,refl,42.,false);
  var reflected=sky(refl,night);
  if r.id!=none{
   let b=solids[r.id];
   reflected=b.paint.xyz*select(.29,.104,night);
   if b.paint.w==3.{reflected=b.paint.xyz*4.;}
  }
  let fresnel=pow(1.-clamp(dot(n,v),0.,1.),4.);
  let strength=select(.171,select(.075,.42,c.x>.4),metal);
  col+=reflected*(strength+fresnel*.18);
 }
 if kind==3.{col=c*select(.87,6.9,night);}
 if kind==4.{col=col*.38+vec3f(.043,.062,.073);}
 let dist=min(19.,ray.t);
 if !street{
  if !night{
   var lit=0.;
   for(var i=0;i<3;i++){
    let g=o+d*dist*((f32(i)+rand())/3.);
    if trace(g,sun,32.,true).id==none{lit+=1.;}
   }
   col+=sunlight*lit*.00105*dist;
  }
  col+=select(vec3f(.074,.067,.066),vec3f(.032,.018,.011),night)*(1.-exp(-dist*.032));
  for(var i=0u;i<arrayLength(&lights);i++){
   let q=lights[i].xyz-o;
   let t=dot(q,d);
   if t>.1 && t<ray.t+.11{
    let r=q-t*d;
    col+=vec3f(1.,.44,.12)*lights[i].w*select(.028,.154,night)*exp(-dot(r,r)*12.);
   }
  }
 }else{col=mix(col,vec3f(.79,.645,.50),1.-exp(-ray.t*.0016));}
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
 for(var k=0u;k<count;k++){
  let sample=vec2f((f32(k)+rand())/f32(count),fract(f32(k)*.618+rand()/sqrt(f32(count))));
  let uv=(2.*(vec2f(xy)+sample)-size)/size.y;
  let ray=normalize(cam.forward.xyz+cam.eye.w*(uv.x*cam.right.xyz-uv.y*cam.up.xyz));
  col+=shade(cam.eye.xyz,ray);
 }
 let pos=(vec2f(xy)/size-.5)*2.;
 col*=select(select(1.08,.84,cam.up.w==2.),.697,cam.up.w==3.)*(1.-.153*dot(pos,pos))/f32(count);
 // Filmic shoulder. Encode a single 8-bit sRGB frame for readback.
 let mapped=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14);
 pixels[index]=pack4x8unorm(vec4f(pow(clamp(mapped,vec3f(0.),vec3f(1.)),vec3f(.454545)),1.));
}
