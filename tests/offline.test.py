# اختبار الشغل من غير نت: سيرفر محلي https + service worker + قطع الشبكة
import os, threading, functools, http.server, socketserver, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
    def end_headers(self):
        self.send_header('Cache-Control','no-store'); super().end_headers()

class S(socketserver.TCPServer): allow_reuse_address = True

handler = functools.partial(Q, directory=ROOT)
httpd = S(('127.0.0.1',0), handler)
port = httpd.server_address[1]
threading.Thread(target=httpd.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{port}/index.html'

checks=[]
def check(n,c,extra=''):
    checks.append(bool(c)); print(('PASS ' if c else 'FAIL ')+n+((' :: '+str(extra)) if (extra and not c) else ''))

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':390,'height':844}, ignore_https_errors=True, locale='ar-EG')
    page = ctx.new_page()
    page.goto(base); page.wait_for_timeout(300)
    page.fill('#wShop','محل النور'); page.click('#wSave'); page.wait_for_timeout(200)
    page.click('[data-act="add-party"]'); page.wait_for_timeout(150)
    page.fill('#pName','أحمد علي'); page.fill('#pPhone','01012345678'); page.click('#pSave'); page.wait_for_timeout(200)
    page.click('a.card-row'); page.wait_for_timeout(250)
    page.click('[data-act="add-entry"][data-kind="charge"]'); page.wait_for_timeout(150)
    page.fill('#eAmount','250'); page.click('#eSave'); page.wait_for_timeout(250)
    check('الرصيد قبل قطع الشبكة', '250' in page.locator('.bal-card .val').inner_text())

    ok = page.evaluate("Promise.race([navigator.serviceWorker.ready.then(r=>!!r.active), new Promise(r=>setTimeout(()=>r('timeout'),8000))])")
    check('الـservice worker اتفعّل', ok)
    page.wait_for_timeout(1200)
    ctx.set_offline(True)
    page.reload(); page.wait_for_timeout(600)
    body = page.locator('#view').inner_text()
    check('التطبيق بيفتح من غير نت', 'أحمد علي' in body, body[:150])
    check('البيانات موجودة أوفلاين', '250' in page.locator('.bal-card .val').inner_text(),
          page.locator('#view').inner_text()[:120])
    page.goto(base + '#/customers'); page.wait_for_timeout(400)
    check('القائمة بتفتح أوفلاين', page.locator('a.card-row').count() == 1)
    page.click('[data-act="add-party"]'); page.wait_for_timeout(200)
    page.fill('#pName', 'سيد أوفلاين'); page.click('#pSave'); page.wait_for_timeout(300)
    check('إضافة عميل وانت أوفلاين بتشتغل', 'سيد أوفلاين' in page.locator('#view').inner_text())
    ctx.set_offline(False)
    b.close()
httpd.shutdown()
print(f'\n{sum(checks)}/{len(checks)} نجحوا')
sys.exit(0 if all(checks) else 1)
