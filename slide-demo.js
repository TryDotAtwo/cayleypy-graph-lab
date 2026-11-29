(() => {
  'use strict';

  const canvas = document.getElementById('slide-graph');
  const board = document.getElementById('slide-board');
  const picker = document.getElementById('slide-state');
  const status = document.getElementById('slide-status');
  const step = document.getElementById('slide-step');
  const reset = document.getElementById('slide-reset');
  if (!canvas || !board || !picker || !status || !step || !reset) return;
  const goal = '123_';
  const colors = {'1':'#edbf74','2':'#97aadd','3':'#efa086'};
  const graphPalettes = {
    light: {
      edge: '#a59aaa', possible: '#8271a8', route: '#b95437', selected: '#ab432d',
      hover: '#5a4a7b', frame: '#64575e', empty: '#e9e1df'
    },
    dark: {
      edge: '#8b809a', possible: '#ad99da', route: '#ff936e', selected: '#ff936e',
      hover: '#cebcff', frame: '#817589', empty: '#3a323d'
    }
  };
  const arrows = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]};

  // One legal edge is one tile sliding horizontally or vertically into the hole.
  function slides(word) {
    const blank = word.indexOf('_'), moves = [];
    for (let i=0; i<word.length; i++) {
      const dx=blank%2-i%2, dy=(blank>>1)-(i>>1);
      if (Math.abs(dx)+Math.abs(dy)!==1) continue;
      const next=[...word];
      [next[i],next[blank]]=[next[blank],next[i]];
      moves.push({tile:word[i],dx,dy,word:next.join('')});
    }
    return moves.sort((a,b)=>Number(a.tile)-Number(b.tile));
  }
  const adjacent=new Map(), distance=new Map([[goal,0]]), queue=[goal];
  for (const word of queue) {
    const moves=slides(word);
    adjacent.set(word,moves);
    for (const m of moves) if (!distance.has(m.word)) {
      distance.set(m.word,distance.get(word)+1);
      queue.push(m.word);
    }
  }
  // Both moves are reversible. Following the unused edge visits the entire cycle.
  const cycle=[goal];
  for (let last=null, here=goal; ; ) {
    const next=adjacent.get(here).find(m=>m.word!==last).word;
    if (next===goal) break;
    cycle.push(next); last=here; here=next;
  }
  const initial=distance.has(picker.value) ? picker.value : '312_';
  const notation=word=>word.slice(0,2).replace('_','□')+' / '+word.slice(2).replace('_','□');
  picker.replaceChildren(...cycle.map(w=>new Option(notation(w),w)));

  const tray=document.createElement('div'), track=document.createElement('div');
  tray.className='sl-tray'; track.className='sl-track';
  const buttons=['1','2','3'].map(tile=>{
    const button=document.createElement('button');
    button.type='button'; button.className='sl-tile'; button.dataset.tile=tile; button.textContent=tile;
    track.append(button); return button;
  });
  tray.append(track); board.replaceChildren(tray);
  board.tabIndex=0;
  board.setAttribute('role','group');
  board.setAttribute('aria-label','Sliding puzzle. Press an arrow key to slide a tile in that direction.');
  if (!canvas.hasAttribute('tabindex')) canvas.tabIndex=0;
  const ctx=canvas.getContext('2d');
  let word=initial, preview=null, arrival=null;
  let width=0, height=0, radius=0, card=0;
  let nodes=new Map();
  const walk=window.PuzzleWalk.mount(document.getElementById('slide-walk'),()=>{
    solve.stop();
    if (preview) return;
    const moves=adjacent.get(word);
    commit(moves[Math.floor(Math.random()*moves.length)].word);
  });
  const solve=window.PuzzleSolve.mount(document.getElementById('slide-goal'),{
    beforeStart:walk.stop,
    advance() {
      const next=nextTowardGoal();
      if (!next) return false;
      commit(next);
      return word!==goal;
    }
  });

  function drawBoard(animate=false) {
    const state=preview || word;
    board.dataset.state=state;
    board.dataset.selectedState=word;
    board.dataset.motion=String(animate && !preview);
    if (preview) board.dataset.preview=preview; else delete board.dataset.preview;
    for (const button of buttons) {
      const tile=button.dataset.tile, i=state.indexOf(tile);
      const legal=!preview && adjacent.get(word).some(m=>m.tile===tile);
      button.style.setProperty('--col',i%2);
      button.style.setProperty('--row',i>>1);
      button.setAttribute('aria-disabled',String(!legal));
      button.tabIndex=legal ? 0 : -1;
      button.setAttribute('aria-label','Tile '+tile+' in row '+((i>>1)+1)+', column '+(i%2+1)+(legal ? '. Slide into the empty square.' : '.'));
    }
    const remaining=distance.get(state);
    status.textContent=(preview ? 'Preview · ' : '')+(remaining ?
      remaining+(remaining===1?' move':' moves')+' to solved' : 'Solved');
  }

  function line(a,b,color,thickness) {
    ctx.strokeStyle=color; ctx.lineWidth=thickness;
    ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.stroke();
  }
  function outlineBox(x,y,size,color,thickness) {
    ctx.beginPath(); ctx.roundRect(x-size/2,y-size/2,size,size,Math.max(2,size*.19));
    ctx.strokeStyle=color; ctx.lineWidth=thickness; ctx.stroke();
  }
  function drawGraph() {
    if (!width || !height || !nodes.size) return;
    ctx.clearRect(0,0,width,height);
    ctx.lineCap=ctx.lineJoin='round';
    const palette=graphPalettes[document.documentElement.dataset.theme] || graphPalettes.light;
    const weight=Math.max(1.25,Math.min(2.3,radius*.024));
    for (let i=0;i<cycle.length;i++) line(nodes.get(cycle[i]),nodes.get(cycle[(i+1)%cycle.length]),palette.edge,weight);
    const here=nodes.get(word);
    for (const m of adjacent.get(word)) line(here,nodes.get(m.word),palette.possible,weight*1.45);
    if (arrival) {
      const a=nodes.get(arrival);
      line(a,here,palette.route,weight*1.75);
      const dx=here.x-a.x, dy=here.y-a.y, len=Math.hypot(dx,dy);
      const px=(a.x+here.x)/2,py=(a.y+here.y)/2, k=Math.min(4.2,len*.14);
      ctx.fillStyle=palette.route; ctx.beginPath();
      ctx.moveTo(px+k*dx/len,py+k*dy/len);
      ctx.lineTo(px-k*dx/len-k*.8*dy/len,py-k*dy/len+k*.8*dx/len);
      ctx.lineTo(px-k*dx/len+k*.8*dy/len,py-k*dy/len-k*.8*dx/len);
      ctx.closePath(); ctx.fill();
    }
    for (const state of cycle) {
      const {x,y}=nodes.get(state), half=card/2, gap=Math.max(.65,card*.05);
      const cell=(card-3*gap)/2;
      ctx.fillStyle=palette.frame;
      ctx.beginPath(); ctx.roundRect(x-half,y-half,card,card,Math.max(1.6,card*.14)); ctx.fill();
      [...state].forEach((tile,i)=>{
        ctx.fillStyle=colors[tile] || palette.empty;
        const sx=x-half+gap+(i%2)*(gap+cell), sy=y-half+gap+(i>>1)*(gap+cell);
        ctx.beginPath();ctx.roundRect(sx,sy,cell,cell,Math.max(.55,cell*.17));ctx.fill();
      });
      if (state===word || state===preview) {
        const strong=state===word;
        outlineBox(x,y,card+3.2,strong?palette.selected:palette.hover,strong ? 2 : 1.5);
      }
    }
  }
  function resize() {
    const box=canvas.getBoundingClientRect();
    width=box.width; height=box.height;
    if (!width || !height) { if (preview) setPreview(null); return; }
    const dpr=Math.min(window.devicePixelRatio || 1,3);
    const pw=Math.round(width*dpr),ph=Math.round(height*dpr);
    if (canvas.width!==pw || canvas.height!==ph) {canvas.width=pw;canvas.height=ph;}
    ctx.setTransform(pw/width,0,0,ph/height,0,0);
    const span=Math.min(width,height);
    card=Math.max(9,Math.min(25,span*.087));
    radius=Math.max(1,(span-card)/2-Math.max(6,span*.055));
    nodes=new Map(cycle.map((w,i)=>{
      const angle=-Math.PI/2+i*2*Math.PI/cycle.length;
      return [w,{x:width/2+Math.cos(angle)*radius,y:height/2+Math.sin(angle)*radius}];
    }));
    drawGraph();
  }
  function hit(event) {
    const box=canvas.getBoundingClientRect(),x=event.clientX-box.left,y=event.clientY-box.top;
    let result=null, best=Math.max(9,Math.min(24, radius*.245));
    for (const [id,p] of nodes) {
      const distance=Math.hypot(p.x-x,p.y-y);
      if (distance<=best) { best=distance;result=id; }
    }
    return result;
  }
  function setPreview(next) {
    if (next===word) next=null;
    if (preview===next) return;
    preview=next;
    if (preview) canvas.dataset.preview=preview; else delete canvas.dataset.preview;
    drawBoard();drawGraph();
  }
  function commit(next,resetArrival=false) {
    if (!adjacent.has(next)) return;
    const before=word, displayed=preview || word;
    const move=adjacent.get(word).find(m=>m.word===next);
    preview=null;delete canvas.dataset.preview;
    arrival=!resetArrival && move ? before : null;
    word=next;
    canvas.dataset.state=word;
    if (arrival) canvas.dataset.from=arrival; else delete canvas.dataset.from;
    canvas.setAttribute('aria-label','Sliding puzzle graph. Twelve positions in a cycle. Selected '+notation(word)+'.');
    picker.value=word;step.disabled=word===goal;
    drawBoard(Boolean(arrival) && displayed===before);
    drawGraph();
  }
  function keydown(event) {
    const delta=arrows[event.key];
    if (!delta) return;
    event.preventDefault();
    stopPlayback();
    setPreview(null);
    const move=adjacent.get(word).find(m=>m.dx===delta[0] && m.dy===delta[1]);
    if (move) commit(move.word);
  }
  board.addEventListener('focusin',()=>setPreview(null));
  board.addEventListener('keydown',keydown);
  canvas.addEventListener('keydown',keydown);
  canvas.addEventListener('pointermove',event=>{
    if (event.pointerType==='touch') return;
    const next=hit(event);canvas.style.cursor=next?'pointer':'default';setPreview(next);
  });
  canvas.addEventListener('pointerleave',()=>{canvas.style.cursor='';setPreview(null);});
  function stopPlayback() {
    walk.stop();
    solve.stop();
  }
  function pick(next) {
    stopPlayback();
    commit(next);
  }
  function nextTowardGoal() {
    return adjacent.get(word).find(move=>distance.get(move.word)<distance.get(word))?.word;
  }
  canvas.addEventListener('click',event=>{const next=hit(event);if (next) pick(next);});
  track.addEventListener('click',event=>{
    const button=event.target.closest('button[data-tile]');
    if (!button || preview) return;
    const move=adjacent.get(word).find(m=>m.tile===button.dataset.tile);
    if (move) pick(move.word);
  });
  picker.addEventListener('change',()=>pick(picker.value));
  step.addEventListener('click',()=>{
    const next=nextTowardGoal();
    if (next) pick(next);
  });
  reset.addEventListener('click',()=>{
    stopPlayback();
    commit(initial,true);
  });
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener('cayley-themechange', drawGraph);
  commit(initial,true);resize();
})();
