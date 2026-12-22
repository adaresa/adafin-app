"""Temporary: the walked copy says when the cover rises, the page turns and the cover lifts."""
from pathlib import Path
import sys
root = Path(sys.argv[1])
# In both apps: when JavaScript is held up, and when it hears of the turn.
layout = root / "app/_layout.tsx"
layout.write_text(layout.read_text() + """
let beat = Date.now();
setInterval(() => {
  const late = Date.now() - beat - 200;
  if (late > 300) console.log('COVER js held up', late);
  beat = Date.now();
}, 200);
require("react-native").Dimensions.addEventListener("change", ({ window }: { window: { width: number; height: number } }) => console.log('COVER window', window.width, window.height));
""")
if sys.argv[2:] == ["main"]:
    sys.exit()
for name, old, new in (
    ("hooks/useOrientation.ts", "    store.set(orientationCoverAtom, true);", "    store.set(orientationCoverAtom, true); console.log('COVER up');"),
    ("hooks/useOrientation.ts", "  await applyAppOrientation();\n};", "  console.log('COVER lock'); await applyAppOrientation();\n};"),
    ("features/player/OrientationCover.tsx", "    opacity.set(\n", "    console.log('COVER effect', upright); opacity.set(\n"),
    ("features/player/OrientationCover.tsx", "() => setCovering(false)", "() => { console.log('COVER lifted'); setCovering(false); }"),
):
    path = root / name
    text = path.read_text()
    assert text.count(old) == 1, name
    path.write_text(text.replace(old, new))
