"""Outbound pull worker for Cookbook Instagram/TikTok recipe imports.

Polls Firebase Cloud Functions (`socialImportPoll`) using a scoped
`SOCIAL_WORKER_TOKEN` (no inbound ports, no GCP service account on homelab),
downloads allowlisted social posts with `extractor.py`, uploads the cover photo,
submits caption-first, and uploads the MP4 only when Cloud Functions replies
`{"status": "need_video"}`.
"""

from __future__ import annotations

import logging
import os
import signal
import sys
import time
from pathlib import Path
from typing import Optional

import requests

from extractor import extract_in_dir, make_work_dir, sweep_stale

logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO"),
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger("social-import-worker")

HTTP_TIMEOUT_S = 30
UPLOAD_TIMEOUT_S = 120
SUBMIT_TIMEOUT_S = 240


class SocialImportWorker:
    def __init__(
        self,
        *,
        base_url: str,
        token: str,
        poll_interval_s: float = 10.0,
        burst_interval_s: float = 3.0,
        health_file: str = "/tmp/healthy",
        cookies_file: Optional[str] = None,
        session: Optional[requests.Session] = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.token = token
        self.poll_interval_s = poll_interval_s
        self.burst_interval_s = burst_interval_s
        self.health_file = Path(health_file)
        self.cookies_file = cookies_file or None
        self.session = session or requests.Session()
        self._stop = False

    def stop(self) -> None:
        self._stop = True

    def _headers(self) -> dict[str, str]:
        return {
            "Authorization": f"Bearer {self.token}",
            "Content-Type": "application/json",
        }

    def _touch_health(self) -> None:
        try:
            self.health_file.write_text(str(int(time.time())), encoding="utf-8")
        except OSError as exc:
            logger.warning("Failed to update health file %s: %s", self.health_file, exc)

    def poll_once(self) -> Optional[dict]:
        resp = self.session.post(
            f"{self.base_url}/socialImportPoll",
            headers=self._headers(),
            json={},
            timeout=HTTP_TIMEOUT_S,
        )
        if resp.status_code == 204:
            self._touch_health()
            return None
        resp.raise_for_status()
        self._touch_health()
        return resp.json()

    def _upload_bytes(self, signed_url: str, data: bytes, content_type: str) -> None:
        resp = self.session.put(
            signed_url,
            data=data,
            headers={"Content-Type": content_type},
            timeout=UPLOAD_TIMEOUT_S,
        )
        resp.raise_for_status()

    def _upload_file(self, signed_url: str, path: str, content_type: str) -> None:
        with open(path, "rb") as fh:
            resp = self.session.put(
                signed_url,
                data=fh,
                headers={"Content-Type": content_type},
                timeout=UPLOAD_TIMEOUT_S,
            )
        resp.raise_for_status()

    def _submit(self, payload: dict) -> dict:
        resp = self.session.post(
            f"{self.base_url}/socialImportSubmit",
            headers=self._headers(),
            json=payload,
            timeout=SUBMIT_TIMEOUT_S,
        )
        resp.raise_for_status()
        return resp.json()

    def process_job(self, job: dict) -> str:
        job_id = job["jobId"]
        uid = job["uid"]
        source_url = job["sourceUrl"]
        lease_token = job.get("leaseToken")
        paths = job.get("paths") or {}
        upload_urls = job.get("uploadUrls") or {}

        def _with_lease(payload: dict) -> dict:
            if lease_token:
                return {**payload, "leaseToken": lease_token}
            return payload

        logger.info("Claimed job %s (%s)", job_id, source_url)

        with make_work_dir() as work:
            outcome = extract_in_dir(source_url, work, cookies_file=self.cookies_file)
            self._touch_health()
            if not outcome.ok:
                logger.warning(
                    "Extraction failed for %s: %s (%s)",
                    job_id,
                    outcome.error_reason,
                    outcome.error_detail,
                )
                self._submit(
                    _with_lease(
                        {
                            "jobId": job_id,
                            "uid": uid,
                            "phase": "error",
                            "canonicalUrl": source_url,
                            "errorReason": outcome.error_reason or "extractor_error",
                            "errorDetail": outcome.error_detail or "",
                        }
                    )
                )
                self._touch_health()
                return "error"

            cover_path = None
            if outcome.cover_bytes and upload_urls.get("cover") and paths.get("cover"):
                try:
                    self._upload_bytes(
                        upload_urls["cover"],
                        outcome.cover_bytes,
                        outcome.cover_mime or "image/jpeg",
                    )
                    cover_path = paths["cover"]
                except Exception as exc:
                    logger.warning("Cover upload failed for %s (continuing): %s", job_id, exc)
                self._touch_health()

            has_video = bool(outcome.video_path and upload_urls.get("video") and paths.get("video"))
            caption_res = self._submit(
                _with_lease(
                    {
                        "jobId": job_id,
                        "uid": uid,
                        "phase": "caption",
                        "canonicalUrl": outcome.canonical_url,
                        "poster": outcome.poster,
                        "caption": outcome.caption,
                        "coverPath": cover_path,
                        "hasVideo": has_video,
                    }
                )
            )
            self._touch_health()
            status = caption_res.get("status")
            if status != "need_video":
                logger.info("Job %s completed in caption phase (%s)", job_id, status)
                return status or "done"

            video_upload_url = caption_res.get("videoUploadUrl") or upload_urls.get("video")
            if not outcome.video_path or not video_upload_url or not paths.get("video"):
                logger.warning("Job %s requested video but no local video available", job_id)
                return "failed"

            logger.info("Caption incomplete for %s; uploading MP4 for video pass", job_id)
            self._touch_health()
            self._upload_file(
                video_upload_url,
                outcome.video_path,
                outcome.video_mime or "video/mp4",
            )
            self._touch_health()
            video_res = self._submit(
                _with_lease(
                    {
                        "jobId": job_id,
                        "uid": uid,
                        "phase": "video",
                        "canonicalUrl": outcome.canonical_url,
                        "poster": outcome.poster,
                        "caption": outcome.caption,
                        "coverPath": cover_path,
                        "videoPath": paths["video"],
                        "videoMimeType": outcome.video_mime or "video/mp4",
                    }
                )
            )
            self._touch_health()
            final_status = video_res.get("status") or "done"
            logger.info("Job %s completed in video phase (%s)", job_id, final_status)
            return final_status

    def run_forever(self) -> None:
        sweep_stale()
        backoff_s = self.poll_interval_s
        logger.info(
            "Worker started (poll=%ss, burst=%ss, cookies=%s)",
            self.poll_interval_s,
            self.burst_interval_s,
            "enabled" if self.cookies_file else "disabled",
        )

        while not self._stop:
            try:
                job = self.poll_once()
                backoff_s = self.poll_interval_s
                if job is None:
                    self._sleep(self.poll_interval_s)
                    continue

                self.process_job(job)
                self._sleep(self.burst_interval_s)
            except Exception as exc:
                logger.error("Poll/process cycle error: %s", exc)
                self._sleep(backoff_s)
                backoff_s = min(backoff_s * 2, 60.0)

        logger.info("Worker stopped cleanly")

    def _sleep(self, seconds: float) -> None:
        deadline = time.monotonic() + seconds
        while not self._stop and time.monotonic() < deadline:
            time.sleep(min(0.5, deadline - time.monotonic()))


def main() -> int:
    base_url = os.environ.get("FUNCTIONS_BASE_URL", "").strip()
    token = os.environ.get("SOCIAL_WORKER_TOKEN", "").strip()
    if not base_url or not token:
        logger.error("FUNCTIONS_BASE_URL and SOCIAL_WORKER_TOKEN must be set")
        return 1

    worker = SocialImportWorker(
        base_url=base_url,
        token=token,
        poll_interval_s=float(os.environ.get("POLL_INTERVAL_S", "10")),
        burst_interval_s=float(os.environ.get("BURST_INTERVAL_S", "3")),
        health_file=os.environ.get("HEALTH_FILE", "/tmp/healthy"),
        cookies_file=os.environ.get("COOKIES_FILE", "").strip() or None,
    )

    def _handle_signal(signum, _frame):
        logger.info("Received signal %s; shutting down after current cycle...", signum)
        worker.stop()

    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)

    worker.run_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())
