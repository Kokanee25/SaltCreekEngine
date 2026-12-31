// Private C ABI for the single-threaded benchmark. Links to Jolt Physics
// 5.5 (MIT, Jorrit Rouwe), using the Godot 4.7.2 patch set. See docs/CONTACTS.md.
#include <Jolt/Jolt.h>
#include <Jolt/Core/Factory.h>
#include <Jolt/Core/JobSystemSingleThreaded.h>
#include <Jolt/Core/TempAllocator.h>
#include <Jolt/RegisterTypes.h>
#include <Jolt/Physics/PhysicsSystem.h>
#include <Jolt/Physics/Collision/BroadPhase/BroadPhaseLayerInterfaceTable.h>
#include <Jolt/Physics/Collision/BroadPhase/ObjectVsBroadPhaseLayerFilterTable.h>
#include <Jolt/Physics/Collision/ObjectLayerPairFilterTable.h>
#include <Jolt/Physics/Collision/Shape/BoxShape.h>
#include <Jolt/Physics/Collision/Shape/HeightFieldShape.h>
#include <Jolt/Physics/Collision/Shape/ScaledShape.h>
#include <Jolt/Physics/Collision/Shape/CapsuleShape.h>
#include <Jolt/Physics/Collision/Shape/CylinderShape.h>
#include <Jolt/Physics/Body/BodyCreationSettings.h>
#include <vector>
#include <algorithm>
#include <cmath>

#ifdef _WIN32
#define API extern "C" __declspec(dllexport)
#else
#define API extern "C"
#endif

using namespace JPH;
namespace {
struct Pose {
    float p[3], q[4], velocity[3], spin[3];
    uint32_t asleep;
};
struct Box {
    Pose pose;
    float size[3], mass, friction, bounce;
};
static_assert(sizeof(Pose) == 56 && sizeof(Box) == 80);
Vec3 xyz(const float *v) { return Vec3(v[0],v[1],v[2]); }
void store(float *v, Vec3 x) { for (int i=0;i<3;++i) v[i]=x[i]; }

struct Runtime {
    JobSystemSingleThreaded jobs{2048};
    TempAllocatorImplWithMallocFallback scratch{16<<20};
    BroadPhaseLayerInterfaceTable layers{2,2};
    ObjectLayerPairFilterTable pairs{2};
    Runtime() {
        layers.MapObjectToBroadPhaseLayer(1,BroadPhaseLayer(1));
        pairs.EnableCollision(0,1);
        pairs.EnableCollision(1,1);
    }
};
Runtime *rt = nullptr;
constexpr float dt = 1.0f/60;

struct World {
    ObjectVsBroadPhaseLayerFilterTable filter{rt->layers,2,rt->pairs,2};
    PhysicsSystem sim;
    std::vector<BodyID> fixed, loose, removed;
    struct Disturbance { Vec3 point; float radius; };
    std::vector<Disturbance> wake;
    struct QuietZone { Vec3 point; float reach; uint32_t expires; };
    std::vector<QuietZone> recent;
    uint32_t step=0;
    void disturb(Vec3 at,float reach) {
        auto cell=[](Vec3 p){return Vec3(floorf(p.GetX()/4),floorf(p.GetY()/4),floorf(p.GetZ()/4));};
        for(auto &zone:recent){
            if(cell(zone.point)==cell(at)){
                zone.reach=std::max(reach,zone.reach+(at-zone.point).Length());
                zone.point=at;
                zone.expires=step+120;
                return;
            }
        }
        recent.push_back({at,reach,step+120});
    }
    BodyInterface &bodies() { return sim.GetBodyInterface(); }

    World() {
        sim.Init(12288, 0, 8192, 4096, rt->layers, filter, rt->pairs);
        PhysicsSettings s;
        s.mNumVelocitySteps=20;
        s.mNumPositionSteps=8;
        sim.SetPhysicsSettings(s);
        sim.SetGravity(Vec3::sZero());
        sim.SetCombineFriction([](const Body &a,const SubShapeID &,const Body &b,const SubShapeID &){
            return std::abs(std::min(a.GetFriction(),b.GetFriction()));
        });
        sim.SetCombineRestitution([](const Body &a,const SubShapeID &,const Body &b,const SubShapeID &){
            return std::clamp(a.GetRestitution()+b.GetRestitution(),0.f,1.f);
        });
    }

    bool add(const Box &box, uint32_t kind) {
        const bool dynamic=box.mass>0;
        const Pose &p=box.pose;
        Vec3 half=xyz(box.size)*0.5f;
        ShapeRefC shape;
        if (kind==3) {
            float radius=std::min(0.04f,0.08f*half.ReduceMin());
            shape=new BoxShape(half,radius);
        } else if (kind==4) {
            shape=new CapsuleShape(half.GetY()-box.size[0],box.size[0]);
        } else if (kind==5) {
            shape=new CylinderShape(half.GetY(),box.size[0],std::min(0.04f,box.size[0]*0.08f));
        } else return false;
        Quat rotation(p.q[0],p.q[1],p.q[2],p.q[3]);
        BodyCreationSettings settings(shape, xyz(p.p), rotation.Normalized(),
            dynamic ? EMotionType::Dynamic : EMotionType::Static, dynamic ? 1 : 0);
        settings.mEnhancedInternalEdgeRemoval=true;
        settings.mUseManifoldReduction=!dynamic;
        settings.mFriction=box.friction;
        settings.mRestitution=box.bounce;
        if (dynamic) {
            settings.mMotionQuality=EMotionQuality::LinearCast;
            settings.mLinearVelocity=xyz(p.velocity);
            settings.mAngularVelocity=xyz(p.spin);
            settings.mOverrideMassProperties=EOverrideMassProperties::CalculateInertia;
            settings.mMassPropertiesOverride.mMass=box.mass;
            settings.mLinearDamping=0;
            settings.mAngularDamping=0;
        }
        BodyID id=bodies().CreateAndAddBody(settings,dynamic?EActivation::Activate:EActivation::DontActivate);
        if (id.IsInvalid()) return false;
        (dynamic?loose:fixed).push_back(id);
        return true;
    }
    ~World() {
        for (auto id: removed) bodies().DestroyBody(id);
        for (auto *set : {&loose,&fixed}) {
            for (auto id : *set) {
                if (!id.IsInvalid()) {
                    bodies().RemoveBody(id);
                    bodies().DestroyBody(id);
                }
            }
        }
    }
};
}

