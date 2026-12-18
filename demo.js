/* demo.js — بيانات تجريبية لدفتر الديون (واضحة وموسومة، وتتمسح بزرار) */
(function (root) {
  'use strict';
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  var FIRST = ['أحمد','محمود','مصطفى','سيد','إبراهيم','عبدالله','خالد','طارق','حسن','حسين','رمضان','صابر','فتحي','مجدي','شعبان','علاء','عمرو','كريم','وليد','ياسر','هشام','سامي','ناصر','أيمن','سعيد','فاطمة','منى','هبة','شيماء','سعاد','نادية','سمية','أمينة','زينب','رحاب','إيمان','دعاء','مي','سارة','نورا'];
  var FAM = ['عبد الرحمن','السيد','الشريف','مصطفى','حسنين','الجندي','الشرقاوي','عبد العال','السقا','بدوي','الشامي','الزناتي','عوض','سليمان','النجار','الحداد','الطحان','الخولي','الجمل','فهمي','شلبي','منصور','زيدان','قنديل','الدسوقي','عبد الحميد','الغزالي','مرسي','سالم','الشاذلي'];
  var GOODS = ['رز','سكر','زيت','شاي','مكرونة','صلصة','صابون','مسحوق غسيل','سلك مواعين','كلور','مناديل','سجائر','لبن','جبنة','تونة','عصير','مياه','بسكويت','شيبسي','ملح'];
  var SUPPLIERS = ['شركة النيل للتوزيع','مخازن الدلتا','توزيع الشرق','شركة الأمانة','موردين المحلة','شركة السلام','توزيع المنوفية','مخزن أبو زيد','شركة الوفاء','توزيع الوسط'];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }
  function uid(i) { return 'demo-' + i; }

  function build() {
    var r = rng(20261219);
    var parties = [], entries = [], n = 0, eid = 0;
    var today = new Date();
    var todayK = dayKey(today);
    function dateAgo(days) { var d = new Date(today.getTime() - days * 86400000); return dayKey(d); }
    function money(min, max) { return Math.round((min + r() * (max - min)) / 5) * 500; } // مضاعفات 5 جنيه

    // 22 مورد
    for (var s = 0; s < 22; s++) {
      var sname = SUPPLIERS[s % SUPPLIERS.length] + (s >= SUPPLIERS.length ? ' ' + (s + 1) : '');
      parties.push({ id: uid('s' + s), name: sname, phone: '010' + Math.floor(10000000 + r() * 89999999), note: '', type: 'supplier', createdAt: Date.now(), archived: false, demo: true });
    }
    // 78 عميل
    var used = {};
    for (var c = 0; c < 78; c++) {
      var nm = pick(r, FIRST) + ' ' + pick(r, FAM);
      var tries = 0;
      while (used[nm] && tries++ < 20) nm = pick(r, FIRST) + ' ' + pick(r, FAM);
      used[nm] = 1;
      parties.push({ id: uid('c' + c), name: nm, phone: r() < 0.82 ? '01' + (r() < 0.5 ? '0' : '1') + Math.floor(10000000 + r() * 89999999) : '', note: '', type: 'customer', createdAt: Date.now(), archived: false, demo: true });
    }

    parties.forEach(function (p, idx) {
      var isSup = p.type === 'supplier';
      var profile = r();
      // 12% من الحسابات لسه فاضية (عميل جديد)
      if (profile < 0.12) return;
      var count = 2 + Math.floor(r() * 5);
      var total = 0, rows = [];
      for (var i = 0; i < count; i++) {
        var ago = Math.floor(r() * 170);
        var amt = money(isSup ? 300 : 40, isSup ? 3000 : 900);
        rows.push({ days: ago, amt: amt, note: r() < 0.45 ? pick(r, GOODS) : '' });
        total += amt;
      }
      rows.sort(function (a, b) { return b.days - a.days; });
      var paidRatio = profile < 0.42 ? 1 : profile < 0.75 ? (0.2 + r() * 0.6) : (r() * 0.2);
      var toPay = Math.round(total * paidRatio / 500) * 500;
      var payCount = toPay > 0 ? 1 + Math.floor(r() * 3) : 0;
      rows.forEach(function (row) {
        entries.push({ id: 'de' + (eid++), partyId: p.id, kind: 'charge', amount: row.amt, date: dateAgo(row.days), note: row.note, createdAt: Date.now(), demo: true });
      });
      for (var k = 0; k < payCount; k++) {
        var amt2 = Math.round(toPay / payCount / 500) * 500;
        if (amt2 <= 0) continue;
        entries.push({ id: 'de' + (eid++), partyId: p.id, kind: 'payment', amount: amt2, date: dateAgo(Math.max(0, Math.floor(r() * 60))), note: '', createdAt: Date.now(), no: ++n, demo: true });
      }
    });
    return { parties: parties, entries: entries };
  }
  root.Demo = { build: build };
})(typeof window !== 'undefined' ? window : this);
