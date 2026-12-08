"""Check the issuer/server/player license contract across the local projects."""
from pathlib import Path
import re

TOOL = Path(__file__).resolve().parents[1]
SERVER = TOOL.parent / "Hvideo_server"
LOCAL = TOOL.parent / "license-tool"
PLAYER = Path("D:/Hplayer/CHUANGWEI")


def read(path):
    return path.read_text(encoding="utf-8-sig").replace("\r\n", "\n")


issuer = read(TOOL / "src-tauri/src/player_license.rs")
server = read(SERVER / "src/player_license.rs")
assert issuer == server, "Issuer/server PlayerLicense types differ"
local = read(LOCAL / "public/js/app.js")
catalog = local.split("var SYSTEM_LAYERS = [", 1)[1].split("];", 1)[0]
local_layers = set(map(int, re.findall(r"id:\s*(\d+)", catalog)))
contract_layers = set(map(int, re.search(r"const LAYERS:.*?= &\[(.*?)\]", issuer, re.S)[1].split(",")))
player_catalog = read(PLAYER / "src/core/LayerDefinitions.cpp").split("kKnownLayers[] = {", 1)[1].split("};", 1)[0]
player_layers = set(map(int, re.findall(r"\{(\d+), LayerType::", player_catalog)))
assert local_layers == contract_layers == player_layers, "Layer IDs differ"
modules = set(re.findall(r'"([^\"]+)"', re.search(r"const MODULES:.*?= &\[(.*?)\]", issuer, re.S)[1]))
html = read(LOCAL / "public/index.html")
assert modules == set(re.findall(r'name="module" value="([^"]+)"', html)), "Local module IDs differ"
manager = read(PLAYER / "src/core/LicenseManager.cpp")
supported = re.search(r"supportedModules = \{(.*?)\}", manager, re.S)[1]
assert modules == set(re.findall(r'"([^\"]+)"', supported)), "Player module IDs differ"
engine = read(PLAYER / "src/core/Engine.cpp")
assert "authorizeOnlineVod(" not in engine + manager
assert "requiredLayerId" not in engine + manager
handler = read(SERVER / "src/api/terminal_handler.rs")
assert "ONLINE_VOD_ENABLED_LAYERS" not in handler
assert "license: player_license" in handler
print("PASS: issuer/server schema, local/player layer and module IDs, no fixed runtime grants")

# Independent cloud-update grant uses the same signed camelCase representation.
issuer_main=read(TOOL / "src-tauri/src/lib.rs")
server_main=read(SERVER / "src/license.rs")
for text in [issuer_main,server_main]:
    body=re.search(r"struct CloudUpdateLicense \{(.*?)\}",text,re.S)[1]
    assert re.findall(r"(?:pub )?(enabled|expires_at): (bool|i64)",body)==[("enabled","bool"),("expires_at","i64")]
    assert "cloud_update: Option<CloudUpdateLicense>" in text
assert read(TOOL/'tests/fixtures/cloud-update-expired.lic')==read(SERVER/'tests/fixtures/cloud-update-expired.lic')
print("PASS: cloud grant schema and signed issuer/server fixture match")
