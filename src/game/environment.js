import * as THREE from "three";
import { CONFIG, IS_SOFTWARE_GL, _color, _mat4, _quat, _v3a, _v3b, _yAxis } from "./config";
import { fbm, getRiverSignedDist, getTerrainHeight, hash2, riverCenterX, riverHalfWidth, smoothstep } from "./terrain";

// Lightweight procedural sky/horizon + sun + ground bounce environment map for crisp window reflections
export function createSkyEnvironmentMap(renderer, dusk = 0) {
  const k = Math.max(0, Math.min(1, dusk));
  const envScene = new THREE.Scene();
  const sunDir = new THREE.Vector3(192, 62, 114).lerp(new THREE.Vector3(-200, 14, 108), k).normalize();

  const zenith = new THREE.Color(0x2e5896).lerp(new THREE.Color(0x162038), k);
  const mid = new THREE.Color(0x7c90b8).lerp(new THREE.Color(0x364463), k);
  const horizon = new THREE.Color(0xf2c8a4).lerp(new THREE.Color(0xc9a390), k);
  const ground = new THREE.Color(0x52483c).lerp(new THREE.Color(0x222430), k);
  const sunCol = new THREE.Color(0xffe4b8).lerp(new THREE.Color(0xe8bd98), k);

  const domeGeo = new THREE.SphereGeometry(24, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir },
      uZenith: { value: zenith },
      uMid: { value: mid },
      uHorizon: { value: horizon },
      uGround: { value: ground },
      uSunCol: { value: sunCol },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunCol;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col;
        if (d.y >= 0.0) {
          col = mix(uHorizon, uMid, smoothstep(0.0, 0.25, d.y));
          col = mix(col, uZenith, smoothstep(0.20, 0.85, d.y));
          float sun = max(dot(d, uSunDir), 0.0001);
          col += uSunCol * pow(sun, 6.0) * 0.45;
          col += uSunCol * pow(sun, 32.0) * 1.15;
          col += uSunCol * smoothstep(0.992, 0.998, sun) * 2.2;
        } else {
          col = mix(uHorizon * 0.62, uGround, smoothstep(0.0, -0.45, d.y));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader?.();
  const envRT = pmrem.fromScene(envScene, 0.028);
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();
  return envRT.texture;
}

export class LightingRig {
  constructor(scene) {
    this.scene = scene;
    // Rich low-angle Golden Hour sun (~18° elevation) paired with cool blue-violet shadows
    this.daySunDir = new THREE.Vector3(192, 62, 114).normalize();
    // Keep dusk sun slightly above horizon to prevent shallow shadow-map striping across the valley
    this.duskSunDir = new THREE.Vector3(-200, 24, 108).normalize();
    this.sunDir = this.daySunDir.clone();

    this.cDayBg = new THREE.Color(0xe1c8b4);
    this.cDuskBg = new THREE.Color(0x55566c);
    this.cDayZenith = new THREE.Color(0x2e5896);
    this.cDuskZenith = new THREE.Color(0x162038);
    this.cDayMid = new THREE.Color(0x7c90b8);
    this.cDuskMid = new THREE.Color(0x364463);
    this.cDayHorizon = new THREE.Color(0xf2c8a4);
    this.cDuskHorizon = new THREE.Color(0xc9a390);
    this.cDaySun = new THREE.Color(0xffe4b8);
    this.cDuskSun = new THREE.Color(0xe8bd98);
    this.cDayLight = new THREE.Color(0xffd29d);
    this.cDuskLight = new THREE.Color(0xe3b18e);
    this.cDayHemiSky = new THREE.Color(0x8698c9);
    this.cDuskHemiSky = new THREE.Color(0x5c71a1);
    this.cDayHemiGnd = new THREE.Color(0x594d42);
    this.cDuskHemiGnd = new THREE.Color(0x2d303c);
    this.cDayFill = new THREE.Color(0x8aa2dc);
    this.cDuskFill = new THREE.Color(0x8fb0df);

    scene.background = this.cDayBg.clone();
    scene.fog = new THREE.FogExp2(0xe1c8b4, 0.00138);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: this.sunDir },
        uZenith: { value: this.cDayZenith.clone() },
        uMid: { value: this.cDayMid.clone() },
        uHorizon: { value: this.cDayHorizon.clone() },
        uSunColor: { value: this.cDaySun.clone() },
        uDusk: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunColor;
        uniform float uDusk;
        varying vec3 vDir;

        float hashStar(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
          col = mix(col, uZenith, smoothstep(0.18, 0.85, h));

          // Soft muted Mie scatter around the low sun (avoids oversaturated crimson band)
          float sun = max(dot(d, uSunDir), 0.0001);
          float horizonBand = pow(1.0 - h, 3.0);
          col += uSunColor * pow(sun, 4.0) * (0.18 + horizonBand * 0.14);
          col += uSunColor * pow(sun, 18.0) * 0.22;
          col += uSunColor * smoothstep(0.9968, 0.9993, sun) * 0.85;

          // Subtle stars fading in at dusk/night
          if (uDusk > 0.25 && h > 0.12) {
            vec2 sp = floor(vec2(atan(d.z, d.x) * 180.0, asin(h) * 180.0));
            float st = hashStar(sp);
            if (st > 0.9962) {
              float tw = smoothstep(0.9962, 1.0, st) * smoothstep(0.12, 0.45, h) * smoothstep(0.25, 0.9, uDusk);
              col += vec3(0.86, 0.9, 1.0) * tw * 0.9;
            }
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(1020, 32, 20), this.skyMat));

    this.sunLight = new THREE.DirectionalLight(0xffc98b, 3.1);
    this.sunLight.position.copy(this.sunDir).multiplyScalar(230);
    this.sunLight.castShadow = !IS_SOFTWARE_GL;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    const sb = CONFIG.SHADOW_BOUND;
    Object.assign(this.sunLight.shadow.camera, { left: -sb, right: sb, top: sb, bottom: -sb, near: 20, far: 580 });
    this.sunLight.shadow.bias = -0.00065;
    this.sunLight.shadow.normalBias = 0.055;
    this.sunLight.shadow.radius = 2.4;
    scene.add(this.sunLight, this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x7682c4, 0x4f4036, 0.95);
    scene.add(this.hemiLight);

    this.fillLight = new THREE.DirectionalLight(0x8299dc, 0.56);
    this.fillLight.position.set(-155, 76, -112);
    scene.add(this.fillLight);
  }

  setDusk(t) {
    const k = Math.max(0, Math.min(1, t));
    this.sunDir.lerpVectors(this.daySunDir, this.duskSunDir, k).normalize();
    this.sunLight.position.copy(this.sunDir).multiplyScalar(230);
    this.sunLight.color.lerpColors(this.cDayLight, this.cDuskLight, k);
    this.sunLight.intensity = 2.95 * (1 - k * 0.62);

    this.hemiLight.color.lerpColors(this.cDayHemiSky, this.cDuskHemiSky, k);
    this.hemiLight.groundColor.lerpColors(this.cDayHemiGnd, this.cDuskHemiGnd, k);
    this.hemiLight.intensity = 0.98 * (1 - k * 0.22);

    // Ramp cool silvery-blue moonlight directional fill gently upward at dusk/night for readable surfaces
    this.fillLight.color.lerpColors(this.cDayFill, this.cDuskFill, k);
    this.fillLight.intensity = 0.56 + k * 0.24;

    this.scene.background.lerpColors(this.cDayBg, this.cDuskBg, k);
    this.scene.fog.color.lerpColors(this.cDayBg, this.cDuskBg, k);
    this.scene.fog.density = 0.00138 + k * 0.00038;

    this.skyMat.uniforms.uZenith.value.lerpColors(this.cDayZenith, this.cDuskZenith, k);
    this.skyMat.uniforms.uMid.value.lerpColors(this.cDayMid, this.cDuskMid, k);
    this.skyMat.uniforms.uHorizon.value.lerpColors(this.cDayHorizon, this.cDuskHorizon, k);
    this.skyMat.uniforms.uSunColor.value.lerpColors(this.cDaySun, this.cDuskSun, k);
    this.skyMat.uniforms.uDusk.value = k;
  }

  setShadowQuality(size, radius, enabled) {
    if (!this.sunLight) return;
    this.sunLight.castShadow = Boolean(enabled);
    if (!enabled) return;
    this.sunLight.shadow.radius = radius;
    if (this.sunLight.shadow.mapSize.x !== size || this.sunLight.shadow.mapSize.y !== size) {
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      this.sunLight.shadow.mapSize.set(size, size);
    }
  }
}

