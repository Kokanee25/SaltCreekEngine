// Run with the same Playwright / Chrome installation as check_live.cjs.
// Browser frame intervals include presentation stalls. Simulation time only
// covers the fixed steps in that frame, excluding input and render submission.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const assert=require('node:assert/strict');
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const round=n=>Math.round(n*100)/100;
function summarize(label,frames){
  const times=frames.map(f=>f.ms).sort((a,b)=>a-b);
  assert.ok(times.length>2&&times.every(Number.isFinite));
  const last=frames.at(-1);
  console.log(JSON.stringify({label,frames:times.length,fps:round(1000/mean(times)),
    p95:round(times[Math.ceil(.95*times.length)-1]),worst:round(times.at(-1)),
    simMs:round(mean(frames.map(f=>f.simulationMs))),calls:round(mean(frames.map(f=>f.calls))),
    down:last.down,peak:last.peak}));
}
async function run(){
  const url=pathToFileURL(path.resolve(process.argv[2]||'out/live/index.html')).href;
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      window.samples=[];
      addEventListener('structure-frame',e=>samples.push(e.detail));
    });
    await page.goto(url+'?bench#building');
    await page.waitForFunction(()=>samples.length>35);
    console.log(await page.evaluate(()=>{
      const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2');
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      return [canvas.width,canvas.height,ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)];
    }));
    async function measure(label,id){
      // Measure to the first presented interval after the last active step.
      // A click issued here takes the same path as the on-screen controls.
      const frames=await page.evaluate(async id=>{
        samples.length=0;
        if(id==='fire')dispatchEvent(new KeyboardEvent('keydown',{code:'Space'}));
        else if(id)document.getElementById(id).click();
        const start=performance.now();
        for(;;){
          await new Promise(requestAnimationFrame);
          const last=samples.at(-1);
          if(performance.now()-start>30000)throw Error('Benchmark timeout');
          if(!last)continue;
          if(id?!last.active&&!last.pending&&last.down:performance.now()-start>=2400)break;
        }
        await new Promise(requestAnimationFrame);
        return samples.slice(1);
      },id);
      summarize(label,frames);
      await page.waitForTimeout(650);
      return frames.at(-1);
    }
    assert.equal((await measure('intact')).down,0);
    assert.equal((await measure('corner','corner')).down,50);
    assert.equal((await measure('remainder','total')).down,208);
    await measure('settled');
    await page.locator('#reset').click();
    await page.waitForFunction(()=>samples.at(-1).down===0);
    await page.waitForTimeout(1400);
    assert.equal((await measure('all at once','total')).down,208);
    await page.goto(url+'?bench=posts#strain');
    await page.waitForFunction(()=>samples.length>35);
    for(const [i,name,failed] of [[1,'side',3],[2,'front',1],[3,'gallery',5]]){
      await page.locator('#locations button').nth(i-1).click();
      await page.waitForTimeout(1000);
      assert.equal((await measure(name,'fire')).down,failed);
    }
    assert.equal(await page.evaluate(()=>document.querySelector('canvas').getContext('webgl2').getError()),0);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
