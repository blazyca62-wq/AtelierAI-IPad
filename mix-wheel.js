/* AtelierAI 5.52: hands-on mixing with the user's existing pigment simulation. */
(() => {
  const $=id=>document.getElementById(id);
  const sheet=document.createElement('dialog');sheet.id='mixWheelDialog';
  sheet.setAttribute('aria-labelledby','mwTitle');
  sheet.innerHTML=`<header class="mw-head"><strong id="mwTitle">Farbmischkreis</strong><button type="button" class="secondary" id="mwClose">Schließen</button></header>
  <div class="mw-toolbar"><label for="mwPalette">Palette <select id="mwPalette"></select></label><button type="button" class="secondary" id="mwClear">Neu mischen</button></div>
  <p class="tiny" id="mwPaletteInfo"></p>
  <p class="mw-help">Antippen: hinzufügen / entfernen · Lange drücken: Menge verändern</p>
  <div class="mw-layout"><div class="mw-visual"><div class="mw-scroll"><div id="mwCircle" aria-label="Tubenfarben nach Farbton im malerischen Farbkreis"><div id="mwPreview" role="img" aria-label="Noch keine Farben gemischt"><span id="mwEmpty">Farben antippen</span></div></div></div>
  <div class="mw-result"><strong id="mwResultTitle">Deine Mischung</strong><span id="mwHex"></span></div>
  <div id="mwNeutralLabel" class="tiny">Weiß, Schwarz und neutrale Farben</div><div id="mwNeutrals"></div></div>
  <section class="mw-controls" aria-label="Mengen und Mischrezept"><div id="mwEditor" hidden><label for="mwAmount" id="mwAmountName"></label><div class="mw-amount-line"><input id="mwAmount" type="range" min="0" max="20" step="0.1" value="1"><input id="mwAmountNumber" type="number" min="0" max="1000" step="0.1" value="1" aria-label="Farbmenge in Teilen"><span>Teile</span></div></div>
  <strong>Ausgewählte Farben</strong><div id="mwSelected"></div><p id="mwRecipe" aria-live="polite" aria-atomic="true">Noch keine Farben ausgewählt.</p><p class="tiny">Pigment-Mischvorschau wie in Atelier. Tubenfarben und Färbekraft sind angenähert; reale Mischungen auf der Palette prüfen.</p></section></div>`;
  const style=document.createElement('style');style.textContent=`
    #mixWheelDialog{position:fixed;inset:12px;margin:auto;width:calc(100% - 24px);max-width:1180px;height:calc(100% - 24px);max-height:calc(100dvh - 24px);padding:20px;border:1px solid var(--line);border-radius:14px;background:var(--panel);color:var(--text);overflow:auto;box-sizing:border-box}
    #mixWheelDialog::backdrop{background:rgba(0,0,0,.4)}
    #mixWheelDialog *{box-sizing:border-box}
    #mixWheelDialog .mw-head,#mixWheelDialog .mw-toolbar,#mixWheelDialog .mw-result{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
    #mixWheelDialog .mw-head{margin-bottom:16px;font-size:20px}
    #mixWheelDialog button,#mixWheelDialog select{min-height:44px;touch-action:manipulation}
    #mixWheelDialog .mw-toolbar label{display:flex;gap:10px;align-items:center;flex-wrap:wrap;max-width:100%}
    #mwPalette{max-width:100%;min-width:0;width:min(360px,100%)}
    #mixWheelDialog .mw-help{font-size:14px;margin:10px 0}
    #mixWheelDialog .mw-layout{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:24px;align-items:start}
    #mixWheelDialog .mw-visual,#mixWheelDialog .mw-controls{min-width:0}
    #mixWheelDialog .mw-scroll{width:100%;overflow:auto;padding:2px}
    #mwCircle{position:relative;margin:0 auto}
    #mixWheelDialog .mw-guide{position:absolute;border:1px solid var(--line);border-radius:50%;pointer-events:none}
    #mwPreview{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border-radius:50%;background:#808080;display:flex;align-items:center;justify-content:center;text-align:center;color:white;padding:14px;box-shadow:0 0 0 1px var(--line)}
    #mixWheelDialog .mw-paint{position:absolute;width:44px;height:44px;min-width:44px;padding:0;border:1px solid rgba(128,128,128,.6);border-radius:50%;transform:translate(-50%,-50%);font-size:13px;font-weight:700;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;box-shadow:none}
    #mixWheelDialog .mw-paint[aria-pressed=true]{box-shadow:0 0 0 2px var(--panel),0 0 0 4px var(--text)}
    #mixWheelDialog button:focus-visible{outline:3px solid #007aff;outline-offset:4px}
    #mwNeutrals{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
    #mixWheelDialog .mw-neutral{position:relative;transform:none;width:auto;border-radius:8px;min-height:44px;padding:8px 12px;display:flex;align-items:center;gap:8px;text-align:left}
    #mixWheelDialog .mw-neutral span{max-width:160px;white-space:normal}
    #mixWheelDialog .mw-neutral i{width:24px;height:24px;border-radius:50%;flex:none;border:1px solid var(--line)}
    #mixWheelDialog .mw-neutral[aria-pressed=true]{outline:2px solid var(--text);outline-offset:2px}
    #mixWheelDialog .mw-result{margin:12px 0 18px;font-size:14px}
    #mwHex{font-variant-numeric:tabular-nums}
    #mwEditor{padding:12px 0;margin-bottom:12px;border-bottom:1px solid var(--line)}
    #mwAmountName{display:block;font-weight:700;margin-bottom:10px}
    #mixWheelDialog .mw-amount-line{display:flex;align-items:center;gap:8px}
    #mwAmount{flex:1;min-width:60px;width:100%;min-height:44px;touch-action:pan-y}
    #mwAmountNumber{width:74px;min-height:44px;font-size:16px}
    #mwSelected{margin-top:8px}
    #mixWheelDialog .mw-ingredient{display:flex;align-items:center;gap:6px;padding:6px 0;border-bottom:1px solid var(--line)}
    #mixWheelDialog .mw-ingredient-main{flex:1;min-width:0;display:flex;align-items:center;gap:9px;text-align:left;white-space:normal;padding:8px}
    #mixWheelDialog .mw-dot{height:24px;width:24px;border-radius:50%;flex:none;border:1px solid var(--line)}
    #mixWheelDialog .mw-ingredient-text{min-width:0;overflow-wrap:anywhere}
    #mixWheelDialog .mw-ingredient-amount{display:block;font-size:13px;font-variant-numeric:tabular-nums;margin-top:3px}
    #mixWheelDialog .mw-remove{width:44px;padding:0;flex:none}
    #mwRecipe{line-height:1.5;font-size:14px;overflow-wrap:anywhere}
    @media(max-width:950px){#mixWheelDialog .mw-layout{grid-template-columns:minmax(0,1fr)}#mixWheelDialog .mw-controls{max-width:720px;width:100%;margin:0 auto}#mixWheelDialog .mw-visual{max-width:720px;width:100%;margin:0 auto}}
    @media(max-width:500px){#mixWheelDialog{inset:6px;width:calc(100% - 12px);height:calc(100% - 12px);max-height:calc(100dvh - 12px);padding:12px}#mixWheelDialog .mw-toolbar{align-items:stretch}#mixWheelDialog .mw-toolbar label{width:100%}#mwPalette{flex:1}}
  `;
  document.head.appendChild(style);document.body.appendChild(sheet);
  const palette=$('mwPalette'),circle=$('mwCircle'),preview=$('mwPreview'),amount=$('mwAmount'),number=$('mwAmountNumber');
  const states=new Map();let key=null,colors=[],selected=new Map(),editing=null,lastRGB=null,frame=0,previousFocus=null,firstOpen=true;
  const buttons=new Map(),quantityLabels=new Map();
  const fmt=n=>Number(n).toLocaleString('de-DE',{maximumFractionDigits:1});
  const hex=rgb=>'#'+rgb.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('').toUpperCase();
  const nameOf=c=>c.name+(c.brand?' ('+c.brand+')':'');
  function hueInfo(rgb,name){
    const v=rgb.map(n=>n/255),hi=Math.max(...v),lo=Math.min(...v),d=hi-lo;
    let h=d===0?0:hi===v[0]?60*((v[1]-v[2])/d%6):hi===v[1]?60*((v[2]-v[0])/d+2):60*((v[0]-v[1])/d+4);h=(h+360)%360;
    const namedChromatic=/blue|blau|ultramarin|indigo|green|grün|gruen|viridian|red|rot|crimson|karmin|magenta|rose|yellow|gelb|orange|violet|purple|umber|umbra|sienna|siena|brown|braun|sepia/i.test(name);
    const neutral=/white|weiß|weiss|schwarz|black|grau|gr[ae]y|neutraltinte|silber|silver/i.test(name)||(d<.035&&!namedChromatic);
    // Very dark measured tube colours can lose their hue on screen; keep their pigment family.
    if(!neutral&&hi<.25){
      if(/blue|blau|ultramarin|indigo/i.test(name))h=/cerulean|coelin|cyan/i.test(name)?195:230;
      else if(/green|grün|gruen|viridian/i.test(name))h=/phthalo.*blue/i.test(name)?160:130;
      else if(/umber|umbra|sienna|siena|brown|braun|sepia/i.test(name))h=28;
      else if(/red|rot|crimson|karmin|magenta|rose/i.test(name))h=350;
    }
    return {h,s:hi?d/hi:0,l:(hi+lo)/2,neutral};
  }
  function wheelHue(h){
    const from=[0,30,60,120,240,270,360],to=[0,60,120,180,240,300,360];
    let i=0;while(i<5&&h>from[i+1])i++;
    return to[i]+(h-from[i])/(from[i+1]-from[i])*(to[i+1]-to[i]);
  }
  function refreshPalette(){
    cancelPress();if(frame){cancelAnimationFrame(frame);frame=0;}
    const api=window.AtelierPaletteAPI;if(!api)return;
    key=palette.value||api.currentKey();palette.value=key;
    colors=api.fullPalette(key).map(c=>({id:JSON.stringify([key,c[0],c[2]||'',c[1]]),name:c[0],rgb:c[1].slice(),brand:c[2]||'',...hueInfo(c[1],c[0])}));
    selected=states.get(key)||new Map();states.set(key,selected);
    const valid=new Set(colors.map(c=>c.id));for(const id of selected.keys())if(!valid.has(id))selected.delete(id);
    editing=null;$('mwEditor').hidden=true;
    const own=api.selectedPalette(key).length;
    $('mwPaletteInfo').textContent=(own?'Deine ausgewählten Tubenfarben':'Standardpalette – eigene Tubenfarben unter „Palette“ auswählen')+' · '+colors.length+' Farben';
    buildWheel();renderSelected();renderMix();
  }
  function slotsFor(width){
    const slots=[],middle=width/2,inner=width*.18+32;
    for(let r=width*.45,ring=0;r>=inner;r-=52,ring++){
      const count=Math.floor(2*Math.PI*r/50);
      for(let i=0;i<count;i++){const angle=(i+(ring%2)*.5)*2*Math.PI/count;slots.push({angle,ring,x:middle+r*Math.sin(angle),y:middle-r*Math.cos(angle),r});}
    }
    return slots;
  }
  function buildWheel(){
    for(const el of circle.querySelectorAll('.mw-paint,.mw-guide'))el.remove();$('mwNeutrals').replaceChildren();buttons.clear();
    const chromatic=colors.filter(c=>!c.neutral),neutrals=colors.filter(c=>c.neutral);
    const available=Math.max(280,Math.floor(circle.parentElement.clientWidth||600)-4);
    let width=Math.min(720,available),slots=slotsFor(width);
    // Crowded standard palettes expand rather than shrink finger targets or overlap colours.
    while(slots.length<chromatic.length&&width<1800){width+=20;slots=slotsFor(width);}
    circle.style.width=width+'px';circle.style.height=width+'px';preview.style.width=width*.36+'px';preview.style.height=width*.36+'px';
    const radii=[...new Set(slots.map(s=>s.r))];
    for(const radius of radii){const guide=document.createElement('div');guide.className='mw-guide';guide.style.cssText='left:'+(width/2-radius)+'px;top:'+(width/2-radius)+'px;width:'+radius*2+'px;height:'+radius*2+'px';circle.prepend(guide);}
    const remaining=slots.slice(),rings=radii.length;
    for(const c of chromatic.sort((a,b)=>b.s-a.s||a.h-b.h)){
      const ideal=(120-wheelHue(c.h))*Math.PI/180,preferred=c.l<.22||c.s<.35?Math.max(0,rings-1):0;
      let best=0,cost=Infinity;
      remaining.forEach((slot,i)=>{const diff=Math.atan2(Math.sin(slot.angle-ideal),Math.cos(slot.angle-ideal));const score=diff*diff+Math.abs(slot.ring-preferred)*.12;if(score<cost){cost=score;best=i;}});
      const slot=remaining.splice(best,1)[0];if(!slot)continue;
      const b=makePaint(c,false);b.style.left=slot.x+'px';b.style.top=slot.y+'px';circle.appendChild(b);
    }
    for(const c of neutrals)$('mwNeutrals').appendChild(makePaint(c,true));
    $('mwNeutralLabel').hidden=!neutrals.length;syncButtons();
  }
  function makePaint(c,neutral){
    const b=document.createElement('button');b.type='button';b.className='mw-paint'+(neutral?' mw-neutral secondary':'');b.dataset.colorId=c.id;b.title=nameOf(c)+' · Antippen: auswählen · Lange drücken: Menge';
    if(neutral){const dot=document.createElement('i');dot.style.background=hex(c.rgb);const label=document.createElement('span');label.textContent=nameOf(c);b.append(dot,label);}else{b.style.background=hex(c.rgb);b.style.color=(.299*c.rgb[0]+.587*c.rgb[1]+.114*c.rgb[2])>145?'#111':'#fff';}
    b.setAttribute('aria-label',nameOf(c));buttons.set(c.id,b);
    b.addEventListener('pointerdown',e=>beginPress(e,c,b));
    b.addEventListener('pointermove',e=>{if(press?.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>12)cancelPress();});
    b.addEventListener('pointerup',e=>{if(press?.id!==e.pointerId)return;const held=press.held;cancelPress();e.preventDefault();if(!held)toggle(c);});
    b.addEventListener('pointercancel',cancelPress);b.addEventListener('lostpointercapture',cancelPress);
    b.addEventListener('contextmenu',e=>e.preventDefault());
    b.addEventListener('click',e=>{e.preventDefault();if(e.detail===0)toggle(c);});
    b.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();edit(c);}});
    return b;
  }
  let press=null;
  function cancelPress(){if(press)clearTimeout(press.timer);press=null;}
  function beginPress(e,c,b){
    if(e.button!==0)return;cancelPress();
    press={id:e.pointerId,x:e.clientX,y:e.clientY,held:false,timer:setTimeout(()=>{if(press){press.held=true;edit(c);}},450)};
    b.setPointerCapture?.(e.pointerId);
  }
  function toggle(c){
    if(selected.has(c.id)){selected.delete(c.id);if(editing===c.id){editing=null;$('mwEditor').hidden=true;}}
    else{selected.set(c.id,{color:c,parts:1});}
    renderSelected();syncButtons();scheduleMix();
  }
  function edit(c){
    if(!selected.has(c.id)){selected.set(c.id,{color:c,parts:1});renderSelected();syncButtons();scheduleMix();}
    editing=c.id;const item=selected.get(editing);$('mwEditor').hidden=false;$('mwAmountName').textContent=nameOf(c)+' · Menge';
    amount.max=String(Math.max(20,Math.ceil(item.parts)));amount.value=number.value=String(item.parts);
    // Keep the live colour visible: the editor sits immediately beside or below the circle.
    $('mwEditor').scrollIntoView?.({block:'nearest',behavior:'smooth'});
  }
  function syncButtons(){
    for(const c of colors){const b=buttons.get(c.id);if(!b)continue;const item=selected.get(c.id);b.setAttribute('aria-pressed',String(!!item));b.setAttribute('aria-label',nameOf(c)+(item?' · '+fmt(item.parts)+' Teile':''));if(!c.neutral)b.textContent=item?fmt(item.parts):'';}
  }
  function renderSelected(){
    const list=$('mwSelected');list.replaceChildren();quantityLabels.clear();
    for(const [id,item] of selected){
      const row=document.createElement('div');row.className='mw-ingredient';const b=document.createElement('button');b.type='button';b.className='mw-ingredient-main secondary';
      const dot=document.createElement('span');dot.className='mw-dot';dot.style.background=hex(item.color.rgb);
      const text=document.createElement('span');text.className='mw-ingredient-text';text.textContent=nameOf(item.color);
      const count=document.createElement('span');count.className='mw-ingredient-amount';count.textContent=fmt(item.parts)+' Teile · Menge ändern';text.appendChild(count);quantityLabels.set(id,count);b.append(dot,text);b.onclick=()=>edit(item.color);
      const remove=document.createElement('button');remove.type='button';remove.className='secondary mw-remove';remove.textContent='×';remove.setAttribute('aria-label',nameOf(item.color)+' entfernen');remove.onclick=()=>toggle(item.color);
      row.append(b,remove);list.appendChild(row);
    }
  }
  function changeAmount(value){
    const item=selected.get(editing);if(!item||!Number.isFinite(value))return;
    item.parts=Math.max(0,Math.min(1000,Math.round(value*10)/10));
    amount.max=String(Math.max(20,Math.ceil(item.parts)));amount.value=String(item.parts);
    if(document.activeElement!==number)number.value=String(item.parts);
    quantityLabels.get(editing).textContent=fmt(item.parts)+' Teile · Menge ändern';syncButtons();scheduleMix();
  }
  function scheduleMix(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;renderMix();});}
  function renderMix(){
    const active=[...selected.values()].filter(x=>x.parts>0),total=active.reduce((sum,x)=>sum+x.parts,0);
    if(!total){lastRGB=null;preview.style.background='#808080';$('mwEmpty').hidden=false;$('mwEmpty').textContent=selected.size?'Mengen stehen auf 0':'Farben antippen';$('mwHex').textContent='';$('mwRecipe').textContent=selected.size?'Mindestens einer Farbe eine Menge größer als 0 geben.':'Noch keine Farben ausgewählt.';preview.setAttribute('aria-label','Noch keine Mischung');return;}
    try{
      lastRGB=window.AtelierPaletteAPI.mixRgb(active.map(x=>x.color.rgb),active.map(x=>x.parts),key);
      preview.style.background=hex(lastRGB);preview.setAttribute('aria-label','Mischfarbe '+hex(lastRGB));$('mwEmpty').hidden=true;$('mwHex').textContent=hex(lastRGB);
      $('mwRecipe').textContent=active.map(x=>fmt(x.parts)+' Teil'+(x.parts===1?'':'e')+' '+nameOf(x.color)).join(' + ');
    }catch(error){$('mwRecipe').textContent='Mischvorschau nicht verfügbar. '+error.message;}
  }
  function open(){
    const api=window.AtelierPaletteAPI;if(!api)return;
    previousFocus=document.activeElement;
    if(!palette.options.length)for(const option of $('paintPalette').options){const o=document.createElement('option');o.value=option.value;o.textContent=option.textContent;palette.appendChild(o);}
    if(firstOpen){palette.value=api.currentKey();firstOpen=false;}
    if(!sheet.open)sheet.showModal();refreshPalette();$('mwClose').focus({preventScroll:true});
  }
  $('mwClose').onclick=()=>sheet.close();sheet.addEventListener('close',()=>{cancelPress();if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});});
  palette.addEventListener('change',refreshPalette);$('mwClear').onclick=()=>{selected.clear();editing=null;$('mwEditor').hidden=true;renderSelected();syncButtons();scheduleMix();};
  amount.addEventListener('input',()=>changeAmount(Number(amount.value)));number.addEventListener('input',()=>{if(number.value!=='')changeAmount(Number(number.value));});
  number.addEventListener('change',()=>{if(selected.has(editing))number.value=String(selected.get(editing).parts);});
  let resizeFrame=0;window.addEventListener('resize',()=>{if(sheet.open&&!resizeFrame)resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;cancelPress();buildWheel();});});
  $('mixWheelLaunch').addEventListener('click',open);
  window.AtelierMixWheel={open};
})();
