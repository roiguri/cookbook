"""Sandboxed yt-dlp extractor for Instagram and TikTok recipe posts.

Ported from the battle-tested allowlisted extractor pattern:
- Pre-matches URLs against InstagramIE, TikTokIE, and TikTokVMIE (regex only,
  no network) and passes `--use-extractors Instagram,TikTok,vm.tiktok` so
  yt-dlp's generic extractor is unreachable (SSRF-safe on a home network).
- Runs yt-dlp in a bare environment with `--ignore-config --no-cache-dir`.
- Uses progressive 540p format selection (`-S res:540,+size`) with
  `--ignore-no-formats-error` so photo/caption-only posts still yield
  `.info.json` and cover thumbnails without requiring ffmpeg.
"""

from __future__ import annotations

import dataclasses
import glob
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from typing import Optional

TMP_DIR = os.environ.get("SOCIAL_TMP_DIR", "/tmp/cookbook-social-import")
STALE_S = 3600
MAX_BYTES = 50 * 1024 * 1024
COVER_MAX_BYTES = 10 * 1024 * 1024
DOWNLOAD_TIMEOUT_S = 60
CAPTION_MAX_CHARS = 6000
COVER_MARKER = ".cover."

FORMAT_SORT = "res:540,+size"
FORMAT_SELECTOR = (
    "b[vcodec!=none][acodec!=none][protocol^=http]/"
    "b[protocol^=http][format_id!*=dash]"
)
VIDEO_MIMES = {"mp4": "video/mp4", "webm": "video/webm"}
IMAGE_MIMES = {
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
    "png": "image/png",
}


@dataclasses.dataclass
class ExtractionOutcome:
    ok: bool
    platform: Optional[str] = None
    canonical_url: str = ""
    poster: str = ""
    caption: str = ""
    cover_bytes: Optional[bytes] = None
    cover_mime: Optional[str] = None
    video_path: Optional[str] = None
    video_mime: Optional[str] = None
    error_reason: Optional[str] = None
    error_detail: Optional[str] = None


def _allowed_extractors():
    from yt_dlp.extractor.instagram import InstagramIE
    from yt_dlp.extractor.tiktok import TikTokIE, TikTokVMIE

    return (
        ("Instagram", InstagramIE, "Instagram"),
        ("TikTok", TikTokIE, "TikTok"),
        ("TikTok", TikTokVMIE, "vm.tiktok"),
    )


def match_platform(url: str) -> Optional[str]:
    """Return 'Instagram', 'TikTok', or None without touching the network."""
    if not isinstance(url, str) or not url.strip():
        return None
    for platform, ie, _ in _allowed_extractors():
        if ie.suitable(url.strip()):
            return platform
    return None


def sweep_stale(tmp_dir: str = TMP_DIR, stale_s: int = STALE_S) -> None:
    """Remove leftover temp directories from killed worker runs."""
    if not os.path.isdir(tmp_dir):
        return
    cutoff = time.time() - stale_s
    for path in glob.glob(os.path.join(tmp_dir, "*")):
        try:
            if os.path.getmtime(path) < cutoff:
                shutil.rmtree(path, ignore_errors=True)
        except OSError:
            pass


def classify_error(stderr: str) -> tuple[str, str]:
    """Map yt-dlp stderr to a structured (error_reason, detail) pair."""
    error_line = next(
        (ln for ln in (stderr or "").splitlines() if ln.startswith("ERROR:")),
        (stderr or "").strip(),
    )
    low = error_line.lower()
    if "empty media response" in low or "login" in low or "cookies" in low:
        return "login_required", error_line[:250]
    if "private" in low or "not available" in low or "unavailable" in low or "404" in low:
        return "unavailable", error_line[:250]
    return "extractor_error", error_line[:250]


def format_poster(platform: str, info: dict) -> str:
    """Deterministically format creator attribution from yt-dlp metadata."""
    if platform == "Instagram":
        handle, name = info.get("channel"), info.get("uploader")
    else:
        handle, name = info.get("uploader"), info.get("channel")

    handle = handle.strip().lstrip("@") if isinstance(handle, str) and handle.strip() else ""
    name = name.strip() if isinstance(name, str) and name.strip() else ""

    if handle and name and name.lower() != handle.lower():
        return f"@{handle} ({name})"
    if handle:
        return f"@{handle}"
    return name