export class EnvironmentBuilder {
  constructor(scene, textures, sunDir) {
    this.scene = scene;
    this.textures = textures;
    this.sunDir = sunDir;
    this.waterUniforms = null;
    this.cloudUniforms = null;
    this.mistUniforms = null;
    this.windUniforms = { uWindTime: { value: 0 } };
    this.buildTerrain();
    this.buildFresnelRiver();
    this.buildValleyMist();
    this.buildDriftingClouds();
    this.buildForestAndRocks();
  }

  buildTerrain() {
    const geo = new THREE.PlaneGeometry(CONFIG.TERRAIN_SIZE, CONFIG.TERRAIN_SIZE, CONFIG.TERRAIN_SEGMENTS, CONFIG.TERRAIN_SEGMENTS);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    const cBed = new THREE.Color(0x32372f);
    const cWetSand = new THREE.Color(0x7c7158);
    const cDrySand = new THREE.Color(0xac9b76);
    const cGrassA = new THREE.Color(0x4f5e39); // muted realistic olive meadow
    const cGrassB = new THREE.Color(0x6e7348); // warm ochre-olive grass patch
    const cHill = new THREE.Color(0x425134);
    const cRock = new THREE.Color(0x74756c);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const rd = getRiverSignedDist(x, z);
      tmp.copy(cGrassA).lerp(cGrassB, fbm(x * 0.015 + 3.1, z * 0.015 - 1.9, 3));
      if (y > 9) tmp.lerp(cHill, smoothstep(9, 24, y));
      if (y > 26) tmp.lerp(cRock, smoothstep(26, 40, y) * 0.72);
      if (rd < 17) tmp.lerp(cDrySand, (1 - smoothstep(4, 17, rd)) * 0.78);
      if (y < CONFIG.WATER_Y + 0.75) tmp.lerp(cWetSand, smoothstep(CONFIG.WATER_Y + 0.75, CONFIG.WATER_Y - 0.35, y));
      if (y < CONFIG.WATER_Y - 1.2) tmp.lerp(cBed, smoothstep(CONFIG.WATER_Y - 1.2, CONFIG.WATER_Y - 2.9, y));

      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const t = this.textures.getTerrainTextures();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      map: t.map,
      roughnessMap: t.roughnessMap,
      bumpMap: t.bumpMap,
      bumpScale: 0.10,
      vertexColors: true,
      roughness: 0.98,
      metalness: 0.0,
    }));
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  setDusk(k) {
    if (this.waterUniforms) {
      this.waterUniforms.uShallowColor.value.setHex(0x3f8888).lerp(new THREE.Color(0x22384a), k);
      this.waterUniforms.uDeepColor.value.setHex(0x14384c).lerp(new THREE.Color(0x122033), k);
      this.waterUniforms.uSkyColor.value.setHex(0x889ec4).lerp(new THREE.Color(0x3b4d70), k);
      this.waterUniforms.uHorizonColor.value.setHex(0xf0c6a2).lerp(new THREE.Color(0x8a7a82), k);
      this.waterUniforms.uSunColor.value.setHex(0xffe2b5).lerp(new THREE.Color(0xd9b394), k);
      this.waterUniforms.uFogColor.value.setHex(0xe1c8b4).lerp(new THREE.Color(0x55566c), k);
      this.waterUniforms.uFogDensity.value = 0.00138 + k * 0.00038;
    }
    if (this.cloudUniforms) {
      this.cloudUniforms.uLitColor.value.setHex(0xffe6cc).lerp(new THREE.Color(0xb59188), k);
      this.cloudUniforms.uShadeColor.value.setHex(0x7c86ad).lerp(new THREE.Color(0x37415e), k);
      this.cloudUniforms.uOpacity.value = 0.60 - k * 0.22;
    }
    if (this.mistUniforms) {
      this.mistUniforms.uColor.value.setHex(0xf2decb).lerp(new THREE.Color(0x5e6884), k);
      this.mistUniforms.uOpacity.value = 0.14 + k * 0.05;
    }
  }

  buildFresnelRiver() {
    const lenSegs = 128, widSegs = 14;
    const zMin = -CONFIG.TERRAIN_SIZE / 2, zMax = CONFIG.TERRAIN_SIZE / 2;
    const positions = [], uvs = [], depths = [], indices = [];

    for (let iz = 0; iz <= lenSegs; iz++) {
      const vz = iz / lenSegs;
      const z = zMin + (zMax - zMin) * vz;
      const cx = riverCenterX(z);
      const hw = riverHalfWidth(z) + 17;
      for (let ix = 0; ix <= widSegs; ix++) {
        const vx = ix / widSegs;
        const x = cx + (vx * 2 - 1) * hw;
        const distFromCenter = Math.abs(vx * 2 - 1);
        positions.push(x, CONFIG.WATER_Y + 0.09, z);
        // Smooth world-space-proportioned UVs avoid distant longitudinal compression/Moiré
        uvs.push((x - cx) * 0.022, z * 0.014);
        depths.push(Math.max(0, 1 - distFromCenter));
      }
    }
    const st = widSegs + 1;
    for (let iz = 0; iz < lenSegs; iz++) {
      for (let ix = 0; ix < widSegs; ix++) {
        const a = iz * st + ix, b = a + 1, c = a + st, d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(depths, 1));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    // High-realism Fresnel Sky Reflection + distance-filtered ripples + soft feathered shoreline (zero z-fighting)
    this.waterUniforms = {
      uTime: { value: 0 },
      uNormalMap: { value: this.textures.getWaterNormalMap() },
      uSunDir: { value: this.sunDir },
      uShallowColor: { value: new THREE.Color(0x3f8888) },
      uDeepColor: { value: new THREE.Color(0x14384c) },
      uSkyColor: { value: new THREE.Color(0x889ec4) },
      uHorizonColor: { value: new THREE.Color(0xf0c6a2) },
      uSunColor: { value: new THREE.Color(0xffe2b5) },
      uFogColor: { value: new THREE.Color(0xe1c8b4) },
      uFogDensity: { value: 0.00138 },
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.waterUniforms,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      vertexShader: /* glsl */ `
        attribute float aDepth;
        varying vec2 vUv;
        varying float vDepth;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vDepth = aDepth;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uNormalMap;
        uniform vec3 uSunDir;
        uniform vec3 uShallowColor;
        uniform vec3 uDeepColor;
        uniform vec3 uSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        varying vec2 vUv;
        varying float vDepth;
        varying vec3 vWorldPos;
        void main() {
          float dist = length(cameraPosition - vWorldPos);
          // Rotate and attenuate ripple normals at grazing/far distance to stop diagonal Moiré striping
          float detailFade = 1.0 - smoothstep(85.0, 310.0, dist);
          mat2 rot1 = mat2(0.80, -0.60, 0.60, 0.80);
          mat2 rot2 = mat2(-0.53, 0.85, -0.85, -0.53);
          vec2 uv1 = rot1 * (vUv * 0.82) + vec2(uTime * 0.011, -uTime * 0.042);
          vec2 uv2 = rot2 * (vUv * 1.37) + vec2(-uTime * 0.014, -uTime * 0.028);
          vec3 n1 = texture2D(uNormalMap, uv1).rgb * 2.0 - 1.0;
          vec3 n2 = texture2D(uNormalMap, uv2).rgb * 2.0 - 1.0;
          float nAmp = mix(0.018, 0.17, detailFade) * smoothstep(0.05, 0.36, vDepth);
          vec3 n = normalize(vec3((n1.x + n2.x) * nAmp, 1.0, (n1.y + n2.y) * nAmp));

          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(max(1.0 - max(dot(viewDir, n), 0.0), 0.0001), 3.6);
          fresnel = clamp(0.14 + fresnel * 0.64, 0.0, 0.78);

          vec3 baseWater = mix(uShallowColor, uDeepColor, smoothstep(0.16, 0.78, vDepth));
          vec3 reflDir = reflect(-viewDir, n);
          vec3 skyRefl = mix(uHorizonColor, uSkyColor, smoothstep(0.04, 0.62, reflDir.y));
          vec3 col = mix(baseWater, skyRefl, fresnel);

          // Softened specular glint (heavily attenuated at distance to eliminate sunset banding)
          vec3 halfV = normalize(uSunDir + viewDir);
          float sunLift = smoothstep(0.02, 0.24, uSunDir.y);
          float specPow = mix(42.0, 118.0, detailFade);
          float spec = pow(max(dot(n, halfV), 0.0001), specPow);
          col += uSunColor * spec * (0.18 + 0.62 * detailFade) * (0.35 + 0.65 * sunLift);

          // Soft feathered shoreline foam strictly inside the wet transition zone
          float foamBand = smoothstep(0.04, 0.14, vDepth) * (1.0 - smoothstep(0.14, 0.32, vDepth));
          float foamNoise = smoothstep(0.18, 0.78, (n1.x + n2.y) * 0.5 + 0.5);
          col = mix(col, vec3(0.90, 0.94, 0.95), foamBand * foamNoise * 0.28 * detailFade);

          // Match scene FogExp2 seamlessly
          float fogF = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));

          // Feather outer shoreline alpha to zero so water never forms a hard z-fighting edge on dry banks
          float shoreAlpha = smoothstep(0.0, 0.24, vDepth);
          float alpha = shoreAlpha * clamp(0.76 + vDepth * 0.2, 0.0, 0.94);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    this.scene.add(mesh);
  }

  buildValleyMist() {
    const lenSegs = 64;
    const zMin = -CONFIG.TERRAIN_SIZE * 0.48;
    const zMax = CONFIG.TERRAIN_SIZE * 0.48;
    const pos = [];
    const uvs = [];
    const idx = [];
    for (let i = 0; i <= lenSegs; i++) {
      const vz = i / lenSegs;
      const z = zMin + (zMax - zMin) * vz;
      const cx = riverCenterX(z);
      const hw = riverHalfWidth(z) + 26;
      pos.push(cx - hw, CONFIG.WATER_Y + 3.8, z, cx + hw, CONFIG.WATER_Y + 3.8, z);
      uvs.push(0, vz * 4.0, 1, vz * 4.0);
    }
    for (let i = 0; i < lenSegs; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    this.mistUniforms = {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xf5dbc7) },
      uOpacity: { value: 0.14 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.mistUniforms,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          float edge = smoothstep(0.0, 0.28, vUv.x) * (1.0 - smoothstep(0.72, 1.0, vUv.x));
          edge = edge * edge;
          float dist = length(cameraPosition - vWorldPos);
          float distFade = smoothstep(45.0, 160.0, dist) * (1.0 - smoothstep(420.0, 620.0, dist));
          float wisp = noise(vec2(vUv.x * 3.0 + uTime * 0.03, vUv.y * 1.4 - uTime * 0.045)) * 0.65
                     + noise(vec2(vUv.x * 6.0 - uTime * 0.018, vUv.y * 2.8 - uTime * 0.03)) * 0.35;
          float a = edge * distFade * smoothstep(0.34, 0.85, wisp) * uOpacity;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    });
    const mist = new THREE.Mesh(geo, mat);
    mist.renderOrder = 3;
    this.scene.add(mist);
  }

  buildDriftingClouds() {
    const geo = new THREE.PlaneGeometry(1650, 1650, 1, 1);
    geo.rotateX(Math.PI / 2);
    this.cloudUniforms = {
      uTime: { value: 0 },
      uLitColor: { value: new THREE.Color(0xffdfbf) },
      uShadeColor: { value: new THREE.Color(0x7c86ad) },
      uOpacity: { value: 0.62 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.cloudUniforms,
      transparent: true,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec2 vWorldXZ;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldXZ = wp.xz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uLitColor;
        uniform vec3 uShadeColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec2 vWorldXZ;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.06; a *= 0.5; }
          return v;
        }
        void main() {
          vec2 p = vWorldXZ * 0.0024 + vec2(uTime * 0.011, uTime * 0.0045);
          float d = fbm(p);
          float dLit = fbm(p + vec2(0.11, 0.06));
          float mask = smoothstep(0.47, 0.78, d);
          float dist = length(vWorldXZ) / 760.0;
          float fade = 1.0 - smoothstep(0.45, 0.98, dist);
          float lit = smoothstep(0.32, 0.75, 0.55 + (dLit - d) * 3.8);
          vec3 col = mix(uShadeColor, uLitColor, lit);
          gl_FragColor = vec4(col, mask * fade * uOpacity);
        }
      `,
    });
    const clouds = new THREE.Mesh(geo, mat);
    clouds.position.y = 210;
    clouds.renderOrder = -1;
    this.scene.add(clouds);
  }

  mergeGeos(geos) {
    const list = geos.map((g) => (g.index ? g.toNonIndexed() : g));
    let count = 0;
    for (const g of list) count += g.attributes.position.count;
    const pos = new Float32Array(count * 3);
    const norm = new Float32Array(count * 3);
    let off = 0;
    for (const g of list) {
      g.computeVertexNormals();
      pos.set(g.attributes.position.array, off * 3);
      norm.set(g.attributes.normal.array, off * 3);
      off += g.attributes.position.count;
      g.dispose();
    }
    const m = new THREE.BufferGeometry();
    m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    m.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    return m;
  }

  applyWindSway(mat, amp = 0.34, instanced = true, minY = 2.0, maxY = 9.0) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.windUniforms.uWindTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uWindTime;')
        .replace(
          '#include <begin_vertex>',
          instanced
            ? `#include <begin_vertex>
              #ifdef USE_INSTANCING
                vec3 instPos = instanceMatrix[3].xyz;
                float swayMask = smoothstep(${minY.toFixed(2)}, ${maxY.toFixed(2)}, transformed.y);
                float sway = sin(uWindTime * 1.45 + instPos.x * 0.09 + instPos.z * 0.07) * ${amp.toFixed(2)};
                transformed.x += sway * swayMask;
                transformed.z += cos(uWindTime * 1.1 + instPos.z * 0.08) * ${(amp * 0.55).toFixed(2)} * swayMask;
              #endif`
            : `#include <begin_vertex>
              float swayMask = smoothstep(-0.9, 1.4, transformed.y);
              vec4 wRef = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
              transformed.x += sin(uWindTime * 1.45 + wRef.x * 0.1 + wRef.z * 0.08) * ${amp.toFixed(2)} * swayMask;
              transformed.z += cos(uWindTime * 1.1 + wRef.z * 0.11) * ${(amp * 0.55).toFixed(2)} * swayMask;`
        );
    };
  }

  buildForestAndRocks() {
    const tGeo = (g, x, y, z) => { g.translate(x, y, z); return g; };
    const pineTrunk = tGeo(new THREE.CylinderGeometry(0.24, 0.42, 3.2, 6), 0, 1.6, 0);
    const pineCrown = this.mergeGeos([
      tGeo(new THREE.ConeGeometry(2.6, 4.6, 7), 0, 4.3, 0),
      tGeo(new THREE.ConeGeometry(2.05, 3.9, 7), 0, 6.7, 0),
      tGeo(new THREE.ConeGeometry(1.35, 3.1, 7), 0, 8.8, 0),
    ]);
    const decTrunk = tGeo(new THREE.CylinderGeometry(0.28, 0.46, 3.5, 6), 0, 1.75, 0);
    const decCrown = this.mergeGeos([
      tGeo(new THREE.DodecahedronGeometry(2.4, 0), 0, 5.1, 0),
      tGeo(new THREE.DodecahedronGeometry(1.6, 0), 1.4, 4.5, 0.6),
      tGeo(new THREE.DodecahedronGeometry(1.5, 0), -1.3, 4.6, -0.7),
      tGeo(new THREE.DodecahedronGeometry(1.35, 0), 0.2, 6.7, -0.2),
    ]);

    this.trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d442e, roughness: 0.96 });
    const trunkMat = this.trunkMat;
    const pineMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, flatShading: true });
    const decMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true });
    this.applyWindSway(pineMat, 0.24, true);
    this.applyWindSway(decMat, 0.34, true);

    const pines = [], decs = [];
    for (let i = 0; i < 720; i++) {
      const isWest = i % 4 === 0;
      let x, z;
      if (isWest) {
        z = (hash2(i, 5.3) - 0.5) * 490;
        x = riverCenterX(z) - riverHalfWidth(z) - 20 - hash2(i, 8.9) * 145;
      } else {
        const ang = hash2(i, 2.7) * Math.PI * 2;
        const dist = 165 + Math.pow(hash2(i, 11.4), 0.72) * 195;
        x = Math.cos(ang) * dist + 18;
        z = Math.sin(ang) * dist;
      }
      if (getRiverSignedDist(x, z) < 14) continue;
      if (x > -52 && x < 120 && z > -165 && z < 165) continue;
      if (fbm(x * 0.02 + 1.1, z * 0.02 - 0.8, 2) < 0.34) continue;
      const y = getTerrainHeight(x, z);
      if (y < CONFIG.WATER_Y + 1.4 || y > 32) continue;
      const item = { x, y: y - 0.25, z, s: 0.8 + hash2(i, 19.2) * 0.7, r: hash2(i, 23.1) * Math.PI * 2, i };
      if (hash2(i, 31.7) < 0.56) pines.push(item); else decs.push(item);
    }

    const pT = new THREE.InstancedMesh(pineTrunk, trunkMat, pines.length);
    const pC = new THREE.InstancedMesh(pineCrown, pineMat, pines.length);
    pC.castShadow = !IS_SOFTWARE_GL; pC.receiveShadow = true;
    const pPal = [0x2b4e2f, 0x355d35, 0x3f6a3a, 0x24432b, 0x476e3b];
    pines.forEach((tr, idx) => {
      _v3a.set(tr.x, tr.y, tr.z); _quat.setFromAxisAngle(_yAxis, tr.r); _v3b.set(tr.s, tr.s * 1.05, tr.s);
      _mat4.compose(_v3a, _quat, _v3b); pT.setMatrixAt(idx, _mat4); pC.setMatrixAt(idx, _mat4);
      _color.setHex(pPal[tr.i % pPal.length]); pC.setColorAt(idx, _color);
    });
    pT.computeBoundingSphere(); pC.computeBoundingSphere();
    this.scene.add(pT, pC);

    const dT = new THREE.InstancedMesh(decTrunk, trunkMat, decs.length);
    const dC = new THREE.InstancedMesh(decCrown, decMat, decs.length);
    dC.castShadow = !IS_SOFTWARE_GL; dC.receiveShadow = true;
    const dPal = [0x4c7c39, 0x5c893f, 0x6f9442, 0x3e6b33, 0x8d963a];
    decs.forEach((tr, idx) => {
      _v3a.set(tr.x, tr.y, tr.z); _quat.setFromAxisAngle(_yAxis, tr.r); _v3b.set(tr.s, tr.s, tr.s);
      _mat4.compose(_v3a, _quat, _v3b); dT.setMatrixAt(idx, _mat4); dC.setMatrixAt(idx, _mat4);
      _color.setHex(dPal[tr.i % dPal.length]); dC.setColorAt(idx, _color);
    });
    dT.computeBoundingSphere(); dC.computeBoundingSphere();
    this.scene.add(dT, dC);

    // Valley bushes/shrubs (instanced with gentle wind sway)
    const bushGeo = new THREE.DodecahedronGeometry(0.95, 0);
    bushGeo.scale(1.18, 0.62, 1.05);
    bushGeo.translate(0, 0.36, 0);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    this.applyWindSway(bushMat, 0.14, true, 0.05, 0.9);
    const bushes = [];
    for (let i = 0; i < 300; i++) {
      const z = (hash2(i, 41.3) - 0.5) * 480;
      const side = i % 2 === 0 ? 1 : -1;
      let x;
      if (i % 3 === 0) {
        x = riverCenterX(z) + side * (riverHalfWidth(z) + 5 + hash2(i, 43.7) * 28);
      } else {
        const ang = hash2(i, 47.2) * Math.PI * 2;
        const dist = 128 + Math.pow(hash2(i, 51.9), 0.78) * 190;
        x = Math.cos(ang) * dist + 14;
      }
      if (getRiverSignedDist(x, z) < 9) continue;
      if (x > -46 && x < 112 && z > -155 && z < 155) continue;
      const y = getTerrainHeight(x, z);
      if (y < CONFIG.WATER_Y + 0.9 || y > 28) continue;
      bushes.push({ x, y: y - 0.12, z, s: 0.7 + hash2(i, 53.1) * 1.15, r: hash2(i, 57.4) * Math.PI * 2, i });
    }
    const bPal = [0x3d5c32, 0x4b6a37, 0x5c733d, 0x36522c, 0x677542];
    const bMesh = new THREE.InstancedMesh(bushGeo, bushMat, bushes.length);
    bMesh.receiveShadow = true;
    bushes.forEach((bs, idx) => {
      _v3a.set(bs.x, bs.y, bs.z); _quat.setFromAxisAngle(_yAxis, bs.r); _v3b.set(bs.s, bs.s, bs.s);
      _mat4.compose(_v3a, _quat, _v3b); bMesh.setMatrixAt(idx, _mat4);
      _color.setHex(bPal[bs.i % bPal.length]); bMesh.setColorAt(idx, _color);
    });
    bMesh.computeBoundingSphere();
    this.scene.add(bMesh);

    // Single draw-call radial contact-shadow pads underneath ALL valley trees & bushes
    const totalFlora = pines.length + decs.length + bushes.length;
    if (totalFlora > 0) {
      const shGeo = new THREE.PlaneGeometry(1, 1);
      shGeo.rotateX(-Math.PI / 2);
      const shMat = new THREE.MeshBasicMaterial({
        map: this.textures.getContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        opacity: 0.56,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const shMesh = new THREE.InstancedMesh(shGeo, shMat, totalFlora);
      let sIdx = 0;
      _quat.identity();
      for (const tr of pines) {
        _v3a.set(tr.x, tr.y + 0.34, tr.z);
        const rad = 5.4 * tr.s;
        _v3b.set(rad, 1, rad);
        _mat4.compose(_v3a, _quat, _v3b);
        shMesh.setMatrixAt(sIdx++, _mat4);
      }
      for (const tr of decs) {
        _v3a.set(tr.x, tr.y + 0.34, tr.z);
        const rad = 6.2 * tr.s;
        _v3b.set(rad, 1, rad);
        _mat4.compose(_v3a, _quat, _v3b);
        shMesh.setMatrixAt(sIdx++, _mat4);
      }
      for (const bs of bushes) {
        _v3a.set(bs.x, bs.y + 0.22, bs.z);
        const rad = 2.6 * bs.s;
        _v3b.set(rad, 1, rad);
        _mat4.compose(_v3a, _quat, _v3b);
        shMesh.setMatrixAt(sIdx++, _mat4);
      }
      shMesh.computeBoundingSphere();
      shMesh.renderOrder = 1;
      this.scene.add(shMesh);
    }

    // Riverbank rocks
    const rockGeo = new THREE.DodecahedronGeometry(1.1, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true });
    const rocks = [];
    for (let i = 0; i < 120; i++) {
      const z = (hash2(i, 61.1) - 0.5) * 460;
      const side = i % 2 === 0 ? 1 : -1;
      const x = riverCenterX(z) + side * (riverHalfWidth(z) + 1.4 + hash2(i, 63.4) * 10);
      if (Math.abs(z - 12) < 16) continue;
      const y = getTerrainHeight(x, z);
      if (y < CONFIG.WATER_Y - 0.6 || y > 3.2) continue;
      rocks.push({ x, y, z, s: 0.65 + hash2(i, 67.8) * 1.5, i });
    }
    const rm = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
    rm.receiveShadow = true;
    rocks.forEach((rk, idx) => {
      _v3a.set(rk.x, rk.y + 0.08 * rk.s, rk.z);
      _quat.setFromEuler(new THREE.Euler(hash2(rk.i, 2) * 3, hash2(rk.i, 5) * 3, 0));
      _v3b.set(rk.s * 1.25, rk.s * 0.65, rk.s);
      _mat4.compose(_v3a, _quat, _v3b); rm.setMatrixAt(idx, _mat4);
      const sh = 0.44 + hash2(rk.i, 8) * 0.22;
      _color.setRGB(sh, sh * 0.98, sh * 0.92); rm.setColorAt(idx, _color);
    });
    rm.computeBoundingSphere();
    this.scene.add(rm);
  }

  update(dt) {
    if (this.waterUniforms) {
      this.waterUniforms.uTime.value += dt;
    }
    if (this.cloudUniforms) {
      this.cloudUniforms.uTime.value += dt;
    }
    if (this.mistUniforms) {
      this.mistUniforms.uTime.value += dt;
    }
    this.windUniforms.uWindTime.value += dt;
  }
}
