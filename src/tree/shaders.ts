export const pointVertex = /* glsl */ `
attribute vec3 aScatter;
attribute vec3 aColor;
attribute float aPhase;
attribute float aSize;
uniform float uTime;
uniform float uForm;
uniform float uPixelRatio;
uniform float uTwinkle;
uniform float uPulse;
uniform float uScatterWidth;
uniform float uAurora;
uniform float uIntro;
uniform float uBurst;
uniform float uStarYaw;
uniform vec3 uCenter;
varying vec3 vColor;
varying float vAlpha;
varying float vSpread;
varying float vGlint;
mat2 rotatePlane(float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return mat2(c, -s, s, c);
}
void main() {
  float spread = 1.0 - uForm;
  float stagger = mix(aPhase * 0.24, 0.07 + aPhase * 0.17 - clamp(position.y / 2.7, 0.0, 1.0) * 0.07, uAurora);
  float release = smoothstep(stagger, 0.89 + aPhase * 0.11, spread);
  float t = 1.0 - release;
  vec3 home = position + (position - uCenter) * uPulse * sin(uTime * 2.0);
  float arrival = 1.0;
  if (uAurora > 0.5) {
    home.xz = rotatePlane(uStarYaw) * home.xz;
    if (uIntro < 1.0) {
      float delay = (1.0 - clamp(position.y / 2.67, 0.0, 1.0)) * 0.44 + aPhase * 0.15;
      delay += step(2.53, position.y) * 0.54;
      arrival = smoothstep(delay, min(0.99, delay + 0.32), uIntro);
      vec3 orbit = aScatter;
      orbit.xz = rotatePlane((1.0 - uIntro) * 3.6 + (1.0 - arrival) * 1.4) * orbit.xz;
      orbit.xz *= uScatterWidth * (0.70 + 0.17 * (1.0 - arrival));
      orbit.y = 1.18 + (orbit.y - 1.04) * 0.68 + sin(aPhase * 6.28318) * 0.14;
      home = mix(orbit, home, arrival);
    }
  }
  float curl = sin(release * 3.14159) * (0.44 + aPhase * 0.38 + uAurora * 0.28);
  float drift = sin(uTime * 0.42 + aPhase * 6.28318);
  float galaxyOrbit = release * (uTime * (0.065 + uAurora * 0.03) + 0.055 * drift);
  float angle = curl + galaxyOrbit;
  vec3 destination = aScatter;
  destination.xz = rotatePlane(angle) * destination.xz;
  destination.xz *= uScatterWidth * (1.0 + uAurora * curl * 0.14 + uBurst * 0.64);
  destination.y += curl * (0.42 + aPhase * 0.30) + sin(uTime * 0.65 + aPhase * 6.28318 + length(destination.xz) * 1.4) * 0.075;
  destination.y += (destination.y - 1.12) * uBurst * 0.45;
  vec3 pos = mix(destination, home, t);
  float sway = sin(uTime * 0.55 + aPhase * 6.28318);
  pos.x += sway * 0.02 * t;
  pos.z += cos(uTime * 0.42 + aPhase * 4.2) * 0.016 * t;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float starPulse = pow(0.5 + 0.5 * sin(uTime * (0.86 + aPhase * 0.9) + aPhase * 17.0), 4.0);
  float tw = mix(0.92, mix(0.55 + 0.45 * sin(uTime * 2.3 + aPhase * 6.28318), 0.74 + starPulse * 0.26, uAurora), uTwinkle);
  float size = mix(1.0, 0.76 + 0.44 * aPhase * aPhase, release);
  gl_PointSize = clamp(aSize * size * tw * uPixelRatio * (260.0 / max(0.18, -mv.z)), 1.0, 42.0);
  vColor = aColor;
  vAlpha = tw * mix(0.39, 1.0, arrival);
  vSpread = release;
  float scatterSparkle = release * smoothstep(0.58, 0.98, aPhase) * (0.35 + 0.65 * starPulse);
  vGlint = max(smoothstep(0.18, 0.27, aSize) * (0.28 + starPulse * 0.72), scatterSparkle);
}
`;

export const pointFragment = /* glsl */ `
uniform float uGold;
uniform float uAurora;
varying vec3 vColor;
varying float vAlpha;
varying float vSpread;
varying float vGlint;
void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r2 = dot(p, p);
  if (r2 > 0.25) discard;
  float d = r2 * 4.0;
  float core = exp(-d * 5.2);
  float aura = exp(-d * 2.8) * (1.0 - smoothstep(0.68, 1.0, d));
  vec3 scattered = vColor * (0.63 * core + 0.24 * aura);
  float scatteredAlpha = (0.62 * core + 0.30 * aura) * vAlpha;
  if (uAurora > 0.5) {
    float edge = 1.0 - smoothstep(0.57, 1.0, d);
    float soft = exp(-d * 1.95) * edge;
    float pin = exp(-d * 6.0);
    float rays = dot(exp(-abs(p) * vec2(30.0, 34.0)), vec2(0.55, 0.45)) * soft * vGlint;
    float scatterLift = mix(1.0, 1.14, vSpread);
    vec3 light = vColor * (0.26 * soft + 0.90 * pin + 0.48 * rays) * scatterLift;
    float diffuse = (0.72 * pin + 0.26 * soft + 0.34 * rays) * edge;
    gl_FragColor = vec4(light, diffuse * vAlpha * mix(1.0, 0.88 + 0.18 * vGlint, vSpread));
    #include <colorspace_fragment>
    return;
  }
  if (uGold > 0.5) {
    float ornament = step(vColor.g, vColor.r * 0.095);
    float body = 1.0 - smoothstep(0.16, 0.66, d);
    vec2 light = (p + vec2(0.13, 0.12)) * 2.0;
    float reflection = exp(-dot(light, light) * 7.5) * body;
    float halo = exp(-d * 3.3) * (1.0 - smoothstep(0.7, 1.0, d));
    float intensity = mix(vAlpha, max(0.62, vAlpha), ornament);
    vec3 color = vColor * (0.49 * body + 0.36 * halo + 0.75 * reflection);
    color += reflection * ornament * vec3(0.22, 0.12, 0.06);
    gl_FragColor = mix(vec4(color, (0.82 * body + 0.19 * halo) * intensity), vec4(scattered, scatteredAlpha), vSpread);
    return;
  }
  core = exp(-d * 3.6);
  float halo = exp(-d * 1.7);
  float alpha = (core * 0.82 + halo * 0.28) * vAlpha;
  vec3 color = vColor * (core * 0.95 + halo * 0.28);
  gl_FragColor = mix(vec4(color, alpha), vec4(scattered, scatteredAlpha), vSpread);
}
`;

export const dustVertex = /* glsl */ `
attribute float aPhase;
attribute float aSize;
attribute vec3 aColor;
uniform float uTime;
uniform float uPixelRatio;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec3 pos = position;
  pos.y = mod(pos.y + 3.0 - uTime * (0.06 + aPhase * 0.1), 6.2) - 3.1;
  pos.x += sin(uTime * 0.12 + aPhase * 6.28318) * 0.18;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uPixelRatio * (200.0 / max(0.2, -mv.z)), 1.0, 22.0);
  vColor = aColor;
  vAlpha = 0.35 + 0.25 * sin(uTime * 0.7 + aPhase * 6.28318);
}
`;

export const dustFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r2 = dot(p, p);
  if (r2 > 0.25) discard;
  float glow = exp(-r2 * 10.0);
  gl_FragColor = vec4(vColor * glow, glow * vAlpha);
}
`;
