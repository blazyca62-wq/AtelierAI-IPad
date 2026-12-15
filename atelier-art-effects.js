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

  function glass(ctx, source, s, rng) {
    const {width:w, height:h} = source, unit = Math.min(w,h);
    const center = {x:s.point.x * w,y:s.point.y * h};
    const radius = Math.max(...[0,w].flatMap(x => [0,h].map(y => Math.hypot(x-center.x,y-center.y)))) * 1.28;
    const count = Math.round(mix(8,27,s.detail)), rings = Math.round(mix(3,8,s.detail));
    const angles = Array.from({length:count}, (_, i) => (i + rng() * .52) / count * TAU);
    const vertices = Array.from({length:rings}, (_, row) => angles.map(angle => {
      const t = row === rings-1 ? 1 : (row+1) / rings;
      const r = radius * Math.pow(t,1.33) * (row === rings-1 ? 1 : mix(.76,1.16,rng()));
      const a = angle + (rng()-.5) * 1.2 / count;
      return {x:center.x+Math.cos(a)*r,y:center.y+Math.sin(a)*r};
    }));
    const shards = [];
    for (let row=0; row<rings; row++) {
      for (let i=0; i<count; i++) {
        const j = (i+1)%count, a = vertices[row][i], b = vertices[row][j];
        if (!row) shards.push([center,a,b]);
        else {
          const c = vertices[row-1][i], d = vertices[row-1][j];
          if (rng() < .72) shards.push([c,a,b],[c,b,d]);
          else shards.push([c,a,b,d]);
        }
      }
    }
    const marks = canvas(w,h), mc = marks.getContext('2d');
    for (const shard of shards) {
      const x = shard.reduce((sum,p) => sum+p.x,0)/shard.length;
      const y = shard.reduce((sum,p) => sum+p.y,0)/shard.length;
      const distance = Math.hypot(x-center.x,y-center.y) || 1;
      const gap = unit * s.strength * mix(.005,.063,rng()) * (1-.55*clamp(distance/radius));
      const dx = (x-center.x)/distance*gap, dy = (y-center.y)/distance*gap;
      const rotation = (rng()-.5) * s.strength * .22;
      const inset = 1 - s.strength * mix(.01,.06,rng());
      const shape = shard.map(p => ({x:mix(x,p.x,inset),y:mix(y,p.y,inset)}));
      for (const target of [ctx,mc]) {
        target.save();
        target.translate(x+dx,y+dy);
        target.rotate(rotation);
        target.translate(-x,-y);
        polygon(target,shape);
        if (target === ctx) {
          target.clip();
          target.drawImage(source,0,0);
        } else {
          target.strokeStyle = rgb(190,230,252,s.strength*.64);
          target.lineWidth = Math.max(.45,unit*.00185);
          target.stroke();
          target.beginPath();
          target.moveTo(shape[0].x,shape[0].y);
          target.lineTo(shape[1].x,shape[1].y);
          target.strokeStyle = rgb(255,255,255,s.strength*.81);
          target.lineWidth *= .5;
          target.stroke();
        }
        target.restore();
      }
    }
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(marks,0,0);
    ctx.globalCompositeOperation = 'source-over';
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

  function water(ctx, source, s, rng) {
    const {width:w,height:h} = source, length = Math.min(w,h);
    const pixels = sampleSource(source, 1050), data = pixels.data.slice();
    const out = canvas(pixels.width,pixels.height), oc = out.getContext('2d');
    const p = oc.createImageData(out.width,out.height);
    const reach = mix(.13,.5,s.detail);
    for (let y=0; y<out.height; y++) for (let x=0; x<out.width; x++) {
      const u=x/out.width, v=y/out.height, i=(y*out.width+x)*4;
      const originalAlpha=data[i+3]/255;
      if (!originalAlpha) continue;
      const wobble = Math.sin(v*53 + Math.sin(u*19)*1.6) + .42*Math.sin(v*121-u*24);
      const j = pixelIndex(pixels,u+wobble*.009*s.strength,v+Math.sin(u*44+v*11)*.006*s.strength);
      const offset = Math.max(1,Math.round(Math.min(out.width,out.height)*.005));
      const left = 4*(y*out.width+Math.max(0,x-offset));
      const up = 4*(Math.max(0,y-offset)*out.width+x);
      const lum = k => (.24*data[k]+.61*data[k+1]+.15*data[k+2])/255;
      const tone = lum(data[j+3] > 24 ? j : i);
      const edge = clamp(Math.abs(tone-lum(left))*2.2 + Math.abs(tone-lum(up))*1.12 +
        1.7*Math.abs(originalAlpha-Math.min(data[left+3],data[up+3])/255));
      const ripple = Math.pow(clamp((wobble-.52)*1.35),5) * (.22+.45*edge);
      const bright = clamp(tone*.55+edge*.77+ripple);
      const influence = s.local ? 1-smooth((Math.hypot((u-s.point.x)*w,(v-s.point.y)*h)/length-reach*.45)/(reach*.55)) : 1;
      const t = influence*s.strength;
      p.data[i] = mix(data[i],mix(12,241,bright),t);
      p.data[i+1] = mix(data[i+1],mix(73,254,bright),t);
      p.data[i+2] = mix(data[i+2],mix(137,255,bright),t);
      p.data[i+3] = mix(255,255*clamp(.32+bright*.68+edge*.24),t);
    }
    oc.putImageData(p,0,0);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(out,0,0,w,h);
    clipAlpha(ctx,source);
    ctx.globalCompositeOperation='source-atop';
    for (let i=0;i<120;i++) {
      const x=rng(),y=rng(),r=length*mix(.0009,.006,rng());
      if (s.local && Math.hypot((x-s.point.x)*w,(y-s.point.y)*h)>reach*length*.77) continue;
      if (data[pixelIndex(pixels,x,y)+3]<150) continue;
      const g = ctx.createRadialGradient(x*w-r*.35,y*h-r*.42,0,x*w,y*h,r);
      g.addColorStop(0,rgb(246,255,255,.92*s.strength));
      g.addColorStop(.42,rgb(138,213,241,.18*s.strength));
      g.addColorStop(.78,rgb(16,54,94,.66*s.strength));
      g.addColorStop(1,rgb(13,85,125,0));
      ctx.fillStyle=g;
      ctx.fillRect(x*w-r,y*h-r,2*r,2*r);
    }
    ctx.globalCompositeOperation='source-over';
  }

  function dissolve(ctx, source, s, rng) {
    const {width:w,height:h} = source, unit = Math.min(w,h), smoke = s.kind==='smoke';
    const sample = sampleSource(source, 265), mask = canvas(sample.width,sample.height);
    const mc = mask.getContext('2d'), maskPixels = mc.createImageData(mask.width,mask.height);
    const angle = s.angle*Math.PI/180, dx=Math.cos(angle),dy=Math.sin(angle);
    const radius = unit*mix(.19,.62,s.strength);
    const point = {x:s.point.x*w,y:s.point.y*h};
    const candidates = [];
    for (let y=0; y<mask.height; y++) for (let x=0; x<mask.width; x++) {
      const i=(y*mask.width+x)*4, px=x*w/mask.width-point.x, py=y*h/mask.height-point.y;
      const along=px*dx+py*dy, across=px*dy-py*dx;
      const jagged=.88+.16*Math.sin(px/unit*110)*Math.cos(py/unit*94)+.13*rng();
      const f=1-smooth(Math.hypot(across,along*(along<0 ? 1.35 : .65))/(radius*jagged));
      const erosion = clamp(f*s.strength*1.35);
      maskPixels.data[i+3]=255*erosion;
      if (sample.data[i+3]>35 && erosion>.06 && rng()<erosion*.43)
        candidates.push({x:px+point.x,y:py+point.y,i,e:erosion});
    }
    mc.putImageData(maskPixels,0,0);
    ctx.drawImage(source,0,0);
    ctx.globalCompositeOperation='destination-out';
    ctx.drawImage(mask,0,0,w,h);
    ctx.globalCompositeOperation='source-over';
    if (!candidates.length) return;
    const count = smoke ? 460 : Math.round(mix(280,5100,s.detail));
    for (let i=0; i<count; i++) {
      const item=candidates[Math.floor(rng()*candidates.length)];
      const travel=Math.pow(rng(),1.7)*unit*mix(.17,.95,s.strength);
      const fan=(rng()-.5)*travel*(smoke ? .84 : .67);
      const drift=smoke ? Math.sin(travel/unit*12)*travel*.33 : 0;
      const x=item.x+dx*travel+dy*(fan+drift), y=item.y+dy*travel-dx*(fan+drift);
      const alpha=item.e*(1-.63*travel/unit);
      const d=sample.data, j=item.i;
      if (smoke) {
        const r=unit*(mix(.018,.075,s.detail)*mix(.48,1.6,rng())+travel/unit*.055);
        const tone = mix(91,213,(d[j]+d[j+1]+d[j+2])/765), opacity=alpha*mix(.035,.18,rng());
        glow(ctx,x,y,r,[[0,rgb(tone*.96,tone,tone*1.04,opacity)],
          [.38,rgb(tone,tone,tone*1.07,opacity*.62)],[1,rgb(tone,tone,tone*1.07,0)]]);
      } else {
        const r=Math.max(.55,unit*mix(.009,.0018,s.detail)*mix(.36,1.35,rng()));
        const tint=mix(.66,1.21,rng());
        ctx.fillStyle=rgb(d[j]*tint,d[j+1]*tint,d[j+2]*tint,alpha*mix(.47,.98,rng()));
        ctx.beginPath();ctx.ellipse(x,y,r,r*mix(.46,.93,rng()),rng()*TAU,0,TAU);ctx.fill();
      }
    }
  }

  function fire(ctx, s, rng) {
    const {width:w,height:h} = ctx.canvas, unit = Math.min(w,h);
    const marks=s.marks.length ? s.marks : [s.point];
    const size = unit*mix(.055,.20,s.detail);
    marks.forEach(p => {
      const x=p.x*w,y=p.y*h;
      glow(ctx,x,y-size*.17,size*.83,[[0,rgb(255,98,8,s.strength*.26)],[1,rgb(246,67,0,0)]]);
      for (let i=0; i<9; i++) {
        const bx=x+(rng()-.5)*size*.62, by=y+(rng()-.5)*size*.17;
        const height=size*mix(.42,1.48,rng()), lean=(rng()-.5)*height*.79, width=size*mix(.065,.24,rng());
        const fill=ctx.createLinearGradient(0,by+width*.24,0,by-height);
        fill.addColorStop(0,rgb(255,244,154,.9*s.strength));
        fill.addColorStop(.24,rgb(255,170,28,.76*s.strength));
        fill.addColorStop(.61,rgb(248,63,5,.55*s.strength));
        fill.addColorStop(1,rgb(219,37,5,0));
        ctx.beginPath();
        ctx.moveTo(bx-width,by);
        ctx.bezierCurveTo(bx-width*2,by-height*.38,bx+lean*.68,by-height*.59,bx+lean,by-height);
        ctx.bezierCurveTo(bx+lean+width*1.45,by-height*.57,bx+width*.55,by-height*.44,bx+width,by);
        ctx.quadraticCurveTo(bx,by+width*.27,bx-width,by);
        ctx.fillStyle=fill;ctx.fill();
      }
      for (let i=0;i<10;i++) {
        const px=x+(rng()-.5)*size*1.43, py=y-rng()*size*1.52;
        const r=Math.max(.5,size*mix(.004,.023,rng()));
        glow(ctx,px,py,r*2.7,[[0,rgb(255,227,111,s.strength*.89)],[.33,rgb(255,102,17,s.strength*.64)],[1,rgb(224,74,7,0)]]);
      }
    });
  }

  function draw(source, settings) {
    const result = canvas(source.width,source.height), ctx = result.getContext('2d');
    const rng = randomFrom(39311229);
    const {kind,strength} = settings;
    if (kind==='fire') fire(ctx,settings,rng);
    else if (!strength) ctx.drawImage(source,0,0);
    else if (kind==='glass') glass(ctx,source,settings,rng);
    else if (kind==='water') water(ctx,source,settings,rng);
    else if (kind==='sand'||kind==='smoke') dissolve(ctx,source,settings,rng);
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

  return {draw};
})();
