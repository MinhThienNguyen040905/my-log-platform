"""Package the exact approved ONNX files and a minimal serving image context."""

import argparse
import hashlib
import json
import shutil
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model-dir", type=Path, default=ROOT / "runs/xlmr-v2/onnx")
    parser.add_argument("--out", type=Path, default=ROOT / "runs/releases/xlmr-v2-int8")
    args = parser.parse_args()
    source, out = args.model_dir, args.out
    meta = json.loads((source / "model_meta.json").read_text(encoding="utf-8"))
    if meta.get("approved") is not True or meta.get("approval_record") != "approval.json":
        raise ValueError("An approved artifact and approval.json are required")
    approval = json.loads((source / "approval.json").read_text(encoding="utf-8"))
    model_file = meta["model_file"]
    if Path(model_file).name != model_file or not model_file.endswith(".onnx"):
        raise ValueError("Invalid ONNX filename in metadata")
    model_hash = sha256(source / model_file)
    if (model_hash != meta["artifact_sha256"] or model_hash != approval["artifact_sha256"]
            or meta["version"] != approval["version"] or not approval.get("checks")
            or not all(approval["checks"].values())):
        raise ValueError("Approval does not match the artifact or evaluation results")

    out.mkdir(parents=True, exist_ok=False)
    model_dir, context = out / "model", out / "image-context"
    model_dir.mkdir()
    context.mkdir()
    names = (model_file, "model_meta.json", "tokenizer.json", "approval.json")
    for name in names:
        shutil.copyfile(source / name, model_dir / name)
    for name in ("Dockerfile.serve", "requirements-serve.txt", "serve.py"):
        shutil.copyfile(ROOT / name, context / name)
    archive = out / f"{meta['version']}-approved.tar.gz"
    with tarfile.open(archive, "w:gz", compresslevel=3) as bundle:
        for name in names:
            bundle.add(model_dir / name, arcname=name, recursive=False)
    manifest = {
        "model_version": meta["version"],
        "approval_holdout_sha256": approval["holdout_sha256"],
        "model_files": {name: sha256(model_dir / name) for name in names},
        "image_context_files": {path.name: sha256(path) for path in sorted(context.iterdir())},
        "archive": {"name": archive.name, "sha256": sha256(archive), "bytes": archive.stat().st_size},
    }
    (out / "release-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
