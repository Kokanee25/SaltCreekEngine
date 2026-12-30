// Metres, Y up, +Z into the lot. This module runs unchanged under Node tests.
const Live = (() => {
  const add=(a,b)=>a.map((x,i)=>x+b[i]), sub=(a,b)=>a.map((x,i)=>x-b[i]);
  const mul=(a,s)=>a.map(x=>x*s), dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const unit=a=>mul(a,1/(Math.hypot(...a)||1));
  const axis=(n,a)=>[...mul(n,Math.sin(a/2)),Math.cos(a/2)];
  function rotate(q,v){
    const t=mul(cross(q,v),2);
    return add(v,add(mul(t,q[3]),cross(q,t)));
  }
  const conj=q=>[-q[0],-q[1],-q[2],q[3]];
  const cell=(x,z)=>Math.floor(x/2)+512*Math.floor(z/2);
  const step=1/60, radius=.205;
  function unpack(buf){
    const counter=typeof module!=='undefined'?require('./counter.js'):Counter;
    const header=new Uint32Array(buf,0,5);
    const [magic,count,faces,lights,boards]=header;
    if(magic!==0x314c4353 || buf.byteLength!==20+count*64+faces*48+lights*16) throw Error('Invalid Occidental scene');
    const data=new Float32Array(buf,20,count*16);
    const mesh=new Float32Array(buf,20+count*64,faces*12);
    const lamps=new Float32Array(buf,20+count*64+faces*48);
    const bins=new Map(), objects=[], global=[];
    for(let id=0;id<count;id++){
      let start=id*16;
      let record=data.subarray(start,start+16);
      // Stage nearby props without rewriting the original scene buffer.
      if(record[0]>=2&&record[0]<=2.9&&record[1]>2.045&&record[1]<2.48&&record[3]!==3)record=record.slice();
      const feature=counter.stage(record);
      let at=(i,n=3)=>Array.from(record.subarray(i,i+n));
      const c=at(0), h=at(4), q=at(8,4), type=record[3], mat=record[15];
      let r=conj(q);
      const basis=[[1,0,0],[0,1,0],[0,0,1]].map(a=>rotate(r,a));
      const size=c.map((_,i)=>basis.reduce((s,b,j)=>s+Math.abs(b[i])*h[j],0));
      const obj={id,c,h,q,type,mat,record,size,feature,board:mat===23||mat===24,removed:false,seen:0};
      objects.push(obj);
      if(mat===18||mat===20||mat===3||mat===8) continue;
      if(type===3){
        const i=12*record[7], v=k=>Array.from(mesh.subarray(i+k,i+k+3));
        obj.a=v(0); obj.ab=sub(v(4),obj.a); obj.ac=sub(v(8),obj.a);
      }
      if(size[0]>32||size[2]>32){global.push(obj);continue;}
      // Overlap the grid by a player radius and ray step on each side.
      for(let x=Math.floor((c[0]-size[0]-.6)/2);x<=Math.floor((c[0]+size[0]+.6)/2);x++){
        for(let z=Math.floor((c[2]-size[2]-.6)/2);z<=Math.floor((c[2]+size[2]+.6)/2);z++){
          const key=x+512*z;
          if(!bins.has(key)) bins.set(key,[]);
          bins.get(key).push(obj);
        }
      }
    }
    if(objects.filter(o=>o.board).length!==boards) throw Error('Wall inventory mismatch');
    return {objects,mesh,lamps,bins,global,boards};
  }

  function intersect(o,p,d){
    if(o.type===3){
      const v=cross(d,o.ac), det=dot(o.ab,v);
      if(Math.abs(det)<1e-10) return Infinity;
      const a=sub(p,o.a), u=dot(a,v)/det;
      if(u<0||u>1)return Infinity;
      const b=cross(a,o.ab), w=dot(d,b)/det;
      return w<0||u+w>1?Infinity:dot(o.ac,b)/det;
    }
    const a=rotate(o.q,sub(p,o.c)), b=rotate(o.q,d);
    let lo=-Infinity,hi=Infinity;
    for(let j=0;j<3;j++){
      if(Math.abs(b[j])<1e-8){if(Math.abs(a[j])>o.h[j]) return Infinity;continue;}
      const m=(-o.h[j]-a[j])/b[j], n=(o.h[j]-a[j])/b[j];
      lo=Math.max(lo,Math.min(m,n));hi=Math.min(hi,Math.max(m,n));
      if(lo>hi||hi<0)return Infinity;
    }
    if(o.type!==0){
      let A=0,B=0,C=-1;
      for(let j=0;j<3;j++){
        if(o.type===1&&j===1)continue;
        let u=a[j]/o.h[j],v=b[j]/o.h[j];
        A+=v*v; B+=u*v; C+=u*u;
      }
      const disc=B*B-A*C;
      if(disc<0||(A<1e-12&&C>0))return Infinity;
      if(A>=1e-12){
        lo=Math.max(lo,(-B-Math.sqrt(disc))/A);
        hi=Math.min(hi,(-B+Math.sqrt(disc))/A);
      }
    }
    return lo>hi?Infinity:lo>0?lo:hi;
  }

  class Game{
    constructor(scene){
      this.scene=scene;
      this.visit=0;this.revision=0;
      this.reset();
    }
    reset(){
      for(const o of this.scene.objects)o.removed=false;
      this.pos=[12.80,-.02,-9.6]; this.yaw=-.15;this.pitch=.20;
      this.eyeY=1.60;this.ammo=6;this.reload=0;this.cool=0;this.removed=0;
      this.age=0;this.stride=0;this.bob=0;this.vy=0;this.kick=0;
      this.effects=[];this.entered=false;this.revision++;this.floor=-.02;this.last=null;
    }
    get eye(){return [this.pos[0],this.eyeY+this.bob,this.pos[2]];}
    get direction(){
      const a=this.yaw,b=this.pitch+this.kick*.05;
      return [Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)];
    }
    look(dx,dy){
      this.yaw-=dx;this.pitch=clamp(this.pitch-dy,-1.44,1.42);
    }
    cast(p=this.eye,d=this.direction,range=65){
      const token=++this.visit;
      let distance=range,obj=null,prev=null;
      const test=o=>{
        if(o.seen===token||o.removed)return;
        o.seen=token;
        for(let j=0;j<3;j++){
          if(Math.abs(o.c[j]-p[j])>o.size[j]+distance*Math.abs(d[j]))return;
        }
        let t=intersect(o,p,d);
        if(t>.004&&t<distance){distance=t;obj=o;}
      };
      this.scene.global.forEach(test);
      for(let t=0;t<=distance+.49;t+=.49){
        const key=cell(p[0]+d[0]*t,p[2]+d[2]*t);
        if(key!==prev)this.scene.bins.get(key)?.forEach(test);
        prev=key;
      }
      return obj?{obj,distance,point:add(p,mul(d,distance))}:null;
    }
    // Horizontal capsule sweep in short, fixed substeps. Resolve the axes
    // separately to keep sliding along the faces of furniture and posts.
    move(x,z){
      let bottom=this.pos[1],floor=-.02;
      if(x< -6||x>21||z< -14||z>25)return;
      const near=this.scene.bins.get(cell(x,z))||[];
      for(const o of near){
        const {c,h,size,q,mat}=o;
        if(o.removed||Math.abs(x-c[0])>size[0]+radius||Math.abs(z-c[2])>size[2]+radius)continue;
        if(mat===6){
          if(o.type===3){
            const t=intersect(o,[x,1,z],[0,-1,0]);
            if(t>0&&t<2)floor=Math.max(floor,1-t);
          }
          continue;
        }
        if(o.type===3||mat===22||size[1]<.012||Math.max(...size)<.09)continue;
        const top=c[1]+size[1];
        if(top<floor||c[1]-size[1]>=bottom+1.79)continue;
        let dx=x-c[0],dz=z-c[2],w=size[0],l=size[2];
        if(Math.abs(q[1])>.001 && Math.abs(q[0])+Math.abs(q[2])<.001){
          [dx,,dz]=rotate(q,[dx,0,dz]);w=h[0];l=h[2];
        }
        const edgeX=Math.max(0,Math.abs(dx)-w),edgeZ=Math.max(0,Math.abs(dz)-l);
        if(edgeX*edgeX+edgeZ*edgeZ>=radius*radius)continue;
        if(top<=bottom+.232){
          if(edgeX*edgeX+edgeZ*edgeZ<.012)floor=Math.max(floor,top);
        }else if(top>bottom+.01)return;
      }
      this.pos[0]=x;this.pos[2]=z;
      if(floor>=bottom){this.pos[1]=floor;this.vy=0;}
      this.floor=floor;
    }
    tick(side=0,forward=0,sprint=false){
      this.age+=step;
      this.cool=Math.max(0,this.cool-step);
      this.kick*=.813;
      if(this.reload>0){
        this.reload=Math.max(0,this.reload-step);
        if(!this.reload)this.ammo=6;
      }
      const v=(sprint?4.15:2.45)*step/Math.max(1,Math.hypot(side,forward));
      const a=Math.sin(this.yaw), b=Math.cos(this.yaw);
      const [x,,z]=this.pos;
      this.move(x+(a*forward-b*side)*v,z);
      this.move(this.pos[0],z+(b*forward+a*side)*v);
      this.vy-=step*9.81;
      this.pos[1]=Math.max(this.floor??-.02,this.pos[1]+this.vy*step);
      if(this.pos[1]<=this.floor)this.vy=0;
      const dist=Math.hypot(this.pos[0]-x,this.pos[2]-z);
      this.stride+=dist*4.7;
      this.bob+=(Math.sin(this.stride*2)*.024*Math.min(1,dist*35)-this.bob)*.25;
      this.eyeY+=(this.pos[1]+1.62-this.eyeY)*.24;
      if(this.pos[0]<11.7&&this.pos[0]>0&&this.pos[2]>1.9&&this.pos[2]<13.4)this.entered=true;
      for(const f of this.effects){
        f.age+=step;
        f.velocity[1]-=step*9.81;
        f.at=add(f.at,mul(f.velocity,step));
        f.angle=Math.min(Math.PI/2,f.angle+f.spin*step);
        const lift=f.board?Math.abs(Math.cos(f.angle))*f.h[1]+Math.sin(f.angle)*f.thickness:.012;
        if(f.at[1]<f.floor+lift){
          f.at[1]=f.floor+lift;
          f.velocity=mul(f.velocity,.71);
          f.velocity[1]*=-.24;
        }
      }
      this.effects=this.effects.filter(e=>e.age<e.life);
    }
    load(){if(!this.reload&&this.ammo<6)this.reload=1.18;}
    fire(){
      if(this.reload||this.cool>0)return;
      if(!this.ammo){this.load();return;}
      const d=this.direction, hit=this.cast();
      this.ammo--;this.cool=.26;this.kick=1;
      const event={hit,board:false};
      if(hit){
        const o=hit.obj;
        const floor=o.c[1]-o.h[1]>4.85?4.91:.95;
        if(o.board){
          this.removed++;this.revision++;o.removed=true;event.board=true;
          const alongX=o.h[0]<o.h[2];
          const normal=alongX?[Math.sign(d[0]),0,0]:[0,0,Math.sign(d[2])];
          this.effects.push({at:o.c.slice(),h:o.h,board:true,velocity:add(mul(normal,1.55),[0,.85,0]),
            axis:cross([0,1,0],normal),angle:0,spin:2.8,thickness:Math.min(o.h[0],o.h[2]),
            floor,age:0,life:9,paint:[.32,.14,.055,1]});
        }
        for(let k=0;k<(o.board?28:7);k++){
          const r=()=>Math.random()-.5;
          this.effects.push({at:sub(hit.point,mul(d,.036)),h:[.003,.012+Math.random()*.052,.004],
            velocity:sub([r()*4,1+r()*5,r()*4],mul(d,.94)),axis:unit([r(),1,r()]),
            angle:0,spin:8,floor:Math.min(floor,hit.point[1]-.13),age:0,life:.43+Math.random()*.76,
            paint:[.64,.35,.135,1]});
        }
      }
      this.last=event;
      if(!this.ammo)this.load();
      return event;
    }
  }
  return {Game,unpack,add,sub,mul,cross,unit,axis,conj,rotate,step,clamp};
})();
if(typeof module!=='undefined')module.exports=Live;
