# -*- coding: utf-8 -*-
"""教師論文盤點工具：桌面版外殼（Windows .exe / macOS .app）

以系統內建瀏覽器元件（Windows：Edge WebView2；macOS：WKWebView）顯示工具介面，
並由本程式直接呼叫 Web of Science Starter API（不受瀏覽器跨網域限制），
API Key 存放於作業系統的安全儲存區（Windows 認證管理員／macOS 鑰匙圈）。
"""
import json
import os
import ssl
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

APP_TITLE = "教師論文盤點工具"
KEY_SERVICE = "cmu-teacher-pub-audit"
KEY_USER = "wos-starter-api-key"
API_ROOT = os.environ.get("WOS_API_ROOT", "https://api.clarivate.com/apis/wos-starter")

try:
    import certifi
    SSL_CTX = ssl.create_default_context(cafile=certifi.where())
except Exception:  # pragma: no cover
    SSL_CTX = ssl.create_default_context()

try:
    import keyring
    # 直接指定作業系統內建的鑰匙圈，不靠自動偵測（打包時只需帶這一個後端，體積較小）
    try:
        if sys.platform == "win32":
            from keyring.backends.Windows import WinVaultKeyring
            keyring.set_keyring(WinVaultKeyring())
        elif sys.platform == "darwin":
            from keyring.backends.macOS import Keyring as MacKeyring
            keyring.set_keyring(MacKeyring())
    except Exception:
        pass  # 退回 keyring 預設偵測
except Exception:  # pragma: no cover
    keyring = None

_mem_key = {"v": ""}  # keyring 不可用時的備援（僅存在記憶體，關閉程式即消失）


def resource(name):
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, name)


def _load_key():
    if keyring:
        try:
            return keyring.get_password(KEY_SERVICE, KEY_USER) or ""
        except Exception:
            pass
    return _mem_key["v"]


def _store_key(k):
    _mem_key["v"] = k
    if keyring:
        try:
            if k:
                keyring.set_password(KEY_SERVICE, KEY_USER, k)
            else:
                keyring.delete_password(KEY_SERVICE, KEY_USER)
            return True
        except Exception:
            return False
    return False


def _request(version, params, key, timeout=60):
    url = f"{API_ROOT}/{version}/documents?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"X-ApiKey": key, "Accept": "application/json",
                                                "User-Agent": "CMU-Teacher-Pub-Audit/1.0"})
    try:
        with urllib.request.urlopen(req, context=SSL_CTX, timeout=timeout) as r:
            return r.status, r.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        try:
            body = e.read().decode("utf-8", "replace")
        except Exception:
            body = ""
        return e.code, body
    except Exception as e:  # 網路錯誤
        return 0, str(e)


