import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

WORKER_DIR = Path(__file__).resolve().parent.parent
if str(WORKER_DIR) not in sys.path:
    sys.path.insert(0, str(WORKER_DIR))

# Provide lightweight stub for requests if host test env lacks third-party deps.
if "requests" not in sys.modules:
    req_stub = types.ModuleType("requests")

    class _DummySession:
        pass

    req_stub.Session = _DummySession
    sys.modules["requests"] = req_stub

import extractor  # noqa: E402
import worker  # noqa: E402


class _FakeIE:
    def __init__(self, prefixes):
        self._prefixes = prefixes

    def suitable(self, url: str) -> bool:
        return any(p in url for p in self._prefixes)


FAKE_ALLOWED = (
    ("Instagram", _FakeIE(("instagram.com/", "instagr.am/")), "Instagram"),
    ("TikTok", _FakeIE(("tiktok.com/",)), "TikTok"),
    ("TikTok", _FakeIE(("vm.tiktok.com/",)), "vm.tiktok"),
)


class ExtractorTests(unittest.TestCase):
    def test_match_platform_allowlists_instagram_and_tiktok_only(self):
        with mock.patch.object(extractor, "_allowed_extractors", return_value=FAKE_ALLOWED):
            self.assertEqual(
                extractor.match_platform("https://www.instagram.com/reel/ABC123/"), "Instagram"
            )
            self.assertEqual(
                extractor.match_platform("https://vm.tiktok.com/ZM12345/"), "TikTok"
            )
            self.assertIsNone(extractor.match_platform("http://127.0.0.1:3001/api/health"))
            self.assertIsNone(extractor.match_platform("http://192.168.1.10/secret"))
            self.assertIsNone(extractor.match_platform("https://www.youtube.com/watch?v=123"))

    def test_format_poster_instagram_and_tiktok(self):
        self.assertEqual(
            extractor.format_poster("Instagram", {"channel": "chef_dan", "uploader": "Dan Kitchen"}),
            "@chef_dan (Dan Kitchen)",
        )
        self.assertEqual(
            extractor.format_poster("Instagram", {"channel": "@chef_dan", "uploader": "chef_dan"}),
            "@chef_dan",
        )
        self.assertEqual(
            extractor.format_poster("TikTok", {"uploader": "tiktok_cook", "channel": "TikTok Cook"}),
            "@tiktok_cook (TikTok Cook)",
        )

    def test_classify_error(self):
        reason, _ = extractor.classify_error("ERROR: [Instagram] abc: Empty media response")
        self.assertEqual(reason, "login_required")
        reason, _ = extractor.classify_error("ERROR: Video unavailable (404)")
        self.assertEqual(reason, "unavailable")
        reason, _ = extractor.classify_error("ERROR: Some unexpected extractor failure")
        self.assertEqual(reason, "extractor_error")

    def test_build_yt_dlp_cmd_includes_allowlist_and_optional_cookies(self):
        with tempfile.TemporaryDirectory() as tmp:
            cookies = os.path.join(tmp, "cookies.txt")
            Path(cookies).write_text("# Netscape HTTP Cookie File\n", encoding="utf-8")

            with mock.patch.object(extractor, "_allowed_extractors", return_value=FAKE_ALLOWED):
                cmd_no_cookies = extractor.build_yt_dlp_cmd(
                    "https://www.instagram.com/reel/ABC/", tmp
                )
                self.assertIn("--use-extractors", cmd_no_cookies)
                self.assertIn("Instagram,TikTok,vm.tiktok", cmd_no_cookies)
                self.assertNotIn("--cookies", cmd_no_cookies)

                cmd_with_cookies = extractor.build_yt_dlp_cmd(
                    "https://www.instagram.com/reel/ABC/", tmp, cookies_file=cookies
                )
                self.assertIn("--cookies", cmd_with_cookies)
                self.assertIn(cookies, cmd_with_cookies)


