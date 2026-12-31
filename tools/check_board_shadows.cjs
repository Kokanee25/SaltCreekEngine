// Compare the actual GPU depth textures against a forced full redraw at
// exactly the same simulation tick. Instrument only the in-memory test copy.
const {chromium}=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');

async function run(){
  const html=fs.readFileSync(process.argv[2]||'out/live/index.html','utf8')
    .replace('function shadows(game,sun,sameSun,moving){',
      'window.forceFull=()=>{rev=-1;};function shadows(game,sun,sameSun,moving){')
    .replace('if(milestone)runMilestone(',
      'window.test={game,draw,survey,release,reset,grid:voxelRoom(scene)};return;if(milestone)runMilestone(');
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try{
    const page=await browser.newPage({viewport:{width:640,height:360},offline:true});
    page.on('pageerror',e=>console.error(e.message));
    await page.route('https://test.invalid/**',r=>r.fulfill({contentType:'text/html',body:html}));
    await page.goto('https://test.invalid/?bench#building');
    await page.waitForFunction(()=>window.test&&window.forceFull);
    const rows=await page.evaluate(()=>{
      const {game,draw,survey,reset,release,grid}=window.test;
      const gl=document.querySelector('#game').getContext('webgl2');
      const upload=gl.texSubImage3D.bind(gl),volume=gl.createFramebuffer();
      let bytes=0;
      gl.texSubImage3D=(...args)=>{
        if(args[0]===gl.TEXTURE_3D)bytes+=4*args[5]*args[6]*args[7];
        upload(...args);
      };
      function verifyVolume(){
        // Read back every layer, including unchanged neighbours. Checking
        // the CPU buffer alone cannot detect an incorrect upload stride.
        const {w,h,d}=grid,expected=grid.rebuild(),slice=new Uint8Array(4*w*h);
        gl.activeTexture(gl.TEXTURE0);
        const tex=gl.getParameter(gl.TEXTURE_BINDING_3D);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER,volume);
        for(let z=0;z<d;z++){
          gl.framebufferTextureLayer(gl.READ_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,tex,0,z);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,slice);
          for(let i=0;i<slice.length;i++)if(slice[i]!==expected[z*slice.length+i])
            throw Error('Volume mismatch in layer '+z+' at byte '+i);
        }
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER,null);
        if(gl.getError())throw Error('Volume read failed');
      }
      const program=gl.createProgram(),fb=gl.createFramebuffer(),sampler=gl.createSampler();
      gl.samplerParameteri(sampler,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
      gl.samplerParameteri(sampler,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      function shader(type,source){
        const s=gl.createShader(type);
        gl.shaderSource(s,'#version 300 es\n'+source);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(program,s);
      }
      shader(gl.VERTEX_SHADER,'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}');
      shader(gl.FRAGMENT_SHADER,`precision highp float;
        precision highp int;
        uniform highp sampler2D src;
        out vec4 color;
        void main(){
          uint v=floatBitsToUint(texelFetch(src,ivec2(gl_FragCoord.xy),0).r);
          color=vec4(uvec4(v,v>>8,v>>16,v>>24)&255u)/255.;
        }`);
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      const color=gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER,color);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA8,2048,2048);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,color);
      function read(unit,w,h){
        const pixels=new Uint8Array(w*h*4);
        gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
        gl.disable(gl.DEPTH_TEST);gl.useProgram(program);gl.bindVertexArray(null);
        gl.viewport(0,0,w,h);
        gl.bindSampler(unit,sampler);gl.uniform1i(gl.getUniformLocation(program,'src'),unit);
        gl.drawArrays(gl.TRIANGLES,0,3);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
        gl.bindSampler(unit,null);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        if(gl.getError())throw Error('Depth read failed');
        return new Uint32Array(pixels.buffer);
      }
      function diff(a,b){
        let n=0;
        for(let i=0;i<a.length;i++)if(a[i]!==b[i])n++;
        return n;
      }
      const rows=[];
      let previous;
      function compare(label){
        bytes=0;
        const calls=draw(game),sun=read(10,2048,2048),lamp=read(11,1152,1536);
        verifyVolume();
        const uploadBytes=bytes;
        window.forceFull();
        const full=draw(game);
        rows.push({label,calls,full,uploadBytes,sunErrors:diff(sun,read(10,2048,2048)),
          lampErrors:diff(lamp,read(11,1152,1536)),lampChanges:previous?diff(previous,lamp):0});
        previous=lamp;
      }
      function hit(x,y,z){
        game.aimAt([x,y,z]);
        const event=game.fire();
        if(!event?.board&&!event?.hole)throw Error('Missed board');
        for(let i=0;i<22;i++)game.tick(0,0);
      }
      survey(0);
      for(let i=0;i<360;i++)game.tick(0,1);
      compare('entry');
      hit(12.8,2.2,7);compare('far hole');
      hit(12.8,2.5,7);compare('far removal');
      reset();survey(0);
      game.pos=[-.75,.95,5.2];game.eyeY=2.55;
      compare('reset');
      hit(0,3.3,5.2);compare('near hole');
      hit(0,3.6,5.2);compare('near removal');
      reset();compare('restored');
      release(true);
      for(let i=0;i<360;i++)game.tick(0,0);
      compare('collapse');
      return rows;
    });
    console.table(rows);
    for(const r of rows){
      assert.equal(r.lampErrors,0,r.label+' lamp');
      assert.equal(r.sunErrors,0,r.label+' sunlight');
      if(r.label.endsWith('hole'))assert.equal(r.uploadBytes,0);
      else if(r.label.endsWith('removal'))assert.ok(r.uploadBytes>0&&r.uploadBytes<4096);
      else assert.equal(r.uploadBytes,112*64*160*4);
    }
    for(const r of rows.slice(1,3)){
      assert.equal(r.lampChanges,0);
      assert.ok(r.calls<r.full,'Distant hit must avoid full redraw');
    }
    assert.ok(rows[5].lampChanges>0&&rows[6].lampChanges>0,'Nearby damage and reset must affect the lamps');
  }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