API void contacts_init() {
    RegisterDefaultAllocator();
    Factory::sInstance=new Factory;
    RegisterTypes();
    rt=new Runtime;
}
API void contacts_finish() {
    delete rt;
    rt=nullptr;
    UnregisterTypes();
    delete Factory::sInstance;
    Factory::sInstance=nullptr;
}
API World *contacts_world() { return new World; }
API void contacts_drop(World *w) { delete w; }
API int contacts_add(World *w,const Box *b,uint32_t kind) { return w->add(*b,kind); }
API int contacts_ground(World *w,const float *p,const float *samples,uint32_t n) {
    // Godot reverses the rows and mirrors Z for the opposite terrain diagonal.
    float offset=-0.5f*(n-1);
    HeightFieldShapeSettings cfg(samples,Vec3(offset,0,offset),Vec3::sOne(),n);
    cfg.mBitsPerSample=cfg.CalculateBitsPerSampleForError(0);
    cfg.mActiveEdgeCosThresholdAngle=0.64278761f;
    auto field=cfg.Create();
    if (field.HasError()) return 0;
    ShapeRefC scaled=new ScaledShape(field.Get(), Vec3(2,1,-2));
    BodyCreationSettings terrain(scaled,xyz(p),Quat::sIdentity(),EMotionType::Static,0);
    terrain.mFriction=1;
    auto id=w->bodies().CreateAndAddBody(terrain,EActivation::DontActivate);
    if (id.IsInvalid()) return 0;
    w->fixed.push_back(id);
    return 1;
}
API void contacts_ready(World *w) { w->sim.OptimizeBroadPhase(); }
API int contacts_release(World *w,uint32_t index) {
    if (index>=w->fixed.size()) return 0;
    auto &id=w->fixed[index];
    if (id.IsInvalid()) return 0;
    Vec3 at=w->bodies().GetPosition(id);
    auto shape=w->bodies().GetShape(id);
    float radius=2.f+shape->GetLocalBounds().GetSize().ReduceMax();
    w->wake.push_back({at,radius});
    w->disturb(at,radius+2);
    w->bodies().RemoveBody(id);
    w->removed.push_back(id);
    id=BodyID();
    return 1;
}
API int contacts_freeze(World *w,uint32_t index) {
    if (index>=w->loose.size()) return 0;
    BodyID id=w->loose[index];
    for (auto &zone:w->recent)
        if(zone.expires>w->step && (w->bodies().GetPosition(id)-zone.point).Length()<zone.reach)
            return 2;
    w->bodies().SetMotionType(id,EMotionType::Static,EActivation::DontActivate);
    w->bodies().SetObjectLayer(id,0);
    return 1;
}
API int contacts_step(World *w,Pose *output,uint32_t count) {
    ++w->step;
    if (count!=w->loose.size()) return 0;
    for(auto &zone:w->wake) {
        for(size_t i=0;i<w->loose.size();++i){
            auto id=w->loose[i];
            auto &b=w->bodies();
            if((b.GetPosition(id)-zone.point).LengthSq()>=zone.radius*zone.radius) continue;
            if(b.GetMotionType(id)==EMotionType::Static) {
                b.SetObjectLayer(id,1);
                b.SetMotionType(id,EMotionType::Dynamic,EActivation::Activate);
            }
            b.ActivateBody(id);
            // Initial velocities are installed on creation only.
        }
    }
    w->wake.clear();
    if (!w->sim.GetNumActiveBodies(EBodyType::RigidBody)) return 1;
    auto &bi=w->bodies();
    for (auto id:w->loose) {
        if (!bi.IsActive(id)) continue;
        // Match Godot's order of operations: damp before gravity.
        auto speed=bi.GetLinearVelocity(id).Length();
        if (speed<0.525f || speed>0.75f)
            bi.SetUseManifoldReduction(id,speed<0.525f);
        BodyLockWrite lock(w->sim.GetBodyLockInterface(),id);
        auto &body=lock.GetBody();
        float damp=1.f-0.1f*dt;
        body.SetLinearVelocity(body.GetLinearVelocity()*damp);
        body.SetAngularVelocity(body.GetAngularVelocity()*damp);
        body.AddForce(Vec3(0,-9.8f,0)/body.GetMotionProperties()->GetInverseMass());
    }
    if (w->sim.Update(dt,1,&rt->scratch,&rt->jobs)!=EPhysicsUpdateError::None) return 0;
    for (auto id:w->loose) {
        auto &o=*output++;
        store(o.p,bi.GetPosition(id));
        Quat q=bi.GetRotation(id);
        for(int j=0;j<4;++j) o.q[j]=q.GetXYZW()[j];
        store(o.velocity,bi.GetLinearVelocity(id));
        store(o.spin,bi.GetAngularVelocity(id));
        o.asleep=!bi.IsActive(id);
    }
    return 1;
}
