// Exercise the actual Rust export and the same simulation used by the browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Live = require('../web/sim.js');
const data = fs.readFileSync('out/live/occidental.bin');
const buffer=data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
const scene = Live.unpack(buffer);
assert.ok(data.equals(Buffer.from(buffer)),'Staging must preserve the source for future loads');
const game = new Live.Game(scene);
const ticks = (n, forward=0) => { for(let i=0;i<n;i++)game.tick(0,forward); };
assert.equal(scene.boards,1569);
assert.equal(scene.lamps.length,24*4);
assert.ok(scene.lamps[3]>1 && scene.lamps[7]>1,'Counter lamps come first');
const Backbar=require('../web/backbar.js');
const dressing=Backbar.build();
const Millwork=require('../web/millwork.js');
const trim=Millwork.build();
assert.deepEqual(trim,Millwork.build(),'Same stage on every load');
assert.ok(trim.length<1500,'Bound the extra per-view instance work');
assert.equal(trim.filter(o=>o.mat===28).length,30,'Complete pressed ceiling');
assert.equal(trim.filter(o=>o.mat===26).length,1,'Fascia');
for(const o of trim){
  assert.ok(o.record.length===16&&o.record.every(Number.isFinite)&&o.h.every(x=>x>0));
  assert.ok(o.type>=0&&o.type<=2&&o.dressing);
  assert.ok(Math.abs(Math.hypot(...o.record.slice(8,12))-1)<.0001);
}
const vessels=scene.objects.filter(o=>o.type===2&&o.mat===2&&Math.abs(o.c[0]-3.198)<.001);
assert.equal(vessels.length,4,'One instance of the hollow shell per spittoon');
for(const o of vessels)assert.ok(o.c[0]-o.h[0]>2.957+.039,'Clear the rail');
const towels=Millwork.towels();
assert.equal(towels.length,2*24*24*6*10);
assert.ok(towels.every(Number.isFinite));
for(let i=0;i<towels.length;i+=10){
  assert.ok(Math.abs(Math.hypot(...towels.slice(i+3,i+6))-1)<1e-6);
  assert.ok(towels[i+1]>2.045||towels[i]>2.89,'Linen clears the edge');
}
const shell=Millwork.brassShell();
assert.ok(shell.every(Number.isFinite)&&shell.length%18===0);
for(let j=0;j<shell.length;j+=6){
  assert.ok(shell[j+1]>=0&&shell[j+1]<=.222);
  assert.ok(Math.abs(Math.hypot(shell[j+3],shell[j+4],shell[j+5])-1)<.0001);
}
assert.equal(dressing.lights.length,5*4);
for(const o of dressing.pieces.concat(trim)){
  assert.ok(o.size.length===3&&o.size.every(x=>x>0),'Planar culling needs world bounds');
  assert.ok(o.record.length===16&&o.record.every(Number.isFinite)&&o.h.every(x=>x>0));
}
const flames=dressing.pieces.filter(o=>o.mat===3);
assert.equal(flames.length,5);
flames.forEach((o,i)=>assert.deepEqual(o.c,dressing.lights.slice(i*4,i*4+3)));
// Check both the centre and the top of each face, especially the poles.
const axes=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
assert.equal(Backbar.faces.length,6);
Backbar.faces.forEach((basis,i)=>{
  const row=j=>[basis[j],basis[j+3],basis[j+6]];
  assert.deepEqual(row(2),axes[i]);
  assert.deepEqual(row(1),i===2?[0,0,1]:i===3?[0,0,-1]:[0,-1,0]);
  const [a,b,c]=row(1),[x,y,z]=row(2);
  assert.deepEqual(row(0),[y*c-z*b,z*a-x*c,x*b-y*a].map(n=>n||0));
});
const {geometry}=require('../web/counter.js');
for(const coarse of [false,true]){
  const {vertices,indices,opaque}=geometry(coarse);
  assert.ok(vertices.every(Number.isFinite)&&vertices.length%10===0);
  assert.ok(indices.every(i=>i<vertices.length/10)&&indices.length%3===0);
  assert.ok(opaque>0&&opaque<indices.length&&opaque%3===0);
  for(let i=0;i<indices.length;i++){
    const j=indices[i]*10;
    assert.equal(vertices[j+9]>=9,i>=opaque,'Glass follows the opaque pass');
  }
  const wall=[],liquid=[],rim=[];
  for(let j=0;j<vertices.length;j+=10){
    const kind=vertices[j+9],height=vertices[j+7];
    assert.ok(height>=0,'No mesh may penetrate the bar');
    assert.ok(Math.abs(Math.hypot(vertices[j+3],vertices[j+4],vertices[j+5])-1)<.001);
    if(kind===10&&height>98)rim.push(height);
    if((kind===10||kind===11)&&height===49)
      (kind===10?wall:liquid).push(...vertices.subarray(j,j+3));
  }
  assert.ok(wall.length>0);
  assert.deepEqual(wall,liquid,'The meniscus must meet the inner wall around the entire glass');
  assert.ok(Math.max(...rim)>101&&Math.max(...rim)<102,'Restrained variation in the lip');
}
const setting=scene.objects.filter(o=>o.feature);
assert.ok(setting.length>0&&setting.every(o=>!o.board));
const pour=setting.find(o=>o.mat===17);
assert.ok(pour&&Math.hypot(pour.c[0]-2.682,pour.c[2]-5.388)<.001);
assert.ok(setting.some(o=>o.mat===16&&Math.hypot(o.c[0]-2.213,o.c[2]-5.053)<.001),
  'Retain the second bottle for picking and shadows');
