"""Exercise the actual Windows report writer without the game or a GPU."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

HERE = Path(__file__).resolve().parent


@unittest.skipUnless(os.name=="nt","Windows launcher")
class ReportTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.tmp.name)
        cls.exe = cls.root/"Lighting11.exe"
        (cls.root/"Runtime/gate").mkdir(parents=True)
        shutil.copyfile(HERE/"blind.html",cls.root/"Runtime/gate/blind.html")
        compiler = Path(os.environ["WINDIR"])/"Microsoft.NET/Framework64/v4.0.30319/csc.exe"
        subprocess.run([compiler,"/nologo","/r:System.Web.Extensions.dll","/out:"+str(cls.exe),HERE/"Gate.cs"],check=True)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def setUp(self):
        self.folder = self.root/self._testMethodName
        self.fixture(self._testMethodName!="test_shadow_route")

    def fixture(self,diagnostic):
        path,span,size = (16,12,[1280,720]) if diagnostic else (120,60,[1920,1080])
        for key in ("day-western","day-lab","lamps-western","lamps-lab"):
            d = self.folder/key
            d.mkdir(parents=True)
            lab = int(key.endswith("lab"))
            frames = []
            for i in range(path+span*2):
                hit = i in (path,path+span)
                probing = i>=path and (i-path)%span<8
                frames.append(dict(i=i,hit=hit,phase="intact" if i<path else "siding" if i<path+span else "lining",
                    frame_ms=i+1+lab,break_ms=int(hit),probes_gpu_ms=int(probing)*lab,upload_gpu_ms=hit*lab,
                    trace_gpu_ms=lab,extract_gpu_ms=lab,resolve_gpu_ms=lab,total_gpu_ms=(3+probing+hit)*lab,
                    rebuild_ms=hit*lab*5,upload_cpu_ms=hit*lab,lighting_ms=(3+probing+7*hit)*lab))
            data = dict(gpu="Test",build=9283,lab=bool(lab),diagnostic=diagnostic,room_light=True,light_look=0,
                finish=True,finish_required=True,hour=16.75 if key.startswith("day") else 21.5,
                size=size,window=size,engine="test",grade="daylight",exposure=[1,1],members=7098,
                poses=["bar","wall","open","return"],shots=[dict(i=path,id="valley_saloon/side/siding/c24_0"),
                    dict(i=path+span,id="valley_saloon/side/in_ground/board/012_0")],frames=frames)
            (d/"run.json").write_text(json.dumps(data))
            (d/"engine.log").write_text("GATE COMPLETE")
            for f in ("bar","wall","open","return"):
                (d/(f+".jpg")).write_bytes(b"x"*4096)

    def launch(self):
        return subprocess.run([self.exe,"--review-check",self.folder],capture_output=True,timeout=20)

    def test_summary_and_blind(self):
        p = self.launch()
        self.assertEqual(p.returncode,0,p.stderr)
        report = json.loads((self.folder/"Lighting11.json").read_text(encoding="utf-8-sig"))
        stats = report["statistics_ms"]["day-lab"]
        self.assertEqual(stats["all"]["frame_ms"],dict(average=21.5,p95=39,worst=41,n=40))
        self.assertEqual(stats["refill"]["probes_gpu_ms"]["n"],16)
        self.assertEqual(stats["hits"]["lighting_ms"]["worst"],11)
        self.assertEqual(report["lab_minus_western_frame_ms"]["lamps"]["all"]["average"],1)
        self.assertEqual(len(report["private_lab_side"]),8)
        page = (self.folder/"Blind.html").read_text(encoding="utf-8-sig")
        self.assertEqual(page.count("data:image/jpeg"),16)
        self.assertNotIn("private_lab_side",page)
        self.assertIn(report["review"],page)

    def test_shadow_route(self):
        (self.folder/"lamps-lab/console.log").write_text("WARNING: 7 RIDs were leaked.")
        p = self.launch()
        self.assertEqual(p.returncode,0,p.stderr)
        report = json.loads((self.folder/"Lighting11.json").read_text(encoding="utf-8-sig"))
        self.assertEqual(report["timing_screen"],"outside limits")
        self.assertTrue(report["shutdown_diagnostics"]["lamps-lab"])
        stats = report["statistics_ms"]["lamps-lab"]
        self.assertEqual(stats["intact"]["frame_ms"]["n"],120)
        self.assertEqual(stats["all"]["frame_ms"]["p95"],229)
        self.assertEqual(stats["lining"]["probes_gpu_ms"]["n"],60)

    def test_mismatch(self):
        f = self.folder/"day-lab/run.json"
        original = json.loads(f.read_text())
        for k,v in [("exposure",[1,2]),("poses",["wrong"]),("shots",[]),("gpu","other"),("room_light",False)]:
            f.write_text(json.dumps(dict(original,**{k:v})))
            self.assertNotEqual(self.launch().returncode,0)
        original["frames"][16]["probes_gpu_ms"] = 0
        f.write_text(json.dumps(original))
        self.assertNotEqual(self.launch().returncode,0)
        self.assertFalse((self.folder/"Lighting11.json").exists())
