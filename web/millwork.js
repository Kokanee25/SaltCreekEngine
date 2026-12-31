// Joinery follows the exported six-metre bar and four mirrored cases.
// Half extents in metres. Keep the Rust fixtures as solid collision shells.
const Millwork=(()=>{
  function build(){
    const pieces=[];
    const oak=[.265,.112,.047],walnut=[.112,.036,.014],ebony=[.023,.013,.008];
    const gold=[.68,.418,.131],aged=[.32,.154,.046],iron=[.044,.049,.046];
    const enamel=[.017,.057,.055],linen=[.68,.569,.37];
    let seed=1882;
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const s=Math.SQRT1_2,along=[-s,0,0,s],front=[0,0,s,s],up=[0,0,0,1];
    const tilt=a=>[0,-Math.sin(a/2),0,Math.cos(a/2)];
    function put(type,x,y,z,a,b,d,color,mat,q,cast){
      const c=[x,y,z],h=[a,b,d],rad=Math.hypot(a,b,d);
      const record=new Float32Array([...c,type,...h,51000+pieces.length,...q,...color,mat]);
      pieces.push({c,h,size:q===up?h:[rad,rad,rad],record,type,mat,dressing:true,cast});
    }
    const box=(x,y,z,a,b,d,c=walnut,m=1,q=up,cast=false)=>put(0,x,y,z,a,b,d,c,m,q,cast);
    const tube=(x,y,z,r,h,c=aged,q=up,m=2,cast=false)=>put(1,x,y,z,r,h,r,c,m,q,cast);
    const bead=(x,y,z,r,c=gold)=>put(2,x,y,z,r,r,r,c,2,up,false);
    // Bar front. Raised panels sit between the flutes of the old stiles.
    for(let k=0;k<10;k++){
      const z=4.45+k*.6,mid=1.485;
      const burl=[.158+random()*.048,.055+random()*.019,.019];
      box(2.784,mid,z,.011,.316,.181,burl);
      for(const t of [-1,1]){
        box(2.794,mid,z+t*.194,.014,.341,.014,walnut);
        box(2.794,mid+t*.331,z,.014,.015,.183,walnut);
        tube(2.802,mid,z+t*.177,.006,.314,aged);
        tube(2.802,mid+t*.313,z,.006,.179,aged,along);
      }
      // Cast rosette on a turned, wall-mounted rail bracket.
      tube(2.814,1.127,z,.052,.021,aged,front);
      tube(2.838,1.127,z,.038,.005,gold,front);
      tube(2.893,1.127,z,.019,.052,aged,front);
      tube(2.957,1.134,z,.036,.024,gold,along);
      for(const t of [-1,1])tube(2.957,1.134,z+t*.024,.039,.004,aged,along);
      tube(2.819,mid,z,.064,.015,walnut,front,1);
      tube(2.836,mid,z,.048,.005,aged,front);
      tube(2.842,mid,z,.041,.004,enamel,front,0);
      bead(2.846,mid,z,.016);
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        bead(2.847,mid+Math.cos(a)*.03,z+Math.sin(a)*.03,.007,aged);
      }
    }
    for(const z of [4.15,10.15]){
      const t=z<5?-1:1;
      box(2.45,1.465,z+t*.018,.316,.427,.018,oak);
      box(2.45,1.465,z+t*.043,.265,.375,.009,walnut);
      box(2.45,1.465,z+t*.055,.239,.35,.007,oak);
      bead(2.957,1.134,z,.038);
    }
    for(let k=0;k<11;k++){
      const z=4.15+k*.6;
      for(const y of [1.206,1.789])tube(2.795,y,z,.048,.016,walnut);
      box(2.811,1.846,z,.027,.036,.066,walnut);
      tube(2.844,1.846,z,.023,.009,gold,front);
      bead(2.853,1.846,z,.012,aged);
    }
    box(2.817,1.907,7.15,.045,.018,3.035,walnut);
    box(2.852,1.924,7.15,.017,.008,3.046,aged,2);
    tube(2.887,1.973,7.15,.008,3.022,gold,along);
    box(2.802,1.01,7.15,.024,.055,3.04,ebony);
    tube(2.832,1.054,7.15,.012,3.025,aged,along);
    // Raised shelf lips, plate rails, dentils and turned capital blocks.
    for(const z of [3.15,5.65,8.15,10.65]){
      for(const y of [2.397,2.897]){
        box(.52,y-.027,z,.024,.019,1.237,walnut);
        tube(.544,y-.021,z,.009,1.24,gold,along);
        tube(.51,y+.039,z,.006,1.235,aged,along);
        for(const t of [-1.14,-.6,0,.6,1.14])tube(.51,y+.024,z+t,.009,.021,gold);
      }
      for(let i=0;i<13;i++){
        const at=z+(i-6)*.188;
        box(.615,3.655,at,.02,.043,.049,walnut);
        tube(.64,3.659,at,.014,.009,aged,front);
      }
      box(.6,3.596,z,.054,.012,1.25,aged,2);
      box(.591,3.812,z,.09,.028,1.25,walnut);
      tube(.671,3.832,z,.012,1.25,gold,along);
    }
    for(let i=0;i<=8;i++){
      const z=1.925+1.244*i;
      for(const [y,w,r,h] of [[2.011,.555,.071,.06],[2.087,.565,.063,.01],[3.371,.557,.066,.019],
        [3.429,.561,.084,.032],[3.485,.56,.102,.023],[3.52,.56,.118,.013]]){
        box(w,y,z,.053,h,r,h<.02?aged:walnut,h<.02?2:1);
      }
      for(const t of [-1,1]){
        tube(.581,2.734,z+t*.046,.017,.631,oak,up,1);
        tube(.585,2.74,z+t*.022,.006,.618,aged);
        tube(.621,3.431,z+t*.064,.026,.019,aged,front);
        bead(.64,3.431,z+t*.064,.013,walnut);
      }
      if(i%2)tube(.574,2.731,z,.024,.624,walnut,up,1);
    }
    // Reverse-painted glass fascia, a clock and the longhorn medallion.
    box(.438,4.04,6.9,.128,.24,4.982,walnut,1,up,true);
    box(.571,4.045,6.9,.017,.174,4.91,enamel,0);
    for(const y of [3.858,4.232]){
      box(.582,y,6.9,.048,.018,4.971,ebony);
      tube(.629,y,6.9,.011,4.972,gold,along);
    }
    box(.649,4.049,6.9,.062,.252,1.518,walnut,1,up,true);
    box(.716,4.05,6.9,.009,.219,1.491,enamel,26);
    for(const t of [-1,1]){
      tube(.725,4.05+t*.224,6.9,.012,1.489,gold,along);
      tube(.725,4.05,6.9+t*1.491,.012,.229,gold);
      for(const dz of [2.25,2.98,3.71,4.44]){
        const z=6.9+t*dz;
        box(.601,4.043,z,.015,.151,.337,enamel,32);
        tube(.613,4.043,z+t*.353,.012,.174,gold);
      }
      const z=6.9+t*1.818;
      for(const [x,r,h,c,m] of [[.578,.286,.064,walnut,1],[.655,.254,.045,aged,2],
        [.708,.226,.011,ebony,1],[.724,.212,.009,gold,2],[.737,.197,.007,linen,t===1?27:33]]){
        tube(x,4.056,z,r,h,c,front,m);
      }
      bead(.747,4.056,z,.013);
    }
    // A coffered canopy under the exposed joists. Pressed panels sit
    // within real timber ribs, with brass buttons at the intersections.
    for(let j=0;j<10;j++){
      const z=2.4+j;
      for(const x of [1.02,2.16,3.3]){
        box(x,4.532,z,.561,.014,.488,iron,28);
        for(const t of [-1,1])box(x,4.506,z+t*.441,.518,.014,.012,aged,2);
      }
      for(const x of [.45,1.59,2.73,3.87]){
        box(x,4.49,z,.036,.048,.5,walnut);
        tube(x,4.447,z,.012,.5,aged,along);
      }
    }
    for(let i=0;i<=10;i++){
      const z=1.9+i;
      box(2.16,4.473,z,1.777,.062,.039,walnut);
      box(2.16,4.41,z,1.79,.012,.054,oak);
      for(const x of [.45,1.59,2.73,3.87])bead(x,4.397,z,.032,aged);
    }
    box(.354,4.377,6.9,.203,.09,5.023,oak);
    box(.482,4.315,6.9,.153,.033,5.023,walnut);
    // Loose things at the customer edge are kept clear of both wicks.
    // Flush drawers below the mirror. Keep them behind the counter edge.
    for(let j=0;j<16;j++){
      const z=2.2125+j*.625;
      box(.659,1.422,z,.017,.42,.301,walnut);
      box(.681,1.366,z,.007,.289,.254,oak);
      box(.679,1.76,z,.008,.071,.259,oak);
      tube(.696,1.76,z,.022,.015,aged,front);
      bead(.722,1.76,z,.019);
      tube(.706,1.479,z+.209,.015,.065,aged);
    }
    function decanter(x,z,h,r,c){
      const base=2.06;
      tube(x,base+h*.27,z,r,h*.27,c,up,16,true);
      put(2,x,base+h*.54,z,r,h*.169,r,c,16,up,true);
      tube(x,base+h*.77,z,r*.36,h*.15,c,up,16,true);
      for(const y of [.05,.47,.52,.69,.906])
        tube(x,base+h*y,z,r*(y>.6?.462:1.045),.004,y===.47?gold:aged);
      put(2,x,base+h*.986,z,r*.62,h*.092,r*.62,linen,8,up,false);
    }
    for(const [x,z] of [[2.278,6.724],[2.32,8.142]]){
      tube(x,2.05,z,.221,.005,aged,up,2,true);
      tube(x,2.057,z,.208,.003,ebony,up,1);
      decanter(x-.057,z-.059,.32,.063,[.24,.051,.009]);
      decanter(x+.048,z+.075,.253,.054,[.019,.09,.062]);
    }
    // A folded newspaper, a small stack of cards, tobacco and matches.
    for(let i=0;i<4;i++)box(2.617+i*.001,2.046+i*.002,5.79,.148,.001,.119,linen,i===3?29:0,tilt(.178+i*.006));
    for(let i=0;i<3;i++)box(2.69+.011*i,2.046+i*.001,4.852-.038*i,.051,.00049,.035,linen,30+i*.25,tilt(.28-i*.26));
    for(const [x,z] of [[2.42,4.698],[2.532,7.56]]){
      tube(x,2.057,z,.081,.012,aged,up,2,true);
      tube(x,2.07,z,.072,.003,ebony,up,0);
      tube(x,2.075,z,.063,.004,[.084,.066,.054],up,0);
      tube(x,2.087,z,.009,.064,walnut,along,1);
      tube(x,2.087,z+.065,.009,.005,[.231,.196,.158],along,0);
      box(x+.117,2.056,z+.036,.027,.011,.04,linen,31,tilt(.57),true);
    }
    // Flush cast-iron heating grilles next to the rail, litter in the seams.
    for(const z of [5.96,9.16]){
      box(3.406,.953,z,.158,.003,.308,aged,2);
      box(3.406,.957,z,.145,.002,.299,iron,0);
      for(let i=-12;i<=12;i++)box(3.406,.962,z+i*.023,.138,.004,.005,aged,2);
      for(const t of [-1,1])box(3.406+t*.068,.964,z,.006,.004,.299,iron,2);
    }
    for(let i=0;i<30;i++){
      const x=2.875+random()*.415,z=4.27+random()*5.7;
      if(Math.abs(z-5.96)<.36||Math.abs(z-9.16)<.36)continue;
      box(x,.952,z,.004,.001,.004+random()*.022,random()>.5?oak:ebony,0,tilt(random()*3.14));
    }
    return pieces;
  }
  // Print once at startup. Both sheets share a texture array with the
  // roughness map so the main program still fits 16 fragment samplers.
  function sheets(){
    const paper='#e2c795',gold='#edbd65',green='#163932',red='#7b241a',ink='#271914';
    function canvas(){
      const page=document.createElement('canvas');
      page.width=page.height=1024;
      return page.getContext('2d');
    }
    const signs=canvas(),print=canvas();
    let c=signs;
    function rect(x,y,w,h,color,line=0){
      c.lineWidth=line||1;c.fillStyle=c.strokeStyle=color;
      if(line)c.strokeRect(x,y,w,h);else c.fillRect(x,y,w,h);
    }
    function oval(x,y,a,b,color,line=0){
      c.beginPath();c.ellipse(x,y,a,b,0,0,2*Math.PI);c.lineWidth=line||1;
      c.fillStyle=c.strokeStyle=color;if(line)c.stroke();else c.fill();
    }
    function text(word,x,y,size,width,color=ink,font='Georgia'){
      c.fillStyle=color;c.font='bold '+size+'px '+font+',serif';
      c.textAlign='center';c.textBaseline='middle';c.fillText(word,x,y,width);
    }
    function petals(x,y,r,n,tint){
      c.save();c.translate(x,y);
      for(let j=0;j<n;j++){
        c.rotate(2*Math.PI/n);oval(r*.53,0,r*.45,r*.118,tint,2);
      }
      oval(0,0,r*.19,r*.19,tint);c.restore();
    }
    rect(0,0,1024,160,green);
    for(const d of [5,11,17])rect(d,d,1024-2*d,160-2*d,gold,d===11?3:1);
    for(const x of [77,947]){
      petals(x,80,50,14,gold);oval(x,80,53,53,gold,2);
      for(const y of [29,131])for(const s of [-1,1])oval(x+45*s,y,6,6,gold);
    }
    text('O C C I D E N T A L',514,96,106,717,'#0b0d0b');
    text('O C C I D E N T A L',510,91,106,717,gold);
    text('T H E',512,32,23,124,paper);
    for(const x of [235,569])rect(x,30,220,1,gold);
    // Clock and cattle brand, two circular porcelain inserts.
    rect(0,256,256,256,paper);
    for(const r of [95,116,121])oval(128,384,r,r,ink,2);
    const numbers='XII I II III IV V VI VII VIII IX X XI'.split(' ');
    for(let i=0;i<60;i++){
      const a=i*Math.PI/30;
      oval(128+106*Math.sin(a),384-106*Math.cos(a),i%5?1:3,i%5?1:3,ink);
      if(i%5===0)text(numbers[i/5],128+78*Math.sin(a),384-78*Math.cos(a),23,43);
    }
    for(const [angle,length] of [[-1.1,61],[1.42,94]]){
      c.save();c.translate(128,384);c.rotate(angle);
      rect(-3,-length,6,length+18,ink);oval(0,-length*.66,7,10,ink);c.restore();
    }
    rect(256,256,256,256,green);
    for(const a of [101,106,119])oval(384,384,a,a,gold,2);
    c.fillStyle=gold;
    c.fill(new Path2D('M300 340 Q323 368 357 356 L372 349 L397 349 L413 356 Q448 368 468 340 Q457 378 415 378 L404 405 L393 443 L375 443 L364 405 L353 378 Q311 378 300 340Z'));
    for(const x of [365,403])oval(x,384,5,8,green);
    text('S A L T   C R E E K',384,321,15,130,gold);
    // Repeated fan-light and embossed tin ceiling rosette.
    rect(512,256,512,256,green);
    for(let i=0;i<15;i++){
      c.save();c.translate(768,493);c.rotate((i-7)*.211);
      oval(0,-109,18,102,i%2?gold:'#b67535',6);c.restore();
    }
    oval(768,493,66,66,gold,8);
    rect(525,269,486,230,gold,5);
    rect(0,512,512,512,'#645d4c');
    for(const d of [12,24,42])rect(d,512+d,512-2*d,512-2*d,'#bfa574',5);
    for(const x of [99,413])for(const y of [611,925])petals(x,y,48,12,paper);
    for(const r of [142,153,169,182])oval(256,768,r,r,'#c7bda5',7);
    petals(256,768,135,22,paper);petals(256,768,69,10,paper);
    for(const [i,brand] of ['BITTERS','BOURBON','RYE','GIN','RUM','BRANDY'].entries()){
      const x=512+i%2*256,y=512+Math.floor(i/2)*168;
      const accent=[red,ink,green,'#343c53',red,ink][i];
      rect(x,y,256,168,paper);
      for(const edge of [6,11,17])rect(x+edge,y+edge,256-edge*2,168-edge*2,accent,2);
      oval(x+128,y+84,106,45,accent);
      text(brand,x+128,y+85,46,182,paper);
      text(['O L D   T R A I L','F I N E S T','S A L T   C R E E K'][i%3],x+128,y+30,14,167);
      text('✦    P R I V A T E   S T O C K    ✦',x+128,y+139,12,196);
    }
    c=print;
    rect(0,0,1024,1024,paper);
    // Folded broadsheet. Type, rules, an engraving and column texture.
    text('The Salt Creek Clarion',256,61,52,470);
    text('S A L T   C R E E K      ✦      1 8 8 2      ✦      F I V E   C E N T S',256,104,13,460);
    for(const y of [22,88,118,124,191,606])rect(18,y,476,2,ink);
    text('THE STAGE ARRIVES',256,161,41,467);
    for(let i=0;i<3;i++){
      const x=22+i*160;
      rect(x-5,201,1,399,ink);
      for(let j=0;j<54;j++){
        if(i===0&&j<24)continue;
        for(let k=0;k<8;k++){
          const w=(j%12===0?9:14)+Math.sin(j*4+i+k*38)*2;
          rect(x+18*k,205+j*7.3,w,2.9,'#5d4931');
        }
      }
    }
    rect(26,209,134,158,ink,3);
    text('HOTEL',93,305,31,119);text('Rooms & Board',93,340,16,116);petals(93,254,34,10,ink);
    for(let i=0;i<3;i++){
      const x=512+i*168,suit=['♥','♠','♦'][i],color=i===1?ink:red;
      rect(x+4,4,160,248,'#f1deb6');rect(x+8,8,152,240,color,2);
      text(['A','7','K'][i],x+30,35,36,36,color);
      text(suit,x+84,130,109,116,color);
      text(suit,x+138,224,34,30,color);
    }
    rect(512,256,256,384,red);rect(525,269,230,358,paper,7);
    text('PRAIRIE',640,330,44,200,paper);petals(640,450,82,16,paper);
    text('MATCHES',640,567,38,190,paper);
    return [signs.canvas,print.canvas];
  }
  // One shared turned shell for the four vessels. The hollow mouth
  // has its own inner normals and a rolled lip. Profile is in mm.
  function brassShell(){
    const contour=[[0,0],[0,87],[3,91],[8,92],[11,85],[16,84],[26,108],
      [42,124],[67,135],[87,137],[101,134],[114,126],[126,112],[135,89],
      [139,82],[142,87],[147,87],[150,79],[163,78],[182,92],[198,115],
      [201,120],[206,121],[210,119],[211,114],[207,109],[203,110],
      [185,85],[166,72],[143,71],[116,90],[79,106],[45,93],[35,0]];
    const data=[];
    function vertex(i,k){
      const [y,r]=contour[i],a=contour[Math.max(0,i-1)],b=contour[Math.min(contour.length-1,i+1)];
      const dy=b[0]-a[0],dr=b[1]-a[1],scale=1/Math.hypot(dy,dr);
      const u=Math.cos(k*Math.PI/24),v=Math.sin(k*Math.PI/24);
      data.push(r*u*.001,y*.001,r*v*.001,dy*u*scale,-dr*scale,dy*v*scale);
    }
    for(let i=1;i<contour.length;i++)for(let k=0;k<48;k++){
      if(contour[i-1][1]){vertex(i-1,k);vertex(i,k);vertex(i-1,k+1);}
      if(contour[i][1]){vertex(i-1,k+1);vertex(i,k);vertex(i,k+1);}
    }
    return data;
  }
  // A linen strip runs across the varnish, bends around the bullnose,
  // then gathers into larger folds below it. Parameter distances in metres.
  function towels(){
    const out=[];
    for(const [center,width,drop,angle] of [[6.414,.286,.427,.19],[8.976,.207,.295,-.13]]){
      const rows=24,cols=24;
      function point(u,v){
        const t=u-.5,a=t*width;
        const run=.282+a*angle;
        const s=v*(run+.064+drop+.026*Math.sin(u*4.2))-run;
        const phi=Math.max(0,Math.min(Math.PI*.5,s/.041));
        const over=Math.max(0,s-.041*Math.PI*.5);
        const ripple=Math.sin(u*19+center+over*2.7)+.41*Math.cos(u*33-4*over);
        const fall=Math.min(1,over*3.6);
        const fold=.003+(.002+.012*fall)*ripple+.018*fall;
        const x=2.88+Math.min(0,s)+(.041+fold)*Math.sin(phi);
        const y=2.009+(.041+fold)*Math.cos(phi)-over;
        return [x,y,center+a*(1-.079*fall)+.022*over*Math.cos(center)+.013*v*angle];
      }
      function vertex(i,j){
        const u=i/cols,v=j/rows,p=point(u,v);
        const tangent=(a,b)=>point(u+a,v+b).map((x,k)=>x-p[k]);
        const a=tangent(.0001,0),b=tangent(0,.0001);
        const n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
        const len=Math.hypot(...n);
        return [...p,...n.map(x=>x/len)];
      }
      const grid=Array.from({length:rows+1},(_,j)=>Array.from({length:cols+1},(_,i)=>vertex(i,j)));
      for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
        const edge=Math.min(i,cols-1-i);
        const tint=edge===2||j===rows-3?[.24,.032,.021]:
          edge===0||j===rows-1?[.33,.245,.147]:[.53,.444,.314];
        for(const [x,y] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]])
          out.push(...grid[j+y][i+x],...tint,34);
      }
    }
    return out;
  }
  return {build,sheets,brassShell,towels};
})();
if(typeof module!=='undefined')module.exports=Millwork;
