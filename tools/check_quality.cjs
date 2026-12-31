// Exercise each preset through the packaged application's normal controls.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');

async function run(){
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720},offline:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error'||m.text().includes('GL_INVALID'))errors.push(m.text());});
    const url=pathToFileURL(process.argv[2]||'out/live/index.html').href;
    await page.goto(url+'?quality=high#interior');
    await page.waitForFunction(()=>document.querySelector('#stats').textContent.includes('FPS'));
    await page.keyboard.press('KeyP');
    for(const preset of ['high','cinematic','performance','high']){
      await page.waitForFunction(s=>document.querySelector('#meters').innerText.toLowerCase().includes(s),preset);
      await page.waitForTimeout(900);
      const result=await page.evaluate(async()=>{
        const canvas=document.querySelector('#game'),gl=canvas.getContext('webgl2');
        const dt=[];
        let prev=await new Promise(requestAnimationFrame);
        for(const code of ['KeyW','KeyS']){
          const start=prev;
          window.dispatchEvent(new KeyboardEvent('keydown',{code}));
          do{
            const t=await new Promise(requestAnimationFrame);
            dt.push(t-prev);prev=t;
          }while(prev-start<1400);
          window.dispatchEvent(new KeyboardEvent('keyup',{code}));
        }
        const pixels=new Uint8Array(64*64*4);
        gl.readPixels((canvas.width-64)/2,(canvas.height-64)/2,64,64,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        return {width:canvas.width,error:gl.getError(),visible:pixels.some((n,i)=>i%4!==3&&n>10),
          fps:+(1000*dt.length/dt.reduce((a,b)=>a+b)).toFixed(1),
          p95:+dt.sort((a,b)=>a-b)[Math.floor(.95*dt.length)].toFixed(1)};
      });
      console.log(preset,result);
      assert.equal(result.error,0);assert.ok(result.visible);
      if(preset==='cinematic')assert.equal(result.width,1280);
      await page.keyboard.press('KeyL');
      await page.waitForTimeout(550);
      await page.keyboard.press('KeyL');
      await page.keyboard.press('KeyQ');
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
