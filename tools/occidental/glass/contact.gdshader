shader_type spatial;
render_mode blend_mix, specular_disabled, depth_draw_never, depth_test_disabled, cull_back, fog_disabled;

uniform bool bottle;
uniform bool projected = true;
uniform vec3 incident;
uniform vec3 source;
varying vec2 pos;
void vertex(){ pos=VERTEX.xz; }

// Thin receiver for a level tabletop. The dominant incident direction comes
// from the upper-hemisphere integral of the saloon, in world space.
void fragment(){
    vec3 d=transpose(mat3(MODEL_MATRIX))*source;
    vec2 away=-d.xz/max(.0001,length(d.xz));
    float r=bottle?.038:.025;
    vec2 q=vec2(dot(pos,away),dot(pos,vec2(-away.y,away.x)))/r;
    float dist=length(q);
    float slope=clamp(length(d.xz)/max(.12,d.y),.25,2.);
    float along=slope*(bottle?1.25:.94);
    float shade=length(vec2((q.x-along)/(1.+along),q.y));
    float umbra=(1.-smoothstep(.52,1.2,shade))*(bottle?.62:.43);
    float contact=(1.-smoothstep(.93,1.09,dist))*.66+.22*(1.-smoothstep(.92,1.58,dist));
    float shadow=1.-(1.-contact)*(1.-umbra);
    float y=abs(q.y);
    // A finite-width cusp and two folds approximate the focused light
    // below a curved vessel. Limit the lobe to the far side of the foot.
    float x=q.x-(1.+.65*slope);
    float tail=exp(-3.1*x*x-2.7*q.y*q.y);
    float band=exp(-33.*pow(abs(x+.72*q.y*q.y),2.));
    float folds=exp(-36.*pow(abs(y-.43*pow(max(0.,-x),1.5)),2.));
    float loss=bottle?.32:1.;
    float lit=projected?loss*smoothstep(.94,1.21,dist)*tail*(.14+.75*band+.63*folds):0.;
    vec3 light=incident*vec3(1.,.40,.055)*lit*1.8;
    float opacity=clamp(shadow+lit*.13,0.,1.);
    ALBEDO=vec3(0.);
    EMISSION=light/max(.001,opacity);
    ALPHA=opacity;
}
