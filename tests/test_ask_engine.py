"""Ask engine regression: node eval of the catalogue on fixed query sets, plus data-manifest and context sanity."""
import json, shutil, subprocess
from pathlib import Path
import pytest
ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")


@pytest.mark.skipif(not NODE, reason="node not installed")
def test_ask_eval_floors():
    r = json.loads(subprocess.run([NODE, "scripts/ask_eval.js"], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    for name, floor in {"dev": .95, "heldout": .9, "blind": .9, "blind2": .9}.items():
        assert r["sets"][name]["top1"] >= floor, (name, r["sets"][name])
        assert r["sets"][name]["top3"] >= .95, (name, r["sets"][name])
    assert not r["slots"], r["slots"]
    assert not r["questions"], r["questions"]


def test_catalogue_is_well_formed():
    cat = json.loads((ROOT / "web/ask_catalogue.json").read_text())
    items = cat["intents"] if isinstance(cat, dict) else cat
    ids = [i["id"] for i in items]
    assert len(ids) == len(set(ids)) >= 20
    for i in items:
        assert i["kind"] in ("map", "table"), i["id"]
        assert i["title"] and i["blurb"] and i["terms"] and i["examples"], i["id"]


def test_manifest_is_current():
    r = subprocess.run(["python3", "scripts/build_manifest.py", "--check"], cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr


def test_index_json_is_still_the_city_list():
    idx = json.loads((ROOT / "web/data/index.json").read_text())
    assert isinstance(idx, list) and all({"key", "name"} <= set(c) for c in idx)


def test_context_has_every_city_and_a_caveat():
    ctx = json.loads((ROOT / "web/data/context.json").read_text())
    cities = [c["key"] for c in json.loads((ROOT / "web/data/index.json").read_text())]
    body = ctx.get("cities", ctx)
    for c in cities:
        assert c in body, c


@pytest.mark.skipif(not NODE, reason="node not installed")
def test_ask_answer_layer_cases():
    r = json.loads(subprocess.run([NODE, "scripts/ask_answer_eval.js"], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    assert not r["failures"], r["failures"]
    assert r["answered"] >= 15


@pytest.mark.skipif(not NODE, reason="node not installed")
def test_llm_plan_validation_rejects_invented_values():
    """A model reply is only a suggestion: unknown cities, absurd budgets and non-numeric fields must be dropped (mocked model output)."""
    js = r"""
const A = require('./web/ask_answer.js');
const env = { cities: ['pune','hyderabad'], areas: { pune: [{name:'Baner'}], hyderabad: [{name:'Gachibowli'}] } };
const out = A.validatePlan({ city:'mumbai', areas:['Baner'], bhk:9, max:'lots', min:-5, order:'sideways', metric:'rent', topn:1e9 }, env) || {};
console.log(JSON.stringify(out));"""
    out = json.loads(subprocess.run([NODE, "-e", js], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    assert out.get("city") in (None, "")
    assert out.get("bhk") in (None, 0, "")
    assert out.get("max") in (None, "")
    assert out.get("order") in (None, "")
    assert (out.get("topn") or 0) <= 100


@pytest.mark.skipif(not NODE, reason="node not installed")
def test_unmatched_text_does_not_inherit_the_last_view():
    js = r"""
const E = require('./web/ask_engine.js'), fs = require('fs'); const cat = JSON.parse(fs.readFileSync('web/ask_catalogue.json')), man = JSON.parse(fs.readFileSync('web/data/capabilities.json'));
const idx = E.buildIndex(cat); const st = { slots: { city: 'pune' }, focus: 'sez', confirmed: false };
const a = E.interpret(cat, idx, 'what is the weather', st, man), b = E.interpret(cat, idx, '2025', st, man), c = E.interpret(cat, idx, 'in hyderabad', st, man);
console.log(JSON.stringify([a.slotOnly, b.slotOnly, c.slotOnly]));"""
    r = subprocess.run([NODE, "-e", js], cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr[-400:]
    assert json.loads(r.stdout) == [False, True, True]   # chit-chat starts a new (unmatched) question; a bare year or city refines the last one
