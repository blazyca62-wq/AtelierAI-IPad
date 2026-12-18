/* Compact, responsive search for underpainting recipes. Uses Atelier's existing
   pigment mixing model; the results are digital estimates, not measured mixes. */
(function(root){
  'use strict';
  function search(target,palette,key,api,mode){
    const water=['watercolor','horadam','akademie'].includes(key);
    const lab=api.lab(target);
    const paints=palette.map(([name,rgb,series])=>({name,rgb,series,lab:api.lab(rgb)}));
    const palettePenalty=api.penalty?api.penalty(target,key):()=>0;
    const targetChroma=Math.hypot(lab[1],lab[2]);
    const earthOrNeutral=/siena|sienna|umbra|umber|ocker|ochre|naples|neapel|brown|braun|black|schwarz|white|weiß|grey|gray|grau|payne/i;
    const dist=rgb=>Math.hypot(...api.lab(rgb).map((v,i)=>v-lab[i]));
    function assess(items,parts){
      const base=items.length===1?items[0].rgb:api.mix(items.map(c=>c.rgb),parts,key);
      let rgb=base,coverage=1,error=dist(rgb);
      if(water){
        let num=0,den=0;
        for(let i=0;i<3;i++){num+=(255-target[i])*(255-base[i]);den+=(255-base[i])**2;}
        const guess=Math.max(2,Math.min(100,Math.round(num/(den||1)*100)));
        for(const p of new Set([guess,Math.max(2,guess-8),Math.min(100,guess+8),Math.max(2,guess-3),Math.min(100,guess+3)])){
          const test=api.wash(base,p/100),d=dist(test);
          if(d<error){rgb=test;coverage=p/100;error=d;}
        }
      }
      // Prefer fewer pigments if the visual difference is negligible.
      const hasRelatedHue=items.some(c=>{
        const chroma=Math.hypot(c.lab[1],c.lab[2]);
        return chroma>5&&(c.lab[1]*lab[1]+c.lab[2]*lab[2])/(chroma*Math.max(1,targetChroma))>.42;
      });
      const huePenalty=targetChroma>9&&!hasRelatedHue?Math.min(16,targetChroma*.65):0;
      // Earth colours are useful, repeatable mixing bases for warm grounds.
      const earthPenalty=(mode==='siena'||mode==='umber')?items.filter(c=>!earthOrNeutral.test(c.name)).length*1.6:0;
      const cost=error+(items.length-1)*(water?1.5:.85)+huePenalty+earthPenalty+palettePenalty(items);
      return {items,parts,rgb,coverage,error,cost};
    }
    const singles=paints.map(c=>assess([c],[100])).sort((a,b)=>a.cost-b.cost);
    if(!singles.length)return null;
    let best=singles[0];
    const consider=r=>{if(r.cost<best.cost)best=r;return r;};
    // Search all colours for normal oil palettes. Large watercolor ranges use
    // a target-specific pool, including bright, dark and near-matching paints.
    const pool=paints.length<=55?paints:[...new Set([
      ...singles.slice(0,22).map(r=>r.items[0]),
      ...paints.filter(p=>/weiß|white|schwarz|black|neutral|payne|umbra|umber|siena|sienna/i.test(p.name)).slice(0,14),
      ...[...paints].sort((a,b)=>a.lab[0]-b.lab[0]).slice(0,4)
    ])];
    const pairs=[];
    for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++){
      const items=[pool[i],pool[j]];
      if(/weiß|white/i.test(items[0].name)&&/weiß|white/i.test(items[1].name))continue;
      let pair=null;
      for(const pct of [2,5,10,20,35,50,65,80,90,95,98]){
        const r=consider(assess(items,[pct,100-pct]));
        if(!pair||r.cost<pair.cost)pair=r;
      }
      pairs.push(pair);
    }
    pairs.sort((a,b)=>a.cost-b.cost);
    // Precision refinement includes easy whole percentage ratios.
    function refine(seed){
      let current=seed;
      for(const step of [5,2,1]){
        for(let round=0;round<6;round++){
          let next=current;
          for(let a=0;a<current.parts.length;a++)for(let b=0;b<current.parts.length;b++){
            if(a===b||current.parts[a]<=step)continue;
            const parts=current.parts.slice();parts[a]-=step;parts[b]+=step;
            const r=consider(assess(current.items,parts));
            if(r.cost<next.cost)next=r;
          }
          if(next===current)break;
          current=next;
        }
      }
      return current;
    }
    const seeds=pairs.slice(0,6).map(refine);
    if(best.error>1.5){
      const triples=[];
      for(const seed of seeds.slice(0,4))for(const extra of pool){
        if(seed.items.includes(extra))continue;
        if(/weiß|white/i.test(extra.name)&&seed.items.some(c=>/weiß|white/i.test(c.name)))continue;
        let triple=null;
        for(const pct of [2,5,10,20,35,55,75]){
          const a=Math.round(seed.parts[0]*(100-pct)/100),b=100-pct-a;
          if(a<1||b<1)continue;
          const r=consider(assess([...seed.items,extra],[a,b,pct]));
          if(!triple||r.cost<triple.cost)triple=r;
        }
        if(triple)triples.push(triple);
      }
      triples.sort((a,b)=>a.cost-b.cost);
      triples.slice(0,8).forEach(refine);
    }
    return best;
  }
  root.AtelierUnderpaintRecipes={search};
})(typeof window==='undefined'?globalThis:window);
