/* Original procedural scrambler and rider. All dimensions are in meters. */
window.createProceduralBike = function createProceduralBike() {
  const T = THREE;
  const group = new T.Group();
  group.name = 'Post-road scrambler';
  const body = new T.Group();
  group.add(body);
  const materials = {
    paint: new T.MeshStandardMaterial({ vertexColors: true, roughness: .34, metalness: .19 }),
    alloy: new T.MeshStandardMaterial({ vertexColors: true, roughness: .39, metalness: .38 }),
    cloth: new T.MeshStandardMaterial({ vertexColors: true, roughness: .87 }),
    rubber: new T.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: .05 }),
    glass: new T.MeshStandardMaterial({ vertexColors: true, roughness: .19, metalness: .35 }),
    lamp: new T.MeshStandardMaterial({ vertexColors: true, emissive: 0xffca81, emissiveIntensity: .6, roughness: .2 }),
    stop: new T.MeshStandardMaterial({ vertexColors: true, emissive: 0xed2e13, emissiveIntensity: .6 }),
  };
  const colors = {
    tank: 0xb22a24, bright: 0xd43f2d, wine: 0x85241e, gold: 0xcba86e,
    ivory: 0xf5e7c6, tire: 0x252a2a, tread: 0x333936, sidewall: 0x333a37,
    engine: 0x545d57, frame: 0x333d3a, dark: 0x303332, chrome: 0xb1b7a9,
    leather: 0x4e3529, boot: 0x4c382c, trousers: 0x3d4d4a, denim: 0x52605a,
    jacket: 0xb64a36, seam: 0x86392c, piping: 0xd29063, face: 0xb58160,
    goggle: 0x263b3c, strap: 0x614535,
  };
  const v = (x,y,z) => new T.Vector3(x,y,z);
  const up = v(0,1,0);
  const scratch = new T.Object3D();
  const normMatrix = new T.Matrix3();
  const pos = v(0,0,0), nor = v(0,0,0);
  const tint = new T.Color();
  function batch() { return new Map(); }
  let current = batch();
  const shapeCache = new Map();
  function shape(key, make) {
    if (!shapeCache.has(key)) shapeCache.set(key, make());
    return shapeCache.get(key);
  }
  // Bake the fixed parts, retaining smooth normals and linear vertex colors.
  function bake(geometry, mat, color, p, scale = [1,1,1], rotation = [0,0,0]) {
    if (!current.has(mat)) current.set(mat, {p:[], n:[], c:[], i:[]});
    const data = current.get(mat);
    const offset = data.p.length / 3;
    scratch.position.set(...p);
    scratch.scale.set(...scale);
    if (rotation.isQuaternion) scratch.quaternion.copy(rotation);
    else scratch.rotation.set(...rotation);
    scratch.updateMatrix();
    normMatrix.getNormalMatrix(scratch.matrix);
    tint.setHex(color);
    const verts = geometry.attributes.position, normals = geometry.attributes.normal;
    for (let i=0; i<verts.count; i++) {
      pos.fromBufferAttribute(verts,i).applyMatrix4(scratch.matrix);
      nor.fromBufferAttribute(normals,i).applyNormalMatrix(normMatrix);
      data.p.push(pos.x,pos.y,pos.z);
      data.n.push(nor.x,nor.y,nor.z);
      data.c.push(tint.r,tint.g,tint.b);
    }
    if (geometry.index) {
      for (const index of geometry.index.array) data.i.push(offset+index);
    } else {
      for (let i=0;i<verts.count;i++) data.i.push(offset+i);
    }
  }
  function finish(target) {
    for (const [mat,data] of current) {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(data.p,3));
      geo.setAttribute('normal',new T.Float32BufferAttribute(data.n,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(data.c,3));
      geo.setIndex(data.i);
      geo.computeBoundingSphere();
      const mesh = new T.Mesh(geo,materials[mat]);
      mesh.castShadow = mat !== 'lamp';
      mesh.receiveShadow = true;
      target.add(mesh);
    }
    current = batch();
  }
  function ball(p,s,mat,color,rot) {
    const geo = shape('sphere',()=>new T.SphereGeometry(1,16,12));
    bake(geo,mat,color,p,s,rot);
  }
  function box(p,s,mat,color,rot) {
    bake(shape('box',()=>new T.BoxGeometry(1,1,1)),mat,color,p,s,rot);
  }
  function link(a,b,r1,r2,mat,color,sides=10) {
    const delta = v(...b).sub(v(...a));
    if (delta.lengthSq()<1e-10) return;
    const length = delta.length();
    const ratio = r2/r1;
    const geo = shape('cyl'+sides+':'+ratio,()=>new T.CylinderGeometry(ratio,1,1,sides,1));
    const quat = new T.Quaternion().setFromUnitVectors(up,delta.normalize());
    bake(geo,mat,color,[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],[r1,length,r1],quat);
  }
  function tube(points,r,mat,color) {
    const curve = new T.CatmullRomCurve3(points.map(p=>v(...p)));
    bake(new T.TubeGeometry(curve,Math.max(8,points.length*3),r,7,false),mat,color,[0,0,0]);
  }
  function ring(p,rad,thick,mat,color,rot=[0,0,0],segments=36) {
    const key = 'ring'+[rad,thick,segments].join(':');
    bake(shape(key,()=>new T.TorusGeometry(rad,thick,8,segments)),mat,color,p,[1,1,1],rot);
  }
  // Loft elliptical cross-sections. Each row is [station, centerA, centerB, radiusA, radiusB].
  function loft(axis,rows,mat,color,segments=20) {
    const points=[], indices=[];
    for(const [station,ca,cb,ra,rb] of rows) {
      for(let i=0;i<segments;i++){
        const theta=i*2*Math.PI/segments;
        const a=ca+ra*Math.cos(theta), b=cb+rb*Math.sin(theta);
        points.push(...(axis==='x'?[station,a,b]:[a,station,b]));
      }
    }
    for(let row=0;row<rows.length-1;row++) for(let i=0;i<segments;i++){
      const a=row*segments+i, b=row*segments+(i+1)%segments;
      const c=a+segments, d=b+segments;
      if(axis==='x') indices.push(a,b,c,b,d,c);
      else indices.push(a,c,b,b,c,d);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    bake(geo,mat,color,[0,0,0]);
  }
  const C=colors, wheels=[];
  const wheelRadius=.36, axles=[-.835,.835];
  for(const axle of axles) {
    const wheel=new T.Group();
    wheel.name = axle < 0 ? 'WheelRear' : 'WheelFront';
    wheel.position.set(axle,wheelRadius,0);
    group.add(wheel); wheels.push(wheel);
    const width=axle<0?.075:.063;
    bake(shape('tire'+width,()=>new T.TorusGeometry(.293,.067,14,52)),'rubber',C.tire,[0,0,0],[1,1,width/.067]);
    ring([0,0,0],.242,.016,'alloy',C.chrome);
    link([0,0,-width],[0,0,width],.079,.079,'alloy',C.engine,18);
    for(const side of [-1,1]){
      ring([0,0,side*width*.81],.272,.005,'rubber',C.sidewall);
      ring([0,0,side*.024],.242,.0065,'alloy',0xa3aaa0);
      for(let i=0;i<16;i++){
        const a=i*Math.PI/8, b=a+side*.43;
        link([.066*Math.cos(a),.066*Math.sin(a),side*.048],
             [.239*Math.cos(b),.239*Math.sin(b),side*.012],
             .0034,.0034,'alloy',0x939c94,5);
      }
      for(let i=0;i<28;i++){
        const a=(i+.3*side)*2*Math.PI/28;
        box([.337*Math.cos(a),.337*Math.sin(a),side*width*.59],[.022,.039,.019],'rubber',C.tread,[0,0,a]);
      }
    }
    // Perforated front rotor and chain sprocket stand proud of the spoke flange.
    ring([0,0,.052],axle>0?.107:.098,.012,'alloy',C.engine);
    finish(wheel);
  }
  function fender(x,r,width,angles,mat,color) {
    const points=[],indices=[], n=28, m=6;
    for(let i=0;i<=n;i++) {
      const a=(angles[0]+(angles[1]-angles[0])*i/n)*Math.PI/180;
      for(let j=0;j<=m;j++){
        const w=2*j/m-1, radius=r+.025*(1-w*w);
        points.push(x+radius*Math.cos(a),wheelRadius+radius*Math.sin(a),w*width);
      }
    }
    for(let i=0;i<n;i++)for(let j=0;j<m;j++){
      const a=i*(m+1)+j, b=a+m+1;
      indices.push(a,b,a+1,b,b+1,a+1);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
    geo.setIndex(indices); geo.computeVertexNormals(); bake(geo,mat,color,[0,0,0]);
    for(const side of [-1,1]){
      const rim=[];
      for(let i=0;i<=9;i++){
        const a=(angles[0]+(angles[1]-angles[0])*i/9)*Math.PI/180;
        rim.push([x+r*Math.cos(a),wheelRadius+r*Math.sin(a),side*width]);
      }
      tube(rim,.009,mat,color);
    }
  }
  fender(.835,.382,.085,[18,145],'paint',C.tank);
  fender(-.835,.39,.095,[35,165],'paint',C.wine);
  for(const s of [-1,1]) {
    const z=s*.108;
    tube([[-.80,.39,z],[-.53,.64,z],[-.31,.85,z],[.43,.94,z]],.027,'alloy',C.frame);
    tube([[.50,.93,z],[.32,.49,z],[.20,.35,z],[-.27,.36,z],[-.46,.66,z]],.027,'alloy',C.frame);
    link([-.835,.36,z],[-.26,.45,z],.034,.032,'alloy',C.frame);
    link([-.78,.385,s*.123],[-.55,.79,s*.123],.019,.019,'alloy',C.chrome);
    tube(Array.from({length:53},(_,i)=>{
      const t=i/52, a=t*Math.PI*14;
      return [-.73+.15*t+.019*Math.sin(a),.47+.27*t,s*.13+.019*Math.cos(a)];
    }),.0065,'alloy',C.dark);
    link([.835,.36,s*.105],[.725,.68,s*.105],.031,.026,'alloy',C.chrome);
    link([.724,.675,s*.105],[.53,1.078,s*.105],.035,.032,'alloy',C.frame);
    link([.73,.66,s*.105],[.63,.86,s*.105],.041,.038,'rubber',C.tire);
    for(let i=0;i<5;i++)
      ball([.71-.019*i,.69+.038*i,s*.105],[.041,.019,.043],'rubber',C.tread);
    tube([[.515,1.02,s*.07],[.51,1.11,s*.19],[.44,1.165,s*.276],[.38,1.17,s*.29]],.014,'alloy',C.chrome);
    link([.45,1.164,s*.26],[.367,1.171,s*.303],.021,.021,'rubber',C.tire);
    link([.52,1.09,s*.18],[.50,1.245,s*.30],.006,.006,'alloy',C.chrome);
    ball([.505,1.266,s*.314],[.026,.043,.052],'alloy',C.chrome,[.18*s,0,.18]);
    ball([.488,1.266,s*.314],[.014,.034,.043],'glass',0x9eada8);
    link([-.23,.415,s*.108],[-.23,.415,s*.238],.018,.018,'rubber',C.tire);
    link([.66,.73,s*.08],[.88,.735,s*.072],.009,.008,'alloy',C.chrome);
  }
  link([.55,.982,-.138],[.55,.982,.138],.034,.034,'alloy',C.engine);
  link([-.835,.36,-.135],[-.835,.36,.135],.026,.026,'alloy',C.chrome);
  link([.835,.36,-.129],[.835,.36,.129],.025,.025,'alloy',C.chrome);
  tube([[-.83,.456,-.103],[-.28,.505,-.104],[-.21,.464,-.104],[-.27,.406,-.104],[-.84,.263,-.104]],.012,'alloy',C.dark);
  ball([-.076,.49,0],[.239,.145,.142],'alloy',C.engine);
  for(const s of [-1,1]){
    ball([-.065,.483,s*.118],[.139,.11,.048],'alloy',0x737a70);
    ball([-.194,.476,s*.126],[.076,.068,.038],'alloy',C.frame);
  }
  link([.06,.53,0],[.177,.743,0],.103,.103,'alloy',C.dark,16);
  for(let i=0;i<6;i++)
    link([.071+i*.018,.567+i*.031,0],[.078+i*.018,.579+i*.031,0],.117,.114,'alloy',0x859084,16);
  ball([.186,.753,0],[.113,.051,.099],'alloy',C.engine,[0,0,-.4]);
  tube([[.23,.725,.067],[.335,.66,.106],[.33,.48,.14],[.20,.40,.164],[-.26,.43,.171],[-.68,.58,.165]],.028,'alloy',0xa2997c);
  link([-.35,.453,.184],[-.935,.631,.182],.045,.058,'alloy',0x9b9b88,16);
  link([-.934,.631,.182],[-.945,.635,.182],.047,.042,'rubber',C.dark,12);
  // Pinched rear of the teardrop tank clears the rider's knees.
  loft('x',[[-.215,.84,0,.012,.025],[-.17,.862,0,.072,.106],[-.05,.881,0,.102,.144],
    [.135,.9,0,.124,.174],[.294,.907,0,.131,.183],[.413,.913,0,.095,.142],[.472,.919,0,.022,.041]],'paint',C.tank);
  ball([.207,1.020,0],[.13,.018,.047],'paint',C.bright);
  link([.267,1.03,0],[.267,1.05,0],.037,.035,'alloy',C.chrome,16);
  for(const s of [-1,1]){
    ball([.255,.925,s*.172],[.070,.039,.012],'paint',C.ivory,[0,0,.09]);
    tube([[.20,.923,s*.185],[.242,.927,s*.185],[.263,.938,s*.185],[.295,.941,s*.185]],.0045,'paint',C.wine);
    ball([-.421,.699,s*.116],[.19,.121,.028],'paint',C.tank,[0,0,-.12]);
  }
  loft('x',[[-.827,.845,0,.016,.035],[-.785,.85,0,.048,.113],[-.64,.859,0,.058,.132],
    [-.421,.87,0,.051,.144],[-.217,.863,0,.044,.105],[-.14,.851,0,.022,.065]],'cloth',C.leather);
  for(const s of [-1,1])
    tube([[-.76,.861,s*.112],[-.56,.873,s*.132],[-.39,.88,s*.138],[-.23,.873,s*.104]],.007,'cloth',0xb89965);
  // A rolled wool blanket strapped across the tiny luggage rack.
  for(const s of [-1,1]){
    tube([[-.54,.78,s*.111],[-.85,.835,s*.136],[-1.018,.814,s*.117]],.014,'alloy',C.frame);
    link([-.95,.827,s*.098],[-.985,.736,s*.085],.011,.011,'alloy',C.frame);
  }
  link([-.826,.910,-.196],[-.826,.910,.196],.080,.080,'cloth',0x72806a,18);
  for(const s of [-1,1]){
    ring([-.826,.910,s*.128],.081,.010,'cloth',C.strap);
    ring([-.826,.910,s*.198],.053,.004,'cloth',0x515f51);
    ring([-.826,.910,s*.199],.029,.003,'cloth',0x61705b);
  }
  ball([-.999,.805,0],[.044,.034,.050],'stop',0xc23c27);
  box([-1.018,.735,0],[.014,.072,.117],'paint',C.ivory,[0,0,.22]);
  for(const s of [-1,1]){
    ball([.67,.959,s*.145],[.030,.027,.029],'paint',0xe19b47);
    ball([-.94,.806,s*.13],[.025,.025,.027],'paint',0xc27d39);
    tube([[.49,1.113,s*.19],[.585,1.007,s*.175],[.505,.869,s*.128],[.393,.744,s*.096]],.006,'rubber',C.tire);
  }
  ball([.646,.974,0],[.101,.105,.111],'paint',C.tank);
  ring([.707,.981,0],.089,.010,'alloy',C.chrome,[0,Math.PI/2,0]);
  ball([.718,.982,0],[.034,.085,.085],'lamp',0xffe7b3);
  ball([.484,1.084,0],[.04,.034,.047],'alloy',C.engine);
  // Riding boots, articulated knees and tapered trouser legs.
  for(const s of [-1,1]){
    const hip=[-.327,.985,s*.104], knee=[.016,.764,s*.193], ankle=[-.213,.494,s*.183];
    link(hip,knee,.106,.076,'cloth',C.trousers,14);
    ball(hip,[.12,.094,.095],'cloth',C.trousers);
    ball(knee,[.087,.085,.075],'cloth',C.denim);
    link(knee,ankle,.077,.053,'cloth',C.trousers,14);
    tube([[-.27,.97,s*.191],[-.12,.865,s*.229],[.012,.778,s*.259]],.005,'cloth',0x687068);
    link([-.226,.484,s*.183],[-.15,.592,s*.187],.054,.069,'cloth',C.boot,14);
    ball([-.18,.459,s*.186],[.108,.047,.058],'cloth',C.boot,[0,-s*.065,.02]);
    ball([-.163,.431,s*.186],[.116,.018,.061],'rubber',C.tire);
    for(let i=0;i<3;i++)box([-.18+i*.018,.495-i*.006,s*.186],[.009,.006,.061],'cloth',0x76614b);
  }
  loft('y',[[.932,-.310,0,.071,.108],[.977,-.320,0,.127,.159],[1.031,-.298,0,.117,.15],
    [1.085,-.267,0,.100,.135]],'cloth',C.trousers);
  loft('y',[[1.011,-.299,0,.124,.151],[1.048,-.281,0,.145,.159],[1.123,-.263,0,.134,.159],
    [1.243,-.223,0,.125,.171],[1.360,-.183,0,.129,.195],[1.423,-.143,0,.121,.193],
    [1.46,-.126,0,.101,.132],[1.481,-.116,0,.068,.085]],'cloth',C.jacket);
  loft('y',[[1.021,-.292,0,.13,.155],[1.052,-.282,0,.145,.159]],'cloth',C.seam);
  tube([[-.154,1.065,0],[-.125,1.19,0],[-.064,1.345,0],[-.042,1.434,0]],.008,'alloy',0xaf9272);
  for(const s of [-1,1]) {
    tube([[-.165,1.11,s*.084],[-.157,1.155,s*.101],[-.145,1.186,s*.114]],.006,'cloth',C.seam);
    tube([[-.249,1.405,s*.165],[-.204,1.407,s*.192],[-.132,1.393,s*.190]],.007,'cloth',C.piping);
    const shoulder=[-.117,1.390,s*.162], elbow=[.081,1.163,s*.202], wrist=[.358,1.158,s*.273];
    ball(shoulder,[.093,.097,.088],'cloth',C.jacket);
    link(shoulder,elbow,.085,.060,'cloth',C.jacket,14);
    ball(elbow,[.066,.062,.063],'cloth',C.seam);
    link(elbow,wrist,.063,.043,'cloth',C.jacket,14);
    link([.313,1.158,s*.262],wrist,.049,.044,'cloth',C.seam,14);
    ball([.387,1.167,s*.281],[.064,.038,.038],'cloth',C.boot,[0,-s*.12,0]);
    ball([.40,1.145,s*.277],[.041,.022,.025],'cloth',C.strap);
  }
  // Helmet shell and aviator goggles follow the rider's eye line.
  link([-.117,1.445,0],[-.08,1.548,0],.066,.058,'cloth',C.face,14);
  ball([-.079,1.492,0],[.098,.065,.087],'cloth',0xc76437,[0,0,-.25]);
  ball([-.064,1.614,0],[.102,.144,.093],'cloth',C.face,[0,0,-.06]);
  ball([.033,1.609,0],[.031,.024,.026],'cloth',C.face);
  loft('y',[[1.571,-.102,0,.084,.093],[1.589,-.093,0,.124,.114],[1.633,-.085,0,.139,.126],
    [1.704,-.083,0,.136,.126],[1.760,-.089,0,.111,.112],[1.801,-.09,0,.073,.077],
    [1.821,-.09,0,.011,.013]],'paint',C.ivory,28);
  loft('y',[[1.583,-.094,0,.119,.112],[1.596,-.093,0,.128,.118]],'rubber',C.leather,28);
  tube([[-.213,1.642,0],[-.210,1.702,0],[-.18,1.766,0],[-.11,1.810,0],[-.058,1.813,0],[-.003,1.773,0],[.034,1.719,0]],.009,'paint',C.wine);
  for(const s of [-1,1]){
    tube([[-.213,1.652,s*.032],[-.173,1.663,s*.101],[-.087,1.664,s*.126],[.009,1.667,s*.092],[.035,1.663,s*.071]],.014,'cloth',C.strap);
    ball([-.088,1.591,s*.096],[.047,.051,.016],'cloth',C.leather);
    tube([[-.085,1.598,s*.11],[-.052,1.548,s*.084],[-.019,1.511,s*.050]],.010,'cloth',C.strap);
    ball([.037,1.660,s*.043],[.029,.040,.054],'cloth',C.boot,[s*.09,s*.3,0]);
    ball([.050,1.663,s*.045],[.024,.029,.045],'glass',C.goggle,[s*.09,s*.3,0]);
    tube([[.062,1.678,s*.016],[.067,1.68,s*.04],[.055,1.675,s*.07]],.0038,'glass',0xa4b3a8);
  }
  ball([.013,1.712,0],[.075,.018,.116],'paint',C.ivory,[0,0,-.12]);
  finish(body);

  const scarfMat = new T.MeshStandardMaterial({color:0xca663e,side:T.DoubleSide,roughness:1});
  const scarfGeo=new T.BufferGeometry(), count=14;
  const scarfVertices=new Float32Array((count+1)*6), scarfIndices=[];
  for(let i=0;i<count;i++)scarfIndices.push(i*2,i*2+1,i*2+2,i*2+1,i*2+3,i*2+2);
  scarfGeo.setAttribute('position',new T.BufferAttribute(scarfVertices,3));
  scarfGeo.setIndex(scarfIndices); scarfGeo.boundingSphere=new T.Sphere(v(-.37,1.45,.03),.45);
  const scarf=new T.Mesh(scarfGeo,scarfMat);
  body.add(scarf);
  const headlight=new T.SpotLight(0xffd49a,0,16,.40,.68,1.4);
  headlight.position.set(.76,.982,0);
  headlight.target.position.set(6.4,0,0);
  group.add(headlight,headlight.target);
  function update(distance,time,night=0) {
    for(const wheel of wheels)wheel.rotation.z=-(distance%(Math.PI*2*wheelRadius))/wheelRadius;
    headlight.intensity=night*9;
    materials.lamp.emissiveIntensity=.45+night*2.3;
    for(let i=0;i<=count;i++){
      const t=i/count, a=t*10-time*7;
      const x=-.144-.474*t, y=1.495-.072*t+.049*t*Math.sin(a);
      const z=.021+.08*t+.033*t*Math.cos(a*.81), width=.039*(1-.68*t);
      scarfVertices.set([x,y+width*.67,z-width*.7,x,y-width*.67,z+width*.7],i*6);
    }
    scarfGeo.attributes.position.needsUpdate=true; scarfGeo.computeVertexNormals();
  }
  update(0,0,0);
  shapeCache.clear();
  return {group,update};
};
