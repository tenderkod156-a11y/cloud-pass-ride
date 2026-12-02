/* Original Cloud Pass study. World units are metres, with travel along +X. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const canvas = byId('view');
  const status = byId('status');
  const captureMode = new URLSearchParams(window.location.search).get('capture') === '1';
  const modes = ['day', 'sunset', 'mist', 'night'];
  const seasons = ['spring', 'summer', 'autumn', 'winter'];
  const seasonLength = 1000;
  const cruiseSpeed = 11; // metres per second along the road
  const clamp = (value, min, max) => Math.max(min, Math.min(value, max));
function cruiserPose(station, speed = 11) {
  const period = 50;
  const amplitude = .32;
  const start = -.70;
  const k = Math.PI * 2 / period;
  const phase = (station % period) * k + start;
  const lateral = amplitude * Math.sin(phase);
  const maxSlope = amplitude * k;
  const slope = maxSlope * Math.cos(phase);
  const heading = -Math.atan(slope);
  // Only the acceleration normal to the path contributes to bank. The road
  // streams at constant X speed, so actual speed is speed * hypot(1,slope).
  const acceleration = -speed * speed * k * k * lateral / Math.hypot(1,slope);
  const bank = Math.atan(acceleration / 9.81);
  // Integrate sqrt(1+slope²) to second order for wheel rotation. With this
  // shallow path the largest instantaneous speed error is under 0.002%.
  const extra = .25 * maxSlope * maxSlope * (station +
    (Math.sin(2*phase) - Math.sin(2*start)) / (2*k));
  return { lateral, heading, bank, wheelTravel: station + extra };
}

  const normalYaw = -0.34;
  const normalPitch = 0.13;
  const state = {
    distance: 0, time: 0, paused: false, mode: 'day',
    season: 'spring', autoSeason: true, nextSeasonAt: seasonLength,
    yaw: normalYaw, pitch: normalPitch, wantYaw: normalYaw, wantPitch: normalPitch,
    lens: 0, wantLens: 0, lamp: 0
  };

  async function start() {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, 1, 0.06, 650);
    const anchor = new THREE.Vector3(0.02, 1.04, 0);
    const nature = window.createAtmosphere(scene);
    const world = window.createLand(scene);
    const seasonalWorld = window.createSeasons(scene, world);
    const lakes = window.createLakes(scene, world);
    const roadLife = window.createRoadLife(scene, {groundY:world.groundY});
    const bike = await window.createBike(renderer);
    const onRoad = new THREE.Group();

    const grade = new THREE.Group();
    grade.rotation.z = .043;
    grade.add(onRoad);
    scene.add(grade);

    // Bank around the line joining the two tyre contacts. Both contact
    // shadows belong to the unbanked chassis footprint on the road plane.
    function contactPoint(name, fallbackX) {
      const wheel = bike.group.getObjectByName(name);
      const point = new THREE.Vector3(fallbackX, 0, 0);
      if (wheel) wheel.getWorldPosition(point);
      point.y = 0;
      return point;
    }
    const rearContact = contactPoint('WheelRear', -.835);
    const frontContact = contactPoint('WheelFront', .835);
    const contactMid = rearContact.clone().lerp(frontContact, .5);
    const contactLine = frontContact.clone().sub(rearContact).normalize();
    const leanRig = new THREE.Group();
    leanRig.position.copy(contactMid);
    bike.group.position.sub(contactMid);
    leanRig.add(bike.group);
    onRoad.add(leanRig);
    let pathPose = cruiserPose(0, cruiseSpeed);
    function followRoad() {
      pathPose = cruiserPose(state.distance, cruiseSpeed);
      onRoad.rotation.y = pathPose.heading;
      const s = Math.sin(pathPose.heading), c = Math.cos(pathPose.heading);
      onRoad.position.set(-c*contactMid.x - s*contactMid.z, -.005,
        pathPose.lateral + s*contactMid.x - c*contactMid.z);
      leanRig.quaternion.setFromAxisAngle(contactLine,pathPose.bank);
      // Track the wheel path at a fixed height so leaning does not roll the viewpoint.
      onRoad.localToWorld(anchor.set(.02, 1.04, contactMid.z));
    }
    // Bound one directional shadow to the vehicle rather than redrawing the valley.
    const sun = scene.children.find(obj => obj.isDirectionalLight);
    if (sun) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      sun.castShadow = true;
      sun.shadow.mapSize.set(512,512);
      Object.assign(sun.shadow.camera,{left:-3.7,right:3.7,top:3.7,bottom:-3.7,near:.1,far:90});
      sun.shadow.camera.updateProjectionMatrix();
      sun.shadow.normalBias=.012;
      sun.shadow.bias=-.0003;
    }

    // Soft contact shadows stay attached to the tyres while the road surface streams past.
    const shadeCanvas = document.createElement('canvas');
    shadeCanvas.width = shadeCanvas.height = 96;
    const brush = shadeCanvas.getContext('2d');
    const gradient = brush.createRadialGradient(48, 48, 0, 48, 48, 47);
    gradient.addColorStop(0, 'rgba(25,22,26,.72)');
    gradient.addColorStop(.42, 'rgba(25,22,26,.43)');
    gradient.addColorStop(1, 'rgba(25,22,26,0)');
    brush.fillStyle = gradient;
    brush.fillRect(0, 0, 96, 96);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(shadeCanvas), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -1
    });
    const shadowGeometry = new THREE.PlaneGeometry(1, 1);
    for (const [x, z, width, depth] of [[-.09,-.15,2.92,.98],[rearContact.x,rearContact.z,.44,.26],[frontContact.x,frontContact.z,.44,.26]]) {
      const shadow = new THREE.Mesh(shadowGeometry, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(x,.014,z); shadow.scale.set(width,depth,1);
      shadow.renderOrder = 1; onRoad.add(shadow);
    }

    // Lens warp is centred on the rider. Extra field of view supplies the border pixels.
    let target = null;
    const post = new THREE.Scene();
    const flatCamera = new THREE.Camera();
    const warp = new THREE.ShaderMaterial({
      uniforms: {
        image: { value: null }, center: { value: new THREE.Vector2() },
        aspect: { value: 1 }, curve: { value: 0 }
      },
      depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 coord; void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: [
        'uniform sampler2D image;uniform vec2 center;uniform float aspect,curve;varying vec2 coord;',
        'void main(){vec2 d=coord-center, metric=vec2(aspect,1.);',
        'vec2 bound=max(center,1.-center)*metric;vec2 md=d*metric;',
        'float r2=dot(md,md)/dot(bound,bound);vec2 uv=center+d*(1.+curve*r2)/(1.+curve);',
        'gl_FragColor=texture2D(image,uv);',
        '#include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    post.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2), warp));
    let ratio = Math.min(window.devicePixelRatio || 1, 1.6);
    let size = new THREE.Vector2();
    function resize() {
      const w = Math.max(1,canvas.clientWidth), h = Math.max(1,canvas.clientHeight);
      renderer.setPixelRatio(captureMode ? 1 : Math.min(ratio, 1650 / Math.max(w,h)));
      renderer.setSize(w,h,false);
      renderer.getDrawingBufferSize(size);
      if (target) target.setSize(size.x,size.y);
      camera.aspect = w/h;
    }
    function draw() {
      const portrait = camera.aspect < 1;
      const radius = portrait ? Math.max(5.6, 3.9/camera.aspect) : 5.6;
      const lens = state.lens;
      const spread = 1 + .72 * lens;
      const curve = .30 * lens ** 2;
      // The full slider travel moves the camera 1.5 metres back.
      const r = radius + 1.5 * lens;
      const planar = Math.cos(state.pitch) * r;
      const viewYaw = state.yaw + pathPose.heading * .30;
      camera.position.set(anchor.x + Math.sin(viewYaw)*planar,
        anchor.y + Math.sin(state.pitch)*r, anchor.z + Math.cos(viewYaw)*planar);
      const floor = world.surfaceY(camera.position.x, camera.position.z);
      camera.position.y = Math.max(camera.position.y, floor + .85);
      camera.lookAt(anchor);
      camera.fov = THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(THREE.MathUtils.degToRad(24))*spread*(1+curve)));
      camera.updateProjectionMatrix();
      camera.projectionMatrix.elements[8] = portrait ? 0 : -.032;
      camera.projectionMatrix.elements[9] = portrait ? .056 : .19;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      if (state.lens < .002) {
        renderer.render(scene,camera);
      } else {
        if (!target) {
          target = new THREE.WebGLRenderTarget(size.x,size.y,{
            type:renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType,
            minFilter:THREE.LinearFilter, magFilter:THREE.LinearFilter
          });
          warp.uniforms.image.value = target.texture;
        }
        warp.uniforms.center.value.set(.5-camera.projectionMatrix.elements[8]/2,.5-camera.projectionMatrix.elements[9]/2);
        warp.uniforms.aspect.value = camera.aspect;
        warp.uniforms.curve.value = curve;
        renderer.setRenderTarget(target); renderer.render(scene,camera);
        renderer.setRenderTarget(null); renderer.render(post,flatCamera);
      }
    }

    const slider = byId('lens');
    const maxLens = Number(slider.max) / 100;
    function setLens(value) {
      state.wantLens = clamp(value,0,maxLens);
      slider.value = Math.round(state.wantLens*100);
      byId('lensValue').textContent = slider.value + '%';
      slider.setAttribute('aria-valuetext', slider.value + '%');
    }
    function setMode(name) {
      state.mode = name;
      document.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed',String(b.dataset.mode === name)));
    }
    const seasonButtons = [...document.querySelectorAll('[data-season]')];
    const cycleButton = byId('seasonCycle');
    function setSeason(name) {
      state.season = name;
      seasonButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.season === name)));
    }
    function setCycle(enabled) {
      state.autoSeason = enabled;
      state.nextSeasonAt = state.distance + seasonLength;
      cycleButton.setAttribute('aria-pressed', String(enabled));
    }
    function chooseSeason(name) {
      setCycle(false);
      setSeason(name);
    }
    for (const button of seasonButtons) button.onclick = () => chooseSeason(button.dataset.season);
    cycleButton.onclick = () => setCycle(!state.autoSeason);
    function pause() {
      state.paused = !state.paused;
      const label = state.paused ? '继续骑行' : '暂停骑行';
      byId('pause').setAttribute('aria-label',label);
      byId('pause').title = label+'（空格）';
      byId('playGlyph').setAttribute('d',state.paused ? 'M7 4l12 8-12 8z' : 'M8 5v14M16 5v14');
    }
    async function full() {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await byId('ride').requestFullscreen();
      } catch { /* Embedded previews can disallow fullscreen. */ }
    }
    function guide(open) {
      byId('guide').hidden = !open;
      byId('help').setAttribute('aria-expanded',String(open));
      if (open) byId('closeHelp').focus();
    }
    const shoreButton = byId('shoreView');
    let returnView = null;
    let byLake = false;
    let panning = false;
    function aim(yaw, pitch) {
      const delta = yaw - state.yaw;
      state.wantYaw = state.yaw + Math.atan2(Math.sin(delta), Math.cos(delta));
      state.wantPitch = pitch;
      panning = true;
    }
    function showShoreButton() {
      shoreButton.textContent = returnView ? '回原视角' : byLake ? '看湖景' : '看右岸';
      shoreButton.setAttribute('aria-pressed', String(Boolean(returnView)));
      shoreButton.classList.toggle('by-lake', byLake);
    }
    function toggleShore() {
      if (returnView) {
        aim(returnView.yaw, returnView.pitch);
        returnView = null;
      } else {
        returnView = {yaw:state.wantYaw, pitch:state.wantPitch};
        aim(camera.aspect < 1 ? -2.11 : -2.74, .40);
      }
      showShoreButton();
    }
    shoreButton.onclick = toggleShore;
    function resetView() {
      aim(normalYaw, normalPitch);
      panning = false;
      returnView = null;
      showShoreButton();
      setLens(0);
    }
    byId('pause').onclick = pause;
    byId('help').onclick = () => guide(byId('guide').hidden);
    byId('closeHelp').onclick = () => { guide(false); byId('help').focus(); };
    byId('full').onclick = full;
    document.addEventListener('fullscreenchange',() => {
      byId('full').setAttribute('aria-label',document.fullscreenElement ? '退出全屏' : '全屏');
      resize();
    });
    slider.oninput = () => setLens(+slider.value/100);
    document.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));
    canvas.addEventListener('wheel',e => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const unit = e.deltaMode===1 ? 16 : e.deltaMode===2 ? canvas.clientHeight : 1;
      setLens(state.wantLens + e.deltaY*unit*.00125);
    },{passive:false});
    const fingers = new Map();
    const gap = () => {const [a,b] = fingers.values(); return Math.hypot(a.x-b.x,a.y-b.y);};
    canvas.onpointerdown = e => {
      if (e.button!==0 && e.pointerType==='mouse') return;
      guide(false); canvas.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    };
    canvas.onpointermove = e => {
      const prev = fingers.get(e.pointerId);
      if (!prev) return;
      const multi = fingers.size===2, oldGap = multi ? gap() : 0;
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if (multi) setLens(state.wantLens+(oldGap-gap())*.005);
      else if (fingers.size===1) {
        panning = false;
        state.wantYaw -= (e.clientX-prev.x)*.006;
        state.wantPitch = clamp(state.wantPitch+(e.clientY-prev.y)*.004,-.065,.9);
      }
    };
    canvas.onpointercancel = canvas.onlostpointercapture = canvas.onpointerup = e => fingers.delete(e.pointerId);
    window.addEventListener('keydown',e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k==='escape') { guide(false); return; }
      if (e.target===slider && ['arrowright','arrowleft','arrowup','arrowdown','home','end'].includes(k)) return;
      if (e.code==='Space' && e.target.closest('button')) return;
      if (k===' '){e.preventDefault();if (!e.repeat) pause();}
      else if (k==='arrowleft'||k==='arrowright'){e.preventDefault();state.wantYaw+=k==='arrowleft'?-.15:.15;}
      else if (k==='arrowup'||k==='arrowdown'){e.preventDefault();state.wantPitch=clamp(state.wantPitch+(k==='arrowup'?.07:-.07),-.065,.9);}
      else if (['+','=','-','_'].includes(k)){e.preventDefault();setLens(state.wantLens+(k==='-'||k==='_'?-.1:.1));}
      else if (['1','2','3','4'].includes(k)) setMode(modes[Number(k)-1]);
      else if (['5','6','7','8'].includes(k)) chooseSeason(seasons[Number(k)-5]);
      else if (k==='l' && !e.repeat) toggleShore();
      else if (k==='r') resetView();
      else if (k==='f' && !e.repeat) full();
      else if (k==='?' && !e.repeat) guide(byId('guide').hidden);
    });

    function update(dt) {
      const follow = 1-Math.exp(-dt*11);
      state.lens += (state.wantLens-state.lens)*follow;
      const orbitFollow = panning ? 1-Math.exp(-dt*3.8) : follow;
      state.pitch += (state.wantPitch-state.pitch)*orbitFollow;
      state.yaw += (state.wantYaw-state.yaw)*orbitFollow;
      if (Math.abs(state.wantYaw-state.yaw)+Math.abs(state.wantPitch-state.pitch)<.002) panning=false;
      if (!state.paused) { state.time += dt; state.distance += dt*cruiseSpeed; }
      if (state.autoSeason && state.distance >= state.nextSeasonAt) {
        const steps = 1 + Math.floor((state.distance - state.nextSeasonAt) / seasonLength);
        setSeason(seasons[(seasons.indexOf(state.season) + steps) % seasons.length]);
        state.nextSeasonAt += steps * seasonLength;
      }
      const desiredLamp = state.mode==='night'?1:state.mode==='mist'?.52:state.mode==='sunset'?.22:0;
      state.lamp += (desiredLamp-state.lamp)*(1-Math.exp(-dt*3));
      world.update(state.distance,state.time,state.mode,follow);
      nature.update(state.distance,state.time,state.mode,dt);
      seasonalWorld.update(state.distance,state.time,state.season,state.mode,dt);
      const approachingLake = Boolean(lakes.update(state.distance,state.time,state.mode,state.season,cruiseSpeed));
      if (approachingLake !== byLake) {
        byLake = approachingLake;
        showShoreButton();
      }
      roadLife.update(state.distance,state.time,state.mode,state.season);
      followRoad();
      bike.update(pathPose.wheelTravel,state.time,state.lamp);
      byId('distance').textContent = (state.distance/1000).toFixed(2);
    }
    let last = 0, raf = 0;
    function frame(now) {
      update(last ? Math.min((now-last)/1000,.2) : 0);
      last=now; draw(); raf=requestAnimationFrame(frame);
    }
    document.addEventListener('visibilitychange',() => {
      cancelAnimationFrame(raf); last=0;
      if (!captureMode && !document.hidden) raf=requestAnimationFrame(frame);
    });
    window.addEventListener('resize',resize);
    if (captureMode) {
      window.setCaptureView = ({yaw, pitch, lens}) => {
        if (Number.isFinite(yaw)) state.wantYaw = yaw;
        if (Number.isFinite(pitch)) state.wantPitch = clamp(pitch, -.065, .9);
        if (Number.isFinite(lens)) setLens(lens);
      };
    }
    window.advanceTime = ms => { update(clamp(ms/1000,0,600)); draw(); };
    window.render_game_to_text = () => JSON.stringify({
      mode:state.mode, paused:state.paused, metres:+state.distance.toFixed(2),
      speedMps:cruiseSpeed,
      season:state.season, autoSeason:state.autoSeason,
      cameraFov:+camera.fov.toFixed(4), cameraDistance:+camera.position.distanceTo(anchor).toFixed(3),
      roadLife:roadLife.debug(camera),
      lakes:lakes.debug(), shoreView:Boolean(returnView),
      seconds:+state.time.toFixed(2), lens:+state.lens.toFixed(3), lensTarget:state.wantLens,
      orbit:+state.yaw.toFixed(3), pitch:+state.pitch.toFixed(3),
      laneZ:+pathPose.lateral.toFixed(4),
      headingDeg:+THREE.MathUtils.radToDeg(pathPose.heading).toFixed(3),
      bankDeg:+THREE.MathUtils.radToDeg(pathPose.bank).toFixed(3),
      coords:'metres; +X forwards, +Y up, +Z toward starting camera'
    });
    canvas.addEventListener('webglcontextlost',e => {
      e.preventDefault();cancelAnimationFrame(raf);status.hidden=false;status.textContent='图形设备连接中断，正在等待恢复…';
    });
    canvas.addEventListener('webglcontextrestored',() => {
      last=0; status.hidden=true; cancelAnimationFrame(raf);
      if (captureMode) draw();
      else raf=requestAnimationFrame(frame);
    });
    resize(); update(0); draw(); status.hidden = true;
    if (!captureMode) raf=requestAnimationFrame(frame);
  }
  start().catch(error => {
    console.error(error);
    status.hidden=false;
    status.textContent='三维画面未能启动。'+error.message;
  });
})();
