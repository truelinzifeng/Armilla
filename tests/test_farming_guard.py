"""Run without an emulator or any real account data."""
import re
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace as NS
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "agent-patches/agent/custom"))
import farming_guard as fg


class PopupTest(unittest.TestCase):
    def setUp(self):
        self.guard = fg.InvalidOperationGuard()
        self.ctx = Mock()
        self.ctx.get_task_job.return_value.job_id = 91
        self.ctx.get_node_data.return_value = {"attach": {"asterloop_run_id": "run-test"}}
        self.ctx.tasker.stopping = False
        self.click = self.ctx.tasker.controller.post_click
        self.click.return_value.wait.return_value.succeeded = True
        self.frames = self.ctx.tasker.controller.post_screencap.return_value.wait.return_value.get
        self.popup = ("该操作无效。", "关闭")
        self.normal = ("选择助战",)

    @staticmethod
    def read(ctx, image, roi, expected):
        hits = [s for s in image if any(re.search(pattern, s) for pattern in expected)]
        return NS(hit=bool(hits), filtered_results=hits, box=NS(x=620, y=500, w=40, h=30))

    def check(self, *frames):
        self.frames.side_effect = frames
        with patch.object(fg, "_ocr", self.read), patch.object(fg.time, "sleep"):
            return self.guard.check(self.ctx, frames[0], force=True)

    def assert_fault(self):
        self.ctx.tasker.post_stop.assert_called_once()
        event = self.ctx.run_task.call_args.kwargs["pipeline_override"]["星回-周回保护"]["focus"]["asterloop_stage"]
        self.assertEqual(event["error_code"], "FGO_INVALID_OPERATION")
        self.assertEqual(event["run_id"], "run-test")
        self.assertIn("操作无效", event["detail"])

    def test_first_hit(self):
        self.assertFalse(self.check(self.normal))
        with patch.object(fg, "_snapshot", return_value="debug/screencap/test.png") as save:
            self.assertTrue(self.check(self.popup))
            self.check(self.popup)
            save.assert_called_once_with(self.popup)
        self.click.assert_not_called()
        self.assert_fault()

    def test_support_frames_bypass_poll_cooldown(self):
        self.assertFalse(self.check(self.normal))
        with patch.object(fg, "_ocr", self.read), patch.object(fg, "_snapshot") as save:
            save.return_value = "debug/screencap/test.png"
            frame = ("无法进行该操作",)
            self.assertTrue(self.guard.check(self.ctx, frame, force=True))
            save.assert_called_once_with(frame)
        self.assert_fault()
        self.click.assert_not_called()

    def test_variants(self):
        for text in ["操作無效", "无法进行该操作", "無 法 進 行 該 操 作", "該操作不合法",
                     "该操作不合法", "无法执行该操作", "無法執行該操作", "非 法 操 作"]:
            with self.subTest(text=text), patch.object(fg, "_ocr", self.read):
                self.assertTrue(fg._invalid(self.ctx, (text,)))

    def test_save_failure_still_stops(self):
        with patch.object(fg, "_snapshot", side_effect=OSError):
            self.check(("非法操作",))
        self.assert_fault()


if __name__ == "__main__":
    unittest.main()
