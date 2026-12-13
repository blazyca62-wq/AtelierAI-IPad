(() => {
  'use strict';
  const unit = n => Math.max(0, Math.min(1, n));
  const mix = (a,b,t) => a+(b-a)*t;
  const luminance = (data,p) => .2126*data[p]+.7152*data[p+1]+.0722*data[p+2];
  const smooth = n => {const t=unit(n);return t*t*(3-2*t);};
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

  // Order of the chromatic anchors: red, amber, yellow, green, cyan, blue,
  // violet and rose. Tonal anchors steer neutral passages independently.
  const colorStudies = {
    manet:{
      tones:[[25,23,29],[123,112,113],[247,235,219]],
      hues:[[183,67,61],[192,124,89],[221,196,124],[91,112,77],[96,154,158],[49,69,117],[132,109,137],[170,110,128]],
      weight:.55
    },
    gogh:{
      tones:[[20,30,77],[95,125,133],[255,238,156]],
      hues:[[237,57,38],[250,127,23],[255,226,30],[99,164,66],[26,163,168],[24,70,202],[97,63,160],[214,72,110]],
      weight:.83
    },
    afternoon:{
      tones:[[39,31,33],[156,126,104],[252,227,181]],
      hues:[[184,68,50],[218,123,54],[238,198,92],[110,119,61],[83,147,143],[39,78,139],[137,100,128],[190,127,125]],
      weight:.72
    },
    clean:{
      tones:[[30,27,42],[123,113,139],[252,239,196]],
      hues:[[213,65,58],[225,115,75],[241,213,84],[58,137,57],[68,164,150],[39,79,156],[148,89,167],[190,109,155]],
      weight:.72
    },
    kandinsky:{
      tones:[[27,22,44],[117,102,127],[252,235,214]],
      hues:[[213,47,63],[228,110,52],[254,210,63],[47,128,64],[49,162,136],[43,63,147],[99,61,161],[198,82,133]],
      weight:.79
    },
    parrish:{
      tones:[[12,27,67],[150,123,105],[255,221,134]],
      hues:[[207,77,39],[236,139,50],[255,215,101],[116,126,73],[67,141,179],[18,57,169],[91,76,166],[191,123,137]],
      weight:.93
    },
    rose:{
      tones:[[33,25,46],[161,113,113],[255,223,181]],
      hues:[[212,61,53],[242,115,49],[241,197,88],[101,126,53],[64,140,151],[37,65,139],[140,88,135],[206,113,138]],
      weight:.78
    }
  };

  function styleColors(data,w,bounds,study,strength,finish) {
    if(!study||!strength)return data;
    const out=new Uint8ClampedArray(data);
    const angles=[0,32,58,120,176,224,274,325,360];
    const portraitTones=finish&&study===colorStudies.parrish;
    for(let y=bounds.y0;y<=bounds.y1;y++)for(let x=bounds.x0;x<=bounds.x1;x++){
      const p=(y*w+x)*4;
      if(!data[p+3])continue;
      const r=data[p],g=data[p+1],b=data[p+2], light=.2126*r+.7152*g+.0722*b;
      const max=Math.max(r,g,b), min=Math.min(r,g,b), chroma=max-min;
      let h=0;
      if(chroma){
        if(max===r)h=60*(g-b)/chroma;
        else if(max===g)h=120+60*(b-r)/chroma;
        else h=240+60*(r-g)/chroma;
        if(h<0)h+=360;
      }
      let index=0;
      while(index<7&&h>=angles[index+1])index++;
      const fraction=smooth((h-angles[index])/(angles[index+1]-angles[index]));
      const colored=smooth((chroma-8)/87);
      const tonal=light/255;
      const side=tonal<.5?0:1, t=smooth(tonal*2-side);
      const a=study.hues[index],z=study.hues[(index+1)%8];
      const hueLight=mix(.2126*a[0]+.7152*a[1]+.0722*a[2],.2126*z[0]+.7152*z[1]+.0722*z[2],fraction);
      const lift=(light-hueLight)*.79;
      const darkGain=.56+.44*smooth(tonal/.24);
      const goldLight=study===colorStudies.parrish?smooth((tonal-.53)/.36)*.38:0;
      const warmPassage=portraitTones?smooth((h+7)/20)*(1-smooth((h-33)/19))*smooth((chroma-12)/32):0;
      const gold=smooth((tonal-.61)/.24);
      const values=[r,g,b];
      for(let c=0;c<3;c++){
        const neutral=mix(study.tones[side][c],study.tones[side+1][c],t);
        const hue=mix(a[c],z[c],fraction)+lift;
        let tint=mix(neutral,hue,colored*darkGain*(1-goldLight));
        if(warmPassage){
          // Retain source hue variation and favor muted rose in the half-tones.
          const softColor=mix(values[c],light,.32)+(c===0?10:c===1?-5:10);
          const shadow=1-smooth((tonal-.35)/.29);
          const shift=c===0?-21:c===1?2:23;
          tint=mix(tint,softColor+shadow*shift,warmPassage*(1-gold)*.87);
        }
        out[p+c]=mix(values[c],tint,strength*study.weight);
      }
    }
    return out;
  }


  // Paint from a coarse ground, then add strokes only where the current
  // painting still differs from its source. Colors stay in image coordinates.
  const exampleStyles = {
    manet: {
      name:'Manet Vibe', settings:{paperStroke:72,paperGrain:67,paintTint:'manet',paintTip:'flat',paintGround:'linen'},
      variants:[
        ['Trocken verwischt',{paperGrain:92,paintOpen:24,paintDissolve:49,paintTip:'bristle',paintBloom:16}],
        ['Deckend und klar',{paperGrain:38,paintOpen:0,paintDissolve:0}]
      ]
    },
    gogh:{
      name:'Van Gogh Passion',settings:{paperStroke:48,paperGrain:78,paintTint:'gogh',paintGround:'jade',paintTip:'impasto'},
      variants:[
        ['Trockene Borste',{paperStroke:70,paintGround:'white',paintOpen:67,paintDissolve:24,paintTip:'bristle'}],
        ['Leuchtende Tupfer',{paperStroke:36,paintTip:'stipple',paintOpen:16,paintDissolve:61,paintBloom:29}],
        ['Kräftig und bewegt',{paintDissolve:34,paintBloom:12}],
        ['Deckende Farbakzente',{paperGrain:58,paintDissolve:5}]
      ]
    },
    afternoon:{
      name:'Cézanne Afternoon',settings:{paperStroke:68,paperGrain:69,paintTint:'afternoon',paintTip:'flat',paintGround:'linen'},
      variants:[
        ['Offene Farbfelder',{paintOpen:61,paintTip:'bristle',paintDissolve:29,paintBloom:24}],
        ['Körnig und weich',{paperStroke:38,paintTip:'stipple',paintDissolve:64,paintBloom:22}],
        ['Farbflächen und helle Lücken',{paintOpen:44,paintDissolve:9}],
        ['Breit und deckend',{paperGrain:34,paintDissolve:0}]
      ]
    },
    clean:{
      name:'Cleanly Cézanne',settings:{paperStroke:56,paperGrain:68,paintTint:'clean',paintTip:'flat',paintGround:'ivory'},
      variants:[
        ['Lange trockene Züge',{paperStroke:74,paintTip:'bristle',paintOpen:68,paintDissolve:30}],
        ['Fließende Farbflächen',{paintTip:'bristle',paintDissolve:73,paintBloom:34}],
        ['Konturen und Pigmentspuren',{paintDissolve:38,paintBloom:14}],
        ['Klare Farbflächen',{paperGrain:38,paintDissolve:3}]
      ]
    },
    kandinsky:{
      name:'Kandinsky Classic',settings:{paperStroke:72,paperGrain:82,paintTint:'kandinsky',paintGround:'linen',paintTip:'flat'},
      variants:[
        ['Farbwolken auf offenem Grund',{paintGround:'white',paintOpen:69,paintDissolve:29,paintBloom:78}],
        ['Fast aufgelöst',{paintTip:'stipple',paintDissolve:94,paintBloom:58}],
        ['Figur im Pigmentnebel',{paintDissolve:71,paintBloom:49}],
        ['Deckende Kontraste',{paperGrain:48,paintDissolve:4}]
      ]
    },
    parrish:{
      name:'Maxfield Parrish Glow',settings:{paperStroke:62,paperGrain:70,paintTint:'parrish',paintGround:'gold',paintTip:'flat'},
      variants:[
        ['Weiche Farbflecken',{paintGround:'white',paintOpen:51,paintDissolve:44,paintBloom:82}],
        ['Körniger Farbnebel',{paintGround:'linen',paintTip:'stipple',paintDissolve:89,paintBloom:61}],
        ['Goldocker und Pigment',{paintDissolve:63,paintBloom:37}],
        ['Goldener Schleier',{paintDissolve:56,paintBloom:42}],
        ['Goldgrund und klare Figur',{paintDissolve:20,paintBloom:12}],
        ['Ruhig und deckend',{paperGrain:32,paintDissolve:0}]
      ]
    },
    munch:{
      name:'Munch Rose',settings:{paperStroke:66,paperGrain:76,paintTint:'rose',paintGround:'rose',paintTip:'flat'},
      variants:[
        ['Offene Borstenzeichnung',{paintGround:'white',paintOpen:70,paintTip:'bristle',paintDissolve:24,paintBloom:25}],
        ['Warme Farbwolken',{paintGround:'linen',paintDissolve:66,paintBloom:69}],
        ['Ausstrahlende Pinselzüge',{paintTip:'fan',paintDissolve:57,paintBloom:28}],
        ['Deckend auf Altrosa',{paperGrain:47,paintDissolve:7}]
      ]
    }
  };

  function exampleSettings(id,index){
    const definition=exampleStyles[id];
    if(!definition)return null;
    return {paintPhase:3,...definition.settings,...(definition.variants[index]||definition.variants[0])[1]};
  }

  function layeredPaint(data,w,h,settings) {
    const strength=unit(settings.paperPaint/100);
    if(!strength)return data;
    const texture=unit(settings.paperGrain/100), seed=settings.paperSeed||1;
    const phases=Math.max(1,Math.min(3,Number(settings.paintPhase)||3));
    const scale=Math.max(.35,Math.min(w,h)/820);
    const brushScale=.64+unit(settings.paperStroke/100)*1.07;
    const bounds=paperBounds(data,w,h), {x0,x1,y0,y1}=bounds;
    const original=data;
    const finish=phases===3;
    data=styleColors(data,w,bounds,colorStudies[settings.paintTint],unit((settings.paintColorAmount??100)/100),finish);
    const shapePreservingFinish=finish&&settings.paintTint==='parrish';
    const outsidePaper=settings.paperBorder&&(x0>0||y0>0);
    const out=new Uint8ClampedArray(data);
    const ground=new Uint8ClampedArray(data.length);
    const warm=settings.paintMood==='warm'?1:settings.paintMood==='cool'?-1:0;
    const vivid=settings.paintMood==='vivid';
    const min=(x,a,b)=>Math.max(a,Math.min(b,x));
    const at=(x,y)=>(min(y,y0,y1)*w+min(x,x0,x1))*4;
    const L=i=>.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
    const openness=unit((settings.paintOpen||0)/100), dissolve=unit((settings.paintDissolve||0)/100);
    const tools=settings.paintTip||'brush';
    const bloom=unit((settings.paintBloom||0)/100);
    const dry=tools==='bristle'||tools==='fan';
    const paperColors={white:[251,249,244],ochre:[222,182,117],sage:[182,198,181],linen:[232,229,218],ivory:[243,235,210],jade:[136,169,149],gold:[229,189,111],rose:[179,137,133]};
    const paper=paperColors[settings.paintGround]||paperColors.white;
    const spread=outsidePaper?Math.max(3,Math.round((12+33*texture+160*dissolve)*scale)):0;

    function field(x,y,cell,key){
      const gx=x/cell,gy=y/cell,ix=Math.floor(gx),iy=Math.floor(gy);
      const u=gx-ix,v=gy-iy,fx=u*u*(3-2*u),fy=v*v*(3-2*v);
      return mix(mix(noise(ix,iy,key),noise(ix+1,iy,key),fx),
        mix(noise(ix,iy+1,key),noise(ix+1,iy+1,key),fx),fy);
    }
    function difference(i) {
      return (Math.abs(data[i]-ground[i])+Math.abs(data[i+1]-ground[i+1])+Math.abs(data[i+2]-ground[i+2]))/3;
    }
    function contour(x,y,r,previous) {
      const dx=L(at(x+r,y))-L(at(x-r,y)),dy=L(at(x,y+r))-L(at(x,y-r));
      if(Math.hypot(dx,dy)<13)return previous;
      const tangent=Math.atan2(dy,dx)+Math.PI/2;
      return tangent+Math.round((previous-tangent)/Math.PI)*Math.PI;
    }

    // A rough wash joins broad passages of color before any fine mark is laid.
    const spacing=Math.max(3,Math.round(30*scale*brushScale));
    const cols=Math.ceil((x1-x0+1)/spacing)+1,rows=Math.ceil((y1-y0+1)/spacing)+1;
    const swatches=new Float32Array(cols*rows*3);
    for(let gy=0;gy<rows;gy++)for(let gx=0;gx<cols;gx++){
      const n=(gy*cols+gx)*3, x=x0+gx*spacing,y=y0+gy*spacing;
      let count=0;
      for(let oy=-1;oy<=1;oy++)for(let ox=-1;ox<=1;ox++){
        const p=at(x+Math.round(ox*spacing*.38),y+Math.round(oy*spacing*.38));
        const alpha=data[p+3]/255;
        for(let c=0;c<3;c++)swatches[n+c]+=data[p+c]*alpha;
        count+=alpha;
      }
      for(let c=0;c<3;c++)swatches[n+c]/=Math.max(1,count);
    }
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const p=(y*w+x)*4;
      if(!data[p+3])continue;
      const edge=Math.max(x0-x,x-x1,y0-y,y-y1,0);
      if(edge){
        if(!outsidePaper)continue;
        const deckle=Math.min(x,y,w-1-x,h-1-y)<(2+5*noise(x>>2,y>>2,seed))*scale;
        const fiber=(noise(x,y,seed+21)-.5)*12*texture-(deckle?25:0);
        for(let c=0;c<3;c++)out[p+c]=mix(original[p+c],paper[c]+fiber,strength);
        ground.set(out.subarray(p,p+3),p);
        continue;
      }
      const gx=(x-x0)/spacing,gy=(y-y0)/spacing,ix=Math.floor(gx),iy=Math.floor(gy);
      const n=(iy*cols+ix)*3;
      for(let c=0;c<3;c++){
        const a=mix(swatches[n+c],swatches[n+3+c],gx-ix);
        const b=mix(swatches[n+cols*3+c],swatches[n+cols*3+3+c],gx-ix);
        ground[p+c]=mix(a,b,gy-iy)+(1-c)*warm*5;
      }
    }

    function dab(x,y,angle,radius,aspect,color,coverage,key) {
      const short=Math.max(.66,radius*aspect),cos=Math.cos(angle),sin=Math.sin(angle);
      const extent=Math.ceil(radius+short);
      const bristlePitch=Math.max(.65,scale*.79);
      for(let yy=Math.max(0,Math.floor(y)-extent);yy<=Math.min(h-1,Math.ceil(y)+extent);yy++){
        for(let xx=Math.max(0,Math.floor(x)-extent);xx<=Math.min(w-1,Math.ceil(x)+extent);xx++){
          const dx=xx-x,dy=yy-y;
          const along=(cos*dx+sin*dy)/radius,across=(-sin*dx+cos*dy)/short;
          const distance=tools==='knife'||tools==='flat'
            ? Math.max(Math.abs(along),Math.abs(across+.18*along))**2
            : along*along+across*across;
          if(distance>1.3)continue;
          const p=(yy*w+xx)*4;
          if(!data[p+3])continue;
          const outside=Math.max(x0-xx,xx-x1,y0-yy,yy-y1,0);
          if(outside&&(spread===0||outside>=spread))continue;
          const tooth=noise(Math.floor(xx/Math.max(1,scale)),Math.floor(yy/Math.max(1,scale)),key);
          const edge=unit((1.12-distance+(tooth-.5)*.51*texture)*3);
          let bristle=mix(1,tooth<.22?.28:.65+tooth*.35,texture);
          if(dry){
            const ridge=noise(Math.floor(across*short/bristlePitch),key,seed+313);
            const taper=unit(1.08-along*.42);
            bristle*=mix(1,ridge>.30?taper*(.52+.48*ridge):.08,texture);
          }
          const fade=outside?Math.pow(1-outside/spread,1.4)*.68:1;
          const alpha=edge*coverage*bristle*fade;
          for(let c=0;c<3;c++)ground[p+c]=mix(ground[p+c],color[c],alpha);
        }
      }
    }

    const passes=[[18,1,0],[9,.60,13],[4,.56,18]];
    for(let pass=0;pass<phases;pass++){
      const [radius,density,threshold]=passes[pass];
      const size=Math.max(1.05,radius*scale*brushScale);
      const step=Math.max(2,Math.round(size*density));
      for(let gy=y0;gy<=y1+step;gy+=step)for(let gx=x0;gx<=x1+step;gx+=step){
        const id=seed+129*pass;
        const rnd=k=>noise(gx,gy,id+k);
        const x=min(Math.round(gx+(rnd(1)-.5)*step*1.6),x0,x1);
        const y=min(Math.round(gy+(rnd(2)-.5)*step*1.6),y0,y1);
        const p=at(x,y);
        if(data[p+3]<16)continue;
        const error=difference(p);
        if(pass&&error<threshold*(.7+rnd(3)*.65))continue;
        const j=Math.max(1,Math.round(size*.61));
        const hue=L(p);
        const relief=(rnd(5)-.45)*(pass===0?78:45)*texture*(tools==='flat'?.73:1);
        const color=[0,1,2].map(c=>
          hue+(data[p+c]-hue)*(vivid?1.34:1.04+texture*.14)+relief+(1-c)*warm*14);
        const tangent=contour(x,y,j,-1+rnd(6)*2)+(rnd(7)-.5)*.83;
        const initial=tools==='fan'?Math.atan2(y-(y0+y1)*.52,x-(x0+x1)*.5)+(rnd(7)-.5)*.64:tangent;
        const length=tools==='stipple'?1:(dry?6:3)+Math.floor(rnd(8)*3);
        const brush=size*(.72+rnd(9)*.54)*(tools==='stipple'?.87:1);
        const coverage=.43+rnd(10)*.29;
        let px=x,py=y,angle=initial;
        for(let k=0;k<length;k++){
          dab(px,py,angle,brush*(1-k/(length*2)),(tools==='stipple'?.76:tools==='flat'?.52:dry?.19:.32)+rnd(11)*.19,color,coverage,id+k);
          const turn=contour(Math.round(px),Math.round(py),j,angle);
          angle=mix(angle,turn,dry?.18:.44)+(rnd(12)-.5)*.13;
          px+=Math.cos(angle)*brush*.69;
          py+=Math.sin(angle)*brush*.69;
          if(px<x0-spread||px>x1+spread||py<y0-spread||py>y1+spread)break;
          if(k>0&&Math.abs(L(at(Math.round(px),Math.round(py)))-hue)>(dry?101:58))break;
        }
        // Paint released by a dry brush remains close to its path.
        if(texture>.25&&rnd(13)>.77){
          for(let k=0;k<4;k++){
            const cx=px+(rnd(26+k)-.5)*brush*4.4,cy=py+(rnd(30+k)-.5)*brush*3.1;
            dab(cx,cy,angle,Math.max(.7,brush*(.08+rnd(36+k)*.15)),.74,color,.62*texture,id+50+k);
          }
        }
      }
    }
    const detailRadius=Math.max(1,Math.round(2.4*scale));
    const formRadius=Math.max(3,Math.round(10*scale));
    for(let y=Math.max(0,y0-spread);y<=Math.min(h-1,y1+spread);y++)for(let x=Math.max(0,x0-spread);x<=Math.min(w-1,x1+spread);x++){
      const p=(y*w+x)*4;
      if(!data[p+3])continue;
      const tooth=(noise(x,y,seed+91)-.5)*8*texture;
      let accent=0, focus=0, form=0;
      if(finish&&x>=x0&&x<=x1&&y>=y0&&y<=y1){
        const left=at(x-detailRadius,y),right=at(x+detailRadius,y);
        const up=at(x,y-detailRadius),down=at(x,y+detailRadius);
        if(Math.min(original[left+3],original[right+3],original[up+3],original[down+3],original[p+3])>=224){
          const local=(luminance(original,left)+luminance(original,right)+luminance(original,up)+luminance(original,down))*.25;
          const detail=luminance(original,p)-local;
          focus=smooth((Math.abs(detail)-4)/23);
          accent=Math.max(-17,Math.min(23,detail*.62))*focus;
        }
        if(shapePreservingFinish){
          const left=at(x-formRadius,y),right=at(x+formRadius,y);
          const up=at(x,y-formRadius),down=at(x,y+formRadius);
          if(Math.min(original[left+3],original[right+3],original[up+3],original[down+3],original[p+3])>=224){
            const light=luminance(original,p);
            const surroundings=(luminance(original,left)+luminance(original,right)+luminance(original,up)+luminance(original,down))*.25;
            form=Math.max(focus,smooth((Math.abs(light-surroundings)-3)/23));
            accent*=1-form*.75;
          }
        }
      }
      if(!openness&&!dissolve&&!bloom){
        for(let c=0;c<3;c++)out[p+c]=mix(original[p+c],mix(ground[p+c],data[p+c],form*.84)+tooth+accent,strength);
        continue;
      }
      const border=Math.min(x-x0,x1-x,y-y0,y1-y);
      const cloth=field(x,y,29*scale,seed+297);
      const grain=field(x,y,7*scale,seed+936);
      const fine=noise(x,y,seed+127);
      const dx=L(at(x+3,y))-L(at(x-3,y));
      const dy=L(at(x,y+3))-L(at(x,y-3));
      const structure=unit(Math.hypot(dx,dy)/70);
      const direction=field(x,y,91*scale,seed+221)*Math.PI*2;
      const travel=dissolve*dissolve*scale*(2+94*cloth)*(0.47+.53*grain);
      const xx=Math.round(x+Math.cos(direction)*travel);
      const yy=Math.round(y+Math.sin(direction)*travel);
      const interior=border>=0;
      const q=interior?at(xx,yy):p;
      const cloud=bloom?field(x,y,112*scale,seed+73):0;
      const cloudAlpha=bloom*unit((cloud-.27)*1.5)*(.61+grain*.39);
      const cloudRadius=Math.round((19+cloud*48)*scale);
      const cloudSample=bloom?[
        at(x-cloudRadius,y),at(x+cloudRadius,y),at(x,y-cloudRadius),at(x,y+cloudRadius)
      ]:null;
      const edgeReach=dissolve*scale*(12+132*cloth);
      const feather=interior&&edgeReach?unit(1-border/edgeReach)*unit((.77-grain)*1.6)*dissolve:0;
      const gaps=interior?unit((openness*1.17-(.52*cloth+.27*grain+.21*fine)-structure*.21)*5.7):0;
      const scatter=interior?dissolve*unit((grain-.43)*2.1)*(.18+.82*structure):0;
      const showGround=(1-(1-gaps)*(1-feather)*(1-scatter*.43))*(1-Math.max(focus*.28,form*.82));
      for(let c=0;c<3;c++){
        let pigment=mix(ground[p+c],ground[q+c],dissolve*(.31+.62*grain)*(1-focus*.56));
        if(cloudSample){
          const wash=(ground[cloudSample[0]+c]+ground[cloudSample[1]+c]+ground[cloudSample[2]+c]+ground[cloudSample[3]+c])*.25;
          const fade=interior?1:unit(1+border/Math.max(1,spread));
          pigment=mix(pigment,wash,cloudAlpha*fade*(1-Math.max(focus*.55,form*.94)));
        }
        pigment=mix(pigment,data[p+c],form*.84);
        const bare=paper[c]+(fine-.5)*8*texture;
        out[p+c]=mix(original[p+c],mix(pigment+tooth,bare,showGround)+accent,strength);
      }
    }
    return out;
  }

  globalThis.AtelierPaperPaint={paint,paperBounds,layeredPaint,exampleStyles,exampleSettings};
})();
