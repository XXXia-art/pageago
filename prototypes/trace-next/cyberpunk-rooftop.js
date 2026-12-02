// The rooftop shares the dashboard's local-minute clock. The SVG is mounted on first use.
window.TraceCyberpunkRooftop = (() => {
  'use strict';
  function mix(a, b, t) {
    return a + (b - a) * t;
  }

  function smooth(t) {
    t = Math.min(1, Math.max(0, t));
    return t * t * (3 - 2 * t);
  }

  function rgb(color) {
    if (color.startsWith("rgb(")) return color.match(/\d+/g).map(Number);
    return [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16));
  }

  function tint(a, b, t) {
    return "rgb(" + a.map((value, i) => Math.round(mix(value, b[i], t))).join(",") + ")";
  }

  function ramp(minute, start, end) {
    return smooth((minute - start) / (end - start));
  }

  const lastWatch = {
    sky: ["#101d32", "#344d61", "#607b83"],
    depth: ["#718697", "#789698"],
    deck: ["#344b55", "#233541", "#182834"]
  };

  function materialColors(svg) {
    const rules = [...svg.querySelector("style").sheet.cssRules];
    const palette = name => rules.find(rule => rule.selectorText === "." + name).style;
    const noon = palette("noon"), anchor = palette("sunset"), night = palette("night");
    const quiet = palette("after-hours"), morning = palette("morning");
    const buildings = new Set(["--facade", "--wall-light", "--wall-shadow", "--seam", "--glazing", "--kit", "--shop", "--office"]);
    const properties = [...anchor].filter(key => anchor.getPropertyValue(key).trim().startsWith("#"));
    return properties.map(key => {
      const center = rgb(anchor.getPropertyValue(key).trim());
      const sideKey = key === "--helmet-visor" ? "--visor" : key;
      const overhead = rgb(noon.getPropertyValue(sideKey).trim());
      let early = overhead;
      let late = rgb(night.getPropertyValue(sideKey).trim());
      // The booth glass picks up the blue sky until the attendant's lamp comes on.
      if (key === "--duty") {
        early = rgb("#89959a");
        late = rgb("#f3bd76");
      }
      const afterHours = quiet.getPropertyValue(sideKey).trim();
      const morningColor = morning.getPropertyValue(sideKey).trim() || noon.getPropertyValue(sideKey).trim();
      let exposure = "street";
      if (key.startsWith("--far") || key === "--mist") exposure = "skyline";
      else if (buildings.has(key)) exposure = "walls";
      else if (key === "--duty") exposure = "booth";
      return {key, early, center, late, overhead, quiet: afterHours ? rgb(afterHours) : late, morning: rgb(morningColor), exposure};
    });
  }

  function gradeNight(svg, name, endColors) {
    const stops = [...svg.querySelectorAll("#night-" + name + " stop")].map((node, i) => ({
      node, start: rgb(node.getAttribute("stop-color")), end: rgb(endColors[i])
    }));
    let previous;
    return amount => {
      if (amount === previous) return;
      previous = amount;
      for (const {node, start, end} of stops) node.setAttribute("stop-color", tint(start, end, amount));
    };
  }

  // The sunset and night drawings use different gradient angles and numbers of stops.
  // Pair duplicate end stops so that both the pigment and its position reach the night drawing.
  function gradientBand(svg, name, early, late, blue, nightIndices) {
    const gradient = svg.querySelector("#sunset-" + name);
    const night = svg.querySelector("#night-" + name);
    const directions = ["x1", "y1", "x2", "y2"].map(key => ({
      key, start: Number(gradient.getAttribute(key)), end: Number(night.getAttribute(key))
    }));
    const nightStops = night.querySelectorAll("stop");
    const stops = [...gradient.querySelectorAll("stop")].map((node, i) => {
      const end = nightStops[nightIndices[i]];
      return {
        node, early: rgb(early[i]), center: rgb(node.getAttribute("stop-color")), late: rgb(late[i]),
        blue: rgb(blue[i]), night: rgb(end.getAttribute("stop-color")),
        startOffset: Number(node.getAttribute("offset")), endOffset: Number(end.getAttribute("offset")),
        startOpacity: Number(node.getAttribute("stop-opacity") ?? 1), endOpacity: Number(end.getAttribute("stop-opacity") ?? 1)
      };
    });
    return function paint(side, amount, nightfall, blueWeight) {
      for (const {key, start, end} of directions) {
        gradient.setAttribute(key, mix(start, end, nightfall));
      }
      for (const stop of stops) {
        let color = tint(stop.center, stop[side], amount);
        if (nightfall > 0) {
          const base = stop.late.map((channel, i) => mix(channel, stop.night[i], nightfall));
          color = tint(base, stop.blue, blueWeight);
        }
        stop.node.setAttribute("stop-color", color);
        stop.node.setAttribute("offset", mix(stop.startOffset, stop.endOffset, nightfall));
        stop.node.setAttribute("stop-opacity", mix(stop.startOpacity, stop.endOpacity, nightfall));
      }
    };
  }

  // Use one gradient per daylight surface. Its three anchors come from the actual
  // 08:00, noon and 16:45 paints, including their different gradient angles.
  function createDayGradient(svg, name, indices) {
    const read = (id, map) => {
      const node = svg.querySelector("#" + id + "-" + name);
      const stops = [...node.querySelectorAll("stop")];
      return {
        node,
        direction: ["x1", "y1", "x2", "y2"].map(key => Number(node.getAttribute(key))),
        stops: map.map(i => ({
          color: rgb(stops[i].getAttribute("stop-color")),
          offset: Number(stops[i].getAttribute("offset")),
          opacity: Number(stops[i].getAttribute("stop-opacity") ?? 1)
        }))
      };
    };
    const morning = read("morning", indices), noon = read("day", indices);
    const afternoon = read("sunset", indices.map((_, i) => i));
    const gradient = afternoon.node.cloneNode(true);
    gradient.id = "shift-" + name;
    afternoon.node.after(gradient);
    const stops = [...gradient.querySelectorAll("stop")];
    return (beforeNoon, weight) => {
      const edge = beforeNoon ? morning : afternoon;
      ["x1", "y1", "x2", "y2"].forEach((key, i) =>
        gradient.setAttribute(key, mix(noon.direction[i], edge.direction[i], weight)));
      stops.forEach((stop, i) => {
        const a = noon.stops[i], b = edge.stops[i];
        stop.setAttribute("stop-color", tint(a.color, b.color, weight));
        stop.setAttribute("offset", mix(a.offset, b.offset, weight));
        stop.setAttribute("stop-opacity", mix(a.opacity, b.opacity, weight));
      });
    };
  }

  function createShadows(svg) {
    const posts = svg.querySelector("#post-shadows");
    const bars = svg.querySelector("#crossbar-shadows");
    const originalPosts = posts.getAttribute("d");
    const originalBars = bars.getAttribute("d");
    const silhouettes = ["#bike-shadow", "#rider-shadow"].map(selector => {
      const node = svg.querySelector(selector);
      const {c, d, e, f} = node.transform.baseVal.getItem(0).matrix;
      return {node, c, d, e, f, original: node.getAttribute("transform")};
    });

    // Each segment keeps its own foot and breadth. The leftmost shadow already
    // extends beyond the picture even at the shortest length.
    const postRays = [
      ["M96 235l3-.3", -104, 43, -4, -.2],
      ["M195 233.7l3.2-.3", -63, 43.4, -6, .2],
      ["M336 231.8l3.2-.1", 1.2, 43.4, -5.2, .1],
      ["M452.8 229.9l3.2-.1", 54, 42.1, -6.5, .2]
    ];
    const crossbar = (length, left, right, leftWidth, rightWidth) => {
      const y0 = 236 + (left - 236) * length;
      const y1 = 229 + (right - 229) * length;
      return `M0 ${y0}L536 ${y1}v${rightWidth}L0 ${y0 + leftWidth}z`;
    };

    return length => {
      // At the reference minute use the hand-drawn paths verbatim.
      const rays = () => postRays.map(([foot, dx, dy, width, rise]) =>
        `${foot}l${dx * length} ${dy * length}l${width} ${rise}z`
      ).join("");
      posts.setAttribute("d", length === 1 ? originalPosts : "M14 236l4-.2-18 7v-2z" + rays());
      bars.setAttribute("d", length === 1 ? originalBars :
        crossbar(length, 270, 260.7, 3.4, 1.8) + crossbar(length, 256, 247.8, 2.3, 1.4));
      // Scale the projected displacement from the contact line y=250. Points
      // touching the slab retain their coordinates across both silhouettes.
      for (const {node, c, d, e, f, original} of silhouettes) {
        node.setAttribute("transform", length === 1 ? original :
          `matrix(1 0 ${c * length} ${d * length} ${e * length} ${250 + (f - 250) * length})`);
      }
    };
  }

  function createNightLamps(svg) {
    const byId = id => svg.querySelector("#" + id);
    const carriage = byId("night-train");
    const aperture = byId("night-train-aperture");
    const stationGlass = byId("night-platform-panes");
    const movingGlass = byId("night-passing-panes");
    const puddle = byId("night-platform-reflection");
    const wetTrack = byId("night-passing-reflection");
    const light = byId("car-light-on-deck");
    const shop = byId("night-shop-tube");
    const shopWater = byId("night-shop-reflection");
    const desk = byId("night-duty-desk");
    const deskWater = byId("night-duty-reflection");

    // One service leaves through the east landing. The following service enters from the west.
    return minute => {
      const deskLight = ramp(minute, 1125, 1148) * (1 - ramp(minute, 1162, 1193));
      const shopLight = ramp(minute, 1147, 1172) * (1 - ramp(minute, 1234, 1283));
      desk.setAttribute("opacity", deskLight);
      deskWater.setAttribute("opacity", deskLight);
      shop.setAttribute("opacity", shopLight);
      shopWater.setAttribute("opacity", shopLight);

      // The parked second train becomes the last eastbound service. Once it clears
      // the covered track, both the car and its wet reflection stay out of sight.
      const lastRun = minute >= 1320;
      const morning = minute - 1440;
      let passing = lastRun ? ramp(minute, 1345, 1348) : ramp(minute, 1209, 1212) * (1 - ramp(minute, 1287, 1290));
      let travel;
      const daylight = minute > 480 && minute < 1005;
      if (daylight) {
        // At the anchor minutes the carriage is berthed. On either side of
        // lunch a service clears the bridge before the next enters from the west.
        const departure = minute < 720 ? 555 : 818;
        const arrival = minute < 720 ? 631 : 854;
        passing = ramp(minute, departure - 3, departure) * (1 - ramp(minute, arrival + 17, arrival + 20));
        travel = minute < arrival ? 156 * ramp(minute, departure, departure + 16) :
          -238 * (1 - ramp(minute, arrival, arrival + 17));
      } else if (morning >= 354 && morning < 448) {
        // First service arrives from the west at 05:54, dwells, then clears the east landing.
        travel = -238 * (1 - ramp(morning, 354, 371)) + 156 * ramp(morning, 374, 390);
      } else if (morning >= 448) {
        travel = -238 * (1 - ramp(morning, 448, 466));
        passing = 1 - ramp(morning, 466, 469);
      } else if (lastRun) travel = 156 * ramp(minute, 1348, 1363);
      else if (minute < 1262) travel = 156 * ramp(minute, 1212, 1228);
      else travel = -238 * (1 - ramp(minute, 1262, 1287));
      if (passing) {
        aperture.setAttribute("clip-path", "url(#skybridge-track)");
        carriage.setAttribute("transform", `translate(${travel} 0)`);
        movingGlass.setAttribute("display", "inline");
      } else {
        aperture.removeAttribute("clip-path");
        carriage.removeAttribute("transform");
        movingGlass.setAttribute("display", "none");
      }
      // At rest the panes include the reflected light painted across the platform mullions.
      // During passage the illuminated car runs behind those mullions and diagonal struts.
      stationGlass.setAttribute("fill-opacity", 1 - passing);
      movingGlass.setAttribute("fill-opacity", passing);
      puddle.setAttribute("opacity", .44 * (1 - passing));
      const visible = ramp(travel, -233, -183) * (1 - ramp(travel, 98, 149));
      const reflected = daylight ? .095 : .87 * (1 - .83 * ramp(morning, 365, 457));
      wetTrack.setAttribute("opacity", passing * visible * reflected);
      light.setAttribute("gradientTransform", `translate(${travel * .96} 0)`);
    };
  }

  function createMorningLight(svg, plate, materials) {
    const stops = ["sky", "depth", "deck"].flatMap(name => [...svg.querySelectorAll("#morning-" + name + " stop")]);
    // Sky (3), valley haze (2), wet concrete (3). The last row comes straight from
    // the 08:00 SVG pigments. Light reaches the horizon ahead of the roof.
    const grades = [
      [120, [...lastWatch.sky, ...lastWatch.depth, ...lastWatch.deck]],
      [240, ["#1e3048", "#495f71", "#869199", "#778895", "#8e999e", "#384c58", "#263943", "#1a2a35"]],
      [304, ["#455b7b", "#9499ad", "#d3b2a8", "#8894a8", "#c5acaa", "#465766", "#314452", "#243540"]],
      [365, ["#718caa", "#d3c2bb", "#f1d4ab", "#a3a5ad", "#d4bfae", "#637582", "#465965", "#354754"]],
      [420, ["#86a8ba", "#d3d5c8", "#efdbb6", "#a6b5ba", "#d9cbb4", "#85939a", "#60747d", "#485f6c"]],
      [480, stops.map(stop => stop.getAttribute("stop-color"))]
    ].map(([minute, colors]) => ({minute, colors: colors.map(rgb)}));
    const underpass = svg.querySelector("#underpass-at-night"), fog = svg.querySelector("#underpass-fogbank");
    return minute => {
      const right = grades.findIndex((grade, i) => i > 0 && minute <= grade.minute);
      const from = grades[right - 1], to = grades[right];
      const amount = (minute - from.minute) / (to.minute - from.minute);
      stops.forEach((stop, i) => stop.setAttribute("stop-color", tint(from.colors[i], to.colors[i], amount)));

      const exposure = {
        skyline: ramp(minute, 227, 455), walls: ramp(minute, 258, 468),
        street: ramp(minute, 288, 480), booth: ramp(minute, 370, 447)
      };
      for (const material of materials) {
        plate.style.setProperty(material.key, tint(material.quiet, material.morning, exposure[material.exposure]));
      }
      const glow = ramp(minute, 263, 345) * (1 - .87 * ramp(minute, 369, 466));
      const clearing = ramp(minute, 303, 467);
      plate.style.setProperty("--dawn-skywash", glow * .82);
      plate.style.setProperty("--dawn-clouds", ramp(minute, 255, 331) * (1 - .82 * ramp(minute, 353, 458)) * .79);
      plate.style.setProperty("--dawn-crowns", ramp(minute, 305, 351) * (1 - .29 * ramp(minute, 388, 480)));
      plate.style.setProperty("--dawn-span", ramp(minute, 350, 397) * (1 - .18 * ramp(minute, 421, 480)));
      plate.style.setProperty("--dawn-deck", ramp(minute, 380, 448));
      plate.style.setProperty("--dawn-shadow-scale", mix(1, .56, ramp(minute, 397, 480)));
      underpass.setAttribute("opacity", 1 - .80 * clearing);
      fog.setAttribute("transform", `translate(0 ${-5 + 16 * clearing})`);

      // The attendant switches off the desk lamp as daylight reaches the room.
      // Its amber puddle fades separately from the glints on the passing train.
      plate.style.setProperty("--watch-lamp", 1 - ramp(minute, 369, 395));
      plate.style.setProperty("--lamps", mix(.25, .04, exposure.walls));
      plate.style.setProperty("--train-light", mix(.25, .94, ramp(minute, 339, 354)) * (1 - .75 * ramp(minute, 373, 459)));
      plate.style.setProperty("--pavement-light", mix(.67, .12, clearing));
      plate.style.setProperty("--shop-alpha", mix(.85 * .17, .52, ramp(minute, 396, 471)));
      plate.style.setProperty("--office-alpha", mix(.85 * .19, .56, exposure.walls));
      plate.style.setProperty("--shutter-offset", -36 * ramp(minute, 402, 423) + "px");
    };
  }

  function create(canvas, template) {
    const host = canvas.ownerDocument.createElement('span');
    host.className = 'cyberpunk-rooftop';
    canvas.before(host);
    const root = host.attachShadow({mode: "open"});
    root.append(template.content.cloneNode(true));
    const svg = root.querySelector("svg");
    const find = id => svg.querySelector("#" + id);
    const plate = svg.querySelector("use.sunset");
    const materials = materialColors(svg);
    const sky = gradientBand(svg, "sky",
      ["#99adbd", "#bbbab5", "#e0cbac", "#ead9ba", "#c6bcb0"],
      ["#43536c", "#666782", "#9b7e89", "#ac8e90", "#8a818e"],
      ["#303e61", "#4a547a", "#7881a5", "#ad98a1", "#8c8c9f"], [0, 0, 1, 2, 2]);
    const haze = gradientBand(svg, "depth",
      ["#b8b8ac", "#ded2b2", "#c0b2a2"], ["#8b8290", "#aaa0aa", "#8d8593"],
      ["#74768e", "#a2a0b6", "#888b9d"], [0, 1, 1]);
    const deck = gradientBand(svg, "deck",
      ["#a8a69a", "#8d9591", "#657581"], ["#636774", "#495262", "#303e50"],
      ["#525e70", "#394759", "#283447"], [0, 1, 2]);
    const sun = find("evening-sun"), glow = find("sun-gap"), halo = find("evening-halo");
    const facades = find("evening-facades"), girder = find("evening-girder-glints");
    const rims = find("evening-rims"), wet = find("evening-wet");
    const fixture = find("evening-fixture"), shadows = find("evening-shadows");
    const underpass = find("underpass-at-night"), fog = find("underpass-fogbank");
    const highSky = gradeNight(svg, "sky", lastWatch.sky);
    const canyon = gradeNight(svg, "depth", lastWatch.depth);
    const wetRoof = gradeNight(svg, "deck", lastWatch.deck);
    const projectShadows = createShadows(svg);
    const nightLamps = createNightLamps(svg);
    const paintMorning = createMorningLight(svg, plate, materials);
    // Read the west pigments after the evening painter has produced its first
    // frame. The morning SVG still holds the authored 08:00 pigments here.
    paintEvening(1005);
    const dayGradients = [
      createDayGradient(svg, "sky", [0, 0, 1, 2, 2]),
      createDayGradient(svg, "depth", [0, 1, 1]),
      createDayGradient(svg, "deck", [0, 1, 2])
    ];
    const westColors = materials.map(({key}) => rgb(plate.style.getPropertyValue(key)));
    let lastMinute, period;
    paintDay(720);
    paintMorning(120);

    function paintEvening(minute) {
      const phase = Math.max(-1, Math.min(1, (minute - 1065) / 60));
      const early = phase < 0;
      const amount = Math.abs(phase);
      const side = early ? "early" : "late";
      const afterDusk = Math.max(0, Math.min(1, (minute - 1125) / 195));
      const nightfall = afterDusk * (2 - afterDusk);
      // The roof falls into shade before the thin strip of sky beyond the towers.
      const blueHour = smooth((minute - 1125) / 34) * (1 - smooth((minute - 1159) / 76));
      const lateShift = smooth((minute - 1320) / 240);
      for (const material of materials) {
        const weight = material.key === "--duty" ? amount : mix(amount * (early ? .60 : .84), 1, nightfall);
        const color = lateShift > 0 ? tint(material.late, material.quiet, lateShift) : tint(material.center, material[side], weight);
        plate.style.setProperty(material.key, color);
      }
      sky(side, amount, nightfall, blueHour * .88);
      haze(side, amount, nightfall, blueHour * .65);
      deck(side, amount, 1 - (1 - nightfall) ** 2, blueHour * .45);
      highSky(lateShift);
      canyon(lateShift);
      wetRoof(lateShift);

      // The sun vanishes behind the stepped east tower. Window light persists after occlusion.
      const x = 339 + phase * (early ? 25 : 22);
      const y = 138 + phase * (early ? 27 : 26);
      sun.setAttribute("cx", x);
      sun.setAttribute("cy", y);
      sun.setAttribute("opacity", 1);
      glow.setAttribute("gradientTransform", `translate(${x - 4} ${y + 3}) scale(143 76)`);
      const afterglow = 1 - smooth((minute - 1125) / 31);
      halo.setAttribute("opacity", early ? mix(1, .53, amount) : mix(1, .04, smooth(amount)) * afterglow);
      const direct = early ? 1 : 1 - smooth(amount / .54);
      facades.setAttribute("opacity", early ? mix(1, .41, amount) : direct);
      girder.setAttribute("opacity", early ? mix(1, .55, amount) : direct);
      rims.setAttribute("opacity", early ? mix(1, .32, amount) : direct);
      shadows.setAttribute("opacity", early ? mix(1, .81, amount) : direct);
      projectShadows(1 + phase * (early ? .44 : .58));
      wet.setAttribute("opacity", early ? mix(1, .43, amount) : direct);
      wet.setAttribute("transform", `translate(${phase * 13} 0)`);
      fixture.setAttribute("opacity", early ? mix(1, .06, amount) : 1 - smooth((minute - 1125) / 75));
      const lamps = mix(mix(.19, early ? .03 : .84, amount), 1, nightfall);
      const shutter = smooth((minute - 1385) / 18);
      const shopOff = smooth((minute - 1387) / 17);
      const officesOff = smooth((minute - 1338) / 143);
      plate.style.setProperty("--lamps", mix(lamps, .25, officesOff));
      plate.style.setProperty("--pavement-light", mix(lamps, .67, lateShift));
      plate.style.setProperty("--shop-alpha", mix(mix(.60, early ? .55 : .83, amount), .85, nightfall) * (1 - .83 * shopOff));
      plate.style.setProperty("--office-alpha", mix(mix(.68, early ? .55 : .83, amount), .85, nightfall) * (1 - .81 * officesOff));
      plate.style.setProperty("--shop-wet", .48 * (1 - shopOff));
      plate.style.setProperty("--shutter-offset", mix(-36, 0, shutter) + "px");
      plate.style.setProperty("--watch-lamp", smooth((minute - 1420) / 48));
      const mistLevel = smooth((minute - 1368) / 163);
      underpass.setAttribute("opacity", mistLevel);
      fog.setAttribute("transform", `translate(0 ${8 - 13 * mistLevel})`);
      plate.setAttribute("class", minute >= 1320 ? "night" : "sunset");
      plate.style.removeProperty("--train-light");
    }

    function paintDay(minute) {
      const beforeNoon = minute < 720;
      const east = 1 - ramp(minute, 480, 720);
      const west = ramp(minute, 720, 1005);
      const edge = beforeNoon ? east : west;
      for (const gradient of dayGradients) gradient(beforeNoon, edge);
      materials.forEach((material, i) => {
        const outer = beforeNoon ? material.morning : westColors[i];
        plate.style.setProperty(material.key, tint(material.overhead, outer, edge));
      });
      const set = (key, value) => plate.style.setProperty(key, value);
      // The sky and the highest ledges lose the warm eastern light first. The
      // last reflection remains on the lower slab as the sun crosses the roof.
      set("--dawn-skywash", .13 * .82 * (1 - ramp(minute, 480, 527)));
      set("--dawn-clouds", .18 * .79 * (1 - ramp(minute, 480, 559)));
      set("--dawn-crowns", .71 * (1 - ramp(minute, 480, 638)));
      set("--dawn-span", .82 * (1 - ramp(minute, 480, 665)));
      set("--dawn-deck", east);
      set("--day-morning-turn", beforeNoon ? 1 - east : 0);
      set("--dawn-shadow-scale", mix(.20, .56, east));
      set("--day-noon", 1 - edge);
      set("--day-west-layers", west > 0 ? "inline" : "none");
      set("--lamps", .04 * east + .03 * west);
      set("--pavement-light", .12 * east + .03 * west);
      set("--train-light", .235 * east + .03 * west);
      set("--shop-alpha", .55 - .03 * east);
      set("--office-alpha", .55 + .01 * east);
      set("--shop-wet", .48 * west);
      set("--shutter-offset", "-36px");
      set("--watch-lamp", 0);
      underpass.setAttribute("opacity", .20 * (1 - ramp(minute, 480, 579)));
      fog.setAttribute("transform", `translate(0 ${mix(8, 11, east)})`);

      // A tower's roof catches in the glazing for a few bays at a time. The
      // mullions break the reflection, and the overhead angle clears it at noon.
      const glass = .70 * ramp(minute, 480, 565) * (1 - ramp(minute, 626, 720)) +
        .80 * ramp(minute, 720, 814) * (1 - ramp(minute, 918, 1005));
      set("--day-glass", glass);
      set("--day-glass-travel", mix(0, 265, (minute - 480) / 525) + "px");
      const arc = Math.max(0, (minute - 720) / 285);
      const x = 242 + 72 * arc;
      const y = -35 + 146 * arc;
      sun.setAttribute("cx", x);
      sun.setAttribute("cy", y);
      sun.setAttribute("opacity", ramp(minute, 820, 937));
      glow.setAttribute("gradientTransform", `translate(${x - 4} ${y + 3}) scale(143 76)`);
      halo.setAttribute("opacity", .53 * west);
      facades.setAttribute("opacity", .41 * west);
      girder.setAttribute("opacity", .55 * west);
      rims.setAttribute("opacity", .32 * west);
      fixture.setAttribute("opacity", .06 * west);
      shadows.setAttribute("opacity", .81 * west);
      projectShadows(mix(.26, .56, west));
      wet.setAttribute("opacity", .43 * west);
      wet.setAttribute("transform", `translate(${mix(-56, -13, west)} 0)`);
      plate.setAttribute("class", minute === 720 ? "noon" : "noon day-shift");
    }

    function setMinute(localMinute) {
      if (localMinute === lastMinute) return;
      lastMinute = localMinute;
      // Local 24:00 and 00:00 share a lighting position. Keep the raw minute for the dial.
      const minute = localMinute <= 480 ? localMinute + 1440 : localMinute;
      const next = localMinute > 480 && localMinute < 1005 ? "day" :
        localMinute > 120 && localMinute <= 480 ? "morning" : "evening";
      if (next !== period) {
        if (period === "day") paintDay(720);
        paintMorning(120);
        if (next === "morning") paintEvening(1560);
        if (next === "day") paintEvening(1005);
      }
      if (next === "morning") {
        paintMorning(localMinute);
        plate.setAttribute("class", "night morning");
      } else if (next === "day") paintDay(localMinute);
      else paintEvening(minute);
      period = next;
      nightLamps(minute);
      svg.dataset.minute = String(localMinute);
    }
    return {element: host, setMinute};
  }
  function lightShelter(element, minute) {
    const daylight = ramp(minute, 265, 490) * (1 - ramp(minute, 986, 1170));
    const afterglow = ramp(minute, 940, 1045) * (1 - ramp(minute, 1045, 1145));
    element.style.setProperty('--shelter-daylight', daylight.toFixed(3));
    element.style.setProperty('--shelter-afterglow', afterglow.toFixed(3));
  }
  return Object.freeze({create, lightShelter});
})();
