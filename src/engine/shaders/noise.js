/** GLSL value-noise helpers shared by all atmosphere shaders (prefix `atmo`). */
export const NOISE_GLSL = /* glsl */ `
float atmoHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float atmoNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = atmoHash(i), b = atmoHash(i + vec2(1.0, 0.0));
  float c = atmoHash(i + vec2(0.0, 1.0)), d = atmoHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float atmoFbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * atmoNoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
`;
