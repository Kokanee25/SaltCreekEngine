// Downward displacements in metres. Weight proxies use the same volume
// units as the bearing graph. These are gameplay parameters for timber
// joints, not tabulated lumber properties.
function timberJoints(state,prepare,pose,fail){
  const {groups,posts,porch,floors}=state;
  const elastic=[],travelling=[];
  state.flexed=travelling;
  const joints=posts.map(post=>({post,spans:porch.filter(b=>b.below.includes(post))}))
    .filter(j=>j.spans.length);
  const jointAt=new Map(joints.map(j=>[j.post,j]));
  for(const b of porch){
    b.mid=4.66; // beam centre, below the handrail
    b.ends=b.below.map(p=>jointAt.get(p));
    b.length=Math.hypot(b.below[0].x-b.below[1].x,b.below[0].z-b.below[1].z);
    b.k=b.below[0].x===b.below[1].x?2:0;
  }
  const supported=groups.filter(b=>!b.ends&&b.level>1).sort((a,b)=>a.level-b.level);
  function reset(){
    elastic.length=travelling.length=0;
    for(const j of joints)j.drop=j.speed=0;
    for(const b of groups){
      b.axis??=b.k;b.outward??=b.sign;
      b.k=b.axis;b.sign=b.outward;
      b.lever=b.wear=b.bending=b.drop=b.speed=b.slope=b.turn=b.sag=0;
      b.direct=b.below.slice();
    }
    Object.assign(state,{deflection:0,maxDeflection:0,stress:0,creak:0,snaps:0,flexing:false});
  }
  // A tip spring has k = 3 EI / L^3. Two spans meeting on the same
  // post share displacement, velocity and the reaction at the joint.
  function integrate(j,force,k,mass,dt){
    const damping=1.12*Math.sqrt(k*mass);
    j.speed+=dt*(force-k*j.drop-damping*j.speed)/mass;
    j.drop=Math.max(0,j.drop+dt*j.speed);
    if(Math.abs(force/k-j.drop)<.0004&&Math.abs(j.speed)<.002){
      j.drop=force/k;j.speed=0;
    }else state.flexing=true;
  }
  function stiffness(b,length,EI){
    return 3*EI*(1-.7*b.wear)/(length**3);
  }
  function update(){
    elastic.length=0;
    for(const b of floors){
      b.lever=0;
      if(b.failed||b.depth<0)continue;
      const missing=b.direct.filter(a=>a.failed);
      if(!missing.length)continue;
      const lost=missing.reduce((a,c)=>a.load>c.load?a:c);
      const x=lost.x-b.x,z=lost.z-b.z;
      const k=Math.abs(x)>Math.abs(z)?0:2;
      // Pitch towards the lost bearing. A bridged bay spans back to
      // the adjacent joist line.
      // Keep the current bending plane if another bearing is lost
      // during the swing, so the member cannot flip axes in one step.
      if(!b.flexed){b.k=k;b.sign=Math.sign(k===0?x:z)||1;}
      b.lever=b.depth>0?2.7:Math.max(1,Math.abs(b.k===0?x:z)+.45);
      b.share=missing.length/b.direct.length;
      elastic.push(b);
    }
    state.flexing=true;
  }
  function bend(b,dy,slope,dt){
    if(!b.flexed&&dy===0&&slope===0)return;
    prepare(b);
    if(!b.flexed){travelling.push(b);b.flexed=true;}
    const angle=Math.asin(Math.max(-.55,Math.min(.55,slope)));
    b.turn=(angle-b.slope)/dt;
    b.slope=angle;b.sign=Math.sign(angle)||b.sign;
    b.v=(dy-b.dy)/dt;b.dy=dy;b.angle=Math.abs(angle);
    b.sag=Math.max(0,-dy);
    pose(b,true);
  }
  function step(game,dt){
    if(!state.flexing)return false;
    state.flexing=false;state.deflection=state.stress=0;
    let changed=false;
    // Parallel springs at a lost bearing. The force from a span with
    // both ends detached no longer contributes to the adjacent beams.
    for(const j of joints){
      if(!j.post.failed)continue;
      let mass=0,k=0;
      for(const b of j.spans)if(!b.failed&&b.depth>=0){
        mass+=b.load/2;k+=stiffness(b,b.length,660);
      }
      if(!k)continue;
      integrate(j,9.81*mass,k,mass,dt);
      state.deflection=Math.max(state.deflection,j.drop);
    }
    for(const b of porch)if(!b.failed&&b.depth>=0){
      const [left,right]=b.ends;
      const a=left.drop,c=right.drop;
      b.bending=stiffness(b,b.length,660)*Math.abs(c-a)*b.length/30.5;
      bend(b,-(a+c)/2,(c-a)/b.length,dt);
    }
    for(const b of elastic){
      const k=stiffness(b,b.lever,540);
      integrate(b,9.81*b.load*b.share,k,b.load,dt);
      b.bending=k*b.drop*b.lever/60;
      state.deflection=Math.max(state.deflection,b.drop);
    }
    // Carry a deflected bearing into its loads. Process primary joists
    // before bridging joists, then partitions, stair landings and roof.
    for(const b of supported)if(!b.failed&&b.depth>=0){
      let shift=0;
      for(const a of b.path)shift+=a.sag/b.path.length;
      const d=b.lever?b.drop:0;
      bend(b,-shift-.56*d,b.sign*d/2.7,dt);
    }
    state.maxDeflection=Math.max(state.maxDeflection,state.deflection);
    // Accumulate slip only above yield. Short transients can recover.
    // A weakening joint softens, which transfers force to its neighbours.
    for(const b of groups)if(!b.failed){
      const demand=Math.max(b.bending,b.ratio);
      state.stress=Math.max(state.stress,demand);
      if(b.depth>=0&&demand<=1)continue;
      const old=b.wear;
      b.wear+=dt*2.3*(demand-1);
      if(b.depth>=0&&b.wear<1&&b.angle<.24){
        state.flexing=true;
        if(Math.floor(old*7)!==Math.floor(b.wear*7))state.creak=Math.max(state.creak,b.wear);
        continue;
      }
      if(b.depth>=0||b.ends){
        state.snaps++;
        game.impact=Math.max(game.impact,4.5);
        const pivot=b.ends?b.path[0]:null;
        const at=[pivot?.x??b.x,b.mid+(pivot?0:b.dy),pivot?.z??b.z];
        game.dust={at,start:game.age};
        for(let i=0;i<18&&game.effects.length<560;i++){
          const a=i*2.4+b.x,z=Math.sin(a),x=Math.cos(a);
          game.effects.push({at:at.slice(),h:[.006,.028+.013*(i%5),.006],
            velocity:[x*(1+i%3),1.1-i%5,z*2],axis:[z,0,x],angle:a,spin:x*18,
            floor:.95,age:0,life:1.4+.12*(i%4),paint:[.58,.28,.09,1]});
        }
      }
      fail(b);changed=true;
    }
    return changed;
  }
  return {reset,update,step};
}
if(typeof module!=='undefined')module.exports=timberJoints;
