// Occupancy is finer than the probes so a single missing board can admit light.
// World coordinates are metres. Reserve a cell outside both front walls.
function voxelRoom(scene){
  const w=112,h=64,d=160,step=.15;
  const voxels=new Uint8Array(w*h*d*4);
  const clamp=(x,n)=>Math.max(0,Math.min(x,n-1));
  // One simplified, opaque diffuse colour per occupied cell.
  function stamp(o,clip){
    const {c,size,h:half,mat,q}=o;
    if(o.removed||o.type===3||[3,4,6,8,18,20,21,22].includes(mat))return;
    const [u,v,t]=size;
    if(c[0]+u< -1.5||c[0]-u>15.3||c[1]-v>9.6||c[1]+v<.3||c[2]-t>22.8||c[2]+t< -1.2)return;
    if(!o.board&&u*v+u*t+v*t<.015)return;
    const lx=Math.max(clip?.x??0,clamp(Math.floor((c[0]-u)/step+10),w));
    const hx=Math.min(clip?.right??w-1,clamp(Math.floor((c[0]+u)/step+10),w));
    const ly=Math.max(clip?.y??0,clamp(Math.floor((c[1]-v)/step),h));
    const hy=Math.min(clip?.top??h-1,clamp(Math.floor((c[1]+v)/step),h));
    const lz=Math.max(clip?.z??0,clamp(Math.floor((c[2]-t)/step+8),d));
    const hz=Math.min(clip?.back??d-1,clamp(Math.floor((c[2]+t)/step+8),d));
    if(lx>hx||ly>hy||lz>hz)return;
    const [r,g,b]=mat===23?[.43,.25,.14]:o.record.subarray(12,15);
    const rotated=Math.abs(q[0])+Math.abs(q[1])+Math.abs(q[2])>.001;
    const [a,e,f,s]=q;
    for(let z=lz;z<=hz;z++)for(let y=ly;y<=hy;y++)for(let x=lx;x<=hx;x++){
      const dx=(x-9.5)*step-c[0],dy=(y+.5)*step-c[1],dz=(z-7.5)*step-c[2];
      const i=4*(x+w*(y+h*z));
      if(rotated){
        const j=2*(e*dz-f*dy),k=2*(f*dx-a*dz),l=2*(a*dy-e*dx);
        if(Math.abs(dx+s*j+e*l-f*k)>half[0]+.05||
           Math.abs(dy+s*k+f*j-a*l)>half[1]+.05||
           Math.abs(dz+s*l+a*k-e*j)>half[2]+.05)continue;
      }else if(o.board){
        // Don't round board widths outwards. Adjacent boards must not fill a breach.
        if(Math.abs(dx)>Math.max(u,.076)||Math.abs(dz)>Math.max(t,.076))continue;
      }
      voxels[i]=r*255;voxels[i+1]=g*255;voxels[i+2]=b*255;voxels[i+3]=255;
    }
  }
  const boards=[];
  for(const o of scene.objects){
    if(o.board||o.structural)boards.push(o);else if(!o.replaced)stamp(o);
  }
  const fixed=voxels.slice();
  function rebuild(){
    voxels.set(fixed);
    for(const o of boards)stamp(o);
    return voxels;
  }
  // Restore the static layer, then replay all overlapping members in
  // authored order. Adjacent planks can occupy the same 15 cm cell.
  function removeBoard({c,size}){
    const cell=(i,sign,offset,n)=>clamp(Math.floor((c[i]+sign*size[i])/step+offset),n);
    const box={x:cell(0,-1,10,w),right:cell(0,1,10,w),
      y:cell(1,-1,0,h),top:cell(1,1,0,h),z:cell(2,-1,8,d),back:cell(2,1,8,d)};
    const width=box.right-box.x+1,height=box.top-box.y+1,depth=box.back-box.z+1;
    for(let z=box.z;z<=box.back;z++)for(let y=box.y;y<=box.top;y++){
      const i=4*(box.x+w*(y+h*z));
      voxels.set(fixed.subarray(i,i+4*width),i);
    }
    for(const o of boards)stamp(o,box);
    return {x:box.x,y:box.y,z:box.z,width,height,depth,voxels};
  }
  return {w,h,d,step,rebuild,removeBoard};
}
if(typeof module!=='undefined')module.exports={voxelRoom};

