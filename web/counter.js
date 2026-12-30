// The first setting on the Occidental counter. Metres in world space,
// millimetres in the turning profiles. No external model or label files.
const Counter=(()=>{
  const top=2.045;
  const lamp=[2.50,5.25],bottle=[2.54,5.533],glass=[2.682,5.388];
  const coins=[[2.70,5.308],[2.727,5.267],[2.666,5.278]];
  // Keep Rust's coarse solids for picking and shadow maps. Reposition
  // before the spatial grid is built so the shot and render agree.
  function stage(r){
    const [x,y,z]=r;
    if(y<=top+.0005||y>top+.43||x<2||x>2.9)return false;
    const near=(a,b,d)=>Math.hypot(x-a,z-b)<d;
    const move=(a,b,[u,v])=>{r[0]+=u-a;r[2]+=v-b;};
    if(near(...lamp,.119))return true;
    if(near(2.564,5.641,.049)){move(2.564,5.641,bottle);return true;}
    if(near(2.213,5.053,.05))move(2.213,5.053,[2.213,3.653]);
    if(near(2.7,5.8,.049))move(2.7,5.8,[2.7,6.08]);
    if(near(2.669,5.373,.044)){move(2.669,5.373,glass);return true;}
    const old=[[2.717,5.122],[2.761,5.10],[2.713,5.079]];
    for(let i=0;i<old.length;i++)if(near(...old[i],.009)){
      move(...old[i],coins[i]);return true;
    }
    return false;
  }
  function geometry(coarse=false){
    const verts=[],idx=[];
    // Revolve a connected profile. Use repeated points for sharp seams.
    function turn([x,z],kind,profile,steps=96,horizontal=false){
      if(coarse)steps=Math.max(12,Math.round(steps/4));
      let last=0;
      for(let j=0;j<profile.length;j++){
        const [h,r]=profile[j],a=profile[Math.max(0,j-1)],b=profile[Math.min(j+1,profile.length-1)];
        const dr=b[1]-a[1],dh=b[0]-a[0],s=Math.hypot(dr,dh);
        const first=verts.length/10;
        for(let i=0;i<steps;i++){
          const angle=i*Math.PI*2/steps,u=Math.cos(angle),v=Math.sin(angle);
          const local=horizontal?[u*r,139+v*r,h]:[u*r,h,v*r];
          const normal=horizontal?[dh*u/s,dh*v/s,-dr/s]:[dh*u/s,-dr/s,dh*v/s];
          verts.push(x+.001*local[0],top+.001*local[1],z+.001*local[2],...normal,...local,kind);
          if(j&&(h!==a[0]||r!==a[1])){
            const k=(i+1)%steps;
            if(a[1])idx.push(last+i,first+i,last+k);
            if(r)idx.push(last+k,first+i,first+k);
          }
        }
        last=first;
      }
    }
    turn(bottle,1,[[0,0],[0,39],[1,43],[4,45],[12,46],[15,45],[20,45],[21,46],
      [147,46],[148,45],[150,45],[152,46],[158,46],[167,44],[174,40],[182,33],
      [190,23],[196,19],[201,18],[267,15],[269,16],[271,20],[273,20],[275,19],
      [277,20],[287,20],[290,18],[290,0]]);
    turn(bottle,2,[[289,14],[304,15],[305,14],[305,0]],72);
    // Kerosene reservoir, turned foot, burner gallery, wick and adjuster.
    turn(lamp,3,[[0,0],[0,79],[1,82],[4,83],[6,82],[7,76],[8,77],[10,77],
      [11,75],[12,73],[15,72],[19,66],[24,55],[27,42],[31,36],[35,35],[36,40],
      [39,40],[40,37],[43,37],[46,45],[50,59],[56,69],[64,75],[74,77],
      [86,77],[92,75],[94,78],[96,77],[97,74],[103,71],[109,64],[116,46],
      [118,43],[119,44],[122,44],[124,41],[126,35],[129,34],[130,39],[132,39],
      [133,36],[151,36],[152,39],[154,39],[156,48],[158,54],[160,55],[162,54],
      [162,31],[166,27],[170,23],[174,14],[175,12],[176,0]],128);
    turn(lamp,4,[[174,8],[186,8],[187,0]],40);
    turn(lamp,3,[[31,3],[76,3],[78,5],[80,5],[81,12],[85,12],[86,10],[86,0]],56,true);
    turn(lamp,5,[[182,0],[184,5],[190,9],[198,10],[207,9],[225,5],[247,0]],48);
    coins.forEach((c,i)=>{
      const r=[15,14,13][i];
      turn(c,6+i,[[0,0],[0,r-.4],[.35,r],[1.9,r],[2.25,r-.25],[2.35,r-.7],
        [2.28,r-1.1],[2.02,r-1.35],[2.02,r-2],[2.02,0]],72);
    });
    const opaque=idx.length;
    turn(lamp,9,[[160,40],[168,42],[180,48],[197,56],[213,60],[225,61],[239,60],
      [255,55],[278,44],[296,37],[311,34],[326,33],[350,33],[371,34],
      [388,36],[399,39],[401,40],[402,39],[402,38],[400,37],[386,34]],112);
    turn(glass,10,[[0,0],[0,31],[.5,33],[2,34],[5,34],[7,33.6],[11,34],
      [95,40],[99,40.2],[100.5,39.9],[101,39.2],[101,38.6],[100,38],
      [98,37.9],[94,37.7],[49,34.5]],128);
    turn(glass,11,[[49,34.6],[48,34],[47,32],[47,0]],112);
    return {vertices:new Float32Array(verts),indices:new Uint32Array(idx),opaque};
  }
  function engraving(){
    const sheet=document.createElement('canvas');
    sheet.width=1024;sheet.height=2048;
    const c=sheet.getContext('2d'),ink='#392419',red='#792a1d',paper='#f1d8a6';
    c.fillStyle=paper;c.fillRect(0,0,1024,1024);
    c.textAlign='center';c.textBaseline='middle';
    function text(word,y,size,color=ink,font='Georgia, serif'){
      c.fillStyle=color;c.font='bold '+size+'px '+font;c.fillText(word,512,y,762);
    }
    function oval(x,y,w,h,stroke,width,fill){
      c.beginPath();c.ellipse(x,y,w,h,0,0,2*Math.PI);
      if(fill){c.fillStyle=fill;c.fill();}
      c.strokeStyle=stroke;c.lineWidth=width;c.stroke();
    }
    for(const w of [38,57,73,89]){
      c.strokeStyle=w===57?red:ink;c.lineWidth=w===57?11:4;
      c.strokeRect(w,w,1024-2*w,1024-2*w);
    }
    for(const x of [98,926])for(const y of [98,926]){
      for(let j=0;j<12;j++)oval(x+21*Math.cos(j*.524),y+21*Math.sin(j*.524),16,16,ink,2);
      oval(x,y,16,16,ink,2,red);
    }
    for(let i=0;i<76;i++){
      const a=i*Math.PI/38;
      oval(512+318*Math.cos(a),545+186*Math.sin(a),31,23,ink,3);
    }
    oval(512,545,320,190,ink,9,paper);
    oval(512,545,306,176,red,6,red);
    oval(512,545,289,159,paper,4);
    text('✦   O L D   ✦',167,47,red);
    text('SALT CREEK',274,119);
    text('RYE',540,201,paper);
    text('W H I S K E Y',646,32,paper);
    text('—   1882   —',826,83,red);
    text('B O T T L E D    A T    T H E    D I S T I L L E R Y',903,24);
    // Greyscale die height, sampled with a finite difference on the coins.
    c.translate(0,1024);c.fillStyle='#222';c.fillRect(0,0,1024,1024);
    oval(512,512,437,437,'#999',12);
    for(let i=0;i<96;i++){
      const a=i*Math.PI/48;
      oval(512+413*Math.cos(a),512+413*Math.sin(a),7,7,'#888',3,'#ccc');
    }
    for(let i=-6;i<=6;i++){
      c.save();c.translate(512,512);c.rotate(i*.37);
      c.fillStyle='#eee';c.font='65px serif';c.fillText('★',0,-353);c.restore();
    }
    text('1882',860,91,'#eee');
    // Silhouette of a longhorn surrounded by a rope border.
    const skull=new Path2D('M512 365 L395 355 Q225 381 173 237 Q175 415 381 426 L369 491 L421 551 L466 717 L512 741 L558 717 L603 551 L655 491 L643 426 Q849 415 851 237 Q799 381 629 355 Z');
    c.fillStyle='#bbb';c.fill(skull);c.strokeStyle='#eee';c.lineWidth=14;c.stroke(skull);
    for(const sign of [-1,1]){
      oval(512+sign*85,484,24,30,'#ddd',12,'#333');
      oval(512+sign*16,661,8,38,'#ddd',8,'#333');
    }
    return sheet;
  }

  const vs=`#version 300 es
    layout(location=0) in vec3 position;
    layout(location=1) in vec3 normal;
    layout(location=2) in vec3 local;
    layout(location=3) in float id;
    uniform mat3 camera;
    uniform vec2 lens;
    uniform vec3 eye;
    uniform float time;
    out vec3 p,n,q;
    flat out int kind;
    void main(){
      kind=int(id);q=local;p=position;n=normal;
      if(kind==5){
        float w=clamp((q.y-187.)/60.,0.,1.);
        p.xz+=.004*w*w*vec2(sin(7.*time+w),sin(11.*time-w));
        p.y+=w*.004*sin(15.*time);
      }
      vec3 v=camera*(p-eye);
      gl_Position=vec4(v.xy*lens,1.0004*v.z-.060012,v.z);
    }`;
  const fs=`#version 300 es
    precision highp float;
    in vec3 p,n,q;
    flat in int kind;
    uniform vec3 eye;
    uniform mat3 camera;
    uniform vec2 lens;
    uniform float night,gi,time;
    uniform bool reflection;
    uniform sampler2D art,background,patina;
    out vec4 frag;
    const vec3 fire=vec3(1.,.53,.18);
    float sat(float a){return clamp(a,0.,1.);}
    float band(float a,float w,float b){return 1.-smoothstep(w,w+b,abs(a));}
    float hash(vec2 v){
      vec3 h=fract(v.xyx*vec3(.1031,.103,.0973));
      h+=dot(h,h.yzx+33.33);
      return fract((h.x+h.y)*h.z);
    }
    // Window and local lights subtend different angles at each object.
    // Broaden and dim highlights as the material gets rougher.
    vec3 room(vec3 r,float blur){
      vec2 w=(p.xy-vec2(3.46,2.42)+r.xy*(2.35/max(.16,r.z)))/2.35;
      float pane=band(w.x,.16,blur)*band(w.y,.32,blur)*smoothstep(.32,.72,r.z);
      pane*=1.-.75*band(w.x,.011,blur)*exp(-8.*blur);
      pane*=1.-.66*band(w.y+.04,.012,blur)*exp(-9.*blur);
      float shelf=band(r.y+.08,.015,.036+blur)*smoothstep(.55,.94,-r.x);
      vec3 dim=mix(vec3(.091,.046,.023),vec3(.014,.012,.011),smoothstep(-.62,.15,r.y));
      dim+=vec3(.53,.74,.91)*pane*mix(5.,2.46,night)/(1.+4.*blur);
      // A wide return off the side wall falls away across the curvature.
      float wall=dot(r,normalize(vec3(.5,.2,.85)));
      dim+=vec3(.17,.205,.24)*smoothstep(.64,1.,wall);
      vec3 toLamp=normalize(vec3(3.1,2.51,4.47)-p);
      float spread=.045+blur;
      vec3 off=(r-toLamp)*vec3(1.,.36,1.);
      float shine=exp(-dot(off,off)/(spread*spread));
      return dim+vec3(1.,.68,.36)*(shelf*.38+shine*.32/spread);
    }
    float relief(vec2 uv){return texture(art,uv).r;}
    vec3 coinNormal(vec2 uv,float a){
      vec2 d=vec2(.002,0.);
      vec2 g=vec2(relief(uv+d)-relief(uv-d),relief(uv+d.yx*.5)-relief(uv-d.yx*.5));
      return vec3(-g.y*cos(a)-g.x*sin(a),0.,g.x*cos(a)-g.y*sin(a));
    }
    // Ray length in a cylindrical approximation of the pour, clipped by
    // its base and the free surface. Distances here are millimetres.
    vec3 whiskey(vec3 origin,vec3 d,vec3 bg,float az){
      float a=max(.0001,dot(d.xz,d.xz)),b=dot(origin.xz,d.xz);
      float disc=b*b-a*(dot(origin.xz,origin.xz)-33.6*33.6);
      if(disc<0.)return bg;
      vec2 ends=(-b+vec2(-1,1)*sqrt(disc))/a;
      vec2 plane=(vec2(12.,47.)-origin.y)/(abs(d.y)<.0001?.0001:d.y);
      float nearT=max(0.,max(ends.x,min(plane.x,plane.y)));
      float farT=min(ends.y,max(plane.x,plane.y));
      float path=max(0.,farT-nearT);
      vec3 entry=origin+nearT*d;
      float head=smoothstep(46.,47.,entry.y)*smoothstep(0.,1.,path);
      float edge=smoothstep(26.,34.,length(entry.xz));
      vec3 tint=exp(-vec3(.022,.053,.105)*path);
      float light=sat(dot(vec2(cos(az),sin(az)),vec2(.35,-.936)));
      vec3 amber=(min(bg,vec3(.52))*.52+vec3(.14,.073,.023)*(.39+light))*tint;
      amber+=vec3(.026,.009,.002)*light*band(origin.y-14.,.45,2.6);
      // The free surface picks up a broad reflection. Its curved edge
      // darkens except where the lamp catches a short arc.
      vec3 up=normalize(vec3(.013*edge*entry.x,1.,.013*edge*entry.z));
      vec3 surfaceRay=normalize(p-eye+.001*nearT*d);
      vec3 reflected=reflect(surfaceRay,up);
      vec3 surface=room(reflected,.047)*(.024+.11*pow(1.-sat(-surfaceRay.y),4.));
      vec3 lampDir=normalize(vec3(-182.,174.,-138.)-entry);
      surface+=fire*pow(sat(dot(lampDir,reflected)),430.)*.45;
      amber+=head*(surface+vec3(.018,.006,.001))*(1.-.51*edge);
      return mix(bg,amber,smoothstep(0.,3.,path));
    }
    void main(){
      vec3 V=normalize(eye-p),N=normalize(n);
      float y=q.y,az=atan(q.z,q.x);
      vec2 st=vec2(az*38.,y);
      bool coin=kind>=6&&kind<=8;
      if(coin)st=q.xz;
      vec3 grain=texture(patina,st*.011).rgb;
      float speck=hash(floor(st*4.))-.5;
      float wear=texture(patina,st*.003).r;
      vec3 L=normalize(vec3(2.50,2.266,5.25)-p);
      float fill=mix(.3,.115,night)*(.32+.68*gi);
      float source=mix(.58,1.25,night)*(1.+.024*sin(10.*time));
      if(kind==5){
        float t=smoothstep(182.,201.,y);
        float core=smoothstep(.24,.95,dot(N,V))*(1.-smoothstep(209.,245.,y));
        vec3 heat=mix(vec3(3.5,1.06,.12),vec3(13.,7.,2.7),core);
        frag=vec4(mix(vec3(.19,.11,.16),heat,t)*(.33+.67*night),1.);return;
      }
      if(kind==4){frag=vec4(vec3(.21,.051,.008)*(.44+.56*sat(dot(N,V))),1.);return;}
      if(kind==2){
        frag=vec4(vec3(.44,.23,.108)*(.4+grain.r+speck*.3)*(fill+fire*sat(dot(N,L))),1.);return;
      }
      if(kind==1){
        vec2 uv=vec2(.5-(az+.245)*.335,(132.-y+.042*q.z)*.0101);
        float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
        if(edge>(wear-.4)*.021){
          vec3 paper=pow(texture(art,uv*vec2(1.,.5)).rgb,vec3(2.2));
          float stain=smoothstep(.01,.19,edge+.11*grain.r);
          paper*=mix(.26,1.,stain)*(.56+.83*grain.r+.21*speck);
          vec3 direct=source*sat(.12+.88*dot(N,L))*vec3(.56,.399,.23);
          frag=vec4(paper*(direct+vec3(.72,.84,1.08)*fill),1.);return;
        }
      }
      float blur=.017+.07*grain.r;
      if(coin){
        float a=float(kind-7)*.94-.63;
        vec2 uv=vec2(.5,.75)+mat2(cos(a),-sin(a),sin(a),cos(a))*vec2(-q.z,q.x)
          *vec2(1.,.5)/(2.*float(21-kind));
        if(N.y>.98)N=normalize(N+coinNormal(uv,a)*1.5);
        else N=normalize(N+vec3(-N.z,0.,N.x)*.27*sin(az*120.));
        blur=.133;
      }else if(kind==3){
        if(y>132.&&y<152.&&length(q.xz)<37.&&abs(sin(az*18.))<.62&&abs(y-142.)<7.){
          frag=vec4(.039,.008,.002,1.);return;
        }
        blur=.042+.24*wear;
      }
      float flake=speck*smoothstep(.1,1.,length(eye-p)*-1.+1.1);
      float ripple=sin(az*15.+y*.09)+.6*cos(y*.18-az*4.);
      N=normalize(N+vec3(-N.z,.16,N.x)*(.008*ripple+.011*flake));
      if(kind==3||coin)N=normalize(N+vec3(speck,grain.r-.4,grain.g-.4)*.052);
      float cv=sat(dot(N,V)),f=.042+.958*pow(1.-cv,5.);
      vec3 R=reflect(-V,N),env=room(R,blur);
      float focus=sat(dot(R,L));
      vec3 hot=source*fire*(.6*pow(focus,45.)+7.*pow(focus,670.));
      if(kind==1){
        float base=smoothstep(0.,24.,y),neck=smoothstep(170.,200.,y);
        vec3 green=vec3(.009,.021,.001)*(.24+.58*sat(-N.z)+neck)*base;
        green*=.31+.66*sat(dot(N,L))+.47*grain.r;
        green+=vec3(.014,.041,.002)*band(az+.92,.04,.46)*base*grain.r;
        green+=vec3(.029,.009,.002)*band(y-25.,1.,10.);
        frag=vec4(green+env*f+hot*.31,1.);return;
      }
      if(kind==3||coin){
        vec3 metal=coin?(kind==8?vec3(.49,.216,.104):vec3(.57,.57,.51)):vec3(.68,.475,.246);
        float rough=clamp(.58*grain.r+wear*.52+speck*.16,.08,.77);
        float gleam=pow(sat(dot(R,normalize(vec3(.74,.64,.19)))),71.);
        float key=sat(dot(N,L));
        vec3 sheen=env*(1.-rough)+hot*.24+fire*(.073*key+.39*gleam)*source;
        if(kind==3){
          float turning=.5+.5*sin(y*5.7+grain.r);
          float oxide=smoothstep(.39,.79,grain.r*.42+wear*.58+.085*speck);
          sheen*=mix(1.18,.38,oxide)*(.91+.16*turning);
          sheen+=source*fire*(.15+.58*key)*smoothstep(150.,174.,y)*band(y-170.,9.,10.);
          // Broad warm return from the nearby varnish.
          sheen+=vec3(.052,.033,.017)*source*(.3+.7*sat(-N.y));
          float ridge=band(y-95.,1.3,3.)+band(y-8.,2.,5.)+band(y-157.,2.,6.);
          sheen+=fire*ridge*(.025+.21*sat(R.z+.34))*(1.-.8*oxide);
        }
        if(coin){
          float a=float(kind-7)*.94-.63;
          vec2 uv=vec2(.5,.75)+mat2(cos(a),-sin(a),sin(a),cos(a))*vec2(-q.z,q.x)
            *vec2(1.,.5)/(2.*float(21-kind));
          sheen+=fire*(.097*relief(uv)+.25*key+.26*pow(sat(dot(R,L)),5.));
          sheen+=vec3(.14,.11,.081)*sat(dot(N,normalize(vec3(-.2,.07,-1.))));
        }
        float occlusion=coin?.73:.49+.51*smoothstep(0.,26.,y);
        frag=vec4((sheen+fill*.15)*metal*occlusion*(.53+grain.r+.11*speck),1.);return;
      }
      if(dot(N,V)<0.)discard;
      if(reflection){frag=vec4(env*f+vec3(.067,.022,.006),1.);return;}
      // Sample the resolved room behind the two thin walls. Add separate
      // distortion for the thicker foot and for the liquid inside the cup.
      vec2 uv=gl_FragCoord.xy/vec2(textureSize(background,0));
      vec2 bend=(camera*N).xy*lens/max(.13,length(eye-p));
      float rim=smoothstep(97.,101.,y);
      if(kind==9){
        vec2 at=uv-bend*.003;
        vec3 bg=texture(background,at).rgb;
        bg=mix(bg,(texture(background,at+vec2(.002,.002)).rgb+
          texture(background,at-vec2(.002,.002)).rgb)*.5,.43);
        float soot=smoothstep(283.,399.,y)*wear;
        frag=vec4(bg*(.96-.23*soot)*(1.-f)+env*f*1.38+fire*.55*pow(focus,170.),1.);
        return;
      }
      float foot=1.-smoothstep(10.,14.,y);
      float depth=mix(.004,.023,foot)+rim*.004;
      vec2 at=uv-bend*depth;
      vec3 bg=.4*texture(background,at).rgb+.30*(texture(background,at+vec2(.003,.004)).rgb+
        texture(background,at-vec2(.003,.004)).rgb);
      vec3 d=refract(-V,N,1./1.36);
      vec3 through=texture(background,uv-bend*.028+vec2(0.,.014)).rgb;
      vec3 col=whiskey(q,d,through,az);
      if(kind==11){
        // The open surface already reflects the lamp in whiskey().
        // A second glass-wall highlight would wash out the whole pour.
        frag=vec4(col,1.);return;
      }
      if(kind==10){
        float wet=1.-smoothstep(47.5,48.6,y+(d.y*2.));
        col=mix(bg*.74,col,max(wet,1.-smoothstep(47.,48.,y+d.y*60.)));
        col*=.6+.4*smoothstep(.18,.6,cv);
        float meniscus=band(y-48.,.24,1.13);
        col+=fire*(.012+.41*pow(focus,24.))*meniscus;
        float base=band(y-9.-1.6*sin(az*4.),.35,1.14);
        col=mix(col,bg*vec3(.54,.52,.47)+env*.058+base*fire*.023,foot);
        // Second reflection off the back of the glass, strongest near
        // the meniscus and the heavy base where it spreads into a streak.
        vec3 back=reflect(-V,normalize(vec3(N.x,-N.y,N.z)));
        float glint=pow(sat(dot(normalize(back.xz),normalize(-L.xz))),114.);
        col+=fire*source*glint*(.014+.12*foot+.14*meniscus)*(.7+.28*sin(.34*y));
        // A narrow off-axis return at grazing incidence in the thick side wall.
        float glancing=band(cv-.34,.011,.143)*sat(1.-N.z)*smoothstep(.06,.33,1.-N.y);
        col+=fire*source*glancing*wet*.14*(.14+grain.r);
        vec2 cell=vec2(az*15.,y*.37);
        float radius=hash(floor(cell));
        float bubble=length(fract(cell)-vec2(.4+.18*sin(1324.*radius),.46+.17*cos(3491.*radius)));
        if(radius>.973&&wet>.5&&y>15.){
          col+=band(bubble-.103,.014,.065)*fire*.08;
        }
        vec2 thumb=(st-vec2(17.,72.))*vec2(.064,.052);
        float u=length(thumb)+.125*sin(thumb.y*4.)+.028*(grain.r-.4);
        float printMask=band(u,.56,.45)*smoothstep(.33,.58,grain.r);
        col+=vec3(.005,.004,.003)*printMask*sat(sin(u*144.));
      }
      frag=vec4(col*(1.-f)+env*f*.82+hot*.39+rim*env*.29,1.);
    }`;

  function renderer(gl,program,loc){
    // A depth-only pass rejects hidden surfaces before shading the fillets
    // and trim. Use fewer radial segments in the small planar reflections.
    const material=program(vs,fs),depth=program(vs,`#version 300 es
      precision highp float;
      void main(){}`);
    const uniforms=new Map([material,depth].map(shader=>[shader,Object.fromEntries(
      ['eye','camera','lens','night','time','gi','reflection','art','background','patina']
        .map(k=>[k,loc(shader,k)]))]));
    const meshes=[false,true].map(coarse=>{
      const vao=gl.createVertexArray();
      const {vertices,indices,opaque}=geometry(coarse);
      gl.bindVertexArray(vao);
      for(const [target,data] of [[gl.ARRAY_BUFFER,vertices],[gl.ELEMENT_ARRAY_BUFFER,indices]]){
        gl.bindBuffer(target,gl.createBuffer());gl.bufferData(target,data,gl.STATIC_DRAW);
      }
      for(let i=0;i<4;i++){
        gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,i===3?1:3,gl.FLOAT,false,40,i*12);
      }
      gl.bindVertexArray(null);
      return {vao,count:indices.length,opaque};
    });
    const art=gl.createTexture(),copy=gl.createTexture(),hdr=gl.getExtension('EXT_color_buffer_float');
    const tex=gl.TEXTURE_2D;
    function bind(i,t){gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(tex,t);}
    bind(14,art);
    gl.texImage2D(tex,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,engraving());gl.generateMipmap(tex);
    gl.texParameteri(tex,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    bind(14,copy);
    gl.texParameteri(tex,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(tex,k,gl.CLAMP_TO_EDGE);
    let w=0,h=0;
    gl.useProgram(material);
    const u=k=>uniforms.get(material)[k];
    gl.uniform1i(u('art'),14);gl.uniform1i(u('background'),12);gl.uniform1i(u('patina'),3);
    return (eye,camera,sx,sy,night,directOnly,reflection,width,height)=>{
      const x=2.60-eye[0],y=2.24-eye[1],z=5.40-eye[2];
      const at=i=>x*camera[i]+y*camera[3+i]+z*camera[6+i],d=at(2);
      if(d<-.37||d>24||Math.abs(at(0))*sx>d+.37*Math.hypot(1,sx)||
         Math.abs(at(1))*sy>d+.37*Math.hypot(1,sy))return;
      const {vao,count,opaque}=meshes[Number(reflection||d>3.8)];
      gl.bindVertexArray(vao);
      const time=performance.now()*.001;
      function use(shader){
        const locations=uniforms.get(shader);
        gl.useProgram(shader);
        gl.uniform3fv(locations.eye,eye);gl.uniformMatrix3fv(locations.camera,false,camera);
        gl.uniform2f(locations.lens,sx,sy);gl.uniform1f(locations.time,time);
      }
      if(!reflection&&d<2.){
        gl.colorMask(false,false,false,false);use(depth);
        gl.drawElements(gl.TRIANGLES,opaque,gl.UNSIGNED_INT,0);
        gl.colorMask(true,true,true,true);gl.depthFunc(gl.EQUAL);
      }
      use(material);
      gl.uniform1f(u('night'),night);gl.uniform1f(u('gi'),directOnly?0:1);
      // Reflection targets do not sample themselves. At distance use the
      // same cheap glass approximation and skip the colour-buffer copy.
      const simple=reflection||d>3.8;
      gl.uniform1i(u('reflection'),Number(simple));bind(14,art);
      if(simple)bind(12,art);
      else{
        bind(12,copy);
        if(w!==width||h!==height){
          w=width;h=height;
          gl.texImage2D(tex,0,hdr?gl.RGBA16F:gl.RGBA8,w,h,0,gl.RGBA,hdr?gl.HALF_FLOAT:gl.UNSIGNED_BYTE,null);
        }
      }
      gl.drawElements(gl.TRIANGLES,opaque,gl.UNSIGNED_INT,0);
      gl.depthFunc(gl.LESS);
      if(!simple){
        // Bound the copy to the projected glass plus a refraction guard.
        const span=axis=>Math.min(1,.39*Math.hypot(1,axis)/Math.max(.001,d-.39));
        const bounds=(axis,offset,size)=>{
          const center=.5+.5*axis*offset/Math.max(.001,d);
          const radius=span(axis)+.11;
          if(d<.5||radius>=1)return [0,size];
          const lo=Math.max(0,Math.floor((center-radius)*size));
          return [lo,Math.max(0,Math.min(size,Math.ceil((center+radius)*size))-lo)];
        };
        const [left,dx]=bounds(sx,at(0),w),[bottom,dy]=bounds(sy,at(1),h);
        gl.copyTexSubImage2D(tex,0,left,bottom,left,bottom,dx,dy);
      }
      gl.drawElements(gl.TRIANGLES,count-opaque,gl.UNSIGNED_INT,4*opaque);
      gl.bindVertexArray(null);
    };
  }
  return {stage,geometry,renderer};
})();
if(typeof module!=='undefined')module.exports=Counter;
