/* A bank-side angler in local metres, facing the water along +Z. */
(() => {
  'use strict';
  const up = new THREE.Vector3(0, 1, 0);
  const steel = '#647279', rubber = '#33413d', cork = '#cda46f';

  // Bake the stationary pieces into one indexed mesh per moving part.
  function batch() {
    const vertices = [], normals = [], colors = [], indices = [];
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    const matrix = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3();
    const rotation = new THREE.Quaternion();
    function append(geo, at, scale, quat, color) {
      matrix.compose(at, quat, scale);
      normalMatrix.getNormalMatrix(matrix);
      const start = vertices.length / 3, tint = new THREE.Color(color);
      const pos = geo.attributes.position, norm = geo.attributes.normal;
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(matrix);
        n.fromBufferAttribute(norm, i).applyNormalMatrix(normalMatrix);
        vertices.push(p.x,p.y,p.z); normals.push(n.x,n.y,n.z);
        colors.push(tint.r,tint.g,tint.b);
      }
      for (const i of geo.index.array) indices.push(start + i);
      geo.dispose();
    }
    const vec = a => new THREE.Vector3(...a);
    function part(geo, at, scale, color, pitch = 0) {
      rotation.setFromAxisAngle(new THREE.Vector3(1,0,0), pitch);
      append(geo,vec(at),vec(scale),rotation,color);
    }
    function oval(at, radius, color, pitch = 0) {
      part(new THREE.SphereGeometry(1,12,9),at,radius,color,pitch);
    }
    function box(at, size, color) {
      part(new THREE.BoxGeometry(1,1,1),at,size,color);
    }
    function taper(from, to, bottom, top, color, sides = 10) {
      const a=vec(from), b=vec(to), delta=b.clone().sub(a);
      const geo=new THREE.CylinderGeometry(top,bottom,delta.length(),sides);
      rotation.setFromUnitVectors(up,delta.normalize());
      append(geo,a.lerp(b,.5),new THREE.Vector3(1,1,1),rotation,color);
    }
    function shell(at, rings, depth, color, pitch = 0) {
      part(new THREE.LatheGeometry(rings.map(([r,y])=>new THREE.Vector2(r,y)),16),
        at,[1,1,depth],color,pitch);
    }
    function finish(name) {
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
      geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
      geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      geo.setIndex(indices); geo.computeBoundingSphere();
      const mesh=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true}));
      mesh.name=name;
      return mesh;
    }
    return {oval,box,taper,shell,finish};
  }

  window.createLakeAngler = function(variant = 0) {
    const group=new THREE.Group();
    group.name='lake-angler';
    const seated=variant%2===0, hip=seated?.47:.86;
    const skin=variant%3===1?'#a66e50':'#c18a65';
    const vest=variant%3===0?'#cb743c':variant%3===1?'#ad9855':'#a85f44';
    const shirt=variant%3===1?'#486954':'#455d69';
    const trousers='#4b5654', hat='#cfb582';
    const person=batch();
    if (seated) {
      person.box([0,.43,-.065],[.40,.055,.34],'#536258');
      for (const x of [-.16,.16]) {
        person.taper([x,-.035,-.23],[x,.43,.085],.017,.017,steel);
        person.taper([x,-.035,.105],[x,.43,-.20],.017,.017,steel);
      }
    }
    for (const side of [-1,1]) {
      const x=.107*side;
      const ankle=[side*.155,.145,seated?.34+side*.055:side*.072+.015];
      const knee=[side*.145,seated?.48:.46,seated?.30+side*.045:side*.05+.047];
      person.taper([x,hip+.025,-.045],knee,.107,.086,trousers);
      person.oval(knee,[.086,.085,.09],trousers);
      person.taper(knee,ankle,.084,.055,trousers);
      person.taper(ankle,[ankle[0],.267,ankle[2]-.007],.069,.074,rubber);
      person.oval([ankle[0],.077,ankle[2]+.053],[.084,.084,.144],rubber);
    }
    person.oval([0,hip+.02,-.018],[.21,.135,.155],trousers);
    person.shell([0,hip-.022,-.025],[[.17,0],[.202,.07],[.19,.20],[.226,.38],[.201,.45],[.07,.50]],.76,vest,.10);
    // Lighter shoulder yoke picks out the back of the vest from the road.
    person.shell([0,hip+.005,-.027],[[.224,.34],[.218,.39],[.19,.43],[.07,.48]],.79,'#d69b65',.10);
    for (const side of [-1,1]) {
      person.box([side*.105,hip+.186,.113],[.103,.095,.045],'#a66c43');
      person.box([side*.105,hip+.225,.137],[.109,.027,.014],'#c99c68');
    }
    const neckY=hip+.50, faceZ=.078;
    person.taper([0,neckY-.04,faceZ],[0,neckY+.067,faceZ],.068,.072,skin);
    person.oval([0,neckY+.151,faceZ],[.113,.144,.111],skin,.12);
    person.oval([.012,neckY+.146,faceZ+.102],[.027,.036,.037],skin,.11);
    person.oval([0,neckY+.17,faceZ-.052],[.109,.111,.066],'#4c4036');
    person.shell([0,neckY+.221,faceZ],[[.035,-.007],[.174,-.026],[.195,-.037],
      [.195,-.023],[.13,.016],[.118,.072],[.096,.096],[.028,.099],[0,.098]],.92,hat,.08);
    person.shell([0,neckY+.224,faceZ],[[.129,.010],[.125,.033]],.925,'#5d5341',.08);

    const grip=[.115,hip+.379,.411];
    for (const side of [-1,1]) {
      const shoulder=[side*.187,hip+.373,.034];
      const elbow=[side*(side>0?.274:.202),hip+.179,.139];
      const hand=side>0?grip:[.048,hip+.305,.313];
      person.oval(shoulder,[.084,.088,.088],shirt);
      person.taper(shoulder,elbow,.077,.062,shirt);
      person.oval(elbow,[.062,.057,.062],shirt);
      person.taper(elbow,hand,.061,.040,shirt);
      person.oval(hand,[.047,.05,.056],skin);
    }
    group.add(person.finish('angler-person'));

    // Rod pivots at the hand. The cantilever thins and its tip arcs under tension.
    const rod=batch();
    const joints=[[-.119,-.101,-.177],[.108,.096,.166],[.61,.49,.76],
      [1.07,.78,1.33],[1.48,.94,1.82],[1.74,.987,2.115]];
    const radii=[.034,.027,.021,.016,.012,.0085];
    for(let i=1;i<joints.length;i++) {
      rod.taper(joints[i-1],joints[i],radii[i-1],radii[i],i===1?cork:i===4?'#6e6346':'#484638',8);
    }
    rod.taper([.016,-.016,.01],[.015,-.091,.025],.013,.012,steel,7);
    rod.taper([-.025,-.094,.024],[.039,-.094,.024],.039,.039,'#4b5c57',10);
    const pole=rod.finish('angler-rod');
    pole.position.set(...grip); group.add(pole);
    const linePoints = new THREE.Float32BufferAttribute(new Float32Array(10*3),3);
    linePoints.setUsage(THREE.DynamicDrawUsage);
    const lineGeometry=new THREE.BufferGeometry();
    lineGeometry.setAttribute('position',linePoints);
    const line=new THREE.Line(lineGeometry,new THREE.LineBasicMaterial({
      color:0xc5bd9f,transparent:true,opacity:.68,depthWrite:false}));
    line.name='angler-line'; line.frustumCulled=false; group.add(line);

    const floatShape=batch();
    floatShape.oval([0,.025,0],[.038,.072,.038],'#eee6bf');
    floatShape.taper([0,.062,0],[0,.168,0],.015,.011,'#d95b32');
    const bobber=floatShape.finish('angler-float');
    group.add(bobber);
    const ring=new THREE.Mesh(new THREE.RingGeometry(.90,1,42),new THREE.MeshBasicMaterial({
      color:0xdbe9cf,transparent:true,opacity:.22,depthWrite:false}));
    ring.name='angler-ripple'; ring.rotation.x=-Math.PI/2; group.add(ring);
    const tipLocal=new THREE.Vector3(...joints[joints.length-1]), tip=new THREE.Vector3();
    function update(time,waterLevel) {
      const t=time+variant*1.73;
      const lift=Math.sin(t*1.07)*.013+Math.sin(t*.39)*.011;
      pole.rotation.x=-lift;
      tip.copy(tipLocal).applyQuaternion(pole.quaternion).add(pole.position);
      bobber.position.set(1.68+.014*Math.sin(t*.53),waterLevel+.020*Math.sin(t*2.23),3.04+.018*Math.cos(t*.7));
      bobber.rotation.z=.065*Math.sin(t*1.48);
      const bx=bobber.position.x, by=bobber.position.y+.15, bz=bobber.position.z;
      for(let i=0;i<linePoints.count;i++) {
        const f=i/(linePoints.count-1), sag=f*(1-f);
        linePoints.setXYZ(i,tip.x+(bx-tip.x)*f+sag*.046,
          tip.y+(by-tip.y)*f-sag*.22,tip.z+(bz-tip.z)*f);
      }
      linePoints.needsUpdate=true;
      const phase=(t*.43)%1, r=.09+.43*phase;
      ring.position.set(bx,waterLevel+.015,bz); ring.scale.set(r,r,1);
      ring.material.opacity=.26*Math.sin(phase*Math.PI)*(1-phase*.47);
    }
    update(0,-.28);
    return {group,update};
  };
})();