game.startAtBar();
ticks(20,1);
assert.ok(game.pos[0]<4.15&&Math.abs(game.pos[1]-.95)<.02,'Walk toward the lamp at floor height');
game.reset();
const {lampField}=require('../web/light.js');
const field=lampField(scene.lamps);
assert.equal(field.data.byteLength,field.w*field.h*field.d*4);
const energy=(x,y,z)=>field.data[4*((Math.floor(z/.16)*field.h+Math.floor(y/.16))*field.w+Math.floor(x/.16))+3];
assert.ok(energy(...scene.lamps.slice(32,35))>150,'Hanging light illuminates the field');
assert.equal(energy(13,1,14),0,'Far corner stays unlit');
const html=fs.readFileSync('out/live/index.html','utf8');
assert.ok(!html.includes('@MAPS@')&&!html.includes('@DATA@'));
for(const script of ['counter','backbar','millwork','structure','flex','building','sim','bounce','light','finish','draw','input']){
  const source=fs.readFileSync('web/'+script+'.js','utf8').replaceAll('\r\n','\n').trim();
  assert.ok(html.replaceAll('\r\n','\n').includes(source),'Check embedded '+script);
}
assert.equal(Live.step,1/60);
function breach(){
  game.reset();game.guide=1;ticks(480);
  assert.ok(game.entered&&game.aligned&&!game.guide&&game.ammo===6);
  const wall=game.cast().obj;
  assert.ok(wall.board&&wall.mat===23);
  const event=game.fire();
  assert.ok(event.beyond.distance>event.hit.distance&&event.beyond.obj.mat===10,
    'Shot passes through the east wall and strikes the porch');
  const [low,high]=game.timber;
  assert.ok(low.spin*high.spin<0&&low.h[1]<high.h[1]);
  assert.ok(Math.abs(low.h[1]+high.h[1]-wall.h[1])<1e-6);
  assert.ok(Math.abs(low.at[1]+low.h[1]-event.hit.point[1])<1e-6);
  ticks(25);
  assert.ok(high.at[1]<wall.c[1]&&Math.abs(high.angle)>.1);
  ticks(215);
  assert.ok(game.impact>1.3&&low.sleep&&high.sleep);
  assert.ok(game.timber.every(f=>f.at.every(Number.isFinite)&&f.at[1]>.95));
  assert.equal(game.cast().obj,event.beyond.obj);
  assert.ok(!game.effects.length&&game.timber.length===2);
  return game.timber.map(f=>[...f.at,f.angle]);
}
assert.deepEqual(breach(),breach(),'Repeatable impact and settling');
game.reset();
assert.ok(!game.timber.length&&!game.dust&&!game.impact);
game.guide=1;ticks(60);game.look(.2,0);
assert.equal(game.guide,0,'Manual aim releases the guided walk');
game.reset();
ticks(360,1);
assert.ok(game.entered && game.pos[2]>4.8 && Math.abs(game.pos[1]-.95)<.01);
assert.ok(game.cast().obj.board, 'Straight ahead on entering');
game.pitch=0;
game.yaw=.8;
const frameShot=game.fire();
assert.ok(frameShot.board);
ticks(60);
assert.ok(!game.cast().obj.board && game.cast().distance>frameShot.hit.distance,
  'Window frame remains behind the last board');
