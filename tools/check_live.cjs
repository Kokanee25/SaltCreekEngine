// Optional integration check. Point NODE_PATH at an existing Playwright install.
// Exercise the unmodified single-file release without injecting game state.
const {chromium} = require('playwright');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const assert = require('node:assert/strict');

async function run(){
  const url=pathToFileURL(path.resolve(process.argv[2]||'out/live/index.html')).href;
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.goto(url+'#lamplight');
    const ready=()=>page.waitForFunction(()=>document.querySelector('#stats').textContent.includes('FPS')||
      document.querySelector('#fatal').textContent);
    await ready();
    assert.equal(await page.locator('#fatal').textContent(),'');
    assert.match(await page.locator('#walk').innerText(),/lamplight/i);
    // Sample the same fixed camera after the eight probe passes settle.
    const brightness=()=>page.evaluate(async()=>{
      for(let i=0;i<22;i++)await new Promise(requestAnimationFrame);
      const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2');
      const pixels=new Uint8Array(canvas.width*canvas.height*4);
      gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      let total=0;
      for(let i=0;i<pixels.length;i+=16)total+=pixels[i]+pixels[i+1]+pixels[i+2];
      return total;
    });
    const lit=await brightness();
    await page.keyboard.press('KeyJ');
    const fixed=await brightness();
    await page.keyboard.press('KeyJ');
    const metered=await brightness();
    assert.ok(Math.abs(fixed-lit)>lit*.005,'Lamplit exposure should respond to metering');
    assert.ok(Math.abs(metered-lit)<lit*.002,'Exposure must reset on a locked view');
    console.log('Metered, fixed, restored',lit,fixed,metered);
    const saved=page.waitForEvent('download');
    await page.locator('#photo').click();
    const frame=await saved;
    assert.equal(frame.suggestedFilename(),'Occidental-Lamplight-lamps.jpg');
    const jpeg=require('node:fs').readFileSync(await frame.path());
    assert.ok(jpeg.length>30000&&jpeg.readUInt16BE()===0xffd8,'Photo contains the rendered scene');
    await page.locator('#bounce').click();
    const direct=await brightness();
    assert.ok(direct>0 && lit>direct*1.01,'Expected visible indirect light');
    await page.keyboard.press('KeyG');
    const restored=await brightness();
    assert.ok(Math.abs(lit-restored)<lit*.002,'Bounce switch must restore the same image');
    console.log('Lamplit view with bounce, without, restored',lit,direct,restored);
    await page.keyboard.press('Digit3');
    assert.match(await page.locator('#walk').innerText(),/counter/i);
    for(const [key,name] of [[6,/bar/i],[7,/whiskey/i],[8,/detail/i],[9,/lamp/i]]){
      await page.keyboard.press('Digit'+key);
      assert.match(await page.locator('#walk').innerText(),name);
      const before=await brightness();
      await page.mouse.move(640,360);await page.mouse.down();
      await page.mouse.move(760,409);await page.mouse.up();
      const after=await brightness();
      assert.ok(before>0&&Math.abs(before-after)>before*.005,'Orbit should change the rendered image');
    }
    await page.locator('#walk').click();
    assert.equal(await page.locator('#photo').isVisible(),false);
    await page.waitForTimeout(2900);
    const frames=page.evaluate(async()=>{
      const dt=[],widths=new Set();
      let last;
      const start=performance.now();
      while(performance.now()-start<6000){
        const now=await new Promise(requestAnimationFrame);
        if(last)dt.push(now-last);
        last=now;
        widths.add(document.querySelector('canvas').width);
      }
      dt.sort((a,b)=>a-b);
      return {widths:[...widths],frames:dt.length,
        fps:+(1000*dt.length/dt.reduce((a,b)=>a+b)).toFixed(1),
        p95ms:+dt[Math.floor(.95*dt.length)].toFixed(1)};
    });
    await page.keyboard.down('w');
    console.log('Six-second approach',await frames);
    await page.keyboard.up('w');
    await page.waitForFunction(()=>document.querySelector('#reticle').classList.contains('ready'),null,{timeout:2500});
    // Include the first displayed frame reporting damage and the light-field refresh.
    const impact=page.evaluate(async()=>{
      let last=await new Promise(requestAnimationFrame);
      const intervals=[];
      for(let i=0;i<120&&intervals.length<12;i++){
        const t=await new Promise(requestAnimationFrame);
        if(document.querySelector('#stats').textContent.includes('1 DOWN'))intervals.push(t-last);
        last=t;
      }
      return intervals;
    });
    await page.waitForTimeout(180);
    await page.keyboard.press('Space');
    await page.waitForFunction(()=>document.querySelector('#stats').textContent.includes('1 DOWN'));
    assert.equal(await page.locator('#count').innerText(),'5 / 6');
    const intervals=await impact;
    assert.equal(intervals.length,12);
    console.log('Slowest of 12 frames around impact (ms)',Math.max(...intervals).toFixed(1));
    await page.keyboard.press('KeyL');
    await page.keyboard.press('Digit1');
    await page.locator('#walk').click();
    await page.waitForFunction(()=>document.querySelector('#stats').textContent.includes('1 DOWN'));
    await page.keyboard.press('KeyT');
    await page.waitForFunction(()=>document.querySelector('#stats').textContent.includes('0 DOWN'));
    await page.locator('#enter').click();
    await page.waitForFunction(()=>document.querySelector('#guide').textContent.includes('floor'));
    // Read the floor clear of the weapon and directly beneath the targeted
    // board. Normalized coordinates allow the adaptive resolution to change.
    const floorLight=()=>page.evaluate(async()=>{
      await new Promise(requestAnimationFrame);
      const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2');
      const w=Math.floor(canvas.width*.09),h=Math.floor(canvas.height*.19);
      const pixels=new Uint8Array(w*h*4);
      gl.readPixels(Math.floor(canvas.width*.43),0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      let bright=0;
      for(let i=0;i<pixels.length;i+=4)if(pixels[i+1]>140)bright++;
      return bright/(w*h);
    });
    const closed=await floorLight();
    await page.keyboard.press('Space');
    await page.waitForFunction(()=>document.querySelector('#stats').textContent.includes('1 DOWN'));
    await page.waitForTimeout(3200);
    const open=await floorLight();
    console.log('Sunlit fraction of floor before and after',closed,open);
    assert.ok(open>closed+.05,'Sunlight should pass through the missing board');
    await page.keyboard.press('KeyL');
    await page.waitForTimeout(450);
    assert.ok(await floorLight()<open-.05,'Sunbeam should vanish at night');
    await page.goto(url+'#structure');
    for(const [i,prompt] of ['first post','unsupported bay','shatter','pierce'].entries()){
      await page.waitForFunction(s=>document.querySelector('#guide').textContent.includes(s),prompt);
      assert.match(await page.locator('#feedback').innerText(),[/support/i,/support/i,/window/i,/wall board/i][i]);
      await page.keyboard.press('Space');
      await page.waitForFunction(n=>document.querySelector('#count').innerText===n+' / 6',5-i);
    }
    await page.locator('#inside').click();
    await page.waitForTimeout(600);
    const daylight=await brightness();
    await page.keyboard.press('KeyL');
    const dark=await brightness();
    assert.ok(daylight>dark,'Daylight should reach the inside face');
    await page.locator('#walk').click();
    await page.locator('#meter').click();
    await page.waitForFunction(()=>document.querySelector('#meters').textContent.includes('1 / 5'));
    await page.locator('#reset').click();
    await page.waitForFunction(()=>document.querySelector('#meters').textContent.includes('0 / 5'));
    assert.match(await page.locator('#stats').innerText(),/6 POSTS/);
    await page.goto(url+'#building');
    await page.locator('#corner').waitFor();
    await ready();
    await page.keyboard.press('KeyE');
    assert.equal(await page.locator('#survey').innerText().then(s=>s.toLowerCase()),'overview');
    await page.locator('#survey').click();
    await page.locator('#corner').click();
    await page.waitForFunction(()=>document.querySelector('#guide').textContent.includes('158 sections'));
    await page.locator('#views').click();
    await page.locator('#meter').click();
    await page.waitForFunction(()=>document.querySelector('#meters').textContent.includes('9 / 40'));
    await page.locator('#total').click();
    await page.waitForFunction(()=>document.querySelector('#guide').textContent.includes('settled'));
    await page.waitForFunction(()=>document.querySelector('#meters').textContent.includes('40 / 40'));
    await page.locator('#reset').click();
    await page.waitForFunction(()=>document.querySelector('#meters').textContent.includes('Roof down0 / 40'));
    assert.match(await page.locator('#stats').innerText(),/(^|\s)0 \/ 208 DOWN/);
    console.log('Passed whole-house cameras, progressive collapse and reset');
    await page.goto(url+'?test=posts#strain');
    await page.locator('#locations').waitFor();
    await ready();
    for(const [key,expected] of [['Digit1','3 down'],['Digit2','Holding'],['Digit3','5 down']]){
      await page.keyboard.press(key);
      await page.waitForFunction(()=>document.querySelector('#feedback').textContent==='Support post');
      await page.keyboard.press('Space');
      await page.waitForFunction(()=>/shifting|straining/.test(document.querySelector('#guide').textContent));
      await page.waitForFunction(s=>document.querySelector('#guide').textContent.includes(s),expected);
    }
    await page.locator('#reset').click();
    await page.waitForFunction(()=>document.querySelector('#guide').textContent.includes('shoot the post'));
    console.log('Passed side, front and gallery post shots');
    await page.goto(url+'?test=walk#interior');
    await ready();
    assert.match(await page.locator('#light').innerText(),/Lamps/i);
    assert.equal(await page.locator('#enter').isVisible(),false);
    assert.equal(await page.locator('#walk').isVisible(),false);
    await page.waitForTimeout(2300);
    const walk=await page.evaluate(async()=>{
      const widths=new Set(),dt=[];
      // Move toward the bar and back without entering a review camera.
      let prev=await new Promise(requestAnimationFrame);
      for(let i=0;i<4;i++){
        const code=i%2?'KeyS':'KeyW',start=prev;
        window.dispatchEvent(new KeyboardEvent('keydown',{code}));
        do{
          const now=await new Promise(requestAnimationFrame);
          dt.push(now-prev);prev=now;
          widths.add(document.querySelector('canvas').width);
        }while(prev-start<1200);
        window.dispatchEvent(new KeyboardEvent('keyup',{code}));
      }
      dt.sort((a,b)=>a-b);
      return {widths:[...widths],frames:dt.length,
        fps:+(1000*dt.length/dt.reduce((a,b)=>a+b)).toFixed(1),
        p95ms:+dt[Math.floor(.95*dt.length)].toFixed(1)};
    });
    console.log('Lamplit bar walk',walk);
    await page.keyboard.press('KeyL');
    assert.match(await page.locator('#light').innerText(),/Day/i);
    await page.locator('#reset').click();
    assert.match(await page.locator('#light').innerText(),/Lamps/i);
    await page.keyboard.press('Digit9');
    for(const name of ['Millwork','Footrail','Service','Canopy','Daylight']){
      await page.keyboard.press('KeyV');
      assert.ok((await page.locator('#walk').textContent()).startsWith(name));
      assert.ok(await brightness()>0,'Visible '+name);
    }
    await page.locator('#walk').click();
    assert.match(await page.locator('#light').innerText(),/Lamps/i);
    console.log('Passed millwork review cameras and return to the aisle');
    assert.equal(await page.evaluate(()=>document.querySelector('canvas').getContext('webgl2').getError()),0);
    assert.deepEqual(errors,[]);
    console.log('Passed camera, walk, fire, balcony, glass, inside view, stats and reset');
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
