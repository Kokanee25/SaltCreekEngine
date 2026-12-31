// Measure display-light agreement, never a claim of radiometric accuracy.
// Run on fixed exposure captures at 1280 x 720. No exposure fitting or masks.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const cameras=['lamplight','counter','saloon','gallery'];
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const round=x=>+x.toFixed(4);
const hash=buf=>createHash('sha256').update(buf).digest('hex');
async function compare(){
  const dirs=process.argv.slice(2);
  const output=dirs[0]==='--gallery'?dirs.splice(0,2)[1]:null;
  if(output&&(dirs.length!==2||fs.existsSync(output)))
    throw Error('Use --gallery NEW_DIRECTORY BASELINE CANDIDATE');
  const runs=[];
  if(!dirs.length)throw Error('Supply one or more capture directories');
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage({offline:true});
    async function tiles(file){
      return page.evaluate(async data=>{
        const img=new Image();img.src='data:image/jpeg;base64,'+data;await img.decode();
        if(img.width!==1280||img.height!==720)throw Error('Requires 1280 x 720');
        const canvas=document.createElement('canvas');canvas.width=1280;canvas.height=720;
        const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
        const px=ctx.getImageData(0,0,1280,720).data;
        const table=Array.from({length:256},(_,i)=>{
          const x=i/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
        });
        const sum=new Array(144).fill(0);
        for(let y=0,i=0;y<720;y++)for(let x=0;x<1280;++x,i+=4){
          const Y=.2126*table[px[i]]+.7152*table[px[i+1]]+.0722*table[px[i+2]];
          sum[16*Math.floor(y/80)+Math.floor(x/80)]+=Y;
        }
        return sum.map(v=>Math.log2(Math.max(.001,v/6400)));
      },file.toString('base64'));
    }
    const targets={};
    for(const dir of dirs){
      const read=name=>fs.readFileSync(path.join(dir,name));
      const html=read('index.html').toString();
      if(!html.includes('"fixed":true'))throw Error('Use pictures.cjs --fixed');
      if(output&&html.includes('"direct":true'))throw Error('Use full lighting for the gallery');
      const results={},all=[];
      for(const view of cameras){
        const file=read('reference-'+view+'.jpg');
        if(!targets[view])targets[view]={id:hash(file),values:await tiles(file)};
        if(hash(file)!==targets[view].id)throw Error('Reference changed');
        const image=await tiles(read(view+'.jpg'));
        const delta=image.map((x,i)=>x-targets[view].values[i]);
        const bias=mean(delta);
        results[view]={error:round(mean(delta.map(Math.abs))),bias:round(bias),
          spatial:round(mean(delta.map(v=>Math.abs(v-bias))))};
        all.push(...delta);
      }
      runs.push(results);
      console.log(path.basename(dir),JSON.stringify({results,mae:round(mean(all.map(Math.abs))),
        spatial:round(mean(Object.values(results).map(x=>x.spatial)))}));
    }
    if(output){
      fs.mkdirSync(output,{recursive:true});
      const copy=(from,name,dest=name)=>fs.copyFileSync(path.join(dirs[from],name),path.join(output,dest));
      for(const view of cameras){
        copy(0,view+'.jpg','before-'+view+'.jpg');
        copy(1,view+'.jpg');copy(1,'reference-'+view+'.jpg');
      }
      copy(1,'play.html');
      const data={width:1280,height:720,views:cameras,compare:true,references:cameras,fixed:true,runs};
      fs.writeFileSync(path.join(output,'index.html'),fs.readFileSync(path.join(__dirname,'review.html'),'utf8')
        .replace('/*REVIEW*/',JSON.stringify(data)));
    }
  }finally{await browser.close();}
}
compare().catch(error=>{console.error(error);process.exitCode=1;});
