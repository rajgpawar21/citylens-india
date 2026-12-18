import json, shutil, subprocess, sys
from pathlib import Path
import pytest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import check_compliance as cc
REAL = Path(__file__).resolve().parents[1]


def test_repo_passes_compliance_gate():
    r = subprocess.run([sys.executable, "-I", str(REAL / "scripts/check_compliance.py")], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout


def _tree(tmp, mutate=None):
    (tmp / "config").mkdir(); (tmp / "data/master").mkdir(parents=True); (tmp / "web/data/pune").mkdir(parents=True)
    reg = json.load(open(REAL / "config/geodata_registry.json")); (mutate or (lambda r: None))(reg); json.dump(reg, open(tmp / "config/geodata_registry.json", "w"))
    shutil.copy(REAL / "config/geodata_sources.json", tmp / "config/geodata_sources.json"); return reg


def _run(fn):
    cc.errors.clear(); fn(); return list(cc.errors)


def test_registry_rejects_layer_without_licence(tmp_path, monkeypatch):
    _tree(tmp_path, lambda r: r["layers"]["SBM_Wards"].pop("licence")); monkeypatch.setattr(cc, "ROOT", tmp_path)
    assert any("lacks 'licence'" in e for e in _run(cc.check_registry))


def test_registry_rejects_unknown_tier(tmp_path, monkeypatch):
    _tree(tmp_path, lambda r: r["layers"]["SBM_Wards"].update(tier="all_rights_reserved")); monkeypatch.setattr(cc, "ROOT", tmp_path)
    assert any("allowed" in e for e in _run(cc.check_registry))


def test_built_layer_with_unregistered_licence_fails(tmp_path, monkeypatch):
    reg = _tree(tmp_path); json.dump({"source": "x", "licence": "Proprietary", "wards": []}, open(tmp_path / "web/data/pune/wards.json", "w")); monkeypatch.setattr(cc, "ROOT", tmp_path)
    assert any("not in the registry" in e for e in _run(lambda: cc.check_built_layers(reg)))


def test_share_alike_layer_must_be_flagged(tmp_path, monkeypatch):
    reg = _tree(tmp_path); json.dump({"source": "x", "licence": "CC-BY-SA-2.5-IN", "wards": []}, open(tmp_path / "web/data/pune/wards.json", "w")); monkeypatch.setattr(cc, "ROOT", tmp_path)
    assert any("share-alike" in e for e in _run(lambda: cc.check_built_layers(reg)))


def test_public_master_with_restricted_tier_fails(tmp_path, monkeypatch):
    _tree(tmp_path); (tmp_path / "data/master/sources.csv").write_text("id,source,licence_tier\nR1,x,copyright_research\n")
    (tmp_path / "data/master/master_prices.csv").write_text("source_id,licence_tier\nR1,copyright_research\n"); monkeypatch.setattr(cc, "ROOT", tmp_path)
    assert any("restricted tier" in e for e in _run(cc.check_master))


def test_release_policy_blocks_restricted_files_when_forbidden(tmp_path, monkeypatch):
    _tree(tmp_path); json.dump({"allow_restricted_rent_in_site": False, "restricted_files": ["web/data/*/rent.full.json"], "decided_on": "x"}, open(tmp_path / "config/release_policy.json", "w"))
    monkeypatch.setattr(cc, "ROOT", tmp_path); monkeypatch.setattr(cc, "tracked", lambda: ["web/data/pune/rent.full.json"])
    assert any("forbids restricted" in e for e in _run(cc.check_release_policy))


def test_secret_in_tracked_file_is_caught(tmp_path, monkeypatch):
    (tmp_path / "a.py").write_text("T = 'ghp_" + "a" * 36 + "'\n"); monkeypatch.setattr(cc, "ROOT", tmp_path); monkeypatch.setattr(cc, "tracked", lambda: ["a.py"])
    assert any("secret" in e for e in _run(cc.check_files))


def test_new_large_file_is_blocked(tmp_path, monkeypatch):
    (tmp_path / "big.bin").write_bytes(b"0" * 26_000_000); monkeypatch.setattr(cc, "ROOT", tmp_path); monkeypatch.setattr(cc, "tracked", lambda: ["big.bin"])
    assert any("over 25 MB" in e for e in _run(cc.check_files))


def test_attribution_is_current():
    assert subprocess.run([sys.executable, "-I", str(REAL / "scripts/build_attribution.py"), "--check"]).returncode == 0
