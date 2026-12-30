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
  vec3 sunlight(vec3 p){
    vec2 xz=p.xz-solar.xz*(p.y/solar.y);
    return vec3((xz.x+1.)/22.,(xz.y-16.)/24.,.88-p.y*.155);
  }`;
if(typeof module!=='undefined')module.exports={lampField};

const surfaceShader=`#version 300 es
  precision highp float;
  precision highp sampler2DShadow;
  precision highp int;
  in vec3 world,normal,local,halfDim;
  flat in vec4 surface;
  flat in float key;
  uniform vec3 eye;
  uniform sampler2D wood,soil,deck,woodN,soilN,deckN,woodR,soilR,deckR,pano;
  uniform sampler2D mirrorMap,counterMap;
  uniform sampler2DShadow shades,lanterns;
  uniform vec4 lamps[2];
  uniform highp sampler3D field;
  uniform float flash,night;
  uniform vec2 viewport;
  uniform int mode;
  out vec4 result;
  ${sunProjection}
  float sunlit(vec3 p,vec3 n){
    vec3 s=sunlight(p+n*.014)*.5+.5;
    if(any(greaterThan(abs(s.xy-.5),vec2(.499))))return 1.;
    s.z-=.00055+.0009*(1.-abs(n.y));
    vec2 d=vec2(.78/float(textureSize(shades,0).x),0.);
    return .25*(texture(shades,s+vec3(d.xy,0))+texture(shades,s-vec3(d.xy,0))+
                texture(shades,s+vec3(d.yx,0))+texture(shades,s-vec3(d.yx,0)));
  }

  // The two counter lamps each own six perspective tiles in one depth atlas.
  float lampShadow(vec3 delta,int lamp){
    vec3 a=abs(delta);
    int i=a.x>a.y&&a.x>a.z?0:a.y>a.z?1:2;
    float z=a[i];
    if(z<.115||z>5.)return 1.;
    vec2 xy=i==0?delta.yz:i==1?delta.zx:delta.xy;
    vec2 tile=vec2(float(i),float(2*lamp)+(delta[i]<0.?1.:0.));
    vec2 uv=(tile+clamp(xy*(.5/z)+.5,.002,.998))/vec2(3.,4.);
    float depth=(1.-.11/(z-.005))*(5./4.89);
    vec2 penumbra=vec2(.00064,.00048)*smoothstep(.18,.78,z);
    vec3 q=vec3(uv,depth-.0008);
    return .25*(texture(lanterns,q+vec3(penumbra,0))+texture(lanterns,q-vec3(penumbra,0))+
      texture(lanterns,q+vec3(penumbra.x,-penumbra.y,0))+texture(lanterns,q+vec3(-penumbra.x,penumbra.y,0)));
  }
  vec3 environment(vec3 r){
    vec2 uv=vec2(atan(r.x,r.z)*.159155+.4,.5-asin(clamp(r.y,-1.,1.))*.31831);
    vec3 sky=textureLod(pano,uv,2.5).rgb;
    return sky*sky*mix(vec3(1.05,1.07,1.13),vec3(.035,.065,.14),night);
  }
  float sat(float x){return clamp(x,0.,1.);}
  float pow5(float x){float y=x*x;return x*y*y;}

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
  vec3 label(vec3 p,vec3 c){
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
  void main(){
    vec3 p=world,geom=normalize(normal),n=geom,v=normalize(eye-p);
    float m=surface.a;
    bool hand=mode==2;

    bool inside=hand||all(greaterThan(p,vec3(-.03,.45,-.03)))&&all(lessThan(p,vec3(12.83,8.4,21.98)));
    bool leaf=m==20.||m==18.;
    bool metal=m==2.||m==15., bottle=m==16.||m==17.;
    bool pane=m==4.,glass=m==8.||pane;
    if(m==3.){result=vec4(vec3(10.,4.2,.82)*(.45+night),1.);return;}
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
      vec2 uv=floorboard?vec2(st.y*.59+key,st.x*.52+floor(key*8.)*.106):st.yx*vec2(1.21,.79)+vec2(key,key*.67);
      vec3 grain=floorboard?texture(deck,uv).rgb:texture(wood,uv).rgb;
      vec2 detail=floorboard?texture(deckN,uv).rg:texture(woodN,uv).rg;
      float gloss=floorboard?texture(deckR,uv).r:texture(woodR,uv).r;
      float dirt=texture(soil,st*1.35+key).r;
      float modulation=clamp(pow(grain.r,2.2)/(floorboard?.139:.054),.19,2.12);
      c*=mix(1.,modulation,floorboard?.4:.51)*(.79+.36*key);
      bump=(detail.yx-.5)*vec2(-1.,1.)*(floorboard?1.22:.86);
      rough=clamp(gloss+.154,.24,.75);
      vec3 e=h-abs(local);
      float bevel=max(min(e.x,e.y),min(max(e.x,e.y),e.z));
      float edge=1.-smoothstep(.0,.011,bevel);
      if(m==7.){
        rough=.066+.42*gloss+.08*dirt;bump*=.21;
        if(n.y>.91){
          float d=min(abs(length(p.xz-vec2(2.731,5.482))-.042),abs(length(p.xz-vec2(2.599,5.046))-.037));
          float ring=(1.-smoothstep(.0009,.0038,d))*smoothstep(.32,.57,texture(soil,p.xz*5.).r);
          float mark=ring+.32*smoothstep(.58,.78,texture(soil,st*vec2(.8,6.)).r);
          c=mix(c,vec3(.54,.29,.13),.26*mark);rough+=.34*mark;bump.x+=mark*.04;
        }
      }else if(floorboard){
        float nails=length(vec2(abs(st.x)-width+.035,abs(st.y)-max(h.x,h.z)+.025));
        c*=.68+.52*dirt;
        c=mix(vec3(.033,.024,.017),c,smoothstep(.003,.006,nails));
        rough=.17+.71*gloss;
      }else if(m==9.||board){
        float wear=smoothstep(.52,.83,1.-dirt+edge*.22);
        c=mix(c,vec3(.31,.153,.065),wear*(interior?.22:.57));
        c*=.77+.45*dirt;
        if(board){
          float nail=length(vec2(st.x,mod(band+.61,1.34)-.67));
          c*=.16+.84*smoothstep(.002,.006,nail);
          if(band<.12||abs(band-1.05)<.036)c*=.56;
          if(interior&&band>1.12){
            float motif=sin((p.x+p.z)*19.)*sin(p.y*24.);
            c*=.9-.21*smoothstep(.68,1.,motif);
          }
        }
      }
      if(board||floorboard){
        float seam=width-abs(st.x);
        c*=.35+.65*smoothstep(.0,.0055,seam);
        bump.x+=sign(st.x)*.43*(1.-smoothstep(.0,.006,seam));
      }
    }else if(m==6.){
      vec2 uv=p.xz*.235;
      vec3 earth=texture(soil,uv).rgb;
      float lane=p.z+6.8+sin(p.x*.27)*.28-sin(p.x*.93)*.064;
      float rut=min(abs(abs(lane)-.76),abs(abs(lane-.48)-.76));
      float dry=smoothstep(.022,.165,rut);
      c=earth*earth*vec3(.92,.75,.6)*(.46+.54*dry)*(.51+texture(soil,uv*.26).r);
      bump=(texture(soilN,uv).rg-.5)*vec2(1.52,-1.52);
      rough=mix(.38,texture(soilR,uv).r,dry);
    }else if(metal){
      float pit=texture(soil,(p.xy+p.z*vec2(.51,.73))*5.3).r;
      c*=.49+.96*pit;
      rough=m==15.?.12:(c.x>.32?.125:.25)+.16*pit;
    }else if(bottle||m==5.||glass){rough=.14;}
    else if(m==14.)c=label(local,c);
    else if(m==12.)c*=.62+.68*texture(soil,p.xz).r;
    else if(leaf){
      c*=.59+.75*texture(wood,p.xy).r;
    }else if(m==0.)c*=.79+.44*texture(soil,(p.xy+p.z)*3.1).r;
    vec3 slope=tx*bump.x+ty*bump.y;
    n=normalize(n+slope-geom*dot(geom,slope));
    vec3 r=reflect(-v,n);
    float nv=sat(dot(n,v)),grazing=pow5(1.-nv);
    vec3 f0=m==15.?c*.025:metal?c:vec3(bottle?.065:.036);
    vec3 base=metal?c*.14:bottle?c*.44:glass?vec3(0.):c;
    vec3 sun=normalize(solar);
    float windowLight=exp(-max(0.,min(p.z,12.8-p.x))*.54);
    vec3 ambient=inside?vec3(.198,.151,.115)+vec3(.27,.33,.47)*windowLight:vec3(.38,.44,.56)*(.73+.27*n.y);
    if(hand)ambient=vec3(.37,.31,.25);
    ambient=mix(ambient,inside?vec3(.044,.029,.025):vec3(.036,.052,.092),night);
    vec3 col=base*ambient;
    if(night<.5&&(leaf||dot(n,sun)>0.)){
      float vis=hand?.23:sunlit(p,geom);
      vec3 lit=leaf?base*(.32+.73*sat(dot(n,sun))):direct(n,v,sun,base,f0,rough,.038);
      col+=vec3(3.34,2.84,2.32)*lit*vis;
    }
    if(inside||hand){
      vec3 point=hand?eye:world;
      vec3 lampLight=vec3(1.,.515,.209)*mix(.18,.73,night);
      vec4 incoming=texture(field,point/(vec3(textureSize(field,0))*.16));
      vec3 moment=incoming.xyz*2.-1.;
      float strength=sat(length(moment));
      vec3 source=hand?normalize(vec3(-.5,.84,-.35)):moment/max(.002,strength);
      vec3 approx=direct(n,v,source,base,f0,rough,.093)*strength;
      col+=lampLight*(4.*incoming.a*incoming.a)*(approx+base*(vec3(.17,.11,.065)+.3*(1.-strength)));
      for(int i=0;i<2;i++){
        vec3 delta=lamps[i].xyz-point;
        float d=dot(delta,delta);
        if(d>=24.)continue;
        vec3 l=delta*inversesqrt(max(.0001,d));
        if(hand)l=normalize(vec3(-.5,.84,-.35));
        float power=lamps[i].w*(1.-smoothstep(14.,24.,d))/(.145+1.1*d+.109*d*d);
        float shadow=!hand?lampShadow(-delta+geom*.006,i):1.;
        // Warm diffuse fill approximates light reflected by the woodwork.
        vec3 bounce=base*vec3(.19,.103,.062)*(.68+.26*n.y);
        vec3 spec=direct(n,v,l,base,f0,rough,.025+.065/(1.+d*6.));
        col+=lampLight*power*(spec*mix(.09,1.,shadow)+bounce);
      }
    }
    if(metal||bottle||glass||m==7.){
      vec3 env=environment(r);
      if(inside&&!pane){
        float stripe=smoothstep(.976,1.,sin(r.x*13.+r.z*8.));
        env=mix(vec3(.038,.018,.01),vec3(.23,.094,.026),sat(r.y))+
            vec3(.59,.39,.2)*stripe*smoothstep(.02,.19,r.y);
      }
      vec2 uv=gl_FragCoord.xy/viewport;
      if(mode==0&&m==15.){
        vec2 delta=1./vec2(textureSize(mirrorMap,0));
        env=.25*(texture(mirrorMap,uv+delta).rgb+texture(mirrorMap,uv-delta).rgb+
          texture(mirrorMap,uv+delta*vec2(-1.,1.)).rgb+texture(mirrorMap,uv+delta*vec2(1.,-1.)).rgb);
        col=mix(col,env*vec3(.59,.54,.42),.84);
      }else if(mode==0&&m==7.&&geom.y>.95&&eye.y>2.046){
        env=texture(counterMap,uv+bump*.043).rgb;
        col+=env*(.052+grazing*.43)*(1.-rough);
      }else{
        col+=env*mix(f0,vec3(1.),grazing)*(1.-rough*.73);
      }
    }
    col+=vec3(1.,.48,.14)*flash*(base+.2)*2.7/(1.+dot(eye-p,eye-p));
    if(glass){
      float a=pane?.13+.61*grazing:.038+.43*grazing;
      if(pane)col*=.25;
      result=vec4(col+vec3(.034,.028,.018)*a,a);return;
    }
    if(!hand&&inside){
      float range=min(13.,length(eye-p));
      col+=mix(vec3(.044,.043,.046),vec3(.035,.018,.009),night)*(1.-exp(-range*.031));
      if(night<.5&&range>1.&&eye.z>0.&&eye.x<12.8){
        float dust=0.;
        float offset=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        for(int j=0;j<14;j++){
          vec3 sampleAt=eye-v*(range*(float(j)+offset)/14.);
          vec3 s=sunlight(sampleAt)*.5+.5;
          dust+=texture(shades,s);
        }
        col+=vec3(3.34,2.84,2.32)*dust*range*.00029;
      }
    }
    float haze=hand?0.:smoothstep(15.,63.,length(p-eye));
    result=vec4(mix(col,mix(vec3(.74,.68,.59),vec3(.019,.035,.072),night),haze),1.);
  }`;
