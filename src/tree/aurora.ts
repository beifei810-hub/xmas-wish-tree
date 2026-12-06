import * as THREE from 'three';
import { auroraTreeTheme } from '../config';

export function createAuroraStar() {
  const { y, outer, inner } = auroraTreeTheme.star;
  const outline = Array.from({ length: 10 }, (_, index) => {
    const angle = index * Math.PI / 5;
    const radius = index % 2 ? inner * 1.54 : outer * 1.37;
    return new THREE.Vector2(Math.sin(angle) * radius, Math.cos(angle) * radius);
  });
  const shape = new THREE.Shape();
  for (let index = 0; index < outline.length; index += 1) {
    const tip = outline[index];
    const previous = outline[(index + outline.length - 1) % outline.length];
    const next = outline[(index + 1) % outline.length];
    const rounding = index % 2 ? .19 : .32;
    const start = tip.clone().lerp(previous, rounding);
    const end = tip.clone().lerp(next, rounding);
    if (index === 0) shape.moveTo(start.x, start.y);
    else shape.lineTo(start.x, start.y);
    shape.quadraticCurveTo(tip.x, tip.y, end.x, end.y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: .048,
    bevelEnabled: true,
    bevelSize: .018,
    bevelThickness: .022,
    bevelSegments: 4,
    curveSegments: 10,
  });
  geometry.translate(0, 0, -.024);
  const crystal = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vPoint;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vPoint = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vPoint;
      void main() {
        vec3 n = normalize(vNormal);
        float rim = pow(1. - max(0., n.z), 2.2);
        float feather = .5 + dot(vPoint.xy, vec2(-1.8, 1.8));
        vec2 highlight = vPoint.xy - vec2(-.052, .069);
        float pearl = exp(-dot(highlight, highlight) * 62.);
        float gleam = pow(max(0., dot(n, normalize(vec3(-.46, .32, .83)))), 12.);
        vec3 color = mix(vec3(.62, .34, .08), vec3(1., .93, .62), clamp(feather, .08, .96));
        color += pearl * vec3(.42, .32, .12) + rim * vec3(.62, .34, .08) + gleam * vec3(.5, .38, .14);
        gl_FragColor = vec4(color, uOpacity);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  }));
  crystal.renderOrder = 2;

  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.31, 1.31), new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uOpacity;
      uniform float uTime;
      void main() {
        vec2 p = vUv * 2. - 1.;
        float radius = length(p);
        float halo = exp(-radius * radius * 17.);
        float disk = exp(-radius * radius * 5.3);
        float outer = 1. - smoothstep(.54, .98, radius);
        float cross = exp(-abs(p.x) * 68.) * exp(-abs(p.y) * 3.6)
          + exp(-abs(p.y) * 68.) * exp(-abs(p.x) * 4.3);
        float diagonals = exp(-abs(p.x + p.y) * 76.) + exp(-abs(p.x - p.y) * 76.);
        float breath = .90 + .10 * cos(uTime * 1.6);
        vec3 color = mix(vec3(1., .72, .28), vec3(1., .96, .78), halo);
        gl_FragColor = vec4(color, min(1., (halo * .30 + disk * .14 + cross * .23
          + diagonals * exp(-radius * 8.) * .23) * outer * uOpacity * breath));
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
  }));
  const group = new THREE.Group();
  group.position.y = y;
  group.add(halo, crystal);
  group.visible = false;

  return {
    group,
    update(opacity: number, time: number, yaw: number, camera: THREE.Camera): void {
      group.visible = opacity > 0.01;
      if (!group.visible) return;
      crystal.rotation.set(-0.065, yaw, 0);
      crystal.material.uniforms.uOpacity.value = opacity;
      halo.quaternion.copy(camera.quaternion);
      halo.material.uniforms.uOpacity.value = opacity;
      halo.material.uniforms.uTime.value = time;
    },
    dispose(): void {
      crystal.geometry.dispose();
      crystal.material.dispose();
      halo.geometry.dispose();
      halo.material.dispose();
    },
  };
}

