from __future__ import annotations

import argparse
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from functools import lru_cache
import json
from pathlib import Path
import sys
from typing import Iterable
from urllib.request import Request, urlopen


APP_DIR = Path(__file__).resolve().parent
PACKAGE_DIR = APP_DIR / "python_packages"
if str(PACKAGE_DIR) not in sys.path:
    sys.path.insert(0, str(PACKAGE_DIR))

import cv2
import numpy as np


@dataclass(frozen=True)
class Comparison:
    same_source: bool
    good_matches: int
    inliers: int
    inlier_ratio: float
    textured_similarity: float
    overlap: float


@dataclass(frozen=True)
class Asset:
    key: str
    url: str
    image_type: str
    filename: str
    path: Path


@lru_cache(maxsize=512)
def _load_features(path_text: str):
    image = cv2.imread(path_text, cv2.IMREAD_GRAYSCALE)
    if image is None:
        raise OSError(f"图片无法读取：{path_text}")
    scale = min(1.0, 800.0 / max(image.shape))
    if scale < 1.0:
        image = cv2.resize(
            image,
            None,
            fx=scale,
            fy=scale,
            interpolation=cv2.INTER_AREA,
        )
    detector = cv2.SIFT_create(
        nfeatures=1800,
        contrastThreshold=0.02,
        edgeThreshold=10,
    )
    keypoints, descriptors = detector.detectAndCompute(image, None)
    return image, keypoints, descriptors


def compare_images(left: Path | str, right: Path | str) -> Comparison:
    left_image, left_points, left_descriptors = _load_features(str(Path(left).resolve()))
    right_image, right_points, right_descriptors = _load_features(str(Path(right).resolve()))
    empty = Comparison(False, 0, 0, 0.0, 0.0, 0.0)
    if left_descriptors is None or right_descriptors is None:
        return empty

    matches = cv2.BFMatcher(cv2.NORM_L2).knnMatch(
        left_descriptors,
        right_descriptors,
        k=2,
    )
    good = [first for first, second in matches if first.distance < 0.72 * second.distance]
    if len(good) < 8:
        return Comparison(False, len(good), 0, 0.0, 0.0, 0.0)

    left_coordinates = np.float32([left_points[item.queryIdx].pt for item in good])
    right_coordinates = np.float32([right_points[item.trainIdx].pt for item in good])
    transform, inlier_mask = cv2.findHomography(
        left_coordinates,
        right_coordinates,
        cv2.RANSAC,
        4.0,
    )
    if transform is None or inlier_mask is None:
        return Comparison(False, len(good), 0, 0.0, 0.0, 0.0)

    inliers = int(inlier_mask.sum())
    inlier_ratio = inliers / len(good)
    width, height = right_image.shape[1], right_image.shape[0]
    warped = cv2.warpPerspective(left_image, transform, (width, height))
    valid = cv2.warpPerspective(
        np.ones_like(left_image, dtype=np.uint8),
        transform,
        (width, height),
    ) > 0
    overlap = float(valid.mean())

    left_gradient = cv2.magnitude(
        cv2.Sobel(warped, cv2.CV_32F, 1, 0),
        cv2.Sobel(warped, cv2.CV_32F, 0, 1),
    )
    right_gradient = cv2.magnitude(
        cv2.Sobel(right_image, cv2.CV_32F, 1, 0),
        cv2.Sobel(right_image, cv2.CV_32F, 0, 1),
    )
    textured = valid & ((left_gradient > 40) | (right_gradient > 40))
    textured_similarity = 0.0
    if textured.any():
        difference = np.abs(warped.astype(np.int16) - right_image.astype(np.int16))
        textured_similarity = float(np.mean(difference[textured] < 24))

    same_source = (
        inliers >= 80
        and inlier_ratio >= 0.55
        and textured_similarity >= 0.60
    )
    return Comparison(
        same_source,
        len(good),
        inliers,
        round(inlier_ratio, 4),
        round(textured_similarity, 4),
        round(overlap, 4),
    )


def _base36(value: int) -> str:
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    if value == 0:
        return "0"
    output = ""
    while value:
        value, remainder = divmod(value, 36)
        output = digits[remainder] + output
    return output


def asset_set_key(assets: Iterable[Asset]) -> str:
    keys = sorted(asset.key for asset in assets)
    value = 2166136261
    for key in keys:
        for character in key:
            value ^= ord(character)
            value = (value * 16777619) & 0xFFFFFFFF
    return f"v2:{len(keys)}:{_base36(value)}"


def assets_from_state(state: dict, image_directory: Path, spu: str) -> list[Asset]:
    assets: dict[str, Asset] = {}
    for item in state.get("ITEMS", []):
        url = str(item.get("url") or "").strip()
        if item.get("spu") != spu or not url or item.get("demo") is True:
            continue
        key = f"url:{url}"
        if key in assets:
            continue
        assets[key] = Asset(
            key=key,
            url=url,
            image_type=str(item.get("type") or ""),
            filename=str(item.get("filename") or ""),
            path=image_directory / url.rsplit("/", 1)[-1],
        )
    return list(assets.values())


