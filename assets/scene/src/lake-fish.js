/* A trout breach and two disturbances, all in the lake's local frame. */
(() => {
  'use strict';
  const tau=Math.PI*2;

  function trout() {
    const positions=[],colors=[];
    const silver=new THREE.Color(0xb7c6ac),back=new THREE.Color(0x415954);
    const belly=new THREE.Color(0xe6dfba),stripe=new THREE.Color(0xb57563);
    function tri(a,b,c,shade) {
      for(const p of [a,b,c]) {
        positions.push(p[0],p[1],p[2]);
        const col=p[3]||shade;
        colors.push(col.r,col.g,col.b);
      }
    }
    // Longitudinal sections preserve the slender peduncle ahead of the forked tail.
    const profile=[[-.34,.032,.043],[-.26,.048,.070],[-.16,.085,.115],[-.025,.101,.142],
      [.11,.099,.137],[.22,.084,.117],[.295,.075,.098],[.366,.053,.066],[.414,.024,.032],[.432,.004,.007]];
    function skin(x,width,height,a) {
      const y=Math.sin(a),z=Math.cos(a);
      const shade=silver.clone().lerp(y>0?back:belly,Math.abs(y)**.80);
      if(x<.27)shade.lerp(stripe,.74*Math.exp(-((y+.03)**2)/.075));
      return [x,height*y,width*z,shade];
    }
    const sides=28;
    profile.slice(1).forEach((row,j)=>{
      for(let i=0;i<sides;i++) {
        const a=tau*i/sides,b=tau*(i+1)/sides;
        const p=skin(...profile[j],a),q=skin(...row,a),r=skin(...row,b),s=skin(...profile[j],b);
        tri(p,q,r);tri(p,r,s);
      }
    });
    const fin=new THREE.Color(0x7f7857),finRay=new THREE.Color(0xa49969);
    function fan(root,rim) {for(let i=1;i<rim.length;i++)tri(root,rim[i-1],rim[i],i%3===0?finRay:fin);}
    fan([-.06,.112,0],[[-.17,.099,0],[-.151,.177,0],[-.125,.205,0],[-.091,.199,0],[.009,.137,0]]);
    fan([-.20,.068,0],[[-.244,.062,0],[-.239,.106,0],[-.215,.108,0],[-.18,.088,0]]);
    for(const side of [-1,1]){
      fan([.185,-.038,.079*side],[[.203,-.030,.077*side],[.116,-.081,.158*side],
        [.065,-.100,.169*side],[.094,-.093,.134*side],[.147,-.055,.080*side]]);
      // Spots, eye and gill cover follow the actual side of each body section.
      function marking(x,y,r,z,color,stretch=1) {
        const c=[x,y,z*side],tone=new THREE.Color(color);
        for(let k=0;k<9;k++){
          const a=tau*k/9,b=tau*(k+1)/9;
          tri(c,[x+Math.cos(a)*r*stretch,y+Math.sin(a)*r,z*side],
            [x+Math.cos(b)*r*stretch,y+Math.sin(b)*r,z*side],tone);
        }
      }
      for(let j=2;j<=6;j++)for(let k=0;k<3;k++){
        const [x,w,h]=profile[j],a=.26+k*.28+.09*Math.sin(2*j+k);
        marking(x+.013*Math.sin(j*7+k*3),h*Math.sin(a),j===6?.006:.008,w*Math.cos(a)+.005,0x394945,1.3);
      }
      marking(.306,.023,.030,.077,0xcba877);
      marking(.312,.024,.018,.079,0x202d30);
      marking(.319,.031,.005,.080,0xffedb8);
      const gill=new THREE.Color(0x776e5b);
      tri([.242,.060,.078*side],[.219,.014,.088*side],[.226,-.043,.083*side],gill);
    }
    function finish(name) {
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(positions.splice(0),3));
      g.setAttribute('color',new THREE.Float32BufferAttribute(colors.splice(0),3));g.computeVertexNormals();
      const mesh=new THREE.Mesh(g,material);mesh.name=name;return mesh;
    }
    const material=new THREE.MeshPhongMaterial({vertexColors:true,side:THREE.DoubleSide,shininess:24,specular:0x292f29});
    const body=finish('breaching-trout');
    fan([0,0,0],[[.035,.025,0],[-.096,.112,0],[-.174,.153,0],[-.139,.055,0],[-.104,.003,0],
      [-.143,-.060,0],[-.167,-.115,0],[-.074,-.086,0],[.035,-.025,0]]);
    const tail=finish('trout-tail');tail.position.x=-.326;body.add(tail);return {body,tail};
  }

  function spray(name) {
    const group=new THREE.Group();group.name=name;
    const material=new THREE.MeshPhongMaterial({vertexColors:true,specular:0xe9ffff,emissive:0x1b302e,
      shininess:48,transparent:true,opacity:.84,side:THREE.DoubleSide,depthWrite:false});
    const pos=[],idx=[],colors=[],segments=88;
    const tints=[0x7bb2aa,0xacd3cb,0xd3e6df,0xf7fff4].map(t=>new THREE.Color(t));
    for(let i=0;i<=segments;i++){
      const a=i/segments*tau, comb=(.5+.5*Math.cos(7*a+.98*Math.sin(3*a)))**3;
      const height=.057+(.19+.10*Math.cos(3*a+.8))*comb+.033*Math.sin(4*a);
      const top=.44+.045*Math.sin(a*5+.7)+.034*comb;
      const levels=[[.28,.005,.10],[.36,.026,.30],[top-.014,height*.83,.47],[top,height,.88]];
      levels.forEach(([rad,y,alpha],j)=>{
        pos.push(Math.cos(a)*rad,y,Math.sin(a)*rad);
        const c=tints[j];colors.push(c.r,c.g,c.b,alpha);
        if(i&&j){const p=i*4+j;idx.push(p-5,p-4,p-1,p-4,p,p-1);}
      });
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
    g.setIndex(idx);g.computeVertexNormals();
    const crown=new THREE.Mesh(g,material);group.add(crown);
    const bead=new THREE.MeshPhongMaterial({color:0xcfede6,emissive:0x283c3a,specular:0xffffff,
      shininess:65,transparent:true,opacity:.88,depthWrite:false});
    const count=29, drops=new THREE.InstancedMesh(new THREE.SphereGeometry(1,7,6),bead,count);
    drops.frustumCulled=false;group.add(drops);
    const dummy=new THREE.Object3D(), velocities=Array.from({length:count},(_,i)=>{
      const a=i*2.39996+.18*Math.sin(i),radial=1.0+.46*Math.sin(i*3.15+.4)+.35*Math.cos(i*1.38);
      return [Math.cos(a)*radial,1.46+1.24*(.5+.5*Math.sin(i*9.12)),Math.sin(a)*radial,.014+.007*(i%4)];
    });
    function update(t,strength) {
      group.visible=t>=0&&t<.66;
      if(!group.visible)return;
      const rise=1-Math.exp(-t*16), fade=1-THREE.MathUtils.smoothstep(t,.15,.50);
      crown.visible=t<.50;crown.scale.setScalar(strength*(.20+1.23*rise));
      crown.scale.y=strength*rise*fade*1.19;
      material.opacity=.91*(1-THREE.MathUtils.smoothstep(t,.38,.66));
      bead.opacity=material.opacity;
      velocities.forEach(([vx,vy,vz,r],i)=>{
        const y=vy*t-4.2*t*t, size=y>0?strength*r:0;
        dummy.position.set(strength*vx*(.10+t),strength*Math.max(0,y),strength*vz*(.10+t));
        dummy.scale.set(size*.82,size*(1.12+.65*Math.abs(vy-8.4*t)),size*.82);
        dummy.rotation.z=-vx*.24;dummy.updateMatrix();drops.setMatrixAt(i,dummy.matrix);
      });
      drops.instanceMatrix.needsUpdate=true;
    }
    return {group,update};
  }

  window.createLakeFish=function createLakeFish(parent,uniforms){
    const {body,tail}=trout(),launch=spray('trout-launch-spray'),landing=spray('trout-landing-spray');
    const course=new THREE.Group();course.name='lake-fish-encounter';parent.add(course);
    course.add(body,launch.group,landing.group);
    const start=new THREE.Vector3(),end=new THREE.Vector3();
    let eventTime=0,duration=.91,height=.93,span=1.9,direction=.14,enabled=false,stage='quiet';
    function prepare(index,centerTime,point,waterY,rng){
      // An encounter is anchored to this pond and stays there when the rider turns the camera.
      enabled=index===0 || index===1 || rng()>.31;
      eventTime=centerTime-(index===0?.81:.55+.48*rng());
      duration=.84+rng()*.14;height=.79+rng()*.19;span=1.64+rng()*.38;
      direction=-.24+.54*rng();
      start.copy(point(-.80-.13*rng(),.65));start.y=waterY;
      end.copy(start);end.x+=span*Math.cos(direction);end.z+=span*Math.sin(direction);
      launch.group.position.copy(start);landing.group.position.copy(end);
      launch.group.rotation.y=index*.73;landing.group.rotation.y=index*1.83+.4;
      course.visible=false;stage='quiet';
    }
    function update(time){
      const age=time-eventTime,arrival=age-duration;
      stage='quiet';course.visible=enabled&&age>-.13&&arrival<2;
      uniforms.departureWave.value.set(start.x,start.z,course.visible?age:-1,.60);
      uniforms.arrivalWave.value.set(end.x,end.z,course.visible?arrival:-1,1);
      if(!course.visible)return;
      const u=age/duration;
      body.visible=u>=-.10&&u<=1.10;
      if(body.visible){
        body.position.lerpVectors(start,end,u);body.position.y+=4*height*u*(1-u);
        body.rotation.order='YXZ';body.rotation.y=-direction;
        body.rotation.z=Math.atan2(4*height*(1-2*u),span);
        body.rotation.x=.20*Math.sin(Math.PI*u);
        tail.rotation.y=.34*Math.sin(17*u-.5);
      }
      launch.update(age,.58);landing.update(arrival,1.0);
      stage=arrival>=0?(arrival<.55?'splash':'ripples'):age>=0?'jump':'surfacing';
    }
    return {prepare,update,debug:()=>({stage,at:eventTime,duration,enabled})};
  };
})();