class Api:
    """提供給網頁介面呼叫的功能（window.pywebview.api.*）。API Key 不會回傳給網頁。"""

    def __init__(self):
        self._macwin = False  # Mac 視窗是否已改為無標題列樣式
        self._window = None  # 必須以底線開頭：pywebview 會掃描公開屬性，掃到視窗物件在 Windows 上會當掉
        self.version = None

    # ---- 環境 ----
    def info(self):
        return {"desktop": True, "platform": sys.platform, "keyring": bool(keyring), "macwin": self._macwin}

    def caption(self, dark):
        """Windows 11：標題列與側邊欄同色。以視窗標題找視窗代碼，不碰介面元件的視窗物件（避免跨執行緒）。舊版 Windows 會忽略。"""
        if sys.platform != "win32":
            return
        try:
            import ctypes
            from ctypes import wintypes
            find = ctypes.windll.user32.FindWindowW
            find.argtypes, find.restype = [wintypes.LPCWSTR, wintypes.LPCWSTR], wintypes.HWND
            hwnd = find(None, APP_TITLE)
            if hwnd:
                color = wintypes.DWORD(0x1C1A1A if dark else 0xEFECEC)  # 0xBBGGRR，對應 app.html 的 --sidebar
                ctypes.windll.dwmapi.DwmSetWindowAttribute(wintypes.HWND(hwnd), 35, ctypes.byref(color), 4)
        except Exception:
            pass

    # ---- API Key ----
    def key_status(self):
        k = _load_key()
        return {"hasKey": bool(k), "length": len(k), "secure": bool(keyring)}

    def save_key(self, key):
        k = "".join(str(key or "").split())
        if not k:
            return {"ok": False, "message": "未輸入 API Key。"}
        res = self._check(k)
        if res["ok"]:
            stored = _store_key(k)
            res["stored"] = stored
            if not stored:
                res["message"] = "API Key 有效，但無法存入系統安全儲存區，本次執行期間有效，關閉程式後需重新輸入。"
        return res

    def clear_key(self):
        _store_key("")
        self.version = None
        return True

    def check_key(self):
        k = _load_key()
        if not k:
            return {"ok": False, "message": "尚未設定 API Key。"}
        return self._check(k)

    def _check(self, k):
        last = 0
        for v in ("v2", "v1"):
            code, _ = _request(v, {"q": "PY=2020", "limit": 1}, k, timeout=30)
            if code == 200:
                self.version = v
                return {"ok": True, "version": v}
            last = code
        msg = {
            401: "API Key 未被接受（401）。請確認貼上的是 Application 頁面中的「API Key」（不是 Application ID、Client ID 或 Client Secret），且 Web of Science Starter API 訂閱狀態為 Approved；剛核准的 Key 可能需數分鐘後生效。",
            403: "此 API Key 沒有 Starter API 的使用權限（403）。請確認已訂閱 Web of Science Starter API 並通過審核。",
            0: "無法連線至 Clarivate，請確認網路連線。",
        }.get(last, f"API 回應 HTTP {last}。")
        return {"ok": False, "status": last, "message": msg}

    # ---- 取得資料（一次一頁，由介面控制進度與速率）----
    def fetch_page(self, query, page, edition=""):
        k = _load_key()
        if not k:
            return {"status": -1, "body": "尚未設定 API Key。"}
        if not self.version:
            chk = self._check(k)
            if not chk["ok"]:
                return {"status": chk.get("status", 0), "body": chk["message"]}
        params = {"q": query, "limit": 50, "page": int(page)}
        if edition:
            params["edition"] = edition
        code, body = _request(self.version, params, k)
        return {"status": code, "body": body}

    # ---- PubMed（查詢「相同貢獻」標記；只送出 DOI／PMID）----
    def pubmed(self, kind, params):
        if kind not in ("esearch", "efetch"):
            return {"status": -1, "body": "不支援的查詢。"}
        data = urllib.parse.urlencode({str(k): str(v) for k, v in dict(params or {}).items()}).encode("utf-8")
        req = urllib.request.Request(f"https://eutils.ncbi.nlm.nih.gov/entrez/eutils/{kind}.fcgi", data=data,
                                     headers={"User-Agent": "CMU-Teacher-Pub-Audit/1.0"})
        try:
            with urllib.request.urlopen(req, context=SSL_CTX, timeout=60) as r:
                return {"status": r.status, "body": r.read().decode("utf-8", "replace")}
        except urllib.error.HTTPError as e:
            return {"status": e.code, "body": ""}
        except Exception as e:  # 網路錯誤
            return {"status": 0, "body": str(e)}

    def openalex(self, url):
        if not str(url).startswith("https://api.openalex.org/works"):
            return {"status": -1, "body": "不支援的查詢。"}
        req = urllib.request.Request(str(url), headers={"User-Agent": "CMU-Teacher-Pub-Audit/1.0"})
        try:
            with urllib.request.urlopen(req, context=SSL_CTX, timeout=60) as r:
                return {"status": r.status, "body": r.read().decode("utf-8", "replace")}
        except urllib.error.HTTPError as e:
            return {"status": e.code, "body": ""}
        except Exception as e:  # 網路錯誤
            return {"status": 0, "body": str(e)}

    # ---- 檔案 ----
    @staticmethod
    def _write(path, data):
        try:
            with open(path, "wb") as f:
                f.write(data)
        except PermissionError:  # Windows 上最常見：同名檔案正開在 Excel 裡
            return {"ok": False, "message": "檔案正在使用中或沒有寫入權限。請先關閉已開啟的同名檔案（例如 Excel），再匯出一次。"}
        except OSError as e:
            return {"ok": False, "message": str(e)}
        return {"ok": True, "path": path}

    def save_file(self, name, content):
        import webview
        try:
            path = self._window.create_file_dialog(webview.SAVE_DIALOG, save_filename=name)
        except Exception as e:
            return {"ok": False, "message": str(e)}
        if not path:
            return {"ok": False, "cancelled": True}
        if isinstance(path, (list, tuple)):
            path = path[0]
        return self._write(path, content.encode("utf-8"))

    def save_file_b64(self, name, b64):
        import base64
        import webview
        try:
            path = self._window.create_file_dialog(webview.SAVE_DIALOG, save_filename=name)
        except Exception as e:
            return {"ok": False, "message": str(e)}
        if not path:
            return {"ok": False, "cancelled": True}
        if isinstance(path, (list, tuple)):
            path = path[0]
        return self._write(path, base64.b64decode(b64))

    def open_print(self, html_text):
        fd, path = tempfile.mkstemp(suffix=".html", prefix="論文盤點報表_")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(html_text)
        webbrowser.open(Path(path).as_uri())
        return {"ok": True, "path": path}

    def open_url(self, url):
        if str(url).startswith(("https://", "http://")):
            webbrowser.open(url)
            return True
        return False


