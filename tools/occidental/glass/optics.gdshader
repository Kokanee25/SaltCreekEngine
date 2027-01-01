shader_type spatial;
render_mode cull_back, depth_draw_always, specular_disabled, fog_disabled;

uniform sampler2D background : hint_screen_texture, filter_linear_mipmap, repeat_disable;
uniform sampler2DArray room : filter_linear_mipmap, repeat_disable;
uniform bool bottle;
uniform bool liquid;
uniform bool reflections = true;
uniform bool absorption = true;
uniform vec3 source;
uniform vec3 incident;
uniform float response = 3.;

varying vec3 point;
void vertex() { point=VERTEX; }

// Faces use Godot camera bases from optics.gd, with world +Z up at the poles.
// The camera and the object can rotate independently of the environment.
vec3 lookup(vec3 d, float blur) {
    vec3 a=abs(d);
    vec2 p;
    float face;
    if(a.x>=max(a.y,a.z)){
        face=d.x>0.?0.:1.;
        p=vec2(sign(d.x)*d.z,-d.y)/max(a.x,.0001);
    }else if(a.y>=a.z){
        face=d.y>0.?2.:3.;
        p=vec2(sign(d.y)*d.x,-d.z)/a.y;
    }else{
        face=d.z>0.?4.:5.;
        p=vec2(-sign(d.z)*d.x,-d.y)/a.z;
    }
    return textureLod(room,vec3(.5+.5*p,face),blur).rgb*response;
}

float fifth(float f) {float q=f*f;return q*q*f;}
float fresnel(float ndv,float f0) {return f0+(1.-f0)*fifth(1.-clamp(ndv,0.,1.));}

// Second intersection of a refracted ray with a finite cylinder, in metres.
// The nearer end cap limits the length on views down into a shallow pour.
vec2 exit_interval(vec3 p,vec3 w,float r,float lo,float hi) {
    float b=dot(p.xz,w.xz);
    float a=max(.00001,dot(w.xz,w.xz));
    float c=min(0.,dot(p.xz,p.xz)-r*r);
    float side=(-b+sqrt(max(b*b-a*c,0.)))/a;
    float cap=w.y<0.?(lo-p.y)/min(-.0001,w.y):(hi-p.y)/max(.0001,w.y);
    return vec2(max(.0001,min(side,cap)),step(cap,side));
}

vec3 screen_at(vec3 pos,mat4 proj,vec3 fallback,float blur) {
    vec4 clip=proj*vec4(pos,1.);
    vec2 uv=clip.xy/max(.001,clip.w)*.5+.5;
    vec2 edge=smoothstep(vec2(.005),vec2(.055),min(uv,1.-uv));
    return mix(fallback,textureLod(background,clamp(uv,vec2(.001),vec2(.999)),blur).rgb,edge.x*edge.y);
}

void fragment(){
    mat3 obj=mat3(MODEL_MATRIX);
    mat3 world=mat3(INV_VIEW_MATRIX);
    vec3 N=normalize(world*NORMAL);
    vec3 V=normalize(world*VIEW);
    float ndv=max(.0,dot(N,V));
    vec3 R=reflect(-V,N);
    vec3 key=normalize(source+vec3(.0001));
    float f=fresnel(ndv,liquid?.024:.042);
    float blur=liquid?.9:1.38;
    vec3 mirror=reflections?lookup(R,blur):vec3(0.);
    vec3 through=refract(-V,N,liquid?1./1.36:1./1.51);
    vec3 w=transpose(obj)*through;
    vec3 local_n=transpose(obj)*N;
    float radial=length(point.xz);
    float foot=1.-smoothstep(.006,.011,point.y);
    float rim=1.-smoothstep(.0005,.0027,abs(point.y-(bottle?.272:.0624)));
    ALBEDO=vec3(0.);
    vec3 flux=incident*response;
    float grazing=1.-ndv;
    if(liquid){
        float hi=bottle?.140:.031;
        float lo=bottle?.010:.0089;
        float radius=bottle?.03822:.0269;
        vec2 segment=exit_interval(point,w,radius,lo,hi);
        float path=clamp(segment.x,.0001,.15);
        vec3 hit=point+w*path;
        vec3 side=normalize(vec3(hit.x,.00001,hit.z));
        vec3 exit_n=mix(side,vec3(0.,sign(w.y),0.),segment.y);
        vec3 into_air=refract(w,-exit_n,1.36);
        bool internal=dot(into_air,into_air)<.1;
        vec3 out_ray=internal?reflect(w,exit_n):into_air;
        vec3 bounce=lookup(obj*out_ray,1.4);
        vec3 back=screen_at(VERTEX+transpose(world)*obj*(hit-point+out_ray*.038),PROJECTION_MATRIX,bounce,.7);
        float top=smoothstep(.12,.85,local_n.y);
        float near_base=1.-smoothstep(lo,lo+.010,point.y);
        float ring=smoothstep(.87,1.,radial/radius)*smoothstep(hi-.0025,hi,point.y);
        vec3 transmit=absorption?exp(-vec3(16.,64.,161.)*path):vec3(1.);
        vec3 radiance=mix(back,bounce,internal?.80:.38);
        // The back wall catches a narrow, warm return below the meniscus.
        float focus=pow(max(0.,dot(obj*side,-key)),6.)*(1.-top);
        float backlight=pow(max(0.,dot(obj*out_ray,key)),8.);
        vec3 scatter=flux*(.20+.72*focus+1.4*backlight+.36*near_base);
        vec3 beer=(radiance+scatter)*transmit;
        if(absorption){
            beer+=flux*vec3(.24,.055,.005)*(1.-transmit)*(.7+focus);
        }
        vec3 spec=mirror*(f+.22*ring);
        EMISSION=beer*(1.-f)+spec;
        ALPHA=.994;
    }else{
        float thick=mix(bottle?.0032:.0022,.009,foot);
        float travel=thick/max(.24,-dot(through,N));
        vec3 radial_n=normalize(vec3(point.x,.000001,point.z));
        float distortion=length(local_n.xz-radial_n.xz);
        vec3 back=screen_at(VERTEX+transpose(world)*(through*travel*(1.9+1.8*distortion)),PROJECTION_MATRIX,lookup(through,1.),.5);
        vec3 tint=exp(-(bottle?vec3(59.,190.,380.):vec3(5.,1.4,3.5))*travel*2.);
        vec3 inner_ray=reflect(through,obj*radial_n);
        vec3 inner=reflections?lookup(inner_ray,2.0):vec3(0.);
        float return_f=fresnel(max(.0,-dot(through,N)),.042);
        float shape=clamp(foot*.73+rim*.78+distortion*.19,.0,1.);
        float body=clamp((bottle?.56:.12)+shape*.72+grazing*.25,.0,1.);
        vec3 base=mix(back,inner,shape*.48)*tint;
        float alpha=clamp(body+(1.-body)*f,.04,1.);
        vec3 spec=mirror*f+inner*tint*(return_f*.72+shape*.088);
        // Premultiply the reflection independently of the see-through wall.
        // The liquid is already in the target and is absent in the screen copy.
        EMISSION=(base*body*(1.-f)+spec)/alpha;
        ALPHA=alpha;
    }
}