def _load_info(work: str) -> Optional[dict]:
    for path in glob.glob(os.path.join(work, "*.info.json")):
        try:
            with open(path, encoding="utf-8") as fh:
                return json.load(fh)
        except (OSError, ValueError):
            return None
    return None


def _find_cover(work: str) -> tuple[Optional[bytes], Optional[str]]:
    for path in glob.glob(os.path.join(work, f"*{COVER_MARKER}*")):
        if os.path.isfile(path) and 0 < os.path.getsize(path) <= COVER_MAX_BYTES:
            ext = path.rsplit(".", 1)[-1].lower()
            mime = IMAGE_MIMES.get(ext, "image/jpeg")
            with open(path, "rb") as fh:
                return fh.read(), mime
    return None, None


def _find_video(work: str) -> tuple[Optional[str], Optional[str]]:
    for path in glob.glob(os.path.join(work, "*")):
        if (
            os.path.isfile(path)
            and not path.endswith((".info.json", ".part", ".ytdl"))
            and COVER_MARKER not in path
        ):
            ext = path.rsplit(".", 1)[-1].lower()
            mime = VIDEO_MIMES.get(ext)
            if mime:
                return path, mime
    return None, None


def build_yt_dlp_cmd(url: str, work: str, cookies_file: Optional[str] = None) -> list[str]:
    extractors = ",".join(name for _, _, name in _allowed_extractors())
    cmd = [
        sys.executable,
        "-m",
        "yt_dlp",
        "--ignore-config",
        "--no-cache-dir",
        "--no-playlist",
        "--no-progress",
        "--no-warnings",
        "--use-extractors",
        extractors,
        "--socket-timeout",
        "15",
        "-S",
        FORMAT_SORT,
        "-f",
        FORMAT_SELECTOR,
        "--max-filesize",
        str(MAX_BYTES),
        "--ignore-no-formats-error",
        "--write-info-json",
        "--write-thumbnail",
        "-P",
        work,
        "-o",
        "%(id)s.%(ext)s",
        "-o",
        f"thumbnail:%(id)s{COVER_MARKER}%(ext)s",
    ]
    if cookies_file and os.path.isfile(cookies_file):
        cmd.extend(["--cookies", cookies_file])
    cmd.extend(["--", url])
    return cmd


def extract_in_dir(
    url: str,
    work: str,
    *,
    timeout_s: int = DOWNLOAD_TIMEOUT_S,
    cookies_file: Optional[str] = None,
) -> ExtractionOutcome:
    """Run sandboxed yt-dlp into `work` and parse metadata, cover, and video."""
    platform = match_platform(url)
    if not platform:
        return ExtractionOutcome(
            ok=False,
            error_reason="unsupported_site",
            error_detail="URL is not an allowlisted Instagram or TikTok link",
        )

    cmd = build_yt_dlp_cmd(url, work, cookies_file=cookies_file)
    env = {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HOME": work,
        "LANG": "C.UTF-8",
    }

    try:
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout_s,
            env=env,
        )
    except subprocess.TimeoutExpired:
        return ExtractionOutcome(
            ok=False,
            platform=platform,
            error_reason="timeout",
            error_detail="yt-dlp download timed out",
        )

    if proc.returncode != 0:
        reason, detail = classify_error(proc.stderr)
        return ExtractionOutcome(
            ok=False,
            platform=platform,
            error_reason=reason,
            error_detail=detail,
        )

    info = _load_info(work)
    if info is None:
        return ExtractionOutcome(
            ok=False,
            platform=platform,
            error_reason="extractor_error",
            error_detail="yt-dlp succeeded but wrote no .info.json",
        )

    canonical_url = (info.get("webpage_url") or url).strip()
    poster = format_poster(platform, info)
    caption = (info.get("description") or "").strip()[:CAPTION_MAX_CHARS]
    cover_bytes, cover_mime = _find_cover(work)
    video_path, video_mime = _find_video(work)

    return ExtractionOutcome(
        ok=True,
        platform=platform,
        canonical_url=canonical_url,
        poster=poster,
        caption=caption,
        cover_bytes=cover_bytes,
        cover_mime=cover_mime,
        video_path=video_path,
        video_mime=video_mime,
    )


def make_work_dir(tmp_dir: str = TMP_DIR) -> tempfile.TemporaryDirectory:
    os.makedirs(tmp_dir, exist_ok=True)
    return tempfile.TemporaryDirectory(dir=tmp_dir)
