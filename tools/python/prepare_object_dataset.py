"""Live object export -> COCO/YOLO dataset (without training)."""
from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--export", required=True, help="JSON from /datasets/:id/live-export")
    parser.add_argument("--root", default="data", help="blob root")
    parser.add_argument("--out", required=True, help="output dataset directory")
    args = parser.parse_args()

    payload = json.loads(Path(args.export).read_text())
    root = Path(args.root)
    out = Path(args.out)
    images_dir = out / "images"
    labels_dir = out / "labels"
    images_dir.mkdir(parents=True, exist_ok=True)
    labels_dir.mkdir(parents=True, exist_ok=True)

    categories: dict[str, int] = {}
    coco = {"images": [], "annotations": [], "categories": []}
    for index, image in enumerate(payload.get("images", []), start=1):
        source = root / str(image["frame_key"])
        if not source.exists():
            continue
        target = images_dir / f"{image['id']}.jpg"
        shutil.copy2(source, target)
        width = int(image.get("width") or 1280)
        height = int(image.get("height") or 720)
        coco["images"].append({
            "id": index,
            "file_name": f"images/{target.name}",
            "width": width,
            "height": height,
        })
        for annotation in payload.get("annotations", []):
            if annotation.get("image_id") != image["id"]:
                continue
            category = str(annotation.get("category_id") or "object")
            if category not in categories:
                categories[category] = len(categories) + 1
                coco["categories"].append({"id": categories[category], "name": category})
            x1, y1, x2, y2 = [float(v) for v in annotation["bbox"]]
            coco["annotations"].append({
                "id": len(coco["annotations"]) + 1,
                "image_id": index,
                "category_id": categories[category],
                "bbox": [x1 * width, y1 * height, (x2 - x1) * width, (y2 - y1) * height],
                "area": (x2 - x1) * width * (y2 - y1) * height,
                "iscrowd": 0,
            })
            with (labels_dir / f"{image['id']}.txt").open("a") as label:
                label.write(
                    f"{categories[category] - 1} "
                    f"{(x1 + x2) / 2:.6f} {(y1 + y2) / 2:.6f} "
                    f"{x2 - x1:.6f} {y2 - y1:.6f}\n"
                )

    (out / "coco.json").write_text(json.dumps(coco, ensure_ascii=False, indent=2))
    (out / "classes.txt").write_text("\n".join(categories) + ("\n" if categories else ""))
    print(json.dumps({"ok": True, "images": len(coco["images"]), "annotations": len(coco["annotations"]), "categories": len(categories)}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
