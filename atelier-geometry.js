'use strict';

window.AtelierGeometry = (() => {
  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  function render(input, context, {vertical, horizontal, angle, zoom}) {
    const {width, height, data} = input;
    const image = context.createImageData(width, height);
    const output = image.data;
    const halfWidth = width / 2, halfHeight = height / 2;
    const radians = angle * Math.PI / 180;
    const cos = Math.cos(radians) / zoom, sin = Math.sin(radians) / zoom;
    for (let y = 0; y < height; y++) {
      const dy = y + .5 - halfHeight;
      const row = 1 + vertical * dy / halfHeight;
      for (let x = 0; x < width; x++) {
        const dx = x + .5 - halfWidth;
        const denominator = row + horizontal * dx / halfWidth;
        const sx = (cos * dx + sin * dy) / denominator + halfWidth - .5;
        const sy = (cos * dy - sin * dx) / denominator + halfHeight - .5;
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
    {id:'vertical', label:'Sturzlinien (senkrecht)', min:-35, max:35, step:.5, initial:0, unit:' %', factor:.01},
    {id:'horizontal', label:'Perspektive (waagerecht)', min:-35, max:35, step:.5, initial:0, unit:' %', factor:.01},
    {id:'angle', label:'Begradigen', min:-20, max:20, step:.1, initial:0, unit:'°', factor:1},
    {id:'zoom', label:'Zoom zum Randbeschnitt', min:100, max:250, step:1, initial:100, unit:' %', factor:.01}
  ];

  function open(source, title, apply) {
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
        <button type="button" class="secondary" data-close>Schließen</button>
        <button type="button" data-apply disabled>Übernehmen</button>
      </header>
      <div class="geometry-controls">${controls.map(({id,label,min,max,step,initial}) => `
        <label><span>${label}</span><input id="geometry-${id}" type="range" min="${min}" max="${max}" step="${step}" value="${initial}">
        <output for="geometry-${id}"></output></label>`).join('')}
      </div>
      <div class="geometry-options">
        <label><input type="checkbox" data-grid checked> Hilfsraster</label>
        <label><input type="checkbox" data-before> Vorher</label>
        <button type="button" class="secondary" data-reset>Zurücksetzen</button>
      </div>
      <div data-status role="status" hidden></div>
      <div class="geometry-viewport"><div class="geometry-image"><div data-guide aria-hidden="true"></div></div></div>`;
    const get = name => dialog.querySelector('[data-' + name + ']');
    const stage = dialog.querySelector('.geometry-image');
    stage.prepend(preview);
    get('title').textContent = title;
    const fields = controls.map(control => ({
      ...control,
      input:dialog.querySelector('#geometry-' + control.id),
      output:dialog.querySelector('output[for="geometry-' + control.id + '"]')
    }));
    const settings = () => Object.fromEntries(fields.map(({id,input,factor}) => [id, Number(input.value) * factor]));
    const changed = () => fields.some(({input,initial}) => Number(input.value) !== initial);
    const button = get('apply'), status = get('status');
    let frame = 0, busy = false;

    function update() {
      for (const {input,output,unit} of fields) output.value = input.value.replace('.', ',') + unit;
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
    const observer = new ResizeObserver(() => {
      const scale = Math.min(viewport.clientWidth / width, viewport.clientHeight / height);
      stage.style.width = Math.floor(width * scale) + 'px';
      stage.style.height = Math.floor(height * scale) + 'px';
    });
    dialog.addEventListener('input', update);
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    dialog.addEventListener('close', () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      dialog.remove();
    }, {once:true});
    get('reset').onclick = () => {
      for (const {input,initial} of fields) input.value = initial;
      get('before').checked = false;
      status.hidden = true;
      update();
    };
    get('close').onclick = () => dialog.close();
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

  return {open};
})();
