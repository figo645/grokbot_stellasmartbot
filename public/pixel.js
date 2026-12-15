'use strict';
if (parent === window) location.replace('/#pixel');
else startFloor(parent.pixelSession);

function startFloor(session) {
  const byId = id => document.getElementById(id);
  const floor = byId('floor');
  const people = new Map();
  const hero = {x:288, y:230};
  let selected, state, rosterKey, logKey, walkTimer, meetingRef, turnIndex, nextTurn;
  function make(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    if (text) el.textContent = text;
    return el;
  }
  function draw(canvas, width, height, scale=1) {
    canvas.width = Math.floor(width * scale);
    canvas.height = Math.floor(height * scale);
    const ctx = canvas.getContext('2d');
    return (color,x,y,w,h) => { ctx.fillStyle = color; ctx.fillRect(x*scale,y*scale,w*scale,h*scale); };
  }
  const colors = ['#bc5d68','#518798','#9a70b2','#68955e','#cf9054','#5468a3'];
  const hairs = ['#523c41','#353747','#965735','#7b4d61','#876441','#493644'];
  function sprite(canvas, index, male) {
    const r = draw(canvas,40,48);
    const hair = male ? '#283748' : hairs[index%6];
    const shirt = male ? '#386f98' : colors[index%6];
    r('#27363d',8,44,24,3); r('#1d2b32',11,40,7,8); r('#1d2b32',23,40,7,8);
    r(shirt,10,24,20,15); r(shirt,6,27,6,9); r(shirt,28,27,6,9);
    r('#eab095',6,35,5,5); r('#eab095',29,35,5,5); r('#f3cfaa',15,24,10,4);
    r('#efd0a6',10,8,20,16); r('#e6b994',12,20,16,5);
    r(hair,12,2,16,5); r(hair,8,6,24,7); r(hair,8,12,4,male?7:16);
    r(hair,28,12,4,male?7:14); r(hair,12,12,7,4); r('#453b40',14,16,2,4); r('#453b40',25,16,2,4);
    r('#fff0c5',15,20,4,2); r('#fff0c5',24,20,4,2);
    if (male) { r(hair,24,0,7,7); r('#ceb171',12,32,4,7); r('#d6a85d',25,28,4,4); }
    else {
      if (index%3===0) r(hair,2,12,8,15);
      if (index%3===1) {r(hair,4,2,8,8);r(hair,29,2,8,8);}
      if (index%3===2) r(hair,29,16,8,15);
      r('#f5d48e',26,7,6,4);r(shirt,8,39,24,4);r('#f9e2ae',17,27,6,4);
    }
  }
  function place(person,x,y) {
    person.x=x; person.y=y;
    person.el.style.left=x+'px'; person.el.style.top=y+'px';
  }
  function person(id,name,index,x,y,male=false) {
    const el=make('button','person'), art=make('canvas',''), bubble=make('span','bubble');
    bubble.hidden=true; sprite(art,index,male);
    el.append(bubble,art,make('span','tag',name)); floor.append(el);
    const p={el,bubble,homeX:x,homeY:y};
    people.set(id,p); place(p,x,y);
    el.onclick=e=>{e.stopPropagation(); if(!male) approach(id);};
  }
  function room(x,y,w,h,name,description,index,onClick) {
    const meeting=index<0;
    const el=make('div','room'+(meeting?' meeting':''));
    Object.assign(el.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
    const c=make('canvas','');
    const r=draw(c,Math.floor(w/3),Math.floor(h/3),2);
    // Daylit windows, sill, bookshelf and a potted plant.
    const roomScale=2;
    const windowStep=34;
    for(let wx=8;wx<w/3-20;wx+=windowStep){
      r('#54717a',wx,1,18,9);r('#b5e4e4',wx+1,2,16,6);
      r('#e5fcf1',wx+8,2,2,6);r('#8f7256',wx-1,9,20,2);
    }
    const end=Math.floor(w/3);
    r('#916d51',end-12,14,6,5);r('#416c52',end-14,9,10,6);r('#7baa67',end-12,7,6,5);
    if(meeting){
      r('#517468',38,24,88,18);r('#966746',45,23,74,15);r('#d6a575',46,22,72,12);
      for(let i=0;i<4;i++){r('#456064',48+i*19,36,7,5);r('#5d7f80',48+i*19,19,7,4);}
    } else {
      r('#91644d',5,14,20,11);
      for(let i=0;i<6;i++)r(colors[(index+i)%6],6+i*3,15,2,7);
      r('#b88a62',4,23,22,2); r('#8e6449',end-31,23,22,8);
      r('#b78964',end-32,21,24,5);r('#384f5a',end-27,15,12,7);r('#a6d1c9',end-26,16,10,4);
      r(colors[index%6],24,34,28,7);r('#e6ce99',26,35,24,1);
    }
    const plate=make('button','plate',name);
    plate.title=description||name; plate.onclick=e=>{e.stopPropagation();onClick();};
    el.append(c,plate); floor.append(el);
  }
  function showCard(b) {
    byId('room').textContent=b.office||'办公室尚未命名';
    byId('name').textContent=b.name;
    byId('sign').textContent=b.sign||b.role||'尚未填写门牌介绍';
  }
  function rebuild() {
    clearInterval(walkTimer); people.clear();floor.replaceChildren();
    const rows=Math.ceil(state.roster.length/2);
    floor.style.height=260+rows*198+'px';
    room(24,48,528,142,'会议室','团队会议',-1,()=>{byId('notice').textContent=state.meeting?.topic||'会议室空闲';});
    state.roster.forEach((b,i)=>{
      const x=i%2?326:14,y=252+Math.floor(i/2)*198;
      room(x,y,236,138,b.office||b.name+'的办公室',b.sign,i,()=>showCard(b));
      person(b.id,b.name,i,x+118,y+115);
    });
    person('@player','你',0,hero.x,hero.y,true);
    byId('count').textContent=state.roster.length+' 位同事';
    if(!state.roster.length) byId('notice').textContent='在 Home 创建机器人后，她会出现在这里。';
  }
  function move(x,y) {
    hero.x=Math.min(554,Math.max(22,x)); hero.y=Math.min(floor.offsetHeight-4,Math.max(72,y));
    const p=people.get('@player'); place(p,hero.x,hero.y);
    p.el.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function walk(waypoints,done) {
    clearInterval(walkTimer);
    walkTimer=setInterval(()=>{
      const [x,y]=waypoints[0], dx=x-hero.x,dy=y-hero.y,dist=Math.hypot(dx,dy);
      if(dist<=20){move(x,y);waypoints.shift();}
      else move(hero.x+20*dx/dist,hero.y+20*dy/dist);
      if(!waypoints.length){clearInterval(walkTimer);done?.();}
    },45);
  }
  function approach(id) {
    const target=people.get(id);
    const bot=state.roster.find(b=>b.id===id);
    if(!target||!bot)return;
    showCard(bot);
    const aisle=y=>y<250?220:252+Math.floor((y-252)/198)*198+162;
    walk([[hero.x,aisle(hero.y)],[288,aisle(hero.y)],[288,aisle(target.y)],[target.x,aisle(target.y)],[target.x+32,target.y]],()=>{
      if(!session.select(id)){byId('notice').textContent='当前对话结束后即可切换';return;}
      selected=id; logKey=null;byId('notice').textContent='';refresh();byId('message').focus();
    });
  }
  floor.onclick=e=>{const bounds=floor.getBoundingClientRect();walk([[e.clientX-bounds.left,e.clientY-bounds.top]]);};
  window.addEventListener('keydown',e=>{
    if(e.target.matches('textarea,input')||e.ctrlKey||e.metaKey)return;
    const dir={ArrowLeft:[-12,0],a:[-12,0],ArrowRight:[12,0],d:[12,0],ArrowUp:[0,-12],w:[0,-12],ArrowDown:[0,12],s:[0,12]}[e.key];
    if(dir){e.preventDefault();clearInterval(walkTimer);move(hero.x+dir[0],hero.y+dir[1]);}
    if(e.key==='Enter'&&e.target.tagName!=='BUTTON'){
      const near=[...people.entries()].find(([id,p])=>id!=='@player'&&Math.hypot(hero.x-p.x,hero.y-p.y)<68);
      if(near)approach(near[0]);
    }
  });
  function say(id,text) {
    const p=people.get(id); if(!p)return;
    p.bubble.textContent=text;p.bubble.hidden=false;
    clearTimeout(p.timeout);p.timeout=setTimeout(()=>p.bubble.hidden=true,8500);
  }
  function meetingScene(m) {
    if(!m)return;
    if(m!==meetingRef){
      for(const [id,p] of people)if(id!=='@player')place(p,p.homeX,p.homeY);
      meetingRef=m;turnIndex=0;nextTurn=0;
      byId('viewport').scrollTop=0;
    }
    const replay=turnIndex<m.turns.length;
    const seated=!m.ended||replay||Date.now()<Math.max(m.ended+5000,nextTurn);
    m.seats.forEach((id,i)=>{
      const p=people.get(id);if(!p)return;
      const cols=Math.min(8,m.seats.length);
      place(p,seated?50+(i%cols)*(476/Math.max(1,cols-1)):p.homeX,seated?122+Math.floor(i/cols)*24+(i%2)*15:p.homeY);
    });
    if(replay&&Date.now()>=nextTurn){
      const turn=m.turns[turnIndex++];say(turn.id,turn.text);nextTurn=Date.now()+2400;
    }
  }
  function refresh() {
    if(window.frameElement.hidden)return;
    state=session.snapshot();
    const key=JSON.stringify(state.roster);
    if(key!==rosterKey){rosterKey=key;rebuild();}
    if(selected!==state.active){selected=state.active;logKey=null;}
    const bot=state.roster.find(b=>b.id===selected);
    const changed=JSON.stringify(state.messages);
    if(bot&&changed!==logKey){
      showCard(bot);const log=byId('log');log.replaceChildren();
      state.messages.filter(m=>m.text).forEach(m=>{
        const line=make('p','');
        line.append(make('strong','',m.role==='caption'?'会议动态':m.role==='user'?'你':m.speaker===bot.id?bot.name:m.speaker),document.createTextNode(m.text));
        log.append(line);
      });
      log.scrollTop=log.scrollHeight;
      const last=state.messages.filter(m=>m.text&&m.role!=='caption').at(-1);
      if(last&&Date.now()-last.time<120000){
        const speaker=state.roster.find(b=>b.name===last.speaker);
        say(speaker?.id||last.speaker,last.text);
      }
      logKey=changed;
    }
    meetingScene(state.meeting);
    if(!state.meeting&&meetingRef){meetingRef=null;for(const [id,p] of people)if(id!=='@player')place(p,p.homeX,p.homeY);}
    const target=people.get(selected);
    const inRange=target&&Math.hypot(target.x-hero.x,target.y-hero.y)<78;
    const attending=state.meeting?.host===selected && !state.meeting.ended;
    const enabled=bot&&(inRange||attending);
    byId('message').disabled=!enabled;byId('send').disabled=!enabled;
    byId('recipient').textContent=bot?'与 '+bot.name+' 对话':'对话';
  }
  document.querySelector('form').onsubmit=e=>{
    e.preventDefault();const box=byId('message');if(!box.value.trim()||box.disabled)return;
    const text=box.value.trim(),error=session.send(selected,text);
    byId('notice').textContent=error;
    if(!error){box.value='';refresh();say('@player',text);}
  };
  byId('message').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();document.querySelector('form').requestSubmit();}};
  refresh();setInterval(refresh,350);
}
