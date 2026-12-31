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

  // The break travels along the face hit by the shot. Constrain each long
  // piece to that vertical slice and solve translation and pitch together.
  function fracture(game,o,hit,d){
    const normal=o.mat===23?.076:.066;
    const k=Math.abs(o.h[0]-normal)<Math.abs(o.h[2]-normal)?0:2;
    const cut=hit[1]-o.c[1],length=o.h[1];
    const ranges=Math.abs(cut)<length-.18?[[-length,cut],[cut,length]]:[[-length,length]];
    const span=2-k,dir=Math.sign(d[k])||1;
    const supports=[];
    // Cache horizontal support intervals for this cut. No full-scene
    // collision scans during the fixed steps. Retain references for edits.
    for(const b of game.scene.objects){
      if(b.type!==0||b.removed||b.mat===4||b.mat===8||
        Math.abs(b.c[span]-o.c[span])>b.size[span]+o.h[span]*.8||
        Math.abs(b.c[k]-o.c[k])>b.size[k]+10)continue;
      const top=b.c[1]+b.size[1];
      if(top>.01&&top<=o.c[1]-length+.05)
        supports.push({obj:b,lo:b.c[k]-b.size[k],hi:b.c[k]+b.size[k],top});
    }
    for(const [lo,hi] of ranges){
      const h=o.h.slice(),at=o.c.slice(),mid=(lo+hi)*.5;
      at[1]+=mid;h[1]=(hi-lo)*.5;
      const inertia=(h[1]**2+h[k]**2)/3;
      const speed=dir*clamp((1.25+.55*Math.abs(d[k]))/(.48+h[1]),.65,3.6);
      const velocity=[0,.28+Math.abs(speed)*.16,0];velocity[k]=speed;
      const spin=clamp((cut-mid)*speed*.75/inertia,-9,9);
      game.timber.push({at,h,k,supports,velocity,inertia,spin,angle:0,
        axis:k===0?[0,0,-1]:[1,0,0],board:true,age:0,quiet:0,sleep:false,
        paint:[.34,.155,.065,1],source:o.id});
    }
    if(game.timber.length>48){game.timber.splice(0,game.timber.length-48);game.retired=true;}
  }
  function settle(f,timber){
    if(f.sleep)return 0;
    const {at,velocity:v,h,k,inertia:I}=f,dt=step/4;
    let impact=0,touch=false;
    f.age+=step;
    for(let n=0;n<4;n++){
      v[1]-=9.81*dt;
      at[k]+=v[k]*dt;at[1]+=v[1]*dt;f.angle+=f.spin*dt;
      const c=Math.cos(f.angle),s=Math.sin(f.angle);
      // Sample both edges, including the middle so the board can bridge
      // steps. Resolve normal impulse and Coulomb friction at each contact.
      for(let j=-2;j<=2;j++)for(const sign of [-1,1]){
        const u=sign*h[k],w=h[1]*j*.5;
        const x=c*u+s*w,y=c*w-s*u;
        const pos=at[k]+x,bottom=at[1]+y;
        let height=-.02;
        for(const a of f.supports){
          if(!a.obj.removed&&pos>=a.lo&&pos<=a.hi&&a.top>height&&
            a.top<=bottom+.12)height=a.top;
        }
        // A short offcut that has landed can support the longer piece.
        for(const b of timber){
          if(b===f||b.source!==f.source||Math.abs(Math.cos(b.angle))>.025||
            Math.abs(b.velocity[1])>.18||Math.abs(pos-b.at[k])>b.h[1])continue;
          const top=b.at[1]+b.h[k];
          if(top>height&&top<=bottom+.09&&b.at[1]<at[1])height=top;
        }
        if(bottom>height)continue;
        touch=true;at[1]+=height-bottom;
        const speed=v[1]-f.spin*x;
        if(speed>=0)continue;
        impact=Math.max(impact,-speed);
        const jn=-(speed<-.75?1.24:1)*speed/(1+x*x/I);
        v[1]+=jn;f.spin-=x*jn/I;
        const jt=clamp(-(v[k]+f.spin*y)/(1+y*y/I),-.54*jn,.54*jn);
        v[k]+=jt;f.spin+=y*jt/I;
      }
    }
    f.quiet=touch&&Math.hypot(v[k],v[1],f.spin*h[1])<.105?f.quiet+1:0;
    if(f.quiet>=15){f.sleep=true;f.justSlept=true;f.supports=[];v.fill(0);f.spin=0;}
    return impact;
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
      this.effects=[];this.timber=[];this.impact=0;this.guide=0;this.aligned=false;this.dust=null;
      this.retired=false;
      this.entered=false;this.revision++;this.floor=-.02;this.last=null;
    }
    get eye(){return [this.pos[0],this.eyeY+this.bob,this.pos[2]];}
    get direction(){
      const a=this.yaw,b=this.pitch+this.kick*.05;
      return [Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)];
    }
    look(dx,dy){
      if(dx||dy)this.guide=0;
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
      if(this.guide){
        if(side||forward||sprint)this.guide=0;
        else if(this.pos[2]<5.92&&this.guide<480){
          forward=1;this.guide++;this.pitch=.20-.31*clamp((this.pos[2]+5)/10,0,1);
        }else{
          this.guide=Math.max(480,this.guide);
          const t=clamp((this.guide++-480)/65,0,1);
          const d=sub([12.8,1.69,6.58],this.eye),ease=t*t*(3-2*t);
          this.yaw=-.15+(Math.atan2(d[0],d[2])+.15)*ease;
          this.pitch=-.11+(Math.asin(unit(d)[1])+.11)*ease;
          if(t===1){this.guide=0;this.aligned=true;}
        }
      }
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
      for(const f of this.timber)this.impact=Math.max(this.impact,settle(f,this.timber));
      for(const f of this.effects){
        f.age+=step;
        f.velocity[1]-=step*9.81;
        f.at=add(f.at,mul(f.velocity,step));
        f.angle+=f.spin*step;
        const lift=.012;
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
      this.guide=0;
      this.ammo--;this.cool=.26;this.kick=1;
      const event={hit,board:false};
      if(hit){
        const o=hit.obj;
        if(o.board){
          this.removed++;this.revision++;o.removed=true;event.board=true;
          fracture(this,o,hit.point,d);
          this.dust={at:sub(hit.point,mul(d,.15)),start:this.age};
          // One layer of penetration. Trace the remainder from the same
          // origin with that board absent, stopping at the next solid.
          event.beyond=this.cast(this.eye,d,Math.min(65,hit.distance+18));
        }
        let seed=(o.id+1)*131+this.removed;
        const r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5;
        for(const strike of [hit,event.beyond]){
          if(!strike)continue;
          const floor=strike.obj.c[1]-strike.obj.h[1]>4.85?4.91:.95;
          for(let k=0;k<(strike===hit&&o.board?36:7);k++){
            this.effects.push({at:sub(strike.point,mul(d,.036)),h:[.004,.039+r()*.059,.005],
            velocity:sub([r()*5,1+r()*5,r()*5],mul(d,.94)),axis:unit([r(),1,r()]),
            angle:0,spin:14+r()*20,floor:Math.min(floor,strike.point[1]-.01),age:0,life:.84+r()*.75,
            paint:[.64,.35,.135,1]});
          }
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
