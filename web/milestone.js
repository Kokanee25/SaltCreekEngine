// Opt-in replay for the whole-building game. No network or external driver needed.
function runMilestone({canvas,game,house,reset,survey,shoot,release,observedHz}){
  const gl=canvas.getContext('webgl2');
  const ext=gl.getExtension('WEBGL_debug_renderer_info');
  const report={
    renderer:gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER),
    browser:navigator.userAgent,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
    viewport:[innerWidth,innerHeight],devicePixelRatio,observedHz,
    frameColumns:['intervalMs','calls','simulationMs','drawMs','commandMs'],
    quality:'performance',runs:[]
  };
  report.software=/swiftshader|llvmpipe|softpipe|software|basic render|warp\b/i.test(report.renderer);
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const round=x=>Math.round(x*100)/100;
  const mean=a=>a.reduce((sum,x)=>sum+x,0)/a.length;
  const next=()=>new Promise(resolve=>{
    window.addEventListener('structure-frame',e=>resolve(e.detail),{once:true});
  });
  let interrupted=document.hidden;
  document.addEventListener('visibilitychange',()=>{interrupted=true;});
  const badge=document.createElement('div');
  badge.dataset.replay='true';
  badge.style.cssText='position:fixed;bottom:6%;left:5%;z-index:100;background:#151515;padding:10px;color:white';
  document.body.append(badge);
  // Prevent accidental input from changing the replay.
  for(const type of ['keydown','pointerdown','pointermove','click','touchstart'])
    window.addEventListener(type,e=>{if(!window.occidentalResult)e.stopImmediatePropagation();},true);
  async function warmup(){
    const start=performance.now();
    for(let i=0;i<40||performance.now()-start<1800;i++)await next();
  }
  async function measure(trial,label,action,done){
    badge.textContent='Run '+trial+' / 3 · '+label;
    const frames=[];
    const eye=game.shot?.eye||game.eye,dir=game.shot?.dir||game.direction;
    let elapsed=0,heap=0,peakCalls=0;
    const sampleHeap=()=>{heap=Math.max(heap,performance.memory?.usedJSHeapSize||0);};
    sampleHeap();
    // Trigger after a frame and keep the very first interval, including the
    // synchronous action cost. Continue past the final active frame.
    let complete=false;
    for(;;){
      if(!complete)action();
      const f=await next();
      check(!interrupted,'Tab lost visibility. Reload and keep it in front.');
      check(f.ms>0&&f.calls>0&&game.quality===0&&!game.night,'Invalid frame or preset');
      check(gl.drawingBufferWidth===report.width&&gl.drawingBufferHeight===report.height&&
        innerWidth===report.viewport[0]&&innerHeight===report.viewport[1]&&
        devicePixelRatio===report.devicePixelRatio,'Viewport changed during test');
      frames.push([f.ms,f.calls,f.simulationMs+f.commandMs,f.drawMs,f.commandMs]);
      peakCalls=Math.max(peakCalls,f.calls);
      elapsed+=f.ms;
      sampleHeap();
      check(elapsed<45000,'Scenario timed out');
      if(complete)break;
      complete=done(elapsed);
    }
    const ms=frames.map(f=>f[0]).sort((a,b)=>a-b);
    check(ms.length>2&&!gl.isContextLost()&&gl.getError()===gl.NO_ERROR,'Check WebGL and frame count');
    report.runs.push({trial,label,eye,dir,n:ms.length,fps:report.software?null:round(1000/mean(ms)),
      simulationMs:round(mean(frames.map(f=>f[2]))),drawMs:round(mean(frames.map(f=>f[3]))),
      p95:round(ms[Math.ceil(ms.length*.95)-1]),worst:round(ms.at(-1)),
      calls:round(mean(frames.map(f=>f[1]))),peakCalls,heapMiB:heap?round(heap/1048576):null,
      holes:game.holes,boards:game.removed,walls:house.walls.filter(w=>w.failed).length,
      down:house.fallen.length,frames});
  }
  async function replay(){
    check(Number.isFinite(observedHz)&&observedHz>0,'Unable to measure browser pacing');
    check(report.width===canvas.width&&report.height===canvas.height,'Buffer size unavailable');
    for(let trial=1;trial<=3;trial++){
      badge.textContent='Warming up · keep this tab visible';
      reset();survey(0);
      for(let i=0;i<250;i++)game.tick(0,1);
      game.aimAt([2.5,2.22,5.25]);
      await warmup();
      await measure(trial,'Doorway to bar',()=>{},ms=>ms>=4000);
      check(!house.fallen.length&&!game.holes&&!game.removed&&game.direction[0]<0,'Invalid doorway view');
      reset();survey(0);
      // Reproduce the six-second walk from the simulation test before sampling.
      for(let i=0;i<360;i++)game.tick(0,1);
      check(game.entered,'Failed to enter saloon');
      game.aimAt([12.8,2.2,7]);
      await warmup();
      await measure(trial,'East wall',()=>{},ms=>ms>=4000);
      check(!house.fallen.length&&!game.holes&&!game.removed,'Damage before shots');
      let fired=0,due=game.age;
      const hits=[];
      await measure(trial,'Boards',()=>{
        if(fired>=6||game.age<due)return;
        game.aimAt([12.8,fired%2?2.5:2.2,[7,6.8,6.65][fired>>1]]);
        const target=game.cast()?.obj;
        check(target?.board,'Missed wall');
        hits.push(target.id);
        shoot();
        fired++;due=game.age+.6;
        check(game.holes===Math.ceil(fired/2)&&game.removed===Math.floor(fired/2),'Shot failed');
      },()=>fired===6&&game.age>=due+1);
      check(hits.join(',')==='3400,3400,3399,3399,3398,3398'&&!house.fallen.length,'Unexpected wall damage');
      report.runs.at(-1).hits=hits;
      reset();
      await warmup();
      let started=false;
      await measure(trial,'Corner collapse',()=>{
        if(!started){release(true);started=true;}
      },()=>house.fallen.length>0&&!house.active.length&&!house.pending);
      check(house.fallen.length===50&&report.runs.at(-1).walls===17,'Unexpected collapse');
    }
  }
  function finish(error){
    if(error)report.error=error.message;
    window.occidentalResult=report;
    badge.style.cssText='position:fixed;inset:0;overflow:auto;z-index:100;background:#171913;color:#fafafa;padding:4vw;font:16px/1.6 system-ui';
    const title=document.createElement('h2');
    title.textContent=error?'Run failed · '+error.message:
      'Occidental · '+report.width+' × '+report.height+' · Performance';
    badge.replaceChildren(title,report.renderer);
    if(error)return;
    const table=document.createElement('table');
    table.style.cssText='border-spacing:12px 5px;font-variant-numeric:tabular-nums;text-align:right';
    function row(values){
      const tr=table.insertRow();
      for(const v of values)tr.insertCell().textContent=v??'n/a';
    }
    row(['Run','Scenario','FPS','p95 ms','Worst ms','Sim ms','Draw CPU ms','Calls/frame','Peak calls','JS heap MiB']);
    for(const r of report.runs)row([r.trial,r.label,r.fps,r.p95,r.worst,r.simulationMs,r.drawMs,r.calls,r.peakCalls,r.heapMiB]);
    const save=document.createElement('a');
    save.textContent='Save all samples locally';
    save.style.color='#e8c988';
    save.download='occidental-'+report.height+'p.json';
    save.href=URL.createObjectURL(new Blob([JSON.stringify(report)],{type:'application/json'}));
    badge.append(document.createElement('br'),'Viewport '+report.viewport.join(' × ')+
      ' · DPR '+devicePixelRatio+' · Idle browser callbacks '+round(observedHz)+' Hz',
      report.software?' · Software rendering, throughput withheld':'',
      table,'Heap is a browser estimate. GPU and process memory are excluded.',
      document.createElement('br'),save);
  }
  replay().then(()=>finish(),finish);
}
