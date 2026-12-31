// The first setting on the Occidental counter. Metres in world space,
// millimetres in the turning profiles. No external model or label files.
const Counter=(()=>{
  const top=2.045;
  const lamp=[2.50,5.25],bottle=[2.54,5.533],amber=[2.213,5.053],glass=[2.682,5.388];
  const coins=[[2.70,5.308],[2.727,5.267],[2.666,5.278]];
  // Keep Rust's coarse solids for picking and shadow maps. Reposition
  // before the spatial grid is built so the shot and render agree.
  function stage(r){
    const [x,y,z]=r;
    if(y<=top+.0005||y>top+.43||x<2||x>2.9)return false;
    const near=(a,b,d)=>Math.hypot(x-a,z-b)<d;
    const move=(a,b,[u,v])=>{r[0]+=u-a;r[2]+=v-b;};
    if(near(...lamp,.119))return true;
    if(near(...amber,.05))return true;
    if(near(2.564,5.641,.049)){move(2.564,5.641,bottle);return true;}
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
    const math=typeof module!=='undefined'?require('./sim.js'):Live;
    const {sin,cos,exp}=Math;
    const ramp=(a,b,x)=>Math.max(0,Math.min(1,(x-a)/(b-a)));
    // Millimetres of variation from the turning profile. Keep the feet flat
    // and the contacting edges of the glass and its contents coincident.
    function form(kind,t,h,r){
      let radius=r,height=h;
      if(kind===1||kind===2){
        radius+=r*(.009*cos(2*t+.3)+.004*sin(5*t+h*.023));
        height+=r*(.012*sin(t+.6)+.006*sin(t*3))*ramp(0,11,h);
        if(kind===2)height-=r*.046*cos(t);
      }else if(kind===9){
        radius+=r*(.009*sin(2*t+h*.015)+.005*sin(3*t-.016*h));
        height+=r*.012*sin(t*3)*ramp(380,398,h);
      }else if(kind===10||kind===11){
        // Gently scalloped heel, plain at the drinking edge. The small
        // dip at the lip affects both the inside and outside of the rim.
        if(kind===10){
          const flutes=ramp(5,13,h)*(1-ramp(30,47,h));
          radius-=.91*flutes*(.5+.5*cos(12*t+.72))**2;
          const lip=ramp(88,99,h);
          height+=lip*(.36*sin(2*t+.24)+.14*sin(5*t)-1.1*exp(-410*(1-cos(t-.82))));
        }
        radius+=r*.005*sin(t*3+.008*h);
      }else if(kind>=6&&kind<=8){
        const nick=exp(-210*(1-cos(t-.63*kind)))+.72*exp(-370*(1-cos(t+kind)));
        radius-=ramp(10,13,r)*(.31*nick+.039*sin(7*t+kind));
        height-=ramp(10,13,r)*ramp(1.8,2.2,h)*(.21*nick+.043*sin(10*t));
      }
      return [cos(t)*radius,height,sin(t)*radius];
    }
    // Directional derivatives include the small folds in the glass. The
    // profile tangent supplies a stable normal even on the axis.
    function formed(kind,t,h,r,dh,dr){
      const point=form(kind,t,h,r);
      if(!r)return [point,[0,-Math.sign(dr),0]];
      const a=form(kind,t+.001,h,r),b=form(kind,t-.001,h,r);
      const c=form(kind,t,h+.001*dh,r+.001*dr),d=form(kind,t,h-.001*dh,r-.001*dr);
      const normal=math.cross(math.sub(c,d),math.sub(a,b));
      return [point,math.unit(normal)];
    }
    // Revolve a connected profile. The short partial arcs are the brass
    // spring fingers that hold the chimney in the burner.
    function turn([x,z],kind,profile,steps=96,part='body',phase=0){
      if(coarse)steps=Math.max(12,Math.round(steps/4));
      const clip=part==='clip';
      let last=0;
      for(let j=0;j<profile.length;j++){
        const [h,r]=profile[j],a=profile[Math.max(0,j-1)],b=profile[Math.min(j+1,profile.length-1)];
        const dr=b[1]-a[1],dh=b[0]-a[0],s=Math.hypot(dr,dh);
        const first=verts.length/10;
        for(let i=0;i<steps;i++){
          const angle=clip?phase+.18*(i/(steps-1)-.5):i*Math.PI*2/steps;
          let local,normal;
          if(part==='body'&&kind!==3&&kind!==4&&kind!==5){
            [local,normal]=formed(kind,angle,h,r,dh/s,dr/s);
          }else{
            const u=cos(angle),v=sin(angle);
            local=[u*r,h,v*r];normal=[dh*u/s,-dr/s,dh*v/s];
            if(part==='wheel'){
              local=[u*r,139+v*r,h];normal=[dh*u/s,dh*v/s,-dr/s];
            }else if(part==='cap'){
              const roll=([a,b,c])=>[a*.94+b*.3412,b*.94-a*.3412,c];
              local=math.add(roll(local),[49,111,-27]);normal=math.unit(roll(normal));
            }
          }
          verts.push(x+.001*local[0],top+.001*local[1],z+.001*local[2],...normal,...local,kind);
          if(j&&(!clip||i<steps-1)&&(h!==a[0]||r!==a[1])){
            const k=(i+1)%steps;
            if(a[1])idx.push(last+i,first+i,last+k);
            if(r)idx.push(last+k,first+i,first+k);
          }
        }
        last=first;
      }
    }
    turn(bottle,1,[[0,0],[0,39],[1,43],[4,45],[12,46],[15,45],[20,45],[21,46],
      [44,46],[80,46],[115,46],[147,46],[148,45],[150,45],[152,46],[158,46],[167,44],[174,40],[182,33],
      [190,23],[196,19],[201,18],[221,17.2],[240,16.2],[257,15.5],[267,15],[269,16],[271,20],[273,20],[275,19],
      [277,20],[287,20],[290,18],[290,14],[289,13],[286,0]]);
    turn(bottle,2,[[289,14],[304,15],[305,14],[305,0]],72);
    turn(amber,1,[[0,0],[0,37],[2,42],[6,43],[10,42],[19,42],[22,43],[24,42],
      [137,42],[143,43],[145,42],[173,42],[185,41],[194,38],[204,30],[211,22],
      [216,18],[222,17],[272,15],[274,20],[283,20],[284,19],[286,20],[294,20],
      [296,15],[296,0]],80);
    turn(amber,2,[[295,14],[306,14],[307,13],[307,0]],56);
    // Kerosene reservoir, turned foot, burner gallery, wick and adjuster.
    turn(lamp,3,[[397,39],[398,41],[400,42],[403,42],[404,41],[404,38],[402,37],[400,38]],96);
    turn(lamp,3,[[0,0],[0,79],[1,82],[4,83],[6,82],[7,76],[8,77],[10,77],
      [11,75],[12,73],[15,72],[19,66],[24,55],[27,42],[31,36],[35,35],[36,40],
      [39,40],[40,37],[43,37],[46,45],[50,59],[56,69],[64,75],[74,77],
      [86,77],[92,75],[94,78],[96,77],[97,74],[103,71],[109,64],[116,46],
      [118,43],[119,44],[122,44],[124,41],[126,35],[129,34],[130,39],[132,39],
      [133,36],[151,36],[152,39],[154,39],[156,48],[158,54],[160,55],[162,54],
      [162,31],[166,27],[170,23],[174,14],[175,12],[176,0]],128);
    turn(lamp,4,[[174,8],[186,8],[187,0]],40);
    turn(lamp,3,[[31,3],[76,3],[78,5],[80,5],[81,12],[85,12],[86,10],[86,0]],56,'wheel');
    turn(lamp,3,[[-9,11],[0,11],[1,12],[2,12],[3,9],[5,9],[5.5,12],[10,12],
      [11,11],[11,8],[10.5,7],[11,6],[11,0]],48,'cap');
    for(let i=0;i<4;i++)turn(lamp,3,[[161,43],[167,44],[178,49],[184,52],
      [187,55],[188,54],[185,51],[179,47],[167,42],[161,41]],10,'clip',.62+i*Math.PI/2);
    turn(lamp,5,[[182,0],[184,5],[190,9],[198,11],[211,10],[223,7],[234,5],
      [244,3.3],[253,2],[262,0]],48);
    coins.forEach((c,i)=>{
      const r=[15,14,13][i];
      turn(c,6+i,[[0,0],[0,r-.4],[.35,r],[1.9,r],[2.25,r-.25],[2.35,r-.7],
        [2.28,r-1.1],[2.02,r-1.35],[2.02,r-2],[2.02,0]],112);
    });
    const opaque=idx.length;
    turn(lamp,9,[[160,40],[168,42],[180,48],[197,56],[213,60],[225,61],[239,60],
      [255,55],[278,44],[296,37],[311,34],[326,33],[350,33],[371,34],
      [388,36],[399,39],[401,40],[402,39],[402,38],[400,37],[386,34]],112);
    turn(glass,10,[[0,0],[0,31],[.5,33],[2,34],[5,34],[7,33.6],[11,34],
      [15,34.4],[30,35.4],[38,36],[47,36.6],[72,38.4],[90,39.7],
      [95,40],[99,40.2],[100.5,39.9],[101,39.2],[101,38.6],[100,38],
      [98,37.9],[94,37.7],[71,36.1],[49,34.5]],168);
    turn(glass,11,[[49,34.5],[48,34],[47,32],[47,0]],168);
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
    // Lower half of the atlas holds three relief dies and a neck seal.
    // Draw the common border once and transfer it to the other two dies.
    c.translate(0,1024);c.scale(.5,.5);
    c.fillStyle='#222';c.fillRect(0,0,2048,2048);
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
    c.drawImage(sheet,0,1024,512,512,1024,0,1024,1024);
    c.drawImage(sheet,0,1024,512,512,0,1024,1024,1024);
    // Silhouette of a longhorn surrounded by a rope border.
    const skull=new Path2D('M512 365 L395 355 Q225 381 173 237 Q175 415 381 426 L369 491 L421 551 L466 717 L512 741 L558 717 L603 551 L655 491 L643 426 Q849 415 851 237 Q799 381 629 355 Z');
    c.fillStyle='#bbb';c.fill(skull);c.strokeStyle='#eee';c.lineWidth=14;c.stroke(skull);
    for(const sign of [-1,1]){
      oval(512+sign*85,484,24,30,'#ddd',12,'#333');
      oval(512+sign*16,661,8,38,'#ddd',8,'#333');
    }
    c.translate(1024,0);
    text('5',457,441,'#ccc');
    text('C E N T S',674,79,'#aaa');
    for(const sign of [-1,1]){
      for(let i=0;i<11;i++){
        c.save();
        const a=i*.17-.88;
        c.translate(512+sign*277*Math.cos(a),479+278*Math.sin(a));
        c.rotate(sign*(.68+a));
        oval(0,0,11,31,'#ddd',5,'#999');
        c.restore();
      }
    }
    c.translate(-1024,1024);
    oval(512,498,259,259,'#aaa',15);
    text('ONE',452,168,'#ccc');
    text('C E N T',610,91,'#ccc');
    c.translate(1024,0);
    c.fillStyle=red;c.fillRect(0,0,1024,1024);
    c.strokeStyle=paper;c.lineWidth=16;c.strokeRect(38,44,948,936);
    oval(512,512,189,399,paper,23,ink);
    c.translate(256,-435);c.scale(.5,1.95);
    text('SC',505,305,paper);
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
        float w=clamp((q.y-187.)/57.,0.,1.);
        float draft=time*6.1-w*3.7;
        p.xz+=.004*w*vec2(sin(draft)+.42*sin(2.3*draft),.81*cos(draft)-w+.4*sin(time*13.-w*7.));
        p.y+=w*w*(.003*sin(14.*time)+.002*cos(draft));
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
    uniform float night,gi,pulse;
    uniform bool reflection;
    uniform sampler2D art,background,patina;
    uniform highp samplerCube saloon;
    uniform vec3 capturePoint;
    uniform bool captured;
    out vec4 frag;
    const vec3 fire=vec3(1.,.53,.18);
    float sat(float a){return clamp(a,0.,1.);}
    float band(float a,float w,float b){return 1.-smoothstep(w,w+b,abs(a));}
    float hash(vec2 v){
      vec3 h=fract(v.xyx*vec3(.1031,.103,.0973));
      h+=dot(h,h.yzx+33.33);
      return fract((h.x+h.y)*h.z);
    }
    // Project the reflected ray onto the room bounds before sampling the
    // shared probe. The tabletop is the closest plane beneath every prop.
    vec3 room(vec3 r,float blur){
      vec3 low=vec3(.38,2.045,.06),high=vec3(12.74,4.95,21.9);
      vec3 edges=mix(p-low,high-p,step(vec3(0.),r))/max(abs(r),vec3(.0001));
      float t=max(0.,min(edges.x,min(edges.y,edges.z)));
      vec3 ray=p+t*r-capturePoint;
      vec3 env=captured?textureLod(saloon,ray,clamp(blur*17.-.5,0.,5.)).rgb:vec3(.063,.035,.018);
      // Small flames can be subpixel in the capture. Integrate a narrow
      // lobe in the directions of the two nearest sconces.
      vec3 a=normalize(vec3(.824,2.43,4.397)-p),b=normalize(vec3(.824,2.62,6.903)-p);
      float width=.00058+blur*blur*.42;
      float spark=exp((max(dot(r,a),dot(r,b))-1.)/width)*.006/width;
      return min(env,vec3(7.))*.74+fire*spark*(night+.25);
    }
    float relief(vec2 uv){return texture(art,uv).r;}
    vec3 coinNormal(vec2 uv,float a){
      vec2 d=vec2(.00165,0.);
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
      vec3 amber=(min(bg,vec3(.52))*.69+vec3(.148,.078,.021)*(.26+1.34*light))*tint;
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
    // Refract into the roughly 2.2 mm thick outer wall, then out of the
    // inner surface. The exit normal changes rapidly near the silhouette.
    vec2 wallOffset(vec3 V,vec3 N,float cv){
      vec3 d=refract(-V,N,1./1.515);
      float travel=2.2/max(.43,-dot(d,N));
      vec3 hit=q+d*travel;
      vec3 inner=normalize(vec3(hit.x,-.072*length(hit.xz),hit.z));
      vec3 exitRay=refract(d,inner,1.515);
      if(dot(exitRay,exitRay)<.1)return vec2(0.);
      vec3 shift=d*travel+V*(travel*cv)+110.*(exitRay+V);
      vec2 offset=(camera*shift).xy*lens*.0005/max(.15,length(eye-p));
      return clamp(offset,vec2(-.078),vec2(.078));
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
      float source=mix(.58,1.25,night)*pulse;
      if(kind==5){
        float facing=sat(dot(N,V));
        float t=smoothstep(186.,196.,y-8.*facing);
        float core=smoothstep(.24,.95,facing)*(1.-smoothstep(208.,240.,y));
        float tip=1.-smoothstep(224.,263.,y);
        float darkCore=band(y-199.,1.,11.)*smoothstep(.56,.99,facing);
        vec3 heat=mix(vec3(3.9,1.1,.09),vec3(11.,6.55,2.53),core);
        heat=mix(heat,vec3(.36,.128,.039),.84*darkCore)*(.43+.57*tip);
        vec3 base=mix(vec3(.095,.155,.38),vec3(.032,.012,.006),facing);
        frag=vec4(mix(base,heat,t)*pulse*(.33+.67*night)*(.43+.57*facing),1.);return;
      }
      if(kind==4){frag=vec4(vec3(.21,.051,.008)*(.44+.56*sat(dot(N,V))),1.);return;}
      if(kind==2){
        float pore=smoothstep(.50,.67,texture(patina,st*vec2(.033,.15)).r);
        frag=vec4(vec3(.44,.23,.108)*(.4+grain.r+speck*.3)*(fill+fire*sat(dot(N,L)))*(1.-.79*pore),1.);return;
      }
      if(kind==1){
        bool brown=p.x<2.35;
        if(brown)az-=.12;
        float wrap=y+.077*q.z-245.;
        if(abs(wrap)<11.+1.65*(grain.r-.45)&&abs(az+.23)<1.59){
          vec2 seal=vec2(.75-(az+.23)*.154,.875-.0107*wrap);
          vec3 ink=pow(texture(art,seal).rgb,vec3(2.2));
          frag=vec4(ink*(.77+.4*speck+.6*grain.r)*(fill*1.4+fire*source*sat(dot(N,L))),1.);
          return;
        }
        vec2 uv=vec2(.5-(az+.245)*.335,(132.-y+.042*q.z)*.0101);
        float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
        float tear=.056*band(uv.x-.29,.002,.029)+.031*band(uv.x-.62,.003,.017);
        if(edge>(wear-.4)*.021+tear*smoothstep(.86,.98,uv.y)){
          vec3 paper=pow(texture(art,uv*vec2(1.,.5)).rgb,vec3(2.2));
          float stain=smoothstep(.01,.19,edge+.11*grain.r);
          float crease=band(uv.x+.12*uv.y-.32,.0015,.003);
          float tide=smoothstep(.7,.83,uv.y+.11*wear+.034*sin(uv.x*24.));
          paper*=mix(.26,1.,stain)*(.56+.83*grain.r+.21*speck)*(1.-.17*crease);
          paper*=mix(vec3(1.),vec3(.71,.57,.41),tide*.73);
          vec3 direct=source*sat(.12+.88*dot(N,L))*vec3(.56,.399,.23);
          if(brown)paper*=vec3(.91,.76,.46);
          frag=vec4(paper*(direct+vec3(.72,.84,1.08)*fill+gi*source*vec3(.23,.091,.027)),1.);return;
        }
      }
      float blur=.017+.07*grain.r;
      float die=0.;
      if(coin){
        float a=float(kind-7)*.94-.63;
        vec2 center=kind==7?vec2(.25,.625):kind==6?vec2(.75,.625):vec2(.25,.875);
        vec2 uv=center+mat2(cos(a),-sin(a),sin(a),cos(a))*vec2(-q.z,q.x)
          *vec2(.5,.25)/(2.*float(21-kind));
        if(N.y>.97){
          die=relief(uv);
          N=normalize(N+coinNormal(uv,a)*1.12);
        }else if(kind!=8)N=normalize(N+vec3(-N.z,0.,N.x)*.28*sin(az*120.));
        blur=.133;
      }else if(kind==3){
        if(y>132.&&y<152.&&length(q.xz)<37.){
          float slot=length(vec2(2.*sin(az*18.),max(0.,abs(y-142.)-5.6)));
          if(slot<1.23){
            float transmitted=.22+.78*pow(sat((y-135.)*.077),2.);
            frag=vec4(vec3(.105,.03,.004)*transmitted,1.);return;
          }
          N=normalize(N+vec3(-N.z,0.,N.x)*.29*band(slot-1.24,.08,.27)*sin(36.*az));
        }
        blur=.042+.24*wear;
        if(y>114.&&y<124.&&q.x>38.&&q.z< -14.){
          vec2 cap=vec2(dot(q.xy-vec2(49,111),vec2(.94,-.3412)),q.z+27.);
          if(length(cap)>11.4)N=normalize(N+vec3(-N.z,0.,N.x)*.21*sin(atan(cap.y,cap.x)*52.));
        }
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
        vec3 green=vec3(.009,.023,.002)*(.24+.58*sat(-N.z)+neck)*base;
        green*=.31+.66*sat(dot(N,L))+.47*grain.r;
        green+=vec3(.014,.041,.002)*band(az+.92,.04,.46)*base*grain.r;
        green+=vec3(.029,.009,.002)*band(y-25.,1.,10.);
        if(p.x<2.35){
          green=vec3(.107,.021,.003)*(.41+.68*sat(dot(N,L))+.39*grain.r)*base;
          green+=vec3(.11,.036,.004)*(neck+.66*band(y-22.,1.,6.))*sat(dot(N,L));
        }
        float seam=band(az-1.04,.004,.013)*(1.-smoothstep(185.,207.,y));
        float haze=smoothstep(.52,.79,grain.r)*(.11+wear)*(.28+.72*sat(N.y));
        // Approximate the optical chord through the liquid, accounting
        // for a curved meniscus and the narrowing shoulder above it.
        float level=p.x<2.35?177.:121.;
        float radius=length(q.xz);
        float liquid=1.-smoothstep(level-1.,level+1.,y-2.*smoothstep(38.,45.,radius));
        vec3 refracted=refract(-V,N,1./1.51);
        float chord=2.*radius*max(0.,-dot(refracted.xz,normalize(q.xz+vec2(.0001))));
        vec3 absorb=p.x<2.35?vec3(.012,.042,.097):vec3(.041,.023,.069);
        vec3 trans=exp(-absorb*chord*liquid);
        float backlight=smoothstep(-.21,.94,dot(L,-V));
        // Light crosses coloured glass even above the liquid level.
        vec3 wall=p.x<2.35?vec3(.62,.23,.049):vec3(.081,.37,.103);
        vec3 through=min(room(refracted,.055),vec3(1.3))*(.046+.102*backlight);
        through+=fire*backlight*.042;
        green=green*(.43+.57*trans)+through*trans*wall*(.38+.62*cv);
        green+=fire*.029*band(y-level,.43,1.65)*(.24+focus);
        frag=vec4(green+env*(f+.013*seam)+hot*.52+vec3(.016,.015,.011)*haze,1.);return;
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
          sheen+=source*fire*(.13+.58*key)*smoothstep(150.,174.,y)*band(y-170.,9.,10.);
          float capShadow=length(q.xz-vec2(49.,-27.));
          sheen*=1.-.65*band(capShadow-12.,.6,4.)*band(y-110.,2.,5.);
          // Broad warm return from the nearby varnish.
          // The brightest part of the reflection looks down onto
          // the lit ring of wood outside the lamp's own shadow.
          vec2 hit=q.xz+R.xz*y/max(.04,-R.y);
          float radius=length(hit);
          float pool=smoothstep(78.,162.,radius)*(1.-smoothstep(230.,620.,radius));
          sheen+=gi*source*vec3(.75,.347,.084)*(.18+.16*sat(-N.y)+
            pool*smoothstep(.04,.26,-R.y)*(.29+.57*grain.r)*(1.-.6*oxide));
          float ridge=band(y-95.,1.3,3.)+band(y-8.,2.,5.)+band(y-157.,2.,6.);
          sheen+=fire*ridge*(.025+.21*sat(R.z+.34))*(1.-.8*oxide);
        }
        if(coin){
          float tarnish=smoothstep(.34,.64,grain.r*.68+wear*.32+.1*speck);
          sheen+=fire*source*(.24*die+.43*key+1.1*pow(sat(dot(R,L)),5.));
          sheen*=mix(1.16,.39,tarnish*(1.-die));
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
        vec2 at=uv-bend*(.0035+.006*pow(1.-cv,2.));
        vec3 bg=texture(background,at).rgb;
        bg=mix(bg,(texture(background,at+vec2(.002,.002)).rgb+
          texture(background,at-vec2(.002,.002)).rgb)*.5,.43);
        float soot=smoothstep(280.,399.,y)*(.35+.89*wear);
        // Fresnel glints at the rolled lip and a faint inner ghost of
        // the wick in the two curved surfaces of the chimney.
        float rimLight=band(y-399.,.55,2.3)+.4*band(y-165.,1.,3.);
        float ghost=pow(sat(dot(R,normalize(vec3(2.5,2.26,5.25)-p))),66.);
        env+=fire*source*(.8*rimLight+ghost*.65);
        bg*=vec3(.992,.982,.951);
        frag=vec4(bg*(.96-.23*soot)*(1.-f)+env*f*1.68+fire*.55*pow(focus,170.),1.);
        return;
      }
      float foot=1.-smoothstep(10.,14.,y);
      float depth=mix(.004,.023,foot)+rim*.004;
      vec2 at=uv-bend*depth;
      if(kind==10&&y>47.&&dot(q.xz,N.xz)>0.)
        at=mix(at,uv+wallOffset(V,N,cv),1.-rim);
      vec2 shift=vec2(.003,.005)*(1.+1.45*sat(1.-length(eye-p)));
      vec3 bg=.28*texture(background,at).rgb+.18*(texture(background,at+shift).rgb+
        texture(background,at-shift).rgb+texture(background,at+shift*vec2(-1.8,1.9)).rgb+
        texture(background,at-shift*vec2(-1.8,1.9)).rgb);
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
        col+=fire*(.008+.41*pow(focus,24.))*meniscus;
        float base=band(y-9.-1.6*sin(az*4.),.35,1.14);
        col=mix(col,bg*vec3(.54,.52,.47)+env*.058+base*fire*.023,foot);
        // Second reflection off the back of the glass, strongest near
        // the meniscus and the heavy base where it spreads into a streak.
        vec3 back=reflect(-V,normalize(vec3(N.x,-N.y,N.z)));
        // One internal return from the curved back wall. The lip and heavy
        // base bend a different part of the room into view than the front.
        vec3 internal=normalize(vec3(back.x,-back.y+.09+.05*rim,back.z));
        vec3 returnLight=room(internal,.115);
        float transmission=(1.-.88*wet)*(.53+.88*grain.r)*(.5+.5*smoothstep(42.,97.,y));
        col+=returnLight*(.024+.09*foot+.023*meniscus)*transmission;
        float glint=pow(sat(dot(normalize(back.xz),normalize(-L.xz))),114.);
        col+=fire*source*glint*(.014+.12*foot+.14*meniscus)*(.7+.28*sin(.34*y));
        // A narrow off-axis return at grazing incidence in the thick side wall.
        float glancing=band(cv-.34,.011,.143)*sat(1.-N.z)*smoothstep(.06,.33,1.-N.y);
        col+=fire*source*glancing*wet*.14*(.14+grain.r);
        // The reservoir breaks up the light returned through the far wall.
        vec2 side=normalize(R.xz+vec2(.00001));
        float reservoir=smoothstep(.94,.998,dot(side,normalize(vec2(2.50,5.25)-p.xz)));
        float edge=band(dot(side,normalize(vec2(2.50,5.25)-p.xz))-.969,.002,.013);
        col+=fire*source*edge*(.085+.38*meniscus+.18*foot)*(.42+.68*grain.r);
        col+=fire*source*reservoir*(.031+.12*foot+.062*meniscus)*(.22+grain.r);
        col*=1.-.48*band(cv-.35,.012,.085)*(1.-rim);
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
      float lip=band(y-100.,.7,1.7)*(.12+.88*sat(dot(normalize(q.xz),normalize(L.xz))));
      frag=vec4(col*(1.-f)+env*f*.82+hot*.39+rim*env*.29+lip*fire*source*.92,1.);
    }`;

  function renderer(gl,program,loc){
    // A depth-only pass rejects hidden surfaces before shading the fillets
    // and trim. Use fewer radial segments in the small planar reflections.
    const material=program(vs,fs),depth=program(vs,`#version 300 es
      precision highp float;
      void main(){}`);
    const uniforms=new Map([material,depth].map(shader=>[shader,Object.fromEntries(
      ['eye','camera','lens','night','time','pulse','gi','reflection','art','background','patina','saloon','capturePoint','captured']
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
    gl.uniform1i(u('saloon'),5);gl.uniform3fv(u('capturePoint'),Backbar.center);
    return (eye,camera,sx,sy,night,directOnly,reflection,width,height,ready,time)=>{
      const x=2.45-eye[0],y=2.24-eye[1],z=5.31-eye[2];
      const at=i=>x*camera[i]+y*camera[3+i]+z*camera[6+i],d=at(2);
      if(d<-.46||d>24||Math.abs(at(0))*sx>d+.46*Math.hypot(1,sx)||
         Math.abs(at(1))*sy>d+.46*Math.hypot(1,sy))return;
      // At this scale even the widest turned foot fits in about 70
      // pixels. Retain the refractive glass pass independently of LOD.
      const pixelRadius=.083*height*.5*sy/Math.max(.001,d-.29);
      const {vao,count,opaque}=meshes[Number(reflection||pixelRadius<35)];
      gl.bindVertexArray(vao);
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
      gl.uniform1i(u('captured'),Number(ready));gl.uniform1f(u('pulse'),wickPower(time));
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
        const span=axis=>Math.min(1,.46*Math.hypot(1,axis)/Math.max(.001,d-.46));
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
