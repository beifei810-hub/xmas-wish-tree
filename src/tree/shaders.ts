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
uniform vec3 uCenter;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float t = uForm * uForm * (3.0 - 2.0 * uForm);
  vec3 home = position + (position - uCenter) * uPulse * sin(uTime * 2.0);
  vec3 pos = mix(aScatter, home, t);
  float sway = sin(uTime * 0.55 + aPhase * 6.28318);
  pos.x += sway * 0.02 * t;
  pos.z += cos(uTime * 0.42 + aPhase * 4.2) * 0.016 * t;
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float tw = mix(0.92, 0.55 + 0.45 * sin(uTime * 2.3 + aPhase * 6.28318), uTwinkle);
  gl_PointSize = clamp(aSize * tw * uPixelRatio * (260.0 / max(0.18, -mv.z)), 1.0, 40.0);
  vColor = aColor;
  vAlpha = tw;
}
`;

export const pointFragment = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  float r2 = dot(p, p);
  if (r2 > 0.25) discard;
  float d = r2 * 4.0;
  float core = exp(-d * 3.6);
  float halo = exp(-d * 1.7);
  float alpha = (core * 0.82 + halo * 0.28) * vAlpha;
  vec3 color = vColor * (core * 0.95 + halo * 0.28);
  gl_FragColor = vec4(color, alpha);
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
