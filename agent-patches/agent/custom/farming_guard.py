"""Run-scoped checks on pipeline polls and native battle waits. No background clicks."""
import time


def identity(context):
    if not hasattr(context, "get_task_job"):
        return {}
    node = context.get_node_data("原生自动战斗_多次入口") or {}
    stamp = (node.get("attach") or {}).get("asterloop_run_id")
    result = {"root_task_id": int(context.get_task_job().job_id)}
    if stamp:
        result["run_id"] = stamp
    return result


def emit(context, key, payload):
    node = "星回-周回保护" if key == "asterloop_stage" else "星回-换人进度"
    return context.run_task(node, pipeline_override={node: {
        "action": {"type": "DoNothing"}, "next": [], "on_error": [],
        "pre_delay": 0, "post_delay": 0, "focus": {key: payload},
    }})


def turn_settled(context, turn):
    try:
        owner = identity(context)
        if owner.get("run_id"):
            emit(context, "asterloop_stage", dict(owner, stage="战斗", node="回合结算",
                 status="succeeded", turn=turn, detail=f"第{turn}回合完成"))
    except Exception:
        # Diagnostics must never change a battle outcome.
        return


def _ocr(context, image, roi, expected):
    from maa.pipeline import JOCR
    if image is None:
        raise ValueError("missing frame")
    result = context.run_recognition_direct("OCR", JOCR(expected=expected, roi=roi, threshold=0.8), image)
    if result is None:
        raise ValueError("missing OCR result")
    return result


def _invalid(context, image):
    patterns = [
        r"操\s*作\s*[无無]\s*效",
        r"[无無]\s*法\s*[进進]\s*行\s*[该該]\s*操\s*作",
        r"[该該]\s*操\s*作\s*不\s*合\s*法",
        r"[无無]\s*法\s*[执執]\s*行\s*[该該]\s*操\s*作",
        r"非\s*法\s*操\s*作",
    ]
    return _ocr(context, image, [140, 80, 1000, 440], patterns).hit


def _snapshot(image):
    import cv2
    from datetime import datetime
    from pathlib import Path
    path = Path("debug/screencap/diagnostics") / datetime.now().strftime("invalid_operation_%Y%m%d_%H%M%S_%f.png")
    path.parent.mkdir(parents=True, exist_ok=True)
    ok, data = cv2.imencode(".png", image)
    if not ok:
        raise ValueError("png")
    data.tofile(str(path))
    return path.as_posix()


class InvalidOperationGuard:
    def __init__(self):
        self.last_run = None
        self.next_check = 0
        self.busy = False
        self.stopped = False

    def check(self, context, image=None, *, force=False):
        now = time.monotonic()
        if self.busy or (not force and now < self.next_check):
            return False
        self.busy = True
        self.next_check = now + 1.5
        try:
            owner = identity(context)
            stamp = owner.get("run_id")
            if not stamp or context.tasker.stopping:
                return False
            if stamp != self.last_run:
                self.last_run, self.stopped = stamp, False
            if self.stopped:
                return True
            if image is None:
                image = context.tasker.controller.cached_image
            if image is None or not _invalid(context, image):
                return False
            self.stopped = True
            reason = "检测到操作无效或非法操作弹窗，已中止周回。"
            try:
                reason += "现场截图：" + _snapshot(image)
            except Exception:
                reason += "现场截图保存失败。"
            try:
                emit(context, "asterloop_stage", dict(owner, stage="游戏弹窗", node="操作无效",
                     status="failed", error_code="FGO_INVALID_OPERATION", detail=reason))
            finally:
                context.tasker.post_stop()
            return True
        finally:
            self.busy = False


guard = InvalidOperationGuard()


def check_popup(context, image=None, *, force=False):
    try:
        return guard.check(context, image, force=force)
    except Exception as exc:
        import mfaalog
        mfaalog.diagnostic(f"[周回保护] 识别不可用：{type(exc).__name__}")
        return guard.stopped
