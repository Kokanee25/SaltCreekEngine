// Small, fixed dressing on the existing Occidental cabinet. These pieces
// share the room's instance buffers, but never enter the simulation grid.
const Backbar=(()=>{
  function build(){
    const pieces=[],lights=[];
    const brass=[.52,.27,.074],bronze=[.24,.104,.031],wood=[.095,.039,.012];
    const glass=[[.017,.045,.014],[.083,.027,.008],[.021,.039,.046],[.046,.066,.021]];
    function add(type,x,y,z,r,h,d,tint,mat,axis=0){
      const c=[x,y,z],size=[r,h,d],k=Math.SQRT1_2;
      const q=axis===1?[-k,0,0,k]:axis===2?[0,0,k,k]:[0,0,0,1];
      const record=new Float32Array([...c,type,...size,42001+pieces.length,...q,...tint,mat]);
      const bounds=axis===1?[r,d,h]:axis===2?[h,r,d]:size;
      pieces.push({c,h:size,size:bounds,type,mat,record,dressing:true});
    }
    function bottle(x,z,H,i){
      const y=1.941,r=.037+.004*(i%4),tint=glass[i%4],h=H*.61;
      add(1,x,y+h/2,z,r,h/2,r,tint,16);
      add(2,x,y+h,z,r,.052,r,tint,16);
      add(1,x,y+(h+H)/2,z,r*.39,(H-h)/2,r*.39,tint,16);
      add(1,x,y+H-.007,z,r*.48,.009,r*.48,i%3?bronze:brass,2);
      add(1,x,y+H+.008,z,r*.32,.007,r*.32,wood,1);
      if(i%5!==2)add(1,x,y+h*.49,z,r+.0009,.034+i%3*.007,r+.0009,
        i%4===1?[.22,.045,.015]:[.45,.32,.16],14);
    }
    // Leave gaps for the register, the original stock, and the lamp stands.
    const stock=[[3.11,.27],[3.23,.32],[3.58,.25],[3.73,.31],[3.85,.24],
      [4.89,.31],[5.02,.24],[5.15,.34],[5.49,.28],[5.62,.32],[5.8,.27],
      [6.78,.29],[7.11,.33],[7.27,.3],[7.4,.21],[7.55,.29],[8.7,.31],[8.84,.26],
      [9.18,.28],[9.33,.31],[9.65,.27],[10.35,.24],[10.47,.32],[10.6,.29]];
    stock.forEach(([z,H],i)=>bottle(.289+.048*((i*7)%5),z,H,i));
    for(const z of [3.15,5.65,8.15,10.65]){
      // Rounded rail on little standards in front of the stock.
      add(1,.641,2.008,z,.008,1.211,.008,brass,2,1);
      for(const dz of [-1.16,-.48,.48,1.16]){
        add(1,.641,1.977,z+dz,.008,.036,.008,bronze,2);
        add(2,.641,2.008,z+dz,.013,.013,.013,brass,2);
      }
    }
    // Oil sconces at the pilasters, with reflectors and pierced galleries.
    // Treat each flame as a local contribution to the packed incident field.
    for(const [z,y] of [[2.02,2.62],[4.397,2.43],[6.903,2.62],[9.40,2.43],[11.82,2.62]]){
      const x=.824;
      add(1,.66,y-.173,z,.014,.164,.014,bronze,2,2);
      add(2,.562,y-.09,z,.041,.161,.069,bronze,2);
      add(1,.617,y+.016,z,.106,.009,.106,bronze,2,2);
      add(1,x,y-.139,z,.021,.046,.021,bronze,2);
      add(2,x,y-.104,z,.079,.045,.079,bronze,2);
      add(1,x,y-.103,z,.08,.004,.08,brass,2);
      add(1,x,y-.059,z,.038,.028,.038,bronze,2);
      add(1,x,y-.038,z,.054,.004,.054,brass,2);
      add(2,x,y,z,.018,.042,.018,[1.,.59,.18],3);
      add(2,x,y+.015,z,.059,.074,.059,[.09,.062,.031],8);
      add(1,x,y+.108,z,.034,.056,.034,[.08,.058,.028],8);
      add(1,x,y+.165,z,.036,.002,.036,bronze,2);
      // Small wall wicks should accent the pilasters without filling
      // the entire working shelf like a second row of counter lamps.
      lights.push(x,y,z,.135);
    }
    return {pieces,lights};
  }

  // Column-major world-to-view bases matching the OpenGL cube lookup order.
  // Include an explicit up vector for both vertical faces.
  const faces=[
    [0,0,1, 0,-1,0, -1,0,0], [0,0,-1, 0,-1,0, 1,0,0],
    [1,0,0, 0,0,1, 0,1,0], [1,0,0, 0,0,-1, 0,-1,0],
    [1,0,0, 0,-1,0, 0,0,1], [-1,0,0, 0,-1,0, 0,0,-1]
  ];
  const center=[2.59,2.235,5.39];
  function probe(gl){
    const side=128,tex=gl.TEXTURE_CUBE_MAP,format=gl.getExtension('EXT_color_buffer_float')?gl.RGBA16F:gl.RGBA8;
    const fb=gl.createFramebuffer(),z=gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.bindRenderbuffer(gl.RENDERBUFFER,z);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,side,side);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,z);
    gl.activeTexture(gl.TEXTURE5);
    const maps=[0,1].map(()=>{
      const map=gl.createTexture();gl.bindTexture(tex,map);
      gl.texStorage2D(tex,8,format,side,side);
      gl.texParameteri(tex,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(tex,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R])
        gl.texParameteri(tex,k,gl.CLAMP_TO_EDGE);
      return map;
    });
    let front=0,ready=false,state='',next=0;
    return (key,near,draw)=>{
      if(key!==state){next=0;state=key;}
      if(near&&next<6){
        gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_CUBE_MAP_POSITIVE_X+next,maps[1-front],0);
        if(!next&&gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
          throw Error('Reflection capture unavailable');
        gl.viewport(0,0,side,side);
        draw(faces[next++]);
        // Only publish a complete set of faces, never half day and half night.
        if(next===6){
          front=1-front;ready=true;gl.activeTexture(gl.TEXTURE5);
          gl.bindTexture(tex,maps[front]);gl.generateMipmap(tex);
        }
      }
      gl.activeTexture(gl.TEXTURE5);gl.bindTexture(tex,maps[front]);
      return ready;
    };
  }
  return {build,faces,center,probe};
})();
if(typeof module!=='undefined')module.exports=Backbar;
