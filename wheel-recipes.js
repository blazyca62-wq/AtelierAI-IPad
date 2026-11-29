/* Shared recipe links. Transfer actual ingredients, never a fresh colour search. */
(() => {
  const rgbOK=c=>Array.isArray(c)&&c.length===3&&c.every(n=>Number.isFinite(n)&&n>=0&&n<=255);
  const clone=x=>JSON.parse(JSON.stringify(x));
  function resolve(recipe,key){
    if(!recipe)throw Error('Für diese Farbe ist kein Mischrezept vorhanden.');
    const api=window.AtelierPaletteAPI;if(!api)throw Error('Die Farbpalette ist noch nicht bereit.');
    key=key||recipe.key||api.currentKey();
    const catalogue=api.cataloguePalette(key),label=recipe.label||'Mischrezept';
    let components;
    if(recipe.components){
      components=recipe.components.map(c=>({...c,rgb:c.rgb?.slice()}));
    }else{
      if(!Array.isArray(recipe.names)||!Array.isArray(recipe.parts)||recipe.names.length!==recipe.parts.length)throw Error('Das Rezept enthält keine vollständigen Farbanteile.');
      components=recipe.names.map((display,i)=>{
        const part=Number(recipe.parts[i]);if(!Number.isFinite(part)||part<0)throw Error('Ungültige Menge im Rezept.');if(!part)return null;
        const id=recipe.tubeIds?.[i],brandMatch=String(display).match(/\s+\((Horadam|Akademie)\)$/),brand=brandMatch?.[1]||'',name=brand?String(display).replace(/\s+\((Horadam|Akademie)\)$/,''):String(display);
        const matches=catalogue.filter(c=>id?c.id===id:c.name===name&&(!brand||c.brand===brand));
        const item=recipe.items?.[i],found=matches.length===1?matches[0]:null;
        const rgb=rgbOK(item?.rgb)?item.rgb:found?.rgb;
        if(!rgbOK(rgb))throw Error('Tubenfarbe nicht eindeutig gefunden: '+display+'. Das Rezept wurde nicht verändert.');
        return {name:found?.name||name,brand:found?.brand||brand,tubeId:found?.id||id,rgb:rgb.slice(),parts:part,kind:'tube'};
      }).filter(Boolean);
    }
    if(!components.length||components.every(c=>!c.parts))throw Error('Dieses Rezept enthält keine positive Farbmenge.');
    for(const c of components)if(!c.name||!rgbOK(c.rgb)||!Number.isFinite(c.parts)||c.parts<0||c.parts>1e9)throw Error('Ein Farbanteil ist unvollständig. Die vorhandene Mischung bleibt erhalten.');
    const coverage=recipe.coverage===undefined?1:Number(recipe.coverage);
    if(!Number.isFinite(coverage)||coverage<0||coverage>1)throw Error('Ungültiger Farbauftrag im Rezept.');
    return {key,label,components:clone(components.filter(c=>c.parts>0)),coverage,watercolor:!!recipe.watercolor||['watercolor','horadam','akademie'].includes(key),rgb:rgbOK(recipe.rgb)?recipe.rgb.slice():null,brightness:Number(recipe.brightness)||0,brightnessMode:recipe.brightnessMode||'',note:recipe.note||''};
  }
  function append(box,recipe,key,options={}){
    if(!box||!recipe)return null;
    if(typeof recipe!=='function'&&recipe.coverage===0)return null;
    if(typeof recipe!=='function'&&!recipe.components?.length&&!recipe.names?.length)return null;
    const saved=typeof recipe==='function'?recipe:clone(recipe),button=document.createElement('button');
    button.type='button';button.className='secondary wheel-recipe-button';button.textContent=options.text||'Im Farbkreis ansehen';button.style.cssText='margin:8px 6px 2px 0;min-height:44px';
    button.onclick=e=>{
      e.stopPropagation();
      box.querySelectorAll(':scope > .wheel-recipe-error').forEach(el=>el.remove());
      try{
        const raw=typeof saved==='function'?saved():saved;
        const payload=resolve({...raw,label:options.label||raw?.label},typeof key==='function'?key():key);
        if(!window.AtelierMixWheel?.importRecipe)throw Error('Der Farbmischkreis ist noch nicht bereit.');
        window.AtelierMixWheel.importRecipe(payload);
      }catch(error){const msg=document.createElement('p');msg.className='tiny wheel-recipe-error';msg.setAttribute('role','alert');msg.textContent=error.message;box.appendChild(msg);}
    };
    box.appendChild(button);return button;
  }
  function vector(vector,names={}){const ids=Object.keys(vector).filter(id=>vector[id]>0);return {tubeIds:ids,names:ids.map(id=>names[id]||id.split('::').slice(1).join('::')),parts:ids.map(id=>vector[id])};}
  function prepared(name,rgb,parts){return {name,rgb:rgb.slice(),parts,kind:'prepared'};}
  function pigment(name,rgb,parts,key){
    const hits=window.AtelierPaletteAPI.cataloguePalette(key).filter(c=>(c.name===name||c.name+' ('+c.brand+')'===name)&&c.rgb.every((v,i)=>v===rgb[i]));
    if(hits.length!==1)return prepared(name,rgb,parts);
    return {...prepared(hits[0].name,rgb,parts),kind:'tube',brand:hits[0].brand,tubeId:hits[0].id};
  }
  function fromPaint(item,parts,key){const name=Array.isArray(item)?item[0]:item.name,rgb=Array.isArray(item)?item[1]:item.rgb,brand=(Array.isArray(item)?item[2]:item.series)||'';return {name,rgb:rgb.slice(),brand,parts,kind:'tube',tubeId:(brand==='Horadam'?'horadam':brand==='Akademie'?'akademie':key)+'::'+name};}
  function fromPaints(items,parts,key,rgb,extra={}){return {...extra,components:items.map((item,i)=>fromPaint(item,parts[i],key)),rgb};}
  window.AtelierWheelRecipes={append,resolve,vector,prepared,pigment,fromPaint,fromPaints};
})();
