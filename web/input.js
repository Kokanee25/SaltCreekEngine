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
  const scene=Live.unpack(bytes.buffer),game=new Live.Game(scene);
  const draw=renderer(canvas,scene,textures);
  const keys=new Set();
  let mobile=matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
  let joystick=null,drag=null,dx=0,dz=0,clock=0,frames=0,fps=0,last=0,acc=0,aimed=false;
  let shotTime=-1,sound,noise,prevAmmo,scale=1,tip=0;
  const clamp=Live.clamp;
  function resize(){
    const factor=scale*Math.min(devicePixelRatio, Math.sqrt((mobile?1050000:3686400)/(innerWidth*innerHeight)));
    canvas.width=Math.round(innerWidth*factor);canvas.height=Math.round(innerHeight*factor);
  }
  function instructions(){
    document.body.classList.toggle('touch',mobile);
    el('enter').hidden=false;
    guide.textContent=mobile?'Push up on the stick to enter. Drag to look, tap Fire to shoot.':
      'Hold W to enter. Aim at a wall board until the crosshair turns gold.';
    guide.style.opacity=1;tip=0;
  }
  instructions();resize();addEventListener('resize',resize);
  function audio(){
    if(!sound&&window.AudioContext){
      sound=new AudioContext();
      noise=sound.createBuffer(1,sound.sampleRate,sound.sampleRate);
      const samples=noise.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    }
    if(sound?.state==='suspended')sound.resume();
  }
  function burst(delay,duration,hz,level){
    if(!sound)return;
    const s=sound.createBufferSource(),filter=sound.createBiquadFilter(),g=sound.createGain();
    s.buffer=noise;filter.frequency.value=hz;
    const t=sound.currentTime+delay;
    g.gain.setValueAtTime(level,t);g.gain.exponentialRampToValueAtTime(.0001,t+duration);
    s.connect(filter).connect(g).connect(sound.destination);s.start(t);s.stop(t+duration);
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
    ['Lamp',[2.866,2.306,5.074],[2.509,2.195,5.25],37,true]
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
  function camera(i){
    if(document.pointerLockElement)document.exitPointerLock();
    if(!view)playNight=!!game.night;
    stop();view=i;
    document.body.classList.toggle('review',view!==0);
    game.shot=null;
    if(view){
      const [name,eye,focus,fov,night]=views[i-1];
      const delta=Live.sub(focus,eye);
      game.shot={eye,dir:Live.unit(delta),fov,focus:i===3||i>=6?Math.hypot(...delta):0,sun:i===4?2:i===5?1:0};
      el('walk').textContent=name+'  ·  Return to game';
      lighting(night);
    }else lighting(playNight);
  }
  const nextView=()=>camera(view%views.length+1);
  el('views').onclick=nextView;
  el('light').onclick=()=>lighting(!game.night);
  el('walk').onclick=()=>camera(0);
  function requestedView(){
    if(location.hash==='#breach'){
      game.sideSun=true;
      guide.textContent='Follow the guided walk or take the controls yourself.';
      return;
    }
    const i=views.findIndex(([name])=>name.toLowerCase()===location.hash.slice(1));
    if(i>=0)camera(i+1);
  }
  addEventListener('hashchange',requestedView);
  requestedView();
  function shoot(){
    if(view)return;
    audio();
    const event=game.fire(); if(!event)return;
    shotTime=game.age;
    burst(0,.116,6400,.39);burst(.009,.62,530,.81);burst(.095,.67,920,.24);
    if(event.board)burst(.059,.24,3800,.22);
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
    camera(0);stop();game.reset();shotTime=-1;instructions();prevAmmo=undefined;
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
      if(e.code==='KeyG'){toggleBounce();return;}
      if(e.code==='KeyL'){lighting(!game.night);return;}
      if(e.code==='KeyE'){enter();return;}
      if(e.code==='KeyV'){nextView();return;}
      if(/^Digit[1-9]$/.test(e.code)){camera(+e.code.at(-1));return;}
      if(view&&['Escape','Digit0'].includes(e.code)){camera(0);return;}
    }
    if(view)return;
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
    if(view<6)return;
    e.preventDefault();
    game.shot.fov=clamp(game.shot.fov*Math.exp(.001*e.deltaY),10,72);
  };
  canvas.onpointerdown=e=>{
    if(e.button!==0||(view&&view<6))return;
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
    const state=game.ammo+(game.reload>0?10:0);
    if(prevAmmo!==state){
      el('rounds').innerHTML=Array.from({length:6},(_,i)=>'<i class="'+(i<game.ammo?'':'empty')+'"></i>').join('');
      el('count').textContent=game.reload>0?'Reloading':game.ammo+' / 6';
      if(state===6&&prevAmmo===10)burst(0,.075,2100,.16);
      prevAmmo=state;
    }
    if(view){
      el('stats').textContent=fps?fps+' FPS':'';
      return;
    }
    {
      aimed=!!game.cast()?.obj.board;
      reticle.classList.toggle('ready',aimed);
      const recent=game.age-shotTime<.65;
      el('feedback').textContent=recent&&game.last?.board?'Board down':aimed?'Wall board':'';
      el('stats').innerHTML=(fps?fps+' FPS':'')+'<br>'+game.removed+' DOWN';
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
    const dt=last?Math.min(.1,(now-last)/1000):0;last=now;acc+=dt;
    if(view)acc=0;
    while(acc>=Live.step){
      game.look((held('ArrowRight')-held('ArrowLeft'))*.032,(held('ArrowDown')-held('ArrowUp'))*.023);
      game.tick(dx+held('KeyD')-held('KeyA'),dz+held('KeyW')-held('KeyS'),keys.has('ShiftLeft'));
      if(game.impact>1.3){
        const weight=Math.min(.33,game.impact*.047);
        burst(0,.13,1450,weight);burst(.008,.24,295,weight*.85);
      }
      game.impact=0;
      acc-=Live.step;
    }
    if(view&&scale<1){scale=1;resize();}
    if(!clock)clock=now;
    frames++;
    if(now-clock>=1250){
      fps=Math.round(1000*frames/(now-clock));
      if(fps<34&&!view&&scale>(mobile ? .57 : .81)){scale=Math.max(mobile ? .55 : .8,scale-.1);resize();}
      else if(fps>=57&&scale<.99){scale=Math.min(1,scale+.05);resize();}
      clock=now;frames=0;
    }
    hud();draw(game);
    requestAnimationFrame(frame);
  }
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();el('fatal').style.display='block';el('fatal').textContent='Graphics were interrupted. Reload to resume.';
  });
  requestAnimationFrame(frame);
}
