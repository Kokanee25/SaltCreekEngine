async function start(data, images){
  const el=id=>document.getElementById(id);
  const canvas=el('game'), stick=el('stick'), guide=el('guide'), reticle=el('reticle');
  const textures=await Promise.all(images.map(async src=>{
    const im=new Image();im.src='data:image/jpeg;base64,'+src;
    await im.decode();return im;
  }));
  let bin=atob(data);
  const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
  const strain=location.hash==='#strain',whole=location.hash==='#building'||strain;
  const bench=whole&&new URLSearchParams(location.search).has('bench');
  const milestone=bench&&!strain&&new URLSearchParams(location.search).get('bench')==='milestone';
  const hd=milestone&&new URLSearchParams(location.search).get('size')==='1080';
  let commandMs=0;
  // Sample before shader compilation. Use the median of idle callbacks
  // so one slow frame during startup does not dominate the estimate.
  let observedHz;
  if(milestone){
    const samples=[];
    let t=await new Promise(requestAnimationFrame);
    for(let i=0;i<41;i++){
      const now=await new Promise(requestAnimationFrame);
      if(i>=4)samples.push(now-t);
      t=now;
    }
    observedHz=1000/samples.sort((a,b)=>a-b)[18];
  }
  const scene=Live.unpack(bytes.buffer,whole),game=new Live.Game(scene),house=game.building;
  const presets=['performance','high','cinematic'];
  game.quality=Math.max(0,presets.indexOf(new URLSearchParams(location.search).get('quality')));
  const draw=renderer(canvas,scene,textures);
  const keys=new Set();
  let mobile=matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
  let joystick=null,drag=null,dx=0,dz=0,clock=0,frames=0,fps=0,last=0,acc=0,aimed=false;
  let shotTime=-1,sound,noise,prevAmmo,scale=1,tip=0;
  const meters=el('meters');
  let meterTime=0,simulation=0,wallTime=0,samples=0,drawCalls=0;
  function toggleStats(){
    meters.hidden=!meters.hidden;
    el('meter').setAttribute('aria-pressed',String(!meters.hidden));
  }
  el('meter').onclick=toggleStats;
  let takePhoto=false;
  const photo=el('photo');
  photo.onclick=()=>{takePhoto=true;};
  function saveFrame(){
    takePhoto=false;
    const name='Occidental-'+(views[view-1]?.[0]||'Inside')+'-'+(game.night?'lamps':'day')+'.jpg';
    photo.disabled=true;
    canvas.toBlob(blob=>{
      photo.disabled=false;
      if(!blob){photo.textContent='Retry save';return;}
      const a=document.createElement('a');
      a.href=URL.createObjectURL(blob);a.download=name;
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(a.href),60000);
    },'image/jpeg',.95);
  }
  function measure(now,dt,cpu,calls){
    simulation+=cpu;wallTime+=dt;drawCalls+=calls;samples++;
    if(now-meterTime<325)return;
    if(!meters.hidden){
      const spans=scene.frame.spans;
      const active=game.timber.filter(f=>!f.sleep).length+game.effects.length+
        (house?house.moving:spans.filter(b=>b.awake).length);
      const row=(label,value)=>'<div>'+label+'<b>'+value+'</b></div>';
      const heap=performance.memory?.usedJSHeapSize;
      meters.innerHTML='<small>Live performance</small>'+
        row('Quality',presets[game.quality])+
        row('Frame',(wallTime/samples).toFixed(1)+' ms')+
        row('Simulation CPU',(simulation/samples).toFixed(2)+' ms')+
        row('Draw calls',Math.round(drawCalls/samples))+row('Active bodies',active)+
        row('Scene file',(scene.bytes/1048576).toFixed(2)+' MiB')+
        row('JS heap',heap?(heap/1048576).toFixed(1)+' MiB':'n/a')+
        (house?'<small>Whole building</small>'+
          row('Moving / peak',house.moving+' / '+house.peak)+
          row('Roof down',house.roofs.filter(b=>b.failed).length+' / '+house.roofs.length)+
          row('Peak sag',Math.round(100*house.maxDeflection)+' cm')+
          row('Max load',Math.round(100*Math.max(house.stress,...house.groups.map(b=>b.failed?0:b.ratio)))+'%'):
          '<small>Front balcony</small>'+row('Posts intact',(scene.frame.nodes.length-game.posts)+' / 6')+
          row('Bays down',spans.filter(b=>b.fall).length+' / 5'));
    }
    simulation=wallTime=drawCalls=samples=0;meterTime=now;
  }
  const clamp=Live.clamp;
  function resize(){
    if(milestone){canvas.width=hd?1920:1280;canvas.height=hd?1080:720;return;}
    const factor=scale*Math.min(devicePixelRatio, Math.sqrt((mobile?1050000:3686400)/(innerWidth*innerHeight)));
    canvas.width=Math.round(innerWidth*factor);canvas.height=Math.round(innerHeight*factor);
  }
  function instructions(){
    document.body.classList.toggle('touch',mobile);
    el('enter').hidden=!!house;
    if(location.hash==='#interior'){
      el('enter').hidden=true;
      guide.textContent=mobile?'Walk with the stick. Drag to look. Tap Lamps to switch to daylight.':
        'Walk with WASD. Drag to look. Press L to switch to daylight.';
      guide.style.opacity=1;tip=.001;
      return;
    }
    guide.textContent=mobile?'Push up on the stick to enter. Drag to look, tap Fire to shoot.':
      'Hold W to enter. Aim at a wall board until the crosshair turns gold.';
    guide.style.opacity=1;tip=0;
  }
  instructions();resize();addEventListener('resize',resize);
  function audio(unlock=true){
    if(!sound&&window.AudioContext){
      sound=new AudioContext();
      noise=sound.createBuffer(1,sound.sampleRate,sound.sampleRate);
      const samples=noise.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    }
    if(unlock&&sound?.state==='suspended')sound.resume();
  }
  function burst(delay,duration,hz,level){
    if(!sound)return;
    const s=sound.createBufferSource(),filter=sound.createBiquadFilter(),g=sound.createGain();
    s.buffer=noise;filter.frequency.value=hz;
    const t=sound.currentTime+delay;
    g.gain.setValueAtTime(level,t);g.gain.exponentialRampToValueAtTime(.0001,t+duration);
    s.connect(filter).connect(g).connect(sound.destination);s.start(t);s.stop(t+duration);
  }
  // Short, rough bands of friction noise, driven by fastener slip.
  function creak(wear){
    if(!sound)return;
    const t=sound.currentTime,d=.18+.14*wear;
    for(const hz of [360,840,1650]){
      const s=sound.createBufferSource(),f=sound.createBiquadFilter(),g=sound.createGain();
      s.buffer=noise;f.type='bandpass';f.Q.value=14;
      f.frequency.setValueAtTime(hz*(1.24-.34*wear),t);
      f.frequency.exponentialRampToValueAtTime(hz*.67,t+d);
      g.gain.setValueAtTime(.001,t);
      g.gain.linearRampToValueAtTime(.22+.18*wear,t+.035);
      g.gain.exponentialRampToValueAtTime(.001,t+d);
      s.connect(f).connect(g).connect(sound.destination);s.start(t,wear*.4);s.stop(t+d);
    }
  }
  // Match the native reference cameras without moving or respawning the player.
  const views=[
    ['Saloon',[9.9,2.52,3],[2.55,2.4,9.6],63,false],
    ['Lamplight',[4.6,2.55,4.2],[1,1.9,9],66,true],
    ['Counter',[3.28,2.39,4.42],[2.47,2.208,5.25],34,true],
    ['Street',[20.8,3.2,-17.3],[6.6,5.06,2.1],42,false],
    ['Gallery',[7.62,6.42,11.7],[8.4,1.78,5.2],62,false],
    ['Bar',[3.41,2.306,5.382],[2.536,2.212,5.384],35,true],
    ['Whiskey',[3.01,2.163,5.388],[2.682,2.101,5.388],25.5,true],
    ['Detail',[2.94,2.221,5.163],[2.702,2.046,5.29],23,true],
    ['Lamp',[2.866,2.306,5.074],[2.509,2.195,5.25],37,true],
    ['Millwork',[5.69,2.8,4.43],[.52,2.23,6.94],55,true],
    ['Footrail',[3.87,1.37,5.04],[2.79,1.46,6.24],54,true],
    ['Service',[3.21,2.72,6.27],[2.49,2.105,5.57],43,true],
    ['Canopy',[3.52,2.32,6.99],[.5,3.91,6.9],53,true],
    ['Daylight',[5.69,2.8,4.43],[.52,2.23,6.94],55,false]
  ];
  let view=0,playNight=false;
  function toggleBounce(){
    game.directOnly=!game.directOnly;
    el('bounce').textContent=game.directOnly?'Bounce off':'Bounce on';
    el('bounce').setAttribute('aria-pressed',String(!game.directOnly));
  }
  el('bounce').onclick=toggleBounce;
  function lighting(night){
    game.night=night;
    el('light').textContent=night?'☾ Lamps':'☀ Day';
  }
  let angle=1,station=0;
  function lineUp(i){
    station=i;survey(0);game.postTest(i);
    shotTime=-1;prevAmmo=undefined;
    guide.style.opacity=1;
    [...el('locations').children].forEach((button,j)=>button.setAttribute('aria-pressed',String(i===j)));
  }
  function survey(i){
    if(document.pointerLockElement)document.exitPointerLock();
    stop();angle=i;
    document.body.classList.toggle('survey',!!i);
    el('survey').textContent=i?'Walk':'Overview';
    el('views').textContent=i===1?'Roof':i===2?'Rear':i===3?'Street':strain?'Overview':'Street';
    if(i)guide.style.opacity=1;
    el('corner').hidden=el('total').hidden=!i;
    game.shot=null;
    if(!i)return;
    const [eye,center,fov]=[
      [[22,8,-18],[7.5,4.65,3.8],36],
      [[22,28,-6],[6.4,3,9],51],
      [[-12,9,39],[6.4,4,17],37]
    ][i-1];
    const widthScale=milestone?1:Math.min(1,innerWidth/innerHeight/1.35);
    game.shot={eye,dir:Live.unit(Live.sub(center,eye)),fov:360/Math.PI*Math.atan(Math.tan(fov*Math.PI/360)/widthScale),sun:2};
  }
  function release(corner){
    if(!house||!angle||house.active.length||house.pending)return;
    audio();
    const begin=performance.now();
    house.release(corner);
    if(milestone)commandMs+=performance.now()-begin;
    game.last=null;game.revision++;
    burst(0,.35,360,.4);
  }
  el('corner').onclick=()=>release(true);
  el('total').onclick=()=>release(false);
  el('survey').onclick=()=>survey(angle?0:1);
  function camera(i){
    if(house){survey(i%4);return;}
    if(document.pointerLockElement)document.exitPointerLock();
    if(!view)playNight=!!game.night;
    stop();view=i;
    document.body.classList.toggle('review',view!==0);
    game.shot=null;
    if(view){
      const [name,eye,focus,fov,night]=views[i-1];
      const delta=Live.sub(focus,eye);
      game.shot={eye,dir:Live.unit(delta),fov,focus:i===3||(i>=6&&i<=9)?Math.hypot(...delta):0,sun:i===4?2:i===5?1:0};
      el('walk').textContent=name+'  ·  Return to game';
      lighting(night);
    }else lighting(playNight);
  }
  const nextView=()=>house?survey(angle%3+1):camera(view%views.length+1);
  el('views').onclick=nextView;
  el('light').onclick=()=>lighting(!game.night);
  el('walk').onclick=()=>camera(0);
  el('inside').onclick=()=>{
    if(!game.bore)return;
    if(document.pointerLockElement)document.exitPointerLock();
    playNight=!!game.night;stop();view=views.length+1;
    const eye=Live.add(game.bore.at,[.29,-.22,1.38]);
    game.shot={eye,dir:Live.unit([-.42,-.014,-1.34]),fov:32,sun:4};
    document.body.classList.add('review');
    el('walk').textContent='Inside  ·  Return to game';
  };
  function requestedView(){
    if((location.hash==='#strain')!==strain||(location.hash==='#building')!==(whole&&!strain)){location.reload();return;}
    if(house){
      document.body.classList.add('house');
      el('stress').hidden=false;
      game.sideSun=true;audio(false);
      if(strain){
        document.body.classList.add('strain');
        el('locations').hidden=false;
        [...el('locations').children].forEach((button,i)=>{
          button.title='Reset and aim at this post ('+(i+1)+')';
          button.onclick=()=>lineUp(i);
        });
        lineUp(0);
      }else survey(1);
      addEventListener('resize',()=>{if(angle)survey(angle);});
      return;
    }
    if(location.hash==='#structure'){
      game.structural=true;game.sideSun=false;
      // Allocate the context and noise buffer during scene setup. Resume
      // suspended audio only from a user gesture.
      audio(false);
      camera(0);game.reset();lighting(false);instructions();el('enter').hidden=true;
      return;
    }
    if(location.hash==='#breach'){
      game.sideSun=true;
      guide.textContent='Follow the guided walk or take the controls yourself.';
      return;
    }
    if(location.hash==='#interior'){
      game.structural=false;game.sideSun=false;
      reset();return;
    }
    const i=views.findIndex(([name])=>name.toLowerCase()===location.hash.slice(1));
    if(i>=0)camera(i+1);
  }
  addEventListener('hashchange',requestedView);
  requestedView();
  function shoot(){
    if(view||game.shot||game.tour?.target)return;
    audio();
    const begin=performance.now();
    const event=game.fire();
    if(milestone)commandMs+=performance.now()-begin;
    if(!event)return;
    shotTime=game.age;
    burst(0,.116,6400,.39);burst(.009,.62,530,.81);burst(.095,.67,920,.24);
    if(event.board)burst(.059,.24,3800,.22);
    if(event.support){burst(.05,.34,2400,.29);burst(.18,.56,320,.3);}
    if(event.glass)for(let i=0;i<10;i++)burst(.04+i*.049,.11,7900-i*390,.15/(1+i*.15));
    reticle.classList.add('hit');
    setTimeout(()=>reticle.classList.remove('hit'),110);
  }
  function reload(){
    audio();if(game.ammo===6||game.reload)return;
    game.load();burst(0,.08,1600,.18);burst(.46,.12,3100,.16);burst(.98,.08,1800,.2);
  }
  function stop(){
    keys.clear();drag=null;joystick=null;dx=dz=0;
    el('nub').style.transform='';acc=0;last=0;
  }
  function reset(){
    if(strain){lineUp(station);return;}
    camera(0);stop();game.reset();shotTime=-1;instructions();prevAmmo=undefined;
    if(location.hash==='#interior'){
      game.startAtBar();lighting(true);
    }
    if(house)survey(1);
    if(game.structural){lighting(false);el('enter').hidden=true;}
  }
  function enter(){
    if(view||game.entered||game.removed||game.guide||el('enter').hidden)return;
    audio();stop();game.reset();lighting(false);shotTime=-1;tip=0;
    game.sideSun=true;game.guide=1;
    el('enter').hidden=true;
    guide.textContent='Walking to the east windows. Move or drag to take over.';
    guide.style.opacity=1;
  }
  el('enter').onclick=enter;
  function lock(){
    if(document.pointerLockElement)document.exitPointerLock();
    else if(canvas.requestPointerLock)canvas.requestPointerLock()?.catch(()=>{el('lock').hidden=true;});
  }
  el('lock').hidden=!canvas.requestPointerLock;
  document.addEventListener('pointerlockchange',()=>{
    el('lock').textContent=document.pointerLockElement?'Esc to release':'Capture mouse';
    stop();
  });
  el('lock').onclick=lock;el('reset').onclick=reset;el('reload').onclick=reload;
  el('fire').onpointerdown=e=>{e.preventDefault();shoot();};
  addEventListener('blur',stop);document.addEventListener('visibilitychange',stop);
  addEventListener('contextmenu',e=>e.preventDefault());
  addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    if(!e.repeat){
      if(e.code==='KeyQ'){
        game.quality=(game.quality+1)%presets.length;
        if(meters.hidden)toggleStats();
        return;
      }
      if(e.code==='KeyJ'){game.fixedExposure=!game.fixedExposure;return;}
      if(e.code==='KeyG'){toggleBounce();return;}
      if(e.code==='KeyP'){toggleStats();return;}
      if(e.code==='KeyL'){lighting(!game.night);return;}
      if(e.code==='KeyE'){if(house)survey(angle?0:1);else enter();return;}
      if(e.code==='KeyV'){nextView();return;}
      if(house&&e.code==='KeyC'){release(true);return;}
      if(house&&e.code==='KeyX'){release(false);return;}
      if(house&&e.code==='KeyT'){reset();return;}
      if(strain&&/^Digit[1-3]$/.test(e.code)){lineUp(+e.code.at(-1)-1);return;}
      if(/^Digit[1-9]$/.test(e.code)){camera(+e.code.at(-1));return;}
      if(view&&['Escape','Digit0'].includes(e.code)){camera(0);return;}
    }
    if(view||game.shot)return;
    audio();keys.add(e.code);
    if(['Space','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code))e.preventDefault();
    if(e.repeat)return;
    if(e.code==='KeyR')reload();
    if(e.code==='KeyT')reset();
    if(e.code==='Space')shoot();
    if(e.code==='KeyM')lock();
  });
  addEventListener('keyup',e=>keys.delete(e.code));
  function steer(e){
    const r=stick.getBoundingClientRect();
    const x=(e.clientX-r.left-r.width*.5)/(r.width*.33);
    const z=(r.top+r.height*.5-e.clientY)/(r.height*.33);
    const n=Math.max(1,Math.hypot(x,z));
    dx=Math.abs(x/n)<.16?0:x/n; dz=Math.abs(z/n)<.12?0:z/n;
    el('nub').style.transform='translate('+dx*r.width*.31+'px,'+(-dz*r.height*.31)+'px)';
  }
  stick.onpointerdown=e=>{
    if(joystick!==null)return;
    audio();joystick=e.pointerId;stick.setPointerCapture(e.pointerId);steer(e);
  };
  stick.onpointermove=e=>{if(joystick===e.pointerId)steer(e);};
  stick.onlostpointercapture=e=>{
    if(joystick===e.pointerId){joystick=null;dx=dz=0;el('nub').style.transform='';}
  };
  canvas.onwheel=e=>{
    if(view<6||view>9)return;
    e.preventDefault();
    game.shot.fov=clamp(game.shot.fov*Math.exp(.001*e.deltaY),10,72);
  };
  canvas.onpointerdown=e=>{
    if(house&&angle)return;
    if(e.button!==0||(view&&(view<6||view>9)))return;
    if(!view)audio();
    canvas.focus();
    if(document.pointerLockElement){shoot();return;}
    if(e.pointerType==='touch'&&!mobile){mobile=true;instructions();}
    if(drag)return;
    canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,total:0};
  };
  canvas.onpointermove=e=>{
    if(document.pointerLockElement||!drag||drag.id!==e.pointerId)return;
    const x=e.clientX-drag.x,y=e.clientY-drag.y;
    drag.x=e.clientX;drag.y=e.clientY;drag.total+=Math.hypot(x,y);
    const sensitivity=2.35/Math.max(390,Math.min(840,innerHeight));
    if(view>=6){
      const shot=game.shot,center=views[view-1][2],d=shot.dir;
      const yaw=Math.atan2(d[2],d[0])+x*sensitivity;
      const tilt=clamp(Math.asin(-d[1])+y*sensitivity,.045,1.44);
      shot.dir=[Math.cos(tilt)*Math.cos(yaw),-Math.sin(tilt),Math.cos(tilt)*Math.sin(yaw)];
      shot.eye=Live.sub(center,Live.mul(shot.dir,shot.focus));
    }else game.look(x*sensitivity,y*sensitivity);
  };
  canvas.onpointerup=e=>{
    if(drag?.id===e.pointerId){
      if(drag.total<6&&e.pointerType!=='touch')shoot();
      drag=null;
    }
  };
  canvas.onpointercancel=()=>drag=null;
  document.addEventListener('mousemove',e=>{
    if(document.pointerLockElement===canvas)game.look(e.movementX*.0021,e.movementY*.0021);
  });
  function hud(){
    el('inside').hidden=!(game.bore&&game.tour?.index===4);
    const state=game.ammo+(game.reload>0?10:0);
    if(prevAmmo!==state){
      el('rounds').innerHTML=Array.from({length:6},(_,i)=>'<i class="'+(i<game.ammo?'':'empty')+'"></i>').join('');
      el('count').textContent=game.reload>0?'Reloading':game.ammo+' / 6';
      if(state===6&&prevAmmo===10)burst(0,.075,2100,.16);
      prevAmmo=state;
    }
    if(house&&angle){
      const n=house.fallen.length,total=house.groups.length;
      const busy=house.active.length||house.pending;
      const local=house.entrance.every(b=>b.failed);
      el('corner').disabled=!!busy||local;
      el('total').disabled=!!busy||n===total;
      el('total').classList.toggle('primary',local);
      el('stats').innerHTML=(fps?fps+' FPS':'')+'<br>'+n+' / '+total+' DOWN';
      guide.textContent=busy?(house.active.length?house.active.length+' sections falling':'Joints under load'):
        n===total?'Collapse settled. Reset to rebuild.':
        n?(total-n)+' sections still supported.':total+' sections supported. Cut the entrance corner or walk in.';
      return;
    }
    if(view){
      el('stats').textContent=fps?fps+' FPS':'';
      return;
    }
    const ray=game.cast(),hit=ray?.obj;
    const post=house?game.shaftHit(ray):hit?.support;
    {
      const label=post?'Support post':hit?.mat===4?'Window':hit?.board&&!hit.assembly?.failed?'Wall board':'';
      aimed=!!label&&!game.tour?.target;
      reticle.classList.toggle('ready',aimed);
      const recent=game.age-shotTime<.65;
      const impact=game.last;
      el('feedback').textContent=recent&&impact?(impact.support?'Post broken':impact.glass?'Glass broken':
        impact.board?'Board down':impact.hole?'Through hole':''):aimed?label:'';
      el('stats').innerHTML=(fps?fps+' FPS':'')+'<br>'+(house?house.fallen.length+' DOWN':game.structural?
        (6-game.posts)+' POSTS':game.removed+' DOWN');
    }
    if(strain){
      const peak=Math.round(100*house.maxDeflection),down=house.fallen.length;
      const action=mobile?'Tap Fire':'Click or press Space';
      if(house.pending||house.active.length)el('feedback').textContent='';
      el('stats').innerHTML=(fps?fps+' FPS':'')+'<br>'+peak+' CM PEAK SAG';
      guide.style.opacity=1;
      guide.textContent=house.pending||house.active.length?
        (house.snaps?'Joint failure · '+down+' down':house.stress>1?'Timber straining · '+Math.round(house.deflection*100)+' cm sag':'Load shifting…'):
        down?(down===1&&peak?'Holding · '+Math.round(house.deflection*100)+' cm sag. Try a neighboring post.':
          down+' down · '+peak+' cm peak sag. Choose a post to reset.'):
          post?action+' to shoot the post.':'Aim at a post or choose a new starting point.';
      return;
    }
    if(game.tour){
      const i=game.tour.index;
      const action=mobile?'Tap Fire':'Click or press Space';
      const prompts=[action+' to break the first post.',action+' to drop the unsupported bay.',
        action+' to shatter the window.',action+' to pierce the wall.',
        'Check the hole from inside or move to explore.'];
      const watching=['','Watch the beam sag.','Watch the deck and rail land.','The frame stays in place.'];
      guide.style.opacity=game.tour.index===4&&game.age-shotTime>5?0:1;
      guide.textContent=game.tour.target?watching[i]:prompts[i];
      return;
    }
    if(game.pos[2]>-9.5||game.pos[0]!==12.8||game.ammo!==6||game.guide)el('enter').hidden=true;
    if(game.guide)return;
    if(game.aligned){
      game.aligned=false;tip=game.age;
      guide.textContent=mobile?'Tap Fire. Watch the floor as the board falls.':'Click or press Space. Watch the floor as the board falls.';
      guide.style.opacity=1;
    }else if(game.entered&&tip===0){
      tip=game.age;
      guide.textContent='Aim at the vertical boards. Gold means you can knock one loose.';
      guide.style.opacity=1;
    }
    if(game.removed||game.age-tip>(tip?7:9))guide.style.opacity=0;
  }
  const held=k=>Number(keys.has(k));
  function frame(now){
    const ms=last?now-last:0,dt=Math.min(.1,ms/1000);last=now;acc+=dt;
    const began=performance.now();
    if(view)acc=0;
    while(acc>=Live.step){
      game.look((held('ArrowRight')-held('ArrowLeft'))*.032,(held('ArrowDown')-held('ArrowUp'))*.023);
      game.tick(dx+held('KeyD')-held('KeyA'),dz+held('KeyW')-held('KeyS'),keys.has('ShiftLeft'));
      if(house?.creak){creak(house.creak);house.creak=0;}
      if(game.impact>1.3){
        const weight=Math.min(.33,game.impact*.047);
        burst(0,.13,1450,weight);burst(.008,.24,295,weight*.85);
      }
      game.impact=0;
      acc-=Live.step;
    }
    const simulationMs=performance.now()-began;
    if((view||game.quality===2)&&scale<1){scale=1;resize();}
    if(!clock)clock=now;
    frames++;
    if(now-clock>=1250){
      fps=Math.round(1000*frames/(now-clock));
      if(!bench&&game.quality!==2&&fps<34&&!view&&scale>(mobile ? .57 : .81)){scale=Math.max(mobile ? .55 : .8,scale-.1);resize();}
      else if(fps>=57&&scale<.99){scale=Math.min(1,scale+.05);resize();}
      clock=now;frames=0;
    }
    hud();
    const drawBegan=bench?performance.now():0;
    const calls=draw(game);
    const drawMs=bench?performance.now()-drawBegan:0;
    // WebGL can discard the default backbuffer after presentation.
    if(takePhoto)saveFrame();
    measure(now,ms,simulationMs,calls);
    if(bench)window.dispatchEvent(new CustomEvent('structure-frame',{detail:{
      ms,simulationMs,commandMs,drawMs,calls,active:house.active.length,peak:house.peak,
      down:house.fallen.length,pending:house.pending,age:game.age
    }}));
    commandMs=0;
    if(!milestone||!window.occidentalResult)requestAnimationFrame(frame);
  }
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();el('fatal').style.display='block';el('fatal').textContent='Graphics were interrupted. Reload to resume.';
  });
  if(milestone)runMilestone({canvas,game,house,reset,survey,shoot,release,observedHz});
  requestAnimationFrame(frame);
}
