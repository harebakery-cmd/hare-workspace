/*
 * 스케줄 — 점포·공장별 월간 근무/휴무표
 * ------------------------------------------------------------
 * 2단계 흐름:
 *   1) #/schedule                       → 점포·공장 카드 목록 (월 이동 · 제출 상태 · 등록 인원 · 기준 휴무)
 *   2) #/schedule?store=..&month=YYYY-MM → 해당 점포 월간 근무/휴무표 (빠른 작성 · CSV · 인쇄 · 제출)
 *
 *  - 기본 휴무 공식: 월 8회 (점포·공장마다 월 기준 휴무를 1~31회 범위에서 조정, 기본 8)
 *  - 셀 입력: 빈칸(근무, 기본) / 휴(정기 휴무 — 월 기준 차감) / 연(연차) / 반(반차 0.5) / 결(결근·기타) / 특(특근·대체)
 *      · 브러시 모드: 팔레트에서 상태를 고른 뒤 셀을 누르면 바로 찍힘
 *      · 순환 모드  : 셀을 누를 때마다 근무 → 휴 → 연 → 반 → 결 → 특 순서로 순환
 *
 *  - 저장: 운영 DB(Firebase)에 검증된 schedule 경로·쓰기 규칙이 없고(읽기 401)
 *          이번 작업에서는 운영 DB에 쓰지 않습니다. 미리보기 localStorage('hare-ws-schedule-v2')에
 *          자동 저장하며 화면에 '미리보기 · 이 기기 저장' 배지를 표시합니다.
 *  - 저장 어댑터(adapter)를 분리해 두었습니다:
 *      · createLocalAdapter()    → localStorage (현재 기본)
 *      · createFirebaseAdapter() → 향후 hareharePortal/shared/schedules/{YYYY-MM}/{storeId} 경로로
 *                                  그대로 이관 가능 (현재는 호출하지 않음 / DB 쓰기 0건)
 *    월별 점포 레코드 한 덩어리(employees · target · cells · status · submittedAt/By · updatedAt)가
 *    Firebase 이관 시 그대로 {YYYY-MM}/{storeId} 문서가 됩니다.
 *    새 달을 열면 직전 달 명단·기준 휴무를 승계하고 셀은 비어 있는 상태로 시작합니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var cfg = WS.config;
  var store = WS.store;
  var auth = WS.auth || null;
  var esc = util.esc;

  /* ---------- 1) 상수 ---------- */

  var STORAGE_KEY = 'hare-ws-schedule-v2';
  var FUTURE_BASE_PATH = (cfg && cfg.paths && cfg.paths.schedules) || 'hareharePortal/shared/schedules';
  var PREVIEW_LABEL = '미리보기 · 이 기기 저장';
  var DEFAULT_TARGET = 8;
  var TARGET_MIN = 1;
  var TARGET_MAX = 31;
  var MAX_NAME_LEN = 40;
  var MAX_ROLE_LEN = 30;
  var MAX_MEMO_LEN = 80;
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];

  var MARKS = {
    off: { code: 'off', symbol: '휴', name: '휴무', desc: '정기 휴무 · 월 기준 차감', dayWeight: 1, annualHalf: 0 },
    annual: { code: 'annual', symbol: '연', name: '연차', desc: '연차', dayWeight: 1, annualHalf: 1 },
    half: { code: 'half', symbol: '반', name: '반차', desc: '반차 · 0.5일', dayWeight: 0.5, annualHalf: 0.5 },
    absent: { code: 'absent', symbol: '결', name: '결근', desc: '결근·기타', dayWeight: 1, annualHalf: 0 },
    special: { code: 'special', symbol: '특', name: '특근', desc: '특근·대체', dayWeight: 0, annualHalf: 0 }
  };
  var MARK_CODES = ['off', 'annual', 'half', 'absent', 'special'];
  var CYCLE_ORDER = ['', 'off', 'annual', 'half', 'absent', 'special'];

  /* 처음 미리보기에 들어가는 샘플 직원 명단 (sample:true 로 표시 · 이름 수정/삭제 가능) */
  var SEED_ROSTERS = {
    dunsan: [['김서연', '매니저'], ['박지훈', '파트'], ['이수민', '파트'], ['최현우', '파트'], ['정예진', '파트']],
    galleria: [['윤채원', '매니저'], ['강민재', '파트'], ['한지우', '파트'], ['오세린', '파트']],
    doan: [['신도윤', '매니저'], ['임하은', '파트'], ['서준호', '파트'], ['권나연', '파트']],
    yuseong: [['황시우', '매니저'], ['안유진', '파트'], ['송지민', '파트'], ['문태양', '파트']],
    kundae: [['장서아', '매니저'], ['배현준', '파트'], ['노아린', '파트'], ['조성민', '파트']],
    dungok: [['배지호', '매니저'], ['백수아', '파트'], ['허준영', '파트'], ['남예은', '파트']],
    factory1: [['송민석', '팀장'], ['이다은', '파트'], ['김태윤', '파트'], ['정하린', '파트']],
    factory2: [['유재현', '팀장'], ['최보람', '파트'], ['강하늘', '파트'], ['윤소율', '파트']]
  };

  var empSeq = 0;

  /* ---------- 2) 순수 도우미 (DOM 없이 동작 — QuickJS 테스트 가능) ---------- */

  function trimStr(value) {
    return String(value === null || value === undefined ? '' : value).replace(/^\s+|\s+$/g, '');
  }

  function isValidMonth(ym) {
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(ym || ''));
  }

  function clampTarget(value) {
    var n = Number(value);
    if (!isFinite(n)) return DEFAULT_TARGET;
    n = Math.round(n);
    if (n < TARGET_MIN) return TARGET_MIN;
    if (n > TARGET_MAX) return TARGET_MAX;
    return n;
  }

  function normalizeCode(code) {
    return MARKS[code] ? code : '';
  }

  function weekdayOf(monthKey, day) {
    var d = Number(day);
    if (!(d >= 1 && d <= 31)) return 0;
    return (util.firstWeekday(monthKey) + d - 1) % 7;
  }

  function formatDays(n) {
    var v = Math.round(Number(n) * 10) / 10;
    if (!isFinite(v)) v = 0;
    return String(v);
  }

  function targetsFromConfig() {
    if (cfg && Array.isArray(cfg.scheduleTargets) && cfg.scheduleTargets.length) return cfg.scheduleTargets;
    var list = [];
    ((cfg && cfg.stores) || []).forEach(function (s) { list.push({ id: s.id, name: s.name, kind: 'store' }); });
    ((cfg && cfg.factories) || []).forEach(function (f) { list.push({ id: f.id, name: f.name, kind: 'factory' }); });
    return list;
  }

  function findTarget(targets, id) {
    for (var i = 0; i < (targets || []).length; i++) {
      if (targets[i].id === id) return targets[i];
    }
    return null;
  }

  function accountLabel(account) {
    if (!account) return '이 기기 사용자';
    return String(account.displayName || account.name || account.id || '사용자');
  }

  function submittedByLabel(record) {
    var b = record && record.submittedBy;
    if (!b) return '';
    if (typeof b === 'string') return b;
    return String(b.name || b.id || '');
  }

  /* ---------- 3) 데이터 모델 · 정규화 ---------- */

  function emptyData() {
    return { version: 2, updatedAt: null, months: {} };
  }

  function seedEmployees(targetId) {
    var roster = SEED_ROSTERS[targetId] || [['직원 1', '파트'], ['직원 2', '파트'], ['직원 3', '파트']];
    return roster.map(function (row, i) {
      return { id: 'e-' + targetId + '-' + (i + 1), name: row[0], role: row[1] || '', memo: '', sample: true };
    });
  }

  function normalizeRecord(raw) {
    var r = raw && typeof raw === 'object' ? raw : {};
    var rawEmps = Array.isArray(r.employees) ? r.employees : [];
    var employees = [];
    rawEmps.forEach(function (e, i) {
      if (!e || typeof e !== 'object') return;
      var name = trimStr(e.name).slice(0, MAX_NAME_LEN);
      if (!name) return;
      employees.push({
        id: String(e.id || ('e-' + (i + 1))),
        name: name,
        role: trimStr(e.role).slice(0, MAX_ROLE_LEN),
        memo: trimStr(e.memo).slice(0, MAX_MEMO_LEN),
        sample: e.sample === true
      });
    });
    var ids = {};
    employees.forEach(function (e) { ids[e.id] = true; });
    var cells = {};
    if (r.cells && typeof r.cells === 'object') {
      Object.keys(r.cells).forEach(function (eid) {
        if (!ids[eid]) return;
        var daysMap = r.cells[eid];
        if (!daysMap || typeof daysMap !== 'object') return;
        var clean = {};
        Object.keys(daysMap).forEach(function (dayKey) {
          var day = parseInt(dayKey, 10);
          if (!(day >= 1 && day <= 31)) return;
          var code = normalizeCode(daysMap[dayKey]);
          if (code) clean[String(day)] = code;
        });
        if (Object.keys(clean).length) cells[eid] = clean;
      });
    }
    var submitted = r.status === 'submitted';
    var by = null;
    if (submitted && r.submittedBy && typeof r.submittedBy === 'object') {
      by = { id: String(r.submittedBy.id || ''), name: String(r.submittedBy.name || '') };
    } else if (submitted && typeof r.submittedBy === 'string') {
      by = { id: '', name: r.submittedBy };
    }
    return {
      target: clampTarget(r.target),
      employees: employees,
      cells: cells,
      status: submitted ? 'submitted' : 'draft',
      submittedAt: submitted ? (r.submittedAt || null) : null,
      submittedBy: submitted ? by : null,
      updatedAt: r.updatedAt || null
    };
  }

  function normalizeData(raw) {
    if (!raw || typeof raw !== 'object') return emptyData();
    var monthsIn = raw.months && typeof raw.months === 'object' ? raw.months : {};
    var out = emptyData();
    out.updatedAt = raw.updatedAt || null;
    Object.keys(monthsIn).forEach(function (mk) {
      if (!isValidMonth(mk)) return;
      var bucket = monthsIn[mk];
      if (!bucket || typeof bucket !== 'object') return;
      var nb = {};
      Object.keys(bucket).forEach(function (sid) {
        var rec = bucket[sid];
        if (!rec || typeof rec !== 'object') return;
        nb[sid] = normalizeRecord(rec);
      });
      out.months[mk] = nb;
    });
    return out;
  }

  /* 직전 달(가장 가까운 이전 달)의 명단·기준 휴무를 승계해 새 달 레코드를 만듭니다. 셀은 비어 있음. */
  function newMonthRecord(data, monthKey, target) {
    var prev = null;
    var keys = Object.keys((data && data.months) || {}).filter(function (k) { return k < monthKey; }).sort();
    for (var i = keys.length - 1; i >= 0; i--) {
      var bucket = data.months[keys[i]];
      if (bucket && bucket[target.id]) { prev = bucket[target.id]; break; }
    }
    var employees;
    var targetValue;
    if (prev) {
      employees = (prev.employees || []).map(function (e) {
        return { id: e.id, name: e.name, role: e.role || '', memo: e.memo || '', sample: e.sample === true };
      });
      targetValue = clampTarget(prev.target);
    } else {
      employees = seedEmployees(target.id);
      targetValue = DEFAULT_TARGET;
    }
    return {
      target: targetValue,
      employees: employees,
      cells: {},
      status: 'draft',
      submittedAt: null,
      submittedBy: null,
      updatedAt: new Date().toISOString()
    };
  }

  /* 해당 월의 모든 대상 레코드가 있는지 보장하고, 새로 만든 대상 id 목록을 반환 */
  function ensureMonth(data, monthKey, targets) {
    if (!data.months || typeof data.months !== 'object') data.months = {};
    var bucket = data.months[monthKey];
    if (!bucket) bucket = data.months[monthKey] = {};
    var created = [];
    (targets || []).forEach(function (t) {
      if (!bucket[t.id]) {
        bucket[t.id] = newMonthRecord(data, monthKey, t);
        created.push(t.id);
      }
    });
    return created;
  }

  /* ---------- 4) 직원 · 셀 조작 ---------- */

  function newEmployeeId(record) {
    var existing = {};
    (record.employees || []).forEach(function (e) { existing[e.id] = true; });
    var id;
    do {
      empSeq += 1;
      id = 'e-' + Date.now().toString(36) + '-' + empSeq;
    } while (existing[id]);
    return id;
  }

  function addEmployee(record, input) {
    var p = input || {};
    var name = trimStr(p.name).slice(0, MAX_NAME_LEN);
    if (!name) return { ok: false, error: '직원 이름을 입력하세요.' };
    var emp = {
      id: newEmployeeId(record),
      name: name,
      role: trimStr(p.role).slice(0, MAX_ROLE_LEN),
      memo: trimStr(p.memo).slice(0, MAX_MEMO_LEN),
      sample: false
    };
    if (!Array.isArray(record.employees)) record.employees = [];
    record.employees.push(emp);
    return { ok: true, employee: emp };
  }

  function updateEmployee(record, empId, input) {
    var p = input || {};
    var emp = null;
    (record.employees || []).forEach(function (e) { if (e.id === empId) emp = e; });
    if (!emp) return '직원을 찾을 수 없습니다.';
    var name = trimStr(p.name).slice(0, MAX_NAME_LEN);
    if (!name) return '직원 이름을 입력하세요.';
    emp.name = name;
    emp.role = trimStr(p.role).slice(0, MAX_ROLE_LEN);
    emp.memo = trimStr(p.memo).slice(0, MAX_MEMO_LEN);
    emp.sample = false;
    return '';
  }

  function removeEmployee(record, empId) {
    var before = (record.employees || []).length;
    record.employees = (record.employees || []).filter(function (e) { return e.id !== empId; });
    if (record.cells && record.cells[empId]) delete record.cells[empId];
    return record.employees.length !== before;
  }

  function cellValue(record, empId, day) {
    var c = record && record.cells && record.cells[empId];
    if (!c) return '';
    return normalizeCode(c[String(day)]);
  }

  function setCell(record, empId, day, code) {
    var d = Number(day);
    if (!(d >= 1 && d <= 31)) return '';
    if (!record.cells || typeof record.cells !== 'object') record.cells = {};
    var next = normalizeCode(code);
    var empCells = record.cells[empId] || {};
    if (next) empCells[String(d)] = next;
    else delete empCells[String(d)];
    if (Object.keys(empCells).length) record.cells[empId] = empCells;
    else delete record.cells[empId];
    return next;
  }

  /* 셀 클릭 시 다음 값: 순환 모드면 빈칸→휴→연→반→결→특→빈칸, 브러시 모드면 선택한 값을 그대로 찍음 */
  function nextCellValue(current, brush) {
    if (brush === 'cycle') {
      var idx = CYCLE_ORDER.indexOf(normalizeCode(current));
      if (idx < 0) idx = 0;
      return CYCLE_ORDER[(idx + 1) % CYCLE_ORDER.length];
    }
    if (brush === 'blank') return '';
    return normalizeCode(brush) || 'off';
  }

  /* ---------- 5) 계산 (요약 · 일별 휴무 인원 · 상태 · CSV) ---------- */

  function computeRowSummary(record, empId) {
    var s = { off: 0, annual: 0, half: 0, absent: 0, special: 0, annualHalf: 0, target: clampTarget(record.target), diff: 0, state: 'even', label: '충족' };
    var c = (record.cells && record.cells[empId]) || {};
    Object.keys(c).forEach(function (dayKey) {
      var m = MARKS[c[dayKey]];
      if (!m) return;
      s[m.code] += 1;
      if (m.annualHalf) s.annualHalf += m.annualHalf;
    });
    s.diff = s.target - s.off;
    if (s.off > s.target) { s.state = 'over'; s.label = '초과 ' + (s.off - s.target); }
    else if (s.off < s.target) { s.state = 'under'; s.label = '부족 ' + (s.target - s.off); }
    else { s.state = 'even'; s.label = '충족'; }
    return s;
  }

  function dayOffBreakdown(record, day) {
    var b = { off: 0, annual: 0, half: 0, absent: 0, special: 0, total: 0 };
    (record.employees || []).forEach(function (emp) {
      var m = MARKS[cellValue(record, emp.id, day)];
      if (!m) return;
      b[m.code] += 1;
      b.total += m.dayWeight;
    });
    b.total = Math.round(b.total * 10) / 10;
    return b;
  }

  function computeDayOff(record, day) {
    return dayOffBreakdown(record, day).total;
  }

  function dayOffTitle(record, day) {
    var b = dayOffBreakdown(record, day);
    var parts = [];
    if (b.off) parts.push('휴 ' + b.off);
    if (b.annual) parts.push('연차 ' + b.annual);
    if (b.half) parts.push('반차 ' + b.half);
    if (b.absent) parts.push('결근 ' + b.absent);
    if (b.special) parts.push('특근 ' + b.special);
    return day + '일 휴무 ' + formatDays(b.total) + '명' + (parts.length ? ' (' + parts.join(' · ') + ')' : '');
  }

  function filledCellCount(record) {
    var n = 0;
    var c = (record && record.cells) || {};
    Object.keys(c).forEach(function (eid) {
      Object.keys(c[eid] || {}).forEach(function (dayKey) {
        if (normalizeCode(c[eid][dayKey])) n += 1;
      });
    });
    return n;
  }

  function totalOff(record) {
    var n = 0;
    (record.employees || []).forEach(function (emp) { n += computeRowSummary(record, emp.id).off; });
    return n;
  }

  function totalAnnualHalf(record) {
    var n = 0;
    (record.employees || []).forEach(function (emp) { n += computeRowSummary(record, emp.id).annualHalf; });
    return n;
  }

  /* 작성 전 / 작성 중 / 제출 완료 · 시각 */
  function statusInfo(record) {
    if (record && record.status === 'submitted') {
      var at = record.submittedAt ? util.formatDateTime(record.submittedAt) : '';
      return { key: 'submitted', label: '제출 완료' + (at ? ' · ' + at : '') };
    }
    if (record && filledCellCount(record) > 0) return { key: 'progress', label: '작성 중' };
    return { key: 'none', label: '작성 전' };
  }

  /* CSV 셀: 수식 인젝션 방어(=,+,-,@,탭,CR 로 시작하면 앞에 ' 붙임) + RFC4180 인용부호 처리 */
  function csvCell(value) {
    var s = String(value === null || value === undefined ? '' : value);
    if (/^[=+\-@\t\r]/.test(s) || /^\s+[=+\-@]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function csvFilename(targetDef, monthKey) {
    var storeName = targetDef && targetDef.name ? String(targetDef.name) : '점포';
    return ('스케줄_' + storeName + '_' + monthKey + '.csv').replace(/[\\/:*?"<>|]/g, '_');
  }

  function buildCsv(record, targetDef, monthKey) {
    var days = util.daysInMonth(monthKey);
    var lines = [];
    var st = statusInfo(record);
    lines.push(['스케줄', targetDef ? targetDef.name : '', monthKey].map(csvCell).join(','));
    lines.push(['월 기준 휴무', clampTarget(record.target) + '회', '제출 상태', st.label].map(csvCell).join(','));
    if (record.status === 'submitted') {
      lines.push(['제출자', submittedByLabel(record), '제출 시각', util.formatDateTime(record.submittedAt)].map(csvCell).join(','));
    }
    lines.push('');
    var head = ['직원', '직책', '메모'];
    for (var d = 1; d <= days; d++) head.push(d + '일(' + WEEK[weekdayOf(monthKey, d)] + ')');
    head.push('휴무(회)', '기준(회)', '연차·반차', '상태');
    lines.push(head.map(csvCell).join(','));
    (record.employees || []).forEach(function (emp) {
      var row = [emp.name, emp.role || '', emp.memo || ''];
      for (var day = 1; day <= days; day++) {
        var m = MARKS[cellValue(record, emp.id, day)];
        row.push(m ? m.symbol : '');
      }
      var s = computeRowSummary(record, emp.id);
      row.push(String(s.off), String(s.target), formatDays(s.annualHalf), s.label);
      lines.push(row.map(csvCell).join(','));
    });
    lines.push('');
    var foot = ['일별 휴무 인원', '', ''];
    for (var day2 = 1; day2 <= days; day2++) foot.push(formatDays(computeDayOff(record, day2)));
    foot.push('총 휴무', String(totalOff(record)) + '회', '연차·반차', formatDays(totalAnnualHalf(record)));
    lines.push(foot.map(csvCell).join(','));
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  /* ---------- 6) 저장 어댑터 (localStorage 미리보기 ↔ 향후 Firebase) ---------- */

  function createLocalAdapter() {
    var data = null;
    return {
      id: 'local',
      async: false,
      label: PREVIEW_LABEL,
      storageKey: STORAGE_KEY,
      subscribe: function (cb) {
        var raw = null;
        try { raw = localStorage.getItem(STORAGE_KEY); } catch (e) { raw = null; }
        if (raw) {
          try { data = normalizeData(JSON.parse(raw)); } catch (e2) { data = emptyData(); }
        } else {
          data = emptyData();
        }
        cb(data);
        return function () {};
      },
      saveMonth: function (monthKey, storeId, record) {
        if (!data) data = emptyData();
        if (!data.months[monthKey]) data.months[monthKey] = {};
        data.months[monthKey][storeId] = record;
        data.updatedAt = new Date().toISOString();
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
          return true;
        } catch (e) {
          return false;
        }
      }
    };
  }

  /*
   * 향후 Firebase 이관용 어댑터 — 현재는 사용하지 않습니다(운영 DB 쓰기 0건).
   * 경로: hareharePortal/shared/schedules/{YYYY-MM}/{storeId}
   *   1) 읽기:  store.onValue(FUTURE_BASE_PATH, function(raw){ cb(normalizeData({ months: raw })) })
   *   2) 저장:  store.set(FUTURE_BASE_PATH + '/' + monthKey + '/' + storeId, record)
   * 필요한 Realtime Database 규칙 초안은 README / 보고서 참고.
   */
  function createFirebaseAdapter() {
    return {
      id: 'firebase',
      async: true,
      label: 'Firebase 공유 저장',
      basePath: FUTURE_BASE_PATH,
      pathFor: function (monthKey, storeId) { return FUTURE_BASE_PATH + '/' + monthKey + '/' + storeId; },
      subscribe: function (cb, errCb) {
        if (!store || !store.onValue) {
          if (errCb) errCb(new Error('Firebase 저장소를 사용할 수 없습니다.'));
          return function () {};
        }
        return store.onValue(FUTURE_BASE_PATH, function (raw) {
          cb(normalizeData({ months: raw || {} }));
        }, errCb);
      },
      saveMonth: function (monthKey, storeId, record) {
        if (!store || !store.set) return false;
        return store.set(FUTURE_BASE_PATH + '/' + monthKey + '/' + storeId, record);
      }
    };
  }

  function createAdapter(mode) {
    return mode === 'firebase' ? createFirebaseAdapter() : createLocalAdapter();
  }

  /* ---------- 7) HTML 빌더 ---------- */

  function previewBadgeHtml() {
    return '<span class="badge badge-accent sched-preview-badge" title="운영 DB가 아닌 이 기기 브라우저(localStorage)에만 저장됩니다.">' + esc(PREVIEW_LABEL) + '</span>';
  }

  function statusBadgeHtml(record) {
    var st = statusInfo(record);
    var cls = st.key === 'submitted' ? 'badge badge-ok' : (st.key === 'progress' ? 'badge badge-warn' : 'badge');
    return '<span class="' + cls + ' sched-status" data-status="' + st.key + '">' + esc(st.label) + '</span>';
  }

  function monthNavHtml(monthKey, todayMonth, extraClass) {
    return '<div class="date-nav sched-month-nav' + (extraClass ? ' ' + extraClass : '') + '" role="group" aria-label="스케줄 월 이동">' +
      '<button type="button" class="icon-btn" data-action="month-prev" aria-label="이전 달" title="이전 달">‹</button>' +
      '<strong class="sched-month-label" data-sched-month-label>' + esc(util.formatMonthTitle(monthKey)) + '</strong>' +
      '<button type="button" class="icon-btn" data-action="month-next" aria-label="다음 달" title="다음 달">›</button>' +
      '<button type="button" class="btn btn-sm btn-ghost" data-action="month-today"' + (monthKey === todayMonth ? ' disabled' : '') + '>이번 달</button>' +
    '</div>';
  }

  function hubHtml(data, state, targets, todayStr) {
    var monthKey = state.month;
    var todayMonth = String(todayStr || util.todayKST()).slice(0, 7);
    var bucket = (data.months && data.months[monthKey]) || {};
    var cards = (targets || []).map(function (t) {
      var rec = bucket[t.id];
      var st = statusInfo(rec);
      var count = rec ? (rec.employees || []).length : 0;
      var target = rec ? clampTarget(rec.target) : DEFAULT_TARGET;
      var filled = rec ? filledCellCount(rec) : 0;
      var progress = filled > 0 ? ('휴무 입력 ' + filled + '칸') : '아직 입력 없음';
      var kindLabel = t.kind === 'factory' ? '공장' : '매장';
      return '<a class="sched-store-card sched-store-' + esc(t.kind || 'store') + '" href="#/schedule?store=' + encodeURIComponent(t.id) + '&month=' + monthKey + '" data-store="' + esc(t.id) + '" data-status="' + st.key + '">' +
        '<div class="sched-store-card-top">' +
          '<span class="sched-store-kind">' + kindLabel + '</span>' +
          statusBadgeHtml(rec) +
        '</div>' +
        '<h3 class="sched-store-name">' + esc(t.name) + '</h3>' +
        '<div class="sched-store-meta">' +
          '<span>등록 인원 <strong>' + count + '명</strong></span>' +
          '<span class="sched-meta-dot" aria-hidden="true">·</span>' +
          '<span>기준 휴무 <strong>월 ' + target + '회</strong></span>' +
        '</div>' +
        '<div class="sched-store-foot">' +
          '<span class="sched-store-progress">' + esc(progress) + '</span>' +
          '<span class="sched-store-go" aria-hidden="true">월간 표 보기 →</span>' +
        '</div>' +
      '</a>';
    }).join('');

    return '<div class="page-head sched-page-head">' +
        '<div>' +
          '<span class="eyebrow">SCHEDULE · SHIFT</span>' +
          '<h2>스케줄</h2>' +
          '<p>점포·공장을 선택해 월간 근무·휴무표를 작성하고 제출합니다. 같은 점포 직원들의 휴무·근무도 함께 보이며 기록·제출용으로 바로 작성할 수 있습니다.</p>' +
        '</div>' +
        '<div class="page-actions sched-page-actions">' + previewBadgeHtml() + '</div>' +
      '</div>' +
      '<section class="card sched-toolbar sched-no-print">' +
        '<div class="ws-toolbar">' +
          '<div class="ws-toolbar-group">' + monthNavHtml(monthKey, todayMonth) + '</div>' +
          '<div class="ws-toolbar-group"><span class="sched-save-note">변경 내용은 이 기기에 자동 저장됩니다.</span></div>' +
        '</div>' +
      '</section>' +
      '<div class="banner banner-info sched-preview-banner sched-no-print">' +
        '<span><strong>' + esc(PREVIEW_LABEL) + '</strong> — 운영 DB에 스케줄 저장 규칙이 아직 없어 이 브라우저(localStorage)에만 자동 저장됩니다. 운영 DB 저장 0건.</span>' +
      '</div>' +
      '<p class="hint sched-hub-hint">처음 화면에는 사용감을 위해 샘플 직원 명단이 들어 있습니다. 이름·직책은 각 점포에서 수정하거나 삭제할 수 있습니다. 점포 카드를 누르면 월간 표가 열립니다.</p>' +
      '<div class="sched-store-grid">' + cards + '</div>';
  }

  function paletteHtml(brush, locked) {
    var dis = locked ? ' disabled' : '';
    var items = [
      { brush: 'cycle', symbol: '↻', label: '순환', title: '셀을 누를 때마다 근무 → 휴 → 연 → 반 → 결 → 특 순서로 바뀝니다.' },
      { brush: 'blank', symbol: '', label: '근무(빈칸)', title: '빈칸(근무)으로 되돌립니다.' },
      { brush: 'off', symbol: '휴', label: '정기 휴무', title: '정기 휴무 — 월 기준 휴무 횟수에 차감됩니다.' },
      { brush: 'annual', symbol: '연', label: '연차', title: '연차 — 하루' },
      { brush: 'half', symbol: '반', label: '반차', title: '반차 — 0.5일' },
      { brush: 'absent', symbol: '결', label: '결근·기타', title: '결근·기타' },
      { brush: 'special', symbol: '특', label: '특근·대체', title: '특근·대체 — 휴무로 차감하지 않습니다.' }
    ];
    return items.map(function (it) {
      var active = brush === it.brush;
      var cls = 'sched-brush sched-brush-' + it.brush + (active ? ' is-active' : '');
      var sym = it.brush === 'cycle'
        ? '<span class="sched-sym sched-sym-cycle" aria-hidden="true">↻</span>'
        : (it.brush === 'blank'
          ? '<span class="sched-sym sched-sym-blank" aria-hidden="true"></span>'
          : '<span class="sched-sym sched-sym-' + it.brush + '" aria-hidden="true">' + esc(it.symbol) + '</span>');
      return '<button type="button" class="' + cls + '" data-action="brush" data-brush="' + it.brush + '" aria-pressed="' + (active ? 'true' : 'false') + '" title="' + esc(it.title) + '"' + dis + '>' +
        sym + '<span class="sched-brush-label">' + esc(it.label) + '</span></button>';
    }).join('');
  }

  function brushHint(brush) {
    if (brush === 'cycle') return '순환 모드 · 셀을 누를 때마다 근무 → 휴 → 연 → 반 → 결 → 특 순서로 바뀝니다.';
    if (brush === 'blank') return '근무(빈칸) 모드 · 셀을 누르면 근무로 되돌립니다.';
    if (brush === 'off') return '정기 휴무 모드 · 셀을 누르면 ‘휴’가 찍히고 월 기준 휴무에서 1회 차감됩니다.';
    var m = MARKS[brush];
    return (m ? m.name : '') + ' 모드 · 셀을 누르면 ‘' + (m ? m.symbol : '') + '’가 바로 찍힙니다.' + (brush === 'half' ? ' (0.5일)' : '');
  }

  function addFormHtml(locked) {
    var dis = locked ? ' disabled' : '';
    return '<div class="sched-add-form" role="group" aria-label="직원 추가">' +
      '<label class="sched-add-field"><span>이름</span><input id="sched-new-name" data-new-field="name" type="text" maxlength="' + MAX_NAME_LEN + '" placeholder="직원 이름" autocomplete="off"' + dis + '></label>' +
      '<label class="sched-add-field"><span>직책 <small>선택</small></span><input id="sched-new-role" data-new-field="role" type="text" maxlength="' + MAX_ROLE_LEN + '" placeholder="예: 매니저, 파트" autocomplete="off"' + dis + '></label>' +
      '<label class="sched-add-field sched-add-memo"><span>메모 <small>선택</small></span><input id="sched-new-memo" data-new-field="memo" type="text" maxlength="' + MAX_MEMO_LEN + '" placeholder="예: 오전 근무" autocomplete="off"' + dis + '></label>' +
      '<button type="button" class="btn btn-primary btn-sm sched-add-btn" data-action="emp-add"' + dis + '>+ 직원 추가</button>' +
    '</div>';
  }

  function employeeCellHtml(emp, editing, locked) {
    if (editing) {
      return '<div class="sched-emp-edit">' +
        '<input class="sched-emp-input" data-emp-field="name" type="text" maxlength="' + MAX_NAME_LEN + '" value="' + esc(emp.name) + '" placeholder="이름" aria-label="이름">' +
        '<input class="sched-emp-input" data-emp-field="role" type="text" maxlength="' + MAX_ROLE_LEN + '" value="' + esc(emp.role || '') + '" placeholder="직책(선택)" aria-label="직책">' +
        '<input class="sched-emp-input" data-emp-field="memo" type="text" maxlength="' + MAX_MEMO_LEN + '" value="' + esc(emp.memo || '') + '" placeholder="메모(선택)" aria-label="메모">' +
        '<div class="sched-emp-edit-actions">' +
          '<button type="button" class="btn btn-sm btn-primary" data-action="emp-save" data-emp="' + esc(emp.id) + '">저장</button>' +
          '<button type="button" class="btn btn-sm btn-ghost" data-action="emp-cancel">취소</button>' +
        '</div>' +
      '</div>';
    }
    var dis = locked ? ' disabled' : '';
    var sub = [];
    if (emp.role) sub.push(emp.role);
    if (emp.memo) sub.push(emp.memo);
    return '<div class="sched-emp-wrap">' +
      '<div class="sched-emp-main">' +
        '<span class="sched-emp-name">' + esc(emp.name) + (emp.sample ? ' <span class="sched-sample-tag">샘플</span>' : '') + '</span>' +
        (sub.length ? '<span class="sched-emp-sub">' + esc(sub.join(' · ')) + '</span>' : '') +
      '</div>' +
      '<div class="sched-emp-actions sched-no-print">' +
        '<button type="button" class="icon-btn sched-emp-btn" data-action="emp-edit" data-emp="' + esc(emp.id) + '" aria-label="' + esc(emp.name) + ' 수정" title="수정"' + dis + '>✎</button>' +
        '<button type="button" class="icon-btn sched-emp-btn sched-emp-del" data-action="emp-del" data-emp="' + esc(emp.id) + '" aria-label="' + esc(emp.name) + ' 삭제" title="삭제"' + dis + '>✕</button>' +
      '</div>' +
    '</div>';
  }

  function tableHtml(record, monthKey, opts) {
    var o = opts || {};
    var locked = !!o.locked;
    var todayStr = o.todayStr || util.todayKST();
    var editingEmpId = o.editingEmpId || '';
    var days = util.daysInMonth(monthKey);
    var isThisMonth = String(todayStr).slice(0, 7) === monthKey;
    var todayDay = isThisMonth ? parseInt(String(todayStr).slice(8, 10), 10) : 0;
    var employees = record.employees || [];

    var head = '<thead><tr>' +
      '<th scope="col" class="sched-emp-th">직원</th>';
    for (var d = 1; d <= days; d++) {
      var wk = weekdayOf(monthKey, d);
      var wcls = wk === 6 ? ' is-sat' : (wk === 0 ? ' is-sun' : '');
      var tcls = (isThisMonth && d === todayDay) ? ' is-today' : '';
      head += '<th scope="col" class="sched-day-th' + wcls + tcls + '" data-day="' + d + '">' +
        '<span class="sched-day-num">' + d + '</span>' +
        '<span class="sched-day-wk">' + WEEK[wk] + '</span>' +
      '</th>';
    }
    head += '<th scope="col" class="sched-sum-th"><span>휴무 / 기준</span><small>연차·반차</small></th></tr></thead>';

    var body = '<tbody>';
    if (!employees.length) {
      body += '<tr class="sched-empty-row"><td class="sched-empty-cell" colspan="' + (days + 2) + '">아직 등록된 직원이 없습니다. 위 입력칸에서 직원을 추가해 주세요.</td></tr>';
    } else {
      employees.forEach(function (emp) {
        var editing = editingEmpId === emp.id && !locked;
        var s = computeRowSummary(record, emp.id);
        body += '<tr class="sched-row" data-emp-row="' + esc(emp.id) + '">' +
          '<th scope="row" class="sched-emp-cell' + (editing ? ' is-editing' : '') + '">' + employeeCellHtml(emp, editing, locked) + '</th>';
        for (var day = 1; day <= days; day++) {
          var code = cellValue(record, emp.id, day);
          var wk2 = weekdayOf(monthKey, day);
          var wcls2 = wk2 === 6 ? ' is-sat' : (wk2 === 0 ? ' is-sun' : '');
          var tcls2 = (isThisMonth && day === todayDay) ? ' is-today' : '';
          var m = MARKS[code];
          var aria = emp.name + ' ' + day + '일 ' + (m ? m.name : '근무');
          body += '<td class="sched-day-cell' + wcls2 + tcls2 + '">' +
            '<button type="button" class="sched-cell' + (m ? ' is-' + code : ' is-blank') + (locked ? ' is-locked' : '') + '" data-action="cell" data-emp="' + esc(emp.id) + '" data-day="' + day + '" aria-label="' + esc(aria) + '"' + (locked ? ' disabled' : '') + '>' + (m ? esc(m.symbol) : '') + '</button>' +
          '</td>';
        }
        var sumCls = s.state === 'over' ? 'badge badge-danger' : (s.state === 'under' ? 'badge badge-warn' : 'badge badge-ok');
        body += '<td class="sched-sum-cell">' +
          '<div class="sched-sum-main">' +
            '<strong class="sched-sum-count is-' + s.state + '" data-sched-row="off">' + s.off + ' / ' + s.target + '</strong>' +
            '<span class="' + sumCls + ' sched-sum-badge" data-sched-row="badge">' + esc(s.label) + '</span>' +
          '</div>' +
          '<div class="sched-sum-sub">연차·반차 ' + formatDays(s.annualHalf) + '</div>' +
        '</td></tr>';
      });
    }
    body += '</tbody>';

    var foot = '<tfoot><tr class="sched-foot-row">' +
      '<th scope="row" class="sched-emp-foot">일별 휴무 인원</th>';
    for (var d2 = 1; d2 <= days; d2++) {
      var v = computeDayOff(record, d2);
      var wk3 = weekdayOf(monthKey, d2);
      var wcls3 = wk3 === 6 ? ' is-sat' : (wk3 === 0 ? ' is-sun' : '');
      var tcls3 = (isThisMonth && d2 === todayDay) ? ' is-today' : '';
      foot += '<td class="sched-day-cell sched-day-foot' + wcls3 + tcls3 + '">' +
        '<span class="sched-daily' + (v > 0 ? ' is-busy' : ' is-zero') + '" data-day="' + d2 + '" title="' + esc(dayOffTitle(record, d2)) + '">' + (v > 0 ? formatDays(v) : '0') + '</span>' +
      '</td>';
    }
    foot += '<td class="sched-sum-cell sched-foot-sum">' +
      '<div class="sched-sum-main"><strong class="sched-foot-total">총 ' + totalOff(record) + '회</strong></div>' +
      '<div class="sched-sum-sub">연차·반차 ' + formatDays(totalAnnualHalf(record)) + '</div>' +
    '</td></tr></tfoot>';

    return '<table class="sched-table" style="--sched-days:' + days + '" data-sched-table aria-label="' + esc((o.storeName || '') + ' ' + util.formatMonthTitle(monthKey) + ' 근무 휴무표') + '">' +
      head + body + foot + '</table>';
  }

  function storeHtml(record, targetDef, monthKey, state, todayStr) {
    var locked = record.status === 'submitted';
    var st = statusInfo(record);
    var kindLabel = targetDef.kind === 'factory' ? '공장' : '매장';
    var todayMonth = String(todayStr || util.todayKST()).slice(0, 7);
    var dis = locked ? ' disabled' : '';

    var submittedBanner = locked
      ? '<div class="banner banner-ok sched-submitted-banner sched-no-print" role="status"><span><strong>제출 완료</strong> · ' + esc(record.submittedAt ? util.formatDateTime(record.submittedAt) : '') + ' · 제출자 ' + esc(submittedByLabel(record)) + '</span><span class="banner-actions"><span class="badge badge-ok">읽기 전용</span></span></div>'
      : '';

    var head =
      '<div class="sched-store-head sched-no-print">' +
        '<div class="sched-store-head-main">' +
          '<a class="btn btn-sm btn-ghost sched-back" href="#/schedule?month=' + monthKey + '" data-action="back-hub">← 점포 선택</a>' +
          '<div class="sched-store-title">' +
            '<span class="eyebrow">SCHEDULE · ' + kindLabel + '</span>' +
            '<h2>' + esc(targetDef.name) + ' <small class="sched-month-sub">' + esc(util.formatMonthTitle(monthKey)) + '</small></h2>' +
          '</div>' +
          previewBadgeHtml() +
          statusBadgeHtml(record) +
        '</div>' +
        '<div class="sched-store-head-bar">' +
          '<div class="ws-toolbar-group">' + monthNavHtml(monthKey, todayMonth) + '</div>' +
          '<div class="ws-toolbar-group sched-target-group">' +
            '<label class="sched-target-label" for="sched-target-input">월 기준 휴무</label>' +
            '<span class="sched-stepper">' +
              '<button type="button" class="icon-btn sched-step" data-action="target-dec" aria-label="기준 휴무 1회 줄이기"' + dis + '>−</button>' +
              '<input id="sched-target-input" class="sched-target-input" type="number" inputmode="numeric" min="' + TARGET_MIN + '" max="' + TARGET_MAX + '" step="1" value="' + clampTarget(record.target) + '" data-target-input aria-label="월 기준 휴무 (회)"' + dis + '>' +
              '<button type="button" class="icon-btn sched-step" data-action="target-inc" aria-label="기준 휴무 1회 늘리기"' + dis + '>+</button>' +
              '<span class="sched-unit">회</span>' +
            '</span>' +
          '</div>' +
          '<div class="ws-toolbar-group sched-actions">' +
            '<button type="button" class="btn btn-sm" data-action="csv">↓ CSV(엑셀)</button>' +
            '<button type="button" class="btn btn-sm" data-action="print">인쇄</button>' +
            (locked
              ? '<button type="button" class="btn btn-sm btn-danger sched-submit-btn" data-action="unsubmit">수정으로 되돌리기</button>'
              : '<button type="button" class="btn btn-sm btn-primary sched-submit-btn" data-action="submit">제출 완료</button>') +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="banner banner-info sched-preview-banner sched-no-print"><span><strong>' + esc(PREVIEW_LABEL) + '</strong> — 이 기기 브라우저(localStorage)에만 자동 저장됩니다. 운영 DB 저장 0건.</span></div>' +
      submittedBanner;

    var sheet =
      '<section class="card sched-palette-card sched-no-print">' +
        '<div class="sched-palette-head">' +
          '<span class="sched-palette-title">입력 상태</span>' +
          '<span class="sched-palette-hint" data-sched-brush-hint>' + esc(brushHint(state.brush)) + '</span>' +
        '</div>' +
        '<div class="sched-palette" role="group" aria-label="셀 입력 상태 선택">' + paletteHtml(state.brush, locked) + '</div>' +
        addFormHtml(locked) +
      '</section>' +
      '<section class="card sched-table-card">' +
        '<div class="sched-print-head"><strong>' + esc(targetDef.name) + '</strong> · ' + esc(util.formatMonthTitle(monthKey)) + ' 스케줄 <span>월 기준 휴무 ' + clampTarget(record.target) + '회 · ' + esc(st.label) + '</span></div>' +
        '<div class="sched-table-scroll">' +
          tableHtml(record, monthKey, { locked: locked, todayStr: todayStr, editingEmpId: state.editingEmpId, storeName: targetDef.name }) +
        '</div>' +
        '<p class="hint sched-legend sched-no-print">휴 = 정기 휴무(기준 차감) · 연 = 연차 · 반 = 반차(0.5) · 결 = 결근·기타 · 특 = 특근·대체 · 빈칸 = 근무. 셀을 누르면 선택한 입력 상태가 바로 찍힙니다. 오른쪽 요약의 <strong>휴무 / 기준</strong>에서 초과·부족을 확인하고, 하단 <strong>일별 휴무 인원</strong>으로 그날 비는 인원을 확인하세요.</p>' +
      '</section>';

    return head + sheet;
  }

  /* ---------- 8) 뷰 (mount) ---------- */

  function mount(container, item, params) {
    var targets = targetsFromConfig();
    var adapter = createAdapter('local'); /* 운영 DB 쓰기 규칙 미확인(401) → localStorage 미리보기 */
    var p = params || {};
    var initialStore = p.store ? String(p.store) : '';
    if (initialStore && !findTarget(targets, initialStore)) initialStore = '';
    var today = util.todayKST();
    var state = {
      view: initialStore ? 'store' : 'hub',
      storeId: initialStore,
      month: isValidMonth(p.month) ? String(p.month) : today.slice(0, 7),
      brush: 'off',
      editingEmpId: '',
      account: (auth && auth.getAccount) ? auth.getAccount() : null,
      loading: adapter.async === true,
      error: ''
    };
    var data = emptyData();
    var loaded = false;

    function currentMonthBucket() {
      if (!data.months) data.months = {};
      if (!data.months[state.month]) data.months[state.month] = {};
      return data.months[state.month];
    }

    function currentRecord() {
      if (state.view !== 'store') return null;
      var bucket = data.months && data.months[state.month];
      return bucket ? bucket[state.storeId] || null : null;
    }

    function syncHash() {
      try {
        if (typeof history === 'undefined' || !history || !history.replaceState) return;
        var hash = state.view === 'store'
          ? '#/schedule?store=' + encodeURIComponent(state.storeId) + '&month=' + state.month
          : '#/schedule?month=' + state.month;
        history.replaceState(null, '', hash);
      } catch (e) { /* 해시 갱신 실패는 무시 */ }
    }

    function saveRecord(record) {
      if (!record) return;
      record.updatedAt = new Date().toISOString();
      adapter.saveMonth(state.month, state.storeId, record);
    }

    function setPrintMode() {
      try {
        if (document && document.body && document.body.classList) {
          document.body.classList.toggle('sched-print-mode', state.view === 'store');
        }
      } catch (e) { /* ignore */ }
    }

    function render() {
      setPrintMode();
      if (state.loading) {
        container.innerHTML = '<div class="page-head sched-page-head"><div><span class="eyebrow">SCHEDULE · SHIFT</span><h2>스케줄</h2><p>월간 근무·휴무표를 불러오는 중입니다.</p></div></div>' +
          (state.error ? '<div class="card empty is-error" role="alert">' + esc(state.error) + '</div>' : '<div class="loading-state">불러오는 중…</div>');
        return;
      }
      if (state.view === 'store') {
        var targetDef = findTarget(targets, state.storeId);
        if (!targetDef) {
          state.view = 'hub';
          state.storeId = '';
          render();
          return;
        }
        var created = ensureMonth(data, state.month, [targetDef]);
        var bucket = currentMonthBucket();
        created.forEach(function (id) { adapter.saveMonth(state.month, id, bucket[id]); });
        var rec = bucket[targetDef.id];
        container.innerHTML = storeHtml(rec, targetDef, state.month, state, util.todayKST());
        return;
      }
      var createdHub = ensureMonth(data, state.month, targets);
      var bucketHub = currentMonthBucket();
      createdHub.forEach(function (id) { adapter.saveMonth(state.month, id, bucketHub[id]); });
      container.innerHTML = hubHtml(data, state, targets, util.todayKST());
    }

    function fieldValue(selector) {
      try {
        var el = container.querySelector(selector);
        return el && el.value !== undefined && el.value !== null ? String(el.value) : '';
      } catch (e) { return ''; }
    }

    function askConfirm(message) {
      try {
        if (typeof window !== 'undefined' && typeof window.confirm === 'function') return window.confirm(message);
      } catch (e) { /* ignore */ }
      return true;
    }

    function doAddEmployee() {
      var rec = currentRecord();
      if (!rec || rec.status === 'submitted') return;
      var res = addEmployee(rec, {
        name: fieldValue('[data-new-field="name"]'),
        role: fieldValue('[data-new-field="role"]'),
        memo: fieldValue('[data-new-field="memo"]')
      });
      if (!res.ok) { util.toast(res.error, 'error'); return; }
      saveRecord(rec);
      render();
      util.toast('직원을 추가했습니다: ' + res.employee.name);
      try {
        var input = container.querySelector('[data-new-field="name"]');
        if (input && input.focus) input.focus();
      } catch (e) { /* ignore */ }
    }

    function doSaveEmployee(empId) {
      var rec = currentRecord();
      if (!rec || rec.status === 'submitted') return;
      var err = updateEmployee(rec, empId, {
        name: fieldValue('[data-emp-field="name"]'),
        role: fieldValue('[data-emp-field="role"]'),
        memo: fieldValue('[data-emp-field="memo"]')
      });
      if (err) { util.toast(err, 'error'); return; }
      state.editingEmpId = '';
      saveRecord(rec);
      render();
      util.toast('직원 정보를 수정했습니다.');
    }

    function setMonth(nextMonth) {
      if (!isValidMonth(nextMonth)) return;
      state.month = nextMonth;
      state.editingEmpId = '';
      syncHash();
      render();
    }

    function handleClick(e) {
      var btn = e && e.target && e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      var action = btn.getAttribute ? btn.getAttribute('data-action') : '';
      var rec = currentRecord();

      if (action === 'month-prev') { setMonth(util.shiftMonth(state.month, -1)); return; }
      if (action === 'month-next') { setMonth(util.shiftMonth(state.month, 1)); return; }
      if (action === 'month-today') { setMonth(util.todayKST().slice(0, 7)); return; }

      if (action === 'brush') {
        var brush = btn.getAttribute('data-brush');
        state.brush = (brush === 'cycle' || brush === 'blank' || MARKS[brush]) ? brush : 'off';
        render();
        return;
      }

      if (action === 'cell') {
        if (!rec) return;
        if (rec.status === 'submitted') { util.toast('제출 완료된 스케줄입니다. 수정으로 되돌리면 편집할 수 있습니다.'); return; }
        var empId = btn.getAttribute('data-emp');
        var day = Number(btn.getAttribute('data-day'));
        var next = nextCellValue(cellValue(rec, empId, day), state.brush);
        setCell(rec, empId, day, next);
        saveRecord(rec);
        render();
        return;
      }

      if (action === 'target-dec' || action === 'target-inc') {
        if (!rec || rec.status === 'submitted') return;
        var delta = action === 'target-dec' ? -1 : 1;
        var nextTarget = clampTarget(clampTarget(rec.target) + delta);
        if (nextTarget !== rec.target) {
          rec.target = nextTarget;
          saveRecord(rec);
          render();
          util.toast('월 기준 휴무를 ' + nextTarget + '회로 설정했습니다.');
        }
        return;
      }

      if (action === 'emp-add') { doAddEmployee(); return; }

      if (action === 'emp-edit') {
        if (!rec || rec.status === 'submitted') return;
        state.editingEmpId = btn.getAttribute('data-emp') || '';
        render();
        return;
      }
      if (action === 'emp-cancel') { state.editingEmpId = ''; render(); return; }
      if (action === 'emp-save') { doSaveEmployee(btn.getAttribute('data-emp')); return; }
      if (action === 'emp-del') {
        if (!rec || rec.status === 'submitted') return;
        var delId = btn.getAttribute('data-emp');
        var targetEmp = null;
        (rec.employees || []).forEach(function (emp) { if (emp.id === delId) targetEmp = emp; });
        if (!targetEmp) return;
        if (!askConfirm('「' + targetEmp.name + '」 직원과 입력된 일정을 삭제할까요?')) return;
        removeEmployee(rec, delId);
        if (state.editingEmpId === delId) state.editingEmpId = '';
        saveRecord(rec);
        render();
        util.toast('직원을 삭제했습니다: ' + targetEmp.name);
        return;
      }

      if (action === 'submit') {
        if (!rec) return;
        if (!(rec.employees || []).length) { util.toast('직원을 한 명 이상 등록한 뒤 제출할 수 있습니다.', 'error'); return; }
        rec.status = 'submitted';
        rec.submittedAt = new Date().toISOString();
        rec.submittedBy = { id: state.account ? String(state.account.id || '') : '', name: accountLabel(state.account) };
        saveRecord(rec);
        render();
        util.toast('제출 완료로 표시했습니다.');
        return;
      }
      if (action === 'unsubmit') {
        if (!rec || rec.status !== 'submitted') return;
        if (!askConfirm('수정으로 되돌리면 다시 편집할 수 있습니다. 되돌릴까요?')) return;
        rec.status = 'draft';
        rec.submittedAt = null;
        rec.submittedBy = null;
        saveRecord(rec);
        render();
        util.toast('수정으로 되돌렸습니다.');
        return;
      }
      if (action === 'csv') {
        if (!rec) return;
        var targetDefCsv = findTarget(targets, state.storeId) || { id: state.storeId, name: '' };
        var csv = buildCsv(rec, targetDefCsv, state.month);
        var filename = csvFilename(targetDefCsv, state.month);
        try {
          var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url;
          a.download = filename;
          a.style.display = 'none';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(function () { try { URL.revokeObjectURL(url); } catch (err) { /* ignore */ } }, 1000);
          util.toast('CSV 파일을 내려받았습니다: ' + filename);
        } catch (err2) {
          util.toast('CSV 파일을 만들지 못했습니다.', 'error');
        }
        return;
      }
      if (action === 'print') {
        try {
          if (typeof window.print === 'function') window.print();
          else util.toast('이 환경에서는 인쇄할 수 없습니다.', 'error');
        } catch (err3) { /* ignore */ }
        return;
      }
    }

    function handleChange(e) {
      var t = e && e.target ? e.target : null;
      if (!t || !t.matches) return;
      var isTarget = false;
      try { isTarget = t.matches('[data-target-input]'); } catch (err) { isTarget = false; }
      if (!isTarget) return;
      var rec = currentRecord();
      if (!rec || rec.status === 'submitted') return;
      var next = clampTarget(t.value);
      if (next !== rec.target) {
        rec.target = next;
        saveRecord(rec);
        util.toast('월 기준 휴무를 ' + next + '회로 설정했습니다.');
      }
      render();
    }

    function handleKeydown(e) {
      var t = e && e.target ? e.target : null;
      if (!t || !t.matches) return;
      if (e.key === 'Enter') {
        var isNew = false;
        var isEmp = false;
        var isTargetInput = false;
        try {
          isNew = t.matches('[data-new-field]');
          isEmp = t.matches('[data-emp-field]');
          isTargetInput = t.matches('[data-target-input]');
        } catch (err2) { /* ignore */ }
        if (isTargetInput) {
          if (t.blur) t.blur(); /* blur → change 이벤트로 기준 휴무 저장 */
          return;
        }
        if (isNew) {
          if (e.preventDefault) e.preventDefault();
          doAddEmployee();
        } else if (isEmp) {
          if (e.preventDefault) e.preventDefault();
          var rec = currentRecord();
          if (!rec) return;
          var editing = rec.employees.filter(function (emp) { return emp.id === state.editingEmpId; })[0];
          if (editing) doSaveEmployee(editing.id);
        }
      } else if (e.key === 'Escape') {
        if (state.editingEmpId) {
          var isEmpField = false;
          try { isEmpField = t.matches('[data-emp-field]'); } catch (err3) { isEmpField = false; }
          if (isEmpField) { state.editingEmpId = ''; render(); }
        }
      }
    }

    var offAdapter = adapter.subscribe(function (nextData) {
      data = nextData || emptyData();
      loaded = true;
      state.loading = false;
      state.error = '';
      render();
    }, function (err) {
      loaded = true;
      state.loading = false;
      state.error = '스케줄 저장소를 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
      render();
    });

    var offAuth = (auth && auth.subscribe) ? auth.subscribe(function (account) {
      state.account = account || null;
      if (!loaded) return;
      if (state.editingEmpId) return; /* 편집 중에는 입력값 보호 */
      render();
    }) : function () {};

    container.addEventListener('click', handleClick);
    container.addEventListener('change', handleChange);
    container.addEventListener('keydown', handleKeydown);
    if (!loaded) render(); /* Firebase 어댑터(비동기) 로딩 화면 */

    return function cleanup() {
      try { if (offAdapter) offAdapter(); } catch (e) { /* ignore */ }
      try { if (offAuth) offAuth(); } catch (e2) { /* ignore */ }
      container.removeEventListener('click', handleClick);
      container.removeEventListener('change', handleChange);
      container.removeEventListener('keydown', handleKeydown);
      try {
        if (document && document.body && document.body.classList) document.body.classList.remove('sched-print-mode');
      } catch (e3) { /* ignore */ }
    };
  }

  /* ---------- export ---------- */

  WS.views.schedule = {
    mount: mount,
    helpers: {
      STORAGE_KEY: STORAGE_KEY,
      FUTURE_BASE_PATH: FUTURE_BASE_PATH,
      PREVIEW_LABEL: PREVIEW_LABEL,
      DEFAULT_TARGET: DEFAULT_TARGET,
      TARGET_MIN: TARGET_MIN,
      TARGET_MAX: TARGET_MAX,
      MARKS: MARKS,
      MARK_CODES: MARK_CODES,
      CYCLE_ORDER: CYCLE_ORDER,
      SEED_ROSTERS: SEED_ROSTERS,
      trimStr: trimStr,
      isValidMonth: isValidMonth,
      clampTarget: clampTarget,
      normalizeCode: normalizeCode,
      weekdayOf: weekdayOf,
      formatDays: formatDays,
      targetsFromConfig: targetsFromConfig,
      findTarget: findTarget,
      accountLabel: accountLabel,
      submittedByLabel: submittedByLabel,
      emptyData: emptyData,
      seedEmployees: seedEmployees,
      normalizeRecord: normalizeRecord,
      normalizeData: normalizeData,
      newMonthRecord: newMonthRecord,
      ensureMonth: ensureMonth,
      addEmployee: addEmployee,
      updateEmployee: updateEmployee,
      removeEmployee: removeEmployee,
      cellValue: cellValue,
      setCell: setCell,
      nextCellValue: nextCellValue,
      computeRowSummary: computeRowSummary,
      dayOffBreakdown: dayOffBreakdown,
      computeDayOff: computeDayOff,
      dayOffTitle: dayOffTitle,
      filledCellCount: filledCellCount,
      totalOff: totalOff,
      totalAnnualHalf: totalAnnualHalf,
      statusInfo: statusInfo,
      csvCell: csvCell,
      csvFilename: csvFilename,
      buildCsv: buildCsv,
      createLocalAdapter: createLocalAdapter,
      createFirebaseAdapter: createFirebaseAdapter,
      createAdapter: createAdapter,
      previewBadgeHtml: previewBadgeHtml,
      statusBadgeHtml: statusBadgeHtml,
      monthNavHtml: monthNavHtml,
      hubHtml: hubHtml,
      paletteHtml: paletteHtml,
      brushHint: brushHint,
      addFormHtml: addFormHtml,
      employeeCellHtml: employeeCellHtml,
      tableHtml: tableHtml,
      storeHtml: storeHtml
    }
  };
})();
