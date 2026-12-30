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
    await page.keyboard.press('Digit3');
    assert.match(await page.locator('#walk').innerText(),/counter/i);
    await page.locator('#walk').click();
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
    await page.keyboard.press('Space');
    await page.waitForFunction(()=>document.querySelector('#stats').textContent.includes('1 DOWN'));
    assert.equal(await page.locator('#count').innerText(),'5 / 6');
    await page.keyboard.press('KeyL');
    await page.keyboard.press('Digit1');
    await page.locator('#walk').click();
    await page.waitForFunction(()=>document.querySelector('#stats').textContent.includes('1 DOWN'));
    await page.keyboard.press('KeyT');
    await page.waitForFunction(()=>document.querySelector('#stats').textContent.includes('0 DOWN'));
    assert.equal(await page.evaluate(()=>document.querySelector('canvas').getContext('webgl2').getError()),0);
    assert.deepEqual(errors,[]);
    console.log('Passed camera, walk, fire, view persistence and reset');
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