def _connected_groups(assets: list[Asset]) -> tuple[list[list[Asset]], dict[tuple[str, str], Comparison]]:
    parent = {asset.key: asset.key for asset in assets}
    comparisons: dict[tuple[str, str], Comparison] = {}

    def find(key: str) -> str:
        while parent[key] != key:
            parent[key] = parent[parent[key]]
            key = parent[key]
        return key

    def union(left: str, right: str) -> None:
        left_root, right_root = find(left), find(right)
        if left_root != right_root:
            parent[right_root] = left_root

    for left_index, left in enumerate(assets):
        for right in assets[left_index + 1 :]:
            if left.image_type != right.image_type:
                continue
            result = compare_images(left.path, right.path)
            comparisons[(left.key, right.key)] = result
            if result.same_source:
                union(left.key, right.key)

    grouped: dict[str, list[Asset]] = {}
    for asset in assets:
        grouped.setdefault(find(asset.key), []).append(asset)
    groups = [members for members in grouped.values() if len(members) >= 2]
    groups.sort(key=lambda members: min(assets.index(asset) for asset in members))
    return groups, comparisons


def update_family_state(
    state: dict,
    image_directory: Path,
    spu: str,
    only_type: str = "",
) -> tuple[dict, list[list[Asset]]]:
    assets = assets_from_state(state, image_directory, spu)
    existing = (state.get("IMAGE_FAMILIES") or {}).get(spu) or {}
    locked_groups = [group for group in existing.get("groups", []) if group.get("locked") is True]
    locked_keys = {key for group in locked_groups for key in group.get("memberKeys", [])}
    candidates = [
        asset
        for asset in assets
        if asset.key not in locked_keys and (not only_type or asset.image_type == only_type)
    ]
    automatic_groups, comparisons = _connected_groups(candidates)
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    output_groups = list(locked_groups)
    for index, members in enumerate(automatic_groups, start=1):
        member_keys = [asset.key for asset in members]
        pair_scores = [
            result.textured_similarity
            for (left, right), result in comparisons.items()
            if left in member_keys and right in member_keys and result.same_source
        ]
        output_groups.append(
            {
                "id": f"family-{spu}-scan-{index}",
                "type": members[0].image_type,
                "memberKeys": member_keys,
                "representativeKey": member_keys[0],
                "order": len(output_groups),
                "source": "auto",
                "confidence": round(min(pair_scores) if pair_scores else 0.0, 4),
                "locked": False,
            }
        )

    state["version"] = 5
    state.setdefault("IMAGE_FAMILIES", {})[spu] = {
        "groups": output_groups,
        "suggestions": [],
        "ignoredPairs": existing.get("ignoredPairs", []),
        "lastScanKey": asset_set_key(assets),
        "updatedAt": now,
    }
    return state, automatic_groups


def _read_state(server: str) -> tuple[dict, str]:
    with urlopen(f"{server.rstrip('/')}/api/state", timeout=30) as response:
        payload = json.load(response)
    state = payload.get("state")
    if not isinstance(state, dict):
        raise RuntimeError("数据库还没有可读取的页面资料")
    return state, str(payload.get("updatedAt") or "")


def _write_state(server: str, state: dict, version: str) -> None:
    data = json.dumps(state, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    request = Request(
        f"{server.rstrip('/')}/api/state",
        method="PUT",
        data=data,
        headers={
            "content-type": "application/json; charset=utf-8",
            "x-ozero-state-version": version,
        },
    )
    with urlopen(request, timeout=60) as response:
        payload = json.load(response)
    if not payload.get("ok"):
        raise RuntimeError("分组结果没有写入数据库")


def main() -> int:
    parser = argparse.ArgumentParser(description="按同一底图识别产品图片版本")
    parser.add_argument("--server", default="http://127.0.0.1:5090")
    parser.add_argument("--images", default=r"D:\AI-Control-Center\data\ozero-workbench\images")
    parser.add_argument("--spu", default="TD006")
    parser.add_argument("--type", default="")
    parser.add_argument("--write", action="store_true")
    arguments = parser.parse_args()

    state, version = _read_state(arguments.server)
    state, groups = update_family_state(
        state,
        Path(arguments.images),
        arguments.spu,
        arguments.type,
    )
    print(f"识别完成：{len(groups)} 组相同底图")
    for index, group in enumerate(groups, start=1):
        names = "、".join(asset.filename or asset.path.name for asset in group)
        print(f"{index:02d}｜{group[0].image_type}｜{len(group)} 张｜{names}")
    if arguments.write:
        _write_state(arguments.server, state, version)
        print("分组结果已写入数据库")
    else:
        print("当前仅预览，没有写入数据库")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