function bounceVolume(gl,scene,program,quad,loc,main){
  const grid=voxelRoom(scene);
  const gather=program(quad,`#version 300 es
    precision highp float;
    precision highp int;
    uniform highp sampler3D voxels,field;
    ${probeLookup}
    uniform highp sampler2DShadow shades,lanterns;
    uniform vec4 lamps[2];
    uniform float night,phase;
    layout(location=0) out vec4 result;
    layout(location=1) out vec4 openings;
    uniform highp sampler2D previousSky;
    ${sunProjection}
    ${lampVisibility}
    vec4 at(vec3 p){
      return textureLod(voxels,(p+vec3(1.5,0.,1.2))/(vec3(textureSize(voxels,0))*.15),0.);
    }
    vec3 traceProbe(vec3 origin,vec3 ray,inout float skyFraction){
      vec3 p=origin;
      int steps=night<.5?96:54;
      for(int j=0;j<steps;j++){
        p+=ray*.137;
        if(p.x<-.18||p.z<-.18||p.x>13.02||p.y>8.45||p.z>20.98||p.y<.3){
          vec3 sky=mix(vec3(.21,.173,.118),vec3(.39,.56,.88),smoothstep(-.3,.45,ray.y));
          // Save the direction and solid angle of actual openings. The
          // ground outside contributes reflected light but sees no sky.
          float open=smoothstep(-.32,.12,ray.y)*step(.3,p.y);
          skyFraction+=open;
          // An open ray sees a daylight hemisphere rather than the
          // low energy of the old short-range miss approximation.
          return mix(sky*vec3(1.58,1.38,1.15),sky*.041,night);
        }
        vec4 surface=at(p);
        if(surface.a<.5)continue;
        // Sample incident flux just outside the occupied voxel. The dominant
        // occupancy gradient estimates the normal for Lambertian reflection.
        vec3 ex=vec3(.15,0.,0.);
        vec3 normal=vec3(at(p-ex).a-at(p+ex).a,at(p-ex.yxz).a-at(p+ex.yxz).a,
                         at(p-ex.yzx).a-at(p+ex.yzx).a);
        vec3 n=normalize(normal-ray*.24);
        p+=n*.094-ray*.091;
        vec3 flux=mix(vec3(.082,.083,.096),vec3(.012,.015,.024),night);
        float nl=max(0.,dot(n,normalize(solar)));
        if(night<.5&&nl>0.){
          vec3 s=sunlight(p)*.5+.5;
          flux+=sunEnergy*nl*texture(shades,s);
        }
        vec4 f=textureLod(field,p/(vec3(textureSize(field,0))*.16),0.);
        float light=f.a*f.a*4.*(.17+max(0.,dot(n,f.rgb*2.-1.)));
        for(int i=0;i<2;i++){
          vec3 delta=lamps[i].xyz-p;
          float d=dot(delta,delta);
          if(d<20.)light+=max(0.,dot(n,normalize(delta)))*lampShadow(-delta,i)*
            lamps[i].w/(.145+1.1*d+.109*d*d);
        }
        flux+=vec3(1.,.515,.209)*mix(.18,.73,night)*light;
        // Feed the previous phase's diffuse field back through the
        // reflecting surface. Skip the old atlas on every reset. Limit
        // the return to avoid runaway gain at bright, thin partitions.
        if(phase>.5){
          vec3 returned=bounceAt(p+n*.19);
          // Compress bright returns by a common factor to preserve hue.
          flux+=.79*returned/(1.+.72*max(returned.r,max(returned.g,returned.b)));
        }
        return min(surface.rgb*flux,vec3(2.4));
      }
      return mix(vec3(.112,.101,.091),vec3(.027,.016,.009),night);
    }
    void main(){
      vec2 pix=floor(gl_FragCoord.xy);
      float layer=floor(pix.x/30.)+floor(pix.y/18.)*8.;
      vec3 origin=(vec3(mod(pix,vec2(30.,18.)),layer)+.5)*.45-vec3(.9,0.,.45);
      if(at(origin).a>.5){result=vec4(0.);openings=vec4(.5,.5,.5,0.);return;}
      float skyFraction=0.;
      vec3 first=vec3(0.);
      const vec3 Y=vec3(.2126,.7152,.0722);
      // Eight interleaved sets of eight equal-area directions. Deterministic
      // across camera changes. Only damage or a light change restarts gathering.
      vec3 rgb=vec3(0.);
      for(int k=0;k<8;k++){
        float i=float(k)*8.+phase;
        float y=(i+.5)/32.-1.,a=i*2.39996323;
        vec3 ray=vec3(vec2(cos(a),sin(a))*sqrt(1.-y*y),y).xzy;
        vec3 incident=traceProbe(origin,ray,skyFraction);
        rgb+=incident;
        first+=ray*dot(incident,Y);
      }
      rgb/=8.;
      first/=8.;
      skyFraction/=8.;
      if(phase>.5){
        vec4 last=texelFetch(previousSky,ivec2(pix),0);
        vec3 prev=texelFetch(indirect,ivec2(pix),0).rgb;
        prev=prev*prev*1.8;
        // Decode before averaging. Equal weights for a dim and a bright
        // direction would let an unlit wall cancel a sunlit floor.
        float w=1./(phase+1.);
        first=mix((last.rgb*255.-128.)/127.*dot(prev,Y),first,w);
        skyFraction=mix(last.a,skyFraction,w);
        rgb=mix(prev,rgb,w);
      }
      vec3 dir=first/max(.0001,dot(rgb,Y));
      openings=vec4((128.+127.*clamp(dir,-1.,1.))/255.,skyFraction);
      result=vec4(sqrt(rgb/1.8),1.);
    }`);
  function texture(unit,target){
    const tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(target,tex);
    const filter=target===gl.TEXTURE_3D?gl.NEAREST:gl.LINEAR;
    gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,filter);
    gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,filter);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])gl.texParameteri(target,k,gl.CLAMP_TO_EDGE);
    return tex;
  }
  texture(0,gl.TEXTURE_3D);
  gl.texStorage3D(gl.TEXTURE_3D,1,gl.RGBA8,grid.w,grid.h,grid.d);
  // Keep the displayed field separate from the two accumulation buffers.
  // Shooting changes visibility immediately. Fade in the new indirect light
  // without showing a noisy eight-ray estimate over the entire saloon.
  const resolve=program(quad,`#version 300 es
    precision highp float;
    uniform highp sampler2D currentLight,currentSky;
    out vec4 result;
    void main(){
      ivec2 p=ivec2(gl_FragCoord.xy);
      result=p.y<108?texelFetch(currentLight,p,0):texelFetch(currentSky,p-ivec2(0,108),0);
    }
  `);
  gl.useProgram(resolve);gl.uniform1i(loc(resolve,'currentLight'),15);
  gl.uniform1i(loc(resolve,'currentSky'),14);
  // Pack both fields into the displayed atlas so the material pass
  // still fits WebGL 2's sixteen fragment texture units.
  const targets=[0,1,2].map(i=>{
    const tex=texture(15,gl.TEXTURE_2D),fb=gl.createFramebuffer();
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,240,i===2?216:108);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
    let sky;
    if(i!==2){
      sky=texture(14,gl.TEXTURE_2D);
      gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,240,108);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT1,gl.TEXTURE_2D,sky,0);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
    }
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Probe atlas unavailable');
    return {tex,fb,sky};
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.useProgram(main);gl.uniform1i(loc(main,'indirect'),15);
  gl.useProgram(gather);
  for(const [name,unit] of Object.entries({voxels:0,previousSky:13,field:14,shades:10,lanterns:11,indirect:15})){
    gl.uniform1i(loc(gather,name),unit);
  }
  gl.uniform4fv(loc(gather,'lamps[0]'),scene.lamps.subarray(0,8));
  let revision=-1,lastSun=-1,lastNight=-1,phase=0,transition=false;
  return (game,sun,setup,night,settled,energy)=>{
    if(revision!==game.revision||settled){
      gl.activeTexture(gl.TEXTURE0);
      const edit=!settled&&Live.isolatedBoard(game,revision);
      if(edit?.board){
        const {x,y,z,width,height,depth,voxels}=grid.removeBoard(edit.hit.obj);
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH,grid.w);
        gl.pixelStorei(gl.UNPACK_IMAGE_HEIGHT,grid.h);
        gl.texSubImage3D(gl.TEXTURE_3D,0,x,y,z,width,height,depth,gl.RGBA,gl.UNSIGNED_BYTE,
          voxels,4*(x+grid.w*(y+grid.h*z)));
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH,0);
        gl.pixelStorei(gl.UNPACK_IMAGE_HEIGHT,0);
      }else if(!edit){
        gl.texSubImage3D(gl.TEXTURE_3D,0,0,0,0,grid.w,grid.h,grid.d,gl.RGBA,gl.UNSIGNED_BYTE,grid.rebuild());
      }
      // A through-hole is finer than the occupancy grid. Its shadow map
      // still changes, so run the same lighting passes for both hit types.
      transition=revision!==-1;
      revision=game.revision;phase=0;
    }
    // The first samples can see timber still covering the opening. Take
    // one more set with the final position of the balcony and its shadows.
    if(settled){phase=0;transition=true;}
    if(setup!==lastSun||night!==lastNight){phase=0;transition=false;lastSun=setup;lastNight=night;}
    gl.activeTexture(gl.TEXTURE15);
    if(phase>=8){gl.bindTexture(gl.TEXTURE_2D,targets[2].tex);return;}
    gl.bindTexture(gl.TEXTURE_2D,targets[phase%2].tex);
    gl.activeTexture(gl.TEXTURE13);
    gl.bindTexture(gl.TEXTURE_2D,targets[phase%2].sky);
    gl.disable(gl.DEPTH_TEST);gl.useProgram(gather);
    gl.uniform3fv(loc(gather,'sunEnergy'),energy);
    gl.uniform3fv(loc(gather,'solar'),sun);gl.uniform1f(loc(gather,'night'),night);
    gl.uniform1f(loc(gather,'phase'),phase);
    const dst=targets[(++phase)%2];
    gl.bindFramebuffer(gl.FRAMEBUFFER,dst.fb);
    gl.viewport(0,0,240,108);gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.bindFramebuffer(gl.FRAMEBUFFER,targets[2].fb);
    gl.viewport(0,0,240,216);
    gl.activeTexture(gl.TEXTURE14);gl.bindTexture(gl.TEXTURE_2D,dst.sky);
    gl.activeTexture(gl.TEXTURE15);gl.bindTexture(gl.TEXTURE_2D,dst.tex);
    gl.useProgram(resolve);
    if(transition&&phase<8){
      gl.enable(gl.BLEND);
      gl.blendColor(0,0,0,1/(9-phase));
      gl.blendFunc(gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA);
    }
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindTexture(gl.TEXTURE_2D,targets[2].tex);
    gl.enable(gl.DEPTH_TEST);
  };
}
