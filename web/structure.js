// Derive a small support graph from the exported front porch. Work on
// private copies of the records so reset and the native export stay exact.
function frontage(scene){
  const {objects}=scene, near=(x,y)=>Math.abs(x-y)<.01;
  const columns=objects.filter(o=>o.type===1&&near(o.c[2],-2.36)&&near(o.h[1],1.98))
    .sort((a,b)=>a.c[0]-b.c[0]);
  const beams=objects.filter(o=>o.type===0&&near(o.c[2],-2.36)&&near(o.c[1],4.66)&&o.size[0]>1)
    .sort((a,b)=>a.c[0]-b.c[0]);
  const runs=objects.filter(o=>o.type===0&&o.size[0]>7.5&&o.c[1]>4.8&&o.c[1]<6&&
    (near(o.c[2],-1.245)||near(o.c[2],-2.40)));
  if(columns.length!==6||beams.length!==5||runs.length!==4)throw Error('Unexpected porch framing');
  const nodes=columns.map((o,i)=>{
    const x=o.c[0],trim=objects.filter(b=>near(b.c[2],o.c[2])&&b.c[1]>.96&&b.c[1]<4.6&&
      Math.abs(x-b.c[0])<.82&&b.size[0]<.25);
    const node={x,shaft:o,trim};
    // Fixed returns brace both corners. Only the four intermediate posts
    // can be knocked out independently in this slice.
    if(i&&i<columns.length-1)for(const b of trim)if(near(b.c[0],x))b.support=node;
    for(const b of trim)b.structural=true;
    return node;
  });
  const spans=beams.map((beam,i)=>{
    const left=nodes[i],right=nodes[i+1],x=beam.c[0],half=beam.size[0];
    if(Math.abs(x-half-left.x)>.1||Math.abs(x+half-right.x)>.1)throw Error('Beam missed a post');
    return {left,right,x,half,parts:[],beam};
  });
  const parts=[],solids=[];
  function attach(span,o){
    o.structural=true;o.record=o.record.slice();
    span.parts.push({o,c:o.c.slice(),q:o.q.slice(),size:o.size.slice()});
    parts.push(o);
  }
  for(const span of spans)attach(span,span.beam);
  for(const o of objects){
    if(near(o.c[2],-2.4)&&o.c[1]>4.91&&o.c[1]<6&&o.size[0]<.12){
      const span=spans.find(b=>o.c[0]<=b.x+b.half+.001);
      if(span)attach(span,o);
    }
  }
  // The authoring plan stores the floor slab and three rails as continuous
  // runs. Cut them once at the beam ends, preserving the actual outer edges.
  for(const run of runs){
    run.replaced=true;
    for(const span of spans){
      const lo=Math.max(run.c[0]-run.size[0],span.x-span.half);
      const hi=Math.min(run.c[0]+run.size[0],span.x+span.half);
      const h=run.size.slice(),c=run.c.slice(),q=[0,0,0,1];
      h[0]=(hi-lo)/2;c[0]=(lo+hi)/2;
      const o={...run,id:objects.length,c,h,q,size:h.slice(),replaced:false,record:run.record.slice()};
      o.record.set(c);o.record.set(h,4);o.record.set(q,8);
      objects.push(o);attach(span,o);solids.push(o);
    }
  }
  // Pitch about the beam centre. The renderer stores inverse rotations.
  function pose(span){
    const angle=Math.asin(Math.max(-1,Math.min(1,(span.b-span.a)/(2*span.half))));
    const s=Math.sin(angle),c=Math.cos(angle),shift=(span.a+span.b)/2;
    const t=-Math.sin(angle/2),r=Math.cos(angle/2);
    for(const part of span.parts){
      const {o,q,size}=part,dx=part.c[0]-span.x,dy=part.c[1]-4.66;
      o.c[0]=span.x+c*dx-s*dy;o.c[1]=4.66+shift+s*dx+c*dy;
      o.size[0]=c*size[0]+Math.abs(s)*size[1];
      o.size[1]=c*size[1]+Math.abs(s)*size[0];
      o.q=[q[0]*r+q[1]*t,q[1]*r-q[0]*t,q[2]*r+q[3]*t,q[3]*r-q[2]*t];
      o.record.set(o.c);o.record.set(o.q,8);
    }
  }
  // Project static porch obstructions onto the underside of the deck.
  // Two endpoint masses share any impulse according to the contact position.
  for(const span of spans){
    span.contacts=[[0,.95-4.555],[1,.95-4.555]];
    for(const o of objects){
      if(o.type!==0||o.structural||o.replaced||o.c[2]>-.22||o.c[2]<-2.16||
          o.c[1]<1||o.c[1]>3.5)continue;
      const lo=Math.max(o.c[0]-o.size[0],span.x-span.half);
      const hi=Math.min(o.c[0]+o.size[0],span.x+span.half);
      if(hi<=lo)continue;
      for(const x of [lo,hi])span.contacts.push([.5+(x-span.x)/(2*span.half),
        o.c[1]+o.size[1]-4.7525]);
    }
  }
  function land(span,game){
    function contact(t,limit){
      const a=1-t,b=t,depth=limit-(a*span.a+b*span.b);
      if(depth<=0)return;
      const inv=1/(a*a+b*b);
      span.a+=depth*a*inv;span.b+=depth*b*inv;
      const speed=-(a*span.va+b*span.vb);
      if(speed<=0)return;
      const impulse=speed*(speed>.68?1.19:1)*inv;
      span.va+=a*impulse;span.vb+=b*impulse;
      game.impact=Math.max(game.impact,speed);
      if(speed>3)game.dust={at:[span.x+(t*2-1)*span.half,4.66+limit,-2.42],start:game.age};
    }
    for(const [t,limit] of span.contacts)contact(t,limit);
    for(const f of game.timber){
      if(Math.abs(f.at[0]-span.x)>span.half+.02||!f.sleep||f.k!==2)continue;
      const reach=f.h[1]*Math.abs(Math.sin(f.angle))+f.h[2]*Math.abs(Math.cos(f.angle));
      if(f.at[2]+reach< -2.44||f.at[2]-reach>-.05)continue;
      contact(Math.max(0,Math.min(1,.5+(f.at[0]-span.x)/(2*span.half))),
        f.at[1]+f.h[2]-(Math.abs(f.at[2]+2.36)<reach?4.555:4.7525));
    }
  }
  function reset(){
    for(const node of nodes)node.failed=false;
    for(const b of spans){
      Object.assign(b,{a:0,b:0,va:0,vb:0,fall:false,awake:false,quiet:0,changed:false});
      pose(b);
    }
  }
  function breakPost(node){
    node.failed=true;
    for(const o of node.trim)o.removed=true;
    for(const b of spans)if(b.left===node||b.right===node){
      b.awake=true;b.quiet=0;
      b.fall=b.left.failed&&b.right.failed;
    }
  }
  function tick(game,dt){
    for(const span of spans)if(span.awake){
      const prevA=span.a,prevB=span.b;
      // Each end carries half the bay. One lost bearing leaves a flexible
      // cantilever. With neither bearing the bay falls under gravity.
      for(const [end,vel,support] of [['a','va',span.left],['b','vb',span.right]]){
        if(!support.failed)continue;
        const k=9.81/(.47*Math.pow(span.half/1.508,3));
        const spring=span.fall?0:-k*span[end]-3.6*span[vel];
        span[vel]+=(spring-9.81)*dt;span[end]+=span[vel]*dt;
      }
      if(span.fall)land(span,game);
      // Opposed contacts may leave a small residual velocity even when
      // the positional solve has converged against both supports.
      const slow=span.fall?Math.abs(span.a-prevA)+Math.abs(span.b-prevB)<.0001:
        Math.abs(span.va)+Math.abs(span.vb)<.022;
      span.quiet=slow?span.quiet+1:0;
      if(span.quiet>12){
        span.awake=false;span.va=span.vb=0;
      }
      span.changed=true;pose(span);
    }
  }
  return {nodes,spans,parts,solids,reset,breakPost,tick};
}
if(typeof module!=='undefined')module.exports=frontage;
