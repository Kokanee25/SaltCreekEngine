// Freeze the browser prototype's board inventory and support graph. The
// Rust run receives inputs and expected outcomes separately. No GPU needed.
const {readFileSync,writeFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const Live=require('../web/sim.js');
const data=readFileSync('out/live/occidental.bin');
const scene=Live.unpack(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),true);
const game=new Live.Game(scene), house=game.building;
const ids=items=>items.map(o=>o.id);
const boards=scene.objects.filter(o=>o.board).map(o=>{
  assert.ok(o.q[0]===0&&o.q[1]===0&&o.q[2]===0&&Math.abs(o.q[3])===1);
  // Snapshot before running either oracle. Collapse mutates centers in place.
  return {source:o.id,center:o.c.slice(),half:o.h.slice(),material:o.mat,assembly:o.assembly.id};
});
const groups=house.groups.map(g=>({
  id:g.id,kind:g.kind,level:g.level,mass:g.mass,wood:g.wood,capacity:g.capacity,
  height:g.mid,x:g.x,z:g.z,span:g.length||0,below:ids(g.below),adjacent:ids(g.adj)
}));
const rays=[],hits=[];
for(let i=0;i<360;i++)game.tick(0,1);
for(const z of [7,6.8,6.65])for(const y of [2.2,2.5]){
  game.aimAt([12.8,y,z]);
  rays.push([game.eye,game.direction]);
  const event=game.fire();
  assert.ok(y===2.2?event.hole:event.board);
  hits.push(event.hit.obj.id);
  for(let i=0;i<36;i++)game.tick(0,0);
}
assert.deepEqual(hits,[3400,3400,3399,3399,3398,3398]);
assert.equal(game.removed,3);
assert.equal(house.fallen.length,0);
game.reset();
const release=ids(house.entrance);
house.release(true);
const failures=release.map(id=>[0,id]);
let sleepTick;
for(let i=1;i<=360;i++){
  const n=house.fallen.length;
  game.tick(0,0);
  for(const g of house.fallen.slice(n))failures.push([i,g.id]);
  if(!house.active.length&&!house.pending)sleepTick??=i;
}
assert.ok(sleepTick);
const fallen=ids(house.fallen).sort((a,b)=>a-b);
assert.equal(fallen.length,50);
assert.equal(house.walls.filter(w=>w.failed).length,17);
assert.equal(boards.length,1569);
assert.equal(groups.length,208);
writeFileSync('out/occidental-replay.json',JSON.stringify({
  version:1,boards,groups,rays,release,expected:{hits,fallen,failures,sleepTick}
}));
console.log(boards.length,'boards,',groups.length,'assemblies,',release.length,'released,',fallen.length,'down');