export function createAuroraSky(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAspect: { value: 1 },
      uReveal: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.999, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uAspect;
      uniform float uReveal;

      float random(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float ridge(float x, float phase) {
        return (sin(x * 6.3 + phase) * .010 + sin(x * 10.5 - phase * .8) * .026
          + sin(x * 21. + phase * 1.8) * .010 + sin(x * 43. - phase) * .004);
      }

      vec3 curtain(vec2 p, float phase, float level, vec3 hue, vec3 crown) {
        float flow = sin(uTime * .16) * .63 + uTime * .038 + phase;
        float wave = sin(p.x * 5.9 + flow);
        float fold = sin(p.x * 13.2 - flow * .57 + wave * .42);
        float base = level + .098 * wave + .025 * fold;
        float height = (p.y - base) / (.16 + .041 * fold);
        float veil = smoothstep(-.13, .115, height) * exp(-max(0., height) * 1.82);
        float hem = exp(-pow((height - .055) * 8., 2.));
        float haze = exp(-pow((height + .06) * 2.9, 2.));
        float folds = .65 + .25 * sin(p.x * 32. + wave * 3.7 + height * .59) + .10 * fold;
        float strands = .84 + .11 * sin(p.x * 119. + wave * 8. + height * 4.4)
          + .05 * sin(p.x * 255. - flow * 1.6 + height * 8.);
        float envelope = smoothstep(-.29, .15, p.x) * (1. - smoothstep(.83, 1.34, p.x));
        float upperTint = smoothstep(.16, .83, height);
        return (mix(hue, crown, upperTint) * (veil * .68 + hem * .16) * folds * strands
          + hue * haze * .09) * envelope;
      }

      void main() {
        vec2 p = vUv;
        float vertical = smoothstep(0., .98, p.y);
        vec3 color = mix(vec3(.014, .022, .048), vec3(.029, .049, .094), vertical);
        float twilight = exp(-pow((p.y - .55) * 4.8, 2.));
        color += vec3(.022, .046, .086) * twilight * uReveal;
        color += vec3(.046, .085, .145) * exp(-pow((p.x - .34) * 2.5, 2.) - pow((p.y - .77) * 4.6, 2.)) * uReveal;

        vec2 grid = p * vec2(94. * clamp(uAspect, .45, 2.), 94.);
        vec2 cell = floor(grid);
        float starSeed = random(cell);
        vec2 offset = vec2(random(cell + 31.), random(cell + 57.)) * .73 + .135;
        float star = (1. - smoothstep(.018, .09, length(fract(grid) - offset))) * step(.955, starSeed);
        color += star * vec3(.78, .84, .96) * (.45 + starSeed * .4) * smoothstep(.34, .7, p.y) * uReveal;

        vec2 moonP = (p - vec2(.82, .78)) * vec2(max(uAspect, .75), 1.);
        float moonD = length(moonP);
        float moon = smoothstep(.046, .038, moonD);
        float crater = smoothstep(.011, .003, length(moonP - vec2(.012, .008)))
          + smoothstep(.007, .002, length(moonP + vec2(.015, .007)));
        color += (vec3(.96, .95, .88) - crater * .18) * moon * uReveal;
        color += vec3(.40, .48, .72) * exp(-moonD * 16.) * .75 * uReveal;

        float skylineX = (p.x - .5) * clamp(uAspect * .76, .65, 1.6) + .5;
        vec2 sky = vec2(skylineX, p.y);
        vec3 ribbons = curtain(sky, -.75, .70, vec3(.20, .95, .62), vec3(.55, .85, .95))
          + curtain(vec2(1.04 - sky.x, sky.y), 1.6, .66, vec3(.18, .72, .95), vec3(.55, .35, .9)) * .78
          + curtain(sky, -.03, .82, vec3(.35, .95, .7), vec3(.75, .5, .95)) * .5;
        color += ribbons * 1.15 * uReveal;

        float distant = .52 + ridge(skylineX, 1.7) + .055 * exp(-pow((skylineX - .58) * 4.4, 2.));
        float nearRidge = .38 + ridge(skylineX, 3.8) + .08 * exp(-pow((skylineX - .22) * 5.2, 2.));
        float foreground = .26 + ridge(skylineX, 5.9);
        color = mix(color, vec3(.05, .07, .11), (1. - smoothstep(distant - .004, distant + .003, p.y)) * uReveal);
        color = mix(color, vec3(.025, .038, .065), (1. - smoothstep(nearRidge - .003, nearRidge + .002, p.y)) * uReveal);
        color = mix(color, vec3(.01, .018, .036), (1. - smoothstep(foreground - .002, foreground + .001, p.y)) * uReveal);
        float capFar = smoothstep(0., .012, distant - p.y) * smoothstep(.06, .014, distant - p.y);
        float capNear = smoothstep(0., .01, nearRidge - p.y) * smoothstep(.05, .012, nearRidge - p.y);
        color = mix(color, vec3(.55, .64, .76), (capFar * .5 + capNear * .32) * uReveal);
        float snowField = smoothstep(.2, .04, p.y);
        color = mix(color, vec3(.1, .13, .19), snowField * .35);
        color += vec3(.1, .13, .18) * smoothstep(.1, 0., p.y);
        float snowlight = exp(-pow((skylineX - .5) * 2.8, 2.) - pow((p.y - .2) * 10., 2.));
        color += vec3(.06, .09, .14) * snowlight * uReveal;
        gl_FragColor = vec4(pow(color, vec3(2.2)), 1.);
        #include <colorspace_fragment>
      }
    `,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}
