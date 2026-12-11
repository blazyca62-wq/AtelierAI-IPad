'use strict';

window.AtelierProjection = (() => {
  const TAU = 2 * Math.PI;
  const clamp = (value,min=0,max=1) => Math.max(min,Math.min(max,value));
  const rect = [0,0,1,1];
  // Faces share vertex indices. The atlas rectangles meet along the same edges.
  const layouts = {
    plane:{
      points:[[.17,.23],[.84,.18],[.89,.78],[.12,.82]],
      faces:[[[0,1,2,3],rect]]
    },
    box:{
      points:[[.13,.34],[.61,.39],[.61,.86],[.13,.73],[.87,.22],[.87,.69],[.37,.13]],
      faces:[
        [[6,4,1,0],[0,0,.62,.34],.98],
        [[0,1,2,3],[0,.34,.62,1],.9],
        [[1,4,5,2],[.62,.34,1,1],.72]
      ]
    },
    room:{
      points:[[.04,.05],[.96,.05],[.96,.95],[.04,.95],[.27,.25],[.73,.25],[.73,.74],[.27,.74]],
      faces:[
        [[4,5,6,7],[.25,.25,.75,.75],1],
        [[0,4,7,3],[0,.25,.25,.75],.84],
        [[5,1,2,6],[.75,.25,1,.75],.91],
        [[0,1,5,4],[.25,0,.75,.25],.82],
        [[7,6,2,3],[.25,.75,.75,1],.73]
      ]
    }
  };

  function surfaceEdges(faces) {
    const edges=new Map();
    for (const [indices] of faces) {
      indices.forEach((start,i)=>{
        const end=indices[(i+1)%indices.length];
        const key=Math.min(start,end)+':'+Math.max(start,end);
        if (!edges.has(key)) edges.set(key,[start,end]);
      });
    }
    return [...edges.values()];
  }

  function alignSurfaceEdge(points,edges,line,aspect,selectedEdge) {
    if (!edges.length) return null;
    const distance=(a,b)=>Math.hypot((a[0]-b[0])*aspect,a[1]-b[1]);
    let best=null, bestCost=Infinity;
    for (const [start,end] of selectedEdge?[selectedEdge]:edges) {
      const forward=distance(line[0],points[start])+distance(line[1],points[end]);
      const backward=distance(line[1],points[start])+distance(line[0],points[end]);
      const cost=Math.min(forward,backward);
      if (cost>=bestCost) continue;
      bestCost=cost;
      const [a,b]=forward<=backward?line:[line[1],line[0]];
      best=points.map((point,i)=>i===start?a:i===end?b:point);
    }
    return best;
  }

  function canvas(width,height) {
    const result = document.createElement('canvas');
    result.width = width;
    result.height = height;
    return result;
  }

  function pixels(source,width,height) {
    const ctx = canvas(width,height).getContext('2d',{willReadFrequently:true});
    ctx.drawImage(source,0,0,width,height);
    return ctx.getImageData(0,0,width,height);
  }

  function sample(input,output,i,u,v,light=1,wrap=false) {
    const {width,height,data} = input;
    const px = u*width-.5, py = clamp(v*height-.5,0,height-1);
    const x = Math.floor(px), y = Math.floor(py);
    const fx = px-x, fy = py-y;
    let r=0,g=0,b=0,a=0;
    for (let dy=0;dy<2;dy++) {
      const row = Math.min(height-1,y+dy);
      for (let dx=0;dx<2;dx++) {
        const col = wrap ? (x+dx+width)%width : clamp(x+dx,0,width-1);
        const j = (row*width+col)*4;
        const w = (dx?fx:1-fx)*(dy?fy:1-fy)*data[j+3];
        r+=w*data[j];g+=w*data[j+1];b+=w*data[j+2];a+=w;
      }
    }
    if (!a) return;
    output[i]=r/a*light;
    output[i+1]=g/a*light;
    output[i+2]=b/a*light;
    output[i+3]=a;
  }

  function renderSurfaces(input,output,settings) {
    const {width,height,data} = output;
    const inverse = window.AtelierGeometry.frameInverse;
    for (const [indices,atlas,shade=1] of layouts[settings.mode].faces) {
      const quad = indices.map(index=>settings.points[index]);
      const m = inverse(quad);
      const [u0,v0,u1,v1] = settings.repeat ? rect : atlas;
      const xs = quad.map(([x])=>x), ys = quad.map(([,y])=>y);
      const left = Math.max(0,Math.floor(Math.min(...xs)*width));
      const right = Math.min(width,Math.ceil(Math.max(...xs)*width));
      const top = Math.max(0,Math.floor(Math.min(...ys)*height));
      const bottom = Math.min(height,Math.ceil(Math.max(...ys)*height));
      for (let y=top;y<bottom;y++) {
        const py = (y+.5)/height;
        for (let x=left;x<right;x++) {
          const px = (x+.5)/width;
          const d = m[6]*px+m[7]*py+m[8];
          if (d<=0) continue;
          const u = (m[0]*px+m[1]*py+m[2])/d;
          const v = (m[3]*px+m[4]*py+m[5])/d;
          if (u< -1e-8||u>1+1e-8||v< -1e-8||v>1+1e-8) continue;
          sample(input,data,(y*width+x)*4,u0+clamp(u)*(u1-u0),v0+clamp(v)*(v1-v0),settings.shade?shade:1);
        }
      }
    }
  }

  function curvedSampler(input,data,{yaw,pitch,shade,curvature=1}) {
    const rotation=yaw/360, tilt=pitch*Math.PI/180;
    const cos=Math.cos(tilt), sin=Math.sin(tilt);
    return (index,nx,ny,nz,flatU,flatV)=>{
      const latitude=Math.asin(clamp(ny*cos+nz*sin,-1,1));
      const longitude=Math.atan2(nx,nz*cos-ny*sin);
      const sphereU=.5+longitude/TAU, sphereV=.5+latitude/Math.PI;
      const u=flatU+(sphereU-flatU)*curvature+rotation;
      const v=flatV+(sphereV-flatV)*curvature;
      const shadow=shade ? .54*(1-clamp(-.38*nx-.43*ny+.81*nz))*curvature : 0;
      sample(input,data,index,((u%1)+1)%1,v,1-shadow,true);
    };
  }

  function renderSphere(input,output,settings) {
    const {width,height,data} = output;
    const [cx,cy] = settings.center;
    const radius = settings.radius*Math.min(width,height);
    const project=curvedSampler(input,data,settings);
    for (let y=Math.max(0,Math.floor(cy*height-radius));y<Math.min(height,Math.ceil(cy*height+radius));y++) {
      const ny = (y+.5-cy*height)/radius;
      for (let x=Math.max(0,Math.floor(cx*width-radius));x<Math.min(width,Math.ceil(cx*width+radius));x++) {
        const nx = (x+.5-cx*width)/radius;
        const z2 = 1-nx*nx-ny*ny;
        if (z2<0) continue;
        const nz = Math.sqrt(z2);
        project((y*width+x)*4,nx,ny,nz,(nx+1)/2,(ny+1)/2);
      }
    }
  }

  const verticalSide=side=>side==='left'||side==='right';

  function motifBounds(image) {
    const {width,height,data}=image;
    let left=width, right=0, top=height, bottom=0;
    for (let y=0;y<height;y++) {
      for (let x=0;x<width;x++) {
        if (!data[(y*width+x)*4+3]) continue;
        left=Math.min(left,x);
        right=Math.max(right,x+1);
        top=Math.min(top,y);
        bottom=Math.max(bottom,y+1);
      }
    }
    return right>left ? {left:left/width,right:right/width,top:top/height,bottom:bottom/height} : null;
  }

  function lineBounds(path) {
    const bounds={left:1,right:0,top:1,bottom:0};
    for (const [x,y] of path) {
      bounds.left=Math.min(bounds.left,x);
      bounds.right=Math.max(bounds.right,x);
      bounds.top=Math.min(bounds.top,y);
      bounds.bottom=Math.max(bounds.bottom,y);
    }
    return bounds;
  }

  function edgeSide(path,requested,bounds,width,height) {
    if (path.length<2||!bounds) return null;
    const line=lineBounds(path);
    const horizontalSpan=(line.right-line.left)*width;
    const verticalSpan=(line.bottom-line.top)*height;
    if (requested!=='auto') {
      return (verticalSide(requested)?verticalSpan:horizontalSpan)>=2 ? requested : null;
    }
    if (Math.max(horizontalSpan,verticalSpan)<2) return null;
    if (verticalSpan>horizontalSpan) {
      const x=(line.left+line.right)/2;
      return Math.abs(x-bounds.left)<=Math.abs(x-bounds.right)?'left':'right';
    }
    const y=(line.top+line.bottom)/2;
    return Math.abs(y-bounds.top)<=Math.abs(y-bounds.bottom)?'top':'bottom';
  }

  function edgeProfile(path,length,vertical) {
    const axis = vertical?1:0;
    const profile = new Float32Array(length).fill(NaN);
    for (let p=1;p<path.length;p++) {
      const a=path[p-1],b=path[p], delta=b[axis]-a[axis];
      if (!delta) continue;
      const first=clamp(Math.round(Math.min(a[axis],b[axis])*length-.5),0,length-1);
      const last=clamp(Math.round(Math.max(a[axis],b[axis])*length-.5),0,length-1);
      for (let i=first;i<=last;i++) {
        const t=clamp(((i+.5)/length-a[axis])/delta);
        profile[i]=a[1-axis]+t*(b[1-axis]-a[1-axis]);
      }
    }
    return profile;
  }

  function renderEdge(input,output,{path,side,bend,reach}) {
    const {width,height,data} = output;
    const vertical=verticalSide(side);
    const reverse = side==='bottom'||side==='right';
    const length=vertical?height:width, depth=vertical?width:height;
    data.set(input.data);
    if (!side) return;
    const profile=edgeProfile(path,length,vertical);
    let start=0, end=length-1;
    while (start<length&&!Number.isFinite(profile[start])) start++;
    if (start===length) return;
    while (!Number.isFinite(profile[end])) end--;
    const taper=Math.max(2,Math.round(reach*depth));
    for (let along=0;along<length;along++) {
      const nearest=clamp(along,start,end);
      const distance=Math.abs(along-nearest);
      if (distance&&(!bend||distance>=taper)) continue;
      const target=reverse?1-profile[nearest]:profile[nearest];
      const indexAt=across=>{
        const pixel=reverse?depth-1-across:across;
        return (vertical?along*width+pixel:pixel*width+along)*4;
      };
      let first=0, last=depth-1;
      if (bend) {
        while (first<depth&&!input.data[indexAt(first)+3]) first++;
        if (first===depth) continue;
        while (last>first&&!input.data[indexAt(last)+3]) last--;
      }
      const baseline=first/depth;
      const weight=1-distance/taper;
      const edge=baseline+(target-baseline)*weight*weight*(3-2*weight);
      const far=(last+1)/depth;
      const transition=Math.min(reach,far-baseline);
      const anchor=Math.min(1,Math.max(Math.min(far,baseline+reach),edge+transition));
      const sourceAnchor=Math.min(anchor,far);
      for (let across=0;across<depth;across++) {
        const cross=(across+.5)/depth, index=indexAt(across);
        if (cross<edge) {
          data[index+3]=0;
          continue;
        }
        if (!bend||cross>=anchor) continue;
        const mapped=baseline+(cross-edge)/(anchor-edge)*(sourceAnchor-baseline);
        const inward=clamp(mapped,(first+.5)/depth,(last+.5)/depth);
        const coordinate=reverse?1-inward:inward;
        sample(input,data,index,vertical?coordinate:(along+.5)/width,
          vertical?(along+.5)/height:coordinate);
      }
    }
  }

  function contourRows(path,width,height) {
    const rows=Array.from({length:height},()=>[]);
    for (let i=0;i<path.length;i++) {
      const [x0,y0]=path[i], [x1,y1]=path[(i+1)%path.length];
      const first=Math.max(0,Math.ceil(Math.min(y0,y1)*height-.5));
      const end=Math.min(height,Math.ceil(Math.max(y0,y1)*height-.5));
      for (let y=first;y<end;y++) {
        const t=((y+.5)/height-y0)/(y1-y0);
        rows[y].push((x0+(x1-x0)*t)*width);
      }
    }
    for (const row of rows) row.sort((a,b)=>a-b);
    return rows;
  }

  function renderContour(input,output,path,bounds) {
    if (!bounds||path.length<3) return;
    const {width,height,data}=output;
    const {top,bottom}=lineBounds(path);
    if (bottom<=top) return;
    const rows=contourRows(path,width,height);
    for (let y=0;y<height;y++) {
      const row=rows[y];
      if (row.length<2) continue;
      const left=row[0], right=row[row.length-1];
      if (right<=left) continue;
      const v=bounds.top+clamp(((y+.5)/height-top)/(bottom-top))*(bounds.bottom-bounds.top);
      for (let i=0;i+1<row.length;i+=2) {
        const start=Math.max(0,Math.ceil(row[i]-.5));
        const end=Math.min(width,Math.ceil(row[i+1]-.5));
        for (let x=start;x<end;x++) {
          const u=bounds.left+clamp((x+.5-left)/(right-left))*(bounds.right-bounds.left);
          sample(input,data,(y*width+x)*4,u,v);
        }
      }
    }
  }


  function renderWrapped(input,output,settings) {
    const {path}=settings;
    if (path.length<3) return;
    const {width,height,data}=output;
    const bounds=lineBounds(path);
    const shapeWidth=bounds.right-bounds.left, shapeHeight=bounds.bottom-bounds.top;
    if (shapeWidth<=0||shapeHeight<=0) return;
    const project=curvedSampler(input,data,settings);
    const rows=contourRows(path,width,height);
    for (let y=0;y<height;y++) {
      const row=rows[y];
      const left=row[0], span=row[row.length-1]-left;
      if (!(span>0)) continue;
      const v=clamp(((y+.5)/height-bounds.top)/shapeHeight);
      const ny=2*v-1;
      const radius=Math.sqrt(1-ny*ny);
      for (let i=0;i+1<row.length;i+=2) {
        const start=Math.max(0,Math.ceil(row[i]-.5));
        const end=Math.min(width,Math.ceil(row[i+1]-.5));
        for (let x=start;x<end;x++) {
          const across=clamp(2*(x+.5-left)/span-1,-1,1);
          const nx=across*radius, nz=radius*Math.sqrt(1-across*across);
          const u=clamp(((x+.5)/width-bounds.left)/shapeWidth);
          project((y*width+x)*4,nx,ny,nz,u,v);
        }
      }
    }
  }

  function extendPath(path,point,straightStart) {
    const base=straightStart===null?path:path.slice(0,straightStart);
    const last=base[base.length-1];
    if (last&&Math.hypot(last[0]-point[0],last[1]-point[1])<.001) {
      return base.length===path.length?path:base;
    }
    return [...base,point];
  }

  function open(source,{width=source.width,height=source.height,placed=source,behind=null,ahead=null,references=[],referenceChoice='scene',onReferenceChange}={},apply) {
    const ratio = Math.min(1,1200/Math.max(width,height));
    const w=Math.max(1,Math.round(width*ratio)), h=Math.max(1,Math.round(height*ratio));
    const textureRatio=Math.min(1,900/Math.max(source.width,source.height));
    const texture=pixels(source,Math.max(1,Math.round(source.width*textureRatio)),Math.max(1,Math.round(source.height*textureRatio)));
    const flat=pixels(placed,w,h), bounds=motifBounds(flat), textureBounds=motifBounds(texture);
    const dialog=document.createElement('dialog');
    dialog.className='atelier-geometry atelier-projection';
    dialog.setAttribute('aria-label','Projektion und Kante');
    dialog.innerHTML=`
      <header><strong>Projektion &amp; Kante</strong>
        <button type="button" class="secondary" data-close>Schließen</button>
        <button type="button" data-apply>Übernehmen</button></header>
      <div class="geometry-options">
        <label>Werkzeug <select data-mode>
          <option value="plane">Fläche</option><option value="sphere">Kugel</option>
          <option value="box">Kasten</option><option value="room">Zimmer</option>
          <option value="edge">Gezeichnete Kante</option></select></label>
        <label data-repeat-option>Muster <select data-pattern><option value="atlas">Über Kanten fortsetzen</option><option value="repeat">Je Fläche wiederholen</option></select></label>
        <label data-shade-option><input type="checkbox" data-shade checked> Räumliches Licht</label>
        <button type="button" class="secondary" data-reset>Zurücksetzen</button>
        <div class="projection-zoom" role="group" aria-label="Vorschau vergrößern">
          <button type="button" class="secondary" data-zoom-out aria-label="Verkleinern">−</button>
          <button type="button" class="secondary" data-zoom-reset aria-label="Ansicht einpassen">100 %</button>
          <button type="button" class="secondary" data-zoom-in aria-label="Vergrößern">+</button>
        </div>
      </div>
      <div class="geometry-options" data-reference-options hidden>
        <label>Zielebene als Vorlage <select data-reference>
          <option value="scene">Alle sichtbaren Ebenen</option>
          <option value="none">Keine</option>
        </select></label>
        <label>Motiv in Vorschau <input data-preview-opacity type="range" min="0" max="100" value="50">
          <output data-opacity-value>50 %</output></label>
      </div>
      <div class="projection-extra" data-sphere hidden>
        <label>Form <select data-sphere-shape><option value="round">Rund</option><option value="outline">Gezeichnete Silhouette</option></select></label>
        <label data-size-option>Durchmesser <input data-size type="range" min="10" max="95" value="70"></label>
        <label>Drehung <input data-yaw type="range" min="-180" max="180" value="0"></label>
        <label>Neigung <input data-pitch type="range" min="-90" max="90" value="0"></label>
        <label>Wölbung <input data-curvature type="range" min="0" max="100" value="100">
          <output data-curvature-value>100 %</output></label>
      </div>
      <div class="geometry-options" data-alignment>
        <label><input type="checkbox" data-align> Gerade Kante zeichnen</label>
        <label data-axis-option hidden>Bildkante <select data-axis><option value="auto">Automatisch</option><option value="0">Oben</option><option value="1">Rechts</option><option value="2">Unten</option><option value="3">Links</option></select></label>
      </div>
      <div class="geometry-options" data-edge hidden>
        <label data-side-option>Motivseite <select data-side><option value="auto">Automatisch</option><option value="bottom">Unten</option><option value="top">Oben</option><option value="left">Links</option><option value="right">Rechts</option></select></label>
        <label>Wirkung <select data-bend><option value="inside">Innen anformen</option><option value="bend">Einzelne Kante anformen</option><option value="cut">Abschneiden</option></select></label>
        <label>Abschnitt <select data-line-style><option value="free">Freihand</option><option value="straight">Gerade Linie</option></select></label>
        <button type="button" class="secondary" data-undo-section>Letzten Abschnitt zurück</button>
        <label data-reach-option hidden>Übergang <input data-reach type="range" min="5" max="50" value="18"></label>
      </div>
      <div class="geometry-viewport"><div class="geometry-image">
        <svg data-lines viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"></svg>
      </div></div>
      <p data-hint role="status"></p>`;
    const get=name=>dialog.querySelector('[data-'+name+']');
    const stage=dialog.querySelector('.geometry-image');
    const viewport=stage.parentElement;
    const display=canvas(w,h), overlay=canvas(w,h);
    let zoom=1, panX=0, panY=0, fitWidth=1, fitHeight=1;
    const touches=new Map();
    let pinch=null;
    function setView(scale,x=panX,y=panY) {
      zoom=clamp(scale,1,6);
      const limitX=Math.max(0,(fitWidth*zoom-viewport.clientWidth)/2);
      const limitY=Math.max(0,(fitHeight*zoom-viewport.clientHeight)/2);
      panX=clamp(x,-limitX,limitX);
      panY=clamp(y,-limitY,limitY);
      stage.style.transform='translate('+panX+'px,'+panY+'px) scale('+zoom+')';
      stage.style.setProperty('--geometry-handle-scale',String(1/zoom));
      get('zoom-reset').textContent=Math.round(zoom*100)+' %';
    }
    function zoomBy(factor) {
      const next=clamp(zoom*factor,1,6);
      setView(next,panX*next/zoom,panY*next/zoom);
    }
    get('zoom-out').onclick=()=>zoomBy(1/1.5);
    get('zoom-in').onclick=()=>zoomBy(1.5);
    get('zoom-reset').onclick=()=>setView(1,0,0);
    function touchPair() {
      const [[x1,y1],[x2,y2]]=touches.values();
      const bounds=viewport.getBoundingClientRect();
      return {x:(x1+x2)/2-bounds.left-bounds.width/2,
        y:(y1+y2)/2-bounds.top-bounds.height/2,distance:Math.hypot(x1-x2,y1-y2)};
    }
    const displayContext=display.getContext('2d'), ctx=overlay.getContext('2d');
    stage.prepend(display);
    const handles=[];
    for (let i=0;i<8;i++) {
      const button=document.createElement('button');
      button.type='button';
      button.className='geometry-handle projection-handle';
      button.setAttribute('aria-label','Ecke '+(i+1)+' verschieben');
      stage.append(button);
      handles.push(button);
    }
    const mode=get('mode'), applyButton=get('apply');
    const referenceSelect=get('reference'), opacity=get('preview-opacity');
    references.forEach((reference,index)=>{
      referenceSelect.add(new Option(reference.name,String(index)),referenceSelect.options.length-1);
    });
    referenceSelect.value=String(referenceChoice);
    referenceSelect.addEventListener('change',()=>onReferenceChange?.(referenceSelect.value));
    get('reference-options').hidden=!references.length;
    let lastReference=null, referenceImage=null;
    let points=layouts.plane.points, center=[.5,.5], path=[], alignmentLine=[], activePointer=null, frame=0, busy=false;
    const inside=()=>mode.value==='edge'&&get('bend').value==='inside';
    const wrapped=()=>mode.value==='sphere'&&get('sphere-shape').value==='outline';
    const sectionHistory=[];
    get('undo-section').onclick=()=>{
      if (busy||activePointer||!sectionHistory.length) return;
      path=sectionHistory.pop();
      update();
    };
    const settings=()=>({
      mode:mode.value, points, center,
      radius:+get('size').value/200,yaw:+get('yaw').value,pitch:+get('pitch').value,
      curvature:+get('curvature').value/100,
      repeat:get('pattern').value==='repeat',shade:get('shade').checked,
      path, inside:inside(), wrapped:wrapped(),
      side:mode.value==='edge'&&!inside()?edgeSide(path,get('side').value,bounds,w,h):null,bend:get('bend').value==='bend',reach:+get('reach').value/100
    });

    function paint(target,chosen,input,placedPixels,inputBounds=textureBounds) {
      const result=target.createImageData(target.canvas.width,target.canvas.height);
      if (chosen.wrapped) renderWrapped(input,result,chosen);
      else if (chosen.mode==='sphere') renderSphere(input,result,chosen);
      else if (chosen.inside) renderContour(input,result,chosen.path,inputBounds);
      else if (chosen.mode==='edge') renderEdge(placedPixels,result,chosen);
      else renderSurfaces(input,result,chosen);
      target.putImageData(result,0,0);
    }

    function update() {
      const chosen=settings(), isEdge=chosen.mode==='edge', sphere=chosen.mode==='sphere';
      const faces=layouts[chosen.mode]?.faces || [];
      const align=faces.length>0&&get('align').checked;
      get('alignment').hidden=!faces.length;
      get('axis-option').hidden=!align||chosen.mode!=='plane';
      get('sphere').hidden=!sphere;
      get('size-option').hidden=chosen.wrapped;
      get('curvature-value').value=get('curvature').value+' %';
      get('edge').hidden=!isEdge;
      get('repeat-option').hidden=faces.length<2;
      get('shade-option').hidden=isEdge||chosen.mode==='plane';
      opacity.disabled=busy||referenceSelect.value==='none';
      get('opacity-value').value=(referenceSelect.value==='none' ? '100' : opacity.value)+' %';
      get('reach-option').hidden=!chosen.bend;
      get('side-option').hidden=chosen.inside;
      get('undo-section').disabled=busy||Boolean(activePointer)||!sectionHistory.length;
      get('line-style').disabled=busy||Boolean(activePointer?.draw);
      const validContour=(chosen.inside||chosen.wrapped)&&textureBounds&&path.length>=3&&contourRows(path,w,h)
        .some(row=>row.some((x,i)=>i%2===0&&row[i+1]-x>=2));
      applyButton.disabled=busy||Boolean(activePointer?.draw||activePointer?.align)||(chosen.wrapped&&!validContour)||(isEdge&&(chosen.inside?!validContour:!chosen.side));
      stage.classList.toggle('projection-drawing',isEdge||align||chosen.wrapped);
      const lines=get('lines');
      lines.replaceChildren();
      function line(tag,coordinates) {
        const element=document.createElementNS('http://www.w3.org/2000/svg',tag);
        element.setAttribute('points',coordinates.map(point=>point.join(',')).join(' '));
        lines.append(element);
      }
      if ((isEdge||chosen.wrapped)&&path.length) {
        const drawing=Boolean(activePointer?.draw);
        const closed=!drawing&&(chosen.inside||chosen.wrapped)&&path.length>=3;
        line(closed?'polygon':'polyline',drawing?path:chosen.path);
      }
      if (align&&alignmentLine.length) line('polyline',alignmentLine);
      for (const edge of surfaceEdges(faces)) line('polyline',edge.map(i=>points[i]));
      handles.forEach((handle,i)=>{
        const point=sphere?(i===0&&!chosen.wrapped?center:null):faces.length&&!align?points[i]:null;
        handle.hidden=!point;
        if (!point) return;
        handle.setAttribute('aria-label',sphere?'Kugelmittelpunkt verschieben':'Ecke '+(i+1)+' verschieben');
        handle.style.left=point[0]*100+'%';
        handle.style.top=point[1]*100+'%';
      });
      if (!busy) get('hint').textContent=isEdge
        ? chosen.inside
          ? 'Umrunde die Fläche. Nach dem Absetzen kannst du freihändig oder mit einer geraden Linie weiterzeichnen.'
          : chosen.side
          ? 'Motivseite: '+({left:'links',right:'rechts',top:'oben',bottom:'unten'}[chosen.side])+'. Setze zum Weiterzeichnen wieder an.'
          : 'Zeichne die Kante freihändig oder mit geraden Abschnitten. Du kannst zwischendurch absetzen.'
        : chosen.wrapped?'Zeichne den Umriss in einem Zug. Mit zwei Fingern kannst du die Vorschau zoomen und verschieben.'
        : sphere?'Ziehe einen Kreis auf oder verschiebe den Mittelpunkt. Drehung und Neigung ändern den sichtbaren Ausschnitt.':align?'Ziehe vom Anfang bis zum Ende der gewünschten Kante. Atelier richtet die passende Kante an der Linie aus.':'Ziehe die Eckpunkte auf die gewünschte Fläche.';
      if (frame) return;
      frame=requestAnimationFrame(()=>{
        frame=0;
        const current=settings();
        displayContext.clearRect(0,0,w,h);
        const choice=references.length?referenceSelect.value:'none';
        const reference=references[choice];
        if (reference!==lastReference) {
          referenceImage=null;
          if (reference) {
            referenceImage=canvas(w,h);
            reference.draw(referenceImage.getContext('2d'),w,h);
          }
          lastReference=reference;
        }
        const underlay=choice==='scene'?behind:referenceImage;
        if (underlay) displayContext.drawImage(underlay,0,0,w,h);
        const upperReference=choice==='scene'?ahead:null;
        if (activePointer?.draw||activePointer?.align) {
          if (!underlay&&!upperReference) displayContext.drawImage(placed,0,0,w,h);
        } else {
          paint(ctx,current,texture,flat);
          displayContext.globalAlpha=choice==='none'?1:Number(opacity.value)/100;
          displayContext.drawImage(overlay,0,0);
          displayContext.globalAlpha=1;
        }
        if (upperReference) displayContext.drawImage(upperReference,0,0,w,h);
      });
    }

    function reset() {
      points=layouts[mode.value]?.points||[];
      center=[.5,.5];path=[];alignmentLine=[];
      sectionHistory.length=0;
      get('size').value=70;get('yaw').value=0;get('pitch').value=0;
      get('curvature').value=wrapped()?25:100;
      update();
    }
    function position(event) {
      const box=stage.getBoundingClientRect();
      return [(event.clientX-box.left)/box.width,(event.clientY-box.top)/box.height];
    }

    function nearestHandle(event) {
      const index=handles.indexOf(event.target);
      if (index<0||mode.value==='sphere') return index;
      const box=stage.getBoundingClientRect();
      const [x,y]=position(event);
      let nearest=index, distance=Infinity;
      for (let i=0;i<points.length;i++) {
        const [px,py]=points[i];
        const d=Math.hypot((px-x)*box.width,(py-y)*box.height);
        if (d>=distance) continue;
        nearest=i;
        distance=d;
      }
      return nearest;
    }
    function movePoint(index,point) {
      if (mode.value==='sphere') center=point;
      else {
        const candidate=points.map((old,i)=>i===index?point:old);
        if (!layouts[mode.value].faces.every(([indices])=>window.AtelierGeometry.validFrame(indices.map(i=>candidate[i])))) return;
        points=candidate;
      }
      update();
    }

    stage.addEventListener('pointerdown',event=>{
      if (busy||activePointer||(event.pointerType==='mouse'&&event.button!==0)) return;
      const index=nearestHandle(event);
      const draw=mode.value==='edge'||wrapped(), align=Boolean(layouts[mode.value])&&get('align').checked;
      const circle=mode.value==='sphere'&&!wrapped()&&index<0;
      if (!draw&&!align&&!circle&&index<0) return;
      const contact=position(event), point=contact.map(value=>clamp(value));
      const handle=index<0?null:mode.value==='sphere'?center:points[index];
      const offset=handle?handle.map((value,i)=>value-contact[i]):[0,0];
      const continues=mode.value==='edge';
      const straight=continues&&get('line-style').value==='straight';
      activePointer={id:event.pointerId,index,draw,align,circle,offset,continues,straightStart:null,
        previous:{path,points,center,alignmentLine,size:get('size').value}};
      if (circle) {center=point;update();}
      stage.setPointerCapture(event.pointerId);
      if (draw) {
        if (!continues||!path.length) path=[point];
        else if (!straight) path=extendPath(path,point,null);
        if (straight) {
          activePointer.straightStart=path.length;
          path=extendPath(path,point,path.length);
        }
        update();
      }
      if (align) {alignmentLine=[point,point];update();}
      event.preventDefault();
    });
    function track(event) {
      if (activePointer?.id!==event.pointerId) return;
      const point=position(event).map((value,i)=>clamp(value+activePointer.offset[i]));
      if (activePointer.draw) {
        const next=extendPath(path,point,activePointer.straightStart);
        if (next===path) return;
        path=next;
        update();
      } else if (activePointer.align) {
        alignmentLine=[alignmentLine[0],point];
        update();
      } else if (activePointer.circle) {
        const box=stage.getBoundingClientRect();
        const radius=Math.hypot((point[0]-center[0])*box.width,(point[1]-center[1])*box.height);
        get('size').value=Math.round(200*radius/Math.min(box.width,box.height));
        update();
      } else movePoint(activePointer.index,point);
    }
    viewport.addEventListener('pointerdown',event=>{
      if (busy||event.pointerType!=='touch'||touches.size>=2) return;
      touches.set(event.pointerId,[event.clientX,event.clientY]);
      if (touches.size!==2) return;
      if (activePointer) {
        const previous=activePointer.previous;
        ({path,points,center,alignmentLine}=previous);
        get('size').value=previous.size;
      }
      activePointer=null;
      pinch={...touchPair(),zoom,panX,panY};
      for (const id of touches.keys()) viewport.setPointerCapture(id);
      update();
      event.preventDefault();
      event.stopPropagation();
    },true);
    viewport.addEventListener('pointermove',event=>{
      if (!touches.has(event.pointerId)) return;
      touches.set(event.pointerId,[event.clientX,event.clientY]);
      if (!pinch||touches.size!==2) return;
      const pair=touchPair();
      const next=clamp(pinch.zoom*pair.distance/Math.max(1,pinch.distance),1,6);
      const factor=next/pinch.zoom;
      setView(next,pair.x+(pinch.panX-pinch.x)*factor,pair.y+(pinch.panY-pinch.y)*factor);
    },true);
    function releaseTouch(event) {
      if (touches.delete(event.pointerId)) pinch=null;
    }
    viewport.addEventListener('pointerup',releaseTouch,true);
    viewport.addEventListener('pointercancel',releaseTouch,true);
    stage.addEventListener('pointermove',track);
    stage.addEventListener('pointerup',event=>{
      track(event);
      if (activePointer?.id!==event.pointerId) return;
      const {align,draw,continues,previous}=activePointer;
      if (draw&&continues&&path!==previous.path) sectionHistory.push(previous.path);
      activePointer=null;
      if (draw) update();
      if (!align) return;
      const {faces}=layouts[mode.value];
      const edges=surfaceEdges(faces);
      const selection=get('axis').value;
      const selectedEdge=mode.value==='plane'&&selection!=='auto'?edges[Number(selection)]:null;
      const candidate=alignSurfaceEdge(points,edges,alignmentLine,width/height,selectedEdge);
      alignmentLine=[];
      const valid=candidate&&faces.every(([indices])=>
        window.AtelierGeometry.validFrame(indices.map(i=>candidate[i])));
      if (valid) points=candidate;
      update();
      if (!valid) get('hint').textContent='Diese Linie würde eine Fläche kreuzen oder zusammenklappen. Ziehe näher an der Kante, die du ausrichten willst.';
    });
    stage.addEventListener('lostpointercapture',event=>{
      if (activePointer?.id!==event.pointerId) return;
      if (activePointer.draw) path=activePointer.previous.path;
      if (activePointer.align) alignmentLine=[];
      activePointer=null;
      update();
    });
    handles.forEach((button,i)=>button.addEventListener('keydown',event=>{
      const delta={ArrowLeft:[-.01,0],ArrowRight:[.01,0],ArrowUp:[0,-.01],ArrowDown:[0,.01]}[event.key];
      if (!delta||busy) return;
      event.preventDefault();
      const p=mode.value==='sphere'?center:points[i];
      movePoint(i,[clamp(p[0]+delta[0]),clamp(p[1]+delta[1])]);
    }));
    const observer=new ResizeObserver(([entry])=>{
      const scale=Math.min(entry.contentRect.width/width,entry.contentRect.height/height);
      fitWidth=Math.max(1,Math.floor(scale*width));
      fitHeight=Math.max(1,Math.floor(scale*height));
      stage.style.width=fitWidth+'px';
      stage.style.height=fitHeight+'px';
      setView(zoom);
    });
    mode.addEventListener('change',reset);
    get('sphere-shape').addEventListener('change',reset);
    dialog.addEventListener('input',event=>{if(event.target!==mode) update();});
    dialog.addEventListener('change',event=>{if(event.target!==mode) update();});
    dialog.addEventListener('cancel',event=>{if(busy) event.preventDefault();});
    dialog.addEventListener('close',()=>{cancelAnimationFrame(frame);observer.disconnect();dialog.remove();},{once:true});
    get('close').onclick=()=>dialog.close();
    get('reset').onclick=reset;
    applyButton.onclick=async()=>{
      if (busy||applyButton.disabled) return;
      busy=true;
      const chosen=settings();
      for (const control of dialog.querySelectorAll('button,input,select')) control.disabled=true;
      get('hint').textContent='Projektion wird berechnet …';
      try {
        await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
        const result=canvas(width,height);
        const isEdge=chosen.mode==='edge';
        const edgeInput=isEdge&&!chosen.inside?pixels(placed,width,height):null;
        const input=!isEdge||chosen.inside?pixels(source,source.width,source.height):null;
        paint(result.getContext('2d'),chosen,input,edgeInput,chosen.inside?motifBounds(input):null);
        const name={plane:'Flächenprojektion',sphere:chosen.wrapped?'Umwickelte Form':'Kugel',box:'Kasten',room:'Zimmer',edge:chosen.inside?'Innen angeformtes Motiv':chosen.bend?'Angeformte Kante':'Kantenschnitt'}[chosen.mode];
        await apply(result,name);
        dialog.close();
      } catch(error) {
        busy=false;
        for (const control of dialog.querySelectorAll('button,input,select')) control.disabled=false;
        update();
        get('hint').textContent=error.message;
      }
    };
    document.body.append(dialog);
    dialog.showModal();
    observer.observe(stage.parentElement);
    update();
  }

  return {open};
})();
