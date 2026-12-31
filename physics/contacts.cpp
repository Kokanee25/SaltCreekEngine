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
#include <Jolt/Physics/Collision/Shape/StaticCompoundShape.h>
#include <Jolt/Physics/Collision/Shape/HeightFieldShape.h>
#include <Jolt/Physics/Collision/Shape/ScaledShape.h>
#include <Jolt/Physics/Collision/Shape/CapsuleShape.h>
#include <Jolt/Physics/Collision/Shape/CylinderShape.h>
#include <Jolt/Physics/Body/BodyCreationSettings.h>
#include <Jolt/Physics/Collision/CollideShape.h>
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
constexpr uint64_t terrainTag=1;
constexpr float dt = 1.0f/60;

// Copy contact data during Jolt's update. Changes to the support graph,
// body creation and body removal are deferred until the solver returns.
struct Strike {
    uint32_t target, source;
    float joules, velocity[3];
};
static_assert(sizeof(Strike) == 24);

// Match the lab's strike calculation for a fixed target. The monitor
// reports world points from contact generation, then reads the body's
// centre and inverse inertia together after integration. Use the incoming
// velocity and spin. A new report is gated by speed and contact history.
float strike_energy(Vec3 point, Vec3 normal, Vec3 center, Vec3 velocity, Vec3 spin,
                    float inverse_mass, const Mat44 &inverse_inertia) {
    const Vec3 r = point - center;
    const float vn = (velocity + spin.Cross(r)).Dot(normal);
    const Vec3 arm = r.Cross(normal);
    const float k = inverse_mass + arm.Dot(inverse_inertia.Multiply3x3(arm));
    return 0.5f * std::min(vn * vn / k, velocity.LengthSq() / inverse_mass);
}

