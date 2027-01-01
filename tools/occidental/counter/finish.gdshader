shader_type spatial;
render_mode cull_back, specular_disabled, diffuse_burley;

uniform sampler2D grain : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D pores : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D gloss : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D marks : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2DArray room : filter_linear_mipmap, repeat_disable;
uniform sampler2D mirror : filter_linear, repeat_disable;
uniform bool reflected = true;
uniform bool wear = true;
uniform bool polished = true;
uniform vec3 flux;
uniform vec2 limits;
varying vec3 p;
varying vec3 geom;

void vertex(){
    p=VERTEX;
    geom=NORMAL;
}

// Sample the same world directions as Glass 02. Mip level approximates
// prefiltered radiance. No painted highlights on the boards.
vec3 ambient(vec3 d, float blur) {
    vec3 a=abs(d);
    float major=max(max(a.x,a.y),a.z);
    vec3 w=smoothstep(vec3(.81*major),vec3(major),a);
    w/=w.x+w.y+w.z;
    vec3 c=vec3(0.);
    if(w.x>0.){
        vec2 plane_uv=vec2(sign(d.x)*d.z,-d.y)/a.x;
        c+=textureLod(room,vec3(.5+.5*plane_uv,d.x>0.?0.:1.),blur).rgb*w.x;
    }
    if(w.y>0.){
        vec2 plane_uv=vec2(sign(d.y)*d.x,-d.z)/a.y;
        c+=textureLod(room,vec3(.5+.5*plane_uv,d.y>0.?2.:3.),blur).rgb*w.y;
    }
    if(w.z>0.){
        vec2 plane_uv=vec2(-sign(d.z)*d.x,-d.y)/a.z;
        c+=textureLod(room,vec3(.5+.5*plane_uv,d.z>0.?4.:5.),blur).rgb*w.z;
    }
    return c;
}

// Premultiplied colour and coverage travel through the same filter.
// The elongated footprint softens the image down the line of sight.
vec4 objects(vec2 uv,vec2 cone){
    vec4 col=texture(mirror,uv)*.24;
    for(int i=0;i<8;i++){
        float a=2.399963*float(i);
        vec2 offset=vec2(cos(a),sin(a))*sqrt((float(i)+.5)/8.);
        col+=texture(mirror,uv+cone*offset)*.095;
    }
    return col;
}

void fragment(){
    vec2 pos=p.xz;
    float edge=min(abs(p.x-limits.x),abs(p.x-limits.y));
    // Use the scan at two scales. The long grain follows the bar.
    float drift=.009*sin(5.2*pos.y+.9)+.004*sin(11.*pos.y+pos.x*17.);
    vec2 uv=vec2(pos.x-p.y*.88+drift,pos.y)/vec2(.55,1.16)+vec2(.325,.494);
    vec2 fine=vec2(uv.x+.24,uv.y)*vec2(3.71,2.47);
    vec3 oak=texture(grain,uv).rgb;
    vec3 fibre=texture(grain,fine).rgb;
    float rough=texture(gloss,uv).r;
    vec2 normal_wood=texture(pores,uv).rg*2.-1.;
    vec2 field=(pos+vec2(.32,.768))/vec2(.768,1.536);
    float region=floor(field.y)+floor(field.x)*4.;
    field.x+=.317*region;
    vec4 data=texture(marks,field);
    float cuts=wear?data.b:0.;
    float stain=wear?(data.a*255.-128.)/127.:0.;
    if(abs(region)>.1){stain=-.5*abs(stain);}
    float wet=max(stain,0.);
    float blush=max(-stain,0.);
    float lip=1.-smoothstep(.0,.033,edge);
    float touch=1.-smoothstep(.0,.145,edge);
    float patina=wear?clamp(lip*(.46+.64*rough)+cuts*.66+.11*touch,0.,1.):0.;
    // A dark stain below amber varnish. High-contact areas expose paler oak.
    vec3 grain_color=oak*.71+fibre*.29;
    vec3 wood=grain_color*vec3(1.32,1.93,2.0)+vec3(.035,.016,.006);
    wood+=grain_color.r*vec3(.07,.21,.095);
    wood=mix(wood,wood*vec3(1.5,1.74,1.75)+vec3(.066,.043,.017),patina);
    wood*=1.-wet*.59;
    wood+=vec3(.12,.091,.051)*blush;
    // Cuts change the shape as well as the roughness of the coat.
    vec2 slope=normal_wood*vec2(.21,.14)+.055*(texture(pores,fine).rg*2.-1.);
    slope*=1.-.65*wet;
    if(wear){slope+=(data.rg*255.-128.)/540.*.56;}
    vec3 ns=normalize(geom+vec3(slope.x,0.,-slope.y));
    mat3 basis=mat3(MODEL_MATRIX);
    NORMAL=normalize(mat3(VIEW_MATRIX)*basis*ns);
    vec3 R=mat3(INV_VIEW_MATRIX)*reflect(-VIEW,NORMAL);
    float nv=clamp(dot(NORMAL,VIEW),0.,1.);
    float surface=clamp(.135+.22*rough+.18*patina+.22*blush-.21*wet-.061*touch,.062,.61);
    float fresnel=.041+.959*pow(1.-nv,5.);
    float sheen=polished?fresnel*(1.-surface)*.87:0.;
    // Broad return under the polished layer. Saturate the very brightest
    // sources gradually so a window does not erase the fibre pattern.
    vec3 light=.78*ambient(R,1.45+surface*9.)+.22*ambient(R,5.6);
    light/=1.+1.75*light;
    light*=vec3(1.04,.98,.91)*(.84+rough*.31);
    if(reflected && polished && geom.y>.98){
        vec2 coord=vec2(SCREEN_UV.x,1.-SCREEN_UV.y);
        // Project the surface perturbation into the reflected camera.
        vec2 bend=(mat3(VIEW_MATRIX)*basis*vec3(slope.x,0.,-slope.y)).xy;
        coord+=bend*vec2(.19,.33);
        vec2 radius=vec2(.018,.048)*surface;
        vec4 image=objects(coord,radius);
        light=light*(1.-image.a)+image.rgb;
    }
    ALBEDO=wood*(1.-sheen);
    ROUGHNESS=surface;
    EMISSION=wood*flux*3.05+light*sheen*1.4;
}
