/* A pair of sill-length washed-linen curtains, registered to the apartment. */
(() => {
  'use strict';

  const leftHook = 445, rightHook = 1145, rail = 20, drop = 462;
  const stops = [
    [0, 'night'], [300, 'night'], [400, 'dawn'], [440, 'dawn'],
    [585, 'day'], [925, 'day'], [1040, 'gold'], [1060, 'gold'],
    [1135, 'dusk'], [1170, 'dusk'], [1255, 'night'], [1440, 'night']
  ];
  // Colour reflected by the fibres. Transmission comes separately from the
  // density of the weave, so a lit tower still reads through the closed pair.
  const yarn = {
    day:   {rgb:[231, 225, 211], contrast:1.10, opacity:.61},
    dawn:  {rgb:[201, 193, 182], contrast:.98,  opacity:.57},
    gold:  {rgb:[235, 200, 171], contrast:1.05, opacity:.60},
    dusk:  {rgb:[130, 139, 158], contrast:.82,  opacity:.54},
    night: {rgb:[83, 88, 103],   contrast:.65,  opacity:.44}
  };

  function clothCanvas(doc, w, h) {
    const canvas = doc.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
  }

  function lightAt(minute) {
    let i = 1;
    while (i < stops.length-1 && minute > stops[i][0]) i++;
    const [a, from] = stops[i-1], [b, to] = stops[i];
    const t = Math.min(1, Math.max(0, (minute-a)/(b-a)));
    return {from, to, mix:t*t*(3-2*t)};
  }

  function makePanel(doc, raw, w, h, side) {
    const phase = side ? 2.3 : .4;
    const plates = {}, layers = {};
    for (const name of Object.keys(yarn)) {
      plates[name] = clothCanvas(doc, w, h);
      layers[name] = plates[name].getContext('2d').createImageData(w,h);
    }
    const tones = Object.entries(yarn);
    for (let y = 0; y < h; y++) {
      const v = (y+.5)/h;
      // Both panels hang freely from the rail. Their selvedges bow a little
      // under their own weight and the hems flare out over the sill.
      const outer = .006 + .004*Math.sin(v*5.3 + phase);
      // The left return bows in lower down than its partner. Use one loose
      // sweep down a selvedge instead of repeating a wave along the edge.
      const bowHeight = side ? .33 : .67;
      const bow = Math.exp(-((v-bowHeight)**2)/(side ? .059 : .040));
      const inner = .967 + .027*v - (side ? .018 : .035)*bow + .003*Math.sin(v*4+phase);
      const header = 9*Math.exp(-v*43);
      for (let x = 0; x < w; x++) {
        const u = ((x+.5)/w-outer)/(inner-outer);
        if (u <= 0 || u >= 1) continue;
        // A weighted double hem hangs almost level. One broad fold lifts the
        // edge by two or three artwork pixels; the two panels settle differently.
        const lifted = Math.exp(-((u-(side ? .70 : .32))**2)/(side ? .022 : .042));
        const hem = .981 + (side ? -.003 : .004)*u - .005*lifted;
        const below = (hem-v)*h;
        if (below <= 0) continue;
        // Sample different parts of the same cloth for each panel. Its fine
        // slubs, hand-pressed creases and bottom hem are painted into the map.
        const tu = side ? .985-.97*u+.009*Math.sin(v*5.2+u*8) : .015+.963*u;
        const tx = Math.max(0, Math.min(w-1, Math.floor(tu*w)));
        const ty = Math.min(h-1, Math.floor(v/hem*.985*h));
        const grey = raw[4*(ty*w+tx)];
        const shade = grey-209;
        const fold = Math.max(-.22, Math.min(.92, -shade/64));
        const distance = Math.min(u,1-u)*360;
        const selvedge = Math.max(0, 1-distance/3.5);
        const hemDepth = (hem-v)*drop;
        const doubled = Math.max(0, Math.min(1,(13-hemDepth)/1.5));
        const fringe = Math.min(1, below, u*w, (1-u)*w);
        const i = 4*(y*w+x);
        for (const [name, material] of tones) {
          const px = layers[name].data;
          const soft = shade*material.contrast - header - 5*doubled;
          for (let c=0; c<3; c++) px[i+c] = material.rgb[c]+soft;
          px[i+3] = 255*fringe*Math.min(.93, material.opacity+.32*fold+.13*doubled+.12*selvedge);
        }
      }
    }
    for (const [name, bitmap] of Object.entries(plates)) {
      bitmap.getContext('2d').putImageData(layers[name],0,0);
    }
    return {plates, tint:clothCanvas(doc,w,h)};
  }

  function tint(panel, {from, to, mix}) {
    if (from === to || mix === 0) return panel.plates[from];
    if (mix === 1) return panel.plates[to];
    // Interpolate premultiplied colour and coverage together. Ordinary
    // source-over blending of gauze would reveal more glass mid-transition.
    const out = panel.tint, ctx = out.getContext('2d');
    ctx.clearRect(0,0,out.width,out.height);
    ctx.globalAlpha = 1-mix;
    ctx.drawImage(panel.plates[from],0,0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = mix;
    ctx.drawImage(panel.plates[to],0,0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    return out;
  }

  function create(doc, width, height, linen) {
    const w = Math.max(64, Math.min(390,Math.ceil(width*375/1944)));
    const h = Math.max(90, Math.min(490,Math.ceil(height*drop/809)));
    const sample = clothCanvas(doc,w,h).getContext('2d',{willReadFrequently:true});
    sample.drawImage(linen,0,0,w,h);
    const raw = sample.getImageData(0,0,w,h).data;
    const panels = [0,1].map(side=>makePanel(doc,raw,w,h,side));
    function draw(ctx, minute, amount) {
      const light = lightAt(minute), gathered = 1-amount;
      for (let side=0; side<2; side++) {
        const closed = side ? 366 : 367, open = side ? 103 : 89;
        const span = open+(closed-open)*amount;
        const image = tint(panels[side], light);
        ctx.save();
        ctx.translate(side ? rightHook : leftHook, rail);
        ctx.scale(side ? -1 : 1, 1);
        ctx.drawImage(image,0,0,span,drop);
        // More layers of linen lie in the same space as the rings gather.
        if (gathered > 0) {
          ctx.globalAlpha = gathered*.93;
          ctx.drawImage(image,0,0,span,drop);
        }
        ctx.restore();
      }
    }
    return {draw};
  }

  window.TraceStudyCurtains = Object.freeze({create});
})();