// Single-threaded contacts only. Dynamic bodies keep their one-based slot
// when held. Zero denotes fixed scene geometry, never another held fragment.
struct Support : ContactListener {
    struct Sample {
        int points = 0;
        bool struck = false;
    };
    std::vector<Sample> state;
    std::vector<Strike> strikes;
    float min_speed = 0;
    uint32_t tick = 0;
    // Western requests four contacts per body, shared by all surfaces.
    // Each newly reported board gets one blow at its contact centroid.
    struct Point {
        uint32_t tag;
        Vec3 position, normal;
    };
    struct Report {
        uint32_t after = 0, count = 0;
        uint32_t prior[4]{};
        Point points[4];
        Vec3 velocity = Vec3::sZero(), spin = Vec3::sZero();
        bool enabled = false;
    };
    std::vector<Report> reports;
    void record(const Body &body, const Body &other, const ContactManifold &m, bool second) {
        if (min_speed <= 0 || body.IsStatic()) return;
        auto &report = reports[body.GetUserData() - 1];
        if (!report.enabled) return;
        uint32_t tag = uint32_t(other.GetShape()->GetUserData());
        for (uint j = 0; j < m.mRelativeContactPointsOn1.size(); ++j) {
            uint slot = report.count;
            if (slot < 4)
                ++report.count;
            else {
                slot = 0;
                // Godot 4.7.2 (ed1daf0bf), JoltBody3D::add_contact:
                // stored depths stay zero, so only slot zero is replaced,
                // and only by a point with positive penetration.
                if (m.mPenetrationDepth <= 0) continue;
            }
            auto p = second ? m.GetWorldSpaceContactPointOn2(j) : m.GetWorldSpaceContactPointOn1(j);
            report.points[slot] = {tag, Vec3(p),
                                   second ? m.mWorldSpaceNormal : -m.mWorldSpaceNormal};
        }
    }
    void finish(uint32_t source, const Body &body) {
        auto &report = reports[source];
        const Vec3 v = report.velocity;
        for (uint i = 0; i < report.count; ++i) {
            const uint32_t tag = report.points[i].tag;
            if (tag < 2 || tick <= report.after || v.LengthSq() < min_speed * min_speed) continue;
            if (std::find(report.prior, report.prior + 4, tag) != report.prior + 4) continue;
            Vec3 center = Vec3::sZero(), normal = Vec3::sZero();
            uint n = 0;
            for (uint j = 0; j < report.count; ++j) {
                const auto &point = report.points[j];
                if (point.tag != tag) continue;
                if (j < i) break; // already processed this surface
                center += point.position;
                normal += normal.Dot(point.normal) < 0 ? -point.normal : point.normal;
                ++n;
            }
            if (!n || normal.LengthSq() < 0.01f) continue;
            const float energy = strike_energy(center / float(n), normal.Normalized(),
                Vec3(body.GetCenterOfMassPosition()), v, report.spin,
                body.GetMotionProperties()->GetInverseMass(), body.GetInverseInertia());
            Strike hit{tag - 2, source, energy, {}};
            store(hit.velocity, v);
            strikes.push_back(hit);
        }
        for (uint j = 0; j < 4; ++j)
            report.prior[j] = j < report.count ? report.points[j].tag : 0;
        report.count = 0;
    }
    void sample(const Body &a, const Body &b, const ContactManifold &m) {
        record(a, b, m, false);
        record(b, a, m, true);
        if (a.IsStatic() == b.IsStatic() || m.mPenetrationDepth < -0.002f) return;
        const Body &dynamic = a.IsStatic() ? b : a;
        const Body &other = a.IsStatic() ? a : b;
        auto idx = dynamic.GetUserData() - 1;
        if (idx >= state.size()) return;
        auto &item = state[idx];
        if (!other.GetUserData() && (a.IsStatic() ? 1 : -1) * m.mWorldSpaceNormal.GetY() > 0.5f)
            item.points += int(m.mRelativeContactPointsOn1.size());
        if (other.GetUserData() && other.GetUserData() <= state.size() &&
            dynamic.GetLinearVelocity().LengthSq() > 1.0f)
            state[other.GetUserData() - 1].struck = true;
    }
    void OnContactAdded(const Body &a, const Body &b, const ContactManifold &m, ContactSettings &) override {
        sample(a, b, m);
    }
    void OnContactPersisted(const Body &a, const Body &b, const ContactManifold &m,
                            ContactSettings &) override {
        sample(a, b, m);
    }
};
struct World {
    Support support;
    const bool fast;
    ObjectVsBroadPhaseLayerFilterTable filter{rt->layers,2,rt->pairs,2};
    PhysicsSystem sim;
    std::vector<BodyID> fixed, loose, removed;
    struct Disturbance { Vec3 point; float radius; AABox box; };
    std::vector<Disturbance> wake;
    struct Rest {
        uint32_t stable, created;
        float reach;
        bool sloped;
    };
    std::vector<Rest> rest;
    struct QuietZone { Vec3 point; float reach; uint32_t expires; };
    std::vector<QuietZone> recent;
    uint32_t step=0;
    void disturb(Vec3 at,float reach) {
        auto cell=[](Vec3 p){return Vec3(floorf(p.GetX()/4),floorf(p.GetY()/4),floorf(p.GetZ()/4));};
        for(auto &zone:recent){
            if(cell(zone.point)==cell(at)){
                zone.reach=std::max(reach,zone.reach+(at-zone.point).Length());
                zone.point=at;
                zone.expires = step + 120;
                return;
            }
        }
        recent.push_back({at, reach, step + 120});
    }
    BodyInterface &bodies() { return sim.GetBodyInterface(); }

    bool add_fixed(const BodyCreationSettings &settings) {
        if (support.min_speed > 0) {
            // Match Godot's JoltSpace3D::flush_pending_objects. Keep member
            // slots in import order even if Jolt shuffles the batch.
            Body *body = bodies().CreateBody(settings);
            if (!body) return false;
            fixed.push_back(body->GetID());
        } else {
            // Older trajectory trials and single-block controls add immediately.
            auto id = bodies().CreateAndAddBody(settings, EActivation::DontActivate);
            if (id.IsInvalid()) return false;
            fixed.push_back(id);
        }
        return true;
    }

