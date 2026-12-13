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

  const surfaceNames={
    box:['Oberseite','Vorderseite','Rechte Seite'],
    room:['Rückwand','Linke Wand','Rechte Wand','Decke','Boden']
  };

  function renderSurfaces(input,output,settings) {
    const {width,height,data} = output;
    const inverse = window.AtelierGeometry.frameInverse;
    const faces=layouts[settings.mode].faces;
    for (const [index,[indices,atlas,shade=1]] of faces.entries()) {
      const assigned=settings.surfaceInputs?.[index];
      const texture=assigned||input;
      const quad = indices.map(index=>settings.points[index]);
      const m = inverse(quad);
      const [u0,v0,u1,v1] = settings.textureRect ?? (assigned||settings.repeat ? rect : atlas);
      const [minU,minV,maxU,maxV]=settings.textureLimits??[0,0,1,1];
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
          sample(texture,data,(y*width+x)*4,clamp(u0+clamp(u)*(u1-u0),minU,maxU),clamp(v0+clamp(v)*(v1-v0),minV,maxV),settings.shade?shade:1);
        }
      }
    }
  }

  function curvatureField(zones,width,height) {
    const unit=Math.min(width,height);
    const prepared=zones.map(zone=>({
      x:zone.x*width,y:zone.y*height,radius:zone.radius*unit,value:zone.value,pointed:zone.shape==='pointed'
    }));
    const result={amount:0,offsetU:0,offsetV:0,light:1};
    return (index,base)=>{
      const pixel=index/4, x=pixel%width+.5, y=Math.floor(pixel/width)+.5;
      let total=0, sum=0, shiftX=0, shiftY=0, relief=0;
      for (const zone of prepared) {
        const dx=x-zone.x, dy=y-zone.y;
        if (Math.abs(dx)>=zone.radius||Math.abs(dy)>=zone.radius) continue;
        const distance=Math.hypot(dx,dy);
        const falloff=clamp(1-distance/zone.radius);
        const t=clamp(falloff/.6);
        const weight=zone.pointed&&zone.value>0?falloff*falloff:t*t*(3-2*t);
        if (zone.pointed&&distance>0) {
          const strength=zone.value*weight;
          shiftX-=dx*strength*.62;
          shiftY-=dy*strength*.62;
          relief+=strength*(-.52*dx-.74*dy)/distance*.42;
        }
        sum+=zone.value*weight;
        total+=weight;
      }
      const divisor=Math.max(1,total);
      result.amount=(base*Math.max(0,1-total)+sum)/divisor;
      result.offsetU=shiftX/(width*divisor);
      result.offsetV=shiftY/(height*divisor);
      result.light=1+relief/divisor;
      return result;
    };
  }

  function surfaceLight(nx,ny,nz) {
    return .46+.54*clamp(-.38*nx-.43*ny+.81*nz);
  }

  function curvedSampler(input,{data,width,height},{yaw,pitch,shade,curvature=1,zones=[]}) {
    const rotation=yaw/360, tilt=pitch*Math.PI/180;
    const cos=Math.cos(tilt), sin=Math.sin(tilt);
    const field=zones.length?curvatureField(zones,width,height):null;
    return (index,nx,ny,nz,flatU,flatV)=>{
      const local=field?.(index,curvature);
      const amount=local?.amount??curvature;
      const latitude=Math.asin(clamp(ny*cos+nz*sin,-1,1));
      const longitude=Math.atan2(nx,nz*cos-ny*sin);
      const sphereU=.5+longitude/TAU, sphereV=.5+latitude/Math.PI;
      const u=clamp(flatU+(sphereU-flatU)*amount+(local?.offsetU??0))+rotation;
      const v=flatV+(sphereV-flatV)*amount+(local?.offsetV??0);
      const shadow=shade ? (1-surfaceLight(nx,ny,nz))*amount : 0;
      sample(input,data,index,((u%1)+1)%1,v,(1-shadow)*(shade?(local?.light??1):1),true);
    };
  }

  function renderSphere(input,output,settings) {
    const {width,height,data} = output;
    const [cx,cy] = settings.center;
    const radius = settings.radius*Math.min(width,height);
    const project=curvedSampler(input,output,settings);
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
    const project=curvedSampler(input,output,settings);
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

  function rayExit(polygon,cx,cy,dx,dy,first=false) {
    let exit=first?Infinity:0;
    for (let i=0;i<polygon.length;i++) {
      const [x,y]=polygon[i], [nx,ny]=polygon[(i+1)%polygon.length];
      const ex=nx-x, ey=ny-y;
      const cross=dx*ey-dy*ex;
      if (Math.abs(cross)<1e-10) continue;
      const segment=((x-cx)*dy-(y-cy)*dx)/cross;
      if (segment<0||segment>1) continue;
      const distance=((x-cx)*ey-(y-cy)*ex)/cross;
      if (first) {
        if (distance>=0) exit=Math.min(exit,distance);
      } else {
        exit=Math.max(exit,distance);
      }
    }
    return Number.isFinite(exit)?exit:0;
  }

  function pointInContour(path,x,y) {
    let inside=false;
    for (let i=0;i<path.length;i++) {
      const [ax,ay]=path[i], [bx,by]=path[(i+1)%path.length];
      if ((ay>y)!==(by>y)&&x<ax+(bx-ax)*(y-ay)/(by-ay)) inside=!inside;
    }
    return inside;
  }

  function validCushionFrame(frame) {
    if (frame.length!==4) return false;
    const {left,right,top,bottom}=lineBounds(frame);
    const minimum=Math.max(1e-10,(right-left)*(bottom-top)*.002);
    return frame.every(([x,y],i)=>{
      const [ax,ay]=frame[(i+1)%4], [bx,by]=frame[(i+2)%4];
      return (ax-x)*(by-ay)-(ay-y)*(bx-ax)>minimum;
    });
  }

  function quadInsideContour(quad,path) {
    if (!validCushionFrame(quad)) return false;
    return polygonInsideContour(quad,path);
  }

  function polygonInsideContour(polygon,path) {
    const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    return polygon.every((a,i)=>{
      if (!pointInContour(path,...a)) return false;
      const b=polygon[(i+1)%polygon.length];
      return !path.some((c,j)=>{
        const d=path[(j+1)%path.length];
        return cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0;
      });
    });
  }

  function initialInnerFrame(path) {
    const {left,right,top,bottom}=lineBounds(path);
    const center=[(left+right)/2,(top+bottom)/2];
    let frame=layouts.plane.points;
    for (const scale of [.62,.48,.35,.23]) {
      const dx=(right-left)*scale/2, dy=(bottom-top)*scale/2;
      const [x,y]=center;
      frame=[[x-dx,y-dy],[x+dx,y-dy],[x+dx,y+dy],[x-dx,y+dy]];
      if (quadInsideContour(frame,path)) return frame;
    }
    return frame;
  }

  function detectCushionContour({width,height,data},point) {
    const [cx,cy]=[point[0]*width,point[1]*height];
    const rays=64, step=2, first=5;
    const count=Math.floor(Math.min(width,height)*.58/step);
    if (count<=first) return null;
    const sampleColor=(x,y)=>{
      const px=Math.floor(x), py=Math.floor(y);
      if (px<0||px>=width||py<0||py>=height) return null;
      const offset=(py*width+px)*4;
      return data[offset+3]<180?null:[data[offset],data[offset+1],data[offset+2]];
    };
    const difference=(a,b)=>a.reduce((sum,value,i)=>sum+Math.abs(value-b[i]),0)/3;
    const center=sampleColor(cx,cy);
    if (!center) return null;
    const scores=Array.from({length:rays},(_,i)=>{
      const angle=i*TAU/rays, dx=Math.cos(angle), dy=Math.sin(angle);
      const colorAt=radius=>sampleColor(cx+dx*radius,cy+dy*radius);
      return Float32Array.from({length:count},(_,r)=>{
        if (r<first) return -Infinity;
        const radius=r*step;
        const near=colorAt(radius-2), far=colorAt(radius+2);
        const inside=colorAt(radius-5), outside=colorAt(radius+5);
        if (!near||!far||!inside||!outside) return -Infinity;
        const contrast=(difference(inside,outside)+difference(near,far))/2;
        const departure=clamp((difference(outside,center)-difference(inside,center))/40,-1,1);
        return Math.log1p(contrast/9)+.25*departure-.012*r;
      });
    });
    let best=-Infinity, radii=null;
    // Find a continuous closed edge, with a penalty for abrupt changes in radius.
    for (let start=first;start<count;start++) {
      if (!Number.isFinite(scores[0][start])) continue;
      let previous=new Float32Array(count).fill(-Infinity);
      previous[start]=scores[0][start];
      const parents=new Int16Array(rays*count);
      for (let i=1;i<rays;i++) {
        const next=new Float32Array(count).fill(-Infinity);
        for (let r=first;r<count;r++) {
          const score=scores[i][r];
          if (!Number.isFinite(score)) continue;
          for (let p=Math.max(first,r-8);p<=Math.min(count-1,r+8);p++) {
            const distance=r-p;
            const candidate=previous[p]+score-.032*distance*distance-.04*Math.abs(distance);
            if (candidate<=next[r]) continue;
            next[r]=candidate;
            parents[i*count+r]=p;
          }
        }
        previous=next;
      }
      for (let end=Math.max(first,start-8);end<=Math.min(count-1,start+8);end++) {
        const distance=end-start;
        const score=previous[end]-.032*distance*distance-.04*Math.abs(distance);
        if (score<=best) continue;
        best=score;
        radii=new Uint16Array(rays);
        for (let i=rays-1,r=end;i>=0;i--) {
          radii[i]=r;
          r=parents[i*count+r];
        }
      }
    }
    if (!radii||best/rays<.42) return null;
    return Array.from(radii,(r,i)=>{
      const angle=i*TAU/rays;
      const radius=step*(r*2+radii[(i+rays-1)%rays]+radii[(i+1)%rays])/4;
      return [(cx+radius*Math.cos(angle))/width,(cy+radius*Math.sin(angle))/height];
    });
  }

  function validMiddle(polygon,center) {
    return polygon.every(([x,y],i)=>{
      const [nx,ny]=polygon[(i+1)%polygon.length];
      return (x-center[0])*(ny-center[1])-(y-center[1])*(nx-center[0])>1e-8;
    });
  }

  function detectedCushionFrame(path,center) {
    const [cx,cy]=center;
    const {left,right,top,bottom}=lineBounds(path);
    const diagonals=[[-1,-1],[1,-1],[1,1],[-1,1]];
    for (const scale of [.59,.46,.32]) {
      const frame=diagonals.map(([x,y])=>{
        const angle=Math.atan2(y*(bottom-top),x*(right-left));
        const dx=Math.cos(angle), dy=Math.sin(angle);
        const radius=rayExit(path,cx,cy,dx,dy)*scale;
        return [cx+radius*dx,cy+radius*dy];
      });
      if (quadInsideContour(frame,path)) return frame;
    }
    return initialInnerFrame(path);
  }

  function cushionGuide(path,fade) {
    let length=0;
    const segments=path.slice(1).map(([x,y],i)=>{
      const [ax,ay]=path[i];
      const segment={x:ax,y:ay,vx:x-ax,vy:y-ay,start:length,size:Math.hypot(x-ax,y-ay)};
      length+=segment.size;
      return segment;
    });
    return (cx,cy,dx,dy)=>{
      let best=null;
      for (const {x,y,vx,vy,start,size} of segments) {
        const cross=dx*vy-dy*vx;
        if (Math.abs(cross)<1e-10) continue;
        const along=((x-cx)*dy-(y-cy)*dx)/cross;
        const radius=((x-cx)*vy-(y-cy)*vx)/cross;
        if (along<0||along>1||radius<=0) continue;
        const position=start+along*size;
        const t=clamp(Math.min(position,length-position)/Math.min(fade,length/2));
        const weight=t*t*(3-2*t);
        if (weight>(best?.weight??0)) best={radius,weight};
      }
      return best;
    };
  }

  const cushionAngle=angle=>((angle%TAU)+TAU)%TAU;
  const cushionAngleDelta=(angle,reference)=>cushionAngle(angle-reference+Math.PI)-Math.PI;
  const cushionGrips=()=>Array.from({length:8},(_,i)=>({
    angle:i*TAU/8, turn:0, depth:.5, originalDepth:.5
  }));

  function cushionCenter(points) {
    return points.reduce(([x,y],[px,py])=>[x+px/4,y+py/4],[0,0]);
  }

  function cushionProfile(grips) {
    const ordered=grips.map(grip=>({
      angle:cushionAngle(grip.angle+grip.turn), turn:grip.turn,
      shift:Math.log(grip.originalDepth/(1-grip.originalDepth))-Math.log(grip.depth/(1-grip.depth))
    })).sort((a,b)=>a.angle-b.angle);
    return angle=>{
      if (!ordered.length) return {turn:0,shift:0};
      angle=cushionAngle(angle);
      const next=ordered.findIndex(grip=>grip.angle>angle);
      const index=next<0?0:next;
      const left=ordered[(index+ordered.length-1)%ordered.length], right=ordered[index];
      const t=cushionAngle(angle-left.angle)/(cushionAngle(right.angle-left.angle)||TAU);
      const smooth=t*t*(3-2*t);
      return {turn:left.turn+(right.turn-left.turn)*t,shift:left.shift+(right.shift-left.shift)*smooth};
    };
  }

  // Shift the odds of the radial position while holding both boundaries fixed.
  function cushionWarp(t,shift) {
    const weight=Math.exp(shift);
    return t*weight/(1-t+t*weight);
  }

  function cushionAngularWeight(depth) {
    return 4*depth*(1-depth);
  }

  function cushionRay(path,points,center,angle) {
    const [cx,cy]=center, dx=Math.cos(angle), dy=Math.sin(angle);
    const inner=rayExit(points,cx,cy,dx,dy);
    const outer=rayExit(path,cx,cy,dx,dy);
    return {dx,dy,inner,span:outer-inner};
  }

  function separateFlatAreas(a,b) {
    if (a.some(point=>pointInContour(b,...point))||b.some(point=>pointInContour(a,...point))) return false;
    const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    return !a.some((p,i)=>b.some((r,j)=>{
      const q=a[(i+1)%a.length], s=b[(j+1)%b.length];
      return cross(p,q,r)*cross(p,q,s)<0&&cross(r,s,p)*cross(r,s,q)<0;
    }));
  }

  function flatAreaEdges(polygon,width,height) {
    return polygon.map(([x,y],i)=>{
      const [nx,ny]=polygon[(i+1)%polygon.length];
      const dx=(nx-x)*width, dy=(ny-y)*height;
      return {x:x*width,y:y*height,dx,dy,lengthSquared:dx*dx+dy*dy};
    });
  }

  function joinedPlaneMapping(frame,width,height) {
    const [[ax,ay],[bx,by],[cx,cy],[dx,dy]]=frame;
    const hx=(bx-ax+cx-dx)*width/2, hy=(by-ay+cy-dy)*height/2;
    const vx=(dx-ax+cx-bx)*width/2, vy=(dy-ay+cy-by)*height/2;
    const horizontal=Math.hypot(hx,hy), vertical=Math.hypot(vx,vy);
    const determinant=hx*vy-hy*vx;
    const [centerX,centerY]=cushionCenter(frame);
    const center=[centerX*width,centerY*height];
    if (determinant<horizontal*vertical*.36) {
      return {center,xx:0,xy:0,yx:0,yy:0};
    }
    return {
      center,xx:horizontal*vy/determinant-1,xy:-horizontal*vx/determinant,
      yx:-vertical*hy/determinant,yy:vertical*hx/determinant-1
    };
  }

  function* joinedGuideField(decorations,width,height,span,step) {
    const guides=decorations.filter(edit=>edit.kind==='rim'&&edit.strength&&edit.path.length>2);
    if (!guides.length) return null;
    const dxField=new Float32Array(width*height), dyField=new Float32Array(width*height);
    const weights=new Float32Array(width*height);
    for (const guide of guides) {
      const curve=guide.path.map(([x,y])=>[x*width,y*height]);
      const [ax,ay]=curve[0], [bx,by]=curve[curve.length-1];
      const length=Math.hypot(bx-ax,by-ay);
      if (length<3) continue;
      const ux=(bx-ax)/length, uy=(by-ay)/length;
      const radius=Math.max(2,span*clamp(guide.width*.85,.025,.22));
      const bounds=lineBounds(guide.path);
      const left=Math.max(0,Math.floor(bounds.left*width-radius));
      const right=Math.min(width,Math.ceil(bounds.right*width+radius));
      const top=Math.max(0,Math.floor(bounds.top*height-radius));
      const bottom=Math.min(height,Math.ceil(bounds.bottom*height+radius));
      const stride=right-left;
      const nearest=new Float32Array(stride*(bottom-top)).fill(Infinity);
      const amount=new Float32Array(nearest.length);
      const reachSquared=radius*radius;
      // The curve replaces its straight chord, with a smooth falloff across the stroke.
      for (let i=1;i<curve.length;i++) {
        if (step&&i%8===0) yield;
        const [px,py]=curve[i-1], [qx,qy]=curve[i];
        const vx=qx-px, vy=qy-py, segmentSquared=vx*vx+vy*vy;
        if (!segmentSquared) continue;
        const x0=Math.max(left,Math.floor(Math.min(px,qx)-radius));
        const x1=Math.min(right,Math.ceil(Math.max(px,qx)+radius));
        const y0=Math.max(top,Math.floor(Math.min(py,qy)-radius));
        const y1=Math.min(bottom,Math.ceil(Math.max(py,qy)+radius));
        for (let y=y0;y<y1;y++) for (let x=x0;x<x1;x++) {
          const rx=x+.5-px, ry=y+.5-py;
          const along=clamp((rx*vx+ry*vy)/segmentSquared);
          const sx=rx-along*vx, sy=ry-along*vy, distance=sx*sx+sy*sy;
          const i=(y-top)*stride+x-left;
          if (distance>=reachSquared||distance>=nearest[i]) continue;
          nearest[i]=distance;
          amount[i]=(px+along*vx-ax)*uy-(py+along*vy-ay)*ux;
        }
      }
      for (let y=top;y<bottom;y++) {
        if (step&&y%step===0) yield;
        for (let x=left;x<right;x++) {
          const local=(y-top)*stride+x-left;
          if (nearest[local]>=reachSquared) continue;
          const t=1-Math.sqrt(nearest[local])/radius;
          const weight=t*t*(3-2*t);
          const displacement=clamp(amount[local],-radius*.65,radius*.65)*guide.strength;
          const i=y*width+x;
          dxField[i]-=uy*displacement*weight;
          dyField[i]+=ux*displacement*weight;
          weights[i]+=weight;
        }
      }
    }
    return {dxField,dyField,weights};
  }

  function* renderJoinedCushion(input,output,path,areas,frames,curvature,shade,guide,decorations,textureBounds=null,step=0,motifX=0,motifY=0,areaShifts=[]) {
    const {width,height,data}=output;
    const bounds=lineBounds(path);
    const left=bounds.left*width, top=bounds.top*height;
    const spanX=(bounds.right-bounds.left)*width, spanY=(bounds.bottom-bounds.top)*height;
    const span=Math.min(spanX,spanY);
    const radius=span*.085;
    const radiusSquared=radius*radius;
    const strokeField=yield* joinedGuideField(decorations,width,height,span,step);
    const guideFade=Math.max(1,span*.025);
    const protectedPixels=strokeField?contourMask(decorations.filter(edit=>edit.kind==='protect').map(edit=>edit.path),width,height):null;
    const planes=areas.map((area,i)=>({
      edges:flatAreaEdges(area,width,height),
      motifShift:areaShifts[i]??[0,0],
      ...joinedPlaneMapping(frames[i],width,height)
    }));
    const connectionReach=span*span*.14;
    const rows=contourRows(path,width,height);
    // Each plane stays flat. The product gives one continuous transition field between them.
    for (let y=0;y<height;y++) {
      if (step&&y%step===0) yield;
      const row=rows[y], py=y+.5;
      for (let i=0;i+1<row.length;i+=2) {
        const first=Math.max(0,Math.ceil(row[i]-.5)), end=Math.min(width,Math.ceil(row[i+1]-.5));
        for (let x=first;x<end;x++) {
          const px=x+.5;
          let heightField=1, gradientX=0, gradientY=0, nearestPlane=Infinity;
          let alignX=0, alignY=0, alignWeight=1;
          let localMotifX=0, localMotifY=0, motifWeight=0;
          for (const plane of planes) {
            let inside=false, nearest=Infinity, offsetX=0, offsetY=0;
            for (const edge of plane.edges) {
              const rx=px-edge.x, ry=py-edge.y;
              if ((edge.y>py)!==(edge.y+edge.dy>py)&&rx<edge.dx*ry/edge.dy) inside=!inside;
              const t=clamp((rx*edge.dx+ry*edge.dy)/Math.max(1e-8,edge.lengthSquared));
              const dx=rx-t*edge.dx, dy=ry-t*edge.dy;
              const squared=dx*dx+dy*dy;
              if (squared<nearest) {nearest=squared;offsetX=dx;offsetY=dy;}
            }
            // Project each flat patch along its own axes. Between patches blend the
            // two edge mappings into the same texture coordinates.
            const localX=px-(inside?0:offsetX)-plane.center[0];
            const localY=py-(inside?0:offsetY)-plane.center[1];
            const correctionX=plane.xx*localX+plane.xy*localY;
            const correctionY=plane.yx*localX+plane.yy*localY;
            if (inside) {
              heightField=gradientX=gradientY=nearestPlane=0;
              alignX=correctionX;alignY=correctionY;alignWeight=1;
              [localMotifX,localMotifY]=plane.motifShift;
              motifWeight=1;
              break;
            }
            const alignment=connectionReach/Math.max(.0001,nearest);
            alignX+=correctionX*alignment;
            alignY+=correctionY*alignment;
            alignWeight+=alignment;
            localMotifX+=plane.motifShift[0]*alignment;
            localMotifY+=plane.motifShift[1]*alignment;
            motifWeight+=alignment;
            nearestPlane=Math.min(nearestPlane,nearest);
            const falloff=Math.exp(-nearest/radiusSquared);
            const slope=2*falloff/radiusSquared;
            gradientX=gradientX*(1-falloff)+heightField*slope*offsetX;
            gradientY=gradientY*(1-falloff)+heightField*slope*offsetY;
            heightField*=1-falloff;
          }
          const warp=.36*curvature*radiusSquared;
          const index=y*width+x, offset=index*4;
          let shiftX=alignX/alignWeight+gradientX*warp, shiftY=alignY/alignWeight+gradientY*warp;
          if (strokeField?.weights[index]&&!protectedPixels?.[index]) {
            const t=clamp(Math.sqrt(nearestPlane)/guideFade);
            const weight=t*t*(3-2*t)/Math.max(1,strokeField.weights[index]);
            shiftX+=strokeField.dxField[index]*weight;
            shiftY+=strokeField.dyField[index]*weight;
          }
          const u=clamp((px-left+shiftX)/spanX);
          const v=clamp((py-top+shiftY)/spanY);
          const tx=clamp(u-motifX-localMotifX/motifWeight);
          const ty=clamp(v-motifY-localMotifY/motifWeight);
          const sourceX=textureBounds?textureBounds.left+tx*(textureBounds.right-textureBounds.left):tx;
          const sourceY=textureBounds?textureBounds.top+ty*(textureBounds.bottom-textureBounds.top):ty;
          sample(input,data,offset,sourceX,sourceY,shade?1-.27*curvature*heightField:1);
          if (guide) {
            guide.u[index]=u;
            guide.v[index]=v;
          }
        }
      }
    }
  }

  function edgeJoinedGrid({points,middle,flatAreas,path,decorations=[]},width,height) {
    const mix=(a,b,t)=>a.map((value,i)=>value+(b[i]-value)*t);
    const distance=(a,b)=>Math.hypot((a[0]-b[0])*width,(a[1]-b[1])*height);
    const frames=[points,...flatAreas];
    const outlines=[middle?.map(node=>node.point)??points,...flatAreas];
    const edges=frames.map((frame,index)=>frame.map((start,corner)=>{
      const end=frame[(corner+1)%4];
      if (!middle||index!==0) return t=>mix(start,end,t);
      const vertices=[start];
      let i=(middle.findIndex(node=>node.corner===corner)+1)%middle.length;
      for (let count=0;count<middle.length&&middle[i]?.corner===null;count++) {
        vertices.push(middle[i].point);
        i=(i+1)%middle.length;
      }
      vertices.push(end);
      const lengths=[0];
      for (let j=1;j<vertices.length;j++) lengths.push(lengths[j-1]+distance(vertices[j-1],vertices[j]));
      return t=>{
        const offset=t*lengths[lengths.length-1];
        const j=lengths.findIndex((length,i)=>i>0&&length>=offset);
        const length=lengths[j]-lengths[j-1];
        return length?mix(vertices[j-1],vertices[j],(offset-lengths[j-1])/length):end;
      };
    }));
    const candidates=[];
    for (let i=0;i<frames.length;i++) for (let j=0;j<frames.length;j++) {
      if (i===j) continue;
      for (const [exit,entry,axis] of [[2,0,1],[1,3,0]]) {
        const a=t=>edges[i][exit](1-t), b=edges[j][entry];
        const corners=[a(0),a(1),b(1),b(0)];
        if (!validCushionFrame(corners)||!pointInContour(path,...mix(a(.5),b(.5),.5))) continue;
        const crossAxis=1-axis;
        const overlap=Math.min(Math.max(a(0)[crossAxis],a(1)[crossAxis]),Math.max(b(0)[crossAxis],b(1)[crossAxis]))-
          Math.max(Math.min(a(0)[crossAxis],a(1)[crossAxis]),Math.min(b(0)[crossAxis],b(1)[crossAxis]));
        if (overlap<=0||b(0)[axis]<a(0)[axis]||b(1)[axis]<a(1)[axis]) continue;
        if (outlines.some((area,k)=>k!==i&&k!==j&&!separateFlatAreas(corners,area))) continue;
        candidates.push({i,j,exit,entry,a,b,axis,weight:distance(a(.5),b(.5))});
      }
    }
    const used=new Set(), connections=[];
    for (const candidate of candidates.sort((a,b)=>a.weight-b.weight)) {
      const {i,j,exit,entry}=candidate;
      const from=i*4+exit, to=j*4+entry;
      if (used.has(from)||used.has(to)) continue;
      used.add(from);
      used.add(to);
      connections.push(candidate);
    }
    if (!connections.length) return '';

    const bounds=lineBounds(path);
    const span=Math.min((bounds.right-bounds.left)*width,(bounds.bottom-bounds.top)*height);
    const guides=decorations.filter(edit=>edit.kind==='rim'&&edit.strength&&edit.path.length>2).flatMap(edit=>{
      const vertices=edit.path.map(([x,y])=>[x*width,y*height]);
      const [x,y]=vertices[0], [endX,endY]=vertices.at(-1);
      const length=Math.hypot(endX-x,endY-y);
      if (length<3) return [];
      const radius=Math.max(2,span*clamp(edit.width*.85,.025,.22));
      return [{vertices,x,y,ux:(endX-x)/length,uy:(endY-y)/length,radius,strength:edit.strength}];
    });
    const bend=(point,t)=>{
      if (!guides.length||t<=0||t>=1) return point;
      const x=point[0]*width, y=point[1]*height;
      let dx=0,dy=0,total=0;
      for (const guide of guides) {
        let nearest=guide.radius**2, offset=0;
        for (let i=1;i<guide.vertices.length;i++) {
          const [ax,ay]=guide.vertices[i-1], [bx,by]=guide.vertices[i];
          const vx=bx-ax, vy=by-ay, length=vx*vx+vy*vy;
          if (!length) continue;
          const u=clamp(((x-ax)*vx+(y-ay)*vy)/length);
          const px=ax+u*vx, py=ay+u*vy;
          const squared=(x-px)**2+(y-py)**2;
          if (squared>=nearest) continue;
          nearest=squared;
          offset=(px-guide.x)*guide.uy-(py-guide.y)*guide.ux;
        }
        const u=1-Math.sqrt(nearest)/guide.radius;
        const weight=u*u*(3-2*u);
        const shift=clamp(offset,-guide.radius*.65,guide.radius*.65)*guide.strength*weight;
        dx+=guide.uy*shift;
        dy-=guide.ux*shift;
        total+=weight;
      }
      const fade=Math.min(1,8*t,8*(1-t))/Math.max(1,total);
      return [point[0]+fade*dx/width,point[1]+fade*dy/height];
    };
    const centers=frames.map(cushionCenter);
    const rim=(edge,center,divisions)=>{
      const rays=Array.from({length:25},(_,i)=>{
        const t=i/24, point=edge(t), origin=center(t);
        const dx=point[0]-origin[0], dy=point[1]-origin[1];
        const distance=rayExit(path,...point,dx,dy,true);
        return [point,[point[0]+dx*distance,point[1]+dy*distance]];
      });
      const across=(u,v)=>{
        const index=Math.min(23,Math.floor(u*24)), fraction=u*24-index;
        const start=edge(u);
        const end=mix(rays[index][1],rays[index+1][1],fraction);
        return bend(mix(start,end,v),v);
      };
      for (let i=0;i<=divisions;i++) curve(v=>across(i/divisions,v),12);
      for (let i=1;i<=2;i++) curve(u=>across(u,i/3));
    };

    const segments=[];
    const divisions=12;
    const curve=(point,count=24)=>{
      for (let i=0;i<=count;i++) {
        const [x,y]=point(i/count);
        segments.push((i?'L':'M')+Math.round(x*10000)+' '+Math.round(y*10000));
      }
    };
    edges.forEach(([top,right,bottom,left],index)=>{
      // Interpolate the actual edges, including any extra control points.
      const surface=(u,v)=>{
        const across=mix(top(u),bottom(1-u),v);
        const down=mix(left(1-v),right(v),u);
        const frame=frames[index];
        const base=mix(mix(frame[0],frame[1],u),mix(frame[3],frame[2],u),v);
        return across.map((value,i)=>value+down[i]-base[i]);
      };
      const columns=used.has(index*4)||used.has(index*4+2)?divisions:4;
      const rows=used.has(index*4+1)||used.has(index*4+3)?divisions:4;
      for (let i=1;i<columns;i++) curve(v=>surface(i/columns,v));
      for (let i=1;i<rows;i++) curve(u=>surface(u,i/rows));
      edges[index].forEach((edge,side)=>{
        if (!used.has(index*4+side)) rim(edge,()=>centers[index],side%2?rows:columns);
      });
    });
    for (const {a,b,i,j} of connections) {
      // The same edge fractions are used on both faces and in the gap.
      for (let i=0;i<=divisions;i++) {
        const t=i/divisions;
        curve(v=>bend(mix(a(t),b(t),v),v),guides.length?24:1);
      }
      for (let i=1;i<4;i++) curve(t=>bend(mix(a(t),b(t),i/4),i/4));
      for (const side of [0,1]) {
        rim(t=>mix(a(side),b(side),t),t=>mix(centers[i],centers[j],t),4);
      }
    }
    return segments.join('');
  }

  function* traceJoinedGrid({width,height,u,v}) {
    const path=[];
    const xy=(x,y)=>Math.round((x+.5)/width*10000)+' '+Math.round((y+.5)/height*10000);
    for (let y=0;y<height-1;y++) {
      if (y%5===0) yield;
      for (let x=0;x<width-1;x++) {
        const i=y*width+x;
        if (!Number.isFinite(u[i]+u[i+1]+u[i+width]+u[i+width+1])) continue;
        for (const [field,count] of [[u,16],[v,12]]) {
          const values=[field[i],field[i+1],field[i+width+1],field[i+width]];
          const first=Math.max(1,Math.ceil(Math.min(...values)*count));
          const last=Math.min(count-1,Math.floor(Math.max(...values)*count));
          for (let mark=first;mark<=last;mark++) {
            const level=mark/count, points=[];
            for (let edge=0;edge<4;edge++) {
              const a=values[edge], b=values[(edge+1)%4];
              if ((a<level)===(b<level)) continue;
              const t=(level-a)/(b-a);
              if (edge===0) points.push(xy(x+t,y));
              else if (edge===1) points.push(xy(x+1,y+t));
              else if (edge===2) points.push(xy(x+1-t,y+1));
              else points.push(xy(x,y+1-t));
            }
            for (let j=0;j+1<points.length;j+=2) path.push('M'+points[j]+'L'+points[j+1]);
          }
        }
      }
    }
    return path.join('');
  }

  function joinedRender(input,output,settings,bounds,step) {
    const {path,points,middle,flatAreas,curvature,shade,meshGuide,decorations}=settings;
    const polygon=middle?.length?middle.map(node=>node.point):points;
    return renderJoinedCushion(input,output,path,[polygon,...flatAreas],[points,...flatAreas],
      curvature,shade,meshGuide,decorations,bounds,step,settings.motifX,settings.motifY,settings.areaShifts);
  }

  function renderCushion(input,output,settings) {
    const {path,points,middle,curvature,shade,decorations,grips,flatAreas=[],areaShifts=[]}=settings;
    const motifX=(settings.motifX??0)+(areaShifts[0]?.[0]??0);
    const motifY=(settings.motifY??0)+(areaShifts[0]?.[1]??0);
    const polygon=middle?.length?middle.map(node=>node.point):points;
    if (points.length!==4||!validCushionFrame(points)) return;
    const flatOnly=path.length<3||!polygonInsideContour(polygon,path);
    if (!flatOnly&&flatAreas.length) {
      for (const _ of joinedRender(input,output,settings,settings.textureBounds)) {}
      return;
    }
    if (flatOnly&&polygon.length===4) {
      const [left,top,right,bottom]=settings.previewTextureRect??[.15,.15,.85,.85];
      renderSurfaces(input,output,{mode:'plane',points,textureLimits:settings.textureLimits,
        textureRect:settings.previewTextureRect
          ? [left,top,right,bottom]
          : [left-motifX,top-motifY,right-motifX,bottom-motifY]});
      return;
    }
    const [sourceLeft,sourceTop,sourceRight,sourceBottom]=settings.previewTextureRect??[0,0,1,1];
    const surface=flatOnly?polygon:path;
    const {width,height,data}=output;
    const m=window.AtelierGeometry.frameInverse(points);
    const [cx,cy]=cushionCenter(points);
    const d0=m[6]*cx+m[7]*cy+m[8];
    const u0=m[0]*cx+m[1]*cy+m[2], v0=m[3]*cx+m[4]*cy+m[5];
    const directions=Math.max(width,height)<=420?720:2048;
    const outer=Float32Array.from({length:directions},(_,i)=>{
      const angle=i*TAU/directions;
      return rayExit(surface,cx,cy,Math.cos(angle),Math.sin(angle));
    });
    const extended=polygon.length>4;
    const innerRadii=extended?Float32Array.from(outer,(_,i)=>{
      const angle=i*TAU/directions;
      return rayExit(polygon,cx,cy,Math.cos(angle),Math.sin(angle));
    }):null;
    const uvBounds=extended?lineBounds([...polygon.map(([x,y])=>{
      const den=m[6]*x+m[7]*y+m[8];
      return [(m[0]*x+m[1]*y+m[2])/den,(m[3]*x+m[4]*y+m[5])/den];
    }),[0,0],[1,1]]):{left:0,right:1,top:0,bottom:1};
    const guides=decorations.filter(edit=>edit.kind==='rim'&&edit.strength)
      .map(edit=>({...edit,intersect:cushionGuide(edit.path,edit.width/2)}));
    const protectedPixels=guides.length
      ? contourMask(decorations.filter(edit=>edit.kind==='protect').map(edit=>edit.path),width,height)
      : null;
    const profiles=guides.length ? Array.from(outer,(outside,i)=>{
      const angle=i*TAU/directions, dx=Math.cos(angle), dy=Math.sin(angle);
      const inside=innerRadii?.[i]??rayExit(points,cx,cy,dx,dy);
      let total=0, power=0, lighting=0;
      for (const guide of guides) {
        const hit=guide.intersect(cx,cy,dx,dy);
        if (!hit||hit.radius<=inside||hit.radius>=outside) continue;
        const t=clamp((hit.radius-inside)/(outside-inside),.25,.84);
        const weight=hit.weight*guide.strength;
        total+=weight;
        power+=weight*Math.log(.5)/Math.log(t);
        lighting+=weight*guide.lighting;
      }
      const divisor=Math.max(1,total);
      return {base:1-Math.min(1,total),power:total?power/total:2,light:lighting/divisor};
    }) : null;
    const meshProfile=cushionProfile(grips??[]);
    const gripProfile=grips?.some(grip=>grip.turn||grip.depth!==grip.originalDepth)
      ? Array.from(outer,(_,i)=>meshProfile(i*TAU/directions))
      : null;
    const innerCoordinates=gripProfile&&Array.from(outer,(_,i)=>{
      const angle=i*TAU/directions;
      const dx=Math.cos(angle), dy=Math.sin(angle);
      const inner=innerRadii?.[i]??rayExit(points,cx,cy,dx,dy);
      const x=cx+dx*inner, y=cy+dy*inner;
      const den=m[6]*x+m[7]*y+m[8];
      return [(m[0]*x+m[1]*y+m[2])/den,(m[3]*x+m[4]*y+m[5])/den];
    });
    const rows=contourRows(surface,width,height);
    for (let y=0;y<height;y++) {
      const row=rows[y], py=(y+.5)/height;
      for (let i=0;i+1<row.length;i+=2) {
        const start=Math.max(0,Math.ceil(row[i]-.5));
        const end=Math.min(width,Math.ceil(row[i+1]-.5));
        for (let x=start;x<end;x++) {
          const px=(x+.5)/width, dx=px-cx, dy=py-cy;
          const d=m[6]*px+m[7]*py+m[8];
          const hu=m[0]*px+m[1]*py+m[2], hv=m[3]*px+m[4]*py+m[5];
          let t=1, edge=0, profile=null, shiftedU, shiftedV;
          // Clip the ray in homogeneous coordinates at the four sides of the flat quad.
          if (hu<0) t=Math.min(t,u0/(u0-hu));
          if (hu>d) t=Math.min(t,(d0-u0)/(d0-u0+hu-d));
          if (hv<0) t=Math.min(t,v0/(v0-hv));
          if (hv>d) t=Math.min(t,(d0-v0)/(d0-v0+hv-d));
          let distance, angle, direction;
          if (extended||t<1) {
            distance=Math.hypot(dx,dy);
            angle=Math.atan2(dy,dx);
            const bin=Math.round(angle*directions/TAU);
            direction=(bin+directions)%directions;
            if (extended&&distance) {
              // Interpolate the boundary between the precomputed directions.
              const position=cushionAngle(angle)*directions/TAU;
              const left=Math.floor(position)%directions, fraction=position-Math.floor(position);
              const inner=innerRadii[left]+(innerRadii[(left+1)%directions]-innerRadii[left])*fraction;
              t=Math.min(1,inner/distance);
            }
          }
          if (!flatOnly&&t<1) {
            const endRadius=outer[direction];
            edge=clamp((1-t)*distance/Math.max(1e-8,endRadius-t*distance));
            if (!protectedPixels?.[y*width+x]) {
              profile=profiles?.[direction];
              if (gripProfile) {
                const {shift,turn}=gripProfile[direction];
                edge=cushionWarp(edge,shift);
                if (turn&&edge>0&&edge<1) {
                  const index=cushionAngle(angle-turn*cushionAngularWeight(edge))*directions/TAU;
                  const left=Math.floor(index)%directions, fraction=index-Math.floor(index);
                  const [rightU,rightV]=innerCoordinates[(left+1)%directions];
                  const [leftU,leftV]=innerCoordinates[left];
                  shiftedU=leftU+(rightU-leftU)*fraction;
                  shiftedV=leftV+(rightV-leftV)*fraction;
                }
              }
            }
          }
          if (flatOnly) t=1;
          const den=d0+(d-d0)*t;
          const u=clamp(((shiftedU??(u0+(hu-u0)*t)/den)-uvBounds.left)/(uvBounds.right-uvBounds.left));
          const v=clamp(((shiftedV??(v0+(hv-v0)*t)/den)-uvBounds.top)/(uvBounds.bottom-uvBounds.top));
          const baseBend=edge+(1-Math.sqrt(Math.max(0,1-edge*edge))-edge)*curvature;
          // Map the whole rim monotonically from the flat center to the outer seam.
          const bend=profile
            ? profile.base*baseBend+(1-profile.base)*edge**profile.power
            : baseBend;
          const scale=.7+.3*bend;
          const light=shade ? 1-.34*(curvature*(profile?.base??1)*edge*edge+(profile?.light??0)*bend*bend) : 1;
          const tx=.5+(u-.5)*scale, ty=.5+(v-.5)*scale;
          sample(input,data,(y*width+x)*4,sourceLeft+clamp(tx-motifX)*(sourceRight-sourceLeft),
            sourceTop+clamp(ty-motifY)*(sourceBottom-sourceTop),light);
        }
      }
    }
  }

  const faceColumns=[0,.29,.5,.71,1], faceRows=[0,.38,.55,.72,1];
  const faceLayout=faceRows.flatMap(v=>faceColumns.map(u=>[u,v]));
  const faceTexture=[0,.37,.53,.73,1].flatMap(v=>[0,.34,.5,.66,1].map(u=>[u,v]));
  const faceAnchors=[6,8,12,17];
  const faceLabels=['Linkes Auge','Rechtes Auge','Nasenspitze','Mundmitte'];
  const faceTriangles=faceRows.slice(1).flatMap((_,y)=>
    faceColumns.slice(1).flatMap((_,x)=>{
      const a=y*faceColumns.length+x, b=a+faceColumns.length;
      return [[a,a+1,b+1],[a,b+1,b]];
    }));

  function initialFaceFrame(path) {
    const {left,right,top,bottom}=lineBounds(path);
    return faceLayout.map(([u,v])=>[left+u*(right-left),top+v*(bottom-top)]);
  }

  function triangleArea(a,b,c) {
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  }

  function validFaceFrame(points) {
    return points.length===faceTexture.length&&faceTriangles.every(([a,b,c])=>
      triangleArea(points[a],points[b],points[c])>1e-7);
  }

  function renderFace(input,output,{path,points,eyes,lips,faceLight,cuts={}},reference) {
    if (path.length<3||!validFaceFrame(points)) return;
    const {width,height,data}=output;
    const mask=new Uint8Array(width*height);
    function fillContour(contour,value) {
      contourRows(contour,width,height).forEach((row,y)=>{
        for (let i=0;i+1<row.length;i+=2) {
          const left=clamp(Math.ceil(row[i]-.5),0,width), right=clamp(Math.ceil(row[i+1]-.5),0,width);
          if (right>left) mask.fill(value,y*width+left,y*width+right);
        }
      });
    }
    fillContour(path,1);
    const [leftEye,rightEye,,mouth]=faceAnchors.map(i=>points[i]);
    const eyeSpan=Math.hypot((leftEye[0]-rightEye[0])*width,(leftEye[1]-rightEye[1])*height);
    const holes=[];
    for (const [region,enabled,fallback] of [
      ['left',eyes,[leftEye,.29,.13]],['right',eyes,[rightEye,.29,.13]],['mouth',lips,[mouth,.47,.16]]
    ]) {
      if (!enabled) continue;
      if (cuts[region]) fillContour(cuts[region],0);
      else holes.push(fallback);
    }
    const axisX=(rightEye[0]-leftEye[0])*width/eyeSpan;
    const axisY=(rightEye[1]-leftEye[1])*height/eyeSpan;
    for (const [center,rx,ry] of holes) {
      const cx=center[0]*width, cy=center[1]*height;
      const radius=Math.ceil(eyeSpan*rx);
      for (let y=Math.max(0,Math.floor(cy-radius));y<Math.min(height,Math.ceil(cy+radius));y++) {
        for (let x=Math.max(0,Math.floor(cx-radius));x<Math.min(width,Math.ceil(cx+radius));x++) {
          const dx=x+.5-cx, dy=y+.5-cy;
          const u=(dx*axisX+dy*axisY)/(rx*eyeSpan), v=(-dx*axisY+dy*axisX)/(ry*eyeSpan);
          if (u*u+v*v<1) mask[y*width+x]=0;
        }
      }
    }
    const tone=reference?.data;
    for (const vertices of faceTriangles) {
      const [a,b,c]=vertices.map(i=>points[i]);
      const [uvA,uvB,uvC]=vertices.map(i=>faceTexture[i]);
      const area=triangleArea(a,b,c);
      const left=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])*width));
      const right=Math.min(width,Math.ceil(Math.max(a[0],b[0],c[0])*width));
      const top=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])*height));
      const bottom=Math.min(height,Math.ceil(Math.max(a[1],b[1],c[1])*height));
      for (let y=top;y<bottom;y++) {
        const py=(y+.5)/height;
        for (let x=left;x<right;x++) {
          const index=y*width+x;
          if (!mask[index]) continue;
          const px=(x+.5)/width;
          const wb=((px-a[0])*(c[1]-a[1])-(py-a[1])*(c[0]-a[0]))/area;
          const wc=((b[0]-a[0])*(py-a[1])-(b[1]-a[1])*(px-a[0]))/area;
          const wa=1-wb-wc;
          if (Math.min(wa,wb,wc)<-1e-8) continue;
          const k=index*4;
          const lum=tone&&tone[k+3]?(.2126*tone[k]+.7152*tone[k+1]+.0722*tone[k+2])/255:.5;
          const light=1+(lum-.5)*faceLight;
          sample(input,data,k,wa*uvA[0]+wb*uvB[0]+wc*uvC[0],
            wa*uvA[1]+wb*uvB[1]+wc*uvC[1],light);
        }
      }
    }
  }

  function contourMask(paths,width,height) {
    if (!paths.length) return null;
    const mask=new Uint8Array(width*height);
    for (const path of paths) {
      contourRows(path,width,height).forEach((row,y)=>{
        for (let i=0;i+1<row.length;i+=2) {
          const left=clamp(Math.ceil(row[i]-.5),0,width), right=clamp(Math.ceil(row[i+1]-.5),0,width);
          if (left<right) mask.fill(1,y*width+left,y*width+right);
        }
      });
    }
    return mask;
  }

  function applyFold(result,fold,protectedPixels) {
    if (!fold.strength) return;
    const {width,height,data}=result;
    const radius=Math.max(2,fold.width*Math.min(width,height)/2);
    const outline=lineBounds(fold.path);
    const x0=Math.max(0,Math.floor(outline.left*width-radius));
    const x1=Math.min(width,Math.ceil(outline.right*width+radius));
    const y0=Math.max(0,Math.floor(outline.top*height-radius));
    const y1=Math.min(height,Math.ceil(outline.bottom*height+radius));
    const stride=x1-x0, size=stride*(y1-y0);
    const radiusSquared=radius*radius;
    const nearest=new Float32Array(size).fill(Infinity);
    const dxField=new Float32Array(size), dyField=new Float32Array(size), relief=new Float32Array(size);
    const lighting=fold.lighting??.7;
    const flatLight=surfaceLight(0,0,1);
    for (let i=1;i<fold.path.length;i++) {
      const a=fold.path[i-1], b=fold.path[i];
      const ax=a[0]*width, ay=a[1]*height, bx=b[0]*width, by=b[1]*height;
      const vx=bx-ax, vy=by-ay, length=Math.hypot(vx,vy);
      if (length<.5) continue;
      const startX=Math.max(x0,Math.floor(Math.min(ax,bx)-radius));
      const endX=Math.min(x1,Math.ceil(Math.max(ax,bx)+radius));
      const startY=Math.max(y0,Math.floor(Math.min(ay,by)-radius));
      const endY=Math.min(y1,Math.ceil(Math.max(ay,by)+radius));
      for (let y=startY;y<endY;y++) {
        for (let x=startX;x<endX;x++) {
          const rx=x+.5-ax, ry=y+.5-ay;
          const along=clamp((rx*vx+ry*vy)/(length*length));
          const dx=rx-vx*along, dy=ry-vy*along;
          const distance=dx*dx+dy*dy, k=(y-y0)*stride+x-x0;
          if (distance>=radiusSquared||distance>=nearest[k]) continue;
          nearest[k]=distance;
          const falloff=1-distance/radiusSquared;
          const profile=falloff*falloff*fold.strength;
          const stretch=.42*profile;
          dxField[k]=dx*stretch;
          dyField[k]=dy*stretch;
          // Normal of the rounded height profile h = sign * depth * (1 - r²)^3.
          const slope=3.3*fold.sign*profile/radius;
          const nx=dx*slope, ny=dy*slope;
          const inverseLength=1/Math.hypot(nx,ny,1);
          relief[k]=1+lighting*(surfaceLight(nx*inverseLength,ny*inverseLength,inverseLength)/flatLight-1);
        }
      }
    }
    const input={width,height,data:new Uint8ClampedArray(data)};
    for (let y=y0;y<y1;y++) {
      for (let x=x0;x<x1;x++) {
        const k=(y-y0)*stride+x-x0, index=y*width+x;
        if (!data[index*4+3]||protectedPixels?.[index]||!Number.isFinite(nearest[k])) continue;
        const u=(x+.5+dxField[k])/width, v=(y+.5+dyField[k])/height;
        const offset=index*4;
        sample(input,data,offset,clamp(u),clamp(v),1+(relief[k]-1));
        // Keep the projection silhouette and existing transparent details.
        data[offset+3]=input.data[offset+3];
      }
    }
  }

  function detectCurtainFolds(path) {
    const length=512;
    const ordered=path[0][0]<=path[path.length-1][0]?path:[...path].reverse();
    const profile=edgeProfile(ordered,length,false);
    const start=profile.findIndex(Number.isFinite), end=profile.findLastIndex(Number.isFinite);
    if (start<0||end-start<12) return [];
    const span=end-start, window=Math.max(2,Math.round(span*.017));
    const wave=new Float32Array(length);
    for (let x=start;x<=end;x++) {
      let sum=0,count=0;
      for (let i=Math.max(start,x-window);i<=Math.min(end,x+window);i++) {
        if (Number.isFinite(profile[i])) {sum+=profile[i];count++;}
      }
      const baseline=profile[start]+(profile[end]-profile[start])*(x-start)/span;
      wave[x]=count?sum/count-baseline:0;
    }
    const neighborhood=Math.max(window+1,Math.round(span*.04));
    const candidates=[];
    for (let x=start+neighborhood;x<=end-neighborhood;x++) {
      const positive=wave[x]>=wave[x-1]&&wave[x]>wave[x+1];
      const negative=wave[x]<=wave[x-1]&&wave[x]<wave[x+1];
      if (!positive&&!negative) continue;
      const prominence=Math.min(Math.abs(wave[x]-wave[x-neighborhood]),Math.abs(wave[x]-wave[x+neighborhood]));
      if (prominence<.0015||!Number.isFinite(profile[x])) continue;
      const last=candidates[candidates.length-1];
      if (last&&x-last.x<neighborhood) {
        if (prominence>last.prominence) candidates[candidates.length-1]={x,prominence};
      } else candidates.push({x,prominence});
    }
    return candidates.map(({x})=>({x:(x+.5)/length,y:profile[x],points:null}));
  }

  function curtainCurve(points) {
    const last=points.length-1;
    const secants=points.slice(1).map(([x,y],i)=>(x-points[i][0])/(y-points[i][1]));
    const tangents=points.map((_,i)=>{
      if (i===0) return secants[0];
      if (i===last) return secants[last-1];
      const a=secants[i-1], b=secants[i];
      return a*b>0?2*a*b/(a+b):0;
    });
    return y=>{
      if (y<=points[0][1]) return points[0][0];
      if (y>=points[last][1]) return points[last][0];
      let i=0;
      while (y>points[i+1][1]) i++;
      const [x0,y0]=points[i], [x1,y1]=points[i+1];
      const span=y1-y0, t=(y-y0)/span;
      const t2=t*t, t3=t2*t;
      return clamp((2*t3-3*t2+1)*x0+(t3-2*t2+t)*span*tangents[i]
        +(-2*t3+3*t2)*x1+(t3-t2)*span*tangents[i+1],Math.min(x0,x1),Math.max(x0,x1));
    };
  }

  function curtainAutoX(edit,fold,y,limits) {
    const top=fold.y-(fold.y-Math.min(fold.y-.008,edit.top??0))*edit.rise;
    const v=clamp((fold.y-y)/(fold.y-top));
    const span=limits.right-limits.left;
    const relative=(fold.x-limits.left)/span;
    return fold.x+edit.sweep*span*.14*(Math.sin(Math.PI*v)+(relative-.5)*Math.sin(2*Math.PI*v));
  }

  function curtainMapping(edit,path,start,end,width,height) {
    const folds=edit.folds;
    if (!folds?.length) return null;
    const inputs=[start,...folds.map(fold=>fold.x*width-.5),end];
    const curves=folds.map(fold=>fold.points?curtainCurve(fold.points):null);
    const hemBounds=lineBounds(path);
    const rows=Array.from({length:height},(_,y)=>{
      const py=(y+.5)/height;
      return [start,...folds.map((fold,i)=>{
        const x=inputs[i+1];
        const target=(curves[i]?curves[i](py):curtainAutoX(edit,fold,py,hemBounds))*width-.5;
        return clamp(target,(inputs[i]+x)/2+.001,(x+inputs[i+2])/2-.001);
      }),end];
    });
    return (x,y)=>{
      const targets=rows[y];
      let lo=0, hi=targets.length-1;
      while (hi-lo>1) {
        const mid=(lo+hi)>>1;
        if (x<targets[mid]) hi=mid;
        else lo=mid;
      }
      return inputs[lo]+(x-targets[lo])/(targets[hi]-targets[lo])*(inputs[hi]-inputs[lo]);
    };
  }

  function applyCurtain(result,edit,protectedPixels) {
    const {width,height,data}=result;
    const path=edit.path[0][0]<=edit.path[edit.path.length-1][0]?edit.path:[...edit.path].reverse();
    const profile=edgeProfile(path,width,false);
    const start=profile.findIndex(Number.isFinite), end=profile.findLastIndex(Number.isFinite);
    if (start<0||end-start<3) return;
    const input={width,height,data:new Uint8ClampedArray(data)};
    const span=end-start, band=Math.max(2,Math.round(span*.07));
    const mapping=curtainMapping(edit,path,start,end,width,height);
    const smoothing=Math.max(1,Math.round(span*.012));
    const waves=new Float32Array(width), slopes=new Float32Array(width);
    const top=new Int32Array(width).fill(height), bottom=new Int32Array(width);
    for (let x=start;x<=end;x++) {
      let sum=0,count=0;
      for (let k=Math.max(start,x-smoothing);k<=Math.min(end,x+smoothing);k++) {
        if (Number.isFinite(profile[k])) {sum+=profile[k];count++;}
      }
      const baseline=profile[start]+(profile[end]-profile[start])*(x-start)/span;
      waves[x]=count?(sum/count-baseline)*height:0;
    }
    const slopeStep=Math.max(1,Math.round(span*.009));
    for (let x=start;x<=end;x++) {
      const lo=Math.max(start,x-slopeStep), hi=Math.min(end,x+slopeStep);
      slopes[x]=clamp((waves[hi]-waves[lo])/(hi-lo),-1.6,1.6);
      for (let y=0;y<height;y++) {
        if (!input.data[(y*width+x)*4+3]) continue;
        top[x]=Math.min(top[x],y);
        bottom[x]=y+1;
      }
    }
    const flatLight=surfaceLight(0,0,1);
    for (let x=start;x<=end;x++) {
      if (!Number.isFinite(profile[x])||bottom[x]<=top[x]) continue;
      const t=clamp(Math.min(x-start,end-x)/band);
      const side=t*t*(3-2*t);
      if (!side) continue;
      const sourceBottom=bottom[x], topEdge=top[x];
      const hem=clamp(sourceBottom+(profile[x]*height-sourceBottom)*side,topEdge+1,height);
      const anchor=Math.min(hem-1,sourceBottom-(sourceBottom-topEdge)*edit.rise);
      const relX=(x-start)/span;
      for (let y=Math.max(topEdge,Math.floor(anchor));y<Math.min(height,Math.max(sourceBottom,Math.ceil(hem)));y++) {
        const index=y*width+x;
        if (protectedPixels?.[index]) continue;
        const center=y+.5;
        if (center<anchor) continue;
        const k=index*4;
        if (center>=hem) {data[k+3]=0;continue;}
        const up=clamp((hem-center)/(hem-anchor));
        const influence=side*(edit.fade?1-up:1)*edit.strength;
        const lateral=side*(mapping?x-mapping(x,y)
          :edit.sweep*span*.14*(Math.sin(Math.PI*up)+(relX-.5)*Math.sin(2*Math.PI*up)));
        const lookup=clamp(Math.round(x-lateral),start,end);
        const slope=slopes[lookup]*influence;
        const sourceX=clamp(x-lateral*.32*edit.strength+waves[lookup]*slope*.55,start,end);
        const nearestX=Math.round(sourceX);
        const sourceTop=bottom[nearestX]>top[nearestX]?top[nearestX]:topEdge;
        const sourceEnd=bottom[nearestX]>top[nearestX]?bottom[nearestX]:sourceBottom;
        const sourceAnchor=clamp(anchor+sourceTop-topEdge,sourceTop,sourceEnd-1);
        const sourceY=sourceEnd-up*(sourceEnd-sourceAnchor);
        const normalizer=1/Math.hypot(slope,1);
        const lit=surfaceLight(-slope*normalizer,0,normalizer)/flatLight;
        data[k+3]=0;
        sample(input,data,k,(sourceX+.5)/width,clamp(sourceY/height),1+(lit-1)*edit.lighting);
      }
    }
  }

  function finishProjection(result,{decorations,referenceLight},reference) {
    const {width,height,data}=result;
    const maskFor=kind=>contourMask(decorations.filter(edit=>edit.kind===kind).map(edit=>edit.path),width,height);
    const protectedPixels=maskFor('protect');
    for (const edit of decorations) {
      if (edit.kind==='fold') applyFold(result,edit,protectedPixels);
      if (edit.kind==='curtain') applyCurtain(result,edit,protectedPixels);
    }
    const occlusion=maskFor('occlude');
    if (!occlusion&&!(reference&&referenceLight)) return;
    const guide=reference?.data;
    for (let i=0;i<width*height;i++) {
      const k=i*4;
      if (occlusion?.[i]) {data[k+3]=0;continue;}
      if (!data[k+3]||!guide?.[k+3]||!referenceLight) continue;
      const value=(.2126*guide[k]+.7152*guide[k+1]+.0722*guide[k+2])/255;
      const peak=Math.max(1,data[k],data[k+1],data[k+2]);
      const gain=Math.min(255/peak,1+(value-.5)*referenceLight);
      data[k]*=gain;
      data[k+1]*=gain;
      data[k+2]*=gain;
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

  function outlineSamples(path,width,height,contact,percentage) {
    const edges=[];
    let perimeter=0, anchor=0, nearest=36;
    for (let i=0;i<path.length;i++) {
      const start=path[i], end=path[(i+1)%path.length];
      const dx=(end[0]-start[0])*width, dy=(end[1]-start[1])*height;
      const length=Math.hypot(dx,dy);
      if (!length) continue;
      const x=(contact[0]-start[0])*width, y=(contact[1]-start[1])*height;
      const t=clamp((x*dx+y*dy)/(length*length));
      const distance=Math.hypot(x-dx*t,y-dy*t);
      if (distance<nearest) {
        nearest=distance;
        anchor=perimeter+length*t;
      }
      edges.push({start,end,length,position:perimeter});
      perimeter+=length;
    }
    if (nearest===36||!perimeter) return null;
    const radius=perimeter*percentage/200;
    // Add samples only near the grab point, while preserving all existing corners.
    const extra=Array.from({length:13},(_,i)=>
      (anchor+radius*(i-6)/6+perimeter)%perimeter).sort((a,b)=>a-b);
    const points=[], positions=[];
    let sample=0;
    for (const {start,end,length,position} of edges) {
      points.push(start);
      positions.push(position);
      while (sample<extra.length&&extra[sample]<position+length) {
        const distance=extra[sample++];
        const t=(distance-position)/length;
        if (t<1e-7||t>1-1e-7) continue;
        points.push(start.map((value,i)=>value+(end[i]-value)*t));
        positions.push(distance);
      }
    }
    return {points,positions,perimeter,anchor,radius};
  }

  function shiftedOutline(outline,dx,dy) {
    const {points,positions,perimeter,anchor,radius}=outline;
    return points.map((point,i)=>{
      const separation=Math.abs(positions[i]-anchor);
      const t=clamp(1-Math.min(separation,perimeter-separation)/radius);
      const weight=t*t*(3-2*t);
      return weight?[clamp(point[0]+dx*weight),clamp(point[1]+dy*weight)]:point;
    });
  }

  function simpleOutline(path) {
    const orientation=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
    for (let i=0;i<path.length;i++) {
      const a=path[i], b=path[(i+1)%path.length];
      for (let j=i+2;j<path.length;j++) {
        if (i===0&&j===path.length-1) continue;
        const c=path[j], d=path[(j+1)%path.length];
        if (Math.max(a[0],b[0])<Math.min(c[0],d[0])||Math.min(a[0],b[0])>Math.max(c[0],d[0])||
            Math.max(a[1],b[1])<Math.min(c[1],d[1])||Math.min(a[1],b[1])>Math.max(c[1],d[1])) continue;
        if (orientation(a,b,c)*orientation(a,b,d)<0&&orientation(c,d,a)*orientation(c,d,b)<0) return false;
      }
    }
    return true;
  }

  function cleanOutlineClosure(contour,width,height) {
    if (simpleOutline(contour)||contour.length<5) return contour;
    const start=contour[0], end=contour.at(-1);
    const distance=(a,b)=>Math.hypot((a[0]-b[0])*width,(a[1]-b[1])*height);
    const reach=Math.min(width,height)*.06;
    if (distance(start,end)>reach) return contour;
    const cross=(ax,ay,bx,by)=>ax*by-ay*bx;
    for (let i=0;i+3<contour.length&&distance(contour[i],start)<reach;i++) {
      const [ax,ay]=contour[i], [bx,by]=contour[i+1];
      for (let j=contour.length-2;j>i+1&&distance(contour[j+1],end)<reach;j--) {
        const [cx,cy]=contour[j], [dx,dy]=contour[j+1];
        const denominator=cross(bx-ax,by-ay,dx-cx,dy-cy);
        if (!denominator) continue;
        const t=cross(cx-ax,cy-ay,dx-cx,dy-cy)/denominator;
        const u=cross(cx-ax,cy-ay,bx-ax,by-ay)/denominator;
        if (t<=0||t>=1||u<=0||u>=1) continue;
        const intersection=[ax+t*(bx-ax),ay+t*(by-ay)];
        if (distance(intersection,start)>reach) continue;
        const joined=[intersection,...contour.slice(i+1,j+1)];
        if (simpleOutline(joined)) return joined;
      }
    }
    return contour;
  }

  function patternMesh(bounds, columns, rows) {
    const points=[], triangles=[], lines=[], edges=new Set();
    for(let y=0;y<=rows;y++) for(let x=0;x<=columns;x++){
      const index=points.length;
      points.push([bounds.left+(bounds.right-bounds.left)*x/columns,bounds.top+(bounds.bottom-bounds.top)*y/rows]);
      if(x===0||x===columns||y===0||y===rows) edges.add(index);
      if(x<columns) lines.push([index,index+1]);
      if(y<rows) lines.push([index,index+columns+1]);
      if(x<columns&&y<rows){
        const below=index+columns+1;
        triangles.push([index,index+1,below+1],[index,below+1,below]);
      }
    }
    const adjacent=points.map(()=>[]);
    for(const triangle of triangles) for(const index of triangle) adjacent[index].push(triangle);
    return {points,triangles,lines,edges,adjacent};
  }

  function patternArea(a,b,c) {
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  }

  function patternOutlineArea(path) {
    return path.reduce((total,[x,y],index)=>{
      const [nextX,nextY]=path[(index+1)%path.length];
      return total+x*nextY-y*nextX;
    },0)/2;
  }

  function openPattern(source,{width,height,behind,references,referenceChoice},apply) {
    const dialog=document.createElement('dialog');
    dialog.className='atelier-pattern';
    dialog.setAttribute('aria-label','Muster verformen');
    dialog.innerHTML=`
      <header><strong>Muster verformen</strong>
        <button type="button" class="secondary" data-close>Schließen</button>
        <button type="button" data-apply>Als Ebene übernehmen</button>
        <button type="button" class="secondary" data-save>Hülle als PNG</button></header>
      <div class="pattern-tools">
        <label>Gitter <select data-kind><option value="face">Gesicht</option><option value="body">Ganzer Körper</option></select></label>
        <label>Vorlage <select data-ref></select></label>
        <label>Werkzeug <select data-tool>
          <option value="outline">Außenkontur zeichnen</option><option value="mesh">Gitterpunkte ziehen</option>
          <option value="pin">Punkte fixieren / lösen</option><option value="cut">Aussparung zeichnen</option>
          <option value="pan">Ansicht verschieben</option></select></label>
        <button type="button" class="secondary" data-undo>Rückgängig</button>
        <label>Zoom <select data-zoom><option value="1">Einpassen</option><option value="1.5">150 %</option><option value="2">200 %</option><option value="3">300 %</option></select></label>
        <label><input type="checkbox" data-guide checked> Gitter zeigen</label>
      </div>
      <div class="pattern-viewport" data-view><canvas data-stage aria-label="Zeichenfläche für Kontur und Verformung"></canvas></div>
      <div class="pattern-controls">
        <label>Vorschau <input type="range" min="0" max="100" value="60" data-opacity></label>
        <label>Licht der Vorlage <input type="range" min="0" max="100" value="55" data-light></label>
        <label>Mustergröße <input type="range" min="100" max="260" value="115" data-scale></label>
        <label>Muster links/rechts <input type="range" min="-50" max="50" value="0" data-shift-x></label>
        <label>Muster oben/unten <input type="range" min="-50" max="50" value="0" data-shift-y></label>
      </div>
      <p data-hint role="status">Umfahre das Gesicht oder die ganze Figur mit dem Pencil oder Finger.</p>`;
    const get=name=>dialog.querySelector('[data-'+name+']');
    const stage=get('stage'), view=get('view'), ref=get('ref'), tool=get('tool');
    const ratio=Math.min(1,720/Math.max(width,height));
    const w=Math.max(1,Math.round(width*ratio)), h=Math.max(1,Math.round(height*ratio));
    stage.width=w;stage.height=h;
    const textureRatio=Math.min(1,1200/Math.max(source.width,source.height));
    const previewTexture=pixels(source,Math.max(1,Math.round(source.width*textureRatio)),Math.max(1,Math.round(source.height*textureRatio)));
    const fullBounds=motifBounds(previewTexture);
    if(behind) ref.add(new Option('Sichtbarer Aufbau darunter','scene'));
    references.forEach((item,index)=>ref.add(new Option(item.name,String(index))));
    ref.value=(references[referenceChoice]||(referenceChoice==='scene'&&behind))
      ? String(referenceChoice) : ref.options[0]?.value??'';
    const previewRef=canvas(w,h), output=canvas(w,h);
    const history=[];
    let outline=[], cuts=[], mesh=null, points=[], pins=new Set(), bounds=null;
    let gesture=null, frame=0, busy=false, previewLight=null, previewMask=null, downloadUrl=null;
    let kind=get('kind').value;
    const meshState=()=>({outline,cuts,mesh,points,pins,bounds,kind});
    const remember=()=>{history.push(meshState());if(history.length>30) history.shift();};
    function regenerate(){
      const box=lineBounds(outline);
      const dx=(box.right-box.left)*.09, dy=(box.bottom-box.top)*.09;
      bounds={left:clamp(box.left-dx),right:clamp(box.right+dx),top:clamp(box.top-dy),bottom:clamp(box.bottom+dy)};
      const body=kind==='body';
      mesh=patternMesh(bounds,body?8:6,body?12:7);
      points=mesh.points;
      pins=new Set(mesh.edges);
    }
    function drawReference(target){
      const ctx=target.getContext('2d',{willReadFrequently:true});
      ctx.clearRect(0,0,target.width,target.height);
      if(references[ref.value]) references[ref.value].draw(ctx,target.width,target.height);
      else if(behind) ctx.drawImage(behind,0,0,target.width,target.height);
      return ctx.getImageData(0,0,target.width,target.height);
    }
    function polygon(ctx,path,ww,hh){
      ctx.beginPath();
      path.forEach(([x,y],index)=>index?ctx.lineTo(x*ww,y*hh):ctx.moveTo(x*ww,y*hh));
    }
    function mask(ww,hh){
      const ctx=canvas(ww,hh).getContext('2d',{willReadFrequently:true});
      polygon(ctx,outline,ww,hh);ctx.fill();
      ctx.globalCompositeOperation='destination-out';
      for(const path of cuts){polygon(ctx,path,ww,hh);ctx.fill();}
      return ctx.getImageData(0,0,ww,hh).data;
    }
    function warp(target,input,light,alpha){
      const ctx=target.getContext('2d');
      const ww=target.width,hh=target.height;
      const image=ctx.createImageData(ww,hh);
      const material=fullBounds??{left:0,right:1,top:0,bottom:1};
      const spanU=material.right-material.left,spanV=material.bottom-material.top;
      const spanX=bounds.right-bounds.left,spanY=bounds.bottom-bounds.top;
      const targetAspect=spanX*ww/(spanY*hh), inputAspect=spanU*source.width/(spanV*source.height);
      const zoom=Number(get('scale').value)/100;
      const uScale=Math.min(1,targetAspect/inputAspect)/zoom, vScale=Math.min(1,inputAspect/targetAspect)/zoom;
      const uOffset=(1-uScale)/2*(1-Number(get('shift-x').value)/50);
      const vOffset=(1-vScale)/2*(1-Number(get('shift-y').value)/50);
      const uv=mesh.points.map(([x,y])=>[
        material.left+spanU*(uOffset+uScale*(x-bounds.left)/spanX),
        material.top+spanV*(vOffset+vScale*(y-bounds.top)/spanY)
      ]);
      const strength=Number(get('light').value)/100;
      for(const [a,b,c] of mesh.triangles){
        const A=points[a],B=points[b],C=points[c];
        const area=patternArea(A,B,C);
        const x0=Math.max(0,Math.floor(Math.min(A[0],B[0],C[0])*ww));
        const x1=Math.min(ww,Math.ceil(Math.max(A[0],B[0],C[0])*ww));
        const y0=Math.max(0,Math.floor(Math.min(A[1],B[1],C[1])*hh));
        const y1=Math.min(hh,Math.ceil(Math.max(A[1],B[1],C[1])*hh));
        for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++){
          const i=(y*ww+x)*4;
          if(!alpha[i+3]) continue;
          const px=(x+.5)/ww,py=(y+.5)/hh;
          const v=((px-A[0])*(C[1]-A[1])-(py-A[1])*(C[0]-A[0]))/area;
          const t=((B[0]-A[0])*(py-A[1])-(B[1]-A[1])*(px-A[0]))/area;
          const u=1-v-t;
          if(Math.min(u,v,t)<-1e-8) continue;
          const l=light?.[i+3]?(.2126*light[i]+.7152*light[i+1]+.0722*light[i+2])/255:.5;
          sample(input,image.data,i,uv[a][0]*u+uv[b][0]*v+uv[c][0]*t,uv[a][1]*u+uv[b][1]*v+uv[c][1]*t,1+strength*(l-.5)*1.25);
          image.data[i+3]*=alpha[i+3]/255;
        }
      }
      ctx.putImageData(image,0,0);
    }
    const ctx=stage.getContext('2d');
    function preview(){
      frame=0;
      ctx.clearRect(0,0,w,h);
      ctx.drawImage(previewRef,0,0);
      if(mesh){
        previewMask??=mask(w,h);
        warp(output,previewTexture,previewLight,previewMask);
        ctx.globalAlpha=Number(get('opacity').value)/100;
        ctx.drawImage(output,0,0);
        ctx.globalAlpha=1;
      }
      if(get('guide').checked){
        ctx.strokeStyle='#e7fffb';
        ctx.lineWidth=1.2;
        for(const path of [outline,...cuts]){
          if(path.length<3) continue;
          polygon(ctx,path,w,h);ctx.closePath();ctx.stroke();
        }
        if(mesh){
          ctx.beginPath();
          for(const [a,b] of mesh.lines){
            ctx.moveTo(points[a][0]*w,points[a][1]*h);
            ctx.lineTo(points[b][0]*w,points[b][1]*h);
          }
          ctx.stroke();
          points.forEach(([x,y],index)=>{
            ctx.beginPath();ctx.arc(x*w,y*h,pins.has(index)?3.8:3,0,TAU);
            ctx.fillStyle=pins.has(index)?'#ffc04f':'#006958';ctx.fill();ctx.stroke();
          });
        }
      }
      if(gesture?.path?.length){
        ctx.strokeStyle='#41ffc3';ctx.lineWidth=2;
        polygon(ctx,gesture.path,w,h);ctx.stroke();
        const [x,y]=gesture.path[0];
        ctx.beginPath();ctx.arc(x*w,y*h,5,0,TAU);ctx.stroke();
      }
    }
    function queue(){if(!frame) frame=requestAnimationFrame(preview);}
    function sync(){
      get('undo').disabled=busy||!history.length;
      get('apply').disabled=get('save').disabled=busy||!mesh;
      for(const name of ['mesh','pin','cut']) tool.querySelector('option[value="'+name+'"]').disabled=!mesh;
      stage.style.touchAction=tool.value==='pan'?'auto':'none';
      queue();
    }
    function resize(){
      const fit=Math.min(view.clientWidth/w,view.clientHeight/h);
      const zoom=Number(get('zoom').value);
      stage.style.width=Math.max(1,Math.floor(w*fit*zoom))+'px';
      stage.style.height=Math.max(1,Math.floor(h*fit*zoom))+'px';
    }
    function position(event){
      const box=stage.getBoundingClientRect();
      return [clamp((event.clientX-box.left)/box.width),clamp((event.clientY-box.top)/box.height)];
    }
    function near(point){
      let index=-1, distance=24;
      const box=stage.getBoundingClientRect();
      points.forEach(([x,y],i)=>{
        const d=Math.hypot((x-point[0])*box.width,(y-point[1])*box.height);
        if(d<distance){index=i;distance=d;}
      });
      return index;
    }
    stage.onpointerdown=event=>{
      if(busy||gesture||tool.value==='pan'||event.button!==0) return;
      const mode=tool.value,p=position(event);
      if(mode==='outline'||mode==='cut') gesture={id:event.pointerId,mode,path:[p]};
      else{
        const index=near(p);
        if(index<0||mesh.edges.has(index)) return;
        if(mode==='pin'){
          remember();pins=new Set(pins);
          if(pins.has(index)) pins.delete(index);else pins.add(index);
          sync();return;
        }
        if(pins.has(index)) return;
        gesture={id:event.pointerId,mode,index,initial:points,changed:false};
      }
      stage.setPointerCapture(event.pointerId);
      queue();
    };
    stage.onpointermove=event=>{
      if(gesture?.id!==event.pointerId) return;
      const p=position(event);
      if(gesture.path){
        const last=gesture.path.at(-1);
        if(Math.hypot((last[0]-p[0])*w,(last[1]-p[1])*h)>=2) gesture.path.push(p);
      }else{
        const index=gesture.index, next=points.slice();
        next[index]=p;
        if(mesh.adjacent[index].every(([a,b,c])=>patternArea(next[a],next[b],next[c])>.10*patternArea(mesh.points[a],mesh.points[b],mesh.points[c]))){
          points=next;gesture.changed=true;
        }
      }
      queue();
    };
    function finish(event,commit){
      if(gesture?.id!==event.pointerId) return;
      const g=gesture;gesture=null;
      if(g.path){
        if(commit&&g.path.length>=3&&Math.abs(patternOutlineArea(g.path))>0.00005){
          remember();
          if(g.mode==='outline'){
            outline=g.path;cuts=[];regenerate();tool.value='mesh';
            get('hint').textContent='Ziehe die grünen Punkte. Fixiere wichtige Stellen mit „Punkte fixieren / lösen“. Goldene Punkte bleiben fest.';
          }else cuts=[...cuts,g.path];
          previewMask=null;
        }else if(commit) get('hint').textContent='Die Kontur ist zu klein. Umfahre die gewünschte Fläche noch einmal.';
      }else if(!commit) points=g.initial;
      else if(g.changed){
        const adjusted=points;points=g.initial;remember();points=adjusted;
      }
      sync();
    }
    stage.onpointerup=event=>finish(event,true);
    stage.onpointercancel=stage.onlostpointercapture=event=>finish(event,false);
    get('undo').onclick=()=>{
      const saved=history.pop();
      if(!saved) return;
      ({outline,cuts,mesh,points,pins,bounds}=saved);
      get('kind').value=kind=saved.kind;
      if(!mesh) tool.value='outline';
      previewMask=null;sync();
    };
    get('kind').onchange=()=>{
      if(mesh) remember();
      kind=get('kind').value;
      if(mesh) regenerate();
      sync();
    };
    ref.onchange=()=>{previewLight=drawReference(previewRef).data;queue();};
    tool.onchange=sync;
    get('zoom').onchange=resize;
    for(const name of ['guide','opacity','light','scale','shift-x','shift-y']) get(name).oninput=queue;
    async function deliver(save){
      if(busy||!mesh||gesture) return;
      busy=true;sync();
      for(const control of dialog.querySelectorAll('button,select,input')) control.disabled=true;
      get('hint').textContent='Hülle in Originalgröße wird berechnet …';
      try{
        await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
        const result=canvas(width,height);
        const light=Number(get('light').value)?drawReference(canvas(width,height)).data:null;
        warp(result,pixels(source,source.width,source.height),light,mask(width,height));
        if(save){
          const blob=await new Promise(resolve=>result.toBlob(resolve,'image/png'));
          if(!blob) throw Error('Die PNG-Datei konnte nicht erstellt werden.');
          if(downloadUrl) URL.revokeObjectURL(downloadUrl);
          downloadUrl=URL.createObjectURL(blob);
          const link=document.createElement('a');
          link.href=downloadUrl;link.download='Atelier_Musterhuelle.png';dialog.append(link);link.click();link.remove();
          get('hint').textContent='Transparente PNG-Hülle erstellt.';
        }else{
          await apply(result,get('kind').value==='body'?'Körper mit Muster':'Gesicht mit Muster',null,false);
          dialog.close();
        }
      }catch(error){get('hint').textContent=error.message;}
      finally{
        busy=false;
        for(const control of dialog.querySelectorAll('button,select,input')) control.disabled=false;
        if(dialog.open) sync();
      }
    }
    get('save').onclick=()=>deliver(true);
    get('apply').onclick=()=>deliver(false);
    get('close').onclick=()=>{if(!busy) dialog.close();};
    const observer=new ResizeObserver(resize);
    dialog.addEventListener('cancel',event=>{if(busy) event.preventDefault();});
    dialog.addEventListener('close',()=>{
      observer.disconnect();cancelAnimationFrame(frame);
      if(downloadUrl) setTimeout(()=>URL.revokeObjectURL(downloadUrl),1000);
      dialog.remove();
    },{once:true});
    document.body.append(dialog);dialog.showModal();observer.observe(view);resize();
    previewLight=drawReference(previewRef).data;sync();
  }

  function open(source,{width=source.width,height=source.height,placed=source,behind=null,ahead=null,references=[],referenceChoice='scene',onReferenceChange,cushionEdit=null,startAdditionalRegion=false,includePlacedInRegion=true}={},apply) {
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
        <div class="projection-zoom" role="group" aria-label="Vorschau vergrößern">
          <button type="button" class="secondary" data-zoom-out aria-label="Verkleinern">−</button>
          <button type="button" class="secondary" data-zoom-reset aria-label="Ansicht einpassen">100 %</button>
          <button type="button" class="secondary" data-zoom-in aria-label="Vergrößern">+</button>
        </div>
        <button type="button" class="secondary" data-pattern-warp hidden>Muster verformen</button>
        <button type="button" class="secondary" data-settings-toggle aria-expanded="false" aria-controls="projection-settings">Einstellungen</button>
        <button type="button" class="secondary" data-next-region hidden>Weiteren Bereich belegen</button>
        <button type="button" class="secondary" data-close>Schließen</button>
        <button type="button" data-apply>Übernehmen</button></header>
      <div class="geometry-options projection-cushion-steps" data-cushion-steps hidden role="group" aria-label="Kissen bearbeiten">
        <button type="button" class="secondary" data-auto-cushion aria-pressed="false">Kissen erkennen</button>
        <button type="button" class="secondary" data-cushion-step="inner">Flache Mitte</button>
        <button type="button" class="secondary" data-cushion-step="flat-areas">Zusatzflächen</button>
        <button type="button" class="secondary" data-cushion-step="outline">Kontur zeichnen</button>
        <button type="button" class="secondary" data-cushion-step="outline-adjust">Kontur ziehen</button>
        <button type="button" class="secondary" data-cushion-step="mesh">Wölbungsgitter</button>
        <button type="button" class="secondary" data-cushion-step="rim">Wölbungslinien zeichnen</button>
      </div>
      <div class="geometry-options" data-outline-options hidden>
        <label data-outline-width-option>Ziehbereich <input type="range" min="1" max="10" value="3" data-outline-width>
          <output data-outline-width-value>3 %</output></label>
        <button type="button" class="secondary" data-close-outline>Kontur schließen</button>
        <button type="button" class="secondary" data-undo-outline>Letzten Schritt zurück</button>
        <button type="button" class="secondary" data-new-outline>Neu zeichnen</button>
      </div>
      <div class="geometry-options" data-middle-options hidden>
        <button type="button" class="secondary" data-add-middle aria-pressed="false">Randpunkt hinzufügen</button>
        <button type="button" class="secondary" data-remove-middle>Randpunkt löschen</button>
      </div>
      <div class="geometry-options" data-area-options hidden>
        <button type="button" class="secondary" data-add-area aria-pressed="false">Fläche hinzufügen</button>
        <button type="button" class="secondary" data-suggest-area>Fläche automatisch setzen</button>
        <button type="button" class="secondary" data-remove-area>Fläche löschen</button>
      </div>
      <div class="geometry-options" data-mesh-options hidden>
        <label><input type="checkbox" data-show-mesh checked> Gitter anzeigen</label>
        <button type="button" class="secondary" data-add-grip aria-pressed="false">Punkt hinzufügen</button>
        <button type="button" class="secondary" data-remove-grip>Punkt löschen</button>
        <button type="button" class="secondary" data-reset-mesh>Gitter zurücksetzen</button>
      </div>
      <div class="projection-workspace">
        <div class="geometry-viewport"><div class="geometry-image">
          <svg data-lines viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"></svg>
        </div></div>
        <div class="projection-settings" id="projection-settings" data-settings hidden>
          <div class="geometry-options">
            <label>Werkzeug <select data-mode>
              <option value="plane">Fläche</option><option value="sphere">Kugel</option>
              <option value="box">Kasten</option><option value="room">Zimmer</option>
              <option value="edge">Gezeichnete Kante</option></select></label>
            <label data-repeat-option>Muster <select data-pattern><option value="atlas">Über Kanten fortsetzen</option><option value="repeat">Je Fläche wiederholen</option></select></label>
            <label data-shade-option><input type="checkbox" data-shade checked> Räumliches Licht</label>
            <button type="button" class="secondary" data-reset>Zurücksetzen</button>
          </div>
          <p class="atelier-tool-hint">Fläche ist für eine ebene Form. Kugel folgt einer Rundung. Kasten und Zimmer teilen das Motiv auf mehrere Flächen. Bei „Gezeichnete Kante“ führst du das Motiv an einer eigenen Linie entlang.</p>
          <div class="geometry-options" data-reference-options hidden>
            <label>Zielebene als Vorlage <select data-reference>
              <option value="scene">Alle sichtbaren Ebenen</option>
              <option value="none">Keine</option>
            </select></label>
            <label>Motiv in Vorschau <input data-preview-opacity type="range" min="0" max="100" value="50">
              <output data-opacity-value>50 %</output></label>
          </div>
          <div class="projection-extra" data-sphere hidden>
            <label>Form <select data-sphere-shape><option value="round">Rund</option><option value="outline">Gezeichnete Silhouette</option><option value="cushion">Flache Mitte, gewölbte Ränder</option><option value="face">Gesicht mit Muster beziehen</option></select></label>
            <label data-size-option>Durchmesser <input data-size type="range" min="10" max="95" value="70"></label>
            <label data-cushion-edit-option>Bearbeiten <select data-cushion-edit>
              <option value="outline">Außenkontur zeichnen</option><option value="inner">Flache Mitte setzen</option><option value="rim">Wölbungslinien zeichnen</option><option value="mesh">Wölbungsgitter</option><option value="outline-adjust">Außenkontur ziehen</option><option value="flat-areas">Weitere flache Flächen</option>
            </select></label>
            <label data-yaw-option>Drehung <input data-yaw type="range" min="-180" max="180" value="0"></label>
            <label data-pitch-option>Neigung <input data-pitch type="range" min="-90" max="90" value="0"></label>
            <label data-curvature-option>Wölbung <input data-curvature type="range" min="0" max="100" value="100">
              <output data-curvature-value>100 %</output></label>
          </div>
          <div class="geometry-options" data-motif-position hidden>
            <label>Verschieben <select data-motif-scope>
              <option value="all">Gesamtes Motiv</option>
              <option value="0">Flache Mitte</option>
            </select></label>
            <label>Motiv links / rechts <input data-motif-x type="range" min="-25" max="25" step=".1" value="0">
              <output data-motif-x-value>0 %</output></label>
            <label>Motiv hoch / runter <input data-motif-y type="range" min="-25" max="25" step=".1" value="0">
              <output data-motif-y-value>0 %</output></label>
            <button type="button" class="secondary" data-center-motif>Motiv zentrieren</button>
          </div>
          <div class="geometry-options" data-material-options hidden>
            <label><input type="checkbox" data-material-edit> Bilder je Fläche</label>
            <label data-material-face-option hidden>Fläche <select data-material-face></select></label>
            <label data-material-source-option hidden>Bild aus Ebene <select data-material-source></select></label>
          </div>
          <div class="geometry-options">
            <label>Oberfläche <select data-decoration>
              <option value="">Geometrie einstellen</option>
              <option value="fold">Falte zeichnen</option>
              <option value="curtain">Gardinenfalten vom Saum</option>
              <option value="protect">Motiv vor Falten schützen</option>
              <option value="occlude">Vordergrund aussparen</option>
            </select></label>
            <label data-fold-kind-option hidden>Falte <select data-fold-kind>
              <option value="out">Wulst nach außen</option><option value="in">Falz nach innen</option>
            </select></label>
            <label data-fold-width-option hidden>Breite <input data-fold-width type="range" min="2" max="40" value="12"><output data-fold-width-value>12 %</output></label>
            <label data-fold-strength-option hidden>Tiefe <input data-fold-strength type="range" min="0" max="100" value="75"><output data-fold-strength-value>75 %</output></label>
            <label data-fold-light-option hidden>Licht an Falte <input data-fold-light type="range" min="0" max="100" value="70"><output data-fold-light-value>70 %</output></label>
            <label data-curtain-draw-option hidden>Bearbeiten <select data-curtain-draw>
              <option value="hem">Saumlinie</option><option value="guide">Falten einzeln</option>
            </select></label>
            <label data-curtain-fold-option hidden>Falte <select data-curtain-fold></select></label>
            <button type="button" class="secondary" data-curtain-clear-guide hidden>Faltenverlauf zurücksetzen</button>
            <label data-curtain-rise-option hidden>Höhe <input data-curtain-rise type="range" min="10" max="100" value="100"><output data-curtain-rise-value>100 %</output></label>
            <label data-curtain-sweep-option hidden>Schwung <input data-curtain-sweep type="range" min="-100" max="100" value="25"><output data-curtain-sweep-value>25 %</output></label>
            <label data-curtain-fade-option hidden><input type="checkbox" data-curtain-fade> Nach oben auslaufen</label>
            <label data-reference-light-option hidden>Licht und Schatten der Vorlage <input data-reference-light type="range" min="0" max="100" value="0"></label>
            <button type="button" class="secondary" data-decoration-undo hidden>Letzten Abschnitt zurück</button>
          </div>
          <div class="geometry-options" data-local-options hidden>
            <label><input type="checkbox" data-local-edit> Wölbungspunkte setzen</label>
            <label data-local-controls hidden>Punkt <select data-local-select></select></label>
            <label data-local-radius-option hidden>Radius <input data-local-radius type="range" min="2" max="60" value="18"><output data-local-radius-value>18 %</output></label>
            <label data-local-shape-option hidden>Form am Punkt <select data-local-shape>
              <option value="round">Rund</option><option value="pointed">Spitz</option>
            </select></label>
            <label data-local-amount-option hidden>Wölbung am Punkt <input data-local-amount type="range" min="0" max="100" value="0"><output data-local-amount-value>0 %</output></label>
            <button type="button" class="secondary" data-local-delete hidden>Punkt löschen</button>
          </div>
          <div class="geometry-options" data-face-options hidden>
            <label>Zeichnen <select data-face-cut>
              <option value="">Gesichtsform und Punkte</option><option value="left">Auge links im Bild</option>
              <option value="right">Auge rechts im Bild</option><option value="mouth">Mund</option>
            </select></label>
            <button type="button" class="secondary" data-cut-clear hidden>Gezeichnete Aussparung löschen</button>
            <label><input type="checkbox" data-face-eyes checked> Augen aussparen</label>
            <label><input type="checkbox" data-face-lips checked> Lippen aussparen</label>
            <label>Licht der Vorlage <input data-face-light type="range" min="0" max="100" value="55"></label>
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
        </div>
      </div>
      <p data-hint role="status"></p>`;
    const get=name=>dialog.querySelector('[data-'+name+']');
    const stage=dialog.querySelector('.geometry-image');
    const viewport=stage.parentElement;
    const display=canvas(w,h), overlay=canvas(w,h);
    const draftRatio=Math.min(1,420/Math.max(w,h));
    const draft=canvas(Math.max(1,Math.round(w*draftRatio)),Math.max(1,Math.round(h*draftRatio)));
    const draftContext=draft.getContext('2d');
    const joinedRatio=Math.min(1,360/Math.max(w,h));
    const joinedImage=canvas(Math.max(1,Math.round(w*joinedRatio)),Math.max(1,Math.round(h*joinedRatio)));
    const flatPreview=canvas(joinedImage.width,joinedImage.height);
    const flatPreviewContext=flatPreview.getContext('2d');
    let flatPreviewState=null;

    function sameFlatAreas(a,b) {
      return a?.points===b.points&&a.middle===b.middle&&a.flatAreas===b.flatAreas;
    }

    function getFlatPreview(settings,atlasContour) {
      if (sameFlatAreas(flatPreviewState,settings)&&flatPreviewState.atlasContour===atlasContour
        &&flatPreviewState.motifX===settings.motifX&&flatPreviewState.motifY===settings.motifY
        &&flatPreviewState.areaShifts===settings.areaShifts) return flatPreview;
      const output=flatPreviewContext.createImageData(flatPreview.width,flatPreview.height);
      const primary=settings.middle?.map(node=>node.point)??settings.points;
      const source=textureBounds??{left:0,top:0,right:1,bottom:1};
      const surfaces=[primary,...settings.flatAreas];
      if (surfaces.length===1) {
        renderCushion(texture,output,{...settings,path:[],shade:false,decorations:[],flatAreas:[]});
      } else {
        const bounds=lineBounds(atlasContour?.length>=3?atlasContour:surfaces.flat());
        const width=Math.max(1e-8,bounds.right-bounds.left), height=Math.max(1e-8,bounds.bottom-bounds.top);
        const textureLimits=[source.left,source.top,source.right,source.bottom];
        surfaces.forEach((area,i)=>{
          const [dx,dy]=settings.areaShifts[i]??[0,0];
          const sourceX=x=>source.left+((x-bounds.left)/width-settings.motifX-dx)*(source.right-source.left);
          const sourceY=y=>source.top+((y-bounds.top)/height-settings.motifY-dy)*(source.bottom-source.top);
          const {left,right,top,bottom}=lineBounds(area);
          const textureRect=[sourceX(left),sourceY(top),sourceX(right),sourceY(bottom)];
          if (i===0) {
            renderCushion(texture,output,{...settings,path:[],shade:false,decorations:[],flatAreas:[],
              previewTextureRect:textureRect,textureLimits});
          } else {
            renderSurfaces(texture,output,{mode:'plane',points:area,textureRect,textureLimits});
          }
        });
      }
      flatPreviewContext.putImageData(output,0,0);
      flatPreviewState={points:settings.points,middle:settings.middle,flatAreas:settings.flatAreas,atlasContour,motifX:settings.motifX,motifY:settings.motifY,areaShifts:settings.areaShifts};
      return flatPreview;
    }

    const joinedImageContext=joinedImage.getContext('2d');
    const joinedGridSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const joinedGridPath=document.createElementNS('http://www.w3.org/2000/svg','path');
    joinedGridSvg.setAttribute('viewBox','0 0 10000 10000');
    joinedGridSvg.setAttribute('preserveAspectRatio','none');
    joinedGridSvg.setAttribute('aria-hidden','true');
    joinedGridSvg.setAttribute('class','projection-joined-grid');
    joinedGridSvg.style.display='none';
    joinedGridPath.setAttribute('vector-effect','non-scaling-stroke');
    joinedGridSvg.append(joinedGridPath);
    stage.insertBefore(joinedGridSvg,get('lines'));
    let joinedFrame=0, joinedPending=null, joinedJob=null, joinedResult=null, joinedView=null;
    let joinedReference=null, joinedLight=null, edgeGridCache=null;

    function clearJoinedPreview() {
      if (joinedFrame) cancelAnimationFrame(joinedFrame);
      joinedFrame=0;joinedPending=null;joinedJob=null;joinedResult=null;joinedView=null;
      joinedGridSvg.style.display='none';
      edgeGridCache=null;
    }

    function drawJoinedPreview() {
      const view=joinedView;
      if (!view) return;
      displayContext.clearRect(0,0,w,h);
      if (view.underlay) displayContext.drawImage(view.underlay,0,0,w,h);
      const ready=sameFlatAreas(joinedResult?.settings,view.settings);
      displayContext.globalAlpha=view.opacity;
      displayContext.drawImage(ready?joinedImage:getFlatPreview(view.settings,view.settings.path),0,0,w,h);
      displayContext.globalAlpha=1;
      if (view.upper) displayContext.drawImage(view.upper,0,0,w,h);
      if (view.edgeGrid) joinedGridPath.setAttribute('d',view.edgeGrid);
      joinedGridSvg.style.clipPath=view.clipPath;
      joinedGridSvg.style.display=view.edgeGrid||(view.guide&&ready&&joinedResult?.grid)?'':'none';
    }

    function advanceJoinedPreview() {
      joinedFrame=0;
      try {
        if (!joinedJob&&joinedPending) {
          const {settings,light,guide}=joinedPending;
          joinedPending=null;
          const output=joinedImageContext.createImageData(joinedImage.width,joinedImage.height);
          const grid=guide?{width:output.width,height:output.height,
            u:new Float32Array(output.width*output.height).fill(NaN),
            v:new Float32Array(output.width*output.height)}:null;
          const rows=joinedRender(texture,output,{...settings,meshGuide:grid},textureBounds,10);
          joinedJob={rows,output,grid,settings,light};
        }
        if (!joinedJob) return;
        const deadline=performance.now()+7;
        let progress;
        do {progress=joinedJob.rows.next();} while (!progress.done&&performance.now()<deadline);
        if (progress.done) {
          const {output,grid,settings,light,tracing}=joinedJob;
          if (!tracing) {
            if (settings.decorations.length||settings.referenceLight) finishProjection(output,settings,light);
            joinedImageContext.putImageData(output,0,0);
            joinedResult={settings,grid:Boolean(joinedResult?.grid)&&sameFlatAreas(joinedResult?.settings,settings)};
            drawJoinedPreview();
          }
          if (grid&&!tracing) {
            joinedJob.rows=traceJoinedGrid(grid);
            joinedJob.tracing=true;
          } else {
            if (tracing) joinedGridPath.setAttribute('d',progress.value);
            joinedResult={settings,grid:Boolean(grid)};
            joinedJob=null;
            drawJoinedPreview();
          }
        }
      } catch(error) {
        joinedJob=null;
        joinedPending=null;
        get('hint').textContent='Die Vorschau konnte nicht berechnet werden. '+error.message;
      }
      if (joinedJob||joinedPending) joinedFrame=requestAnimationFrame(advanceJoinedPreview);
    }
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
      stage.style.setProperty('--projection-line-scale',String(1/zoom));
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
    const mode=get('mode'), applyButton=get('apply'), nextRegionButton=get('next-region');
    const settingsToggle=get('settings-toggle'), settingsPanel=get('settings');
    settingsToggle.onclick=()=>{
      settingsPanel.hidden=!settingsPanel.hidden;
      settingsToggle.setAttribute('aria-expanded',String(!settingsPanel.hidden));
    };
    let additionalRegion=false, regionPreview=null;
    let needsRegionFrame=false, manualRegionFrame=false;
    const cushionSteps=[...dialog.querySelectorAll('[data-cushion-step]')];
    const gestureListeners=new AbortController();
    const referenceSelect=get('reference'), opacity=get('preview-opacity');
    references.forEach((reference,index)=>{
      referenceSelect.add(new Option(reference.name,String(index)),referenceSelect.options.length-1);
    });
    referenceSelect.value=String(referenceChoice);
    referenceSelect.addEventListener('change',()=>{
      detectingCushion=false;
      onReferenceChange?.(referenceSelect.value);
    });
    get('reference-options').hidden=!references.length;
    let lastReference=null, referenceImage=null, lightSource=null, previewLight=null, draftLight=null;
    let points=layouts.plane.points, center=[.5,.5], path=[], alignmentLine=[], activePointer=null, frame=0, gestureFrame=0, busy=false;
    const inside=()=>mode.value==='edge'&&get('bend').value==='inside';
    const wrapped=()=>mode.value==='sphere'&&get('sphere-shape').value==='outline';
    const cushion=()=>mode.value==='sphere'&&get('sphere-shape').value==='cushion';
    const face=()=>mode.value==='sphere'&&get('sphere-shape').value==='face';
    const guidedShape=()=>cushion()||face();
    const drawGuidedShape=()=>guidedShape()&&get('cushion-edit').value==='outline';
    const handlePoints=()=>face()?faceAnchors.map(i=>points[i]):points;
    let zones=[], activeZone=-1, cuts={}, cutDraft=[];
    const canEditZones=()=>mode.value==='sphere'&&!guidedShape();
    const editZones=()=>canEditZones()&&get('local-edit').checked;
    const cutRegion=()=>face()?get('face-cut').value:'';
    function selectZone(index) {
      activeZone=index;
      const zone=zones[index];
      get('local-select').replaceChildren(...zones.map((_,i)=>new Option('Punkt '+(i+1),String(i))));
      if (zone) {
        get('local-select').value=String(index);
        get('local-radius').value=Math.round(zone.radius*100);
        get('local-amount').value=Math.round(zone.value*100);
        get('local-shape').value=zone.shape??'round';
      }
    }
    get('local-select').addEventListener('change',()=>{selectZone(Number(get('local-select').value));update();});
    function updateZone() {
      if (!zones[activeZone]) return;
      zones=zones.map((zone,i)=>i===activeZone?{...zone,
        radius:Number(get('local-radius').value)/100,value:Number(get('local-amount').value)/100,
        shape:get('local-shape').value}:zone);
      update();
    }
    get('local-radius').addEventListener('input',updateZone);
    get('local-amount').addEventListener('input',updateZone);
    get('local-shape').addEventListener('change',()=>{
      if (get('local-shape').value==='pointed'&&Number(get('local-amount').value)===0) {
        get('local-amount').value=70;
      }
      updateZone();
    });
    get('local-delete').onclick=()=>{
      zones=zones.filter((_,i)=>i!==activeZone);
      selectZone(Math.min(activeZone,zones.length-1));
      update();
    };
    get('cut-clear').onclick=()=>{
      const region=cutRegion();
      if (!region) return;
      delete cuts[region];
      update();
    };
    const sectionHistory=[];
    get('undo-section').onclick=()=>{
      if (busy||activePointer||!sectionHistory.length) return;
      path=sectionHistory.pop();
      update();
    };
    let outlineOpen=false;
    const outlineHistory=[];
    const outlineStartRadius=22;
    const distanceFromOutlineStart=([x,y])=>Math.hypot(
      (x-path[0][0])*fitWidth*zoom,(y-path[0][1])*fitHeight*zoom
    );
    const outlineDrawing=()=>cushion()&&get('cushion-edit').value==='outline';
    const outlinePulling=()=>cushion()&&get('cushion-edit').value==='outline-adjust';
    const rememberOutline=(entry={path,outlineOpen},restoreMiddle=null)=>{
      outlineHistory.push({path:entry.path,outlineOpen:entry.outlineOpen,restoreMiddle});
      if (outlineHistory.length>40) outlineHistory.shift();
    };
    function fitMiddleToOutline(contour) {
      const current=middlePolygon();
      if (polygonInsideContour(current,contour)) return;
      const origin=cushionCenter(points);
      const {left,right,top,bottom}=lineBounds(contour);
      const centered=[(left+right)/2,(top+bottom)/2];
      const rows=contourRows(contour,w,h);
      let widest=0, fallback=centered;
      rows.forEach((row,y)=>{
        for (let i=0;i+1<row.length;i+=2) {
          const spread=row[i+1]-row[i];
          if (spread>widest) {
            widest=spread;
            fallback=[(row[i]+row[i+1])/(2*w),(y+.5)/h];
          }
        }
      });
      const center=[origin,centered,fallback].find(point=>pointInContour(contour,...point));
      if (!center) return;
      for (const scale of [1,.85,.7,.55,.4,.27,.15,.08]) {
        const transform=([x,y])=>[center[0]+(x-origin[0])*scale,center[1]+(y-origin[1])*scale];
        const candidate=current.map(transform);
        if (!polygonInsideContour(candidate,contour)) continue;
        middle=middle?.map((node,i)=>({...node,point:candidate[i]}))??null;
        points=points.map(transform);
        return;
      }
    }
    function closeOutline(candidate=path,strokeStart=null) {
      if (!outlineOpen||candidate.length<3) return false;
      const start=candidate[0];
      let end=candidate.length;
      while (end>3&&Math.hypot((candidate[end-1][0]-start[0])*w,(candidate[end-1][1]-start[1])*h)<3) end--;
      const contour=cleanOutlineClosure(candidate.slice(0,end),w,h);
      if (!simpleOutline(contour)||!contourRows(contour,w,h).some(row=>row[1]-row[0]>=2)) {
        get('hint').textContent='Die Kontur kreuzt sich oder ist zu klein. Nimm den letzten Abschnitt zurück und zeichne ihn neu.';
        return false;
      }
      const previousMiddle={points,middle};
      if (!manualRegionFrame) fitMiddleToOutline(contour);
      needsRegionFrame=false;
      if (strokeStart&&path!==strokeStart.path) rememberOutline(strokeStart);
      rememberOutline({path,outlineOpen},points!==previousMiddle.points?previousMiddle:null);
      path=contour;
      outlineOpen=false;
      const valid=polygonInsideContour(middlePolygon(),path);
      get('cushion-edit').value=valid?'mesh':manualRegionFrame?'inner':'outline-adjust';
      get('show-mesh').checked=true;
      update();
      if (points!==previousMiddle.points) {
        get('hint').textContent='Die flache Mitte wurde an den Umriss angepasst. Du kannst sie über „Flache Mitte“ nachjustieren.';
      }
      return true;
    }
    get('close-outline').onclick=()=>{
      if (!busy&&!activePointer) closeOutline();
    };
    get('undo-outline').onclick=()=>{
      if (busy||activePointer||!outlineHistory.length) return;
      const previous=outlineHistory.pop();
      ({path,outlineOpen}=previous);
      if (previous.restoreMiddle) ({points,middle}=previous.restoreMiddle);
      get('cushion-edit').value=outlineOpen||path.length<3?'outline':'outline-adjust';
      update();
    };
    get('new-outline').onclick=()=>{
      if (busy||activePointer||!path.length) return;
      rememberOutline();
      path=[];
      outlineOpen=true;
      get('cushion-edit').value='outline';
      update();
    };
    let flatAreas=[], selectedArea=-1, addingArea=false, areaDraft=null;
    let motifShift=[0,0], areaShifts=[];
    const motifScope=get('motif-scope');
    const motifControls=[get('motif-x'),get('motif-y')];

    function setMotifShift(shift) {
      if (motifScope.value==='all') motifShift=shift;
      else {
        const next=areaShifts.slice();
        next[Number(motifScope.value)]=shift;
        areaShifts=next;
      }
    }

    function syncMotifControls() {
      if (motifScope.options.length!==flatAreas.length+2) {
        const previous=motifScope.value;
        motifScope.options.length=2;
        flatAreas.forEach((_,i)=>motifScope.add(new Option('Zusatzfläche '+(i+1),String(i+1))));
        motifScope.value=[...motifScope.options].some(option=>option.value===previous)?previous:'all';
      }
      const shift=(motifScope.value==='all'?motifShift:areaShifts[Number(motifScope.value)])??[0,0];
      motifControls.forEach((control,i)=>{control.value=100*shift[i];});
    }
    const areaEditing=()=>cushion()&&get('cushion-edit').value==='flat-areas';
    const allAreasInside=outline=>[middlePolygon(),...flatAreas].every(area=>polygonInsideContour(area,outline));
    const validAreaFrame=area=>area?.length===4&&validMiddle(area,cushionCenter(area));
    const fitsOtherAreas=(area,index)=>validAreaFrame(area)&&pointInContour(path,...cushionCenter(area))&&
      flatAreas.every((other,i)=>i===index||separateFlatAreas(area,other));
    const validNewArea=(area,index)=>fitsOtherAreas(area,index)&&separateFlatAreas(area,middlePolygon());

    function makeSpaceForArea(area) {
      if (!fitsOtherAreas(area,-1)) return false;
      const original=middlePolygon();
      if (separateFlatAreas(area,original)) return true;
      const bounds=lineBounds(area);
      const old=lineBounds(original);
      const gap=.004;
      const candidates=[
        {axis:0,anchor:old.left,limit:bounds.left-gap,edge:old.right},
        {axis:0,anchor:old.right,limit:bounds.right+gap,edge:old.left},
        {axis:1,anchor:old.top,limit:bounds.top-gap,edge:old.bottom},
        {axis:1,anchor:old.bottom,limit:bounds.bottom+gap,edge:old.top}
      ].map(candidate=>({...candidate,scale:(candidate.limit-candidate.anchor)/(candidate.edge-candidate.anchor)}))
        .filter(candidate=>candidate.scale>=.12&&candidate.scale<1)
        .sort((a,b)=>b.scale-a.scale);
      for (const {axis,anchor,scale} of candidates) {
        const transform=point=>point.map((value,i)=>i===axis?anchor+(value-anchor)*scale:value);
        const frame=points.map(transform), polygon=original.map(transform);
        if (!validCushionFrame(frame)||!polygonInsideContour(polygon,path)||
            !separateFlatAreas(polygon,area)||flatAreas.some(other=>!separateFlatAreas(polygon,other))) continue;
        points=frame;
        if (middle) middle=middle.map((node,i)=>({...node,point:polygon[i]}));
        return true;
      }
      return false;
    }

    function setAdditionalArea(area) {
      if (!area||!makeSpaceForArea(area)) return false;
      flatAreas=[...flatAreas,area];
      selectedArea=flatAreas.length-1;
      addingArea=false;
      get('show-mesh').checked=true;
      return true;
    }

    function areaAt([x,y],size) {
      const {left,right,top,bottom}=lineBounds(path);
      const dx=(right-left)*size/2, dy=(bottom-top)*size/2;
      return [[x-dx,y-dy],[x+dx,y-dy],[x+dx,y+dy],[x-dx,y+dy]];
    }

    function placeDrawnArea(area) {
      if (!area) return false;
      const center=cushionCenter(area);
      const {left,right,top,bottom}=lineBounds(area);
      // Keep the intended position and aspect ratio when the drag crosses a boundary.
      for (const scale of [1,.88,.75,.6,.45,.32,.22,.14]) {
        if (Math.min((right-left)*w,(bottom-top)*h)*scale<2) break;
        const candidate=area.map(vertex=>vertex.map((value,i)=>center[i]+(value-center[i])*scale));
        if (setAdditionalArea(candidate)) return true;
      }
      return false;
    }

    function setAreaAt(point) {
      return [.18,.12,.08,.04].some(size=>setAdditionalArea(areaAt(point,size)));
    }

    function moveAreaCorner(index,corner,point) {
      const area=flatAreas[index], origin=area[corner];
      const frameAt=amount=>area.map((vertex,i)=>i===corner
        ? origin.map((value,axis)=>value+(point[axis]-value)*amount)
        : vertex);
      let next=frameAt(1);
      if (!validNewArea(next,index)) {
        // An invalid frame from an older project can still be moved directly to a valid position.
        if (!validNewArea(area,index)) return;
        let low=0, high=1;
        next=area;
        for (let i=0;i<8;i++) {
          const amount=(low+high)/2, candidate=frameAt(amount);
          if (validNewArea(candidate,index)) {low=amount;next=candidate;}
          else high=amount;
        }
      }
      if (next!==area) flatAreas=flatAreas.map((frame,i)=>i===index?next:frame);
    }

    get('suggest-area').onclick=()=>{
      if (busy||activePointer||path.length<3||outlineOpen) return;
      detectingCushion=false;
      const {left,right,top,bottom}=lineBounds(path);
      const center=cushionCenter(points);
      const candidates=[];
      for (let row=1;row<=7;row++) {
        for (let col=1;col<=7;col++) {
          const point=[left+(right-left)*col/8,top+(bottom-top)*row/8];
          if (pointInContour(path,...point)) candidates.push(point);
        }
      }
      const distance=point=>Math.hypot((point[0]-center[0])*w,(point[1]-center[1])*h);
      candidates.sort((a,b)=>distance(b)-distance(a));
      const oldPoints=points;
      const success=[.28,.22,.16,.1,.06].some(size=>candidates.some(point=>setAdditionalArea(areaAt(point,size))));
      update();
      if (!success) get('hint').textContent='Innerhalb dieser Kontur ist kein Platz für eine weitere Fläche. Verkleinere die blaue Mitte oder korrigiere den Umriss.';
      else if (points!==oldPoints) get('hint').textContent='Zweite Fläche gesetzt. Die erste Fläche wurde angepasst. Du kannst nun die goldenen Eckpunkte ziehen.';
      else get('hint').textContent='Fläche gesetzt. Ziehe die goldenen Eckpunkte auf die gewünschte Stelle.';
    };
    get('add-area').onclick=()=>{
      if (busy||activePointer) return;
      detectingCushion=false;
      addingArea=!addingArea;
      update();
    };
    get('remove-area').onclick=()=>{
      if (busy||activePointer||selectedArea<0) return;
      detectingCushion=false;
      flatAreas=flatAreas.filter((_,i)=>i!==selectedArea);
      const shiftIndex=selectedArea+1;
      const nextShifts=areaShifts.slice();
      nextShifts.splice(shiftIndex,1);
      areaShifts=nextShifts;
      const scope=Number(motifScope.value);
      if (scope===shiftIndex) motifScope.value='all';
      else if (scope>shiftIndex) motifScope.value=String(scope-1);
      selectedArea=-1;
      update();
    };
    let middle=null, selectedMiddle=-1, addingMiddle=false;
    const middleEditing=()=>cushion()&&get('cushion-edit').value==='inner';
    const middleNodes=()=>middle??points.map((point,corner)=>({point,corner}));
    const middlePolygon=()=>middle?.map(node=>node.point)??points;
    get('add-middle').onclick=()=>{
      if (busy||activePointer) return;
      addingMiddle=!addingMiddle;
      update();
    };
    get('remove-middle').onclick=()=>{
      if (busy||activePointer||middle?.[selectedMiddle]?.corner!==null) return;
      const next=middle.filter((_,i)=>i!==selectedMiddle);
      if (!validMiddle(next.map(node=>node.point),cushionCenter(points))) return;
      middle=next.length>4?next:null;
      selectedMiddle=-1;
      update();
    };
    function insertMiddlePoint(contact,box) {
      const nodes=middleNodes();
      let nearest=null;
      for (let i=0;i<nodes.length;i++) {
        const a=nodes[i].point, b=nodes[(i+1)%nodes.length].point;
        const dx=(b[0]-a[0])*box.width, dy=(b[1]-a[1])*box.height;
        const t=clamp(((contact[0]-a[0])*box.width*dx+(contact[1]-a[1])*box.height*dy)/(dx*dx+dy*dy),.04,.96);
        const point=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
        const distance=Math.hypot((contact[0]-point[0])*box.width,(contact[1]-point[1])*box.height);
        if (!nearest||distance<nearest.distance) nearest={i:i+1,point,distance};
      }
      if (!nearest||nearest.distance>34) return -1;
      const next=[...nodes];
      next.splice(nearest.i,0,{point:nearest.point,corner:null});
      if (!validMiddle(next.map(node=>node.point),cushionCenter(points))) return -1;
      middle=next;
      addingMiddle=false;
      return nearest.i;
    }
    function moveMiddlePoint(index,point) {
      const nodes=middleNodes(), corner=nodes[index].corner;
      const frame=corner===null?points:points.map((old,i)=>i===corner?point:old);
      const next=nodes.map((node,i)=>i===index?{...node,point}:node);
      const polygon=next.map(node=>node.point), origin=cushionCenter(frame);
      if (!validCushionFrame(frame)||!validMiddle(polygon,origin)) return;
      if (flatAreas.length&&allAreasInside(path)&&flatAreas.every(validNewArea)&&
          (!polygonInsideContour(polygon,path)||flatAreas.some(area=>!separateFlatAreas(polygon,area)))) return;
      const inverse=window.AtelierGeometry.frameInverse(frame);
      const denominator=([x,y])=>inverse[6]*x+inverse[7]*y+inverse[8];
      const reference=denominator(origin);
      if (polygon.some(vertex=>denominator(vertex)/reference<.08)) return;
      points=frame;
      if (middle) middle=next;
    }
    let detectingCushion=false;
    get('auto-cushion').onclick=()=>{
      if (busy||activePointer) return;
      detectingCushion=!detectingCushion;
      update();
    };
    function detectCushionAt(point) {
      const choice=referenceSelect.value;
      const reference=references[choice];
      const maxSide=256, scale=Math.min(1,maxSide/Math.max(w,h));
      const small=canvas(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)));
      const context=small.getContext('2d',{willReadFrequently:true});
      if (choice==='scene'&&behind) context.drawImage(behind,0,0,small.width,small.height);
      else if (reference) reference.draw(context,small.width,small.height);
      else return;
      const contour=detectCushionContour(context.getImageData(0,0,small.width,small.height),point);
      const frame=contour&&detectedCushionFrame(contour,point);
      if (!frame||!quadInsideContour(frame,contour)) {
        update();
        get('hint').textContent='Kein klarer Kissenrand erkannt. Tippe näher zur Kissenmitte oder zeichne die Außenkontur.';
        return;
      }
      if (!outlineOpen&&path.length>=3) {
        if (!allAreasInside(contour)) {
          update();
          get('hint').textContent='Der erkannte Rand würde eine flache Fläche abschneiden. Brich die Erkennung ab oder tippe an eine andere Stelle.';
          return;
        }
        rememberOutline();
        path=contour;
        detectingCushion=false;
        update();
        return;
      }
      detectingCushion=false;
      needsRegionFrame=false;
      manualRegionFrame=false;
      outlineHistory.length=0;
      path=contour;
      outlineOpen=false;
      points=frame;
      middle=null;
      flatAreas=[];selectedArea=-1;addingArea=false;areaDraft=null;
      areaShifts=[];motifScope.value='all';
      selectedMiddle=-1;
      addingMiddle=false;
      grips=cushionGrips();
      selectedGrip=-1;
      addingGrip=false;
      decorations=decorations.filter(edit=>edit.kind!=='rim');
      get('show-mesh').checked=true;
      get('cushion-edit').value='mesh';
      update();
    }
    let grips=cushionGrips(), selectedGrip=-1, addingGrip=false;
    const meshHandles=[];
    const meshEditing=()=>cushion()&&get('cushion-edit').value==='mesh';
    const meshVisible=()=>meshEditing()&&get('show-mesh').checked;
    function gripPosition(grip) {
      const center=cushionCenter(points);
      const {dx,dy,inner,span}=cushionRay(path,middlePolygon(),center,grip.angle+grip.turn);
      return [center[0]+dx*(inner+span*grip.depth),center[1]+dy*(inner+span*grip.depth)];
    }
    function gripLocation(point) {
      const center=cushionCenter(points);
      const dx=point[0]-center[0], dy=point[1]-center[1];
      const angle=cushionAngle(Math.atan2(dy,dx));
      const {inner,span}=cushionRay(path,middlePolygon(),center,angle);
      if (span<=1e-8) return null;
      return {angle,depth:(Math.hypot(dx,dy)-inner)/span};
    }
    function moveGrip(index,point) {
      const location=gripLocation(point);
      if (!location) return;
      const grip=grips[index];
      const others=grips.filter((_,i)=>i!==index);
      const current=cushionAngle(grip.angle+grip.turn);
      const turn=cushionAngleDelta(location.angle,current);
      const gap=.012;
      const forward=Math.min(Math.PI,...others.map(other=>cushionAngle(other.angle+other.turn-current)));
      const backward=Math.min(Math.PI,...others.map(other=>cushionAngle(current-other.angle-other.turn)));
      const nextTurn=clamp(grip.turn+clamp(turn,Math.min(0,gap-backward),Math.max(0,forward-gap)),-Math.PI,Math.PI);
      const depth=clamp(location.depth,.06,.94);
      grips=grips.map((old,i)=>i===index?{...old,turn:nextTurn,depth}:old);
    }
    get('add-grip').onclick=()=>{
      if (busy||activePointer) return;
      addingGrip=!addingGrip;
      update();
    };
    get('remove-grip').onclick=()=>{
      if (busy||activePointer||selectedGrip<0) return;
      grips=grips.filter((_,i)=>i!==selectedGrip);
      selectedGrip=-1;
      update();
    };
    get('reset-mesh').onclick=()=>{
      if (busy||activePointer) return;
      grips=cushionGrips();
      selectedGrip=-1;
      addingGrip=false;
      update();
    };
    let decorations=[], decorationDraft=[], surfaceChoices=[];
    const previewMaterials=new Map();
    const rimEditing=()=>cushion()&&get('cushion-edit').value==='rim';
    const decorationMode=()=>rimEditing()?'rim':meshEditing()?'':get('decoration').value;
    const curtainIndex=()=>decorations.findLastIndex(edit=>edit.kind==='curtain');
    const curtainFoldSelect=get('curtain-fold');
    const curtainFolds=()=>decorations[curtainIndex()]?.folds??[];
    const editingCurtain=()=>decorationMode()==='curtain'&&get('curtain-draw').value==='guide'&&curtainFolds().length>0;
    const foldSelection=()=>Number(curtainFoldSelect.value);
    function foldPoints() {
      const edit=decorations[curtainIndex()], fold=edit?.folds?.[foldSelection()];
      if (!fold) return [];
      if (fold.points) return fold.points;
      const top=Math.max(0,Math.min(fold.y-.008,edit.top??0));
      const first=fold.y-(fold.y-top)*edit.rise, limits=lineBounds(edit.path);
      const selected=foldSelection(), folds=curtainFolds();
      const left=(fold.x+(folds[selected-1]?.x??limits.left))/2+.002;
      const right=(fold.x+(folds[selected+1]?.x??limits.right))/2-.002;
      return Array.from({length:5},(_,i)=>{
        const y=first+(fold.y-first)*i/4;
        return [clamp(curtainAutoX(edit,fold,y,limits),left,right),y];
      });
    }
    function setFoldPoints(points) {
      const index=curtainIndex(), selected=foldSelection();
      if (index<0||!curtainFolds()[selected]) return;
      decorations=decorations.map((edit,i)=>i===index?{...edit,
        folds:edit.folds.map((fold,j)=>j===selected?{...fold,points}:fold)}:edit);
    }
    function moveCurtainPoint(index,point) {
      const current=foldPoints(), folds=curtainFolds(), selected=foldSelection();
      if (index<0||index>=current.length-1) return;
      const edit=decorations[curtainIndex()], fold=folds[selected];
      const limits=lineBounds(edit.path);
      const left=(fold.x+(folds[selected-1]?.x??limits.left))/2+.002;
      const right=(fold.x+(folds[selected+1]?.x??limits.right))/2-.002;
      const gap=Math.min(.008,(current[current.length-1][1]-current[0][1])/8);
      const y=clamp(point[1],index?current[index-1][1]+gap:0,current[index+1][1]-gap);
      const x=clamp(point[0],left,right);
      if (Math.hypot(current[index][0]-x,current[index][1]-y)<.0001) return;
      setFoldPoints(current.map((old,i)=>i===index?[x,y]:old));
      update();
    }
    get('curtain-clear-guide').onclick=()=>{
      if (busy||activePointer) return;
      setFoldPoints(null);
      update();
    };
    const materialFace=get('material-face'), materialSource=get('material-source');
    materialSource.add(new Option('Gewähltes Motiv',''));
    references.forEach((reference,index)=>{
      if (reference.texture) materialSource.add(new Option(reference.name,String(index)));
    });
    function updateMaterials() {
      const names=surfaceNames[mode.value]||[];
      const visible=names.length>0&&materialSource.options.length>1;
      get('material-options').hidden=!visible;
      const editing=visible&&get('material-edit').checked;
      get('material-face-option').hidden=!editing;
      get('material-source-option').hidden=!editing;
      if (materialFace.options.length!==names.length) {
        materialFace.replaceChildren(...names.map((name,i)=>new Option(name,String(i))));
      }
      materialSource.value=surfaceChoices[Number(materialFace.value)]??'';
    }
    materialFace.addEventListener('change',update);
    materialSource.addEventListener('change',()=>{
      surfaceChoices[Number(materialFace.value)]=materialSource.value;
      update();
    });
    function foldControls() {
      return {
        width:Number(get('fold-width').value)/100,
        strength:Number(get('fold-strength').value)/100,
        lighting:Number(get('fold-light').value)/100,
        sign:get('fold-kind').value==='in'?-1:1,
        rise:Number(get('curtain-rise').value)/100,
        sweep:Number(get('curtain-sweep').value)/100,
        fade:get('curtain-fade').checked
      };
    }
    function editLastFold() {
      const kind=decorationMode();
      if (kind!=='fold'&&kind!=='curtain'&&kind!=='rim') return;
      const index=decorations.findLastIndex(edit=>edit.kind===kind);
      if (index<0||busy) return;
      decorations=decorations.map((edit,i)=>i===index?{...edit,...foldControls()}:edit);
    }
    get('fold-width').addEventListener('input',editLastFold);
    get('fold-strength').addEventListener('input',editLastFold);
    get('fold-light').addEventListener('input',editLastFold);
    get('curtain-rise').addEventListener('input',editLastFold);
    get('curtain-sweep').addEventListener('input',editLastFold);
    for (const control of ['fold-width','fold-strength','fold-kind','fold-light','curtain-rise','curtain-sweep','curtain-fade']) {
      get(control).addEventListener('change',editLastFold);
    }
    get('decoration-undo').onclick=()=>{
      if (busy||activePointer) return;
      decorations=decorations.slice(0,-1);
      update();
    };
    function surfaceInputs(full) {
      return surfaceChoices.map(choice=>{
        const reference=references[choice];
        if (!reference?.texture) return null;
        if (!full&&previewMaterials.has(choice)) return previewMaterials.get(choice);
        const source=reference.texture();
        const scale=full?1:Math.min(1,900/Math.max(source.width,source.height));
        const texture=pixels(source,Math.max(1,Math.round(source.width*scale)),
          Math.max(1,Math.round(source.height*scale)));
        if (!full) previewMaterials.set(choice,texture);
        return texture;
      });
    }
    const settings=()=>({
      mode:mode.value, points, center, decorations,
      referenceLight:Number(get('reference-light').value)/100,
      radius:+get('size').value/200,yaw:+get('yaw').value,pitch:+get('pitch').value,
      curvature:+get('curvature').value/100,
      motifX:motifShift[0],motifY:motifShift[1],areaShifts,
      repeat:get('pattern').value==='repeat',shade:get('shade').checked,
      path, grips, middle, flatAreas, inside:inside(), wrapped:wrapped(), cushion:cushion(), face:face(),
      zones, cuts, eyes:get('face-eyes').checked,lips:get('face-lips').checked,faceLight:+get('face-light').value/100,
      side:mode.value==='edge'&&!inside()?edgeSide(path,get('side').value,bounds,w,h):null,bend:get('bend').value==='bend',reach:+get('reach').value/100
    });

    function paint(target,chosen,input,placedPixels,inputBounds=textureBounds,faceReference=null,full=false) {
      const result=target.createImageData(target.canvas.width,target.canvas.height);
      if (chosen.face) renderFace(input,result,chosen,faceReference);
      else if (chosen.cushion) renderCushion(input,result,{...chosen,textureBounds:inputBounds});
      else if (chosen.wrapped) renderWrapped(input,result,chosen);
      else if (chosen.mode==='sphere') renderSphere(input,result,chosen);
      else if (chosen.inside) renderContour(input,result,chosen.path,inputBounds);
      else if (chosen.mode==='edge') renderEdge(placedPixels,result,chosen);
      else renderSurfaces(input,result,{...chosen,surfaceInputs:surfaceInputs(full)});
      if (chosen.decorations.length||chosen.referenceLight) finishProjection(result,chosen,faceReference);
      target.putImageData(result,0,0);
    }

    function queueGestureUpdate() {
      if (busy||gestureFrame) return;
      gestureFrame=requestAnimationFrame(()=>{
        gestureFrame=0;
        update();
      });
    }

    function update() {
      if (busy) return;
      if (gestureFrame) {
        cancelAnimationFrame(gestureFrame);
        gestureFrame=0;
      }
      const chosen=settings(), isEdge=chosen.mode==='edge', sphere=chosen.mode==='sphere';
      const faces=layouts[chosen.mode]?.faces || [];
      const decorating=Boolean(decorationMode());
      const align=!decorating&&faces.length>0&&get('align').checked;
      updateMaterials();
      get('fold-kind-option').hidden=decorationMode()!=='fold';
      get('fold-width-option').hidden=decorationMode()!=='fold'&&!rimEditing();
      get('fold-width-option').firstChild.textContent=rimEditing()?'Seitlicher Übergang ':'Breite ';
      get('fold-light-option').firstChild.textContent=rimEditing()?'Licht an Wölbung ':'Licht an Falte ';
      for (const control of ['fold-strength-option','fold-light-option']) {
        get(control).hidden=decorationMode()!=='fold'&&decorationMode()!=='curtain'&&!rimEditing();
      }
      for (const control of ['curtain-rise-option','curtain-sweep-option','curtain-fade-option','curtain-draw-option']) {
        get(control).hidden=decorationMode()!=='curtain';
      }
      const latestCurtain=decorations[curtainIndex()];
      const folds=latestCurtain?.folds??[];
      get('curtain-draw').options[1].disabled=!folds.length;
      if (!folds.length) get('curtain-draw').value='hem';
      get('curtain-draw').disabled=busy||Boolean(activePointer);
      const editingFold=editingCurtain();
      if (curtainFoldSelect.options.length!==folds.length) {
        curtainFoldSelect.replaceChildren(...folds.map((_,i)=>new Option('Falte '+(i+1),String(i))));
      }
      get('curtain-fold-option').hidden=!editingFold;
      curtainFoldSelect.disabled=busy||Boolean(activePointer);
      get('curtain-sweep').disabled=busy;
      get('curtain-clear-guide').hidden=!editingFold||!folds[foldSelection()]?.points;
      get('curtain-clear-guide').disabled=busy||Boolean(activePointer);
      get('curtain-rise-value').value=get('curtain-rise').value+' %';
      get('curtain-sweep-value').value=get('curtain-sweep').value+' %';
      get('fold-width-value').value=get('fold-width').value+' %';
      get('fold-strength-value').value=get('fold-strength').value+' %';
      get('fold-light-value').value=get('fold-light').value+' %';
      get('reference-light-option').hidden=!references.length;
      get('reference-light').disabled=busy||referenceSelect.value==='none';
      get('decoration').disabled=busy||Boolean(activePointer)||rimEditing();
      get('decoration-undo').hidden=!decorations.length;
      get('decoration-undo').disabled=busy||Boolean(activePointer);
      get('alignment').hidden=!faces.length;
      get('axis-option').hidden=!align||chosen.mode!=='plane';
      get('sphere').hidden=!sphere;
      get('size-option').hidden=chosen.wrapped||guidedShape();
      get('cushion-edit-option').hidden=!chosen.face;
      get('cushion-steps').hidden=!chosen.cushion;
      get('cushion-edit').options[1].disabled=points.length!==(chosen.face?faceTexture.length:4);
      get('cushion-edit').options[1].textContent=chosen.face?'Gesichtspunkte verschieben':'Flache Mitte setzen';
      get('cushion-edit').options[2].hidden=!chosen.cushion;
      get('cushion-edit').options[2].disabled=!chosen.cushion||path.length<3;
      get('cushion-edit').disabled=busy||Boolean(activePointer);
      get('face-options').hidden=!chosen.face;
      get('face-cut').disabled=path.length<3||Boolean(activePointer);
      get('cut-clear').hidden=!cuts[cutRegion()];
      get('local-options').hidden=!canEditZones();
      const showZone=editZones()&&activeZone>=0;
      for (const control of ['local-controls','local-radius-option','local-shape-option','local-amount-option','local-delete']) {
        get(control).hidden=!showZone;
      }
      get('local-radius-value').value=get('local-radius').value+' %';
      get('local-amount-value').value=get('local-amount').value+' %';
      get('curvature-option').hidden=chosen.face;
      get('motif-position').hidden=!chosen.cushion;
      syncMotifControls();
      for (const axis of ['x','y']) {
        get('motif-'+axis+'-value').value=get('motif-'+axis).value+' %';
      }
      get('yaw-option').hidden=guidedShape();
      get('pitch-option').hidden=guidedShape();
      get('curvature-value').value=get('curvature').value+' %';
      get('edge').hidden=!isEdge;
      get('repeat-option').hidden=faces.length<2;
      get('shade-option').hidden=isEdge||chosen.mode==='plane'||chosen.face;
      opacity.disabled=busy||referenceSelect.value==='none';
      get('opacity-value').value=(referenceSelect.value==='none' ? '100' : opacity.value)+' %';
      get('reach-option').hidden=!chosen.bend;
      get('side-option').hidden=chosen.inside;
      get('undo-section').disabled=busy||Boolean(activePointer)||!sectionHistory.length;
      get('line-style').disabled=busy||Boolean(activePointer?.draw);
      const validContour=(chosen.inside||chosen.wrapped)&&textureBounds&&path.length>=3&&contourRows(path,w,h)
        .some(row=>row.some((x,i)=>i%2===0&&row[i+1]-x>=2));
      const closedCushion=chosen.cushion&&!outlineOpen&&path.length>=3;
      // The joined renderer clips the projection to the outline. Its flat
      // frames are guides and may extend past the outline or meet at a seam.
      const validCushion=closedCushion&&validCushionFrame(points)&&(
        flatAreas.length
          ? validMiddle(middlePolygon(),cushionCenter(points))&&flatAreas.every(validAreaFrame)
          : polygonInsideContour(middlePolygon(),path)
      );
      nextRegionButton.hidden=!cushionEdit||additionalRegion;
      nextRegionButton.disabled=Boolean(activePointer);
      for (const button of cushionSteps) {
        const step=button.dataset.cushionStep;
        button.disabled=busy||(step==='rim'&&!closedCushion)||(step==='mesh'&&!(flatAreas.length?closedCushion:validCushion))||(step==='outline-adjust'&&(outlineOpen||path.length<3));
        button.setAttribute('aria-pressed',String(step===get('cushion-edit').value));
      }
      const autoAvailable=Boolean(references[referenceSelect.value]||(referenceSelect.value==='scene'&&behind));
      const autoPicking=chosen.cushion&&detectingCushion&&autoAvailable;
      const autoOnly=autoPicking&&(outlineOpen||path.length<3);
      get('auto-cushion').textContent=autoPicking?'Erkennung abbrechen':'Kissen erkennen';
      get('auto-cushion').disabled=busy||!autoAvailable||Boolean(activePointer);
      get('auto-cushion').setAttribute('aria-pressed',String(autoPicking));
      const showMesh=(flatAreas.length?closedCushion:validCushion)&&(meshEditing()||outlinePulling()||areaEditing())&&get('show-mesh').checked&&!autoOnly;
      const showGrips=showMesh&&meshEditing()&&!flatAreas.length;
      const showAreas=areaEditing()&&!autoOnly;
      get('area-options').hidden=!showAreas;
      get('add-area').disabled=busy||Boolean(activePointer);
      get('add-area').setAttribute('aria-pressed',String(addingArea&&showAreas));
      get('suggest-area').disabled=busy||Boolean(activePointer)||outlineOpen||path.length<3;
      get('remove-area').disabled=busy||Boolean(activePointer)||selectedArea<0;
      get('outline-options').hidden=autoOnly||(!outlineDrawing()&&!outlinePulling());
      get('outline-width-option').hidden=!outlinePulling();
      get('outline-width').disabled=busy||Boolean(activePointer);
      get('outline-width-value').value=get('outline-width').value+' %';
      get('close-outline').hidden=!outlineDrawing()||(!outlineOpen&&path.length>=3);
      get('close-outline').disabled=busy||Boolean(activePointer)||!outlineOpen||path.length<3;
      get('undo-outline').disabled=busy||Boolean(activePointer)||!outlineHistory.length;
      get('new-outline').disabled=busy||Boolean(activePointer)||!path.length;
      const showMiddle=middleEditing()&&!autoOnly&&!needsRegionFrame;
      get('middle-options').hidden=!showMiddle;
      get('add-middle').disabled=busy||Boolean(activePointer);
      get('add-middle').setAttribute('aria-pressed',String(addingMiddle&&showMiddle));
      get('remove-middle').disabled=busy||Boolean(activePointer)||middle?.[selectedMiddle]?.corner!==null;
      get('mesh-options').hidden=!meshEditing()&&!areaEditing()&&!(flatAreas.length&&(rimEditing()||middleEditing()));
      get('show-mesh').disabled=busy||Boolean(activePointer);
      for (const control of ['add-grip','remove-grip','reset-mesh']) get(control).hidden=Boolean(flatAreas.length)||areaEditing()||middleEditing();
      get('add-grip').disabled=busy||Boolean(activePointer)||!showMesh;
      get('add-grip').setAttribute('aria-pressed',String(addingGrip&&showMesh));
      get('remove-grip').disabled=busy||Boolean(activePointer)||!showMesh||selectedGrip<0;
      get('reset-mesh').disabled=busy||Boolean(activePointer);
      applyButton.disabled=busy||autoOnly||Boolean(activePointer?.middleFrame)||activePointer?.meshGrip!==undefined||activePointer?.middlePoint!==undefined||activePointer?.areaStart||activePointer?.areaCorner!==undefined||activePointer?.outlinePull||(chosen.face&&(!textureBounds||path.length<3||!validFaceFrame(points)))||(chosen.cushion&&!validCushion)||Boolean(activePointer?.draw||activePointer?.align||activePointer?.cut||activePointer?.decoration)||activePointer?.curtainPoint!==undefined||(chosen.wrapped&&!validContour)||(isEdge&&(chosen.inside?!validContour:!chosen.side));
      stage.classList.toggle('projection-drawing',autoPicking||isEdge||align||chosen.wrapped||drawGuidedShape()||outlinePulling()||Boolean(cutRegion())||editZones()||decorating);
      const lines=get('lines');
      lines.replaceChildren();
      function line(tag,coordinates,inner=false) {
        const element=document.createElementNS('http://www.w3.org/2000/svg',tag);
        element.setAttribute('points',coordinates.map(point=>point.join(',')).join(' '));
        if (inner) element.classList.add('projection-inner-frame');
        lines.append(element);
        return element;
      }
      if ((isEdge||chosen.wrapped||guidedShape())&&path.length&&(!meshEditing()||showMesh)) {
        const drawing=Boolean(activePointer?.draw);
        const closed=!drawing&&(!chosen.cushion||!outlineOpen)&&(chosen.inside||chosen.wrapped||guidedShape())&&path.length>=3;
        const edge=line(closed?'polygon':'polyline',drawing?path:chosen.path);
        if (outlinePulling()) edge.classList.add('projection-adjustable-outline');
      }
      if (chosen.cushion&&outlineOpen&&path.length&&!autoPicking) {
        const outlineMarker=([x,y],radius,style)=>{
          const marker=document.createElementNS('http://www.w3.org/2000/svg','ellipse');
          marker.setAttribute('cx',x);
          marker.setAttribute('cy',y);
          marker.setAttribute('rx',radius/(fitWidth*zoom));
          marker.setAttribute('ry',radius/(fitHeight*zoom));
          marker.setAttribute('class',style);
          lines.append(marker);
        };
        outlineMarker(path[0],outlineStartRadius,'projection-outline-start');
        outlineMarker(path.at(-1),5,'projection-outline-end');
      }
      if (align&&alignmentLine.length) line('polyline',alignmentLine);
      for (const edge of surfaceEdges(faces)) line('polyline',edge.map(i=>points[i]));
      if (decorating) {
        for (const edit of decorations.filter(item=>item.kind===decorationMode()&&item.kind!=='fold'&&item.kind!=='rim')) {
          line(edit.kind==='curtain'?'polyline':'polygon',edit.path,true);
        }
        if (editingFold) {
          const points=foldPoints(), curve=curtainCurve(points);
          const first=points[0][1], last=points[points.length-1][1];
          line('polyline',Array.from({length:65},(_,i)=>{
            const y=first+(last-first)*i/64;
            return [curve(y),y];
          }),true);
        }
        if (decorationDraft.length) line('polyline',decorationDraft,true);
      }
      if (chosen.cushion&&!drawGuidedShape()&&(!meshEditing()||showMesh)) {
        for (const edit of decorations) {
          if (edit.kind==='rim') line('polyline',edit.path).classList.add('projection-rim-guide');
        }
      }
      if (showMesh&&!flatAreas.length) {
        const center=cushionCenter(points), polygon=middlePolygon(), rays=120;
        const rings=Array.from({length:5},()=>[]);
        const profile=cushionProfile(grips);
        const boundaries=Array.from({length:rays},(_,i)=>cushionRay(path,polygon,center,i*TAU/rays));
        const pointAt=(angle,depth)=>{
          const index=cushionAngle(angle)*rays/TAU;
          const i=Math.floor(index)%rays, fraction=index-Math.floor(index);
          const a=boundaries[i], b=boundaries[(i+1)%rays];
          const near=a.inner+a.span*depth, far=b.inner+b.span*depth;
          const radius=near+(far-near)*fraction;
          return [center[0]+radius*Math.cos(angle),center[1]+radius*Math.sin(angle)];
        };
        for (let i=0;i<rays;i++) {
          const angle=i*TAU/rays, {shift}=profile(angle);
          rings.forEach((ring,j)=>ring.push(pointAt(angle,cushionWarp((j+1)/6,-shift))));
        }
        for (const ring of rings) line('polygon',ring).classList.add('projection-mesh-line');
        for (let i=0;i<24;i++) {
          const source=i*TAU/24;
          const coordinates=Array.from({length:13},(_,j)=>{
            const depth=j/12;
            const weight=cushionAngularWeight(depth);
            let low=source-Math.PI, high=source+Math.PI;
            for (let iteration=0;iteration<13;iteration++) {
              const angle=(low+high)/2;
              if (angle-profile(angle).turn*weight<source) low=angle;
              else high=angle;
            }
            const angle=(low+high)/2;
            return pointAt(angle,cushionWarp(depth,-profile(angle).shift));
          });
          line('polyline',coordinates).classList.add('projection-mesh-line');
        }
      }
      if (chosen.cushion&&!outlineOpen&&(!meshEditing()||showMesh)) {
        flatAreas.forEach((area,i)=>line('polygon',area).classList.add(i===selectedArea&&showAreas?'projection-flat-selected':'projection-flat-area'));
        if (areaDraft) line('polygon',areaDraft).classList.add('projection-flat-selected');
      }
      if (chosen.cushion&&motifScope.value!=='all'&&!outlineOpen) {
        const area=motifScope.value==='0'?middlePolygon():flatAreas[Number(motifScope.value)-1];
        if (area?.length) line('polygon',area).classList.add('projection-flat-selected');
      }
      const editableMiddle=showMiddle?middleNodes():showAreas?(flatAreas[selectedArea]??[]).map(point=>({point})):[];
      while (meshHandles.length<Math.max(grips.length,editableMiddle.length)) {
        const index=meshHandles.length;
        const button=document.createElement('button');
        button.type='button';
        button.className='geometry-handle projection-mesh-grip';
        button.addEventListener('click',()=>{
          if (busy) return;
          if (areaEditing()) return;
          if (middleEditing()) {
            if (addingMiddle) return;
            selectedMiddle=index;
          } else {
            if (addingGrip||!meshVisible()) return;
            selectedGrip=index;
          }
          update();
        });
        button.addEventListener('keydown',event=>{
          if ((!meshVisible()&&!middleEditing())||busy||activePointer) return;
          const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
          if (!delta) return;
          event.preventDefault();
          const box=stage.getBoundingClientRect();
          if (middleEditing()) {
            selectedMiddle=index;
            const point=middleNodes()[index].point;
            moveMiddlePoint(index,point.map((value,i)=>clamp(value+delta[i]*4/(i?box.height:box.width))));
          } else {
            selectedGrip=index;
            const point=gripPosition(grips[index]);
            moveGrip(index,[point[0]+delta[0]*4/box.width,point[1]+delta[1]*4/box.height]);
          }
          update();
        });
        stage.append(button);
        meshHandles.push(button);
      }
      meshHandles.forEach((button,index)=>{
        const middleNode=editableMiddle[index];
        button.hidden=!middleNode&&(!showGrips||index>=grips.length);
        if (button.hidden) return;
        const [x,y]=middleNode?middleNode.point:gripPosition(grips[index]);
        button.style.left=x*100+'%';
        button.style.top=y*100+'%';
        button.disabled=busy;
        button.setAttribute('aria-label',(middleNode?'Randpunkt ':'Wölbungspunkt ')+(index+1));
        button.setAttribute('aria-pressed',String(!showAreas&&index===(middleNode?selectedMiddle:selectedGrip)));
      });
      if (chosen.face) {
        const region=cutRegion();
        const contour=activePointer?.cut?cutDraft:cuts[region];
        if (contour?.length) line(activePointer?.cut?'polyline':'polygon',contour,true);
      }
      if (editZones()) zones.forEach((zone,i)=>{
        const marker=document.createElementNS('http://www.w3.org/2000/svg','ellipse');
        const radius=i===activeZone?zone.radius*Math.min(width,height):0;
        marker.setAttribute('cx',zone.x);
        marker.setAttribute('cy',zone.y);
        marker.setAttribute('rx',radius?radius/width:5/(fitWidth*zoom));
        marker.setAttribute('ry',radius?radius/height:5/(fitHeight*zoom));
        marker.setAttribute('class','projection-zone');
        lines.append(marker);
        if (i===activeZone) {
          const centerMark=marker.cloneNode();
          centerMark.setAttribute('rx',5/(fitWidth*zoom));
          centerMark.setAttribute('ry',5/(fitHeight*zoom));
          lines.append(centerMark);
        }
      });
      if (chosen.cushion&&(!needsRegionFrame||activePointer?.middleFrame)&&!drawGuidedShape()&&(!meshEditing()||showMesh)&&points.length===4) line('polygon',middlePolygon(),true);
      handles.forEach((handle,i)=>{
        const point=(meshEditing()||middleEditing()||outlinePulling()||areaEditing())?null:editingFold?foldPoints().slice(0,-1)[i]:decorating||editZones()||cutRegion()?null:guidedShape()?(!drawGuidedShape()?handlePoints()[i]:null):sphere?(i===0&&!chosen.wrapped?center:null):faces.length&&!align?points[i]:null;
        handle.hidden=!point;
        if (!point) return;
        handle.setAttribute('aria-label',editingFold?'Faltenpunkt '+(i+1)+' verschieben':chosen.face?faceLabels[i]+' verschieben':sphere&&!chosen.cushion?'Kugelmittelpunkt verschieben':'Ecke '+(i+1)+' verschieben');
        handle.style.left=point[0]*100+'%';
        handle.style.top=point[1]*100+'%';
      });
      if (!busy) get('hint').textContent=autoPicking
        ? autoOnly?'Tippe ungefähr in die Mitte des Kissens auf der Vorlage.'
          :'Tippe zum erneuten Erkennen in die Mitte oder beende den Modus mit „Erkennung abbrechen“.'
        : middleEditing()&&needsRegionFrame
        ? 'Ziehe auf dem Sofa die flache Mitte auf. Zeichne danach die Außenkontur.'
        : middleEditing()&&!addingMiddle
        ? 'Ziehe die blaue Fläche innen zum Verschieben oder an den Punkten zum Anpassen. Zeichne dann die Kontur.'
        : chosen.cushion&&!autoAvailable&&path.length<3
        ? 'Wähle für die automatische Erkennung ein Foto als Zielebene oder zeichne die Außenkontur.'
        : closedCushion&&!validCushion
        ? flatAreas.length?'Die flache Mitte oder eine Zusatzfläche ist verzogen. Ziehe ihre Eckpunkte so, dass sich die Seiten nicht kreuzen.'
          :'Schiebe die blaue Mitte in die Außenkontur.'
        : decorating
        ? rimEditing()?chosen.flatAreas.length?'Zeichne Bögen am Rand oder im Übergang zwischen den flachen Flächen.':'Zeichne einen Bogen zwischen flacher Mitte und Außenkontur. Der Rand rundet sich dort nach unten.'
          : decorationMode()==='fold'?'Zeichne den Verlauf der Falte. Breite, Tiefe und Licht ändern danach die letzte Falte in der Vorschau.'
          : decorationMode()==='curtain'?editingFold
            ? 'Wähle eine Falte und verschiebe ihre Punkte. Der Ansatz am Saum bleibt fest.'
            : 'Zeichne den gewellten Saum. Unter Falten einzeln kannst du den Verlauf jeder Falte anpassen.'
          : decorationMode()==='protect'?'Umrunde den Bereich, der beim Falten seine Form behalten soll.'
          : 'Umrunde den Bereich, in dem die Vorlage vor dem Motiv sichtbar bleiben soll.'
        : areaEditing()?addingArea?'Ziehe innerhalb der Kontur ein Rechteck auf oder tippe für eine kleine Fläche.':'Tippe auf „Fläche hinzufügen“ oder wähle eine vorhandene Fläche, um ihre Ecken zu verschieben.'
        : meshEditing()&&flatAreas.length?'Wölbungslinien formen das Motiv und das Gitter auch zwischen den flachen Flächen.'
        : meshEditing()?showMesh?addingGrip?'Tippe zwischen flacher Mitte und Außenkontur, um einen Punkt zu setzen.':'Ziehe einen Punkt in die gewünschte Richtung. Wähle einen Punkt aus, um ihn zu löschen.':'Blende das Gitter ein, um die Wölbung zu formen.'
        : isEdge
        ? chosen.inside
          ? 'Umrunde die Fläche. Nach dem Absetzen kannst du freihändig oder mit einer geraden Linie weiterzeichnen.'
          : chosen.side
          ? 'Motivseite: '+({left:'links',right:'rechts',top:'oben',bottom:'unten'}[chosen.side])+'. Setze zum Weiterzeichnen wieder an.'
          : 'Zeichne die Kante freihändig oder mit geraden Abschnitten. Du kannst zwischendurch absetzen.'
        : cutRegion()?'Umrunde die Aussparung in einem Zug. Zeichne erneut, um sie zu ersetzen.'
        : editZones()?'Tippe auf die Fläche, um einen Punkt zu setzen. Wölbung 0 % hält die Stelle flach.'
        : chosen.face?drawGuidedShape()
          ? 'Zeichne den Gesichtsumriss in einem Zug.'
          : 'Setze die vier Punkte von links nach rechts auf die Augen sowie auf Nasenspitze und Mundmitte.'
        : chosen.cushion?outlineDrawing()
          ? outlineOpen||path.length<3
            ? 'Setze am gelben Punkt weiter an. Sobald du den grünen Startkreis erreichst, schließt sich die Kontur.'
            : 'Ziehe die vorhandene Kontur oder beginne mit „Neu zeichnen“.'
          : outlinePulling()?validCushion
            ? 'Setze direkt auf die Kontur und ziehe sie nach innen oder außen.'
            : 'Ziehe die Außenkontur um die blaue Mitte herum oder passe die flache Mitte an.'
          : addingMiddle?'Tippe auf die blaue Linie, um einen Randpunkt einzufügen.'
          : path.length<3?'Passe den blauen Rand an die flache Mitte an. Zeichne danach die Außenkontur.'
          : validCushion?'Passe die Mitte an oder öffne das Wölbungsgitter.':'Schiebe den blauen Rand innerhalb der Außenkontur.'
        : chosen.wrapped?'Zeichne den Umriss in einem Zug. Mit zwei Fingern kannst du die Vorschau zoomen und verschieben.'
        : sphere?'Ziehe einen Kreis auf oder verschiebe den Mittelpunkt. Drehung und Neigung ändern den sichtbaren Ausschnitt.':align?'Ziehe vom Anfang bis zum Ende der gewünschten Kante. Atelier richtet die passende Kante an der Linie aus.':'Ziehe die Eckpunkte auf die gewünschte Fläche.';
      if (frame) return;
      frame=requestAnimationFrame(()=>{
        frame=0;
        const current=settings();
        const choice=references.length||regionPreview?referenceSelect.value:'none';
        const reference=references[choice];
        if (reference!==lastReference) {
          referenceImage=null;
          if (reference) {
            referenceImage=canvas(w,h);
            reference.draw(referenceImage.getContext('2d'),w,h);
          }
          lastReference=reference;
        }
        const underlay=choice==='scene'?(regionPreview??behind):referenceImage;
        const upperReference=choice==='scene'?ahead:null;
        if (current.cushion&&current.flatAreas.length&&!outlineOpen&&current.path.length>=3&&validCushionFrame(current.points)) {
          const guide=get('show-mesh').checked;
          const liveGuide=rimEditing()&&decorationDraft.length>2
            ? {kind:'rim',path:decorationDraft,...foldControls()}:null;
          const settings=liveGuide?{...current,decorations:[...current.decorations,liveGuide]}:current;
          const light=current.referenceLight?underlay:null;
          if (light!==joinedReference) {
            joinedReference=light;
            joinedLight=light?pixels(light,joinedImage.width,joinedImage.height):null;
          }
          if (guide&&(!sameFlatAreas(edgeGridCache?.settings,settings)||
            edgeGridCache.settings.path!==settings.path||edgeGridCache.settings.decorations!==settings.decorations)) {
            const grid=edgeJoinedGrid(settings,w,h);
            const clip=grid?'polygon('+settings.path.map(([x,y])=>(x*100)+'% '+(y*100)+'%').join(',')+')':'';
            edgeGridCache={settings,grid,clip};
          }
          const edgeGrid=guide?edgeGridCache.grid:'';
          const clipPath=guide?edgeGridCache.clip:'';
          if (!edgeGrid&&joinedView?.edgeGrid) joinedGridPath.removeAttribute('d');
          joinedView={settings,underlay,upper:upperReference,guide,edgeGrid,clipPath,opacity:choice==='none'?1:Number(opacity.value)/100};
          if (liveGuide&&joinedJob?.tracing) joinedJob=null;
          joinedPending={settings,light:joinedLight,guide:guide&&!edgeGrid};
          drawJoinedPreview();
          if (!joinedFrame) joinedFrame=requestAnimationFrame(advanceJoinedPreview);
          return;
        }
        clearJoinedPreview();
        displayContext.clearRect(0,0,w,h);
        if (underlay) displayContext.drawImage(underlay,0,0,w,h);
        const inFlatPreview=current.cushion&&(outlineOpen||current.path.length<3||
          !polygonInsideContour(middlePolygon(),current.path));
        if (inFlatPreview) {
          displayContext.globalAlpha=choice==='none'?1:Number(opacity.value)/100;
          if (!needsRegionFrame||activePointer?.middleFrame) displayContext.drawImage(getFlatPreview(current,null),0,0,w,h);
          displayContext.globalAlpha=1;
        } else if (activePointer?.draw||activePointer?.align||activePointer?.cut||cutRegion()||(activePointer?.decoration==='occlude')) {
          if (!underlay&&!upperReference) displayContext.drawImage(placed,0,0,w,h);
        } else {
          const useDraft=current.cushion&&Boolean(activePointer);
          const sourceForLight=(current.face&&current.faceLight||current.referenceLight)?underlay:null;
          if (sourceForLight!==lightSource) {
            lightSource=sourceForLight;
            previewLight=null;
            draftLight=null;
          }
          if (lightSource) {
            if (useDraft) draftLight??=pixels(lightSource,draft.width,draft.height);
            else previewLight??=pixels(lightSource,w,h);
          }
          const preview=current.cushion&&outlineOpen?{...current,path:[]}:current;
          paint(useDraft?draftContext:ctx,preview,texture,flat,textureBounds,useDraft?draftLight:previewLight);
          const motifOpacity=choice==='none'?1:Number(opacity.value)/100;
          displayContext.globalAlpha=detectingCushion?motifOpacity*.75:motifOpacity;
          displayContext.drawImage(useDraft?draft:overlay,0,0,w,h);
          displayContext.globalAlpha=1;
        }
        if (upperReference) displayContext.drawImage(upperReference,0,0,w,h);
      });
    }

    for (const button of cushionSteps) button.onclick=()=>{
      if (busy||!cushion()||button.disabled) return;
      if (activePointer) cancelPointer({pointerId:activePointer.id});
      touches.clear();
      pinch=null;
      detectingCushion=false;
      addingMiddle=false;
      addingArea=false;
      if (button.dataset.cushionStep==='flat-areas') {
        if (path.length<3) {
          get('cushion-edit').value='outline';
          update();
          get('hint').textContent='Zeichne zuerst den gemeinsamen Umriss und tippe auf „Kontur schließen“.';
          return;
        }
        if (outlineOpen&&!closeOutline()) return;
      }
      get('cushion-edit').value=button.dataset.cushionStep;
      if (areaEditing()&&selectedArea<0&&flatAreas.length) selectedArea=0;
      update();
    };

    function reset() {
      motifShift=[0,0];
      needsRegionFrame=additionalRegion&&cushion();
      manualRegionFrame=false;
      detectingCushion=false;
      middle=null;
      flatAreas=[];selectedArea=-1;addingArea=false;areaDraft=null;
      areaShifts=[];motifScope.value='all';
      selectedMiddle=-1;
      addingMiddle=false;
      outlineOpen=false;
      outlineHistory.length=0;
      points=cushion()?layouts.plane.points:layouts[mode.value]?.points||[];
      center=[.5,.5];path=[];alignmentLine=[];
      sectionHistory.length=0;
      decorations=[];decorationDraft=[];surfaceChoices=[];
      grips=cushionGrips();
      selectedGrip=-1;
      addingGrip=false;
      get('show-mesh').checked=true;
      get('decoration').value='';
      get('curtain-draw').value='hem';
      get('material-edit').checked=false;
      zones=[];cuts={};cutDraft=[];
      selectZone(-1);
      get('face-cut').value='';
      get('local-edit').checked=false;
      get('size').value=70;get('yaw').value=0;get('pitch').value=0;
      get('cushion-edit').value=cushion()?'inner':'outline';
      get('curvature').value=cushion()?60:wrapped()?25:100;
      update();
    }
    function position(event) {
      const box=stage.getBoundingClientRect();
      return [(event.clientX-box.left)/box.width,(event.clientY-box.top)/box.height];
    }

    function nearestHandle(event) {
      const index=handles.indexOf(event.target);
      if (index<0||(mode.value==='sphere'&&!guidedShape())) return index;
      const box=stage.getBoundingClientRect();
      const [x,y]=position(event);
      let nearest=index, distance=Infinity;
      const movable=handlePoints();
      for (let i=0;i<movable.length;i++) {
        const [px,py]=movable[i];
        const d=Math.hypot((px-x)*box.width,(py-y)*box.height);
        if (d>=distance) continue;
        nearest=i;
        distance=d;
      }
      return nearest;
    }
    function movePoint(index,point) {
      if (mode.value==='sphere'&&!guidedShape()) center=point;
      else {
        const vertex=face()?faceAnchors[index]:index;
        const candidate=points.map((old,i)=>i===vertex?point:old);
        const valid=face()?validFaceFrame(candidate):cushion()?validCushionFrame(candidate):
          layouts[mode.value].faces.every(([indices])=>window.AtelierGeometry.validFrame(indices.map(i=>candidate[i])));
        if (!valid) return;
        points=candidate;
      }
      update();
    }

    function beginOutlinePull(event) {
      if (outlineOpen||path.length<3) return false;
      const contact=position(event), box=stage.getBoundingClientRect();
      const samples=outlineSamples(path,box.width,box.height,contact,Number(get('outline-width').value));
      if (!samples) return false;
      activePointer={id:event.pointerId,outlinePull:{samples,contact},offset:[0,0],
        previous:{path,outlineOpen,points,center,alignmentLine,size:get('size').value,zones,activeZone}};
      stage.setPointerCapture(event.pointerId);
      update();
      event.preventDefault();
      return true;
    }

    stage.addEventListener('pointerdown',event=>{
      if (busy||activePointer||(event.pointerType==='mouse'&&event.button!==0)) return;
      if (detectingCushion) {
        activePointer={id:event.pointerId,autoCushion:true,start:position(event),offset:[0,0],
          previous:{path,points,center,alignmentLine,size:get('size').value,zones,activeZone}};
        stage.setPointerCapture(event.pointerId);
        event.preventDefault();
        return;
      }
      if (outlinePulling()||(outlineDrawing()&&!outlineOpen&&path.length>=3)) {
        beginOutlinePull(event);
        return;
      }
      if (meshVisible()&&!addingGrip&&!meshHandles.includes(event.target)&&beginOutlinePull(event)) return;
      if (outlineDrawing()) {
        const contact=position(event), point=contact.map(value=>clamp(value));
        const box=stage.getBoundingClientRect(), last=path.at(-1);
        if (last&&Math.hypot((last[0]-contact[0])*box.width,(last[1]-contact[1])*box.height)>38) return;
        const previous={path,outlineOpen,points,center,alignmentLine,size:get('size').value,zones,activeZone};
        outlineOpen=true;
        if (!last) path=[point];
        activePointer={id:event.pointerId,outlineStroke:true,offset:[0,0],previous};
        stage.setPointerCapture(event.pointerId);
        update();
        event.preventDefault();
        return;
      }
      if (areaEditing()) {
        const contact=position(event).map(value=>clamp(value));
        const corner=meshHandles.indexOf(event.target);
        if (!addingArea&&corner<0) {
          selectedArea=flatAreas.findIndex(area=>pointInContour(area,...contact));
          update();
          return;
        }
        activePointer={id:event.pointerId,offset:[0,0],
          previous:{path,points,center,alignmentLine,size:get('size').value,zones,activeZone,flatAreas}};
        if (addingArea) activePointer.areaStart=contact;
        else {
          activePointer.areaCorner=corner;
          activePointer.offset=flatAreas[selectedArea][corner].map((value,i)=>value-contact[i]);
        }
        stage.setPointerCapture(event.pointerId);
        update();
        event.preventDefault();
        return;
      }
      if (middleEditing()) {
        const contact=position(event);
        const previous={path,points,center,alignmentLine,size:get('size').value,zones,activeZone,
          middle,selectedMiddle,addingMiddle};
        const index=addingMiddle?insertMiddlePoint(contact,stage.getBoundingClientRect()):meshHandles.indexOf(event.target);
        const node=middleNodes()[index];
        if (!addingMiddle&&!node&&(needsRegionFrame||pointInContour(middlePolygon(),...contact))) {
          activePointer={id:event.pointerId,middleFrame:true,placing:needsRegionFrame,
            start:contact,previous,offset:[0,0]};
          stage.setPointerCapture(event.pointerId);
          event.preventDefault();
          return;
        }
        if (!node) return;
        selectedMiddle=index;
        activePointer={id:event.pointerId,middlePoint:index,previous,
          offset:node.point.map((value,i)=>value-contact[i])};
        stage.setPointerCapture(event.pointerId);
        update();
        event.preventDefault();
        return;
      }
      if (meshEditing()) {
        if (!meshVisible()) return;
        const contact=position(event);
        let index=meshHandles.indexOf(event.target);
        const oldGrips=grips, oldSelection=selectedGrip, oldAdding=addingGrip;
        if (addingGrip) {
          const location=gripLocation(contact);
          if (!location||location.depth<.06||location.depth>.94) return;
          const {angle,depth}=location;
          const {turn,shift}=cushionProfile(grips)(angle);
          if (grips.some(grip=>Math.abs(cushionAngleDelta(grip.angle+grip.turn,angle))<.012)) return;
          grips=[...grips,{angle:cushionAngle(angle-turn),turn,depth,originalDepth:cushionWarp(depth,shift)}];
          index=grips.length-1;
          addingGrip=false;
        }
        if (index<0||index>=grips.length) return;
        selectedGrip=index;
        activePointer={id:event.pointerId,meshGrip:index,
          offset:gripPosition(grips[index]).map((value,i)=>value-contact[i]),
          previous:{path,points,center,alignmentLine,size:get('size').value,zones,activeZone,
            grips:oldGrips,selectedGrip:oldSelection,addingGrip:oldAdding}};
        stage.setPointerCapture(event.pointerId);
        update();
        event.preventDefault();
        return;
      }
      if (editingCurtain()) {
        const index=handles.indexOf(event.target), point=foldPoints()[index];
        if (!point) return;
        const contact=position(event);
        activePointer={id:event.pointerId,curtainPoint:index,
          offset:point.map((value,i)=>value-contact[i]),
          previous:{path,points,center,alignmentLine,size:get('size').value,zones,activeZone,decorations}};
        stage.setPointerCapture(event.pointerId);
        update();
        event.preventDefault();
        return;
      }
      const decoration=decorationMode();
      if (decoration) {
        decorationDraft=[position(event).map(value=>clamp(value))];
        activePointer={id:event.pointerId,decoration,offset:[0,0],
          previous:{path,points,center,alignmentLine,size:get('size').value,zones,activeZone}};
        stage.setPointerCapture(event.pointerId);
        update();
        event.preventDefault();
        return;
      }
      const cut=cutRegion(), local=editZones();
      if (cut||local) {
        const point=position(event).map(value=>clamp(value));
        activePointer={id:event.pointerId,cut,local,offset:[0,0],
          previous:{path,points,center,alignmentLine,size:get('size').value,zones,activeZone}};
        if (cut) cutDraft=[point];
        else {
          const [x,y]=point;
          const box=stage.getBoundingClientRect();
          let nearest=-1, limit=16;
          zones.forEach((zone,i)=>{
            const distance=Math.hypot((zone.x-x)*box.width,(zone.y-y)*box.height);
            if (distance<limit) {nearest=i;limit=distance;}
          });
          if (nearest<0) {
            nearest=zones.length;
            zones=[...zones,{x,y,radius:.18,value:0}];
          } else activePointer.offset=[zones[nearest].x-x,zones[nearest].y-y];
          selectZone(nearest);
        }
        stage.setPointerCapture(event.pointerId);
        update();
        event.preventDefault();
        return;
      }
      const index=nearestHandle(event);
      const draw=mode.value==='edge'||wrapped()||drawGuidedShape(), align=Boolean(layouts[mode.value])&&get('align').checked;
      const circle=mode.value==='sphere'&&!wrapped()&&!guidedShape()&&index<0;
      if (!draw&&!align&&!circle&&index<0) return;
      const contact=position(event), point=contact.map(value=>clamp(value));
      const handle=index<0?null:mode.value==='sphere'&&!guidedShape()?center:handlePoints()[index];
      const offset=handle?handle.map((value,i)=>value-contact[i]):[0,0];
      const continues=mode.value==='edge';
      const straight=continues&&get('line-style').value==='straight';
      activePointer={id:event.pointerId,index,draw,align,circle,offset,continues,straightStart:null,
        previous:{path,points,center,alignmentLine,size:get('size').value,zones,activeZone}};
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
      if (activePointer?.id!==event.pointerId||activePointer.autoCushion) return;
      const point=position(event).map((value,i)=>clamp(value+activePointer.offset[i]));
      if (activePointer.middleFrame) {
        const {start,placing,previous}=activePointer;
        if (placing) {
          const left=Math.min(start[0],point[0]), right=Math.max(start[0],point[0]);
          const top=Math.min(start[1],point[1]), bottom=Math.max(start[1],point[1]);
          const candidate=[[left,top],[right,top],[right,bottom],[left,bottom]];
          if (!validCushionFrame(candidate)) return;
          points=candidate;
        } else {
          const polygon=previous.middle?.map(node=>node.point)??previous.points;
          const {left,right,top,bottom}=lineBounds(polygon);
          const dx=Math.max(-left,Math.min(1-right,point[0]-start[0]));
          const dy=Math.max(-top,Math.min(1-bottom,point[1]-start[1]));
          const move=([x,y])=>[x+dx,y+dy];
          const candidate=previous.points.map(move);
          const movedPolygon=polygon.map(move);
          if (!flatAreas.length||!allAreasInside(path)||
              (polygonInsideContour(movedPolygon,path)&&flatAreas.every(area=>separateFlatAreas(movedPolygon,area)))) {
            points=candidate;
            middle=previous.middle?.map((node,i)=>({...node,point:movedPolygon[i]}))??null;
          }
        }
        queueGestureUpdate();
        return;
      }
      if (activePointer.areaStart) {
        const [ax,ay]=activePointer.areaStart, [bx,by]=point;
        const left=Math.min(ax,bx), right=Math.max(ax,bx), top=Math.min(ay,by), bottom=Math.max(ay,by);
        areaDraft=[[left,top],[right,top],[right,bottom],[left,bottom]];
        queueGestureUpdate();
        return;
      }
      if (activePointer.areaCorner!==undefined) {
        moveAreaCorner(selectedArea,activePointer.areaCorner,point);
        queueGestureUpdate();
        return;
      }
      if (activePointer.outlineStroke) {
        const last=path.at(-1);
        if (path.length>=3&&last&&distanceFromOutlineStart(last)>outlineStartRadius&&
            distanceFromOutlineStart(point)<=outlineStartRadius&&
            path.some(vertex=>distanceFromOutlineStart(vertex)>outlineStartRadius+8)) {
          if (closeOutline([...path,point],activePointer.previous)) {
            activePointer=null;
            return;
          }
        }
        if (!last||Math.hypot((last[0]-point[0])*w,(last[1]-point[1])*h)>=1.6) {
          path=[...path,point];
          queueGestureUpdate();
        }
      } else if (activePointer.outlinePull) {
        const {samples,contact}=activePointer.outlinePull;
        const current=position(event), dx=current[0]-contact[0], dy=current[1]-contact[1];
        path=Math.hypot(dx,dy)>.0005?shiftedOutline(samples,dx,dy):activePointer.previous.path;
        queueGestureUpdate();
      } else if (activePointer.middlePoint!==undefined) {
        moveMiddlePoint(activePointer.middlePoint,point);
        queueGestureUpdate();
      } else if (activePointer.meshGrip!==undefined) {
        moveGrip(activePointer.meshGrip,point);
        queueGestureUpdate();
      } else if (activePointer.curtainPoint!==undefined) {
        moveCurtainPoint(activePointer.curtainPoint,point);
      } else if (activePointer.decoration) {
        const next=extendPath(decorationDraft,point,null);
        if (next!==decorationDraft) {decorationDraft=next;queueGestureUpdate();}
      } else if (activePointer.cut) {
        cutDraft=extendPath(cutDraft,point,null);
        update();
      } else if (activePointer.local) {
        zones=zones.map((zone,i)=>i===activeZone?{...zone,x:point[0],y:point[1]}:zone);
        update();
      } else if (activePointer.draw) {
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
        ({path,points,center,alignmentLine,zones}=previous);
        if (activePointer.outlineStroke||activePointer.outlinePull) outlineOpen=previous.outlineOpen;
        if (previous.flatAreas) {flatAreas=previous.flatAreas;areaDraft=null;}
        if (previous.decorations) decorations=previous.decorations;
        if (previous.grips) {
          ({grips,selectedGrip,addingGrip}=previous);
        }
        if (activePointer.middleFrame||activePointer.middlePoint!==undefined) {
          ({middle,selectedMiddle,addingMiddle}=previous);
        }
        selectZone(previous.activeZone);
        cutDraft=[];decorationDraft=[];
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
    stage.addEventListener('pointermove',track);
    function finishPointer(event) {
      releaseTouch(event);
      if (activePointer?.id!==event.pointerId) return;
      if (activePointer.autoCushion) {
        const [x,y]=activePointer.start;
        const [endX,endY]=position(event);
        const box=stage.getBoundingClientRect();
        activePointer=null;
        if (Math.hypot((endX-x)*box.width,(endY-y)*box.height)<18) detectCushionAt([x,y]);
        else update();
        return;
      }
      track(event);
      if (!activePointer) return;
      if (activePointer.middleFrame) {
        const {placing,start,previous}=activePointer;
        activePointer=null;
        if (placing) {
          const end=position(event);
          const box=stage.getBoundingClientRect();
          if (Math.abs(end[0]-start[0])*box.width<8||Math.abs(end[1]-start[1])*box.height<8) points=previous.points;
          if (points!==previous.points) {
            needsRegionFrame=false;
            manualRegionFrame=true;
          }
        }
        update();
        return;
      }
      if (activePointer.areaStart||activePointer.areaCorner!==undefined) {
        const start=activePointer.areaStart;
        activePointer=null;
        const oldPoints=points;
        if (start) {
          const box=stage.getBoundingClientRect();
          const [x,y]=position(event);
          const tap=Math.hypot((x-start[0])*box.width,(y-start[1])*box.height)<10;
          if (tap) setAreaAt(start);
          else if (!placeDrawnArea(areaDraft)) setAreaAt(cushionCenter(areaDraft));
        }
        areaDraft=null;
        update();
        if (start&&addingArea) get('hint').textContent='Hier ist zu wenig Platz. Ziehe die Fläche innerhalb der Kontur auf oder verkleinere zuerst die blaue Mitte.';
        else if (points!==oldPoints) get('hint').textContent='Die erste flache Fläche wurde schmaler gemacht, damit beide Flächen Platz haben.';
        else if (!start&&!validNewArea(flatAreas[selectedArea],selectedArea)) get('hint').textContent='Setze die Mitte der goldenen Fläche in den Umriss und halte Abstand zur nächsten Fläche.';
        return;
      }
      if (activePointer.outlineStroke||activePointer.outlinePull) {
        const {previous,outlinePull}=activePointer;
        activePointer=null;
        if (outlinePull&&path!==previous.path) {
          const contained=allAreasInside(previous.path);
          const valid=contour=>simpleOutline(contour)&&(!contained||allAreasInside(contour));
          if (!valid(path)) {
            const end=position(event);
            const dx=end[0]-outlinePull.contact[0], dy=end[1]-outlinePull.contact[1];
            let low=0, high=1;
            path=previous.path;
            for (let i=0;i<8;i++) {
              const factor=(low+high)/2;
              const candidate=shiftedOutline(outlinePull.samples,dx*factor,dy*factor);
              if (valid(candidate)) {low=factor;path=candidate;}
              else high=factor;
            }
          }
        }
        if (path!==previous.path) rememberOutline(previous);
        update();
        return;
      }
      const {align,draw,continues,previous,cut,local,decoration,curtainPoint,meshGrip,middlePoint}=activePointer;
      if (draw&&continues&&path!==previous.path) sectionHistory.push(previous.path);
      activePointer=null;
      if (curtainPoint!==undefined||meshGrip!==undefined||middlePoint!==undefined) {update();return;}
      if (decoration) {
        const drawn=lineBounds(decorationDraft);
        const valid=decoration==='curtain'?decorationDraft.length>=2&&(drawn.right-drawn.left)*w>=4
          :(decoration==='fold'||decoration==='rim')?decorationDraft.length>=2
          :decorationDraft.length>=3&&contourRows(decorationDraft,w,h).some(row=>row[1]-row[0]>=2);
        if (valid) decorations=[...decorations,{kind:decoration,path:decorationDraft,...foldControls(),
          folds:decoration==='curtain'?detectCurtainFolds(decorationDraft):null,
          top:path.length>=3?lineBounds(path).top:points.length>=4?lineBounds(points).top:bounds?.top??0}];
        decorationDraft=[];
        update();
        return;
      }
      if (cut) {
        if (cutDraft.length>=3&&contourRows(cutDraft,w,h).some(row=>row[1]-row[0]>=2)) {
          cuts={...cuts,[cut]:cutDraft};
          get(cut==='mouth'?'face-lips':'face-eyes').checked=true;
          get('face-cut').value='';
        }
        cutDraft=[];
        update();
        return;
      }
      if (local) {update();return;}
      if (draw&&guidedShape()) {
        const rows=contourRows(path,w,h);
        if (path.length>=3&&rows.some(row=>row[1]-row[0]>=2)) {
          points=face()?initialFaceFrame(path):points.length===4?points:initialInnerFrame(path);
          get('cushion-edit').options[1].disabled=false;
          get('cushion-edit').value=cushion()&&quadInsideContour(points,path)&&polygonInsideContour(middlePolygon(),path)?'mesh':'inner';
        } else path=previous.path;
      }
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
    }
    function cancelPointer(event) {
      releaseTouch(event);
      if (activePointer?.id!==event.pointerId) return;
      if (activePointer.previous.flatAreas) {
        flatAreas=activePointer.previous.flatAreas;
        areaDraft=null;
      }
      if (activePointer.outlineStroke&&(event.type==='pointercancel'||event.type==='lostpointercapture')) {
        const {previous}=activePointer;
        if (path.length>Math.max(1,previous.path.length)) {
          rememberOutline(previous);
          activePointer=null;
          update();
          return;
        }
      }
      if (activePointer.outlineStroke||activePointer.outlinePull) {
        ({path,outlineOpen}=activePointer.previous);
      }
      if (activePointer.middleFrame||activePointer.middlePoint!==undefined) {
        ({points,middle,selectedMiddle,addingMiddle}=activePointer.previous);
      }
      if (activePointer.draw) path=activePointer.previous.path;
      if (activePointer.align) alignmentLine=[];
      if (activePointer.cut) cutDraft=[];
      if (activePointer.decoration) decorationDraft=[];
      if (activePointer.previous.decorations) decorations=activePointer.previous.decorations;
      if (activePointer.previous.grips) {
        ({grips,selectedGrip,addingGrip}=activePointer.previous);
      }
      if (activePointer.local) {
        zones=activePointer.previous.zones;
        selectZone(activePointer.previous.activeZone);
      }
      activePointer=null;
      update();
    }
    const gestureOptions={capture:true,signal:gestureListeners.signal};
    window.addEventListener('pointerup',finishPointer,gestureOptions);
    window.addEventListener('pointercancel',cancelPointer,gestureOptions);
    stage.addEventListener('lostpointercapture',cancelPointer);
    for (const type of ['contextmenu','selectstart','dragstart']) {
      viewport.addEventListener(type,event=>event.preventDefault());
    }
    const resetGesture=()=>{
      if (activePointer) cancelPointer({pointerId:activePointer.id});
      touches.clear();
      pinch=null;
    };
    window.addEventListener('blur',resetGesture,{signal:gestureListeners.signal});
    handles.forEach((button,i)=>button.addEventListener('keydown',event=>{
      const delta={ArrowLeft:[-.01,0],ArrowRight:[.01,0],ArrowUp:[0,-.01],ArrowDown:[0,.01]}[event.key];
      if (!delta||busy) return;
      event.preventDefault();
      const p=editingCurtain()?foldPoints()[i]:mode.value==='sphere'&&!guidedShape()?center:handlePoints()[i];
      if (!p) return;
      const next=[clamp(p[0]+delta[0]),clamp(p[1]+delta[1])];
      if (editingCurtain()) moveCurtainPoint(i,next);
      else movePoint(i,next);
    }));
    const observer=new ResizeObserver(([entry])=>{
      const scale=Math.min(entry.contentRect.width/width,entry.contentRect.height/height);
      fitWidth=Math.max(1,Math.floor(scale*width));
      fitHeight=Math.max(1,Math.floor(scale*height));
      stage.style.width=fitWidth+'px';
      stage.style.height=fitHeight+'px';
      setView(zoom);
    });
    function beginAdditionalRegion() {
      if (additionalRegion||busy||activePointer) return;
      additionalRegion=true;
      regionPreview=canvas(w,h);
      const context=regionPreview.getContext('2d');
      if (behind) context.drawImage(behind,0,0,w,h);
      if (includePlacedInRegion) context.drawImage(placed,0,0,w,h);
      referenceSelect.value='scene';
      mode.value='sphere';
      get('sphere-shape').value='cushion';
      reset();
      update();
    }
    nextRegionButton.onclick=beginAdditionalRegion;
    mode.addEventListener('change',reset);
    get('sphere-shape').addEventListener('change',reset);
    dialog.addEventListener('input',event=>{
      if (motifControls.includes(event.target)) {
        setMotifShift(motifControls.map(control=>Number(control.value)/100));
        queueGestureUpdate();
      } else if (event.target!==mode&&event.target!==materialSource) update();
    });
    dialog.addEventListener('change',event=>{if(event.target!==mode) update();});
    dialog.addEventListener('cancel',event=>{if(busy) event.preventDefault();});
    dialog.addEventListener('close',()=>{gestureListeners.abort();cancelAnimationFrame(frame);cancelAnimationFrame(gestureFrame);clearJoinedPreview();observer.disconnect();dialog.remove();},{once:true});
    get('close').onclick=()=>dialog.close();
    const patternButton=get('pattern-warp');
    patternButton.hidden=!behind&&!references.length;
    patternButton.onclick=()=>{
      if(busy||activePointer) return;
      openPattern(source,{width,height,behind,references,referenceChoice:referenceSelect.value},async(...args)=>{
        await apply(...args);
        dialog.close();
      });
    };
    get('reset').onclick=reset;
    get('center-motif').onclick=()=>{
      setMotifShift([0,0]);
      update();
    };
    applyButton.onclick=async()=>{
      if (busy||applyButton.disabled) return;
      detectingCushion=false;
      busy=true;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(gestureFrame);
      frame=gestureFrame=0;
      clearJoinedPreview();
      for (const control of dialog.querySelectorAll('button,input,select')) control.disabled=true;
      get('hint').textContent='Projektion wird berechnet …';
      try {
        const chosen=settings();
        await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
        const result=canvas(width,height);
        const isEdge=chosen.mode==='edge';
        const edgeInput=isEdge&&!chosen.inside?pixels(placed,width,height):null;
        const input=!isEdge||chosen.inside?pixels(source,source.width,source.height):null;
        let lightPixels=null;
        if (chosen.face&&chosen.faceLight||chosen.referenceLight) {
          const reference=references[referenceSelect.value];
          if (reference) {
            const fullReference=canvas(width,height);
            const refContext=fullReference.getContext('2d',{willReadFrequently:true});
            reference.draw(refContext,width,height);
            lightPixels=refContext.getImageData(0,0,width,height);
          } else if (referenceSelect.value==='scene'&&behind) lightPixels=pixels(behind,width,height);
        }
        if (chosen.cushion&&chosen.flatAreas.length) {
          const target=result.getContext('2d');
          const output=target.createImageData(width,height);
          const work=joinedRender(input,output,chosen,motifBounds(input),1);
          let done=false;
          while (!done) {
            const deadline=performance.now()+9;
            do {done=work.next().done;} while (!done&&performance.now()<deadline);
            if (!done) await new Promise(resolve=>requestAnimationFrame(resolve));
          }
          if (chosen.decorations.length||chosen.referenceLight) finishProjection(output,chosen,lightPixels);
          target.putImageData(output,0,0);
        } else {
          paint(result.getContext('2d'),chosen,input,edgeInput,chosen.inside?motifBounds(input):null,lightPixels,true);
        }
        const name={plane:'Flächenprojektion',sphere:chosen.face?'Gesicht mit Muster':chosen.cushion?'Gewölbte Ränder':chosen.wrapped?'Umwickelte Form':'Kugel',box:'Kasten',room:'Zimmer',edge:chosen.inside?'Innen angeformtes Motiv':chosen.bend?'Angeformte Kante':'Kantenschnitt'}[chosen.mode];
        const edit=chosen.cushion?{
          version:1,path:chosen.path,points:chosen.points,middle:chosen.middle,flatAreas:chosen.flatAreas,grips:chosen.grips,
          decorations:chosen.decorations,curvature:chosen.curvature,shade:chosen.shade,
          motifX:chosen.motifX,motifY:chosen.motifY,areaShifts:chosen.areaShifts,
          referenceLight:chosen.referenceLight,opacity:Number(opacity.value),
          referenceChoice:referenceSelect.value
        }:null;
        get('hint').textContent='Projektion wird als Ebene übernommen …';
        await apply(result,name,edit,additionalRegion);
        dialog.close();
      } catch(error) {
        busy=false;
        for (const control of dialog.querySelectorAll('button,input,select')) control.disabled=false;
        update();
        get('hint').textContent=error.message;
      }
    };
    if (cushionEdit) {
      mode.value='sphere';
      get('sphere-shape').value='cushion';
      get('cushion-edit').value='mesh';
      ({path,points,middle=null,flatAreas=[],grips,decorations}=structuredClone(cushionEdit));
      get('curvature').value=100*cushionEdit.curvature;
      motifShift=[cushionEdit.motifX??0,cushionEdit.motifY??0];
      areaShifts=cushionEdit.areaShifts??[];
      get('shade').checked=cushionEdit.shade;
      get('reference-light').value=100*cushionEdit.referenceLight;
      opacity.value=cushionEdit.opacity;
      get('show-mesh').checked=true;
    }
    document.body.append(dialog);
    dialog.showModal();
    observer.observe(stage.parentElement);
    if (startAdditionalRegion) beginAdditionalRegion();
    else update();
  }

  return {open};
})();
