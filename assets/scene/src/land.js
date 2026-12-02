/* Cloud Pass landscape. Units are metres. The local road is the X axis. */
(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const TILE = 72;
  const wrap = (x, n) => ((x % n) + n) % n;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  function smooth(a, b, x) {
    const t = clamp((x-a)/(b-a), 0, 1);
    return t*t*(3-2*t);
  }
  function generator(seed) {
    return () => {
      seed |= 0;
      seed = seed + 0x6D2B79F5 | 0;
      let x = Math.imul(seed ^ seed >>> 15, seed | 1);
      x = x + Math.imul(x ^ x >>> 7, x | 61) ^ x;
      return ((x ^ x >>> 14) >>> 0) / 4294967296;
    };
  }
  const tint = (hex, factor = 1) => new THREE.Color(hex).multiplyScalar(factor);
  const lambert = options => new THREE.MeshLambertMaterial(options);

  // A continuous, periodic field also provides the height for every plant and post.
  function groundY(x, z) {
    const angle = x * TAU/TILE;
    const shoulder = smooth(1.65, 5.8, Math.abs(z));
    const hillside = z < 0 ? -0.062 : 0.040;
    const wide = Math.min(30, Math.abs(z));
    const roll = .44*Math.sin(angle*2 + z*.24) + .19*Math.cos(angle*3 - z*.17)
      + smooth(14,32,Math.abs(z))*1.27*Math.sin(angle+z*.14)*Math.cos(angle*2-z*.06);
    return -.065 + shoulder * (.05 + hillside*wide + roll*smooth(2,16,Math.abs(z)));
  }
  function newShape() { return {positions:[], colors:[]}; }
  function tri(out,a,b,c,color) {
    out.positions.push(...a,...b,...c);
    for(let i=0;i<3;i++) out.colors.push(color.r,color.g,color.b);
  }
  function finish(out) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(out.positions,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(out.colors,3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }
  function textureFromCanvas(width, height, paint) {
    const canvas = document.createElement('canvas');
    canvas.width=width; canvas.height=height;
    paint(canvas.getContext('2d'),width,height);
    const texture = new THREE.CanvasTexture(canvas);
    if ('colorSpace' in texture) texture.colorSpace = THREE.SRGBColorSpace;
    else texture.encoding = THREE.sRGBEncoding;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy=4;
    return texture;
  }
  function roadTexture() {
    const random=generator(4592);
    return textureFromCanvas(384,1024,(ctx,w,h)=>{
      const im=ctx.createImageData(w,h);
      for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
        const s=x/(w-1)*2-1, t=y/h*TAU;
        const n=random()-.5;
        const left=Math.exp(-Math.pow((s+.42+.025*Math.sin(t*2))/.14,2));
        const right=Math.exp(-Math.pow((s-.44+.02*Math.cos(t))/.14,2));
        const edge=smooth(.70,1,Math.abs(s) + .023*Math.sin(t*7+s*4));
        const patches = Math.sin(t*2 + s*13)*Math.cos(s*15-t)*1.7 + Math.sin(t*5+s*25);
        const delta=n*17 + (left+right)*10 + patches;
        const p=(y*w+x)*4;
        im.data[p]=183+delta-39*edge;
        im.data[p+1]=165+delta-20*edge;
        im.data[p+2]=132+delta-29*edge;
        im.data[p+3]=255;
      }
      ctx.putImageData(im,0,0);
      for(let i=0;i<7800;i++) {
        const x=random()*w,y=random()*h,r=.2+random()*1.35;
        ctx.fillStyle=i%3?'rgba(70,66,55,.25)':'rgba(248,230,188,.58)';
        ctx.beginPath();ctx.ellipse(x,y,r*.6,r,random()*TAU,0,TAU);ctx.fill();
      }
    });
  }
  function fieldTexture() {
    const random=generator(4281);
    return textureFromCanvas(256,256,(ctx,w,h)=>{
      const im=ctx.createImageData(w,h);
      for(let y=0;y<h;y++) for(let x=0;x<w;x++){
        const u=x/w*TAU,v=y/h*TAU;
        const n=7*Math.sin(2*u+v)*Math.cos(3*v-u)+3*Math.sin(5*u-4*v)+(random()-.5)*21;
        const p=(y*w+x)*4;
        const meadow=Math.sin(u-v)*Math.cos(u+2*v)*3;
        im.data[p]=149+n+meadow; im.data[p+1]=166+n; im.data[p+2]=106+n-meadow; im.data[p+3]=255;
      }
      ctx.putImageData(im,0,0);
    });
  }
  function stripGeometry(xs,zs,sample,uvs) {
    const positions=[],uv=[],id=[];
    for(let i=0;i<xs.length;i++) for(let j=0;j<zs.length;j++) {
      const x=xs[i],z=zs[j];
      positions.push(x,sample(x,z),z);uv.push(...uvs(x,z));
      if(i<xs.length-1 && j<zs.length-1) {
        const a=i*zs.length+j,b=a+zs.length;
        id.push(a,a+1,b+1, a,b+1,b);
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(id);geo.computeVertexNormals();return geo;
  }
  function buildRoad(tile) {
    const xs=Array.from({length:49},(_,i)=>-TILE/2+TILE*i/48);
    // The tree line follows rolling ground. Keep the sampled ground fine enough
    // that interpolation under a tree agrees with its planting position.
    const zs=Array.from(new Set([...Array.from({length:59},(_,i)=>i*2-58),
      -2.8,-1.65,1.65,2.8])).sort((a,b)=>a-b);
    const earth=stripGeometry(xs,zs,groundY,(x,z)=>[x/6,z/6]);
    const soilColors=[];
    const groundPoint=earth.attributes.position;
    for(let i=0;i<groundPoint.count;i++) {
      const a=groundPoint.getX(i)*TAU/TILE, z=groundPoint.getZ(i);
      const patch=(.5+.5*Math.sin(a*3+z*.39)*Math.sin(a-z*.12))*smooth(2,7,Math.abs(z));
      soilColors.push(.85+.15*patch,.91+.09*patch,.86+.14*patch);
    }
    earth.setAttribute('color',new THREE.Float32BufferAttribute(soilColors,3));
    const field=new THREE.Mesh(earth,lambert({map:fieldTexture(),vertexColors:true}));
    field.material.userData.seasonSurface='meadow';
    field.receiveShadow=true;tile.add(field);
    const gravel=roadTexture();
    const strip=stripGeometry(xs,[-1.78,-1.58,-.8,0,.8,1.58,1.78],
      (x,z)=>-.005-.028*smooth(1.46,1.78,Math.abs(z)),
      (x,z)=>[z/3.56+.5,(x+TILE*.5)/12]);
    const pts=strip.attributes.position;
    for(let i=0;i<pts.count;i++) {
      const x=pts.getX(i),z=pts.getZ(i);
      const t=x*TAU/TILE;
      const meander=.075*Math.sin(2*t)+.024*Math.sin(7*t);
      pts.setZ(i,z + meander + Math.sign(z)*.036*Math.sin(5*t+Math.sign(z))*Math.abs(z)/1.78);
    }
    const road=new THREE.Mesh(strip,lambert({map:gravel}));
    road.material.userData.seasonSurface='road';
    road.receiveShadow=true;tile.add(road);
  }
  function addInstances(parent,geo,material,items) {
    if (!items.length) return;
    const result=new THREE.InstancedMesh(geo,material,items.length);
    const transform=new THREE.Object3D();
    items.forEach((item,i)=>{
      transform.position.set(item.x,item.y,item.z);
      transform.rotation.set(item.rx||0,item.ry||0,item.rz||0);
      transform.scale.set(item.sx,item.sy,item.sz);
      transform.updateMatrix();result.setMatrixAt(i,transform.matrix);
      if(item.color) result.setColorAt(i,item.color);
    });
    result.computeBoundingSphere?.();
    parent.add(result);return result;
  }
  // A branch spray is drawn once. Mipmaps merge the smallest needles into
  // coherent masses on the distant slopes, while the larger branch gaps survive.
  let pineAssets;
  function addPines(parent, items) {
    if (!pineAssets) {
      const spray = textureFromCanvas(256,256,(ctx,w,h)=>{
        const rng=generator(9548);
        function stroke(x,y,ex,ey,width,color) {
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(ex,ey);
          ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
        }
        ctx.lineCap='round';
        stroke(128,249,128,13,3.6,'#716445');
        for(let i=0;i<20;i++) {
          const t=i/20, y=244-t*217;
          for(const sign of [-1,1]) {
            const reach=97*Math.pow(Math.sin(Math.PI*(.06+.88*t)),.62)*(1-.34*t)*(.83+.24*rng());
            const lift=19+21*(1-t)+rng()*12;
            const ex=128+sign*reach, ey=y-lift;
            stroke(128,y,ex,ey,2.7,'#58745b');
            for(let k=0;k<23;k++) {
              const f=k/23, x=128+sign*reach*f, by=y-lift*f;
              const len=(8+8*(1-f))*(.7+.6*rng());
              const green=73+Math.round(44*f+21*rng()+9*t);
              const color='rgb('+Math.round(green*.69)+','+green+','+Math.round(green*.78)+')';
              stroke(x,by,x+sign*len,by-7-len*.55,2.1+rng()*1.8,color);
              stroke(x,by,x+sign*len*1.1,by+4+5*rng(),2.2,color);
            }
          }
        }
        // Opaque texel patch used by the trunk in the same draw call.
        ctx.fillStyle='white';ctx.fillRect(0,0,12,12);
      });
      spray.wrapS=spray.wrapT=THREE.ClampToEdgeWrapping;
      const rng=generator(9933),pos=[],uv=[],col=[],norm=[],indices=[];
      function vertex(x,y,z,u,v,color,nx,ny,nz) {
        pos.push(x,y,z);uv.push(u,v);col.push(color.r,color.g,color.b);
        const length=Math.hypot(nx,ny,nz);norm.push(nx/length,ny/length,nz/length);
      }
      for(let k=0;k<=7;k++) {
        const a=TAU*k/7,c=Math.cos(a),s=Math.sin(a);
        const bark=tint(k%3?0x796950:0x665745);
        vertex(.037*c,0,.037*s,.023,.977,bark,c,.04,s);
        vertex(.008+.004*c,1.42,-.014+.004*s,.023,.977,bark,c,.04,s);
        if(k<7){const j=k*2;indices.push(j,j+1,j+2,j+2,j+1,j+3);}
      }
      for(let layer=0;layer<9;layer++) {
        const t=layer/8, y=.32+1.09*t;
        const reach=(.54-.48*t)*(.88+.23*Math.sin(Math.PI*t));
        const count=Math.round(8-4*t), twist=layer*2.28+rng()*.5;
        for(let k=0;k<count;k++) {
          const a=twist+TAU*(k+.23*rng())/count,c=Math.cos(a),s=Math.sin(a);
          const length=reach*(.83+.28*rng()), width=length*(.56+.12*rng());
          const base=y+(rng()-.5)*.07, tip=base-length*(.33+.25*rng());
          const sway=(rng()-.5)*length*.2;
          const shade=tint(0xffffff,.69+.20*t+.17*rng());
          const j=pos.length/3;
          // Fold each bough along its centre rib. Adjacent whorls overlap
          // at the core but leave transparent, downward-arching tips.
          for(const f of [0,1])for(const side of [-1,0,1]) {
            const offset=side*width+f*sway, distance=f*length;
            vertex(c*distance-s*offset,base+(tip-base)*f-Math.abs(side)*length*.24,s*distance+c*offset,
              (side+1)*.5,f*.94,shade,c*.43-s*side*.48,.76,s*.43+c*side*.48);
          }
          indices.push(j,j+3,j+1,j+1,j+3,j+4,j+1,j+4,j+2,j+2,j+4,j+5);
        }
      }
      // Short upright shoots along the leader join the drooping outer
      // whorls. Their overlapping silhouettes stay legible at a distance.
      for(const [base,top,width] of [[.24,.89,.155],[.63,1.22,.112],[.99,1.47,.063]]) {
        for(let k=0;k<2;k++) {
          const a=k*Math.PI*.5+.33+base,c=Math.cos(a),s=Math.sin(a);
          const j=pos.length/3,shade=tint(0xffffff,.80+base*.10);
          for(const t of [0,1])for(const sign of [-1,1]) {
            vertex(c*width*sign,t?top:base,s*width*sign,(sign+1)*.5,t*.94,shade,c*sign*.35,.80,s*sign*.35);
          }
          indices.push(j,j+1,j+2,j+1,j+3,j+2);
        }
      }
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
      geo.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
      geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
      geo.setIndex(indices);
      const mat=lambert({map:spray,vertexColors:true,side:THREE.DoubleSide,alphaTest:.28});
      mat.userData.seasonSurface='conifer';
      pineAssets={geo,mat};
    }
    const mesh=addInstances(parent,pineAssets.geo,pineAssets.mat,items);
    mesh.name='Mountain spruce';
  }
  function addVerge(tile,uniform) {
    const random=generator(227732);
    const grass=newShape(),bends=[],stems=newShape(),dots=newShape();
    const rockItems=[],postItems=[],reflectors=[],trees=[],shrubs=[];
    const bladePalette=[0x95aa60,0xa9b56b,0x859951,0xbec88a,0x87a168,0x9caf67].map(c=>tint(c));
    const stalk=tint(0x6c8549),white=tint(0xf3e2bf),yellow=tint(0xe2bb67),purple=tint(0xab9bb6);
    for(let i=0;i<13900;i++) {
      const x=(random()-.5)*TILE;
      const z=(random()<.5?-1:1)*(1.8+Math.pow(random(),1.48)*15.5);
      const y=groundY(x,z)-.015;
      const clump=.5+.5*Math.sin(x*.8+z*1.4)*Math.cos(z*2-x*.9);
      const h=(.09+.23*random()+clump*.16)*(.65+.35*smooth(1.8,2.6,Math.abs(z)));
      const phase=random()*TAU;
      const col=bladePalette[Math.floor(random()*bladePalette.length)].clone().multiplyScalar(.92+clump*.19);
      for(let k=0;k<3;k++) {
        const angle=phase+k*2.13,dx=Math.cos(angle),dz=Math.sin(angle);
        const bladeH=h*(.58+random()*.65),w=.008+random()*.014;
        const a=[x-dz*w,y,z+dx*w], b=[x+dz*w,y,z-dx*w];
        const tip=[x+dx*bladeH*.42+.05,y+bladeH,z+dz*bladeH*.42];
        tri(grass,a,b,tip,col);bends.push(0,0,bladeH);
      }
      if(i%27===0 && Math.abs(z)<9.5 && clump>.25) {
        const high=h*1.12,tip=[x+.03,y+high,z+.015];
        tri(stems,[x-.007,y,z],[x+.007,y,z],tip,stalk);
        const petalColor=i%5===0?purple:i%3===0?yellow:white;
        for(let p=0;p<5;p++) {
          const a=p*TAU/5;
          const xx=tip[0]+Math.cos(a)*.023,zz=tip[2]+Math.sin(a)*.023;
          tri(dots,tip,[xx-Math.sin(a)*.012,tip[1]+.01,zz+Math.cos(a)*.012],
            [xx+Math.sin(a)*.012,tip[1]+.017,zz-Math.cos(a)*.012],petalColor);
        }
      }
    }
    // Buttercups and pale mountain daisies grow in colonies along the verge.
    // Give each flower a little cup of petals so a low camera still sees it.
    for(let g=0;g<60;g++){
      const cx=(random()-.5)*TILE,cz=(g%2?1:-1)*(1.98+random()*2.15);
      const buttercup=g%3!==0, flowers=6+Math.floor(random()*12);
      const brightPetal=tint(buttercup?0xf9c455:0xffefc9);
      const shadedPetal=tint(buttercup?0xd99e37:0xe5d6ac);
      const crown=tint(buttercup?0xe4a02e:0xe6b541);
      for(let f=0;f<flowers;f++){
        const x=wrap(cx+(random()-.5)*.85+TILE*.5,TILE)-TILE*.5;
        const z=cz+(random()-.5)*.38,y=groundY(x,z)-.013;
        const topY=y+.235+random()*.245,tipX=x+(random()-.5)*.10,tipZ=z+(random()-.5)*.075;
        tri(stems,[x-.007,y,z],[x+.007,y,z],[tipX,topY,tipZ],stalk);
        tri(stems,[x,y+.04,z],[x-.037,y+.15,z+.036],[tipX,y+.105,tipZ],stalk);
        const radius=(buttercup?.035:.041)*(.8+random()*.5);
        const tip=[tipX,topY,tipZ];
        for(let p=0;p<5;p++){
          const a=p*TAU/5,dx=Math.cos(a),dz=Math.sin(a);
          const xx=tipX+dx*radius,zz=tipZ+dz*radius;
          const left=[xx-dz*radius*.43,topY+.009,zz+dx*radius*.43];
          const right=[xx+dz*radius*.43,topY+.016,zz-dx*radius*.43];
          tri(dots,tip,left,right,p%2?shadedPetal:brightPetal);
        }
        tri(dots,[tipX-radius*.27,topY+.007,tipZ-radius*.21],[tipX+radius*.29,topY+.009,tipZ],
          [tipX-radius*.06,topY+.012,tipZ+radius*.3],crown);
      }
    }
    const bladeGeo=finish(grass);
    bladeGeo.setAttribute('bend',new THREE.Float32BufferAttribute(bends,1));
    const bladeMat=lambert({vertexColors:true,side:THREE.DoubleSide});
    bladeMat.userData.seasonSurface='grass';
    bladeMat.onBeforeCompile=shader=>{
      shader.uniforms.landWindTime=uniform;
      shader.vertexShader='uniform float landWindTime; attribute float bend;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n transformed.x += bend * (0.13 * sin(position.x*0.27 + position.z*0.71 + landWindTime*1.7) + 0.06*sin(position.x*1.8 + landWindTime*2.9));');
    };
    tile.add(new THREE.Mesh(bladeGeo,bladeMat));
    const flowerMat=lambert({vertexColors:true,side:THREE.DoubleSide});
    flowerMat.userData.seasonSurface='flower';
    tile.add(new THREE.Mesh(finish(stems),flowerMat),new THREE.Mesh(finish(dots),flowerMat));
    for(let i=0;i<980;i++) {
      const x=(random()-.5)*TILE;
      const z=(random()<.5?-1:1)*(i%5===0?random()*1.65:1.66+random()*5.5);
      const y=Math.abs(z)<1.74?-.006:groundY(x,z);
      const s=Math.abs(z)<1.74?.012+.027*random():.035+.17*Math.pow(random(),2);
      rockItems.push({x,y:y+s*.13,z,sx:s*1.5,sy:s*.44,sz:s,ry:random()*TAU,color:tint(i%3?0x908c76:0xabaa92,.73+random()*.33)});
    }
    for(let i=0;i<4;i++) {
      const z=-2.08, x=-30+i*18;
      const y=groundY(x,z);
      postItems.push({x,y:y+.22,z,sx:.13,sy:.44,sz:.13,rz:.03*Math.sin(x),color:tint(0xd3c7a6)});
      reflectors.push({x,y:y+.34,z,sx:.132,sy:.049,sz:.132,color:tint(0x884c36)});
    }
    for(let g=0;g<38;g++){
      const centerX=(random()-.5)*TILE, centerZ=(random()<.62?-1:1)*(22+random()*33);
      const count=3+Math.floor(random()*11), height=.9+random()*1.7;
      for(let j=0;j<count;j++){
        const x=wrap(centerX+(random()-.5)*10+TILE*.5,TILE)-TILE*.5;
        const z=centerZ+(random()-.5)*7;
        const s=height*(.44+random()*1.22),w=s*(.62+random()*.41);
        trees.push({x,y:groundY(x,z)-.08,z,sx:w*1.14,sy:s*1.38,sz:w*1.14,ry:random()*TAU,
          rz:(random()-.5)*.08,color:tint(j%4===0?0xe7f2d9:0xffffff,.73+random()*.3)});
        if(j%2===0) shrubs.push({x:x+.21,y:groundY(x+.21,z)-.052,z,sx:.41+random()*.65,sy:.26+random()*.36,sz:.47+random()*.43,ry:random()*TAU,color:tint(j%3?0x82946b:0x95a36b,.93+random()*.12)});
      }
    }
    addInstances(tile,new THREE.DodecahedronGeometry(1,0),lambert({}),rockItems);
    const stone=new THREE.BoxGeometry(1,1,1);
    addInstances(tile,stone,lambert({}),postItems);
    addInstances(tile,stone,lambert({}),reflectors);
    addPines(tile,trees);
    addInstances(tile,new THREE.IcosahedronGeometry(1,1),lambert({}),shrubs).material.userData.seasonSurface='shrub';
  }

  // Cross sections for a horn, a pair of rock towers, a tabletop escarpment
  // and a long knife-edge. Their saddles and ledges survive at skyline scale.
  const skylineShapes=[
    [0,.12,.29,.37,.54,.48,.68,.77,1,.72,.56,.60,.40,.31,.2,.09,0],
    [0,.17,.27,.33,.49,.77,.87,.64,.57,.89,1,.68,.53,.44,.34,.14,0],
    [0,.09,.22,.28,.42,.47,.85,.89,.85,.96,.92,.86,.53,.49,.33,.19,0],
    [0,.18,.28,.43,.46,.58,.67,.74,.79,.85,.82,1,.92,.57,.33,.19,0]
  ];
  function skylineSampler(peaks,rock,seed) {
    const samples=new Float32Array(2048);
    for(let i=0;i<samples.length;i++) {
      const a=i*TAU/samples.length;
      peaks.forEach(([bearing,width,height,sharp],j)=>{
        const delta=Math.atan2(Math.sin(a-bearing),Math.cos(a-bearing))/width;
        if(Math.abs(delta)>=1) return;
        const shape=skylineShapes[(j+seed)%skylineShapes.length];
        const section=(1+delta*(j%3===1?-1:1))*.5*(shape.length-1);
        const k=Math.floor(section), f=section-k;
        const shoulder=shape[k]+(shape[k+1]-shape[k])*f;
        const rounding=rock?.16:.70;
        const heightAt=height*((1-rounding)*shoulder+rounding*Math.pow(1-Math.abs(delta),sharp));
        samples[i]=Math.max(samples[i],heightAt);
      });
    }
    return a=>{
      const u=wrap(a/TAU,1)*samples.length, i=Math.floor(u);
      return samples[i]+(samples[(i+1)%samples.length]-samples[i])*(u-i);
    };
  }
  function mountains(radius,span,baseline,peaks,palette,seed,stonePattern) {
    const alpine=radius>90, rock=radius>=70;
    const columns=alpine?576:rock?448:288, rows=alpine?32:rock?28:20;
    const rng=generator(seed), p=rng()*TAU, q=rng()*TAU, t=rng()*TAU;
    const [lower,slate,sunlit]=palette.map(hex=>tint(hex));
    const positions=[],uv=[],indices=[],wear=[],aspects=[],colors=[];
    const strength=alpine?1:rock?.78:.46;
    const summit=skylineSampler(peaks,rock,seed);
    // Erode around blades of harder rock in the same continuous heightfield.
    // Their lateral and radial shoulders meet the surrounding strata at zero
    // displacement, including when viewed side-on from a different bearing.
    const spires=new Float32Array(columns);
    if(rock) for(const [j,[bearing,width,height]] of peaks.entries()) {
      if(height<23 || j%4===1)continue;
      const hand=j%2?-1:1;
      for(let blade=0;blade<(j%3===0?2:1);blade++) {
        const centre=bearing+hand*width*(blade*.18-.10);
        const base=(.043+.012*rng())*(alpine?1:.85);
        const rise=(alpine?4.1:3.0)*(blade===0?1:.57)*(.83+.43*rng());
        for(let col=0;col<columns;col++) {
          const a=TAU*col/columns;
          const angle=Math.atan2(Math.sin(a-centre),Math.cos(a-centre))*hand;
          const d=Math.abs(angle)/(angle<0?base*1.32:base*.69);
          const tip=Math.max(0,1-d);
          spires[col]=Math.max(spires[col],rise*tip*tip*(2-tip));
        }
      }
    }

    // A drainage line and its tributaries curve around the same buttress.
    // All angular frequencies are integral, so the relief closes around the road.
    for(let row=0;row<=rows;row++) {
      const u=row/rows, apron=Math.sin(u*Math.PI);
      for(let col=0;col<columns;col++) {
        const a=TAU*col/columns;
        const foot=1-u;
        const bend=.040*Math.sin(4*a+p)+.024*Math.sin(9*a+q);
        const catchment=a+bend+foot*(.11+.13*Math.sin(4*a+u*1.7+t)+.043*Math.sin(9*a+p));
        const trunk=16*catchment+q+.84*Math.sin(3*a+t);
        const ribs=Math.pow(Math.abs(Math.sin(trunk)),.74);
        const fork=32*catchment+1.45*Math.sin(trunk)+5.6*u+t;
        const branches=Math.pow(Math.abs(Math.sin(fork)),.80);
        const gully=(1-ribs)*(1-.35*branches);
        const crest=.72+.077*Math.sin(5*a+p)+.042*Math.sin(11*a+q);
        const climb=Math.min(1,u/crest);
        const shoulder=climb*climb*(1.65-.65*climb);
        const profile=u<=crest?shoulder:1-.58*(u-crest)/(1-crest);
        const bearing=a+.018*Math.sin(8*a+t)+.008*Math.sin(22*a+q)
          +foot*(.17*Math.sin(4*a+q)+.060*Math.sin(9*a+t));
        const massif=summit(bearing);
        const crag=1.5-6.1*(1-ribs)-2.45*(1-branches)+1.5*Math.sin(27*a+q);
        // Cirques bite into the face below the crest; intervening spurs retain
        // their rock shoulders. Keep the lower, wooded hillfront rolling.
        const headwall=smooth(.32,.84,climb);
        const cirque=smooth(.12,.90,1-ribs)*Math.sin(Math.PI*climb)*headwall;
        const ledges=Math.abs(Math.sin(36*bearing+1.7*Math.sin(9*bearing+p)+climb*2.4));
        const crown=rock?headwall*(3.2*ledges-1.1)-cirque*7.2:0;
        const blade=spires[col]*smooth(.38,.99,climb)*(1-smooth(0,.18,Math.max(0,u-crest)));
        const height=baseline+massif+crag*strength+crown+blade;
        const relief=(ribs-.62)*16+(branches-.61)*5.5+
          Math.sin(18*catchment+u*7+t)*1.22;
        const r=radius+span*u+3.6*Math.sin(5*a+p)+1.8*Math.sin(11*a+t)
          -(9.1*(ribs-.60)+3.4*(branches-.61))*strength*apron;
        const y=-4.7+height*profile+strength*relief*apron;
        const x=Math.cos(a)*r,z=Math.sin(a)*r;
        positions.push(x,y,z);
        uv.push((x+z*.61)/22,(y+.11*x-.06*z)/12);
        wear.push(clamp(gully+.40*cirque,0,1));
        aspects.push(Math.sin(trunk*2)*.78+Math.sin(fork*2)*.22);
        if(row===rows) continue;
        const i=row*columns+col, next=row*columns+(col+1)%columns;
        if((row+col)%2) indices.push(i,next,next+columns,i,next+columns,i+columns);
        else indices.push(i,next,i+columns,next,next+columns,i+columns);
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const normals=geometry.attributes.normal, col=new THREE.Color();
    const cleftRock=tint(rock?0x354e64:0x455a48);
    for(let i=0;i<normals.count;i++) {
      const y=positions[i*3+1], up=normals.getY(i);
      const rise=smooth(3,rock?31:19,y), cleft=wear[i];
      const sun=smooth(-.64,.64,-normals.getX(i)*.64+normals.getZ(i)*.75);
      const escarpment=smooth(.13,.71,1-up), facet=smooth(-.58,.60,aspects[i]);
      const shade=(1-facet)*.54+cleft*.46;
      col.copy(lower).lerp(slate,clamp(.11+rise*.50+escarpment*.43,0,1))
        .lerp(sunlit,(.22+.48*escarpment+.12*rise)*(.26*sun+.74*facet))
        .lerp(cleftRock,shade*(rock?.72:.49))
        .multiplyScalar(.79+.31*facet-.32*cleft);
      colors.push(col.r,col.g,col.b);
      wear[i]=clamp(cleft*.90+(1-facet)*.26+(1-sun)*.12,0,1);
    }
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.setAttribute('shelter',new THREE.Float32BufferAttribute(wear,1));
    geometry.computeBoundingSphere();
    const mountain=new THREE.Mesh(geometry,lambert({vertexColors:true,side:THREE.DoubleSide,map:stonePattern}));
    mountain.name=alpine?'Alpine cirques and snowfields':rock?'Slate ridges and ravines':'Folded green foothills';
    mountain.material.userData.seasonSurface='mountain';
    return mountain;
  }

  function castleVista() {
    const group=new THREE.Group();
    const random=generator(17739);
    const out=newShape();
    const stone=tint(0xbda887), stoneLight=tint(0xe1cfaa), roof=tint(0x4b626a);
    const shade=tint(0x344347), garnet=tint(0x96412f);
    const slateLight=tint(0x74888a), foundation=tint(0x8b8778), limed=tint(0xd4c19d);
    const lights=newShape();
    // All solid architecture shares a draw call; recessed panes are batched separately.
    function box(x,y,z,w,h,d,color) {
      const a=[x-w/2,y,z-d/2],b=[x+w/2,y,z-d/2],c=[x+w/2,y,z+d/2],e=[x-w/2,y,z+d/2];
      const A=[a[0],y+h,a[2]],B=[b[0],y+h,b[2]],C=[c[0],y+h,c[2]],E=[e[0],y+h,e[2]];
      for(const [p,q,r,s] of [[a,b,B,A],[b,c,C,B],[c,e,E,C],[e,a,A,E],[A,B,C,E]]) {
        tri(out,p,r,q,color);tri(out,p,s,r,color);
      }
    }
    function cylinder(x,y,z,lo,hi,h,n, color) {
      for(let i=0;i<n;i++) {
        const a=TAU*i/n,b=TAU*(i+1)/n;
        const p=[x+Math.cos(a)*lo,y,z+Math.sin(a)*lo],q=[x+Math.cos(b)*lo,y,z+Math.sin(b)*lo];
        const u=[x+Math.cos(a)*hi,y+h,z+Math.sin(a)*hi],v=[x+Math.cos(b)*hi,y+h,z+Math.sin(b)*hi];
        const col=color.clone().multiplyScalar(.91+random()*.14);
        tri(out,p,u,q,col);tri(out,q,u,v,col);
        if(hi>0) tri(out,[x,y+h,z],v,u,color);
      }
    }
    function windows(x,y,z,w,h,d) {
      box(x,y,z,w,h,d,shade);
      box(x,y-.07,z+.006,w*1.24,.083,d+.02,stoneLight);
    }
    function arch(x,y,z,w,h,color,shape=out) {
      const radius=w/2, spring=h-radius;
      const a=[x-radius,y,z],b=[x+radius,y,z];
      const l=[x-radius,y+spring,z],r=[x+radius,y+spring,z];
      tri(shape,a,b,r,color);tri(shape,a,r,l,color);
      for(let i=0;i<10;i++) {
        const u=Math.PI*i/10,v=Math.PI*(i+1)/10;
        tri(shape,[x,y+spring,z],[x+radius*Math.cos(u),y+spring+radius*Math.sin(u),z],
          [x+radius*Math.cos(v),y+spring+radius*Math.sin(v),z],color);
      }
    }
    function quad(a,b,c,d,tone) {
      tri(out,a,b,c,tone);tri(out,a,c,d,tone);
    }
    // The back plane and radial intrados are independent surfaces. Viewed
    // obliquely the stone jamb hides part of the door or pane inside it.
    function portal(x,y,z,width,height,depth,band,kind) {
      const r=width/2, spring=y+height-r, back=z-depth;
      const lining=foundation.clone().multiplyScalar(.76);
      box(x-r-band/2,y,z-depth/2,band,height-r,depth,stoneLight);
      box(x+r+band/2,y,z-depth/2,band,height-r,depth,stoneLight);
      for(let i=0;i<11;i++) {
        const a=Math.PI*i/11,b=Math.PI*(i+1)/11;
        const wide=i===5?band*1.28:band;
        const pt=(angle,rad,zz)=>[x+Math.cos(angle)*rad,spring+Math.sin(angle)*rad,zz];
        const pa=pt(a,r,z),pb=pt(b,r,z),qa=pt(a,r+wide,z),qb=pt(b,r+wide,z);
        quad(pa,qa,qb,pb,tint(i%3?0xd8c6a3:0xb6a68d));
        quad(pa,pb,pt(b,r,back),pt(a,r,back),lining);
        quad(qa,pt(a,r+wide,back),pt(b,r+wide,back),qb,stone);
      }
      if(kind==='through')return;
      arch(x,y,back+.012,width,height,kind==='door'?tint(0x644b38):shade);
      if(kind==='window') {
        arch(x,y+.055,back+.026,width*.90,height-.09,tint(0xf2b068,.66+.33*random()),lights);
        box(x,y,back+.052,.071,height-.09,.039,stoneLight);
        box(x,spring-.16,back+.052,width,.078,.039,stoneLight);
        box(x,y-.09,z,width+band*2.9,.11,.24,stoneLight);
      } else {
        for(const frac of [-.36,-.16,.04,.24])box(x+width*frac,y,back+.027,.029,height-r,.022,shade);
        for(const frac of [.21,.56])box(x,y+height*frac,back+.05,width*.92,.083,.035,foundation);
      }
    }
    function masonry(x,y,z,w,h) {
      let row=0;
      for(let yy=y;yy<y+h-.16;yy+=.25,row++) {
        for(let xx=x+(row%2)*.25;xx<x+w-.22;xx+=.55) {
          if(random()<.33)continue;
          const bw=Math.min(.24+random()*.37,x+w-xx),bh=.095+random()*.095;
          const c=tint(random()<.53?0xa89b83:0xd8c7a4,.91+random()*.1);
          tri(out,[xx,yy,z],[xx+bw,yy,z],[xx+bw,yy+bh,z],c);
          tri(out,[xx,yy,z],[xx+bw,yy+bh,z],[xx,yy+bh,z],c);
        }
      }
    }
    function tower(x,z,r,h,spire,flag=false) {
      cylinder(x,-.15,z,r*1.17,r,h+.15,10,stone);
      cylinder(x,h-.35,z,r*1.02,r*1.19,.45,10,stoneLight);
      cylinder(x,h-.52,z,r*1.07,r*1.09,.12,10,shade.clone().lerp(stone,.48));
      cylinder(x,h*.49,z,r*1.10,r*1.10,.14,10,stoneLight);
      // The flat watchtower has a walkable parapet and separate merlons.
      if(spire===0) {
        cylinder(x,h+.10,z,r*1.17,r*1.15,.16,12,foundation);
        for(let j=0;j<10;j++) {
          const a=TAU*j/10;
          cylinder(x+r*Math.cos(a),h+.22,z+r*Math.sin(a),r*.25,r*.24,.53,5,stoneLight);
        }
      } else {
        cylinder(x,h+.1,z,r*1.32,r*.85,spire*.22,12,roof);
        cylinder(x,h+.1+spire*.22,z,r*.85,.025,spire*.78,12,roof);
        for(const f of [.12,.26,.49,.73]) {
          const rr=r*(f<.22?1.32-(.47*f/.22):.85*(1-f)/.78);
          cylinder(x,h+.1+spire*f,z,rr+.024,rr*.97,.055,12,slateLight);
        }
      }
      portal(x,h-1.68,z+r*1.10+.14,r*.47,.98,.15,.105,'window');
      windows(x,h*.51+.38,z+r*1.07,r*.18,.68,.065);
      if(flag) {
        const top=h+spire;
        cylinder(x,top-.07,z,.04,.025,.92,5,shade);
        tri(out,[x,top+.81,z],[x,top+.39,z],[x-1.01,top+.58,z+.19],garnet);
      }
    }
    box(.05,-.35,-.25,4.55,5.77,3.22,stone);
    masonry(-2.15,.04,1.375,4.3,5.05);
    box(.05,5.2,-.25,4.74,.32,3.45,stoneLight);
    box(.05,3.23,-.25,4.7,.13,3.39,stoneLight);
    box(.05,5.11,-.25,4.63,.095,3.3,shade.clone().lerp(stone,.54));
    for(const x of [-2.13,-.93,1.02,2.23]) {
      box(x,-.06,1.42,.25,2.95,.3,stoneLight);
      box(x,-.04,1.47,.4,1.14,.47,stone);
    }
    arch(.03,.05,1.426,1.38,2.68,stoneLight);
    arch(.03,.05,1.438,1.07,2.45,shade);
    arch(.03,.05,1.446,.81,2.19,tint(0x735c48));
    box(.026,.05,1.466,.023,2.03,.019,shade);
    const eaves=5.52;
    const p=[-2.45,eaves,1.61],q=[2.48,eaves,1.61],u=[-2.45,eaves,-2.1],v=[2.48,eaves,-2.1];
    const l=[-1.76,7.67,-.24],r=[1.83,7.67,-.24];
    tri(out,p,r,q,roof);tri(out,p,l,r,roof);tri(out,u,v,r,roof);tri(out,u,r,l,roof);
    tri(out,p,u,l,roof);tri(out,q,r,v,roof);
    // Lead ridges break the large roof planes; the dormers cut their skyline.
    for(const f of [.20,.41,.63,.83]){
      const row=ff=>[[-2.45+.69*ff, eaves+(7.67-eaves)*ff+.018,1.61-1.85*ff],
        [2.48-.65*ff,eaves+(7.67-eaves)*ff+.018,1.61-1.85*ff]];
      const lower=row(f),upper=row(f+.018);
      quad(lower[0],lower[1],upper[1],upper[0],slateLight);
    }
    for(const x of [-1.34,0,1.34]){
      portal(x,3.49,1.66,.64,1.42,.25,.15,'window');
      box(x,5.70,.94,.79,.60,.62,limed);
      const lo=[x-.54,6.24,1.34],hi=[x+.54,6.24,1.34],peak=[x,6.91,1.34];
      tri(out,lo,hi,peak,stoneLight);
      quad(lo,peak,[x,6.91,.20],[x-.54,6.24,.20],roof);
      quad(peak,hi,[x+.54,6.24,.20],[x,6.91,.20],slateLight);
      portal(x,5.80,1.32,.29,.52,.065,.056,'window');
    }
    cylinder(-1.76,7.63,-.24,.063,.043,.36,6,slateLight);
    cylinder(1.83,7.63,-.24,.063,.043,.36,6,slateLight);
    tower(-3.14,-.97,1.23,6.85,3.33,true);tower(1.90,-1.68,1.00,7.68,2.70);
    tower(3.15,1.32,.92,4.98,2.35);tower(-3.12,1.79,.86,4.44,0);
    box(-.37,6.5,-.55,.82,1.28,.76,stone);
    box(-.37,7.72,-.55,.96,.19,.88,roof);
    box(-5.3,-.3,.14,3.5,2.82,1.7,stone);
    masonry(-6.8,.12,1.002,3.0,2.24);
    for(let i=0;i<3;i++) windows(-6.27+i*.91,1.1,1.019,.16,.62,.055);
    for(let i=0;i<6;i++) box(-6.88+.6*i,2.49,.88,.32,.51,.27,stoneLight);
    tower(-7.08,.58,.81,3.41,1.83);
    box(4.3,-.3,.25,2.8,2.42,1.65,stone);
    masonry(3.04,0,1.089,2.51,1.95);
    for(let i=0;i<4;i++) box(3.45+i*.61,2.1,1,.35,.46,.24,stoneLight);
    // A gabled chapel faces the approach beside the great hall.
    box(-5.42,2.49,-.31,2.16,1.89,1.76,limed);
    const apex=[-5.42,5.82,.61],west=[-6.62,4.34,.61],east=[-4.22,4.34,.61];
    tri(out,west,east,apex,stoneLight);
    quad(west,apex,[-5.42,5.82,-1.41],[-6.62,4.34,-1.41],roof);
    quad(apex,east,[-4.22,4.34,-1.41],[-5.42,5.82,-1.41],slateLight);
    portal(-5.42,2.95,.76,.80,1.42,.14,.14,'window');
    // Two flanking piers, a recessed gate, portcullis and projecting gatewalk.
    for(const x of [-1.29,1.29]) {
      box(x,-.17,2.72,.82,2.58,1.67,stone);
      box(x,-.16,3.55,.94,.48,.48,foundation);
      box(x,2.38,2.72,.99,.2,1.87,stoneLight);
      for(const dx of [-.28,.28])box(x+dx,2.56,3.50,.31,.48,.30,limed);
    }
    portal(0,-.14,3.57,1.80,2.23,.76,.21,'door');
    box(0,2.17,2.72,1.94,.43,1.67,stone);
    box(0,2.54,2.72,2.00,.14,1.78,stoneLight);
    for(const x of [-.64,0,.64])box(x,2.67,3.50,.36,.37,.31,limed);
    for(const x of [-.65,-.39,-.13,.13,.39,.65]){
      const top=1.19+Math.sqrt(.90*.90-x*x);
      box(x,top-.42,3.18,.046,.42,.048,shade);
    }
    // A stone causeway leads beyond the bluff's grassy lip to the viaduct.
    box(-.36,-.20,4.83,1.23,.26,2.65,foundation);
    for(const x of [-.91,.19])box(x,.03,4.81,.16,.24,2.51,limed);
    for(let j=0;j<3;j++){
      const xx=.06+j*1.51, yy=-2.28-j*.28, zz=6.21+j*.49;
      box(xx,yy+1.91,zz,1.58,.41,.99,foundation);
      portal(xx,yy,zz+.5,1.24,1.90,.6,.18,'through');
      box(xx-.75,yy-.75,zz,.35,2.0,1.01,foundation);
      box(xx,yy+2.28,zz+.45,1.60,.24,.19,stoneLight);
    }
    const masonryMesh=new THREE.Mesh(finish(out),lambert({vertexColors:true,side:THREE.DoubleSide}));
    masonryMesh.name='Castle keep, gatehouse and chapel';group.add(masonryMesh);
    const glow=new THREE.Mesh(finish(lights),new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
    glow.name='Recessed castle windows';group.add(glow);
    // Exposed rock faces spread beneath the buildings and merge into the valley.
    const bluff=newShape(),rings=[];
    const n=45,heights=[-.16,-.73,-1.2,-2.6,-3.7,-5.8,-7.45,-10.5,-14.5];
    const widths=[1,1.03,1.075,1.12,1.17,1.26,1.35,1.51,1.79];
    const variations=Array.from({length:n},()=>.9+random()*.21);
    heights.forEach((y,j)=>{
      const ring=[];
      for(let i=0;i<n;i++){
        const a=TAU*i/n;
        const size=widths[j]*(variations[i]+.042*Math.sin(i*2+j*.77));
        ring.push([-.9+Math.cos(a)*10.2*size,y+Math.min(j*.45,1.1)*Math.sin(i*2.4+j),Math.sin(a)*5.8*size]);
      }
      rings.push(ring);
    });
    for(let i=0;i<n;i++) {
      const k=(i+1)%n;
      tri(bluff,[0,-.12,0],rings[0][k],rings[0][i],tint(0x8e9e71,.93+random()*.08));
      for(let j=1;j<rings.length;j++){
        const a=rings[j-1][i],b=rings[j-1][k],c=rings[j][k],d=rings[j][i];
        const shade=j<3?0x8b9477:j===3||j===5?0xa8a28c:j===4||j===6?0x858a75:0x75887c;
        const col=tint(shade,.82+random()*.28);
        tri(bluff,a,b,d,col);tri(bluff,b,c,d,col.clone().multiplyScalar(.98+random()*.09));
      }
    }
    group.add(new THREE.Mesh(finish(bluff),lambert({vertexColors:true,side:THREE.DoubleSide})));
    const castleTrees=[];
    for(let i=0;i<36;i++){
      const a=random()*TAU,s=.37+random()*1.04;
      const radius=.79+random()*.11;
      castleTrees.push({x:-.9+Math.cos(a)*10.2*radius,y:-.27,z:Math.sin(a)*5.8*radius,
        sx:s*.76,sy:s,sz:s*.76,ry:random()*TAU,color:tint(0xe9edcf)});
    }
    addPines(group,castleTrees);
    group.name='castle-landmark';
    group.position.set(27.5,4.05,-47);
    group.scale.setScalar(.92);
    return {group,glow};
  }
  window.createLand=function createLand(scene) {
    const near=new THREE.Group(),far=new THREE.Group();
    // A gentle grade runs under the tyres and carries every piece of the verge.
    near.rotation.z=.043;
    const wind={value:0};
    const tile=new THREE.Group();
    buildRoad(tile);addVerge(tile,wind);
    // Clones share geometry, textures and GPU instance buffers.
    const copies=[tile.clone(),tile,tile.clone()];
    copies.forEach(t=>near.add(t));
    const outer=[[-2.66,.49,25,1.02],[-2.13,.36,32,.87],[-1.78,.41,26,.82],[-1.64,.25,34,.63],[-1.50,.20,29,.7],[-1.33,.20,18,.9],[-.88,.31,27,.73],[-.66,.23,32,.72],[-.54,.49,34,1.03],[-.24,.37,23,.86],[.34,.53,27,1.13],[1.04,.38,34,.98],[1.57,.5,18,.9],[2.15,.45,29,.8],[2.76,.55,31,.92]];
    const mid=[[-2.93,.44,16,.84],[-2.54,.42,26,.86],[-1.97,.34,24,.79],[-1.72,.31,15,.73],[-1.32,.37,9,.91],[-.77,.43,21,.8],[-.29,.38,28,.91],[.36,.6,18,.79],[1.15,.49,24,.77],[1.86,.4,15,.84],[2.39,.59,25,.91],[2.87,.35,18,.76]];
    const foothills=[[-2.74,.64,15,.84],[-2.17,.50,16,1.04],[-1.65,.42,8,1],[-1.25,.4,3,.9],[-.68,.53,12,1.1],[-.17,.49,15,.83],[.41,.63,12,1],[1.41,.52,14,.8],[1.97,.43,9,.7],[2.66,.63,15,1]];
    const stonePattern=textureFromCanvas(256,256,(ctx,w,h)=>{
      const rng=generator(7210),im=ctx.createImageData(w,h);
      // Tileable displacements at boulder, slab and scree scales. The tilted
      // bedding is broken by the same coarse fractures that weather its edges.
      const fields=[4,9,19,41].map(size=>{
        const grid=Array.from({length:size*size},()=>rng());
        return (x,y)=>{
          const ix=Math.floor(x*size),iy=Math.floor(y*size);
          const fx=smooth(0,1,x*size-ix),fy=smooth(0,1,y*size-iy);
          const at=(dx,dy)=>grid[wrap(iy+dy,size)*size+wrap(ix+dx,size)];
          return (at(0,0)*(1-fx)+at(1,0)*fx)*(1-fy)+(at(0,1)*(1-fx)+at(1,1)*fx)*fy;
        };
      });
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const u=x/w,v=y/h,a=u*TAU,b=v*TAU;
        const block=fields[0](u,v)-.5,chip=fields[1](u,v)-.5;
        const grain=fields[2](u,v)-.5,grit=fields[3](u,v)-.5;
        const fold=b+Math.sin(a+b)*.18+Math.sin(a*2-b)*.11+block*.36;
        const beds=Math.sin(8*fold+Math.sin(2*a-fold)*1.1);
        const fracture=Math.abs(Math.sin(a*6+fold*3+Math.sin(a+fold)*2.7));
        const parting=(1-smooth(.06,.41,Math.abs(beds)))*smooth(.13,.63,fracture);
        const value=229+29*block+24*chip+14*grain+8*grit-9*parting+3*beds+(rng()-.5)*4;
        const k=(y*w+x)*4;
        im.data[k]=value;im.data[k+1]=value;im.data[k+2]=value;im.data[k+3]=255;
      }
      ctx.putImageData(im,0,0);
    });
    far.add(mountains(96,62,19,outer,[0x758d99,0x667b91,0xc2bca8],1103,stonePattern));
    far.add(mountains(70,48,12,mid,[0x658077,0x5d7280,0xb3a68d],8728,stonePattern));
    far.add(mountains(46,36,6,foothills,[0x71865d,0x65796a,0xaaab82],4701,stonePattern));
    const castle=castleVista();far.add(castle.group);
    scene.add(far,near);
    const update=(distance,time,mode)=>{
      const shift=wrap(distance+TILE*.5,TILE)-TILE*.5;
      copies.forEach((copy,i)=>{copy.position.x=(i-1)*TILE-shift;});
      const a=time*TAU/140;
      far.position.set(-1.15*Math.sin(a),0,1.8*(Math.cos(a)-1));
      wind.value=time;
      castle.glow.visible=mode==='night'||mode==='sunset';
    };
    update(0,0,'day');
    // The follow camera uses world coordinates. The tiled terrain is graded
    // about Z and slides under the bike in its own local X direction.
    const gradeCos = Math.cos(near.rotation.z), gradeSlope = Math.tan(near.rotation.z);
    function surfaceY(x, z) {
      const station = x / gradeCos - tile.position.x;
      return x * gradeSlope + groundY(station, z) / gradeCos;
    }
    return {update,groundY,surfaceY,seasonTerrain:{near,far,copies,groundY,tileLength:TILE}};
  };
})();
