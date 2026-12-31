// WebGL 2 raster path. The sun map only changes when the building changes.
function renderer(canvas, scene, textures) {
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'});
  if(!gl)throw Error('WebGL 2 is unavailable. Open in a hardware-accelerated browser.');
  let calls=0;
  // Count actual submissions, including shadow, probe and fullscreen passes.
  for(const key of ['drawArrays','drawElementsInstanced','drawElements']){
    const submit=gl[key].bind(gl);
    gl[key]=(...args)=>{calls++;submit(...args);};
  }
  const {axis,unit,cross,conj,add,mul}=Live;
  const vertex=`#version 300 es
  precision highp float;
  invariant gl_Position;
  layout(location=0) in vec3 P;
  layout(location=1) in vec3 N;
  layout(location=2) in vec4 C;
  layout(location=3) in vec4 H;
  layout(location=4) in vec4 Q;
  layout(location=5) in vec4 paint;
  uniform vec3 eye;
  uniform mat3 camera;
  uniform vec2 lens;
  uniform int mode;
  out vec3 world,normal,local,halfDim;
  flat out vec4 surface;
  flat out float key;
  flat out vec4 orientation;
  vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
  ${sunProjection}
  void main(){
    vec4 q=Q*vec4(-1,-1,-1,1);
    orientation=C.w==0.?q:vec4(0.);
    world=C.xyz+rot(q,P*H.xyz);
    normal=normalize(rot(q,N/H.xyz));
    surface=paint;local=P*H.xyz;halfDim=H.xyz;
    key=fract(H.w*.618033);
    if(mode==1){gl_Position=vec4(sunlight(world),1.);return;}
    vec3 v=camera*(world-eye);
    if(mode==5){
      gl_Position=vec4(v.xy,(5.11*v.z-1.1)/4.89,v.z);return;
    }
    gl_Position=vec4(v.xy*lens,1.0004*v.z-.060012,v.z);
  }`;
  const skyVS=`#version 300 es
  out vec2 uv;
  void main(){uv=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(uv,1.,1.);}`;
  const skyFS=`#version 300 es
  precision highp float;
  in vec2 uv;
  uniform mat3 camera;
  uniform vec2 lens;
  uniform sampler2D pano,clouds;
  uniform float night;
  out vec4 result;
  float air(vec2 p){
    vec2 cell=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    vec4 n=dot(cell,vec2(1.,57.))+vec4(0,1,57,58);
    vec4 v=fract(sin(n)*43758.54);
    return mix(mix(v.x,v.y,f.x),mix(v.z,v.w,f.x),f.y);
  }
  void main(){
    vec3 d=normalize(transpose(camera)*vec3(uv/lens,1.));
    vec2 st=vec2(atan(d.x,d.z)*.159155+.4,.5-asin(d.y)*.31831);
    vec3 c=texture(pano,st).rgb;
    // Low western light under a broken high layer. Anchor the cloud
    // pattern to a sky plane so it stays fixed as the camera turns.
    vec2 q=d.xz/max(.085,d.y+.06)*vec2(2.7,2.)+vec2(1.4,9.8);
    float veil=.55*air(q)+.26*air(q*2.17)+.13*air(q*4.38)+.06*air(q*9.);
    veil+=.19*(textureLod(clouds,q*.12,2.).r-.52);
    vec3 blue=mix(vec3(.96,.82,.67),vec3(.24,.46,.69),smoothstep(-.025,.47,d.y));
    vec3 cloud=mix(vec3(1.,.93,.79),vec3(.56,.61,.67),smoothstep(.48,.8,veil));
    c=mix(c,mix(blue,cloud,smoothstep(.42,.64,veil)),smoothstep(-.01,.105,d.y));
    result=vec4(c*c*mix(vec3(1.17),vec3(.022,.046,.116),night),1.);
  }`;
  function program(vs,fs){
    const p=gl.createProgram();
    for(const [type,code] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
      const s=gl.createShader(type);gl.shaderSource(s,code);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(p,s);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const main=program(vertex,surfaceShader),sky=program(skyVS,skyFS);
  const loc=(p,k)=>gl.getUniformLocation(p,k);
  const U=Object.fromEntries(['eye','camera','lens','mode','lamps[0]','flash','night','viewport'].map(k=>[k,loc(main,k)]));
  const pipeline=filmPipeline(gl,program,skyVS,loc,scene.lamps);
  const mirror=pipeline.target(),bar=pipeline.target();
  const anisotropy=gl.getExtension('EXT_texture_filter_anisotropic');
  const names=['wood','woodN','woodR','soil','soilN','roomMap','deck','deckN','deckR','pano'];
  textures.forEach((im,i)=>{
    if(i===2){
      const target=gl.TEXTURE_2D_ARRAY;
      gl.activeTexture(gl.TEXTURE2);gl.bindTexture(target,gl.createTexture());
      gl.texStorage3D(target,11,gl.RGBA8,1024,1024,4);
      [im,...Millwork.sheets(),textures[5]].forEach((page,index)=>{
        gl.texSubImage3D(target,0,0,0,index,1024,1024,1,gl.RGBA,gl.UNSIGNED_BYTE,page);
      });
      gl.generateMipmap(target);
      gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.useProgram(main);gl.uniform1i(loc(main,'woodR'),i);
      return;
    }
    // Share the close-up cube map with the main material pass.
    if(i===5){gl.useProgram(main);gl.uniform1i(loc(main,'roomMap'),5);return;}
    gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
    gl.generateMipmap(gl.TEXTURE_2D);
    if(anisotropy&&i%3===0)gl.texParameterf(gl.TEXTURE_2D,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,4);
    gl.useProgram(main);gl.uniform1i(loc(main,names[i]),i);
  });
  gl.useProgram(sky);gl.uniform1i(loc(sky,'pano'),9);gl.uniform1i(loc(sky,'clouds'),3);
  function shadowBuffer(w,h,unit,name){
    const fb=gl.createFramebuffer(),depth=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,depth);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,w,h);
    for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],
      [gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
    gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow target unavailable');
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.useProgram(main);gl.uniform1i(loc(main,name),unit);
    return fb;
  }
  // Two 2048 depth buffers take less storage than one 3072 map. Keep
  // the site, trees, base and fixed dressing in one for the duration
  // of a collapse. Only the structural instances have to be submitted.
  const shadowSize=Math.min(scene.building?2048:3072,gl.getParameter(gl.MAX_TEXTURE_SIZE)),tile=384;
  const fb=shadowBuffer(shadowSize,shadowSize,10,'shades');
  let fixedDepth=null;
  if(scene.building){
    fixedDepth=gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER,fixedDepth);
    const depth=gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,shadowSize,shadowSize);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
    gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Site shadows unavailable');
    gl.bindRenderbuffer(gl.RENDERBUFFER,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  const atlas=shadowBuffer(3*tile,4*tile,11,'lanterns');
  gl.uniform1i(loc(main,'mirrorMap'),12);gl.uniform1i(loc(main,'counterMap'),13);
  const dressing=Backbar.build();
  const field=lampField([...scene.lamps,...dressing.lights]);
  gl.activeTexture(gl.TEXTURE14);gl.bindTexture(gl.TEXTURE_3D,gl.createTexture());
  gl.texImage3D(gl.TEXTURE_3D,0,gl.RGBA8,field.w,field.h,field.d,0,gl.RGBA,gl.UNSIGNED_BYTE,field.data);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(gl.TEXTURE_3D,k,gl.CLAMP_TO_EDGE);
  gl.uniform1i(loc(main,'field'),14);
  if(scene.lamps.length!==24*4)throw Error('Expected 24 Occidental lamps');
  gl.uniform4fv(U['lamps[0]'],scene.lamps.subarray(0,8));

  const bounce=bounceVolume(gl,scene,program,skyVS,loc,main);
  const shadow=program(vertex,`#version 300 es
  precision highp float;
  in vec3 world;
  flat in vec4 surface;
  uniform sampler2D soil,wood;
  void main(){
    if(surface.w==20.||surface.w==18.){
      vec2 g=world.xz+world.y*vec2(.77,-.63);
      if(texture(soil,g*1.34).r*.64+texture(wood,g*.73).r*.36<.456)discard;
    }
  }`);
  gl.useProgram(shadow);gl.uniform1i(loc(shadow,'mode'),1);gl.uniform1i(loc(shadow,'soil'),3);
  const reflectedPass=program(vertex,`#version 300 es
  precision highp float;
  in vec3 world,normal,local;
  flat in vec4 surface;
  out vec4 result;
  uniform float night;
  uniform highp int mode;
  uniform highp sampler2DShadow shades;
  uniform float pulse;
  ${sunProjection}
  uniform vec4 lamps[2];
  uniform vec3 eye;
  uniform highp sampler3D field;
  uniform sampler2D wood;
  void main(){
    if((mode==3&&world.x<.212)||(mode==4&&world.y<2.046)||(mode==7&&world.y<.953)
        ||(mode==8&&world.z>-.085))discard;
    // Model skylight through the actual panes in the local capture.
    // Keep the frame and the two glazing bars dark even at low resolution.
    if(surface.a==4.){
      vec2 q=abs(vec2(local.x+local.z,local.y));
      float bar=smoothstep(.024,.067,min(q.x,q.y));
      vec3 sky=mix(vec3(3.8,4.4,5.1),vec3(.73,1.1,1.62),night);
      result=vec4(sky*(.24+.76*bar)*(.81+.18*local.y),1.);return;
    }
    if(surface.a==3.){result=vec4(vec3(9.,4.7,1.38)*(.36+night)*pulse,1.);return;}
    vec3 c=surface.rgb;
    vec3 n=normalize(normal);
    if(surface.a==1.||surface.a==7.||surface.a==10.||surface.a==23.||surface.a==24.){
      vec2 uv=abs(n.y)>.8?world.zx:vec2(world.x+world.z,world.y);
      float fibre=texture(wood,uv).r;
      c*=.54+1.49*fibre;
    }
    if(surface.a==23.)c=vec3(.36,.19,.083);
    if(surface.a==14.)c*=.6+.32*smoothstep(.05,.16,abs(sin(local.y*94.)));
    vec3 fill=mix(vec3(.148,.172,.214),vec3(.031,.026,.024),night);
    // Use the same damage-aware sun map as the primary view.
    if(night<.5&&dot(n,solar)>0.){
      vec3 s=sunlight(world+n*.018)*.5+.5;
      float vis=texture(shades,s-vec3(0.,0.,.0013));
      fill+=sunEnergy*.82*max(0.,dot(n,normalize(solar)))*vis;
    }
    vec4 fieldLight=texture(field,world/(vec3(textureSize(field,0))*.16));
    vec3 warmth=vec3(1.,.585,.26)*mix(.26,1.,night);
    fill+=warmth*4.*fieldLight.a*fieldLight.a*(.31+.69*max(dot(n,fieldLight.rgb*2.-1.),0.));
    vec3 ray=reflect(normalize(world-eye),n),glint=vec3(0.);
    for(int i=0;i<2;i++){
      vec3 l=lamps[i].xyz-world;
      vec3 dir=normalize(l);
      float attenuation=lamps[i].w*pulse/(.145+dot(l,l)*(1.1+.109*dot(l,l)));
      fill+=warmth*attenuation*(.07+max(dot(n,dir),0.));
      if(surface.a==2.||surface.a==16.||surface.a==7.)
        glint+=warmth*attenuation*pow(max(0.,dot(ray,dir)),52.)*.64;
    }
    if(surface.a==7.)c*=vec3(.81,.88,.82);
    result=vec4(c*fill+glint,1.);
  }`);
  gl.useProgram(reflectedPass);
  gl.uniform4fv(loc(reflectedPass,'lamps[0]'),scene.lamps.subarray(0,8));
  gl.uniform1i(loc(reflectedPass,'field'),14);
  gl.uniform1i(loc(reflectedPass,'shades'),10);
  gl.uniform1i(loc(reflectedPass,'wood'),0);
  const cube=[],cylinder=[],oval=[],low=[];
  for(const j of [0,1,2])for(const s of [-1,1]){
    const n=[0,0,0];n[j]=s;
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]){
      let p=n.slice();p[(j+1)%3]=u;p[(j+2)%3]=v;cube.push(...p,...n);
    }
  }
  const circle=a=>[Math.cos(a),0,Math.sin(a)];
  function tubes(cylinder,sides){
    for(let i=0;i<sides;i++){
      const a=circle(i*2*Math.PI/sides),b=circle((i+1)*2*Math.PI/sides);
      for(const y of [-1,1]){
        const n=[0,y,0],p=add(a,n),q=add(b,n);
        cylinder.push(...p,...a,...q,...b,...(y>0?subY(a):add(b,[0,1,0])),...(y>0?a:b));
        cylinder.push(...p,...n,...q,...n,...n,...n);
      }
    }
  }
  tubes(cylinder,24);tubes(low,8);
  function subY(a){return [a[0],-1,a[2]];}
  function sphere(x,y){const a=y*Math.PI/4;return add(mul(circle(x*Math.PI/4),Math.sin(a)),[0,Math.cos(a),0]);}
  for(let i=0;i<8;i++)for(let j=0;j<4;j++){
    for(const [x,y] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
      const p=sphere(i+x,j+y);oval.push(...p,...p);
    }
  }
  function buffer(data){
    const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);
    gl.bufferData(gl.ARRAY_BUFFER,data,typeof data==='number'?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
    return b;
  }
  function attr(i,n,stride,offset,div=0){
    gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,stride,offset);gl.vertexAttribDivisor(i,div);
  }
  function batch(verts,limit){
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    // Share positions only where normals also match. In particular a
    // turned shoulder can reuse its ring, but an end cap needs a seam.
    const packed=new Float32Array(verts),seen=new Map(),unique=[],indices=[];
    for(let i=0;i<packed.length;i+=6){
      const v=packed.subarray(i,i+6),key=v.join();
      if(!seen.has(key)){
        seen.set(key,unique.length/6);unique.push(...v);
      }
      indices.push(seen.get(key));
    }
    if(seen.size>65535)throw Error('Instance mesh exceeds 16-bit index range');
    buffer(new Float32Array(unique));attr(0,3,24,0);attr(1,3,24,12);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
    const data=new Float32Array(limit*16),instances=buffer(data.byteLength);
    for(let i=0;i<4;i++)attr(i+2,4,64,i*16,1);
    let count=0,last=0;
    return {put(record){data.set(record,16*count++);},draw(){
      last=count;if(!count)return;
      gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,instances);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,data,0,count*16);
      gl.drawElementsInstanced(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0,count);count=0;
    },repeat(){
      if(!last)return;
      gl.bindVertexArray(vao);
      gl.drawElementsInstanced(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0,last);
    }};
  }
  const objects=scene.objects.concat(dressing.pieces,Millwork.build()),mesh=scene.mesh;
  // Repeat one whole cottonwood across the road, beyond the playable
  // curb. Its leaves also participate in the sun map and pane reflections.
  const trunk=scene.objects.find(o=>o.mat===21&&o.h[0]>.16&&o.c[1]<1.6&&Math.abs(o.c[0]-22)<.4);
  if(trunk){
    for(const o of scene.objects.slice(trunk.id)){
      if(o.mat!==20&&o.mat!==21)break;
      if(o!==trunk&&o.h[0]>.16&&o.c[1]<1.6&&o.mat===21)break;
      const c=[27.5+(o.c[0]-21.9)*.79,o.c[1]*.79,-13.9+(o.c[2]-.7)*.79];
      const h=o.h.map(x=>x*.79),record=o.record.slice();
      record.set(c);record.set(h,4);
      objects.push({...o,c,h,size:o.size.map(x=>x*.79),record});
    }
  }
  // 24 perforations with up to 50 strips, 48 pieces and 600 chips.
  const groups=[cube,cylinder,oval].map((shape,i)=>batch(shape,objects.filter(o=>o.type===i).length+(i?0:2048)));
  groups.push(batch(low,objects.filter(o=>o.type===1).length));
  const shard=[];
  for(const sign of [-1,1])for(const [x,y] of [[-1,-1],[1,-.4],[-.25,1]])
    shard.push(x,y,sign,.12,-.05,sign);
  groups.push(batch(shard,600));
  groups.push(batch(Millwork.brassShell(),4));
  const tris=[],clearTris=[],solids=[],glass=[];
  const packed=new Int16Array(mesh.buffer,mesh.byteOffset,mesh.length*2);
  for(const o of objects){
    if(o.replaced)continue;
    // Keep the simple Rust volumes in the simulation and use one
    // instanced hollow profile per floor vessel for all visual passes.
    if(o.mat===2&&Math.abs(o.c[0]-3.198)<.001&&o.c[1]<1.2&&o.c[2]>=4&&o.c[2]<=10.06){
      if(o.type===2){
        const record=o.record.slice();
        record[1]=.951;record[3]=5;record.fill(1,4,7);
        solids.push({...o,type:5,rad:.18,record});
      }
      continue;
    }
    const clear=o.mat===4||o.mat===8;
    if(o.feature&&(o.type===3||clear))continue;
    if(o.type!==3){o.rad=Math.hypot(...o.h);(clear?glass:solids).push(o);continue;}
    for(let k=0;k<3;k++){
      const i=o.record[7]*12+k*4;
      let x=packed[i*2+6]/32767,y=packed[i*2+7]/32767,z=1-Math.abs(x)-Math.abs(y);
      if(z<0)[x,y]=[(1-Math.abs(y))*Math.sign(x),(1-Math.abs(x))*Math.sign(y)];
      (clear?clearTris:tris).push(mesh[i],mesh[i+1],mesh[i+2],x,y,z,...o.record.subarray(12));
    }
  }
  // Seeded bunchgrass with dark roots and broken, backlit tips. One
  // tapered triangle per blade, outside the walk and wagon channels.
  let seed=1882;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let j=0;j<920;j++){
    const side=rand()<.49;
    let x=side?16+rand()*14:-.6-rand()*18,z=rand()*20-4.6;
    if(j<150){x=rand()*32-5;z=-9.65-rand()*3.2;}
    if(j>=150&&j<235){x=rand()*14.9;z=-2.51-rand()*.29;if(x>10&&x<14)continue;}
    const size=(.13+.57*rand()**2)*(j>=150&&j<235?.36:1);
    const gold=rand(),base=[.081+.165*gold,.078+.077*gold,.021+.022*gold];
    for(let i=0;i<17;i++){
      const a=rand()*6.2832,c=Math.cos(a),s=Math.sin(a);
      const r=.18*rand(),u=x+r*c,v=z+r*s,h=size*(.3+.8*rand()),w=.005+.009*rand();
      const bend=h*(.12+rand()*.69);
      for(const t of [-1,1,0]){
        const light=t?.31:1.28;
        tris.push(u+(t?s*t*w:bend*c+.08*h),t?-.09:h-.045,v+(t?-c*t*w:bend*s),
          c*.38,.85,s*.38,base[0]*light,base[1]*light,base[2]*light,25);
      }
    }
  }
  function triangleBatch(list){
    const vao=gl.createVertexArray();gl.bindVertexArray(vao);
    buffer(new Float32Array(list));attr(0,3,40,0);attr(1,3,40,12);attr(5,4,40,24);
    gl.vertexAttrib4f(2,0,0,0,0);gl.vertexAttrib4f(3,1,1,1,0);gl.vertexAttrib4f(4,0,0,0,1);
    return ()=>{gl.bindVertexArray(vao);gl.drawArrays(gl.TRIANGLES,0,list.length/10);};
  }
  const linen=Millwork.towels(),clothShadow=triangleBatch(linen);
  for(const v of linen)tris.push(v);
  const opaqueMesh=triangleBatch(tris),glassMesh=triangleBatch(clearTris);
  let eye,dir,aspect,scale,rev=-1;
  const model=(type,c,h,q,paint)=>groups[type].put([...c,type,...h,0,...conj(q),...paint]);
  const fixed=scene.building?solids.filter(o=>!o.assembly):null;
  const movable=scene.building?solids.filter(o=>o.assembly):null;
  // Reject fixed pieces entirely behind a reflecting plane before the
  // per-frame frustum pass. Keep all moving members in both lists.
  const reflectedSolids=[3,4].map((mode)=>solids.filter(o=>{
    if(o.assembly||o.structural||o.board)return true;
    if(o.feature||o.mat===18||o.mat===20||o.mat===22)return false;
    const i=mode===3?0:1;
    return o.c[i]+o.size[i]>=(i===0?.212:2.046);
  }));
  function drawWorld(game,mode,origin,forward,region,basis,siteOnly=false){
    const lamp=mode===5,depthOnly=mode===1;
    const reflected=mode===3||mode===4||mode===6||mode===7||mode===8;
    const horizontal=basis?[basis[0],basis[3],basis[6]]:unit(cross(forward||dir,[0,1,0]));
    const vertical=basis?[basis[1],basis[4],basis[7]]:cross(horizontal,forward||dir);
    const hw=basis?1:aspect/scale,hh=basis?1:1/scale;
    const frustumX=Math.sqrt(1+hw*hw),frustumY=Math.sqrt(1+hh*hh);
    const tan=lamp||basis?1.415:Math.sqrt(aspect*aspect+1)/scale;
    const focal=canvas.height*.5*scale;
    const instances=depthOnly&&fixedDepth?(siteOnly?fixed:movable):reflectedSolids[mode-3]||solids;
    for(const o of instances){
      if(o.removed||(o.feature&&!depthOnly&&(!lamp||o.mat===5||o.mat===17)))continue;
      if(mode===8&&o.c[2]-o.rad>-.085)continue;
      if(o.dressing&&!o.cast&&(depthOnly||lamp))continue;
      if(depthOnly&&region){
        const [x,y,z]=o.c,h=o.size;
        if(Math.abs(x-y*region.sx-region.x)>region.rx+h[0]+Math.abs(region.sx)*h[1]||
           Math.abs(z-y*region.sz-region.z)>region.rz+h[2]+Math.abs(region.sz)*h[1])continue;
      }
      let thin=false;
      if(!depthOnly){
        const x=o.c[0]-origin[0],y=o.c[1]-origin[1],z=o.c[2]-origin[2];
        const t=x*forward[0]+y*forward[1]+z*forward[2],r=o.rad;
        if(t< -r)continue;
        if(!lamp&&(Math.abs(x*horizontal[0]+z*horizontal[2])>t*hw+frustumX*r||
          Math.abs(x*vertical[0]+y*vertical[1]+z*vertical[2])>t*hh+frustumY*r))continue;
        const sq=x*x+y*y+z*z;
        // At four pixels of projected radius an octagon deviates from
        // the circle by less than a third of a pixel. Keep close shots round.
        if(o.type===1&&!reflected&&!lamp){
          const radius=o.h[0]*focal;
          thin=radius*radius<16*Math.max(0.,t-r)**2;
        }
        if(reflected&&((sq>r*r*5000&&o.mat!==3)||o.mat===18||o.mat===20||o.mat===22))continue;
        if(lamp&&(sq>(5+r)**2||o.mat===3||sq<.0225))continue;
        if(mode===3&&o.c[0]+r<.212||mode===4&&o.c[1]+r<2.046||mode===7&&o.c[1]+r<.953)continue;
        if(sq>t*t+(Math.max(0,t)*tan+r*(tan+1))**2||(o.mat!==3&&sq>r*r*(mode===0?90000:18000)))continue;
        if(sq>780&&r<.15)continue;
      }
      const far=o.type===1&&(reflected||thin);
      if(o.cut){for(const part of o.cut)groups[0].put(part.record);}
      else groups[far?3:o.type].put(o.record);
    }
    if(!siteOnly)for(const f of game.timber){
      if(!lamp&&(!basis||f.sleep))model(0,f.at,f.h,axis(f.axis,f.angle),f.paint);
    }
    if(!depthOnly&&!lamp&&!basis)for(const f of game.effects)model(f.glass?4:0,f.at,f.h,axis(f.axis,f.angle),f.paint);
    groups.forEach(g=>g.draw());
    if(lamp)clothShadow();
    else if(!depthOnly||!fixedDepth||siteOnly)opaqueMesh();
    if(basis){
      for(const o of glass)if(o.mat===4&&!o.removed)groups[o.type].put(o.record);
      groups.forEach(g=>g.draw());
    }
    if(mode===0){
      // Reuse each uploaded instance buffer. Equal depth rejects hidden
      // fragments before any material, lamp or shadow samples are needed.
      gl.colorMask(true,true,true,true);gl.depthFunc(gl.EQUAL);gl.useProgram(main);
      groups.forEach(g=>g.repeat());opaqueMesh();gl.depthFunc(gl.LESS);
      gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
      for(const o of glass){
        if(o.removed)continue;
        const x=o.c[0]-origin[0],y=o.c[1]-origin[1],z=o.c[2]-origin[2];
        const t=x*forward[0]+y*forward[1]+z*forward[2],r=o.rad;
        if(t< -r||Math.abs(x*horizontal[0]+z*horizontal[2])>t*hw+frustumX*r||
          Math.abs(x*vertical[0]+y*vertical[1]+z*vertical[2])>t*hh+frustumY*r)continue;
        groups[o.type].put(o.record);
      }
      groups.forEach(g=>g.draw());glassMesh();
      gl.depthMask(true);gl.disable(gl.BLEND);
      // The close-up lens should keep the transparent chimney and rims
      // in focus as well as the opaque liquid and flame behind them.
      if(game.shot?.focus){
        gl.colorMask(false,false,false,false);gl.useProgram(shadow);
        groups.forEach(g=>g.repeat());glassMesh();
        gl.colorMask(true,true,true,true);gl.useProgram(main);
      }
    }
  }
  let sunIndex=-1,oldBounds=null;
  function shadows(game,sun,sameSun,moving){
    // Only one recorded removal can be updated incrementally. Reset,
    // multiple edits between frames and the initial draw need a full map.
    const house=game.building;
    const isolated=!house||(!house.fallen.length&&!house.pending&&!house.active.length&&
      (game.last?.hole||game.last?.board));
    const edit=isolated&&game.revision===rev+1?game.last:null;
    const removed=edit&&(edit.board||edit.support||edit.hole||edit.glass)?edit.hit.obj:null;
    let region,bounds=null;
    const sx=sun[0]/sun[1],sz=sun[2]/sun[1];
    function include(x,y,z,u,v,w){
      const px=x-y*sx,pz=z-y*sz;
      const dx=u+Math.abs(sx)*v+.08,dz=w+Math.abs(sz)*v+.08;
      if(!bounds)bounds=[px-dx,px+dx,pz-dz,pz+dz];
      else bounds=[Math.min(bounds[0],px-dx),Math.max(bounds[1],px+dx),
        Math.min(bounds[2],pz-dz),Math.max(bounds[3],pz+dz)];
    }
    // Clear the previous silhouette as well as the new one, even on the
    // last step before sleep. Keep the static remainder of the sun map.
    for(const f of game.timber)if(!f.sleep||f.justSlept){
      const h=f.h.slice(),a=Math.abs(Math.cos(f.angle)),b=Math.abs(Math.sin(f.angle));
      h[f.k]=a*f.h[f.k]+b*f.h[1];h[1]=b*f.h[f.k]+a*f.h[1];
      include(...f.at,...h);
      f.justSlept=false;
    }
    for(const span of scene.frame.spans)if(span.awake||span.changed){
      include(span.x,3.45,-1.29,span.half+.32,2.71,1.34);
      span.changed=false;
    }
    if(game.building?.active.length||game.building?.pending)include(7,5,10,13,7,17);
    const next=moving?bounds:null;
    if(oldBounds){
      const [x0,x1,z0,z1]=oldBounds;
      include((x0+x1)/2,0,(z0+z1)/2,(x1-x0)/2,0,(z1-z0)/2);
    }
    oldBounds=next;
    if(edit?.support){
      for(const piece of removed.support.trim)include(...piece.c,...piece.size);
    }else if(removed)include(...removed.c,...removed.size);
    if(bounds&&sameSun&&(game.revision===rev||removed)&&!game.retired){
      const [left,right,low,high]=bounds,rx=(right-left)/2,rz=(high-low)/2;
      region={sx,sz,x:left+rx,z:low+rz,rx,rz};
      const x0=Math.floor((region.x+23-rx)*shadowSize/44);
      const y0=Math.floor((region.z+8-rz)*shadowSize/48);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x0,y0,Math.ceil(rx*shadowSize/22)+1,Math.ceil(rz*shadowSize/24)+1);
      region.rx+=.06;region.rz+=.06;
    }
    gl.useProgram(shadow);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.uniform3fv(loc(shadow,'solar'),sun);
    gl.uniform1i(loc(shadow,'mode'),1);
    gl.viewport(0,0,shadowSize,shadowSize);
    if(fixedDepth){
      if(!sameSun){
        gl.bindFramebuffer(gl.FRAMEBUFFER,fixedDepth);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        drawWorld(game,1,null,null,null,null,true);
        gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,fixedDepth);
      gl.blitFramebuffer(0,0,shadowSize,shadowSize,0,0,shadowSize,shadowSize,gl.DEPTH_BUFFER_BIT,gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,fb);
    }else gl.clear(gl.DEPTH_BUFFER_BIT);
    drawWorld(game,1,null,null,region);
    gl.disable(gl.SCISSOR_TEST);
    game.retired=false;
    if(game.revision===rev)return;
    gl.bindFramebuffer(gl.FRAMEBUFFER,atlas);
    gl.enable(gl.SCISSOR_TEST);
    gl.uniform1i(loc(shadow,'mode'),5);
    for(let i=0;i<2;i++){
      const origin=scene.lamps.subarray(4*i,4*i+3);
      gl.uniform3fv(loc(shadow,'eye'),origin);
      for(let j=0;j<3;j++)for(let s=0;s<2;s++){
        if(removed){
          // Conservative sphere/face test matching the five-metre atlas.
          const a=removed.c.map((x,k)=>x-origin[k]);
          const distance=a[j]*(s?-1:1),r=removed.rad;
          if(distance< -r||distance>5+r||Math.hypot(...a)>5+r||
             Math.max(Math.abs(a[(j+1)%3]),Math.abs(a[(j+2)%3]))>distance+Math.SQRT2*r)continue;
        }
        gl.scissor(j*tile,(i*2+s)*tile,tile,tile);gl.clear(gl.DEPTH_BUFFER_BIT);
        const matrix=new Float32Array(9),f=[0,0,0];f[j]=s?-1:1;
        matrix[3*j+2]=f[j];matrix[3*((j+1)%3)]=1;matrix[3*((j+2)%3)+1]=1;
        gl.uniformMatrix3fv(loc(shadow,'camera'),false,matrix);
        gl.viewport(j*tile,(i*2+s)*tile,tile,tile);
        drawWorld(game,5,origin,f);
      }
    }
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);rev=game.revision;
  }
  // First-person revolver in camera space. Local +Z follows the bore.
  function gun(game){
    const {kick,reload,age,bob}=game;
    const lower=Math.sin(reload/1.18*Math.PI);
    const tilt=axis([1,0,0],-.09-kick*.52+lower*.65);
    const yaw=axis([0,1,0],.20);
    const place=[-.182-bob*.32,-.148+kick*.021-lower*.22+bob*.66+Math.sin(age*1.7)*.002,.335-kick*.047];
    const rot=v=>rotate(yaw,rotate(tilt,v));
    const mixQ=(a,b)=>[...add(add(mul(a.slice(0,3),b[3]),mul(b.slice(0,3),a[3])),cross(a,b)),a[3]*b[3]-LiveDot(a,b)];
    const orient=mixQ(yaw,tilt);
    const steel=[.041,.044,.049,2], blued=[.087,.089,.094,2],gold=[.56,.28,.07,2], grip=[.24,.079,.026,1];
    const piece=(type,p,s,paint,q=[0,0,0,1])=>model(type,add(place,rot(p)),s,mixQ(orient,q),paint);
    const tube=(x,y,z,r,l,c)=>piece(1,[x,y,z],[r,l,r],c,axis([1,0,0],Math.PI/2));
    tube(0,.018,.149,.012,.113,blued);
    tube(0,-.001,.155,.006,.093,steel);
    tube(0,.018,.257,.013,.004,steel);
    tube(0,.018,.107,.0126,.0018,steel);
    tube(0,.018,.113,.0123,.0006,gold);
    tube(0,.018,.238,.0124,.0005,steel);
    piece(0,[0,.033,.245],[.002,.005,.008],gold);
    piece(0,[0,-.002,.035],[.023,.031,.048],gold);
    tube(0,0,.041,.034,.039,blued);
    tube(0,0,.008,.0346,.002,steel);
    tube(0,0,.074,.0347,.0025,steel);
    for(const z of [-.004,.028]){
      piece(1,[.023,-.007,z],[.0036,.0012,.0036],blued,axis([0,0,1],Math.PI/2));
      piece(0,[.0243,-.007,z],[.0002,.00045,.003],steel,axis([1,0,0],.28));
    }
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      tube(.023*Math.cos(a),.023*Math.sin(a),.004,.0095,.003,steel);
      tube(.023*Math.cos(a),.023*Math.sin(a),.0005,.007,.0016,gold);
    }
    piece(0,[0,.034,.038],[.009,.004,.055],steel);
    piece(0,[0,.039,-.009],[.004,.013,.012],blued,axis([1,0,0],.57+kick*.4));
    piece(0,[0,-.067,-.025],[.023,.067,.027],grip,axis([1,0,0],.41));
    const skin=[.41,.202,.106,0];
    piece(2,[-.008,-.069,-.035],[.043,.055,.052],skin);
    piece(2,[.032,-.043,-.019],[.016,.021,.058],skin,axis([1,0,0],-.33));
    for(let i=0;i<3;i++)piece(2,[.021,-.06-i*.018,.008-i*.008],[.026,.012,.021],skin);
    piece(1,[-.038,-.129,-.086],[.054,.077,.056],[.046,.052,.06,0],axis([1,0,0],.73));
    if(kick>.59){
      piece(2,[0,.02,.307],[.033,.035,.084],[1,.54,.13,3]);
      piece(2,[0,.022,.29],[.065,.012,.032],[1,.32,.04,3]);
    }
    groups.forEach(g=>g.draw());
  }
  function LiveDot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
  const {rotate}=Live;
  const setting=Counter.renderer(gl,program,loc);
  const capture=Backbar.probe(gl);
  let mirrorState,frontState,previous,stable=0,sequence=0;
  const pattern=[[-.125,-.375],[.125,.375],[.375,-.125],[-.375,.125]];
  const offsets=[[1,-3],[-1,3],[5,1],[-5,-1],[3,7],[-3,-7],[7,-5],[-7,5]];
  return game=>{
    calls=0;
    const time=performance.now()*.001;
    const night=game.night?1:0;
    eye=game.shot?.eye||game.eye;dir=game.shot?.dir||game.direction;
    const w=canvas.width,h=canvas.height;
    aspect=w/h;scale=game.shot?1/Math.tan(game.shot.fov*Math.PI/360):1.43*Math.min(1,aspect/1.16);
    const right=unit(cross(dir,[0,1,0])),up=cross(right,dir);
    gl.enable(gl.DEPTH_TEST);
    if(!game.shot&&game.tour?.index>=3){
      const t=game.tour.target?Live.clamp((game.age-game.tour.start)/.73,0,1):1;
      scale*=1+1.25*t*t*(3-2*t);
    }
    const setup=game.shot?.sun??(game.structural?4:game.sideSun?3:0);
    const energy=setup===1?[5.3,3.17,1.39]:[3.34,2.84,2.32];
    const sun=[[.57,.305,-.98],[.98,.285,-.34],[.95,.52,-.51],[1,.92,.36],[.13,.35,-1]][setup];
    const moving=!!(game.building?.active.length||game.building?.pending)||game.timber.some(f=>!f.sleep)||scene.frame.spans.some(s=>s.awake);
    const settled=!moving&&!!oldBounds;
    if(game.revision!==rev||setup!==sunIndex||moving||oldBounds){
      shadows(game,sun,setup===sunIndex,moving);sunIndex=setup;
    }
    bounce(game,sun,setup,night,settled,energy);
    const nearBar=eye[2]>-.2&&eye[2]<15&&eye[0]>0&&eye[0]<13;
    // Reproject only opaque, static scenery. Moving debris has no velocity
    // buffer, so reject its entire history until physics comes to rest.
    const temporal=game.quality>0&&!game.shot&&!moving&&!game.effects.length&&game.kick<.002;
    const shift=temporal?pattern[sequence++%4]:[0,0];
    const flameTime=game.shot?0:time;
    gl.useProgram(reflectedPass);
    gl.uniform3fv(loc(reflectedPass,'solar'),sun);
    gl.uniform3fv(loc(reflectedPass,'sunEnergy'),energy);
    gl.uniform1f(loc(reflectedPass,'pulse'),wickPower(flameTime));
    const ready=capture([night,game.revision,setup,moving].join(),nearBar,camera=>{
      const center=Backbar.center;
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.depthFunc(gl.LEQUAL);gl.useProgram(sky);gl.bindVertexArray(null);
      gl.uniformMatrix3fv(loc(sky,'camera'),false,camera);gl.uniform2f(loc(sky,'lens'),1,1);
      gl.uniform1f(loc(sky,'night'),night);gl.drawArrays(gl.TRIANGLES,0,3);
      gl.depthFunc(gl.LESS);gl.useProgram(reflectedPass);
      gl.uniform3fv(loc(reflectedPass,'eye'),center);gl.uniform1i(loc(reflectedPass,'mode'),6);
      gl.uniform1f(loc(reflectedPass,'night'),night);
      gl.uniformMatrix3fv(loc(reflectedPass,'camera'),false,camera);
      gl.uniform2f(loc(reflectedPass,'lens'),1,1);
      drawWorld(game,6,center,[camera[2],camera[5],camera[8]],null,camera);
    });
    gl.useProgram(main);gl.uniform3fv(loc(main,'solar'),sun);
    gl.uniform3fv(loc(main,'sunEnergy'),energy);
    gl.uniform1i(loc(main,'roomReady'),Number(ready&&nearBar));
    gl.uniform3fv(loc(main,'roomEye'),Backbar.center);
    gl.uniform1f(loc(main,'seconds'),game.shot?0:game.age);
    gl.uniform4f(loc(main,'bore'),...(game.bore?.at||[0,0,0]),game.bore?1:0);
    const dust=game.dust;
    gl.uniform4f(loc(main,'impact'),...(dust?.at||[0,0,0]),dust?game.age-dust.start:10);
    gl.uniform1f(loc(main,'pulse'),wickPower(flameTime));
    gl.uniform1f(loc(main,'gi'),game.directOnly?0:1);
    function pass(mode,target,axis,plane,visible){
      const reflected=mode!==0;
      const div=game.quality===2?2:game.quality===1||game.shot?3:4;
      const width=reflected?Math.max(1,w/div|0):w,height=reflected?Math.max(1,h/div|0):h;
      target.begin(width,height);
      if(!visible)return;
      const origin=eye.slice(),f=dir.slice();
      const camera=[right[0],up[0],dir[0],right[1],up[1],dir[1],right[2],up[2],dir[2]];
      if(reflected){
        origin[axis]=2*plane-eye[axis];f[axis]*=-1;
        for(let i=0;i<3;i++)camera[axis*3+i]*=-1;
      }
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.depthFunc(gl.LEQUAL);gl.useProgram(sky);gl.bindVertexArray(null);
      gl.uniformMatrix3fv(loc(sky,'camera'),false,camera);gl.uniform2f(loc(sky,'lens'),scale/aspect,scale);
      gl.uniform1f(loc(sky,'night'),night);
      gl.drawArrays(gl.TRIANGLES,0,3);
      gl.depthFunc(gl.LESS);
      if(reflected){
        gl.useProgram(reflectedPass);
        gl.uniform3fv(loc(reflectedPass,'eye'),origin);gl.uniform1i(loc(reflectedPass,'mode'),mode);
        gl.uniform1f(loc(reflectedPass,'night'),night);
        gl.uniformMatrix3fv(loc(reflectedPass,'camera'),false,camera);
        gl.uniform2f(loc(reflectedPass,'lens'),scale/aspect,scale);
        drawWorld(game,mode,origin,f);
        if(mode!==8)setting(origin,camera,scale/aspect,scale,night,game.directOnly,true,width,height,ready,flameTime);
        return;
      }
      // Offset only the image plane, consistently across the depth,
      // material and detailed bar passes. Motion invalidates the history.
      if(temporal){
        for(let i=0;i<3;i++){
          camera[i*3]+=dir[i]*2*shift[0]/(h*scale);
          camera[i*3+1]+=dir[i]*2*shift[1]/(h*scale);
        }
      }
      if(sample){
        const [sx,sy]=offsets[(stable-8)%8];
        for(let i=0;i<3;i++){
          camera[i*3]+=dir[i]*sx/(8*h*scale);
          camera[i*3+1]+=dir[i]*sy/(8*h*scale);
        }
      }
      gl.useProgram(main);
      gl.uniform3fv(U.eye,origin);gl.uniform1i(U.mode,mode);
      gl.uniform1f(U.flash,Math.max(0,game.kick*2-1));gl.uniform1f(U.night,night);
      gl.uniformMatrix3fv(U.camera,false,camera);gl.uniform2f(U.lens,scale/aspect,scale);
      gl.uniform2f(U.viewport,width,height);
      gl.useProgram(shadow);gl.colorMask(false,false,false,false);
      gl.uniform3fv(loc(shadow,'eye'),origin);gl.uniform1i(loc(shadow,'mode'),0);
      gl.uniformMatrix3fv(loc(shadow,'camera'),false,camera);
      gl.uniform2f(loc(shadow,'lens'),scale/aspect,scale);
      drawWorld(game,mode,origin,f);
      setting(origin,camera,scale/aspect,scale,night,game.directOnly,false,width,height,ready,flameTime);
      mirror.bind(12);gl.useProgram(main);
    }
    const visible=eye[0]<13.2&&eye[0]>.21&&eye[2]>-.2&&eye[2]<15&&dir[0]<.55;
    // The rear mirror is static between review camera changes. Refresh
    // immediately on motion, relighting, resize or damage. Keep rendering
    // the nearby bar reflection every frame for the moving flame.
    const state=game.shot&&!moving?[...eye,...dir,scale,night,w,h,game.revision,game.directOnly,game.fixedExposure,game.quality,ready].join():null;
    stable=state&&previous===state?stable+1:0;
    previous=state;
    const sample=Math.max(0,Math.min(8,stable-7));
    gl.uniform1f(loc(main,'dustPhase'),sample?((stable*5)%8)/8:0);
    // Reuse the offscreen rear mirror's texture unit for a planar floor
    // reflection when facing the east wall. Keep the bar views unchanged.
    const floor=!game.shot&&dir[0]>.55&&eye[0]>4.5&&eye[0]<13&&eye[2]>0&&eye[2]<14;
    const front=!!(game.structural||game.building||eye[2]<-3)&&eye[2]<-.2&&dir[2]>.36;
    gl.useProgram(main);gl.uniform1i(loc(main,'floorReflection'),Number(floor));
    gl.uniform1i(loc(main,'porchReflection'),Number(front));
    const still=front&&!moving&&!game.effects.length?
      [...eye,...dir,scale,night,w,h,game.revision,game.quality].join():null;
    if(floor)pass(7,mirror,1,.95,true);
    else if(front){
      if(!still||frontState!==still)pass(8,mirror,2,0,true);
    }
    else if(!state||mirrorState!==state)pass(3,mirror,0,.204,visible);
    frontState=still;
    mirrorState=floor||front?null:state;
    pass(4,bar,1,2.045,visible&&eye[1]>2.045);bar.bind(13);
    mirror.bind(12);
    pass(0,pipeline.source,0,0,true);
    if(!game.shot){
      gl.depthRange(0,.01);
      gl.uniform3fv(loc(main,'playerEye'),eye);
      gl.uniformMatrix3fv(loc(main,'handBasis'),false,[...mul(right,-1),...up,...dir]);
      gl.uniform3f(U.eye,0,0,0);gl.uniform1i(U.mode,2);
      gl.uniformMatrix3fv(U.camera,false,[-1,0,0,0,1,0,0,0,1]);
      const zoom=Math.min(1.47,aspect*1.28);
      gl.uniform2f(U.lens,zoom/aspect,zoom);
      gun(game);gl.depthRange(0,1);
    }
    const historyKey=temporal?[w,h,scale,night,setup,game.revision,game.directOnly,
      game.fixedExposure,game.quality,ready].join():null;
    pipeline.finish(w,h,scale,night,game.shot?.focus||0,sample,eye,right,up,dir,
      time,!!game.shot,!game.fixedExposure,historyKey,shift);
    return calls;
  };
}
