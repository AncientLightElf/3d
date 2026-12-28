/** Analytic sky with sun, procedural clouds and stars. Requires WORLD_GLSL. */
export const SKY_GLSL = /* glsl */ `
vec3 skyGradient(vec3 d) {
  float y = max(d.y, 0.0), mu = max(dot(d, uSunDir), 0.0);
  vec3 c = mix(uHorizonColor, uSkyColor, 1.0 - exp(-y * 3.4));
  c = mix(c, uSkyColor * 0.72, smoothstep(0.35, 1.0, y) * 0.6);
  return c + uSunColor * (0.060 * pow(mu, 5.0) + 0.16 * pow(mu, 48.0)) * (1.0 - uNight * 0.7);
}
float cloudShape(vec2 q) {
  vec2 w = uTime * vec2(0.0011, 0.0006);
  float a = texture2D(uNoise, q * 0.045 + w).r, b = texture2D(uNoise, q * 0.13 + w * 1.7).g, c = texture2D(uNoise, q * 0.41 - w * 2.0).b, d = texture2D(uNoise, q * 1.1 + w).a;
  return a * 0.56 + b * 0.25 + c * 0.13 + d * 0.06;
}
vec3 skyWithClouds(vec3 d) {
  vec3 c = skyGradient(d);
  if (d.y > 0.004) {
    vec2 q = d.xz / (d.y + 0.11) * 2.3;
    float n = cloudShape(q), m = smoothstep(0.51, 0.74, n);
    float lit = clamp(0.62 + (n - cloudShape(q + uSunDir.xz * 0.32)) * 4.2, 0.0, 1.3), mu = max(dot(d, uSunDir), 0.0);
    vec3 cc = mix(uSkyColor * 0.55 + uHorizonColor * 0.32, uSunColor * 0.50 + uHorizonColor * 0.50, lit) + uSunColor * pow(mu, 14.0) * (1.0 - m) * 0.55;
    c = mix(c, cc, m * smoothstep(0.0, 0.16, d.y) * 0.92);
  }
  return c;
}
float starField(vec3 d) {
  vec3 p = d * 190.0, i = floor(p), f = fract(p) - 0.5; float h = fract(sin(dot(i, vec3(127.1, 311.7, 74.7))) * 43758.5);
  return step(0.9965, h) * smoothstep(0.30, 0.0, length(f)) * (0.6 + 0.4 * sin(uTime * 3.0 + h * 900.0));
}
`;

export const SKY_FRAGMENT = /* glsl */ `
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir), c = skyWithClouds(d); float mu = dot(d, uSunDir);
  #ifndef ENV
    float cover = d.y > 0.0 ? smoothstep(0.51, 0.74, cloudShape(d.xz / (d.y + 0.11) * 2.3)) : 1.0;
    c += uSunColor * (1.0 - cover * 0.9) * (smoothstep(0.99985, 0.99996, mu) * 26.0 + pow(max(mu, 0.0), 900.0) * 1.3);
    c += vec3(0.75, 0.85, 1.0) * starField(d) * uNight * (1.0 - cover) * smoothstep(0.02, 0.25, d.y);
  #else
    if (d.y < 0.0) c = mix(uHorizonColor * 0.62, vec3(0.13, 0.15, 0.085) * (uSunColor * 0.30 + uSkyColor), smoothstep(0.0, -0.22, d.y));
  #endif
  gl_FragColor = vec4(c, 1.0);
}`;

/** Half-resolution single-scattering ray march: valley mist, layered banks, cloud sea and haze with mountain light shafts. */
export const FOG_FRAGMENT = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uProjInv, uCamWorld; uniform vec3 uCam; uniform vec2 uNearFar;
varying vec2 vUv;
float density(vec3 p) {
  float n = texture2D(uNoise, p.xz * 0.00115 + uTime * vec2(0.0010, 0.0005) + p.y * 0.0011).r, m = texture2D(uNoise, p.xz * 0.0052 - uTime * vec2(0.0016, -0.0007) + p.y * 0.006).g, q = n * 0.65 + m * 0.35;
  float d = 0.000115 * exp(-max(p.y - 40.0, 0.0) / 520.0);
  d += 0.0026 * uMist * exp(-max(p.y - 42.0, 0.0) / 17.0) * smoothstep(0.34, 0.72, q);
  float far = smoothstep(260.0, 900.0, distance(p.xz, uCam.xz));
  d += 0.0044 * uMist * far * smoothstep(0.52, 0.74, q) * exp(-pow((p.y - 150.0 - n * 90.0) / 46.0, 2.0));
  d += 0.0030 * uMist * far * smoothstep(0.56, 0.78, q) * exp(-pow((p.y - 330.0 - m * 90.0) / 40.0, 2.0));
  d += 0.016 * smoothstep(-10.0, -95.0, p.y - q * 90.0);
  d *= 1.0 - uCave * 0.85; d += 0.0055 * uHell * exp(-max(p.y - uLava.w, 0.0) / 34.0) * (0.35 + q);
  return d;
}
float hg(float c, float g) { float k = 1.0 + g * g - 2.0 * g * c; return (1.0 - g * g) / (12.566 * k * sqrt(k)); }
void main() {
  float z = texture2D(tDepth, vUv).r; vec4 v = uProjInv * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); v.xyz /= v.w;
  float dist = z >= 1.0 ? 9000.0 : length(v.xyz); vec3 dir = normalize((uCamWorld * vec4(normalize(v.xyz), 0.0)).xyz);
  if (z >= 1.0 && dir.y > 0.0) dist = min(dist, 1400.0 / max(dir.y, 0.12));
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), T = 1.0, mu = dot(dir, uSunDir);
  vec3 S = vec3(0.0), sunL = uSunColor * (hg(mu, 0.72) * 2.6 + hg(mu, 0.15) * 4.2), amb = mix(uHorizonColor, uSkyColor, 0.42) * 0.98; float prev = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float t = (float(i) + 1.0) / float(STEPS); float e = dist * t * t; float ds = e - prev; vec3 p = uCam + dir * (prev + ds * jit); prev = e;
    float k = density(p) * ds, a = 1.0 - exp(-k); float vis = terrainSun(p) * mix(0.55, 1.0, cloudSun(p));
    S += T * a * (sunL * vis + amb * mix(0.72, 1.0, smoothstep(20.0, 400.0, p.y))); T *= 1.0 - a;
    if (T < 0.004) break;
  }
  gl_FragColor = vec4(S * vec3(0.90, 1.0, 1.12), T);
}`;
