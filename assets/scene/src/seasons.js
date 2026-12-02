/* Succession across a mountain meadow. Season colours remain under the scene lights. */
(() => {
  'use strict';
  const names = ['spring', 'summer', 'autumn', 'winter'];
  const tau = Math.PI * 2;
  function randomFrom(seed) {
    return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  }

  // A small atlas stores four leaf sprays. Green holds baked leaf luminance,
  // blue selects blossom-bearing twigs, and alpha preserves openings.
  function leafAtlas() {
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=512;
    const ctx=canvas.getContext('2d'), rng=randomFrom(768544);
    for(let swatch=0;swatch<4;swatch++) {
      ctx.save();ctx.translate((swatch%2)*256,Math.floor(swatch/2)*256);
      ctx.beginPath();ctx.rect(4,4,248,248);ctx.clip();
      // Foliage is arranged along forked twigs, with an uneven outer margin.
      for(let twig=0;twig<29;twig++) {
        const a=twig*2.39996+.37*rng();
        const reach=(.43+.56*Math.sqrt(rng()))*(.95+.08*Math.sin(3*a));
        const cx=128+Math.cos(a)*89*reach, cy=135+Math.sin(a)*88*reach;
        const tilt=rng()*.7-.35;
        const sun=.42+.25*(1-cy/256)+rng()*.14+.14*Math.cos(a-.6);
        const blossom=rng()<.42?.58+.34*rng():.02+.10*rng();
        for(let tip=0;tip<4;tip++) {
          const az=a+(tip-1.5)*.58+tilt, len=(14+16*rng());
          const tx=cx+Math.cos(az)*len,ty=cy+Math.sin(az)*len;
          ctx.strokeStyle='rgb(75,98,16)';ctx.lineWidth=1.2;
          ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(tx,ty);ctx.stroke();
          for(let k=0;k<13;k++) {
            const f=k/13, sign=k%2?1:-1;
            const leafAngle=az+sign*(.42+.64*rng());
            const lx=cx+(tx-cx)*f+sign*Math.sin(az)*(2+4*rng());
            const ly=cy+(ty-cy)*f-sign*Math.cos(az)*(2+4*rng());
            const size=4.2+4.0*rng(),wid=size*(.38+.19*rng());
            const level=Math.round(Math.min(.98,sun+.17*f+.13*(rng()-.5))*255);
            ctx.fillStyle='rgb('+level+','+level+','+Math.round(blossom*255)+')';
            ctx.save();ctx.translate(lx,ly);ctx.rotate(leafAngle);
            ctx.beginPath();ctx.moveTo(-size,0);
            ctx.quadraticCurveTo(0,-wid*1.65,size,0);
            ctx.quadraticCurveTo(.6,wid*1.7,-size,0);ctx.fill();ctx.restore();
          }
        }
      }
      ctx.restore();
    }
    const map=new THREE.CanvasTexture(canvas);
    map.anisotropy=4;
    return map;
  }

  function leafSprayGeometry() {
    const pos=[],uv=[],norm=[],idx=[];
    // Curved, intersecting sprays have volume from every orbit angle. Four
    // different silhouettes and off-centre tips break up the crown outline.
    for(let panel=0;panel<6;panel++) {
      const a=panel*2.39996, c=Math.cos(a),s=Math.sin(a);
      const swatch=panel%4;
      const radius=panel===5?.10:.44;
      const cy=panel===5?.49:-.10+.17*Math.sin(panel*2);
      const tilt=panel===5?.86:.21+.23*Math.cos(a);
      const j=pos.length/3;
      for(const v of [0,.5,1])for(const u of [0,.5,1]) {
        const x=(u-.5)*1.74, y=(v-.5)*1.65;
        const bulge=.17*(1-(u-.5)**2*4)*(1-(v-.5)**2*4);
        const z=radius+bulge-y*tilt;
        const px=c*x+s*z, py=y+cy, pz=-s*x+c*z;
        pos.push(px,py,pz);
        const n=new THREE.Vector3(px*.58,py*.43+.42,pz*.58).normalize();
        norm.push(n.x,n.y,n.z);
        uv.push((swatch%2+u)*.5,(1-Math.floor(swatch/2)+v)*.5);
      }
      for(let row=0;row<2;row++)for(let k=0;k<2;k++){
        const i=j+row*3+k;idx.push(i,i+1,i+3,i+1,i+4,i+3);
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(idx);return geo;
  }

  function orchard(terrain) {
    const random=randomFrom(374601), wood=[], woodColor=[], crowns=[], woodRoots=[], leafRoots=[];
    let rootX=0, rootZ=0;
    const up=new THREE.Vector3(0,1,0), transform=new THREE.Object3D();
    function branch(start,end,r0,r1,tone,sides=5) {
      const axis=end.clone().sub(start).normalize();
      const side=axis.clone().cross(Math.abs(axis.y)>.95?new THREE.Vector3(1,0,0):up).normalize();
      const forward=axis.clone().cross(side), low=[],high=[];
      for(let k=0;k<sides;k++) {
        const angle=tau*k/sides;
        const d=side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(forward,Math.sin(angle));
        low.push(start.clone().addScaledVector(d,r0)); high.push(end.clone().addScaledVector(d,r1));
      }
      for(let k=0;k<sides;k++) {
        const j=(k+1)%sides, shade=tone*(.75+.20*random());
        for(const pt of [low[k],low[j],high[j],low[k],high[j],high[k]]) {
          wood.push(pt.x,pt.y,pt.z);woodColor.push(shade,shade*.80,shade*.62);
          woodRoots.push(rootX,rootZ);
        }
      }
    }
    function cluster(center,w,h,species,variety,angle) {
      transform.position.copy(center);
      transform.scale.set(w*(.86+.22*random()),h,w*(.87+.23*random()));
      transform.rotation.set((random()-.5)*.40,angle,(random()-.5)*.38);
      transform.updateMatrix();
      crowns.push({matrix:transform.matrix.clone(),color:new THREE.Color().setRGB(species,variety,.71+random()*.36)});
      leafRoots.push(rootX,rootZ);
    }
    const layout=randomFrom(834001);
    for(let grove=0;grove<15;grove++) {
      // Split the two large valley-side trees around the castle sight line.
      const offset=grove===13?-4.4:grove===14?5.4:0;
      const groveX=(grove/15-.48)*terrain.tileLength+(layout()-.5)*2.4+offset;
      const groveZ=(grove%4===0?1:-1)*(11.3+layout()*13.5)+(grove===14?3.6:0);
      const count=grove%5===0?3:1+Math.floor(layout()*2);
      const species=grove%5===4||grove%5===1?.1:grove%3===0?.5:.91;
      for(let i=0;i<count;i++) {
        const x=THREE.MathUtils.euclideanModulo(groveX+(layout()-.5)*4+terrain.tileLength/2,terrain.tileLength)-terrain.tileLength/2;
        const z=groveZ+(layout()-.5)*3.5;
        const y=terrain.groundY(x,z)-.08;
        rootX=x;rootZ=z;
        const scale=(.93+layout()*.65)*(species>.8?1.13:1);
        const variety=.1+.78*random(),phase=tau*random();
        const width=species>.8?.99:1.15, height=species>.8?1.16:.95;
        const point=(xx,yy,zz)=>new THREE.Vector3(x+scale*xx,y+scale*yy*height,z+scale*zz);
        const leanX=(random()-.5)*.52, leanZ=(random()-.5)*.43;
        const base=point(0,0,0), root=point(leanX*.28,.94+.32*random(),leanZ*.3);
        const spine=point(leanX,2.28,leanZ),tip=point(leanX+.14,3.5+random()*.31,leanZ-.08);
        const bark=species>.8?.33:species<.3?.13:.19;
        branch(base,root,(species>.8?.11:.145)*scale,.091*scale,bark,7);
        branch(root,spine,.093*scale,.056*scale,bark,6);
        branch(spine,tip,.056*scale,.009*scale,bark*.77);
        // Pale birch bark carries short, broken horizontal lenticels.
        if(species>.8)for(let p=0;p<9;p++) {
          const f=.06+.89*random(),a=random()*tau;
          const spot=base.clone().lerp(root,f),r=scale*(.113-.021*f);
          const start=spot.clone().add(new THREE.Vector3(r*Math.cos(a),0,r*Math.sin(a)));
          const end=spot.clone().add(new THREE.Vector3(r*Math.cos(a+.72),.012*scale,r*Math.sin(a+.72)));
          branch(start,end,.011*scale,.006*scale,bark*.24,3);
        }
        cluster(tip,.51*scale,.65*scale,species,variety,phase);
        for(let k=0;k<8;k++) {
          const a=phase+k*2.39996+(random()-.5)*.32,f=k/8;
          const reach=width*(1-.37*f)*(.94+random()*.38);
          const parent=root.clone().lerp(spine,f),c=Math.cos(a),s=Math.sin(a);
          const elbow=point(leanX*.60+c*reach*.47,1.46+1.10*f,leanZ*.60+s*reach*.47);
          const end=point(leanX+c*reach,2.12+1.16*f+.35*random(),leanZ+s*reach);
          branch(parent,elbow,(.062-.025*f)*scale,.036*scale,bark*.89);
          branch(elbow,end,.036*scale,.008*scale,bark*.77);
          for(const sign of [-1,1]) {
            const aa=a+sign*(.46+.37*random());
            const fork=elbow.clone().lerp(end,.48);
            const end2=fork.clone().add(new THREE.Vector3(.53*Math.cos(aa),.37+.26*random(),.53*Math.sin(aa)).multiplyScalar(scale));
            branch(fork,end2,.023*scale,.006*scale,bark*.72);
            const twig=end2.clone().add(new THREE.Vector3(.24*Math.cos(aa+.37),.17+.19*random(),.24*Math.sin(aa+.37)).multiplyScalar(scale));
            branch(end2,twig,.008*scale,.0017*scale,bark*.68,3);
            cluster(twig,scale*(.47+.16*random()),scale*(.45+.20*random()),species,variety,aa);
          }
          cluster(end,scale*(.55+.19*random()),scale*(.56+.18*random()),species,variety,a);
        }
      }
    }
    const woodGeometry=new THREE.BufferGeometry();
    woodGeometry.setAttribute('position',new THREE.Float32BufferAttribute(wood,3));
    woodGeometry.setAttribute('color',new THREE.Float32BufferAttribute(woodColor,3));
    woodGeometry.setAttribute('treeRoot',new THREE.Float32BufferAttribute(woodRoots,2));
    woodGeometry.computeVertexNormals();
    const branches=new THREE.Mesh(woodGeometry,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
    branches.name='Deciduous branches';
    const material=new THREE.MeshLambertMaterial({map:leafAtlas(),alphaTest:.30,side:THREE.DoubleSide});
    material.userData.seasonSurface='crown';
    const foliage=new THREE.InstancedMesh(leafSprayGeometry(),material,crowns.length);
    foliage.geometry.setAttribute('treeRoot',new THREE.InstancedBufferAttribute(new Float32Array(leafRoots),2));
    foliage.name='Deciduous leaf sprays';
    crowns.forEach((entry,i)=>{foliage.setMatrixAt(i,entry.matrix);foliage.setColorAt(i,entry.color);});
    foliage.computeBoundingSphere();
    terrain.copies.forEach((tile,i)=>tile.add(i===0?branches:branches.clone(),i===0?foliage:foliage.clone()));
  }

  // The same low-cost surface shaders stay resident in every season. Vertex
  // positions are tile-local, so road snow and grass frost travel with the road.
  const snow = 'vec3 powder=vec3(.81,.89,.94);';
  const changes = {
    meadow: `
      c=mix(c,vec3(l*.80,l*1.30,l*.45),s.x*.65);
      c=mix(c,vec3(l*1.75,l*1.00,l*.35),s.z*.90);
      c=mix(c,powder*(.86+.09*sin(p.x*.52+p.z*.62)*cos(p.z*1.32)),s.w*.96);`,
    road: `
      float a=abs(p.z+.045*sin(p.x*.67));
      float fleck=.11*sin(p.x*1.24+p.z*2.1)+.061*sin(p.x*3.57-p.z*7.7);
      float edge=smoothstep(.94,1.55,a+fleck);
      float centre=(1.-smoothstep(.19,.67,a))* (.62+.21*sin(p.x*.41+p.z*4.))* .43;
      c=mix(c,c*.78+vec3(.025,.031,.038),s.w);
      c=mix(c,powder*(.84+.10*sin(p.x*2.5+p.z*4.1)),s.w*clamp(edge+centre,0.,1.));`,
    grass: `
      c=mix(c,vec3(l*.79,l*1.29,l*.39),s.x*.74);
      c=mix(c,vec3(l*1.88,l*1.02,l*.38),s.z*.91);
      c=mix(c,vec3(l*.97+.20,l*1.02+.23,l*.95+.26),s.w*.88);`,
    flower: `
      c=mix(c,vec3(l*1.40+.08,l*.85+.035,l*1.04+.07),s.x*.55);
      c=mix(c,vec3(l*1.25,l*.80,l*.38),s.z*.93);
      if(s.w>.98) discard;
      c=mix(c,powder*.80,s.w);`,
    shrub: `
      c=mix(c,vec3(l*.72,l*1.22,l*.46),s.x*.65);
      c=mix(c,vec3(l*1.82,l*.75,l*.28),s.z*.94);
      c=mix(c,powder*.93,s.w*(.24+.75*smoothstep(-.16,.65,n))); `,
    conifer: `
      c=mix(c,vec3(l*.70,l*1.14,l*.74),s.x*.35);
      c=mix(c,vec3(l*.97,l*1.04,l*.64),s.z*.38);
      float branches=smoothstep(.14,.39,p.y);
      float load=branches*clamp(.13+.56*smoothstep(.03,.8,n)+.12*sin(p.y*36.+p.x*14.)+.12*sampledDiffuseColor.g,0.,.88);
      c=mix(c,powder,s.w*load);`,
    mountain: `
      float low=1.-smoothstep(11.,32.,p.y);
      c=mix(c,vec3(l*.80,l*1.13,l*.77),s.x*low*.37);
      c=mix(c,vec3(l*1.44,l*1.00,l*.61),s.z*low*.61);
      float shelf=smoothstep(.50,.9,n);
      float bearing=atan(p.z,p.x);
      float fissures=clamp((sampledDiffuseColor.g-.76)*5.1,-1.,1.);
      float bed=p.y*.83+p.z*.31+p.x*.22+1.5*sin(p.z*.09-p.x*.14)+.85*fissures;
      float stone=sin(bed);
      float scree=sin(p.x*1.23+p.z*1.38)*sin(p.y*.79-p.z*.43);
      // Thrust faces break along dipping beds. A larger branching drainage
      // pattern controls where the light rock edge stays exposed above the talus.
      float warp=sin(bearing*9.+p.y*.081)+.46*sin(bearing*21.-p.y*.105);
      float fan=bearing*42.+p.y*(.20+.09*sin(5.*bearing))+1.52*warp;
      float spur=sin(fan+.43*sin(bed*.48)+fissures*.78);
      float cut=abs(sin(fan*1.53-.12*p.y+1.08*sin(fan*.61)+.9*fissures));
      float rockFace=smoothstep(1.,11.,p.y)*(.72+.28*(1.-shelf));
      float shadowFace=(1.-smoothstep(-.62,.49,spur))*rockFace;
      float sunFace=smoothstep(.11,.81,spur)*rockFace;
      float fracture=(1.-smoothstep(.10,.57,cut))*(.38+.62*shadowFace);
      float broken=smoothstep(-.49,.36,cos(fan*.79+.4*bed)+.41*sin(p.x*.32+p.z*.19)+fissures);
      float ledge=(1.-smoothstep(.09,.42,abs(stone)))*broken*rockFace;
      // Outcrops have a sharp, sunlit lip, a short shaded drop, then scree.
      // Offset the individual escarpments so a bed cannot ring an entire peak.
      float plate=sin(bearing*23.+p.y*.075+warp+.7*fissures);
      float joint=sin(bearing*63.-p.y*.26+1.8*plate+.6*sin(bed*.60));
      float exposed=rockFace*smoothstep(-.46,.48,plate+.38*fissures);
      float ledgeLip=smoothstep(-.46,-.17,stone)*(1.-smoothstep(-.14,.12,stone));
      float downthrow=smoothstep(-.33,.2,joint)*exposed;
      c=mix(c,c*vec3(.38,.49,.63),shadowFace*.68+fracture*.19);
      c+=vec3(.095,.082,.054)*sunFace*(.47+.53*broken);
      c*=1.-ledge*.24-.31*downthrow+fissures*.08*rockFace;
      c+=vec3(.107,.091,.064)*ledgeLip*broken*exposed*(.45+.55*sunFace);
      c+=vec3(.044,.040,.029)*smoothstep(.46,.85,stone)*broken*sunFace;
      float edge=p.y+vSnowShelter*15.+shelf*2.8+stone*1.2+scree*.58;
      float drift=smoothstep(37.6,40.0,edge);
      float drawdown=smoothstep(.28,.84,vSnowShelter+.20*(1.-abs(joint))-.14*fissures);
      float snowCatch=clamp(.02+.38*shelf+.93*drawdown,0.,1.);
      snowCatch*=1.-.72*exposed*(.37+.63*broken);
      float cornice=drift*smoothstep(.40,.78,n)*smoothstep(.24,.66,drawdown+.21*ledgeLip);
      float winter=s.w*smoothstep(-5.,9.,edge)*(.09+.91*snowCatch);
      float pack=max(max(drift*snowCatch,.91*cornice),winter);
      vec3 snowRock=mix(vec3(.60,.71,.79),powder,clamp(.20+shelf*.65+vSnowShelter*.20,0.,1.));
      c=mix(c,snowRock*(.99+.016*scree),pack);`,
    crown: `
      float species=vCrownSeed.x, var=vCrownSeed.y;
      float mottling=sampledDiffuseColor.g;
      vec3 bud=mix(vec3(.16,.34,.063),vec3(.34,.50,.105),var);
      vec3 bloom=species<.3?mix(bud,mix(vec3(.64,.32,.31),vec3(.94,.69,.63),var),
                                .22+.78*smoothstep(.07,.75,sampledDiffuseColor.b)):bud;
      vec3 leaf=mix(vec3(.062,.17,.036),vec3(.18,.30,.064),var);
      vec3 amber=species<.30?mix(vec3(.43,.105,.032),vec3(.71,.25,.05),var):
                 mix(vec3(.53,.22,.038),vec3(.81,.45,.07),var);
      c=leaf*s.y+bloom*s.x+amber*s.z+vec3(.23,.20,.16)*s.w;
      c*=(.32+.92*mottling)*(.88+.20*p.y)*vCrownSeed.z;
      if(s.w>.995) discard;`
  };
  function addSeasonShader(material, type, weights) {
    const previous=material.onBeforeCompile, previousKey=material.customProgramCacheKey;
    const crown=type==='crown';
    material.onBeforeCompile=function(shader, renderer) {
      previous.call(this,shader,renderer);
      shader.uniforms.uSeasons=weights;
      const common='uniform vec4 uSeasons; varying vec3 vLandPosition; varying float vSlopeY;\n'
        +(type==='mountain'?'varying float vSnowShelter;\n':'')
        +(crown?'varying vec3 vCrownSeed;\n':'');
      shader.vertexShader=common+shader.vertexShader;
      let vertex='vLandPosition=position; vSlopeY=normal.y;\n';
      if(type==='mountain') {
        shader.vertexShader='attribute float shelter;\n'+shader.vertexShader;
        vertex+='vSnowShelter=shelter;\n';
      }
      if(crown) vertex+='vCrownSeed=instanceColor; transformed *= 1.0-smoothstep(.12,.997,uSeasons.w);\n';
      if(type==='grass') vertex+='transformed.y -= bend*(.65*uSeasons.w+.10*uSeasons.z);\n';
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',vertex+'#include <project_vertex>');
      // Grass/foliage are not skinned and project_vertex recomputes mvPosition.
      shader.fragmentShader=common+shader.fragmentShader;
      if(crown || type==='conifer') shader.fragmentShader=shader.fragmentShader.replace(
        '#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;');
      const change=`{vec4 s=uSeasons;vec3 p=vLandPosition;float n=vSlopeY;
        vec3 c=diffuseColor.rgb;float l=dot(c,vec3(.2126,.7152,.0722));${snow}
        ${changes[type]}diffuseColor.rgb=c;}`;
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n'+change);
    };
    material.customProgramCacheKey=function(){return previousKey.call(this)+'/pass-season-v1/'+type;};
    material.needsUpdate=true;
  }

  function seasonalAir(scene) {
    const rng=randomFrom(19382), geometry=new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
    geometry.setIndex([0,1,2,0,2,3]);
    const seeds=[];
    const count=window.innerWidth<700?175:285;
    for(let i=0;i<count;i++) seeds.push(rng(),rng(),rng(),rng());
    geometry.setAttribute('seasonSeed',new THREE.InstancedBufferAttribute(new Float32Array(seeds),4));
    geometry.instanceCount=count;
    const u={travel:{value:0},clock:{value:0},seasonMix:{value:new THREE.Vector4(0,1,0,0)},light:{value:new THREE.Color(1,1,1)}};
    const mat=new THREE.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,side:THREE.DoubleSide,
      vertexShader:`
        attribute vec4 seasonSeed;uniform float travel,clock;uniform vec4 seasonMix;
        varying vec2 coord;varying float opacity,kind,variant;
        void main(){
          vec4 h=seasonSeed;float species=floor(h.w*10.);
          kind=species<2.?0.:species<4.?1.:2.;
          float density=kind<.5?seasonMix.z:kind<1.5?seasonMix.x:seasonMix.w;
          float phase=6.283*h.y+clock*(kind<.5?1.62:.91);
          float t=fract(h.x-clock*(kind<.5?.09:kind<1.5?.055:.115)*(.6+.5*h.z));
          float station=mod(h.y*32.-travel+sin(phase)*.24+sin(clock*.19+h.y*6.28)*.49,32.);
          vec3 center=vec3(station-16.,-.23+t*6.8,(h.z-.5)*19.+.36*cos(phase));
          vec4 v=viewMatrix*vec4(center,1.);
          float size=kind<.5?.040+h.x*.041:kind<1.5?.022+h.x*.016:.012+h.x*.027;
          float a=phase*(kind<.5?.9:.45)+h.z*6.28;
          vec2 local=position.xy*vec2(kind<.5?1.34:1.,.5+.48*abs(cos(phase+h.w*6.28)));
          v.xy+=mat2(cos(a),-sin(a),sin(a),cos(a))*local*size;
          coord=position.xy;variant=h.z;
          opacity=density*smoothstep(0.,.09,t)*smoothstep(0.,.11,1.-t)
            *smoothstep(0.,2.,station)*smoothstep(0.,2.,32.-station)*smoothstep(.21,1.,-v.z);
          gl_Position=projectionMatrix*v;
        }`,
      fragmentShader:`
        uniform vec3 light;varying vec2 coord;varying float opacity,kind,variant;
        void main(){
          vec2 p=coord;float mask;vec3 col;
          if(kind<.5){
            float blade=1.-abs(p.x)-p.y*p.y*1.52;
            mask=smoothstep(0.,.16,blade);
            col=mix(vec3(.56,.17,.026),vec3(.90,.53,.10),variant);
            col*=.74+.26*smoothstep(.018,.12,abs(p.y-.08*sin(3.*p.x)));
          }else if(kind<1.5){
            mask=1.-smoothstep(.65,1.,length(p*vec2(.86,1.16)));
            col=mix(vec3(.93,.55,.63),vec3(1.,.82,.79),variant);
          }else{
            mask=1.-smoothstep(.15,1.,dot(p,p));col=vec3(.88,.95,1.);
          }
          float a=mask*opacity*(kind>1.5?.81:.94);if(a<.028) discard;
          gl_FragColor=vec4(col*light,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.frustumCulled=false;mesh.renderOrder=4;scene.add(mesh);
    return {mesh,u};
  }

  window.createSeasons=function createSeasons(scene,world) {
    const terrain=world.seasonTerrain;
    orchard(terrain);
    const weights={value:new THREE.Vector4(0,1,0,0)};
    const known=new Set();
    for(const group of [terrain.near,terrain.far]) group.traverse(object=>{
      const mat=object.material, type=mat?.userData.seasonSurface;
      if(type && !known.has(mat)) {known.add(mat);addSeasonShader(mat,type,weights);}
    });
    const air=seasonalAir(scene);
    air.u.seasonMix=weights;
    const illumination={
      day:new THREE.Color('#fff7e5'), sunset:new THREE.Color('#f1bd90'),
      mist:new THREE.Color('#c5d6d6'), night:new THREE.Color('#7d96b3')
    };
    let first=true;
    return {
      update(distance,time,season,weather,dt){
        const chosen=names.includes(season)?season:'summer', idx=names.indexOf(chosen);
        const amount=first?1:1-Math.exp(-3.8*Math.max(0,Number(dt)||0));
        first=false;
        const v=weights.value;
        for(let i=0;i<4;i++){
          const target=i===idx?1:0, old=v.getComponent(i);
          const value=old+(target-old)*amount;
          v.setComponent(i,Math.abs(value-target)<.0001?target:value);
        }
        air.mesh.visible=v.y<.999;
        air.u.travel.value=THREE.MathUtils.euclideanModulo(distance,32);
        air.u.clock.value=time;
        air.u.light.value.lerp(illumination[weather]||illumination.day,amount);
        if(scene.userData.windborneSeeds)
          scene.userData.windborneSeeds.value=v.x*.32+v.y+v.z*.08;
      }
    };
  };
})();
