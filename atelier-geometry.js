'use strict';

window.AtelierGeometry = (() => {
  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function geometry(width, height, {vertical, horizontal, angle, zoom, fit}) {
    const halfWidth = width / 2, halfHeight = height / 2;
    const radians = angle * Math.PI / 180;
    const cos = Math.cos(radians), sin = Math.sin(radians);
    // Keep the entire source rectangle on the same side of the vanishing line.
    const strength = Math.max(1, (Math.abs(vertical) + Math.abs(horizontal)) / .9);
    const v = vertical / strength, h = horizontal / strength;
    const corners = [-1, 1].flatMap(x => [-1, 1].map(y => {
      const divisor = 1 - h * x - v * y;
      return [(cos * x * halfWidth - sin * y * halfHeight) / divisor,
              (sin * x * halfWidth + cos * y * halfHeight) / divisor];
    }));
    let scale = zoom, offsetX = 0, offsetY = 0;
    if (fit) {
      const xs = corners.map(([x]) => x), ys = corners.map(([,y]) => y);
      const left = Math.min(...xs), right = Math.max(...xs);
      const top = Math.min(...ys), bottom = Math.max(...ys);
      scale = Math.min(width / (right - left), height / (bottom - top));
      offsetX = -(left + right) * scale / 2;
      offsetY = -(top + bottom) * scale / 2;
    }
    return {cos, sin, v, h, scale, offsetX, offsetY, corners};
  }

  const fullFrame = [[0,0],[1,0],[1,1],[0,1]];

  function validFrame(points) {
    return points.every(([x,y], i) => {
      const [ax,ay] = points[(i+1)%4], [bx,by] = points[(i+2)%4];
      return (ax-x)*(by-ay) - (ay-y)*(bx-ax) > .005;
    });
  }

  // Inverse homography from the edited quadrilateral to the source rectangle.
  function frameInverse([[x0,y0],[x1,y1],[x2,y2],[x3,y3]]) {
    const dx1=x1-x2, dx2=x3-x2, dx3=x0-x1+x2-x3;
    const dy1=y1-y2, dy2=y3-y2, dy3=y0-y1+y2-y3;
    const det=dx1*dy2-dx2*dy1;
    const g=(dx3*dy2-dx2*dy3)/det, h=(dx1*dy3-dx3*dy1)/det;
    const a=x1-x0+g*x1, b=x3-x0+h*x3, c=x0;
    const d=y1-y0+g*y1, e=y3-y0+h*y3, f=y0;
    return [e-f*h,c*h-b,b*f-c*e, f*g-d,a-c*g,c*d-a*f, d*h-e*g,b*g-a*h,a*e-b*d];
  }

  function render(input, context, settings) {
    const {width, height, data} = input;
    const image = context.createImageData(width, height);
    const output = image.data;
    const halfWidth = width / 2, halfHeight = height / 2;
    const {cos, sin, v, h, scale, offsetX, offsetY} = geometry(width, height, settings);
    const inverse = settings.points && frameInverse(settings.points);
    for (let y = 0; y < height; y++) {
      const dy = (y + .5 - halfHeight - offsetY) / scale;
      for (let x = 0; x < width; x++) {
        let sx, sy;
        if (inverse) {
          const u = (x+.5)/width, v = (y+.5)/height;
          const divisor = inverse[6]*u + inverse[7]*v + inverse[8];
          if (divisor <= 0) continue;
          sx = (inverse[0]*u + inverse[1]*v + inverse[2]) / divisor * width - .5;
          sy = (inverse[3]*u + inverse[4]*v + inverse[5]) / divisor * height - .5;
        } else {
          const dx = (x + .5 - halfWidth - offsetX) / scale;
          const rx = cos * dx + sin * dy, ry = cos * dy - sin * dx;
          const denominator = 1 + v * ry / halfHeight + h * rx / halfWidth;
          if (denominator <= 0) continue;
          sx = rx / denominator + halfWidth - .5;
          sy = ry / denominator + halfHeight - .5;
        }
        if (sx <= -1 || sy <= -1 || sx >= width || sy >= height) continue;

        // Interpolate premultiplied colors so transparent edges retain their hue.
        const left = Math.floor(sx), top = Math.floor(sy);
        const fx = sx - left, fy = sy - top;
        let alpha = 0, red = 0, green = 0, blue = 0;
        for (let oy = 0; oy < 2; oy++) {
          const iy = top + oy;
          if (iy < 0 || iy >= height) continue;
          for (let ox = 0; ox < 2; ox++) {
            const ix = left + ox;
            if (ix < 0 || ix >= width) continue;
            const source = (iy * width + ix) * 4;
            const weight = (ox ? fx : 1 - fx) * (oy ? fy : 1 - fy) * data[source + 3];
            alpha += weight;
            red += weight * data[source];
            green += weight * data[source + 1];
            blue += weight * data[source + 2];
          }
        }
        if (alpha < .5) continue;
        const target = (y * width + x) * 4;
        output[target] = red / alpha;
        output[target + 1] = green / alpha;
        output[target + 2] = blue / alpha;
        output[target + 3] = alpha;
      }
    }
    context.putImageData(image, 0, 0);
  }

  const controls = [
    {id:'vertical', label:'Sturzlinien (senkrecht)', min:-80, max:80, step:.2, initial:0, unit:' %', factor:.01},
    {id:'horizontal', label:'Perspektive (waagerecht)', min:-80, max:80, step:.2, initial:0, unit:' %', factor:.01},
    {id:'angle', label:'Drehung / Begradigen', min:-180, max:180, step:.1, initial:0, unit:'°', factor:1},
    {id:'zoom', label:'Zoom zum Randbeschnitt', min:100, max:250, step:1, initial:100, unit:' %', factor:.01}
  ];

  function open(source, title, apply, openProjection) {
    const width = source.naturalWidth || source.width;
    const height = source.naturalHeight || source.height;
    if (!width || !height) throw Error('Bitte zuerst ein Bild öffnen.');
    const ratio = Math.min(1, 960 / Math.max(width, height));
    const preview = makeCanvas(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)));
    preview.setAttribute('aria-label', 'Geometrievorschau');
    const context = preview.getContext('2d', {willReadFrequently:true});
    context.drawImage(source, 0, 0, preview.width, preview.height);
    const original = context.getImageData(0, 0, preview.width, preview.height);
    const dialog = document.createElement('dialog');
    dialog.className = 'atelier-geometry';
    dialog.setAttribute('aria-label', 'Geometrie');
    dialog.innerHTML = `
      <header><strong>Geometrie</strong><span data-title></span>
        ${openProjection ? '<button type="button" class="secondary" data-projection>Projektion &amp; Kante</button>' : ''}
        <button type="button" class="secondary" data-close>Schließen</button>
        <button type="button" data-apply disabled>Übernehmen</button>
      </header>
      <div class="geometry-viewport"><div class="geometry-image"><div data-guide aria-hidden="true"></div>
        <div data-frame hidden><svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><polygon/></svg>
          ${['Oben','Rechts','Unten','Links','Oben links','Oben rechts','Unten rechts','Unten links'].map((label,i) =>
            `<button type="button" class="geometry-handle ${i<4?'geometry-edge':'geometry-corner'}" data-handle="${i}" aria-label="${label} verschieben"></button>`).join('')}
        </div></div></div>
      <div class="geometry-controls">${controls.map(({id,label,min,max,step,initial}) => `
        <label><span>${label}</span><input id="geometry-${id}" type="range" min="${min}" max="${max}" step="${step}" value="${initial}">
        ${id === 'angle'
          ? '<input type="number" data-angle-value min="-180" max="180" step="0.1" value="0" aria-label="Drehwinkel in Grad">'
          : `<output for="geometry-${id}"></output>`}</label>`).join('')}
      </div>
      <p class="atelier-tool-hint">Drehung richtet einen schiefen Horizont auf. Mit Sturzlinien korrigierst du kippende Gebäude. Unter „Projektion &amp; Kante“ passt du ein Motiv an eine Fläche an.</p>
      <div class="geometry-options">
        <label><input type="checkbox" data-free> Linien frei verschieben</label>
        <label data-fit-option><input type="checkbox" data-fit checked> Ganzes Bild behalten</label>
        <label><input type="checkbox" data-grid checked> Hilfsraster</label>
        <label><input type="checkbox" data-before> Vorher</label>
        <button type="button" class="secondary" data-reset>Zurücksetzen</button>
      </div>
      <div data-status role="status" hidden></div>`;
    const get = name => dialog.querySelector('[data-' + name + ']');
    const stage = dialog.querySelector('.geometry-image');
    stage.prepend(preview);
    get('title').textContent = title;
    const fields = controls.map(control => ({
      ...control,
      input:dialog.querySelector('#geometry-' + control.id),
      output:dialog.querySelector('output[for="geometry-' + control.id + '"]')
    }));
    const angleSlider = fields.find(({id}) => id === 'angle').input;
    const angleValue = get('angle-value');
    const zoomField = fields.find(({id}) => id === 'zoom').input;
    let points = fullFrame;
    const frameOverlay = get('frame');
    const handles = [...frameOverlay.querySelectorAll('button')];
    const settings = () => ({
      points:get('free').checked ? points : null,
      ...Object.fromEntries(fields.map(({id,input,factor}) => [id, Number(input.value) * factor])),
      fit:get('fit').checked
    });
    const changed = () => get('free').checked ? points !== fullFrame : fields.some(({input,initial}) => !input.disabled && Number(input.value) !== initial);
    const button = get('apply'), status = get('status');
    let frame = 0, busy = false;

    function update() {
      for (const {input,output,unit} of fields) {
        if (output) output.value = input.value.replace('.', ',') + unit;
      }
      const free = get('free').checked;
      dialog.querySelector('.geometry-controls').hidden = free;
      get('fit-option').hidden = free;
      frameOverlay.hidden = !free || get('before').checked;
      frameOverlay.querySelector('polygon').setAttribute('points', points.map(point => point.join(',')).join(' '));
      handles.forEach((handle, i) => {
        const [x,y] = i < 4 ? points[i].map((value,axis) => (value + points[(i+1)%4][axis])/2) : points[i-4];
        handle.style.left = (x*100)+'%';
        handle.style.top = (y*100)+'%';
      });
      zoomField.disabled = busy || get('fit').checked;
      button.disabled = busy || !changed() || get('before').checked;
      get('guide').hidden = !get('grid').checked;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (get('before').checked || !changed()) context.putImageData(original, 0, 0);
        else render(original, context, settings());
      });
    }

    // Fit the entire image into the remaining dialog area, including on rotation.
    const viewport = stage.parentElement;
    const observer = new ResizeObserver(([entry]) => {
      const scale = Math.min(entry.contentRect.width / width, entry.contentRect.height / height);
      stage.style.width = Math.max(1, Math.floor(width * scale)) + 'px';
      stage.style.height = Math.max(1, Math.floor(height * scale)) + 'px';
    });
    function moveFrame(start, indices, dx, dy) {
      const deltas = [dx,dy].map((delta,axis) => {
        const values = indices.map(i => start[i][axis]);
        return Math.max(-Math.min(...values), Math.min(1-Math.max(...values),delta));
      });
      const next = start.map((point,i) => indices.includes(i) ? point.map((value,axis) => value+deltas[axis]) : point);
      if (validFrame(next)) {
        points = next.every((point,i) => point.every((value,axis) => value === fullFrame[i][axis])) ? fullFrame : next;
        update();
      }
    }

    handles.forEach((handle,i) => {
      const indices = i < 4 ? [i,(i+1)%4] : [i-4];
      let drag;
      handle.addEventListener('pointerdown', event => {
        if (drag || busy || event.button !== 0) return;
        const {width,height} = stage.getBoundingClientRect();
        drag = {id:event.pointerId,x:event.clientX,y:event.clientY,width,height,start:points};
        handle.setPointerCapture(event.pointerId);
      });
      handle.addEventListener('pointermove', event => {
        if (drag?.id !== event.pointerId) return;
        moveFrame(drag.start,indices,(event.clientX-drag.x)/drag.width,(event.clientY-drag.y)/drag.height);
      });
      handle.addEventListener('lostpointercapture', () => { drag = null; });
      handle.addEventListener('keydown', event => {
        const direction = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
        if (!direction || busy) return;
        event.preventDefault();
        const step = event.shiftKey ? .05 : .01;
        moveFrame(points,indices,direction[0]*step,direction[1]*step);
      });
    });

    dialog.addEventListener('input', event => {
      if (event.target === angleSlider) angleValue.value = angleSlider.value;
      if (event.target === angleValue && Number.isFinite(angleValue.valueAsNumber)) {
        angleSlider.value = angleValue.value;
      }
      update();
    });
    angleValue.addEventListener('change', () => {
      angleValue.value = angleSlider.value;
      update();
    });
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    dialog.addEventListener('close', () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      dialog.remove();
    }, {once:true});
    get('reset').onclick = () => {
      for (const {input,initial} of fields) input.value = initial;
      points = fullFrame;
      angleValue.value = angleSlider.value;
      get('before').checked = false;
      get('fit').checked = true;
      status.hidden = true;
      update();
    };
    get('close').onclick = () => dialog.close();
    if (openProjection) get('projection').onclick = () => {
      dialog.addEventListener('close', openProjection, {once:true});
      dialog.close();
    };
    button.onclick = async () => {
      busy = true;
      const chosen = settings();
      for (const control of dialog.querySelectorAll('input, button')) control.disabled = true;
      status.textContent = 'Geometrie wird in Bildauflösung berechnet …';
      status.hidden = false;
      try {
        await new Promise(resolve => setTimeout(resolve, 30));
        const result = makeCanvas(width, height);
        const resultContext = result.getContext('2d', {willReadFrequently:true});
        resultContext.drawImage(source, 0, 0, width, height);
        render(resultContext.getImageData(0, 0, width, height), resultContext, chosen);
        await apply(result);
        dialog.close();
      } catch (error) {
        busy = false;
        for (const control of dialog.querySelectorAll('input, button')) control.disabled = false;
        status.textContent = error.message;
        update();
      }
    };
    document.body.append(dialog);
    dialog.showModal();
    observer.observe(viewport);
    update();
  }

  return {open,frameInverse,validFrame};
})();
