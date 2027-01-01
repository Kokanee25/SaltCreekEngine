shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx;

// Use the room's own furniture scan on the batched prop timber. These
// meshes span multiple objects, so project in batch space with no camera
// dependence. Veneer grain follows U. On uprights run it along local Y.
uniform sampler2D oak : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D finish : filter_linear_mipmap_anisotropic, repeat_enable;
uniform vec3 stain = vec3(0.067, 0.028, 0.013);
varying vec3 pos;
varying vec3 face;

void vertex() {
    pos = VERTEX;
    face = NORMAL;
}

void fragment() {
    vec3 n = abs(normalize(face));
    vec2 uv = n.y > max(n.x,n.z) ? pos.xz : (n.x > n.z ? pos.yz : pos.yx);
    uv /= vec2(1.12, 0.85);
    vec3 grain = texture(oak,uv,-0.65).rgb;
    vec3 average = textureLod(oak,uv,9.0).rgb;
    vec3 variation = clamp((grain + 0.008) / (average + 0.008), vec3(0.32), vec3(2.25));
    // Broad patches of worn stain follow the same scan at a second scale.
    // Stop the high contrast grain from reading as a repeated pinstripe.
    vec3 wear = texture(oak,uv.yx * 0.43 + vec2(0.32,0.79)).rgb;
    float rubbed = smoothstep(0.75,1.28,(wear.g+0.012)/(average.g+0.012));
    float pores = texture(finish,uv).r;
    ALBEDO = stain * pow(variation,vec3(1.85)) * mix(0.62,1.55,rubbed);
    ROUGHNESS = 0.33 + 0.30 * pores + 0.12 * rubbed;
    SPECULAR = 0.32;
    CLEARCOAT = 0.12 * (1.0-rubbed);
    CLEARCOAT_ROUGHNESS = 0.38 + 0.3 * pores;
}
