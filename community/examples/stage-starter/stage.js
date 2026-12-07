/* Example interactive Three.js 3D stage for PageAgo.
   Receives anonymized { minute, scrubbing, activityLevel, reducedMotion } via postMessage.
   Supports mouse orbit drag and click-to-pulse interaction with zero access to browsing history. */
(() => {
  'use strict';

  const state = {
    minute: 720,
    scrubbing: false,
    activityLevel: 2,
    reducedMotion: false,
  };

  let targetYaw = 0, targetPitch = 0.18, yaw = 0, pitch = 0.18;
  let dragging = false, lastX = 0, lastY = 0, moved = 0, pulse = 0;
  const hud = document.getElementById('hud');

  function formatClock(m) {
    const total = Math.round(m) % 1440;
    const hh = String(Math.floor(total / 60)).padStart(2, '0');
    const mm = String(total % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  window.addEventListener('message', event => {
    const data = event.data;
    if (!data || typeof data !== 'object') return;
    const next = data.type === 'pageago:init' ? data.state : data.type === 'pageago:state' ? data : null;
    if (!next) return;
    if (Number.isFinite(next.minute)) state.minute = next.minute;
    if (typeof next.scrubbing === 'boolean') state.scrubbing = next.scrubbing;
    if (Number.isInteger(next.activityLevel)) state.activityLevel = next.activityLevel;
    if (typeof next.reducedMotion === 'boolean') state.reducedMotion = next.reducedMotion;
    if (hud) hud.textContent = `${formatClock(state.minute)} · LEVEL ${state.activityLevel} · DRAG OR CLICK`;
  });

  window.addEventListener('pointerdown', e => {
    dragging = true;
    moved = 0;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('pointermove', e => {
    if (!dragging) {
      const nx = (e.clientX / (window.innerWidth || 1) - 0.5) * 0.25;
      const ny = (e.clientY / (window.innerHeight || 1) - 0.5) * 0.18;
      targetYaw += (nx - targetYaw) * 0.05;
      return;
    }
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    moved += Math.hypot(dx, dy);
    targetYaw += dx * 0.008;
    targetPitch = Math.max(-0.7, Math.min(0.85, targetPitch + dy * 0.006));
  });
  window.addEventListener('pointerup', () => {
    if (dragging && moved < 6) {
      pulse = 1;
      window.parent.postMessage({type: 'pageago:stage-sound', cue: 'select'}, '*');
    }
    dragging = false;
  });

  if (typeof window.THREE === 'object') {
    const THREE = window.THREE;
    const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    document.body.prepend(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 2.4, 0.1, 100);
    const rig = new THREE.Group();
    scene.add(rig);

    const planet = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.08, 2),
      new THREE.MeshStandardMaterial({color: 0x3b6ea8, roughness: 0.42, metalness: 0.18, flatShading: true})
    );
    rig.add(planet);

    const ringMat = new THREE.MeshBasicMaterial({color: 0xf4a261, transparent: true, opacity: 0.72});
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.022, 12, 96), ringMat);
    innerRing.rotation.x = Math.PI * 0.42;
    rig.add(innerRing);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.25, 0.015, 12, 110),
      new THREE.MeshBasicMaterial({color: 0x8fb8ed, transparent: true, opacity: 0.45})
    );
    outerRing.rotation.x = Math.PI * 0.56;
    outerRing.rotation.y = 0.35;
    rig.add(outerRing);

    const moon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 1),
      new THREE.MeshStandardMaterial({color: 0xffe4b5, emissive: 0xf4a261, emissiveIntensity: 0.45})
    );
    rig.add(moon);

    const satellites = Array.from({length: 4}, (_, i) => {
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.09, 0),
        new THREE.MeshBasicMaterial({color: 0xf4a261})
      );
      crystal.userData.phase = (i * Math.PI) / 2;
      rig.add(crystal);
      return crystal;
    });

    const starPositions = new Float32Array(160 * 3);
    for (let i = 0; i < 160; i++) {
      starPositions[i * 3] = (Math.sin(i * 12.9898) * 0.5) * 18;
      starPositions[i * 3 + 1] = (Math.cos(i * 78.233) * 0.5) * 9;
      starPositions[i * 3 + 2] = -4 - (i % 9);
    }
    const stars = new THREE.BufferGeometry();
    stars.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    scene.add(new THREE.Points(stars, new THREE.PointsMaterial({color: 0xdbeafe, size: 0.055})));

    const ambient = new THREE.AmbientLight(0x33486e, 1.15);
    const sun = new THREE.DirectionalLight(0xffdca8, 2.4);
    scene.add(ambient, sun);

    function resize() {
      const w = window.innerWidth || 600, h = window.innerHeight || 250;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    }
    window.addEventListener('resize', resize);
    resize();

    let spin = 0;
    function tick() {
      const dayAngle = (state.minute / 1440) * Math.PI * 2 - Math.PI / 2;
      sun.position.set(Math.cos(dayAngle) * 6, Math.sin(dayAngle) * 3.5 + 1.2, 4);
      moon.position.set(Math.cos(dayAngle) * 1.75, Math.sin(dayAngle) * 0.42, Math.sin(dayAngle) * 1.75);

      yaw += (targetYaw - yaw) * 0.1;
      pitch += (targetPitch - pitch) * 0.1;
      camera.position.set(Math.sin(yaw) * 5.2, Math.sin(pitch) * 3.2, Math.cos(yaw) * 5.2);
      camera.lookAt(0, 0, 0);

      if (!state.reducedMotion) {
        spin += state.scrubbing ? 0.045 : 0.005;
        planet.rotation.y = spin;
        outerRing.rotation.z = -spin * 0.6;
      }
      pulse = Math.max(0, pulse - 0.035);
      const scale = 1 + Math.sin(pulse * Math.PI) * 0.22;
      planet.scale.setScalar(scale);
      ringMat.opacity = 0.68 + pulse * 0.32;

      satellites.forEach((sat, index) => {
        sat.visible = index < state.activityLevel;
        const a = spin * 1.6 + sat.userData.phase;
        sat.position.set(Math.cos(a) * 2.25, Math.sin(a * 2) * 0.28, Math.sin(a) * 2.25);
      });

      renderer.render(scene, camera);
      requestAnimationFrame(tick);
    }
    tick();
  }

  window.parent.postMessage({type: 'pageago:stage-ready'}, '*');
})();
