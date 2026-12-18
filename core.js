/* core.js — منطق دفتر الديون: حسابات نقيّة بدون واجهة. يتستخدم في الصفحة وفي الاختبارات. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.Core = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var AR = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9' };
  function toLatinDigits(s) { return String(s == null ? '' : s).replace(/[٠-٩۰-۹]/g, function (c) { return AR[c] || c; }); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* ---------------- الفلوس (بالقروش، أعداد صحيحة) ---------------- */
  function parseAmount(input) {
    var s = toLatinDigits(input).trim();
    if (!s) return null;
    s = s.replace(/٫/g, '.').replace(/,/g, '').replace(/\s+/g, '');
    s = s.replace(/[^\d.]/g, '');
    if (!s || s === '.' || (s.match(/\./g) || []).length > 1) return null;
    if (!/^\d*\.?\d*$/.test(s)) return null;
    var n = Number(s);
    if (!isFinite(n) || n === 0) return null;
    return Math.round(n * 100);
  }
  function fmtMoney(p) {
    p = Math.round(Number(p) || 0);
    var neg = p < 0; p = Math.abs(p);
    var w = Math.floor(p / 100), c = p % 100;
    var ws = String(w).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + (c ? ws + '.' + pad2(c) : ws);
  }
  function moneyInput(p) {
    p = Math.round(Number(p) || 0);
    var neg = p < 0; p = Math.abs(p);
    var w = Math.floor(p / 100), c = p % 100;
    return (neg ? '-' : '') + w + (c ? '.' + pad2(c) : '');
  }

  /* ---------------- التليفون وواتساب ---------------- */
  function normAr(s) {
    return String(s == null ? '' : s)
      .replace(/[\u064B-\u0652\u0670]/g, '')
      .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .replace(/\u0640/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function normalizePhone(raw) {
    var s = toLatinDigits(raw).replace(/[^\d]/g, '');
    if (!s) return '';
    if (s.indexOf('00') === 0) s = s.slice(2);
    if (s.length === 11 && s.charAt(0) === '0') return '20' + s.slice(1);
    if (s.length === 10 && s.charAt(0) === '1') return '20' + s;
    return s;
  }
  function waLink(phone, text) {
    return 'https://wa.me/' + normalizePhone(phone) + '?text=' + encodeURIComponent(text || '');
  }
  function reminderText(o) {
    var shop = (o && o.shopName) || 'المحل';
    var name = (o && o.partyName) ? ' ' + o.partyName : '';
    var out = ['السلام عليكم' + name + '، معاك ' + shop + '.'];
    if (o && o.isSupplier) {
      out.push('حساب الموردين: علينا لك ' + fmtMoney(o.amount) + ' جنيه.');
      if (o.overdue) out.push('منهم ' + fmtMoney(o.overdue) + ' جنيه عدّت عليهم مدة.');
      out.push('لو في أي مراجعة، قولّي وأنا أراجع معاك.');
    } else {
      out.push('حسابك عندنا: ' + fmtMoney(o.amount) + ' جنيه.');
      if (o && o.overdue) out.push('منهم ' + fmtMoney(o.overdue) + ' جنيه عدّت عليهم مدة.');
      out.push('لو حصل لبس أو دفعت قريب، قولّي وأنا أراجع الحساب فورًا.');
    }
    out.push('شكرًا 🙏');
    return out.join('\n');
  }
  function receiptText(o) {
    var shop = (o && o.shopName) || 'المحل';
    var sup = !!(o && o.isSupplier);
    var L = [shop, (sup ? 'سند دفع لمورد' : 'سند تحصيل') + (o.no ? ' رقم ' + o.no : '')];
    L.push('التاريخ: ' + fmtDate(o.date));
    L.push((sup ? 'المورد: ' : 'العميل: ') + (o.partyName || ''));
    L.push('المبلغ: ' + fmtMoney(o.amount) + ' جنيه');
    L.push('الرصيد بعد العملية: ' + fmtMoney(o.balance) + ' جنيه' + (sup ? ' علينا له' : ' عليه'));
    if (o.note) L.push('ملاحظة: ' + o.note);
    return L.join('\n');
  }

  /* ---------------- التواريخ ---------------- */
  function keyOf(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function parseKey(k) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k || ''));
    if (!m) return null;
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    return isNaN(d.getTime()) ? null : d;
  }
  function todayKey() { return keyOf(new Date()); }
  function daysBetween(aKey, bKey) {
    var a = parseKey(aKey), b = parseKey(bKey);
    return (a && b) ? Math.round((b.getTime() - a.getTime()) / 86400000) : 0;
  }
  var MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  function fmtDate(key) { var d = parseKey(key); return d ? d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() : ''; }
  function fmtDateShort(key) { var d = parseKey(key); return d ? d.getDate() + ' ' + MONTHS[d.getMonth()] : ''; }
  function fmtDateHuman(key) {
    if (key === todayKey()) return 'النهارده';
    if (key === keyOf(new Date(Date.now() - 86400000))) return 'امبارح';
    var d = parseKey(key); if (!d) return '';
    return d.getFullYear() === new Date().getFullYear() ? fmtDateShort(key) : fmtDate(key);
  }
  function monthStart(key) { var d = parseKey(key) || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-01'; }
  function monthEnd(key) { var d = parseKey(key) || new Date(); var e = new Date(d.getFullYear(), d.getMonth() + 1, 0); return keyOf(e); }
  function monthLabel(key) { var d = parseKey(key) || new Date(); return MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
  function addMonths(key, n) { var d = parseKey(key) || new Date(); return keyOf(new Date(d.getFullYear(), d.getMonth() + n, 1)); }

  function uid() {
    return 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /* ---------------- الحسابات ---------------- */
  function entriesOf(db, partyId) {
    return (db.entries || []).filter(function (e) { return e.partyId === partyId; })
      .sort(function (a, b) { return a.date === b.date ? (a.createdAt || 0) - (b.createdAt || 0) : (a.date < b.date ? -1 : 1); });
  }
  function balanceOf(db, partyId) {
    return entriesOf(db, partyId).reduce(function (s, e) { return s + (e.kind === 'charge' ? e.amount : -e.amount); }, 0);
  }
  // تقسيم الرصيد: المتأخر (أقدم من agingDays) والباقي
  function agingOf(db, partyId, today, agingDays) {
    today = today || todayKey();
    agingDays = agingDays == null ? 30 : agingDays;
    var list = entriesOf(db, partyId);
    var paid = list.reduce(function (s, e) { return e.kind === 'payment' ? s + e.amount : s; }, 0);
    var overdue = 0, current = 0;
    list.forEach(function (e) {
      if (e.kind !== 'charge') return;
      var left = e.amount;
      if (paid > 0) { var use = Math.min(paid, left); paid -= use; left -= use; }
      if (left <= 0) return;
      if (daysBetween(e.date, today) > agingDays) overdue += left; else current += left;
    });
    return { overdue: overdue, current: current, total: overdue + current };
  }
  function partyRow(db, p, today, agingDays) {
    var list = entriesOf(db, p.id);
    var ag = agingOf(db, p.id, today, agingDays);
    return {
      party: p,
      balance: ag.total,
      overdue: ag.overdue,
      current: ag.current,
      lastDate: list.length ? list[list.length - 1].date : '',
      count: list.length
    };
  }
  function partyRows(db, opts) {
    opts = opts || {};
    var today = opts.today || todayKey();
    var agingDays = opts.agingDays == null ? ((db.settings && db.settings.agingDays) || 30) : opts.agingDays;
    var q = (opts.query || '').trim();
    var rows = (db.parties || []).filter(function (p) {
      if (opts.type && p.type !== opts.type) return false;
      if (opts.includeArchived ? false : p.archived) return false;
      if (!q) return true;
      return normAr(p.name).indexOf(normAr(q)) > -1 || (p.phone || '').indexOf(toLatinDigits(q)) > -1;
    }).map(function (p) { return partyRow(db, p, today, agingDays); });
    var sort = opts.sort || 'balance';
    rows.sort(function (a, b) {
      if (sort === 'name') return (a.party.name || '').localeCompare(b.party.name || '', 'ar');
      if (sort === 'recent') return (b.lastDate || '').localeCompare(a.lastDate || '');
      if (b.balance !== a.balance) return b.balance - a.balance;
      return (a.party.name || '').localeCompare(b.party.name || '', 'ar');
    });
    return rows;
  }
  function statement(db, partyId) {
    var rows = [], run = 0;
    entriesOf(db, partyId).forEach(function (e) {
      run += (e.kind === 'charge' ? e.amount : -e.amount);
      rows.push({ entry: e, running: run });
    });
    return rows;
  }
  function stats(db, today) {
    today = today || todayKey();
    var agingDays = (db.settings && db.settings.agingDays) || 30;
    var s = {
      customersDebt: 0, customersOverdue: 0, suppliersDebt: 0, suppliersOverdue: 0,
      debtorsCount: 0, creditorsCount: 0, todayCharges: 0, todayPayments: 0,
      monthCharges: 0, monthPayments: 0, monthStart: monthStart(today), monthEnd: monthEnd(today), parties: 0
    };
    (db.parties || []).forEach(function (p) {
      if (p.archived) return;
      s.parties++;
      var ag = agingOf(db, p.id, today, agingDays);
      if (p.type === 'supplier') {
        if (ag.total > 0) { s.suppliersDebt += ag.total; s.creditorsCount++; }
        s.suppliersOverdue += ag.overdue;
      } else {
        if (ag.total > 0) { s.customersDebt += ag.total; s.debtorsCount++; }
        s.customersOverdue += ag.overdue;
      }
    });
    (db.entries || []).forEach(function (e) {
      if (e.date === today) { if (e.kind === 'charge') s.todayCharges += e.amount; else s.todayPayments += e.amount; }
      if (e.date >= s.monthStart && e.date <= s.monthEnd) {
        if (e.kind === 'charge') s.monthCharges += e.amount; else s.monthPayments += e.amount;
      }
    });
    s.net = s.customersDebt - s.suppliersDebt;
    return s;
  }
  function emptyDb() {
    return { version: 1, shop: { name: '', phone: '' }, parties: [], entries: [], settings: { agingDays: 30 } };
  }
  function validateImport(obj) {
    if (!obj || typeof obj !== 'object') return { ok: false, error: 'الملف مش مفهوم' };
    if (!Array.isArray(obj.parties) || !Array.isArray(obj.entries)) return { ok: false, error: 'الملف ناقص بيانات' };
    var bad = obj.entries.some(function (e) {
      return !e || typeof e.partyId !== 'string' || (e.kind !== 'charge' && e.kind !== 'payment') || !(e.amount > 0) || !parseKey(e.date);
    });
    if (bad) return { ok: false, error: 'في عمليات بايظة في الملف' };
    return { ok: true, db: obj };
  }

  return {
    toLatinDigits: toLatinDigits, parseAmount: parseAmount, fmtMoney: fmtMoney, moneyInput: moneyInput,
    normAr: normAr, normalizePhone: normalizePhone, waLink: waLink, reminderText: reminderText, receiptText: receiptText,
    keyOf: keyOf, parseKey: parseKey, todayKey: todayKey, daysBetween: daysBetween, fmtDate: fmtDate,
    fmtDateShort: fmtDateShort, fmtDateHuman: fmtDateHuman, monthStart: monthStart, monthEnd: monthEnd,
    monthLabel: monthLabel, addMonths: addMonths, uid: uid, entriesOf: entriesOf, balanceOf: balanceOf,
    agingOf: agingOf, partyRow: partyRow, partyRows: partyRows, statement: statement, stats: stats,
    emptyDb: emptyDb, validateImport: validateImport
  };
});
