// Photograph the WebGL canvas only, using the packaged game and its real cameras.
// Run from the repository root. No network requests or external image processing.
const {chromium}=require('playwright');
const {parseArgs}=require('node:util');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs'),path=require('node:path');
const {values:opt}=parseArgs({options:{
  game:{type:'string',default:'out/live/index.html'},out:{type:'string',default:'out/pictures'},
  before:{type:'string'},reference:{type:'string'},software:{type:'boolean'},width:{type:'string'},views:{type:'string'}
}});
const width=Number(opt.width||(opt.software?960:1920)),height=width*9/16;
const views=(opt.views||(opt.software?'street':'street,saloon,lamplight,bar')).split(',');
const cameras=['saloon','lamplight','counter','street','gallery','bar','whiskey','detail','lamp'];
if(![960,1280,1920,2560].includes(width)||views.some(v=>!cameras.includes(v)))throw Error('Unknown size or camera');
const out=path.resolve(opt.out);
async function shoot(browser,game,label){
  const page=await browser.newPage({viewport:{width,height},offline:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
  const url=pathToFileURL(path.resolve(game)).href;
  await page.goto(url+'#'+views[0]);
  await page.waitForFunction(()=>document.querySelector('#fatal').textContent||document.body.classList.contains('review'),null,{timeout:90000});
  const fatal=await page.locator('#fatal').textContent();
  if(fatal)throw Error(fatal);
  let device;
  for(const view of views){
    await page.keyboard.press('Digit'+(cameras.indexOf(view)+1));
    const frame=await page.evaluate(async view=>{
      const canvas=document.querySelector('#game'),gl=canvas.getContext('webgl2');
      // Give the 8-phase indirect light and all six cube faces time to converge.
      for(let i=0;i<26;i++)await new Promise(requestAnimationFrame);
      if(!document.querySelector('#walk').textContent.toLowerCase().startsWith(view))
        throw Error('Camera mismatch '+view);
      if(gl.isContextLost()||gl.getError())throw Error('WebGL render failed');
      const ext=gl.getExtension('WEBGL_debug_renderer_info');
      const gpu=gl.getParameter(ext?ext.UNMASKED_RENDERER_WEBGL:gl.RENDERER);
      const data=canvas.toDataURL('image/jpeg',.95);
      return {gpu,width:canvas.width,height:canvas.height,data:data.split(',')[1]};
    },view);
    if(errors.length)throw Error(errors.join('\n').slice(0,600));
    if(frame.width!==width||frame.height!==height)throw Error('Unexpected render size');
    device=frame.gpu;
    const jpeg=Buffer.from(frame.data,'base64');
    if(jpeg.length<16000||jpeg.readUInt16BE()!==0xffd8)throw Error('Missing frame for '+view);
    fs.writeFileSync(path.join(out,label+view+'.jpg'),jpeg);
    console.log(label+view,width,height,jpeg.length);
  }
  console.log(device);
  await page.close();
  return device;
}
async function run(){
  fs.mkdirSync(out,{recursive:true});
  if(opt.reference){
    for(const view of views){
      if(!['saloon','lamplight','counter','street','gallery'].includes(view))
        throw Error('No native camera match for '+view);
      fs.copyFileSync(path.join(opt.reference,view+'.jpg'),path.join(out,'reference-'+view+'.jpg'));
    }
  }
  const browser=await chromium.launch({channel:'chrome',headless:true,
    args:opt.software?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]});
  try{
    if(opt.before)await shoot(browser,opt.before,'before-');
    const gpu=await shoot(browser,opt.game,'');
    if(path.resolve(opt.game)!==path.join(out,'play.html'))fs.copyFileSync(opt.game,path.join(out,'play.html'));
    const data={width,height,views,compare:!!opt.before,reference:!!opt.reference};
    fs.writeFileSync(path.join(out,'index.html'),fs.readFileSync(path.join(__dirname,'review.html'),'utf8')
      .replace('/*REVIEW*/',JSON.stringify(data)));
    console.log('Saved',path.join(out,'index.html'),gpu);
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
