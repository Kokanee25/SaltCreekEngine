// Whole-house stress test for the exported Occidental. The graph owns
// assemblies, while the draw and picking passes still see individual pieces.
function buildingFrame(scene,index){
  const {objects,frame}=scene, near=(a,b)=>Math.abs(a-b)<.005;
  const width=12.8,depth=21.95,dx=width/5,dz=depth/8;
  const ix=x=>Math.max(0,Math.min(4,Math.floor(x/dx)));
  const iz=z=>Math.max(0,Math.min(7,Math.floor(z/dz)));
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  const nearest=(list,x,z)=>list.reduce((a,b)=>
    Math.hypot(b.x-x,b.z-z)<Math.hypot(a.x-x,a.z-z)?b:a);
  const groups=[],walls=[],posts=[],floors=[],roofs=[],porch=[],stairs=[];
  function group(list,kind,level,x,z,k=0){
    const b={kind,level,x,z,k,id:groups.length,parts:[],below:[],adj:[],path:[],
      mass:0,wood:0,foot:Infinity,top:-Infinity};
    groups.push(b);list.push(b);return b;
  }
  function attach(b,o){
    if(o.assembly)throw Error('Two owners for member '+o.id);
    o.assembly=b;o.structural=true;
    b.parts.push(o);
    const v=8*o.h[0]*o.h[1]*o.h[2];
    b.mass+=v;
    if(o.board)b.wood+=v;
    b.foot=Math.min(b.foot,o.c[1]-o.size[1]);b.top=Math.max(b.top,o.c[1]+o.size[1]);
  }
  // Use the construction order in Scene::structure, with geometric
  // landmarks instead of record offsets. Stop before the hitching rail.
  const at=(after,match)=>{
    const i=objects.findIndex(o=>o.id>after&&match(o));
    if(i<0)throw Error('Missing Occidental landmark after '+after);
    return i;
  };
  const lid=at(0,o=>near(o.c[1],8.36)&&near(o.h[2],11.075));
  const corner=at(lid,o=>o.type===1&&near(o.h[1],1.98)&&near(o.c[0],12.7));
  const beams=at(corner,o=>near(o.c[1],4.448)&&o.size[2]>6);
  const rails=at(beams,o=>near(o.c[1],5.825));
  const flights=at(rails,o=>o.c[1]<2);
  const outside=at(flights,o=>o.c[2]>22&&o.c[1]<1);
  const wrap=at(outside,o=>near(o.c[2],-2.4)&&o.size[0]>7);
  const columns=at(wrap,o=>near(o.c[1],.475));
  const deck=at(columns,o=>near(o.c[1],4.83)&&o.size[0]>7);
  const fascia=at(deck,o=>near(o.c[1],4.9)&&o.size[0]>6);
  const end=at(fascia,o=>o.type===1&&near(o.c[2],-3.75));
  const original=objects.length;
  const stats={fixed:0,curtains:0,split:0,attached:0};
  // The native roof, backing sheets and some joists are single boxes.
  // Partition at bay edges, retaining the exact outside faces.
  function pieces(o,axes,own){
    let parts=[o];
    for(const [k,cuts] of axes){
      if(o.type!==0||o.size[k]<.4)continue;
      const next=[];
      for(const p of parts){
        const a=p.c[k]-p.size[k],b=p.c[k]+p.size[k];
        const edges=[a,...cuts.filter(x=>x>a+.02&&x<b-.02),b];
        if(edges.length===2){next.push(p);continue;}
        for(let i=1;i<edges.length;i++){
          const c=p.c.slice(),h=p.size.slice(),q=[0,0,0,1],record=p.record.slice();
          c[k]=(edges[i-1]+edges[i])/2;h[k]=(edges[i]-edges[i-1])/2;
          record.set(c);record.set(h,4);record.set(q,8);
          next.push({...p,c,h,size:h.slice(),q,record});
        }
      }
      parts=next;
    }
    if(parts.length>1){
      o.replaced=true;stats.split++;
      for(const p of parts){p.id=objects.length;objects.push(p);index(p);}
    }
    for(const p of parts)attach(own(p.c[0],p.c[2]),p);
  }
  const grid=[[0,[dx,2*dx,3*dx,4*dx]],[2,Array.from({length:7},(_,i)=>(i+1)*dz)]];
  function tile(list,x,z){
    const i=ix(x),j=iz(z),roof=list===roofs;
    return list.find(b=>b.i===i&&b.j===j)||
      Object.assign(group(list,roof?'Roof':'Floor',roof?4:2,(i+.5)*dx,(j+.5)*dz,(i+j)%2*2),{i,j});
  }
  for(const o of objects.slice(0,lid)){
    if(o.c[1]<2){stats.fixed++;continue;}
    pieces(o,grid,(x,z)=>tile(floors,x,z));
  }
  pieces(objects[lid],grid,(x,z)=>tile(roofs,x,z));
  // A wall panel is one storey of one wall line. Window frames, doors,
  // cornices and the false front ride with that panel.
  function panel(o){
    const [x,y,z]=o.c;
    const level=y>4.91?3:1;
    const k=o.mat===23?(near(x,0)||near(x,width)?0:2):near(o.h[0],.066)?0:2;
    const along=k?ix(x):iz(z),line=Math.round(o.c[k]*100);
    return walls.find(b=>b.k===k&&b.level===level&&b.along===along&&b.line===line)||
      Object.assign(group(walls,'Wall',level,k?(along+.5)*dx:x,k?z:(along+.5)*dz,k),{line,along});
  }
  const lining=objects.slice(lid+1,corner),boards=lining.filter(o=>o.board);
  for(const o of boards)attach(panel(o),o);
  function cladding(x,y,z){
    let best=Infinity,owner;
    for(const o of boards){
      if((y>4.91)!==(o.c[1]>4.91))continue;
      const d=(x-o.c[0])**2+(z-o.c[2])**2;
      if(d<best){best=d;owner=o.assembly;}
    }
    return owner;
  }
  for(const o of lining){
    if(o.board)continue;
    // Baked lace triangles are decoration, not movable frame members.
    if(o.type===3){o.replaced=true;stats.curtains++;continue;}
    attach(cladding(...o.c),o);
  }
  for(const o of objects.slice(fascia,end)){
    pieces(o,[grid[0]],x=>cladding(x,5,0));
  }
  const columnParts=objects.slice(corner,beams).concat(objects.slice(columns,deck));
  for(const o of columnParts)if(near(o.size[1],1.98)&&o.size[0]<.12){
    const [x,,z]=o.c;
    Object.assign(group(posts,'Post',1,x,z,x>14?0:2),{shaft:o});
  }
  if(posts.length!==25)throw Error('Unexpected Occidental columns');
  for(const o of columnParts){
    if(o.c[1]<.95){stats.fixed++;continue;}
    attach(nearest(posts,o.c[0],o.c[2]),o);
  }
  for(const o of objects.slice(beams,flights)){
    if(o.id<rails)pieces(o,grid,(x,z)=>nearest(floors,x,z));
    else attach(nearest(floors,o.c[0],o.c[2]),o);
  }
  for(const [x,z] of [[12.16,17.78],[10.85,9.65],[-.635,18.415]])
    group(stairs,'Stair',2,x,z,2);
  for(const o of objects.slice(flights,outside))attach(nearest(stairs,o.c[0],o.c[2]),o);
  stats.fixed+=wrap-outside;
  const side=posts.filter(b=>b.x>15).sort((a,b)=>a.z-b.z);
  const ends=(a,b)=>group(porch,'Balcony',2,(a.x+b.x)/2,(a.z+b.z)/2,a.x===b.x?0:2).below.push(a,b);
  const front=posts.filter(b=>b.z< -2).sort((a,b)=>a.x-b.x);
  for(const line of [front,side])for(let i=1;i<line.length;i++)ends(line[i-1],line[i]);
  const bays=porch.filter(b=>b.k===0&&b.z>0);
  for(const span of frame.spans)for(const {o} of span.parts)attach(nearest(porch,span.x,-2.36),o);
  for(const o of objects.slice(wrap,columns).concat(objects.slice(deck,fascia))){
    if(o.replaced||o.assembly)continue;
    if(o.c[1]<2){stats.fixed++;continue;}
    if(o.size[2]>4)pieces(o,[[2,side.map(b=>b.z)]],(x,z)=>nearest(porch,x,z));
    else attach(nearest(porch,o.c[0],o.c[2]),o);
  }
  if(bays.length!==3||front.length!==6||objects.slice(0,end).some(o=>!o.replaced&&!o.assembly&&o.c[1]>2))
    throw Error('Unassigned Occidental framing');
  // Upstairs furniture and suspended fixtures follow their nearest deck.
  // Lower furnishing and the masonry foundation stay on grade.
  for(const o of objects.slice(end,original)){
    const [x,y,z]=o.c;
    if(o.assembly||o.type===3||x<0||x>12.81||z<0||z>22||o.mat===20)continue;
    if(near(x,7.31)&&near(z,4.1)){
      attach(nearest(floors,x,z),o);stats.attached++;continue;
    }
    if(y<3.79||near(z,11.112))continue;
    attach(nearest(y>6.7?roofs:floors,x,z),o);stats.attached++;
  }
  const base=posts.concat(walls.filter(b=>b.level===1));
  // Reserve one short, anchored foot per post. It shares the original
  // horizontal bin and only becomes visible on a direct shaft hit.
  for(const b of posts){
    const o=b.shaft;
    b.stub={...o,id:objects.length,c:o.c.slice(),h:o.h.slice(),size:o.size.slice(),q:o.q.slice(),
      removed:true,record:o.record.slice()};
    objects.push(b.stub);index(b.stub);
  }
  const high=walls.filter(b=>b.level===3);
  for(const b of floors.concat(roofs)){
    const list=b.level===2?floors:roofs;
    b.adj=list.filter(a=>Math.abs(a.i-b.i)+Math.abs(a.j-b.j)===1);
    b.below=(b.level===2?base:high).filter(a=>Math.abs(a.x-b.x)<dx/2+.16&&
      Math.abs(a.z-b.z)<dz/2+.16&&a.x<13&&a.z>-.5);
  }
  for(const b of high){
    b.below=floors.filter(a=>Math.abs(a.x-b.x)<dx/2+.19&&Math.abs(a.z-b.z)<dz/2+.19);
    // Double-height areas carry the plate straight down the wall line.
    if(!b.below.length)b.below=base.filter(a=>dist(a,b)<1.7);
  }
  for(const b of stairs){
    const landing=b.parts.reduce((a,o)=>o.c[1]>a.c[1]?o:a);
    b.below=[nearest(floors,landing.c[0],landing.c[2])];
  }
  for(const b of groups){
    b.mass=Math.max(.08,b.mass);
    b.mid=(b.foot+b.top)*.5;
    b.sign=(b.k===0?b.x<6.4:b.z<10.9)?-1:1;
    if(b.kind==='Stair'){
      const stringer=b.parts.find(o=>o.size[1]>1.9&&o.size[2]>1.4);
      b.pitch=Math.atan2(stringer.size[1],stringer.size[2]);
      b.sign=b.z>14?-1:1;
    }
  }
  const active=[],fallen=[];
  const entrance=base.filter(b=>b.x>6.2&&b.z<8.4);
  const state={groups,base,entrance,posts,floors,roofs,walls,porch,stairs,stats,active,fallen,reset,tick,damage,release};
  const flex=typeof module!=='undefined'?require('./flex.js'):timberJoints;
  const joints=flex(state,prepare,pose,fail);
  // A compact height field of resting debris, sampled at half-metre
  // intervals. Bound each layer's contribution so balusters, lamps and
  // narrow trim cannot hold up an entire section.
  const rubble=new Float32Array(48*64);
  function contact(b,deposit,low){
    let sum=0,n=0;
    for(const o of b.parts){
      if(o.removed||o.size[0]+o.size[2]<.3)continue;
      const [x,y,z]=o.c,[u,v,w]=o.size;
      if(!deposit&&y-v>low+.36)continue;
      const x0=Math.max(0,Math.floor(2*(x-u)+8)),x1=Math.min(47,Math.floor(2*(x+u)+8));
      const z0=Math.max(0,Math.floor(2*(z-w)+12)),z1=Math.min(63,Math.floor(2*(z+w)+12));
      for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
        const key=i+j*48;
        if(deposit)rubble[key]=Math.max(rubble[key],Math.min(b.ground+.38,y+v));
        else{sum+=Math.max(b.ground,rubble[key]);n++;}
      }
    }
    return n?sum/n:b.ground;
  }
  // Build an acyclic load path from the foundation upwards. Allow a
  // cantilever of one joist bay or two roof bays. Never let a floating
  // ring of neighbours keep itself up.
  function solve(initial=false){
    const order=[];
    function link(b,list){
      if(b.failed)return;
      b.path=list.filter(a=>a.depth>=0);
      if(!b.path.length&&b.level!==1)return;
      b.depth=0;order.push(b);
    }
    for(const b of groups){b.depth=-1;b.load=b.mass;b.path=[];}
    for(const b of base)link(b,[]);
    function deckPaths(list,reach){
      for(const b of list)link(b,b.below);
      for(let d=1;d<=reach;d++)for(const b of list){
        if(b.failed||b.depth>=0)continue;
        const path=b.adj.filter(a=>a.depth===d-1);
        if(path.length){b.path=path;b.depth=d;order.push(b);}
      }
    }
    deckPaths(floors,1);
    for(const b of porch.concat(stairs,high))link(b,b.below);
    deckPaths(roofs,2);
    for(let i=order.length-1;i>=0;i--){
      const b=order[i];
      for(const a of b.path)a.load+=b.load/b.path.length;
    }
    if(initial&&order.length!==groups.length)throw Error('Uncarried assemblies '+groups.filter(b=>b.depth<0).map(b=>b.kind+b.id));
    let maxRatio=0;
    for(const b of groups){
      if(initial)b.capacity=2.35*b.load+.45;
      if(b.failed)continue;
      const strength=b.capacity*(b.wood?Math.max(0,1-b.lost/b.wood):1);
      b.ratio=b.load/Math.max(.001,strength);
      maxRatio=Math.max(maxRatio,b.ratio);
    }
    // Losing wood changes capacity, but an intact, fully supported frame
    // below yield has no deflection to integrate. Starting and settling an
    // empty joint step would erase the hit and invalidate the whole scene.
    if(!initial){
      if(!fallen.length&&!state.pending&&order.length===groups.length&&maxRatio<=1){
        state.stress=maxRatio;
      }else joints.update();
    }
    state.pending=state.flexing;
  }
  function reset(){
    for(const b of groups){
      if(b.stub)b.stub.removed=true;
      if(b.break){
        const {foot,mid,shaft,rest}=b.break;
        b.foot=foot;b.mid=mid;
        b.shaft.h[1]=shaft;b.shaft.record[5]=shaft;
        b.rest=rest;b.break=null;
      }
      if(b.rest)for(const p of b.rest){
        const {o,c,q,size}=p;
        o.c=c.slice();o.q=q.slice();o.size=size.slice();o.record.set(c);o.record.set(q,8);
      }
      Object.assign(b,{failed:false,flexed:false,lost:0,dy:0,v:0,angle:0,w:0,quiet:0,age:0});
    }
    fallen.length=active.length=0;
    rubble.fill(0);state.peak=state.moving=0;joints.reset();solve(true);
  }
  function prepare(b){
    if(!b.rest)b.rest=b.parts.map(o=>{
      o.record=o.record.slice();
      return {o,c:o.c.slice(),q:o.q.slice(),size:o.size.slice()};
    });
  }
  function fail(b){
    if(b.failed)return;
    b.failed=true;b.pivoting=false;
    prepare(b);
    // Split strips are in world coordinates. Retire the single pierced
    // plank when the containing panel tears away.
    for(const o of b.parts)if(o.cut)o.removed=true;
    const upright=b.level===1||b.level===3;
    b.limit=b.pitch??(upright?Math.PI/2:Math.min(.52,b.angle+.09+Math.abs(b.turn)*.18));
    b.w=upright?.54:Math.max(.22,Math.abs(b.turn));
    fallen.push(b);active.push(b);state.peak=Math.max(active.length,state.peak);
  }
  function sever(b,point,dir){
    const {shaft,stub}=b,y=point[1];
    const bottom=shaft.c[1]-shaft.h[1],top=shaft.c[1]+shaft.h[1];
    if(y<bottom+.16||y>top-.24)return;
    prepare(b);
    b.break={foot:b.foot,mid:b.mid,shaft:shaft.h[1],rest:b.rest};
    stub.removed=false;stub.c[1]=(bottom+y-.035)/2;
    stub.h[1]=stub.size[1]=stub.c[1]-bottom;
    stub.record[1]=stub.c[1];stub.record[5]=stub.h[1];
    b.foot=y+.035;b.mid=(b.foot+b.top)/2;
    b.k=Math.abs(dir[0])>Math.abs(dir[2])?0:2;
    b.sign=Math.sign(dir[b.k])||1;
    shaft.h[1]=shaft.record[5]=(top-b.foot)/2;
    b.rest=b.rest.filter(p=>p.o===shaft||p.c[1]>y).map(p=>{
      if(p.o!==shaft)return p;
      const c=p.c.slice(),size=p.size.slice();
      c[1]=(top+b.foot)/2;size[1]=shaft.h[1];
      return {...p,c,size};
    });
    pose(b,true);
  }
  function damage(o,point,dir){
    const b=o.assembly;
    if(!b||b.failed)return;
    if(b.kind==='Post'){
      if(point)sever(b,point,dir);
      fail(b);
    }
    else if(o.board)b.lost+=8*o.h[0]*o.h[1]*o.h[2];
    solve();
  }
  function release(cornerOnly){
    for(const b of cornerOnly?entrance:base)fail(b);
    solve();
  }
  // Each assembly pitches about a horizontal axis. Project all its
  // member bounds for contact, without allocating a rigid body per board.
  function pose(b,supported=false){
    const k=b.k,s=b.sign*Math.sin(b.angle),c=Math.cos(b.angle);
    const t=(k===0?1:-1)*b.sign*Math.sin(b.angle/2),r=Math.cos(b.angle/2);
    let low=Infinity;
    const slide=!supported&&b.level%2?s*(b.mid-b.foot)*.72:0;
    for(const p of b.rest){
      const {o,c:a,size:h,q}=p;
      if(o.removed)continue;
      if(o.cut)for(const part of o.cut){
        part.c[1]+=a[1]+b.dy-o.c[1];part.record[1]=part.c[1];
      }
      const u=a[k]-(k===0?b.x:b.z),v=a[1]-b.mid;
      o.c[k]=a[k]+(c-1)*u+s*v+slide;
      o.c[1]=b.mid+b.dy+c*v-s*u;
      o.size[k]=c*h[k]+Math.abs(s)*h[1];
      o.size[1]=c*h[1]+Math.abs(s)*h[k];
      const d=o.q;
      if(k===0){
        d[0]=q[0]*r+q[1]*t;d[1]=q[1]*r-q[0]*t;d[2]=q[2]*r+q[3]*t;d[3]=q[3]*r-q[2]*t;
      }else{
        d[0]=q[0]*r+q[3]*t;d[1]=q[1]*r+q[2]*t;d[2]=q[2]*r-q[1]*t;d[3]=q[3]*r-q[0]*t;
      }
      // Rotating a world AABB twice makes a diagonal stringer's empty
      // corners prop up a stair flight. Project the original local box
      // using the composed inverse rotation instead.
      if(Math.abs(q[3])<.999999){
        const x=d[0],y=d[1],z=d[2],w=d[3],u=o.h[0],v=o.h[1],a=o.h[2];
        o.size[1]=2*Math.abs(x*y+z*w)*u+Math.abs(1-2*(x*x+z*z))*v+2*Math.abs(y*z-x*w)*a;
        o.size[k]=k===0?
          Math.abs(1-2*(y*y+z*z))*u+2*Math.abs(x*y-z*w)*v+2*Math.abs(x*z+y*w)*a:
          2*Math.abs(x*z-y*w)*u+2*Math.abs(y*z+x*w)*v+Math.abs(1-2*(x*x+y*y))*a;
      }
      low=Math.min(low,o.c[1]-o.size[1]);
    }
    if(!Number.isFinite(low))return null;
    if(!supported&&!b.landed&&low<b.ground+.48){
      if(b.level>1)b.ground=contact(b,false,low);
      b.landed=true;
    }
    const lift=supported?0:Math.max(0,b.ground-low);
    for(const {o} of b.rest)if(!o.removed){
      o.c[1]+=lift;o.record.set(o.c);o.record.set(o.q,8);
    }
    return lift;
  }
  function tick(game,dt){
    if(!state.pending&&!active.length)return;
    if(joints.step(game,dt))solve();
    state.pending=state.flexing;
    for(let i=active.length-1;i>=0;i--){
      const b=active[i];
      b.age++;
      if(b.age===1){
        b.ground=b.x<0?0:.95;b.landed=false;
      }
      b.v-=9.81*dt;b.dy+=b.v*dt;
      if(b.pivoting){
        // The low edge has run into the boardwalk. Gravity now acts
        // about that edge (I = m L² / 3) until the other end strikes.
        b.w-=dt*1.5*9.81*Math.cos(b.angle)/b.length;
        b.angle=Math.max(0,b.angle+b.w*dt);
        if(!b.angle)b.w=0;
      }else if(b.angle<b.limit){
        b.w+=dt*(b.level%2?4.7:1.6);
        b.angle=Math.min(b.limit,b.angle+b.w*dt);
      }
      const lift=pose(b);
      if(lift===null){active.splice(i,1);continue;}
      if(lift>0){
        game.impact=Math.max(game.impact,-b.v);
        if(b.ends&&!b.pivoting){
          b.pivoting=true;b.limit=0;
          b.w=Math.min(0,.25*b.w+1.5*Math.cos(b.angle)*b.v/b.length);
        }
        b.dy+=lift;
        if(b.pivoting&&b.angle)b.v=.5*b.length*Math.cos(b.angle)*b.w;
        else b.v=Math.max(0,-b.v*.105);
      }
      b.quiet=lift>0&&b.v<.035&&b.angle===b.limit?b.quiet+1:0;
      if(b.quiet>=6){contact(b,true);active.splice(i,1);}
    }
    state.moving=active.length;
    if(state.pending)for(const b of state.flexed)if(!b.failed&&Math.abs(b.v)+Math.abs(b.turn)>.0001)state.moving++;
    state.peak=Math.max(state.peak,state.moving);
    if(!active.length&&!state.pending){game.revision++;game.last=null;}
  }
  return state;
}
if(typeof module!=='undefined')module.exports=buildingFrame;
