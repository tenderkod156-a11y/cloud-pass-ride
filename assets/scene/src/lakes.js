/* Alpine lakes are fixed route landmarks, on the rider's right (+Z). */
(() => {
  'use strict';
  const TAU=Math.PI*2, steps=112;
  const firstTime=12, interval=24;
  // Half-length along the road, half-width across it, distance to nearest shore.
  const basins=[[20,9.4,2.55],[11.3,5.1,3.65],[33,15.7,2.85]];
  const rings=[.991,1.016,1.075,1.15,1.22,1.26];
  const ease=(low,high,x)=>THREE.MathUtils.smoothstep(x,low,high);
  const mix=THREE.MathUtils.lerp;
  const ripplePhase=(u,p)=>.16*Math.sin(2.9*u+p)+.09*Math.sin(6.1*u-p)+.044*Math.sin(12.8*u+.84*p);

  // Cut the streamed meadow and its planting by the same contoured footprint.
  // Tree roots are shared across the entire crown so no trunk or bough is bisected.
  function cutBasin(terrain,mask,phase) {
    const seen=new Set();
    terrain.near.traverse(mesh=>{
      const m=mesh.material;
      if(!m || seen.has(m) || m.userData.seasonSurface==='road')return;
      seen.add(m);
      const typedRoot=!!mesh.geometry.getAttribute('treeRoot');
      const field=m.userData.seasonSurface==='meadow';
      const previous=m.onBeforeCompile.bind(m), key=m.customProgramCacheKey();
      m.onBeforeCompile=(shader,renderer)=>{
        previous(shader,renderer);
        shader.uniforms.lakeBounds=mask;shader.uniforms.lakePhase=phase;
        shader.vertexShader=(typedRoot?'attribute vec2 treeRoot;\n':'')+
          'uniform vec4 lakeBounds; uniform float lakePhase; varying float vLakeCut;\n'+shader.vertexShader;
        const point=typedRoot?'vec4(treeRoot.x,0.,treeRoot.y,1.)':
          mesh.isInstancedMesh?'vec4(instanceMatrix[3].xyz,1.)':'vec4(transformed,1.)';
        shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
          vec2 landXZ=(modelMatrix*${point}).xz;
          vec2 l=(landXZ-lakeBounds.xy)*lakeBounds.zw;
          vLakeCut=4.;
          if(landXZ.y>1.93 && abs(l.x)<1.8 && abs(l.y)<2.){
            l.y=(l.y+.16*sin(2.9*l.x+lakePhase)+.09*sin(6.1*l.x-lakePhase)+.044*sin(12.8*l.x+.84*lakePhase))/(1.+.13*l.x);
            vLakeCut=length(l);
          }
          #include <project_vertex>`);
        shader.fragmentShader='varying float vLakeCut;\n'+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\nif(vLakeCut<'+(field?'1.13':'1.20')+') discard;');
      };
      m.customProgramCacheKey=()=>key+'/lakes-'+(field?'field':typedRoot?'tree':'plant')+(mesh.isInstancedMesh?'I':'V');
      m.needsUpdate=true;
    });
  }

  function surfaceMaterial() {
    const u=THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{
      clock:{value:0}, deep:{value:new THREE.Color()}, reedbed:{value:new THREE.Color()},
      skyLight:{value:new THREE.Color()}, gloss:{value:.8},
      departureWave:{value:new THREE.Vector4()},arrivalWave:{value:new THREE.Vector4()}
    }]);
    return new THREE.ShaderMaterial({uniforms:u,fog:true,side:THREE.DoubleSide,
      vertexShader:`
        varying vec2 local; varying vec3 world; varying float radius;
        #include <fog_pars_vertex>
        void main(){
          vec4 p=modelMatrix*vec4(position,1.); world=p.xyz;local=position.xz;radius=uv.x;
          vec4 mvPosition=viewMatrix*p;gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader:`
        uniform float clock,gloss; uniform vec3 deep,reedbed,skyLight;
        uniform vec4 departureWave,arrivalWave;
        varying vec2 local; varying vec3 world; varying float radius;
        #include <fog_pars_fragment>
        float hash(vec2 p){return fract(sin(dot(p,vec2(123.41,54.53)))*43758.55);}
        float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
        // The fish launches two wave packets at distinct, fixed surface coordinates.
        vec2 fishWave(vec2 p,vec4 event){
          float age=event.z;
          if(age<0. || age>2.)return vec2(0.);
          vec2 d=p-event.xy;
          float dist=length(d),front=.09+age*(1.81-.18*age);
          float behind=front-dist;
          float envelope=smoothstep(-.11,.035,behind)*(1.-smoothstep(.03,.74,behind))
            *smoothstep(0.,.12,age)*(1.-smoothstep(.68,2.,age))*event.w;
          float phase=behind*26.+.24*sin(d.x*4.+d.y*3.);
          return vec2(cos(phase),sin(phase))*envelope;
        }
        void main(){
          vec2 p=local;
          vec2 q=vec2(p.x*.64+p.y*.19,p.y*1.8-p.x*.14);
          float puff=noise2(p*.25+vec2(clock*.035,0.));
          float swell=sin(q.y*2.3+3.6*noise2(q*.36)+clock*.88);
          float crossed=sin(dot(p,vec2(1.7,2.9))+3.1*puff-clock*.61);
          float fine=sin(q.y*6.5+q.x*.78+5.7*noise2(q*.59)+clock*1.8);
          float keep=1.-smoothstep(.08,.52,fwidth(q.y));
          vec3 n=normalize(vec3(.018*crossed+.008*fine*keep,1.,
            (.021*swell+.013*crossed+.008*fine*keep)*(.4+1.2*puff)));
          vec3 toward=normalize(cameraPosition-world), refl=reflect(-toward,n);
          float angle=atan(refl.x,refl.z);
          float ridge=.13+.067*sin(angle*8.)+.043*sin(angle*17.+.8)+.023*sin(angle*31.);
          float sky=smoothstep(ridge-.075,ridge+.075,refl.y);
          float fresnel=.17+.56*pow(1.-clamp(dot(n,toward),0.,1.),3.);
          float shallows=smoothstep(.53,1.0,radius+.075*noise2(p*.23));
          vec3 bed=mix(deep,reedbed,shallows*.92);
          bed*=.81+.29*noise2(p*.24);
          vec3 reflected=mix(deep*.64+skyLight*.10,skyLight,sky);
          vec3 col=mix(bed,reflected,fresnel)+skyLight*(.011*swell+.005*fine*keep);
          vec2 wake=fishWave(p,departureWave)+fishWave(p,arrivalWave);
          col*=1.-.35*clamp(-wake.x,0.,1.);
          col+=skyLight*(.60*max(wake.x,0.)+.085*max(wake.y,0.));
          float slivers=smoothstep(.78,.97,fine)*smoothstep(.48,.76,noise2(vec2(p.x*2.7,q.y*1.8)+clock*.11));
          col+=skyLight*slivers*(.52*puff+.12)*keep*gloss;
          col+=skyLight*.10*smoothstep(.955,1.,radius)*(.5+.5*swell);
          gl_FragColor=vec4(col,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`});
  }

  // One radial strip mesh per surface, rebuilt only when another lake is approached.
  function discGeometry(radii,point,colours) {
    const pos=[],uv=[],col=[],idx=[],rel=[];
    for(let k=0;k<radii.length;k++)for(let j=0;j<=steps;j++){
      const a=j/steps*TAU, r=radii[k], p=point(a,r,k);
      pos.push(p.x,p.y,p.z);
      if(colours){uv.push(p.x*.74,p.z*.74);rel.push(r);}else uv.push(r,j/steps);
      if(colours){const c=colours(k,a);col.push(c.r,c.g,c.b);}
      if(k && j){const b=k*(steps+1)+j, prev=b-steps-1;
        idx.push(prev-1,prev,b,prev-1,b,b-1);}
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    if(colours){
      g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
      g.setAttribute('bankRadial',new THREE.Float32BufferAttribute(rel,1));
    }
    g.setIndex(idx);g.computeVertexNormals();return g;
  }
  function randomFrom(seed){
    let n=seed>>>0;
    return ()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  }
  function shoreMaterial(snow) {
    const sheet=document.createElement('canvas');sheet.width=sheet.height=192;
    const ctx=sheet.getContext('2d'), rng=randomFrom(17451);
    ctx.fillStyle='#d6d5ce';ctx.fillRect(0,0,192,192);
    for(let n=0;n<5700;n++){
      const x=rng()*192,y=rng()*192,s=.45+rng()**3*3.1;
      ctx.fillStyle=n%3===0?'rgba(55,57,52,.35)':'rgba(249,242,219,.47)';
      ctx.beginPath();ctx.ellipse(x,y,s,s*(.42+.5*rng()),rng()*TAU,0,TAU);ctx.fill();
    }
    const map=new THREE.CanvasTexture(sheet);map.colorSpace=THREE.SRGBColorSpace;
    map.wrapS=map.wrapT=THREE.RepeatWrapping;map.anisotropy=4;
    const mat=new THREE.MeshLambertMaterial({map,vertexColors:true,side:THREE.DoubleSide});
    mat.onBeforeCompile=shader=>{
      shader.uniforms.lakeSnow=snow;
      shader.vertexShader='attribute float bankRadial;varying float vBank;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvBank=bankRadial;');
      shader.fragmentShader='uniform float lakeSnow;varying float vBank;\n'+shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.82,.85)*(.7+.3*sampledDiffuseColor.r),lakeSnow*smoothstep(1.025,1.18,vBank));');
    };
    return mat;
  }
  // A low weathered slab, with a level top where a fishing stool can stand.
  function shelfGeometry(){
    const plate=[];
    for(let i=0;i<9;i++){
      const a=TAU*i/9,r=.88+.14*Math.sin(5*a+1.3)+.06*Math.sin(3*a);
      plate.push(new THREE.Vector3(Math.cos(a)*r,0,Math.sin(a)*r));
    }
    const pos=[],idx=[];
    for(const [y,s] of [[-1,.81],[-.35,1],[0,.85]])for(const p of plate)pos.push(p.x*s,y,p.z*s);
    for(let i=0;i<9;i++){
      const j=(i+1)%9;
      for(const k of [0,9])idx.push(k+i,k+9+i,k+9+j,k+i,k+9+j,k+j);
      if(i>0 && i<8)idx.push(18,18+j,18+i);
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setIndex(idx);g.computeVertexNormals();return g;
  }
  function reeds(point,rng,waterY,count) {
    const pos=[],col=[];
    const leaf=new THREE.Color(),stalk=new THREE.Color(0x907340);
    function face(a,b,c,tint){
      for(const p of [a,b,c]){pos.push(p.x,p.y,p.z);col.push(tint.r,tint.g,tint.b);}
    }
    for(let i=0;i<count;i++){
      const a=(i+.45*rng())/count*TAU;
      const loc=point(a,.978+.027*rng()), stems=6+Math.floor(rng()*8);
      if(Math.sin(a)<-.7 && Math.cos(a)>.18 && Math.cos(a)<.65)continue;
      for(let j=0;j<stems;j++){
        const x=loc.x+(rng()-.5)*.7,z=loc.z+(rng()-.5)*.38;
        const h=.29+.71*rng(), dir=TAU*rng();
        const base=new THREE.Vector3(x,waterY-.095,z);
        const tip=new THREE.Vector3(x+Math.cos(dir)*.10,waterY+h,z+Math.sin(dir)*.10);
        const arm=new THREE.Vector3(.014*Math.cos(dir),0,.014*Math.sin(dir));
        face(base.clone().sub(arm),base.clone().add(arm),tip,stalk);
        if(j%4===0){
          const end=tip.clone();end.y+=.12;
          face(tip.clone().addScaledVector(arm,-1.6),tip.clone().addScaledVector(arm,1.6),end,stalk);
        }
        for(const s of [-1,1]){
          leaf.setHex(j%3===0?0x819648:0x658942);
          const mid=base.clone().lerp(tip,.54);
          mid.x+=Math.cos(dir)*.12*s;mid.z+=Math.sin(dir)*.12*s;
          const edge=new THREE.Vector3(-Math.sin(dir)*.032,0,Math.cos(dir)*.032);
          const end=mid.clone();end.x+=Math.cos(dir)*.15*s;end.z+=Math.sin(dir)*.15*s;end.y+=h*.31;
          const l=mid.clone().sub(edge),r=mid.clone().add(edge);
          face(base,l,r,leaf);face(l,end,r,leaf);
        }
      }
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.computeVertexNormals();return g;
  }
  const looks={
    day:[0x15576b,0x76a89a,0xa6c4d0,1],sunset:[0x425d6b,0x9da785,0xe4ba99,.85],
    mist:[0x547b7e,0x95aba0,0xbbccca,.45],night:[0x0d2537,0x274c52,0x4a627a,.32]
  };
  window.createLakes=function createLakes(scene,world){
    const bounds={value:new THREE.Vector4(0,1000,1,1)},phase={value:0};
    cutBasin(world.seasonTerrain,bounds,phase);
    const group=new THREE.Group();group.name='right-lake';scene.add(group);
    const water=new THREE.Mesh(new THREE.BufferGeometry(),surfaceMaterial());
    const snow={value:0};
    const shore=new THREE.Mesh(new THREE.BufferGeometry(),shoreMaterial(snow));
    const reed=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
    water.name='right-lake-water';shore.name='right-lake-shore';reed.name='right-lake-reeds';
    const rocks=new THREE.InstancedMesh(shelfGeometry(),new THREE.MeshLambertMaterial({color:0xffffff}),94);
    rocks.name='right-lake-shore-stones';
    group.add(water,shore,reed,rocks);
    const anglers=[window.createLakeAngler(0),window.createLakeAngler(1)];
    anglers.forEach(a=>{a.group.visible=false;group.add(a.group);});
    const cos=Math.cos(world.seasonTerrain.near.rotation.z),sin=Math.sin(world.seasonTerrain.near.rotation.z);
    const u=water.material.uniforms, haze=new THREE.Color(),winter=new THREE.Color(0xb8cfcc);
    const fish=window.createLakeFish(group,u);
    let index=-1,rx,rz,cz,waterY,centerStation=0,activeAngler=-1,alongOffset=0;
    let fishingPoint=new THREE.Vector3();
    function localPoint(a,r){
      const x=Math.cos(a)*r;
      let z=cz+rz*(r*Math.sin(a)*(1+.13*x)-ripplePhase(x,phase.value));
      if(r>1 && z<2.1)z=Math.max(z,1.82+.20*(1.26-r)/.26);
      return new THREE.Vector3(rx*x,0,z);
    }
    function originalY(p){return world.surfaceY(group.position.x+p.x,p.z)-group.position.y;}
    function bankHeight(k,p){
      const natural=originalY(p);
      const ledge=activeAngler<0?0:.40*Math.exp(-((p.x-fishingPoint.x)**2*.17+(p.z-fishingPoint.z)**2*.60));
      return [waterY-.11,waterY+.035,waterY+.24+ledge,
        mix(waterY+.23,Math.max(waterY+.18,natural+.035),.69)+ledge*.58,natural+.048,natural-.036][k];
    }
    function replace(mesh,geometry){mesh.geometry.dispose();mesh.geometry=geometry;}
    function form(){
      const kind=index%basins.length, dims=basins[kind];
      rx=dims[0];rz=dims[1];cz=0;
      phase.value=(index*2.399963+.5)%TAU;
      let nearZ=Infinity;
      for(let i=0;i<steps;i++)nearZ=Math.min(nearZ,localPoint(i*TAU/steps,1).z);
      cz=dims[2]-nearZ;
      activeAngler=index%3===1?-1:Math.floor(index/2)%2;
      fishingPoint=localPoint(-1.24,1.075);
      let low=0;
      for(let i=0;i<48;i++)low=Math.min(low,originalY(localPoint(i*TAU/48,1.10)));
      waterY=THREE.MathUtils.clamp(low-.095,-.46,-.24);
      fish.prepare(index,firstTime+index*interval,localPoint,waterY,randomFrom(8573+Math.imul(index,17891)));
      replace(water,discGeometry([0,.35,.68,.86,.95,1.012],(a,r)=>{
        const p=localPoint(a,r);p.y=waterY;return p;
      }));
      const shades=[0x677b6d,0x8b977d,0xb7b295,0xaaa984,0x9aaa70,0x91a16a].map(c=>new THREE.Color(c));
      replace(shore,discGeometry(rings,(a,r,k)=>{
        const p=localPoint(a,r);p.y=bankHeight(k,p);return p;
      },(k,a)=>shades[k].clone().multiplyScalar(.97+.036*Math.cos(11*a)+.018*Math.sin(21*a))));
      replace(reed,reeds(localPoint,randomFrom(4597+index),waterY,kind===2?36:kind===1?17:25));
      const rng=randomFrom(9851+index), transform=new THREE.Object3D(), shade=new THREE.Color();
      let count=0;
      function addRock(p,wx,h,wz,yaw,colour){
        transform.position.copy(p);transform.scale.set(wx,h,wz);transform.rotation.y=yaw;
        transform.updateMatrix();rocks.setMatrixAt(count,transform.matrix);rocks.setColorAt(count,colour);count++;
      }
      if(activeAngler>=0){
        fishingPoint.y=bankHeight(2,fishingPoint)+.085;
        addRock(fishingPoint,1.1,.43,.82,.24,shade.setHex(0x8f8a76));
      }
      const tones=[0x888a78,0xb1ac95,0x989183,0x777d71];
      for(let i=0;i<(kind===2?20:kind===1?8:15);i++){
        const a=rng()*TAU;
        for(let j=0;j<4;j++){
          const radius=1.02+(rng()-.5)*.16, point=localPoint(a+(rng()-.5)*.14,radius);
          if(point.z<2.18 || (activeAngler>=0 && Math.hypot(point.x-fishingPoint.x,point.z-fishingPoint.z)<1.05))continue;
          const width=.12+rng()**2*.61;
          point.y=waterY+(radius-1)*3.1+.025+width*.27;
          addRock(point,width,width*.58,width*(.45+.61*rng()),rng()*TAU,shade.setHex(tones[j]));
        }
      }
      rocks.count=count;rocks.instanceMatrix.needsUpdate=true;rocks.instanceColor.needsUpdate=true;
      rocks.computeBoundingSphere();
      anglers.forEach((a,i)=>{
        a.group.visible=i===activeAngler;
        if(i!==activeAngler)return;
        a.group.position.copy(fishingPoint);a.group.rotation.y=-.29;
      });
    }
    function update(distance,time,mode='day',season='spring',speed=11){
      const next=Math.max(0,Math.round((time-firstTime)/interval));
      centerStation=(firstTime+interval*next)*speed;
      alongOffset=centerStation-distance;
      group.position.set(alongOffset*cos,alongOffset*sin,0);
      if(next!==index){index=next;form();}
      group.visible=Math.abs(alongOffset)<116;
      bounds.value.set(group.visible?group.position.x:10000,cz,1/rx,1/rz);
      fish.update(time);
      if(!group.visible)return false;
      const palette=looks[mode]||looks.day;
      u.clock.value=time;u.deep.value.setHex(palette[0]);u.reedbed.value.setHex(palette[1]);
      u.skyLight.value.setHex(palette[2]);u.gloss.value=palette[3];
      const ice=season==='winter'?.39:0;
      u.deep.value.lerp(winter,ice*.58);u.reedbed.value.lerp(winter,ice);
      if(scene.fog) {haze.copy(scene.fog.color);u.skyLight.value.lerp(haze,.13);}
      shore.material.color.setHex(season==='winter'?0xe3edf3:0xffffff);
      snow.value=season==='winter'?1:0;
      reed.material.color.setHex(season==='winter'?0xd0b078:season==='autumn'?0xe2c078:0xffffff);
      if(activeAngler>=0)anglers[activeAngler].update(time,waterY-anglers[activeAngler].group.position.y);
      return alongOffset >= -rx && alongOffset <= rx+22;
    }
    function debug(){return {index,centerStation,alongOffset,centerZ:cz,widthMetres:rx*2,depthMetres:rz*2,
      hasAngler:activeAngler>=0,waterY:waterY+group.position.y,visible:group.visible,fish:fish.debug()};}
    return {update,debug,group};
  };
})();
