/* AtelierAI 5.58: inspect and continue existing recipes without a new recipe search. */
(() => {
  const $=id=>document.getElementById(id);
  const sheet=document.createElement('dialog');sheet.id='mixWheelDialog';
  sheet.setAttribute('aria-labelledby','mwTitle');
  sheet.innerHTML=`<header class="mw-head"><strong id="mwTitle">Farbmischkreis</strong><div id="mwLivePreview" role="img" aria-label="Aktuelle Mischung" hidden></div><button type="button" class="secondary" id="mwClose">Schließen</button></header>
  <div class="mw-toolbar"><label for="mwPalette">Palette <select id="mwPalette"></select></label><button type="button" class="secondary" id="mwClear">Neu mischen</button></div>
  <p class="tiny" id="mwPaletteInfo"></p>
  <p class="mw-help">Farbe antippen: rechts mischen und dosieren · Erneut antippen: entfernen</p>
  <p id="mwImportInfo" class="tiny" role="status" hidden></p><div id="mwOriginalPreview" class="tiny" hidden><span>Originalvorschau</span><span id="mwOriginalSwatch" role="img" aria-label="Originalvorschau des übernommenen Rezepts"></span></div>
  <div class="mw-layout"><div class="mw-visual"><div class="mw-scroll"><div class="mw-wheel-scroll"><div id="mwCircle" aria-label="Tubenfarben nach Farbton im malerischen Farbkreis"></div></div><div id="mwPreview" role="img" aria-label="Noch keine Farben gemischt"><span id="mwEmpty">Farben antippen</span></div></div>
  <div class="mw-result"><strong id="mwResultTitle">Deine Mischung</strong><span id="mwHex"></span></div>
  <div class="tiny mw-orientation">Gelb oben · Rot rechts unten · Blau links unten</div><div id="mwNeutralLabel" class="tiny">Weiß, Schwarz und neutrale Farben</div><div id="mwNeutrals"></div></div>
  <section class="mw-controls" aria-label="Mengen und Mischrezept"><strong>Deine Farben · Mengen in Teilen</strong><p class="tiny">Links feinste Zugaben, rechts größere Mengen. Neue Farben starten mit 0,01 Teilen.</p><div id="mwSelected"></div><p id="mwRecipe" aria-live="polite" aria-atomic="true">Noch keine Farben ausgewählt.</p><p class="tiny" id="mwColorSource">Pigmentvorschau · Reale Mischungen auf der Palette prüfen.</p></section></div>`;
  const style=document.createElement('style');style.textContent=`
    #mixWheelDialog{position:fixed;inset:8px;margin:auto;width:calc(100% - 16px);max-width:1600px;height:calc(100% - 16px);max-height:calc(100dvh - 16px);padding:12px;border:1px solid var(--line);border-radius:14px;background:var(--panel);color:var(--text);overflow:hidden;box-sizing:border-box}
    #mixWheelDialog[open]{display:flex;flex-direction:column;gap:5px}
    #mixWheelDialog::backdrop{background:rgba(0,0,0,.4)}
    #mixWheelDialog *{box-sizing:border-box}
    #mixWheelDialog .mw-head,#mixWheelDialog .mw-toolbar,#mixWheelDialog .mw-result{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
    #mixWheelDialog .mw-head{position:static;background:var(--panel);margin:0;padding:0;font-size:20px;min-height:44px;flex:none}
    #mixWheelDialog #mwLivePreview{display:none}
    #mwTargetBar:not([hidden]){display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    #mwTargetBefore{width:24px;height:24px;border:1px solid var(--line);border-radius:4px}
    #mwLivePreview[hidden]{display:none}
    #mixWheelDialog button,#mixWheelDialog select{min-height:44px;touch-action:manipulation}
    #mixWheelDialog .mw-toolbar{flex:none;gap:8px}
    #mixWheelDialog .mw-head .mw-toolbar{flex:1;min-width:0;flex-wrap:nowrap;justify-content:center;margin:0 8px}
    #mixWheelDialog .mw-toolbar label{display:flex;gap:8px;align-items:center;max-width:100%;flex:1;min-width:0}
    #mwPalette{max-width:100%;min-width:0;width:clamp(150px,24vw,320px)}
    #mixWheelDialog .mw-help{font-size:13px;margin:0;flex:none}
    #mixWheelDialog #mwPaletteInfo{margin:0;flex:none}
    #mixWheelDialog #mwImportInfo{margin:0;flex:none}
    #mwOriginalPreview{display:flex;align-items:center;gap:8px;margin:4px 0 8px}
    #mwOriginalPreview[hidden]{display:none}
    #mwOriginalSwatch{display:block;width:52px;height:30px;border:1px solid var(--line);border-radius:4px}
    #mixWheelDialog .mw-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(250px,32%);gap:12px;align-items:stretch;min-height:0;flex:1;overflow:hidden}
    #mixWheelDialog .mw-visual{width:100%;margin:0;min-height:0;display:flex;flex-direction:column;gap:5px}
    #mixWheelDialog .mw-controls{width:100%;margin:0;min-height:0;overflow:auto;overscroll-behavior:contain;padding:5px 6px 8px 0;border-left:1px solid var(--line);padding-left:12px}
    #mixWheelDialog .mw-visual,#mixWheelDialog .mw-controls{min-width:0}
    #mixWheelDialog .mw-scroll{position:relative;width:100%;overflow:hidden;min-height:0;flex:1}
    #mixWheelDialog .mw-wheel-scroll{position:absolute;inset:0;overflow:auto;padding:4px;display:flex;overscroll-behavior:contain}
    #mwCircle{position:relative;margin:auto;flex:none}
    #mixWheelDialog .mw-guide{position:absolute;border:1px solid var(--line);border-radius:50%;pointer-events:none}
    #mwPreview{z-index:2;position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);border-radius:50%;background:#808080;display:flex;align-items:center;justify-content:center;text-align:center;color:white;padding:14px;box-shadow:0 0 0 1px var(--line)}
    #mixWheelDialog .mw-paint{position:absolute;width:var(--mw-paint-size,76px);height:var(--mw-paint-size,76px);min-width:var(--mw-paint-size,76px);padding:2px;border:1px solid rgba(128,128,128,.6);border-radius:50%;transform:translate(-50%,-50%);font-size:11px;font-weight:500;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;box-shadow:none;white-space:normal;line-height:1.1}
    #mixWheelDialog .mw-paint-name{display:block;overflow-wrap:anywhere}
    #mixWheelDialog .mw-paint-quantity{position:absolute;right:-4px;top:-5px;display:block;font-weight:700;padding:2px 4px;border-radius:6px;background:var(--panel);color:var(--text);border:1px solid var(--line);font-size:10px}
    #mixWheelDialog .mw-paint-quantity[hidden]{display:none}
    #mixWheelDialog .mw-paint[aria-pressed=true]{box-shadow:0 0 0 2px var(--panel),0 0 0 4px var(--text)}
    #mixWheelDialog button:focus-visible{outline:3px solid #007aff;outline-offset:4px}
    #mwNeutrals{display:flex;gap:6px;flex-wrap:wrap;margin-top:0;overflow:auto;max-height:24%;flex:none;padding:3px}
    #mixWheelDialog .mw-neutral{position:relative;transform:none;width:auto;height:auto;min-width:44px;border-radius:8px;min-height:44px;padding:6px 8px;display:flex;align-items:center;gap:6px;text-align:left;font-size:12px}
    #mixWheelDialog .mw-neutral span{max-width:160px;white-space:normal}
    #mixWheelDialog .mw-neutral i{width:24px;height:24px;border-radius:50%;flex:none;border:1px solid var(--line)}
    #mixWheelDialog .mw-neutral[aria-pressed=true]{outline:2px solid var(--text);outline-offset:2px}
    #mixWheelDialog .mw-result{margin:0;font-size:14px;flex:none}
    #mwHex{font-variant-numeric:tabular-nums}
    #mwSelected{margin-top:8px}
    #mixWheelDialog .mw-ingredient{padding:8px 0;border-bottom:1px solid var(--line)}
    #mixWheelDialog .mw-ingredient-heading{display:flex;align-items:center;gap:6px;margin-bottom:2px}
    #mixWheelDialog .mw-ingredient-label{display:flex;align-items:center;gap:6px;flex:1;min-width:0;font-size:14px;font-weight:700}
    #mixWheelDialog .mw-amount-line{display:flex;align-items:center;gap:10px}
    #mixWheelDialog .mw-amount-number{width:80px;min-height:44px;font-size:16px;flex:none}
    #mixWheelDialog .mw-amount-range{width:100%;min-width:0;height:64px;margin:0;touch-action:pan-y;appearance:none;-webkit-appearance:none;background:transparent}
    #mixWheelDialog .mw-amount-range::-webkit-slider-runnable-track{height:16px;border-radius:8px;background:var(--line)}
    #mixWheelDialog .mw-amount-range::-webkit-slider-thumb{-webkit-appearance:none;width:40px;height:40px;border-radius:50%;margin-top:-12px;background:var(--text);border:3px solid var(--panel);box-shadow:0 0 0 1px var(--text)}
    #mixWheelDialog .mw-amount-range::-moz-range-track{height:16px;border-radius:8px;background:var(--line)}
    #mixWheelDialog .mw-amount-range::-moz-range-thumb{width:34px;height:34px;border-radius:50%;background:var(--text);border:3px solid var(--panel)}
    #mixWheelDialog .mw-dot{height:20px;width:20px;border-radius:50%;flex:none;border:1px solid var(--line)}
    #mixWheelDialog .mw-ingredient-text{min-width:0;overflow-wrap:anywhere}
    #mixWheelDialog .mw-ingredient-amount{display:none;font-size:15px;font-variant-numeric:tabular-nums;margin-left:auto;white-space:nowrap}
    #mixWheelDialog .mw-remove{width:44px;padding:0;flex:none}
    #mwRecipe{line-height:1.4;font-size:13px;overflow-wrap:anywhere}
    @media(max-width:650px){#mixWheelDialog{inset:4px;width:calc(100% - 8px);height:calc(100% - 8px);max-height:calc(100dvh - 8px);padding:8px}#mixWheelDialog .mw-layout{grid-template-columns:1fr;grid-template-rows:minmax(0,1fr) minmax(0,1fr);gap:8px}#mixWheelDialog .mw-controls{border-left:0;border-top:1px solid var(--line);padding-left:0}#mixWheelDialog .mw-head{font-size:17px}#mixWheelDialog .mw-head .mw-toolbar{order:3;flex-basis:100%;margin:0}#mwPalette{flex:1;width:100%}#mixWheelDialog .mw-help{font-size:12px}}
  `;
  document.head.appendChild(style);document.body.appendChild(sheet);
  sheet.querySelector('.mw-head').insertBefore(sheet.querySelector('.mw-toolbar'),$('mwClose'));
  sheet.querySelector('.mw-controls').insertBefore($('mwImportInfo'),sheet.querySelector('.mw-controls > p'));
  $('mwImportInfo').after($('mwOriginalPreview'));
  const palette=$('mwPalette'),circle=$('mwCircle'),preview=$('mwPreview');
  const targetBar=document.createElement('div');
  targetBar.hidden=true;
  targetBar.innerHTML='<span id="mwTargetBefore" role="img" aria-label="Bisherige Zielfarbe"></span><button type="button" class="secondary" id="mwTargetReset">Automatische Zielfarbe</button><button type="button" id="mwTargetApply">Als Zielfarbe übernehmen</button>';
  targetBar.id='mwTargetBar';
  sheet.querySelector('.mw-head').append(targetBar);
  let states=new Map(),imports=new Map(),targetSession=null;let key=null,colors=[],selected=new Map(),lastRGB=null,frame=0,previousFocus=null,firstOpen=true,paintSize=76;
  const buttons=new Map(),rows=new Map();
  const fmt=n=>Number(n).toLocaleString('de-DE',{maximumFractionDigits:4});
  const dose=.01;
  const toParts=(position,max)=>dose*Math.expm1(position/1000*Math.log1p(max/dose));
  const toPosition=(parts,max)=>1000*Math.log1p(parts/dose)/Math.log1p(max/dose);
  const hex=rgb=>'#'+rgb.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('').toUpperCase();
  const nameOf=c=>c.name+(c.brand?' ('+c.brand+')':'');
  const hueFamily=h=>Math.floor(((h+30)%360)/60);
  const familyNames=['Rot','Orange','Gelb','Grün','Blau','Violett'];
  function compactName(c){
    if(paintSize>=64)return nameOf(c);
    return c.name.replace(/\s*\(Yellow Shade\)/g,' Y.S.').replace(/Cadmium/g,'Cd.').replace(/Permanent/g,'Perm.').replace(/Alizarin/g,'Aliz.').replace(/Crimson/g,'Crim.').replace(/Ultramarine/g,'Ultr.').replace(/Dioxazine/g,'Diox.').replace(/Cerulean/g,'Cerul.').replace(/Phthalo/g,'Phth.').replace(/Cobalt/g,'Cob.').replace(/Magenta/g,'Mag.').replace(/Yellow/g,'Yell.').replace(/French/g,'Fr.').replace(/Light/g,'Lt.').replace(/Medium/g,'Med.').replace(/\s*\(Red Shade\)/g,' R.S.').replace(/\s*\(Blue Shade\)/g,' B.S.').replace(/\s+Hue/g,'');
  }
  function hueInfo(rgb,name){
    const v=rgb.map(n=>n/255),hi=Math.max(...v),lo=Math.min(...v),d=hi-lo;
    let h=d===0?0:hi===v[0]?60*((v[1]-v[2])/d%6):hi===v[1]?60*((v[2]-v[0])/d+2):60*((v[0]-v[1])/d+4);h=(h+360)%360;
    const namedChromatic=/blue|blau|ultramarin|indigo|green|grün|gruen|viridian|red|rot|crimson|karmin|magenta|rose|yellow|gelb|orange|violet|purple|umber|umbra|sienna|siena|brown|braun|sepia/i.test(name);
    const neutral=/white|weiß|weiss|schwarz|black|grau|gr[ae]y|neutraltinte|silber|silver/i.test(name)||(d<.035&&!namedChromatic);
    return {h,s:hi?d/hi:0,l:(hi+lo)/2,neutral,family:hueFamily(wheelHue(h))};
  }
  function wheelHue(h){
    const from=[0,30,60,120,240,270,360],to=[0,60,120,180,240,300,360];
    let i=0;while(i<5&&h>from[i+1])i++;
    return to[i]+(h-from[i])/(from[i+1]-from[i])*(to[i+1]-to[i]);
  }
  function refreshPalette(){
    if(frame){cancelAnimationFrame(frame);frame=0;}
    const api=window.AtelierPaletteAPI;if(!api)return;
    key=palette.value||api.currentKey();palette.value=key;
    const chart=key==='artisan'?window.AtelierArtisanSwatches?.colors:null,context=imports.get(key);
    colors=api.fullPalette(key).map(c=>{
      const ref=chart?.[c[0]],rgb=(ref?.rgb||c[1]).slice();
      const brand=c[2]||'',tubeId=(brand==='Horadam'?'horadam':brand==='Akademie'?'akademie':key)+'::'+c[0];
      return {id:JSON.stringify([key,c[0],brand,rgb]),name:c[0],rgb,mixRGB:context?c[1].slice():rgb.slice(),tubeId,brand,code:ref?.code||null,...hueInfo(rgb,c[0])};
    });
    if(context){
      for(const part of context.components){
        let c=part.tubeId?colors.find(c=>c.tubeId===part.tubeId):null;
        if(!c){
          const ref=part.kind==='tube'&&chart?.[part.name],rgb=(ref?.rgb||part.rgb).slice();
          c={id:JSON.stringify([key,part.tubeId||part.name,part.brand||'',rgb,part.kind]),name:part.name,rgb,mixRGB:part.rgb.slice(),tubeId:part.tubeId||null,brand:part.brand||'',code:ref?.code||null,...hueInfo(rgb,part.name)};
          colors.push(c);
        }else c.mixRGB=part.rgb.slice();
        part.wheelId=c.id;
      }
    }
    selected=states.get(key)||new Map();states.set(key,selected);
    if(context?.pending){
      selected.clear();for(const part of context.components){const existing=selected.get(part.wheelId);if(existing)existing.parts+=part.parts;else selected.set(part.wheelId,{color:colors.find(c=>c.id===part.wheelId),parts:part.parts});}
      context.pending=false;
    }else for(const [id,item] of selected){const c=colors.find(c=>c.id===id);if(c)item.color=c;}
    const valid=new Set(colors.map(c=>c.id));for(const id of selected.keys())if(!valid.has(id))selected.delete(id);
    const own=api.selectedPalette(key).length;
    $('mwPaletteInfo').textContent=(own?'Deine ausgewählten Tubenfarben':'Standardpalette – eigene Tubenfarben unter „Palette“ auswählen')+' · '+colors.length+' Farben';
    const source=$('mwColorSource');source.replaceChildren();
    if(chart){const link=document.createElement('a');link.href=window.AtelierArtisanSwatches.source_page;link.target='_blank';link.rel='noopener noreferrer';link.textContent='Winsor & Newton Artisan-Farbkarte';source.append('Farbfelder nach ',link,'. Bildschirmnäherung; Mischungen auf der Palette prüfen.');}
    else source.textContent='Pigmentvorschau · Reale Mischungen auf der Palette prüfen.';
    const info=$('mwImportInfo');info.hidden=!context;info.textContent=context?'Übernommen: '+context.label+(context.coverage<1?' · '+Math.round(context.coverage*100)+' % Farbauftrag auf Weiß':'')+(context.note?' · '+context.note:''):'';
    if(context)source.append(' Rezeptvorschau und Herstellermuster können abweichen.');
    const original=$('mwOriginalPreview');original.hidden=!context?.rgb;if(context?.rgb){$('mwOriginalSwatch').style.background=hex(context.rgb);$('mwOriginalSwatch').setAttribute('aria-label','Originalvorschau '+hex(context.rgb));}
    buildWheel();renderSelected();renderMix();
  }
  function slotsFor(width,size){
    const slots=[],middle=width/2,inner=width*.17+size/2+8,gap=size+6;
    for(let r=width/2-size/2-6,ring=0;r>=inner;r-=gap,ring++){
      const count=Math.floor(2*Math.PI*r/gap);
      for(let i=0;i<count;i++){const angle=(i+(ring%2)*.5)*2*Math.PI/count,h=(120-angle*180/Math.PI+720)%360;slots.push({angle,ring,x:middle+r*Math.sin(angle),y:middle-r*Math.cos(angle),r,family:hueFamily(h)});}
    }
    return slots;
  }
  function enoughSlots(paints,slots){
    const need=Array(6).fill(0),have=Array(6).fill(0);for(const p of paints)need[p.family]++;for(const s of slots)have[s.family]++;
    return need.every((n,i)=>n<=have[i]);
  }
  // Assign all paints together so that crowded hue families share the nearby slots.
  // A greedy pass could leave the last earth colour stranded beside an unrelated blue.
  function assignSlots(paints,slots,rings){
    const n=paints.length,m=slots.length,u=new Float64Array(n+1),v=new Float64Array(m+1),match=new Int32Array(m+1),way=new Int32Array(m+1);
    const costs=paints.map(c=>{const ideal=(120-wheelHue(c.h))*Math.PI/180,preferred=c.l<.22||c.s<.35?Math.max(0,rings-1):0;return slots.map(s=>{if(s.family!==c.family)return 1e9;const d=Math.atan2(Math.sin(s.angle-ideal),Math.cos(s.angle-ideal));return d*d+d*d*d*d*.25+Math.abs(s.ring-preferred)*.025;});});
    for(let i=1;i<=n;i++){
      match[0]=i;let j0=0;const min=new Float64Array(m+1).fill(Infinity),used=new Uint8Array(m+1);
      do{
        used[j0]=1;const i0=match[j0];let delta=Infinity,j1=0;
        for(let j=1;j<=m;j++)if(!used[j]){const cost=costs[i0-1][j-1]-u[i0]-v[j];if(cost<min[j]){min[j]=cost;way[j]=j0;}if(min[j]<delta){delta=min[j];j1=j;}}
        for(let j=0;j<=m;j++)if(used[j]){u[match[j]]+=delta;v[j]-=delta;}else min[j]-=delta;
        j0=j1;
      }while(match[j0]);
      do{const next=way[j0];match[j0]=match[next];j0=next;}while(j0);
    }
    const result=new Array(n);for(let j=1;j<=m;j++)if(match[j])result[match[j]-1]=slots[j-1];return result;
  }
  function buildWheel(){
    for(const el of circle.querySelectorAll('.mw-paint,.mw-guide'))el.remove();$('mwNeutrals').replaceChildren();buttons.clear();
    const chromatic=colors.filter(c=>!c.neutral),neutrals=colors.filter(c=>c.neutral);
    for(const c of neutrals)$('mwNeutrals').appendChild(makePaint(c,true));
    $('mwNeutralLabel').hidden=!neutrals.length;
    const area=circle.parentElement;
    let width=Math.max(180,Math.floor(Math.min(area.clientWidth||600,area.clientHeight||600))-8),slots;
    paintSize=76;
    while(paintSize>44&&!enoughSlots(chromatic,slotsFor(width,paintSize)))paintSize-=2;
    slots=slotsFor(width,paintSize);
    // Ring counts change in discrete steps. Try nearby smaller diameters before growing.
    if(!enoughSlots(chromatic,slots))for(let w=width-1;w>=Math.max(180,width-30);w--){const candidate=slotsFor(w,paintSize);if(enoughSlots(chromatic,candidate)){width=w;slots=candidate;break;}}
    // Very extensive catalogues may scroll inside the palette; the mixture remains fixed.
    while(!enoughSlots(chromatic,slots)&&width<2400){width+=1;slots=slotsFor(width,paintSize);}
    circle.style.setProperty('--mw-paint-size',paintSize+'px');
    circle.style.width=width+'px';circle.style.height=width+'px';
    const previewSize=Math.max(100,Math.floor(Math.min(area.clientWidth*.45,area.clientHeight*.45,(Math.min(...slots.map(s=>s.r))-paintSize/2-6)*2)));
    preview.style.width=previewSize+'px';preview.style.height=previewSize+'px';
    const radii=[...new Set(slots.map(s=>s.r))];
    for(const radius of radii){const guide=document.createElement('div');guide.className='mw-guide';guide.style.cssText='left:'+(width/2-radius)+'px;top:'+(width/2-radius)+'px;width:'+radius*2+'px;height:'+radius*2+'px';circle.prepend(guide);}
    const positions=assignSlots(chromatic,slots,radii.length);
    for(let i=0;i<chromatic.length;i++){
      const c=chromatic[i],slot=positions[i];if(!slot)continue;
      const b=makePaint(c,false);b.style.left=slot.x+'px';b.style.top=slot.y+'px';b.dataset.hueFamily=familyNames[c.family];b.dataset.slotFamily=familyNames[slot.family];circle.appendChild(b);
    }
    area.scrollLeft=Math.max(0,(width-area.clientWidth)/2);area.scrollTop=Math.max(0,(width-area.clientHeight)/2);
    syncButtons();
  }
  function makePaint(c,neutral){
    const b=document.createElement('button');b.type='button';b.className='mw-paint'+(neutral?' mw-neutral secondary':'');b.dataset.colorId=c.id;b.title=nameOf(c)+(c.code?' · W&N '+c.code:'')+' · Antippen: hinzufügen oder entfernen';
    const label=document.createElement('span');label.className='mw-paint-name';label.textContent=neutral?nameOf(c):compactName(c);
    if(neutral){const dot=document.createElement('i');dot.style.background=hex(c.rgb);b.append(dot,label);}else{b.style.background=hex(c.rgb);b.style.color=(.299*c.rgb[0]+.587*c.rgb[1]+.114*c.rgb[2])>145?'#111':'#fff';b.appendChild(label);}
    const qty=document.createElement('span');qty.className='mw-paint-quantity';qty.hidden=true;b.appendChild(qty);
    b.setAttribute('aria-label',nameOf(c));buttons.set(c.id,b);
    b.addEventListener('contextmenu',e=>e.preventDefault());
    b.addEventListener('click',e=>{e.preventDefault();toggle(c);});
    return b;
  }
  function toggle(c){
    const adding=!selected.has(c.id);
    if(selected.has(c.id)){selected.delete(c.id);}
    else{selected.set(c.id,{color:c,parts:[...selected.values()].some(x=>x.parts>0)?.01:1});}
    renderSelected();syncButtons();scheduleMix();
    if(adding){const row=rows.get(c.id)?.row,panel=sheet.querySelector('.mw-controls');if(row){const r=row.getBoundingClientRect(),p=panel.getBoundingClientRect();if(r.bottom>p.bottom)panel.scrollTop+=r.bottom-p.bottom+8;}}
  }
  function syncButtons(){
    for(const c of colors){const b=buttons.get(c.id);if(!b)continue;const item=selected.get(c.id);b.setAttribute('aria-pressed',String(!!item));b.setAttribute('aria-label',nameOf(c)+(item?' · '+fmt(item.parts)+' Teile':''));const qty=b.querySelector('.mw-paint-quantity');qty.hidden=!item;qty.textContent=item?fmt(item.parts):'';}
  }
  function renderSelected(){
    const list=$('mwSelected');list.replaceChildren();rows.clear();
    for(const [id,item] of selected){
      const row=document.createElement('div');row.className='mw-ingredient';row.dataset.colorId=id;
      const heading=document.createElement('div');heading.className='mw-ingredient-heading';
      const label=document.createElement('label');label.className='mw-ingredient-label';
      const dot=document.createElement('span');dot.className='mw-dot';dot.style.background=hex(item.color.rgb);
      const text=document.createElement('span');text.className='mw-ingredient-text';text.textContent=nameOf(item.color);label.append(dot,text);
      const count=document.createElement('output');count.className='mw-ingredient-amount';count.textContent=fmt(item.parts)+' Teile';count.hidden=true;
      const remove=document.createElement('button');remove.type='button';remove.className='secondary mw-remove';remove.textContent='×';remove.setAttribute('aria-label',nameOf(item.color)+' entfernen');remove.onclick=()=>toggle(item.color);
      heading.append(label,count,remove);
      const range=document.createElement('input');range.type='range';range.className='mw-amount-range';range.min='0';range.max='1000';range.step='1';range.id='mwRange'+rows.size;label.htmlFor=range.id;range.setAttribute('aria-label',nameOf(item.color)+' · Menge fein verändern');
      const input=document.createElement('input');input.type='number';input.className='mw-amount-number';input.min='0';input.max=String(Math.max(1000,item.parts));input.step='.0001';input.setAttribute('aria-label',nameOf(item.color)+' · Menge in Teilen');
      input.title='Menge in Teilen';heading.insertBefore(input,remove);
      const controls={row,range,input,count,max:Math.max(20,Math.ceil(item.parts))};rows.set(id,controls);
      range.value=String(toPosition(item.parts,controls.max));input.value=String(item.parts);range.setAttribute('aria-valuetext',fmt(item.parts)+' Teile');
      range.addEventListener('input',()=>changeAmount(id,toParts(Number(range.value),controls.max),true));
      input.addEventListener('input',()=>{if(input.value!=='')changeAmount(id,Number(input.value),false);});
      input.addEventListener('change',()=>{input.value=String(selected.get(id)?.parts??0);});
      row.append(heading,range);list.appendChild(row);
    }
  }
  function changeAmount(id,value,fromRange){
    const item=selected.get(id),controls=rows.get(id);if(!item||!controls||!Number.isFinite(value))return;
    item.parts=Math.max(0,Math.min(1e9,Math.round(value*10000)/10000));
    controls.max=Math.max(controls.max,Math.ceil(item.parts));
    if(!fromRange)controls.range.value=String(toPosition(item.parts,controls.max));
    if(document.activeElement!==controls.input)controls.input.value=String(item.parts);
    controls.count.textContent=fmt(item.parts)+' Teile';controls.range.setAttribute('aria-valuetext',fmt(item.parts)+' Teile');syncButtons();scheduleMix();
  }
  function scheduleMix(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;renderMix();});}
  function renderMix(){
    lastRGB=null;
    $('mwTargetApply').disabled=true;
    const active=[...selected.values()].filter(x=>x.parts>0),total=active.reduce((sum,x)=>sum+x.parts,0);
    if(!total){lastRGB=null;preview.style.background='#808080';$('mwLivePreview').hidden=true;$('mwEmpty').hidden=false;$('mwEmpty').textContent=selected.size?'Mengen stehen auf 0':'Farben antippen';$('mwHex').textContent='';$('mwRecipe').textContent=selected.size?'Mindestens einer Farbe eine Menge größer als 0 geben.':'Noch keine Farben ausgewählt.';preview.setAttribute('aria-label','Noch keine Mischung');return;}
    try{
      const api=window.AtelierPaletteAPI;
      const context=imports.get(key);
      if(context){
        // Always use the same continuous model, including at zero and the original amounts.
        // A saved preview is a reference, not a special-case output at one exact slider position.
        lastRGB=(api.mixWheelRgb||api.mixRgb)(active.map(x=>x.color.mixRGB||x.color.rgb),active.map(x=>x.parts),key);
        lastRGB=api.washRgb(lastRGB,context.coverage);
        if(context.brightnessMode==='advisor')lastRGB=api.previewBrightness(lastRGB,context.brightness);
        else if(context.brightnessMode==='linear'){const t=Math.max(-1,Math.min(1,context.brightness/100));lastRGB=lastRGB.map(v=>Math.round(t>=0?v+(255-v)*t:v*(1+t)));}
      }else lastRGB=(api.mixWheelRgb||api.mixRgb)(active.map(x=>x.color.rgb),active.map(x=>x.parts),key);
      $('mwTargetApply').disabled=false;
      preview.style.background=hex(lastRGB);preview.setAttribute('aria-label','Mischfarbe '+hex(lastRGB));$('mwEmpty').hidden=true;$('mwHex').textContent=hex(lastRGB);
      $('mwLivePreview').hidden=false;$('mwLivePreview').style.background=hex(lastRGB);$('mwLivePreview').setAttribute('aria-label','Aktuelle Mischfarbe '+hex(lastRGB));
      $('mwRecipe').textContent=active.map(x=>fmt(x.parts)+' Teil'+(x.parts===1?'':'e')+' '+nameOf(x.color)).join(' + ');
    }catch(error){$('mwRecipe').textContent='Mischvorschau nicht verfügbar. '+error.message;}
  }
  function open(importKey){
    const api=window.AtelierPaletteAPI;if(!api)return;
    previousFocus=document.activeElement;
    if(!palette.options.length)for(const option of [...$('paintPalette').options,...($('build32MixPalette')?.options||[])]){if([...palette.options].some(o=>o.value===option.value))continue;const o=document.createElement('option');o.value=option.value;o.textContent=option.textContent;palette.appendChild(o);}
    if(typeof importKey==='string'){palette.value=importKey;firstOpen=false;}
    else if(firstOpen){palette.value=api.currentKey();firstOpen=false;}
    if(!sheet.open)sheet.showModal();refreshPalette();$('mwClose').focus({preventScroll:true});
  }
  function openTarget(options){
    const recipe=options.recipe;
    targetSession={...options,states,imports,paletteKey:palette.value,firstOpen};
    states=new Map();
    imports=new Map();
    if(recipe)states.set(recipe.key,new Map(recipe.parts.map(([id,item])=>[id,{...item}])));
    targetBar.hidden=false;
    $('mwTitle').textContent=options.title||'Zielfarbe mischen';
    $('mwTargetApply').textContent=options.applyLabel||'Als Zielfarbe übernehmen';
    $('mwTargetBefore').style.background=hex(options.rgb);
    $('mwTargetReset').hidden=!options.onReset;
    open(recipe?.key||window.AtelierPaletteAPI.currentKey());
    previousFocus=options.focus;
  }
  function finishTarget(){
    if(!targetSession)return;
    ({states,imports}=targetSession);
    palette.value=targetSession.paletteKey;
    firstOpen=targetSession.firstOpen;
    targetSession=null;
    targetBar.hidden=true;
    $('mwTitle').textContent='Farbmischkreis';
  }
  $('mwTargetApply').onclick=()=>{
    if(!targetSession)return;
    renderMix();
    if(!lastRGB||$('mwTargetApply').disabled)return;
    const callback=targetSession.onApply;
    const choice={rgb:lastRGB.slice(),recipe:{key,parts:[...selected]}};
    sheet.close();
    finishTarget();
    callback(choice);
  };
  $('mwTargetReset').onclick=()=>{
    const callback=targetSession?.onReset;
    sheet.close();
    finishTarget();
    callback?.();
  };
  // Keep Escape within the mixer while the originating module is open.
  sheet.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  $('mwClose').onclick=()=>sheet.close();
  sheet.addEventListener('close',()=>{
    finishTarget();
    if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
  });
  palette.addEventListener('change',refreshPalette);$('mwClear').onclick=()=>{selected.clear();imports.delete(key);refreshPalette();};
  let resizeFrame=0;window.addEventListener('resize',()=>{if(sheet.open&&!resizeFrame)resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;buildWheel();});});
  $('mixWheelLaunch').addEventListener('click',open);
  function importRecipe(payload){
    if(!payload?.components?.length||![...$('paintPalette').options,...($('build32MixPalette')?.options||[])].some(o=>o.value===payload.key))throw Error('Das Rezept oder seine Palette ist nicht vollständig.');
    const copy=JSON.parse(JSON.stringify(payload));
    for(const c of copy.components)if(!Array.isArray(c.rgb)||c.rgb.length!==3||!c.rgb.every(Number.isFinite)||!Number.isFinite(c.parts)||c.parts<=0)throw Error('Ein Rezeptanteil fehlt.');
    copy.pending=true;imports.set(copy.key,copy);states.set(copy.key,new Map());open(copy.key);
  }
  window.AtelierMixWheel={open,importRecipe,openTarget};
})();
