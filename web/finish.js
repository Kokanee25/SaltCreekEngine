// Linear scene colour until the final composite. Use a single shared depth
// texture for contact shading. Reflections have their own small depth buffers.
function filmPipeline(gl,program,quad,loc,lamps){
  const hdr=gl.getExtension('EXT_color_buffer_float');
  const target=(depth=false,mip=false,byte=false)=>{
    const f=gl.createFramebuffer(),color=gl.createTexture();
    const z=depth?gl.createTexture():gl.createRenderbuffer();
    let w=0,h=0;
    function bind(unit,tex){
      gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex);
    }
    function resize(x,y){
      if(x===w&&h===y)return;
      w=x;h=y;
      gl.bindFramebuffer(gl.FRAMEBUFFER,f);
      function init(tex,format,base,type,filter){
        bind(14,tex);
        gl.texImage2D(gl.TEXTURE_2D,0,format,w,h,0,base,type,null);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
        for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
      }
      init(color,hdr&&!byte?gl.RGBA16F:gl.RGBA8,gl.RGBA,hdr&&!byte?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,gl.LINEAR);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
      if(depth){
        init(z,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,gl.NEAREST);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,z,0);
      }else if(!mip){
        gl.bindRenderbuffer(gl.RENDERBUFFER,z);
        gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,z);
      }
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Colour buffer unavailable');
    }
    return {begin(x,y){resize(Math.max(1,x|0),Math.max(1,y|0));gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.viewport(0,0,w,h);},
      depth(unit){bind(unit,z);},
      bind(unit){bind(unit,color);if(depth)bind(15,z);},
      pyramid(){bind(15,color);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.generateMipmap(gl.TEXTURE_2D);}};
  };
  const source=target(true),light=target(false,true);
  const far=target(false,true),bokeh=target(false,true);
  const common=`#version 300 es
    precision highp float;
    in vec2 uv;
    uniform sampler2D frame;
    out vec4 outColor;
    float luma(vec3 c){return dot(c,vec3(.27,.62,.11));}
    vec3 readAt(vec2 p){return texture(frame,p).rgb;}
  `;
  const reduce=program(quad,common+`
    uniform highp sampler2D depth;
    uniform float focal;
    float z(vec2 p){return .030006/(1.0002-texture(depth,p).r);}
    // Opposing depth samples cancel first-order slope on an unbroken plane.
    float contact(vec2 p,vec2 d,float here,float radius){
      vec2 dz=vec2(here-z(p+d),here-z(p-d))/radius;
      dz*=1.-smoothstep(vec2(1.25),vec2(3.5),abs(dz));
      return clamp((dz.x+dz.y-.08)*.83,0.,1.);
    }
    void main(){
      vec2 p=uv*.5+.5,texel=1./vec2(textureSize(frame,0));
      vec3 c=readAt(p);
      float here=z(p),occ=0.;
      if(here>.04&&here<20.){
        float r=min(36.,.24*focal/here);
        vec2 a=texel*r;
        float span=r*here/focal;
        // Preserve the shortest contact under a glass or a narrow brass foot.
        // A separate two-pixel pair catches edges below the world-space radius.
        float tiny=2.*here/focal;
        occ=.54*(contact(p,texel*vec2(2.,0.),here,tiny)+contact(p,texel*vec2(0.,2.),here,tiny))
           +contact(p,vec2(a.x,0),here,span)+contact(p,vec2(0,a.y),here,span)
           +contact(p,a*.29,here,span*.41)+contact(p,vec2(a.x,-a.y)*.29,here,span*.41)
           +contact(p,a*vec2(.11,.038),here,span*.116)+contact(p,a*vec2(.038,-.11),here,span*.116);
      }
      outColor=vec4(min(vec3(8.),c)*smoothstep(.52,1.55,luma(c)),exp(-.218*occ));
    }`);
  // Premultiply by defocus before filtering. The flame and the glass rim
  // should never be copied into the shelf behind them.
  const lens=`
    uniform highp sampler2D focusDepth;
    uniform float focus;
    float defocus(vec2 p){
      float inverseZ=(1.0002-texture(focusDepth,p).r)/.030006;
      return smoothstep(.17,.68,1.-focus*inverseZ);
    }
  `;
  const isolate=program(quad,common+lens+`
    void main(){
      vec2 p=uv*.5+.5;
      vec2 d=.75/vec2(textureSize(frame,0));
      vec4 sum=vec4(0.);
      for(int i=0;i<4;++i){
        vec2 q=p+d*vec2(i<2?-1.:1.,(i%2)==0?-1.:1.);
        sum+=vec4(readAt(q),1.)*defocus(q);
      }
      outColor=.25*sum;
    }`);
  const aperture=program(quad,common+`
    void main(){
      vec2 p=uv*.5+.5;
      vec4 center=texture(frame,p);
      if(center.a<.008){outColor=vec4(0.);return;}
      vec2 pixels=vec2(textureSize(frame,0));
      vec2 offset=vec2(0.,min(5.,pixels.y*.015)*sqrt(center.a));
      vec4 sum=center;
      for(int i=1;i<=22;i++){
        offset=mat2(-.737369,.675490,-.675490,-.737369)*offset;
        vec4 sampleColor=texture(frame,p+offset*sqrt(float(i)/22.)/pixels);
        sum+=sampleColor*(1.+.14*min(4.,luma(sampleColor.rgb)));
      }
      outColor=vec4(sum.rgb/max(.001,sum.a),1.);
    }`);
  // Meter linear light before glare and tone mapping. Store one value in
  // stops on the GPU. Split it across RG so small time steps survive RGBA8.
  const exposure=`
    uniform highp sampler2D adaptation;
    float stops(){
      return 2.*dot(texelFetch(adaptation,ivec2(0),0).rg,vec2(1.,1./255.))-1.;
    }
  `;
  const meter=program(quad,common+exposure+`
    uniform float night,elapsed;
    uniform highp sampler2D meterDepth;
    void main(){
      float sum=0.,weight=0.;
      for(int y=0;y<9;y++)for(int x=0;x<16;x++){
        vec2 p=(vec2(x,y)+.5)/vec2(16.,9.);
        // Limit the influence of a passing post, a bare wick or a window.
        vec2 d=p-.5;
        float w=1./(1.+8.*dot(d,d));
        float depth=textureLod(meterDepth,p,0.).r;
        // Exclude the first-person overlay and reduce the weight of open sky.
        w*=depth<.011?.015:(depth>.99996?.16:1.);
        float lum=luma(textureLod(frame,p,0.).rgb);
        sum+=w*log2(clamp(lum,.005,1.25));
        weight+=w;
      }
      float key=mix(.105,.042,night);
      float goal=clamp(.36*(log2(key)-sum/weight),-.42,.82);
      float ev=goal;
      if(elapsed>=0.){
        float old=stops();
        float speed=goal<old?4.2:1.55;
        ev=mix(old,goal,1.-exp(-speed*elapsed));
      }
      float v=(ev+1.)*127.5;
      outColor=vec4(floor(v)/255.,fract(v),0.,1.);
    }`);
  const eyes=[target(false,true),target(false,true)];
  let front=0,previousTime=null,allocated=false;
  const finish=program(quad,common+lens+exposure+`
    uniform bool adapt,temporal,reuse;
    uniform highp sampler2D lastFrame;
    uniform mat3 rays,oldView;
    uniform vec3 eyeDelta;
    uniform vec4 offsets;
    uniform vec2 projection;
    // Log view depth shares the alpha byte of each previous colour.
    float encodeDepth(float z){return clamp((log2(max(.03,z))+5.)/13.,0.,1.);}
    vec4 accumulate(vec2 screen,vec3 current){
      float depth=textureLod(focusDepth,screen,0.).r;
      float z=.030006/(1.0002-depth);
      vec4 fresh=vec4(current,encodeDepth(z));
      if(!reuse||depth<.011||depth>.99997)return fresh;
      vec3 point=rays*vec3((screen-.5-offsets.xy)/projection,1.)*z+eyeDelta;
      vec3 old=oldView*point;
      if(old.z<.03)return fresh;
      vec2 q=.5+offsets.zw+projection*old.xy/old.z;
      if(any(greaterThan(abs(q-.5),vec2(.499))))return fresh;
      vec4 past=textureLod(lastFrame,q,0.);
      float reject=smoothstep(.003,.009,abs(past.a-encodeDepth(old.z)));
      vec3 delta=clamp(past.rgb-current,vec3(-.18),vec3(.18));
      float trust=1.-smoothstep(.13,.34,abs(luma(past.rgb-current)));
      fresh.rgb+=delta*(.61*trust*(1.-reject));
      return fresh;
    }
    uniform sampler2D glow;
    uniform sampler2D blurred;
    uniform float night;
    uniform vec4 wicks[2];
    // Project the same two metre-scale scattering lobes as the offline
    // reference. Clip the light against the resolved scene including
    // hands and foreground posts. The chimney lies just ahead of the wick.
    vec3 scatter(vec2 p){
      vec3 fog=vec3(0.);
      for(int i=0;i<2;i++){
        vec4 wick=wicks[i];
        if(wick.z<=0.)continue;
        vec2 offset=(p-wick.xy)*wick.z*vec2(textureSize(frame,0));
        float r2=dot(offset,offset);
        if(r2>.32)continue;
        float depth=.030006/(1.0002-texture(focusDepth,p).r);
        float visible=smoothstep(-.135,-.05,depth-wick.w);
        fog+=vec3(1.,.403,.095)*visible*(exp(-r2*19.)+1.62*exp(-r2*285.));
      }
      return fog*mix(.008,.059,night);
    }
    void main(){
      vec2 p=uv*.5+.5,t=1./vec2(textureSize(frame,0));
      vec3 c=readAt(p);
      vec3 a=readAt(p+vec2(t.x,0)),b=readAt(p-vec2(t.x,0));
      vec3 d=readAt(p+vec2(0,t.y)),e=readAt(p-vec2(0,t.y));
      vec2 slope=abs(vec2(luma(a-b),luma(d-e)));
      float change=max(slope.x,slope.y);
      // Filter along a high contrast edge while retaining flat wood detail.
      vec3 along=mix(a+b,d+e,smoothstep(-.04,.04,slope.x-slope.y))*.5;
      c=mix(c,along,.42*smoothstep(.021,.18,change));
      float amount=focus>0.?defocus(p):0.;
      if(amount>0.){
        vec4 soft=texture(blurred,p);
        c=mix(c,soft.rgb/max(soft.a,.001)*(1.-.33*night),amount*step(.01,soft.a));
      }
      vec4 small=textureLod(glow,p,0.);
      vec3 bloom=textureLod(glow,p,1.7).rgb*.23+textureLod(glow,p,3.35).rgb*.27+textureLod(glow,p,5.).rgb*.36;
      c=c*mix(small.a,1.,amount)+bloom*mix(.084,.257,night)+scatter(p);
      c*=mix(.86,1.14,night)*(adapt?exp2(stops()):1.);
      // Gentle lens falloff, cooler shadow response and a soft roll
      // towards neutral at the top of the exposure range.
      vec2 lensPoint=(p-.5)*vec2(1.15,1.);
      c*=1.-.34*dot(lensPoint,lensPoint);
      if(focus==0.){
        c*=mix(vec3(.99,1.,1.05),vec3(.96,1.04,1.17),night);
        c=mix(c,vec3(luma(c)),.085+.13*smoothstep(.58,2.4,luma(c)));
      }
      if(focus>0.){
        // Balance the lens for the flame, retaining cooler shadows.
        c*=mix(vec3(1.),vec3(.94,1.07,1.29),night);
        c=mix(c,vec3(luma(c)),.076*night);
        c+=vec3(.0011,.0014,.0019)*night;
      }
      // Compress high luminance with a common multiplier before rolling
      // toward white. This keeps amber edges around the bright wick.
      c=max(c,vec3(0.));
      float Y=luma(c);
      vec3 curve=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
      float mapped=Y*(2.51*Y+.03)/(Y*(2.43*Y+.59)+.14);
      vec3 hue=c*(mapped/max(Y,.0001));
      vec3 film=mix(curve,hue,.23*smoothstep(.08,.57,Y));
      float peak=max(film.r,max(film.g,film.b));
      float shoulder=max(0.,peak-1.)/max(.0001,peak-min(.998,mapped));
      c=mix(film,vec3(min(1.,mapped)),clamp(shoulder,0.,1.));
      c=clamp(c*(.915+.088*smoothstep(.019,.135,Y)),0.,1.);
      c=pow(c,vec3(.45455));
      outColor=temporal?accumulate(p,c):vec4(c,1.);
    }`);
  for(const p of [reduce,isolate,aperture,meter,finish]){
    gl.useProgram(p);
    gl.uniform1i(loc(p,'frame'),14);
    if(p===reduce||p===finish)gl.uniform1i(loc(p,p===reduce?'depth':'glow'),15);
    if(p===meter||p===finish)gl.uniform1i(loc(p,'adaptation'),5);
    if(p===meter)gl.uniform1i(loc(p,'meterDepth'),15);
    if(p===isolate)gl.uniform1i(loc(p,'focusDepth'),15);
  }
  // History is only allocated for a locked camera. Always overwrite it
  // on the first sample after a camera, lighting or geometry edit.
  let history,storage,oldW,oldH;
  const walk=[target(false,true,true),target(false,true,true)];
  let last=null,index=0;
  const wicks=new Float32Array(8);
  return {target,source,
    finish(w,h,scale,night,focus,sample,eye,right,up,dir,time,locked,adapt,historyKey,shift){
      gl.bindVertexArray(null);gl.disable(gl.DEPTH_TEST);
      // A locked review meters once when the sample sequence begins.
      // Never carry walk history into a photograph or across a camera cut.
      if(!allocated){
        for(const eyeBuffer of eyes)eyeBuffer.begin(1,1);
        allocated=true;
      }
      if(adapt&&sample<=1){
        eyes[1-front].begin(1,1);
        // Unit 5 also holds the room cube on a separate texture target.
        eyes[front].bind(5);source.bind(14);gl.useProgram(meter);
        const dt=locked||previousTime===null?-1:Math.min(.1,time-previousTime);
        gl.uniform1f(loc(meter,'elapsed'),dt);
        gl.uniform1f(loc(meter,'night'),night);
        gl.drawArrays(gl.TRIANGLES,0,3);
        front=1-front;
      }
      eyes[front].bind(5);
      previousTime=locked||!adapt?null:time;
      light.begin(w/2,h/2);source.bind(14);gl.useProgram(reduce);
      gl.uniform1f(loc(reduce,'focal'),h*scale*.5);
      gl.drawArrays(gl.TRIANGLES,0,3);
      if(focus>0){
        far.begin(w/3,h/3);source.bind(14);gl.useProgram(isolate);
        gl.uniform1f(loc(isolate,'focus'),focus);
        gl.drawArrays(gl.TRIANGLES,0,3);
        bokeh.begin(w/3,h/3);far.bind(14);gl.useProgram(aperture);
        gl.drawArrays(gl.TRIANGLES,0,3);
        bokeh.bind(12);source.bind(14);
      }
      if(historyKey){
        // Texture unit 2 carries a 2D array during material shading.
        // Use its independent 2D binding for the reprojection history.
        if(!last||last.key!==historyKey)walk[index].begin(w,h);
        walk[index].bind(2);
        index=1-index;
        walk[index].begin(w,h);
        source.bind(14);
      }else if(sample){
        if(!history){history=gl.createFramebuffer();storage=gl.createRenderbuffer();}
        gl.bindFramebuffer(gl.FRAMEBUFFER,history);
        if(oldW!==w||oldH!==h){
          gl.bindRenderbuffer(gl.RENDERBUFFER,storage);
          gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA8,w,h);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,storage);
          if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Review buffer unavailable');
          oldW=w;oldH=h;
        }
        if(sample>1){
          gl.enable(gl.BLEND);
          gl.blendColor(0,0,0,1/sample);
          gl.blendFunc(gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA);
        }
      }else gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.viewport(0,0,w,h);
      light.pyramid();gl.useProgram(finish);source.depth(13);
      for(let j=0;j<8;j+=4){
        const x=lamps[j]-eye[0],y=lamps[j+1]-eye[1]-(j===0?.03:0),z=lamps[j+2]-eye[2];
        const dot=v=>x*v[0]+y*v[1]+z*v[2];
        const depth=dot(dir),pitch=2*depth/(h*scale);
        wicks[j+2]=depth>.12?pitch:0;
        if(depth<=.12)continue;
        wicks[j]=.5+dot(right)/(w*pitch);
        wicks[j+1]=.5+dot(up)/(h*pitch);
        wicks[j+3]=depth;
      }
      gl.uniform1i(loc(finish,'lastFrame'),historyKey?2:14);
      gl.uniform1i(loc(finish,'temporal'),Number(!!historyKey));
      const use=!!historyKey&&last?.key===historyKey&&time-last.time<.16;
      gl.uniform1i(loc(finish,'reuse'),Number(use));
      if(historyKey){
        const offset=[shift[0]/w,shift[1]/h];
        if(use){
          gl.uniformMatrix3fv(loc(finish,'rays'),false,[...right,...up,...dir]);
          gl.uniformMatrix3fv(loc(finish,'oldView'),false,last.matrix);
          gl.uniform3fv(loc(finish,'eyeDelta'),eye.map((x,i)=>x-last.eye[i]));
          gl.uniform4fv(loc(finish,'offsets'),[...offset,...last.offset]);
          gl.uniform2f(loc(finish,'projection'),.5*scale*h/w,.5*scale);
        }
        last={key:historyKey,time,offset,eye:eye.slice(),matrix:[
          right[0],up[0],dir[0],right[1],up[1],dir[1],right[2],up[2],dir[2]]};
      }else last=null;
      gl.uniform1i(loc(finish,'adapt'),Number(adapt));
      gl.uniform4fv(loc(finish,'wicks[0]'),wicks);
      gl.uniform1i(loc(finish,'blurred'),focus>0?12:14);
      gl.uniform1i(loc(finish,'focusDepth'),13);gl.uniform1f(loc(finish,'focus'),focus);
      gl.uniform1f(loc(finish,'night'),night);gl.drawArrays(gl.TRIANGLES,0,3);
      if(sample||historyKey){
        gl.disable(gl.BLEND);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,null);
        gl.blitFramebuffer(0,0,w,h,0,0,w,h,gl.COLOR_BUFFER_BIT,gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      }
    }};
}