game.reset();
ticks(360,1);
game.pitch=0;
game.yaw=.84;
const target=game.cast().obj;
assert.ok(target.board && target.mat===23);
const shot=game.fire();
assert.ok(shot.board && shot.hit.obj===target);
assert.deepEqual(scene.objects.filter(o=>o.removed&&!o.replaced),[target]);
assert.equal(game.fire(),undefined,'Hammer cannot fire again immediately');
assert.equal(game.ammo,5);
assert.ok(game.timber.some(e=>e.board));
game.load();
ticks(30);
assert.equal(game.fire(),undefined,'Cannot shoot while reloading');
ticks(600);
assert.equal(game.effects.length,0);
assert.equal(game.ammo,6);
assert.ok(!game.cast() || game.cast().distance>shot.hit.distance+1,'Clear sightline');
game.reset();
assert.ok(!target.removed && !game.entered && !game.removed);

const {voxelRoom}=require('../web/bounce.js');
const room=voxelRoom(scene);
const intact=room.rebuild().slice();
// Both layers of the front wall should clear at eye height. Retain the
// adjacent boards, even with the light grid coarser than the collision mesh.
const blocked=(grid,x,z)=>grid[4*(x+room.w*(17+room.h*z))+3];
for(const z of [7,8])assert.ok(blocked(intact,12,z));

// A single missing plank is too narrow. Three neighbours open a walkable gap.
game.pitch=game.yaw=0;
function porch(x){
  game.pos=[x,.95,-.52];
  game.eyeY=2.57;
}
porch(.422);
ticks(38,1);
assert.ok(game.pos[2]<0,'Intact wall blocks entry');
for(const x of [.422,.253,.591]){
  porch(x);
  assert.ok(game.fire().board);
  if(game.removed===1){
    const open=room.rebuild();
    for(const z of [7,8]){
      assert.equal(blocked(open,12,z),0);
      assert.ok(blocked(open,11,z)&&blocked(open,13,z));
    }
  }
  ticks(28);
  porch(.422);
  ticks(38,1);
  if(game.removed<3)assert.ok(game.pos[2]<0);
}
assert.ok(game.pos[2]>.9 && game.removed===3);
game.reset();
assert.deepEqual(room.rebuild(),intact,'Reset must restore every voxel');
game.pitch=1.4;
for(let i=0;i<6;i++){
  assert.equal(game.fire().board,false);
  ticks(18);
}
assert.ok(game.ammo===0 && game.reload>0 && game.removed===0);
ticks(60);
assert.equal(game.ammo,6);
const {nodes,spans,parts}=scene.frame;
const original=parts.map(o=>o.record.slice());
assert.equal(nodes.length,6);assert.equal(spans.length,5);
game.structural=true;game.reset();
function crossDeck(){
  game.pos=[5.46,.95,-1.28];game.yaw=Math.PI*.5;ticks(50,1);
  return game.pos[0];
}
assert.ok(crossDeck()>7.4,'Clear route across the porch');
game.reset();ticks(30);
assert.equal(game.cast().obj,nodes[2].shaft);
assert.ok(game.fire().support);
ticks(190);
assert.ok(spans[2].a<-.35&&spans[2].b===0&&!spans[2].fall);
assert.ok(spans[1].b<-.35&&spans[3].a===0);
assert.equal(game.cast().obj,nodes[3].shaft);
assert.ok(game.fire().support);ticks(210);
assert.ok(spans[2].fall&&spans[2].a< -2&&spans[2].b<spans[2].a-.4,
  'Unsupported bay lands against the bench and the lower porch');
assert.equal(spans.filter(b=>b.fall).length,1);
assert.ok(!spans.some(b=>b.awake)&&game.timber.every(f=>f.sleep));
assert.ok(parts.every(o=>o.record.every(Number.isFinite)));
const pane=game.cast().obj;
assert.equal(pane.mat,4);
assert.ok(game.fire().glass&&pane.removed&&game.effects.filter(f=>f.glass).length===65);
ticks(170);
const plank=game.cast().obj;
assert.ok(plank.board&&game.fire().hole&&plank.cut.length>2&&!plank.removed);
ticks(70);
assert.ok(game.cast().distance>10,'See through the cut');
game.aimAt([7.397,3.48,0]);
assert.equal(game.cast().obj,plank,'Adjacent wood stays solid');
assert.ok(crossDeck()<6.12,'Fallen section obstructs the same route');
game.reset();
assert.ok(!plank.cut&&!pane.removed&&!game.timber.length&&nodes.every(n=>!n.failed));
parts.forEach((o,i)=>assert.deepEqual(o.record,original[i]));
assert.ok(data.equals(Buffer.from(buffer)),'Moving parts never rewrite the export');
// Loss of two separated supports must not trigger a scripted collapse.
game.look(.01,0);
for(const i of [1,3]){
  game.aimAt(nodes[i].shaft.c);
  assert.ok(game.fire().support);ticks(180);
}
assert.ok(!spans.some(b=>b.fall));
console.log('Passed entrance, breach, independent supports, collapse, debris collision, glass, bore and reset checks');

