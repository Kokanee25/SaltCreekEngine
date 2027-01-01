shader_type spatial;
// The liquid draws first. The front wall then supplies the focus depth,
// keeping the rim sharp even against a distant out-of-focus background.
render_mode cull_back, depth_draw_always, diffuse_burley, specular_schlick_ggx;

uniform sampler2D background : hint_screen_texture, filter_linear_mipmap, repeat_disable;
uniform bool liquid = false;
uniform bool bottle = false;
varying vec3 point;

void vertex() {
    point = VERTEX;
}

// Approximate long window and lamp reflections. These soft shapes are
// lighting proxies in prop space, not traced geometry or a reflection map.
float pane(vec3 ray, float angle, float width, float top) {
    vec2 d = vec2(cos(angle),sin(angle));
    float u = abs(dot(ray.xz,vec2(-d.y,d.x)));
    float v = abs(ray.y-top);
    return smoothstep(.6,.9,dot(ray.xz,d)) * (1.-smoothstep(width,width+.021,u))
         * (1.-smoothstep(.25,.31,v));
}

void fragment() {
    vec3 N = normalize(NORMAL);
    vec3 V = normalize(VIEW);
    vec3 ray = normalize(transpose(mat3(VIEW_MATRIX*MODEL_MATRIX))*reflect(-V,N));
    float facing = clamp(dot(N,V),0.,1.);
    float fresnel = .042 + .958*pow(1.-facing,5.);
    vec2 dx = N.xy * vec2(1.,-1.) * vec2(VIEWPORT_SIZE.y/VIEWPORT_SIZE.x,1.);
    float size = bottle ? .0415 : .029;
    float path = size * 2. * max(.08,facing);
    float lens = size / max(.16,-VERTEX.z);
    vec2 uv = SCREEN_UV - dx*lens*(liquid ? .46 : .24);
    vec3 behind = textureLod(background,clamp(uv,vec2(.002),vec2(.998)),.75).rgb;
    float key = pane(ray,-.92,.052,.17) + .47*pane(ray,-1.10,.023,.17);
    float fill = pane(ray,1.42,.085,.22);
    float warm = pane(ray,-2.47,.044,.12) + pane(ray,2.57,.032,.16);
    vec3 glint = vec3(.81,.9,1.)*(key+fill*.60) + vec3(1.,.58,.24)*warm*.5;
    vec3 local_n = normalize(transpose(mat3(VIEW_MATRIX*MODEL_MATRIX))*N);
    float across = dot(point.xz,vec2(.58,-.81))/size;
    float arc = length(point.xz)/size;
    float sheen = pow(max(0.,dot(ray,normalize(vec3(.14,.23,-1.)))),10.);
    vec3 soft = vec3(.064,.085,.12)*sheen + vec3(.16,.075,.027)*pow(max(ray.z,0.),6.);
    float foot = 1.-smoothstep(.003,.012,point.y);
    if(liquid) {
        // Beer-Lambert approximation over a chord of the vessel.
        vec3 transmit = exp(-vec3(23.,74.,166.)*max(path,.03));
        float edge = (1.-smoothstep(0.,.002,abs(point.y-(bottle ? .14 : .031)))) * smoothstep(.78,.94,arc);
        float caustic = pow(max(0.,1.-abs(across+.49)*1.7),2.) * (1.-smoothstep(.009,.024,point.y));
        vec3 amber = behind*transmit + vec3(.125,.027,.002)*exp(-27.*path)*(.85+.55*across);
        ALBEDO = vec3(.012,.0024,.00025);
        EMISSION = amber + glint*(.046+.10*fresnel) + vec3(.28,.068,.004)*(edge*.49+caustic)
                 + max(local_n.y,0.)*vec3(.018,.011,.005)*(1.-across);
        ROUGHNESS = .085;
        SPECULAR = .32;
        ALPHA = .98;
    } else {
        vec3 dye = bottle ? vec3(.15,.057,.014) : vec3(.79,.92,.88);
        float rim = 1.-smoothstep(.0004,.002,abs(point.y-(bottle ? .272 : .0625)));
        vec3 tint = mix(dye,dye*dye,foot);
        ALBEDO = tint*.004;
        EMISSION = behind*tint*(1.-fresnel) + glint*(.22+1.3*fresnel)
            + soft*(.48+fresnel)+vec3(.037,.032,.023)*rim+vec3(.009,.007,.005)*foot;
        ROUGHNESS = bottle ? .135 : .074;
        SPECULAR = .38;
        ALPHA = clamp((bottle ? .82 : .19)+.72*fresnel+.23*foot+.31*rim,.1,.98);
    }
}
