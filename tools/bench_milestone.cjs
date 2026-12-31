// Run the exact same replay used by the standalone browser export.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');

// Sample private committed bytes in a separate replay. Restrict the process
// set to this isolated Chrome instance, including its GPU process.
async function monitor(browser,page){
  assert.equal(process.platform,'win32','--memory requires Windows');
  const cdp=await browser.newBrowserCDPSession();
  const sampler=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    `while (($line=[Console]::ReadLine()) -ne $null) {
       $ids=$line.Split(',') -as [int[]]
       $all=Get-Process -Id $ids -ErrorAction SilentlyContinue
       if ($all.Count -ne $ids.Count) {[Console]::WriteLine('0');continue}
       [Console]::WriteLine([long](($all | Measure-Object PrivateMemorySize64 -Sum).Sum))
     }`],{windowsHide:true,stdio:['pipe','pipe','inherit']});
  const values=[];
  const lines=createInterface({input:sampler.stdout})[Symbol.asyncIterator]();
  let done=false;
  let failure;
  sampler.on('error',e=>{failure=e;done=true;});
  sampler.stdin.on('error',e=>{failure=e;done=true;});
  const sample=(async()=>{
    while(!done){
      const phase=await page.evaluate(()=>document.querySelector('[data-replay]')?.textContent);
      if(phase?.startsWith('Run ')){
        const {processInfo}=await cdp.send('SystemInfo.getProcessInfo');
        assert.ok(processInfo.some(p=>p.type==='browser')&&processInfo.some(p=>p.type==='renderer'));
        sampler.stdin.write(processInfo.map(p=>p.id).join(',')+'\n');
        const line=await lines.next();
        assert.ok(!line.done,'Process sampler stopped');
        const bytes=Number(line.value);
        const current=await page.evaluate(()=>document.querySelector('[data-replay]')?.textContent);
        if(bytes>0&&phase===current)values.push({phase,bytes});
      }
      await new Promise(resolve=>setTimeout(resolve,175));
    }
  })().catch(e=>{failure=e;});
  return async()=>{
    done=true;
    try{await sample;if(failure)throw failure;return values;}
    finally{sampler.stdin.end();await cdp.detach();}
  };
}

async function run(){
  const memory=process.argv.includes('--memory');
  const hd=process.argv.includes('--1080'),uncapped=process.argv.includes('--uncapped');
  const url=pathToFileURL(process.argv.slice(2).find(arg=>!arg.startsWith('--'))||'out/live/index.html');
  const args=['--enable-precise-memory-info'];
  if(uncapped)args.push('--disable-gpu-vsync','--disable-frame-rate-limit');
  const browser=await chromium.launch({channel:'chrome',headless:true,args});
  try{
    const viewport=hd?{width:1920,height:1080}:{width:1280,height:720};
    const page=await browser.newPage({viewport,offline:true});
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    await page.goto(url.href+'?bench=milestone&size='+viewport.height+'#building');
    const stop=memory?await monitor(browser,page):null;
    let samples;
    try{
      await page.waitForFunction(()=>window.occidentalResult||document.querySelector('#fatal').textContent,
        null,{timeout:240000});
    }finally{if(stop)samples=await stop();}
    const result=await page.evaluate(()=>window.occidentalResult||{error:document.querySelector('#fatal').textContent});
    assert.deepEqual(errors,[]);
    assert.ok(!result.error,result.error);
    result.pacing=uncapped?'uncapped requested':'default';
    result.chromeVersion=browser.version();
    assert.equal(result.runs.length,12);
    assert.deepEqual([result.width,result.height],[viewport.width,viewport.height]);
    assert.deepEqual(result.viewport,[viewport.width,viewport.height]);
    assert.ok(result.devicePixelRatio>0&&result.observedHz>0&&Number.isFinite(result.observedHz));
    assert.deepEqual(result.frameColumns,['intervalMs','calls','simulationMs','drawMs','commandMs']);
    for(let trial=1;trial<=3;trial++)assert.deepEqual(
      result.runs.filter(r=>r.trial===trial).map(r=>r.label),['Doorway to bar','East wall','Boards','Corner collapse']);
    const table=await page.locator('[data-replay] table').innerText();
    assert.ok(table.includes('Doorway to bar')&&table.includes('East wall'));
    for(const r of result.runs){
      const times=r.frames.map(f=>f[0]).sort((a,b)=>a-b);
      assert.equal(times.length,r.n);
      assert.ok(r.frames.every(f=>f.length===5&&f.every(v=>Number.isFinite(v)&&v>=0)&&f[2]>=f[4]));
      assert.ok(r.drawMs>0&&r.simulationMs>=0);
      if(result.software)assert.equal(r.fps,null);
      else assert.ok(Math.abs(r.fps-1000*r.n/times.reduce((a,b)=>a+b))<.006);
      assert.ok(Math.abs(r.p95-times[Math.ceil(.95*r.n)-1])<.006);
      assert.ok(Math.abs(r.worst-times.at(-1))<.006);
    }
    console.log(result.renderer,browser.version());
    fs.mkdirSync('out',{recursive:true});
    const suffix=(hd?'-1080':'')+(uncapped?'-uncapped':'');
    if(memory){
      for(const {trial,label} of result.runs){
        const group=samples.filter(s=>s.phase==='Run '+trial+' / 3 · '+label);
        assert.ok(group.length>=3,'Insufficient process samples for '+label);
        console.log(trial,label,group.length,'samples, peak private commit MiB',
          (Math.max(...group.map(s=>s.bytes))/1048576).toFixed(1));
      }
      fs.writeFileSync('out/milestone-memory'+suffix+'.json',JSON.stringify(samples));
    }else{
      console.table(result.runs.map(({frames,...row})=>row));
      fs.writeFileSync('out/milestone'+suffix+'.json',JSON.stringify(result));
    }
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
