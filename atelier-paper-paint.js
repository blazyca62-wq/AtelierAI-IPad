(() => {
  'use strict';
  const unit = n => Math.max(0, Math.min(1, n));
  const mix = (a,b,t) => a+(b-a)*t;
  function noise(x,y,seed) {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 144664877);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  // Locate broad uniform bands touching opposite edges. Allow minor JPEG noise.
  function paperBounds(data,w,h) {
    const line = (horizontal,n) => {
      const length = horizontal?w:h;
      const first = horizontal?n*w*4:n*4;
      for(let j=0;j<24;j++){
        const p=first+Math.round(j*(length-1)/23)*(horizontal?4:w*4);
        if(data[p+3]<250 || Math.abs(data[p]-data[first])+Math.abs(data[p+1]-data[first+1])+Math.abs(data[p+2]-data[first+2])>20)return null;
      }
      return first;
    };
    function band(horizontal,reverse){
      const size=horizontal?h:w;
      const first=line(horizontal,reverse?size-1:0);
      if(first===null)return 0;
      let count=0;
      for(;count<Math.floor(size*.25);count++){
        const p=line(horizontal,reverse?size-1-count:count);
        if(p===null||Math.abs(data[p]-data[first])+Math.abs(data[p+1]-data[first+1])+Math.abs(data[p+2]-data[first+2])>18)break;
      }
      return count>=size*.045?count:0;
    }
    const top=band(true,false),bottom=band(true,true);
    const left=band(false,false),right=band(false,true);
    return top&&bottom?{x0:0,x1:w-1,y0:top,y1:h-1-bottom}:
      left&&right?{x0:left,x1:w-1-right,y0:0,y1:h-1}:{x0:0,x1:w-1,y0:0,y1:h-1};
  }

  function paint(data,w,h,settings) {
    const strength=unit(settings.paperPaint/100);
    if(!strength)return data;
    const texture=unit(settings.paperGrain/100);
    const grainScale=unit(settings.paperStroke/100);
    const paper=!!settings.paperBorder;
    const seed=settings.paperSeed||1;
    const out=new Uint8ClampedArray(data);
    const dimension=Math.min(w,h), scale=Math.max(.45,dimension/820);
    const scene=paperBounds(data,w,h);
    const {x0,x1,y0,y1}=scene;
    const dryEdge=paper&&((x0>0)||(y0>0))?(18+texture*29)*scale:0;
    const paperShade=[250,248,241];
    const pixelAt=(x,y)=>(Math.max(y0,Math.min(y1,y))*w+Math.max(x0,Math.min(x1,x)))*4;
    const luma=i=>.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];

    // Prepare textured paper only where the image already has a blank border.
    if(dryEdge){
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        if(x>=x0&&x<=x1&&y>=y0&&y<=y1)continue;
        const p=(y*w+x)*4;
        if(!data[p+3])continue;
        const edge=Math.min(x,y,w-1-x,h-1-y);
        const deckle=edge<(3+7*noise(Math.floor(x/4),Math.floor(y/4),seed))*scale;
        const fleck=noise(x,y,seed+10);
        const scatter=noise(Math.floor(x/(5*scale)),Math.floor(y/(5*scale)),seed+14);
        const shade=(fleck-.6)*11*texture-(deckle?24:0)-(scatter>.78?10*texture:0);
        for(let c=0;c<3;c++)out[p+c]=mix(data[p+c],paperShade[c]+shade,strength);
      }
    }

    // Work from broad scumbled marks to small finishing strokes. Each stroke
    // picks up the local color, with contrast guiding its angle and spacing.
    const sizeFactor=.64+grainScale*1.07;
    const passes=[[18,.79],[9,.75],[4.3,.65]];
    for(let pass=0;pass<passes.length;pass++){
      const [radius,opacity]=passes[pass];
      const size=radius*scale*sizeFactor;
      const step=Math.max(2,Math.round(size*.67));
      const reach=step*2;
      for(let gy=y0;gy<=y1+step;gy+=step)for(let gx=x0;gx<=x1+step;gx+=step){
        const id=seed+pass*71;
        const jitter=(k)=>noise(gx,gy,id+k);
        const x=Math.min(x1,Math.max(x0,Math.round(gx+(jitter(0)-.5)*step*1.95)));
        const y=Math.min(y1,Math.max(y0,Math.round(gy+(jitter(1)-.5)*step*1.95)));
        const source=pixelAt(x,y);
        if(data[source+3]<16)continue;
        const dx=luma(pixelAt(x+reach,y))-luma(pixelAt(x-reach,y));
        const dy=luma(pixelAt(x,y+reach))-luma(pixelAt(x,y-reach));
        const contrast=Math.hypot(dx,dy);
        const angle=(contrast>19?Math.atan2(dy,dx)+Math.PI/2:-.98)+(jitter(2)-.5)*(pass===0?1.7:2.55);
        const cos=Math.cos(angle),sin=Math.sin(angle);
        const atEdge=Math.min(x-x0,y-y0,x1-x,y1-y)<size;
        const long=size*(.55+jitter(3)*.95)*(contrast>85?.85:1)*(atEdge&&dryEdge?1.45:1);
        const wide=Math.max(.85,size*(.21+jitter(4)*.36));
        const minX=Math.max(0,Math.floor(x-long-wide)),maxX=Math.min(w-1,Math.ceil(x+long+wide));
        const minY=Math.max(0,Math.floor(y-long-wide)),maxY=Math.min(h-1,Math.ceil(y+long+wide));
        const value=luma(source),tone=(jitter(5)-.48)*(pass===0?84:57)*texture;
        const warmth=(jitter(6)-.48)*36*texture;
        const chroma=1.03+jitter(7)*.29*texture;
        const pigment=[
          value+(data[source]-value)*chroma+tone+warmth,
          value+(data[source+1]-value)*chroma+tone+(jitter(8)-.5)*21*texture,
          value+(data[source+2]-value)*chroma+tone-warmth
        ];
        for(let yy=minY;yy<=maxY;yy++)for(let xx=minX;xx<=maxX;xx++){
          const px=xx-x,py=yy-y;
          const across=(-px*sin+py*cos)/wide,along=(px*cos+py*sin)/long;
          const shape=along*along+across*across;
          if(shape>1.3)continue;
          const outside=Math.max(x0-xx,xx-x1,y0-yy,yy-y1,0);
          if(outside&&(dryEdge===0||outside>dryEdge))continue;
          const p=(yy*w+xx)*4;
          if(!data[p+3])continue;
          const tooth=noise(Math.floor(xx/Math.max(1,scale)),Math.floor(yy/Math.max(1,scale)),id+11);
          const dry=noise(Math.round(across*wide*1.3),Math.floor(along*4),id+35);
          const mask=unit((1.12-shape+(.29*tooth-.14)*texture)*2.65);
          const bristles=mix(1,(tooth>.26?.71+dry*.29:tooth*.6),texture);
          const fade=outside?Math.pow(1-outside/dryEdge,1.4)*.84:1;
          const alpha=mask*bristles*opacity*strength*fade;
          for(let c=0;c<3;c++)out[p+c]=mix(out[p+c],pigment[c],alpha);
        }
      }
    }

    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const p=(y*w+x)*4;
      if(!data[p+3])continue;
      const tooth=noise(Math.floor(x/Math.max(1,scale)),Math.floor(y/Math.max(1,scale)),seed+9);
      const n=(tooth-.5)*17*texture*strength;
      const gap=tooth>.967?.20*texture*strength:0;
      for(let c=0;c<3;c++)out[p+c]=mix(out[p+c]+n,paperShade[c],gap);
    }
    return out;
  }

  globalThis.AtelierPaperPaint={paint,paperBounds};
})();
