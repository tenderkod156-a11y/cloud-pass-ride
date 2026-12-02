/* Animals and enamel distance markers for the alpine road. Sizes and stations are metres. */
(() => {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
  const mod = (v,p) => ((v%p)+p)%p;
  const smooth = (a,b,x) => {const k=clamp((x-a)/(b-a),0,1);return k*k*(3-2*k);};
  const noise = seed => {const a=Math.sin(seed*78.233+43.711)*43758.5453;return a-Math.floor(a);};
  function fallbackGround(station,z) {
    const a=station*TAU/72,d=Math.abs(z);
    const roll=.44*Math.sin(a*2+z*.24)+.19*Math.cos(a*3-z*.17)
      +smooth(14,32,d)*1.27*Math.sin(a+z*.14)*Math.cos(a*2-z*.06);
    return -.065+smooth(1.65,5.8,d)*(.05+(z<0?-.062:.04)*Math.min(30,d)+roll*smooth(2,16,d));
  }

  // Batch each rigid body part into one coloured mesh. Only joints move at runtime.
  const coats={
    deer:['#ab7148','#a16b44','#977253','#877767'],
    fox:['#cb7342','#cf7444','#be683c','#bf7850'],
    hare:['#ac9982','#a28b73','#b4a493','#eeeade'],
    cheek:['#d6bb92','#dbc09a','#c9b495','#e3d6be'],
    belly:['#e2c6a0','#e8d1aa','#dbc3a1','#e6e0d0'],
    grizzle:['#715d49','#715940','#796450','#b5b5a7']
  };
  const seasons=['spring','summer','autumn','winter'];
  function createModelKit() {
    const fur= new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    // A mipmapped, wrapping pelt swatch. Guard hairs group into tufts at close
    // range and naturally average out at the far end of an encounter.
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
    const brush=canvas.getContext('2d');
    brush.fillStyle='#cccccc';brush.fillRect(0,0,128,128);
    for(let i=0;i<710;i++){
      const x=noise(i+9)*128,y=noise(i+811)*128;
      const len=3+noise(i+1551)*8,tone=i%4===0?245:62+Math.round(noise(i+83)*74);
      brush.fillStyle='rgba('+tone+','+tone+','+tone+','+(.21+noise(i+2444)*.36)+')';
      const tailY=1.5+2.7*Math.sin(x*TAU/128+y*TAU/128);
      for(const dx of (x+len>=128?[0,-128]:[0]))for(const dy of (y<4?[0,128]:y>123?[0,-128]:[0])){
        brush.beginPath();brush.moveTo(x+dx,y+dy);brush.lineTo(x+dx+len,y+dy+tailY);
        brush.lineTo(x+dx+len*.3,y+dy+1.1);brush.fill();
      }
    }
    const fibres=new THREE.CanvasTexture(canvas);
    fibres.wrapS=fibres.wrapT=THREE.RepeatWrapping;
    const pelt=fur.clone();
    pelt.onBeforeCompile=shader=>{
      shader.uniforms.peltFibre={value:fibres};
      shader.vertexShader='attribute float coatStrength; varying vec3 vPeltPoint;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvPeltPoint=vec3(position.x*1.65-position.y*.53,position.y*1.7+position.z*.84,coatStrength);');
      shader.fragmentShader='uniform sampler2D peltFibre; varying vec3 vPeltPoint;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb*=mix(1.,.10+1.17*texture2D(peltFibre,vPeltPoint.xy).r,vPeltPoint.z);');
    };
    const coatStrength={deer:.62,fox:.74,hare:1,grizzle:.80,cheek:.41,belly:.41};
    const orb=new THREE.SphereGeometry(1,11,8);
    const tint=new Map(),colored=[];
    function colour(key,season) {
      const hex=coats[key]?.[season]||key;
      if(!tint.has(hex)) tint.set(hex,new THREE.Color(hex));
      return tint.get(hex);
    }
    function part(group,name,at=[0,0,0]){
      const pivot=new THREE.Group(); pivot.name=name;pivot.position.set(...at);group.add(pivot);return pivot;
    }
    function batch(parent) {
      const pos=[],norm=[],colors=[],swatches=[],shading=[],fibers=[];
      const matrix=new THREE.Matrix4(),normalMatrix=new THREE.Matrix3();
      const tmp=new THREE.Vector3();
      function geometry(g,center,scale,quaternion,key,marking) {
        const start=pos.length/3, base=colour(key,0);
        const accent=marking&&colour(marking,0), pattern=g.attributes.coatMix;
        const blend=pattern?new Float32Array(g.index.count):null;
        matrix.compose(new THREE.Vector3(...center),quaternion,new THREE.Vector3(...scale));
        normalMatrix.getNormalMatrix(matrix);
        const P=g.attributes.position,N=g.attributes.normal,index=g.index;
        const count=index?index.count:P.count;
        for(let i=0;i<count;i++){
          const j=index?index.getX(i):i;
          tmp.fromBufferAttribute(P,j).applyMatrix4(matrix);pos.push(tmp.x,tmp.y,tmp.z);
          // A warm back and shaded flanks break up smooth fur even at a distance.
          const value=coats[key]?
            .85+.19*smooth(-.66,.60,P.getY(j))+.052*Math.sin(13.7*tmp.x+17.1*tmp.y+9*tmp.z):1;
          tmp.fromBufferAttribute(N,j).applyNormalMatrix(normalMatrix);norm.push(tmp.x,tmp.y,tmp.z);
          if(blend){
            const f=blend[i]=pattern.getX(j);
            colors.push((base.r+(accent.r-base.r)*f)*value,(base.g+(accent.g-base.g)*f)*value,(base.b+(accent.b-base.b)*f)*value);
          }else colors.push(base.r*value,base.g*value,base.b*value);
          shading.push(value);fibers.push(coatStrength[key]||0);
        }
        if(coats[key]||coats[marking]) swatches.push({start,end:pos.length/3,key,marking,blend});
      }
      function ell(c,s,k,rot=[0,0,0]){
        geometry(orb,c,s,new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),k);
      }
      function rod(a,b,r0,r1,k,n=8){
        const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),dir=B.clone().sub(A);
        const col=new THREE.CylinderGeometry(r1,r0,dir.length(),n);
        geometry(col,A.lerp(B,.5).toArray(),[1,1,1],
          new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize()),k);
        col.dispose();
      }
      function torso(rings,k,marking,paint){
        // Cross-sections describe rump, rib cage, breast and the tuck of the belly.
        const sides=16,verts=[],idx=[],mix=[];
        for(const [x,y,ry,rz] of rings)for(let j=0;j<sides;j++){
          const a=TAU*j/sides,up=Math.cos(a);verts.push(x,y+up*ry,Math.sin(a)*rz);
          if(paint)mix.push(clamp(paint(x,up,Math.sin(a)),0,1));
        }
        for(let i=0;i<rings.length-1;i++)for(let j=0;j<sides;j++){
          const a=i*sides+j,b=i*sides+(j+1)%sides,c=a+sides,d=b+sides;
          idx.push(a,b,c,b,d,c);
        }
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
        g.setIndex(idx);g.computeVertexNormals();
        if(paint)g.setAttribute('coatMix',new THREE.Float32BufferAttribute(mix,1));
        geometry(g,[0,0,0],[1,1,1],new THREE.Quaternion(),k,marking);g.dispose();
      }
      function tri(a,b,c,k){
        const normal=new THREE.Vector3().subVectors(new THREE.Vector3(...b),new THREE.Vector3(...a))
          .cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c),new THREE.Vector3(...a))).normalize();
        const base=colour(k,0),start=pos.length/3;
        pos.push(...a,...b,...c);
        for(let i=0;i<3;i++){norm.push(normal.x,normal.y,normal.z);colors.push(base.r,base.g,base.b);shading.push(1);fibers.push(coatStrength[k]||0);}
        if(coats[k])swatches.push({start,end:start+3,key:k});
      }
      function finish(){
        if(!pos.length)return;
        const g=new THREE.BufferGeometry();
        g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
        g.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
        const c=new THREE.Float32BufferAttribute(colors,3);
        g.setAttribute('color',c);g.computeBoundingSphere();
        if(swatches.length)g.setAttribute('coatStrength',new THREE.Float32BufferAttribute(fibers,1));
        const mesh=new THREE.Mesh(g,swatches.length?pelt:fur);parent.add(mesh);
        if(swatches.length)colored.push({attribute:c,swatches,shading:new Float32Array(shading)});
      }
      return {ell,rod,tri,torso,finish};
    }
    function setSeason(name) {
      const index=Math.max(0,seasons.indexOf(name));
      for(const {attribute,swatches,shading} of colored){
        for(const {start,end,key,marking,blend} of swatches){
          const c=colour(key,index);
          const m=marking?colour(marking,index):c;
          for(let i=start;i<end;i++){
            const f=blend?blend[i-start]:0, shade=shading[i];
            attribute.setXYZ(i,(c.r+(m.r-c.r)*f)*shade,(c.g+(m.g-c.g)*f)*shade,(c.b+(m.b-c.b)*f)*shade);
          }
        }
        attribute.needsUpdate=true;
      }
    }
    return {part,batch,setSeason};
  }
  // Each pinna has a folded rim, cupped inner surface and a tapered tip.
  function pinna(kit,head,side,base,length,width,coat,lining,tip){
    const ear=kit.part(head,side<0?'earL':'earR',base),e=kit.batch(ear);
    const rim=[[-.34,0],[-.88,.25],[-1,.53],[-.65,.79],[0,1],[.72,.77],[1,.47],[.74,.19],[.31,0]];
    const outside=[0,length*.40,-side*width*.37],well=[0,length*.39,side*width*.16];
    const edges=rim.map(([x,y])=>[x*width,y*length,side*width*(.20+.23*Math.sin(Math.PI*y))]);
    const inner=rim.map(([x,y])=>[x*width*.62,(.125+y*.67)*length,side*width*(.24+.24*Math.sin(Math.PI*y))]);
    for(let i=0;i<rim.length;i++){
      const j=(i+1)%rim.length,color=tip&&(i===3||i===4)?tip:coat;
      e.tri(edges[j],edges[i],outside,color);
      e.tri(edges[i],edges[j],inner[j],color);e.tri(edges[i],inner[j],inner[i],color);
      e.tri(inner[i],inner[j],well,lining);
    }
    e.finish();return ear;
  }
  function buildDeer(kit){
    const root=new THREE.Group(),body=kit.part(root,'body'),b=kit.batch(body);
    b.torso([[-.581,.83,.025,.028],[-.55,.81,.125,.115],[-.47,.805,.196,.160],
      [-.34,.808,.231,.19],[-.19,.808,.211,.174],[-.06,.80,.181,.160],
      [.085,.78,.198,.177],[.21,.782,.223,.186],[.327,.8,.232,.171],
      [.42,.82,.191,.132],[.486,.844,.099,.088],[.505,.87,.027,.03]],'deer','belly',
      (x,up)=>.83*smooth(.24,.89,-up)+smooth(.35,.56,-x)*(.44+.56*smooth(.02,.62,-up)));
    b.ell([-.544,.894,0],[.048,.078,.060],'#77614a',[0,0,-.16]);
    for(const s of [-1,1]){
      b.ell([.269,.791,.097*s],[.115,.194,.075],'deer',[0,0,-.24]);
      b.ell([-.362,.781,.095*s],[.16,.179,.085],'deer',[0,0,.30]);
    }
    b.finish();
    const head=kit.part(body,'head',[.34,.85,0]),h=kit.batch(head);
    h.torso([[-.074,-.016,.087,.087],[-.025,.023,.134,.125],[.039,.074,.157,.139],
      [.101,.136,.158,.124],[.154,.201,.154,.108],[.207,.269,.138,.098],
      [.249,.323,.113,.084],[.283,.364,.084,.075],[.316,.403,.049,.061]],
      'deer','cheek',(x,up)=>smooth(.26,.88,-up)*(.34+.60*smooth(.036,.27,x)));
    h.torso([[.202,.403,.049,.052],[.255,.415,.109,.086],[.316,.418,.122,.103],
      [.379,.413,.105,.098],[.418,.404,.085,.08],[.475,.381,.062,.065],[.537,.362,.052,.058],
      [.583,.357,.034,.046]],'deer','cheek',(x,up)=>smooth(.03,.82,-up)+smooth(.40,.56,x)*.31);
    h.ell([.580,.368,0],[.035,.029,.049],'#373732');
    const rack=kit.part(head,'antlers'),horn=kit.batch(rack);
    for(const side of [-1,1]){
      const z=side*.093;
      h.ell([.367,.446,z],[.038,.029,.011],'cheek',[0,0,.18]);
      h.ell([.375,.45,side*.104],[.026,.018,.009],'#28251f',[0,0,.15]);
      h.ell([.383,.454,side*.112],[.006,.005,.003],'#e9d9be');
      h.rod([.50,.344,side*.052],[.577,.344,side*.046],.004,.002,'#655347',5);
      pinna(kit,head,side,[.242,.499,side*.067],.203,.051,'deer','#bf9a82');
      const base=[.300,.497,.052*side],knuckle=[.281,.621,.079*side],fork=[.248,.699,.119*side];
      horn.ell(base,[.033,.027,.029],'#74604f');
      horn.rod(base,knuckle,.023,.019,'#876b4f');
      horn.rod(knuckle,fork,.018,.014,'#9a7856');
      horn.rod(knuckle,[.334,.685,.102*side],.014,.003,'#c3a279');
      horn.rod(fork,[.191,.772,.152*side],.014,.003,'#c1a37a');
      horn.rod(fork,[.267,.794,.141*side],.012,.002,'#d1b58b');
    }
    h.finish();horn.finish();
    for(let i=0;i<4;i++){
      const rear=i<2,side=i%2?1:-1;
      const leg=kit.part(body,'leg'+i,[rear?-.356:.324,.68,.109*side]),g=kit.batch(leg);
      const k=rear?-.115:.025,ankle=rear?-.026:-.002;
      g.ell([k*.45,-.108,0],[rear?.095:.062,.19,.058],'deer',[0,0,rear?-.35:.07]);
      g.rod([k*.42,-.09,0],[k,-.31,0],.055,.037,'deer');
      g.rod([k,-.30,0],[ankle-.017,-.52,0],.04,.023,'#a78467');
      g.rod([ankle-.017,-.51,0],[ankle,-.647,0],.023,.019,'#a99378');
      for(const toe of [-1,1])
        g.ell([ankle+.017,-.648,.014*toe],[.048,.029,.016],'#484236',[0,.10*toe,-.12]);
      g.finish();
    }
    return root;
  }
  function buildFox(kit){
    const root=new THREE.Group(),body=kit.part(root,'body'),b=kit.batch(body);
    b.torso([[-.36,.396,.025,.026],[-.327,.396,.087,.075],[-.24,.4,.139,.115],
      [-.13,.395,.144,.113],[-.02,.407,.111,.092],[.08,.41,.127,.098],
      [.17,.417,.15,.113],[.24,.439,.151,.107],[.30,.465,.108,.078],[.322,.493,.028,.03]],'fox','belly',
      (x,up)=>smooth(.30,.81,-up)*(.53+.47*smooth(.10,.29,x)));
    b.ell([.241,.389,0],[.088,.134,.085],'belly',[0,0,-.38]);b.finish();
    const head=kit.part(body,'head',[.25,.475,0]),h=kit.batch(head);
    h.torso([[-.031,.069,.053,.056],[.013,.077,.099,.094],[.074,.076,.106,.107],
      [.125,.071,.091,.090],[.168,.064,.066,.066],[.217,.054,.047,.051],
      [.270,.043,.029,.033],[.29,.038,.019,.026]],'fox','belly',(x,up)=>smooth(-.03,.50,-up));
    h.ell([.292,.047,0],[.024,.022,.030],'#292b28');
    for(const s of [-1,1]){
      h.ell([.132,.10,.086*s],[.035,.014,.012],'#463527',[0,0,-.25]);
      h.ell([.139,.102,.095*s],[.014,.012,.007],'#ba934e');
      h.ell([.141,.102,.101*s],[.005,.009,.003],'#252522');
      const upper=[.158,.07,.078*s],low=[.138,.014,.082*s],back=[.038,.048,.110*s];
      h.tri(upper,low,back,'belly');h.tri(low,[.016,.009,.105*s],back,'belly');
      h.tri([.064,.049,.106*s],[-.047,.057,.105*s],[.006,.092,.096*s],'fox');
      h.tri([.066,.038,.106*s],[-.035,.012,.104*s],[.027,.061,.106*s],'cheek');
      h.rod([.195,.032,.050*s],[.279,.032,.029*s],.0035,.002,'#624333',5);
      pinna(kit,head,s,[.033,.137,s*.064],.157,.055,'fox','#cba990','#483c34');
    }h.finish();
    const tail=kit.part(body,'tail',[-.29,.385,0]),t=kit.batch(tail);
    t.torso([[-.615,.007,.002,.002],[-.590,.010,.022,.019],[-.552,.016,.054,.042],
      [-.506,.011,.077,.064],[-.47,-.002,.094,.076],[-.425,-.015,.099,.081],[-.36,-.029,.101,.084],
      [-.27,-.039,.094,.077],[-.17,-.039,.082,.072],[-.079,-.022,.058,.051],[.009,0,.034,.034]],
      'fox','#efe2c8',(x,up)=>smooth(.446,.526,-x+.021*up));
    t.finish();
    for(let i=0;i<4;i++){
      const rear=i<2,leg=kit.part(body,'leg'+i,[rear?-.207:.185,.34,(i%2?1:-1)*.073]);
      const g=kit.batch(leg),k=rear?-.051:.012;
      g.ell([k*.5,-.073,0],[rear?.061:.04,.101,.04],'fox',[0,0,rear?-.27:.08]);
      g.rod([k,-.129,0],[k+.014,-.225,0],.031,.023,'#755443');
      g.rod([k+.014,-.219,0],[k+.001,-.305,0],.025,.018,'#433d34');
      g.ell([k+.024,-.312,0],[.046,.025,.026],'#40392e');g.finish();
    }return root;
  }
  function buildHare(kit){
    const root=new THREE.Group(),body=kit.part(root,'body'),b=kit.batch(body);
    b.torso([[-.273,.175,.035,.039],[-.249,.202,.108,.096],[-.201,.220,.148,.128],
      [-.137,.225,.158,.137],[-.076,.216,.143,.115],[-.007,.201,.113,.095],
      [.066,.217,.105,.085],[.122,.252,.089,.068],[.146,.277,.046,.048]],'hare','grizzle',
      (x,up,side)=>smooth(-.13,.78,up)*(.46+.23*Math.cos(38*x+4*side)));
    b.ell([-.254,.233,0],[.063,.066,.048],'belly',[0,0,-.56]);b.finish();
    const head=kit.part(body,'head',[.096,.283,0]),h=kit.batch(head);
    h.torso([[-.014,.05,.048,.045],[.025,.058,.09,.067],[.075,.052,.091,.077],
      [.118,.042,.067,.065],[.153,.025,.050,.053],[.188,.023,.028,.036]],
      'hare','belly',(x,up)=>smooth(.04,.81,-up)+.19*smooth(.102,.17,x));
    h.ell([.192,.031,0],[.014,.011,.018],'#745347');
    for(const s of [-1,1]){
      h.ell([.107,.074,s*.064],[.029,.023,.015],'belly',[0,0,-.16]);
      h.ell([.111,.076,s*.073],[.022,.019,.012],'#342e27');
      h.ell([.117,.083,s*.083],[.005,.005,.003],'#f1ddd1');
      h.ell([.157,.021,s*.028],[.041,.027,.024],'belly',[0,0,-.15]);
      pinna(kit,head,s,[.025,.108,.031*s],s>0?.251:.233,.037,'hare','#c19c95','#484a43');
    }h.finish();
    for(let i=0;i<4;i++){
      const rear=i<2,leg=kit.part(body,'leg'+i,[rear?-.115:.103,.16,(i%2?1:-1)*.072]),g=kit.batch(leg);
      g.ell([rear?-.033:.002,rear?.018:-.047,0],[rear?.100:.026,rear?.122:.087,rear?.070:.026],'hare',[0,0,rear?.41:0]);
      if(rear)g.rod([-.051,-.024,0],[-.081,-.122,0],.054,.028,'hare');
      g.ell([rear?.009:.035,-.132,0],[rear?.111:.052,.025,rear?.042:.026],'belly');g.finish();
    }return root;
  }
  // Shape a flight feather around its curved shaft. The owl's pale cross-bars
  // are vertex colours within the same mesh and read from either side.
  function flightFeather(batch,base,tip,width,main,edge,bar) {
    const [x,y,z]=base,dx=tip[0]-x,dy=tip[1]-y,dz=tip[2]-z;
    const length=Math.hypot(dx,dz),nx=dz/length,nz=-dx/length;
    function section(t,w){
      const a=x+t*dx,b=y+t*dy+.006*Math.sin(t*Math.PI),c=z+t*dz;
      return [[a+nx*w,b,c+nz*w],[a,b+.004,c],[a-nx*w*.82,b,c-nz*w*.82]];
    }
    const sections=bar?[[0,.25],[.52,1],[.65,.94],[.79,.81],[1,.02]]:[[0,.25],[.58,1],[1,.02]];
    let prev=section(0,width*.25);
    for(let i=1;i<sections.length;i++){
      const [t,w]=sections[i],next=section(t,width*w);
      const band=bar&&i===3;
      for(let j=0;j<2;j++){
        const color=band?bar:j===0?main:edge;
        batch.tri(prev[j],next[j],next[j+1],color);
        batch.tri(prev[j],next[j+1],prev[j+1],color);
      }
      prev=next;
    }
  }
  function buildBird(kit,species) {
    const root=new THREE.Group(),body=kit.part(root,'body'),b=kit.batch(body);
    const owl=species==='owl',raven=species==='raven',swallow=species==='swallow';
    const mantle=owl?'#947149':raven?'#343f50':'#30465e';
    const covert=owl?'#c5a575':raven?'#526172':'#506781';
    const primary=owl?'#a78561':raven?'#303646':'#344256';
    const edge=owl?'#91704f':raven?'#242936':'#222e40';
    const belly=owl?'#e4c89c':raven?'#343943':'#efdfbe';
    body.scale.setScalar(owl?1.17:raven?1.24:.94);
    b.ell([-.01,0,0],[.19,owl?.093:.075,owl?.096:.072],mantle);
    b.ell([.024,-.021,0],[.144,owl?.084:.064,owl?.086:.064],belly);
    b.ell([.145,.034,0],[owl?.092:.071,owl?.092:.065,owl?.093:.068],mantle);
    if(swallow)b.ell([.160,-.001,0],[.058,.042,.061],'#ba704a');
    if(raven)b.ell([.136,-.008,0],[.074,.064,.064],'#242b36');
    for(const k of [-1,1]){
      if(owl){
        b.ell([.200,.031,.042*k],[.040,.067,.045],'#644c3c');
        b.ell([.212,.034,.042*k],[.034,.060,.041],'#eed9b0');
        b.ell([.238,.048,.049*k],[.010,.021,.018],'#4d3828');
        b.ell([.245,.047,.049*k],[.008,.014,.012],'#e5af59');
        b.ell([.250,.048,.050*k],[.005,.009,.007],'#24262b');
      }else{
        b.ell([.169,.048,.060*k],[.013,.013,.008],'#191d24');
      }
    }
    const bill=owl?'#91784c':raven?'#262d36':'#373943';
    b.rod([owl?.213:.184,.027,0],[raven?.310:owl?.253:.248,owl?.004:.016,0],raven?.037:owl?.026:.020,.001,bill,8);
    // Long outer streamers, a raven's wedge, and the owl's shallow fan.
    for(let i=-3;i<=3;i++){
      const f=Math.abs(i)/3;
      const tipX=swallow?-.245-.198*f*f:raven?-.405+.098*f:-.307+.032*f*f;
      flightFeather(b,[-.112,.008,i*.006],[tipX,.005+.014*f,i*(swallow?.048:.041)],
        swallow?.023:.030,primary,edge,owl?'#d6b890':null);
    }
    b.finish();
    for(const k of [-1,1]){
      const suffix=k<0?'L':'R',wing=kit.part(body,'wing'+suffix,[.024,.018,.042*k]);
      const arm=kit.batch(wing),elbow=owl?.265:raven?.295:.243;
      const chord=owl?.222:raven?.178:.119;
      const lead=[.060,.009,0],joint=[.113,.021,elbow*k],rear=[-.114,-.003,0];
      const inner=[.113-chord,.008,elbow*k],shoulder=[.003,.031,.08*k];
      arm.tri(lead,joint,shoulder,covert);arm.tri(joint,inner,shoulder,mantle);
      arm.tri(inner,rear,shoulder,mantle);arm.tri(rear,lead,shoulder,covert);
      for(let i=0;i<5;i++){
        const f=i/4;
        flightFeather(arm,[.012+f*.064,.013,(.018+elbow*.79*f)*k],
          [-.135+f*.032,-.009,(.026+elbow*.99*f)*k],owl?.047:.038,primary,edge,owl?'#debe90':null);
      }
      arm.finish();
      const wrist=kit.part(wing,'wrist'+suffix,[.113,.021,elbow*k]),hand=kit.batch(wrist);
      // Bases overlap like shingles. Different tip envelopes make the silhouette
      // diagnostic even when individual feathers occupy less than a pixel.
      const tips=swallow?[
        [-.230,.325],[-.231,.273],[-.232,.210],[-.225,.141],[-.214,.064]
      ]:raven?[
        [-.059,.338],[-.120,.356],[-.185,.334],[-.238,.281],[-.264,.212],[-.262,.134],[-.245,.052]
      ]:[
        [-.035,.272],[-.095,.306],[-.157,.314],[-.216,.288],[-.254,.222],[-.266,.143],[-.253,.065]
      ];
      const palm=[-.055,.010,.090*k];
      hand.tri([0,0,0],palm,[-chord,-.013,0],mantle);
      for(let i=0;i<tips.length;i++){
        const f=i/(tips.length-1),[tx,tz]=tips[i];
        flightFeather(hand,[-chord*f,-.011*f,0],[tx,.013-.019*f,tz*k],
          swallow?.040:owl?.060:.043,primary,edge,owl?'#e2c59b':null);
      }
      hand.finish();
    }
    return root;
  }
  function markerBody(kit) {
    const root=new THREE.Group(),b=kit.batch(root),stone='#bcb3a1',rim='#404d47';
    b.rod([0,.01,0],[0,.649,0],.083,.068,stone,8);
    b.rod([0,.125,0],[0,.25,0],.088,.087,'#58685b',8);
    const plate=new THREE.Mesh(new THREE.BoxGeometry(.84,.65,.082),new THREE.MeshLambertMaterial({color:rim}));
    plate.position.y=.975;root.add(plate);b.finish();
    const cvs=document.createElement('canvas');cvs.width=512;cvs.height=392;
    const ctx=cvs.getContext('2d'),texture=new THREE.CanvasTexture(cvs);
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.anisotropy=4;
    const enamel=new THREE.MeshLambertMaterial({map:texture,emissive:0xffffff,emissiveMap:texture,emissiveIntensity:.14});
    const geo=new THREE.PlaneGeometry(.82,.626);
    for(const side of [-1,1]){
      const face=new THREE.Mesh(geo,enamel);
      face.position.set(0,.975,side*.043);face.rotation.y=side<0?Math.PI:0;root.add(face);
    }
    const draw=(station)=>{
      const km=station/1000, label=Number.isInteger(km)?km.toFixed(1):String(+km.toFixed(2));
      ctx.fillStyle='#ede9d7';ctx.fillRect(0,0,512,392);
      ctx.strokeStyle='#44544d';ctx.lineWidth=8;ctx.strokeRect(11,11,490,370);
      ctx.fillStyle=station%250===0?'#8c4839':'#45665d';ctx.fillRect(20,20,472,92);
      ctx.fillStyle='#fbf3dd';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold 61px Arial, sans-serif';ctx.fillText('KM',256,68);
      ctx.fillStyle='#23362f';ctx.font='bold 188px Arial, sans-serif';ctx.fillText(label,256,246,448);
      for(const x of [29,483])for(const y of [29,363]){
        ctx.fillStyle='#7e877c';ctx.beginPath();ctx.arc(x,y,5.4,0,TAU);ctx.fill();
      }
      texture.needsUpdate=true;
      Object.assign(root.userData,{km,label,station});
    };
    return {root,draw,enamel};
  }

  window.createRoadLife=function createRoadLife(scene,options={}){
    const ground=options.groundY||fallbackGround;
    const kit=createModelKit();
    const layer=new THREE.Group();
    layer.name='road-life';layer.rotation.z=.043;scene.add(layer);
    const markers=Array.from({length:3},(_,i)=>{
      const marker=markerBody(kit);
      marker.root.name='kilometre-marker-'+i;marker.root.rotation.y=-.37;
      layer.add(marker.root);return marker;
    });
    const templates={
      deer:buildDeer(kit),fox:buildFox(kit),hare:buildHare(kit),
      swallow:buildBird(kit,'swallow'),raven:buildBird(kit,'raven'),owl:buildBird(kit,'owl')
    };
    const shadowCanvas=document.createElement('canvas');
    shadowCanvas.width=shadowCanvas.height=64;
    const ctx=shadowCanvas.getContext('2d'),fade=ctx.createRadialGradient(32,32,0,32,32,32);
    fade.addColorStop(0,'rgba(46,40,31,.56)');fade.addColorStop(.48,'rgba(46,40,31,.31)');fade.addColorStop(1,'rgba(46,40,31,0)');
    ctx.fillStyle=fade;ctx.fillRect(0,0,64,64);
    const shadowMat=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1});
    const shadowGeo=new THREE.PlaneGeometry(1,1);
    const pools={};
    const groundTypes=['deer','fox','hare'];
    Object.entries(templates).forEach(([species,original])=>{
      pools[species]=Array.from({length:3},(_,index)=>{
        const root=original.clone(true);
        root.name='wildlife-'+species+'-'+index;root.userData.species=species;
        const body=root.getObjectByName('body'),head=root.getObjectByName('head');
        const shadow=groundTypes.includes(species)?new THREE.Mesh(shadowGeo,shadowMat):null;
        if(shadow){
          shadow.rotation.x=-Math.PI/2;shadow.position.y=.018;
          const w=species==='deer'?1.27:species==='fox'?.83:.51;
          shadow.scale.set(w,w*.42,1);root.add(shadow);
        }
        root.visible=false;layer.add(root);
        return {root,body,head,shadow,legs:[0,1,2,3].map(i=>root.getObjectByName('leg'+i)),
          ears:[root.getObjectByName('earL'),root.getObjectByName('earR')],rack:root.getObjectByName('antlers'),
          tail:root.getObjectByName('tail'),wings:[root.getObjectByName('wingL'),root.getObjectByName('wingR')],
          wrists:[root.getObjectByName('wristL'),root.getObjectByName('wristR')]};
      });
    });
    // A fixed route holds distinct encounters. Rewinding restores each animal to its station.
    const encounters=[8.4,17.1,32.6,52.4,70.9,84.4,100.0,116.2],blockLength=132;
    const speciesOrder=['deer','fox','hare','deer','hare','fox','deer','hare'];
    let previousSeason=null;
    function poseGround(animal,station,distance,t,phase,section,z) {
      const {root,body,head,legs,tail,ears}=animal,species=root.userData.species;
      let offset=0,jump=0,action='';
      const wave=t+phase;
      const alert=1-smooth(1.3,7,Math.abs(station-distance));
      if(species==='deer'){
        const feeding=(1+Math.sin(wave*.84-.68))*.5;
        // Look up and briefly follow the motorcyclist as it draws level.
        head.rotation.z=.05-feeding*1.63*(1-alert*.90)+.015*Math.sin(6.5*wave)*feeding;
        head.rotation.y=(.13*Math.sin(wave*.73)+alert*.48)*section;
        head.rotation.x=.045*Math.sin(wave);
        legs.forEach((leg,i)=>{leg.rotation.z=(i<2?-.12:.075)*(i%2?1:-1)+.019*Math.sin(wave+i);});
        action=alert>.50?'watching':feeding>.45?'grazing':'looking';
      }else if(species==='fox'){
        const phaseTravel=wave*.78;
        offset=1.50*Math.sin(phaseTravel);
        const moving=Math.abs(Math.cos(phaseTravel));
        // Turn at the ends of the narrow trail rather than sliding backwards.
        root.rotation.y=(Math.PI/2)*(1-Math.tanh(Math.cos(phaseTravel)*5));
        legs.forEach((leg,i)=>{leg.rotation.z=Math.sin(wave*8.2+(i===0||i===3?0:Math.PI))*.47*moving;});
        body.position.y=.018*Math.abs(Math.cos(wave*8.2))*moving;
        head.rotation.z=-.38*(1-moving)+(.035+.055*(1-moving))*Math.sin(wave*7.7);
        head.rotation.y=.22*(1-moving)*Math.sin(wave*2.3);
        tail.rotation.y=.26*Math.sin(wave*2.3)+.24*Math.sin(phaseTravel);
        tail.rotation.z=.085*Math.sin(wave*4.1)-.145*(1-moving);
        action=moving>.23?'trotting':'sniffing';
      }else{
        const beat=wave/2.14,cycle=Math.floor(beat),p=mod(beat,1);
        const leap=clamp((p-.63)/.34,0,1),ease=leap*leap*(3-2*leap);
        const start=Math.sin(cycle*.92),end=Math.sin((cycle+1)*.92);
        offset=.9*(start+(end-start)*ease);
        jump=.21*Math.sin(Math.PI*leap);
        if(end>=start) root.rotation.y=.15;else root.rotation.y=Math.PI-.15;
        body.position.y=jump;body.rotation.z=.17*Math.sin(TAU*leap);
        legs.forEach((leg,i)=>{leg.rotation.z=(i<2?.65:-.41)*Math.sin(Math.PI*2*leap);});
        head.rotation.z=.11*Math.sin(wave*1.7)+.04*Math.sin(wave*8)*(1-alert);
        head.rotation.y=.21*Math.sin(wave*.69);
        action=jump>.018?'hopping':'foraging';
      }
      for(let i=0;i<2;i++){
        const side=2*i-1, flick=Math.pow(.5+.5*Math.sin(2.6*wave+i*2.1),14);
        const ear=ears[i];
        if(species==='hare'){
          ear.rotation.set(side*(.18+.16*flick),side*(.26+.39*flick),.26+i*.28+jump*1.9-.18*alert);
        }else if(species==='fox'){
          ear.rotation.set(side*(.20+.13*flick),side*(.27+.32*flick),.12+.14*flick);
        }else{
          ear.rotation.set(side*(.61+.24*flick),side*(.22+.42*flick+.27*alert),.43+.15*flick);
        }
      }
      const at=station+offset;
      root.position.set(at-distance,ground(at,z)-.008,z);
      Object.assign(root.userData,{station:at,home:station,action});
    }
    function birdStation(id){
      return id*27+8+(mod(id,6)===3?13:0);
    }
    function poseBird(animal,id,distance,t,species){
      const {root,body,wings,wrists}=animal;
      const phase=noise(id*7.3+.9)*TAU;
      const swallow=species==='swallow',owl=species==='owl',near=mod(id,3)===0;
      const turn=swallow?.72:owl?.45:.53;
      const u=t*turn+phase,across=swallow?6.8:8.2,depth=near?2.65:4.9;
      const station=birdStation(id)+across*Math.sin(u);
      const z=(near?-6.5:-16.8)+depth*Math.cos(u);
      const undulation=t*(swallow?1.48:.77)+phase;
      const height=near?(owl?3.58:4.16):6.12;
      root.position.set(station-distance,ground(station,z)*.20+height+.64*Math.sin(undulation),z);
      root.rotation.y=Math.atan2(depth*Math.sin(u),across*Math.cos(u));
      const bank=depth/(depth+across*Math.abs(Math.cos(u)));
      body.rotation.x=-(swallow?.88:.62)*bank+.12*Math.sin(undulation);
      body.rotation.z=.09*Math.cos(undulation);
      // A swallow turns in bursts, a raven powers through fewer strokes, and
      // the owl holds its wings almost level during long, silent glides.
      const beat=t*TAU*(swallow?4.4:owl?2.05:2.55)+phase;
      const burst=smooth(owl?-.04:-.35,.60,Math.sin(t*(swallow?1.7:.95)+phase));
      const lift=.08+(swallow?.81:owl?.51:.73)*burst*Math.sin(beat);
      const flex=burst*(.39*Math.sin(beat-.92)-.26);
      const sweep=burst*.28*(.5+.5*Math.cos(beat));
      for(let i=0;i<2;i++){
        const sign=i===0?1:-1;
        wings[i].rotation.x=sign*lift;
        wrists[i].rotation.x=sign*flex;
        wrists[i].rotation.y=sign*sweep;
      }
      root.userData.station=station;root.userData.action=burst>.17?'flapping':'gliding';
    }
    let lastDistance=0;
    function update(distance,time,mode='day',season='summer'){
      if(!Number.isFinite(distance)||!Number.isFinite(time))return;
      lastDistance=distance;
      const key=season==='fall'?'autumn':season;
      if(key!==previousSeason){kit.setSeason(key);previousSeason=key;}
      const field=mode==='night'?'owl':key==='winter'?'raven':'swallow';
      const markerIndex=Math.round(distance/50);
      for(let i=0;i<3;i++){
        const station=(markerIndex+i-1)*50,m=markers[i];
        m.root.visible=station>=0;
        if(station<0)continue;
        if(m.root.userData.station!==station)m.draw(station);
        m.root.position.set(station-distance,ground(station,-2.88)-.005,-2.88);
        m.enamel.emissiveIntensity=mode==='night'?.36:mode==='mist'?.20:.11;
      }
      const used={deer:0,fox:0,hare:0,swallow:0,raven:0,owl:0};
      const block=Math.floor(distance/blockLength);
      for(let b=Math.max(0,block-1);b<=block+1;b++) for(let i=0;i<encounters.length;i++){
        const id=b*encounters.length+i;
        const station=b*blockLength+encounters[i]+(b===0?0:(noise(id*3.13)-.5)*3.5);
        if(Math.abs(station-distance)>24)continue;
        let species=speciesOrder[mod(i+b*3,speciesOrder.length)];
        if(mode==='night'&&species==='deer'&&id%3===0)species='fox';
        const animal=pools[species][used[species]++];
        if(!animal)continue;
        if(animal.rack)animal.rack.visible=id%2===0&&key!=='winter';
        const sign=noise(id+.5)>.51?1:-1;
        const deep=species==='deer'?-5.4-noise(id+7)*1.5:species==='fox'?-3.65-noise(id+8)*1.35:-2.18-noise(id+.8)*.43;
        animal.root.visible=true;animal.root.rotation.y=sign>0?.16:Math.PI-.15;
        poseGround(animal,station,distance,time,noise(id+1)*TAU,sign,deep);
      }
      const birdBlock=Math.floor((distance-8)/27);
      for(let b=birdBlock-1;b<=birdBlock+2;b++){
        if(Math.abs(birdStation(b)-distance)>33)continue;
        const animal=pools[field][used[field]++];if(!animal)continue;
        animal.root.visible=true;poseBird(animal,b,distance,time,field);
      }
      for(const species of Object.keys(pools))
        for(let i=used[species];i<pools[species].length;i++)pools[species][i].root.visible=false;
    }
    const world=new THREE.Vector3(),ndc=new THREE.Vector3();
    function report(root,center,camera) {
      world.set(0,center,0);root.localToWorld(world);
      const item={name:root.name,...root.userData,x:+root.position.x.toFixed(2),z:+root.position.z.toFixed(2)};
      if(camera){
        ndc.copy(world).project(camera);
        item.ndc=[ndc.x,ndc.y,ndc.z].map(v=>+v.toFixed(3));
        item.inFrame=Math.abs(ndc.x)<=1&&Math.abs(ndc.y)<=1&&Math.abs(ndc.z)<=1;
      }
      return item;
    }
    function debug(camera) {
      layer.updateWorldMatrix(true,true);
      camera?.updateWorldMatrix(true,false);
      const animals=[];
      for(const [species,collection] of Object.entries(pools))for(const a of collection)
        if(a.root.visible)animals.push(report(a.root,species==='deer'?.80:species==='fox'?.4:species==='hare'?.26:0,camera));
      return {distance:+lastDistance.toFixed(2),animals,markers:markers.filter(m=>m.root.visible).map(m=>report(m.root,.97,camera))};
    }
    update(0,0,'day','summer');
    return {update,debug,group:layer};
  };
})();