// Use a new scene to exercise the opt-in assembly graph and all mutable
// instance records, including those split from the original long slabs.
{
  const world=Live.unpack(buffer,true),player=new Live.Game(world),b=player.building;
  const run=n=>{for(let i=0;i<n;i++)player.tick();};
  const parts=b.groups.flatMap(a=>a.parts),rest=parts.map(o=>o.record.slice());
  const signature=()=>parts.map(o=>o.record.slice());
  const standing=()=>b.groups.filter(x=>!x.failed);
  assert.equal(new Set(parts).size,parts.length);
  assert.equal(parts.filter(o=>o.board).length,world.boards);
  assert.deepEqual([b.posts,b.walls,b.floors,b.roofs,b.stairs,b.porch].map(a=>a.length),[25,92,39,40,3,9]);
  assert.ok(b.walls.every(a=>a.wood>0));
  assert.ok(b.groups.every(a=>a.depth>=0&&a.ratio<1));
  // All mass must reach a foundation support, including bridged spans.
  const load=b.base.reduce((s,a)=>s+a.load,0);
  assert.ok(Math.abs(load-b.groups.reduce((s,a)=>s+a.mass,0))<1e-6);
  const firePost=i=>{
    player.aimAt(world.frame.nodes[i].shaft.c);
    assert.ok(player.fire().support);run(160);
  };
  firePost(2);
  assert.equal(b.fallen.length,1);
  assert.ok(!b.pending&&b.deflection>.08&&b.deflection<.11);
  const joint=b.porch[1],other=b.porch[2];
  assert.ok(joint.angle>0&&other.angle>0&&joint.sign===-other.sign);
  assert.ok(Math.abs(joint.dy-other.dy)<1e-5,'The spans share one free tip');
  firePost(3);
  assert.equal(b.porch.filter(a=>a.failed).length,1);
  assert.ok(!b.active.length&&!b.pending);
  assert.equal(player.cast([7.5,4,-1.28],[0,-1,0]).obj.assembly.kind,'Balcony');
  function cross(z){
    player.pos=[5.46,.95,z];player.yaw=Math.PI/2;
    for(let i=0;i<50;i++)player.tick(0,1);
    return player.pos[0];
  }
  assert.ok(cross(-1.28)>7.4&&player.pos[1]>1.3,'Step over the fallen shaft onto the level deck');
  assert.ok(cross(-1.9)<6.12,'The stump blocks the outer route');
  player.reset();
  assert.ok(cross(-1.9)>7.4,'Reset clears the route');
  player.reset();
  firePost(1);firePost(3);
  assert.ok(b.fallen.length===2&&b.porch.every(a=>!a.failed),'Separated cuts can bridge');
  function shoot(i){
    const target=player.postTest(i);
    run(30);
    assert.equal(player.cast().obj,target.shaft);
    const shot=player.fire();
    assert.ok(shot.support&&target.failed&&!target.stub.removed);
    assert.ok(Math.abs(target.stub.c[1]+target.stub.h[1]-shot.hit.point[1]+.035)<.001);
    assert.equal(b.fallen.length,1,'A hit alone must not detach the span');
    return target;
  }
  const side=shoot(0);
  run(40);
  assert.ok(b.stress>1&&b.deflection>.35&&b.pending);
  const overhang=b.porch.filter(a=>a.below.includes(side));
  assert.ok(overhang.every(a=>a.wear>0&&!a.failed&&a.dy<-.15));
  const firstSag=b.deflection;
  run(60);
  assert.ok(b.deflection>firstSag&&b.fallen.length===1,'Deflection grows under sustained load');
  run(140);
  assert.equal(b.fallen.length,3);
  assert.ok(overhang.every(a=>a.failed&&a.pivoting&&a.angle===0&&a.dy< -3));
  assert.ok(side.stub.q.every((x,j)=>x===side.stub.record[8+j]),'The stump collision stays upright');
  assert.ok(!b.pending&&!b.active.length);
  const rubble=signature();
  shoot(0);run(240);
  assert.deepEqual(signature(),rubble);
  shoot(1);run(200);
  assert.ok(!b.pending&&b.fallen.length===1&&b.deflection<.11);
  assert.ok(side.stub.removed);
  shoot(2);run(40);
  assert.ok(b.floors.some(a=>a.sag>.1)&&b.walls.some(a=>a.sag>0));
  run(80);
  assert.equal(b.floors.filter(a=>a.failed).length,1);
  assert.ok(b.walls.every(a=>!a.failed),'A second bearing still carries the partition');
  run(210);
  assert.equal(b.floors.filter(a=>a.failed).length,2);
  assert.equal(b.walls.filter(a=>a.failed).length,2);
  assert.ok(!b.pending&&!b.active.length);
  player.reset();
  assert.deepEqual(signature(),rest);
  const incremental=voxelRoom(world),reference=voxelRoom(world);
  incremental.rebuild();
  // Include both wall directions, upper and lower walls and overlapping
  // cells. Compare every byte against a fresh full-volume rebuild.
  const planks=world.objects.filter(o=>o.board);
  for(let i=0;i<planks.length;i+=61){
    const o=planks[i];o.removed=true;
    const patch=incremental.removeBoard(o);
    assert.deepEqual(patch.voxels,reference.rebuild(),'Grid mismatch at board '+o.id);
  }
  player.reset();
  const beforePiercing=incremental.rebuild().slice();
  for(let i=0;i<360;i++)player.tick(0,1);
  assert.ok(player.entered);
  player.aimAt([12.8,2.2,7]);
  const hit=player.cast().obj,panel=hit.assembly;
  const beforeHole=player.revision;
  assert.ok(player.fire().hole);
  assert.ok(Live.isolatedBoard(player,beforeHole).hole);
  assert.deepEqual(beforePiercing,reference.rebuild(),'A hole leaves the coarse occupancy grid unchanged');
  assert.equal(panel.lost,0);
  run(22);
  player.aimAt([12.8,2.5,7]);
  assert.equal(player.cast().obj,hit);
  const beforeRemoval=player.revision;
  assert.ok(player.fire().board&&panel.lost>0&&!panel.failed);
  run(22);
  assert.equal(player.revision,beforeRemoval+1,'A stable board edit must not issue a second scene invalidation');
  assert.equal(player.last.hit.obj,hit);
  assert.ok(Live.isolatedBoard(player,beforeRemoval).board);
  assert.equal(Live.isolatedBoard(player,beforeHole),null,'Two edits require a full update');
  const patch=incremental.removeBoard(hit);
  assert.ok(patch.width*patch.height*patch.depth*4<4096);
  assert.deepEqual(patch.voxels,reference.rebuild());
  assert.ok(!b.pending&&b.stress<=1&&panel.ratio<=b.stress);
  for(const o of panel.parts)if(o.board&&!o.removed){o.removed=true;b.damage(o);}
  assert.ok(b.pending,'An overloaded panel must wake the solver');
  assert.equal(Live.isolatedBoard(player,beforeRemoval),null);
  run(180);
  assert.ok(panel.failed&&!b.active.length);
  player.reset();
  b.release(true);
  assert.equal(b.fallen.length,15);
  assert.ok(b.pending&&b.roofs.every(a=>!a.failed));
  run(360);
  assert.equal(b.fallen.length,50);
  assert.equal(b.roofs.filter(a=>a.failed).length,9);
  assert.ok(standing().every(a=>a.depth>=0&&a.ratio<=1));
  assert.ok(!b.pending&&!b.active.length);
  b.release(false);run(200);
  assert.equal(standing().length,0);
  assert.ok(b.stairs.every(a=>a.angle>.6));
  for(const a of b.stairs){
    const top=Math.max(...a.parts.map(o=>o.c[1]+o.size[1]));
    assert.ok(top-a.ground<1.7,'Fallen stringers must lie flat without hovering');
  }
  function all(){
    player.reset();
    assert.deepEqual(signature(),rest);
    assert.ok(!b.fallen.length&&b.groups.every(a=>!a.failed));
    b.release(false);run(200);
    assert.equal(b.fallen.length,208);
    assert.ok(!b.active.length&&!b.pending);
    assert.ok(parts.every(o=>o.record.every(Number.isFinite)&&o.c[1]-o.size[1]>=-.001));
    return signature();
  }
  assert.deepEqual(all(),all(),'Repeatable collapse after reset');
  player.reset();
  assert.ok(data.equals(Buffer.from(buffer)),'Whole-house poses must preserve the export');
  console.log('Passed whole building, load transfer, shooting, progressive failure, sleep and replay');
}
