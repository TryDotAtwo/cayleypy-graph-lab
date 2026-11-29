(() => {
  'use strict';

  // Each disk has its own upper and lower lacquer tones.
  const finishes = {
    gold: ['#ffce77', '#eeb255', '#cc863c', '#9e652f'],
    blue: ['#a5b7f3', '#899edf', '#667fc2', '#4d63a4'],
    teal: ['#93e4d9', '#56c8c0', '#36978f', '#286f69'],
    violet: ['#dbc1f6', '#c1a3eb', '#9975c6', '#77539d'],
    green: ['#c4e595', '#9fcb75', '#72a658', '#47783b'],
    coral: ['#ffab86', '#ed8869', '#d56649', '#aa503d']
  };
  const rodTop = 45, floorY = 140;
  const pegs = ['A', 'B', 'C'];
  const pegX = peg => (pegs.indexOf(peg) + .5) * 140;
  const smooth = t => t*t*(3-2*t);
  const blend = (a,b,t) => a+(b-a)*t;

  function mount(root, model, {onMove} = {}) {
    const {size, disks, moves} = model;
    const thick=Math.min(16,78/size);
    const radii=disks.map((_,i)=>59-28*i/Math.max(1,size-1));
    const indices=Array.from(disks.keys());
    const stackAt=(word,peg,skip=-1)=>indices.filter(d=>word[d]===peg && d!==skip);
    const restingY=(word,disk)=>floorY-thick*(stackAt(word,word[disk]).indexOf(disk)+1);
    const field=document.createElement('div');
    field.className='hn-playfield';
    const art=document.createElement('canvas');
    art.className='hn-art';
    art.setAttribute('aria-hidden','true');
    const targets=document.createElement('div');
    targets.className='hn-pegs';
    targets.setAttribute('role','group');
    targets.setAttribute('aria-label','Tower of Hanoi pegs');
    const buttons=pegs.map(peg=>{
      const button=document.createElement('button'), label=document.createElement('span');
      button.type='button';
      button.className='hn-peg';
      button.dataset.peg=peg;
      label.textContent=peg;
      button.append(label);
      targets.append(button);
      return button;
    });
    const previewLabel=document.createElement('span');
    previewLabel.className='hn-preview';
    previewLabel.setAttribute('aria-hidden','true');
    previewLabel.hidden=true;
    field.append(art,targets,previewLabel);
    root.classList.add('hn-board');
    root.replaceChildren(field);
    const ctx=art.getContext('2d'), motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    let word=model.initial, preview=null, selected=null, animation=null, frame=0, width=0, height=0, disposed=false;

    function paint(now=performance.now()) {
      if (!width || !height || disposed) return;
      ctx.clearRect(0,0,width,height);
      const s=Math.min(width/420,height/162);
      ctx.save();
      ctx.translate((width-420*s)/2,(height-162*s)*.7);
      ctx.scale(s,s);
      function ellipse(x,y,rx,ry,fill) {
        ctx.fillStyle=fill; ctx.beginPath(); ctx.ellipse(x,y,rx,ry,0,0,2*Math.PI); ctx.fill();
      }
      function gradient(x1,y1,x2,y2,stops) {
        const g=ctx.createLinearGradient(x1,y1,x2,y2);
        stops.forEach(([pos,color])=>g.addColorStop(pos,color)); return g;
      }
      function slab(points,fill) {
        ctx.fillStyle=fill; ctx.beginPath();
        points.forEach((v,i)=>{
          const prev=points[(i+points.length-1)%points.length], next=points[(i+1)%points.length];
          const towards=q=>{
            const n=Math.min(.25,3/Math.hypot(q[0]-v[0],q[1]-v[1]));
            return [blend(v[0],q[0],n),blend(v[1],q[1],n)];
          };
          const a=towards(prev), b=towards(next);
          if (!i) ctx.moveTo(...a); else ctx.lineTo(...a);
          ctx.quadraticCurveTo(...v,...b);
        });
        ctx.closePath(); ctx.fill();
      }
      function rod(x,bottom) {
        const grain=gradient(x-4.4,0,x+4.4,0,[[0,'#9b764e'],[.23,'#d6b68b'],[.48,'#f1dbb6'],[.78,'#d2b38a'],[1,'#a7835c']]);
        ctx.fillStyle=grain;
        ctx.fillRect(x-4.4,rodTop,8.8,bottom-rodTop);
        ellipse(x,bottom,4.4,1.25,grain);
        ellipse(x,rodTop,4.4,1.65,'#dfc29d');
      }
      function disk(d,x,y) {
        const r=radii[d], ry=r*.182, c=finishes[disks[d].color];
        const wall=gradient(x-r,y,x+r,y+thick,[[0,c[3]],[.18,c[2]],[.6,c[1]],[1,c[2]]]);
        ctx.fillStyle=wall; ctx.beginPath(); ctx.moveTo(x-r,y);
        ctx.lineTo(x-r,y+thick-1);
        ctx.ellipse(x,y+thick-1,r,ry,0,Math.PI,0,true);
        ctx.lineTo(x+r,y); ctx.closePath(); ctx.fill();
        ellipse(x,y,r,ry,gradient(x-r,y-ry,x+r,y+ry,[[0,c[0]],[.8,c[1]],[1,c[2]]]));
        ctx.beginPath(); ctx.ellipse(x,y,r-.5,ry-.4,0,.12,Math.PI-.08);
        ctx.strokeStyle='rgba(255,255,255,.40)'; ctx.lineWidth=1; ctx.stroke();
        ellipse(x,y,6.8,2.7,c[3]); ellipse(x,y+.45,5.4,1.95,'#665349');
      }
      ctx.save();
      ctx.translate(210,152); ctx.scale(194,9);
      const shadow=ctx.createRadialGradient(0,0,.1,0,0,1);
      shadow.addColorStop(0,'rgba(66,42,53,.16)');shadow.addColorStop(1,'rgba(66,42,53,0)');
      ctx.fillStyle=shadow; ctx.fillRect(-1,-1,2,2); ctx.restore();
      slab([[5,143],[415,143],[411,155],[9,155]],
        gradient(0,142,0,155,[[0,'#c79463'],[1,'#a47954']]));
      slab([[16,124],[403,124],[415,145],[5,145]],
        gradient(0,123,22,146,[[0,'#efd6af'],[1,'#ddba8f']]));

      const t=animation ? Math.min(1,Math.max(0,(now-animation.started)/500)) : 1;
      if (motion.matches || t>=1) animation=null;
      const displayed=preview ?? word;
      const moving=preview ? null : animation;
      for (const peg of pegs) {
        const x=pegX(peg), stack=stackAt(displayed,peg,moving?.disk);
        // The shaft terminates inside the uppermost disk's actual central hole.
        ellipse(x,floorY,7,2.7,'#bd9871');
        rod(x,floorY);
        stack.forEach((d,i)=>disk(d,x,floorY-thick*(i+1)));
        if (stack.length) rod(x,floorY-thick*stack.length);
      }
      if (moving) {
        const m=moving, x1=pegX(m.from), x2=pegX(m.to), high=13;
        let x=x1, y=high, peg=null;
        if (t<.30) {
          y=blend(m.y1,high,smooth(t/.30)); peg=m.from;
        } else if (t<.68) {
          x=blend(x1,x2,smooth((t-.30)/.38));
        } else {
          x=x2; y=blend(high,m.y2,smooth((t-.68)/.32)); peg=m.to;
        }
        disk(m.disk,x,y);
        if (peg && y>rodTop) rod(x,y);
        if (!frame) frame=requestAnimationFrame(stamp=>{ frame=0;paint(stamp); });
      }
      ctx.restore();
    }

    function resize() {
      const rect=art.getBoundingClientRect();
      width=rect.width; height=rect.height;
      const ratio=Math.min(window.devicePixelRatio || 1,2.5);
      art.width=Math.round(width*ratio); art.height=Math.round(height*ratio);
      ctx.setTransform(ratio,0,0,ratio,0,0); paint();
    }
    function sync() {
      const legalMoves=moves(word);
      for (const button of buttons) {
        const peg=button.dataset.peg, stack=stackAt(word,peg);
        const destination=selected && legalMoves.some(m=>m.from===selected && m.to===peg);
        const source=legalMoves.some(m=>m.from===peg);
        button.disabled=!source && !destination;
        button.classList.toggle('is-target',Boolean(destination));
        button.setAttribute('aria-pressed',String(selected===peg));
        const inventory=stack.length ? stack.map(d=>disks[d].name+' ('+disks[d].color+')').join(', ')+', bottom to top' : 'empty';
        const action=destination ? '. Move here' : selected===peg ? '. Selected' : source ? '. Select top disk' : '';
        button.setAttribute('aria-label','Peg '+peg+', '+inventory+action);
      }
    }
    function click(event) {
      const button=event.target.closest('button[data-peg]');
      if (!button || button.disabled) return;
      const peg=button.dataset.peg, legalMoves=moves(word);
      if (selected===peg) { selected=null; sync(); return; }
      if (selected && legalMoves.some(m=>m.from===selected && m.to===peg)) {
        const from=selected;
        selected=null;
        if (onMove) onMove(from,peg);
        sync();
      } else if (legalMoves.some(m=>m.from===peg)) {
        selected=peg; sync();
      }
    }
    function showPreview(next) {
      preview=next && next!==word ? next : null;
      if (preview) root.dataset.preview=preview;
      else delete root.dataset.preview;
      previewLabel.hidden=!preview;
      previewLabel.textContent=preview ? 'Preview '+preview : '';
    }
    function setPreview(next) {
      if (next===preview) return;
      showPreview(next);
      paint();
    }
    function setState(next,{fromWord}={}) {
      if (!moves(next)) throw new RangeError('Invalid Hanoi configuration');
      if (disposed) return;
      selected=null;
      cancelAnimationFrame(frame);
      frame=0;
      const move=moves(fromWord)?.find(m=>m.word===next);
      animation=move && !motion.matches ? {...move,y1:restingY(fromWord,move.disk),y2:restingY(next,move.disk),started:performance.now()} : null;
      word=next;
      root.dataset.state=word;
      showPreview(null);
      sync(); paint();
    }
    targets.addEventListener('click',click);
    const observer=new ResizeObserver(resize); observer.observe(art);
    setState(word); resize();
    return {setState, setPreview, destroy() {
      disposed=true;observer.disconnect();cancelAnimationFrame(frame);targets.removeEventListener('click',click);
    }};
  }
  window.HanoiBoard={mount};
})();
