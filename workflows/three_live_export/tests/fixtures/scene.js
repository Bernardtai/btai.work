const geometry = new THREE.TorusKnotGeometry(0.55, 0.18, 80, 16);
const material = new THREE.MeshStandardMaterial({
  color: 0x4a7fd4,
  metalness: 0.35,
  roughness: 0.45,
});
const knot = new THREE.Mesh(geometry, material);
knot.position.set(0, 0, 0);
scene.add(knot);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.1);
keyLight.position.set(2.5, 4, 3);
scene.add(keyLight);

const fillLight = new THREE.AmbientLight(0x8899bb, 0.35);
scene.add(fillLight);

function animate(t) {
  knot.rotation.y = t * 0.45;
  knot.rotation.x = t * 0.2;
}