(() => {
  'use strict';

  // These profiles use the tools' existing controls and preview handlers.
  // Bounds describe useful creative variations in the units of each control.
  const profiles = [
    ['Anzahl der Farben', 'build32Count', ['build32Count']],
    ['Rasterdichte', 'gridDensity', [['gridDensity', 3, 10]]],
    ['Farbgruppen', 'autoFamilyCount', ['autoFamilyCount']],
    ['Künstlerische Gestaltung', 'art_edge', [['art_edge', 0, 30], ['art_tonal', 10, 40], ['art_broken', 0, 35], ['art_light', 12, 45], ['art_temp', -18, 18], ['art_sat', -18, 25]]],
    ['Lichtrichtung', 'artSunDirection', ['artSunDirection', ['art_sun', 22, 65]]],
    ['Farbaufbau', 'build32Smooth', [['build32Smooth', 2, 18]]],
    ['Großformen', 'formsSlider', [['formsSlider', 1, 5]]],
    ['Posterfarben', 'formsPosterizeSteps', [['formsPosterizeSteps', 3, 10], 'formsPosterizePalette']],
    ['Vereinfachte Ansicht', 'formsSquintBlur', [['formsSquintBlur', 2, 11], ['formsSquintLight', -18, 18]]],
    ['Skizze', 'sketchDetails', [['sketchDetails', 20, 75], ['sketchStrength', 30, 85], ['sketchWidth', 1, 5]]],
    ['Tonwerte', 'midSlider', [['darkSlider', 70, 100], ['midSlider', 65, 100], ['lightSlider', 72, 100]]],
    ['Farbharmonien', 'advisorVariant', ['advisorVariant', ['advisorBrightness', -20, 20]]],
    ['Mischverhältnis', 'pairEditRatio', [['pairEditRatio', 20, 80], ['pairEditLight', -15, 15]]],
    ['Oberflächenfarbe', 'surfaceNuanceTarget', ['surfaceNuanceTarget', ['surfaceNuanceTargetLift', -14, 14]]],
    ['Farbnuancen', 'surfaceNuanceStrength', [['surfaceNuanceStrength', 20, 75], ['surfaceNuanceLift', -18, 18]]],
    ['Lasurenplan', 'glazeMaxStrength', [['glazeMaxStrength', 10, 28]]],
    ['Bildkorrektur', 'corrLight', [['corrLight', -18, 18], ['corrWarm', -22, 22], ['corrSat', -14, 25], ['corrHue', -15, 15]]],
    ['Farbidee', 'ideaLight', [['ideaLight', -20, 20], ['ideaWarm', -25, 25], ['ideaSat', -15, 30]]],
    ['Farbkorrektur am Pinsel', 'artRetouchColor', ['artRetouchColor', ['artRetouchOpacity', 12, 38], ['artRetouchSoft', 60, 92]]],
    ['Vorschaufarben', 'ceMaskColor', ['ceMaskColor', 'ceMaskRestColor']],
    ['Aufgenommene Farbe ersetzen', 'ceTarget', ['ceTarget', ['ceBlend', 45, 93]]],
    ['Farben verändern', 'ceLight', [['ceLight', -20, 20], ['ceWarm', -22, 22], ['ceSaturation', -28, 35]]],
    ['Linienverlauf', 'ceGradLightA', [['ceGradLightA', -15, 18], ['ceGradWarmA', -20, 20], ['ceGradSatA', -30, 30], ['ceGradLightB', -18, 15], ['ceGradWarmB', -20, 20], ['ceGradSatB', -30, 30]]],
    ['Lichtfleck', 'ceSpotLight', [['ceSpotLight', 8, 30], ['ceSpotWarm', -20, 25], ['ceSpotSat', -15, 25]]],
    ['KI-Licht und Stil', 'aiStyle', ['aiStyle', 'aiLight', ['aiStrength', 25, 65]]],
    ['Farbigkeit der Ebene', 'bgStudyLight', [['bgStudyLight', -20, 20], ['bgStudyWarmth', -25, 25], ['bgStudySaturation', -22, 30]]],
    ['Ebenenausrichtung', 'bgLayerAngle', [['bgLayerAngle', -20, 20], ['bgLayerScale', 85, 120]]],
    ['Fotoeffekt', 'bgPhotoStrength', [['bgPhotoStrength', 55, 100], ['bgPhotoDetail', 18, 80], 'bgPhotoSide']],
    ['Pinselstruktur', 'bgPaintStyle', ['bgPaintStyle', ['bgPaintAmount', 35, 85]]],
    ['Weiche Übermalung', 'bgSoftColor', ['bgSoftColor', ['bgSoftStrength', 20, 55]]],
    ['Licht- und Schattenpinsel', 'bgLightPaintColor', ['bgLightPaintColor', 'bgShadowPaintColor', ['bgLightPaintStrength', 20, 55]]],
    ['Flächenfüllung', 'bgCreativeColor', ['bgCreativeColor', ['bgCreativeTones', 40, 90]]],
    ['Pigmente und Ölstruktur', 'bgOilBrush', ['bgPigmentColors', 'bgPigmentFinish', 'bgOilBrush']],
    ['Farbverteilung', 'bgFlowStyle', ['bgFlowStyle', ['bgFlowFade', 35, 85], ['bgFlowBlend', 45, 90]]],
    ['Farbebenen versetzen', 'bgColorShiftOffset', ['bgColorShiftDirection', ['bgColorShiftOffset', 8, 35], ['bgColorShiftStrength', 30, 80]]],
    ['Spiegelung', 'bgReflectionWaves', [['bgReflectionWaves', 12, 65], ['bgReflectionFade', 20, 75], ['bgReflectionStrength', 25, 80]]],
    ['Figur und Umgebung', 'bgGapStrength', [['bgGapStrength', 30, 75]]],
    ['Überlagerung', 'bgCreativeBlend', ['bgCreativeBlend', ['bgBlendStrength', 35, 90]]],
    ['Lasur', 'bgGlazePreset', [['bgGlazePreset', ['off']], ['bgGlazeStrength', 12, 45]]],
    ['Farbstimmung', 'bgMoodPreset', ['bgMoodPreset', ['bgMoodStrength', 20, 65]]],
    ['Licht- und Schattenfarbe', 'bgSplitLight', ['bgSplitLight', 'bgSplitDark', ['bgSplitStrength', 18, 56]]],
    ['Szenenlicht', 'bgSceneLightAmount', ['bgSceneLightDirection', 'bgSceneLightColor', 'bgSceneShadowColor', ['bgSceneLightAmount', 25, 68], ['bgSceneLightHighlights', 35, 75], ['bgSceneLightShadows', 25, 62]]],
    ['Konturen auflösen', 'bgEdgeStrength', [['bgEdgeWidth', 10, 42], ['bgEdgeStrength', 18, 60]]],
    ['Farbflächen auflösen', 'bgDissolveStrength', [['bgDissolveRange', 10, 40], ['bgDissolveStrength', 20, 75]]],
    ['Spachtelstruktur', 'bgPaletteKnifeSize', [['bgPaletteKnifeSize', 5, 22], ['bgPaletteKnifeCount', 15, 65], 'bgPaletteKnifeDirection', ['bgPaletteKnifeStrength', 28, 72]]],
    ['Umriss', 'bgOutlineWidth', [['bgOutlineWidth', 2, 12], 'bgOutlineColor']],
    ['Echo', 'bgEchoColor', ['bgEchoColor', 'bgEchoDirection', ['bgEchoOffset', 5, 25]]],
    ['Streifen', 'bgStripeCount', ['bgStripeCount', ['bgStripeOffset', 1, 8]]],
    ['Malstudie', 'bgStudyBlur', [['bgStudyBlur', 2, 10], ['bgStudyForms', 2, 6], ['bgStudyColors', 4, 16]]],
    ['Hintergrundfarbe', 'bgColor', ['bgColor']],
    ['Bildhintergrund', 'bgPhotoZoom', [['bgPhotoZoom', 100, 145], ['bgBackdropLight', -25, 22], ['bgBackdropColor', -15, 35]]],
    ['Motiv ins Bild einfügen', 'bgIntegrate', [['bgIntegrate', 45, 90], ['bgLightMix', -25, 25], ['bgColorMix', 15, 50]]],
    ['Muster auf der Figur', '[data-shift-x]', [['[data-scale]', 110, 190], ['[data-shift-x]', -24, 24], ['[data-shift-y]', -22, 22], ['[data-light]', 35, 75]], '[data-shift-y]'],
    ['Motiv auf der Fläche', '[data-motif-x]', [['[data-motif-x]', -16, 16], ['[data-motif-y]', -16, 16]], '[data-motif-y]'],
    ['Räumliche Drehung', '[data-yaw]', [['[data-yaw]', -45, 45], ['[data-pitch]', -30, 30]]],
    ['Falten', '[data-fold-width]', [['[data-fold-width]', 8, 27], ['[data-fold-strength]', 45, 88], ['[data-fold-light]', 35, 75]]],
    ['Vorhang', '[data-curtain-rise]', [['[data-curtain-rise]', 65, 98], ['[data-curtain-sweep]', -50, 50]]],
    ['Bildgeometrie', 'geometry-angle', [['geometry-angle', -7, 7]]],
    ['Farbmischkreis', '.mw-amount-range', [['.mw-amount-range', 150, 880]], '.mw-toolbar']
  ];

  const icon = '<svg aria-hidden="true" focusable="false" width="24" height="24" viewBox="0 0 24 24"><path d="M4 5 9 2h10l3 4v12l-5 4H6l-4-4V8Z" fill="#31665e" stroke="currentColor" stroke-width="1.25"/><rect x="3" y="6" width="15" height="15" rx="3" fill="#fffdf3" stroke="#173c36" stroke-width="1.1"/><path d="m18 7 3-2M18 19l3-2" stroke="#173c36" stroke-width="1.1"/><g fill="#173c36"><circle cx="7" cy="10" r="1.2"/><circle cx="14" cy="10" r="1.2"/><circle cx="10.5" cy="13.5" r="1.2"/><circle cx="7" cy="17" r="1.2"/><circle cx="14" cy="17" r="1.2"/></g></svg>';
  const styles = document.createElement('style');
  styles.textContent = '.atelier-roll{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:5px 0 8px;grid-column:1/-1}.atelier-die{display:inline-flex!important;align-items:center;justify-content:center;gap:6px;min-height:44px;min-width:44px}.atelier-die svg{flex:none}.atelier-roll [hidden],.atelier-die[hidden]{display:none!important}.atelier-roll-back{min-height:44px}[hidden]+.atelier-roll{display:none!important}';
  document.head.append(styles);

  function decorate(button) {
    if (!button || button.classList.contains('atelier-die')) return;
    button.classList.add('atelier-die');
    button.innerHTML = icon + '<span></span>';
    button.lastElementChild.textContent = 'Würfeln';
  }

  const selector = key => key.startsWith('.') || key.startsWith('[') ? key : '#' + key;
  const visible = field => !field.disabled && field.getClientRects().length > 0;
  const palette = ['#eac48b','#d5806d','#952f44','#6d455b','#343c68','#30547c','#56989c',
    '#bed9dc','#536f4c','#829c76','#c9af54','#f4e3c9','#ad7856','#40484b','#6997c8','#936c9c'];

  function pick(items, before) {
    const choices = items.filter(value => value !== before);
    return choices[Math.floor(Math.random() * choices.length)] ?? before;
  }

  function randomValue(field, low, high) {
    if (field.type === 'color') return pick(palette, field.value);
    if (field.tagName === 'SELECT') {
      return pick(Array.from(field.options).filter(option =>
        !option.disabled && !option.hidden && option.value && !((Array.isArray(low) ? low : []).includes(option.value))
      ).map(option => option.value), field.value);
    }
    const min = Number(field.min || 0);
    const max = Number(field.max || 100);
    const step = Number(field.step) || 1;
    const start = Math.ceil((Math.max(min, low ?? min) - min) / step);
    const end = Math.floor((Math.min(max, high ?? max) - min) / step);
    if (end <= start) return field.value;
    const before = Math.round((Number(field.value) - min) / step);
    const count = end - start + 1;
    const omit = before >= start && before <= end;
    let index = start + Math.floor(Math.random() * (count - Number(omit)));
    if (omit && index >= before) index++;
    return String(Number((min + step * index).toFixed(6)));
  }

  function change(field, value) {
    field.value = value;
    field.dispatchEvent(new Event('input', {bubbles:true}));
    field.dispatchEvent(new Event('change', {bubbles:true}));
  }

  function mount(anchor, name, apply, restore, isCurrent=()=>true, label='Würfeln') {
    const row = document.createElement('div');
    row.className = 'atelier-roll';
    const roll = document.createElement('button');
    roll.type = 'button';
    roll.className = 'secondary';
    roll.setAttribute('aria-label', name + ' würfeln');
    roll.title = name + ' würfeln';
    decorate(roll);
    roll.lastElementChild.textContent = label;
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'secondary atelier-roll-back';
    back.textContent = 'Vorheriger Wurf';
    back.hidden = true;
    const status = document.createElement('span');
    status.setAttribute('role','status');
    row.append(roll, back, status);
    anchor.after(row);
    let previous;
    roll.addEventListener('click', () => {
      const result = apply();
      if (result === undefined) {
        status.textContent = 'Zuerst ein Bild oder eine passende Ebene auswählen.';
        return;
      }
      status.textContent = '';
      previous = result;
      back.hidden = false;
    });
    back.addEventListener('click', () => {
      if (isCurrent(previous)) restore(previous);
      else status.textContent = 'Die Einstellungen wurden inzwischen geändert.';
      previous = undefined;
      back.hidden = true;
      roll.focus();
    });
    return row;
  }

  const mounted = new WeakMap();
  function install() {
    for (const [name, first, settings, placement] of profiles) {
      for (const anchor of document.querySelectorAll(selector(placement || first))) {
        let names = mounted.get(anchor);
        if (!names) mounted.set(anchor, names = new Set());
        if (names.has(name)) continue;
        names.add(name);
        const scope = anchor.closest('dialog') || document;
        const row = mount(anchor.closest('label,.control-line') || anchor, name, () => {
          const changes = [];
          const context = document.querySelector('#bgLayerStudyTitle')?.textContent;
          for (const setting of settings) {
            const [key, low, high] = Array.isArray(setting) ? setting : [setting];
            for (const field of scope.querySelectorAll(selector(key))) {
              if (!visible(field)) continue;
              const before = field.value;
              const value = randomValue(field, low, high);
              if (value === before) continue;
              change(field, value);
              changes.push({field, before});
            }
          }
          if (changes.length) return {context, changes:changes.map(item => ({...item, after:item.field.value}))};
        }, previous => {
          for (const {field, before} of previous.changes) change(field, before);
        }, previous => previous.context === document.querySelector('#bgLayerStudyTitle')?.textContent && previous.changes.every(({field, after}) => visible(field) && field.isConnected && field.value === after));
        if (placement === '.mw-toolbar') row.classList.add('atelier-roll-mixer');
      }
    }
    for (const [id, label] of [['transferDice','Vorlagenfarben würfeln'],['bgWeatherShuffle','Wetter neu würfeln'],['bgColorBreakShuffle','Farbflecken neu würfeln'],['bgPaletteKnifeShuffle','Spachtelflächen neu würfeln']]) {
      const button = document.getElementById(id);
      if (!button) continue;
      decorate(button);
      button.title = label;
      button.setAttribute('aria-label', label);
    }
  }

  window.AtelierDice = {mount, decorate};
  let queued = false;
  function schedule() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; install(); });
  }
  document.addEventListener('DOMContentLoaded', () => {
    install();
    new MutationObserver(records => {
      if (records.some(record => Array.from(record.addedNodes).some(node =>
        node.nodeType === 1 && (node.matches('input,select,dialog') || node.querySelector('input,select,dialog'))
      ))) schedule();
    }).observe(document.body, {childList:true, subtree:true});
  });
})();
