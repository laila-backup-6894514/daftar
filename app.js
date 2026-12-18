/* app.js — واجهة دفتر الديون */
(function () {
  'use strict';
  var C = window.Core;
  var KEY = 'daftar.v1';

  var state = {
    db: null,
    route: { name: 'customers', id: '' },
    query: '',
    sort: 'balance',
    reportTab: 'month',
    reportMonth: C.todayKey()
  };

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var o = JSON.parse(raw); if (o && o.parties && o.entries) return o; }
    } catch (e) {}
    return C.emptyDb();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state.db)); return true; }
    catch (e) { toast('مساحة التخزين اتملّت — اعمل نسخة احتياطية', 'bad'); return false; }
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------------- toast ---------------- */
  var toastTimer = null;
  function toast(msg, kind) {
    var root = $('#toastRoot');
    root.innerHTML = '<div class="toast ' + (kind || '') + '">' + esc(msg) + '</div>';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { root.innerHTML = ''; }, 2600);
  }

  /* ---------------- sheet ---------------- */
  function openSheet(html, onReady) {
    var root = $('#modalRoot');
    root.innerHTML = '<div class="sheet-wrap"><div class="back" data-act="close-sheet"></div><div class="sheet">' +
      '<button class="x" data-act="close-sheet" aria-label="إغلاق">✕</button>' + html + '</div></div>';
    if (onReady) onReady($('.sheet'));
    var first = $('.sheet input, .sheet textarea');
    if (first) setTimeout(function () { try { first.focus(); } catch (e) {} }, 60);
  }
  function closeSheet() { $('#modalRoot').innerHTML = ''; }
  function confirmSheet(opts) {
    openSheet(
      '<h3>' + esc(opts.title) + '</h3>' +
      '<p style="margin:0 0 16px;color:#6b7280;font-weight:600">' + esc(opts.body || '') + '</p>' +
      '<div class="btn-row"><button class="btn ghost" data-act="close-sheet">رجوع</button>' +
      '<button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" id="confirmYes">' + esc(opts.yes || 'تأكيد') + '</button></div>',
      function (sheet) {
        $('#confirmYes', sheet).addEventListener('click', function () { closeSheet(); opts.onYes(); });
      }
    );
  }

  /* ---------------- data helpers ---------------- */
  function party(id) {
    for (var i = 0; i < state.db.parties.length; i++) if (state.db.parties[i].id === id) return state.db.parties[i];
    return null;
  }
  function entry(id) {
    for (var i = 0; i < state.db.entries.length; i++) if (state.db.entries[i].id === id) return state.db.entries[i];
    return null;
  }
  function plural(n, forms) {
    if (n === 1) return forms[0];
    if (n === 2) return forms[1];
    if (n >= 3 && n <= 10) return forms[2];
    return forms[3] || forms[0];
  }
  function label(party, kind) {
    var sup = party.type === 'supplier';
    if (kind === 'charge') return sup ? 'مشتريات آجلة' : 'دين جديد';
    return sup ? 'دفعنا له' : 'دفعة';
  }
  function balanceWord(party, bal) {
    if (party.type === 'supplier') return bal >= 0 ? 'علينا له' : 'دفعنا زيادة';
    return bal >= 0 ? 'عليه' : 'دفع زيادة';
  }

  /* ---------------- top bar ---------------- */
  function paintTop() {
    var shop = (state.db.shop && state.db.shop.name) || 'دفتر الديون';
    $('#shopName').textContent = shop;
    var s = C.stats(state.db);
    $('#shopSub').textContent = s.parties ? (plural(s.parties, ['حساب واحد', 'حسابين', s.parties + ' حسابات', s.parties + ' حساب']) + ' · ' + C.fmtMoney(s.customersDebt) + ' جنيه عند الناس') : 'شغل على الجهاز، من غير نت';
  }

  /* ---------------- router ---------------- */
  function parseHash() {
    var h = (location.hash || '#/customers').replace(/^#\/?/, '');
    var parts = h.split('/');
    if (parts[0] === 'party' && parts[1]) return { name: 'party', id: parts[1] };
    if (['customers', 'suppliers', 'reports', 'settings'].indexOf(parts[0]) > -1) return { name: parts[0] };
    return { name: 'customers' };
  }
  function go(hash) { location.hash = hash; }
  function render() {
    state.route = parseHash();
    var r = state.route;
    $$('#nav a').forEach(function (a) {
      var t = a.getAttribute('data-tab');
      a.classList.toggle('on', t === r.name || (r.name === 'party' && t === (party(r.id) || {}).type));
    });
    var view = $('#view');
    if (r.name === 'party') view.innerHTML = viewParty(r.id);
    else if (r.name === 'suppliers') view.innerHTML = viewList('supplier');
    else if (r.name === 'reports') view.innerHTML = viewReports();
    else if (r.name === 'settings') view.innerHTML = viewSettings();
    else view.innerHTML = viewList('customer');
    paintTop();
    window.scrollTo(0, 0);
  }

  /* ---------------- list screens ---------------- */
  function viewList(type) {
    var isSup = type === 'supplier';
    var s = C.stats(state.db);
    var rows = C.partyRows(state.db, { type: type, query: state.query, sort: state.sort });
    var total = isSup ? s.suppliersDebt : s.customersDebt;
    var overdue = isSup ? s.suppliersOverdue : s.customersOverdue;
    var count = rows.filter(function (r) { return r.balance > 0; }).length;

    var head =
      '<div class="summary">' +
        '<div class="lbl">' + (isSup ? 'إجمالي اللي علينا للموردين' : 'إجمالي اللي عند الناس') + '</div>' +
        '<div class="big">' + C.fmtMoney(total) + ' <small>جنيه</small></div>' +
        '<div class="row">' +
          '<div class="chip">' + (isSup ? 'موردين' : 'عملاء') + ' عليهم حساب: <b>' + count + '</b></div>' +
          (overdue ? '<div class="chip warn">متأخر: <b>' + C.fmtMoney(overdue) + '</b> جنيه</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="tools">' +
        '<div class="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>' +
        '<input id="q" type="search" placeholder="' + (isSup ? 'دوّر على مورد' : 'دوّر على عميل') + '" value="' + esc(state.query) + '"></div>' +
        '<select class="select" id="sortSel" aria-label="ترتيب">' +
          '<option value="balance"' + (state.sort === 'balance' ? ' selected' : '') + '>الأكبر أولًا</option>' +
          '<option value="recent"' + (state.sort === 'recent' ? ' selected' : '') + '>آخر حركة</option>' +
          '<option value="name"' + (state.sort === 'name' ? ' selected' : '') + '>بالاسم</option>' +
        '</select>' +
      '</div>';

    var body;
    if (!state.db.parties.filter(function (p) { return p.type === type && !p.archived; }).length) {
      body = '<div class="empty"><div class="e-ico">📒</div>' +
        (isSup ? 'مفيش موردين لسه. اضغط «إضافة» وابدأ.' : 'مفيش عملاء لسه. اضغط «إضافة عميل» وابدأ.') + '</div>';
    } else if (!rows.length) {
      body = '<div class="empty"><div class="e-ico">🔍</div>مفيش حد بالاسم ده</div>';
    } else {
      body = '<div class="list">' + rows.map(function (r) {
        var bal = r.balance;
        var zero = bal <= 0;
        return '<a class="card-row" href="#/party/' + r.party.id + '">' +
          '<div class="avatar">' + esc((r.party.name || '؟').trim().charAt(0)) + '</div>' +
          '<div class="who"><div class="n">' + esc(r.party.name) + '</div>' +
            '<div class="m">' + (r.party.phone ? esc(r.party.phone) + ' · ' : '') +
            (r.lastDate ? 'آخر حركة ' + C.fmtDateHuman(r.lastDate) : 'مفيش حركات') + '</div></div>' +
          '<div class="amt"><div class="v' + (zero ? ' zero' : '') + '">' + C.fmtMoney(bal) + '</div>' +
            (r.overdue ? '<div class="t">متأخر ' + C.fmtMoney(r.overdue) + '</div>' : '<div class="t" style="color:#9ca3af">جنيه</div>') +
          '</div></a>';
      }).join('') + '</div>';
    }

    return demoBanner() + backupBanner() + head + body +
      '<button class="fab" data-act="add-party" data-type="' + type + '">＋ ' + (isSup ? 'مورد' : 'عميل') + '</button>';
  }

  /* ---------------- party screen ---------------- */
  function viewParty(id) {
    var p = party(id);
    if (!p) return '<div class="empty">الحساب مش موجود</div>';
    var ag = C.agingOf(state.db, id, C.todayKey(), (state.db.settings && state.db.settings.agingDays) || 30);
    var bal = ag.total;
    var st = C.statement(state.db, id);
    var isSup = p.type === 'supplier';

    var hist = st.length ? st.slice().reverse().map(function (row) {
      var e = row.entry;
      var debt = e.kind === 'charge';
      return '<button class="tap" data-act="open-entry" data-id="' + e.id + '"><div class="entry ' + (debt ? 'debt' : 'pay') + '">' +
        '<div class="dot">' + (debt ? '↑' : '✓') + '</div>' +
        '<div class="body"><div class="ttl">' + esc(label(p, e.kind)) + '</div>' +
          '<div class="meta">' + C.fmtDateHuman(e.date) + (e.note ? ' · ' + esc(e.note) : '') + '</div></div>' +
        '<div><div class="v">' + (debt ? '+' : '−') + C.fmtMoney(e.amount) + '</div>' +
          '<div class="run">الرصيد ' + C.fmtMoney(row.running) + '</div></div>' +
      '</div></button>';
    }).join('') : '<div class="empty"><div class="e-ico">🧾</div>مفيش حركات على الحساب ده لسه</div>';

    return demoBanner() + '<div class="party-head">' +
        '<div style="display:flex;align-items:flex-start;gap:10px">' +
          '<div style="flex:1"><div class="nm">' + esc(p.name) + '</div>' +
            (p.phone ? '<div class="ph">' + esc(p.phone) + '</div>' : '') +
            (p.note ? '<div style="font-size:13.5px;color:#6b7280;font-weight:600;margin-top:4px">' + esc(p.note) + '</div>' : '') +
          '</div>' +
          '<button class="icon-btn" style="background:#eef2f5;color:#0f766e" data-act="edit-party" data-id="' + p.id + '" aria-label="تعديل">' +
            '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>' +
        '</div>' +
        '<div class="bal-card' + (bal < 0 ? ' neg' : '') + '">' +
          '<div class="lbl">' + (bal >= 0 ? balanceWord(p, bal) : balanceWord(p, bal)) + '</div>' +
          '<div class="val">' + C.fmtMoney(bal) + ' <span style="font-size:15px;font-weight:700;color:#6b7280">جنيه</span></div>' +
          (ag.overdue ? '<div class="sub">منهم ' + C.fmtMoney(ag.overdue) + ' جنيه متأخرين عن ' + ((state.db.settings && state.db.settings.agingDays) || 30) + ' يوم</div>' : '') +
        '</div>' +
        '<div class="quick">' +
          '<button class="btn primary" data-act="add-entry" data-id="' + p.id + '" data-kind="charge">＋ ' + (isSup ? 'مشتريات' : 'دين') + '</button>' +
          '<button class="btn" data-act="add-entry" data-id="' + p.id + '" data-kind="payment">✓ ' + (isSup ? 'دفعنا' : 'دفعة') + '</button>' +
        '</div>' +
        '<div class="btn-row">' +
          '<button class="btn wa" data-act="wa-remind" data-id="' + p.id + '"' + (p.phone ? '' : ' disabled') + '>واتساب تذكير</button>' +
          '<button class="btn" data-act="call" data-phone="' + esc(p.phone || '') + '"' + (p.phone ? '' : ' disabled') + '>اتصال</button>' +
        '</div>' +
        (p.phone ? '' : '<div class="hint">ضيف رقم التليفون من «تعديل» عشان تقدر تبعت تذكير واتساب.</div>') +
      '</div>' +
      '<div class="section-title">كشف الحساب (' + st.length + ' حركة)</div>' + hist +
      '<div class="btn-row" style="margin-top:16px">' +
        '<button class="btn ghost" data-act="share-statement" data-id="' + p.id + '">نسخ كشف الحساب</button>' +
        (p.phone ? '<button class="btn wa" data-act="wa-statement" data-id="' + p.id + '">كشف الحساب واتساب</button>' : '') +
        '<button class="btn ghost" data-act="delete-party" data-id="' + p.id + '" style="color:#dc2626">حذف الحساب</button>' +
      '</div>';
  }

  /* ---------------- reports ---------------- */
  function viewReports() {
    var s = C.stats(state.db);
    var tabs = '<div class="seg">' +
      ['month', 'overdue', 'overview'].map(function (t) {
        var nm = t === 'month' ? 'الشهر' : t === 'overdue' ? 'المتأخرات' : 'نظرة عامة';
        return '<button data-act="report-tab" data-tab="' + t + '" class="' + (state.reportTab === t ? 'on' : '') + '">' + nm + '</button>';
      }).join('') + '</div>';
    var body = state.reportTab === 'overdue' ? reportOverdue(s) : state.reportTab === 'overview' ? reportOverview(s) : reportMonth(s);
    return tabs + body;
  }

  function reportMonth(s) {
    var mStart = C.monthStart(state.reportMonth), mEnd = C.monthEnd(state.reportMonth);
    var charges = 0, payments = 0, cnt = 0;
    var byDay = {};
    state.db.entries.forEach(function (e) {
      if (e.date < mStart || e.date > mEnd) return;
      cnt++;
      if (e.kind === 'charge') charges += e.amount; else payments += e.amount;
      byDay[e.date] = byDay[e.date] || { c: 0, p: 0 };
      if (e.kind === 'charge') byDay[e.date].c += e.amount; else byDay[e.date].p += e.amount;
    });
    var days = Object.keys(byDay).sort(function (a, b) { return a < b ? 1 : -1; });
    var thisMonth = C.monthStart(C.todayKey()) === mStart;

    var html = '<div style="display:flex;align-items:center;gap:8px;margin:14px 0 8px">' +
      '<button class="icon-btn" style="background:#fff;color:#0f766e;box-shadow:0 1px 4px rgba(0,0,0,.08)" data-act="month-shift" data-n="-1" aria-label="الشهر السابق">‹</button>' +
      '<div style="flex:1;text-align:center;font-weight:800;font-size:17px">' + C.monthLabel(mStart) + '</div>' +
      '<button class="icon-btn" style="background:#fff;color:#0f766e;box-shadow:0 1px 4px rgba(0,0,0,.08)" data-act="month-shift" data-n="1"' + (thisMonth ? ' disabled' : '') + ' aria-label="الشهر الجاي">›</button>' +
      '</div>';

    html += '<div class="grid2">' +
      '<div class="stat"><div class="l">آجل / ديون جديدة</div><div class="v red">' + C.fmtMoney(charges) + '</div></div>' +
      '<div class="stat"><div class="l">تحصيل / دفعات</div><div class="v green">' + C.fmtMoney(payments) + '</div></div>' +
      '<div class="stat"><div class="l">صافي الحركة</div><div class="v ' + (charges - payments >= 0 ? 'amber' : 'green') + '">' + C.fmtMoney(charges - payments) + '</div></div>' +
      '<div class="stat"><div class="l">عدد الحركات</div><div class="v">' + cnt + '</div></div>' +
      '</div>';

    html += '<div class="section-title">يوم بيوم</div>';
    if (!days.length) {
      html += '<div class="empty">مفيش حركات في الشهر ده</div>';
    } else {
      html += '<div class="list">' + days.map(function (d) {
        return '<div class="card-row" style="padding:12px 14px"><div class="who">' +
          '<div class="n">' + C.fmtDateHuman(d) + '</div>' +
          '<div class="m">' + (byDay[d].c ? 'آجل ' + C.fmtMoney(byDay[d].c) : '') +
          (byDay[d].c && byDay[d].p ? ' · ' : '') +
          (byDay[d].p ? 'تحصيل ' + C.fmtMoney(byDay[d].p) : '') + '</div></div>' +
          '<div class="amt"><div class="v" style="color:' + ((byDay[d].c - byDay[d].p) >= 0 ? '#dc2626' : '#15803d') + '">' + C.fmtMoney(byDay[d].c - byDay[d].p) + '</div></div></div>';
      }).join('') + '</div>';
    }
    return html;
  }

  function reportOverdue(s) {
    var agingDays = (state.db.settings && state.db.settings.agingDays) || 30;
    var rows = C.partyRows(state.db, { sort: 'balance' }).filter(function (r) { return r.overdue > 0; })
      .sort(function (a, b) { return b.overdue - a.overdue; });
    var html = '<div class="grid2" style="margin-top:14px">' +
      '<div class="stat"><div class="l">متأخر عند العملاء</div><div class="v red">' + C.fmtMoney(s.customersOverdue) + '</div></div>' +
      '<div class="stat"><div class="l">متأخر للموردين</div><div class="v amber">' + C.fmtMoney(s.suppliersOverdue) + '</div></div></div>' +
      '<div class="hint">المتأخر = أي دين عدّى عليه أكتر من ' + agingDays + ' يوم ولسه متدفعش (الدفعات بتتحسب على الأقدم الأول).</div>' +
      '<div class="section-title">اللي متأخرين (' + rows.length + ')</div>';
    if (!rows.length) return html + '<div class="empty"><div class="e-ico">✅</div>مفيش حد متأخر</div>';
    return html + '<div class="list">' + rows.map(function (r) {
      return '<a class="card-row" href="#/party/' + r.party.id + '">' +
        '<div class="avatar">' + esc((r.party.name || '؟').charAt(0)) + '</div>' +
        '<div class="who"><div class="n">' + esc(r.party.name) + '</div>' +
        '<div class="m">' + (r.party.type === 'supplier' ? 'مورد' : 'عميل') + ' · إجمالي ' + C.fmtMoney(r.balance) + '</div></div>' +
        '<div class="amt"><div class="v">' + C.fmtMoney(r.overdue) + '</div><div class="t">متأخر</div></div></a>';
    }).join('') + '</div>';
  }

  function reportOverview(s) {
    var today = C.todayKey();
    var rows = C.partyRows(state.db, { sort: 'balance' });
    var top = rows.filter(function (r) { return r.balance > 0 && r.party.type === 'customer'; }).slice(0, 5);
    var stale = rows.filter(function (r) {
      return r.balance > 0 && r.party.type === 'customer' && (!r.lastDate || C.daysBetween(r.lastDate, today) > 45);
    }).slice(0, 8);
    var html = '<div class="grid2" style="margin-top:14px">' +
      '<div class="stat"><div class="l">عند العملاء</div><div class="v red">' + C.fmtMoney(s.customersDebt) + '</div></div>' +
      '<div class="stat"><div class="l">علينا للموردين</div><div class="v amber">' + C.fmtMoney(s.suppliersDebt) + '</div></div>' +
      '<div class="stat"><div class="l">الصافي ليك</div><div class="v green">' + C.fmtMoney(s.net) + '</div></div>' +
      '<div class="stat"><div class="l">حسابات مفتوحة</div><div class="v">' + (s.debtorsCount + s.creditorsCount) + '</div></div>' +
      '<div class="stat"><div class="l">آجل النهارده</div><div class="v">' + C.fmtMoney(s.todayCharges) + '</div></div>' +
      '<div class="stat"><div class="l">تحصيل النهارده</div><div class="v">' + C.fmtMoney(s.todayPayments) + '</div></div>' +
      '</div>';
    html += '<div class="section-title">أكبر ٥ عملاء عليهم فلوس</div>';
    html += top.length ? '<div class="list">' + top.map(function (r) {
      return '<a class="card-row" href="#/party/' + r.party.id + '"><div class="avatar">' + esc(r.party.name.charAt(0)) + '</div>' +
        '<div class="who"><div class="n">' + esc(r.party.name) + '</div><div class="m">' + (r.lastDate ? 'آخر حركة ' + C.fmtDateHuman(r.lastDate) : '—') + '</div></div>' +
        '<div class="amt"><div class="v">' + C.fmtMoney(r.balance) + '</div></div></a>';
    }).join('') + '</div>' : '<div class="empty">مفيش مديونيات</div>';

    html += '<div class="section-title">ساكتين من أكتر من ٤٥ يوم</div>';
    html += stale.length ? '<div class="list">' + stale.map(function (r) {
      return '<a class="card-row" href="#/party/' + r.party.id + '"><div class="avatar">' + esc(r.party.name.charAt(0)) + '</div>' +
        '<div class="who"><div class="n">' + esc(r.party.name) + '</div><div class="m">آخر حركة ' + (r.lastDate ? C.fmtDateHuman(r.lastDate) : 'مفيش') + '</div></div>' +
        '<div class="amt"><div class="v">' + C.fmtMoney(r.balance) + '</div></div></a>';
    }).join('') + '</div>' : '<div class="empty">مفيش حد ساكت بالمبلغ ده</div>';
    return html;
  }

  /* ---------------- settings ---------------- */
  function viewSettings() {
    var shop = state.db.shop || {};
    var agingDays = (state.db.settings && state.db.settings.agingDays) || 30;
    var entries = state.db.entries.length, parties = state.db.parties.length;
    return '<div class="section-title">بيانات المحل</div>' +
      '<div class="field"><label>اسم المحل (بيظهر في التذكير والسندات)</label>' +
      '<input id="setShop" value="' + esc(shop.name || '') + '" placeholder="مثال: محل النور"></div>' +
      '<div class="field"><label>رقم تليفون المحل (اختياري)</label>' +
      '<input id="setPhone" inputmode="tel" value="' + esc(shop.phone || '') + '" placeholder="01xxxxxxxxx"></div>' +
      '<div class="field"><label>بعد كام يوم يتحسب الدين متأخر؟</label>' +
      '<select id="setAging">' + [7, 15, 30, 45, 60, 90].map(function (n) {
        return '<option value="' + n + '"' + (n === agingDays ? ' selected' : '') + '>' + n + ' يوم</option>';
      }).join('') + '</select></div>' +
      '<button class="btn primary" data-act="save-settings" style="width:100%">حفظ</button>' +

      '<div class="section-title">قفل التطبيق</div>' +
      (hasPin()
        ? '<div class="stat" style="margin-bottom:10px"><div class="l">القفل شغال</div><div class="v" style="font-size:16px">التطبيق بيسأل على الرقم السري كل ما يتفتح</div></div>' +
          '<div class="btn-row"><button class="btn" data-act="change-pin">تغيير الرقم السري</button>' +
          '<button class="btn danger" data-act="remove-pin">شيل القفل</button></div>'
        : '<div class="hint">مفيش قفل دلوقتي. لو الموبايل اتفتح، أي حد يشوف ديون الناس.</div>' +
          '<div class="btn-row"><button class="btn primary" data-act="set-pin">اقفل التطبيق برقم سري</button></div>') +
      '<div class="warn-box" style="margin-top:10px">لو نسيت الرقم السري، البيانات اللي على الجهاز مش هتفتح، ومفيش طريقة نرجّعها غير نسخة احتياطية من ملف. نزّل نسخة كل ما تسجل شغل مهم.</div>' +

      '<div class="section-title">بيانات تجريبية</div>' +
      '<div class="hint">بيانات وهمية لمحل خيالي (١٠٠ حساب وحركات على ٦ شهور) عشان تشوف الشكل والتقارير. مش بيانات حقيقية، وتتمسح بزرار.</div>' +
      '<div class="btn-row">' +
        '<button class="btn" data-act="load-demo">حمّل بيانات تجريبية</button>' +
        (demoCount() ? '<button class="btn danger" data-act="clear-demo">امسح التجريبي (' + demoCount() + ')</button>' : '') +
      '</div>' +

      '<div class="section-title">النسخ الاحتياطي</div>' +
      '<div class="warn-box">البيانات متخزنة على الجهاز ده بس. لو مسحت بيانات المتصفح أو غيّرت الموبايل تروح. نزّل نسخة كل فترة.</div>' +
      '<div class="btn-row"><button class="btn" data-act="export">⬇ نزّل نسخة</button>' +
      '<button class="btn" data-act="import">⬆ رجّع من نسخة</button></div>' +
      '<input type="file" id="importFile" accept="application/json,.json" class="hidden">' +

      '<div class="section-title">الجهاز</div>' +
      '<div class="stat" style="margin-bottom:10px"><div class="l">اللي متخزن دلوقتي</div>' +
      '<div class="v" style="font-size:17px">' + parties + ' حساب · ' + entries + ' حركة</div></div>' +
      '<div class="hint">تثبيت على الشاشة الرئيسية: من قائمة المتصفح اختار «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق». بعد كده بيفتح زي أي تطبيق، ومن غير نت.</div>' +
      '<div class="btn-row" style="margin-top:18px"><button class="btn danger" data-act="wipe">امسح كل البيانات</button></div>' +
      '<div class="hint" style="text-align:center;margin-top:14px">دفتر الديون · نسخة 1.0</div>';
  }

  /* ---------------- sheets: party ---------------- */
  function partySheet(type, existing) {
    var p = existing || { name: '', phone: '', note: '', type: type };
    var isSup = p.type === 'supplier';
    openSheet(
      '<h3>' + (existing ? 'تعديل بيانات' : (isSup ? 'مورد جديد' : 'عميل جديد')) + '</h3>' +
      '<div class="field"><label>الاسم</label><input id="pName" value="' + esc(p.name) + '" placeholder="' + (isSup ? 'اسم المورد أو الشركة' : 'اسم العميل') + '"></div>' +
      '<div class="field"><label>التليفون (للتذكير على واتساب)</label><input id="pPhone" inputmode="tel" value="' + esc(p.phone) + '" placeholder="01xxxxxxxxx"></div>' +
      '<div class="field"><label>ملاحظة (اختياري)</label><input id="pNote" value="' + esc(p.note || '') + '" placeholder="مثال: جاره، بياخد جملة"></div>' +
      '<div class="err" id="pErr"></div>' +
      '<div class="btn-row"><button class="btn ghost" data-act="close-sheet">إلغاء</button>' +
      '<button class="btn primary" id="pSave">حفظ</button></div>',
      function (sheet) {
        $('#pSave', sheet).addEventListener('click', function () {
          var name = $('#pName', sheet).value.trim();
          var phone = $('#pPhone', sheet).value.trim();
          var note = $('#pNote', sheet).value.trim();
          if (!name) { $('#pErr', sheet).textContent = 'اكتب الاسم الأول'; return; }
          if (phone && C.normalizePhone(phone).length < 8) { $('#pErr', sheet).textContent = 'رقم التليفون شكله ناقص'; return; }
          var dup = state.db.parties.filter(function (x) {
            return x.id !== (existing && existing.id) && x.type === type && !x.archived && x.name.trim() === name;
          });
          if (dup.length && !sheet.getAttribute('data-dupok')) {
            sheet.setAttribute('data-dupok', '1');
            $('#pErr', sheet).textContent = 'في حساب تاني بنفس الاسم ده. اضغط «حفظ» تاني لو ده حساب مختلف فعلًا.';
            return;
          }
          if (existing) {
            existing.name = name; existing.phone = phone; existing.note = note;
          } else {
            state.db.parties.push({ id: C.uid(), name: name, phone: phone, note: note, type: type, createdAt: Date.now(), archived: false });
          }
          save(); closeSheet(); render();
          toast(existing ? 'اتعدلت البيانات' : 'اتضاف', 'ok');
        });
      }
    );
  }

  /* ---------------- sheets: entry ---------------- */
  function entrySheet(partyId, kind) {
    var p = party(partyId);
    if (!p) return;
    var isSup = p.type === 'supplier';
    var bal = C.balanceOf(state.db, partyId);
    var k = kind || 'charge';
    openSheet(
      '<h3>' + esc(p.name) + '</h3>' +
      '<div class="kind-seg">' +
        '<button data-k="charge" class="' + (k === 'charge' ? 'on' : '') + '">' + (isSup ? 'مشتريات آجلة' : 'دين') + '</button>' +
        '<button data-k="payment" class="' + (k === 'payment' ? 'on pay' : '') + '">' + (isSup ? 'دفعنا له' : 'دفعة') + '</button>' +
      '</div>' +
      '<div class="field"><label>المبلغ بالجنيه</label>' +
        '<input id="eAmount" class="amount-in" inputmode="decimal" placeholder="0" value=""></div>' +
      '<div class="chips">' +
        [50, 100, 200, 500, 1000].map(function (v) { return '<button class="chip-btn" data-quick="' + v + '">' + v + '</button>'; }).join('') +
        (k === 'payment' && bal > 0 ? '<button class="chip-btn" data-quick="all" style="background:#e9f7ee;color:#15803d">كل الرصيد ' + C.fmtMoney(bal) + '</button>' : '') +
      '</div>' +
      '<div class="field" style="margin-top:12px"><label>التاريخ</label><input id="eDate" type="date" value="' + C.todayKey() + '" max="' + C.todayKey() + '"></div>' +
      '<div class="field"><label>ملاحظة (اختياري)</label><input id="eNote" placeholder="مثال: رز وسكر"></div>' +
      '<div class="err" id="eErr"></div>' +
      '<div class="btn-row"><button class="btn ghost" data-act="close-sheet">إلغاء</button>' +
      '<button class="btn ' + (k === 'payment' ? '' : 'primary') + '" id="eSave">حفظ</button></div>',
      function (sheet) {
        var curKind = k;
        var amountEl = $('#eAmount', sheet);
        $$('.kind-seg button', sheet).forEach(function (b) {
          b.addEventListener('click', function () {
            curKind = b.getAttribute('data-k');
            $$('.kind-seg button', sheet).forEach(function (x) { x.className = ''; });
            b.className = 'on' + (curKind === 'payment' ? ' pay' : '');
            var chips = $('.chips', sheet);
            if (curKind === 'payment' && bal > 0) {
              chips.innerHTML = [50, 100, 200, 500, 1000].map(function (v) { return '<button class="chip-btn" data-quick="' + v + '">' + v + '</button>'; }).join('') +
                '<button class="chip-btn" data-quick="all" style="background:#e9f7ee;color:#15803d">كل الرصيد ' + C.fmtMoney(bal) + '</button>';
              bindChips(chips);
            }
          });
        });
        function bindChips(scope) {
          $$('.chip-btn', scope).forEach(function (b) {
            b.addEventListener('click', function () {
              var q = b.getAttribute('data-quick');
              amountEl.value = q === 'all' ? C.moneyInput(bal) : q;
              amountEl.focus();
            });
          });
        }
        bindChips(sheet);
        $('#eSave', sheet).addEventListener('click', function () {
          var amt = C.parseAmount(amountEl.value);
          var date = $('#eDate', sheet).value || C.todayKey();
          var note = $('#eNote', sheet).value.trim();
          if (!amt) { $('#eErr', sheet).textContent = 'اكتب مبلغ صحيح أكبر من صفر'; return; }
          if (!C.parseKey(date)) { $('#eErr', sheet).textContent = 'التاريخ مش صح'; return; }
          if (!sheet.getAttribute('data-dupeok')) {
            var same = state.db.entries.filter(function (x) {
              return x.partyId === p.id && x.kind === curKind && x.amount === amt && x.date === date;
            });
            if (same.length) {
              sheet.setAttribute('data-dupeok', '1');
              $('#eErr', sheet).textContent = 'في حركة زيها بنفس المبلغ ونفس اليوم مسجلة قبل كده. اضغط «حفظ» تاني لو دي حركة تانية فعلًا.';
              return;
            }
          }
          var e = {
            id: C.uid(), partyId: p.id, kind: curKind, amount: amt, date: date, note: note, createdAt: Date.now()
          };
          if (curKind === 'payment') {
            state.db.settings = state.db.settings || {};
            state.db.settings.receiptSeq = (state.db.settings.receiptSeq || 1);
            e.no = state.db.settings.receiptSeq++;
          }
          state.db.entries.push(e);
          save(); closeSheet(); render();
          toast(curKind === 'payment' ? 'اتسجلت الدفعة' : 'اتسجل الدين', 'ok');
          if (curKind === 'payment') setTimeout(function () { receiptSheet(e.id); }, 120);
        });
      }
    );
  }

  function entryDetailSheet(id) {
    var e = entry(id);
    if (!e) return;
    var p = party(e.partyId);
    var isSup = p.type === 'supplier';
    openSheet(
      '<h3>' + esc(label(p, e.kind)) + '</h3>' +
      '<div class="field"><label>المبلغ</label><input id="dAmount" class="amount-in" inputmode="decimal" value="' + C.moneyInput(e.amount) + '"></div>' +
      '<div class="field"><label>التاريخ</label><input id="dDate" type="date" value="' + e.date + '" max="' + C.todayKey() + '"></div>' +
      '<div class="field"><label>ملاحظة</label><input id="dNote" value="' + esc(e.note || '') + '"></div>' +
      '<div class="err" id="dErr"></div>' +
      '<div class="btn-row"><button class="btn danger" data-act="delete-entry" data-id="' + e.id + '">حذف الحركة</button>' +
      '<button class="btn primary" id="dSave">حفظ التعديل</button></div>' +
      (e.kind === 'payment' ? '<div class="btn-row" style="margin-top:8px"><button class="btn" data-act="show-receipt" data-id="' + e.id + '">السند</button></div>' : '') +
      '<div class="hint">' + (isSup ? 'المورد: ' : 'العميل: ') + esc(p.name) + '</div>',
      function (sheet) {
        $('#dSave', sheet).addEventListener('click', function () {
          var amt = C.parseAmount($('#dAmount', sheet).value);
          var date = $('#dDate', sheet).value;
          if (!amt) { $('#dErr', sheet).textContent = 'المبلغ مش صح'; return; }
          if (!C.parseKey(date)) { $('#dErr', sheet).textContent = 'التاريخ مش صح'; return; }
          e.amount = amt; e.date = date; e.note = $('#dNote', sheet).value.trim();
          save(); closeSheet(); render(); toast('اتعدلت الحركة', 'ok');
        });
      }
    );
  }

  /* ---------------- receipt / whatsapp ---------------- */
  function receiptSheet(id) {
    var e = entry(id);
    if (!e) return;
    var p = party(e.partyId);
    var text = C.receiptText({
      shopName: (state.db.shop && state.db.shop.name) || 'المحل', no: e.no, date: e.date,
      partyName: p.name, amount: e.amount, balance: C.balanceOf(state.db, p.id), isSupplier: p.type === 'supplier', note: e.note
    });
    openSheet(
      '<h3>سند ' + (e.kind === 'payment' ? (p.type === 'supplier' ? 'دفع' : 'تحصيل') : '') + '</h3>' +
      '<div class="receipt" id="rcptText">' + esc(text) + '</div>' +
      '<div class="btn-row"><button class="btn" data-act="copy-text" data-text-id="rcptText">نسخ السند</button>' +
      '<button class="btn wa" data-act="wa-send" data-text-id="rcptText" data-phone="' + esc(p.phone || '') + '"' + (p.phone ? '' : ' disabled') + '>واتساب</button></div>' +
      '<div class="btn-row"><button class="btn primary" data-act="close-sheet" style="width:100%">تم</button></div>' +
      (p.phone ? '' : '<div class="hint">مفيش رقم للعميل، فمش هينفع يتبعت واتساب من هنا.</div>')
    );
  }

  function remindSheet(id) {
    var p = party(id);
    if (!p) return;
    var ag = C.agingOf(state.db, id, C.todayKey(), (state.db.settings && state.db.settings.agingDays) || 30);
    if (ag.total <= 0) { toast('حسابه مسدد، مفيش حاجة تتذكّر بيها', 'bad'); return; }
    var text = C.reminderText({
      shopName: (state.db.shop && state.db.shop.name) || 'المحل', partyName: p.name,
      amount: ag.total, overdue: ag.overdue, isSupplier: p.type === 'supplier'
    });
    openSheet(
      '<h3>تذكير واتساب</h3>' +
      '<div class="field"><label>الرسالة (تقدر تعدلها قبل الإرسال)</label>' +
      '<textarea id="waText" rows="7">' + esc(text) + '</textarea></div>' +
      '<div class="btn-row"><button class="btn" data-act="copy-text" data-text-id="waText">نسخ</button>' +
      '<button class="btn wa" id="waGo" style="flex:2">افتح واتساب</button></div>' +
      '<div class="hint">هيتفتح واتساب على رقم ' + esc(p.phone) + ' والرسالة جاهزة، إنت بس تضغط إرسال.</div>',
      function (sheet) {
        $('#waGo', sheet).addEventListener('click', function () {
          var t = $('#waText', sheet).value;
          window.open(C.waLink(p.phone, t), '_blank');
        });
      }
    );
  }

  function statementText(id) {
    var p = party(id);
    var rows = C.statement(state.db, id);
    var bal = C.balanceOf(state.db, id);
    var shop = (state.db.shop && state.db.shop.name) || 'المحل';
    var L = ['كشف حساب من ' + shop, (p.type === 'supplier' ? 'المورد: ' : 'العميل: ') + p.name,
      'التاريخ: ' + C.fmtDate(C.todayKey()), '—————'];
    rows.forEach(function (r) {
      L.push(C.fmtDate(r.entry.date) + ' · ' + label(p, r.entry.kind) + ' · ' +
        (r.entry.kind === 'charge' ? '+' : '−') + C.fmtMoney(r.entry.amount) +
        (r.entry.note ? ' (' + r.entry.note + ')' : '') + ' · الرصيد ' + C.fmtMoney(r.running));
    });
    L.push('—————');
    L.push('الرصيد الحالي: ' + C.fmtMoney(bal) + ' جنيه ' + (p.type === 'supplier' ? '(علينا له)' : '(عليه)'));
    return L.join('\n');
  }

  function copyText(text, okMsg) {
    function done() { toast(okMsg || 'اتنسخ', 'ok'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('مقدرتش أنسخ', 'bad'); }
      document.body.removeChild(ta);
    }
  }

  /* ---------------- backup ---------------- */
  function exportBackup() {
    var data = JSON.stringify(state.db, null, 2);
    var blob = new Blob([data], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    state.db.settings = state.db.settings || {};
    state.db.settings.lastBackup = C.todayKey();
    save();
    a.download = 'daftar-backup-' + C.todayKey() + '.json';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    toast('نزلت النسخة', 'ok');
  }
  function demoCount() {
    return (state.db.parties || []).filter(function (p) { return p.demo; }).length;
  }
  function loadDemo() {
    if (!window.Demo) { toast('ملف البيانات التجريبية مش موجود', 'bad'); return; }
    var d = window.Demo.build();
    state.db.parties = (state.db.parties || []).concat(d.parties);
    state.db.entries = (state.db.entries || []).concat(d.entries);
    state.db.settings = state.db.settings || {};
    var maxNo = 0;
    state.db.entries.forEach(function (e) { if (e.no && e.no > maxNo) maxNo = e.no; });
    state.db.settings.receiptSeq = Math.max(state.db.settings.receiptSeq || 1, maxNo + 1);
    state.db.settings.demo = true;
    save(); render(); toast('اتحمّلت ' + d.parties.length + ' حساب تجريبي', 'ok');
  }
  function clearDemo() {
    var n = demoCount();
    confirmSheet({
      title: 'مسح البيانات التجريبية', danger: true, yes: 'امسحها',
      body: 'هتتشال ' + n + ' حساب تجريبي وكل الحركات بتاعتهم. أي حاجة إنت سجلتها بإيدك هتفضل زي ما هي.',
      onYes: function () {
        var ids = {};
        state.db.parties.forEach(function (p) { if (p.demo) ids[p.id] = 1; });
        state.db.parties = state.db.parties.filter(function (p) { return !p.demo; });
        state.db.entries = state.db.entries.filter(function (e) { return !e.demo && !ids[e.partyId]; });
        state.db.settings.demo = false;
        save(); render(); toast('اتمسحت البيانات التجريبية', 'ok');
      }
    });
  }
  function backupBanner() {
    if (!state.db.entries.length || state.db.entries.length < 10) return '';
    var last = (state.db.settings && state.db.settings.lastBackup) || '';
    var days = last ? C.daysBetween(last, C.todayKey()) : 999;
    if (days < 7) return '';
    return '<div class="warn-box" style="display:flex;align-items:center;gap:10px;margin-bottom:12px">' +
      '<div style="flex:1">' + (last ? 'آخر نسخة احتياطية من ' + days + ' يوم.' : 'معملتش نسخة احتياطية لسه.') +
      ' لو الموبايل ضاع أو بيانات المتصفح اتمسحت، الديون تروح.</div>' +
      '<button class="btn" style="height:38px;min-width:auto;padding:0 12px;font-size:13.5px" data-act="export">نزّل</button></div>';
  }
  function demoBanner() {
    if (!state.db.settings || !state.db.settings.demo) return '';
    return '<div class="warn-box" style="display:flex;align-items:center;gap:10px;margin-bottom:12px">' +
      '<div style="flex:1">دي بيانات تجريبية (وهمية) عشان تشوف الشكل. امسحها قبل ما تسجل بيانات حقيقية.</div>' +
      '<button class="btn danger" style="height:38px;min-width:auto;padding:0 12px;font-size:13.5px" data-act="clear-demo">امسح</button></div>';
  }

  function importBackup(file) {
    var fr = new FileReader();
    fr.onload = function () {
      var obj;
      try { obj = JSON.parse(String(fr.result)); } catch (e) { toast('الملف مش JSON صحيح', 'bad'); return; }
      var v = C.validateImport(obj);
      if (!v.ok) { toast(v.error, 'bad'); return; }
      confirmSheet({
        title: 'ترجيع نسخة احتياطية',
        body: 'فيها ' + v.db.parties.length + ' حساب و' + v.db.entries.length + ' حركة. هتستبدل كل اللي على الجهاز دلوقتي (' + state.db.parties.length + ' حساب).',
        yes: 'رجّع النسخة',
        onYes: function () {
          var d = v.db;
          d.shop = d.shop || { name: '', phone: '' };
          d.settings = d.settings || { agingDays: 30, receiptSeq: 1 };
          state.db = d; save(); render(); toast('رجعت النسخة', 'ok');
        }
      });
    };
    fr.readAsText(file);
  }

  /* ---------------- قفل التطبيق ---------------- */
  var unlocked = false;
  function simpleHash(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return 's' + (h >>> 0).toString(36);
  }
  function hashPin(pin, salt) {
    var data = salt + ':' + pin;
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)).then(function (buf) {
        return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      }, function () { return simpleHash(data); });
    }
    return Promise.resolve(simpleHash(data));
  }
  function hasPin() { return !!(state.db.settings && state.db.settings.pinHash); }

  function showLock() {
    var el = document.createElement('div');
    el.className = 'lock';
    el.id = 'lockScreen';
    el.innerHTML =
      '<div class="lock-box">' +
        '<div class="lock-ico">🔒</div>' +
        '<h2>' + esc((state.db.shop && state.db.shop.name) || 'دفتر الديون') + '</h2>' +
        '<p>ادخل الرقم السري عشان تفتح</p>' +
        '<input id="pinIn" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="••••">' +
        '<div class="err" id="pinErr"></div>' +
        '<button class="btn primary" id="pinGo" style="width:100%">افتح</button>' +
        '<button class="btn ghost" id="pinForgot" style="width:100%;margin-top:8px">نسيت الرقم؟</button>' +
        '<input type="file" id="lockImport" accept="application/json,.json" class="hidden">' +
      '</div>';
    document.body.appendChild(el);
    var input = el.querySelector('#pinIn');
    setTimeout(function () { input.focus(); }, 100);
    function tryOpen() {
      var pin = input.value.trim();
      if (!pin) { el.querySelector('#pinErr').textContent = 'اكتب الرقم'; return; }
      hashPin(pin, state.db.settings.pinSalt || '').then(function (h) {
        if (h === state.db.settings.pinHash) {
          unlocked = true;
          el.remove();
          toast('أهلًا بيك', 'ok');
        } else {
          el.querySelector('#pinErr').textContent = 'الرقم غلط، جرب تاني';
          input.value = '';
          input.focus();
        }
      });
    }
    el.querySelector('#pinGo').addEventListener('click', tryOpen);
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') tryOpen(); });
    el.querySelector('#pinForgot').addEventListener('click', function () {
      var e = el.querySelector('#pinErr');
      e.innerHTML = 'لو الرقم ضاع، البيانات اللي على الجهاز مش هتفتح. الطريقة الوحيدة إنك ترجّع نسخة احتياطية من ملف — هي بترجع البيانات وبتشيل القفل.';
      el.querySelector('#lockImport').click();
    });
    el.querySelector('#lockImport').addEventListener('change', function (ev) {
      var f = ev.target.files && ev.target.files[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        var obj;
        try { obj = JSON.parse(String(fr.result)); } catch (err) { el.querySelector('#pinErr').textContent = 'الملف مش صحيح'; return; }
        var v = C.validateImport(obj);
        if (!v.ok) { el.querySelector('#pinErr').textContent = v.error; return; }
        var d = v.db;
        d.shop = d.shop || { name: '', phone: '' };
        d.settings = d.settings || { agingDays: 30, receiptSeq: 1 };
        state.db = d; save();
        unlocked = true;
        el.remove(); render();
        toast('رجعت النسخة واتشال القفل', 'ok');
      };
      fr.readAsText(f);
    });
  }

  function pinSheet(mode) {
    var changing = mode === 'change' || mode === 'remove';
    openSheet(
      '<h3>' + (mode === 'set' ? 'اقفل التطبيق برقم سري' : mode === 'change' ? 'تغيير الرقم السري' : 'شيل القفل') + '</h3>' +
      (changing ? '<div class="field"><label>الرقم الحالي</label><input id="pinOld" type="password" inputmode="numeric" maxlength="8"></div>' : '') +
      (mode === 'remove' ? '' :
        '<div class="field"><label>الرقم الجديد (٤ أرقام على الأقل)</label><input id="pinNew" type="password" inputmode="numeric" maxlength="8"></div>' +
        '<div class="field"><label>تأكيد الرقم</label><input id="pinNew2" type="password" inputmode="numeric" maxlength="8"></div>') +
      '<div class="warn-box">لو نسيت الرقم، البيانات مش هتفتح. الحل الوحيد نسخة احتياطية من ملف.</div>' +
      '<div class="err" id="pinErr2"></div>' +
      '<div class="btn-row"><button class="btn ghost" data-act="close-sheet">إلغاء</button>' +
      '<button class="btn ' + (mode === 'remove' ? 'danger' : 'primary') + '" id="pinSave2">' + (mode === 'remove' ? 'شيل القفل' : 'حفظ') + '</button></div>',
      function (sheet) {
        $('#pinSave2', sheet).addEventListener('click', function () {
          var err = $('#pinErr2', sheet);
          var oldPin = changing ? ($('#pinOld', sheet).value || '').trim() : '';
          var np = mode === 'remove' ? '' : ($('#pinNew', sheet).value || '').trim();
          var np2 = mode === 'remove' ? '' : ($('#pinNew2', sheet).value || '').trim();
          if (mode !== 'set' && !/^\d{4,8}$/.test(oldPin)) { err.textContent = 'اكتب الرقم الحالي (أرقام)'; return; }
          if (mode !== 'remove') {
            if (!/^\d{4,8}$/.test(np)) { err.textContent = 'الرقم الجديد لازم ٤ أرقام على الأقل'; return; }
            if (np !== np2) { err.textContent = 'الرقمين مش زي بعض'; return; }
          }
          function finish() {
            state.db.settings = state.db.settings || {};
            if (mode === 'remove') {
              delete state.db.settings.pinHash; delete state.db.settings.pinSalt;
              save(); closeSheet(); render(); toast('اتشال القفل', 'ok');
              return;
            }
            var salt = C.uid();
            hashPin(np, salt).then(function (h) {
              state.db.settings.pinSalt = salt;
              state.db.settings.pinHash = h;
              save(); closeSheet(); render();
              toast('القفل اتظبط', 'ok');
            });
          }
          if (mode === 'set') { finish(); return; }
          hashPin(oldPin, state.db.settings.pinSalt || '').then(function (h) {
            if (h !== state.db.settings.pinHash) { err.textContent = 'الرقم الحالي غلط'; return; }
            finish();
          });
        });
      }
    );
  }

  /* ---------------- welcome ---------------- */
  function welcomeSheet() {
    openSheet(
      '<h3>أهلًا بيك في دفتر الديون</h3>' +
      '<p style="margin:0 0 14px;color:#6b7280;font-weight:600">اكتب اسم المحل، وهو اللي هيظهر في رسايل الواتساب والسندات.</p>' +
      '<div class="field"><label>اسم المحل</label><input id="wShop" placeholder="مثال: محل النور"></div>' +
      '<div class="btn-row"><button class="btn ghost" data-act="close-sheet">بعدين</button>' +
      '<button class="btn primary" id="wSave">يلا نبدأ</button></div>' +
      '<div class="btn-row"><button class="btn" id="wDemo" style="width:100%">شوفها الأول ببيانات تجريبية</button></div>' +
      '<div class="hint">البيانات التجريبية وهمية وبتتمسح بزرار من الإعدادات.</div>',
      function (sheet) {
        $('#wDemo', sheet).addEventListener('click', function () {
          state.db.shop = state.db.shop || {};
          state.db.shop.name = 'محل النور';
          closeSheet(); loadDemo(); go('#/customers');
        });
        $('#wSave', sheet).addEventListener('click', function () {
          var n = $('#wShop', sheet).value.trim();
          state.db.shop = state.db.shop || {};
          state.db.shop.name = n;
          save(); closeSheet(); render();
          if (n) toast('تمام يا ' + n, 'ok');
        });
      }
    );
  }

  /* ---------------- events ---------------- */
  function onClick(ev) {
    var el = ev.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    var id = el.getAttribute('data-id');

    if (act === 'close-sheet') { closeSheet(); return; }
    if (act === 'add-party') { partySheet(el.getAttribute('data-type')); return; }
    if (act === 'edit-party') { var p0 = party(id); if (p0) partySheet(p0.type, p0); return; }
    if (act === 'add-entry') { entrySheet(id, el.getAttribute('data-kind')); return; }
    if (act === 'open-entry') { entryDetailSheet(id); return; }
    if (act === 'show-receipt') { receiptSheet(id); return; }
    if (act === 'wa-remind') { remindSheet(id); return; }
    if (act === 'call') { var ph = el.getAttribute('data-phone'); if (ph) location.href = 'tel:' + ph; return; }
    if (act === 'copy-text') {
      var src = document.getElementById(el.getAttribute('data-text-id'));
      if (src) copyText(src.value != null ? src.value : src.textContent);
      return;
    }
    if (act === 'wa-send') {
      var t2 = document.getElementById(el.getAttribute('data-text-id'));
      var phone = el.getAttribute('data-phone') || '';
      if (t2) window.open(C.waLink(phone, t2.value != null ? t2.value : t2.textContent), '_blank');
      return;
    }
    if (act === 'share-statement') { copyText(statementText(id), 'كشف الحساب اتنسخ'); return; }
    if (act === 'wa-statement') {
      var pw = party(id);
      if (pw && pw.phone) window.open(C.waLink(pw.phone, statementText(id)), '_blank');
      return;
    }
    if (act === 'delete-entry') {
      var e1 = entry(id); if (!e1) return;
      confirmSheet({
        title: 'حذف الحركة', danger: true, yes: 'احذف',
        body: label(party(e1.partyId), e1.kind) + ' بمبلغ ' + C.fmtMoney(e1.amount) + ' جنيه. مش هينفع ترجع.',
        onYes: function () {
          state.db.entries = state.db.entries.filter(function (x) { return x.id !== id; });
          save(); render(); toast('اتحذفت', 'ok');
        }
      });
      return;
    }
    if (act === 'delete-party') {
      var p1 = party(id); if (!p1) return;
      var n = state.db.entries.filter(function (x) { return x.partyId === id; }).length;
      confirmSheet({
        title: 'حذف ' + p1.name, danger: true, yes: 'احذف الحساب',
        body: 'هيتحذف الحساب و' + n + ' حركة عليه. مش هينفع ترجع.',
        onYes: function () {
          state.db.parties = state.db.parties.filter(function (x) { return x.id !== id; });
          state.db.entries = state.db.entries.filter(function (x) { return x.partyId !== id; });
          save(); go('#/customers'); render(); toast('اتحذف', 'ok');
        }
      });
      return;
    }
    if (act === 'save-settings') {
      state.db.shop = state.db.shop || {};
      state.db.shop.name = $('#setShop').value.trim();
      state.db.shop.phone = $('#setPhone').value.trim();
      state.db.settings = state.db.settings || {};
      state.db.settings.agingDays = Number($('#setAging').value) || 30;
      save(); render(); toast('اتحفظ', 'ok');
      return;
    }
    if (act === 'set-pin') { pinSheet('set'); return; }
    if (act === 'change-pin') { pinSheet('change'); return; }
    if (act === 'remove-pin') { pinSheet('remove'); return; }
    if (act === 'load-demo') { loadDemo(); return; }
    if (act === 'clear-demo') { clearDemo(); return; }
    if (act === 'export') { exportBackup(); return; }
    if (act === 'import') { $('#importFile').click(); return; }
    if (act === 'wipe') {
      confirmSheet({
        title: 'مسح كل البيانات', danger: true, yes: 'امسح كل حاجة',
        body: 'هيتحذف كل العملاء والموردين والحركات من الجهاز. نزّل نسخة احتياطية الأول لو محتاجها.',
        onYes: function () { state.db = C.emptyDb(); save(); render(); toast('اتمسح', 'ok'); }
      });
      return;
    }
    if (act === 'report-tab') { state.reportTab = el.getAttribute('data-tab'); render(); return; }
    if (act === 'month-shift') {
      state.reportMonth = C.addMonths(state.reportMonth, Number(el.getAttribute('data-n')));
      render(); return;
    }
  }

  function onInput(ev) {
    if (ev.target && ev.target.id === 'q') {
      state.query = ev.target.value;
      var pos = ev.target.selectionStart;
      render();
      var q = $('#q');
      if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (e) {} }
    }
  }
  function onChange(ev) {
    if (ev.target && ev.target.id === 'sortSel') { state.sort = ev.target.value; render(); }
    if (ev.target && ev.target.id === 'importFile' && ev.target.files && ev.target.files[0]) {
      importBackup(ev.target.files[0]);
      ev.target.value = '';
    }
  }

  /* ---------------- init ---------------- */
  function init() {
    state.db = load();
    if (!state.db.settings) state.db.settings = { agingDays: 30, receiptSeq: 1 };
    if (!state.db.shop) state.db.shop = { name: '', phone: '' };
    window.addEventListener('hashchange', render);
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    $('#quickAdd').addEventListener('click', function () {
      var t = state.route.name === 'suppliers' ? 'supplier' : 'customer';
      if (state.route.name === 'party') { var p = party(state.route.id); t = p ? p.type : 'customer'; }
      partySheet(t);
    });
    $('#brandBtn').addEventListener('click', function () { go('#/customers'); });
    if (!location.hash) location.hash = '#/customers';
    render();
    if (hasPin() && !unlocked) showLock();
    else if (!state.db.shop.name && !state.db.parties.length) setTimeout(welcomeSheet, 250);
    window.DaftarApp = { state: state, render: render, save: save };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