    World(bool quick, uint32_t members, uint32_t context, float speed) : fast(quick) {
        support.min_speed = speed;
        if (fast || speed > 0) sim.SetContactListener(&support);
        // Space for the intact boxes, retained handles of removed members
        // and up to two fragments per member, even in the hotel.
        uint32_t capacity=std::max(12288u, members*3+context+16);
        uint32_t constraints=speed>0 ? std::max(8192u,2*members) : 4096u;
        sim.Init(capacity,0,2*constraints,constraints,rt->layers,filter,rt->pairs);
        PhysicsSettings s;
        s.mNumVelocitySteps = fast ? 6 : 20;
        s.mNumPositionSteps = fast ? 3 : 8;
        sim.SetPhysicsSettings(s);
        // Godot's JoltHeightMapShape3D wraps its height field in a
        // double-sided shape. Keep this local to terrain contacts.
        sim.SetSimCollideBodyVsBody([](const Body &a, const Body &b, Mat44Arg m, Mat44Arg n,
                                       CollideShapeSettings &s, CollideShapeCollector &collector,
                                       const ShapeFilter &filter) {
            if (a.GetShape()->GetUserData() == terrainTag || b.GetShape()->GetUserData() == terrainTag)
                s.mBackFaceMode = EBackFaceMode::CollideWithBackFaces;
            PhysicsSystem::sDefaultSimCollideBodyVsBody(a, b, m, n, s, collector, filter);
        });
        sim.SetGravity(Vec3::sZero());
        sim.SetCombineFriction([](const Body &a,const SubShapeID &,const Body &b,const SubShapeID &){
            return std::abs(std::min(a.GetFriction(),b.GetFriction()));
        });
        sim.SetCombineRestitution([](const Body &a,const SubShapeID &,const Body &b,const SubShapeID &){
            return std::clamp(a.GetRestitution()+b.GetRestitution(),0.f,1.f);
        });
    }

    bool add(const Box &box, uint32_t kind, const Shape *compound=nullptr) {
        const bool dynamic=box.mass>0;
        const Pose &p=box.pose;
        Vec3 half=xyz(box.size)*0.5f;
        ShapeRefC shape;
        if(compound) shape=compound;
        else if (kind==3) {
            float radius=std::min(0.04f,0.08f*half.ReduceMin());
            Ref<BoxShape> boxShape=new BoxShape(half,radius);
            if(!dynamic) boxShape->SetUserData(fixed.size()+2);
            shape=boxShape.GetPtr();
        } else if (kind==4) {
            shape=new CapsuleShape(half.GetY()-box.size[0],box.size[0]);
        } else if (kind==5) {
            shape=new CylinderShape(half.GetY(),box.size[0],std::min(0.04f,box.size[0]*0.08f));
        } else return false;
        Quat rotation(p.q[0],p.q[1],p.q[2],p.q[3]);
        BodyCreationSettings settings(shape, xyz(p.p), rotation.Normalized(),
            dynamic ? EMotionType::Dynamic : EMotionType::Static, dynamic ? 1 : 0);
        settings.mEnhancedInternalEdgeRemoval=!fast;
        settings.mUseManifoldReduction=!dynamic;
        settings.mFriction=box.friction;
        settings.mRestitution = box.bounce;
        bool sloped = false;
        if (dynamic) {
            settings.mUserData = loose.size() + 1;
            // Slender tilted bodies can pivot off a ledge even when
            // momentarily still. Keep their solver budget and normal sleep.
            Vec3 axis = Vec3::sAxisX();
            if (half.GetY() == half.ReduceMax())
                axis = Vec3::sAxisY();
            else if (half.GetZ() == half.ReduceMax())
                axis = Vec3::sAxisZ();
            float y = std::abs((settings.mRotation * axis).GetY());
            sloped = fast && y > 0.05f && y < 0.95f && half.ReduceMax() > 10 * half.ReduceMin();
            if (sloped) {
                settings.mNumVelocityStepsOverride = 20;
                settings.mNumPositionStepsOverride = 8;
            }
            settings.mMotionQuality=EMotionQuality::LinearCast;
            settings.mLinearVelocity=xyz(p.velocity);
            settings.mAngularVelocity=xyz(p.spin);
            settings.mOverrideMassProperties=EOverrideMassProperties::CalculateInertia;
            settings.mMassPropertiesOverride.mMass=box.mass;
            settings.mLinearDamping=0;
            settings.mAngularDamping=0;
        }
        if (!dynamic) return add_fixed(settings);
        BodyID id=bodies().CreateAndAddBody(settings,EActivation::Activate);
        if (id.IsInvalid()) return false;
        if(fast) rest.push_back({0,step,half.Length(),sloped});
        loose.push_back(id);
        return true;
    }
    ~World() {
        for (auto id : removed)
            bodies().DestroyBody(id);
        for (auto *set : {&loose, &fixed}) {
            for (auto id : *set) {
                if (!id.IsInvalid()) {
                    bodies().RemoveBody(id);
                    bodies().DestroyBody(id);
                }
            }
        }
    }
};
} // namespace

