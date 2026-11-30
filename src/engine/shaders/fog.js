/**
 * Height-layered fog + colour grading, installed over three's built-in shader chunks so that EVERY
 * material (Lambert, Standard, Points, custom ShaderMaterial that includes the fog chunks) shares them.
 * Fog density falls off exponentially with height: dense in the valley, thin on the ridges. The optical
 * depth is integrated analytically along the view ray. Fog is tinted toward the sun when looking at it.
 *
 * Uniforms (see shared.js): uFogH = (density at baseHeight, heightFalloff, baseHeight, haze),
 * uFogSun = (sun direction xyz, scatter amount), uFogSunColor (display space).
 */
export const FOG_CHUNKS = {
  fog_pars_vertex: /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif
`,
  fog_vertex: /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = mvPosition.xyz * mat3( viewMatrix ) + cameraPosition;
#endif
`,
  fog_pars_fragment: /* glsl */ `
uniform float uTopoMix; // topo mode blend (topo.js): fog fades out as the map takes over
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  uniform vec4 uFogH;
  uniform vec4 uFogSun;
  uniform vec3 uFogSunColor;
  float atmoFogAmount( vec3 wp ) {
    vec3 d = wp - cameraPosition;
    float dist = length( d );
    float k = max( uFogH.y, 1e-4 );
    float hc = cameraPosition.y - uFogH.z;
    float kd = clamp( k * d.y, -12.0, 12.0 );
    float f = abs( kd ) < 1e-3 ? 1.0 : ( 1.0 - exp( -kd ) ) / kd;
    float avg = exp( -clamp( k * hc, -12.0, 12.0 ) ) * f;
    float od = ( uFogH.x * avg + uFogH.w ) * dist;
    // seen from high above (the map dive) the haze thins out instead of washing the ground to grey
    float aerial = mix( 1.0, 0.3, smoothstep( 12.0, 70.0, hc ) );
    return ( 1.0 - exp( -od ) ) * aerial * ( 1.0 - uTopoMix ) * ( 1.0 - uTopoMix ); // fog leaves quickly: no milky mid-dive
  }
  vec3 atmoFogColor( vec3 wp ) {
    vec3 v = normalize( wp - cameraPosition );
    float s = pow( max( dot( v, uFogSun.xyz ), 0.0 ), 4.0 );
    return mix( fogColor, uFogSunColor, clamp( uFogSun.w * s, 0.0, 1.0 ) );
  }
#endif
`,
  fog_fragment: /* glsl */ `
#ifdef USE_FOG
  gl_FragColor.rgb = mix( gl_FragColor.rgb, atmoFogColor( vFogWorld ), atmoFogAmount( vFogWorld ) );
#endif
`,
  // Colour grading is appended to the tone-mapping chunks (runs after ACES, before sRGB conversion).
  tonemapping_pars_fragment_extra: /* glsl */ `
uniform vec4 uGrade;      // x saturation, y contrast (1 = neutral, <1 softer)
uniform vec3 uGradeTint;  // multiplicative tint (warm highlights)
uniform vec3 uGradeLift;  // additive tint that fills the shadows (soft contrast)
vec3 atmoGrade( vec3 c ) {
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c = mix( vec3( l ), c, uGrade.x );
  c = mix( vec3( 0.4 ), c, uGrade.y );
  c *= uGradeTint;
  c += uGradeLift * ( 1.0 - clamp( c, 0.0, 1.0 ) );
  return c;
}
`,
  tonemapping_fragment: /* glsl */ `
#if defined( TONE_MAPPING )
  gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
  gl_FragColor.rgb = atmoGrade( gl_FragColor.rgb );
#endif
`,
};
