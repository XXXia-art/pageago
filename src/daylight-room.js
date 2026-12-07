/* Passive Shanghai study, lit for the local time shown on the timeline. */
(() => {
  'use strict';

  // Coordinates are measured on the daytime artwork at the reference size below.
  const W = 1944, H = 809;
  const glass = {left: 457, right: 1133, top: 45, bottom: 445};
  const deskLamp = {x: 1687, y: 279}; // Centre of the LED strip under the lamp head.
  const monitor = {left: 1574, right: 1737, top: 314, bottom: 404};
  const catPlacement = {morning: [1035, 735], bed: [1536, 728], height: 109};
  // Facades measured on the painted skyline, including separate stepped or
  // angled faces. Each row is [top, bottom, upper left/right, lower left/right].
  const facades = [
    [313,363,518,539,518,539], [302,363,557,576,557,576], [305,362,580,602,580,602],
    [284,364,605,624,605,624], [274,363,627,643,627,643], [284,363,731,750,731,750],
    [310,353,779,798,779,798], [318,353,808,824,808,824], [229,321,851,877,844,885],
    [325,360,842,875,842,875], [325,361,880,905,880,905], [186,321,904,928,902,919],
    [198,274,932,935,921,936], [281,349,944,959,944,959], [112,161,979,998,978,999],
    [166,324,978,999,972,1007], [333,362,955,984,955,984], [332,357,987,1009,987,1009],
    [297,363,1020,1046,1020,1046], [299,364,1051,1064,1051,1064], [272,354,1063,1080,1063,1080]
  ];

  const lightStops = [
    [0, 'night'], [285, 'night'], [380, 'dawn'], [435, 'dawn'],
    [585, 'day'], [925, 'day'], [1040, 'golden'], [1060, 'golden'],
    [1135, 'blue'], [1170, 'blue'], [1255, 'night'], [1440, 'night']
  ];

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  function ease(a, b, value) {
    const t = clamp((value - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function makeCanvas(doc, width, height) {
    const canvas = doc.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  function lighting(minute) {
    let i = 1;
    while (i < lightStops.length - 1 && lightStops[i][0] < minute) i++;
    const [start, from] = lightStops[i - 1], [end, to] = lightStops[i];
    return {from, to, mix: ease(start, end, minute)};
  }
  function closure(minute) {
    return 1 - ease(320, 440, minute) + ease(1245, 1355, minute);
  }

  function softPool(x, y, cx, cy, rx, ry) {
    const u = (x - cx) / rx, v = (y - cy) / ry;
    const weight = Math.max(0, 1 - u*u - v*v);
    return weight*weight;
  }

  // Bake indirect room light, the window view and the two desk emitters once
  // per backing size. Direct sun is projected separately while the dial moves.
  function prepareLightPlates(doc, day, width, height) {
    const original = makeCanvas(doc, width, height);
    const reader = original.getContext('2d', {willReadFrequently: true});
    reader.drawImage(day, 0, 0, width, height);
    const source = reader.getImageData(0, 0, width, height).data;
    const plates = {day: original};
    const phases = {};
    for (const name of ['dawn', 'golden', 'blue', 'night']) {
      plates[name] = makeCanvas(doc, width, height);
      phases[name] = reader.createImageData(width, height);
    }
    const dawn = phases.dawn.data, gold = phases.golden.data;
    const blue = phases.blue.data, night = phases.night.data;
    for (let y = 0; y < height; y++) {
      const ay = (y + .5) * H / height;
      const horizon = ease(35, 372, ay);
      const skyHeight = 1-ease(351, 377, ay);
      const headDistance = ay-deskLamp.y;
      const coneWidth = 68 + Math.max(0, headDistance)*.99;
      for (let x = 0; x < width; x++) {
        const ax = (x + .5) * W / width, i = 4 * (y * width + x);
        const r = source[i], g = source[i+1], b = source[i+2];
        // Reflected window light reaches the surrounding wall, bed and shelves
        // from different directions before and after noon.
        const east = softPool(ax, ay, 1045, 390, 910, 690);
        const west = softPool(ax, ay, 471, 464, 840, 595);
        const skylight = softPool(ax, ay, 790, 229, 724, 566);
        dawn[i] = r*(.65 + .17*east) + 8;
        dawn[i+1] = g*(.67 + .11*east) + 11;
        dawn[i+2] = b*(.76 + .04*east) + 16;
        gold[i] = r*(.73 + .36*west) + 14;
        gold[i+1] = g*(.66 + .21*west) + 8;
        gold[i+2] = b*(.65 + .07*west) + 14;

        let lamp = 0, screen = 0, strip = 0, face = 0;
        if (ax > 1300 && ay > 212) {
          // Light under the lamp grows wider with distance from its shade,
          // catches on the horizontal worktop and dies at its front lip.
          const wall = softPool(ax, ay, deskLamp.x+.17*headDistance, 370, coneWidth, 151)
            * ease(-12, 27, headDistance) * (1-ease(442, 462, ay));
          const tabletop = softPool(ax, ay, 1703, 451, 244, 21);
          const cabinet = softPool(ax, ay, 1788, 471, 135, 189) * .19;
          const floorBounce = softPool(ax, ay, 1790, 665, 252, 64) * .095;
          lamp = .53*wall + .87*tabletop + cabinet + floorBounce;
          const ledY = deskLamp.y - .026*(ax-deskLamp.x);
          strip = (1-ease(40, 51, Math.abs(ax-deskLamp.x)))
            * (1-ease(1.1, 4.8, Math.abs(ay-ledY)));

          // Light travels left from the display. The two patches on skin,
          // a hood rim and the near hands follow the seated illustration.
          const skin = ease(7, 43, r-b);
          face = softPool(ax, ay, 1504, 351, 43, 48)*skin;
          const hands = softPool(ax, ay, 1582, 437, 62, 22)*skin;
          const cuff = softPool(ax, ay, 1528, 413, 73, 50);
          screen = .86*face + .77*hands + .28*cuff
            + .12*softPool(ax, ay, 1564, 359, 192, 107);
        }
        // Preserve material colours in each light pool. Cool screen spill and
        // warm task light can overlap, for example at the fingers.
        blue[i]   = r*(.34 + .09*skylight + .57*lamp + .20*screen) + 8;
        blue[i+1] = g*(.39 + .10*skylight + .40*lamp + .30*screen) + 12;
        blue[i+2] = b*(.55 + .12*skylight + .15*lamp + .40*screen) + 20;
        night[i]   = r*(.125 + .025*skylight + .96*lamp + .38*screen) + 6 + 23*lamp;
        night[i+1] = g*(.145 + .04*skylight + .63*lamp + .50*screen) + 8 + 14*lamp + 4*face;
        night[i+2] = b*(.235 + .07*skylight + .29*lamp + .67*screen) + 13 + 5*lamp + 6*face;
        if (strip) {
          const emitter = strip * ease(130, 221, g);
          night[i] += (255-night[i])*emitter; blue[i] += (255-blue[i])*emitter;
          night[i+1] += (237-night[i+1])*emitter; blue[i+1] += (237-blue[i+1])*emitter;
          night[i+2] += (202-night[i+2])*emitter; blue[i+2] += (202-blue[i+2])*emitter;
        }
        // Preserve the self-lit display in its actual perspective; the paper
        // note overlaps its lower right corner and catches the desk lamp.
        const trim = (ax-monitor.left)*.027;
        if (ax >= monitor.left && ax < monitor.right && ay > monitor.top-trim &&
            ay < monitor.bottom-trim && (ax < 1702 || ay < 391)) {
          blue[i] = r*.92+5; blue[i+1] = g*.99+7; blue[i+2] = b*1.11+8;
          night[i] = r*.94+7; night[i+1] = g*1.02+9; night[i+2] = b*1.18+11;
        }
        if (ax > glass.left && ax < glass.right && ay >= glass.top && ay < glass.bottom) {
          // Sky and river share a horizon, with clear air above the towers
          // and broken reflections below them. Keep the painted silhouettes
          // and cloud modelling in the source luminance.
          const aperture = ease(glass.left, glass.left+2, ax)*(1-ease(glass.right-2, glass.right, ax));
          const cloud = ease(142, 240, r);
          const sky = aperture*skyHeight*ease(214, 246, b)*ease(146, 189, g);
          const water = aperture*ease(375, 387, ay)*(1-ease(440,445,ay))
            * ease(5,38,b-r);
          const sunrise = softPool(ax, ay, 556, 330, 329, 217);
          const sunset = softPool(ax, ay, 1054, 343, 419, 266);
          dawn[i] += sky*(132 + 78*horizon + 38*sunrise + 13*cloud - dawn[i]) + water*(15+15*sunrise);
          dawn[i+1] += sky*(155 + 41*horizon + 13*sunrise + 20*cloud - dawn[i+1]) + water*4;
          dawn[i+2] += sky*(190 - 14*horizon + 12*cloud - dawn[i+2]);
          gold[i] += sky*(111 + 123*horizon + 45*sunset + 34*cloud - gold[i]) + water*(29+29*sunset);
          gold[i+1] += sky*(124 + 36*horizon + 33*sunset + 25*cloud - gold[i+1]) + water*(4+8*sunset);
          gold[i+2] += sky*(169 - 50*horizon + 5*sunset + 18*cloud - gold[i+2]) - water*9;
          blue[i] += sky*(40 + 77*horizon + 16*sunset + 6*cloud - blue[i]);
          blue[i+1] += sky*(57 + 34*horizon + 7*cloud - blue[i+1]);
          blue[i+2] += sky*(109 + 18*horizon + 6*cloud - blue[i+2]);
          night[i] += sky*(10 + 19*horizon + 2*cloud - night[i]);
          night[i+1] += sky*(18 + 18*horizon + 2*cloud - night[i+1]);
          night[i+2] += sky*(37 + 24*horizon + 3*cloud - night[i+2]);
        }
        dawn[i+3] = gold[i+3] = blue[i+3] = night[i+3] = source[i+3];
      }
    }
    for (const name of Object.keys(phases)) {
      plates[name].getContext('2d').putImageData(phases[name], 0, 0);
    }
    return plates;
  }

  function lampLevel(minute, group = 0) {
    return Math.max(1 - ease(276, 376, minute), ease(1030 + group*12, 1125 + group*12, minute));
  }

  const city = {x:500, y:90, w:592, h:353};

  function prepareCity(doc) {
    const groups = Array.from({length:3}, () => makeCanvas(doc, city.w, city.h));
    const ink = groups.map(layer => {
      const ctx = layer.getContext('2d');
      ctx.translate(-city.x, -city.y);
      clipBehindPiano(ctx);
      return ctx;
    });
    const colors = ['#f5d499','#bdd7e6','#e7dec4','#f1b773'];
    facades.forEach(([top,bottom,tl,tr,bl,br], i) => {
      const ctx = ink[i%3];
      for (let y = top, row = 0; y+2 < bottom; y += 4.6, row++) {
        const t = (y-top)/(bottom-top);
        const left = tl+(bl-tl)*t, right = tr+(br-tr)*t;
        for (let x = left+1, col = 0; x+2 < right; x += 3.8, col++) {
          const seed = (i*17 + row*31 + col*11 + col*row*7) % 43;
          if (seed < 23) continue;
          ctx.fillStyle = colors[(i+col)%colors.length];
          ctx.globalAlpha = .32 + (seed%5)*.12;
          ctx.fillRect(x,y,seed%7 === 0 ? 2.8 : 1.7,1.4);
        }
      }
      for (let j = 0; j < 6; j++) {
        const x = (bl+br)/2 + Math.sin(i*3+j*7)*4;
        ctx.fillStyle = colors[i%colors.length];
        ctx.globalAlpha = .38 - j*.045;
        ctx.fillRect(x,385+j*9+Math.sin(i+j)*2,2.6+j*1.1,1.4);
      }
    });
    const pearl = ink[1];
    pearl.fillStyle = '#ffa1ad';
    for (const [y,r] of [[170,17.5],[294,21.5]]) {
      for (let x = -r; x <= r; x += 3.1) {
        const curve = 1-(x/r)**2;
        pearl.globalAlpha = .48+.48*curve;
        pearl.fillRect(692+x, y+2.6*curve, 2, 1.8);
      }
    }
    return groups;
  }

  function cityLights(ctx, groups, minute) {
    if (minute >= 376 && minute <= 1030) return;
    ctx.save();
    groups.forEach((layer, i) => {
      ctx.globalAlpha = lampLevel(minute, i*2);
      if (ctx.globalAlpha > 0) ctx.drawImage(layer, city.x, city.y);
    });
    ctx.restore();
  }

  function clipBehindPiano(ctx) {
    // The hem hangs behind the piano, its score, the sill books and the duvet.
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.moveTo(538, 494);
    ctx.lineTo(538, 465);
    ctx.lineTo(553, 452);
    ctx.lineTo(655, 452);
    ctx.lineTo(660, 426);
    ctx.quadraticCurveTo(661, 423, 665, 422);
    ctx.lineTo(698, 420);
    ctx.lineTo(699, 408);
    ctx.lineTo(741, 408);
    ctx.lineTo(755, 410);
    ctx.lineTo(764, 408);
    ctx.lineTo(812, 408);
    ctx.lineTo(813, 420);
    ctx.lineTo(847, 422);
    ctx.lineTo(852, 426);
    ctx.lineTo(855, 452);
    ctx.lineTo(949, 452);
    ctx.lineTo(963, 466);
    ctx.lineTo(963, 494);
    ctx.closePath();
    ctx.moveTo(981, 461);
    ctx.lineTo(1062, 461);
    ctx.lineTo(1063, 483);
    ctx.lineTo(1069, 485);
    ctx.lineTo(1069, 492);
    ctx.lineTo(976, 492);
    ctx.lineTo(976, 481);
    ctx.lineTo(981, 480);
    ctx.closePath();
    ctx.moveTo(431, 470);
    ctx.quadraticCurveTo(462, 469, 477, 486);
    ctx.lineTo(433, 487);
    ctx.closePath();
    ctx.clip('evenodd');
  }

  function createSurface(doc, day, linen, width, height) {
    return {
      width, height, lights: prepareLightPlates(doc, day, width, height),
      city: prepareCity(doc), sun: window.TraceStudySun.create(doc),
      curtains: window.TraceStudyCurtains.create(doc, width, height, linen),
      typing: window.TraceStudyTyping.create(doc),
      paintedMinute: null
    };
  }

  function paintStudy(ctx, surface, cat, minute) {
    const {from, to, mix} = lighting(minute);
    ctx.resetTransform();
    ctx.drawImage(surface.lights[from], 0, 0);
    if (from !== to && mix > 0) {
      ctx.globalAlpha = mix;
      ctx.drawImage(surface.lights[to], 0, 0);
      ctx.globalAlpha = 1;
    }
    ctx.setTransform(surface.width / W, 0, 0, surface.height / H, 0, 0);
    cityLights(ctx, surface.city, minute);
    ctx.save();
    clipBehindPiano(ctx);
    surface.curtains.draw(ctx, minute, closure(minute));
    ctx.restore();
    const pet = window.TraceDaylightCat.poseAt(ctx, cat, minute, catPlacement);
    surface.sun.draw(ctx, minute, pet);
    window.TraceDaylightCat.draw(ctx, pet);
    ctx.resetTransform();
  }

  function create({canvas}) {
    const doc = canvas.ownerDocument, view = doc.defaultView;
    const ctx = canvas.getContext('2d'), files = window.TRACE_DAYLIGHT_IMAGES;
    const reduced = view.matchMedia('(prefers-reduced-motion: reduce)');
    const themedScenes = view.TraceThemeScenes?.create(doc);
    const rooftopArt = view.TraceCyberpunkRooftop;
    const shelter = doc.getElementById('rooftop-shelter');
    const appearance = () => doc.documentElement.dataset.appearanceTheme;
    let images = null, surface = null;
    let studyLoading = false, studyFailed = false;
    let frame = 0, timer = 0, studyMinute = 540, dialMinute = 540;
    let themeSeconds = 0, typingSeconds = 0, lastFrame = null;
    const typingInterval = 1000 / 30;
    let nextTypingFrame = 0;
    let visible = false, disposed = false;

    function schedule() {
      if (!disposed && visible && !doc.hidden && !frame) frame = view.requestAnimationFrame(paint);
    }

    function animationState() {
      view.clearTimeout(timer);
      view.cancelAnimationFrame(frame);
      frame = 0;
      timer = 0;
      lastFrame = null;
      nextTypingFrame = 0;
      if (visible && !doc.hidden && !disposed) schedule();
    }

    function paint(now) {
      frame = 0;
      view.clearTimeout(timer);
      timer = 0;
      if (!visible || disposed || doc.hidden) return;
      const theme = appearance();
      const minute = theme === 'cyberpunk' ? dialMinute : studyMinute;
      if (!ctx) return;
      const bounds = canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const dpr = Math.min(2, view.devicePixelRatio || 1);
      const width = Math.max(1,Math.round(bounds.width*dpr));
      const height = Math.max(1,Math.round(bounds.height*dpr));
      if (width !== canvas.width || height !== canvas.height) {
        canvas.width = width;
        canvas.height = height;
      }
      const delta = lastFrame === null || reduced.matches ? 0 : Math.min(.4, Math.max(0, (now-lastFrame)/1000));
      lastFrame = now;
      if (themedScenes?.has(theme)) {
        themeSeconds += delta;
        const seconds = reduced.matches ? 0 : themeSeconds;
        themedScenes.draw(ctx, theme, minute, Math.floor(seconds/.24) % 264);
        delete canvas.dataset.activity;
        if (!reduced.matches) timer = view.setTimeout(schedule, 240);
      } else {
        if (!images) {
          ctx.clearRect(0, 0, width, height);
          canvas.dataset.daylightReady = studyFailed ? 'error' : 'false';
          loadStudy();
          return;
        }
        if (!surface || surface.width !== width || surface.height !== height) {
          surface = createSurface(doc, images.day, images.linen, width, height);
        }
        const relight = surface.paintedMinute !== minute || canvas.dataset.activity !== 'code';
        if (relight) {
          paintStudy(ctx, surface, images.cat, minute);
          surface.paintedMinute = minute;
          surface.typing.capture(ctx);
        }
        if (reduced.matches) {
          surface.typing.draw(ctx, 0);
        } else {
          typingSeconds += delta;
          const due = now + .5 >= nextTypingFrame;
          if (relight || due) surface.typing.draw(ctx, typingSeconds);
          if (due) nextTypingFrame = now + typingInterval;
          // Only the hand patch wakes at rest. A new dial position still goes
          // directly to the next display frame, including on high-refresh screens.
          timer = view.setTimeout(schedule, Math.max(1, nextTypingFrame - now - 4));
        }
        canvas.dataset.activity = 'code';
      }
      const wholeMinute = String(Math.floor(minute));
      if (canvas.dataset.minute !== wholeMinute) canvas.dataset.minute = wholeMinute;
      if (canvas.dataset.daylightReady !== 'true') canvas.dataset.daylightReady = 'true';
    }

    const resize = new ResizeObserver(schedule), intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      animationState();
      if (visible) schedule();
    });
    // The shelter can still be in view when a short window crops out the scene.
    function lightShelter() {
      if (shelter && appearance() === 'cyberpunk' && !doc.documentElement.hasAttribute('data-embed')) {
        rooftopArt.lightShelter(shelter, dialMinute);
      }
    }
    function handleVisibility() {
      animationState();
      if (!doc.hidden) schedule();
    }
    function handleMotionPreference() {
      animationState();
      schedule();
    }
    function handleAppearance() {
      lightShelter();
      if (!themedScenes?.has(appearance())) loadStudy();
      animationState();
      schedule();
    }
    resize.observe(canvas);
    intersection.observe(canvas);
    doc.addEventListener('visibilitychange', handleVisibility);
    doc.addEventListener('pageago:appearance-change', handleAppearance);
    reduced.addEventListener('change', handleMotionPreference);
    canvas.dataset.daylightReady = 'false';
    handleAppearance();

    function loadStudy() {
      if (studyLoading || studyFailed || images || disposed) return;
      studyLoading = true;
      Promise.all(['day', 'floor', 'window', 'linen', 'badges', 'cat'].map(async name => {
        const image = new Image();
        image.src = files[name];
        await image.decode();
        return [name,image];
      })).then(entries => {
        if (disposed) return;
        const {day, floor, window: bareWindow, linen, badges, cat} = Object.fromEntries(entries);
        // The artist's floor plate includes the original contact shadows. Its
        // feathered top edge meets the illustration just above the floorboards.
        const ambient = makeCanvas(doc, W, H);
        const coat = ambient.getContext('2d');
        coat.drawImage(day, 0, 0, W, H);
        coat.drawImage(floor, 0, 616);
        coat.drawImage(bareWindow, 433, 20);
        // Mount the pins before lighting the room so the enamel takes the same
        // dusk and lamplight as the wall instead of glowing above the desk.
        coat.drawImage(badges, 1447, 45, 459, 219);
        images = {day: ambient, linen, cat};
        animationState();
        schedule();
      }).catch(() => {
        studyFailed = true;
        if (!disposed && !themedScenes?.has(appearance())) canvas.dataset.daylightReady = 'error';
      });
    }

    return {
      setMinute(localMinute) {
        if (!Number.isFinite(localMinute) || disposed) return;
        const next = clamp(localMinute, 0, 1440);
        if (studyMinute === next) return;
        studyMinute = next;
        if (appearance() !== 'cyberpunk' && visible && !doc.hidden) schedule();
      },
      // A fresh day opens the study in morning light. The city reads the
      // actual dial face, including its noon overview and cancelled previews.
      setDialMinute(value) {
        if (disposed || !Number.isFinite(value)) return;
        view.PageAgoThemeMedia?.setMinute(value);
        view.PageAgoThemeStage?.setMinute(value);
        if (value === dialMinute) return;
        dialMinute = value;
        if (appearance() !== 'cyberpunk') return;
        lightShelter();
        if (visible && !doc.hidden) schedule();
      },
      dispose() {
        disposed = true;
        resize.disconnect();
        intersection.disconnect();
        reduced.removeEventListener('change', handleMotionPreference);
        doc.removeEventListener('visibilitychange', handleVisibility);
        doc.removeEventListener('pageago:appearance-change', handleAppearance);
        view.clearTimeout(timer);
        view.cancelAnimationFrame(frame);
        surface = images = null;
      }
    };
  }

  window.TraceDaylightRoom = Object.freeze({create});
})();
