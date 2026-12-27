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
    return _ocr(context, image, [180, 100, 920, 385], ["(该|該)?操 *作 *(无|無) *效"]).hit


def _fresh(context):
    return context.tasker.controller.post_screencap().wait().get()


class InvalidOperationGuard:
    def __init__(self):
        self.last_run = None
        self.last_hit = None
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
                self.last_run, self.last_hit, self.stopped = stamp, None, False
            if self.stopped:
                return True
            if image is None:
                image = context.tasker.controller.cached_image
            if image is None or not _invalid(context, image):
                return False
            # A cached frame alone never authorizes a click or a second occurrence.
            try:
                fresh = _fresh(context)
                if not _invalid(context, fresh):
                    return False
                reason = self._handle(context, fresh, time.monotonic())
            except Exception:
                reason = "检测到「操作无效」，无法安全复核游戏画面。"
            if reason and not context.tasker.stopping:
                self.stopped = True
                try:
                    emit(context, "asterloop_stage", dict(owner, stage="游戏弹窗", node="操作无效",
                         status="failed", error_code="FGO_INVALID_OPERATION", detail=reason))
                finally:
                    context.tasker.post_stop()
            return True
        finally:
            self.busy = False

    def _handle(self, context, image, now):
        if self.last_hit is not None and now - self.last_hit <= 60:
            return "60 秒内再次出现「操作无效」，已中止周回。"
        self.last_hit = now
        button = _ocr(context, image, [490, 395, 300, 245],
                      ["^(关 *闭|關 *閉|确 *定|確 *定|OK)$"])
        if not button.hit or not button.box or len(button.filtered_results) != 1:
            return "检测到「操作无效」，未找到唯一的安全关闭按钮。"
        box = button.box
        x, y = box.x + box.w // 2, box.y + box.h // 2
        if not (560 <= x <= 720 and 395 <= y <= 640):
            return "检测到「操作无效」，关闭按钮位置异常。"
        if context.tasker.stopping:
            return None
        if not context.tasker.controller.post_click(x, y).wait().succeeded:
            return "「操作无效」弹窗关闭失败。"
        # Two independent captures cover the transition away from the dialog.
        for delay in (0.65, 0.85):
            time.sleep(delay)
            if context.tasker.stopping:
                return None
            frame = _fresh(context)
            if _invalid(context, frame):
                return "关闭后仍显示「操作无效」，已中止周回。"
            if _ocr(context, frame, [80, 40, 1120, 650],
                    ["TOUCH *SCREEN", "Touch *Screen", "点击屏幕开始", "返回标题", "标题画面", "回到标题",
                     "重新登录", "通信错误", "连接失败", "发生错误", "出现异常", "数据更新",
                     "返回开始画面", "连接中断", "网络异常", "连接超时", "登录失效", "错误代码"]).hit:
                return "关闭「操作无效」后进入标题或异常界面，已中止周回。"
        return None


guard = InvalidOperationGuard()


def check_popup(context, image=None, *, force=False):
    try:
        return guard.check(context, image, force=force)
    except Exception as exc:
        import mfaalog
        mfaalog.diagnostic(f"[周回保护] 识别不可用：{type(exc).__name__}")
        return guard.stopped