class WorkerFlowTests(unittest.TestCase):
    def test_caption_first_skips_video_upload_when_done(self):
        session = mock.MagicMock()
        submit_resp = mock.MagicMock()
        submit_resp.json.return_value = {"status": "done", "recipeName": "פסטה"}
        session.post.return_value = submit_resp
        session.put.return_value = mock.MagicMock()

        with tempfile.TemporaryDirectory() as tmp:
            video_file = os.path.join(tmp, "abc.mp4")
            Path(video_file).write_bytes(b"fake-mp4")
            outcome = extractor.ExtractionOutcome(
                ok=True,
                platform="Instagram",
                canonical_url="https://www.instagram.com/reel/ABC/",
                poster="@chef_dan",
                caption="Full recipe caption...",
                cover_bytes=b"fake-jpg",
                cover_mime="image/jpeg",
                video_path=video_file,
                video_mime="video/mp4",
            )

            w = worker.SocialImportWorker(
                base_url="https://cf.example.test",
                token="tok",
                health_file=os.path.join(tmp, "healthy"),
                session=session,
            )

            with mock.patch.object(worker, "extract_in_dir", return_value=outcome):
                status = w.process_job(
                    {
                        "jobId": "j1",
                        "uid": "u1",
                        "sourceUrl": "https://www.instagram.com/reel/ABC/",
                        "paths": {
                            "cover": "users/u1/import-temp/j1/cover.jpg",
                            "video": "users/u1/import-temp/j1/video.mp4",
                        },
                        "uploadUrls": {
                            "cover": "https://upload.test/cover",
                            "video": "https://upload.test/video",
                        },
                    }
                )

            self.assertEqual(status, "done")
            # Only cover uploaded, never MP4
            self.assertEqual(session.put.call_count, 1)
            self.assertEqual(session.put.call_args.args[0], "https://upload.test/cover")
            self.assertEqual(session.post.call_count, 1)

    def test_uploads_video_only_when_submit_requests_need_video(self):
        session = mock.MagicMock()
        caption_resp = mock.MagicMock()
        caption_resp.json.return_value = {"status": "need_video"}
        video_resp = mock.MagicMock()
        video_resp.json.return_value = {"status": "done", "recipeName": "שקשוקה"}
        session.post.side_effect = [caption_resp, video_resp]
        session.put.return_value = mock.MagicMock()

        with tempfile.TemporaryDirectory() as tmp:
            video_file = os.path.join(tmp, "abc.mp4")
            Path(video_file).write_bytes(b"fake-mp4")
            outcome = extractor.ExtractionOutcome(
                ok=True,
                platform="TikTok",
                canonical_url="https://www.tiktok.com/@c/video/1",
                poster="@c",
                caption="Watch video!",
                cover_bytes=b"fake-jpg",
                cover_mime="image/jpeg",
                video_path=video_file,
                video_mime="video/mp4",
            )

            w = worker.SocialImportWorker(
                base_url="https://cf.example.test",
                token="tok",
                health_file=os.path.join(tmp, "healthy"),
                session=session,
            )

            with mock.patch.object(worker, "extract_in_dir", return_value=outcome):
                status = w.process_job(
                    {
                        "jobId": "j2",
                        "uid": "u1",
                        "sourceUrl": "https://www.tiktok.com/@c/video/1",
                        "paths": {
                            "cover": "users/u1/import-temp/j2/cover.jpg",
                            "video": "users/u1/import-temp/j2/video.mp4",
                        },
                        "uploadUrls": {
                            "cover": "https://upload.test/cover",
                            "video": "https://upload.test/video",
                        },
                    }
                )

            self.assertEqual(status, "done")
            self.assertEqual(session.put.call_count, 2)
            self.assertEqual(session.post.call_count, 2)

    def test_forwards_lease_token_prefers_refreshed_video_url_and_touches_health(self):
        session = mock.MagicMock()
        caption_resp = mock.MagicMock()
        caption_resp.json.return_value = {
            "status": "need_video",
            "videoUploadUrl": "https://upload.test/video-refreshed",
        }
        video_resp = mock.MagicMock()
        video_resp.json.return_value = {"status": "done", "recipeName": "פסטה"}
        session.post.side_effect = [caption_resp, video_resp]
        session.put.return_value = mock.MagicMock()

        with tempfile.TemporaryDirectory() as tmp:
            video_file = os.path.join(tmp, "abc.mp4")
            Path(video_file).write_bytes(b"fake-mp4")
            outcome = extractor.ExtractionOutcome(
                ok=True,
                platform="Instagram",
                canonical_url="https://www.instagram.com/reel/XYZ/",
                poster="@chef",
                caption="Watch video!",
                cover_bytes=b"fake-jpg",
                cover_mime="image/jpeg",
                video_path=video_file,
                video_mime="video/mp4",
            )

            health_path = os.path.join(tmp, "healthy")
            w = worker.SocialImportWorker(
                base_url="https://cf.example.test",
                token="tok",
                health_file=health_path,
                session=session,
            )

            with (
                mock.patch.object(worker, "extract_in_dir", return_value=outcome),
                mock.patch.object(w, "_touch_health", wraps=w._touch_health) as touch_spy,
            ):
                status = w.process_job(
                    {
                        "jobId": "j3",
                        "uid": "u1",
                        "sourceUrl": "https://www.instagram.com/reel/XYZ/",
                        "leaseToken": "lease-abc-123",
                        "paths": {
                            "cover": "users/u1/import-temp/j3/cover.jpg",
                            "video": "users/u1/import-temp/j3/video.mp4",
                        },
                        "uploadUrls": {
                            "cover": "https://upload.test/cover",
                            "video": "https://upload.test/video-initial",
                        },
                    }
                )

            self.assertEqual(status, "done")
            self.assertTrue(os.path.exists(health_path))
            # Touched after extract, cover upload, caption submit, before/after video upload, video submit
            self.assertGreaterEqual(touch_spy.call_count, 5)
            # Refreshed videoUploadUrl from need_video response is preferred over initial claim URL
            self.assertEqual(session.put.call_args_list[0].args[0], "https://upload.test/cover")
            self.assertEqual(
                session.put.call_args_list[1].args[0], "https://upload.test/video-refreshed"
            )
            # leaseToken forwarded on both caption and video submit calls
            self.assertEqual(session.post.call_args_list[0].kwargs["json"]["leaseToken"], "lease-abc-123")
            self.assertEqual(session.post.call_args_list[1].kwargs["json"]["leaseToken"], "lease-abc-123")

    def test_forwards_lease_token_on_error_phase_and_touches_health(self):
        session = mock.MagicMock()
        err_resp = mock.MagicMock()
        err_resp.json.return_value = {"status": "failed"}
        session.post.return_value = err_resp

        with tempfile.TemporaryDirectory() as tmp:
            outcome = extractor.ExtractionOutcome(
                ok=False,
                platform="Instagram",
                error_reason="login_required",
                error_detail="Empty media response",
            )
            w = worker.SocialImportWorker(
                base_url="https://cf.example.test",
                token="tok",
                health_file=os.path.join(tmp, "healthy"),
                session=session,
            )

            with (
                mock.patch.object(worker, "extract_in_dir", return_value=outcome),
                mock.patch.object(w, "_touch_health", wraps=w._touch_health) as touch_spy,
            ):
                status = w.process_job(
                    {
                        "jobId": "j4",
                        "uid": "u1",
                        "sourceUrl": "https://www.instagram.com/reel/PRIV/",
                        "leaseToken": "lease-err-456",
                    }
                )

            self.assertEqual(status, "error")
            self.assertGreaterEqual(touch_spy.call_count, 2)
            payload = session.post.call_args.kwargs["json"]
            self.assertEqual(payload["phase"], "error")
            self.assertEqual(payload["leaseToken"], "lease-err-456")


if __name__ == "__main__":
    unittest.main()
