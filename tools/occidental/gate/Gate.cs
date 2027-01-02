// .NET Framework console host. No install, network services or player profile required.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;
using D = System.Collections.Generic.Dictionary<string,object>;

class Gate {
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 16000000 };
    static readonly string Home = AppDomain.CurrentDomain.BaseDirectory;
    static string Files(string p) { return Path.Combine(Home,"Runtime",p); }
    static readonly string[] Keys = {"day-western","day-lab","lamps-western","lamps-lab"};
    static readonly string[] Parts = {"frame_ms","break_ms","rebuild_ms","upload_cpu_ms","upload_gpu_ms",
        "probes_gpu_ms","extract_gpu_ms","trace_gpu_ms","resolve_gpu_ms","total_gpu_ms","lighting_ms"};
    const string Revision = "8cafb09274b901e1621c2ffdf05d8d38a1af7eaa";
    static void Check(bool ok,string msg) { if(!ok) throw new InvalidDataException(msg); }
    static string Quote(string s) { return "\""+s+"\""; }
    static D Read(string path) { return Json.Deserialize<D>(File.ReadAllText(path)); }
    static double N(D v,string k) { return Convert.ToDouble(v[k], CultureInfo.InvariantCulture); }
    static D[] Rows(D v,string k) { return ((System.Collections.IEnumerable)v[k]).Cast<D>().ToArray(); }
    static void Verify(string name, string digest) {
        using(var hash = SHA256.Create())
        using(var f = File.OpenRead(Files(name)))
            Check(BitConverter.ToString(hash.ComputeHash(f)).Replace("-","")==digest,"Wrong file "+name);
    }
    static void Run(string folder, string key, bool diagnostic) {
        string dir = Directory.CreateDirectory(Path.Combine(folder,key)).FullName;
        string profile = Directory.CreateDirectory(Path.Combine(dir,"Profile")).FullName;
        var start = new ProcessStartInfo(Files("Godot_v4.7.2-stable_win64_console.exe")) {
            WorkingDirectory=Files(""), UseShellExecute=false, CreateNoWindow=true,
            RedirectStandardOutput=true, RedirectStandardError=true,
            Arguments="--main-pack "+Quote(Files("SaltCreek.exe"))+" --script "+Quote(Files("gate/gate.gd"))+
              " --log-file "+Quote(Path.Combine(dir,"engine.log"))+
              " --windowed --resolution "+(diagnostic?"1280x720":"1920x1080")+
              " --rendering-driver vulkan --audio-driver Dummy --disable-vsync --fixed-fps 60 --quit-after 4500"+
              " -- --deterministic --region=saloon,30 --no-folk --town-seed=1882 --light-look=game --room-light=on"
        };
        var env = start.EnvironmentVariables;
        env["APPDATA"]=env["LOCALAPPDATA"]=profile;
        env["GATE_OUTPUT"]=dir;
        env["GATE_TIME"]=key.Split('-')[0];
        env["GATE_MODE"]=key.Split('-')[1];
        env["GATE_CHECK"]=diagnostic?"1":"0";
        // The project log can close before the device reports leaked objects.
        using(var log = new StreamWriter(Path.Combine(dir,"console.log")))
        using(var p = new Process { StartInfo=start }) {
            DataReceivedEventHandler copy = (sender,e) => {
                if(e.Data!=null) lock(log) log.WriteLine(e.Data);
            };
            p.OutputDataReceived+=copy;
            p.ErrorDataReceived+=copy;
            p.Start();
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            p.WaitForExit();
            Check(p.ExitCode==0 && File.Exists(Path.Combine(dir,"run.json")),"Incomplete "+key+". See engine.log.");
        }
    }
    static D Summary(IEnumerable<double> ms) {
        var a=ms.OrderBy(x=>x).ToArray();
        Check(a.Length>0 && a.All(x=>!Double.IsInfinity(x) && !Double.IsNaN(x)),"Invalid timing");
        return new D{{"n",a.Length},{"average",a.Average()},{"p95",a[(int)Math.Ceiling(.95*a.Length)-1]},{"worst",a.Last()}};
    }
    static D Summarize(D[] frames) {
        var stats = new D();
        foreach(string key in Parts) stats[key]=Summary(frames.Select(f=>N(f,key)));
        return stats;
    }
    static D Validate(D run,string key,bool diag) {
        bool lab=key.EndsWith("-lab");
        int path=diag?16:120, span=diag?12:60;
        var frames=Rows(run,"frames");
        Check(!String.IsNullOrWhiteSpace((string)run["gpu"]) && N(run,"build")==9283 &&
            (bool)run["lab"]==lab && (bool)run["diagnostic"]==diag && (bool)run["room_light"] &&
            (bool)run["finish"] && (bool)run["finish_required"] && N(run,"light_look")==0 &&
            ((System.Collections.ICollection)run["poses"]).Count==4 && N(run,"members")==7098 &&
            N(run,"hour")== (key.StartsWith("day")?16.75:21.5) &&
            Json.Serialize(run["size"])==(diag?"[1280,720]":"[1920,1080]"),"Invalid run "+key);
        var shots=Rows(run,"shots");
        Check(shots.Length==2 && (string)shots[0]["id"]=="valley_saloon/side/siding/c24_0" &&
            (string)shots[1]["id"]=="valley_saloon/side/in_ground/board/012_0" &&
            N(shots[0],"i")==path && N(shots[1],"i")==path+span,"Wrong release");
        Check(frames.Length==path+span*2,"Incomplete route");
        for(int i=0;i<frames.Length;i++) {
            D f=frames[i];
            bool hit=i==path || i==path+span;
            Check(N(f,"i")==i && (bool)f["hit"]==hit && N(f,"frame_ms")>0 &&
                (string)f["phase"]==(i<path?"intact":i<path+span?"siding":"lining"),"Wrong frame");
            foreach(string k in Parts) Check(f[k]!=null && N(f,k)>=0,"Bad interval "+k);
            Check((N(f,"probes_gpu_ms")>0)==(lab && i>=path && (i-path)%span<8) &&
                (N(f,"rebuild_ms")>0)==(lab && hit) && (N(f,"upload_cpu_ms")>0)==(lab && hit),
                "Missing board work");
            foreach(string part in new[]{"trace_gpu_ms","total_gpu_ms","resolve_gpu_ms","extract_gpu_ms"})
                Check((N(f,part)>0)==lab,"Missing pass "+part);
            Check(Math.Abs(N(f,"lighting_ms")-N(f,"total_gpu_ms")-N(f,"upload_cpu_ms")-N(f,"rebuild_ms"))<.0001,
                "Missing CPU costs");
        }
        var summary=new D();
        foreach(string phase in new[]{"intact","siding","lining","all","hits","refill"}) {
            var rows=frames.Where(f=>phase=="all" || phase==(string)f["phase"] ||
              (phase=="hits" && (bool)f["hit"]) || (phase=="refill" && N(f,"i")>=path && (N(f,"i")-path)%span<8)).ToArray();
            summary[phase]=Summarize(rows);
        }
        return summary;
    }

    static D Report(string folder,bool diagnostic) {
        var runs=new D();
        var agg=new D();
        var delta=new D();
        var warnings=new D();
        string gpu=null;
        bool within=true;
        foreach(string key in Keys) {
            string dir=Path.Combine(folder,key);
            var run=Read(Path.Combine(dir,"run.json"));
            var stats=Validate(run,key,diagnostic);
            if(gpu==null) gpu=(string)run["gpu"];
            Check(gpu==(string)run["gpu"],"Changed adapter");
            var log=File.ReadAllLines(Path.Combine(dir,"engine.log"));
            string console=Path.Combine(dir,"console.log");
            if(File.Exists(console)) log=log.Concat(File.ReadAllLines(console)).Distinct().ToArray();
            var errors=log.Where(l=>l.Contains("SCRIPT ERROR:") || l.StartsWith("ERROR:") ||
                l.Contains(" leaked") || l.Contains("still in use at exit")).ToArray();
            warnings[key]=errors.Select(l=>l.Contains("leaked") || l.Contains("still in use")?l.Split(new[]{" (run with"},StringSplitOptions.None)[0]:"engine error").ToArray();
            Check(log.Any(l=>l.Contains("GATE COMPLETE")) && !errors.Any(l=>!l.Contains("leaked") && !l.Contains("still in use")),
                "Godot reported an error in "+key+". See engine.log.");
            runs[key]=run;
            agg[key]=stats;
            if(!key.EndsWith("-lab")) continue;
            string period=key.Split('-')[0];
            var reference=(D)runs[period+"-western"];
            foreach(string k in new[]{"exposure","members","size","grade","finish","window","shots","poses","engine"})
                Check(Json.Serialize(run[k])==Json.Serialize(reference[k]),"Unmatched "+k+" for "+period);
            D[] a=Rows(reference,"frames"), b=Rows(run,"frames");
            var byPhase=new D();
            foreach(string phase in new[]{"intact","siding","lining","all"}) {
                var indices=Enumerable.Range(0,a.Length).Where(i=>phase=="all" || (string)a[i]["phase"]==phase);
                byPhase[phase]=Summary(indices.Select(i=>N(b[i],"frame_ms")-N(a[i],"frame_ms")));
            }
            delta[period]=byPhase;
            foreach(string phase in new[]{"intact","siding","lining"}) {
                var v=(D)((D)stats[phase])["lighting_ms"];
                if(phase=="intact"?N(v,"average")>4 || N(v,"p95")>4:N(v,"worst")>8) within=false;
                Console.WriteLine("{0} {1}   lighting avg {2:F2}   p95 {3:F2}   worst {4:F2} ms",
                    period,phase,N(v,"average"),N(v,"p95"),N(v,"worst"));
            }
        }
        return new D{{"source",Revision},{"gpu",gpu},{"runs",runs},{"statistics_ms",agg},
            {"lab_minus_western_frame_ms",delta},{"shutdown_diagnostics",warnings},
            {"diagnostic",diagnostic},{"timing_screen",diagnostic?"diagnostic only":within?"within provisional limits":"outside limits"},
            {"notes","Continuous forced breaks. Lab GPU interval plus host rebuild and upload submission. CPU/GPU overlap possible. Whole frames are wall clock. Western has no extra lab passes. Visual decision pending."}};
    }
    static void Blind(string folder,D result) {
        var key=new D();
        string idTag=Guid.NewGuid().ToString("N").Substring(0,10);
        result["review"]=idTag;
        var page=new StringBuilder(File.ReadAllText(Files("gate/blind.html")));
        var cards=new StringBuilder();
        using(var random=RandomNumberGenerator.Create()) {
            int id=0;
            foreach(string time in new[]{"day","lamps"}) foreach(string view in new[]{"bar","wall","open","return"}) {
                var bit=new byte[1];
                random.GetBytes(bit);
                bool left=bit[0]%2==0;
                id++;
                key[id.ToString()]=left?"A":"B";
                cards.Append("<section><h2>"+id+" / 8 &nbsp; "+(time=="day"?"Daylight":"Lamplight")+" · "+
                    (view=="open"||view=="return"?"Open wall":"Intact")+"</h2><div>");
                foreach(string label in new[]{"A","B"}) {
                    string dir=time+(((label=="A")==left)?"-lab":"-western");
                    var bytes=File.ReadAllBytes(Path.Combine(folder,dir,view+".jpg"));
                    Check(bytes.Length>4000,"Missing picture");
                    cards.Append("<figure><figcaption>"+label+"</figcaption><img alt='"+label+"' src='data:image/jpeg;base64,"+
                        Convert.ToBase64String(bytes)+"'></figure>");
                }
                cards.Append("</div><p></p></section>");
            }
        }
        result["private_lab_side"]=key;
        File.WriteAllText(Path.Combine(folder,"Blind.html"),page.Replace("__ID__",idTag).Replace("__CARDS__",cards.ToString()).ToString(),Encoding.UTF8);
    }
    public static int Main(string[] args) {
        string output=null;
        try {
            bool diagnostic=args.Contains("--diagnostic");
            bool replay=args.Length==2 && args[0]=="--review-check";
            if(replay) diagnostic=(bool)Read(Path.Combine(args[1],"day-western","run.json"))["diagnostic"];
            string folder=replay?args[1]:Path.Combine(Home,"Results-"+DateTime.Now.ToString("yyyyMMdd-HHmmss"));
            if(!replay) {
                Console.WriteLine("Lighting 11   /   The Occidental   /   checking build 9283");
                Verify("SaltCreek.exe","D6225CF156934FD0964D996A091934FC191F792ADCAA4021BD3E9797912C8222");
                Verify("saltcreek_native.dll","8C58576B18DB77C5A6F3A29E898BB1D149D66729E8634B0E95E7055FFEEF2C12");
                Verify("Godot_v4.7.2-stable_win64_console.exe","C8F0A6BC45A19B33541501E57F6F7CD972AB18453743266339D495CBBE846643");
                Verify("Godot_v4.7.2-stable_win64.exe","AB1824F85BFD8E0E4128182C000C4003A3E042245B2967848D089B2A04B22424");
                Check(!Directory.Exists(folder),"Output already exists");
                output=Directory.CreateDirectory(folder).FullName;
                int part=0;
                foreach(string key in new[]{"day-western","day-lab","lamps-lab","lamps-western"}) {
                    Console.WriteLine("Pass {0} of 4. Loading the saloon can take several minutes.",++part);
                    Run(folder,key,diagnostic);
                }
            }
            var report=Report(folder,diagnostic);
            Blind(folder,report);
            File.WriteAllText(Path.Combine(folder,"Lighting11.json"),Json.Serialize(report));
            Console.WriteLine("Complete. Share Lighting11.json privately. Reviewers get Blind.html only.");
            output=null;
            if(!diagnostic) Process.Start("explorer.exe",Quote(folder));
            return 0;
        } catch(Exception e) {
            Console.Error.WriteLine(e.Message);
            if(output!=null && args.Length==0) {
                // Keep a failed run separate from any valid result. Never send profile paths.
                try {
                    var failure=new D{{"source",Revision},{"timing_screen","incomplete"},
                        {"completed",Keys.Where(k=>File.Exists(Path.Combine(output,k,"run.json"))).ToArray()},
                        {"reason",e is InvalidDataException?e.Message:e.GetType().Name}};
                    File.WriteAllText(Path.Combine(output,"Lighting11-incomplete.json"),Json.Serialize(failure));
                    Process.Start("explorer.exe",Quote(output));
                } catch(Exception) { Console.Error.WriteLine("See the results folder alongside Lighting11.exe."); }
            }
            if(args.Length==0) {Console.WriteLine("Press Enter to close."); Console.ReadLine();}
            return 1;
        }
    }
}
