/* Atmospheric lighting and cloud field for the alpine pass. No image downloads. */
(function () {
  'use strict';

  const looks = {
    day: {
      zenith: '#3b98c3', horizon: '#d5e7e2', top: '#fff9e7', base: '#a1bdca',
      glow: '#fff1c7', sunlight: '#ffe7be', ambient: '#d6e8fa', bounce: '#ab9a77',
      seed: '#fff6bc', density: 0.0061, sunPower: 2.28, ambientPower: 1.19,
      fillPower: 0.51, night: 0, coverage: 1, sun: [0.46, 0.72, 0.52]
    },
    sunset: {
      zenith: '#748eaf', horizon: '#f6b982', top: '#ffe0ab', base: '#b4939d',
      glow: '#fff2c4', sunlight: '#ffd196', ambient: '#f2cabb', bounce: '#a59483',
      seed: '#ffe6a2', density: 0.0074, sunPower: 2.0, ambientPower: 1.06,
      fillPower: 0.52, night: 0, coverage: 1.04, sun: [0.62, 0.205, -0.76]
    },
    mist: {
      zenith: '#8eaaaf', horizon: '#c1d0c8', top: '#e3e6d8', base: '#93a9a9',
      glow: '#e2e9dc', sunlight: '#dedfcf', ambient: '#e0eaeb', bounce: '#b1bcab',
      seed: '#e8eac9', density: 0.019, sunPower: 0.83, ambientPower: 1.58,
      fillPower: 0.44, night: 0, coverage: 1.27, sun: [0.36, 0.62, 0.7]
    },
    night: {
      zenith: '#102746', horizon: '#455d7a', top: '#779bbb', base: '#3b506c',
      glow: '#e5edf0', sunlight: '#a2c9e6', ambient: '#91abc5', bounce: '#667785',
      seed: '#e6d99c', density: 0.009, sunPower: 0.90, ambientPower: 0.69,
      fillPower: 0.23, night: 1, coverage: 0.91, sun: [0.72, 0.42, -0.55]
    }
  };

  function generator(seed) {
    return function () {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  // Shape clouds in longitude / altitude coordinates. Each ellipsoid contributes a
  // continuous front surface; fine turbulent displacement breaks up their outlines.
  // Channels store coverage, directional light, and the thin upper cloud layer.
  function cloudField() {
    // Spend resolution where the land meets the sky; the upper vault is analytic.
    const scale = 1.5, width = 1536 * scale, height = 224 * scale, size = width * height;
    const random = generator(42032);
    const lattice = new Float32Array(128 * 128);
    for (let i = 0; i < lattice.length; i++) lattice[i] = random();
    function noise(x, y) {
      const ix = Math.floor(x), iy = Math.floor(y);
      let tx = x - ix, ty = y - iy;
      tx = tx * tx * (3 - 2 * tx);
      ty = ty * ty * (3 - 2 * ty);
      const here = (iy & 127) << 7, next = ((iy + 1) & 127) << 7;
      const left = ix & 127, right = (ix + 1) & 127;
      const a = lattice[here + left], b = lattice[here + right];
      const c = lattice[next + left], d = lattice[next + right];
      return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
    const warpX = new Float32Array(size), warpY = new Float32Array(size);
    const variation = new Float32Array(size), front = new Float32Array(size);
    const light = new Float32Array(size), cover = new Float32Array(size);
    const pixels = new Uint8Array(size * 4);
    front.fill(-1000);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const k = x + y * width;
        // Each frequency has an integral number of lattice periods around the horizon.
        const nx = x / (12 * scale), ny = y / (11 * scale);
        const broad = noise(nx, ny), close = noise(nx * 4, ny * 4);
        warpX[k] = scale * ((broad - 0.5) * 5.9 + (close - 0.5) * 2.0);
        warpY[k] = scale * ((noise(nx + 62, ny + 11) - 0.5) * 5 + (noise(nx * 3 + 6, ny * 3) - 0.5) * 2);
        variation[k] = (broad - 0.5) * 0.14 + (close - 0.5) * 0.048;
        const filaments = noise(nx, ny * 4 + broad * 4) * 0.32 + noise(nx * 0.25, ny * 1.35) * 0.68;
        const mask = Math.min(1, Math.max(0, (y / scale - 80) / 100));
        pixels[k * 4 + 2] = Math.max(0, filaments - 0.55) * 180 * mask;
        pixels[k * 4 + 3] = 255;
      }
    }

    function billow(cx, cy, rx, ry, z, depth) {
      cx *= scale; cy *= scale; rx *= scale; ry *= scale;
      const left = Math.floor(cx - rx - 8), right = Math.ceil(cx + rx + 8);
      const low = Math.max(0, Math.floor(cy - ry - 8));
      const high = Math.min(height - 1, Math.ceil(cy + ry + 8));
      for (let y = low; y <= high; y++) {
        for (let x = left; x <= right; x++) {
          const column = ((x % width) + width) % width, i = y * width + column;
          const dx = (x + warpX[i] - cx) / rx;
          const dy = (y + warpY[i] - cy) / ry;
          const radius = 1 - dx * dx - dy * dy;
          if (radius <= 0) continue;
          const nz = Math.sqrt(radius);
          const surface = z + depth * nz;
          const opacity = Math.min(1, radius * Math.min(rx, ry) * 0.43);
          cover[i] = Math.max(cover[i], opacity);
          const previous = front[i];
          if (surface < previous - 4) continue;
          front[i] = Math.max(previous, surface);
          // Bright shoulders, blue-grey bellies, soft amber side-facing rims.
          const sun = Math.min(1, Math.max(0, 0.47 + dy * 0.53 - dx * 0.26 + nz * 0.20 + variation[i]));
          const mix = Math.min(1, Math.max(0, .5 + (surface - previous) * .125));
          light[i] += (sun - light[i]) * mix;
        }
      }
    }
    function cumulus(u, base, span, rise) {
      const cx = u * 1536;
      const floor = 10 + base * 202;
      const count = 7 + Math.floor(span / 12);
      billow(cx - span * .05, floor + rise * .08, span * .41, rise * .15, -2, 10);
      billow(cx + span * .19, floor + rise * .11, span * .22, rise * .16, .6, 9);
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1), s = Math.sin(Math.PI * t);
        const envelope = Math.pow(s, 0.72);
        const rx = span * (0.092 + random() * 0.075);
        const ry = rise * (0.11 + envelope * (0.26 + random() * 0.31));
        const x = cx + (t - 0.5) * span;
        const y = floor + ry * (0.72 + random() * 0.3) + t * (rise * 0.04);
        billow(x, y, rx, ry, random() * 5, 5 + random() * 10);
        if (i % 2 === 1) {
          billow(x + rx * 0.3, y - ry * 0.13, rx * 0.73, ry * 0.60, 4 + random() * 5, 11);
        }
      }
    }
    // Long, broken banks alternate with solitary clouds and clear windows.
    [
      [0.000, 0.08, 134, 22], [0.089, 0.19, 55, 17], [0.161, 0.086, 104, 25],
      [0.218, 0.224, 56, 11], [0.273, 0.190, 57, 15], [0.372, 0.185, 90, 27],
      [0.424, 0.28, 31, 9], [0.495, 0.13, 67, 17], [0.584, 0.17, 111, 26],
      [0.696, 0.09, 80, 17], [0.759, 0.34, 63, 15], [0.848, 0.15, 133, 25],
      [0.948, 0.28, 38, 11], [0.07, 0.54, 65, 19], [0.536, 0.57, 45, 15],
      [0.282, 0.41, 37, 8], [0.339, 0.49, 42, 12]
    ].forEach((v) => cumulus(...v));
    for (let i = 0; i < size; i++) {
      const y = Math.floor(i / width) / scale;
      pixels[i * 4] = cover[i] * 255;
      if (cover[i] > 0) {
        const layer = Math.max(0, Math.min(1, (y - 14) / 85));
        pixels[i * 4 + 1] = 255 * (0.09 + light[i] * (0.80 + 0.10 * layer));
      }
    }
    const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
    texture.wrapS = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  const skyVertex = `
    varying vec3 skyDirection;
    void main() {
      skyDirection = position;
      vec4 clip = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
      gl_Position = clip.xyww;
    }`;
  const skyFragment = `
    varying vec3 skyDirection;
    uniform sampler2D cloudMap;
    uniform vec3 zenith, horizon, top, base, glow, sunDir;
    uniform float night, coverage, seconds;
    float starHash(vec2 v) {return fract(sin(dot(v,vec2(127.1,311.7))) * 4375.545);}
    void main() {
      vec3 dir = normalize(skyDirection);
      vec2 coord = vec2(atan(dir.z, dir.x) / 6.2831853 + .5, (asin(clamp(dir.y, -1., 1.)) * 202. + 10.) / 224.);
      float altitude = max(0., dir.y);
      vec3 sky = mix(horizon, zenith, pow(clamp(altitude * 1.65, 0., 1.), .48));
      float sunAngle = max(0., dot(dir, normalize(sunDir)));
      sky = mix(sky, glow, (.12 * pow(sunAngle, 8.) + .22 * pow(sunAngle, 120.)) * (1. - .55 * night));
      float disk = smoothstep(.99986, .99994, sunAngle);
      sky = mix(sky, glow, disk);
      if (night > .05) {
        vec2 cells = vec2(coord.x * 630., coord.y * 232.);
        vec2 tile = floor(cells);
        float dotSize = starHash(tile + .7);
        vec2 at = vec2(starHash(tile + 15.7), starHash(tile + 4.4)) * .55 + .23;
        float point = 1. - smoothstep(.015, .19, length(fract(cells) - at));
        sky += vec3(.63,.74,.84) * point * step(.948, dotSize) * night * smoothstep(.03,.35,altitude);
      }
      vec4 clouds = texture2D(cloudMap, vec2(coord.x + seconds * .000032, clamp(coord.y, .001, .999)));
      float skyFade = smoothstep(-.045, .055, dir.y);
      sky = mix(sky, top, clouds.b * skyFade * (1. - .60 * night));
      vec3 cloud = mix(base, top, smoothstep(.08, .92, clouds.g));
      // Haze gently reduces contrast in faraway cloud banks.
      cloud = mix(horizon, cloud, .62 + .38 * smoothstep(.02,.35,altitude));
      float alpha = clamp(clouds.r * coverage, 0., 1.) * skyFade;
      sky = mix(sky, cloud, alpha);
      gl_FragColor = vec4(sky, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`;

  // Single-seat sailplane, with +X through the nose and +Z along the wing.
  function makeSailplane(scene) {
    const group = new THREE.Group();
    group.name = 'distant-glider';
    const points = [], colors = [], glazing = [];
    function triangle(a,b,c,color) {
      points.push(...a,...b,...c);
      for (let i=0;i<3;i++) colors.push(color.r,color.g,color.b);
    }
    // Lift the yellow paint under diffuse light so the wings keep their colour against the sky.
    const yellow = new THREE.Color(0xffe421).multiplyScalar(1.45);
    const underside = new THREE.Color(0xffd51a).multiplyScalar(1.55);
    const gold=new THREE.Color(0xe6af18), signal=new THREE.Color(0xe05b26);
    const ivory=new THREE.Color(0xfff3cc), rubber=new THREE.Color(0x343c3f);
    const cockpit=new THREE.Color(0x263f48), rim=new THREE.Color(0x52636a);
    const light=new THREE.Color(0xe0ebe5);
    function ellipsoid(center,radius,color) {
      const sphere=new THREE.SphereGeometry(1,14,9).toNonIndexed();
      const v=sphere.attributes.position;
      for(let i=0;i<v.count;i++) {
        points.push(center[0]+radius[0]*v.getX(i),center[1]+radius[1]*v.getY(i),center[2]+radius[2]*v.getZ(i));
        colors.push(color.r,color.g,color.b);
      }
      sphere.dispose();
    }
    function fuselage() {
      // Each station gives the half-width, upper radius and lower radius from
      // the painted sill. The bubble rises independently of the pod below.
      const profile = [
        [-2.08,0,0,0],[-1.91,.055,.08,.055],[-.86,.081,.104,.074],
        [-.36,.138,.163,.15],[.05,.234,.223,.252],[.25,.265,.263,.298],
        [.41,.282,.375,.315],[.64,.284,.415,.325],[.85,.272,.398,.321],
        [1.09,.233,.306,.277],[1.26,.210,.200,.233],[1.39,.184,.131,.200],
        [1.57,.120,.079,.131],[1.68,0,0,0]
      ];
      const sides=20;
      function point(ring,i,inflate=1) {
        const [x,width,top,bottom]=ring, angle=i*Math.PI*2/sides;
        const up=Math.cos(angle);
        return [x,.13+(up>0?top:bottom)*up*inflate,width*Math.sin(angle)*inflate];
      }
      for (let k=1;k<profile.length;k++) {
        for (let i=0;i<sides;i++) {
          const up=Math.cos((i+.5)*Math.PI*2/sides);
          const inBubble=k>=6 && k<=10 && up>0;
          const a=point(profile[k-1],i), b=point(profile[k-1],i+1);
          const c=point(profile[k],i+1), d=point(profile[k],i);
          if(inBubble) {
            glazing.push(...a,...b,...c,...a,...c,...d);
          } else {
            const color=k>4 && up<0 && up>-.25 ? gold : up<-.42 ? underside : yellow;
            triangle(a,b,c,color); triangle(a,c,d,color);
          }
        }
      }
      for(const k of [5,10]){
        const station=profile[k],halfWidth=k===5?.020:.015;
        const aft=[station[0]-halfWidth,...station.slice(1)],fore=[station[0]+halfWidth,...station.slice(1)];
        for(let i=-5;i<5;i++){
          const a=point(aft,i,1.018),b=point(aft,i+1,1.018),c=point(fore,i+1,1.018),d=point(fore,i,1.018);
          triangle(a,b,c,rim);triangle(a,c,d,rim);
        }
      }
      ellipsoid([.73,.142,0],[.49,.075,.244],cockpit);
      ellipsoid([.54,.237,0],[.121,.142,.143],rubber);
      ellipsoid([.595,.360,0],[.094,.103,.09],light);
      ellipsoid([.25,-.154,0],[.111,.105,.041],rubber);
    }
    function foil(side, sections, main) {
      // The hinge is a narrow face in the airfoil itself. Its position runs
      // from the inner flap into the tapered outboard aileron and its underside.
      let root;
      for (const [span, leading, chord, height] of sections) {
        const z=span*side;
        const section=[[0,0],[.23,.115],[.72,.054],[.747,.045],[1,.012],[.747,-.010],[.72,-.014],[.22,-.038]];
        const tip=section.map(([x,y])=>[leading-x*chord,height+y*chord,z]);
        if (root) {
          const striped=main ? span>3.08 && span<=3.30 : span>.74 && span<=.80;
          const paintedTip=main ? span>3.30 : span>.80;
          for(let i=0;i<tip.length;i++) {
            const j=(i+1)%tip.length;
            let color=i<4?yellow:underside;
            if(i===2 || i===5)color=gold;
            if(striped)color=ivory;
            if(paintedTip)color=signal;
            const a=root[i], b=root[j], c=tip[j], d=tip[i];
            if(side===1) {triangle(a,b,c,color);triangle(a,c,d,color);}
            else {triangle(a,c,b,color);triangle(a,d,c,color);}
          }
          if (span===sections[sections.length-1][0]) {
            for(let i=1;i<tip.length-1;i++)triangle(tip[0],tip[i],tip[i+1],signal);
          }
        }
        root=tip;
      }
    }
    function plate(rim,offset,upper,lower) {
      const back=rim.map(p=>p.map((v,i)=>v+offset[i]));
      for (let i=1;i<rim.length-1;i++) {
        triangle(rim[0],rim[i],rim[i+1],upper);
        triangle(back[0],back[i+1],back[i],lower);
      }
      for (let i=0;i<rim.length;i++) {
        const j=(i+1)%rim.length;
        triangle(rim[i],back[i],back[j],lower);
        triangle(rim[i],back[j],rim[j],lower);
      }
    }
    fuselage();
    const mainWing=[[.11,.30,.79,.075],[.68,.31,.74,.10],[2.22,.27,.52,.23],
      [3.08,.15,.32,.34],[3.30,.10,.28,.38],[3.59,.006,.20,.47],
      [3.67,-.06,.145,.55],[3.72,-.156,.091,.77],[3.75,-.229,.047,.83]];
    const tailplane=[[.012,-1.52,.39,.83],[.45,-1.55,.33,.84],
      [.74,-1.61,.24,.855],[.80,-1.63,.218,.86],[.93,-1.70,.13,.88]];
    for (const side of [-1,1]) {
      foil(side, mainWing,true);
      foil(side, tailplane,false);
    }
    plate([[-2.01,.13,-.035],[-1.86,.83,-.035],[-1.55,.83,-.035],
      [-1.36,.35,-.035],[-1.03,.13,-.035]],[0,0,.070],yellow,yellow);
    for(const side of [-1,1]){
      const z=.036*side;
      const top=[-1.838,.79,z],bottom=[-1.973,.17,z],edge=[-1.914,.17,z];
      triangle(top,bottom,edge,signal);triangle(top,edge,[-1.776,.79,z],signal);
    }
    const solid=new THREE.BufferGeometry();
    solid.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    solid.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    solid.computeVertexNormals();
    const skin=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true});
    skin.forceSinglePass=true;
    const body=new THREE.Mesh(solid,skin);
    body.name='sailplane-body';
    body.scale.setScalar(1.40);
    const canopyGeometry=new THREE.BufferGeometry();
    canopyGeometry.setAttribute('position',new THREE.Float32BufferAttribute(glazing,3));
    canopyGeometry.computeVertexNormals();
    const plexiglass=new THREE.MeshPhongMaterial({color:0x8cb9c5,specular:0xffffff,shininess:75,
      side:THREE.DoubleSide,transparent:true,opacity:.57,depthWrite:false});
    plexiglass.forceSinglePass=true;
    const canopy=new THREE.Mesh(canopyGeometry,plexiglass);
    canopy.name='Blown canopy';canopy.renderOrder=1;
    body.add(canopy);
    group.add(body);

    group.visible=false;
    scene.add(group);
    let castle;
    const roof=new THREE.Vector3();
    const speedX=3.6, risePerMetre=.14, crossing=12, turnTime=15;

    // The aircraft crosses directly over the castle, then bends onto the +X road
    // centreline. Quintic interpolation gives zero lateral speed and acceleration
    // at each end of the turn, so the two straight cruise legs join smoothly.
    function route(age,out) {
      const t=THREE.MathUtils.clamp((age-crossing)/turnTime,0,1);
      const turn=t*t*t*(10+t*(-15+6*t));
      const along=speedX*(age-crossing);
      out.set(roof.x+along,roof.y+12.45+along*risePerMetre,roof.z*(1-turn));
      return -roof.z * 30/turnTime * (t*(1-t))**2;
    }
    return function updateGlider(time,fogDensity) {
      const elapsed=time-5, flight=Math.floor(elapsed/92), age=elapsed-flight*92;
      group.visible=elapsed>=0 && age<36;
      if (!group.visible) return;
      castle=castle||scene.getObjectByName('castle-landmark');
      if (!castle) {group.visible=false;return;}
      castle.getWorldPosition(roof);
      const speedZ=route(age,group.position);
      const groundSpeed=Math.hypot(speedX,speedZ);
      const t=THREE.MathUtils.clamp((age-crossing)/turnTime,0,1);
      const accelZ=-roof.z*60/(turnTime*turnTime)*t*(1-t)*(1-2*t);
      const bank=Math.atan2(speedX*accelZ/groundSpeed,9.81);
      const correction=.145*Math.sin(age*.43-.32)+.035*Math.sin(age*1.07);
      group.rotation.set(bank+correction,-Math.atan2(speedZ,speedX),Math.atan2(speedX*risePerMetre,groundSpeed),'YZX');
      const fade=THREE.MathUtils.smoothstep(age,0,3)*(1-THREE.MathUtils.smoothstep(age,33,36));
      const haze=1-.77*THREE.MathUtils.smoothstep(fogDensity,.0075,.019);
      skin.opacity=fade*haze;
      plexiglass.opacity=.57*skin.opacity;
    };
  }

  function makeSeeds(scene) {
    const random = generator(92470);
    const count = (window.innerWidth < 720) ? 135 : 260;
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3));
    geometry.setIndex([0,1,2, 0,2,3]);
    const field = [], traits = [];
    for (let i = 0; i < count; i++) {
      field.push(random() * 30, 0.28 + random() * 3.9, (random() - .5) * 19);
      traits.push(random() * Math.PI * 2, .009 + Math.pow(random(),3) * .039, random(), random());
    }
    geometry.setAttribute('field', new THREE.InstancedBufferAttribute(new Float32Array(field), 3));
    geometry.setAttribute('traits', new THREE.InstancedBufferAttribute(new Float32Array(traits), 4));
    geometry.instanceCount = count;
    const uniforms = {
      distanceAlong: {value:0}, seconds: {value:0}, tint: {value:new THREE.Color()}, night: {value:0}, seedVisibility:{value:1}
    };
    const material = new THREE.ShaderMaterial({
      uniforms, transparent:true, depthWrite:false, depthTest:true,
      vertexShader:`
        attribute vec3 field; attribute vec4 traits;
        uniform float distanceAlong, seconds, night, seedVisibility;
        varying vec2 uvSeed; varying float strength; varying float variant;
        void main() {
          float flutter = sin(seconds * (.49 + traits.w) + traits.x);
          float station = mod(field.x - distanceAlong, 30.);
          vec3 center = vec3(station - 15., field.y + .17 * flutter,
            field.z + .29 * sin(seconds * .63 + traits.x) + .12 * flutter);
          vec4 view = viewMatrix * vec4(center, 1.);
          float angle = traits.x + seconds * (.34 + traits.z * .6);
          mat2 rot = mat2(cos(angle),-sin(angle),sin(angle),cos(angle));
          view.xy += rot * position.xy * traits.y;
          strength = smoothstep(0., 3., station) * smoothstep(0., 3., 30. - station)
            * smoothstep(.35,1.4,-view.z) * (.45 + .50 * traits.w) * (1. - night * .65) * seedVisibility;
          gl_Position = projectionMatrix * view; uvSeed = position.xy; variant = traits.z;
        }`,
      fragmentShader:`
        uniform vec3 tint; varying vec2 uvSeed; varying float strength; varying float variant;
        void main() {
          float core = 1. - smoothstep(.15,1.,length(uvSeed * vec2(1.5,1.)));
          float wing = (1. - smoothstep(.11,.30,abs(uvSeed.y - uvSeed.x * .58))) * (1. - smoothstep(.35,1.,abs(uvSeed.x)));
          float alpha = strength * max(core, wing * step(.82, variant));
          if (alpha < .035) discard;
          gl_FragColor = vec4(tint,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const seeds = new THREE.Mesh(geometry, material);
    seeds.frustumCulled = false;
    seeds.renderOrder = 3;
    scene.add(seeds);
    scene.userData.windborneSeeds=uniforms.seedVisibility;
    return uniforms;
  }

  window.createAtmosphere = function (scene) {
    const palettes = {};
    const swatches = ['zenith','horizon','top','base','glow','sunlight','ambient','bounce','seed'];
    for (const [key, entry] of Object.entries(looks)) {
      const pal = {...entry, sun:new THREE.Vector3(...entry.sun).normalize()};
      for (const name of swatches) pal[name] = new THREE.Color(entry[name]);
      palettes[key] = pal;
    }
    const day = palettes.day;
    const uniforms = {
      cloudMap:{value:cloudField()}, sunDir:{value:day.sun.clone()}, night:{value:0},
      coverage:{value:1}, seconds:{value:0}
    };
    for (const name of ['zenith','horizon','top','base','glow']) uniforms[name] = {value: day[name].clone()};
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24),
      new THREE.ShaderMaterial({uniforms, vertexShader:skyVertex, fragmentShader:skyFragment,
        side:THREE.BackSide, depthTest:false, depthWrite:false}));
    sky.frustumCulled = false;
    sky.renderOrder = -1000;
    scene.add(sky);
    scene.background = day.horizon.clone();
    scene.fog = new THREE.FogExp2(day.horizon, day.density);
    const hemi = new THREE.HemisphereLight(day.ambient, day.bounce, day.ambientPower);
    const key = new THREE.DirectionalLight(day.sunlight, day.sunPower);
    key.position.copy(day.sun).multiplyScalar(40);
    const fill = new THREE.DirectionalLight(0xe0edfa, day.fillPower);
    fill.position.set(-5, 7, 11);
    scene.add(hemi, key, fill);
    const seeds = makeSeeds(scene);
    const updateGlider = makeSailplane(scene);
    seeds.tint.value.copy(day.seed);
    return {
      getPalette: (mode) => looks[mode] || looks.day,
      update: function (distance, time, mode, dt) {
        const pal = palettes[mode] || day;
        const f = Number.isFinite(dt) ? 1 - Math.exp(-Math.min(.5, Math.max(0, dt)) * 4.5) : 1;
        for (const name of ['zenith','horizon','top','base','glow']) uniforms[name].value.lerp(pal[name], f);
        uniforms.sunDir.value.lerp(pal.sun,f).normalize();
        uniforms.night.value += (pal.night - uniforms.night.value) * f;
        uniforms.coverage.value += (pal.coverage - uniforms.coverage.value) * f;
        uniforms.seconds.value = time;
        scene.background.copy(uniforms.horizon.value);
        scene.fog.color.copy(uniforms.horizon.value);
        scene.fog.density += (pal.density - scene.fog.density) * f;
        updateGlider(time,scene.fog.density);
        hemi.color.lerp(pal.ambient, f); hemi.groundColor.lerp(pal.bounce, f);
        hemi.intensity += (pal.ambientPower - hemi.intensity) * f;
        key.color.lerp(pal.sunlight, f); key.intensity += (pal.sunPower - key.intensity) * f;
        key.position.copy(uniforms.sunDir.value).multiplyScalar(40);
        fill.intensity += (pal.fillPower - fill.intensity) * f;
        seeds.distanceAlong.value = distance % 30;
        seeds.seconds.value = time; seeds.night.value = uniforms.night.value;
        seeds.tint.value.lerp(pal.seed,f);
      }
    };
  };
})();
