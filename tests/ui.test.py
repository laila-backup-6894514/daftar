import json, subprocess, time, sys, os, http.server, socketserver, threading, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 0
REAL_PORT = 0

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

class S(socketserver.TCPServer):
    allow_reuse_address = True

def serve():
    handler = functools.partial(Q, directory=ROOT)
    httpd = S(("127.0.0.1", PORT), handler)
    global REAL_PORT
    REAL_PORT = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd

checks = []
def check(name, cond, extra=''):
    checks.append((name, bool(cond)))
    print(('PASS ' if cond else 'FAIL ') + name + ((' :: ' + str(extra)) if (extra and not cond) else ''))

def main():
    httpd = serve()
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width':390,'height':844}, locale='ar-EG',
                            user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script("window.__opens=[]; window.open=function(u){window.__opens.push(u); return null;};")
        base = f'http://127.0.0.1:{REAL_PORT}/index.html'
        page.goto(base)
        page.wait_for_timeout(400)

        # 1 شاشة الترحيب واسم المحل
        check('شاشة الترحيب بتظهر أول مرة', page.locator('#wShop').count() == 1)
        page.fill('#wShop', 'محل النور')
        page.click('#wSave')
        page.wait_for_timeout(200)
        check('اسم المحل ظهر في الهيدر', page.locator('#shopName').inner_text().strip() == 'محل النور',
              page.locator('#shopName').inner_text())

        # 2 إضافة عميل
        page.click('[data-act="add-party"]')
        page.wait_for_timeout(150)
        page.fill('#pName', 'أحمد علي')
        page.fill('#pPhone', '01012345678')
        page.click('#pSave')
        page.wait_for_timeout(200)
        check('العميل ظهر في القائمة', 'أحمد علي' in page.locator('#view').inner_text())
        check('الرصيد الابتدائي صفر', '0' in page.locator('.amt .v').first.inner_text())

        # 3 فتح كارت العميل
        page.click('a.card-row')
        page.wait_for_timeout(250)
        check('كارت العميل فتح', 'أحمد علي' in page.locator('.party-head').inner_text())
        check('الرصيد في الكارت صفر', '0' in page.locator('.bal-card .val').inner_text())

        # 4 تسجيل دين 250.50
        page.click('[data-act="add-entry"][data-kind="charge"]')
        page.wait_for_timeout(150)
        page.fill('#eAmount', '250.50')
        page.fill('#eNote', 'رز وسكر')
        page.click('#eSave')
        page.wait_for_timeout(250)
        bal = page.locator('.bal-card .val').inner_text()
        check('الدين ظهر في الرصيد', '250.50' in bal, bal)
        check('ملاحظة الحركة ظاهرة', 'رز وسكر' in page.locator('#view').inner_text())

        # 5 دفعة 100 + السند
        page.click('[data-act="add-entry"][data-kind="payment"]')
        page.wait_for_timeout(150)
        page.click('[data-quick="100"]')
        page.click('#eSave')
        page.wait_for_timeout(350)
        rc = page.locator('#rcptText').inner_text() if page.locator('#rcptText').count() else ''
        check('سند التحصيل ظهر بعد الدفعة', 'سند تحصيل' in rc, rc[:120])
        check('السند فيه المبلغ والرصيد', '100' in rc and '150.50' in rc, rc)
        page.click(".sheet .x")
        page.wait_for_timeout(200)
        bal = page.locator('.bal-card .val').inner_text()
        check('الرصيد بعد الدفعة 150.50', '150.50' in bal, bal)
        check('كشف الحساب فيه حركتين', page.locator('.entry').count() == 2, page.locator('.entry').count())
        runs = page.locator('.entry .run').all_inner_texts()
        check('الرصيد التراكمي في الكشف صح', any('250.50' in r for r in runs) and any('150.50' in r for r in runs), runs)

        # 6 تذكير واتساب
        page.click('[data-act="wa-remind"]')
        page.wait_for_timeout(250)
        txt = page.input_value('#waText')
        check('رسالة التذكير فيها الاسم والرصيد', 'أحمد' in txt and '150.50' in txt, txt)
        page.click('#waGo')
        page.wait_for_timeout(200)
        opens = page.evaluate('window.__opens')
        check('زرار واتساب بيفتح رقم العميل', opens and 'wa.me/201012345678' in opens[-1], opens)
        check('الرسالة متشفرة جوه اللينك', opens and '150.50' in __import__('urllib.parse').parse.unquote(opens[-1]), opens[-1][:120] if opens else '')
        page.click(".sheet .x")
        page.wait_for_timeout(150)

        # 7 التقارير
        page.click('a[data-tab="reports"]')
        page.wait_for_timeout(250)
        rep = page.locator('#view').inner_text()
        check('تقرير الشهر فيه الآجل والتحصيل', '250.50' in rep and '100' in rep, rep[:200])
        check('تقرير الشهر فيه حركة النهارده', 'النهارده' in rep, rep[:200])
        page.click('[data-act="report-tab"][data-tab="overdue"]')
        page.wait_for_timeout(200)
        check('شاشة المتأخرات بتفتح', 'المتأخر' in page.locator('#view').inner_text())
        page.click('[data-act="report-tab"][data-tab="overview"]')
        page.wait_for_timeout(200)
        ov = page.locator('#view').inner_text()
        check('نظرة عامة فيها الصافي', 'الصافي' in ov, ov[:150])

        # 8 البحث
        page.click('a[data-tab="customers"]')
        page.wait_for_timeout(200)
        page.fill('#q', 'أحم')
        page.wait_for_timeout(200)
        check('البحث بيلاقي العميل', page.locator('a.card-row').count() == 1)
        page.fill('#q', 'حد مش موجود')
        page.wait_for_timeout(200)
        check('البحث بيعرض «مفيش حد»', 'مفيش حد' in page.locator('#view').inner_text())
        page.fill('#q', '')
        page.wait_for_timeout(200)

        # 9 بعد إعادة التحميل
        page.reload()
        page.wait_for_timeout(400)
        check('البيانات فضلت بعد إعادة التحميل', 'أحمد علي' in page.locator('#view').inner_text())
        page.click('a.card-row')
        page.wait_for_timeout(250)
        check('الرصيد فضل 150.50 بعد إعادة التحميل', '150.50' in page.locator('.bal-card .val').inner_text())

        # 10 نسخة احتياطية
        with page.expect_download() as dl:
            page.click('a[data-tab="settings"]')
            page.wait_for_timeout(200)
            page.click('[data-act="export"]')
        d = dl.value
        path = d.path()
        data = json.load(open(path, encoding='utf-8'))
        check('ملف النسخة الاحتياطية اتنزل', d.suggested_filename.endswith('.json'), d.suggested_filename)
        check('النسخة فيها الحساب والحركات', len(data['parties']) == 1 and len(data['entries']) == 2, data)
        check('النسخة فيها اسم المحل', data['shop']['name'] == 'محل النور', data.get('shop'))

        # 10ب استرجاع النسخة بعد مسح كل حاجة
        page.click('[data-act="wipe"]')
        page.wait_for_timeout(200)
        page.click('#confirmYes')
        page.wait_for_timeout(250)
        page.click('a[data-tab="customers"]')
        page.wait_for_timeout(300)
        check('المسح فضّى البيانات', 'مفيش عملاء' in page.locator('#view').inner_text())
        page.click('a[data-tab="settings"]')
        page.wait_for_timeout(250)
        page.set_input_files('#importFile', path)
        page.wait_for_timeout(400)
        page.click('#confirmYes')
        page.wait_for_timeout(400)
        page.click('a[data-tab="customers"]')
        page.wait_for_timeout(300)
        check('النسخة رجّعت العميل', 'أحمد علي' in page.locator('#view').inner_text())
        page.click('a.card-row')
        page.wait_for_timeout(300)
        check('النسخة رجّعت الرصيد', '150.50' in page.locator('.bal-card .val').inner_text())

        # 10ج كشف الحساب على واتساب
        page.click('[data-act="wa-statement"]')
        page.wait_for_timeout(250)
        opens2 = page.evaluate('window.__opens')
        import urllib.parse as _up
        last = _up.unquote(opens2[-1]) if opens2 else ''
        check('كشف الحساب بيتبعت واتساب', 'كشف حساب' in last and 'wa.me/201012345678' in (opens2[-1] if opens2 else ''), last[:120])
        check('كشف الحساب فيه الحركات', 'رز وسكر' in last and '150.50' in last, last[:200])

        # 11 حذف حركة
        page.click('a[data-tab="customers"]')
        page.wait_for_timeout(200)
        page.click('a.card-row')
        page.wait_for_timeout(250)
        page.locator('.entry').first.click()
        page.wait_for_timeout(200)
        page.click('[data-act="delete-entry"]')
        page.wait_for_timeout(200)
        page.click('#confirmYes')
        page.wait_for_timeout(250)
        check('الحركة اتحذفت', page.locator('.entry').count() == 1, page.locator('.entry').count())

        # 12 الموردين
        page.click('a[data-tab="suppliers"]')
        page.wait_for_timeout(200)
        page.click('[data-act="add-party"]')
        page.wait_for_timeout(150)
        page.fill('#pName', 'شركة النور')
        page.click('#pSave')
        page.wait_for_timeout(200)
        page.click('a.card-row')
        page.wait_for_timeout(250)
        page.click('[data-act="add-entry"][data-kind="charge"]')
        page.wait_for_timeout(150)
        page.fill('#eAmount', '500')
        page.click('#eSave')
        page.wait_for_timeout(250)
        ph = page.locator('.party-head').inner_text()
        check('المورد بيقول «علينا له»', 'علينا له' in ph, ph[:120])
        check('رصيد المورد 500', '500' in page.locator('.bal-card .val').inner_text())

        # 13 المتأخرات: دين قديم
        page.click('a[data-tab="customers"]')
        page.wait_for_timeout(200)
        page.click('a.card-row')
        page.wait_for_timeout(250)
        page.click('[data-act="add-entry"][data-kind="charge"]')
        page.wait_for_timeout(150)
        page.fill('#eAmount', '300')
        page.fill('#eDate', '2026-10-01')
        page.click('#eSave')
        page.wait_for_timeout(250)
        head = page.locator('.bal-card').inner_text()
        check('الدين القديم بيتحسب متأخر', 'متأخرين' in head, head)
        page.click('a[data-tab="reports"]')
        page.wait_for_timeout(200)
        page.click('[data-act="report-tab"][data-tab="overdue"]')
        page.wait_for_timeout(250)
        od = page.locator('#view').inner_text()
        check('شاشة المتأخرات فيها العميل', 'أحمد علي' in od, od[:300])

        # 14 الإعدادات بتحفظ
        page.click('a[data-tab="settings"]')
        page.wait_for_timeout(200)
        page.fill('#setShop', 'محل النور ٢')
        page.select_option('#setAging', '15')
        page.click('[data-act="save-settings"]')
        page.wait_for_timeout(250)
        check('اسم المحل اتعدل', page.locator('#shopName').inner_text().strip() == 'محل النور ٢')
        check('مدة التأخير اتعدلت', page.input_value('#setAging') == '15')

        # 14أ بحث بالهمزات + دفعة مكررة
        page.click('a[data-tab="customers"]'); page.wait_for_timeout(300)
        page.fill('#q', 'احمد'); page.wait_for_timeout(300)
        check('البحث بيلاقي «أحمد» من غير همزة', page.locator('a.card-row').count() >= 1, page.locator('a.card-row').count())
        page.fill('#q', ''); page.wait_for_timeout(250)
        page.click('a.card-row'); page.wait_for_timeout(300)
        page.click('[data-act="add-entry"][data-kind="charge"]'); page.wait_for_timeout(200)
        page.fill('#eAmount', '77'); page.click('#eSave'); page.wait_for_timeout(350)
        page.click('[data-act="add-entry"][data-kind="charge"]'); page.wait_for_timeout(200)
        page.fill('#eAmount', '77'); page.click('#eSave'); page.wait_for_timeout(350)
        check('الحركة المكررة بتتنبه', 'زيها بنفس المبلغ' in page.locator('#eErr').inner_text())
        page.click('#eSave'); page.wait_for_timeout(350)

        # 14ب بيانات تجريبية
        page.click('a[data-tab="settings"]'); page.wait_for_timeout(300)
        page.click('[data-act="load-demo"]')
        page.wait_for_timeout(900)
        page.click('a[data-tab="customers"]')
        page.wait_for_timeout(500)
        check('البيانات التجريبية ظهرت', page.locator('a.card-row').count() > 40, page.locator('a.card-row').count())
        check('في لافتة بتقول إنها تجريبية', 'بيانات تجريبية' in page.locator('#view').inner_text())
        page.click('a[data-tab="reports"]'); page.wait_for_timeout(500)
        rep2 = page.locator('#view').inner_text()
        check('تقرير الشهر بقى فيه أرقام', len(rep2) > 200, rep2[:100])
        page.click('[data-act="report-tab"][data-tab="overdue"]'); page.wait_for_timeout(400)
        check('المتأخرات فيها ناس', 'متأخر' in page.locator('#view').inner_text())
        page.click('a[data-tab="settings"]'); page.wait_for_timeout(400)
        page.click('[data-act="clear-demo"]'); page.wait_for_timeout(300)
        page.click('#confirmYes'); page.wait_for_timeout(500)
        page.click('a[data-tab="customers"]'); page.wait_for_timeout(400)
        check('التجريبي اتمسح ورجع الحقيقي', page.locator('a.card-row').count() == 1, page.locator('a.card-row').count())

        # 14ج منع تكرار الاسم
        page.click('[data-act="add-party"]'); page.wait_for_timeout(200)
        page.fill('#pName', 'أحمد علي'); page.click('#pSave'); page.wait_for_timeout(300)
        check('الاسم المكرر بيتنبه', 'حساب تاني بنفس الاسم' in page.locator('#pErr').inner_text())
        check('الحساب المكرر مااتضافش', page.locator('a.card-row').count() == 1, page.locator('a.card-row').count())
        page.click('#pSave'); page.wait_for_timeout(300)
        check('لو أكد بيتضاف', page.locator('a.card-row').count() == 2, page.locator('a.card-row').count())

        # 14د قفل التطبيق
        page.click('a[data-tab="settings"]'); page.wait_for_timeout(300)
        page.click('[data-act="set-pin"]'); page.wait_for_timeout(300)
        page.fill('#pinNew', '1234'); page.fill('#pinNew2', '1234')
        page.click('#pinSave2'); page.wait_for_timeout(600)
        check('القفل اتظبط', 'القفل شغال' in page.locator('#view').inner_text())
        page.reload(); page.wait_for_timeout(700)
        check('التطبيق بيسأل على الرقم بعد إعادة الفتح', page.locator('#lockScreen').count() == 1)
        check('الشاشة مقفولة فعلاً', page.locator('#lockScreen').is_visible())
        page.fill('#pinIn', '9999'); page.click('#pinGo'); page.wait_for_timeout(500)
        check('الرقم الغلط بيترفض', 'الرقم غلط' in page.locator('#pinErr').inner_text())
        check('لسه مقفول بعد الغلط', page.locator('#lockScreen').count() == 1)
        page.fill('#pinIn', '1234'); page.click('#pinGo'); page.wait_for_timeout(800)
        check('الرقم الصح بيفتح', page.locator('#lockScreen').count() == 0)
        page.click('a[data-tab="settings"]'); page.wait_for_timeout(400)
        page.click('[data-act="change-pin"]'); page.wait_for_timeout(300)
        page.fill('#pinOld', '1234'); page.fill('#pinNew', '4321'); page.fill('#pinNew2', '4321')
        page.click('#pinSave2'); page.wait_for_timeout(600)
        page.reload(); page.wait_for_timeout(700)
        page.fill('#pinIn', '1234'); page.click('#pinGo'); page.wait_for_timeout(500)
        check('الرقم القديم مابقاش يفتح', page.locator('#lockScreen').count() == 1)
        page.fill('#pinIn', '4321'); page.click('#pinGo'); page.wait_for_timeout(700)
        check('الرقم الجديد بيفتح', page.locator('#lockScreen').count() == 0)
        page.click('a[data-tab="settings"]'); page.wait_for_timeout(400)
        page.click('[data-act="remove-pin"]'); page.wait_for_timeout(300)
        page.fill('#pinOld', '4321'); page.click('#pinSave2'); page.wait_for_timeout(600)
        page.reload(); page.wait_for_timeout(700)
        check('بعد شيل القفل مابقاش بيسأل', page.locator('#lockScreen').count() == 0)
        page.click('a[data-tab="settings"]'); page.wait_for_timeout(300)

        # 15 لقطات
        os.makedirs('/downloads', exist_ok=True)
        page.click('a[data-tab="customers"]'); page.wait_for_timeout(300)
        page.screenshot(path='/downloads/daftar-home.png', full_page=True)
        page.click('a.card-row'); page.wait_for_timeout(300)
        page.screenshot(path='/downloads/daftar-party.png', full_page=True)
        page.click('a[data-tab="reports"]'); page.wait_for_timeout(300)
        page.screenshot(path='/downloads/daftar-reports.png', full_page=True)
        page.click('a[data-tab="settings"]'); page.wait_for_timeout(300)
        page.screenshot(path='/downloads/daftar-settings.png', full_page=True)

        check('مفيش أخطاء جافاسكريبت', len(errors) == 0, errors[:3])
        b.close()
    httpd.shutdown()
    passed = sum(1 for _, ok in checks if ok)
    print(f'\n{passed}/{len(checks)} نجحوا')
    sys.exit(0 if passed == len(checks) else 1)

main()
