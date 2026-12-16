'use strict';

window.AtelierArtEffects = (() => {
  const TAU = Math.PI * 2;
  const clamp = (n, low = 0, high = 1) => Math.max(low, Math.min(high, n));
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function randomFrom(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  function sampleSource(source, limit) {
    const scale = Math.min(1, limit / Math.max(source.width, source.height));
    const c = canvas(Math.max(1, Math.round(source.width * scale)), Math.max(1, Math.round(source.height * scale)));
    const ctx = c.getContext('2d', {willReadFrequently:true});
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, c.width, c.height);
    return ctx.getImageData(0, 0, c.width, c.height);
  }

  function pixelIndex(image, x, y) {
    return 4 * (clamp(Math.floor(y * image.height), 0, image.height - 1) * image.width +
      clamp(Math.floor(x * image.width), 0, image.width - 1));
  }

  function rgb(r,g,b,a = 1) {
    return 'rgba(' + [r,g,b].map(n => Math.round(clamp(n, 0, 255))).join(',') + ',' + clamp(a) + ')';
  }

  function polygon(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.closePath();
  }

  function glow(ctx, x, y, radius, stops) {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    for (const [at, color] of stops) gradient.addColorStop(at, color);
    ctx.fillStyle = gradient;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function clipAlpha(ctx, source) {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(source, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }

  function clipShard(points, w, h) {
    for (const [axis, edge, side] of [['x',0,1],['x',w,-1],['y',0,1],['y',h,-1]]) {
      const clipped = [];
      for (let i=0;i<points.length;i++) {
        const a=points[i], b=points[(i+1)%points.length];
        const from=(a[axis]-edge)*side>=0, to=(b[axis]-edge)*side>=0;
        if(from)clipped.push(a);
        if(from!==to){
          const t=(edge-a[axis])/(b[axis]-a[axis]);
          clipped.push({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t)});
        }
      }
      points=clipped;
    }
    return points;
  }

  function glassShards(w,h,s) {
    const rng=randomFrom(s.glassSeed??39311229), unit=Math.min(w,h);
    const origin={x:s.point.x*w,y:s.point.y*h};
    const count=Math.round(mix(7,24,s.detail));
    const crushed=s.glassImpact==='crushed';
    const turn=rng()*TAU, step=TAU/count;
    const spread=unit*.24*Math.pow(s.spread||0,1.65);
    const lengths=[0,.012,.024,.039,.061,.092,.139,.207,.31,.46,.66,.92,1.3,1.75]
      .map(n=>n*unit);
    lengths.push(Math.max(2.4*unit,Math.hypot(w,h)*2.5));
    const rays=Array.from({length:count},(_,i)=>{
      const heading=turn+(i+mix(-.30,.30,rng()))*step;
      let bend=0;
      return lengths.map((radius,j)=>{
        bend=clamp(bend*.55+mix(-.12,.12,rng()),-.15,.15);
        const angle=heading+bend*step;
        const distance=j===lengths.length-1?radius:radius*mix(.89,1.11,rng());
        return {x:origin.x+Math.cos(angle)*distance,y:origin.y+Math.sin(angle)*distance};
      });
    });
    const final=lengths.length-1;
    const shards=[];
    const between=(a,b,t)=>({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t)});
    function pointOn(ray,t){
      const index=Math.floor(t);
      return index===final?ray[index]:between(ray[index],ray[index+1],t-index);
    }
    function raySection(ray,from,to){
      return [pointOn(ray,from),...ray.slice(Math.floor(from)+1,Math.ceil(to)),pointOn(ray,to)];
    }
    function crossCrack(a,b,outer){
      if(outer)return [a,b];
      const dx=b.x-a.x,dy=b.y-a.y;
      return [a,...[.28,.53,.77].map(t=>{
        const at=t+mix(-.085,.085,rng()), jog=mix(-.061,.042,rng());
        return {x:a.x+dx*at-dy*jog,y:a.y+dy*at+dx*jog};
      }),b];
    }
    function add(id, edges, branches) {
      const points=clipShard(edges,w,h);
      const scatter=mix(.50,1.34,rng());
      if(points.length<3)return;
      const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
      const left=Math.min(...xs),top=Math.min(...ys);
      const width=Math.max(...xs)-left,height=Math.max(...ys)-top;
      if(width<=0||height<=0)return;
      const center=points.reduce((sum,p)=>({x:sum.x+p.x/points.length,y:sum.y+p.y/points.length}),{x:0,y:0});
      const heading=Math.atan2(center.y-origin.y,center.x-origin.x);
      const move=s.moves?.[id];
      const x=Math.cos(heading)*spread*scatter+(move?.x||0)*w;
      const y=Math.sin(heading)*spread*scatter+(move?.y||0)*h;
      shards.push({id,points,edges,branches,x,y,left,top,width,height});
    }
    for(let i=0;i<count;i++){
      const left=rays[i],right=rays[(i+1)%count];
      // Cross-cracks form within each sector and meet the adjoining rays at different heights.
      const cuts=[0];
      if(crushed){
        cuts.push(mix(.36,.79,rng()),mix(1.05,1.54,rng()));
        if(rng()<mix(.55,.95,s.detail))cuts.push(mix(1.82,2.50,rng()));
      }
      cuts.push(crushed?mix(2.84,3.8,rng()):mix(1.2,3.8,rng()));
      const crossBands=[[4,5.08,.67,1],[5.3,6.42,.12,.91],[6.65,7.56,.21,1],
        [7.77,8.52,.04,.84],[8.75,9.52,.10,.91],[9.78,10.47,.04,.74],[10.72,11.55,0,.54]];
      for(const [low,high,min,max] of crossBands){
        if(rng()<mix(min,max,s.detail))cuts.push(mix(low,high,rng()));
      }
      const links=cuts.map((t,j)=>{
        const offset=j?Math.min(.51,(t-cuts[j-1])*.21,((cuts[j+1]||final)-t)*.21):0;
        const a=t+mix(-offset,offset,rng()), b=t+mix(-offset,offset,rng());
        return {a,b,path:j?crossCrack(pointOn(left,a),pointOn(right,b),false):[origin]};
      });
      links.push({a:final,b:final,path:crossCrack(left[final],right[final],true)});
      for(let j=1;j<links.length;j++){
        const inner=links[j-1],outer=links[j];
        const leftEdge=raySection(left,inner.a,outer.a);
        const rightEdge=raySection(right,inner.b,outer.b).reverse();
        const edges=[...leftEdge,...outer.path.slice(1,-1),...rightEdge,...inner.path.slice(1,-1).reverse()];
        const branches=[];
        const n=Math.round(mix(1,6,s.detail)*mix(.4,1.1,rng()));
        for(let k=0;k<n;k++){
          const flip=rng()<.5,t=mix(.12,.77,rng()),end=Math.min(.91,t+mix(.06,.24,rng()));
          const a=pointOn(flip?right:left,mix(flip?inner.b:inner.a,flip?outer.b:outer.a,t));
          const edge=pointOn(flip?right:left,mix(flip?inner.b:inner.a,flip?outer.b:outer.a,end));
          const across=pointOn(flip?left:right,mix(flip?inner.a:inner.b,flip?outer.a:outer.b,end));
          const target=between(edge,across,mix(.12,.57,rng()));
          const length=Math.hypot(target.x-a.x,target.y-a.y);
          const tip=between(a,target,Math.min(1,unit*.14/Math.max(1,length)));
          const elbow=between(between(a,tip,.44),edge,.16);
          branches.push([a,elbow,tip]);
        }
        add(i+'-'+j,edges,branches);
      }
    }
    const order=s.order||[];
    return shards.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
  }

  function glassHit(w,h,s,x,y,visible) {
    for(const shard of glassShards(w,h,s).reverse()){
      const px=x-shard.x,py=y-shard.y;
      if(px<shard.left||px>shard.left+shard.width||py<shard.top||py>shard.top+shard.height)continue;
      let inside=false;
      for(let i=0,j=shard.points.length-1;i<shard.points.length;j=i++){
        const a=shard.points[i],b=shard.points[j];
        if((a.y>py)!==(b.y>py)&&px<(b.x-a.x)*(py-a.y)/(b.y-a.y)+a.x)inside=!inside;
      }
      if(inside&&(!visible||visible(px,py)))return shard.id;
    }
    return null;
  }

  let glassEdgeCache=null;

  function glass(ctx,source,s) {
    const {width:w,height:h}=source, unit=Math.min(w,h);
    const shards=glassShards(w,h,s);
    const displaced=shards.some(shard=>shard.x||shard.y);
    const scale=Math.max(.44,unit/700);
    const origin={x:s.point.x*w,y:s.point.y*h};
    if(!displaced)ctx.drawImage(source,0,0);

    for(const shard of shards){
      const {x,y,left,top,width,height,points}=shard;
      if(displaced){
        ctx.save();
        ctx.translate(x,y);
        polygon(ctx,points);
        ctx.clip();
        ctx.drawImage(source,left,top,width,height,left,top,width,height);
        ctx.restore();
      }
    }
    ctx.save();
    ctx.globalCompositeOperation='source-atop';
    if(s.strength>0){
      const key=JSON.stringify([w,h,s.point,s.detail,s.spread,s.moves,s.order,s.glassSeed,s.glassImpact]);
      if(glassEdgeCache?.key!==key){
        const facets=canvas(w,h);
        drawGlassEdges(facets.getContext('2d'),shards,origin,unit,scale,displaced,s.glassImpact==='crushed');
        glassEdgeCache={key,facets};
      }
      ctx.globalAlpha=s.strength;
      ctx.drawImage(glassEdgeCache.facets,0,0);
    }
    const selected=shards.find(shard=>shard.id===s.selected);
    if(selected){
      ctx.globalAlpha=1;
      ctx.translate(selected.x,selected.y);
      polygon(ctx,selected.points);
      ctx.clip();
      ctx.lineWidth=scale*3;
      ctx.strokeStyle='#ffcb5c';
      ctx.stroke();
    }
    ctx.restore();
    const depth=clamp(s.thickness??.48);
    if(displaced&&depth>0&&s.strength>0)drawGlassWalls(ctx,shards,w,h,depth,s,origin);
    if(displaced&&s.fillGlassGaps){
      ctx.save();
      ctx.globalCompositeOperation='destination-over';
      ctx.drawImage(source,0,0);
      ctx.restore();
    }
  }

  function drawGlassWalls(ctx,shards,w,h,depth,settings,origin) {
    const highlights=clamp(settings.edgeLight??.72), shadows=clamp(settings.edgeShadow??.72);
    const glassColor=[78,130,134];
    function tone(white,black,light,alpha){
      return rgb(...glassColor.map((base,i)=>
        base+(white[i]-base)*light*highlights+(black[i]-base)*(1-light)*shadows),alpha);
    }
    function detailColor(white,amount){
      return white?rgb(250,255,255,clamp(amount*highlights*1.35)):
        rgb(2,13,19,clamp(amount*shadows*1.42));
    }
    const unit=Math.min(w,h), scale=Math.max(.44,unit/700);
    // The projected back edge shares the front edge's vertices in the glass plane.
    const dx=scale*depth*8, dy=scale*depth*15;
    const wall=canvas(w,h), wc=wall.getContext('2d');
    const projectedAlpha=canvas(w,h), ac=projectedAlpha.getContext('2d');
    for(const t of [.18,.42,.67,.91,1])ac.drawImage(ctx.canvas,dx*t,dy*t);

    const rng=randomFrom(472312);
    for(const shard of shards){
      wc.save();
      wc.translate(shard.x,shard.y);
      for(let i=0;i<shard.edges.length;i++){
        const a=shard.edges[i], b=shard.edges[(i+1)%shard.edges.length];
        const ex=b.x-a.x,ey=b.y-a.y,length=Math.hypot(ex,ey);
        if(!length)continue;
        const nx=ey/length,ny=-ex/length;
        const width=nx*dx+ny*dy;
        if(width<.24)continue;
        const light=clamp(.46-.58*nx+.44*ny);
        const mid={x:(a.x+b.x)*.5,y:(a.y+b.y)*.5};
        const face=[a,b,{x:b.x+dx,y:b.y+dy},{x:a.x+dx,y:a.y+dy}];
        const shade=wc.createLinearGradient(mid.x,mid.y,mid.x+nx*width,mid.y+ny*width);
        shade.addColorStop(0,tone([255,255,253],[5,18,23],Math.pow(light,.67),.97));
        shade.addColorStop(.21,tone([146,208,210],[1,8,14],light,.92));
        shade.addColorStop(.68,tone([216,247,244],[9,27,34],light,.68));
        shade.addColorStop(1,tone([120,191,197],[2,11,18],light,.92));
        polygon(wc,face);
        wc.fillStyle=shade;wc.fill();
        wc.save();wc.clip();
        const near=1-smooth(Math.hypot(mid.x-origin.x,mid.y-origin.y)/(unit*.25));
        const count=Math.min(34,Math.ceil(length/(scale*mix(19,5,near))));
        for(let j=0;j<count;j++){
          const t=(j+rng()*.87)/count;
          const span=Math.min(1-t,mix(.06,.72,rng())/count);
          const x=a.x+ex*t,y=a.y+ey*t;
          const top=mix(.02,.58,rng()), bottom=mix(.58,1,rng());
          wc.beginPath();
          wc.moveTo(x+dx*top,y+dy*top);
          wc.quadraticCurveTo(x+ex*span*.8+dx*.53,y+ey*span*.8+dy*.53,
            x+ex*span+dx*bottom,y+ey*span+dy*bottom);
          wc.lineWidth=scale*mix(.30,1.22,rng());
          wc.strokeStyle=detailColor(rng()<mix(.25,.78,light),mix(.29,.92,rng()));
          wc.stroke();

          if(rng()<mix(.30,.73,near)){
            // Small facets catch the light independently across the broken face.
            const reach=Math.min(1-t,span*mix(.45,1.9,rng()));
            const depthAtTip=mix(.43,.98,rng());
            polygon(wc,[
              {x:x+dx*top,y:y+dy*top},
              {x:x+ex*reach*.58+dx*top,y:y+ey*reach*.58+dy*top},
              {x:x+ex*reach+dx*depthAtTip,y:y+ey*reach+dy*depthAtTip},
              {x:x+ex*reach*.39+dx*bottom,y:y+ey*reach*.39+dy*bottom}
            ]);
            wc.fillStyle=detailColor(rng()<mix(.28,.78,light),mix(.22,.81,rng()));
            wc.fill();
          }
          if(light>.45&&rng()<.34){
            const start=mix(.02,.21,rng()), end=Math.min(1,t+mix(.12,.79,rng())/count);
            wc.beginPath();
            wc.moveTo(x+dx*start,y+dy*start);
            wc.lineTo(a.x+ex*end+dx*start,a.y+ey*end+dy*start);
            wc.lineWidth=scale*mix(.34,1.2,rng());
            wc.strokeStyle=detailColor(true,mix(.52,1,rng()));
            wc.stroke();
          }
        }
        wc.restore();
      }
      wc.restore();
    }

    // Only extrude where there is source material. The original front covers
    // the hidden walls, so the narrow face is visible only inside open gaps.
    wc.globalCompositeOperation='destination-in';
    wc.drawImage(projectedAlpha,0,0);
    ctx.save();
    ctx.globalCompositeOperation='destination-over';
    ctx.globalAlpha=settings.strength;
    ctx.drawImage(wall,0,0);
    ctx.restore();
  }

  function drawGlassEdges(fc,shards,origin,unit,scale,displaced,crushed){
    function line(a,b,offset,width,color){
      const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
      if(!length)return;
      const x=-dy/length*offset,y=dx/length*offset;
      fc.beginPath();fc.moveTo(a.x+x,a.y+y);fc.lineTo(b.x+x,b.y+y);
      fc.lineWidth=width;fc.strokeStyle=color;fc.stroke();
    }
    function section(a,b,start,end,offset,width,color){
      line({x:mix(a.x,b.x,start),y:mix(a.y,b.y,start)},
        {x:mix(a.x,b.x,end),y:mix(a.y,b.y,end)},offset,width,color);
    }

    for(const shard of shards){
      const {x,y,left,top,width,height,points,edges,branches}=shard;
      const rng=randomFrom(shard.id.split('-').reduce((n,v)=>n*61+Number(v),31));
      fc.save();
      fc.translate(x,y);
      polygon(fc,points);
      fc.clip();
      if(displaced)fc.clearRect(left,top,width,height);
      const edgeGap=displaced?Math.min(1,Math.hypot(x,y)/(unit*.027)):0;
      for(let i=0;i<edges.length;i++){
        const a=edges[i], b=edges[(i+1)%edges.length];
        const length=Math.hypot(b.x-a.x,b.y-a.y);
        if(!length)continue;
        const distance=Math.hypot((a.x+b.x)/2-origin.x,(a.y+b.y)/2-origin.y)/unit;
        const near=1-smooth(distance/.19);
        const angle=Math.atan2(b.y-a.y,b.x-a.x);
        const light=.5+.5*Math.cos(angle-.78);
        // Polygon winding puts the glass face to the left of each directed edge.
        const thickness=scale*mix(.59,1.36,near)*mix(.72,1.28,rng())*(1+.50*edgeGap);
        const contrast=mix(.61,.95,near);
        line(a,b,thickness*.51,thickness*1.65,rgb(20,27,34,contrast*mix(.16,.76,1-light)));
        line(a,b,thickness*.12,thickness*.79,rgb(231,245,251,contrast*mix(.14,.72,light)));
        const flashes=Math.min(8,Math.ceil(length/(unit*.042)));
        for(let j=0;j<flashes;j++){
          if(rng()>mix(.34,.81,near))continue;
          const start=(j+rng()*.76)/flashes;
          const end=Math.min(1,start+mix(.06,.43,rng())/flashes);
          section(a,b,start,end,thickness*mix(.18,.95,rng()),thickness*mix(.4,1.03,rng()),
            rgb(242,251,255,mix(.29,.92,rng())*mix(.34,1,light)));
        }
        if(near>.63){
          for(let j=0;j<Math.min(6,length/(3*scale));j++){
            const t=rng(), at={x:mix(a.x,b.x,t),y:mix(a.y,b.y,t)};
            const angleIn=angle+mix(.47,1.48,rng()), size=thickness*mix(.45,3.0,rng());
            const tip={x:at.x+Math.cos(angleIn)*size,y:at.y+Math.sin(angleIn)*size};
            line(at,tip,0,scale*.44,rgb(235,248,255,mix(.24,.72,rng())));
          }
        }
      }
      for(const [a,b,c] of branches){
        const opacity=mix(.16,.57,rng());
        line(a,b,scale*.28,scale*mix(.45,.87,rng()),rgb(15,21,29,opacity*.66));
        line(a,b,-scale*.22,scale*mix(.40,.75,rng()),rgb(229,246,255,opacity));
        const t=mix(.55,1,rng());
        section(b,c,0,t,0,scale*.46,rgb(230,246,255,opacity*.61));
      }
      // A broken impact scar is a small cloud of chips and slivers.
      if(crushed){
        const hitRadius=unit*.040;
        const distance=Math.hypot(Math.max(left-origin.x,origin.x-left-width,0),Math.max(top-origin.y,origin.y-top-height,0));
        const edgesCount=distance<hitRadius?48:0;
        for(let i=0;i<edgesCount;i++){
          const angle=rng()*TAU, radius=hitRadius*Math.pow(rng(),1.55);
          const ax=origin.x+Math.cos(angle)*radius, ay=origin.y+Math.sin(angle)*radius;
          const size=unit*.007*mix(.08,.98,rng())*(1-radius/(hitRadius*1.14));
          const a={x:ax,y:ay}, b={x:ax+Math.cos(angle)*size,y:ay+Math.sin(angle)*size};
          const c={x:ax+Math.cos(angle+1.6)*size*.38,y:ay+Math.sin(angle+1.6)*size*.38};
          polygon(fc,[a,b,c]);
          fc.fillStyle=rng()<.63?rgb(239,249,255,mix(.18,.86,rng())):
            rgb(18,25,33,mix(.20,.69,rng()));
          fc.fill();
        }
      }
      fc.restore();
    }
  }

  function distance(a,b) {
    return .28 * (a[0]-b[0])**2 + .54 * (a[1]-b[1])**2 + .18 * (a[2]-b[2])**2;
  }

  function nearest(color, palette) {
    let best = 0, delta = Infinity;
    for (let i=0; i<palette.length; i++) {
      const d = distance(color,palette[i]);
      if (d < delta) { best = i; delta = d; }
    }
    return best;
  }

  function vector(ctx, source, s) {
    const small = sampleSource(source, 440), {width:w,height:h,data} = small;
    const histogram = new Map(), count = s.colors;
    for (let i=0; i<data.length; i+=4) {
      if (data[i+3] < 32) continue;
      const key = (data[i] >> 4) * 256 + (data[i+1] >> 4) * 16 + (data[i+2] >> 4);
      const entry = histogram.get(key) || [0,0,0,0];
      for (let channel=0; channel<3; channel++) entry[channel] += data[i+channel];
      entry[3]++;
      histogram.set(key,entry);
    }
    const points = [...histogram.values()].map(([r,g,b,n]) => [r/n,g/n,b/n,n]);
    if (!points.length) return;
    points.sort((a,b) => b[3]-a[3]);
    const palette = [points[0].slice(0,3)], radii = new Float64Array(points.length).fill(Infinity);
    while (palette.length < Math.min(count,points.length)) {
      let best = 0, score = 0;
      for (let i=0; i<points.length; i++) {
        radii[i] = Math.min(radii[i],distance(points[i],palette[palette.length-1]));
        const weighted = radii[i] * Math.pow(points[i][3],.38);
        if (weighted > score) { score = weighted; best = i; }
      }
      palette.push(points[best].slice(0,3));
    }
    for (let pass=0; pass<6; pass++) {
      const groups = palette.map(() => [0,0,0,0]);
      for (const p of points) {
        const group = groups[nearest(p,palette)];
        for (let channel=0; channel<3; channel++) group[channel] += p[channel]*p[3];
        group[3] += p[3];
      }
      groups.forEach((g,i) => { if (g[3]) palette[i] = g.slice(0,3).map(v => v/g[3]); });
    }
    const labels = new Uint8Array(w*h), color = [0,0,0];
    for (let i=0; i<labels.length; i++) {
      if (!data[i*4+3]) continue;
      for (let c=0; c<3; c++) color[c] = data[i*4+c];
      labels[i] = nearest(color,palette);
    }
    const flat = canvas(w,h), fc = flat.getContext('2d'), pixels = fc.createImageData(w,h);
    const {data:result} = pixels;
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      const i = y*w+x, j = i*4, current = labels[i], neighbors = [];
      if (x>0 && data[j-1]) neighbors.push(labels[i-1]);
      if (x+1<w && data[j+7]) neighbors.push(labels[i+1]);
      if (y>0 && data[j-w*4+3]) neighbors.push(labels[i-w]);
      if (y+1<h && data[j+w*4+3]) neighbors.push(labels[i+w]);
      const majority = neighbors.find(n => neighbors.filter(k => k === n).length >= 3);
      const next = majority ?? current;
      const edge = neighbors.some(n => n !== next && distance(palette[n],palette[next]) > 460);
      for (let c=0; c<3; c++) result[j+c] = palette[next][c] * (1-(edge ? .27*s.detail : 0));
      result[j+3] = 255;
    }
    fc.putImageData(pixels,0,0);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(flat,0,0,source.width,source.height);
    clipAlpha(ctx,source);
  }

  function lowPoly(ctx, source, s, rng) {
    const {width:w,height:h} = source;
    const small = sampleSource(source,560), size = Math.max(w,h)/mix(10,55,s.detail);
    const cols = Math.max(1,Math.ceil(w/size)), rows = Math.max(1,Math.ceil(h/size));
    const grid = Array.from({length:rows+1}, (_,y) => Array.from({length:cols+1}, (_,x) => ({
      x:(x+(x && x<cols ? (rng()-.5)*.8 : 0))*w/cols,
      y:(y+(y && y<rows ? (rng()-.5)*.8 : 0))*h/rows
    })));
    for (let y=0; y<rows; y++) for (let x=0; x<cols; x++) {
      const a=grid[y][x], b=grid[y][x+1], c=grid[y+1][x], d=grid[y+1][x+1];
      for (const triangle of (rng()<.5 ? [[a,b,d],[a,c,d]] : [[a,b,c],[b,c,d]])) {
        const rgbSum = [0,0,0];
        let weight = 0;
        for (let i=0; i<12; i++) {
          const u = Math.sqrt(rng()), v = rng();
          const px = triangle[0].x*(1-u)+triangle[1].x*u*(1-v)+triangle[2].x*u*v;
          const py = triangle[0].y*(1-u)+triangle[1].y*u*(1-v)+triangle[2].y*u*v;
          const index = pixelIndex(small,px/w,py/h);
          const alpha = small.data[index+3]/255;
          weight += alpha;
          for (let channel=0; channel<3; channel++) rgbSum[channel] += small.data[index+channel]*alpha;
        }
        const index = pixelIndex(small,(triangle[0].x+triangle[1].x+triangle[2].x)/(w*3),
          (triangle[0].y+triangle[1].y+triangle[2].y)/(h*3));
        const values = weight ? rgbSum.map(v => v/weight) : small.data.subarray(index,index+3);
        polygon(ctx,triangle);
        ctx.fillStyle = ctx.strokeStyle = rgb(...values);
        ctx.lineWidth = Math.max(.8,Math.min(w,h)*.001);
        ctx.stroke();
        ctx.fill();
      }
    }
    clipAlpha(ctx,source);
  }

  function noise(x,y) {
    const ix=Math.floor(x),iy=Math.floor(y),u=smooth(x-ix),v=smooth(y-iy);
    function hash(a,b){
      const n=Math.imul(a,1597334677)^Math.imul(b,3812015801);
      return ((Math.imul(n^(n>>>16),2246822519)>>>16)&65535)/65535;
    }
    return mix(mix(hash(ix,iy),hash(ix+1,iy),u),mix(hash(ix,iy+1),hash(ix+1,iy+1),u),v);
  }

  function turbulence(x,y) {
    return noise(x,y)*.57+noise(x*2.08+13,y*2.08)*.29+noise(x*4.29,y*4.29+7)*.14;
  }

  // Distance inside the silhouette controls optical thickness and highlights.
  function silhouetteDepth(pixels, allDiagonals=false) {
    const {width:w,height:h,data}=pixels,depth=new Float32Array(w*h);
    for(let i=0;i<depth.length;i++)depth[i]=data[i*4+3]<38?0:1e6;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=y*w+x;
      depth[i]=Math.min(depth[i],x?depth[i-1]+1:1,y?depth[i-w]+1:1,x&&y?depth[i-w-1]+1.414:1e6,
        allDiagonals&&x+1<w&&y?depth[i-w+1]+1.414:1e6);
    }
    for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){
      const i=y*w+x;
      depth[i]=Math.min(depth[i],x+1<w?depth[i+1]+1:1,y+1<h?depth[i+w]+1:1,
        x+1<w&&y+1<h?depth[i+w+1]+1.414:1e6,
        allDiagonals&&x&&y+1<h?depth[i+w-1]+1.414:1e6);
    }
    return depth;
  }

  function blurField(field,w,h,radius) {
    const size=2*radius+1;
    const horizontal=new Float32Array(field.length);
    const result=new Float32Array(field.length);
    for(let y=0;y<h;y++){
      const row=y*w;
      let sum=0;
      for(let x=0;x<=Math.min(radius,w-1);x++)sum+=field[row+x];
      for(let x=0;x<w;x++){
        horizontal[row+x]=sum/size;
        if(x>=radius)sum-=field[row+x-radius];
        if(x+radius+1<w)sum+=field[row+x+radius+1];
      }
    }
    for(let x=0;x<w;x++){
      let sum=0;
      for(let y=0;y<=Math.min(radius,h-1);y++)sum+=horizontal[y*w+x];
      for(let y=0;y<h;y++){
        result[y*w+x]=sum/size;
        if(y>=radius)sum-=horizontal[(y-radius)*w+x];
        if(y+radius+1<h)sum+=horizontal[(y+radius+1)*w+x];
      }
    }
    return result;
  }

  function roundedGlassMask(pixels,unit) {
    const {width:w,height:h,data}=pixels;
    const alpha=new Float32Array(w*h);
    for(let j=0;j<alpha.length;j++)alpha[j]=data[j*4+3]/255;
    const radius=Math.max(1,Math.round(unit*.006));
    const soften=(field,r)=>blurField(blurField(field,w,h,r),w,h,r);
    const fine=soften(alpha,radius);
    const shape=fine.map((v,j)=>Math.max(smooth((v-.18)/.21),alpha[j]*smooth((v-.06)/.22)));
    // Build rounded relief from overlapping masses at three scales.
    const middle=soften(alpha,radius*4);
    const broad=soften(alpha,radius*12);
    const tone=alpha.map((v,j)=>v*(data[j*4+1]/255-.35));
    const folds=soften(tone,radius*2);
    const depth=fine.map((v,j)=>radius*(2*v+9*middle[j]+24*broad[j]+24*folds[j]));
    return {shape,depth,fine};
  }

  function shadeSculpture(output,i,alpha,dx,dy,fill,backdrop,x,y,settings,filter,outline) {
    const length=Math.hypot(dx,dy,1);
    const nx=-dx/length,ny=-dy/length;
    const facing=(nx-ny)*.707;
    const rim=smooth((.56-fill)/.34);
    const outlineWeight=smooth((.78-fill)/.36);
    const reflection=Math.exp(-((facing-.42)**2)/.015);
    const bounce=Math.exp(-((facing+.68)**2)/.009);
    const shine=clamp(.46*reflection+.26*bounce+.55*rim+.09/length);
    const clarity=settings.clarity ?? .78;
    const exposure=settings.exposure ?? 0;
    const index=backdrop ? pixelIndex(backdrop,x,y) : 0;
    const transmission=backdrop ? clarity*backdrop.data[index+3]/255 : 0;
    for(let c=0;c<3;c++){
      const incident=mix(115+65*facing,backdrop?.data[index+c] ?? 0,transmission);
      const body=(incident*(.76+.32*facing)+22+18*facing)*(.22+.78*filter[c]);
      const lit=exposure<0 ? body*(1+.8*exposure) : mix(body,245,exposure);
      const reflected=245+10*filter[c];
      const edge=outline ? mix(reflected,outline[c],outlineWeight) : reflected;
      output[i+c]=mix(lit,edge,shine);
    }
    const bodyOpacity=1-clarity*(.98-.055*transmission);
    const reflectionOpacity=shine*.92+.08*Math.abs(facing);
    output[i+3]=alpha*clamp(bodyOpacity+reflectionOpacity);
  }

  function sculpture(ctx, source, settings) {
    const limit=1440;
    const pixels=sampleSource(source,limit);
    const backdrop=settings.backdrop ? sampleSource(settings.backdrop,limit) : null;
    const {width:w,height:h,data}=pixels;
    const stacked=settings.kind==='plateGlass';
    const rounded=settings.kind==='glassSculpture';
    const glass=stacked || rounded || settings.kind==='crystal';
    const blue=settings.kind==='blueIce';
    const clarity=clamp(settings.clarity ?? .78);
    const exposure=clamp(settings.exposure ?? 0,-1,1);
    const color=settings.glassColor || (stacked ? '#48dd99' : '#ffffff');
    const filter=[1,3,5].map(start=>parseInt(color.slice(start,start+2),16)/255);
    const outlineColor=settings.outlineColor;
    const outline=glass && /^#[0-9a-f]{6}$/i.test(outlineColor) && outlineColor.toLowerCase()!=='#ffffff'
      ? [1,3,5].map(start=>parseInt(outlineColor.slice(start,start+2),16))
      : null;
    const depth=rounded ? null : silhouetteDepth(pixels);
    const surface=canvas(w,h), sc=surface.getContext('2d');
    const output=sc.createImageData(w,h);
    const mask=canvas(w,h), mc=mask.getContext('2d');
    const coverage=mc.createImageData(w,h);
    const relief=new Float32Array(w*h);
    let top=h,bottom=-1;
    for(let j=0;j<w*h;j++){
      const i=j*4;
      if(data[i+3]<38) continue;
      const row=Math.floor(j/w);
      top=Math.min(top,row);
      bottom=Math.max(bottom,row);
      relief[j]=Math.sqrt((data[i]*.23+data[i+1]*.64+data[i+2]*.13)/255);
    }
    const height=Math.max(1,bottom-top+1);
    const unit=Math.max(1,Math.min(w,h,height));
    const roundedMask=rounded ? roundedGlassMask(pixels,unit) : null;
    const profile=roundedMask?.depth || depth;
    const step=Math.max(2,Math.round(unit*.006));
    const pitch=Math.max(3,Math.round(height*mix(.004,.023,settings.detail)));
    const reach=Math.min(w,h)*.30, px=settings.point.x*w, py=settings.point.y*h;
    const bend=stacked ? .027 : glass ? mix(.002,.071,settings.detail) : .029;
    const frostLevel=blue ? .55 : settings.detail;
    const toneAt=(x,y,fallback)=>{
      const j=clamp(y,0,h-1)*w+clamp(x,0,w-1);
      return data[j*4+3]>64 ? relief[j] : fallback;
    };
    const band=(value,width)=>smooth(1-Math.abs(value)/width);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const j=y*w+x,i=j*4;
      const alpha=rounded ? roundedMask.shape[j]*255 : data[i+3];
      if(!alpha&&!data[i+3])continue;
      const local=settings.local ? 1-smooth((Math.hypot(x-px,y-py)/reach-.48)/.52) : 1;
      const amount=settings.strength*local;
      if(amount<.001)continue;
      coverage.data[i+3]=255*amount;

      // Combine the silhouette bevel and the photograph's relief at two scales.
      const tone=relief[j], distance=profile[j]/unit;
      const dx=toneAt(x+step,y,tone)-toneAt(x-step,y,tone);
      const dy=toneAt(x,y+step,tone)-toneAt(x,y-step,tone);
      const fineX=toneAt(x+1,y,tone)-toneAt(x-1,y,tone);
      const fineY=toneAt(x,y+1,tone)-toneAt(x,y-1,tone);
      const gx=(profile[y*w+Math.min(w-1,x+step)]-profile[y*w+Math.max(0,x-step)])/(2*step);
      const gy=(profile[Math.min(h-1,y+step)*w+x]-profile[Math.max(0,y-step)*w+x])/(2*step);
      if(rounded){
        const offset=unit*bend/Math.hypot(gx,gy,1);
        shadeSculpture(output.data,i,alpha,gx,gy,roundedMask.fine[j],backdrop,
          (x+gx*offset)/w,(y+gy*offset)/h,settings,filter,outline);
        continue;
      }
      const bevel=Math.exp(-distance*46);
      const u=x/unit,v=y/unit;
      const cloud=glass ? .5 : turbulence(u*16+v*4,v*14);
      const grain=glass ? .5 : noise(u*138+cloud*6,v*85-u*24);
      const frost=glass ? 0 : frostLevel*smooth((cloud-.42)*4.5)*(.46+.54*grain);
      const rough=(grain-.5)*(.07+frost*.29);
      const nx=Math.tanh(gx*bevel*1.65+dx*3.2+fineX*1.1+rough);
      const ny=Math.tanh(gy*bevel*1.65+dy*3.2+fineY*1.1-rough);
      const slope=nx*.82+ny*.57;
      const rim=Math.exp(-Math.max(0,profile[j]-1)/Math.max(.7,unit*.0019));
      const fineEdge=clamp(Math.hypot(fineX,fineY)*3.1);
      // Narrow reflected strips with adjacent dark edges preserve the clear centre.
      const glint=band(slope-.53,.115)+.72*band(slope+.76,.09);
      const shade=.52*band(slope-.34,.15)+.37*band(slope+.59,.13);
      const level=clamp((y-top)/height);
      const lift=blue ? settings.detail*(.26+1.15*level**3) : 0;
      const seam=stacked ? (y-top)%pitch : -1;
      const lip=seam===0 ? .62 : 0;
      const shadow=stacked && seam===pitch-1 ? .45 : 0;
      const highlight=clamp(.76*glint+rim*.88+fineEdge*.48+lip+frost*.42);
      const density=clamp(.45+tone*.42+dx*.38+dy*.26-shade-shadow);
      const off=unit*bend*(.35+.65*smooth(distance*55));
      const sx=(x+off*nx)/w;
      const sy=(y+off*ny+(stacked ? pitch*.5-seam : 0))/h;
      const index=backdrop ? pixelIndex(backdrop,sx,sy) : 0;
      const behind=backdrop ? backdrop.data[index+3]/255 : 0;
      if(glass){
        // Keep the edge reflections visible as the interior clears.
        const transmission=behind*clarity*(1-shade)*(1-shadow);
        const opacity=1-clarity*(1-.38*behind);
        const thickness=.55+.35*bevel+.1*(1-density);
        for(let c=0;c<3;c++){
          const incident=transmission ? mix(22+density*208,backdrop.data[index+c],transmission) : 22+density*208;
          const tinted=incident*mix(1,filter[c],thickness)+filter[c]*16;
          const light=exposure<0 ? tinted*(1+.94*exposure) : mix(tinted,185+70*filter[c],exposure);
          const edge=outline ? mix(255,outline[c],rim) : 255;
          output.data[i+c]=mix(light,edge,highlight);
        }
        output.data[i+3]=alpha*clamp(opacity+highlight*.85+shade*.64+shadow+bevel*.18);
      }else{
        const transmission=behind*.69*(1-frost*.79)*(1-shade);
        const tint=blue ? .70 : .14;
        for(let c=0;c<3;c++){
          const absorption=c===0 ? 1 : c===1 ? .35 : 0;
          const base=22+density*208;
          const light=behind ? mix(base,backdrop.data[index+c],transmission) : base;
          const body=light*(1-tint*absorption)+lift*[0,177,247][c];
          const reflected=blue ? [108,229,255][c] : [246,252,255][c];
          output.data[i+c]=mix(body,reflected,highlight);
        }
        output.data[i+3]=data[i+3]*clamp(.37+behind*.38+highlight*.78+shade*.64+frost*.45+lift*.55+bevel*.18);
      }
    }

    sc.putImageData(output,0,0);
    mc.putImageData(coverage,0,0);
    ctx.drawImage(source,0,0);
    ctx.globalCompositeOperation='destination-out';
    ctx.drawImage(mask,0,0,source.width,source.height);
    sc.globalCompositeOperation='destination-in';
    sc.drawImage(mask,0,0);
    ctx.globalCompositeOperation='lighter';
    ctx.drawImage(surface,0,0,source.width,source.height);
    ctx.globalCompositeOperation='source-over';
  }

  function splashSheet(ctx,x,y,dx,dy,length,width,intensity,phase){
    const points=[];
    for(let i=0;i<=18;i++){
      const t=i/18,drift=length*(Math.sin(t*2.9)*.35+t*t*.19);
      const flutter=(noise(t*6,phase)-.5)*width*.9*t;
      points.push({
        x:x+dx*length*t-dy*(drift+flutter),y:y+dy*length*t+dx*(drift+flutter)+length*t*t*.42,
        half:width*(.23+Math.sin(Math.PI*t)*.77)*(1-.89*t)
      });
    }
    const edge=(p,side)=>({x:p.x-dy*p.half*side,y:p.y+dx*p.half*side});
    polygon(ctx,[...points.map(p=>edge(p,1)),...points.slice().reverse().map(p=>edge(p,-1))]);
    const tip=points[points.length-1];
    const gradient=ctx.createLinearGradient(x,y,tip.x,tip.y+.01);
    gradient.addColorStop(0,rgb(124,193,221,intensity*.08));
    gradient.addColorStop(.33,rgb(129,201,229,intensity*.51));
    gradient.addColorStop(.71,rgb(62,125,155,intensity*.35));
    gradient.addColorStop(1,rgb(200,241,255,intensity*.03));
    ctx.fillStyle=gradient;ctx.fill();
    for(let i=1;i<points.length;i++){
      const t=i/18,a=edge(points[i-1],1),b=edge(points[i],1);
      const glint=noise(t*12,phase);
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);
      ctx.lineWidth=Math.max(.45,width*.17*(1-t));
      ctx.strokeStyle=rgb(207,245,255,intensity*glint*.81*(1-t*.58));
      ctx.stroke();
    }
  }

  function waterSpray(ctx,pixels,depth,amount,rng){
    const {width:w,height:h,data}=pixels,unit=Math.min(w,h);
    const step=Math.max(2,Math.round(unit/165));
    const alpha=(x,y)=>data[(y*w+x)*4+3];
    const sheets=[];
    for(let y=step;y<h-step;y+=step)for(let x=step;x<w-step;x+=step){
      const index=y*w+x;
      if(alpha(x,y)<96||depth[index]>step*1.3)continue;
      const intensity=amount(x,y);
      const side=rng(),current=turbulence(x/unit*10,y/unit*11);
      if(intensity<=.01||side>mix(.12,.54,smooth((current-.26)*2)))continue;
      const nx=alpha(x-step,y)-alpha(x+step,y),ny=alpha(x,y-step)-alpha(x,y+step);
      const normal=Math.hypot(nx,ny);
      if(!normal)continue;
      const dx=nx/normal,dy=ny/normal,burst=unit*mix(.009,.058,current);
      if(side<.14&&current>.49&&sheets.length<19&&
        !sheets.some(p=>Math.hypot(p.x-x,p.y-y)<unit*.049)){
        sheets.push({x,y});
        splashSheet(ctx,x,y,dx,dy,burst*mix(1.05,2.1,rng()),
          unit*mix(.003,.011,rng()),intensity,rng()*80);
      }
      const drops=side<.15?8:3;
      for(let k=0;k<drops;k++){
        const t=mix(.16,1.35,rng());
        const travel=burst*t*t,drift=burst*t*mix(-.5,.85,rng());
        const px=x+dx*travel-dy*drift,py=y+dy*travel+dx*drift+travel*t*.22;
        const ix=Math.floor(px),iy=Math.floor(py);
        if(ix<0||iy<0||ix>=w||iy>=h||alpha(ix,iy)>=48)continue;
        const radius=Math.max(.45,unit*mix(.00055,.0031,rng())*(1.15-t*.36));
        ctx.beginPath();
        ctx.ellipse(px,py,radius,radius*mix(.56,1.2,rng()),Math.atan2(dy,dx),0,TAU);
        ctx.fillStyle=rgb(76,149,181,intensity*mix(.23,.72,rng()));
        ctx.fill();
        glow(ctx,px-radius*.30,py-radius*.36,Math.max(.5,radius*.79),[
          [0,rgb(242,254,255,intensity*.95)],[1,rgb(177,234,255,0)]]);
      }
    }
  }

  function materialBody(ctx,source,s,rng){
    const {width:w,height:h}=source,pixels=sampleSource(source,900);
    const backdrop=s.backdrop?sampleSource(s.backdrop,900):null;
    const {width:pw,height:ph,data}=pixels,unit=Math.min(pw,ph),depth=silhouetteDepth(pixels);
    const surface=canvas(pw,ph),sc=surface.getContext('2d'),out=sc.createImageData(pw,ph);
    const blendMask=canvas(pw,ph),mc=blendMask.getContext('2d'),mask=mc.createImageData(pw,ph);
    const reach=unit*mix(.10,.51,s.detail),px=s.point.x*pw,py=s.point.y*ph;
    const amount=(x,y)=>s.strength*(s.local?1-smooth((Math.hypot(x-px,y-py)-reach*.48)/(reach*.52)):1);
    const tone=new Float32Array(depth.length);
    for(let j=0;j<tone.length;j++){
      const i=j*4;
      tone[j]=(data[i]*.23+data[i+1]*.64+data[i+2]*.13)/255;
    }
    const toneAt=(x,y,otherwise)=>{
      const j=clamp(y,0,ph-1)*pw+clamp(x,0,pw-1);
      return data[j*4+3]>64?tone[j]:otherwise;
    };
    for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){
      const j=y*pw+x,i=j*4;
      if(!data[i+3])continue;
      const t=amount(x,y);
      if(t<.001)continue;
      mask.data[i+3]=255*t;
      const u=x/unit,v=y/unit,e=depth[j]/unit,light=tone[j];
      const gx=depth[y*pw+Math.min(pw-1,x+1)]-depth[y*pw+Math.max(0,x-1)];
      const gy=depth[Math.min(ph-1,y+1)*pw+x]-depth[Math.max(0,y-1)*pw+x];
      const lx=toneAt(x-2,y,light)-toneAt(x+2,y,light);
      const ly=toneAt(x,y-2,light)-toneAt(x,y+2,light);
      const flow=turbulence(u*9+v*3,v*10);
      const ripple=turbulence(u*24+flow*8,v*18-u*7);
      const rim=Math.exp(-e*192);
      const litSide=clamp(.45+gx*.18+gy*.23);
      const shift=.009+Math.min(.067,e*.54);
      const bendX=gx*.59+(flow-.5)*2.9+lx*2.7;
      const bendY=gy*.59+(ripple-.5)*2.9+ly*2.7;
      
      const wave=Math.sin(v*53+u*19+flow*19+ripple*4.4+light*5.2);
      const crest=(1-clamp(Math.abs(wave-.32)*5.8))**2.2;
      const fold=crest*smooth((ripple-.28)*4.5)*smooth(e*155);
      const fine=turbulence(u*40+ripple*4,v*32-flow*5);
      const film=smooth((flow*.51+ripple*.35+fine*.14-.30)*3.4);
      const pocket=smooth((.51-film)*2.1);
      const anatomy=smooth((lx*.75+ly)*3.6);
      const glint=smooth((ripple-.69)*7)*smooth((flow-.32)*4);
      const highlight=clamp(rim*litSide*.91+fold*.79+anatomy*.88+glint*.60+light**3*.35);
      const body=clamp(.09+light*.66+flow*.28-fold*.19);
      const opacity=clamp(.095+body*.31+rim*.39+highlight*.64-pocket*.20);
      const bx=(x+unit*shift*bendX)/pw,by=(y+unit*shift*bendY)/ph;
      const refraction=backdrop?pixelIndex(backdrop,bx,by):0;
      const behind=backdrop?backdrop.data[refraction+3]/255:0;
      const reflected=[8+body*95,35+body*123,52+body*136];
      // Mostly transparent in clear areas, with localized refracted background detail.
      const transmitted=behind*.88*(1-highlight*.76);
      for(let c=0;c<3;c++){
        const base=transmitted?mix(reflected[c],backdrop.data[refraction+c],transmitted):reflected[c];
        out.data[i+c]=mix(base,c===0?241:254,highlight);
      }
      out.data[i+3]=data[i+3]*clamp(opacity+behind*(.06+Math.min(.33,Math.hypot(bendX,bendY)*.14)));
    }
    sc.putImageData(out,0,0);mc.putImageData(mask,0,0);
    ctx.drawImage(source,0,0);
    ctx.globalCompositeOperation='destination-out';ctx.drawImage(blendMask,0,0,w,h);
    sc.globalCompositeOperation='destination-in';sc.drawImage(blendMask,0,0);
    sc.globalCompositeOperation='source-over';
    waterSpray(sc,pixels,depth,amount,rng);
    ctx.globalCompositeOperation='lighter';ctx.drawImage(surface,0,0,w,h);
    ctx.globalCompositeOperation='source-over';
  }

  function erode(ctx,source,s,rng){
    const {width:w,height:h}=source,unit=Math.min(w,h),sample=sampleSource(source,s.kind==='sand'?360:410);
    const {width:pw,height:ph,data}=sample,mask=canvas(pw,ph),mc=mask.getContext('2d');
    const eroded=mc.createImageData(pw,ph),candidates=[];
    const angle=s.angle*Math.PI/180,dx=Math.cos(angle),dy=Math.sin(angle);
    const point={x:s.point.x*w,y:s.point.y*h},smoke=s.kind==='smoke';
    const reach=mix(.13,.60,s.strength), halfWidth=mix(.11,.38,s.strength);
    for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){
      const i=(y*pw+x)*4;
      if(data[i+3]<12)continue;
      const px=(x+.5)*w/pw,py=(y+.5)*h/ph,u=(px-point.x)/unit,v=(py-point.y)/unit;
      const along=u*dx+v*dy,across=-u*dy+v*dx;
      const sway=(turbulence(u*14+22,v*14)-.5)*.24;
      const grain=(noise(u*225,v*225)-.5)*(smoke?.065:.115);
      const front=along+sway+grain+mix(-.07,.15,s.strength);
      const field=smooth(front/(smoke?.17:.135))*
        (1-smooth((Math.abs(across+sway*.42)-halfWidth*.56)/(halfWidth*.44)))*
        (1-smooth((along-reach*.66)/(reach*.34)));
      const lost=clamp(field*mix(.36,1.34,s.strength));
      eroded.data[i+3]=255*lost;
      if(eroded.data[i+3]&&(smoke?lost>.065&&rng()<lost*.54:true)){
        candidates.push({x:px,y:py,index:i,lost:eroded.data[i+3]/255*data[i+3]/255});
      }
    }
    mc.putImageData(eroded,0,0);
    ctx.drawImage(source,0,0);
    ctx.globalCompositeOperation='destination-out';ctx.drawImage(mask,0,0,w,h);
    ctx.globalCompositeOperation='source-over';
    return {candidates,data,unit,dx,dy,cellArea:w/pw*h/ph};
  }

  function sand(ctx,source,s,rng){
    const {candidates,data,unit,dx,dy,cellArea}=erode(ctx,source,s,rng);
    const {width:w,height:h}=source;
    const frame=s.particleBounds||{x:0,y:0,right:w,bottom:h};
    const left=clamp(frame.x,0,w),top=clamp(frame.y,0,h);
    const right=clamp(frame.right,left,w),bottom=clamp(frame.bottom,top,h);

    for(const p of candidates){
      if(p.x<left||p.x>=right||p.y<top||p.y>=bottom)continue;
      // Each eroded sample contributes grains instead of entering a lottery.
      const grains=1+Math.round(s.detail*p.lost*2);
      for(let j=0;j<grains;j++){
        const travel=unit*Math.pow(rng(),j===0?3.5:1.55)
          *mix(.16,j===0?.34:.86,s.strength);
        const scatter=(rng()-.5)*travel*mix(.30,.86,rng());
        const drop=travel*travel/unit*.27;
        const vx=dx*travel-dy*scatter,vy=dy*travel+dx*scatter+drop;
        const size=Math.min(right-left,bottom-top,Math.max(.44,
          Math.sqrt(cellArea*p.lost/grains)*mix(1.02,1.63,rng())*mix(1.35,.90,s.detail)));
        const insetX=Math.min(size*.68,(right-left)/2),insetY=Math.min(size*.68,(bottom-top)/2);
        // Limit the whole displacement at the image boundary so grains remain visible.
        const xLimit=vx>0?(right-insetX-p.x)/vx:vx<0?(left+insetX-p.x)/vx:1;
        const yLimit=vy>0?(bottom-insetY-p.y)/vy:vy<0?(top+insetY-p.y)/vy:1;
        const room=clamp(Math.min(xLimit,yLimit));
        const x=clamp(p.x+vx*room,left+insetX,right-insetX);
        const y=clamp(p.y+vy*room,top+insetY,bottom-insetY);
        const index=p.index,tint=mix(.72,1.32,rng());
        const warmth=clamp(.06+travel*room/unit*.66);
        const tone=(data[index]*.25+data[index+1]*.61+data[index+2]*.14);
        const alpha=clamp(Math.sqrt(p.lost)*mix(.62,1.16,rng()));
        ctx.fillStyle=rgb(mix(data[index],tone*1.16+35,warmth)*tint,
          mix(data[index+1],tone*.98+24,warmth)*tint,mix(data[index+2],tone*.75+15,warmth)*tint,alpha);
        if(size<1.6){
          ctx.fillRect(x-size*.5,y-size*.5,size,size*mix(.65,1.02,rng()));
        }else{
          const tilt=travel/unit*.45;
          polygon(ctx,[{x:x-size*.54,y:y+size*tilt},{x:x+size*.22,y:y-size*.53},
            {x:x+size*.65,y:y+size*.12},{x:x+size*.05,y:y+size*.60}]);
          ctx.fill();
        }
      }
    }
  }

  function smoke(ctx,source,s,rng){
    const {candidates,data,unit,dx,dy}=erode(ctx,source,s,rng);
    if(!candidates.length)return;
    const {width:w,height:h}=source,k=Math.min(1,580/Math.max(w,h));
    const cloud=canvas(Math.max(1,Math.round(w*k)),Math.max(1,Math.round(h*k))),cc=cloud.getContext('2d');
    const count=Math.min(78,Math.max(4,Math.round(candidates.length/17)));
    for(let i=0;i<count;i++){
      const p=candidates[Math.floor(rng()*candidates.length)];
      const travel=unit*mix(.19,.62,rng())*mix(.42,1,s.strength);
      const phase=rng()*TAU, curl=unit*mix(.025,.19,s.detail)*mix(.51,1.32,rng());
      const stripe=unit*mix(.016,.039,rng())*mix(.86,1.43,s.detail);
      const tint=mix(69,153,(data[p.index]+data[p.index+1]+data[p.index+2])/765);
      for(let j=0;j<39;j++){
        const t=j/38,along=t*travel;
        const twist=(Math.sin(t*6.9+phase)-Math.sin(phase))*curl*t;
        const x=p.x+dx*along-dy*twist,y=p.y+dy*along+dx*twist-t*t*travel*.21;
        const radius=(stripe*(.46+t*1.62)+curl*t*.09)*k;
        const a=Math.sqrt(p.lost)*s.strength*.52*(1-t)**.67*smooth((t+.10)*4);
        glow(cc,x*k,y*k,radius,[[0,rgb(tint*.91,tint,tint*1.10,a)],
          [.38,rgb(tint,tint*1.04,tint*1.10,a*.69)],[1,rgb(tint,tint,tint,0)]]);
      }
    }
    const pixels=cc.getImageData(0,0,cloud.width,cloud.height),d=pixels.data;
    const scale=Math.min(cloud.width,cloud.height);
    for(let y=0;y<cloud.height;y++)for(let x=0;x<cloud.width;x++){
      const i=(y*cloud.width+x)*4;
      if(!d[i+3])continue;
      const u=x/scale,v=y/scale;
      const fold=turbulence(u*21+v*7,v*24),thread=turbulence(u*39-fold*4,v*33+fold*4);
      const opacity=clamp(.24+smooth((fold*.71+thread*.29-.24)*2.2)*.86);
      const light=(thread-.47)*86;
      d[i]=clamp(d[i]+light,0,255);d[i+1]=clamp(d[i+1]+light,0,255);d[i+2]=clamp(d[i+2]+light,0,255);
      d[i+3]*=opacity;
    }
    cc.putImageData(pixels,0,0);ctx.drawImage(cloud,0,0,w,h);
  }

  function flameRoots(image, marks, point) {
    const {width:w,height:h,data}=image;
    const edge=[];
    let hasSubject=false;
    const alpha=(x,y)=>data[(y*w+x)*4+3];
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const a=alpha(x,y);
      if(a<96)continue;
      hasSubject=true;
      if(x+1<w&&(alpha(x+1,y)<96))edge.push({x:x+1,y:y+.5});
      if(x>0&&(alpha(x-1,y)<96))edge.push({x,y:y+.5});
      if(y+1<h&&(alpha(x,y+1)<96))edge.push({x:x+.5,y:y+1});
      if(y>0&&(alpha(x,y-1)<96))edge.push({x:x+.5,y});
    }
    if(!hasSubject&&!marks.length)return [];
    const unit=Math.min(w,h),roots=[];
    for(const mark of marks.length?marks:[point]){
      const x=mark.x*w,y=mark.y*h;
      let root={x,y};
      let nearest=marks.length?(unit*.012)**2:Infinity;
      for(const p of edge){
        const distance=(p.x-x)**2+(p.y-y)**2;
        if(distance<nearest){root=p;nearest=distance;}
      }
      roots.push({...root,swipe:mark.swipe});
    }
    return roots;
  }

  function fire(ctx,source,s,rng){
    if(!s.strength)return;
    const {width:w,height:h}=source,image=sampleSource(source,720);
    const fw=image.width,fh=image.height,unit=Math.min(fw,fh);
    const flames=canvas(fw,fh),fc=flames.getContext('2d'),pixels=fc.createImageData(fw,fh);
    const height=unit*mix(.047,.285,s.detail);
    const emitters=flameRoots(image,s.marks,s.point).map(({x,y,swipe})=>{
      const wind=swipe===undefined ? s.swipe : swipe;
      const angle=(wind?.angle??0)*Math.PI/180;
      const gust=wind ? mix(.18,.93,wind.speed) : 0;
      return {
        x,y,h:height*mix(.69,1.30,rng())*(1-Math.sin(angle)*gust*.27),
        phase:rng()*17,lean:mix(-.30,.30,rng()),wind:Math.cos(angle)*gust
      };
    });
    const heat=new Float32Array(fw*fh);
    for(const p of emitters){
      const endX=p.x+p.wind*p.h*1.65;
      const radius=p.h*.64;
      const minX=Math.max(0,Math.floor(Math.min(p.x,endX)-radius));
      const maxX=Math.min(fw,Math.ceil(Math.max(p.x,endX)+radius));
      const minY=Math.max(0,Math.floor(p.y-p.h*1.42));
      const maxY=Math.min(fh,Math.ceil(p.y+p.h*.08));
      for(let y=minY;y<maxY;y++)for(let x=minX;x<maxX;x++){
          const rise=(p.y-y-.5)/p.h;
          if(rise<-.07||rise>1.37)continue;
          const t=clamp(rise);
          const center=p.h*(p.wind*Math.max(0,rise)**1.65+p.lean*t+
            (noise(t*6.5,p.phase)-.5)*.49*t);
          const offset=x+.5-p.x-center;
          const width=p.h*mix(.255,.023,t**.79);
          const side=offset/p.h,absolute=Math.abs(offset);
          if(absolute>width+p.h*.23)continue;
          const curl=turbulence(side*16+p.phase,rise*14-side*7);
          const fold=noise(side*27+curl*4,rise*7+p.phase);
          const envelope=1-smooth((absolute-width*.39)/Math.max(.5,width*.93));
          const ignition=smooth((rise+.053)/.095);
          const diminish=1-smooth((rise-.32)/mix(.56,1.03,curl));
          const density=clamp((envelope*mix(.43,1.45,curl)*ignition*diminish+(fold-.52)*.64-.10)*1.22);
          heat[y*fw+x]=Math.max(heat[y*fw+x],density);
      }
    }
    const d=pixels.data;
    for(let i=0;i<heat.length;i++){
      const f=heat[i],j=i*4;
      if(f<=.005)continue;
      d[j]=mix(157,255,smooth(f*3.1));
      d[j+1]=mix(15,209,f**1.68);
      d[j+2]=mix(4,108,f**5.5);
      d[j+3]=240*smooth(f*.88);
    }
    fc.putImageData(pixels,0,0);
    for(const p of emitters){
      const x=p.x,y=p.y,r=p.h;
      glow(fc,x,y,r*.40,[[0,rgb(255,87,18,.10)],[1,rgb(255,77,12,0)]]);
    }
    for(const p of emitters)for(let i=0;i<6;i++){
      const t=mix(.28,1.44,rng());
      const x=p.x+p.h*(p.wind*t**1.65+p.lean*t+mix(-.27,.27,rng()));
      const y=p.y-p.h*t,r=Math.max(.47,p.h*mix(.004,.012,rng()));
      glow(fc,x,y,r*1.9,[[0,rgb(255,211,113,mix(.37,.84,rng()))],[1,rgb(255,92,16,0)]]);
    }
    ctx.save();ctx.globalAlpha=s.strength;ctx.drawImage(flames,0,0,w,h);ctx.restore();
  }

  function smoothRivulet(path){
    if(path.length<3)return path;
    const refined=[path[0]];
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];
      refined.push({x:mix(a.x,b.x,.25),y:mix(a.y,b.y,.25)},
        {x:mix(a.x,b.x,.75),y:mix(a.y,b.y,.75)});
    }
    refined.push(path[path.length-1]);
    return refined;
  }

  function runoff(ctx,source,s,rng){
    if(!s.strength||!s.marks.length)return;
    const image=sampleSource(source,1300);
    const {width:w,height:h,data}=image,unit=Math.min(w,h);
    const overlay=canvas(w,h),oc=overlay.getContext('2d'),wet=oc.createImageData(w,h);
    const radius=unit*mix(.0016,.0095,s.detail);
    const drops=[];
    for(const mark of s.marks){
      let path=mark.map(p=>({x:p.x*w,y:p.y*h}));
      if(path.length===1){
        const {x,y}=path[0];
        path.push({x:x-unit*.009,y:y+unit*.07},{x:x+unit*.008,y:y+unit*.16},
          {x:x+unit*.004,y:y+unit*.24});
      }
      path=smoothRivulet(path);
      const phase=rng()*60;
      const routes=[{path,scale:1,phase}];
      if(path.length>5){
        const start=Math.floor(path.length*.27),end=Math.ceil(path.length*.77);
        const split=path.slice(start,end).map((p,i)=>{
          const t=i/Math.max(1,end-start-1);
          return {x:p.x+Math.sin(t*2.2)*unit*.013*(phase<30?-1:1),y:p.y+t*t*unit*.022};
        });
        routes.push({path:split,scale:.48,phase:phase+18});
      }
      for(const route of routes){
        const path=route.path,streamRadius=radius*route.scale,phase=route.phase;
        let distance=0;
        for(let j=1;j<path.length;j++){
          const a=path[j-1],b=path[j],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
          if(!length)continue;
          const nx=-dy/length,ny=dx/length;
          const left=Math.max(0,Math.floor(Math.min(a.x,b.x)-radius*2.7));
          const right=Math.min(w,Math.ceil(Math.max(a.x,b.x)+radius*2.7));
          const top=Math.max(0,Math.floor(Math.min(a.y,b.y)-radius*2.7));
          const bottom=Math.min(h,Math.ceil(Math.max(a.y,b.y)+radius*2.7));
          for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
            const px=x+.5-a.x,py=y+.5-a.y,t=clamp((px*dx+py*dy)/(length*length));
            const along=(distance+t*length)/unit;
            const across=px*nx+py*ny;
            const waviness=(noise(along*29,phase)-.5)*radius*.75;
            const width=streamRadius*mix(.29,1.49,noise(along*46+phase,11));
            const q=(across-waviness)/width;
            const spread=Math.hypot(q,(px*dx+py*dy-t*length*length)/(length*width));
            if(spread>=1.15)continue;
            const edge=1-smooth((spread-.62)/.53);
            const lightSide=nx>=0?-q:q;
            const broken=blendGlints(along,phase);
            const shine=Math.exp(-((lightSide-.59)**2)*32)*broken;
            const shadow=Math.exp(-((lightSide+.69)**2)*13)*.38;
            const displaced=pixelIndex(image,(x+nx*q*width*2.25)/w,(y+ny*q*width*2.25)/h);
            const i=(y*w+x)*4;
            const opacity=edge*(.37+.60*shine)*mix(.54,1,noise(along*31+phase,8));
            if(opacity*255<=wet.data[i+3])continue;
            for(let c=0;c<3;c++){
              const base=data[displaced+3]?data[displaced+c]:150+c*22;
              wet.data[i+c]=mix(base*(1-shadow),c===0?241:254,shine*.92+.035);
            }
            wet.data[i+3]=255*opacity;
          }
          distance+=length;
        }
        const end=path[path.length-1];
        const count=route.scale===1?4:2;
        for(let i=0;i<count;i++){
          const fall=i===0?0:unit*(i*.01+i*i*.003)*mix(.67,1.38,rng());
          const x=end.x+(i?(noise(i*.72,phase)-.5)*unit*.022:0);
          const y=end.y+fall;
          drops.push({x,y,r:Math.max(.57,streamRadius*mix(.43,1.26,rng())*(i===0?1.21:.81)),
            stretch:i===0?mix(1.25,1.85,rng()):mix(.88,1.39,rng())});
        }
      }
    }
    oc.putImageData(wet,0,0);
    for(const {x,y,r,stretch} of drops){
      const i=pixelIndex(image,x/w,y/h),base=data[i+3]?[data[i],data[i+1],data[i+2]]:[106,136,157];
      const gradient=oc.createRadialGradient(x-r*.35,y-r*.56,0,x,y,r*1.36);
      gradient.addColorStop(0,rgb(250,254,255,.97));
      gradient.addColorStop(.26,rgb(212,233,241,.76));
      gradient.addColorStop(.48,rgb(...base,.49));
      gradient.addColorStop(.86,rgb(...base,.69));
      gradient.addColorStop(1,rgb(206,232,245,.13));
      oc.fillStyle=gradient;
      oc.beginPath();oc.ellipse(x,y,r*.79,r*stretch,0,0,TAU);oc.fill();
      glow(oc,x+r*.24,y+r*.65,r*.48,[[0,rgb(229,247,255,.70)],[1,rgb(229,247,255,0)]]);
    }
    ctx.save();ctx.globalAlpha=s.strength;ctx.drawImage(overlay,0,0,source.width,source.height);ctx.restore();
  }

  function blendGlints(along,phase){
    return mix(.15,.98,smooth((noise(along*57,phase)-.25)*2.1));
  }

  function measureSwipe(samples){
    if(samples.length<2)return null;
    const start=samples[0],end=samples[samples.length-1];
    let length=0;
    for(let i=1;i<samples.length;i++){
      length+=Math.hypot(samples[i].x-samples[i-1].x,samples[i].y-samples[i-1].y);
    }
    const dx=end.x-start.x,dy=end.y-start.y;
    if(Math.hypot(dx,dy)<12)return null;
    const pixelsPerSecond=1000*length/Math.max(32,end.time-start.time);
    return {angle:Math.atan2(dy,dx)*180/Math.PI,speed:clamp((pixelsPerSecond-85)/920)};
  }

  // Integrate short brush steps along the path so slow and fast event rates
  // produce the same displacement for a given curve and pressure setting.
  function waterField(w,h,strokes) {
    const horizontal=new Float32Array(w*h), vertical=new Float32Array(w*h);
    for(const {points,radius,gain} of strokes){
      const size=Math.max(1,radius*Math.min(w,h));
      for(let i=1;i<points.length;i++){
        const start=points[i-1], end=points[i];
        const dx=(end.x-start.x)*w, dy=(end.y-start.y)*h;
        const steps=Math.ceil(Math.hypot(dx,dy)/(size*.22));
        for(let step=0;step<steps;step++){
          const t=(step+.5)/steps;
          const cx=start.x*w+t*dx, cy=start.y*h+t*dy;
          const right=Math.min(w-1,Math.floor(cx+size));
          const bottom=Math.min(h-1,Math.floor(cy+size));
          const left=Math.max(0,Math.ceil(cx-size));
          for(let y=Math.max(0,Math.ceil(cy-size));y<=bottom;y++){
            const row=1-((y-cy)/size)**2;
            for(let x=left;x<=right;x++){
              const falloff=row-((x-cx)/size)**2;
              if(falloff<=0)continue;
              const weight=gain*falloff*falloff/steps;
              horizontal[y*w+x]+=dx*weight;
              vertical[y*w+x]+=dy*weight;
            }
          }
        }
      }
    }
    return {horizontal,vertical};
  }

  function underwater(ctx, source, settings, rng) {
    const {width:w, height:h} = source;
    const {strength, detail, point} = settings;
    const unit = Math.min(w,h);

    const water = ctx.createLinearGradient(0,0,0,h);
    water.addColorStop(0,'#46b8cd');
    water.addColorStop(.24,'#087a95');
    water.addColorStop(1,'#031e36');
    ctx.fillStyle = water;
    ctx.fillRect(0,0,w,h);

    const pixels = sampleSource(source,1800);
    const {width:pw,height:ph,data} = pixels;
    const warped = canvas(pw,ph);
    const wc = warped.getContext('2d');
    const frame = wc.createImageData(pw,ph);
    const field=settings.marks?.length ? waterField(pw,ph,settings.marks) : null;
    const amplitude = Math.min(pw,ph)*.014*strength;
    const waveColumns = Float32Array.from({length:pw},(_,x)=>Math.sin(x/pw*23));
    for(let y=0;y<ph;y++){
      const depth = y/Math.max(1,ph-1);
      const wave = amplitude*(.23+.77*Math.exp(-depth*4));
      const phase = depth*53;
      const scattering = strength*(.045+.25*depth);
      const warmLoss = strength*(.21+.53*depth);
      for(let x=0;x<pw;x++){
        const sx = clamp(x+Math.round(-(field?.horizontal[y*pw+x] || 0)+wave*(Math.sin(phase+waveColumns[x]*1.7)+.4*Math.sin(phase*2.7+x/pw*19))),0,pw-1);
        const sy = clamp(y+Math.round(-(field?.vertical[y*pw+x] || 0)+wave*.55*Math.sin(phase*.7+x/pw*24)),0,ph-1);
        const i = 4*(sy*pw+sx), j = 4*(y*pw+x);
        frame.data[j] = mix(data[i]*(1-warmLoss),18,scattering);
        frame.data[j+1] = mix(data[i+1]*(1-strength*.23*depth),123-66*depth,scattering);
        frame.data[j+2] = mix(data[i+2]*(1-strength*.15*depth),166-66*depth,scattering);
        frame.data[j+3] = data[i+3];
      }
    }
    wc.putImageData(frame,0,0);
    ctx.imageSmoothingQuality='high';
    const opacity = clamp(strength*1.65);
    if(opacity<1)ctx.drawImage(source,0,0);
    ctx.globalAlpha=opacity;
    ctx.drawImage(warped,0,0,w,h);
    ctx.globalAlpha=1;

    const surface = ctx.createLinearGradient(0,0,0,h*.36);
    surface.addColorStop(0,rgb(142,231,247,.47*strength));
    surface.addColorStop(.45,rgb(50,192,218,.18*strength));
    surface.addColorStop(1,'rgba(50,192,218,0)');
    ctx.fillStyle=surface;
    ctx.fillRect(0,0,w,h*.36);

    const lightX=w*.38;
    ctx.save();
    ctx.globalCompositeOperation='screen';
    const light=ctx.createRadialGradient(lightX,0,0,lightX,0,Math.hypot(w*.53,h*.49));
    light.addColorStop(0,rgb(192,244,251,.55*strength));
    light.addColorStop(1,'rgba(33,162,200,0)');
    ctx.fillStyle=light;
    ctx.fillRect(0,0,w,h);

    const rays=ctx.createLinearGradient(0,0,0,h*.88);
    rays.addColorStop(0,rgb(174,235,247,.17*strength));
    rays.addColorStop(1,'rgba(72,187,209,0)');
    ctx.fillStyle=rays;
    ctx.filter='blur('+Math.max(1,unit*.016)+'px)';
    for(let i=0;i<9;i++){
      const start=lightX+(rng()-.5)*w*.36;
      const end=start+(start-lightX)*2.8+unit*.21;
      const width=unit*(.025+rng()*.065);
      polygon(ctx,[{x:start,y:-h*.03},{x:start+width*.28,y:-h*.03},
        {x:end+width,y:h*.87},{x:end-width,y:h*.87}]);
      ctx.fill();
    }
    ctx.restore();

    ctx.lineCap='round';
    for(let i=0;i<94;i++){
      const depth=Math.pow(rng(),1.7);
      const x=rng()*w, y=h*(.012+depth*.23);
      const length=unit*(.009+rng()*.10)*(.65+depth);
      const curl=(rng()-.5)*unit*.022;
      ctx.strokeStyle=rgb(193,240,251,(.14+rng()*.46)*(1-depth)*strength);
      ctx.lineWidth=Math.max(.4,unit*(.00035+rng()*.0012));
      ctx.beginPath();
      ctx.moveTo(x-length*.5,y);
      ctx.bezierCurveTo(x-length*.2,y+curl,x+length*.16,y-curl*.7,x+length*.5,y+curl*.12);
      ctx.stroke();
    }

    // Independent seeds keep existing bubbles in place as density increases.
    const mist=randomFrom(9713);
    for(let i=0;i<Math.round(4200*detail*detail);i++){
      const rise=mist();
      const plume=mist()<.68;
      const x=plume ? point.x*w+unit*((mist()+mist()-1)*(.055+.46*rise)+.045*Math.sin(8*rise)) : mist()*w;
      const y=plume ? point.y*h*(1-rise) : h*mist()**2;
      const radius=unit*(.00035+mist()**2*.00165);
      ctx.fillStyle=rgb(204,244,255,(.25+mist()*.65)*strength);
      ctx.beginPath();
      ctx.arc(x,y,radius,0,TAU);
      ctx.fill();
    }

    for(let i=0;i<Math.round(980*detail**1.45);i++){
      const rise=rng(), scatter=rng()+rng()-1;
      const plume=rng()<.78;
      const x=plume ? w*point.x+unit*(scatter*(.048+.34*rise)+.045*Math.sin(8*rise)) : rng()*w;
      const y=plume ? h*point.y*(1-rise) : h*rng()**1.8;
      const radius=unit*(.0014+rng()**4*(plume?.014:.006))*(1+rise*.25);
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate((rng()-.5)*1.8);
      ctx.scale(1,.65+rng()*.29);
      const lens=ctx.createRadialGradient(0,0,0,0,0,radius);
      lens.addColorStop(0,'rgba(125,215,238,0)');
      lens.addColorStop(.75,rgb(12,56,78,.20*strength));
      lens.addColorStop(1,rgb(152,226,242,.50*strength));
      ctx.fillStyle=lens;
      ctx.beginPath();
      ctx.arc(0,0,radius,0,TAU);
      ctx.fill();
      ctx.lineWidth=Math.max(.45,radius*.14);
      ctx.strokeStyle=rgb(230,250,255,.82*strength);
      ctx.beginPath();
      ctx.arc(0,0,radius*.84,3.54,4.74);
      ctx.stroke();
      ctx.strokeStyle=rgb(174,231,248,.58*strength);
      ctx.beginPath();
      ctx.arc(0,0,radius*.84,.35,1.3);
      ctx.stroke();
      ctx.restore();
    }
  }

  function draw(source, settings) {
    const result = canvas(source.width,source.height), ctx = result.getContext('2d');
    const rng = randomFrom(39311229);
    const {kind,strength} = settings;
    if (kind==='fire') fire(ctx,source,settings,rng);
    else if (kind==='runoff') runoff(ctx,source,settings,rng);
    else if (kind==='glass') glass(ctx,source,settings);
    else if (!strength) ctx.drawImage(source,0,0);
    else if (kind==='underwater') underwater(ctx,source,settings,rng);
    else if (['ice','blueIce','crystal','plateGlass','glassSculpture'].includes(kind)) sculpture(ctx,source,settings);
    else if (kind==='water') materialBody(ctx,source,settings,rng);
    else if (kind==='sand'||kind==='smoke'){
      const swipe=settings.swipe;
      const motion=swipe?{...settings,angle:swipe.angle,
        strength:clamp(settings.strength*mix(.44,1.24,swipe.speed))}:settings;
      (kind==='sand'?sand:smoke)(ctx,source,motion,rng);
    }
    else {
      if (kind==='vector') vector(ctx,source,settings);
      else lowPoly(ctx,source,settings,rng);
      if (strength<1) {
        const blended = canvas(source.width,source.height), blend = blended.getContext('2d');
        blend.globalAlpha=1-strength;
        blend.drawImage(source,0,0);
        blend.globalCompositeOperation='lighter';
        blend.globalAlpha=strength;
        blend.drawImage(result,0,0);
        return blended;
      }
    }
    return result;
  }

  return {draw,glassHit,measureSwipe};
})();
