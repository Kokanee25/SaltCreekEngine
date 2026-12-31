// Read a local milestone JSON. Emit a Markdown table of aggregate values.
// Never include account paths, user agent strings or raw frame arrays.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const labels=['Doorway to bar','East wall','Boards','Corner collapse'];
const sum=values=>values.reduce((a,b)=>a+b,0);
const fmt=x=>x.toFixed(2);
function summarize(report){
  assert.equal(report.quality,'performance');
  assert.equal(report.runs.length,12);
  assert.deepEqual(report.frameColumns,['intervalMs','calls','simulationMs','drawMs','commandMs']);
  assert.ok(report.width>0&&report.height>0&&report.observedHz>0&&report.devicePixelRatio>0);
  const rows=[];
  for(const label of labels){
    const trials=report.runs.filter(r=>r.label===label);
    assert.deepEqual(trials.map(r=>r.trial),[1,2,3]);
    for(const r of trials){
      assert.ok(r.n>2&&r.n===r.frames.length);
      assert.equal(r.down,label==='Corner collapse'?50:0);
      assert.equal(r.walls,label==='Corner collapse'?17:0);
      assert.equal(r.boards,label==='Boards'?3:0);
      assert.equal(r.holes,label==='Boards'?3:0);
      if(label==='Boards')assert.deepEqual(r.hits,[3400,3400,3399,3399,3398,3398]);
    }
    const frames=trials.flatMap(r=>r.frames);
    assert.ok(frames.every(f=>f.length===5&&f.every(x=>Number.isFinite(x)&&x>=0)&&f[0]>0&&f[1]>0));
    const mean=i=>sum(frames.map(f=>f[i]))/frames.length;
    const ms=frames.map(f=>f[0]).sort((a,b)=>a-b);
    const fps=report.software===false?fmt(1000/mean(0)):'—';
    rows.push([label,ms.length,fps,fmt(ms[Math.ceil(.95*ms.length)-1]),fmt(ms.at(-1)),
      fmt(mean(1)),fmt(mean(2)),fmt(mean(3))]);
  }
  return rows;
}
if(require.main===module){
  assert.ok(process.argv.length>2,'Pass at least one benchmark JSON file');
  for(const file of process.argv.slice(2)){
    const report=JSON.parse(fs.readFileSync(file,'utf8'));
    const rows=summarize(report);
    const pacing=report.pacing==='default'?'default':report.pacing==='uncapped requested'?'uncapped requested':'unspecified';
    console.log('### '+report.width+' × '+report.height+' · '+pacing+'\n');
    console.log('Viewport '+report.viewport.join(' × ')+', DPR '+report.devicePixelRatio+
      ', idle callbacks '+fmt(report.observedHz)+' Hz.\n');
    console.log('| View | Frames | FPS | p95 ms | Worst ms | Draws | Sim ms | Draw CPU ms |');
    console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
    for(const row of rows)console.log('| '+row.join(' | ')+' |');
    console.log();
  }
}
module.exports=summarize;