// Analytic controls for --landing. A 2 kg body, inverse inertia 1,
// 4 m/s incoming. Offset the centre one metre from the contact line.
API int contacts_energy_control() {
    auto energy = [](float offset, float speed, float spin) {
        return strike_energy(Vec3(2,0,0), Vec3::sAxisY(), Vec3(2-offset,0,0),
                             Vec3(0,speed,0), Vec3(0,0,spin), 0.5f, Mat44::sIdentity());
    };
    return energy(0,-4,0) == 16 && energy(0,4,0) == 16 &&
           std::abs(energy(1,-4,0) - 16.0f/3) < 1e-5f &&
           energy(1,-4,4) == 0 && energy(1,-4,-8) == 16;
}
API void contacts_init() {
    RegisterDefaultAllocator();
    Factory::sInstance = new Factory;
    RegisterTypes();
    rt = new Runtime;
}
API void contacts_finish() {
    delete rt;
    rt = nullptr;
    UnregisterTypes();
    delete Factory::sInstance;
    Factory::sInstance = nullptr;
}
API World *contacts_world(uint32_t fast, uint32_t members, uint32_t context, float speed) {
    return new World(fast != 0, members, context, speed);
}
API void contacts_drop(World *w) {
    delete w;
}
API int contacts_add(World *w, const Box *b, uint32_t kind) {
    return w->add(*b, kind);
}
API int contacts_group(World *w, const Box *body, const Box *parts, uint32_t count) {
    if (!count) return 0;
    StaticCompoundShapeSettings group;
    for (uint32_t i = 0; i < count; ++i) {
        const Box &part=parts[i];
        const auto &q=part.pose.q;
        Vec3 half=xyz(part.size)*0.5f;
        RefConst<Shape> shape=new BoxShape(half,std::min(0.04f,0.08f*half.ReduceMin()));
        group.AddShape(xyz(part.pose.p),Quat(q[0],q[1],q[2],q[3]).Normalized(),shape.GetPtr());
    }
    auto shape=group.Create();
    return !shape.HasError() && w->add(*body,3,shape.Get());
}
API const Strike *contacts_strikes(World *w,uint32_t *count) {
    auto &v=w->support.strikes;
    // Different subshapes can strike one board during the same tick.
    // Resolve the strongest blow first, with stable ID tie breaks.
    std::sort(v.begin(),v.end(),[](const Strike &a,const Strike &b){
        if(a.target!=b.target) return a.target<b.target;
        if(a.joules!=b.joules) return a.joules>b.joules;
        return a.source<b.source;
    });
    *count=uint32_t(v.size());
    return v.data();
}
API int contacts_ground(World *w,const float *p,const float *samples,uint32_t n) {
    // Godot reverses the rows and mirrors Z for the opposite terrain diagonal.
    float offset=-0.5f*(n-1);
    HeightFieldShapeSettings cfg(samples,Vec3(offset,0,offset),Vec3::sOne(),n);
    cfg.mBitsPerSample=cfg.CalculateBitsPerSampleForError(0);
    cfg.mActiveEdgeCosThresholdAngle=0.64278761f;
    auto field=cfg.Create();
    if (field.HasError()) return 0;
    Ref<ScaledShape> scaled = new ScaledShape(field.Get(), Vec3(2, 1, -2));
    scaled->SetUserData(terrainTag);
    BodyCreationSettings terrain(scaled.GetPtr(), xyz(p), Quat::sIdentity(), EMotionType::Static, 0);
    terrain.mEnhancedInternalEdgeRemoval = true;
    terrain.mFriction = 1;
    return w->add_fixed(terrain);
}
API void contacts_ready(World *w) {
    if (w->support.min_speed <= 0) {
        w->sim.OptimizeBroadPhase();
    } else if (!w->fixed.empty()) {
        auto batch = w->fixed;
        int count = static_cast<int>(batch.size());
        auto state = w->bodies().AddBodiesPrepare(batch.data(), count);
        w->bodies().AddBodiesFinalize(batch.data(), count, state, EActivation::DontActivate);
    }
}
API int contacts_release(World *w, uint32_t index) {
    if (index >= w->fixed.size()) return 0;
    auto &id = w->fixed[index];
    if (id.IsInvalid()) return 0;
    Vec3 at = w->bodies().GetPosition(id);
    auto shape = w->bodies().GetShape(id);
    float radius = 2.f + shape->GetLocalBounds().GetSize().ReduceMax();
    auto box = w->sim.GetBodyLockInterfaceNoLock().TryGetBody(id)->GetWorldSpaceBounds();
    box.ExpandBy(Vec3::sReplicate(0.05f));
    w->wake.push_back({at, radius, box});
    w->disturb(at, radius + 2);
    w->bodies().RemoveBody(id);
    w->removed.push_back(id);
    id = BodyID();
    return 1;
}
// Keep stable dynamic slot numbers for contact events and the replay.
API int contacts_retire(World *w, uint32_t index) {
    if (index >= w->loose.size() || w->loose[index].IsInvalid()) return 0;
    auto &id = w->loose[index];
    w->bodies().RemoveBody(id);
    w->removed.push_back(id);
    id = BodyID();
    return 1;
}
API int contacts_freeze(World *w, uint32_t index) {
    if (index >= w->loose.size()) return 0;
    BodyID id = w->loose[index];
    for (auto &zone : w->recent)
        if (zone.expires > w->step && (w->bodies().GetPosition(id) - zone.point).Length() < zone.reach)
            return 2;
    w->bodies().SetMotionType(id, EMotionType::Static, EActivation::DontActivate);
    w->bodies().SetObjectLayer(id, 0);
    return 1;
}
API int contacts_step(World *w, Pose *output, uint32_t count) {
    w->support.strikes.clear();
    ++w->step;
    if (w->support.min_speed > 0) {
        w->support.reports.resize(count);
        w->support.tick = w->step;
    }
    if (count != w->loose.size()) return 0;
    for (auto &zone : w->wake) {
        for (size_t i = 0; i < w->loose.size(); ++i) {
            auto id = w->loose[i];
            if (id.IsInvalid()) continue;
            auto &b = w->bodies();
            bool held = b.GetMotionType(id) == EMotionType::Static;
            if (w->fast && held) {
                // An overlapping support disappeared, even if the centre
                // of a long board lies outside the usual wake radius.
                auto body = w->sim.GetBodyLockInterfaceNoLock().TryGetBody(id);
                if (!zone.box.Overlaps(body->GetWorldSpaceBounds())) continue;
                w->rest[i].stable = 0;
            } else if ((b.GetPosition(id) - zone.point).LengthSq() >= zone.radius * zone.radius)
                continue;
            if (held) {
                b.SetObjectLayer(id, 1);
                b.SetMotionType(id, EMotionType::Dynamic, EActivation::Activate);
            }
            b.ActivateBody(id);
            // Initial velocities are installed on creation only.
        }
    }
    w->wake.clear();
    if (!w->sim.GetNumActiveBodies(EBodyType::RigidBody)) return 1;
    auto &bi=w->bodies();
    for (auto id:w->loose) {
        if (id.IsInvalid() || !bi.IsActive(id)) continue;
        // Match the Western lab's runaway guard for deep initial overlaps.
        if (w->support.min_speed>0 && bi.GetLinearVelocity(id).LengthSq()>3600.f) {
            bi.SetLinearVelocity(id,bi.GetLinearVelocity(id).Normalized()*60.f);
            Vec3 spin=bi.GetAngularVelocity(id);
            if(spin.LengthSq()>2500.f) bi.SetAngularVelocity(id,spin.Normalized()*50.f);
        }
        // Match Godot's order of operations: damp before gravity.
        auto speed=bi.GetLinearVelocity(id).Length();
        // Ignore the first reports on re-enabling contact monitoring.
        // Resting neighbours are not fresh landing blows.
        if(w->support.min_speed>0) {
            auto &report=w->support.reports[bi.GetUserData(id)-1];
            if (speed>0.75f && bi.GetUseManifoldReduction(id)) report.after=w->step+1;
            report.enabled=speed>0.75f || (speed>=0.525f && !bi.GetUseManifoldReduction(id));
            report.velocity=bi.GetLinearVelocity(id);
            report.spin=bi.GetAngularVelocity(id);
        }
        if (speed<0.525f || speed>0.75f)
            bi.SetUseManifoldReduction(id,speed<0.525f);
        BodyLockWrite lock(w->sim.GetBodyLockInterface(),id);
        auto &body=lock.GetBody();
        auto mp = body.GetMotionProperties();
        // Give massive pieces two full steps to resolve initial overlap.
        if (w->fast && mp->GetInverseMass() * 100.f <= 1) {
            auto &r = w->rest[body.GetUserData() - 1];
            bool full = r.sloped || w->step - r.created <= 2;
            mp->SetNumVelocityStepsOverride(full ? 20 : 0);
            mp->SetNumPositionStepsOverride(full ? 8 : 0);
        }
        float damp=1.f-0.1f*dt;
        body.SetLinearVelocity(body.GetLinearVelocity()*damp);
        body.SetAngularVelocity(body.GetAngularVelocity()*damp);
        body.AddForce(Vec3(0,-9.8f,0)/body.GetMotionProperties()->GetInverseMass());
    }
    if (w->fast) w->support.state.assign(count, {});
    if (w->sim.Update(dt, 1, &rt->scratch, &rt->jobs) != EPhysicsUpdateError::None) return 0;
    for (size_t i = 0; i < count; ++i) {
        BodyID id = w->loose[i];
        if (id.IsInvalid()) continue;
        auto &o = output[i];
        Vec3 position = bi.GetPosition(id);
        Vec3 before = xyz(o.p);
        Quat prev(o.q[0], o.q[1], o.q[2], o.q[3]);
        store(o.p, position);
        Quat q = bi.GetRotation(id);
        for (int j = 0; j < 4; ++j)
            o.q[j] = q.GetXYZW()[j];
        store(o.velocity, bi.GetLinearVelocity(id));
        store(o.spin, bi.GetAngularVelocity(id));
        o.asleep = !bi.IsActive(id);
        if (w->support.min_speed>0 && w->support.reports[i].enabled) {
            auto body=w->sim.GetBodyLockInterfaceNoLock().TryGetBody(id);
            if(!body->IsStatic()) w->support.finish(uint32_t(i),*body);
        }
        if (w->support.min_speed>0 && position.GetY() < -5.f) {
            // Western retires lost rubble below the lab world. Keep the
            // slot for replay identity and distinguish it from real sleep.
            bi.RemoveBody(id);
            w->removed.push_back(id);
            w->loose[i]=BodyID();
            o.asleep=2;
            continue;
        }
        if (!w->fast) continue;
        auto &r = w->rest[i];
        auto &contacts = w->support.state[i];
        if (contacts.struck && bi.GetMotionType(id) == EMotionType::Static) {
            bi.SetObjectLayer(id, 1);
            bi.SetMotionType(id, EMotionType::Dynamic, EActivation::Activate);
            r.stable = 0;
            o.asleep = 0;
        }
        if (!o.asleep && !r.sloped) {
            // Require a broad, upward bearing on fixed geometry plus
            // low point speed AND little solver-induced displacement.
            float shift = (before - position).Length();
            float speed = xyz(o.velocity).Length() + r.reach * xyz(o.spin).Length();
            float chord = std::min((prev.GetXYZW() - q.GetXYZW()).Length(),
                                   (prev.GetXYZW() + q.GetXYZW()).Length());
            float drift = shift + r.reach * chord * 2;
            r.stable = drift < 0.001f && contacts.points >= 4 && speed < 0.03f ? r.stable + 1 : 0;
            if (r.stable >= 3) {
                bi.SetMotionType(id, EMotionType::Static, EActivation::DontActivate);
                bi.SetObjectLayer(id, 0);
                o.asleep = 1;
                store(o.velocity, Vec3::sZero());
                store(o.spin, Vec3::sZero());
            }
        }
    }
    return 1;
}
