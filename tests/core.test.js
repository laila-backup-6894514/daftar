const assert = require('assert');
const C = require('../core.js');
let n = 0, fails = 0;
function t(name, fn) { n++; try { fn(); } catch (e) { fails++; console.log('FAIL: ' + name + ' -> ' + e.message); } }
function eq(a, b, m) { assert.deepStrictEqual(a, b, m); }

// ---- المبالغ ----
t('parseAmount رقم عادي', () => eq(C.parseAmount('12.5'), 1250));
t('parseAmount صحيح', () => eq(C.parseAmount('100'), 10000));
t('parseAmount أرقام عربية', () => eq(C.parseAmount('١٢٥٠'), 125000));
t('parseAmount فاصلة ألاف', () => eq(C.parseAmount('1,250.50'), 125050));
t('parseAmount مسافات', () => eq(C.parseAmount(' 75 '), 7500));
t('parseAmount صفر مرفوض', () => eq(C.parseAmount('0'), null));
t('parseAmount فاضي مرفوض', () => eq(C.parseAmount(''), null));
t('parseAmount كلام مرفوض', () => eq(C.parseAmount('مية جنيه'), null));
t('parseAmount نقطتين مرفوض', () => eq(C.parseAmount('1.2.3'), null));
t('parseAmount كسر', () => eq(C.parseAmount('0.05'), 5));
t('fmtMoney ألاف', () => eq(C.fmtMoney(125050), '1,250.50'));
t('fmtMoney صحيح', () => eq(C.fmtMoney(125000), '1,250'));
t('fmtMoney قروش', () => eq(C.fmtMoney(5), '0.05'));
t('fmtMoney سالب', () => eq(C.fmtMoney(-30000), '-300'));
t('fmtMoney صفر', () => eq(C.fmtMoney(0), '0'));
t('moneyInput رجوع', () => eq(C.moneyInput(125050), '1250.50'));

// ---- التليفون ----
t('phone محلي ١١ رقم', () => eq(C.normalizePhone('01012345678'), '201012345678'));
t('phone بعلامة زائد ومسافات', () => eq(C.normalizePhone('+20 101 234 5678'), '201012345678'));
t('phone دولي 00', () => eq(C.normalizePhone('00201012345678'), '201012345678'));
t('phone بدون صفر', () => eq(C.normalizePhone('1012345678'), '201012345678'));
t('phone أرقام عربية', () => eq(C.normalizePhone('٠١٠١٢٣٤٥٦٧٨'), '201012345678'));
t('phone فاضي', () => eq(C.normalizePhone(''), ''));
t('waLink ترميز', () => eq(C.waLink('01012345678', 'a b'), 'https://wa.me/201012345678?text=a%20b'));

// ---- الرسائل ----
t('تذكير عميل فيه الرصيد', () => {
  const s = C.reminderText({ shopName: 'محل النور', partyName: 'أحمد', amount: 15050 });
  assert.ok(s.includes('أحمد') && s.includes('150.50') && s.includes('محل النور'), s);
});
t('تذكير مورد بيقول علينا', () => {
  const s = C.reminderText({ shopName: 'محل', partyName: 'شركة', amount: 50000, isSupplier: true });
  assert.ok(s.includes('علينا لك') && s.includes('500'), s);
});
t('تذكير بالمبلغ المتأخر', () => {
  const s = C.reminderText({ shopName: 'م', partyName: 'س', amount: 30000, overdue: 10000 });
  assert.ok(s.includes('100') && s.includes('عدّت'), s);
});
t('سند تحصيل', () => {
  const s = C.receiptText({ shopName: 'محل', no: 7, date: '2026-12-19', partyName: 'أحمد', amount: 10000, balance: 15050 });
  assert.ok(s.includes('رقم 7') && s.includes('100') && s.includes('150.50') && s.includes('أحمد'), s);
});

// ---- التواريخ ----
t('keyOf', () => eq(C.keyOf(new Date(2026, 11, 19)), '2026-12-19'));
t('parseKey غلط', () => eq(C.parseKey('19-12-2026'), null));
t('daysBetween', () => eq(C.daysBetween('2026-11-01', '2026-12-01'), 30));
t('daysBetween عكسي', () => eq(C.daysBetween('2026-12-01', '2026-11-01'), -30));
t('monthStart', () => eq(C.monthStart('2026-12-19'), '2026-12-01'));
t('monthEnd', () => eq(C.monthEnd('2026-02-10'), '2026-02-28'));
t('monthEnd كبيسة', () => eq(C.monthEnd('2028-02-10'), '2028-02-29'));
t('addMonths عبر السنة', () => eq(C.addMonths('2026-12-05', 1), '2027-01-01'));
t('addMonths سالب', () => eq(C.addMonths('2026-01-05', -1), '2025-12-01'));
t('monthLabel', () => eq(C.monthLabel('2026-12-01'), 'ديسمبر 2026'));
t('fmtDate', () => eq(C.fmtDate('2026-12-19'), '19 ديسمبر 2026'));

