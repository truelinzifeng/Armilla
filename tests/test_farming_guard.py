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

    def test_close_once_then_stop_on_repeat(self):
        self.assertFalse(self.check(self.normal))
        self.assertTrue(self.check(self.popup, self.normal, self.normal))
        self.ctx.tasker.post_stop.assert_not_called()
        self.check(("操作无效", "确定"))
        self.click.assert_called_once_with(640, 515)
        self.assert_fault()

    def test_still_blocked(self):
        self.check(self.popup, self.popup)
        self.assert_fault()

    def test_title_after_transition(self):
        self.check(self.popup, self.normal, ("TOUCH SCREEN",))
        self.assert_fault()

    def test_no_blind_tap(self):
        self.check(("操作无效", "返回标题"))
        self.click.assert_not_called()
        self.assert_fault()

    def test_new_run_and_expired_window(self):
        for stamp in ["run-a", "run-b", "run-b"]:
            if self.guard.last_run == stamp:
                self.guard.last_hit -= 61
            self.ctx.get_node_data.return_value["attach"]["asterloop_run_id"] = stamp
            self.check(self.popup, self.normal, self.normal)
        self.assertEqual(self.click.call_count, 3)
        self.ctx.tasker.post_stop.assert_not_called()


if __name__ == "__main__":
    unittest.main()
