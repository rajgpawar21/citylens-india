import re, shutil, subprocess
from pathlib import Path
import pytest
ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.skipif(not shutil.which("node"), reason="node not installed")
@pytest.mark.parametrize("js", sorted(p.name for p in (ROOT / "web").glob("*.js")))
def test_javascript_parses(js):
    assert subprocess.run(["node", "--check", str(ROOT / "web" / js)], capture_output=True).returncode == 0


def test_index_scripts_exist_and_load_order_is_safe():
    html = (ROOT / "web/index.html").read_text(); s = re.findall(r'<script src="([^"]+)"', html)
    local_scripts = [x for x in s if not re.match(r"^https?://", x)]\n    assert all((ROOT / "web" / x).exists() for x in local_scripts)
    assert s.index("geo.js") < s.index("rent.js") < s.index("ui.js"), "geo.js wraps drawLabels first so rent dots draw on top"
