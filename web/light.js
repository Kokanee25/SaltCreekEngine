// Fixed lamps other than the two shadowed counter lamps. Splat their
// incident energy and first directional moment onto a 16 cm grid once.
// Pack sqrt(power) in alpha, weighted mean direction in RGB.
function lampField(lamps){
  const w=84,h=54,d=92;
  const field=new Float32Array(w*h*d*4);
  for(let i=8;i<lamps.length;i+=4){
    const x=lamps[i]/.16-.5,y=lamps[i+1]/.16-.5,z=lamps[i+2]/.16-.5;
    for(let k=Math.max(0,Math.floor(z-31));k<d&&k<=z+31;k++)
      for(let j=Math.max(0,Math.floor(y-31));j<h&&j<=y+31;j++)
        for(let b=Math.max(0,Math.floor(x-31));b<w&&b<=x+31;b++){
          const dx=(x-b)*.16,dy=(y-j)*.16,dz=(z-k)*.16;
          const sq=dx*dx+dy*dy+dz*dz;
          if(sq>=24)continue;
          const f=Math.min(1,(24-sq)*.1);
          const energy=lamps[i+3]*f*f*(3-2*f)/(.145+sq*(1.1+.109*sq));
          const t=energy/Math.sqrt(.0001+sq);
          const p=((k*h+j)*w+b)*4;
          field[p]+=dx*t;field[p+1]+=dy*t;field[p+2]+=dz*t;field[p+3]+=energy;
        }
  }
  const data=new Uint8ClampedArray(field.length);
  for(let i=0;i<field.length;i+=4){
    for(let j=0;j<3;j++)data[i+j]=127.5*(1+field[i+j]/(field[i+3]+.00001));
    data[i+3]=127.5*Math.sqrt(field[i+3]);
  }
  return {w,h,d,data:new Uint8Array(data.buffer)};
}

// Shared world-space projection for the sun and its receivers.
const sunProjection=`
  uniform highp vec3 solar;
  // A light setup supplies one energy to direct, reflected and bounced light.
  uniform highp vec3 sunEnergy;
  vec3 sunlight(vec3 p){
    vec2 xz=p.xz-solar.xz*(p.y/solar.y);
    return vec3((xz.x+1.)/22.,(xz.y-16.)/24.,.88-p.y*.155);
  }`;
if(typeof module!=='undefined')module.exports={lampField};

// The same wick intensity drives emissive geometry, reflections and pools.
// Freeze review cameras at the mean so a paired exposure is repeatable.
function wickPower(t){
  return 1+.039*Math.sin(9.7*t)+.017*Math.sin(22.1*t)+.011*Math.sin(4.13*t);
}
const lampVisibility=`
  // The two counter lamps each own six perspective tiles in one depth atlas.
  float lampShadow(vec3 delta,int lamp){
    vec3 mag=abs(delta);
    int i=mag.x>mag.y&&mag.x>mag.z?0:mag.y>mag.z?1:2;
    float z=mag[i];
    if(z<.115||z>5.)return 1.;
    vec2 xy=i==0?delta.yz:i==1?delta.zx:delta.xy;
    vec2 tile=vec2(float(i),float(2*lamp)+(delta[i]<0.?1.:0.));
    vec2 face=xy*(.5/z)+.5;
    vec2 atlas=vec2(3.,4.);
    float depth=(1.-.11/(z-.004))*(5./4.89);
    vec3 q=vec3((tile+clamp(face,.002,.998))/atlas,depth-.00052);
    // Approximate the extended flame. Bound every tap to the current face.
    float spread=1.-.5*(texture(lanterns,q-vec3(0.,0.,.012/z))+
                       texture(lanterns,q-vec3(0.,0.,.062/z)));
    float extent=min(.50-max(abs(face.x-.5),abs(face.y-.5)),.003+.012*spread);
    vec2 radius=max(0.,extent-.0016)/atlas;
    vec3 a=vec3(radius*vec2(.91,.35),0),b=vec3(radius*vec2(-.35,.91),0);
    return .2*(texture(lanterns,q)+texture(lanterns,q+a)+texture(lanterns,q-a)+
               texture(lanterns,q+b)+texture(lanterns,q-b));
  }
`;
// 30 x 18 x 48 probes packed in rectangular slices. The extra half cell
// around each lookup keeps bilinear samples within their own slice.
const probeLookup=`
  uniform highp sampler2D indirect;
  vec4 probeAt(vec2 xy,float z){
    vec2 base=vec2(mod(z,8.),floor(z/8.))*vec2(30.,18.);
    return textureLod(indirect,(base+xy)/vec2(textureSize(indirect,0)),0.);
  }
  vec4 probeField(vec3 p,float offset){
    vec3 c=clamp((p+vec3(.9,0.,.45))/.45,vec3(.5),vec3(29.5,17.5,47.5));
    float z=c.z-.5;
    c.y+=offset;
    return mix(probeAt(c.xy,floor(z)),probeAt(c.xy,min(47.,floor(z)+1.)),fract(z));
  }
  vec3 bounceAt(vec3 p){
    vec4 e=probeField(p,0.);
    // Reject probes located inside solids. Fall back to weak fill in tight corners.
    return e.rgb*e.rgb*1.8/max(.18,e.a*e.a);
  }`;