def data_dir():
    if sys.platform == "win32":
        base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    elif sys.platform == "darwin":
        base = os.path.expanduser("~/Library/Application Support")
    else:
        base = os.path.expanduser("~/.local/share")
    p = os.path.join(base, "TeacherPubAudit")
    os.makedirs(p, exist_ok=True)
    return p


def style_mac_window(win, api):
    """macOS：標題列透明並與內容融合，保留左上角紅黃綠按鈕；側邊欄透出系統毛玻璃。
    在 before_show 事件（主執行緒、視窗顯示前）執行；任何一步失敗就維持一般標題列。"""
    if sys.platform != "darwin":
        return
    try:
        import AppKit
        w = win.native
        old_mask = w.styleMask()

        def on_mouse_down(event):
            """視窗最上方 28 點：拖曳移動視窗，連按兩下縮放；紅黃綠按鈕與視窗邊緣照系統原本的行為。"""
            try:
                if event.window() == w and not (w.styleMask() & (1 << 14)):  # 1 << 14：全螢幕
                    p, h = event.locationInWindow(), w.frame().size.height
                    if h - 28 <= p.y <= h - 4 and 80 < p.x < w.frame().size.width - 4:
                        if event.clickCount() == 2:
                            w.performZoom_(None)
                        else:
                            w.performWindowDragWithEvent_(event)
                        return None
            except Exception as e:  # noqa: BLE001
                print("drag:", type(e).__name__, e, file=sys.stderr)
            return event

        from webview.platforms.cocoa import BrowserView
        view = BrowserView.instances[win.uid].webview
        size = view.frame().size
        both = AppKit.NSViewWidthSizable | AppKit.NSViewHeightSizable
        glass = AppKit.NSVisualEffectView.alloc().initWithFrame_(AppKit.NSMakeRect(0, 0, size.width, size.height))
        glass.setAutoresizingMask_(both)
        glass.setMaterial_(7)  # NSVisualEffectMaterialSidebar
        glass.setBlendingMode_(AppKit.NSVisualEffectBlendingModeBehindWindow)
        glass.setState_(0)  # 跟隨視窗是否在最前面
        w.setStyleMask_(old_mask | (1 << 15))  # NSWindowStyleMaskFullSizeContentView
        w.setTitlebarAppearsTransparent_(True)
        w.setTitleVisibility_(1)  # NSWindowTitleHidden
        try:  # pywebview 會替標題列塗上底色，改回透明
            w.contentView().superview().subviews().lastObject().setBackgroundColor_(AppKit.NSColor.clearColor())
        except Exception:
            pass
        w.setBackgroundColor_(AppKit.NSColor.windowBackgroundColor())
        view.setValue_forKey_(False, "drawsBackground")
        view.addSubview_positioned_relativeTo_(glass, AppKit.NSWindowBelow, None)
        api._mac_monitor = AppKit.NSEvent.addLocalMonitorForEventsMatchingMask_handler_(1 << 1, on_mouse_down)  # NSEventMaskLeftMouseDown
        api._macwin = True
    except Exception as e:  # noqa: BLE001
        print("style_mac_window:", type(e).__name__, e, file=sys.stderr)
        try:
            w.setStyleMask_(old_mask)
            w.setTitlebarAppearsTransparent_(False)
            w.setTitleVisibility_(0)
        except Exception:
            pass


