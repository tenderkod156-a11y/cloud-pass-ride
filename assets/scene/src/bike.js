/* A normalized, textured Tripo GLB supplies the rider, bike and both wheel meshes. */
(function () {
  'use strict';

  window.createBike = async function createBike(renderer) {
    const encoded = window.riderModelBase64;
    if (!encoded) return window.createProceduralBike();
    const data = Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) :
      Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    const gltf = await new THREE.GLTFLoader().parseAsync(data.buffer, '');
    const model = gltf.scene;
    const group = new THREE.Group();
    group.add(model);
    group.updateMatrixWorld(true);

    const wheels = ['WheelRear','WheelFront'].map(name => {
      const axle = model.getObjectByName(name);
      if (!axle) throw Error('模型缺少轮轴 ' + name);
      const extent = new THREE.Box3().setFromObject(axle, true);
      const radius = axle.userData.radius || (extent.max.y - extent.min.y) * .5;
      if (!(radius > .05 && radius < 1)) throw Error('模型轮径不正确：' + name);
      return { axle, radius, zero: axle.rotation.z };
    });

    const lamp = model.getObjectByName('Headlight');
    const lampPosition = lamp?.getWorldPosition(new THREE.Vector3());
    const lampBrightness = {value:0};
    // Localize emission to the scanned glass. The surrounding metal housing keeps
    // its original baked colour and normals under every lighting preset.
    const chassis = model.getObjectByName('Chassis');
    if (chassis && lampPosition) chassis.traverse(node => {
      if (!node.isMesh) return;
      const faceCenter = node.worldToLocal(lampPosition.clone());
      const applyGlass = source => {
        if (!source.isMeshStandardMaterial) return source;
        const material = source.clone();
        material.onBeforeCompile = shader => {
          shader.uniforms.lampCenter={value:faceCenter};
          shader.uniforms.lampPower=lampBrightness;
          shader.vertexShader='varying vec3 vHousingPosition; varying float vForward;\n'+shader.vertexShader
            .replace('#include <project_vertex>','vHousingPosition=transformed; vForward=normal.x;\n#include <project_vertex>');
          shader.fragmentShader='varying vec3 vHousingPosition; varying float vForward; uniform vec3 lampCenter; uniform float lampPower;\n'+shader.fragmentShader
            .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
              vec3 lensPoint=vHousingPosition-lampCenter;
              float radial=length(lensPoint.yz/vec2(.092,.092));
              float glass=(1.-smoothstep(.85,1.,radial))*(1.-smoothstep(.037,.065,abs(lensPoint.x)))*smoothstep(.26,.67,vForward);
              vec3 filament=vec3(1.,.60,.24)*(.58+1.85*dot(diffuseColor.rgb,vec3(.21,.72,.07)));
              totalEmissiveRadiance+=lampPower*glass*filament;`);
        };
        return material;
      };
      node.material=Array.isArray(node.material)?node.material.map(applyGlass):applyGlass(node.material);
    });
    const surfaces = new Set();
    model.traverse(node => {
      if (!node.isMesh) return;
      node.castShadow = true;
      node.receiveShadow = true;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (material.isMeshStandardMaterial) surfaces.add(material);
      }
    });
    // Give the metal and visor a soft reflection, independent from the sky dome's shader.
    if (surfaces.size) {
      const studio = new THREE.RoomEnvironment();
      const pmrem = new THREE.PMREMGenerator(renderer);
      const reflection = pmrem.fromScene(studio, .04, .1, 70, {size:128});
      studio.dispose(); pmrem.dispose();
      for (const material of surfaces) {
        material.envMap = reflection.texture;
        material.envMapIntensity = .58;
      }
    }

    const front = wheels[1].axle.getWorldPosition(new THREE.Vector3());
    const rear = wheels[0].axle.getWorldPosition(new THREE.Vector3());
    const beamOrigin = lampPosition || new THREE.Vector3(front.x-.03, front.y+wheels[1].radius*1.55, 0);
    const light = new THREE.SpotLight(0xffcf88,0,17,.35,.67,1.3);
    light.position.copy(beamOrigin);
    light.target.position.set(beamOrigin.x+6.2,.02,beamOrigin.z);
    group.add(light,light.target);
    const contactXs = [rear.x, front.x];
    function update(distance, time, night) {
      for (const {axle,radius,zero} of wheels) {
        axle.rotation.z = zero - (distance / radius) % (Math.PI * 2);
      }
      light.intensity = 12*night;
      lampBrightness.value=night*1.6;
      for (const material of surfaces) material.envMapIntensity = .58-.46*night;
    }
    return {group,update,contactXs};
  };
})();
