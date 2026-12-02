"""Copy the offline Cloud Pass scene and optionally embed a normalized GLB rider."""

import argparse
import base64
import json
import os
from pathlib import Path
import shutil
import struct
import tempfile


TEMPLATE = Path(__file__).resolve().parents[1] / "assets" / "scene"


def read_rider(path):
    data = path.read_bytes()
    if len(data) < 20 or struct.unpack_from("<4sII", data) != (b"glTF", 2, len(data)):
        raise ValueError("Expected a complete binary glTF 2.0 file.")
    position = 12
    document = None
    binary_size = 0
    while position < len(data):
        if position + 8 > len(data):
            raise ValueError("Incomplete GLB chunk header.")
        size, kind = struct.unpack_from("<I4s", data, position)
        start = position + 8
        position = start + size
        if position > len(data) or size % 4:
            raise ValueError("Invalid GLB chunk length.")
        if start == 20:
            if kind != b"JSON":
                raise ValueError("Expected a JSON chunk at the start of the GLB.")
            document = json.loads(data[start:position].decode("utf-8"))
        elif kind == b"BIN\x00":
            binary_size = size

    if not isinstance(document, dict) or document.get("asset", {}).get("version") != "2.0":
        raise ValueError("Expected a glTF 2.0 asset.")
    for buffer in document.get("buffers", []):
        if "uri" not in buffer and buffer["byteLength"] > binary_size:
            raise ValueError("The GLB binary data is incomplete.")
    for resource in document.get("buffers", []) + document.get("images", []):
        if "uri" in resource and not resource["uri"].lower().startswith("data:"):
            raise ValueError("Embed all images and buffers before exporting the GLB.")
    unsupported = {"KHR_draco_mesh_compression", "EXT_meshopt_compression",
                   "KHR_meshopt_compression", "KHR_texture_basisu"}
    if unsupported.intersection(document.get("extensionsRequired", [])):
        raise ValueError("Export an uncompressed GLB with PNG or JPEG textures.")

    nodes = document.get("nodes", [])
    active = document.get("scene", 0)
    scenes = document.get("scenes", [])
    if not isinstance(active, int) or not 0 <= active < len(scenes):
        raise ValueError("The GLB has no usable default scene.")
    pending = list(scenes[active].get("nodes", []))
    seen = set()
    names = set()
    while pending:
        index = pending.pop()
        if not isinstance(index, int) or not 0 <= index < len(nodes):
            raise ValueError("The GLB references an invalid node.")
        if index in seen:
            continue
        seen.add(index)
        names.add(nodes[index].get("name"))
        pending.extend(nodes[index].get("children", []))
    if not {"WheelRear", "WheelFront"} <= names:
        raise ValueError("The active scene must contain WheelRear and WheelFront.")
    return data


def create_scene(destination, rider):
    destination = destination.expanduser().absolute()
    if os.path.lexists(destination):
        raise FileExistsError(f"Destination already exists: {destination}")
    if destination.resolve().is_relative_to(TEMPLATE):
        raise ValueError("Choose a destination outside the bundled template.")
    model = read_rider(rider.expanduser()) if rider else None
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent, prefix=".cloud-pass-") as tmp:
        staged = Path(tmp) / "scene"
        shutil.copytree(TEMPLATE, staged)
        if model is not None:
            encoded = base64.b64encode(model).decode("ascii")
            (staged / "src" / "rider-data.js").write_text(
                f'window.riderModelBase64 = "{encoded}";\n', encoding="ascii"
            )
        # Claim the name exclusively, even when two callers finish staging together.
        children = list(staged.iterdir())
        destination.mkdir()
        moved = []
        try:
            for source in children:
                target = destination / source.name
                source.rename(target)
                moved.append(target)
        except BaseException:
            for target in reversed(moved):
                target.rename(staged / target.name)
            destination.rmdir()
            raise
    return destination / "index.html"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dest", type=Path, help="new project directory")
    parser.add_argument("--rider", type=Path, metavar="NORMALIZED.glb",
                        help="self-contained, meter-scale GLB with named wheel pivots")
    args = parser.parse_args()
    try:
        page = create_scene(args.dest, args.rider)
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        parser.exit(1, f"Could not create scene: {error}\n")
    print(page)


if __name__ == "__main__":
    main()