// ---- قاعدة البيانات ----
function db() {
  return {
    version: 1, shop: { name: 'محل', phone: '' },
    settings: { agingDays: 30, receiptSeq: 1 },
    parties: [
      { id: 'p1', name: 'أحمد', phone: '01012345678', type: 'customer' },
      { id: 'p2', name: 'محمود', phone: '', type: 'customer' },
      { id: 'p3', name: 'شركة', phone: '', type: 'supplier' }
    ],
    entries: [
      { id: 'e1', partyId: 'p1', kind: 'charge', amount: 20000, date: '2026-10-01' },
      { id: 'e2', partyId: 'p1', kind: 'charge', amount: 10000, date: '2026-12-10' },
      { id: 'e3', partyId: 'p1', kind: 'payment', amount: 15000, date: '2026-12-15' },
      { id: 'e4', partyId: 'p3', kind: 'charge', amount: 50000, date: '2026-12-01' },
      { id: 'e5', partyId: 'p3', kind: 'payment', amount: 20000, date: '2026-12-05' }
    ]
  };
}
t('الرصيد = ديون - دفعات', () => eq(C.balanceOf(db(), 'p1'), 15000));
t('رصيد مورد', () => eq(C.balanceOf(db(), 'p3'), 30000));
t('رصيد حساب فاضي', () => eq(C.balanceOf(db(), 'p2'), 0));
t('المتأخر بالدفع الأقدم أولًا', () => {
  const a = C.agingOf(db(), 'p1', '2026-12-19', 30);
  eq(a.overdue, 5000); eq(a.current, 10000); eq(a.total, 15000);
});
t('المتأخر صفر لو الدفع غطى القديم', () => {
  const d = db();
  d.entries = [{ id: 'a', partyId: 'p1', kind: 'charge', amount: 10000, date: '2026-10-01' },
               { id: 'b', partyId: 'p1', kind: 'payment', amount: 10000, date: '2026-12-01' },
               { id: 'c', partyId: 'p1', kind: 'charge', amount: 3000, date: '2026-12-18' }];
  const a = C.agingOf(d, 'p1', '2026-12-19', 30);
  eq(a.overdue, 0); eq(a.current, 3000);
});
t('كشف الحساب تراكمي', () => {
  const s = C.statement(db(), 'p1');
  eq(s.map(r => r.running), [20000, 30000, 15000]);
});
t('ترتيب القائمة بالأكبر', () => {
  const rows = C.partyRows(db(), { type: 'customer', today: '2026-12-19' });
  eq(rows.map(r => r.party.id), ['p1', 'p2']);
});
t('بحث بالاسم', () => {
  const rows = C.partyRows(db(), { type: 'customer', query: 'أحم', today: '2026-12-19' });
  eq(rows.length, 1); eq(rows[0].party.id, 'p1');
});
t('بحث بالتليفون', () => {
  const rows = C.partyRows(db(), { type: 'customer', query: '0101', today: '2026-12-19' });
  eq(rows.length, 1); eq(rows[0].party.id, 'p1');
});
t('فلترة الموردين', () => {
  const rows = C.partyRows(db(), { type: 'supplier', today: '2026-12-19' });
  eq(rows.length, 1); eq(rows[0].party.id, 'p3');
});
t('الإجماليات', () => {
  const s = C.stats(db(), '2026-12-19');
  eq(s.customersDebt, 15000); eq(s.suppliersDebt, 30000);
  eq(s.customersOverdue, 5000); eq(s.debtorsCount, 1); eq(s.creditorsCount, 1);
  eq(s.net, -15000); eq(s.parties, 3);
});
t('إجمالي الشهر واليوم', () => {
  const s = C.stats(db(), '2026-12-19');
  eq(s.monthCharges, 10000 + 50000);
  eq(s.monthPayments, 15000 + 20000);
  eq(s.todayCharges, 0); eq(s.todayPayments, 0);
});
t('validateImport ملف سليم', () => eq(C.validateImport(db()).ok, true));
t('validateImport ملف ناقص', () => eq(C.validateImport({ parties: [] }).ok, false));
t('validateImport حركة بايظة', () => {
  const d = db(); d.entries[0].amount = -5;
  eq(C.validateImport(d).ok, false);
});
t('emptyDb جاهزة', () => {
  const d = C.emptyDb();
  eq(Array.isArray(d.parties) && Array.isArray(d.entries), true);
  eq(d.settings.agingDays, 30);
});
t('uid مختلف كل مرة', () => assert.notStrictEqual(C.uid(), C.uid()));

console.log(fails === 0 ? `كل الاختبارات نجحت: ${n}` : `فشل ${fails} من ${n}`);
process.exit(fails === 0 ? 0 : 1);
