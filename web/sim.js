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
  function unpack(buf,whole=false){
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
      // Clear the new brass brackets. Move each spittoon as a unit
      // before assigning it to the picking grid.
      if(record[15]===2&&Math.abs(record[0]-3.02)<.001&&record[1]<1.2&&record[2]>=4&&record[2]<=10.06){
        record=record.slice();record[0]=3.198;
      }
      // Position each bottle as one group including the cork and paper.
      // Preserve the shelf datum and keep the radius inside the slot.
      if(record[0]>.28&&record[0]<.32&&record[1]>=2.415&&record[1]<3.31&&
          record[2]>2&&record[2]<11.8&&record[4]<.05&&record[6]<.05&&record[3]!==3){
        const shelf=record[1]<2.91?2.415:2.915;
        const slot=Math.round(record[2]*100)+(shelf>2.5?113:0);
        const noise=n=>Math.sin(slot*n)*.5+.5;
        const height=.66+.55*noise(21.1),width=.79+.32*noise(1.7);
        // Use one spindle for the whole bottle, including its neck and
        // foil. A few squat bottles have shoulders above wider bodies.
        const belly=noise(12.7)>.61;
        const base=record[1]-shelf,shoulder=.192;
        const stretch=belly?(base<shoulder?1.09:.86):1;
        record=record.slice();
        record[0]+=.111*noise(.709);
        record[2]+=.047*(noise(5.34)-.5);
        record[1]=shelf+(base*stretch+(belly&&base>=shoulder?shoulder*.23:0))*height;
        record[4]*=width;record[5]*=height*stretch;record[6]*=width;
        if(record[15]===16){
          const age=.46+.81*noise(2.17);
          record[12]*=age;record[13]*=age;record[14]*=age;
        }
        if(record[15]===14)record[5]*=.68+.57*noise(8.9);
      }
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
      index(obj);
    }
    function index(obj){
      const {c,size}=obj;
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
    const scene={objects,mesh,lamps,bins,global,boards,bytes:buf.byteLength};
    const build=typeof module!=='undefined'?require('./structure.js'):frontage;
    scene.frame=build(scene);
    if(whole){
      const assemble=typeof module!=='undefined'?require('./building.js'):buildingFrame;
      scene.building=assemble(scene,index);
    }
    return scene;
  }

  function intersect(o,p,d){
    if(o.cut){
      let best=Infinity;
      for(const part of o.cut)best=Math.min(best,intersect(part,p,d));
      return best;
    }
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

  // One splintered through-hole per board. Use the same strips for all
  // depth, colour, reflection and picking passes. No screen-space decal.
  function pierce(o,point){
    const k=o.mat===23?(Math.abs(o.c[0])<.01||Math.abs(o.c[0]-12.8)<.01?2:0):
      Math.abs(o.h[0]-.066)<Math.abs(o.h[2]-.066)?2:0;
    const x=point[k]-o.c[k],y=point[1]-o.c[1],w=o.h[k],h=o.h[1];
    const pieces=[];
    function strip(a,b,lo,hi){
      a=Math.max(a,-w);b=Math.min(b,w);lo=Math.max(lo,-h);hi=Math.min(hi,h);
      if(b-a<.00001||hi-lo<.00001)return;
      const center=o.c.slice(),half=o.h.slice(),record=o.record.slice();
      center[k]+=(a+b)*.5;center[1]+=(lo+hi)*.5;half[k]=(b-a)*.5;half[1]=(hi-lo)*.5;
      record.set(center);record.set(half,4);
      pieces.push({c:center,h:half,q:o.q,type:0,record});
    }
    const radius=.051,rows=24;
    strip(-w,w,-h,y-radius);strip(-w,w,y+radius,h);
    for(let i=0;i<rows;i++){
      const t=(i+.5)/rows*2-1;
      const r=.029*Math.sqrt(1-t*t)*(.96+.1*Math.sin(i*37+o.id));
      const shift=.0035*Math.sin(i*89+o.id);
      const a=y-radius+2*radius*i/rows,b=y-radius+2*radius*(i+1)/rows;
      strip(-w,x-r+shift,a,b);strip(x+r+shift,w,a,b);
    }
    o.cut=pieces;
  }

  // The break travels along the face hit by the shot. Constrain each long
  // piece to that vertical slice and solve translation and pitch together.
  function fracture(game,o,hit,d){
    const normal=o.mat===23?.0765:.066;
    const k=o.support?2:Math.abs(o.h[0]-normal)<Math.abs(o.h[2]-normal)?0:2;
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
          if(b===f||b.k!==k||Math.abs(b.at[2-k]-at[2-k])>=b.h[2-k]+h[2-k]-.004||
            Math.abs(Math.cos(b.angle))>.025||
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
      for(const o of this.scene.objects){
        o.removed=!!o.replaced;
        if(o.cut)o.cut=null;
      }
      this.scene.frame.reset();
      this.building=this.scene.building;
      this.building?.reset();
      this.holes=0;this.panes=0;this.posts=0;
      this.pos=[12.80,-.02,-9.6]; this.yaw=-.15;this.pitch=.20;
      this.eyeY=1.60;this.ammo=6;this.reload=0;this.cool=0;this.removed=0;
      this.age=0;this.stride=0;this.bob=0;this.vy=0;this.kick=0;
      this.effects=[];this.timber=[];this.impact=0;this.guide=0;this.aligned=false;this.dust=null;
      this.retired=false;this.tour=null;this.bore=null;
      this.entered=false;this.revision++;this.floor=-.02;this.last=null;
      if(this.structural){
        this.pos=[7.62,-.02,-9.6];this.aimAt(this.scene.frame.nodes[2].shaft.c);
        this.tour={index:0};
      }
    }
    // Start in the aisle facing the first lamp with normal walk controls.
    startAtBar(){
      this.floor=.95;this.pos=[4.6,this.floor,4.2];
      this.eyeY=this.floor+1.62;this.entered=true;
      this.aimAt([2.5,2.22,5.25]);
    }
    // Three repeatable firing positions. Use the same ray and triggers
    // as free play. Moving the aim never changes which joint is loaded.
    postTest(i){
      this.reset();
      const [x,z,px,pz]=[[22.9,5.9,15.16,4.44],[7.6,-10,6.112,-2.36],[10.3,1.57,7.31,5.49]][i];
      const target=this.building.posts.find(b=>Math.hypot(b.x-px,b.z-pz)<.02);
      this.floor=i===2?.95:-.02;
      this.pos=[x,this.floor,z];this.eyeY=this.floor+1.62;
      this.aimAt([px,i===2?3.36:2.93,pz]);
      return target;
    }
    aimAt(point){
      const d=unit(sub(point,this.eye));
      this.yaw=Math.atan2(d[0],d[2]);this.pitch=Math.asin(d[1]);
    }
    follow(){
      const tour=this.tour;
      if(!tour?.target||this.age<tour.start)return;
      const t=clamp((this.age-tour.start)/.73,0,1),a=t*t*(3-2*t);
      this.aimAt(tour.target);
      this.yaw=tour.yaw+(this.yaw-tour.yaw)*a;this.pitch=tour.pitch+(this.pitch-tour.pitch)*a;
      if(t===1)tour.target=null;
    }
    get eye(){return [this.pos[0],this.eyeY+this.bob,this.pos[2]];}
    get direction(){
      const a=this.yaw,b=this.pitch+this.kick*.05;
      return [Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)];
    }
    look(dx,dy){
      if(dx||dy){this.guide=0;this.tour=null;}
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
      this.scene.frame.parts.forEach(test);
      if(this.building)for(const b of this.building.flexed)if(!b.failed)b.parts.forEach(test);
      if(this.building)for(const b of this.building.fallen)b.parts.forEach(test);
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
      if(x< -6||x>(this.building?27:21)||z< -14||z>25)return;
      const near=this.scene.bins.get(cell(x,z))||[];
      const nearby=near.concat(this.scene.frame.solids);
      if(this.building)for(const b of this.building.flexed)if(!b.failed&&Math.abs(x-b.x)<6&&Math.abs(z-b.z)<6)
        nearby.push(...b.parts);
      if(this.building)for(const b of this.building.fallen)if(Math.abs(x-b.x)<6&&Math.abs(z-b.z)<6)
        nearby.push(...b.parts);
      for(const o of nearby){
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
      // A resting plank is a low step. Test the local height along its
      // length so stacked debris can obstruct the same capsule as a beam.
      if(this.structural||this.building)for(const f of this.timber){
        if(!f.sleep)continue;
        const k=f.k,s=Math.sin(f.angle),c=Math.cos(f.angle);
        const along=(k===0?x:z)-f.at[k],across=(k===0?z:x)-f.at[2-k];
        if(Math.abs(across)>f.h[2-k]+radius||
          Math.abs(along)>f.h[1]*Math.abs(s)+f.h[k]*Math.abs(c)+radius)continue;
        const length=Math.abs(s)>.05?clamp(along/s,-f.h[1],f.h[1]):f.h[1]*Math.sign(c);
        const top=f.at[1]+length*c+f.h[k]*Math.abs(s);
        if(top<=floor||f.at[1]-f.h[1]*Math.abs(c)-f.h[k]>bottom+1.79)continue;
        if(top>bottom+.232)return;
        if(Math.abs(across)<f.h[2-k]+.055)floor=top;
      }
      this.pos[0]=x;this.pos[2]=z;
      if(floor>=bottom){this.pos[1]=floor;this.vy=0;}
      this.floor=floor;
    }
    tick(side=0,forward=0,sprint=false){
      this.age+=step;
      if(side||forward)this.tour=null;
      this.follow();
      if(this.building)this.building.tick(this,step);
      else this.scene.frame.tick(this,step);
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
    // A decorative knee brace can block a shot without breaking the
    // column. A collar hit counts only if the ray reaches wood behind it.
    shaftHit(hit,d=this.direction){
      const b=hit?.obj.assembly;
      if(!this.building||b?.kind!=='Post'||b.failed)return null;
      if(hit.obj===b.shaft)return hit.point;
      const t=intersect(b.shaft,this.eye,d);
      return t>=hit.distance-.002&&t<hit.distance+.18?add(this.eye,mul(d,t)):null;
    }
    fire(){
      if(this.reload||this.cool>0)return;
      if(!this.ammo){this.load();return;}
      const d=this.direction, hit=this.cast();
      this.guide=0;
      this.ammo--;this.cool=.26;this.kick=1;
      const event={hit,board:false};
      if(hit){
        const o=hit.obj;
        const cut=this.shaftHit(hit,d);
        if(cut){
          this.building.damage(o,cut,d);
          this.posts++;this.revision++;event.support=true;
          this.dust={at:hit.point,start:this.age};
        }else if(!this.building&&o.support){
          this.scene.frame.breakPost(o.support);
          this.posts++;this.revision++;event.support=true;
          fracture(this,o.support.shaft,hit.point,d);
          this.dust={at:hit.point,start:this.age};
        }else if(o.mat===4){
          this.panes++;this.revision++;o.removed=true;event.glass=true;
        }else if(o.board&&(this.structural||this.building)&&!o.assembly?.failed&&!o.cut&&this.holes<24){
          pierce(o,hit.point);this.holes++;this.revision++;event.hole=true;
          if(this.structural&&Math.abs(o.c[2])<.01)this.bore={board:o,at:[hit.point[0],hit.point[1],0]};
          this.dust={at:hit.point,start:this.age};
        }else if(o.board&&!o.assembly?.failed){
          if(this.bore?.board===o)this.bore=null;
          this.removed++;this.revision++;o.removed=true;event.board=true;
          this.building?.damage(o);
          fracture(this,o,hit.point,d);
          this.dust={at:sub(hit.point,mul(d,.15)),start:this.age};
          // One layer of penetration. Trace the remainder from the same
          // origin with that board absent, stopping at the next solid.
          event.beyond=this.cast(this.eye,d,Math.min(65,hit.distance+18));
        }
        let seed=(o.id+1)*131+this.removed;
        const r=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5;
        if(event.glass){
          const width=o.h[0]>o.h[2]?0:2;
          for(let i=0;i<65;i++){
            const at=o.c.slice();at[width]+=2*r()*o.h[width];at[1]+=2*r()*o.h[1];
            this.effects.push({at,h:[.044+.064*r(),.071+.086*r(),.003],glass:true,
              velocity:add([r()*2,1+r()*3,r()*2],mul(d,.87)),axis:unit([r(),r(),r()]),
              angle:width?1.57:0,spin:9+r()*22,floor:o.c[1]>5?4.91:.95,age:0,life:3+r(),
              paint:[.35,.56,.61,2]});
          }
        }
        for(const strike of event.glass?[]:[hit,event.beyond]){
          if(!strike)continue;
          const floor=strike.obj.c[1]-strike.obj.h[1]>4.85?4.91:.95;
          for(let k=0;k<(strike===hit&&(o.board||cut)?36:7);k++){
            this.effects.push({at:sub(strike.point,mul(d,.036)),h:[.004,.039+r()*.059,.005],
            velocity:sub([r()*5,1+r()*5,r()*5],mul(d,.94)),axis:unit([r(),1,r()]),
            angle:0,spin:14+r()*20,floor:Math.min(floor,strike.point[1]-.01),age:0,life:.84+r()*.75,
            paint:[.64,.35,.135,1]});
          }
        }
        if(this.effects.length>600)this.effects.splice(0,this.effects.length-600);
      }
      if(this.tour){
        const tour=this.tour;
        const targets=[this.scene.frame.nodes[3].shaft.c,[8.60,3.34,0],[7.397,3.84,0]];
        const match=[event.support,event.support,event.glass,event.hole];
        if(!tour.target&&match[tour.index]){
          Object.assign(tour,{target:targets[tour.index],yaw:this.yaw,pitch:this.pitch,
            start:this.age+(tour.index===1?2.1:1.35)});
          tour.index++;
        }else this.tour=null;
      }
      this.last=event;
      if(!this.ammo)this.load();
      return event;
    }
  }
  // Revisions are per consumer. Only a single edit on a fully supported
  // building may be bounded by the board's original volume.
  function isolatedBoard(game,revision){
    const b=game.building,e=game.last;
    return revision>=0&&game.revision===revision+1&&b&&!b.fallen.length&&!b.pending&&
      !b.active.length&&(e?.hole||e?.board)?e:null;
  }
  return {Game,unpack,add,sub,mul,cross,unit,axis,conj,rotate,step,clamp,isolatedBoard};
})();
if(typeof module!=='undefined')module.exports=Live;
