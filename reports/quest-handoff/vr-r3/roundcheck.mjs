import * as THREE from '/private/tmp/mouthlife-quest/node_modules/three/build/three.module.js';
const R=0.03, topY=0.0, frontZ=-0.3;
const g=new THREE.CylinderGeometry(R,R,1,12,1,false,Math.PI,Math.PI);
const o=new THREE.Object3D(); o.position.set(0,topY-R,frontZ+R); o.rotation.set(0,0,Math.PI/2); o.updateMatrix();
g.applyMatrix4(o.matrix); g.computeBoundingBox(); console.log(g.boundingBox.min, g.boundingBox.max, 'expect y max =', topY, 'z min=',frontZ);
