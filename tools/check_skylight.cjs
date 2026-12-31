// Read the resolved GPU light grid in a local test only. No game-side
// readback or changes to the simulation and no capture files are needed.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
async function test(){
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const p=await browser.newPage({viewport:{width:960,height:540},offline:true});
    await p.addInitScript(()=>{
      const api=WebGL2RenderingContext.prototype,allocate=api.texStorage2D;
      let texture;
      api.texStorage2D=function(target,levels,format,w,h){
        allocate.call(this,target,levels,format,w,h);
        if(w===240&&h===216&&format===this.RGBA8){
          texture=this.getParameter(this.TEXTURE_BINDING_2D);
        }
      };
      window.readGrid=()=>{
        const gl=document.querySelector('canvas').getContext('webgl2');
        const fb=gl.createFramebuffer(),old=gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
        const data=new Uint8Array(240*216*4);
        try{
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER,fb);
          gl.framebufferTexture2D(gl.READ_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
          gl.readPixels(0,0,240,216,gl.RGBA,gl.UNSIGNED_BYTE,data);
          if(!texture||gl.getError())throw Error('Missing resolved grid');
        }finally{
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER,old);
          gl.deleteFramebuffer(fb);
        }
        const values=[];
        // Only count valid probes on the interior side of the east wall.
        for(let z=1;z<32;z++)for(let y=2;y<10;y++)for(let x=21;x<=29;x++){
          const i=4*(x+(z%8)*30+240*(y+Math.floor(z/8)*18));
          values.push([data[i+3],data[i+240*108*4+3],data[i]+data[i+1]+data[i+2]]);
        }
        return values;
      };
    });
    await p.goto(pathToFileURL(process.argv[2]||'out/live/index.html').href);
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.includes('FPS')||
      document.querySelector('#fatal').textContent);
    assert.equal(await p.locator('#fatal').textContent(),'');
    async function enter(){
      await p.locator('#enter').click();
      await p.waitForFunction(()=>document.querySelector('#guide').textContent.includes('floor'));
      return p.evaluate(()=>window.readGrid());
    }
    const closed=await enter();
    await p.keyboard.press('Space');
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.includes('1 DOWN'));
    await p.waitForTimeout(3700);
    const open=await p.evaluate(()=>window.readGrid());
    const same=closed.map((v,i)=>v[0]===255&&open[i][0]===255);
    const brighter=open.filter((v,i)=>same[i]&&v[2]>closed[i][2]).length;
    const moreSky=open.filter((v,i)=>same[i]&&v[1]>closed[i][1]).length;
    console.log({valid:same.filter(Boolean).length,moreSky,brighter});
    assert.ok(moreSky>0&&brighter>0,'Breach must admit sky and affect indirect light');
    await p.keyboard.press('KeyT');
    await p.waitForFunction(()=>document.querySelector('#stats').textContent.includes('0 DOWN'));
    const reset=await enter();
    assert.ok(reset.every((v,i)=>v[1]===closed[i][1]),'Reset must restore sky visibility');
    console.log('Restored initial sky visibility');
  }finally{await browser.close();}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
