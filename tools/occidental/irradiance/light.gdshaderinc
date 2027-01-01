// Sample two adjacent slices. Clamp to texel centres so filtering cannot
// cross to a different Z slice or field. Invalid probes have zero weight.
uniform sampler2D daylight_grid : filter_linear, repeat_disable;
uniform mat4 building_from_world;
uniform mat4 counter_from_world;
uniform vec3 daylight_weights;

vec4 field_slice(vec3 cell, float layer) {
    float z0=floor(cell.z);
    vec2 uv=(cell.xy+vec2(.5,.5+20.*z0+880.*layer))/vec2(26.,3520.);
    return mix(textureLod(daylight_grid,uv,0.),
               textureLod(daylight_grid,uv+vec2(0.,20./3520.),0.),fract(cell.z));
}

// Approximate an area light by a cone around its measured first moment.
// A receiver near an upright vessel sees its projected angular width.
float vessel(vec3 pos,vec3 dir,vec2 centre,float radius,float height,float spread) {
    vec2 delta=centre-pos.xz;
    float d=dot(delta,dir.xz)/max(.001,dot(dir.xz,dir.xz));
    float cone=spread*max(d,.0)+.002;
    float side=length(delta-dir.xz*max(d,0.));
    float above=pos.y+dir.y*max(d,0.);
    float along=smoothstep(-radius*.3,radius*.6,d);
    return along*(1.-smoothstep(radius-cone,radius+cone,side))*
        (1.-smoothstep(height-cone,height+cone,above));
}

vec3 irradiance(vec3 position_world,vec3 normal_world,float wood) {
    vec3 pos=(building_from_world*vec4(position_world,1.)).xyz;
    vec3 n=normalize(mat3(building_from_world)*normal_world);
    vec3 cell=clamp((pos+.12*n)*2.-.5,vec3(0.),vec3(25.,19.,42.999));
    vec4 sky=field_slice(cell,0.);
    vec3 bounce=field_slice(cell,1.).rgb;
    vec4 sm=field_slice(cell,2.);
    vec4 bm=field_slice(cell,3.);
    vec3 ds=sm.xyz/max(.0001,sm.w);
    vec3 db=bm.xyz/max(.0001,bm.w);
    vec2 cosine=clamp(1.+1.65*vec2(dot(n,ds),dot(n,db)),vec2(.08),vec2(2.65));
    vec2 vis=vec2(1.);
    if(wood>.5 && daylight_weights.z>0.){
        vec3 local=(counter_from_world*vec4(position_world,1.)).xyz;
        vec3 keydir=normalize(ds+vec3(0.,.045,0.));
        vec3 filldir=normalize(db+vec3(0.,.07,0.));
        float near_bottle=1.-smoothstep(.04,.103,length(local.xz));
        float near_glass=1.-smoothstep(.026,.058,length(local.xz-vec2(.132,-.124)));
        vis.x*=1.-.88*vessel(local,keydir,vec2(0.),.041,.182,.24);
        vis.x*=1.-.42*vessel(local,keydir,vec2(.132,-.124),.029,.063,.19);
        vis.y*=1.-.55*vessel(local,filldir,vec2(0.),.041,.182,.51);
        vis.y*=1.-.23*vessel(local,filldir,vec2(.132,-.124),.029,.063,.45);
        vis*=1.-max(near_bottle*.58,near_glass*.28);
    }
    vec2 level=daylight_weights.xy*cosine*vis;
    return (sky.rgb*level.x+bounce*level.y)*smoothstep(.04,.65,sky.a)/max(.25,sky.a);
}
