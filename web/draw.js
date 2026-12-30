// WebGL 2 raster path. The sun map only changes when the building changes.
function renderer(canvas, scene, textures) {
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'});
  if(!gl)throw Error('WebGL 2 is unavailable. Open in a hardware-accelerated browser.');
  const {axis,unit,cross,conj,add,mul}=Live;
  const vertex=`#version 300 es
  precision highp float;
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
  out float key;
  vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
  vec3 sunlight(vec3 p){return vec3((p.x-1.52*p.y-1.)/20.,(p.z+.67*p.y-10.)/20.,.88-p.y*.155);}
  void main(){
    vec4 q=Q*vec4(-1,-1,-1,1);
    world=C.xyz+rot(q,P*H.xyz);
    normal=normalize(rot(q,N/H.xyz));
    surface=paint;local=P*H.xyz;halfDim=H.xyz;
    key=fract(H.w*.618033);
    if(mode==1){gl_Position=vec4(sunlight(world),1.);return;}
    vec3 v=camera*(world-eye);
    gl_Position=vec4(v.xy*lens,1.0004*v.z-.060012,v.z);
  }`;
  const fragment=`#version 300 es
  precision highp float;
  precision highp sampler2DShadow;
  precision highp int;
  in vec3 world,normal,local,halfDim;
  flat in vec4 surface;
  in float key;
  uniform vec3 eye;
  uniform sampler2D wood, soil;
  uniform sampler2DShadow shades;
  uniform vec4 lamps[6];
  uniform float flash;
  uniform int mode;
  out vec4 result;
  float sunlit(vec3 p,vec3 n) {
    vec3 s=vec3((p.x-1.52*p.y-1.)/20.,(p.z+.67*p.y-10.)/20.,.88-p.y*.155)*.5+.5;
    if(any(greaterThan(abs(s.xy-.5),vec2(.499))))return 1.;
    s.z-=.0011+.0022*(1.-abs(n.y));
    return texture(shades,s);
  }
  vec3 film(vec3 c){
    c=max(c,vec3(0.));
    return pow(clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.),vec3(.4545));
  }
  void main(){
    float m=surface.a;
    vec3 p=world;
    bool leaf=m==20.||m==18.;
    if(leaf){
      vec2 g=p.xz+p.y*vec2(.77,-.63);
      if(texture(soil,g*1.34).r*.64+texture(wood,g*.73).r*.36<.456)discard;
    }
    if(mode==1){result=vec4(1.);return;}
    vec3 n=normalize(normal), v=normalize(eye-p);
    vec3 sun=normalize(vec3(1.52,1.,-.67));
    bool indoor=(p.x>-.04&&p.x<12.84&&p.z>-.05&&p.z<22.&&p.y<8.3);
    vec3 c=surface.rgb;
    float spec=.04,shine=25.;
    bool metal=m==2.||m==15.;
    if(m==1.||m==7.||m==9.||m==10.||m==23.||m==24.){
      if(m==23.){
        bool inner=p.x>.01&&p.x<12.79&&p.z>.01&&p.z<21.94;
        if(inner){
          c=mod(p.y-.95,3.96)<1.05?vec3(.147,.057,.024):vec3(.53,.32,.162);
        }
      }
      vec3 h=halfDim;
      vec2 st=h.y>=max(h.x,h.z)?vec2(local.x+local.z,local.y):
       (h.x>h.z?vec2(local.z+local.y,local.x):vec2(local.x+local.y,local.z));
      if(m==23.||m==24.)st=vec2(h.x<h.z?local.z:local.x,local.y);
      vec3 w=texture(wood,st*vec2(.67,.48)+key).rgb;
      float grain=clamp(w.r*3.3,.28,1.91);
      float dirt=texture(soil,st*vec2(.65,.39)+key).r;
      c*=mix(.55,1.37,key*.42+grain*.47)*(.7+.48*dirt);
      if(m==23.||m==24.||m==10.){
        float width=m==10.?min(h.x,h.z):min(max(h.x,h.z),.086);
        float edge=width-abs(st.x);
        c*=.49+.51*smoothstep(0.,.0055,edge);
        if(m==23.||m==24.){
          float band=mod(p.y-.95,3.96);
          float nail=length(vec2(st.x,mod(band+.61,1.34)-.67));
          c*=.21+.79*smoothstep(.003,.007,nail);
          if(band<.12||abs(band-1.05)<.036)c*=.56;
        }
      }
      if(m==7.){spec=.44;shine=78.;}
      if(m==10.){spec=.094;shine=35.;}
    }else if(m==6.){
      vec2 uv=p.xz;
      vec3 earth=texture(soil,uv*.235).rgb;
      float lane=uv.y+6.8+sin(uv.x*.27)*.28-sin(uv.x*.93)*.064;
      float rut=min(abs(abs(lane)-.76),abs(abs(lane-.48)-.76));
      c=earth*earth*vec3(.72,.62,.55)*(.58+.42*smoothstep(.04,.16,rut));
      spec=.013;
    }else if(metal){spec=1.8;shine=72.;c*=.64;}
    else if(m==16.||m==17.||m==5.){spec=.9;shine=100.;}
    else if(m==14.){c*=.69+.25*cos(local.y*186.);}
    else if(m==12.){c*=.62+.68*texture(soil,p.xz).r;}
    else if(leaf){c*=.7+.54*texture(wood,p.xy).r;}
    if(m==3.){result=vec4(1.,.88,.49,1.);return;}
    float ndl=max(dot(n,sun),0.);
    float sunvis=mode==2?.26:sunlit(p+n*.012,n);
    float direct=leaf?.36+.72*ndl:ndl;
    float windowlight=exp(-max(0.,min(p.z,12.8-p.x))*.52);
    vec3 ambient=indoor?vec3(.22,.164,.135)+vec3(.19,.225,.29)*windowlight:
       vec3(.42,.48,.58)*(.76+.23*n.y);
    if(mode==2)ambient=vec3(.54,.46,.39);
    vec3 col=c*(ambient+vec3(3.22,2.36,1.52)*direct*sunvis);
    float sparkle=pow(max(dot(n,normalize(v+sun)),0.),shine);
    col+=vec3(1.,.8,.5)*sunvis*spec*sparkle;
    if(indoor&&mode!=2){
      for(int i=0;i<6;i++){
        vec3 l=lamps[i].xyz-p;
        float d=dot(l,l);
        if(d<18.){
          l=normalize(l);
          float k=lamps[i].w*.55/(.24+d+d*d*.069);
          col+=vec3(1.,.49,.159)*k*(c*max(0.,dot(n,l))+spec*pow(max(dot(n,normalize(v+l)),0.),shine));
        }
      }
    }
    col+=vec3(1.,.48,.14)*flash*(c+.2)*2.7/(1.+dot(eye-p,eye-p));
    if(metal)col+=spec*vec3(.088,.097,.101)*pow(1.-max(0.,dot(n,v)),3.);
    float haze=mode==2?0.:smoothstep(13.,61.,length(p-eye));
    result=vec4(film(mix(col,vec3(.77,.72,.65),haze)),1.);
  }`;
  const skyVS=`#version 300 es
  out vec2 uv;
  void main(){uv=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(uv,1.,1.);}`;
  const skyFS=`#version 300 es
  precision highp float;
  in vec2 uv;
  uniform mat3 camera;
  uniform vec2 lens;
  uniform sampler2D pano;
  out vec4 result;
  void main(){
    vec3 d=normalize(transpose(camera)*vec3(uv/lens,1.));
    vec2 st=vec2(atan(d.x,d.z)*.159155+.4,.5-asin(d.y)*.31831);
    vec3 c=texture(pano,st).rgb;
    result=vec4(mix(c,vec3(.32,.55,.82),smoothstep(.03,.47,d.y)*.63),1.);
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
  const main=program(vertex,fragment),sky=program(skyVS,skyFS);
  const loc=(p,k)=>gl.getUniformLocation(p,k);
  const U=Object.fromEntries(['eye','camera','lens','mode','lamps[0]','flash'].map(k=>[k,loc(main,k)]));
  textures.forEach((im,i)=>{
    gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);
    gl.generateMipmap(gl.TEXTURE_2D);
    const prog=i===2?sky:main;
    gl.useProgram(prog);gl.uniform1i(loc(prog,['wood','soil','pano'][i]),i);
  });
  const shadowSize=matchMedia('(pointer:coarse)').matches?1024:2048;
  const fb=gl.createFramebuffer(),depth=gl.createTexture();
  gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,depth);
  gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,shadowSize,shadowSize);
  for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],
    [gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow target unavailable');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.useProgram(main);gl.uniform1i(loc(main,'shades'),3);

  const shadow=program(vertex,`#version 300 es
  precision highp float;
  in vec3 world;
  flat in vec4 surface;
  uniform sampler2D soil;
  void main(){
    if(surface.w==20.||surface.w==18.){
      vec2 g=world.xz+world.y*vec2(.77,-.63);
      if(texture(soil,g*1.34).r<.60)discard;
    }
  }`);
  gl.useProgram(shadow);gl.uniform1i(loc(shadow,'mode'),1);gl.uniform1i(loc(shadow,'soil'),1);
  const cube=[],cylinder=[],oval=[];
  for(const j of [0,1,2])for(const s of [-1,1]){
    const n=[0,0,0];n[j]=s;
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]){
      let p=n.slice();p[(j+1)%3]=u;p[(j+2)%3]=v;cube.push(...p,...n);
    }
  }
  const circle=a=>[Math.cos(a),0,Math.sin(a)];
  for(let i=0;i<12;i++){
    const a=circle(i*Math.PI/6),b=circle((i+1)*Math.PI/6);
    for(const y of [-1,1]){
      const n=[0,y,0],p=add(a,n),q=add(b,n);
      cylinder.push(...p,...a,...q,...b,...(y>0?subY(a):add(b,[0,1,0])),...(y>0?a:b));
      cylinder.push(...p,...n,...q,...n,...n,...n);
    }
  }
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
    buffer(new Float32Array(verts));attr(0,3,24,0);attr(1,3,24,12);
    const data=new Float32Array(limit*16),instances=buffer(data.byteLength);
    for(let i=0;i<4;i++)attr(i+2,4,64,i*16,1);
    let count=0;
    return {put(record){data.set(record,16*count++);},draw(){
      if(!count)return;
      gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,instances);
      gl.bufferSubData(gl.ARRAY_BUFFER,0,data,0,count*16);
      gl.drawArraysInstanced(gl.TRIANGLES,0,verts.length/6,count);count=0;
    }};
  }
  const {objects,mesh}=scene;
  const groups=[cube,cylinder,oval].map((shape,i)=>batch(shape,objects.filter(o=>o.type===i).length+1024));
  const tris=[], solids=[];
  const packed=new Int16Array(mesh.buffer,mesh.byteOffset,mesh.length*2);
  for(const o of objects){
    if(o.mat===4||o.mat===8)continue; // clear glazing, opaque mullions
    if(o.type!==3){o.rad=Math.hypot(...o.h);solids.push(o);continue;}
    for(let k=0;k<3;k++){
      const i=o.record[7]*12+k*4;
      let x=packed[i*2+6]/32767,y=packed[i*2+7]/32767,z=1-Math.abs(x)-Math.abs(y);
      if(z<0)[x,y]=[(1-Math.abs(y))*Math.sign(x),(1-Math.abs(x))*Math.sign(y)];
      tris.push(mesh[i],mesh[i+1],mesh[i+2],x,y,z,...o.record.subarray(12));
    }
  }
  const meshVA=gl.createVertexArray();gl.bindVertexArray(meshVA);
  buffer(new Float32Array(tris));attr(0,3,40,0);attr(1,3,40,12);attr(5,4,40,24);
  gl.vertexAttrib4f(2,0,0,0,0);gl.vertexAttrib4f(3,1,1,1,0);gl.vertexAttrib4f(4,0,0,0,1);
  const lamps=Array.from({length:scene.lamps.length/4},(_,i)=>scene.lamps.subarray(i*4,i*4+4));
  const dist=l=>(l[0]-eye[0])**2+(l[1]-eye[1])**2+(l[2]-eye[2])**2;
  let eye,dir,aspect,scale,rev=-1;
  const model=(type,c,h,q,paint)=>groups[type].put([...c,type,...h,0,...conj(q),...paint]);
  function drawWorld(game,depthOnly){
    const tan=Math.sqrt(aspect*aspect+1)/scale;
    for(const o of solids){
      if(o.removed)continue;
      if(!depthOnly){
        const x=o.c[0]-eye[0],y=o.c[1]-eye[1],z=o.c[2]-eye[2];
        const t=x*dir[0]+y*dir[1]+z*dir[2],r=o.rad;
        if(t< -r)continue;
        const sq=x*x+y*y+z*z;
        if(sq>t*t+(Math.max(0,t)*tan+r*(tan+1))**2||sq>r*r*90000)continue;
        if(sq>780&&r<.15)continue;
      }
      groups[o.type].put(o.record);
    }
    if(!depthOnly)for(const f of game.effects)model(0,f.at,f.h,axis(f.axis,f.angle),f.paint);
    groups.forEach(g=>g.draw());
    gl.bindVertexArray(meshVA);gl.drawArrays(gl.TRIANGLES,0,tris.length/10);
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
    piece(0,[0,.033,.245],[.002,.005,.008],gold);
    piece(0,[0,-.002,.035],[.023,.031,.048],gold);
    tube(0,0,.041,.034,.039,blued);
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
  return game=>{
    eye=game.eye;dir=game.direction;
    aspect=canvas.width/canvas.height;scale=1.43*Math.min(1,aspect/1.16);
    const right=unit(cross(dir,[0,1,0])),up=cross(right,dir);
    const camera=[right[0],up[0],dir[0],right[1],up[1],dir[1],right[2],up[2],dir[2]];
    gl.enable(gl.DEPTH_TEST);
    if(game.revision!==rev){
      gl.useProgram(shadow);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      gl.viewport(0,0,shadowSize,shadowSize);gl.clear(gl.DEPTH_BUFFER_BIT);
      drawWorld(game,true);gl.bindFramebuffer(gl.FRAMEBUFFER,null);rev=game.revision;
    }
    gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.depthFunc(gl.LEQUAL);gl.useProgram(sky);gl.bindVertexArray(null);
    gl.uniformMatrix3fv(loc(sky,'camera'),false,camera);gl.uniform2f(loc(sky,'lens'),scale/aspect,scale);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.depthFunc(gl.LESS);
    gl.useProgram(main);gl.uniform3fv(U.eye,eye);gl.uniform1i(U.mode,0);
    gl.uniform1f(U.flash,Math.max(0,game.kick*2-1));
    gl.uniformMatrix3fv(U.camera,false,camera);gl.uniform2f(U.lens,scale/aspect,scale);
    lamps.sort((a,b)=>dist(a)-dist(b));
    const near=new Float32Array(24);
    for(let i=0;i<6;i++)near.set(lamps[i],i*4);
    gl.uniform4fv(U['lamps[0]'],near);
    drawWorld(game,false);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(U.eye,0,0,0);gl.uniform1i(U.mode,2);
    gl.uniformMatrix3fv(U.camera,false,[-1,0,0,0,1,0,0,0,1]);
    const zoom=Math.min(1.47,aspect*1.28);
    gl.uniform2f(U.lens,zoom/aspect,zoom);
    gun(game);
  };
}