def main():
    import webview
    api = Api()
    try:
        webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
        webview.settings["ALLOW_DOWNLOADS"] = True
    except Exception:
        pass
    url = Path(resource("app.html")).as_uri()
    win = webview.create_window(APP_TITLE, url, js_api=api, width=1320, height=880, min_size=(1000, 680))
    api._window = win
    win.events.before_show += lambda: style_mac_window(win, api)
    webview.start(private_mode=False, storage_path=data_dir())


def selftest(out_path):
    """編譯後自我檢查：確認刪減體積後，所有功能需要的元件都還在。結果寫成 JSON。"""
    r = {}

    def chk(name, fn):
        try:
            v = fn()
            r[name] = {"ok": True, "detail": v}
        except Exception as e:  # noqa: BLE001
            r[name] = {"ok": False, "detail": f"{type(e).__name__}: {e}"}

    def gui():
        import webview  # noqa: F401
        if sys.platform == "win32":
            import webview.platforms.winforms  # noqa: F401
            import webview.platforms.edgechromium  # noqa: F401
            return "winforms+edgechromium"
        if sys.platform == "darwin":
            import webview.platforms.cocoa  # noqa: F401
            return "cocoa"
        return "skip"

    def kr():
        if not keyring:
            raise RuntimeError("keyring 無法載入")
        name = type(keyring.get_keyring()).__name__
        if sys.platform == "win32":  # Windows 認證管理員可在 CI 實測寫入/讀取/刪除
            keyring.set_password("cmu-selftest", "u", "x1")
            assert keyring.get_password("cmu-selftest", "u") == "x1"
            keyring.delete_password("cmu-selftest", "u")
        return name

    def net():
        req = urllib.request.Request(API_ROOT + "/v1/documents?q=PY%3D2025&limit=1", headers={"X-ApiKey": "invalid"})
        try:
            urllib.request.urlopen(req, context=SSL_CTX, timeout=20)
            return "200"
        except urllib.error.HTTPError as e:  # 401 代表 HTTPS 與憑證都正常
            return f"HTTP {e.code}"

    def html():
        p = Path(resource("app.html"))
        return p.stat().st_size

    chk("gui", gui)
    chk("keyring", kr)
    chk("https", net)
    chk("app_html", html)
    chk("save_dialog_const", lambda: __import__("webview").SAVE_DIALOG is not None)
    Path(out_path).write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
    return all(v["ok"] for v in r.values())


def selftest_gui(out_path):
    """實際開啟視窗、載入介面，確認網頁和 Python 之間的橋接可用，然後自動關閉。"""
    import threading
    import time
    import webview
    res = {}
    done = {"v": False}

    def finish():
        if done["v"]:
            return
        done["v"] = True
        Path(out_path).write_text(json.dumps(res or {"err": "timeout"}, ensure_ascii=False), encoding="utf-8")
        try:
            w.destroy()
        except Exception:
            pass

    def on_loaded():
        try:
            time.sleep(2)
            res["bridge"] = w.evaluate_js(
                "typeof window.pywebview!=='undefined' && window.pywebview.api ? typeof window.pywebview.api.key_status : 'missing'")
            res["title"] = w.evaluate_js("document.title")
            res["steps"] = w.evaluate_js("document.querySelectorAll('[data-step], .step').length")
            res["leaked"] = w.evaluate_js("Object.keys(window.pywebview.api).filter(k => k.startsWith('window')).length")
        except Exception as e:  # noqa: BLE001
            res["err"] = f"{type(e).__name__}: {e}"
        res["macwin"] = api._macwin
        finish()

    api = Api()
    w = webview.create_window("selftest", Path(resource("app.html")).as_uri(), js_api=api, width=1000, height=700)
    api._window = w  # 和正式啟動一樣掛上視窗，才測得到這類問題
    w.events.before_show += lambda: style_mac_window(w, api)
    w.events.loaded += on_loaded
    threading.Timer(90, finish).start()
    webview.start(private_mode=True)
    finish()
    return res.get("bridge") == "function" and res.get("leaked") == 0 and (sys.platform != "darwin" or res.get("macwin") is True)


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "--selftest-gui":
        sys.exit(0 if selftest_gui(sys.argv[2]) else 1)
    if len(sys.argv) >= 3 and sys.argv[1] == "--selftest":
        sys.exit(0 if selftest(sys.argv[2]) else 1)
    main()