const surfaceShader=`#version 300 es
  precision highp float;
  precision highp sampler2DShadow;
  precision highp int;
  in vec3 world,normal,local,halfDim;
  flat in vec4 surface;
  flat in float key;
  flat in vec4 orientation;
  uniform vec3 eye;
  uniform sampler2D wood,soil,deck,woodN,soilN,deckN,deckR,pano;
  uniform highp samplerCube roomMap;
  uniform bool roomReady;
  uniform vec3 roomEye;
  uniform highp sampler2DArray woodR;
  uniform sampler2D mirrorMap,counterMap;
  uniform sampler2DShadow shades,lanterns;
  uniform vec4 lamps[2];
  uniform highp sampler3D field;
  uniform float flash,night,gi,pulse;
  uniform float seconds,dustPhase;
  uniform vec4 impact;
  uniform bool floorReflection,porchReflection;
  uniform vec4 bore;
  uniform vec3 playerEye;
  uniform mat3 handBasis;
  ${probeLookup}
  uniform vec2 viewport;
  uniform int mode;
  out vec4 result;
  ${sunProjection}
  float sunlit(vec3 p,vec3 n){
    vec3 s=sunlight(p+n*.014)*.5+.5;
    if(any(greaterThan(abs(s.xy-.5),vec2(.499))))return 1.;
    // Compare the centre ray at two depths above the receiver. A distant
    // blocker widens the filter, while touching objects keep a tight edge.
    float slope=1.-abs(n.y);
    s.z-=.00048+.00087*slope;
    float spread=1.-.5*(texture(shades,s-vec3(0,0,.037))+texture(shades,s-vec3(0,0,.155)));
    vec2 radius=(.67+spread*2.65)/vec2(textureSize(shades,0));
    vec3 a=vec3(radius*vec2(.924,.383),0);
    vec3 b=vec3(radius*vec2(-.383,.924),0);
    vec3 c=vec3(radius*vec2(.29,.65),0);
    vec3 d=vec3(radius*vec2(-.65,.29),0);
    float visibility=.125*(texture(shades,s+a)+texture(shades,s-a)+texture(shades,s+b)+texture(shades,s-b)
      +texture(shades,s+c)+texture(shades,s-c)+texture(shades,s+d)+texture(shades,s-d));
    // Feather distant vegetation at the finite edge of the street map.
    vec2 border=.5-abs(s.xy-.5);
    return mix(1.,visibility,smoothstep(.001,.045,min(border.x,border.y)));
  }

  ${lampVisibility}
  vec3 environment(vec3 r){
    vec2 uv=vec2(atan(r.x,r.z)*.159155+.4,.5-asin(clamp(r.y,-1.,1.))*.31831);
    vec3 sky=textureLod(pano,uv,2.5).rgb;
    return sky*sky*mix(vec3(1.05,1.07,1.13),vec3(.035,.065,.14),night);
  }
  // Intersect the reflected ray with the room before sampling the cube.
  vec3 parlor(vec3 p,vec3 ray,float rough){
    vec3 ext=mix(p-vec3(.17,.95,.08),vec3(12.74,4.58,13.5)-p,step(vec3(0.),ray));
    vec3 t=ext/max(abs(ray),vec3(.0001));
    vec3 hit=p+ray*max(0.,min(t.x,min(t.y,t.z)));
    return min(textureLod(roomMap,hit-roomEye,clamp(rough*7.-.55,0.,5.)).rgb,vec3(4.));
  }
  float sat(float x){return clamp(x,0.,1.);}
  float pow5(float x){float y=x*x;return x*y*y;}
  float scratch(vec2 p,vec2 axis){
    vec2 u=vec2(dot(p,axis)*9.,dot(p,vec2(axis.y,-axis.x))*65.);
    float s=fract(sin(dot(floor(u),vec2(73.1,42.3)))*1398.51);
    vec2 d=fract(u)-.5;
    float crosscut=abs(d.y+.43*(s-.5)+d.x*(s-.68)*.7);
    return smoothstep(.68,.87,s)*(1.-smoothstep(.11,.48,abs(d.x)))*
      (1.-smoothstep(.001,.014+fwidth(u.y),crosscut))/(1.+fwidth(u.y)*23.);
  }

  // GGX distribution with a finite source width and Schlick Fresnel.
  vec3 direct(vec3 n,vec3 v,vec3 l,vec3 base,vec3 f0,float rough,float source){
    float nl=sat(dot(n,l));
    vec3 h=normalize(l+v);
    float nv=max(.035,dot(n,v)),nh=sat(dot(n,h));
    float a=rough*rough+source;
    float a2=a*a,k=.125*(1.+rough)*(1.+rough);
    float b=nh*nh*(a2-1.)+1.;
    float g=(nv*(1.-k)+k)*(nl*(1.-k)+k);
    vec3 fresnel=mix(f0,vec3(1.),pow5(1.-sat(dot(v,h))));
    return nl*(base+fresnel*min(22.,.25*a2/max(.000001,b*b*g)));
  }
  vec3 printed(vec2 uv,vec4 tile,float page){
    vec2 st=(tile.xy+3.+clamp(uv,0.,1.)*(tile.zw-6.))/1024.;
    vec3 ink=texture(woodR,vec3(st,page)).rgb;
    return ink*ink;
  }
  vec3 label(vec3 p,vec3 c){
    if(world.x<.8){
      float id=floor(key*6.);
      float turn=sin(21.*(world.z-p.z)+9.*(world.y-p.y));
      float az=atan(p.z,p.x)+turn*(key>.85?2.7:1.13);
      vec2 uv=vec2(.5-az*.352,.5-.5*p.y/halfDim.y);
      if(abs(az)>1.42)return vec3(.027,.016,.007);
      vec4 tile=vec4(512.+256.*mod(id,2.),512.+168.*floor(id/2.),256.,168.);
      float grime=texture(soil,uv*1.3+key).r;
      float edge=smoothstep(.38,.51,abs(uv.y-.5));
      return printed(uv,tile,1.)*(.27+.57*grime)*(1.-.5*edge*grime);
    }
    vec2 t=vec2(fract((-atan(p.z,p.x)-.8)/3.141593+.5)-.5,p.y/.076);
    vec2 a=abs(t);
    vec3 ink=vec3(.032,.007,.002);
    c*=.54+texture(soil,t*.64).r*.66;
    if(a.x>.384||abs(a.y-.434)<.022||abs(a.y-.37)<.009||abs(a.x-.34)<.014)c=ink;
    float r=length(t*vec2(3.16,3.39));
    if(r<1.||abs(r-1.08)<.028)c=ink;
    vec2 g=vec2((t.x+.239)*18.8,(.154-t.y)*16.);
    if(all(greaterThanEqual(g,vec2(0)))&&all(lessThan(g,vec2(9,5)))){
      const uint letters[5]=uint[5](0x1afu,0x16cu,0x197u,0x154u,0x157u);
      if((letters[int(g.y)]&(256u>>uint(g.x)))!=0u)c=vec3(.69,.46,.205);
    }
    if(a.x+a.y<.289&&a.y>.191)c=vec3(.55,.352,.117);
    float rule=abs(a.y-.262-.048*cos(t.x*8.));
    if((rule<.009||abs(rule-.029)<.005)&&a.x<.29)c=vec3(.44,.21,.059);
    return c;
  }
  // Stains follow gravity and continuous world coordinates. Chips follow
  // each piece's local grain so cut ends don't share the same wear pattern.
  vec3 weather(vec3 c,vec3 p,vec2 st,float edge,float dirt,float band,bool exterior,inout float rough){
    vec2 across=vec2(p.x+p.z,p.y);
    float wash=texture(soil,across*vec2(.34,.11)).g;
    float streak=texture(wood,st.yx*vec2(.28,2.36)+key).r;
    float speck=texture(soil,st*4.86+key).g;
    float base=(1.-smoothstep(.04,.57,band))*(.53+wash);
    float stain=smoothstep(.36,.68,streak*.78+dirt*.35+.26*base);
    float exposed=smoothstep(.44,.68,(1.-dirt)*.41+edge*.33+speck*.31+.11*base-.095*key);
    vec3 bare=vec3(.245,.124,.059)*(.54+1.2*streak);
    if(exterior){
      float sunFade=smoothstep(.27,.72,wash*.59+streak*.45+.18*key);
      c=mix(c,c*.61+vec3(.16,.113,.068),sunFade*.61);
      c=mix(c,bare,exposed*.88);
      c*=1.-.46*stain-.19*base;
      c=mix(c,vec3(.134,.083,.045),base*speck*.57);
      // Rain lifts paint along the fibres. Keep the larger tide marks
      // continuous across adjacent planks and vary the small chips.
      float run=texture(wood,across.yx*vec2(.41,3.78)).g;
      float flake=smoothstep(.51,.62,.46*speck+.38*run+.36*edge+.19*base+.18*key);
      c=mix(c,vec3(.21,.135,.079)*(.52+streak),flake*.78);
      c*=vec3(.85,.79,.72)*(.72+.49*wash+.27*run);
      rough+=.19*flake;
    }else{
      c=mix(c,bare,.27*exposed)*(.96-.3*base-.2*stain);
    }
    rough=clamp(rough+.19*exposed+.11*base-.09*stain,.21,.94);
    return c;
  }

  void main(){
    vec3 p=world,geom=normalize(normal),n=geom,v=normalize(eye-p);
    float m=surface.a;
    bool hand=mode==2;

    bool inside=hand||all(greaterThan(p,vec3(-.03,.45,-.03)))&&all(lessThan(p,vec3(12.83,8.4,21.98)));
    bool leaf=m==20.||m==18.;
    bool metal=m==2.||m==15., bottle=m==16.||m==17.;
    bool pane=m==4.,glass=m==8.||pane;
    if(m==3.){
      float facing=abs(dot(geom,v));
      vec3 flame=mix(vec3(3.7,.91,.125),vec3(12.,6.45,2.),facing*facing);
      result=vec4(flame*(.42+night)*pulse,1.);return;
    }
    vec3 c=surface.rgb;
    float rough=.62;
    vec2 bump=vec2(0.);
    vec3 tx=vec3(1,0,0),ty=vec3(0,0,1);
    if(m==1.||m==7.||m==9.||m==10.||m==23.||m==24.){
      bool board=m==23.||m==24.,floorboard=m==10.;
      bool interior=p.x>.01&&p.x<12.79&&p.z>.01&&p.z<21.94;
      float band=mod(p.y-.95,3.96);
      if(m==23.&&interior)c=band<1.05?vec3(.147,.057,.024):vec3(.53,.32,.162);
      vec3 h=halfDim;
      vec2 st;
      float width;
      if(board||h.y>=max(h.x,h.z)){
        width=max(h.x,h.z);
        tx=h.x>h.z?vec3(1,0,0):vec3(0,0,1);ty=vec3(0,1,0);
        st=vec2(dot(local,tx),local.y);
        if(!board)st.x=local.x+local.z;
      }else if(h.x>h.z){
        st=vec2(local.z+local.y,local.x);width=h.z;tx=vec3(0,0,1);ty=vec3(1,0,0);
      }else{st=vec2(local.x+local.y,local.z);width=h.x;}
      // The varnished scan runs vertically, the floor scan horizontally.
      // Match each to the long local axis, including turned bar panels.
      bool oak=inside&&!floorboard;
      vec2 uv=floorboard?vec2(st.y*.59+key,st.x*.52+floor(key*8.)*.106):
        (oak?st:st.yx)*vec2(1.21,.79)+vec2(key,key*.67);
      vec3 grain=floorboard?texture(deck,uv).rgb:texture(wood,uv).rgb;
      vec2 detail=floorboard?texture(deckN,uv).rg:texture(woodN,uv).rg;
      float gloss=floorboard?texture(deckR,uv).r:texture(woodR,vec3(uv,0.)).r;
      float dirt=texture(soil,st*1.35+key).r;
      float modulation=clamp(pow(grain.r,2.2)/(floorboard?.139:.054),.19,2.12);
      c*=mix(1.,modulation,floorboard?.4:oak?.67:.51)*(.79+.36*key);
      bump=oak?(detail-.5)*vec2(1.3,-1.3):(detail.yx-.5)*vec2(-1.,1.)*(floorboard?1.22:.86);
      rough=clamp(gloss+.154,.24,.75);
      vec3 e=h-abs(local);
      float bevel=max(min(e.x,e.y),min(max(e.x,e.y),e.z));
      float edge=1.-smoothstep(.0,.011,bevel);
      if(dot(orientation,orientation)>.5){
        // Round box normals in the member's own frame. The highlight
        // follows a board when it pitches or breaks free.
        float radius=min(.0065,.42*min(h.x,min(h.y,h.z)));
        vec3 fillet=sign(local)*max(vec3(0.),vec3(radius)-e);
        vec3 edgeN=fillet+2.*cross(orientation.xyz,cross(orientation.xyz,fillet)+orientation.w*fillet);
        if(dot(edgeN,edgeN)>.00000001)n=normalize(edgeN);
      }
      if(m==7.){
        rough=.066+.42*gloss+.08*dirt;bump*=.21;
        if(n.y>.91){
          vec2 t=p.xz;
          float fibres=texture(wood,t*vec2(3.8,.92)).r;
          float grit=texture(soil,t*7.).r;
          // Old rings lose their clear coat unevenly. Break the outlines
          // with the same varnish variation as the damp glass edge.
          vec2 old=t-vec2(2.584,5.705);
          float oldRing=abs(length(old)-.038+.0012*(grit-.5));
          oldRing=min(oldRing,abs(length(t-vec2(2.41,5.826))-.041+.001*(grit-.5)));
          oldRing=min(oldRing,abs(length(t-vec2(2.654,5.083))-.035+.002*(grit-.5)));
          float d=min(abs(length(t-vec2(2.731,5.482))-.034),abs(length(t-vec2(2.665,5.221))-.037));
          float ring=(1.-smoothstep(.0004,.0022,d+.002*(grit-.41)))*smoothstep(.28,.64,grit);
          ring=max(ring,(1.-smoothstep(.0003,.0035,oldRing))*smoothstep(.25,.58,grit));
          float cut=scratch(t,vec2(.87,.5))+scratch(t,vec2(-.24,.97))+scratch(t,vec2(.42,-.91));
          // The finish wears through on the customer side. The damp edge
          // of the last glass interrupts the grain and sharpens reflections.
          float varnish=texture(soil,t*vec2(2.2,1.3)).r;
          float rub=smoothstep(.37,.69,varnish+.22*(grit-.42))*smoothstep(2.46,2.87,t.x);
          vec2 spill=t-vec2(2.704,5.396);
          float trail=length(spill*vec2(.88,1.14))-.033+.009*(grit-.46);
          trail=min(trail,length(spill-vec2(.046,-.021))-.005);
          trail=min(trail,length(spill-vec2(.055,-.016))-.002);
          float damp=(1.-smoothstep(-.002,.0015,trail))*smoothstep(.34,.58,varnish+.16*grit);
          float bead=(1.-smoothstep(.0001,.0014,abs(trail)))*damp;
          float joint=abs(fract((p.x-2.015)/.2175+.5)-.5)*.2175;
          float seam=1.-smoothstep(.0001,.0011,joint+fibres*.0005);
          c*=vec3(1.02,.99,.79)*(.48+fibres*1.57)*(.81+.48*grit);
          c=mix(c,vec3(.45,.25,.128),sat(.28*ring+.61*cut));
          c*=mix(vec3(1.),vec3(1.16,1.4,1.56),rub)*(1.-.21*damp);
          c*=1.-.81*seam;
          rough=clamp(.13+.24*gloss+.20*grit+.18*ring+.35*cut-.11*fibres,.14,.82);
          float rubbed=smoothstep(.26,.56,varnish)*smoothstep(2.64,2.86,p.x);
          c*=1.-.31*ring-.12*rubbed;
          rough=mix(rough+.18*rub,.074,damp);
          rough=mix(rough,.158,.45*rubbed);
          bump=bump*1.55+vec2(.067*ring+.096*cut+.15*seam,.026*(grit-.4));
          bump=mix(bump,bump*.16,damp)+bead*spill*6.;
        }
      }else if(floorboard){
        float nails=length(vec2(abs(st.x)-width+.035,abs(st.y)-max(h.x,h.z)+.025));
        // Boots polish the route from the porch to the bar. Dirt and
        // splashes collect at the threshold and in the board joints.
        vec2 path=p.xz-vec2(10.9,2.55);
        float aisle=abs(dot(path,vec2(.31,.95)));
        float tread=(1.-smoothstep(.25,1.62,min(aisle,abs(path.x-.13*path.y))))*
                    (1.-smoothstep(4.,9.,p.z));
        float tracks=texture(soil,p.xz*.44).r;
        float mud=(1.-smoothstep(-.12,3.,p.z))*smoothstep(.32,.62,tracks+.16*(.6-dirt));
        c*=.58+.53*dirt+.16*tread;
        c=mix(c,vec3(.102,.058,.031)*(.75+tracks),mud*.76);
        float seamDirt=1.-smoothstep(.002,.016,width-abs(st.x));
        c*=1.-seamDirt*(.17+.35*dirt);
        c=mix(vec3(.033,.024,.017),c,smoothstep(.003,.006,nails));
        rough=clamp(.19+.71*gloss+.17*seamDirt-.14*tread+.1*mud,.19,.92);
        if(p.y<1.&&p.x<5.&&p.x>2.62&&p.z>3.6&&p.z<10.72){
          // Raised dirt collects under the kick plate. The polished
          // boot path follows each standing position rather than the grain.
          float gate=smoothstep(3.6,4.3,p.z)*(1.-smoothstep(10.,10.72,p.z));
          float scuff=texture(soil,p.xz*2.13).g;
          float lane=abs(p.x-3.41+.26*(tracks-.46));
          float rub=gate*(1.-smoothstep(.05,.63,lane+.34*(scuff-.43)));
          float grit=gate*(1.-smoothstep(.0,.53,p.x-2.79+.11*scuff));
          float drag=scratch(p.xz,vec2(.66,-.75))+scratch(p.xz,vec2(.94,.34));
          c=mix(c,vec3(.26,.193,.125)*(.35+scuff),rub*(.31+.56*drag));
          c*=1.-.61*grit;
          rough=clamp(rough-.24*rub+.15*grit,.22,.92);
        }
      }else if(m==9.||board){
        c=weather(c,p,st,edge,dirt,band,!interior,rough);
        c*=.77+.45*dirt;
        if(board){
          float nail=length(vec2(st.x,mod(band+.61,1.34)-.67));
          c*=.16+.84*smoothstep(.002,.006,nail);
          if(band<.12||abs(band-1.05)<.036)c*=.56;
          if(interior&&band>1.12){
            // Faded paper hung over the lining above the dado.
            float motif=sin((p.x+p.z)*19.)*sin(p.y*24.);
            float fade=texture(soil,vec2(p.x+p.z,p.y)*.28).g;
            c=mix(c,vec3(.49,.433,.321)*(.74+.54*fade),.86);
            c*=1.-.31*smoothstep(.48,.73,motif);
            bump*=.25;
          }
        }
      }
      if(board||floorboard){
        float seam=width-abs(st.x);
        c*=.35+.65*smoothstep(.0,.0055,seam);
        bump.x+=sign(st.x)*.43*(1.-smoothstep(.0,.006,seam));
      }
      if(board&&bore.w>.5&&abs(p.z)<.078){
        vec2 offset=(p.xy-bore.xy)*vec2(1.,.55);
        float fibre=texture(wood,p.yx*vec2(1.3,8.)).r;
        float damage=1.-smoothstep(.028,.048,length(offset)+.015*(fibre-.4));
        if(abs(geom.z)<.5&&length(offset)<.046)damage=1.;
        c=mix(c,vec3(.58,.28,.09)*(.38+1.5*fibre),damage);
        bump*=1.-damage;
      }
    }else if(m>=26.&&m<=33.){
      vec3 t=local/halfDim;
      vec2 uv=.5+.5*vec2(-t.z,-t.y);
      vec4 tile=vec4(0,0,1024,160);
      float page=1.;
      if(m==27.||m==33.){
        tile=vec4(m==27.?0.:256.,256,256,256);uv.y=.5+.5*t.x;
      }else if(m==32.)tile=vec4(512,256,512,256);
      else if(m==28.){
        tile=vec4(0,512,512,512);uv.y=.5+.5*t.x;
      }else if(m>=29.&&m<=31.){
        uv.y=.5+.5*t.x;page=2.;
        tile=m==29.?vec4(0,0,512,640):m==31.?vec4(512,256,256,384):
          vec4(512.+672.*(m-30.),0,168,256);
      }
      float age=texture(soil,p.xz*2.7+p.yy).r;
      vec3 ink=printed(uv,tile,page);
      if(m==28.){
        float relief=ink.g;
        c=mix(vec3(.066,.092,.089),vec3(.48,.414,.266),relief);
        vec2 duv=vec2(.006,0.);
        vec2 emboss=vec2(printed(uv+duv,tile,1.).g-printed(uv-duv,tile,1.).g,
          printed(uv+duv.yx,tile,1.).g-printed(uv-duv.yx,tile,1.).g);
        n=normalize(n+vec3(-emboss.y,0.,emboss.x)*1.9);
        rough=.41;
      }else if(page==2.){
        c=ink*(.34+.45*age);
        if(m==29.)c*=1.-.26*exp(-abs(uv.y-.5)*81.);
        rough=.78;
      }else{
        c=ink*(.64+.77*age);
        rough=.22+.18*age;
      }
    }else if(m==6.){
      vec2 uv=p.xz*.235;
      vec3 earth=texture(soil,uv).rgb;
      float lane=p.z+6.8+sin(p.x*.27)*.28-sin(p.x*.93)*.064;
      float rut=min(abs(abs(lane)-.76),abs(abs(lane-.48)-.76));
      float dry=smoothstep(.022,.165,rut);
      float broad=texture(soil,p.xz*.054).r;
      float gravel=texture(soil,p.zx*1.18).g;
      float shoulder=smoothstep(1.48,2.7,abs(lane)+.58*(broad-.47));
      float moss=shoulder*smoothstep(.43,.64,broad+.29*(gravel-.47));
      c=earth*earth*vec3(.68,.56,.47)*(.33+.67*dry)*(.21+1.36*broad)*(.25+1.44*gravel);
      c=mix(c,c*vec3(.46,.73,.32),moss*.87);
      vec2 outside=max(abs(p.xz-vec2(7.62,5.5))-vec2(7.62,7.95),vec2(0.));
      c*=.29+.71*smoothstep(0.,1.04,length(outside)+.23*gravel);
      bump=(texture(soilN,uv).rg-.5)*vec2(1.95,-1.95);
      bump+=(texture(soilN,p.zx*1.18).gr-.5)*vec2(.65,-.65);
      rough=mix(.38,texture(woodR,vec3(uv,3.)).r,dry);
    }else if(m==21.){
      float arc=atan(local.z,local.x)*max(halfDim.x,.06);
      vec2 bark=vec2(local.y*.81,arc*4.6);
      float split=texture(wood,bark).r;
      float mottling=texture(soil,p.xy*.65+p.z).r;
      c*=vec3(.94,1.,1.03)*(.20+split*1.48)*(.27+mottling*1.42);
      c*=.43+.57*smoothstep(.04,1.4,p.y);
      rough=.89;
      tx=vec3(-geom.z,0,geom.x);ty=vec3(0,1,0);
      bump=(texture(woodN,bark).gr-.5)*3.4;
    }else if(metal){
      vec2 patina=(local.xy+local.z*vec2(.51,.73))*5.3;
      float pit=texture(soil,patina).r;
      float oxide=smoothstep(.63,.88,1.-pit+.12*texture(soil,patina*.17).r);
      c*=.47+.95*pit;
      if(m==2.)c=mix(c,c.r>.28?vec3(.073,.099,.069):vec3(.081,.04,.025),.54*oxide);
      if(hand){
        float rim=1.-smoothstep(.0002,.0018,halfDim.y-abs(local.y));
        c=mix(c,vec3(.33,.31,.25),rim*pit*.82);
      }
      rough=m==15.?.12:(c.x>.32?.125:.25)+.16*pit;
      if(m==2.&&p.y<1.33&&p.x>2.7&&p.x<3.5){
        float polish=smoothstep(.0,.8,geom.y)*smoothstep(.21,.51,pit);
        // Scuffed boot contact along the crown of the footrail.
        float boot=smoothstep(.38,.65,texture(soil,vec2(p.z*.86,p.x*4.7)).r);
        polish*=.39+.61*boot;
        rough=mix(.41,.096,polish);
        c+=vec3(.16,.079,.021)*polish;
        c=mix(c,vec3(.076,.104,.067),oxide*.63)*(1.-.32*sat(-geom.y));
        if(halfDim.x>.99){
          float inward=dot(geom.xz,local.xz);
          if(inward<0.||local.y<.041)c*=.13+.44*smoothstep(.15,.202,local.y);
          c*=.67+.34*smoothstep(.12,.48,pit);
        }
      }
    }else if(bottle||m==5.||glass){rough=.14;}
    else if(m==34.){
      vec2 fabric=vec2(p.z,p.x-p.y);
      float stain=texture(soil,fabric*1.26).r;
      float warp=sin(fabric.x*2450.)*sin(fabric.y*1730.);
      float weave=1.-smoothstep(.00045,.002,length(fwidth(fabric)));
      c*=(.54+.61*stain+.096*weave*warp)*(.77+.23*abs(geom.y));
      c*=mix(vec3(.44,.21,.094),vec3(1.),smoothstep(.21,.39,stain));
      rough=.91;
    }
    else if(m==14.)c=label(local,c);
    else if(m==12.)c*=.62+.68*texture(soil,p.xz).r;
    else if(leaf){
      c*=vec3(.86,.91,.84)*(.37+1.1*texture(wood,p.xy).r);
    }else if(m==0.)c*=.79+.44*texture(soil,(p.xy+p.z)*3.1).r;
    vec3 slope=tx*bump.x+ty*bump.y;
    n=normalize(n+slope-geom*dot(geom,slope));
    if(hand){
      n=handBasis*n;geom=handBasis*geom;v=handBasis*v;
    }
    vec3 point=hand?playerEye+handBasis*world:p;
    vec3 r=reflect(-v,n);
    float nv=sat(dot(n,v)),grazing=pow5(1.-nv);
    vec3 f0=m==15.?c*.025:metal?c:vec3(bottle?.065:.036);
    vec3 base=metal?c*.14:bottle?c*.44:glass?vec3(0.):c;
    vec3 sun=normalize(solar);
    vec3 ambient=mix(vec3(.215,.297,.418)*(.68+.32*n.y),vec3(.036,.052,.092),night);
    bool inRoom=hand?point.x>0.&&point.x<12.8&&point.z>0.&&point.z<21.9:inside;
    if(inRoom){
      vec3 at=point+geom*.245;
      // The upper half holds the luminance-weighted ray direction
      // and sky fraction. Evaluate the first angular term against the
      // receiver normal without another atlas or extra pixel samples.
      vec4 moment=probeField(at,108.);
      vec3 direction=(moment.rgb*255.-128.)/127.;
      float cosine=dot(n,direction);
      vec3 fill=bounceAt(at)*clamp(1.+1.6*cosine,.18,2.6);
      vec3 minimum=mix(vec3(.032,.041,.062),vec3(.013,.017,.026),night);
      ambient=minimum+gi*fill*mix(vec3(2.26,2.19,2.28),vec3(1.28,1.49,1.79),night);
      float sky=moment.a*max(0.,.46+cosine);
      ambient+=gi*sky*mix(vec3(.52,.74,1.12),vec3(.056,.125,.27),night);
    }
    vec3 col=base*ambient;
    if(m>=26.&&m<=33.&&m!=28.&&p.y>3.9){
      col+=c*mix(vec3(.23,.264,.275),vec3(.16,.139,.098),night)*(.76+.24*sin(p.z*2.5));
    }
    if(night<.5&&(leaf||dot(n,sun)>0.)){
      float vis=sunlit(point,geom);
      vec3 lit=leaf?base*(.32+.73*sat(dot(n,sun))):direct(n,v,sun,base,f0,rough,.038);
      col+=sunEnergy*lit*vis;
    }
    if(inRoom){
      vec3 lampLight=vec3(1.,.555,.225)*mix(.21,.84,night);
      vec4 incoming=texture(field,point/(vec3(textureSize(field,0))*.16));
      vec3 moment=incoming.xyz*2.-1.;
      float strength=sat(length(moment));
      vec3 source=moment/max(.002,strength);
      vec3 approx=direct(n,v,source,base,f0,rough,.093)*strength;
      float secondary=4.*incoming.a*incoming.a;
      col+=lampLight*secondary*(.88*approx+base*.22*(1.-strength));
      for(int i=0;i<2;i++){
        vec3 delta=lamps[i].xyz-point;
        float d=dot(delta,delta);
        if(d>=24.)continue;
        vec3 l=delta*inversesqrt(max(.0001,d));

        float power=lamps[i].w*(1.-smoothstep(14.,24.,d))/(.145+1.1*d+.109*d*d);
        power*=pulse;
        // The burner shields the pole above the chimney. The reservoir
        // masks the downward cone before the wick becomes fully visible.
        float mantle=1.-.63*smoothstep(.68,.97,-l.y);
        power*=mantle*(1.02+.22*(1.-l.y*l.y));
        float shadow=lampShadow(-delta+geom*.006,i);
        // Approximate the penumbra of the broad reservoir below the wick
        // on the counter. Retain the atlas beyond the lamp's footprint.
        if(i==0&&m==7.&&geom.y>.95&&abs(point.y-2.045)<.003){
          float radius=length(delta.xz);
          shadow=mix(smoothstep(.067,.157,radius),shadow,smoothstep(.15,.195,radius));
          vec2 bottleAxis=normalize(vec2(.04,.283));
          float behind=dot(-delta.xz,bottleAxis)-.286;
          float across=abs(dot(delta.xz,vec2(-bottleAxis.y,bottleAxis.x)));
          float width=.045+.156*behind;
          float spread=.003+.075*max(behind,0.);
          float penumbra=smoothstep(width-spread,width+spread,across);
          shadow=mix(shadow,penumbra,smoothstep(0.,.05,behind)*
            (1.-smoothstep(.4,.66,behind))*(1.-smoothstep(width+spread,width+spread+.03,across)));
        }
        vec3 spec=direct(n,v,l,base,f0,rough,.025+.065/(1.+d*6.));
        col+=lampLight*power*spec*mix(.035,1.,shadow);
        // Diffuse return from the pool, including surfaces facing away
        // from the wick, such as the customer side of the bar.
        col+=gi*base*lampLight*power*vec3(.143,.106,.057)*(.48+.52*shadow);
        // Resolve the bright patch of varnish under each counter lamp at
        // sub-probe scale. A small area source reflects the lamp upwards.
        if(gi>.5&&point.y>2.046&&d<1.25){
          vec3 litWood=vec3(lamps[i].x,2.045,lamps[i].z);
          vec3 toPatch=litWood-point;
          float height=point.y-litWood.y;
          float weight=height/(height+.052)/(.18+dot(toPatch,toPatch));
          float facing=clamp(.34+.64*dot(n,normalize(toPatch)),0.,1.);
          vec3 reflectance=base+f0*(metal?.8:.21);
          col+=lampLight*lamps[i].w*pulse*reflectance*vec3(.35,.18,.056)*weight*facing;
        }
      }
    }
    if(floorReflection&&m==10.&&abs(p.y-.95)<.01&&geom.y>.95){
      vec2 uv=gl_FragCoord.xy/viewport;
      vec2 ref=uv+bump*vec2(.025,.049)*rough;
      vec2 spread=vec2(.009,.027)*rough;
      vec3 reflected=.34*texture(mirrorMap,ref).rgb+
        .22*(texture(mirrorMap,ref+spread).rgb+texture(mirrorMap,ref-spread).rgb)+
        .11*(texture(mirrorMap,ref+spread*2.2).rgb+texture(mirrorMap,ref-spread*2.2).rgb);
      col+=reflected*vec3(.99,.83,.63)*(.18+.39*grazing)*(1.-rough*.86);
    }
    if(roomReady&&inRoom&&m==10.&&p.y<1.&&p.x<5.&&p.z>3.&&p.z<11.){
      col+=parlor(p,r,rough)*(.02+.09*grazing)*(1.-rough);
    }
    if(metal||bottle||glass||m==7.){
      vec3 env=environment(r);
      if(bottle&&inRoom&&p.x<1.){
        // Catch the light of the nearest pilaster on the stock behind the bar.
        float bay=clamp(floor((p.z-.65)/2.5),0.,4.);
        float z=bay==0.?2.02:bay==4.?11.82:1.9+2.5*bay;
        vec3 delta=vec3(.824,2.62-.19*mod(bay,2.),z)-p;
        float spot=pow(sat(dot(r,normalize(delta))),122.)/(.2+dot(delta,delta));
        env=vec3(.032,.023,.017)+vec3(3.4,1.76,.54)*spot*(.35+night);
        float shelf=p.y<2.4?1.941:p.y<2.9?2.415:2.915;
        float baseHeight=p.y-shelf;
        float level=.062+.132*fract(sin(dot(p.xz-local.xz,vec2(4.37,11.73)))*43.73);
        float wet=1.-smoothstep(level-.002,level+.002,baseHeight);
        float depth=.012+.076*nv;
        vec3 trans=exp(-vec3(9.,17.,34.)*depth*wet);
        col*=mix(vec3(.46),vec3(1.),smoothstep(.0,.048,baseHeight))*trans;
        col+=vec3(.071,.032,.007)*spot*trans;
        col+=vec3(.016,.008,.003)*exp(-410.*abs(level-baseHeight));
      }else if(inRoom&&!pane){
        float stripe=smoothstep(.976,1.,sin(r.x*13.+r.z*8.));
        env=mix(vec3(.038,.018,.01),vec3(.23,.094,.026),sat(r.y))+
            vec3(.59,.39,.2)*stripe*smoothstep(.02,.19,r.y);
      }
      if(roomReady&&inRoom&&!hand&&!pane&&m!=15.&&p.x<4.2&&p.z<12.){
        vec3 room=parlor(p,r,rough);
        // A capture above the bar can see a lit counter beneath it.
        // Below that plane return the much darker floor instead.
        float below=1.-smoothstep(1.52,2.05,p.y);
        room=mix(room,vec3(.032,.017,.009),below*(1.-smoothstep(-.08,.27,r.y)));
        vec3 limit=mix(vec3(.29,.24,.18),vec3(2.1),smoothstep(.05,.66,r.y));
        room=mix(room,min(room,limit),below);
        env=(bottle?.57:.11)*env+room*mix(.57,.75,night)*(1.-.42*below);
      }
      if(hand&&inRoom)env*=mix(vec3(1.3,1.26,1.31),vec3(.73,.54,.38),night);
      vec2 uv=gl_FragCoord.xy/viewport;
      if(mode==0&&m==15.&&!floorReflection&&!porchReflection){
        vec2 delta=1./vec2(textureSize(mirrorMap,0));
        vec2 wave=texture(soilN,p.zy*.31).xy-.5;
        vec2 q=uv+wave*.0018+vec2(sin(p.z*3.4),cos(p.y*4.2))*.00068;
        float edge=min(halfDim.y-abs(local.y),halfDim.z-abs(local.z));
        float wear=1.-smoothstep(.0,.16,edge);
        float spot=smoothstep(.48,.7,texture(soil,p.zy*3.8).r+wear*.12);
        float patina=.07+.27*spot+.23*wear;
        vec3 clear=texture(mirrorMap,q).rgb;
        vec3 scuffed=.25*(texture(mirrorMap,q+delta).rgb+texture(mirrorMap,q-delta).rgb+
          texture(mirrorMap,q+delta*vec2(-1.,1.)).rgb+texture(mirrorMap,q+delta*vec2(1.,-1.)).rgb);
        env=mix(clear,scuffed,patina);
        col=mix(col,env*vec3(.72,.79,.75),.92-spot*(.055+.41*wear));
      }else if(mode==0&&m==7.&&geom.y>.95&&abs(p.y-2.045)<.003&&eye.y>2.046){
        vec2 smear=vec2(.0016,.037)*rough*rough*(1.7+nv);
        vec2 ref=uv+bump*vec2(.061,.119);
        env=.30*texture(counterMap,ref).rgb+.23*(texture(counterMap,ref+smear).rgb+
          texture(counterMap,ref-smear).rgb)+.12*(texture(counterMap,ref+2.2*smear).rgb+
          texture(counterMap,ref-2.2*smear).rgb);
        vec2 t=p.xz;
        float baseDist=min(length(t-vec2(2.50,5.25))-.081,length(t-vec2(2.54,5.533))-.044);
        vec2 cup=t-vec2(2.682,5.388);
        baseDist=min(baseDist,length(cup)-.033);
        float coin=min(min(length(t-vec2(2.70,5.308))-.015,length(t-vec2(2.727,5.267))-.014),
          length(t-vec2(2.666,5.278))-.013);
        baseDist=min(baseDist,length(t-vec2(2.213,5.053))-.042);
        float contact=(.18+.82*smoothstep(-.003,.023,baseDist))*(.2+.8*smoothstep(-.0003,.005,coin));
        vec2 ray=vec2(dot(cup,vec2(.797,.604)),dot(cup,vec2(-.604,.797)));
        float shade=length((ray-vec2(.036,0.))*vec2(12.,26.));
        float caustic=abs(length((ray-vec2(.037,0.))*vec2(.6,1.))-.029);
        col*=mix(.54,.79,night)*mix(.31,1.,smoothstep(.69,1.26,shade));
        col+=vec3(.056,.022,.005)*night*(1.-smoothstep(.0002,.011,caustic))*smoothstep(.036,.085,ray.x);
        col+=env*(.084+grazing*.39)*(1.-rough)*(.62+.64*nv);
        // The cloth cuts off the last sliver of reflected light at its hem.
        float linen=min(abs(p.z-6.414)-.14,abs(p.z-8.976)-.103);
        col*=1.-.39*smoothstep(2.54,2.66,p.x)*(1.-smoothstep(.0,.023,linen));
        col*=contact;
      }else{
        col+=env*mix(f0,vec3(1.),grazing)*(1.-rough*.73);
      }
    }
    col+=vec3(1.,.48,.14)*flash*(base+.2)*2.7/(1.+dot(eye-p,eye-p));
    if(glass){
      float a=pane?.13+.61*grazing:.038+.43*grazing;
      if(pane){
        vec2 streaks=vec2(p.x+p.z,p.y);
        float spots=smoothstep(.43,.67,texture(soil,streaks*1.8).r);
        float runs=smoothstep(.19,.48,texture(wood,streaks.yx*vec2(.53,1.65)).r);
        float grime=spots*runs;
        col=col*.25+mix(vec3(.058,.045,.032),vec3(.008),night)*grime;
        if(!inRoom||eye.z<0.||eye.x>12.8){
          vec3 sky=environment(normalize(r+.016*(texture(soilN,streaks*.38).rgb-.5)));
          float awning=p.y<4.9?1.-smoothstep(1.72,4.65,p.y):1.;
          float border=1.-smoothstep(.0,.16,min(halfDim.y-abs(local.y),
            max(halfDim.x,halfDim.z)-max(abs(local.x),abs(local.z))));
          col*=.66+.16*awning;
          col+=sky*vec3(.07,.087,.108)*(.26+.62*grazing)*(.28+.72*awning);
          col+=vec3(.047,.037,.023)*border*spots;
          a+=.14*(1.-night)+.09*border;
        }
        a+=.16*grime;
        if(porchReflection&&abs(p.z)<.01){
          vec2 ref=gl_FragCoord.xy/viewport+.008*(texture(soilN,streaks*.44).rg-.5);
          vec3 porch=texture(mirrorMap,ref).rgb;
          col+=porch*vec3(.094,.106,.119)*(1.-.54*grime);
          a+=.09;
        }
      }
      result=vec4(col+vec3(.034,.028,.018)*a,a);return;
    }
    if(!hand&&inside){
      if(p.x>2.72&&p.x<2.92&&p.y<1.985&&p.z>4.15&&p.z<10.15){
        // The projecting nosing shades the moulding and fluted capitals.
        col*=.54+.46*smoothstep(.0,.205,1.985-p.y);
      }
      if(m==10.&&p.y<1.&&p.x>2.72&&p.x<3.66){
        float z=min(min(abs(p.z-4.),abs(p.z-6.4)),min(abs(p.z-7.6),abs(p.z-10.05)));
        col*=.12+.88*smoothstep(.071,.203,length(vec2(p.x-3.198,z)));
      }
      float range=min(13.,length(eye-p));
      // Beer attenuation in the room. The same extinction term integrates
      // in-scattered light along the unobstructed part of the view ray.
      float transmission=exp(-range*mix(.013,.008,night));
      col=mix(mix(vec3(.067,.072,.084),vec3(.074,.04,.022),night),col,transmission);
      if(night<.5&&range>1.&&eye.z>0.&&eye.x<12.8){
        float dust=0.;
        float offset=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837)))+dustPhase);
        float towardSun=max(0.,dot(-v,sun));
        float scatter=.86+1.7*towardSun*towardSun*towardSun;
        // Density varies slowly. Sample it once for each half of the path.
        vec3 nearPoint=eye-v*(.25*range),farPoint=eye-v*(.75*range);
        vec2 drift=vec2(.009,-.004)*seconds;
        float nearDust=.68+.58*textureLod(soil,(nearPoint.xz+nearPoint.yy*.46)*.21+drift,2.).r;
        float farDust=.68+.58*textureLod(soil,(farPoint.xz+farPoint.yy*.46)*.21+drift,2.).r;
        for(int j=0;j<14;j++){
          vec3 sampleAt=eye-v*(range*(float(j)+offset)/14.);
          vec3 s=sunlight(sampleAt)*.5+.5;
          dust+=texture(shades,s)*(j<7?nearDust:farDust);
        }
        col+=vec3(1.,.79,.51)*(dust*scatter/14.)*(1.-transmission)*(floorReflection?4.1:1.45);
      }
    }
    if(!hand&&bore.w>.5&&night<.5&&eye.z>0.&&eye.z<8.){
      // Closest approach of the view ray to the sun ray through the cut.
      // A depth comparison clips the shaft where other geometry intervenes.
      vec3 w=eye-bore.xyz;
      float b=dot(v,sun);
      float t=clamp((dot(v,w)-b*dot(sun,w))/max(.001,1.-b*b),0.,length(p-eye));
      vec3 at=eye-t*v;
      float along=clamp(dot(bore.xyz-at,sun),.09,4.);
      float width=.034+.009*along;
      float dist=length(at-bore.xyz+along*sun);
      if(dist<width*2.){
        float density=.45+texture(soil,at.xy*.96+seconds*vec2(-.08,.063)).r;
        float visibility=texture(shades,sunlight(bore.xyz-along*sun)*.5+.5);
        col+=vec3(.39,.27,.14)*density*visibility*exp(-dist*dist/(width*width)-.59*along);
      }
    }
    if(!hand&&impact.w<1.65){
      // Clip a short-lived dust cloud at the first opaque receiver.
      float t=impact.w;
      vec3 center=impact.xyz+vec3(.07,.33,-.09)*t;
      float radius=.15+.42*sqrt(t);
      vec3 ray=eye-center;
      float dist=clamp(dot(ray,v),0.,length(eye-p));
      vec3 offset=(ray-v*dist)/radius;
      float density=max(0.,1.-dot(offset,offset));
      if(density>0.){
        float fibre=texture(soil,offset.xy*.69+offset.z*.42-vec2(.16,.38)*t).r;
        float beam=texture(shades,sunlight(eye-v*dist)*.5+.5);
        float extinction=density*density*(.45+fibre)*exp(-2.5*t)*(1.-smoothstep(1.,1.65,t));
        vec3 scattered=vec3(.37,.185,.065)*(.36+beam*2.1)*(1.-.68*night);
        col=mix(col,scattered,extinction*.65);
      }
    }
    float haze=hand?0.:smoothstep(25.,117.,length(p-eye));
    vec3 horizon=mix(vec3(.64,.59,.53),vec3(.019,.035,.072),night);
    if(haze>.02){
      vec3 sky=environment(-v)*mix(vec3(1.238,1.215,1.15),vec3(.63,.71,.83),night);
      horizon=mix(horizon,sky,smoothstep(.07,.98,haze));
    }
    result=vec4(mix(col,horizon,haze),1.);
  }`;
