import * as THREE from './vendor/three/three.module.min.js';
import { OutletRack } from './outlet-rack.js';
import { ballColor, ballPalettes } from './lib.js';

function ballAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048;
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < 45; i++) {
    ctx.save(); ctx.translate((i % 8) * 256, Math.floor(i / 8) * 256);
    ctx.fillStyle = ballPalettes[ballColor(i + 1)][1];
    ctx.fillRect(0, 0, 256, 256);
    ctx.beginPath(); ctx.arc(128, 128, 104, 0, Math.PI * 2);
    ctx.fillStyle = '#fffae9'; ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = '#d2c6a8'; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 132px Arial'; ctx.fillStyle = '#182323';
    ctx.fillText(String(i + 1), 128, 132);
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function glassMaterial(outlet) {
  return new THREE.ShaderMaterial({
    uniforms: { outlet: { value: outlet }, openRack: { value: true } },
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec3 normalWorld;
      varying vec3 eye;
      varying vec3 shell;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        normalWorld = mat3(modelMatrix) * normal;
        eye = cameraPosition - world.xyz;
        shell = position;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `
      varying vec3 normalWorld;
      varying vec3 eye;
      varying vec3 shell;
      uniform vec3 outlet;
      uniform bool openRack;
      void main() {
        if (openRack && distance(shell,outlet)<19.1) discard;
        vec3 n = normalize(normalWorld), v = normalize(eye);
        vec3 r = reflect(-v, n);
        float rim = pow(1.0 - max(dot(n, v), 0.0), 3.2);
        vec3 source = normalize(vec3(-.65,.73,.21));
        float across = dot(r, normalize(vec3(.73,.65,0.0)));
        float panel = exp(-5.0 * (1.0-dot(r,source)) - 10.0 * across * across);
        float strip = (1.0-smoothstep(.018,.095,abs(r.x-.82))) * smoothstep(-.12,.44,r.y) * smoothstep(.02,.35,r.z);
        float light = .105*panel + .18*strip;
        float grazing = max(dot(n, v), 0.0);
        float edge = 1.0-smoothstep(.04,.23,grazing);
        float band = (grazing-.25)/.055;
        float inner = exp(-band*band);
        vec3 tint = mix(vec3(.68,.87,.84),vec3(.27,.52,.49),edge);
        vec3 color = mix(tint,vec3(1.0,.99,.94),clamp(light+.87*inner,0.0,1.0));
        gl_FragColor = vec4(color, clamp(.035+.45*rim+.36*edge+.35*inner+light,0.0,.94));
      }`
  });
}

export class Drum3D {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({canvas, alpha: true, antialias: true, powerPreference: 'low-power'});
    this.renderer.setClearColor(0, 0);
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(39, 1, 1, 1600);
    this.camera.position.set(90, 67, 578);
    this.camera.lookAt(0, -21, 0);
    this.scene.add(new THREE.HemisphereLight(0xfffbec, 0x49675a, 1.5));
    const key = new THREE.DirectionalLight(0xfff6e7, 2.1);
    key.position.set(-220, 330, 250); this.scene.add(key);
    const rimLight = new THREE.DirectionalLight(0xd0e7f8, 1.15);
    rimLight.position.set(230, 90, -120); this.scene.add(rimLight);
    const green = new THREE.MeshPhongMaterial({color: 0x18503e, specular: 0x96b9ab, shininess: 70});
    const gold = new THREE.MeshPhongMaterial({color: 0xbb8b46, specular: 0xffe3a0, shininess: 85});
    const foot = new THREE.MeshPhongMaterial({color: 0x163b30, specular: 0x759687, shininess: 55});
    const cylinder = (top, bottom, height, y, material) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, 80), material);
      mesh.position.y = y; this.scene.add(mesh); return mesh;
    };
    cylinder(89, 85, 7, -189, foot);
    cylinder(86, 89, 9, -181, green);
    cylinder(84, 86, 2.5, -175, gold);
    cylinder(62, 84, 9, -170, green);
    cylinder(30, 43, 23, -154, green);
    const curve = new THREE.CatmullRomCurve3(Array.from({length: 33}, (_, i) => {
      const angle = i * Math.PI / 32;
      return new THREE.Vector3(152*Math.cos(angle), -148*Math.sin(angle), -8);
    }));
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 5.5, 12, false), green));
    for (const side of [-1, 1]) {
      const pin = cylinder(10, 10, 14, 0, gold);
      pin.rotation.z = Math.PI / 2; pin.position.set(151*side, 0, -8);
    }
    this.rack = new OutletRack(green,gold);
    this.scene.add(this.rack.group);
    this.glass = glassMaterial(this.rack.entry);
    const glass = new THREE.Mesh(new THREE.SphereGeometry(146, 64, 40), this.glass);
    glass.renderOrder = 2; this.scene.add(glass);
    const shade = document.createElement('canvas'); shade.width = shade.height = 128;
    const ctx = shade.getContext('2d');
    const gradient = ctx.createRadialGradient(64,64,7,64,64,64);
    gradient.addColorStop(0,'rgba(20,51,37,.50)'); gradient.addColorStop(.55,'rgba(20,51,37,.22)'); gradient.addColorStop(1,'rgba(20,51,37,0)');
    ctx.fillStyle=gradient; ctx.fillRect(0,0,128,128);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(296,250), new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shade), transparent:true, depthWrite:false}));
    shadow.rotation.x=-Math.PI/2; shadow.position.y=-193; this.scene.add(shadow);
    const sphere = new THREE.SphereGeometry(16, 48, 32);
    const atlas = ballAtlas();
    atlas.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const material = new THREE.MeshPhongMaterial({map:atlas, shininess:68, specular:0xabab9f});
    const offsets = new Float32Array(45 * 2);
    this.poses = Array.from({length:45}, (_, i) => {
      offsets[2*i] = i % 8;
      offsets[2*i+1] = 7 - Math.floor(i / 8);
      const pose = new THREE.Object3D();
      pose.rotation.set((Math.random()-.5)*1.5, Math.random()*Math.PI*2, (Math.random()-.5)*1.2);
      return pose;
    });
    sphere.setAttribute('tileOffset', new THREE.InstancedBufferAttribute(offsets, 2));
    material.onBeforeCompile = shader => {
      shader.vertexShader = 'attribute vec2 tileOffset; varying vec2 badgeTile;\n' +
        shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nbadgeTile = tileOffset;');
      shader.fragmentShader = 'varying vec2 badgeTile;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
        vec2 badgeUv = vec2(fract(vMapUv.x * 2.0), vMapUv.y) * 2.0 - 0.5;
        vec2 atlasUv = (badgeTile + clamp(badgeUv, 0.03, 0.97)) / 8.0;
        vec4 ink = texture2D(map, atlasUv);
        vec4 enamel = texture2D(map, (badgeTile + vec2(0.06)) / 8.0);
        diffuseColor *= mix(ink, enamel, smoothstep(0.42, 0.46, length(badgeUv - 0.5)));
      `);
    };
    this.ballMesh = new THREE.InstancedMesh(sphere, material, 45);
    this.ballMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.ballMesh.frustumCulled = false;
    this.scene.add(this.ballMesh);
    canvas.dataset.renderer = 'webgl';
    this.onRestore = () => { this.needsRedraw = true; };
    canvas.addEventListener('webglcontextrestored', this.onRestore);
    this.setAutomatic(true);
  }

  setAutomatic(enabled) {
    this.rack.group.visible = enabled;
    this.glass.uniforms.openRack.value = enabled;
    this.camera.position.set(enabled ? 30 : 90, enabled ? 72 : 67, enabled ? 674 : 578);
    this.camera.lookAt(0,enabled ? -44 : -21,0);
    this.needsRedraw = true;
  }

  render(balls, width, height, dt) {
    if (this.width !== width || this.height !== height) {
      this.width = width; this.height = height;
      const targetRatio = Math.max(2, devicePixelRatio || 1);
      this.renderer.setPixelRatio(Math.min(4, targetRatio, Math.sqrt(3000000 / (width * height))));
      this.renderer.setSize(width, height, false);
      this.camera.aspect = width / height;
      this.camera.zoom = Math.min(1, this.camera.aspect / .95);
      this.camera.updateProjectionMatrix();
    }
    const now=performance.now();
    for (const b of balls) {
      const mesh = this.poses[b.n-1];
      const trip = this.rack.trips.get(b.n);
      if (trip) {
        this.rack.position(trip,mesh,now);
      } else {
        mesh.position.set(b.x, -b.y, b.z);
        mesh.rotation.x += dt * (b.vz / 115 + .24 * b.spin);
        mesh.rotation.y += dt * b.vx / 115;
        mesh.rotation.z -= dt * b.spin;
      }
      mesh.updateMatrix(); this.ballMesh.setMatrixAt(b.n-1, mesh.matrix);
    }
    this.ballMesh.instanceMatrix.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    this.needsRedraw = false;
  }

  destroy() {
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onRestore);
    const assets = new Set();
    this.scene.traverse(mesh => {
      if (!mesh.isMesh) return;
      assets.add(mesh.geometry); assets.add(mesh.material);
      if (mesh.material.map) assets.add(mesh.material.map);
    });
    assets.forEach(asset => asset.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
