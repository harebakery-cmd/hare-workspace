/*
 * 스케줄 — 점포·공장별 월간 근무조/휴무표 + 월간 캘린더 + 연장근무 관리
 * ------------------------------------------------------------
 * 2단계 흐름:
 *   1) #/schedule                       → 점포·공장 카드 목록 (월 이동 · 제출 상태 · 등록 인원 · 기준 휴무)
 *   2) #/schedule?store=..&month=YYYY-MM[&tab=calendar|matrix|overtime]
 *        → 해당 점포 월간 근무/휴무표 (탭: 월간 캘린더[기본] | 전체 표 | 연장근무 관리)
 *        (쿼리 없는 진입은 `월간 캘린더`가 기본, 예전 `?tab=leave` 쿼리는 안전하게 `overtime` 탭으로 매핑합니다)
 *
 *  - 기본 휴무 공식: 월 8회 (점포·공장마다 월 기준 휴무를 1~31회 범위에서 조정, 기본 8)
 *  - 셀 입력:
 *      · 근무조: open(오) 오픈 · middle(미) 미들 · close(마) 마감  (+ posMarks[empId][day] = 포스 담당 플래그)
 *      · 휴무/예외: off(휴) 휴무(월 기준 차감) · annual(연) 연차 · half(반) 반차(0.5) · absent(결) 결근·기타
 *      · 빈칸 = 미지정(근무)
 *      · 브러시 모드: 팔레트에서 상태를 고른 뒤 셀을 누르면 바로 찍힘
 *      · 순환 모드  : 셀을 누를 때마다 미지정 → 오픈 → 미들 → 마감 → 휴 → 연 → 반 → 결 → 미지정
 *      · 포스는 별도 근무 상태가 아니라 오픈/미들/마감 직원의 담당 플래그(posMarks)입니다.
 *        예전 데이터의 pos(포) 셀 코드는 지우지 않고 '포스(기존)'로 안전하게 표시만 합니다(신규 입력 불가).
 *      · 예전 데이터에 남아 있는 'special'(특근) 값은 더 이상 쓰지 않으므로 빈칸(미지정)으로 안전하게 무시합니다.
 *
 *  - 월간 캘린더(달력 중심 · 초심플 엑셀 스타일): 일~토 7열 달력. 배지·색 태그·경고 배지 없이
 *      날짜+메모 → 오픈 줄 → 미들 줄(`미들 사용` ON이고 그날 인원이 있을 때만) → 마감 줄 → 맨 아래 굵게
 *      휴무자 이름 + 누적 휴무 윗첨자( sup ). 월 기준 초과 시에만 빨간 강조 + `!`.
 *      포스 담당은 별도 줄 없이 이름 뒤 (포스) 로 표시합니다(`포스 담당자 표시` ON일 때).
 *      칸을 누르면 그날 스케줄 입력 모달(상태 선택 → 직원 이름 톡톡, 날짜 메모, 이전/다음날, 실시간 자동 저장)이 열립니다.
 *      달력 아래 휴무 누적 요약 · `직원 관리`(명단 추가/편집/삭제 모달) · 월간 비고/변경 메모. 인쇄 → A4 가로 1장 동일 스타일.
 *  - 전체 표(매트릭스 입력): 기존 팔레트/셀 입력/순환/브러시 방식 그대로 유지.
 *
 *  - 연장근무 관리(3번째 탭): 매장·공장 관리자 권한(active && (isRoot | super/admin/manager/store_manager | managedStores))만
 *      열람(사유 포함)·추가·수정·삭제할 수 있습니다. 일반 직원/비로그인에는 잠금 안내만 표시하고
 *      사유·상세 시간은 월간 캘린더·인쇄 화면에 절대 표시하지 않습니다.
 *      입력: 직원 · 날짜(일별) · 시간(시간 지정 시작~종료 기본 / 1·1.5·2·3시간 프리셋 / 시간 직접 입력 0.5~12h) · 사유(200자)
 *
 *  - 저장: WS.store.db(Firebase Realtime Database)가 연결된 정식 환경에서는
 *          · 일반 스케줄 → hareharePortal/shared/schedules/{YYYY-MM}/{storeId} 실시간 구독·저장
 *          · 연장근무 기록 → hareharePortal/shared/scheduleOvertime/{YYYY-MM}/{storeId} (관리자 전용) 실시간 구독·저장
 *          화면 배지는 `실시간 동기화`(비로그인 시 `로그인 필요`)이며, 비로그인/권한 없음(401/permission_denied)에는
 *          가짜 샘플 없이 깔끔한 `로그인 후 스케줄을 볼 수 있습니다` 안내만 표시합니다.
 *          빈 점포/월의 샘플 직원(김서연 등)은 Firebase 모드에서 절대 자동 시딩·저장하지 않습니다.
 *  - 단위/QuickJS 테스트·오프라인(WS.store.db 없음)에서는 기존 localStorage('hare-ws-schedule-v2')
 *          미리보기 어댑터로 그대로 동작하며 `미리보기 · 이 기기 저장` 배지를 표시합니다.
 *  - 저장 어댑터(adapter):
 *      · createLocalAdapter()    → localStorage (오프라인/테스트 기본)
 *      · createFirebaseAdapter() → hareharePortal/shared/schedules/{YYYY-MM}/{storeId} +
 *                                  hareharePortal/shared/scheduleOvertime/{YYYY-MM}/{storeId}
 *    월별 점포 레코드 한 덩어리(employees · settings · cells · dayNotes · monthMemo · overtimeRecords ·
 *    target · status · submittedAt/By · updatedAt)가 Firebase 이관 시 그대로 {YYYY-MM}/{storeId} 문서가 됩니다.
 *    새 달을 열면 직전 달 명단·기준 휴무·근무조 설정을 승계하고 셀·메모·연장근무 기록은 비어 있는 상태로 시작합니다.
 *    (예전 미리보기 데이터에 남아 있는 leaveRecords(연차 기록)는 연장근무 목록과 섞지 않고 안전하게 무시합니다.)
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var cfg = WS.config;
  var store = WS.store;
  var sites = WS.sites || null;
  var auth = WS.auth || null;
  var esc = util.esc;

  /* ---------- 1) 상수 ---------- */

  var STORAGE_KEY = 'hare-ws-schedule-v2';
  var FUTURE_BASE_PATH = (cfg && cfg.paths && cfg.paths.schedules) || 'hareharePortal/shared/schedules';
  var OVERTIME_BASE_PATH = (cfg && cfg.paths && cfg.paths.scheduleOvertime) || 'hareharePortal/shared/scheduleOvertime';
  var PREVIEW_LABEL = '미리보기 · 이 기기 저장';
  var REALTIME_LABEL = '실시간 동기화';
  var LOGIN_LABEL = '로그인 필요';
  var LOGIN_REQUIRED_MESSAGE = '로그인 후 스케줄을 볼 수 있습니다';
  var EMPTY_ROSTER_HINT = '위 [직원 관리] 버튼에서 직원을 추가하세요';
  var EMPTY_ROSTER_MESSAGE = '아직 등록된 직원이 없습니다. 위 [직원 관리] 버튼에서 직원을 추가하세요.';
  var EMPTY_TABLE_MESSAGE = '아직 등록된 직원이 없습니다. 위 입력칸이나 [직원 관리]에서 직원을 추가해 주세요.';
  var EMPTY_DAY_MODAL_MESSAGE = '등록된 직원이 없습니다. 상단 [직원 관리]에서 먼저 직원을 추가해 주세요.';
  var DEFAULT_TARGET = 8;
  var TARGET_MIN = 1;
  var TARGET_MAX = 31;
  var MAX_NAME_LEN = 40;
  var MAX_ALIAS_LEN = 24;
  var MAX_ROLE_LEN = 30;
  var MAX_MEMO_LEN = 80;
  var MAX_LEAVE_MEMO_LEN = 40;
  var MAX_LEAVE_ADJUST = 365;
  var MAX_NOTICE_MEMO_LEN = 200;
  var ANNUAL_LEAVE_BASE = 15;
  var ANNUAL_LEAVE_MAX = 25;
  var MAX_DAY_NOTE_LEN = 60;
  var MAX_MONTH_MEMO_LEN = 2000;
  var MAX_REASON_LEN = 200;
  var MAX_TIME_RANGE_LEN = 40;
  var MAX_OVERTIME_ID_LEN = 60;
  var MAX_UPDATED_BY_LEN = 60;
  var SEED_SAMPLE_TARGET = 'dunsan';
  var WEEK = ['일', '월', '화', '수', '목', '금', '토'];
  var DEFAULT_TAB = 'calendar';
  var TABS = ['calendar', 'matrix', 'overtime'];
  var TAB_ALIASES = { leave: 'overtime' };
  /* 그날 스케줄 입력 모달의 상태 버튼 순서 — 근무조(오픈·미들·마감) → 휴무/예외 → 비우기(해제).
     포스는 별도 상태가 아니라 오픈/미들/마감 직원의 담당 플래그(posMarks)입니다. */
  var DAY_MODAL_STATES = ['open', 'middle', 'close', 'off', 'annual', 'half', 'absent', 'clear'];
  var DAY_MODAL_STATE_LABELS = { open: '오픈', middle: '미들', close: '마감', off: '휴무', annual: '연차', half: '반차', absent: '결근', clear: '비우기' };
  var CAL_LEGEND_TEXT = '줄 순서: 오픈 → 미들 → 마감 → 휴무(누적) · 포스 담당은 이름 뒤 (포스) · 칸을 누르면 바로 배정';
  /* 공장 전용 — 근무조·포스 없이 파트별 휴무만 체크하는 초심플 달력 */
  var FACTORY_DAY_MODAL_STATES = ['off', 'annual', 'half', 'absent', 'clear'];
  var FACTORY_CYCLE_ORDER = ['', 'off', 'annual', 'half', 'absent'];
  var FACTORY_CAL_LEGEND_TEXT = '파트별 휴무 달력 · 칸을 누르면 그날 휴무를 체크합니다 · 이름 옆 윗첨자는 그날까지 누적 휴무';
  var FACTORY_CAL_STORE_LABEL = '파트별 휴무 달력';
  var MAX_PART_LABEL_LEN = 40;
  var MAX_PART_NAME_LEN = 40;
  var SITES_MANAGE_BTN_LABEL = '매장 · 공장 관리';
  var SITES_ROOT_ONLY_TEXT = '관리자 전용';

  var MARKS = {
    open: { code: 'open', symbol: '오', name: '오픈', desc: '오픈 근무', kind: 'work', dayWeight: 0, annualHalf: 0 },
    middle: { code: 'middle', symbol: '미', name: '미들', desc: '미들 근무', kind: 'work', dayWeight: 0, annualHalf: 0 },
    close: { code: 'close', symbol: '마', name: '마감', desc: '마감 근무', kind: 'work', dayWeight: 0, annualHalf: 0 },
    pos: { code: 'pos', symbol: '포', name: '포스(기존)', desc: '예전 포스 값 — 새 방식은 오픈·미들·마감 + 포스 담당자 지정', kind: 'work', dayWeight: 0, annualHalf: 0, legacy: true },
    off: { code: 'off', symbol: '휴', name: '휴무', desc: '휴무 · 월 기준 차감', kind: 'off', dayWeight: 1, annualHalf: 0 },
    annual: { code: 'annual', symbol: '연', name: '연차', desc: '연차', kind: 'off', dayWeight: 1, annualHalf: 1 },
    half: { code: 'half', symbol: '반', name: '반차', desc: '반차 · 0.5일', kind: 'off', dayWeight: 0.5, annualHalf: 0.5 },
    absent: { code: 'absent', symbol: '결', name: '결근', desc: '결근·기타', kind: 'off', dayWeight: 1, annualHalf: 0 }
  };
  var WORK_CODES = ['open', 'middle', 'close'];
  var POS_SHIFT_CODES = ['open', 'middle', 'close'];
  var OFF_CODES = ['off', 'annual', 'half', 'absent'];
  var MARK_CODES = ['open', 'middle', 'close', 'pos', 'off', 'annual', 'half', 'absent'];
  var CYCLE_ORDER = ['', 'open', 'middle', 'close', 'off', 'annual', 'half', 'absent'];

  /* 연장근무 시간 프리셋 — `range`(시간 지정: 시작~종료)가 기본, 나머지는 고정 시간, custom은 0.5~12시간 직접 입력 */
  var OVERTIME_MIN_HOURS = 0.5;
  var OVERTIME_MAX_HOURS = 12;
  var OVERTIME_TIME_TYPES = {
    range: { code: 'range', label: '시간 지정', hours: 0 },
    h1: { code: 'h1', label: '1시간', hours: 1 },
    h1_5: { code: 'h1_5', label: '1.5시간', hours: 1.5 },
    h2: { code: 'h2', label: '2시간', hours: 2 },
    h3: { code: 'h3', label: '3시간', hours: 3 },
    custom: { code: 'custom', label: '시간 직접 입력', hours: 0 }
  };
  var OVERTIME_TIME_CODES = ['range', 'h1', 'h1_5', 'h2', 'h3', 'custom'];

  /* 처음 미리보기에 들어가는 샘플 직원 명단 (sample:true 로 표시 · 이름 수정/삭제 가능) */
  var SEED_ROSTERS = {
    dunsan: [['김서연', '매니저', '서연'], ['박지훈', '파트', '지훈'], ['이수민', '파트', '수민'], ['최현우', '파트', '현우'], ['정예진', '파트', '예진']],
    galleria: [['윤채원', '매니저', '채원'], ['강민재', '파트', '민재'], ['한지우', '파트', '지우'], ['오세린', '파트', '세린']],
    doan: [['신도윤', '매니저', '도윤'], ['임하은', '파트', '하은'], ['서준호', '파트', '준호'], ['권나연', '파트', '나연']],
    yuseong: [['황시우', '매니저', '시우'], ['안유진', '파트', '유진'], ['송지민', '파트', '지민'], ['문태양', '파트', '태양']],
    kundae: [['장서아', '매니저', '서아'], ['배현준', '파트', '현준'], ['노아린', '파트', '아린'], ['조성민', '파트', '성민']],
    dungok: [['배지호', '매니저', '지호'], ['백수아', '파트', '수아'], ['허준영', '파트', '준영'], ['남예은', '파트', '예은']],
    /* 공장 4곳 — 4번째 값은 소속 파트 id (js/config.js·js/sites.js 파트와 연결) */
    'factory-doan': [['송민석', '빵팀장', '민석', 'part-doan-bread-pie1'], ['이다은', '파트', '다은', 'part-doan-bread-pie1'], ['김태윤', '파트', '태윤', 'part-doan-bread-pie2'], ['정하린', '파트', '하린', 'part-doan-cake']],
    'factory-dunsan': [['유재현', '팀장', '재현', 'part-dunsan-default'], ['최보람', '파트', '보람', 'part-dunsan-default'], ['강하늘', '파트', '하늘', 'part-dunsan-default'], ['윤소율', '파트', '소율', 'part-dunsan-default']],
    'factory-galleria': [['한지민', '팀장', '지민', 'part-galleria-default'], ['오세린', '파트', '세린', 'part-galleria-default'], ['서지호', '파트', '지호', 'part-galleria-default'], ['임채윤', '파트', '채윤', 'part-galleria-default']],
    'factory-dungok': [['배지호', '팀장', '지호', 'part-dungok-bread-pie1'], ['백수아', '파트', '수아', 'part-dungok-bread-pie1'], ['허준영', '파트', '준영', 'part-dungok-bread-pie2'], ['남예은', '파트', '예은', 'part-dungok-cake'], ['조현우', '파트', '현우', 'part-dungok-cookie-jam'], ['한수빈', '파트', '수빈', 'part-dungok-dadae'], ['고은결', '파트', '은결', 'part-dungok-gift-dadae']],
    /* 예전 임시 공장 id — 저장된 옛 미리보기 데이터 호환용(현재 대상 목록에는 없음) */
    factory1: [['송민석', '팀장', '민석'], ['이다은', '파트', '다은'], ['김태윤', '파트', '태윤'], ['정하린', '파트', '하린']],
    factory2: [['유재현', '팀장', '재현'], ['최보람', '파트', '보람'], ['강하늘', '파트', '하늘'], ['윤소율', '파트', '소율']]
  };

  /* 빈 localStorage 첫 진입 때만 첫 점포(둔산점)에 들어가는 예시 근무조 (empIndex: {day: code}) */
  var SAMPLE_SCHEDULE = {
    0: { 1: 'open', 2: 'open', 3: 'open', 4: 'off', 5: 'close', 6: 'open', 7: 'off', 8: 'open', 9: 'close', 10: 'off' },
    1: { 1: 'close', 2: 'open', 3: 'open', 4: 'middle', 5: 'open', 6: 'off', 7: 'open', 8: 'close', 9: 'middle', 10: 'off' },
    2: { 1: 'middle', 2: 'close', 3: 'close', 4: 'open', 5: 'middle', 6: 'open', 7: 'close', 8: 'off', 9: 'open', 10: 'off' },
    3: { 1: 'close', 2: 'middle', 3: 'off', 4: 'close', 5: 'open', 6: 'close', 7: 'middle', 8: 'open', 9: 'off', 10: 'open' },
    4: { 1: 'off', 2: 'off', 3: 'middle', 4: 'close', 5: 'off', 6: 'middle', 7: 'middle', 8: 'middle', 9: 'close', 10: 'close' }
  };

  /* 예시 근무조의 포스 담당 샘플 — 직원 인덱스별 날짜 목록 (오픈/미들/마감인 날에만 적용) */
  var SAMPLE_POS_MARKS = {
    0: [1, 8],
    1: [3],
    2: [6],
    3: [5, 10],
    4: [4, 7, 9]
  };

  var empSeq = 0;
  var overtimeSeq = 0;

  /* ---------- 2) 순수 도우미 (DOM 없이 동작 — QuickJS 테스트 가능) ---------- */

  function trimStr(value) {
    return String(value === null || value === undefined ? '' : value).replace(/^\s+|\s+$/g, '');
  }

  /* 정식 Firebase 환경(WS.store.db 연결) 여부 — 단위 테스트/오프라인에서는 false */
  function firebaseAvailable() {
    var st = WS.store;
    return !!(st && st.db && typeof st.ref === 'function' && typeof st.set === 'function' && typeof st.onValue === 'function');
  }

  function isPermissionDenied(err) {
    if (!err) return false;
    var code = String(err.code || '');
    if (code === 'PERMISSION_DENIED' || code === 'permission_denied') return true;
    return /permission_denied|permission denied/i.test(String(err.message || ''));
  }

  /* Firebase 규칙상 scheduleOvertime 쓰기가 허용되는 역할(관리자 계열 + 최고관리자) */
  function canWriteOvertimeRole(account) {
    if (!account || account.active !== true) return false;
    if (account.isRoot === true) return true;
    if (cfg && cfg.admin && account.id && account.id === cfg.admin.id) return true;
    var role = String(account.role || '');
    return role === 'super' || role === 'admin' || role === 'manager' || role === 'store_manager';
  }

  function accountKeyOf(account) {
    if (!account) return '';
    return [account.uid || '', account.id || '', account.role || '', account.active === true ? '1' : '0', account.isRoot === true ? '1' : '0'].join('|');
  }

  function isValidMonth(ym) {
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(ym || ''));
  }

  function isValidDateStr(value) {
    var s = String(value || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var parts = s.split('-');
    var y = Number(parts[0]), m = Number(parts[1]), d = Number(parts[2]);
    if (!(m >= 1 && m <= 12)) return false;
    var max = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return d >= 1 && d <= max;
  }

  function weekdayOfDate(dateStr) {
    if (!isValidDateStr(dateStr)) return 0;
    var p = dateStr.split('-');
    return new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]))).getUTCDay();
  }

  function clampTarget(value) {
    var n = Number(value);
    if (!isFinite(n)) return DEFAULT_TARGET;
    n = Math.round(n);
    if (n < TARGET_MIN) return TARGET_MIN;
    if (n > TARGET_MAX) return TARGET_MAX;
    return n;
  }

  /* 'special'(특근)은 더 이상 마크가 아니므로 ''(미지정)로 떨어집니다 — 예전 저장값도 안전 */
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

  function formatHours(n) {
    var v = Math.round(Number(n) * 100) / 100;
    if (!isFinite(v)) v = 0;
    return String(v);
  }

  function targetsFromConfig() {
    /* 공통 사업장·파트 마스터(js/sites.js)가 있으면 저장된 미리보기 마스터(매장 + 공장 + 추가된 매장/공장)를 우선 사용 */
    if (sites && typeof sites.listTargets === 'function') {
      var list = sites.listTargets();
      if (list && list.length) return list;
    }
    if (cfg && Array.isArray(cfg.scheduleTargets) && cfg.scheduleTargets.length) return cfg.scheduleTargets;
    var out = [];
    ((cfg && cfg.stores) || []).forEach(function (s) { out.push({ id: s.id, name: s.name, kind: 'store' }); });
    ((cfg && cfg.factories) || []).forEach(function (f) { out.push({ id: f.id, name: f.name, kind: 'factory', parts: f.parts || [] }); });
    return out;
  }

  function findTarget(targets, id) {
    for (var i = 0; i < (targets || []).length; i++) {
      if (targets[i].id === id) return targets[i];
    }
    return null;
  }

  function isFactoryTarget(targetDef) {
    return !!(targetDef && targetDef.kind === 'factory');
  }

  /* 팩토리 보임 파트 목록 (없으면 빈 배열 → 파트 구분 없는 단일 목록으로 동작) */
  function visibleParts(targetDef) {
    var list = (targetDef && Array.isArray(targetDef.parts)) ? targetDef.parts : [];
    return list.filter(function (p) { return p && p.id && p.hidden !== true; });
  }

  function findPart(targetDef, partId) {
    var list = visibleParts(targetDef);
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === partId) return list[i];
    }
    return null;
  }

  /* 직원을 소속 파트별로 묶음 — 파트가 1개이거나 파트가 없으면 라벨 없는 단일 그룹 */
  function groupEmployeesByPart(record, targetDef) {
    var parts = visibleParts(targetDef);
    var groups = parts.map(function (p) { return { partId: p.id, label: p.name, employees: [] }; });
    var extra = null;
    (record && record.employees || []).forEach(function (emp) {
      var g = null;
      for (var i = 0; i < groups.length; i++) { if (groups[i].partId === emp.part) { g = groups[i]; break; } }
      if (!g) {
        if (groups.length === 1) g = groups[0];
        else {
          if (!extra) extra = { partId: '', label: '파트 미지정', employees: [] };
          g = extra;
        }
      }
      g.employees.push(emp);
    });
    if (extra) groups.push(extra);
    return groups;
  }

  function partNameOf(targetDef, partId) {
    var p = findPart(targetDef, partId);
    if (p) return p.name;
    var all = (targetDef && Array.isArray(targetDef.parts)) ? targetDef.parts : [];
    for (var i = 0; i < all.length; i++) { if (all[i].id === partId) return all[i].name; }
    return '';
  }

  /* 파트 필터 상태 정리 — ''(전체) 또는 보임 파트 id */
  function normalizePartFilter(targetDef, partId) {
    var p = String(partId || '');
    if (!p) return '';
    return findPart(targetDef, p) ? p : '';
  }

  /* 최고관리자(hare01 = isRoot)만 매장·공장 관리 가능 */
  function canManageSites(account) {
    if (sites && typeof sites.canManageSites === 'function') return sites.canManageSites(account);
    return !!(account && account.isRoot === true);
  }

  /* 월별 공휴일·공지 편집 권한 — 최고관리자(hare01) 또는 active admin (schedules 쓰기 규칙 통과 역할) */
  function canManageMonthNotice(account) {
    if (!account || account.active !== true) return false;
    if (account.isRoot === true) return true;
    if (cfg && cfg.admin && account.id && account.id === cfg.admin.id) return true;
    var role = String(account.role || '');
    return role === 'super' || role === 'admin';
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

  /* 탭 키 정규화 — `leave`(예전 연차 관리 쿼리)는 `overtime`으로 안전 매핑, 모르는 값은 '' */
  function normalizeTab(tab) {
    var t = String(tab || '');
    if (TAB_ALIASES[t]) t = TAB_ALIASES[t];
    return TABS.indexOf(t) >= 0 ? t : '';
  }

  /* 쿼리 없는 진입(또는 모르는 tab)은 기본 탭 `월간 캘린더` */
  function defaultTabFor(tab) {
    return normalizeTab(tab) || DEFAULT_TAB;
  }

  /*
   * 스케줄 주소 해시 (root-v15)
   * - 월(month)은 주소에 남기지 않습니다. 다른 메뉴에 갔다 돌아오거나 새로고침해도
   *   항상 이번 달(오늘 기준)로 열리게 하기 위해서입니다.
   * - 점포와 탭만 주소에 반영하고, 월을 직접 연 링크(#/schedule?month=YYYY-MM)는
   *   mount 가 명시적인 URL 쿼리로 해석합니다.
   */
  function scheduleRouteHash(view, storeId, tab) {
    if (view !== 'store' || !storeId) return '#/schedule';
    var t = normalizeTab(tab);
    return '#/schedule?store=' + encodeURIComponent(storeId) + (t && t !== DEFAULT_TAB ? '&tab=' + t : '');
  }

  /* 그날 스케줄 입력 모달 헤더 제목: `12월 6일 (일)` */
  function formatDayModalTitle(monthKey, day) {
    if (!isValidMonth(monthKey)) return '';
    var d = Number(day);
    if (!(d >= 1 && d <= 31)) return '';
    var m = parseInt(String(monthKey).slice(5, 7), 10);
    return m + '월 ' + d + '일 (' + WEEK[weekdayOf(monthKey, d)] + ')';
  }

  /* 모달 상태 버튼이 현재 점포 설정에서 고를 수 있는 상태인지 (미들/포스 설정 OFF면 숨김)
     공장(kind='factory')은 근무조·포스 없이 휴무·연차·반차·결근·비우기만 허용 */
  function dayModalStateAllowed(stateKey, settings, kind) {
    if (kind === 'factory') return FACTORY_DAY_MODAL_STATES.indexOf(stateKey) >= 0;
    var st = normalizeSettings(settings);
    if (stateKey === 'clear') return true;
    if (!MARKS[stateKey]) return false;
    if (stateKey === 'middle' && !st.useMiddle) return false;
    return true;
  }

  /* 모달에서 고를 수 있는 상태 목록 (공장은 FACTORY_DAY_MODAL_STATES) */
  function dayModalStatesFor(kind) {
    return kind === 'factory' ? FACTORY_DAY_MODAL_STATES.slice() : DAY_MODAL_STATES.slice();
  }

  /* 그날 요약 한 줄: `오픈 3 · 마감 3 · 휴무 1` (설정 OFF인 근무조와 0명인 휴무/예외는 생략)
     공장은 근무조 없이 `휴무 1 · 연차 1`처럼 휴무/예외만 표시 */
  function dayModalSummaryText(record, day, kind) {
    var b = dayOffBreakdown(record, day);
    var parts = [];
    if (kind === 'factory') {
      if (b.off) parts.push('휴무 ' + b.off);
      if (b.annual) parts.push('연차 ' + b.annual);
      if (b.half) parts.push('반차 ' + b.half);
      if (b.absent) parts.push('결근 ' + b.absent);
      return parts.length ? parts.join(' · ') : '배정된 휴무 없음';
    }
    var st = normalizeSettings(record.settings);
    var sc = dayShiftCounts(record, day);
    parts = ['오픈 ' + sc.open];
    if (st.useMiddle && sc.middle > 0) parts.push('미들 ' + sc.middle);
    parts.push('마감 ' + sc.close);
    if (st.splitPos && sc.pos > 0) parts.push('포스 ' + sc.pos);
    if (b.off) parts.push('휴무 ' + b.off);
    if (b.annual) parts.push('연차 ' + b.annual);
    if (b.half) parts.push('반차 ' + b.half);
    if (b.absent) parts.push('결근 ' + b.absent);
    return parts.join(' · ');
  }

  /* 매장·공장 관리자(연장근무 관리) 권한 — 실제 계정 필드(active, isRoot, role, managedStores) 기준 */
  function canManageScheduleOvertime(account, storeId) {
    if (!account || account.active !== true) return false;
    if (account.isRoot === true) return true;
    if (cfg && cfg.admin && account.id && account.id === cfg.admin.id) return true;
    var role = String(account.role || '');
    if (role === 'super' || role === 'admin' || role === 'manager' || role === 'store_manager') return true;
    if (storeId && Array.isArray(account.managedStores) && account.managedStores.indexOf(storeId) >= 0) return true;
    if (storeId && Array.isArray(account.stores) && account.stores.indexOf(storeId) >= 0) return true;
    return false;
  }

  /* ---------- 3) 데이터 모델 · 정규화 ---------- */

  function emptyData() {
    return { version: 2, updatedAt: null, months: {}, notices: {} };
  }

  function normalizeSettings(raw) {
    var s = raw && typeof raw === 'object' ? raw : {};
    return { useMiddle: s.useMiddle !== false, splitPos: s.splitPos !== false };
  }

  function seedEmployees(targetId, targetDef) {
    var tid = typeof targetId === 'string' ? targetId : ((targetId && targetId.id) || '');
    var def = targetDef || (targetId && typeof targetId === 'object' ? targetId : null);
    var roster = SEED_ROSTERS[tid] || [['직원 1', '파트'], ['직원 2', '파트'], ['직원 3', '파트']];
    var parts = (def && Array.isArray(def.parts)) ? def.parts : [];
    var fallbackPart = parts.length ? parts[0].id : '';
    return roster.map(function (row, i) {
      return {
        id: 'e-' + tid + '-' + (i + 1),
        name: row[0],
        alias: row[2] || '',
        role: row[1] || '',
        memo: '',
        part: row[3] || fallbackPart,
        hireDate: '',
        leaveAdjust: 0,
        leaveAdjustMemo: '',
        sample: true
      };
    });
  }

  function normalizeOvertimeRecord(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var date = trimStr(raw.date);
    if (!isValidDateStr(date)) return null;
    var empName = trimStr(raw.empName).slice(0, MAX_NAME_LEN);
    var empId = trimStr(raw.empId).slice(0, MAX_OVERTIME_ID_LEN);
    if (!empName && !empId) return null;
    var timeType = OVERTIME_TIME_TYPES[raw.timeType] ? raw.timeType : '';
    var timeRange = trimStr(raw.timeRange).slice(0, MAX_TIME_RANGE_LEN);
    if (!timeType) timeType = timeRange ? 'range' : 'custom';
    if (timeType !== 'range') timeRange = '';
    var hours;
    if (timeType === 'range') {
      var parsed = parseTimeRangeHours(timeRange);
      var rawH = Number(raw.hours);
      if (parsed > 0) hours = parsed;
      else if (isFinite(rawH) && rawH > 0) hours = rawH;
      else hours = 0;
    } else if (timeType === 'custom') {
      hours = Number(raw.hours);
      if (!isFinite(hours) || hours < 0) hours = 0;
    } else {
      hours = OVERTIME_TIME_TYPES[timeType].hours;
    }
    if (hours > OVERTIME_MAX_HOURS) hours = OVERTIME_MAX_HOURS;
    hours = Math.round(hours * 100) / 100;
    var id = trimStr(raw.id).slice(0, MAX_OVERTIME_ID_LEN) || fallbackId || '';
    return {
      id: id,
      empId: empId,
      empName: empName,
      date: date,
      timeType: timeType,
      timeRange: timeRange,
      hours: hours,
      reason: trimStr(raw.reason).slice(0, MAX_REASON_LEN),
      updatedAt: raw.updatedAt || null,
      updatedBy: trimStr(raw.updatedBy).slice(0, MAX_UPDATED_BY_LEN)
    };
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
        alias: trimStr(e.alias).slice(0, MAX_ALIAS_LEN),
        role: trimStr(e.role).slice(0, MAX_ROLE_LEN),
        memo: trimStr(e.memo).slice(0, MAX_MEMO_LEN),
        part: trimStr(e.part).slice(0, 80),
        hireDate: normalizeHireDate(e.hireDate),
        leaveAdjust: normalizeLeaveAdjust(e.leaveAdjust),
        leaveAdjustMemo: trimStr(e.leaveAdjustMemo).slice(0, MAX_LEAVE_MEMO_LEN),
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
    /* 포스 담당 플래그: 오픈/미들/마감 셀에만 유효. 상태가 바뀐 것처럼 남은 값은 정규화 때 자동 정리 */
    var posMarks = {};
    if (r.posMarks && typeof r.posMarks === 'object') {
      Object.keys(r.posMarks).forEach(function (eid) {
        if (!ids[eid]) return;
        var pmDays = r.posMarks[eid];
        if (!pmDays || typeof pmDays !== 'object') return;
        var cleanPm = {};
        Object.keys(pmDays).forEach(function (dayKey) {
          var day = parseInt(dayKey, 10);
          if (!(day >= 1 && day <= 31)) return;
          if (!pmDays[dayKey]) return;
          var code = (cells[eid] && cells[eid][String(day)]) || '';
          if (POS_SHIFT_CODES.indexOf(code) < 0) return;
          cleanPm[String(day)] = true;
        });
        if (Object.keys(cleanPm).length) posMarks[eid] = cleanPm;
      });
    }
    var dayNotes = {};
    if (r.dayNotes && typeof r.dayNotes === 'object') {
      Object.keys(r.dayNotes).forEach(function (dayKey) {
        var day = parseInt(dayKey, 10);
        if (!(day >= 1 && day <= 31)) return;
        var note = trimStr(r.dayNotes[dayKey]).slice(0, MAX_DAY_NOTE_LEN);
        if (note) dayNotes[String(day)] = note;
      });
    }
    var monthMemo = '';
    if (typeof r.monthMemo === 'string') monthMemo = r.monthMemo.replace(/\r\n/g, '\n').slice(0, MAX_MONTH_MEMO_LEN);
    /* 연장근무 기록만 읽습니다. 예전 미리보기 데이터의 leaveRecords(연차 기록)는 연장근무와 섞지 않고 무시합니다. */
    var overtimeRecords = [];
    if (Array.isArray(r.overtimeRecords)) {
      var seenOt = {};
      r.overtimeRecords.forEach(function (ot, i) {
        var norm = normalizeOvertimeRecord(ot, 'ot-legacy-' + (i + 1));
        if (!norm) return;
        var baseId = norm.id || ('ot-legacy-' + (i + 1));
        var finalId = baseId;
        var n = 1;
        while (seenOt[finalId]) { n += 1; finalId = baseId + '-' + n; }
        seenOt[finalId] = true;
        norm.id = finalId;
        overtimeRecords.push(norm);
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
      settings: normalizeSettings(r.settings),
      employees: employees,
      cells: cells,
      posMarks: posMarks,
      dayNotes: dayNotes,
      monthMemo: monthMemo,
      overtimeRecords: overtimeRecords,
      status: submitted ? 'submitted' : 'draft',
      submittedAt: submitted ? (r.submittedAt || null) : null,
      submittedBy: submitted ? by : null,
      updatedAt: r.updatedAt || null
    };
  }

  /* 월별 법정공휴일 수 · 고정 공지 메모 (전 점포·공장 공통, YYYY-MM 키) */
  function normalizeMonthNotice(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var holidays = Math.round(Number(raw.holidays));
    if (!isFinite(holidays) || holidays < 0) holidays = 0;
    if (holidays > 31) holidays = 31;
    var memo = String(raw.memo === null || raw.memo === undefined ? '' : raw.memo).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').slice(0, MAX_NOTICE_MEMO_LEN);
    if (!holidays && !memo) return null;
    var out = { holidays: holidays, memo: memo };
    if (raw.updatedAt) out.updatedAt = String(raw.updatedAt);
    if (raw.updatedBy) out.updatedBy = String(raw.updatedBy).slice(0, MAX_UPDATED_BY_LEN);
    return out;
  }

  function normalizeNoticesMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (mk) {
      if (!isValidMonth(mk)) return;
      var n = normalizeMonthNotice(raw[mk]);
      if (n) out[mk] = n;
    });
    return out;
  }

  function normalizeData(raw) {
    if (!raw || typeof raw !== 'object') return emptyData();
    var monthsIn = raw.months && typeof raw.months === 'object' ? raw.months : {};
    var out = emptyData();
    out.updatedAt = raw.updatedAt || null;
    out.notices = normalizeNoticesMap(raw.notices);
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

  /* 빈 저장소 첫 진입 때만 쓰는 샘플 근무조 (둔산점 샘플 직원 5명 기준) */
  function seedSampleSchedule(record, monthKey) {
    var emps = record.employees || [];
    Object.keys(SAMPLE_SCHEDULE).forEach(function (idxKey) {
      var emp = emps[Number(idxKey)];
      if (!emp) return;
      var mapping = SAMPLE_SCHEDULE[idxKey];
      if (!record.cells) record.cells = {};
      var empCells = record.cells[emp.id] || {};
      Object.keys(mapping).forEach(function (dayKey) {
        var code = normalizeCode(mapping[dayKey]);
        if (code) empCells[dayKey] = code;
      });
      if (Object.keys(empCells).length) record.cells[emp.id] = empCells;
    });
    if (!record.posMarks) record.posMarks = {};
    Object.keys(SAMPLE_POS_MARKS).forEach(function (idxKey) {
      var emp = emps[Number(idxKey)];
      if (!emp) return;
      var pm = record.posMarks[emp.id] || {};
      (SAMPLE_POS_MARKS[idxKey] || []).forEach(function (dnum) {
        if (POS_SHIFT_CODES.indexOf(cellValue(record, emp.id, dnum)) >= 0) pm[String(dnum)] = true;
      });
      if (Object.keys(pm).length) record.posMarks[emp.id] = pm;
    });
    record.dayNotes = record.dayNotes || {};
    record.dayNotes['1'] = monthKey === '2027-01' ? '새해첫날' : '월초 인력 점검';
    if (monthKey === '2026-12') record.dayNotes['25'] = '성탄절';
    record.monthMemo = '샘플 스케줄입니다. 셀을 눌러 근무조를 바꾸거나 지우고, 이 메모처럼 변경 내용을 적어 두세요.';
    return record;
  }

  /* 직전 달(가장 가까운 이전 달)의 명단·기준 휴무·근무조 설정을 승계해 새 달 레코드를 만듭니다. 셀은 비어 있음. */
  function newMonthRecord(data, monthKey, target, opts) {
    var o = opts || {};
    var prev = null;
    var keys = Object.keys((data && data.months) || {}).filter(function (k) { return k < monthKey; }).sort();
    for (var i = keys.length - 1; i >= 0; i--) {
      var bucket = data.months[keys[i]];
      if (bucket && bucket[target.id]) { prev = bucket[target.id]; break; }
    }
    var employees;
    var targetValue;
    var settings;
    if (prev) {
      employees = (prev.employees || []).map(function (e) {
        return { id: e.id, name: e.name, alias: e.alias || '', role: e.role || '', memo: e.memo || '', part: e.part || '', hireDate: e.hireDate || '', leaveAdjust: normalizeLeaveAdjust(e.leaveAdjust), leaveAdjustMemo: e.leaveAdjustMemo || '', sample: e.sample === true };
      });
      targetValue = clampTarget(prev.target);
      settings = normalizeSettings(prev.settings);
    } else {
      /* Firebase 실시간 모드의 빈 점포/월은 샘플 직원(김서연 등)을 시딩하지 않고 깨끗한 빈 명단으로 시작 */
      employees = o.noSeed === true ? [] : seedEmployees(target.id, target);
      targetValue = DEFAULT_TARGET;
      settings = { useMiddle: true, splitPos: true };
    }
    var rec = {
      target: targetValue,
      settings: settings,
      employees: employees,
      cells: {},
      posMarks: {},
      dayNotes: {},
      monthMemo: '',
      overtimeRecords: [],
      status: 'draft',
      submittedAt: null,
      submittedBy: null,
      updatedAt: new Date().toISOString()
    };
    if (o.seedSample === true && !prev && target.id === SEED_SAMPLE_TARGET) seedSampleSchedule(rec, monthKey);
    return rec;
  }

  /* 해당 월의 모든 대상 레코드가 있는지 보장하고, 새로 만든 대상 id 목록을 반환 */
  function ensureMonth(data, monthKey, targets, opts) {
    if (!data.months || typeof data.months !== 'object') data.months = {};
    var bucket = data.months[monthKey];
    if (!bucket) bucket = data.months[monthKey] = {};
    var created = [];
    (targets || []).forEach(function (t) {
      if (!bucket[t.id]) {
        bucket[t.id] = newMonthRecord(data, monthKey, t, opts);
        created.push(t.id);
      }
    });
    return created;
  }

  /* ---------- 4) 직원 · 셀 조작 ---------- */

  function displayName(emp) {
    if (!emp) return '';
    var alias = trimStr(emp.alias);
    return alias || emp.name || '';
  }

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
    var hireDate = '';
    if (p.hireDate !== undefined && trimStr(p.hireDate) !== '') {
      hireDate = normalizeHireDate(p.hireDate);
      if (!hireDate) return { ok: false, error: '입사일은 YYYY-MM-DD 형식의 날짜로 입력하세요.' };
    }
    var adj = parseLeaveAdjust(p.leaveAdjust);
    if (!adj.ok) return { ok: false, error: '연차 보정은 숫자(0.5 단위, ±일)로 입력하세요.' };
    var emp = {
      id: newEmployeeId(record),
      name: name,
      alias: trimStr(p.alias).slice(0, MAX_ALIAS_LEN),
      role: trimStr(p.role).slice(0, MAX_ROLE_LEN),
      memo: trimStr(p.memo).slice(0, MAX_MEMO_LEN),
      part: trimStr(p.part).slice(0, 80),
      hireDate: hireDate,
      leaveAdjust: adj.value,
      leaveAdjustMemo: trimStr(p.leaveAdjustMemo).slice(0, MAX_LEAVE_MEMO_LEN),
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
    var nextHireDate = emp.hireDate || '';
    if (p.hireDate !== undefined) {
      nextHireDate = trimStr(p.hireDate) === '' ? '' : normalizeHireDate(p.hireDate);
      if (trimStr(p.hireDate) !== '' && !nextHireDate) return '입사일은 YYYY-MM-DD 형식의 날짜로 입력하세요.';
    }
    var nextAdjust = normalizeLeaveAdjust(emp.leaveAdjust);
    if (p.leaveAdjust !== undefined) {
      var adj = parseLeaveAdjust(p.leaveAdjust);
      if (!adj.ok) return '연차 보정은 숫자(0.5 단위, ±일)로 입력하세요.';
      nextAdjust = adj.value;
    }
    emp.name = name;
    emp.alias = trimStr(p.alias).slice(0, MAX_ALIAS_LEN);
    emp.role = trimStr(p.role).slice(0, MAX_ROLE_LEN);
    emp.memo = trimStr(p.memo).slice(0, MAX_MEMO_LEN);
    if (p.part !== undefined) emp.part = trimStr(p.part).slice(0, 80);
    emp.hireDate = nextHireDate;
    emp.leaveAdjust = nextAdjust;
    if (p.leaveAdjustMemo !== undefined) emp.leaveAdjustMemo = trimStr(p.leaveAdjustMemo).slice(0, MAX_LEAVE_MEMO_LEN);
    emp.sample = false;
    return '';
  }

  function removeEmployee(record, empId) {
    var before = (record.employees || []).length;
    record.employees = (record.employees || []).filter(function (e) { return e.id !== empId; });
    if (record.cells && record.cells[empId]) delete record.cells[empId];
    if (record.posMarks && record.posMarks[empId]) delete record.posMarks[empId];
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
    /* 오픈/미들/마감이 아닌 값(휴무·연차·반차·결근·비우기)으로 바뀌면 그날 포스 담당 플래그는 자동 해제 */
    if (POS_SHIFT_CODES.indexOf(next) < 0) clearPosMark(record, empId, d);
    return next;
  }

  /* ---------- 4-1) 포스 담당 플래그 (오픈/미들/마감 직원의 담당 표시) ---------- */

  function isPosAllowedCode(code) {
    return POS_SHIFT_CODES.indexOf(normalizeCode(code)) >= 0;
  }

  function clearPosMark(record, empId, day) {
    if (!record || !record.posMarks || !record.posMarks[empId]) return false;
    var key = String(Number(day));
    if (!record.posMarks[empId][key]) return false;
    delete record.posMarks[empId][key];
    if (!Object.keys(record.posMarks[empId]).length) delete record.posMarks[empId];
    return true;
  }

  function isPos(record, empId, day) {
    if (!isPosAllowedCode(cellValue(record, empId, day))) return false;
    var m = record && record.posMarks && record.posMarks[empId];
    return !!(m && m[String(day)] === true);
  }

  function setPosMark(record, empId, day, on) {
    var d = Number(day);
    if (!(d >= 1 && d <= 31)) return false;
    if (!isPosAllowedCode(cellValue(record, empId, d))) return false;
    if (on !== true) { clearPosMark(record, empId, d); return false; }
    if (!record.posMarks || typeof record.posMarks !== 'object') record.posMarks = {};
    var m = record.posMarks[empId] || {};
    m[String(d)] = true;
    record.posMarks[empId] = m;
    return true;
  }

  function togglePosMark(record, empId, day) {
    if (isPos(record, empId, day)) { clearPosMark(record, empId, day); return false; }
    return setPosMark(record, empId, day, true);
  }

  function posCountForDay(record, day) {
    var d = Number(day);
    var n = 0;
    (record.employees || []).forEach(function (emp) {
      var code = cellValue(record, emp.id, d);
      if (code === 'pos' || isPos(record, emp.id, d)) n += 1;
    });
    return n;
  }

  function legacyPosCount(record) {
    var n = 0;
    var c = (record && record.cells) || {};
    Object.keys(c).forEach(function (eid) {
      Object.keys(c[eid] || {}).forEach(function (dayKey) {
        if (normalizeCode(c[eid][dayKey]) === 'pos') n += 1;
      });
    });
    return n;
  }

  /* 그날 포스 담당자 지정 영역: 오픈/미들/마감 배정 직원을 근무조별로 묶어 반환 */
  function posGroupsForDay(record, day, settings) {
    var st = normalizeSettings(settings);
    var groups = [];
    [{ code: 'open', label: '오픈' }, { code: 'middle', label: '미들' }, { code: 'close', label: '마감' }].forEach(function (g) {
      if (g.code === 'middle' && !st.useMiddle) return;
      var emps = [];
      (record.employees || []).forEach(function (emp) {
        if (cellValue(record, emp.id, day) === g.code) emps.push(emp);
      });
      if (emps.length) groups.push({ code: g.code, label: g.label, employees: emps });
    });
    return groups;
  }

  /* 셀 클릭 시 다음 값: 순환 모드면 빈칸→오→미→마→휴→연→반→결→빈칸, 브러시 모드면 선택한 값을 그대로 찍음
     공장(kind='factory')은 빈칸→휴→연→반→결→빈칸만 돕니다(근무조 없음) */
  function nextCellValue(current, brush, kind) {
    var factory = kind === 'factory';
    var order = factory ? FACTORY_CYCLE_ORDER : CYCLE_ORDER;
    if (brush === 'cycle') {
      var idx = order.indexOf(normalizeCode(current));
      if (idx < 0) idx = 0;
      return order[(idx + 1) % order.length];
    }
    if (brush === 'blank') return '';
    if (factory) return OFF_CODES.indexOf(brush) >= 0 ? brush : '';
    if (brush === 'pos') return 'off'; /* 포스는 더 이상 별도 상태가 아닙니다(레거시 값은 cellValue 로만 호환) */
    return normalizeCode(brush) || 'off';
  }

  function setSetting(record, key, value) {
    if (key !== 'useMiddle' && key !== 'splitPos') return false;
    record.settings = normalizeSettings(record.settings);
    record.settings[key] = value === true;
    return true;
  }

  function setDayNote(record, day, text) {
    var d = Number(day);
    if (!(d >= 1 && d <= 31)) return '';
    if (!record.dayNotes || typeof record.dayNotes !== 'object') record.dayNotes = {};
    var note = trimStr(text).slice(0, MAX_DAY_NOTE_LEN);
    if (note) record.dayNotes[String(d)] = note;
    else delete record.dayNotes[String(d)];
    return note;
  }

  function setMonthMemo(record, text) {
    record.monthMemo = String(text === null || text === undefined ? '' : text).replace(/\r\n/g, '\n').slice(0, MAX_MONTH_MEMO_LEN);
    return record.monthMemo;
  }

  /* ---------- 4-2) 연장근무 기록 (매장·공장 관리자 전용 데이터) ---------- */

  function newOvertimeId(record) {
    var existing = {};
    (record.overtimeRecords || []).forEach(function (r) { existing[r.id] = true; });
    var id;
    do {
      overtimeSeq += 1;
      id = 'ot-' + Date.now().toString(36) + '-' + overtimeSeq;
    } while (existing[id]);
    return id;
  }

  /* `18:00~20:00` · `18:00-20:00` · `22:00~01:00`(자정 넘김) → 시간수. 형식이 틀리면 0 */
  function parseTimeRangeHours(range) {
    var m = String(range || '').match(/^\s*(\d{1,2})(?::(\d{2}))?\s*(?:~|-|–|—)\s*(\d{1,2})(?::(\d{2}))?\s*$/);
    if (!m) return 0;
    var sh = Number(m[1]), sm = m[2] ? Number(m[2]) : 0;
    var eh = Number(m[3]), em = m[4] ? Number(m[4]) : 0;
    if (sh > 24 || eh > 24 || sm > 59 || em > 59) return 0;
    var start = sh * 60 + sm;
    var end = eh * 60 + em;
    if (end < start) end += 24 * 60;
    var diff = (end - start) / 60;
    if (!(diff > 0) || diff > 24) return 0;
    return Math.round(diff * 100) / 100;
  }

  /* 연장근무 시간 계산: range = 시작~종료(자정 넘김 계산, 시간수를 넣은 경우 그 값), 프리셋 = 고정, custom = 0.5~12시간 직접 입력 */
  function resolveOvertimeHours(timeType, hoursInput, timeRange) {
    var info = OVERTIME_TIME_TYPES[timeType];
    if (!info) return { hours: 0, error: '시간 구분을 선택하세요.' };
    var rangeErr = { hours: 0, error: '연장근무 시간은 0.5~12시간 사이로 입력하세요.' };
    if (timeType === 'range') {
      var parsed = parseTimeRangeHours(timeRange);
      if (parsed > 0) {
        if (parsed < OVERTIME_MIN_HOURS || parsed > OVERTIME_MAX_HOURS) return rangeErr;
        return { hours: parsed, error: '' };
      }
      var rawHours = trimStr(hoursInput);
      if (rawHours !== '') {
        var h = Number(rawHours);
        if (!isFinite(h) || h < OVERTIME_MIN_HOURS || h > OVERTIME_MAX_HOURS) return rangeErr;
        return { hours: Math.round(h * 100) / 100, error: '' };
      }
      return { hours: 0, error: '시간 지정은 시작~종료 시간(예: 18:00~20:00)을 입력하세요.' };
    }
    if (timeType === 'custom') {
      var rawCustom = trimStr(hoursInput);
      var hc = Number(rawCustom);
      if (rawCustom === '' || !isFinite(hc) || hc < OVERTIME_MIN_HOURS || hc > OVERTIME_MAX_HOURS) return rangeErr;
      return { hours: Math.round(hc * 100) / 100, error: '' };
    }
    return { hours: info.hours, error: '' };
  }

  function overtimeTimeLabel(rec) {
    if (!rec) return '';
    var info = OVERTIME_TIME_TYPES[rec.timeType];
    return info ? info.label : String(rec.timeType || '');
  }

  /* 입력값(직원·날짜·시간·사유) 검증 후 공통 필드로 반환 */
  function buildOvertimeFields(record, input, monthKey) {
    var p = input || {};
    var empId = trimStr(p.empId).slice(0, MAX_OVERTIME_ID_LEN);
    var empName = '';
    if (empId) {
      var emp = null;
      (record.employees || []).forEach(function (e) { if (e.id === empId) emp = e; });
      if (!emp) return { error: '명단에서 직원을 찾을 수 없습니다.' };
      empName = emp.name;
    } else {
      empName = trimStr(p.empName).slice(0, MAX_NAME_LEN);
      if (!empName) return { error: '직원을 선택하거나 이름을 입력하세요.' };
    }
    var date = trimStr(p.date);
    if (!isValidDateStr(date)) return { error: '날짜를 YYYY-MM-DD 형식으로 입력하세요.' };
    if (isValidMonth(monthKey) && date.slice(0, 7) !== monthKey) return { error: '이 달(' + monthKey + ') 안의 날짜만 등록할 수 있습니다.' };
    var timeType = OVERTIME_TIME_TYPES[p.timeType] ? p.timeType : '';
    if (!timeType) return { error: '시간 구분을 선택하세요.' };
    var timeRange = timeType === 'range' ? trimStr(p.timeRange).slice(0, MAX_TIME_RANGE_LEN) : '';
    var hr = resolveOvertimeHours(timeType, p.hours, timeRange);
    if (hr.error) return { error: hr.error };
    var reason = trimStr(p.reason).slice(0, MAX_REASON_LEN);
    if (!reason) return { error: '사유를 입력하세요.' };
    return {
      error: '',
      fields: {
        empId: empId,
        empName: empName,
        date: date,
        timeType: timeType,
        timeRange: timeRange,
        hours: hr.hours,
        reason: reason
      }
    };
  }

  function addOvertimeRecord(record, input, monthKey, account) {
    if (!Array.isArray(record.overtimeRecords)) record.overtimeRecords = [];
    var built = buildOvertimeFields(record, input, monthKey);
    if (built.error) return { ok: false, error: built.error };
    var f = built.fields;
    var overtime = {
      id: newOvertimeId(record),
      empId: f.empId,
      empName: f.empName,
      date: f.date,
      timeType: f.timeType,
      timeRange: f.timeRange,
      hours: f.hours,
      reason: f.reason,
      updatedAt: new Date().toISOString(),
      updatedBy: accountLabel(account).slice(0, MAX_UPDATED_BY_LEN)
    };
    record.overtimeRecords.push(overtime);
    return { ok: true, overtime: overtime };
  }

  function updateOvertimeRecord(record, id, input, monthKey, account) {
    var target = null;
    (record.overtimeRecords || []).forEach(function (r) { if (r.id === id) target = r; });
    if (!target) return '연장근무 기록을 찾을 수 없습니다.';
    var built = buildOvertimeFields(record, input, monthKey);
    if (built.error) return built.error;
    var f = built.fields;
    target.empId = f.empId;
    target.empName = f.empName;
    target.date = f.date;
    target.timeType = f.timeType;
    target.timeRange = f.timeRange;
    target.hours = f.hours;
    target.reason = f.reason;
    target.updatedAt = new Date().toISOString();
    target.updatedBy = accountLabel(account).slice(0, MAX_UPDATED_BY_LEN);
    return '';
  }

  function removeOvertimeRecord(record, id) {
    var before = (record.overtimeRecords || []).length;
    record.overtimeRecords = (record.overtimeRecords || []).filter(function (r) { return r.id !== id; });
    return record.overtimeRecords.length !== before;
  }

  function sortedOvertimeRecords(record) {
    var list = ((record && record.overtimeRecords) || []).slice();
    list.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.empName !== b.empName) return a.empName < b.empName ? -1 : 1;
      var ai = String(a.id || ''), bi = String(b.id || '');
      return ai < bi ? -1 : (ai > bi ? 1 : 0);
    });
    return list;
  }

  function overtimeSummary(record) {
    var list = (record && record.overtimeRecords) || [];
    var hours = 0;
    list.forEach(function (r) { hours += Number(r.hours) || 0; });
    return { count: list.length, hours: Math.round(hours * 100) / 100 };
  }

  /* ---------- 4-2) 입사일 기반 연차 자동 계산 · 직접 보정(±일) · 연간 사용량/잔여 ---------- */

  function normalizeHireDate(value) {
    var s = trimStr(value);
    return (s && isValidDateStr(s)) ? s : '';
  }

  /* 연차 직접 보정값(±일) 파싱 — 빈칸 = 0, 0.5 단위 반올림, ±365일 범위 */
  function parseLeaveAdjust(value) {
    var s = trimStr(value);
    if (!s) return { ok: true, value: 0 };
    var n = Number(s.replace(/,/g, '.'));
    if (!isFinite(n)) return { ok: false, value: 0 };
    n = Math.round(n * 2) / 2;
    if (n > MAX_LEAVE_ADJUST) n = MAX_LEAVE_ADJUST;
    if (n < -MAX_LEAVE_ADJUST) n = -MAX_LEAVE_ADJUST;
    return { ok: true, value: n === 0 ? 0 : n };
  }

  function normalizeLeaveAdjust(value) {
    var r = parseLeaveAdjust(value);
    return r.ok ? r.value : 0;
  }

  function formatAdjustDays(n) {
    var v = normalizeLeaveAdjust(n);
    if (v > 0) return '+' + formatDays(v);
    return formatDays(v);
  }

  /* 입력칸(value)용 — 0이면 빈칸으로 두어 placeholder(0)가 보이게 */
  function leaveAdjustInputValue(n) {
    var v = normalizeLeaveAdjust(n);
    return v === 0 ? '' : formatDays(v);
  }

  /* 'YYYY-MM-DD' 두 날짜의 만 개월 수 (floor) */
  function wholeMonthsBetween(fromDate, toDate) {
    if (!isValidDateStr(fromDate) || !isValidDateStr(toDate)) return 0;
    var fy = Number(fromDate.slice(0, 4)), fm = Number(fromDate.slice(5, 7)), fd = Number(fromDate.slice(8, 10));
    var ty = Number(toDate.slice(0, 4)), tm = Number(toDate.slice(5, 7)), td = Number(toDate.slice(8, 10));
    var months = (ty - fy) * 12 + (tm - fm);
    if (td < fd) months -= 1;
    return months;
  }

  /* 보고 있는 연도의 연차 기준일 — 올해면 오늘, 과거/미래 연도면 그 해 12-31 */
  function leaveRefDateForYear(year, todayStr) {
    var y = String(year || '').slice(0, 4);
    var today = String(todayStr || util.todayKST());
    if (y === today.slice(0, 4)) return today;
    return y + '-12-31';
  }

  /*
   * 연차 부여 일수 — 노션 수식 그대로:
   *   if(year(now()) == year(입사일), floor(dateBetween(now(), 입사일, "months")),
   *      min(15 + floor((year(now()) - year(입사일) - 1) / 2), 25))
   *  + 예외 직접 보정(leaveAdjust, ±일 · 0.5 단위)
   */
  function computeAnnualLeaveQuota(emp, refDate) {
    var e = emp || {};
    var hire = normalizeHireDate(e.hireDate);
    var adjust = normalizeLeaveAdjust(e.leaveAdjust);
    var ref = isValidDateStr(refDate) ? String(refDate) : util.todayKST();
    var refYear = Number(ref.slice(0, 4));
    if (!hire) {
      var onlyTotal = Math.round(Math.max(0, adjust) * 2) / 2;
      return { hasHireDate: false, hireDate: '', hireYear: null, refDate: ref, refYear: refYear, base: null, adjust: adjust, total: onlyTotal };
    }
    var hireYear = Number(hire.slice(0, 4));
    var base;
    if (refYear < hireYear) base = 0;
    else if (refYear === hireYear) base = Math.max(0, wholeMonthsBetween(hire, ref));
    else base = Math.min(ANNUAL_LEAVE_BASE + Math.floor((refYear - hireYear - 1) / 2), ANNUAL_LEAVE_MAX);
    var total = Math.round(Math.max(0, base + adjust) * 2) / 2;
    return { hasHireDate: true, hireDate: hire, hireYear: hireYear, refDate: ref, refYear: refYear, base: base, adjust: adjust, total: total };
  }

  /* 연간 사용량 — 보고 있는 연도(YYYY-*)의 해당 점포/공장 전체 월 데이터에서 연차(1일) + 반차(0.5일) 합산 */
  function computeAnnualLeaveUsage(data, storeId, empOrId, year) {
    var y = String(year || '').slice(0, 4);
    if (!data || !data.months || !y) return 0;
    var isObj = !!(empOrId && typeof empOrId === 'object');
    var empId = isObj ? String(empOrId.id || '') : String(empOrId || '');
    var empName = isObj ? trimStr(empOrId.name) : '';
    var total = 0;
    Object.keys(data.months).forEach(function (mk) {
      if (String(mk).slice(0, 4) !== y) return;
      var bucket = data.months[mk] || {};
      var rec = bucket[storeId];
      if (!rec) return;
      var c = rec.cells && rec.cells[empId];
      if (!c && empName && Array.isArray(rec.employees)) {
        /* 월마다 직원 id가 새로 발급된 경우(명단을 새로 만든 달)에는 같은 이름의 직원으로 안전하게 연결 */
        for (var i = 0; i < rec.employees.length; i++) {
          if (trimStr(rec.employees[i].name) === empName) { c = rec.cells && rec.cells[rec.employees[i].id]; break; }
        }
      }
      if (!c) return;
      Object.keys(c).forEach(function (dayKey) {
        var m = MARKS[normalizeCode(c[dayKey])];
        if (m && m.annualHalf) total += m.annualHalf;
      });
    });
    return Math.round(total * 10) / 10;
  }

  /* 부여 · 연간 사용 · 잔여 연차 한 묶음 */
  function computeLeaveStatus(emp, data, storeId, year, todayStr) {
    var y = String(year || '').slice(0, 4);
    var refDate = leaveRefDateForYear(y, todayStr);
    var quota = computeAnnualLeaveQuota(emp, refDate);
    var usedYear = computeAnnualLeaveUsage(data, storeId, emp, y);
    var remaining = Math.round((quota.total - usedYear) * 10) / 10;
    return { quota: quota, usedYear: usedYear, remaining: remaining, over: remaining < 0, year: y, refDate: refDate, showLeave: quota.hasHireDate || quota.adjust !== 0 };
  }

  function leaveQuotaDetailText(quota) {
    if (!quota.hasHireDate) {
      return quota.adjust !== 0 ? ('보정 ' + formatAdjustDays(quota.adjust) + '일') : '입사일 미입력';
    }
    var text = '자동 ' + formatDays(quota.base);
    if (quota.adjust > 0) text += ' + 보정 ' + formatDays(quota.adjust);
    else if (quota.adjust < 0) text += ' − 보정 ' + formatDays(-quota.adjust);
    return text;
  }

  function leaveStatusText(st) {
    var q = st.quota;
    var remain = st.remaining < 0 ? ('초과 ' + formatDays(-st.remaining) + '일') : ('잔여 ' + formatDays(st.remaining) + '일');
    return '부여 ' + formatDays(q.total) + '일 (' + leaveQuotaDetailText(q) + ') · 사용 ' + formatDays(st.usedYear) + '일 · ' + remain;
  }

  function leaveTitleText(emp, st) {
    var q = st.quota;
    var bits = [];
    if (q.hasHireDate) bits.push('입사일 ' + q.hireDate);
    bits.push('기준일 ' + q.refDate);
    bits.push('부여 ' + formatDays(q.total) + '일 (' + leaveQuotaDetailText(q) + ')');
    bits.push('연간 사용 ' + formatDays(st.usedYear) + '일');
    bits.push(st.remaining < 0 ? ('잔여 ' + formatDays(st.remaining) + '일 (초과)') : ('잔여 ' + formatDays(st.remaining) + '일'));
    if (emp && emp.leaveAdjustMemo) bits.push('보정 메모: ' + emp.leaveAdjustMemo);
    return bits.join(' · ');
  }

  /* 전체 표 우측 요약 열 — 입사일(또는 보정)이 있는 직원만 연차 잔여/초과 표시 */
  function tableLeaveSummaryHtml(emp, st) {
    var over = st.remaining < 0;
    var label = over
      ? ('연차 초과 ' + formatDays(-st.remaining) + '일')
      : ('연차 ' + formatDays(st.remaining) + ' / ' + formatDays(st.quota.total) + '일');
    return '<div class="sched-sum-sub sched-sum-leave' + (over ? ' is-over' : '') + '" data-sched-row="leave"' +
      ' data-leave-remaining="' + esc(formatDays(st.remaining)) + '" data-leave-total="' + esc(formatDays(st.quota.total)) + '" data-leave-used="' + esc(formatDays(st.usedYear)) + '"' +
      ' title="' + esc(leaveTitleText(emp, st)) + '">' + esc(label) + '</div>';
  }

  /* 월간 캘린더 하단 누적 요약 칩 — 인쇄(본문 달력 칸)에는 나오지 않게 sched-no-print */
  function calendarLeaveChipHtml(emp, st) {
    var over = st.remaining < 0;
    var label = over
      ? ('연차 초과 ' + formatDays(-st.remaining) + '일')
      : ('연차 잔여 ' + formatDays(st.remaining) + '일');
    return '<span class="sched-cal-leave sched-no-print' + (over ? ' is-over' : '') + '" data-cal-leave-emp="' + esc(emp.id) + '" title="' + esc(leaveTitleText(emp, st)) + '">' + esc(label) + '</span>';
  }

  function calendarLeaveChipFor(emp, data, storeId, year, todayStr) {
    var st = computeLeaveStatus(emp, data, storeId, year, todayStr);
    if (!st.showLeave) return '';
    return calendarLeaveChipHtml(emp, st);
  }

  /* 직원 관리 모달 행 아래 실시간 요약 한 줄 */
  function empLeaveStatusLineHtml(emp, st) {
    if (!st.quota.hasHireDate && st.quota.adjust === 0) {
      return '<span class="sched-em-leave-title">연차</span> 입사일을 입력하면 자동 계산됩니다 · 사용 ' + esc(formatDays(st.usedYear)) + '일';
    }
    return '<span class="sched-em-leave-title">연차</span> ' + esc(leaveStatusText(st)) +
      (emp && emp.leaveAdjustMemo ? ' <span class="sched-em-leave-memo">메모: ' + esc(emp.leaveAdjustMemo) + '</span>' : '');
  }

  function empLeaveSummaryHtml(emp, st) {
    var over = st.remaining < 0;
    return '<div class="sched-em-leave-summary' + (over ? ' is-over' : '') + '" data-em-leave-summary="' + esc(emp.id) + '">' +
      empLeaveStatusLineHtml(emp, st) +
    '</div>';
  }

  /* ---------- 5) 계산 (요약 · 일별 인원 · 상태 · CSV) ---------- */

  function computeRowSummary(record, empId) {
    var s = {
      open: 0, middle: 0, close: 0, pos: 0,
      off: 0, annual: 0, half: 0, absent: 0,
      annualHalf: 0, target: clampTarget(record.target), diff: 0, state: 'even', label: '충족'
    };
    var c = (record.cells && record.cells[empId]) || {};
    Object.keys(c).forEach(function (dayKey) {
      var m = MARKS[normalizeCode(c[dayKey])];
      if (!m) return;
      if (m.kind === 'work') s[m.code] += 1;
      else {
        s[m.code] += 1;
        if (m.annualHalf) s.annualHalf += m.annualHalf;
      }
    });
    s.diff = s.target - s.off;
    if (s.off > s.target) { s.state = 'over'; s.label = '초과 ' + (s.off - s.target); }
    else if (s.off < s.target) { s.state = 'under'; s.label = '부족 ' + (s.target - s.off); }
    else { s.state = 'even'; s.label = '충족'; }
    return s;
  }

  function dayOffBreakdown(record, day) {
    var b = { off: 0, annual: 0, half: 0, absent: 0, total: 0 };
    (record.employees || []).forEach(function (emp) {
      var m = MARKS[cellValue(record, emp.id, day)];
      if (!m || m.kind !== 'off') return;
      b[m.code] += 1;
      b.total += m.dayWeight;
    });
    b.total = Math.round(b.total * 10) / 10;
    return b;
  }

  function dayShiftCounts(record, day) {
    var b = { open: 0, middle: 0, close: 0, pos: 0 };
    (record.employees || []).forEach(function (emp) {
      var code = cellValue(record, emp.id, day);
      if (code === 'open' || code === 'middle' || code === 'close') b[code] += 1;
      /* pos = 오픈/미들/마감 포스 담당자 수(+ 예전 'pos' 셀 값 호환) */
      if (code === 'pos' || isPos(record, emp.id, day)) b.pos += 1;
    });
    return b;
  }

  function computeDayOff(record, day) {
    return dayOffBreakdown(record, day).total;
  }

  function dayOffTitle(record, day) {
    var b = dayOffBreakdown(record, day);
    var sc = dayShiftCounts(record, day);
    var parts = [];
    if (b.off) parts.push('휴 ' + b.off);
    if (b.annual) parts.push('연차 ' + b.annual);
    if (b.half) parts.push('반차 ' + b.half);
    if (b.absent) parts.push('결근 ' + b.absent);
    var title = day + '일 휴무 ' + formatDays(b.total) + '명' + (parts.length ? ' (' + parts.join(' · ') + ')' : '');
    if (sc.open + sc.middle + sc.close + sc.pos > 0) {
      title += ' · 오픈 ' + sc.open + ' · 미들 ' + sc.middle + ' · 마감 ' + sc.close + ' · 포스 ' + sc.pos;
    }
    return title;
  }

  function dayShiftTitle(record, day) {
    var sc = dayShiftCounts(record, day);
    var b = dayOffBreakdown(record, day);
    var any = sc.open + sc.middle + sc.close + sc.pos + b.total > 0;
    var shorts = [];
    if (any && sc.open === 0) shorts.push('오픈 0명');
    if (any && sc.close === 0) shorts.push('마감 0명');
    return day + '일 근무조 — 오픈 ' + sc.open + ' · 미들 ' + sc.middle + ' · 마감 ' + sc.close + ' · 포스 ' + sc.pos +
      (shorts.length ? ' (' + shorts.join(', ') + ' — 인력 부족)' : '');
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

  function totalShiftCounts(record) {
    var t = { open: 0, middle: 0, close: 0, pos: 0 };
    (record.employees || []).forEach(function (emp) {
      var s = computeRowSummary(record, emp.id);
      t.open += s.open; t.middle += s.middle; t.close += s.close;
    });
    for (var d = 1; d <= 31; d++) t.pos += posCountForDay(record, d);
    return t;
  }

  /* 그 달 1일부터 day까지의 누적 휴무('off') 횟수 */
  function cumulativeOffCount(record, empId, day) {
    var end = Number(day);
    if (!(end >= 1)) return 0;
    var c = (record && record.cells && record.cells[empId]) || {};
    var n = 0;
    for (var d = 1; d <= end && d <= 31; d++) {
      if (normalizeCode(c[String(d)]) === 'off') n += 1;
    }
    return n;
  }

  function offCumulativeMap(record) {
    var map = {};
    (record.employees || []).forEach(function (emp) {
      var c = (record.cells && record.cells[emp.id]) || {};
      var obj = {};
      var n = 0;
      for (var d = 1; d <= 31; d++) {
        if (normalizeCode(c[String(d)]) === 'off') n += 1;
        if (n > 0) obj[d] = n;
      }
      map[emp.id] = obj;
    });
    return map;
  }

  function calendarDayBuckets(record) {
    var buckets = [];
    for (var d = 1; d <= 31; d++) buckets[d] = { open: [], middle: [], close: [], pos: [], off: [] };
    (record.employees || []).forEach(function (emp) {
      var c = (record.cells && record.cells[emp.id]) || {};
      Object.keys(c).forEach(function (dayKey) {
        var day = Number(dayKey);
        if (!(day >= 1 && day <= 31)) return;
        var code = normalizeCode(c[dayKey]);
        if (!code) return;
        if (code === 'pos') buckets[day].pos.push(emp); /* 예전 포스 셀 값 — 안전 호환 */
        else if (WORK_CODES.indexOf(code) >= 0) buckets[day][code].push(emp);
        else if (OFF_CODES.indexOf(code) >= 0) buckets[day].off.push({ emp: emp, code: code });
      });
    });
    return buckets;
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

  function overtimeCsvFilename(targetDef, monthKey) {
    var storeName = targetDef && targetDef.name ? String(targetDef.name) : '점포';
    return ('연장근무_' + storeName + '_' + monthKey + '.csv').replace(/[\\/:*?"<>|]/g, '_');
  }

  function buildCsv(record, targetDef, monthKey) {
    var days = util.daysInMonth(monthKey);
    var lines = [];
    var st = statusInfo(record);
    var sdef = normalizeSettings(record.settings);
    var factory = isFactoryTarget(targetDef);
    lines.push(['스케줄', targetDef ? targetDef.name : '', monthKey].map(csvCell).join(','));
    lines.push(['월 기준 휴무', clampTarget(record.target) + '회', '제출 상태', st.label].map(csvCell).join(','));
    if (record.status === 'submitted') {
      lines.push(['제출자', submittedByLabel(record), '제출 시각', util.formatDateTime(record.submittedAt)].map(csvCell).join(','));
    }
    lines.push('');
    var head = factory ? ['직원', '파트', '직책', '메모'] : ['직원', '직책', '메모'];
    for (var d = 1; d <= days; d++) head.push(d + '일(' + WEEK[weekdayOf(monthKey, d)] + ')');
    head.push('휴무(회)', '기준(회)', '연차·반차', '상태');
    lines.push(head.map(csvCell).join(','));
    (record.employees || []).forEach(function (emp) {
      var row = factory ? [emp.name, partNameOf(targetDef, emp.part), emp.role || '', emp.memo || ''] : [emp.name, emp.role || '', emp.memo || ''];
      for (var day = 1; day <= days; day++) {
        var m = MARKS[cellValue(record, emp.id, day)];
        var posCsv = sdef.splitPos && isPos(record, emp.id, day);
        row.push(m ? (posCsv ? m.symbol + '(포)' : m.symbol) : '');
      }
      var s = computeRowSummary(record, emp.id);
      row.push(String(s.off), String(s.target), formatDays(s.annualHalf), s.label);
      lines.push(row.map(csvCell).join(','));
    });
    lines.push('');
    var foot = factory ? ['일별 휴무 인원', '', '', ''] : ['일별 휴무 인원', '', ''];
    for (var day2 = 1; day2 <= days; day2++) foot.push(formatDays(computeDayOff(record, day2)));
    foot.push('총 휴무', String(totalOff(record)) + '회', '연차·반차', formatDays(totalAnnualHalf(record)));
    lines.push(foot.map(csvCell).join(','));
    if (factory) return '\uFEFF' + lines.join('\r\n') + '\r\n'; /* 공장은 근무조 행 없음 */
    var footShift = ['일별 근무조', '', ''];
    for (var day3 = 1; day3 <= days; day3++) {
      var sc = dayShiftCounts(record, day3);
      var toks = ['오픈 ' + sc.open];
      if (sdef.useMiddle) toks.push('미들 ' + sc.middle);
      toks.push('마감 ' + sc.close);
      if (sdef.splitPos) toks.push('포스 ' + sc.pos);
      footShift.push(toks.join(' / '));
    }
    var tot = totalShiftCounts(record);
    footShift.push('총 근무조', '오픈 ' + tot.open + ' / 마감 ' + tot.close);
    lines.push(footShift.map(csvCell).join(','));
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function buildOvertimeCsv(record, targetDef, monthKey) {
    var lines = [];
    lines.push(['연장근무 기록', targetDef ? targetDef.name : '', monthKey].map(csvCell).join(','));
    lines.push('');
    lines.push(['날짜', '요일', '직원', '시간 구분', '시간', '시간수(h)', '사유', '수정일', '작성자'].map(csvCell).join(','));
    sortedOvertimeRecords(record).forEach(function (rec) {
      lines.push([
        rec.date,
        WEEK[weekdayOfDate(rec.date)],
        rec.empName,
        overtimeTimeLabel(rec),
        rec.timeType === 'range' ? (rec.timeRange || '') : '',
        formatHours(rec.hours),
        rec.reason || '',
        rec.updatedAt ? util.formatDateTime(rec.updatedAt) : '',
        rec.updatedBy || ''
      ].map(csvCell).join(','));
    });
    lines.push('');
    var sum = overtimeSummary(record);
    lines.push(['총 건수', String(sum.count) + '건', '총 시간', formatHours(sum.hours) + '시간'].map(csvCell).join(','));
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
      },
      saveNotice: function (monthKey, notice) {
        if (!data) data = emptyData();
        if (!data.notices || typeof data.notices !== 'object') data.notices = {};
        if (notice) data.notices[monthKey] = notice;
        else delete data.notices[monthKey];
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
   * Firebase 실시간 어댑터
   *  · 일반 스케줄: hareharePortal/shared/schedules/{YYYY-MM}/{storeId} (승인된 활성 직원 읽기 / 관리자 계열 쓰기)
   *  · 연장근무 기록: hareharePortal/shared/scheduleOvertime/{YYYY-MM}/{storeId} (관리자 계열 전용 읽기/쓰기)
   *    overtimeRecords(사유 포함)는 schedules 문서에 넣지 않고 관리자 전용 경로에 분리 저장합니다.
   */
  function extractOvertimeRecords(entry) {
    if (Array.isArray(entry)) return entry;
    if (entry && Array.isArray(entry.overtimeRecords)) return entry.overtimeRecords;
    if (entry && typeof entry === 'object' && entry.overtimeRecords && typeof entry.overtimeRecords === 'object') {
      return Object.keys(entry.overtimeRecords).map(function (k) { return entry.overtimeRecords[k]; });
    }
    return [];
  }

  function createFirebaseAdapter(initialAccount) {
    var account = initialAccount !== undefined ? initialAccount : ((auth && auth.getAccount) ? auth.getAccount() : null);
    var otAllowed = canWriteOvertimeRole(account);
    var mainRaw = null;
    var otRaw = null;
    var mainSeen = false;
    var otSettled = !otAllowed;
    var subscribed = false;
    var cbRef = null;
    var errRef = null;
    var offs = [];
    var otSig = {};

    function buildData() {
      var months = {};
      var notices = {};
      var mainMonths = (mainRaw && typeof mainRaw === 'object') ? mainRaw : {};
      Object.keys(mainMonths).forEach(function (mk) {
        var bucket = mainMonths[mk];
        if (!bucket || typeof bucket !== 'object') return;
        if (bucket._notice) {
          var nt = normalizeMonthNotice(bucket._notice);
          if (nt && isValidMonth(mk)) notices[mk] = nt;
        }
        months[mk] = {};
        Object.keys(bucket).forEach(function (sid) {
          if (String(sid).charAt(0) === '_') return; /* _notice 같은 공통 메타 키는 스케줄 레코드가 아닙니다 */
          var raw = bucket[sid];
          if (!raw || typeof raw !== 'object') return;
          var rec = Object.assign({}, raw);
          if (otAllowed) {
            var otEntry = otRaw && otRaw[mk] && otRaw[mk][sid];
            rec.overtimeRecords = otEntry ? extractOvertimeRecords(otEntry) : [];
          } else {
            delete rec.overtimeRecords;
          }
          months[mk][sid] = rec;
        });
      });
      return normalizeData({ months: months, notices: notices });
    }

    function rememberOtSigs() {
      Object.keys(otRaw || {}).forEach(function (mk) {
        var bucket = otRaw[mk] || {};
        Object.keys(bucket).forEach(function (sid) {
          otSig[mk + '/' + sid] = JSON.stringify(extractOvertimeRecords(bucket[sid]));
        });
      });
    }

    function emit() {
      if (!subscribed || !cbRef || !mainSeen || !otSettled) return;
      cbRef(buildData());
    }

    return {
      id: 'firebase',
      async: true,
      label: REALTIME_LABEL,
      basePath: FUTURE_BASE_PATH,
      overtimeBasePath: OVERTIME_BASE_PATH,
      pathFor: function (monthKey, storeId) { return FUTURE_BASE_PATH + '/' + monthKey + '/' + storeId; },
      overtimePathFor: function (monthKey, storeId) { return OVERTIME_BASE_PATH + '/' + monthKey + '/' + storeId; },
      subscribe: function (cb, errCb) {
        cbRef = cb;
        errRef = errCb;
        subscribed = true;
        if (!store || typeof store.onValue !== 'function') {
          if (errCb) errCb(new Error('Firebase 저장소를 사용할 수 없습니다.'));
          return function () {};
        }
        offs.push(store.onValue(FUTURE_BASE_PATH, function (raw) {
          mainRaw = (raw && typeof raw === 'object') ? raw : {};
          mainSeen = true;
          emit();
        }, function (err) {
          if (errRef) errRef(err);
        }));
        if (otAllowed) {
          offs.push(store.onValue(OVERTIME_BASE_PATH, function (raw) {
            otRaw = (raw && typeof raw === 'object') ? raw : {};
            rememberOtSigs();
            otSettled = true;
            emit();
          }, function () {
            /* 연장근무 경로 권한이 없어도 일반 스케줄은 그대로 보여 줍니다. */
            otRaw = {};
            otSettled = true;
            emit();
          }));
        } else {
          otSettled = true;
        }
        return function () {
          subscribed = false;
          var list = offs.slice();
          offs = [];
          list.forEach(function (off) { try { if (off) off(); } catch (e) { /* ignore */ } });
        };
      },
      saveMonth: function (monthKey, storeId, record) {
        if (!store || typeof store.set !== 'function') return false;
        var main = JSON.parse(JSON.stringify(record));
        delete main.overtimeRecords; /* 연장근무는 관리자 전용 경로에만 저장 */
        var p;
        try {
          p = store.set(FUTURE_BASE_PATH + '/' + monthKey + '/' + storeId, main);
        } catch (e) {
          return Promise.reject(e);
        }
        var writes = [p];
        if (otAllowed) {
          var key = monthKey + '/' + storeId;
          var otList = record.overtimeRecords || [];
          var sig = JSON.stringify(otList);
          if (otSig[key] !== sig) {
            try {
              var p2 = store.set(OVERTIME_BASE_PATH + '/' + monthKey + '/' + storeId, {
                overtimeRecords: otList,
                updatedAt: record.updatedAt || new Date().toISOString()
              });
              if (p2 && typeof p2.then === 'function') {
                writes.push(p2.then(function () { otSig[key] = sig; }));
              } else {
                otSig[key] = sig;
              }
            } catch (e2) { /* ignore */ }
          }
        }
        if (writes.length > 1) return Promise.all(writes).then(function () { return true; });
        if (p && typeof p.then === 'function') return p.then(function () { return true; });
        return p;
      },
      /* 월별 법정공휴일·공지 — shared/schedules/{YYYY-MM}/_notice 공통 키(전 점포·공장 공통).
         게시된 schedules 규칙의 $store 검증(target 1~31 숫자 · status draft|submitted)을 맞추기 위해
         target: 1, status: 'submitted' 를 함께 저장하고, 화면(buildData)은 '_' 로 시작하는 키를 레코드에서 제외합니다. */
      noticePathFor: function (monthKey) { return FUTURE_BASE_PATH + '/' + monthKey + '/_notice'; },
      saveNotice: function (monthKey, notice) {
        if (!store || typeof store.set !== 'function') return false;
        var path = FUTURE_BASE_PATH + '/' + monthKey + '/_notice';
        var payload = null;
        if (notice) {
          payload = {
            target: 1,
            status: 'submitted',
            holidays: notice.holidays,
            memo: notice.memo,
            updatedAt: notice.updatedAt || new Date().toISOString(),
            updatedBy: notice.updatedBy || ''
          };
        }
        try {
          var pn = store.set(path, payload);
          if (pn && typeof pn.then === 'function') return pn.then(function () { return true; });
          return pn;
        } catch (e) {
          return Promise.reject(e);
        }
      }
    };
  }

  function createAdapter(mode) {
    return mode === 'firebase' ? createFirebaseAdapter() : createLocalAdapter();
  }

  /* ---------- 7) HTML 빌더 ---------- */

  function previewBadgeHtml(mode) {
    if (mode === 'realtime') {
      return '<span class="badge badge-ok sched-preview-badge" title="Firebase 실시간 동기화">' + esc(REALTIME_LABEL) + '</span>';
    }
    if (mode === 'login') {
      return '<span class="badge badge-warn sched-preview-badge" title="로그인 후 실시간 스케줄을 볼 수 있습니다.">' + esc(LOGIN_LABEL) + '</span>';
    }
    return '<span class="badge badge-accent sched-preview-badge" title="운영 DB가 아닌 이 기기 브라우저(localStorage)에만 저장됩니다.">' + esc(PREVIEW_LABEL) + '</span>';
  }

  function syncBadgeMode(state) {
    if (!state || !state.firebase) return '';
    return (state.locked || !state.account) ? 'login' : 'realtime';
  }

  function syncBannerHtml(state) {
    if (state && state.firebase) {
      if (state.locked) return '';
      return '<div class="banner banner-info sched-preview-banner sched-no-print" data-sched-realtime-banner><span><strong>' + esc(REALTIME_LABEL) + '</strong> — Firebase에 실시간으로 저장되어 모든 직원이 같은 스케줄을 확인합니다.</span></div>';
    }
    return '<div class="banner banner-info sched-preview-banner sched-no-print"><span><strong>' + esc(PREVIEW_LABEL) + '</strong> — 이 기기 브라우저(localStorage)에만 자동 저장됩니다. 운영 DB 저장 0건.</span></div>';
  }

  function loginRequiredHtml(state) {
    var account = state && state.account;
    var head = '<div class="page-head sched-page-head">' +
        '<div>' +
          '<span class="eyebrow">SCHEDULE · SHIFT</span>' +
          '<h2>스케줄</h2>' +
          '<p>점포·공장별 월간 근무·휴무표를 실시간으로 확인합니다.</p>' +
        '</div>' +
        '<div class="page-actions sched-page-actions">' + previewBadgeHtml('login') + '</div>' +
      '</div>';
    var detail = account
      ? '로그인은 되어 있지만 승인된 직원 권한이 없어 스케줄을 불러오지 못했습니다. 관리자 승인 후 다시 확인해 주세요.'
      : '승인된 직원이 로그인하면 실시간 스케줄을 확인하고 작성할 수 있습니다.';
    return head +
      '<section class="card empty sched-locked" data-sched-locked role="note">' +
        '<p class="sched-locked-title"><strong>🔒 ' + esc(LOGIN_REQUIRED_MESSAGE) + '</strong></p>' +
        '<p class="hint">' + esc(detail) + '</p>' +
        (account ? '' : '<button type="button" class="btn btn-primary" data-action="sched-login">로그인</button>') +
      '</section>';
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

  function hubCardHtml(t, bucket, monthKey) {
    var rec = bucket[t.id];
    var st = statusInfo(rec);
    var count = rec ? (rec.employees || []).length : 0;
    var target = rec ? clampTarget(rec.target) : DEFAULT_TARGET;
    var filled = rec ? filledCellCount(rec) : 0;
    var overtimeCount = rec && rec.overtimeRecords ? rec.overtimeRecords.length : 0;
    var progress = filled > 0 ? ('입력 ' + filled + '칸') : '아직 입력 없음';
    if (overtimeCount > 0) progress += ' · 연장근무 ' + overtimeCount + '건';
    var factory = t.kind === 'factory';
    var kindLabel = factory ? '공장' : '매장';
    var parts = factory ? visibleParts(t) : [];
    var partsLine = '';
    if (factory && parts.length) {
      partsLine = '<div class="sched-store-parts" data-store-parts>파트 <strong>' + parts.length + '개</strong> · ' +
        esc(parts.map(function (p) { return p.name; }).join(' · ')) + '</div>';
    }
    var badge = factory ? '휴무 달력 보기 →' : '월간 표 보기 →';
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
      partsLine +
      '<div class="sched-store-foot">' +
        '<span class="sched-store-progress">' + esc(progress) + '</span>' +
        '<span class="sched-store-go" aria-hidden="true">' + badge + '</span>' +
      '</div>' +
    '</a>';
  }

  function hubHtml(data, state, targets, todayStr, account) {
    var monthKey = state.month;
    var todayMonth = String(todayStr || util.todayKST()).slice(0, 7);
    var bucket = (data.months && data.months[monthKey]) || {};
    var list = targets || [];
    var storeTargets = list.filter(function (t) { return t.kind !== 'factory'; });
    var factoryTargets = list.filter(function (t) { return t.kind === 'factory'; });
    var storeCards = storeTargets.map(function (t) { return hubCardHtml(t, bucket, monthKey); }).join('');
    var factoryCards = factoryTargets.map(function (t) { return hubCardHtml(t, bucket, monthKey); }).join('');
    var root = canManageSites(account);
    var manageBtn = '<button type="button" class="btn btn-sm sched-sites-btn' + (root ? '' : ' is-locked') + '" data-action="manage-sites" title="' +
      esc(root ? '매장 · 공장 · 파트 추가 / 이름 수정 / 숨김 (최고관리자 hare01 전용)' : '최고관리자(hare01) 전용') + '">' +
      (root ? '⚙ ' : '🔒 ') + esc(SITES_MANAGE_BTN_LABEL) +
      (root ? '' : ' <span class="sched-sites-lock">' + esc(SITES_ROOT_ONLY_TEXT) + '</span>') + '</button>';

    var storeSection = '<section class="sched-hub-section" data-hub-section="store">' +
      '<div class="sched-hub-section-head">' +
        '<h3 class="sched-hub-section-title" data-hub-section-title>매장 · ' + storeTargets.length + '곳</h3>' +
        '<span class="sched-hub-section-sub">근무조 · 포스 · 휴무</span>' +
      '</div>' +
      (storeCards ? '<div class="sched-store-grid">' + storeCards + '</div>' : '<p class="hint">표시할 매장이 없습니다.</p>') +
    '</section>';
    var factorySection = '<section class="sched-hub-section" data-hub-section="factory">' +
      '<div class="sched-hub-section-head">' +
        '<h3 class="sched-hub-section-title" data-hub-section-title>공장 · ' + factoryTargets.length + '곳</h3>' +
        '<span class="sched-hub-section-sub">파트별 휴무 달력</span>' +
      '</div>' +
      (factoryCards ? '<div class="sched-store-grid">' + factoryCards + '</div>' : '<p class="hint">표시할 공장이 없습니다.</p>') +
    '</section>';

    return '<div class="page-head sched-page-head">' +
        '<div>' +
          '<span class="eyebrow">SCHEDULE · SHIFT</span>' +
          '<h2>스케줄</h2>' +
          '<p>매장은 근무조(오픈·미들·마감)와 휴무를, 공장은 파트별 휴무 달력을 작성합니다. 월간 캘린더로 확인·인쇄하고 연장근무 기록을 관리합니다.</p>' +
        '</div>' +
        '<div class="page-actions sched-page-actions">' +
          previewBadgeHtml(syncBadgeMode(state)) +
        '</div>' +
      '</div>' +
      '<section class="card sched-toolbar sched-no-print">' +
        '<div class="ws-toolbar">' +
          '<div class="ws-toolbar-group">' + monthNavHtml(monthKey, todayMonth) + '</div>' +
          '<div class="ws-toolbar-group"><span class="sched-save-note">' + (state && state.firebase ? '변경 내용은 실시간으로 저장됩니다.' : '변경 내용은 이 기기에 자동 저장됩니다.') + '</span></div>' +
          '<div class="ws-toolbar-group sched-hub-tools">' + manageBtn + '</div>' +
        '</div>' +
      '</section>' +
      syncBannerHtml(state) +
      ((state && state.firebase)
        ? '<p class="hint sched-hub-hint">점포·공장별 스케줄을 실시간으로 확인하고 작성합니다. 빈 점포는 <strong>직원 관리</strong>에서 직원을 추가해 시작하세요.</p>'
        : '<p class="hint sched-hub-hint">처음 화면에는 사용감을 위해 샘플 직원 명단(둔산점은 샘플 근무조 포함)이 들어 있습니다. 이미 이 기기에 저장된 스케줄은 덮어쓰지 않습니다. 이름·직책·소속 파트는 각 매장·공장에서 수정하거나 삭제할 수 있습니다.</p>') +
      storeSection + factorySection;
  }

  function paletteHtml(brush, locked, settings, kind) {
    var st = normalizeSettings(settings);
    var dis = locked ? ' disabled' : '';
    var factory = kind === 'factory';
    var workItems = [
      { brush: 'open', symbol: '오', label: '오픈', title: '오픈 근무 — 월간 캘린더 오픈 줄에 표시됩니다.' },
      { brush: 'middle', symbol: '미', label: '미들', title: '미들 근무 — 월간 캘린더 미들 줄에 표시됩니다.' },
      { brush: 'close', symbol: '마', label: '마감', title: '마감 근무 — 월간 캘린더 마감 줄에 표시됩니다.' }
    ];
    if (!st.useMiddle) workItems = workItems.filter(function (it) { return it.brush !== 'middle'; });
    var offItems = [
      { brush: 'off', symbol: '휴', label: '휴무', title: '휴무 — 월 기준 휴무 횟수에 차감됩니다.' },
      { brush: 'annual', symbol: '연', label: '연차', title: '연차 — 하루' },
      { brush: 'half', symbol: '반', label: '반차', title: '반차 — 0.5일' },
      { brush: 'absent', symbol: '결', label: '결근', title: '결근·기타' }
    ];
    var toolItems = [
      { brush: 'cycle', symbol: '↻', label: '순환', title: factory
        ? '셀을 누를 때마다 미지정 → 휴 → 연 → 반 → 결 순서로 바뀝니다.'
        : '셀을 누를 때마다 미지정 → 오픈 → 미들 → 마감 → 휴 → 연 → 반 → 결 순서로 바뀝니다.' },
      { brush: 'blank', symbol: '지', label: '지우기', title: '셀을 미지정(빈칸)으로 되돌립니다.' }
    ];

    function btnHtml(it) {
      var active = brush === it.brush;
      var cls = 'sched-brush sched-brush-' + it.brush + (active ? ' is-active' : '');
      var sym;
      if (it.brush === 'cycle') sym = '<span class="sched-sym sched-sym-cycle" aria-hidden="true">↻</span>';
      else if (it.brush === 'blank') sym = '<span class="sched-sym sched-sym-blank" aria-hidden="true">지</span>';
      else sym = '<span class="sched-sym sched-sym-' + it.brush + '" aria-hidden="true">' + esc(it.symbol) + '</span>';
      return '<button type="button" class="' + cls + '" data-action="brush" data-brush="' + it.brush + '" aria-pressed="' + (active ? 'true' : 'false') + '" title="' + esc(it.title) + '"' + dis + '>' +
        sym + '<span class="sched-brush-label">' + esc(it.label) + '</span></button>';
    }

    function groupHtml(key, label, items) {
      return '<div class="sched-palette-group sched-palette-group-' + key + '" role="group" aria-label="' + esc(label) + '">' +
        '<span class="sched-palette-glabel">' + esc(label) + '</span>' +
        items.map(btnHtml).join('') +
      '</div>';
    }

    /* 공장은 근무조·포스가 없어 휴무/예외 + 도구만 표시 */
    if (factory) {
      return groupHtml('off', '휴무/예외', offItems) + groupHtml('tool', '도구', toolItems);
    }
    return groupHtml('work', '근무조', workItems) +
      groupHtml('off', '휴무/예외', offItems) +
      groupHtml('tool', '도구', toolItems);
  }

  function brushHint(brush, settings, kind) {
    var factory = kind === 'factory';
    if (brush === 'cycle') return factory
      ? '순환 모드 · 셀을 누를 때마다 미지정 → 휴 → 연 → 반 → 결 → 미지정 순서로 바뀝니다.'
      : '순환 모드 · 셀을 누를 때마다 미지정 → 오픈 → 미들 → 마감 → 휴 → 연 → 반 → 결 → 미지정 순서로 바뀝니다.';
    if (brush === 'blank') return '지우기 모드 · 셀을 누르면 미지정(빈칸)으로 되돌립니다.';
    if (brush === 'off') return '휴무 모드 · 셀을 누르면 ‘휴’가 찍히고 월 기준 휴무에서 1회 차감됩니다.';
    var m = MARKS[brush];
    if (!m) return '';
    if (brush === 'half') return m.name + ' 모드 · 셀을 누르면 ‘' + m.symbol + '’가 바로 찍힙니다. (0.5일)';
    if (m.kind === 'work') return factory ? '' : (m.name + ' 모드 · 셀을 누르면 ‘' + m.symbol + '’가 찍히고 월간 캘린더 ' + m.name + ' 줄에 표시됩니다.');
    return m.name + ' 모드 · 셀을 누르면 ‘' + m.symbol + '’가 바로 찍힙니다.';
  }

  /* 공장 직원 소속 파트 선택 옵션 */
  function partSelectOptions(targetDef, selectedId) {
    var parts = visibleParts(targetDef);
    var sel = String(selectedId || '');
    var found = false;
    var html = parts.map(function (p) {
      if (p.id === sel) found = true;
      return '<option value="' + esc(p.id) + '"' + (p.id === sel ? ' selected' : '') + '>' + esc(p.name) + '</option>';
    }).join('');
    if (sel && !found) {
      var nm = partNameOf(targetDef, sel);
      html = '<option value="' + esc(sel) + '" selected>' + esc(nm || '파트 미지정') + '</option>' + html;
    }
    return html;
  }

  function addFormHtml(locked, targetDef) {
    var dis = locked ? ' disabled' : '';
    var factory = isFactoryTarget(targetDef);
    var partField = factory
      ? '<label class="sched-add-field sched-add-part"><span>소속 파트</span><select id="sched-new-part" data-new-field="part"' + dis + '>' + partSelectOptions(targetDef, visibleParts(targetDef).length ? visibleParts(targetDef)[0].id : '') + '</select></label>'
      : '';
    return '<div class="sched-add-form" role="group" aria-label="직원 추가">' +
      '<label class="sched-add-field"><span>이름</span><input id="sched-new-name" data-new-field="name" type="text" maxlength="' + MAX_NAME_LEN + '" placeholder="직원 이름" autocomplete="off"' + dis + '></label>' +
      '<label class="sched-add-field sched-add-alias"><span>표시 이름 <small>달력용·선택</small></span><input id="sched-new-alias" data-new-field="alias" type="text" maxlength="' + MAX_ALIAS_LEN + '" placeholder="예: 서연, A" autocomplete="off"' + dis + '></label>' +
      '<label class="sched-add-field"><span>직책 <small>선택</small></span><input id="sched-new-role" data-new-field="role" type="text" maxlength="' + MAX_ROLE_LEN + '" placeholder="예: 매니저, 파트" autocomplete="off"' + dis + '></label>' +
      partField +
      '<label class="sched-add-field"><span>입사일 <small>선택 · 연차 자동</small></span><input id="sched-new-hire" data-new-field="hireDate" type="date" aria-label="입사일 (선택)"' + dis + '></label>' +
      '<label class="sched-add-field"><span>연차 보정 <small>±일</small></span><input id="sched-new-adjust" data-new-field="leaveAdjust" type="number" step="0.5" inputmode="decimal" min="-' + MAX_LEAVE_ADJUST + '" max="' + MAX_LEAVE_ADJUST + '" placeholder="0" aria-label="연차 보정 (일)"' + dis + '></label>' +
      '<label class="sched-add-field sched-add-memo"><span>메모 <small>선택</small></span><input id="sched-new-memo" data-new-field="memo" type="text" maxlength="' + MAX_MEMO_LEN + '" placeholder="예: 오전 근무" autocomplete="off"' + dis + '></label>' +
      '<button type="button" class="btn btn-primary btn-sm sched-add-btn" data-action="emp-add"' + dis + '>+ 직원 추가</button>' +
    '</div>';
  }

  function employeeCellHtml(emp, editing, locked, targetDef) {
    var factory = isFactoryTarget(targetDef);
    if (editing) {
      var partField = factory
        ? '<select class="sched-emp-input sched-emp-part" data-emp-field="part" aria-label="소속 파트">' + partSelectOptions(targetDef, emp.part) + '</select>'
        : '';
      return '<div class="sched-emp-edit">' +
        '<input class="sched-emp-input" data-emp-field="name" type="text" maxlength="' + MAX_NAME_LEN + '" value="' + esc(emp.name) + '" placeholder="이름" aria-label="이름">' +
        '<input class="sched-emp-input" data-emp-field="alias" type="text" maxlength="' + MAX_ALIAS_LEN + '" value="' + esc(emp.alias || '') + '" placeholder="표시 이름(달력용·선택)" aria-label="표시 이름">' +
        '<input class="sched-emp-input" data-emp-field="role" type="text" maxlength="' + MAX_ROLE_LEN + '" value="' + esc(emp.role || '') + '" placeholder="직책(선택)" aria-label="직책">' +
        partField +
        '<input class="sched-emp-input" data-emp-field="hireDate" type="date" value="' + esc(emp.hireDate || '') + '" aria-label="입사일 (선택)" title="입사일 (선택) — 입력하면 연차 자동 계산">' +
        '<input class="sched-emp-input" data-emp-field="leaveAdjust" type="number" step="0.5" inputmode="decimal" min="-' + MAX_LEAVE_ADJUST + '" max="' + MAX_LEAVE_ADJUST + '" value="' + esc(leaveAdjustInputValue(emp.leaveAdjust)) + '" placeholder="연차 보정(±일)" aria-label="연차 보정 (일)">' +
        '<input class="sched-emp-input" data-emp-field="leaveAdjustMemo" type="text" maxlength="' + MAX_LEAVE_MEMO_LEN + '" value="' + esc(emp.leaveAdjustMemo || '') + '" placeholder="보정 메모(선택)" aria-label="연차 보정 메모">' +
        '<input class="sched-emp-input" data-emp-field="memo" type="text" maxlength="' + MAX_MEMO_LEN + '" value="' + esc(emp.memo || '') + '" placeholder="메모(선택)" aria-label="메모">' +
        '<div class="sched-emp-edit-actions">' +
          '<button type="button" class="btn btn-sm btn-primary" data-action="emp-save" data-emp="' + esc(emp.id) + '">저장</button>' +
          '<button type="button" class="btn btn-sm btn-ghost" data-action="emp-cancel">취소</button>' +
        '</div>' +
      '</div>';
    }
    var dis = locked ? ' disabled' : '';
    var sub = [];
    if (factory) {
      var pn = partNameOf(targetDef, emp.part);
      if (pn) sub.push(pn);
    }
    if (emp.role) sub.push(emp.role);
    if (emp.alias && emp.alias !== emp.name) sub.push('달력 ' + emp.alias);
    if (emp.hireDate) sub.push('입사일 ' + emp.hireDate);
    if (normalizeLeaveAdjust(emp.leaveAdjust) !== 0) sub.push('연차 보정 ' + formatAdjustDays(emp.leaveAdjust) + '일');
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
    var sdef = normalizeSettings(record.settings);
    var days = util.daysInMonth(monthKey);
    var isThisMonth = String(todayStr).slice(0, 7) === monthKey;
    var todayDay = isThisMonth ? parseInt(String(todayStr).slice(8, 10), 10) : 0;
    var employees = record.employees || [];
    var targetDef = o.targetDef || null;
    var factory = isFactoryTarget(targetDef);
    var partFilter = factory ? normalizePartFilter(targetDef, o.partFilter) : '';
    var multiPart = factory && visibleParts(targetDef).length > 1;
    var leaveData = o.data || null;
    var leaveStoreId = o.storeId || (targetDef && targetDef.id) || '';
    var leaveYear = String(monthKey || '').slice(0, 4);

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

    function empRowHtml(emp) {
      var editing = editingEmpId === emp.id && !locked;
      var s = computeRowSummary(record, emp.id);
      var row = '<tr class="sched-row" data-emp-row="' + esc(emp.id) + '">' +
        '<th scope="row" class="sched-emp-cell' + (editing ? ' is-editing' : '') + '">' + employeeCellHtml(emp, editing, locked, targetDef) + '</th>';
      for (var day = 1; day <= days; day++) {
        var code = cellValue(record, emp.id, day);
        var wk2 = weekdayOf(monthKey, day);
        var wcls2 = wk2 === 6 ? ' is-sat' : (wk2 === 0 ? ' is-sun' : '');
        var tcls2 = (isThisMonth && day === todayDay) ? ' is-today' : '';
        var m = MARKS[code];
        var posOn = !factory && !!m && code !== 'pos' && sdef.splitPos && isPos(record, emp.id, day);
        var aria = emp.name + ' ' + day + '일 ' + (m ? (posOn ? m.name + '(포스)' : m.name) : '미지정');
        row += '<td class="sched-day-cell' + wcls2 + tcls2 + '">' +
          '<button type="button" class="sched-cell' + (m ? ' is-' + code : ' is-blank') + (posOn ? ' has-pos' : '') + (locked ? ' is-locked' : '') + '" data-action="cell" data-emp="' + esc(emp.id) + '" data-day="' + day + '" aria-label="' + esc(aria) + '"' + (locked ? ' disabled' : '') + '>' + (m ? esc(m.symbol) : '') + (posOn ? '<span class="sched-cell-pos">(포)</span>' : '') + '</button>' +
        '</td>';
      }
      var sumCls = s.state === 'over' ? 'badge badge-danger' : (s.state === 'under' ? 'badge badge-warn' : 'badge badge-ok');
      var sumSubHtml = '<div class="sched-sum-sub">연차·반차 ' + formatDays(s.annualHalf) + '</div>';
      if (leaveData) {
        var leaveSt = computeLeaveStatus(emp, leaveData, leaveStoreId, leaveYear, todayStr);
        if (leaveSt.showLeave) sumSubHtml = tableLeaveSummaryHtml(emp, leaveSt);
      }
      row += '<td class="sched-sum-cell">' +
        '<div class="sched-sum-main">' +
          '<strong class="sched-sum-count is-' + s.state + '" data-sched-row="off">' + s.off + ' / ' + s.target + '</strong>' +
          '<span class="' + sumCls + ' sched-sum-badge" data-sched-row="badge">' + esc(s.label) + '</span>' +
        '</div>' +
        sumSubHtml +
      '</td></tr>';
      return row;
    }

    var body = '<tbody>';
    if (!employees.length) {
      body += '<tr class="sched-empty-row"><td class="sched-empty-cell" colspan="' + (days + 2) + '">' + esc(EMPTY_TABLE_MESSAGE) + '</td></tr>';
    } else if (factory) {
      /* 공장: 직원을 소속 파트별 그룹 행으로 묶어 표시 */
      var allGroups = groupEmployeesByPart(record, targetDef);
      var shown = 0;
      allGroups.forEach(function (g) {
        if (partFilter && g.partId !== partFilter) return;
        if (!g.employees.length && multiPart && !partFilter) return;
        if (multiPart) {
          body += '<tr class="sched-part-row" data-part-row="' + esc(g.partId || 'none') + '"><th scope="colgroup" colspan="' + (days + 2) + '" class="sched-part-head">' +
            '<span class="sched-part-name">' + esc(g.label || '파트 미지정') + '</span> <small>' + g.employees.length + '명</small></th></tr>';
        }
        g.employees.forEach(function (emp) { body += empRowHtml(emp); shown += 1; });
        if (!g.employees.length && partFilter) {
          body += '<tr class="sched-empty-row"><td class="sched-empty-cell" colspan="' + (days + 2) + '">이 파트에 등록된 직원이 없습니다.</td></tr>';
        }
      });
      if (!shown && !partFilter) {
        body += '<tr class="sched-empty-row"><td class="sched-empty-cell" colspan="' + (days + 2) + '">' + esc(EMPTY_TABLE_MESSAGE) + '</td></tr>';
      }
    } else {
      employees.forEach(function (emp) { body += empRowHtml(emp); });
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
    '</td></tr>';

    if (!factory) {
      foot += '<tr class="sched-foot-row sched-foot-shift-row">' +
        '<th scope="row" class="sched-emp-foot">일별 근무조 <small>오·미·마·포</small></th>';
      for (var d3 = 1; d3 <= days; d3++) {
        var sc = dayShiftCounts(record, d3);
        var offb = dayOffBreakdown(record, d3);
        var any = sc.open + sc.middle + sc.close + sc.pos + offb.total > 0;
        var shortOpen = any && sc.open === 0;
        var shortClose = any && sc.close === 0;
        var isShort = shortOpen || shortClose;
        var wk4 = weekdayOf(monthKey, d3);
        var wcls4 = wk4 === 6 ? ' is-sat' : (wk4 === 0 ? ' is-sun' : '');
        var tcls4 = (isThisMonth && d3 === todayDay) ? ' is-today' : '';
        var toks = '';
        if (any) {
          toks += '<span class="sh sh-open">오' + sc.open + '</span>';
          if (sdef.useMiddle) toks += '<span class="sh sh-middle">미' + sc.middle + '</span>';
          toks += '<span class="sh sh-close">마' + sc.close + '</span>';
          if (sdef.splitPos) toks += '<span class="sh sh-pos">포' + sc.pos + '</span>';
        }
        foot += '<td class="sched-day-cell sched-day-foot sched-day-shift' + wcls4 + tcls4 + (isShort ? ' is-short' : '') + '">' +
          '<span class="sched-shiftmin' + (any ? '' : ' is-empty') + (isShort ? ' is-short' : '') + '" data-day="' + d3 + '" title="' + esc(dayShiftTitle(record, d3)) + '">' + (any ? toks : '·') + '</span>' +
        '</td>';
      }
      var tot = totalShiftCounts(record);
      foot += '<td class="sched-sum-cell sched-foot-sum">' +
        '<div class="sched-sum-main"><strong class="sched-foot-total">오 ' + tot.open + ' · 마 ' + tot.close + '</strong></div>' +
        '<div class="sched-sum-sub">미 ' + tot.middle + ' · 포 ' + tot.pos + '</div>' +
      '</td></tr>';
    }
    foot += '</tfoot>';

    return '<table class="sched-table" style="--sched-days:' + days + '" data-sched-table aria-label="' + esc((o.storeName || '') + ' ' + util.formatMonthTitle(monthKey) + ' 근무 휴무표') + '">' +
      head + body + foot + '</table>';
  }

  /* ---- 월간 캘린더 (일~토 7열 · 초심플 엑셀 스타일) ---- */

  function calNamesText(list) {
    return (list || []).map(function (emp) { return esc(displayName(emp)); }).join(' ');
  }

  /* 근무조 이름 하나 — `포스 담당자 표시` ON이고 그 직원이 그날 포스 담당이면 이름 뒤에 (포스) */
  function calNameHtml(emp, st, record, day) {
    var pos = !!(st && st.splitPos && isPos(record, emp.id, day));
    return esc(displayName(emp)) + (pos ? '<span class="sched-cal-pos">(포스)</span>' : '');
  }

  function calNamesHtml(list, st, record, day) {
    return (list || []).map(function (emp) { return calNameHtml(emp, st, record, day); }).join(' ');
  }

  /* 근무조 한 줄 — 라벨/배지 없이 이름만 공백으로 나열. 빈 줄도 자리를 지켜 줄 위치가 일정합니다. */
  function calSimpleLine(key, list, st, record, day) {
    return '<div class="sched-cal-line sched-cal-' + key + '">' +
      '<span class="sched-cal-names">' + calNamesHtml(list, st, record, day) + '</span>' +
    '</div>';
  }

  /* 미들 줄 — `미들 사용` 설정 ON이고 그날 미들 인원이 있을 때만 `미:` 연한 글씨와 함께 한 줄 */
  function calMiddleLine(st, b, record, day) {
    var mid = st.useMiddle ? (b.middle || []) : [];
    if (!mid.length) return '';
    return '<div class="sched-cal-line sched-cal-mp"><span class="sched-cal-mp-item sched-cal-mp-middle"><span class="sched-cal-mp-tag">미:</span> <span class="sched-cal-mp-names">' + calNamesHtml(mid, st, record, day) + '</span></span></div>';
  }

  /* 예전 데이터에 남아 있는 'pos' 셀 코드 호환 — 있을 때만 별도 줄로 안전하게 표시 */
  function calLegacyPosLine(b) {
    var pos = b.pos || [];
    if (!pos.length) return '';
    return '<div class="sched-cal-line sched-cal-mp sched-cal-legacy-pos"><span class="sched-cal-mp-item sched-cal-mp-pos"><span class="sched-cal-mp-tag">포(기존):</span> <span class="sched-cal-mp-names">' + calNamesText(pos) + '</span></span></div>';
  }

  /* 굵은 휴무 이름 목록 — 이름 + 누적 휴무 윗첨자 + (연·반·결) 작은 태그. 기준 초과 시 is-over(빨강 + CSS !). */
  function calOffNamesHtml(items, cumMap, dnum, target, showBang) {
    var html = '';
    (items || []).forEach(function (it) {
      var c = cumMap[it.emp.id] || {};
      var n = c[dnum] || 0;
      var isOff = it.code === 'off';
      var over = isOff && n > target;
      var sup = (isOff && n > 0) ? '<sup>' + n + '</sup>' : '';
      var kind = '';
      if (it.code === 'annual') kind = '<small class="sched-cal-kind is-annual">연</small>';
      else if (it.code === 'half') kind = '<small class="sched-cal-kind is-half">반</small>';
      else if (it.code === 'absent') kind = '<small class="sched-cal-kind is-absent">결</small>';
      html += '<strong class="sched-cal-offname' + (over ? ' is-over' : '') + '" data-off-cum="' + n + '" data-off-code="' + esc(it.code) + '"' +
        (over ? ' title="' + esc('휴무 ' + n + '회 — 기준 ' + target + '회 초과') + '"' : '') + '>' +
        esc(displayName(it.emp)) + sup + kind + '</strong>';
    });
    return html;
  }

  /* 맨 아래 굵은 휴무 줄 — 이름 + 누적 휴무 윗첨자. 박스/배경 없이 굵은 글씨만. */
  function calOffLine(b, cumMap, dnum, target) {
    if (!b.off.length) return '';
    return '<div class="sched-cal-line sched-cal-off"><span class="sched-cal-offnames">' + calOffNamesHtml(b.off, cumMap, dnum, target, false) + '</span></div>';
  }

  function calendarDayCellHtml(record, dnum, monthKey, st, buckets, cumMap, notes, todayDay, target) {
    var b = buckets[dnum];
    var wd = weekdayOf(monthKey, dnum);
    var cls = 'sched-cal-day' + (wd === 0 ? ' is-sun' : (wd === 6 ? ' is-sat' : '')) + (dnum === todayDay ? ' is-today' : '');
    var note = notes[String(dnum)] || '';
    var locked = record.status === 'submitted';
    var aria = formatDayModalTitle(monthKey, dnum) + (locked ? ' 스케줄 보기' : ' 스케줄 입력');
    var html = '<td class="sched-cal-td"><div class="' + cls + '" data-cal-day="' + dnum + '" data-action="day-open" data-day="' + dnum + '" role="button" tabindex="0" aria-label="' + esc(aria) + '">';
    html += '<div class="sched-cal-top">' +
      '<span class="sched-cal-num">' + dnum + '</span>' +
      (note ? '<span class="sched-cal-note">' + esc(note) + '</span>' : '') +
    '</div>';
    html += '<div class="sched-cal-lines">';
    html += calSimpleLine('open', b.open, st, record, dnum);
    html += calMiddleLine(st, b, record, dnum);
    html += calSimpleLine('close', b.close, st, record, dnum);
    html += calLegacyPosLine(b);
    html += calOffLine(b, cumMap, dnum, target);
    html += '</div></div></td>';
    return html;
  }

  /* 예전 'pos' 셀 값이 남아 있을 때만 보여 주는 안전 안내 (신규 방식으로 옮기기 전까지 데이터는 그대로 보존) */
  function legacyPosNoticeHtml(record) {
    var n = legacyPosCount(record);
    if (!n) return '';
    return '<div class="banner banner-info sched-cal-legacy-note sched-no-print" data-legacy-pos-notice><span>예전 방식의 <strong>포스(포)</strong> 셀 값이 ' + n + '칸 있습니다. 새 방식은 직원을 <strong>오픈·미들·마감</strong>으로 배정한 뒤 날짜 창의 <strong>3. 포스 담당자 지정 (선택)</strong>에서 켜고 끕니다.</span></div>';
  }

  function calendarHtml(record, targetDef, monthKey, state, todayStr) {
    var st = normalizeSettings(record.settings);
    var days = util.daysInMonth(monthKey);
    var firstWd = util.firstWeekday(monthKey);
    var todayStr2 = String(todayStr || util.todayKST());
    var isThisMonth = todayStr2.slice(0, 7) === monthKey;
    var todayDay = isThisMonth ? parseInt(todayStr2.slice(8, 10), 10) : 0;
    var buckets = calendarDayBuckets(record);
    var cumMap = offCumulativeMap(record);
    var target = clampTarget(record.target);
    var notes = record.dayNotes || {};
    var parts = String(monthKey).split('-');
    var ymLabel = parts[0] + '.' + parts[1];
    var cellCount = Math.ceil((firstWd + days) / 7) * 7;
    var rowCount = Math.round(cellCount / 7);

    var head = '<thead><tr>';
    for (var w = 0; w < 7; w++) {
      var wcls = w === 0 ? ' is-sun' : (w === 6 ? ' is-sat' : '');
      head += '<th scope="col" class="sched-cal-wd' + wcls + '">' + WEEK[w] + '</th>';
    }
    head += '</tr></thead>';

    var body = '<tbody>';
    for (var cell = 0; cell < cellCount; cell++) {
      if (cell % 7 === 0) body += '<tr>';
      var dnum = cell - firstWd + 1;
      if (dnum < 1 || dnum > days) body += '<td class="sched-cal-td sched-cal-empty"></td>';
      else body += calendarDayCellHtml(record, dnum, monthKey, st, buckets, cumMap, notes, todayDay, target);
      if (cell % 7 === 6) body += '</tr>';
    }
    body += '</tbody>';

    var leaveData = (state && state.data) || null;
    var leaveStoreId = (targetDef && targetDef.id) || '';
    var leaveYear = String(monthKey).slice(0, 4);
    var calEmployees = record.employees || [];
    var totalsListHtml = calEmployees.length
      ? calEmployees.map(function (emp) {
          var s = computeRowSummary(record, emp.id);
          var over = s.off > target;
          return '<span class="sched-cal-total' + (over ? ' is-over' : '') + '" data-cal-total-emp="' + esc(emp.id) + '">' +
            '<span class="sched-cal-total-name">' + esc(displayName(emp)) + '</span> <b>' + s.off + '/' + s.target + '</b>' +
            calendarLeaveChipFor(emp, leaveData, leaveStoreId, leaveYear, todayStr2) +
          '</span>';
        }).join('')
      : '<span class="sched-cal-empty" data-cal-empty-roster>' + esc(EMPTY_ROSTER_MESSAGE) + '</span>';
    var totalsHtml = '<div class="sched-cal-totals">' +
      '<span class="sched-cal-totals-label">휴무 누적</span>' +
      '<span class="sched-cal-totals-list">' + totalsListHtml + '</span>' +
      '<button type="button" class="btn btn-sm sched-cal-emp-manage sched-no-print" data-action="emp-manage">직원 관리</button>' +
    '</div>';

    var memo = record.monthMemo || '';
    var memoHtml = '<div class="sched-cal-memo">' +
      '<label class="sched-cal-memo-label sched-no-print" for="sched-month-memo">월간 비고 / 변경 메모</label>' +
      '<textarea id="sched-month-memo" class="sched-cal-memo-input sched-no-print" data-month-memo maxlength="' + MAX_MONTH_MEMO_LEN + '" rows="3" placeholder="예: 6일 마감 추가 / 7일 한 명 휴무"' + (record.status === 'submitted' ? ' readonly' : '') + ' aria-label="월간 비고 및 변경 메모">' + esc(memo) + '</textarea>' +
      '<div class="sched-cal-memo-print" data-cal-memo-print>' + (memo ? esc(memo) : '') + '</div>' +
    '</div>';

    return '<section class="card sched-cal-card" data-sched-calendar aria-label="' + esc(targetDef.name + ' ' + util.formatMonthTitle(monthKey) + ' 월간 캘린더') + '">' +
      '<div class="sched-cal-head">' +
        '<div class="sched-cal-head-left">' +
          '<strong class="sched-cal-store">' + esc(targetDef.name) + '</strong>' +
          '<span class="sched-cal-sub">월간 스케줄</span>' +
          '<small class="sched-cal-target">월 기준 휴무 ' + target + '회</small>' +
        '</div>' +
        '<div class="sched-cal-ym">' + esc(ymLabel) + '</div>' +
      '</div>' +
      '<div class="sched-cal-legend sched-no-print" data-cal-legend>' + esc(CAL_LEGEND_TEXT) + '</div>' +
      legacyPosNoticeHtml(record) +
      '<div class="sched-cal-scroll">' +
        '<table class="sched-cal" data-sched-cal style="--sched-cal-rows:' + rowCount + '">' + head + body + '</table>' +
      '</div>' +
      totalsHtml +
      memoHtml +
      '<p class="hint sched-cal-hint sched-no-print">칸을 누르면 그날 스케줄 입력 창이 열립니다. 굵은 이름 옆 위첨자는 그날까지 누적 휴무 횟수이며, 월 기준 휴무를 넘으면 빨갛게 표시됩니다. 연차·반차·결근은 작은 글씨(연·반·결)로 붙고, 포스 담당은 이름 뒤 (포스)로 표시됩니다.</p>' +
    '</section>';
  }

  /* ---- 공장 전용: 파트별 휴무 달력 (매장 화면과 다른 초심플 스타일 · 날짜 + 메모 → 파트별 휴무자만) ---- */

  /* 파트 필터 (전체 / 특정 파트만 보기) — 파트가 2개 이상인 공장에서만 표시 */
  function partFilterHtml(targetDef, partFilter) {
    var parts = visibleParts(targetDef);
    if (parts.length <= 1) return '';
    var cur = normalizePartFilter(targetDef, partFilter);
    var chips = '<button type="button" class="sched-part-chip' + (!cur ? ' is-active' : '') + '" data-action="part-filter" data-part="" aria-pressed="' + (!cur ? 'true' : 'false') + '">전체</button>';
    parts.forEach(function (p) {
      var on = cur === p.id;
      chips += '<button type="button" class="sched-part-chip' + (on ? ' is-active' : '') + '" data-action="part-filter" data-part="' + esc(p.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(p.name) + '</button>';
    });
    return '<div class="sched-part-filter sched-no-print" data-part-filter role="group" aria-label="파트 필터">' +
      '<span class="sched-part-filter-label">파트 보기</span>' + chips +
    '</div>';
  }

  function factoryCalDayCellHtml(record, targetDef, dnum, monthKey, cumMap, notes, todayDay, target, partFilter) {
    var wd = weekdayOf(monthKey, dnum);
    var cls = 'sched-cal-day sched-fcal-day' + (wd === 0 ? ' is-sun' : (wd === 6 ? ' is-sat' : '')) + (dnum === todayDay ? ' is-today' : '');
    var note = notes[String(dnum)] || '';
    var locked = record.status === 'submitted';
    var aria = formatDayModalTitle(monthKey, dnum) + (locked ? ' 휴무 보기' : ' 휴무 체크');
    var groups = groupEmployeesByPart(record, targetDef);
    var multi = visibleParts(targetDef).length > 1;
    var html = '<td class="sched-cal-td"><div class="' + cls + '" data-cal-day="' + dnum + '" data-action="day-open" data-day="' + dnum + '" role="button" tabindex="0" aria-label="' + esc(aria) + '">';
    html += '<div class="sched-cal-top">' +
      '<span class="sched-cal-num">' + dnum + '</span>' +
      (note ? '<span class="sched-cal-note">' + esc(note) + '</span>' : '') +
    '</div>';
    html += '<div class="sched-cal-lines sched-fcal-lines">';
    var anyLine = false;
    groups.forEach(function (g) {
      if (partFilter && g.partId !== partFilter) return;
      var items = [];
      g.employees.forEach(function (emp) {
        var code = cellValue(record, emp.id, dnum);
        if (OFF_CODES.indexOf(code) < 0) return;
        items.push({ emp: emp, code: code });
      });
      if (!items.length) return; /* 휴무 없는 파트는 생략해 깔끔하게 */
      anyLine = true;
      if (multi) {
        html += '<div class="sched-cal-line sched-cal-fpart" data-fcal-part="' + esc(g.partId || 'none') + '">' +
          '<span class="sched-cal-fpart-label">' + esc(g.label || '파트 미지정') + ':</span> ' +
          '<span class="sched-cal-offnames">' + calOffNamesHtml(items, cumMap, dnum, target, true) + '</span>' +
        '</div>';
      } else {
        html += '<div class="sched-cal-line sched-cal-off"><span class="sched-cal-offnames">' + calOffNamesHtml(items, cumMap, dnum, target, true) + '</span></div>';
      }
    });
    if (!anyLine) html += '<div class="sched-fcal-empty sched-no-print" aria-hidden="true"></div>';
    html += '</div></div></td>';
    return html;
  }

  function factoryCalendarHtml(record, targetDef, monthKey, state, todayStr) {
    var days = util.daysInMonth(monthKey);
    var firstWd = util.firstWeekday(monthKey);
    var todayStr2 = String(todayStr || util.todayKST());
    var isThisMonth = todayStr2.slice(0, 7) === monthKey;
    var todayDay = isThisMonth ? parseInt(todayStr2.slice(8, 10), 10) : 0;
    var cumMap = offCumulativeMap(record);
    var target = clampTarget(record.target);
    var notes = record.dayNotes || {};
    var parts = String(monthKey).split('-');
    var ymLabel = parts[0] + '.' + parts[1];
    var cellCount = Math.ceil((firstWd + days) / 7) * 7;
    var rowCount = Math.round(cellCount / 7);
    var partFilter = normalizePartFilter(targetDef, state && state.partFilter);

    var head = '<thead><tr>';
    for (var w = 0; w < 7; w++) {
      var wcls = w === 0 ? ' is-sun' : (w === 6 ? ' is-sat' : '');
      head += '<th scope="col" class="sched-cal-wd' + wcls + '">' + WEEK[w] + '</th>';
    }
    head += '</tr></thead>';

    var body = '<tbody>';
    for (var cell = 0; cell < cellCount; cell++) {
      if (cell % 7 === 0) body += '<tr>';
      var dnum = cell - firstWd + 1;
      if (dnum < 1 || dnum > days) body += '<td class="sched-cal-td sched-cal-empty"></td>';
      else body += factoryCalDayCellHtml(record, targetDef, dnum, monthKey, cumMap, notes, todayDay, target, partFilter);
      if (cell % 7 === 6) body += '</tr>';
    }
    body += '</tbody>';

    /* 파트별 휴무 누적 요약 */
    var groups = groupEmployeesByPart(record, targetDef);
    var multi = visibleParts(targetDef).length > 1;
    var leaveDataF = (state && state.data) || null;
    var leaveStoreIdF = (targetDef && targetDef.id) || '';
    var leaveYearF = String(monthKey).slice(0, 4);
    var totals = '<div class="sched-cal-totals sched-fcal-totals">' +
      '<span class="sched-cal-totals-label">파트별 휴무 누적</span>' +
      '<span class="sched-cal-totals-list">' +
      ((record.employees || []).length ? '' : '<span class="sched-cal-empty" data-cal-empty-roster>' + esc(EMPTY_ROSTER_MESSAGE) + '</span>') +
      groups.map(function (g) {
        if (partFilter && g.partId !== partFilter) return '';
        if (!g.employees.length) return '';
        var empTotals = g.employees.map(function (emp) {
          var s = computeRowSummary(record, emp.id);
          var over = s.off > target;
          return '<span class="sched-cal-total' + (over ? ' is-over' : '') + '" data-cal-total-emp="' + esc(emp.id) + '">' +
            '<span class="sched-cal-total-name">' + esc(displayName(emp)) + '</span> <b>' + s.off + '/' + s.target + '</b>' +
            calendarLeaveChipFor(emp, leaveDataF, leaveStoreIdF, leaveYearF, todayStr2) +
          '</span>';
        }).join('');
        if (multi) {
          return '<span class="sched-fcal-part-total" data-fcal-total-part="' + esc(g.partId || 'none') + '">' +
            '<b class="sched-fcal-part-total-label">' + esc(g.label || '파트 미지정') + '</b>' + empTotals + '</span>';
        }
        return empTotals;
      }).join('') +
      '</span>' +
      '<button type="button" class="btn btn-sm sched-cal-emp-manage sched-no-print" data-action="emp-manage">직원 관리</button>' +
    '</div>';

    var memo = record.monthMemo || '';
    var memoHtml = '<div class="sched-cal-memo">' +
      '<label class="sched-cal-memo-label sched-no-print" for="sched-month-memo">월간 비고 / 변경 메모</label>' +
      '<textarea id="sched-month-memo" class="sched-cal-memo-input sched-no-print" data-month-memo maxlength="' + MAX_MONTH_MEMO_LEN + '" rows="3" placeholder="예: 6일 빵,파이1 두 명 휴무"' + (record.status === 'submitted' ? ' readonly' : '') + ' aria-label="월간 비고 및 변경 메모">' + esc(memo) + '</textarea>' +
      '<div class="sched-cal-memo-print" data-cal-memo-print>' + (memo ? esc(memo) : '') + '</div>' +
    '</div>';

    return '<section class="card sched-cal-card sched-fcal-card" data-sched-calendar data-factory-calendar aria-label="' + esc(targetDef.name + ' ' + util.formatMonthTitle(monthKey) + ' 파트별 휴무 달력') + '">' +
      '<div class="sched-cal-head">' +
        '<div class="sched-cal-head-left">' +
          '<strong class="sched-cal-store">' + esc(targetDef.name) + '</strong>' +
          '<span class="sched-cal-sub">' + esc(FACTORY_CAL_STORE_LABEL) + '</span>' +
          '<small class="sched-cal-target">월 기준 휴무 ' + target + '회</small>' +
        '</div>' +
        '<div class="sched-cal-ym">' + esc(ymLabel) + '</div>' +
      '</div>' +
      '<div class="sched-cal-legend sched-no-print" data-cal-legend>' + esc(FACTORY_CAL_LEGEND_TEXT) + '</div>' +
      partFilterHtml(targetDef, partFilter) +
      '<div class="sched-cal-scroll">' +
        '<table class="sched-cal sched-fcal" data-sched-cal style="--sched-cal-rows:' + rowCount + '">' + head + body + '</table>' +
      '</div>' +
      totals +
      memoHtml +
      '<p class="hint sched-cal-hint sched-no-print">칸을 누르면 그날 휴무 체크 창이 열립니다. 파트가 여러 개인 공장은 휴무가 있는 파트만 <b>파트명:</b> 으로 표시하고, 휴무가 없는 파트는 생략합니다. 이름 옆 윗첨자는 그날까지 누적 휴무 횟수이며, 월 기준 휴무를 넘으면 빨갛게 + ! 로 표시됩니다.</p>' +
    '</section>';
  }

  /* ---- 그날 스케줄 입력 모달 (상태 선택 → 직원 이름 톡톡) ---- */

  function dayStateButtonsHtml(activeState, locked, settings, kind) {
    var st = normalizeSettings(settings);
    var dis = locked ? ' disabled' : '';
    var codes = [];
    dayModalStatesFor(kind).forEach(function (code) {
      if (!dayModalStateAllowed(code, st, kind)) return;
      codes.push(code);
    });
    return codes.map(function (code) {
      var active = activeState === code;
      var cls = 'sched-dm-state sched-dm-state-' + code + (active ? ' is-active' : '');
      return '<button type="button" class="' + cls + '" data-action="dm-state" data-state="' + code + '" aria-pressed="' + (active ? 'true' : 'false') + '"' + dis + '>' + esc(DAY_MODAL_STATE_LABELS[code]) + '</button>';
    }).join('');
  }

  function dayModalChipHtml(emp, code, locked, posOn) {
    var baseName = code && MARKS[code] ? MARKS[code].name : '미지정';
    var showPos = !!posOn && POS_SHIFT_CODES.indexOf(code) >= 0;
    var stateName = baseName + (showPos ? '(포스)' : '');
    var cls = 'sched-dm-chip' + (code ? ' is-set is-' + code : ' is-empty') + (showPos ? ' has-pos' : '');
    var dis = locked ? ' disabled' : '';
    return '<button type="button" class="' + cls + '" data-action="dm-assign" data-emp="' + esc(emp.id) + '" data-dm-emp="' + esc(emp.id) + '" data-current="' + esc(code || '') + '" aria-label="' + esc(displayName(emp) + ' — ' + stateName) + '"' + dis + '>' +
      '<span class="sched-dm-chip-name">' + esc(displayName(emp)) + '</span>' +
      '<span class="sched-dm-chip-state">' + esc(stateName) + '</span>' +
    '</button>';
  }

  /* 3번 섹션 — 포스 담당자 지정 (선택): `포스 담당자 표시` ON일 때만 표시.
     그날 오픈/미들/마감에 배정된 직원을 근무조별로 보여 주고, 이름을 누르면 포스 담당 ON/OFF 토글. */
  function dayModalPosSectionHtml(record, day, locked) {
    var st = normalizeSettings(record.settings);
    if (!st.splitPos) return '';
    var groups = posGroupsForDay(record, day, st);
    var body = '';
    if (groups.length) {
      body = groups.map(function (g) {
        var chips = g.employees.map(function (emp) {
          var on = isPos(record, emp.id, day);
          var dis = locked ? ' disabled' : '';
          return '<button type="button" class="sched-dm-pos-chip' + (on ? ' is-on' : '') + '" data-action="dm-pos" data-emp="' + esc(emp.id) + '" aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + esc(displayName(emp) + ' ' + g.label + ' 포스 담당 ' + (on ? '해제' : '지정')) + '"' + dis + '>' +
            esc(displayName(emp)) + (on ? '<span class="sched-dm-pos-on">(포스)</span>' : '') +
          '</button>';
        }).join('');
        return '<div class="sched-dm-pos-group" data-pos-group="' + g.code + '">' +
          '<span class="sched-dm-pos-shift">' + esc(g.label) + '</span>' +
          '<div class="sched-dm-pos-chips">' + chips + '</div>' +
        '</div>';
      }).join('');
    } else {
      body = '<p class="sched-dm-pos-empty">이 날 오픈·미들·마감에 배정된 직원이 없습니다. 먼저 2번에서 근무조를 배정하면 여기에서 포스 담당을 고를 수 있습니다.</p>';
    }
    return '<div class="sched-dm-section sched-dm-pos-section" data-day-modal-pos>' +
      '<div class="sched-dm-label">3. 포스 담당자 지정 (선택) <small>이름을 누르면 포스 담당이 켜지고, 다시 누르면 꺼집니다. (여러 명 선택 가능)</small></div>' +
      '<div class="sched-dm-pos-groups">' + body + '</div>' +
    '</div>';
  }

  /* 공장 날짜 창 — 직원을 소속 파트별 섹션으로 묶어 해당 파트 직원을 톡톡 눌러 바로 체크 */
  function dayModalPartChipsHtml(record, targetDef, day, locked) {
    var groups = groupEmployeesByPart(record, targetDef);
    var multi = visibleParts(targetDef).length > 1;
    var html = '';
    groups.forEach(function (g) {
      if (!g.employees.length) return;
      var chips = g.employees.map(function (emp) {
        return dayModalChipHtml(emp, cellValue(record, emp.id, day), locked, false);
      }).join('');
      if (!multi) {
        html += '<div class="sched-dm-part" data-dm-part="' + esc(g.partId || 'none') + '">' +
          '<div class="sched-dm-chips" role="group" aria-label="직원 배정">' + chips + '</div>' +
        '</div>';
        return;
      }
      html += '<div class="sched-dm-part" data-dm-part="' + esc(g.partId || 'none') + '">' +
        '<div class="sched-dm-part-label"><span class="sched-dm-part-name">' + esc(g.label || '파트 미지정') + '</span> <small>' + g.employees.length + '명</small></div>' +
        '<div class="sched-dm-chips" role="group" aria-label="' + esc((g.label || '파트') + ' 직원 배정') + '">' + chips + '</div>' +
      '</div>';
    });
    return html;
  }

  function dayModalHtml(record, targetDef, monthKey, state, todayStr) {
    var day = state && state.modalDay ? Number(state.modalDay) : 0;
    var days = util.daysInMonth(monthKey);
    if (!(day >= 1 && day <= days)) return '';
    var locked = record.status === 'submitted';
    var st = normalizeSettings(record.settings);
    var factory = isFactoryTarget(targetDef);
    var kind = factory ? 'factory' : 'store';
    var defaultState = factory ? 'off' : 'open';
    var selected = state && state.modalState ? String(state.modalState) : defaultState;
    if (!dayModalStateAllowed(selected, st, kind)) selected = defaultState;
    var note = (record.dayNotes && record.dayNotes[String(day)]) || '';
    var title = formatDayModalTitle(monthKey, day);
    var prevDis = day <= 1 ? ' disabled' : '';
    var nextDis = day >= days ? ' disabled' : '';
    var dis = locked ? ' disabled' : '';
    var chips;
    if (factory) {
      chips = dayModalPartChipsHtml(record, targetDef, day, locked);
    } else {
      chips = (record.employees || []).map(function (emp) {
        return dayModalChipHtml(emp, cellValue(record, emp.id, day), locked, st.splitPos && isPos(record, emp.id, day));
      }).join('');
    }
    if (!chips) chips = '<p class="sched-dm-empty">' + esc(EMPTY_DAY_MODAL_MESSAGE) + '</p>';
    var lockedNotice = locked
      ? '<div class="sched-dm-locked" data-day-modal-locked role="status">제출 완료된 스케줄입니다. 읽기 전용으로 조회만 할 수 있습니다. (수정으로 되돌리면 편집할 수 있습니다.)</div>'
      : '';
    var label1 = factory ? '1. 배정할 상태를 먼저 선택하세요' : '1. 배정할 근무조 · 상태를 먼저 선택하세요';
    return '<div class="sched-dm-backdrop sched-no-print" data-day-modal-backdrop>' +
      '<div class="sched-dm-card' + (factory ? ' sched-dm-card-factory' : '') + '" role="dialog" aria-modal="true" aria-labelledby="sched-dm-title" data-day-modal data-day="' + day + '">' +
        '<div class="sched-dm-head">' +
          '<button type="button" class="icon-btn sched-dm-nav" data-action="dm-prev-day" aria-label="이전 날" title="이전 날"' + prevDis + '>‹</button>' +
          '<strong class="sched-dm-title" id="sched-dm-title" data-day-modal-title>' + esc(title) + '</strong>' +
          '<button type="button" class="icon-btn sched-dm-nav" data-action="dm-next-day" aria-label="다음 날" title="다음 날"' + nextDis + '>›</button>' +
          '<button type="button" class="icon-btn sched-dm-close" data-action="dm-close" aria-label="닫기" title="닫기">✕</button>' +
        '</div>' +
        lockedNotice +
        '<div class="sched-dm-body" data-day-modal-scroll>' +
          '<label class="sched-dm-note-field"><span>날짜 메모 / 행사</span>' +
            '<input type="text" class="sched-dm-note-input" data-day-modal-note maxlength="' + MAX_DAY_NOTE_LEN + '" value="' + esc(note) + '" placeholder="예: 새해첫날, 신년회" autocomplete="off" aria-label="날짜 메모"' + (locked ? ' readonly' : '') + '>' +
          '</label>' +
          '<div class="sched-dm-section">' +
            '<div class="sched-dm-label">' + esc(label1) + '</div>' +
            '<div class="sched-dm-states" role="group" aria-label="' + (factory ? '휴무 상태 선택' : '근무조 및 상태 선택') + '">' + dayStateButtonsHtml(selected, locked, st, kind) + '</div>' +
          '</div>' +
          '<div class="sched-dm-section">' +
            '<div class="sched-dm-label">2. 적용할 직원 이름을 누르세요 <small>지금 누르면 「<b data-day-modal-selected>' + esc(DAY_MODAL_STATE_LABELS[selected]) + '</b>」로 바로 배정됩니다</small></div>' +
            (factory ? chips : '<div class="sched-dm-chips" role="group" aria-label="직원 배정">' + chips + '</div>') +
          '</div>' +
          (factory ? '' : dayModalPosSectionHtml(record, day, locked)) +
          '<div class="sched-dm-summary" data-day-modal-summary role="status">' + esc(dayModalSummaryText(record, day, kind)) + '</div>' +
        '</div>' +
        '<div class="sched-dm-foot">' +
          '<button type="button" class="btn btn-sm btn-ghost" data-action="dm-close">닫기</button>' +
          '<button type="button" class="btn btn-sm btn-primary" data-action="dm-save-close"' + dis + '>저장 후 닫기</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* ---- 월별 법정공휴일 · 공지 (전 점포·공장 공통 · 스케줄 상단 배너 + A4 인쇄 헤더) ---- */

  function monthNoticeOf(data, monthKey) {
    if (!data || !data.notices || !monthKey) return null;
    return data.notices[monthKey] || null;
  }

  function monthNoticeTitleText(monthKey, notice) {
    var t = util.formatMonthTitle(monthKey);
    if (!notice) return t;
    if (notice.holidays > 0) return t + ' · 법정공휴일 ' + notice.holidays + '일';
    return t + ' · 공지';
  }

  /* 스케줄 상단 배너 — 인쇄 헤더에도 그대로 나오도록 sched-no-print 를 붙이지 않습니다 */
  function monthNoticeBannerHtml(data, monthKey, canEdit) {
    var notice = monthNoticeOf(data, monthKey);
    if (!notice) return '';
    return '<div class="banner sched-month-notice" data-sched-month-notice data-notice-month="' + esc(monthKey) + '" role="note">' +
      '<span class="sched-month-notice-text"><strong class="sched-month-notice-title" data-notice-title>' + esc(monthNoticeTitleText(monthKey, notice)) + '</strong>' +
        (notice.memo ? '<span class="sched-month-notice-memo" data-notice-memo> · ' + esc(notice.memo) + '</span>' : '') +
      '</span>' +
      (canEdit ? '<span class="banner-actions sched-no-print"><button type="button" class="btn btn-sm" data-action="notice-open">편집</button></span>' : '') +
    '</div>';
  }

  function monthNoticeModalHtml(data, state, monthKey) {
    if (!state || !state.noticeModal) return '';
    var notice = monthNoticeOf(data, monthKey) || { holidays: 0, memo: '' };
    var monthTitle = util.formatMonthTitle(monthKey);
    return '<div class="sched-dm-backdrop sched-no-print" data-notice-modal-backdrop>' +
      '<div class="sched-dm-card sched-notice-card" role="dialog" aria-modal="true" aria-labelledby="sched-notice-title" data-notice-modal data-month="' + esc(monthKey) + '">' +
        '<div class="sched-dm-head">' +
          '<strong class="sched-dm-title" id="sched-notice-title">월별 공휴일 · 공지</strong>' +
          '<button type="button" class="icon-btn sched-dm-close" data-action="notice-close" aria-label="닫기" title="닫기">✕</button>' +
        '</div>' +
        '<div class="sched-dm-body" data-notice-modal-scroll>' +
          '<p class="hint">' + esc(monthTitle) + ' · 전 점포·공장 공통 — 저장하면 각 매장·공장 스케줄 상단 배너와 A4 인쇄 헤더에 고정 표시됩니다.</p>' +
          '<label class="sched-notice-field"><span>법정공휴일 <small>일 · 0~31</small></span>' +
            '<input type="number" data-notice-field="holidays" min="0" max="31" step="1" inputmode="numeric" value="' + esc(String(notice.holidays || 0)) + '" aria-label="법정공휴일 수 (일)"></label>' +
          '<label class="sched-notice-field"><span>공지 메모 <small>최대 ' + MAX_NOTICE_MEMO_LEN + '자 · 예: 1/1 신정 · 1/11 시무식</small></span>' +
            '<input type="text" data-notice-field="memo" maxlength="' + MAX_NOTICE_MEMO_LEN + '" value="' + esc(notice.memo || '') + '" placeholder="예: 1/1 신정 · 1/11 시무식" autocomplete="off" aria-label="월별 공지 메모"></label>' +
        '</div>' +
        '<div class="sched-dm-foot">' +
          '<button type="button" class="btn btn-sm btn-ghost" data-action="notice-close">닫기</button>' +
          '<button type="button" class="btn btn-sm btn-primary" data-action="notice-save">저장</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* ---- 직원 명단 관리 모달 (달력 화면에서 이름·표시 이름·직책 추가/수정/삭제) ---- */

  function empModalInputHtml(empId, field, label, value, maxLen, placeholder, extra, inputType) {
    var attrs = extra ? ' ' + extra : '';
    var type = inputType || 'text';
    var maxAttr = maxLen ? ' maxlength="' + maxLen + '"' : '';
    return '<label class="sched-em-field"><span>' + label + '</span>' +
      '<input type="' + type + '" data-em-emp="' + esc(empId) + '" data-em-field="' + field + '"' + maxAttr + ' value="' + esc(value || '') + '"' + (placeholder ? ' placeholder="' + esc(placeholder) + '"' : '') + ' autocomplete="off"' + attrs + '>' +
    '</label>';
  }

  function empManageModalHtml(record, targetDef, monthKey, state) {
    if (!state || !state.empModal) return '';
    var locked = record.status === 'submitted';
    var dis = locked ? ' disabled' : '';
    var factory = isFactoryTarget(targetDef);
    var employees = record.employees || [];
    var leaveData = (state && state.data) || null;
    var leaveStoreId = (targetDef && targetDef.id) || '';
    var leaveYear = String(monthKey || '').slice(0, 4);
    var todayStr = util.todayKST();
    var rows = employees.map(function (emp) {
      var eid = esc(emp.id);
      var partField = factory
        ? '<label class="sched-em-field"><span>소속 파트</span><select data-em-emp="' + eid + '" data-em-field="part" aria-label="' + esc(emp.name + ' 소속 파트') + '"' + dis + '>' + partSelectOptions(targetDef, emp.part) + '</select></label>'
        : '';
      var leaveSt = computeLeaveStatus(emp, leaveData, leaveStoreId, leaveYear, todayStr);
      return '<div class="sched-em-row" data-em-row="' + eid + '">' +
        empModalInputHtml(emp.id, 'name', '이름', emp.name, MAX_NAME_LEN, '이름', 'aria-label="' + esc(emp.name + ' 이름') + '"' + dis) +
        empModalInputHtml(emp.id, 'alias', '표시 이름 <small>달력용</small>', emp.alias, MAX_ALIAS_LEN, '예: 서연, A', 'aria-label="' + esc(emp.name + ' 표시 이름') + '"' + dis) +
        empModalInputHtml(emp.id, 'role', '직책 <small>선택</small>', emp.role, MAX_ROLE_LEN, '예: 파트', 'aria-label="' + esc(emp.name + ' 직책') + '"' + dis) +
        partField +
        empModalInputHtml(emp.id, 'hireDate', '입사일 <small>선택</small>', emp.hireDate || '', 0, '', 'aria-label="' + esc(emp.name + ' 입사일') + '"' + dis, 'date') +
        empModalInputHtml(emp.id, 'leaveAdjust', '연차 보정 <small>±일 · 0.5 단위</small>', leaveAdjustInputValue(emp.leaveAdjust), 0, '0', 'step="0.5" inputmode="decimal" min="-' + MAX_LEAVE_ADJUST + '" max="' + MAX_LEAVE_ADJUST + '" aria-label="' + esc(emp.name + ' 연차 보정 (일)') + '"' + dis, 'number') +
        empModalInputHtml(emp.id, 'leaveAdjustMemo', '보정 메모 <small>선택</small>', emp.leaveAdjustMemo || '', MAX_LEAVE_MEMO_LEN, '예: 전년 이월', 'aria-label="' + esc(emp.name + ' 연차 보정 메모') + '"' + dis) +
        empModalInputHtml(emp.id, 'memo', '메모 <small>선택</small>', emp.memo, MAX_MEMO_LEN, '예: 오전 근무', 'aria-label="' + esc(emp.name + ' 메모') + '"' + dis) +
        '<div class="sched-em-row-actions">' +
          '<button type="button" class="btn btn-sm btn-primary" data-action="em-save" data-emp="' + eid + '"' + dis + '>저장</button>' +
          '<button type="button" class="btn btn-sm btn-ghost sched-em-del" data-action="em-del" data-emp="' + eid + '"' + dis + '>삭제</button>' +
        '</div>' +
        empLeaveSummaryHtml(emp, leaveSt) +
      '</div>';
    }).join('');
    if (!rows) rows = '<p class="sched-em-empty">등록된 직원이 없습니다. 위에서 첫 직원을 추가해 주세요.</p>';
    var addPartField = factory
      ? '<label class="sched-em-field"><span>소속 파트</span><select data-em-new="part"' + dis + '>' + partSelectOptions(targetDef, visibleParts(targetDef).length ? visibleParts(targetDef)[0].id : '') + '</select></label>'
      : '';
    return '<div class="sched-em-backdrop sched-no-print" data-emp-modal-backdrop>' +
      '<div class="sched-em-card" role="dialog" aria-modal="true" aria-labelledby="sched-em-title" data-emp-modal>' +
        '<div class="sched-em-head">' +
          '<strong class="sched-em-title" id="sched-em-title">직원 명단 관리</strong>' +
          '<span class="sched-em-sub">' + esc(targetDef ? targetDef.name : '') + (factory ? ' · 이름 · 표시 이름(별칭) · 소속 파트 · 입사일' : ' · 이름 · 표시 이름(별칭) · 직책') + '</span>' +
          '<button type="button" class="icon-btn sched-dm-close" data-action="em-close" aria-label="닫기" title="닫기">✕</button>' +
        '</div>' +
        '<div class="sched-em-body" data-emp-modal-scroll>' +
          '<div class="sched-em-add" role="group" aria-label="직원 추가">' +
            '<div class="sched-em-add-title">직원 추가</div>' +
            '<div class="sched-em-add-grid">' +
              '<label class="sched-em-field"><span>이름</span><input type="text" data-em-new="name" maxlength="' + MAX_NAME_LEN + '" placeholder="직원 이름" autocomplete="off"' + dis + '></label>' +
              '<label class="sched-em-field"><span>표시 이름 <small>달력용·선택</small></span><input type="text" data-em-new="alias" maxlength="' + MAX_ALIAS_LEN + '" placeholder="예: 서연, A" autocomplete="off"' + dis + '></label>' +
              '<label class="sched-em-field"><span>직책 <small>선택</small></span><input type="text" data-em-new="role" maxlength="' + MAX_ROLE_LEN + '" placeholder="예: 매니저, 파트" autocomplete="off"' + dis + '></label>' +
              addPartField +
              '<label class="sched-em-field"><span>입사일 <small>선택 · 입력하면 연차 자동 계산</small></span><input type="date" data-em-new="hireDate" aria-label="입사일 (선택)"' + dis + '></label>' +
              '<label class="sched-em-field"><span>연차 보정 <small>±일 · 0.5 단위 · 선택</small></span><input type="number" data-em-new="leaveAdjust" step="0.5" inputmode="decimal" min="-' + MAX_LEAVE_ADJUST + '" max="' + MAX_LEAVE_ADJUST + '" placeholder="0" aria-label="연차 보정 (일)"' + dis + '></label>' +
              '<label class="sched-em-field"><span>보정 메모 <small>선택</small></span><input type="text" data-em-new="leaveAdjustMemo" maxlength="' + MAX_LEAVE_MEMO_LEN + '" placeholder="예: 전년 이월" autocomplete="off" aria-label="연차 보정 메모"' + dis + '></label>' +
              '<label class="sched-em-field"><span>메모 <small>선택</small></span><input type="text" data-em-new="memo" maxlength="' + MAX_MEMO_LEN + '" placeholder="예: 오전 근무" autocomplete="off"' + dis + '></label>' +
            '</div>' +
            '<button type="button" class="btn btn-sm btn-primary sched-em-add-btn" data-action="em-add"' + dis + '>+ 직원 추가</button>' +
          '</div>' +
          '<div class="sched-em-list-title">등록된 직원 <small>' + employees.length + '명</small></div>' +
          '<div class="sched-em-list">' + rows + '</div>' +
        '</div>' +
        '<div class="sched-em-foot"><button type="button" class="btn btn-sm" data-action="em-close">닫기</button></div>' +
      '</div>' +
    '</div>';
  }

  /* ---- 매장 · 공장 관리 모달 (최고관리자 hare01 전용 · 공통 사업장·파트 마스터) ---- */

  function sitesManageModalHtml(master, state, account, data) {
    if (!state || !state.sitesModal) return '';
    if (!canManageSites(account)) return ''; /* 비관리자에게는 절대 렌더하지 않음(핸들러에서도 재검사) */
    var m = master;
    var smOpen = (state && state.smOpen) || {};
    var storesOpen = smOpen.stores === true;
    var factoriesOpen = smOpen.factories === true;
    function chevronHtml(open, closedLabel, openLabel) {
      return '<span class="sched-sm-acc-chevron">' + (open ? (openLabel || '접기') : (closedLabel || '펼치기')) + ' <span aria-hidden="true">' + (open ? '▴' : '▾') + '</span></span>';
    }
    var storeRows = (m.stores || []).map(function (s) {
      return '<div class="sched-sm-row' + (s.hidden ? ' is-hidden' : '') + '" data-sm-store-row="' + esc(s.id) + '">' +
        '<input type="text" class="sched-sm-input" data-sm-store-name="' + esc(s.id) + '" maxlength="' + MAX_NAME_LEN + '" value="' + esc(s.name) + '" aria-label="' + esc(s.name + ' 매장 이름') + '" autocomplete="off">' +
        '<span class="sched-sm-tag">' + (s.hidden ? '숨김' : '표시 중') + '</span>' +
        '<button type="button" class="btn btn-sm btn-primary" data-action="sm-store-save" data-site="' + esc(s.id) + '">저장</button>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-action="sm-store-hide" data-site="' + esc(s.id) + '">' + (s.hidden ? '다시 보이기' : '숨김') + '</button>' +
      '</div>';
    }).join('');
    var factoryBlocks = (m.factories || []).map(function (f) {
      var partCount = (f.parts || []).length;
      var partsKey = 'parts:' + f.id;
      var partsOpen = smOpen[partsKey] === true;
      var partRows = (f.parts || []).map(function (p) {
        var cat = p.category
          ? '<span class="sched-sm-cat">생산일지 분류 <b>' + esc(p.category) + '</b></span>'
          : '<span class="sched-sm-cat is-none">생산일지 분류 미연결</span>';
        return '<div class="sched-sm-part' + (p.hidden ? ' is-hidden' : '') + '" data-sm-part-row="' + esc(p.id) + '">' +
          '<input type="text" class="sched-sm-input" data-sm-part-name="' + esc(f.id) + '::' + esc(p.id) + '" maxlength="' + MAX_PART_NAME_LEN + '" value="' + esc(p.name) + '" aria-label="' + esc(p.name + ' 파트 이름') + '" autocomplete="off">' +
          cat +
          '<button type="button" class="btn btn-sm btn-primary" data-action="sm-part-save" data-factory="' + esc(f.id) + '" data-part="' + esc(p.id) + '">저장</button>' +
          '<button type="button" class="btn btn-sm btn-ghost" data-action="sm-part-hide" data-factory="' + esc(f.id) + '" data-part="' + esc(p.id) + '">' + (p.hidden ? '다시 보이기' : '숨김') + '</button>' +
        '</div>';
      }).join('');
      return '<div class="sched-sm-factory' + (f.hidden ? ' is-hidden' : '') + '" data-sm-factory-row="' + esc(f.id) + '">' +
        '<div class="sched-sm-row sched-sm-factory-head">' +
          '<input type="text" class="sched-sm-input sched-sm-factory-name" data-sm-factory-name="' + esc(f.id) + '" maxlength="' + MAX_NAME_LEN + '" value="' + esc(f.name) + '" aria-label="' + esc(f.name + ' 공장 이름') + '" autocomplete="off">' +
          '<span class="sched-sm-tag">' + (f.hidden ? '숨김' : '공장') + '</span>' +
          '<button type="button" class="btn btn-sm btn-primary" data-action="sm-factory-save" data-factory="' + esc(f.id) + '">저장</button>' +
          '<button type="button" class="btn btn-sm btn-ghost" data-action="sm-factory-hide" data-factory="' + esc(f.id) + '">' + (f.hidden ? '다시 보이기' : '숨김') + '</button>' +
        '</div>' +
        '<button type="button" class="sched-sm-acc-head sched-sm-parts-toggle' + (partsOpen ? ' is-open' : '') + '" data-action="sm-toggle" data-sm-toggle="' + esc(partsKey) + '" aria-expanded="' + (partsOpen ? 'true' : 'false') + '" aria-controls="sched-sm-parts-' + esc(f.id) + '">' +
          '<span class="sched-sm-acc-title">' + esc(f.name) + ' <small>· ' + partCount + '파트</small></span>' +
          chevronHtml(partsOpen, '파트 보기', '파트 접기') +
        '</button>' +
        '<div id="sched-sm-parts-' + esc(f.id) + '" class="sched-sm-parts sched-sm-acc-panel" data-sm-panel="' + esc(partsKey) + '"' + (partsOpen ? '' : ' hidden') + '>' +
          (partRows || '<p class="sched-sm-empty">등록된 파트가 없습니다.</p>') +
          '<div class="sched-sm-add-row">' +
            '<input type="text" class="sched-sm-input" data-sm-new-part="' + esc(f.id) + '" maxlength="' + MAX_PART_NAME_LEN + '" placeholder="새 파트 이름 (예: 빵,파이1)" autocomplete="off">' +
            '<button type="button" class="btn btn-sm" data-action="sm-part-add" data-factory="' + esc(f.id) + '">+ 파트 추가</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
    if (!storeRows) storeRows = '<p class="sched-sm-empty">등록된 매장이 없습니다.</p>';
    if (!factoryBlocks) factoryBlocks = '<p class="sched-sm-empty">등록된 공장이 없습니다.</p>';
    var notice = monthNoticeOf(data, state && state.month);
    var noticeMonthLabel = util.formatMonthTitle(state && state.month);
    var noticeSection = '<section class="sched-sm-section sched-sm-notice-section" data-sm-notice-section>' +
      '<h4 class="sched-sm-section-title">월별 공휴일 · 공지 <small>· ' + esc(noticeMonthLabel) + ' · 전 점포·공장 공통</small></h4>' +
      '<div class="sched-sm-notice-row">' +
        '<label class="sched-sm-notice-field"><span>법정공휴일 <small>일</small></span><input type="number" class="sched-sm-input" data-sm-notice-holidays min="0" max="31" step="1" inputmode="numeric" value="' + (notice ? notice.holidays : 0) + '" aria-label="법정공휴일 수 (일)"></label>' +
        '<label class="sched-sm-notice-field sched-sm-notice-memo"><span>공지 메모 <small>예: 1/1 신정 · 1/11 시무식</small></span><input type="text" class="sched-sm-input" data-sm-notice-memo maxlength="' + MAX_NOTICE_MEMO_LEN + '" value="' + esc(notice ? notice.memo : '') + '" placeholder="예: 1/1 신정 · 1/11 시무식" autocomplete="off" aria-label="월별 공지 메모"></label>' +
        '<button type="button" class="btn btn-sm btn-primary" data-action="sm-notice-save">저장</button>' +
      '</div>' +
      '<p class="hint">저장하면 ' + esc(noticeMonthLabel) + ' 모든 매장·공장 스케줄 상단 배너와 A4 인쇄 헤더에 고정 표시됩니다.</p>' +
    '</section>';
    return '<div class="sched-sm-backdrop sched-no-print" data-sites-modal-backdrop>' +
      '<div class="sched-sm-card" role="dialog" aria-modal="true" aria-labelledby="sched-sm-title" data-sites-modal>' +
        '<div class="sched-sm-head">' +
          '<strong class="sched-sm-title" id="sched-sm-title">매장 · 공장 관리</strong>' +
          '<span class="sched-sm-sub">최고관리자(hare01) 전용 · ' + esc(state && state.firebase ? REALTIME_LABEL : PREVIEW_LABEL) + '</span>' +
          '<button type="button" class="icon-btn sched-dm-close" data-action="sm-close" aria-label="닫기" title="닫기">✕</button>' +
        '</div>' +
        '<div class="sched-sm-body" data-sites-modal-scroll>' +
          '<p class="hint sched-sm-hint">새 매장·공장·파트는 스케줄 허브와 생산일지 분류에 함께 반영됩니다(' + (state && state.firebase ? '실시간 저장 · 최고관리자만 저장 가능' : '이 기기 미리보기 저장 · 운영 DB 쓰기 0건') + '). 새 공장의 파트 목록은 줄바꿈이나 <b>/</b> 로 구분하세요 — 파트 이름 안에 쉼표(<b>빵,파이1</b>)가 들어가도 됩니다.</p>' +
          noticeSection +
          '<section class="sched-sm-section">' +
            '<button type="button" class="sched-sm-acc-head' + (storesOpen ? ' is-open' : '') + '" data-action="sm-toggle" data-sm-toggle="stores" aria-expanded="' + (storesOpen ? 'true' : 'false') + '" aria-controls="sched-sm-stores-panel">' +
              '<span class="sched-sm-acc-title">매장 <small>· ' + (m.stores || []).length + '곳</small></span>' +
              chevronHtml(storesOpen, '매장 보기', '매장 접기') +
            '</button>' +
            '<div id="sched-sm-stores-panel" class="sched-sm-acc-panel" data-sm-panel="stores"' + (storesOpen ? '' : ' hidden') + '>' +
              '<div class="sched-sm-list">' + storeRows + '</div>' +
              '<div class="sched-sm-add-row">' +
                '<input type="text" class="sched-sm-input" data-sm-new-store-name maxlength="' + MAX_NAME_LEN + '" placeholder="새 매장 이름 (예: 유성2점)" autocomplete="off">' +
                '<button type="button" class="btn btn-sm btn-primary" data-action="sm-store-add">+ 매장 추가</button>' +
              '</div>' +
            '</div>' +
          '</section>' +
          '<section class="sched-sm-section">' +
            '<button type="button" class="sched-sm-acc-head' + (factoriesOpen ? ' is-open' : '') + '" data-action="sm-toggle" data-sm-toggle="factories" aria-expanded="' + (factoriesOpen ? 'true' : 'false') + '" aria-controls="sched-sm-factories-panel">' +
              '<span class="sched-sm-acc-title">공장 <small>· ' + (m.factories || []).length + '곳</small></span>' +
              chevronHtml(factoriesOpen, '공장 보기', '공장 접기') +
            '</button>' +
            '<div id="sched-sm-factories-panel" class="sched-sm-acc-panel" data-sm-panel="factories"' + (factoriesOpen ? '' : ' hidden') + '>' +
              '<div class="sched-sm-list">' + factoryBlocks + '</div>' +
              '<div class="sched-sm-add-factory">' +
                '<input type="text" class="sched-sm-input" data-sm-new-factory-name maxlength="' + MAX_NAME_LEN + '" placeholder="새 공장 이름 (예: 새공장)" autocomplete="off">' +
                '<input type="text" class="sched-sm-input sched-sm-parts-input" data-sm-new-factory-parts placeholder="파트 목록 (줄바꿈 또는 / 로 구분 · 예: 빵,파이1 / 케이크)" autocomplete="off">' +
                '<button type="button" class="btn btn-sm btn-primary" data-action="sm-factory-add">+ 공장 추가</button>' +
              '</div>' +
            '</div>' +
          '</section>' +
        '</div>' +
        '<div class="sched-sm-foot"><button type="button" class="btn btn-sm" data-action="sm-close">닫기</button></div>' +
      '</div>' +
    '</div>';
  }

  /* ---- 연장근무 관리 탭 ---- */

  function overtimeLockedHtml() {
    return '<section class="card sched-overtime-card sched-overtime-locked" data-overtime-locked>' +
      '<div class="sched-overtime-lock" role="note">' +
        '<strong class="sched-overtime-lock-title">🔒 연장근무 관리</strong>' +
        '<p class="sched-overtime-lock-msg">🔒 연장근무 기록(시간·사유)은 해당 매장/공장 관리자만 확인·관리할 수 있습니다.</p>' +
      '</div>' +
    '</section>';
  }

  function defaultOvertimeDate(monthKey, todayStr) {
    var t = String(todayStr || util.todayKST());
    if (t.slice(0, 7) === monthKey) return t;
    return monthKey + '-01';
  }

  function overtimeTimeOptionsHtml(selected) {
    return OVERTIME_TIME_CODES.map(function (code) {
      var info = OVERTIME_TIME_TYPES[code];
      return '<option value="' + code + '"' + (selected === code ? ' selected' : '') + '>' + esc(info.label) + '</option>';
    }).join('');
  }

  function overtimeFormHtml(record, monthKey, editing, todayStr) {
    var e = editing || {};
    var empIdVal = e.empId || '';
    var empNameVal = e.empName || '';
    var dateVal = e.date || defaultOvertimeDate(monthKey, todayStr);
    var timeTypeVal = OVERTIME_TIME_TYPES[e.timeType] ? e.timeType : 'range';
    var timeRangeVal = e.timeRange || '';
    var hoursVal = e.timeType === 'custom' ? formatHours(e.hours) : '';
    var reasonVal = e.reason || '';
    var days = util.daysInMonth(monthKey);
    var minDate = monthKey + '-01';
    var maxDate = monthKey + '-' + (days < 10 ? '0' + days : String(days));
    var options = '<option value=""' + (empIdVal ? '' : ' selected') + '>직접 입력</option>' +
      (record.employees || []).map(function (emp) {
        var label = displayName(emp) + (emp.alias && emp.alias !== emp.name ? ' (' + emp.name + ')' : '') + (emp.role ? ' · ' + emp.role : '');
        return '<option value="' + esc(emp.id) + '"' + (empIdVal === emp.id ? ' selected' : '') + '>' + esc(label) + '</option>';
      }).join('');
    return '<form class="sched-overtime-form" data-overtime-form onsubmit="return false">' +
      '<div class="sched-overtime-form-row">' +
        '<label class="sched-overtime-field"><span>직원</span><select data-overtime-field="empId" aria-label="연장근무 직원 선택">' + options + '</select></label>' +
        '<label class="sched-overtime-field"><span>직접 입력 <small>명단에 없을 때</small></span><input type="text" data-overtime-field="empName" maxlength="' + MAX_NAME_LEN + '" value="' + esc(empNameVal) + '" placeholder="직원 이름" autocomplete="off"></label>' +
        '<label class="sched-overtime-field sched-overtime-field-date"><span>날짜</span><input type="date" data-overtime-field="date" min="' + minDate + '" max="' + maxDate + '" value="' + esc(dateVal) + '" aria-label="연장근무 날짜"></label>' +
      '</div>' +
      '<div class="sched-overtime-form-row">' +
        '<label class="sched-overtime-field"><span>시간</span><select data-overtime-field="timeType" aria-label="연장근무 시간 구분">' + overtimeTimeOptionsHtml(timeTypeVal) + '</select></label>' +
        '<label class="sched-overtime-field sched-overtime-field-range"><span>시간 범위 <small>시간 지정 시 · 예: 18:00~20:00</small></span><input type="text" data-overtime-field="timeRange" maxlength="' + MAX_TIME_RANGE_LEN + '" value="' + esc(timeRangeVal) + '" placeholder="예: 18:00~20:00" autocomplete="off"></label>' +
        '<label class="sched-overtime-field sched-overtime-field-hours"><span>시간수 <small>시간 직접 입력 · 0.5~12h</small></span><input type="number" data-overtime-field="hours" min="0.5" max="12" step="0.5" value="' + esc(hoursVal) + '" placeholder="예: 2"></label>' +
      '</div>' +
      '<div class="sched-overtime-form-row sched-overtime-form-row-reason">' +
        '<label class="sched-overtime-field sched-overtime-field-reason"><span>사유 <small>최대 ' + MAX_REASON_LEN + '자 · 관리자만 열람</small></span><input type="text" data-overtime-field="reason" maxlength="' + MAX_REASON_LEN + '" value="' + esc(reasonVal) + '" placeholder="예: 재고 정리, 마감 후 청소" autocomplete="off"></label>' +
        '<button type="button" class="btn btn-sm btn-primary sched-overtime-save" data-action="overtime-save">' + (editing ? '수정 저장' : '+ 연장근무 추가') + '</button>' +
        (editing ? '<button type="button" class="btn btn-sm btn-ghost" data-action="overtime-cancel">취소</button>' : '') +
      '</div>' +
    '</form>';
  }

  function overtimeHtml(record, targetDef, monthKey, state, account, todayStr) {
    if (!canManageScheduleOvertime(account, targetDef.id)) return overtimeLockedHtml();
    var list = sortedOvertimeRecords(record);
    var sum = overtimeSummary(record);
    var editingId = state && state.editingOvertimeId ? String(state.editingOvertimeId) : '';
    var editing = null;
    if (editingId) {
      (record.overtimeRecords || []).forEach(function (r) { if (r.id === editingId) editing = r; });
      if (!editing) editingId = '';
    }

    var rows = '';
    if (!list.length) {
      rows = '<tr class="sched-overtime-empty-row"><td colspan="7" class="sched-overtime-empty">등록된 연장근무 기록이 없습니다. 위 입력칸에서 추가해 주세요.</td></tr>';
    } else {
      list.forEach(function (rec) {
        var wd = WEEK[weekdayOfDate(rec.date)];
        var tLabel = overtimeTimeLabel(rec);
        var timeDetail = rec.timeType === 'range' && rec.timeRange ? rec.timeRange : '';
        rows += '<tr class="sched-overtime-row' + (rec.id === editingId ? ' is-editing' : '') + '" data-overtime-row="' + esc(rec.id) + '" data-overtime-date="' + esc(rec.date) + '">' +
          '<td class="sched-overtime-date"><strong>' + esc(rec.date) + '</strong> <small>(' + esc(wd) + ')</small></td>' +
          '<td class="sched-overtime-emp">' + esc(rec.empName) + '</td>' +
          '<td class="sched-overtime-time">' + esc(tLabel) + (timeDetail ? ' <small>' + esc(timeDetail) + '</small>' : '') + '</td>' +
          '<td class="sched-overtime-hours"><strong>' + esc(formatHours(rec.hours)) + '</strong>h</td>' +
          '<td class="sched-overtime-reason">' + esc(rec.reason || '') + '</td>' +
          '<td class="sched-overtime-meta">' + esc(rec.updatedBy || '-') + (rec.updatedAt ? '<br><small>' + esc(util.formatDateTime(rec.updatedAt)) + '</small>' : '') + '</td>' +
          '<td class="sched-overtime-actions sched-no-print">' +
            '<button type="button" class="btn btn-sm btn-ghost" data-action="overtime-edit" data-overtime-id="' + esc(rec.id) + '">수정</button>' +
            '<button type="button" class="btn btn-sm btn-ghost sched-overtime-del" data-action="overtime-del" data-overtime-id="' + esc(rec.id) + '">삭제</button>' +
          '</td>' +
        '</tr>';
      });
    }

    return '<section class="card sched-overtime-card" data-sched-overtime>' +
      '<div class="sched-overtime-head">' +
        '<div class="sched-overtime-head-left">' +
          '<strong class="sched-overtime-title">연장근무 관리</strong>' +
          '<span class="sched-overtime-sub">' + esc(targetDef.name) + ' · 매장·공장 관리자 전용</span>' +
        '</div>' +
        '<div class="sched-overtime-summary" data-overtime-summary>총 <strong>' + sum.count + '</strong>건 · 총 <strong>' + esc(formatHours(sum.hours)) + '</strong>시간</div>' +
      '</div>' +
      overtimeFormHtml(record, monthKey, editing, todayStr) +
      '<div class="sched-overtime-list-head">' +
        '<span class="sched-overtime-list-title">등록된 연장근무 기록 <small>날짜순</small></span>' +
        '<button type="button" class="btn btn-sm" data-action="overtime-csv">↓ 연장근무 기록 CSV(엑셀)</button>' +
      '</div>' +
      '<div class="sched-overtime-table-wrap">' +
        '<table class="sched-overtime-table" data-overtime-table aria-label="' + esc(targetDef.name + ' 연장근무 기록') + '">' +
          '<thead><tr>' +
            '<th scope="col">날짜</th><th scope="col">직원</th><th scope="col">시간</th><th scope="col">시간수</th>' +
            '<th scope="col">사유</th><th scope="col">작성</th><th scope="col" class="sched-no-print">관리</th>' +
          '</tr></thead>' +
          '<tbody>' + rows + '</tbody>' +
        '</table>' +
      '</div>' +
      '<p class="hint sched-overtime-hint">사유와 상세 시간은 관리자만 볼 수 있으며 월간 캘린더·인쇄 화면에는 표시되지 않습니다. 시간 지정은 시작~종료 시간(예: 18:00~20:00)으로 자동 계산(자정 넘김 포함)되고, 1시간·1.5시간·2시간·3시간 프리셋 또는 시간 직접 입력(0.5~12시간)을 씁니다.</p>' +
    '</section>';
  }

  function tabsHtml(activeTab) {
    var items = [
      { tab: 'calendar', label: '월간 캘린더' },
      { tab: 'matrix', label: '전체 표' },
      { tab: 'overtime', label: '연장근무 관리' }
    ];
    return '<div class="tabs sched-tabs sched-no-print" role="tablist" aria-label="스케줄 화면 전환">' +
      items.map(function (it) {
        var active = activeTab === it.tab;
        return '<button type="button" class="auth-tab sched-tab' + (active ? ' is-active' : '') + '" role="tab" id="sched-tab-' + it.tab + '" aria-selected="' + (active ? 'true' : 'false') + '" aria-controls="sched-panel-' + it.tab + '" data-action="tab" data-tab="' + it.tab + '">' + esc(it.label) + '</button>';
      }).join('') +
    '</div>';
  }

  function settingsHtml(record, locked) {
    var st = normalizeSettings(record.settings);
    var dis = locked ? ' disabled' : '';
    return '<div class="sched-settings sched-no-print" role="group" aria-label="근무조 표시 설정">' +
      '<label class="sched-toggle"><input type="checkbox" data-setting="useMiddle"' + (st.useMiddle ? ' checked' : '') + dis + '><span>미들 사용</span></label>' +
      '<label class="sched-toggle" title="쓰는 달에만 켜고, 안 쓰는 달에는 꺼 두세요"><input type="checkbox" data-setting="splitPos"' + (st.splitPos ? ' checked' : '') + dis + '><span>포스 담당자 표시</span></label>' +
    '</div>';
  }

  function storeHtml(record, targetDef, monthKey, state, todayStr) {
    var locked = record.status === 'submitted';
    var st = statusInfo(record);
    var factory = isFactoryTarget(targetDef);
    var kindLabel = factory ? '공장' : '매장';
    var todayMonth = String(todayStr || util.todayKST()).slice(0, 7);
    var dis = locked ? ' disabled' : '';
    var activeTab = defaultTabFor(state && state.tab);
    var sdef = normalizeSettings(record.settings);
    var activeBrush = factory && OFF_CODES.indexOf(state && state.brush) < 0 && !(state && (state.brush === 'cycle' || state.brush === 'blank')) ? 'off' : (state && state.brush);

    var submittedBanner = locked
      ? '<div class="banner banner-ok sched-submitted-banner sched-no-print" role="status"><span><strong>제출 완료</strong> · ' + esc(record.submittedAt ? util.formatDateTime(record.submittedAt) : '') + ' · 제출자 ' + esc(submittedByLabel(record)) + '</span><span class="banner-actions"><span class="badge badge-ok">읽기 전용</span></span></div>'
      : '';

    var head =
      '<div class="sched-store-head sched-no-print">' +
        '<div class="sched-store-head-main">' +
          '<a class="btn btn-sm btn-ghost sched-back" href="#/schedule?month=' + monthKey + '" data-action="back-hub">← 점포 선택</a>' +
          '<div class="sched-store-title">' +
            '<span class="eyebrow">SCHEDULE · ' + kindLabel + '</span>' +
            '<h2>' + esc(targetDef.name) + ' <small class="sched-month-sub">' + esc(util.formatMonthTitle(monthKey)) + '</small>' +
            (factory ? ' <small class="sched-kind-sub">파트별 휴무 달력</small>' : '') + '</h2>' +
          '</div>' +
          previewBadgeHtml(syncBadgeMode(state)) +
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
          /* 공장은 미들 사용 / 포스 담당자 표시 설정 없음 — 매장 화면과 명확히 구분되는 초심플 달력 */
          (factory ? '' : settingsHtml(record, locked)) +
          '<div class="ws-toolbar-group sched-actions">' +
            (canManageMonthNotice(state && state.account) ? '<button type="button" class="btn btn-sm sched-notice-btn" data-action="notice-open" data-notice-open-top title="이 달의 법정공휴일 수 · 공지 메모 편집">월별 공휴일·공지</button>' : '') +
            '<button type="button" class="btn btn-sm sched-top-emp-btn" data-action="emp-manage" data-emp-manage-top title="직원 추가 · 입사일 · 연차 보정 관리">직원 관리</button>' +
            '<button type="button" class="btn btn-sm" data-action="csv">↓ CSV(엑셀)</button>' +
            '<button type="button" class="btn btn-sm" data-action="print" data-print-mode="calendar" title="A4 가로 한 장 월간 캘린더로 인쇄">' + (factory ? '인쇄 (휴무 달력)' : '인쇄 (월간 캘린더)') + '</button>' +
            '<button type="button" class="btn btn-sm" data-action="print-matrix" title="월간 표를 가로 A4로 인쇄">표 인쇄</button>' +
            (locked
              ? '<button type="button" class="btn btn-sm btn-danger sched-submit-btn" data-action="unsubmit">수정으로 되돌리기</button>'
              : '<button type="button" class="btn btn-sm btn-primary sched-submit-btn" data-action="submit">제출 완료</button>') +
          '</div>' +
        '</div>' +
      '</div>' +
      syncBannerHtml(state) +
      ((state && state.firebase && !(record.employees || []).length)
        ? '<div class="banner banner-info sched-empty-roster sched-no-print" data-sched-empty-roster><span>아직 등록된 직원이 없습니다. <strong>' + esc(EMPTY_ROSTER_HINT) + '</strong>.</span></div>'
        : '') +
      submittedBanner +
      tabsHtml(activeTab) +
      monthNoticeBannerHtml(state && state.data, monthKey, canManageMonthNotice(state && state.account));

    var panel = '';
    if (activeTab === 'calendar') {
      panel = '<div id="sched-panel-calendar" role="tabpanel" aria-labelledby="sched-tab-calendar">' +
        (factory ? factoryCalendarHtml(record, targetDef, monthKey, state, todayStr) : calendarHtml(record, targetDef, monthKey, state, todayStr)) +
      '</div>';
    } else if (activeTab === 'overtime') {
      panel = '<div id="sched-panel-overtime" role="tabpanel" aria-labelledby="sched-tab-overtime">' +
        overtimeHtml(record, targetDef, monthKey, state, state.account, todayStr) +
      '</div>';
    } else {
      var matrixFilter = factory ? partFilterHtml(targetDef, state && state.partFilter) : '';
      var matrixLegend = factory
        ? '휴 = 휴무(기준 차감) · 연 = 연차 · 반 = 반차(0.5) · 결 = 결근·기타 · 빈칸 = 미지정. 직원은 소속 파트별 그룹으로 묶여 표시됩니다. 셀을 누르면 선택한 입력 상태가 바로 찍힙니다(순환: 빈칸 → 휴 → 연 → 반 → 결). 포스 담당·근무조 행은 공장 스케줄에 없습니다.'
        : '오 = 오픈 · 미 = 미들 · 마 = 마감 · 휴 = 휴무(기준 차감) · 연 = 연차 · 반 = 반차(0.5) · 결 = 결근·기타 · 빈칸 = 미지정. 셀을 누르면 선택한 입력 상태가 바로 찍힙니다. 포스 담당은 오픈·미들·마감 직원을 날짜 칸의 그날 스케줄 입력 창 <strong>3. 포스 담당자 지정 (선택)</strong>에서 켜고 끄며, 이 표에서는 <strong>오(포)·미(포)·마(포)</strong>로 표시됩니다. 오른쪽 요약의 <strong>휴무 / 기준</strong>에서 초과·부족을 확인하고, 하단 <strong>일별 휴무 인원</strong>·<strong>일별 근무조</strong>로 그날 비는 인원과 근무조 인원을 확인하세요.';
      panel = '<div id="sched-panel-matrix" role="tabpanel" aria-labelledby="sched-tab-matrix">' +
        '<section class="card sched-palette-card sched-no-print">' +
          '<div class="sched-palette-head">' +
            '<span class="sched-palette-title">입력 상태</span>' +
            '<span class="sched-palette-hint" data-sched-brush-hint>' + esc(brushHint(activeBrush, sdef, factory ? 'factory' : 'store')) + '</span>' +
          '</div>' +
          '<div class="sched-palette" role="group" aria-label="셀 입력 상태 선택">' + paletteHtml(activeBrush, locked, sdef, factory ? 'factory' : 'store') + '</div>' +
          addFormHtml(locked, targetDef) +
        '</section>' +
        matrixFilter +
        '<section class="card sched-table-card">' +
          '<div class="sched-print-head"><strong>' + esc(targetDef.name) + '</strong> · ' + esc(util.formatMonthTitle(monthKey)) + (factory ? ' 파트별 휴무표' : ' 스케줄') + ' <span>월 기준 휴무 ' + clampTarget(record.target) + '회 · ' + esc(st.label) + '</span></div>' +
          '<div class="sched-table-scroll">' +
            tableHtml(record, monthKey, { locked: locked, todayStr: todayStr, editingEmpId: state.editingEmpId, storeName: targetDef.name, targetDef: targetDef, partFilter: state && state.partFilter, data: state && state.data, storeId: state && state.storeId }) +
          '</div>' +
          '<p class="hint sched-legend sched-no-print">' + matrixLegend + '</p>' +
        '</section>' +
      '</div>';
    }

    return head + panel;
  }

  /* ---------- 8) 뷰 (mount) ---------- */

  function mount(container, item, params) {
    var useFb = firebaseAvailable(); /* 정식 환경: Firebase 실시간 동기화 / 테스트·오프라인: localStorage 미리보기 */
    var targets = targetsFromConfig();
    var adapter = null;
    var p = params || {};
    var initialStore = p.store ? String(p.store) : '';
    if (initialStore && !findTarget(targets, initialStore)) initialStore = '';
    var today = util.todayKST();
    var storageWasEmpty = true;
    if (!useFb) {
      try { storageWasEmpty = !localStorage.getItem(STORAGE_KEY); } catch (e0) { storageWasEmpty = false; }
    }
    var state = {
      view: initialStore ? 'store' : 'hub',
      storeId: initialStore,
      /* 명시적인 URL 쿼리(?month=YYYY-MM)가 있을 때만 그 달을 열고, 일반 메뉴 진입(#/schedule)은 항상 이번 달(오늘 기준)로 엽니다. (root-v15) */
      month: isValidMonth(p.month) ? String(p.month) : today.slice(0, 7),
      tab: defaultTabFor(p.tab),
      brush: 'off',
      partFilter: '',
      editingEmpId: '',
      modalDay: 0,
      modalState: 'open',
      empModal: false,
      sitesModal: false,
      noticeModal: false,
      smOpen: {},
      editingOvertimeId: '',
      sampleSeeded: false,
      firebase: useFb,
      locked: false,
      account: (auth && auth.getAccount) ? auth.getAccount() : null,
      loading: useFb,
      error: ''
    };
    var data = emptyData();
    var loaded = false;
    var offAdapter = null;
    var authKey = accountKeyOf(state.account);
    var saveErrorShown = false;

    function refreshTargets() {
      targets = targetsFromConfig();
    }

    function currentTargetDef() {
      return state.view === 'store' ? findTarget(targets, state.storeId) : null;
    }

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
        /* root-v15: 바뀐 달을 주소창에 덮어쓰지 않습니다 — 돌아왔을 때 항상 이번 달로 열림 */
        history.replaceState(null, '', scheduleRouteHash(state.view, state.storeId, state.tab));
      } catch (e) { /* 해시 갱신 실패는 무시 */ }
    }

    function saveRecord(record) {
      if (!record) return;
      record.updatedAt = new Date().toISOString();
      if (!adapter) return;
      var res;
      try { res = adapter.saveMonth(state.month, state.storeId, record); }
      catch (e) { res = Promise.reject(e); }
      if (res && typeof res.then === 'function') {
        res.then(function () { saveErrorShown = false; }).catch(function (err) {
          if (saveErrorShown) return;
          saveErrorShown = true;
          var msg = isPermissionDenied(err)
            ? '저장 권한이 없습니다. 관리자만 스케줄을 수정할 수 있습니다.'
            : ('스케줄을 저장하지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.'));
          util.toast(msg, 'error');
        });
      }
    }

    function setPrintMode() {
      try {
        if (document && document.body && document.body.classList) {
          document.body.classList.toggle('sched-print-mode', state.view === 'store');
          document.body.classList.toggle('sched-modal-open', (state.view === 'store' && !!(state.modalDay || state.empModal)) || state.sitesModal);
        }
      } catch (e) { /* ignore */ }
    }

    function seedOpts() {
      if (useFb) return { noSeed: true }; /* 실시간 모드에서는 샘플 직원·샘플 근무조를 절대 시딩하지 않음 */
      if (!storageWasEmpty || state.sampleSeeded) return null;
      return { seedSample: true };
    }

    function render() {
      setPrintMode();
      state.data = data;
      if (useFb && state.locked) {
        container.innerHTML = loginRequiredHtml(state);
        return;
      }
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
        var opts1 = seedOpts();
        var created = ensureMonth(data, state.month, [targetDef], opts1);
        if (opts1 && !useFb) state.sampleSeeded = true;
        var bucket = currentMonthBucket();
        /* 실시간 모드에서는 단순 열람·생성만으로 DB에 자동 write하지 않습니다(사용자가 편집·저장할 때만 기록). */
        if (!useFb) created.forEach(function (id) { adapter.saveMonth(state.month, id, bucket[id]); });
        var rec = bucket[targetDef.id];
        state.partFilter = normalizePartFilter(targetDef, state.partFilter);
        container.innerHTML = storeHtml(rec, targetDef, state.month, state, util.todayKST()) +
          dayModalHtml(rec, targetDef, state.month, state, util.todayKST()) +
          empManageModalHtml(rec, targetDef, state.month, state) +
          monthNoticeModalHtml(data, state, state.month);
        return;
      }
      var optsHub = seedOpts();
      var createdHub = ensureMonth(data, state.month, targets, optsHub);
      if (optsHub && !useFb) state.sampleSeeded = true;
      var bucketHub = currentMonthBucket();
      if (!useFb) createdHub.forEach(function (id) { adapter.saveMonth(state.month, id, bucketHub[id]); });
      var master = null;
      if (sites && typeof sites.getMaster === 'function') master = sites.getMaster();
      container.innerHTML = hubHtml(data, state, targets, util.todayKST(), state.account) +
        sitesManageModalHtml(master || { stores: [], factories: [] }, state, state.account, data);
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
      var td = currentTargetDef();
      var res = addEmployee(rec, {
        name: fieldValue('[data-new-field="name"]'),
        alias: fieldValue('[data-new-field="alias"]'),
        role: fieldValue('[data-new-field="role"]'),
        memo: fieldValue('[data-new-field="memo"]'),
        hireDate: fieldValue('[data-new-field="hireDate"]'),
        leaveAdjust: fieldValue('[data-new-field="leaveAdjust"]'),
        part: isFactoryTarget(td) ? fieldValue('[data-new-field="part"]') : undefined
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
      var td = currentTargetDef();
      var err = updateEmployee(rec, empId, {
        name: fieldValue('[data-emp-field="name"]'),
        alias: fieldValue('[data-emp-field="alias"]'),
        role: fieldValue('[data-emp-field="role"]'),
        memo: fieldValue('[data-emp-field="memo"]'),
        hireDate: fieldValue('[data-emp-field="hireDate"]'),
        leaveAdjust: fieldValue('[data-emp-field="leaveAdjust"]'),
        leaveAdjustMemo: fieldValue('[data-emp-field="leaveAdjustMemo"]'),
        part: isFactoryTarget(td) ? fieldValue('[data-emp-field="part"]') : undefined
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
      state.modalDay = 0;
      state.empModal = false;
      state.noticeModal = false;
      state.editingOvertimeId = '';
      syncHash();
      render();
    }

    function setTab(nextTab) {
      var tab = normalizeTab(nextTab);
      if (!tab) return;
      state.tab = tab;
      state.modalDay = 0;
      state.empModal = false;
      state.editingOvertimeId = '';
      syncHash();
      render();
    }

    /* ---- 그날 스케줄 입력 모달 ---- */

    function openDayModal(day) {
      var rec = currentRecord();
      if (!rec) return;
      var d = Number(day);
      if (!(d >= 1 && d <= util.daysInMonth(state.month))) return;
      state.modalDay = d;
      state.modalState = isFactoryTarget(currentTargetDef()) ? 'off' : 'open';
      state.empModal = false;
      state.sitesModal = false;
      render();
    }

    /* 모달의 날짜 메모 입력값을 레코드에 반영(바뀐 경우에만 저장). 모달을 닫거나 날짜를 옮길 때 호출합니다. */
    function flushModalNote(showToast) {
      var rec = currentRecord();
      if (!rec || rec.status === 'submitted') return '';
      var day = Number(state.modalDay);
      if (!(day >= 1 && day <= 31)) return '';
      var el = null;
      try { el = container.querySelector('[data-day-modal-note]'); } catch (e) { el = null; }
      if (!el) return '';
      var val = String(el.value === null || el.value === undefined ? '' : el.value);
      var before = (rec.dayNotes && rec.dayNotes[String(day)]) || '';
      var note = setDayNote(rec, day, val);
      if (note !== before) {
        saveRecord(rec);
        if (showToast) util.toast(note ? (day + '일 메모를 저장했습니다.') : (day + '일 메모를 지웠습니다.'));
      }
      return note;
    }

    function closeDayModal() {
      if (!state.modalDay) return;
      flushModalNote(false);
      state.modalDay = 0;
      render();
    }

    function saveCloseDayModal() {
      var rec = currentRecord();
      if (!rec || !state.modalDay) return;
      var day = Number(state.modalDay);
      if (rec.status === 'submitted') {
        state.modalDay = 0;
        render();
        util.toast('제출 완료된 스케줄은 읽기 전용입니다.');
        return;
      }
      flushModalNote(false);
      saveRecord(rec);
      state.modalDay = 0;
      render();
      util.toast(formatDayModalTitle(state.month, day) + ' 스케줄을 저장했습니다.');
    }

    function moveDayModal(delta) {
      var days = util.daysInMonth(state.month);
      var cur = Number(state.modalDay);
      if (!(cur >= 1 && cur <= days)) return;
      flushModalNote(false);
      var next = cur + delta;
      if (next < 1) next = 1;
      if (next > days) next = days;
      if (next === cur) return;
      state.modalDay = next;
      render();
    }

    function setModalState(stateKey) {
      var rec = currentRecord();
      if (!rec || !state.modalDay) return;
      if (rec.status === 'submitted') { util.toast('제출 완료된 스케줄입니다. 수정으로 되돌리면 편집할 수 있습니다.'); return; }
      var kind = isFactoryTarget(currentTargetDef()) ? 'factory' : 'store';
      if (!dayModalStateAllowed(stateKey, rec.settings, kind)) return;
      state.modalState = stateKey;
      render();
    }

    function assignFromModal(empId) {
      var rec = currentRecord();
      if (!rec || !state.modalDay) return;
      if (rec.status === 'submitted') { util.toast('제출 완료된 스케줄입니다. 수정으로 되돌리면 편집할 수 있습니다.'); return; }
      var day = Number(state.modalDay);
      if (!(day >= 1 && day <= util.daysInMonth(state.month))) return;
      var emp = null;
      (rec.employees || []).forEach(function (e) { if (e.id === empId) emp = e; });
      if (!emp) return;
      var selected = state.modalState || (isFactoryTarget(currentTargetDef()) ? 'off' : 'open');
      var code = selected === 'clear' ? '' : normalizeCode(selected);
      if (selected !== 'clear' && !code) return;
      setCell(rec, empId, day, code);
      saveRecord(rec);
      renderKeepScroll('[data-day-modal-scroll]');
    }

    /* 모달 3번 섹션: 포스 담당자 지정(선택) — 오픈/미들/마감 직원의 포스 담당 플래그 ON/OFF */
    function togglePosFromModal(empId) {
      var rec = currentRecord();
      if (!rec || !state.modalDay) return;
      if (rec.status === 'submitted') { util.toast('제출 완료된 스케줄입니다. 수정으로 되돌리면 편집할 수 있습니다.'); return; }
      if (!normalizeSettings(rec.settings).splitPos) return;
      var day = Number(state.modalDay);
      if (!(day >= 1 && day <= util.daysInMonth(state.month))) return;
      if (!isPosAllowedCode(cellValue(rec, empId, day))) return;
      togglePosMark(rec, empId, day);
      saveRecord(rec);
      renderKeepScroll('[data-day-modal-scroll]');
    }

    /* 모달을 연 채로 다시 그릴 때 스크롤 위치를 유지 */
    function renderKeepScroll(selector) {
      var sc = null;
      try {
        var el = container.querySelector(selector);
        if (el && typeof el.scrollTop === 'number') sc = el.scrollTop;
      } catch (e) { sc = null; }
      render();
      try {
        if (sc) {
          var el2 = container.querySelector(selector);
          if (el2) el2.scrollTop = sc;
        }
      } catch (e2) { /* ignore */ }
    }

    /* ---- 직원 명단 관리 모달 ---- */

    function empModalField(empId, field) {
      return fieldValue('[data-em-emp="' + empId + '"][data-em-field="' + field + '"]');
    }

    function doEmpModalAdd() {
      var rec = currentRecord();
      if (!rec || rec.status === 'submitted') return;
      var td = currentTargetDef();
      var res = addEmployee(rec, {
        name: fieldValue('[data-em-new="name"]'),
        alias: fieldValue('[data-em-new="alias"]'),
        role: fieldValue('[data-em-new="role"]'),
        memo: fieldValue('[data-em-new="memo"]'),
        hireDate: fieldValue('[data-em-new="hireDate"]'),
        leaveAdjust: fieldValue('[data-em-new="leaveAdjust"]'),
        leaveAdjustMemo: fieldValue('[data-em-new="leaveAdjustMemo"]'),
        part: isFactoryTarget(td) ? fieldValue('[data-em-new="part"]') : undefined
      });
      if (!res.ok) { util.toast(res.error, 'error'); return; }
      saveRecord(rec);
      render();
      util.toast('직원을 추가했습니다: ' + res.employee.name);
    }

    function doEmpModalSave(empId) {
      var rec = currentRecord();
      if (!rec || rec.status === 'submitted') return;
      var td = currentTargetDef();
      var err = updateEmployee(rec, empId, {
        name: empModalField(empId, 'name'),
        alias: empModalField(empId, 'alias'),
        role: empModalField(empId, 'role'),
        memo: empModalField(empId, 'memo'),
        hireDate: empModalField(empId, 'hireDate'),
        leaveAdjust: empModalField(empId, 'leaveAdjust'),
        leaveAdjustMemo: empModalField(empId, 'leaveAdjustMemo'),
        part: isFactoryTarget(td) ? empModalField(empId, 'part') : undefined
      });
      if (err) { util.toast(err, 'error'); return; }
      saveRecord(rec);
      renderKeepScroll('[data-emp-modal-scroll]');
      util.toast('직원 정보를 수정했습니다.');
    }

    function doEmpModalDelete(empId) {
      var rec = currentRecord();
      if (!rec || rec.status === 'submitted') return;
      var targetEmp = null;
      (rec.employees || []).forEach(function (emp) { if (emp.id === empId) targetEmp = emp; });
      if (!targetEmp) return;
      if (!askConfirm('「' + targetEmp.name + '」 직원과 입력된 일정을 삭제할까요?')) return;
      removeEmployee(rec, empId);
      saveRecord(rec);
      render();
      util.toast('직원을 삭제했습니다: ' + targetEmp.name);
    }

    function overtimeFieldsFromDom() {
      return {
        empId: fieldValue('[data-overtime-field="empId"]'),
        empName: fieldValue('[data-overtime-field="empName"]'),
        date: fieldValue('[data-overtime-field="date"]'),
        timeType: fieldValue('[data-overtime-field="timeType"]'),
        timeRange: fieldValue('[data-overtime-field="timeRange"]'),
        hours: fieldValue('[data-overtime-field="hours"]'),
        reason: fieldValue('[data-overtime-field="reason"]')
      };
    }

    function doSaveOvertime() {
      var rec = currentRecord();
      if (!rec) return;
      if (!canManageScheduleOvertime(state.account, state.storeId)) {
        util.toast('연장근무 기록은 해당 매장/공장 관리자만 관리할 수 있습니다.', 'error');
        return;
      }
      var input = overtimeFieldsFromDom();
      if (state.editingOvertimeId) {
        var err = updateOvertimeRecord(rec, state.editingOvertimeId, input, state.month, state.account);
        if (err) { util.toast(err, 'error'); return; }
        state.editingOvertimeId = '';
        saveRecord(rec);
        render();
        util.toast('연장근무 기록을 수정했습니다.');
        return;
      }
      var res = addOvertimeRecord(rec, input, state.month, state.account);
      if (!res.ok) { util.toast(res.error, 'error'); return; }
      saveRecord(rec);
      render();
      util.toast('연장근무 기록을 추가했습니다.');
    }

    function downloadCsvText(text, filename, toastMsg) {
      try {
        var blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { try { URL.revokeObjectURL(url); } catch (err) { /* ignore */ } }, 1000);
        util.toast(toastMsg + ': ' + filename);
      } catch (err2) {
        util.toast('CSV 파일을 만들지 못했습니다.', 'error');
      }
    }

    /* ---- 매장 · 공장 관리 (최고관리자 hare01 전용) ---- */
    function requireSitesRoot() {
      if (canManageSites(state.account)) return true;
      var msg = (sites && sites.ROOT_ONLY_MESSAGE) || '매장 · 공장 관리는 최고관리자(hare01)만 할 수 있습니다.';
      util.toast(msg, 'error');
      return false;
    }

    function saveMasterAndRender(master, msg) {
      var res = null;
      if (sites && typeof sites.saveMaster === 'function') res = sites.saveMaster(master);
      function done() {
        refreshTargets();
        state.partFilter = '';
        renderKeepScroll('[data-sites-modal-scroll]');
        if (msg) util.toast(msg);
      }
      if (res && typeof res.then === 'function') {
        res.then(done).catch(function (err) {
          util.toast('매장·공장 정보를 저장하지 못했습니다. ' + (isPermissionDenied(err) ? '최고관리자(hare01)만 저장할 수 있습니다.' : (err && err.message ? err.message : '연결 상태를 확인해 주세요.')), 'error');
        });
      } else {
        done();
      }
    }

    /* ---- 월별 공휴일 · 공지 저장 / 매장·공장 관리 아코디언 토글 ---- */

    function toggleSitesAccordion(btn) {
      if (!canManageSites(state.account)) return;
      var key = btn && btn.getAttribute ? String(btn.getAttribute('data-sm-toggle') || '') : '';
      if (!key) return;
      if (!state.smOpen || typeof state.smOpen !== 'object') state.smOpen = {};
      state.smOpen[key] = state.smOpen[key] !== true;
      renderKeepScroll('[data-sites-modal-scroll]');
    }

    function persistMonthNotice(notice) {
      var mk = state.month;
      if (!data.notices || typeof data.notices !== 'object') data.notices = {};
      var prev = data.notices[mk] || null;
      var rec = null;
      if (notice) {
        rec = {
          holidays: notice.holidays,
          memo: notice.memo,
          updatedAt: new Date().toISOString(),
          updatedBy: accountLabel(state.account)
        };
        data.notices[mk] = rec;
      } else {
        delete data.notices[mk];
      }
      function rollback(err) {
        if (prev) data.notices[mk] = prev; else delete data.notices[mk];
        var msg = isPermissionDenied(err)
          ? '월별 공휴일·공지는 관리자만 저장할 수 있습니다.'
          : ('월별 공휴일·공지를 저장하지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.'));
        util.toast(msg, 'error');
        render();
      }
      if (!adapter || typeof adapter.saveNotice !== 'function') return;
      var res = null;
      try { res = adapter.saveNotice(mk, rec); } catch (e) { res = Promise.reject(e); }
      if (res && typeof res.then === 'function') res.catch(rollback);
      else if (res === false) rollback(null);
    }

    function doSaveMonthNotice(fromSitesModal) {
      if (!canManageMonthNotice(state.account)) {
        util.toast('월별 공휴일·공지는 관리자만 저장할 수 있습니다.', 'error');
        return;
      }
      var raw = fromSitesModal
        ? { holidays: fieldValue('[data-sm-notice-holidays]'), memo: fieldValue('[data-sm-notice-memo]') }
        : { holidays: fieldValue('[data-notice-field="holidays"]'), memo: fieldValue('[data-notice-field="memo"]') };
      var notice = normalizeMonthNotice(raw);
      persistMonthNotice(notice);
      state.noticeModal = false;
      if (fromSitesModal) renderKeepScroll('[data-sites-modal-scroll]');
      else render();
      var title = util.formatMonthTitle(state.month);
      util.toast(notice ? (title + ' 법정공휴일·공지를 저장했습니다.') : (title + ' 법정공휴일·공지를 지웠습니다.'));
    }

    function handleSitesModalAction(action, btn) {
      /* 핸들러 재검사 — UI를 우회해도 최고관리자(hare01)가 아니면 아무 것도 바꾸지 않는다 */
      if (!requireSitesRoot()) return;
      if (!sites || typeof sites.getMaster !== 'function') return;
      var master = sites.getMaster();
      var res = null;
      var msg = '';
      var fid = String(btn.getAttribute('data-factory') || '');
      var pid = String(btn.getAttribute('data-part') || '');
      var sid = String(btn.getAttribute('data-site') || '');

      if (action === 'sm-store-add') {
        res = sites.addStore(master, { name: fieldValue('[data-sm-new-store-name]') }, state.account);
        if (res.ok) msg = '매장을 추가했습니다: ' + res.store.name;
      } else if (action === 'sm-store-save') {
        res = sites.updateStore(master, sid, { name: fieldValue('[data-sm-store-name="' + sid + '"]') }, state.account);
        if (res.ok) msg = '매장 이름을 저장했습니다: ' + res.store.name;
      } else if (action === 'sm-store-hide') {
        var curStore = null;
        master.stores.forEach(function (s) { if (s.id === sid) curStore = s; });
        if (!curStore) return;
        res = sites.updateStore(master, sid, { hidden: !curStore.hidden }, state.account);
        if (res.ok) msg = (res.store.hidden ? '매장을 숨겼습니다: ' : '매장을 다시 보이게 했습니다: ') + res.store.name;
      } else if (action === 'sm-factory-add') {
        res = sites.addFactory(master, {
          name: fieldValue('[data-sm-new-factory-name]'),
          partsText: fieldValue('[data-sm-new-factory-parts]')
        }, state.account);
        if (res.ok) msg = '공장을 추가했습니다: ' + res.factory.name + ' (파트 ' + res.factory.parts.length + '개 · 생산일지 분류 연동)';
      } else if (action === 'sm-factory-save') {
        res = sites.updateFactory(master, fid, { name: fieldValue('[data-sm-factory-name="' + fid + '"]') }, state.account);
        if (res.ok) msg = '공장 이름을 저장했습니다: ' + res.factory.name;
      } else if (action === 'sm-factory-hide') {
        var curF = null;
        master.factories.forEach(function (f) { if (f.id === fid) curF = f; });
        if (!curF) return;
        res = sites.updateFactory(master, fid, { hidden: !curF.hidden }, state.account);
        if (res.ok) msg = (res.factory.hidden ? '공장을 숨겼습니다: ' : '공장을 다시 보이게 했습니다: ') + res.factory.name;
      } else if (action === 'sm-part-add') {
        res = sites.addPart(master, fid, fieldValue('[data-sm-new-part="' + fid + '"]'), state.account);
        if (res.ok) msg = '파트를 추가했습니다: ' + res.part.name + ' → 생산일지 분류 ' + res.part.category;
      } else if (action === 'sm-part-save') {
        res = sites.updatePart(master, fid, pid, { name: fieldValue('[data-sm-part-name="' + fid + '::' + pid + '"]') }, state.account);
        if (res.ok) msg = '파트 이름을 저장했습니다: ' + res.part.name;
      } else if (action === 'sm-part-hide') {
        var curF2 = null;
        master.factories.forEach(function (f) { if (f.id === fid) curF2 = f; });
        if (!curF2) return;
        var curP = null;
        (curF2.parts || []).forEach(function (p) { if (p.id === pid) curP = p; });
        if (!curP) return;
        res = sites.updatePart(master, fid, pid, { hidden: !curP.hidden }, state.account);
        if (res.ok) msg = (res.part.hidden ? '파트를 숨겼습니다: ' : '파트를 다시 보이게 했습니다: ') + res.part.name;
      } else {
        return;
      }
      if (!res) return;
      if (res.ok === false) { util.toast(res.error || '저장하지 못했습니다.', 'error'); return; }
      saveMasterAndRender(master, msg);
    }

    function handleClick(e) {
      var target = e && e.target ? e.target : null;
      var btn = target && target.closest ? target.closest('[data-action]') : null;
      if (!btn) {
        /* 모달 바깥(어두운 배경)을 누르면 닫기 */
        var bd = target && target.closest ? target.closest('[data-day-modal-backdrop], [data-emp-modal-backdrop], [data-sites-modal-backdrop], [data-notice-modal-backdrop]') : null;
        if (bd && target === bd) {
          if (state.modalDay) { closeDayModal(); return; }
          if (state.empModal) { state.empModal = false; render(); return; }
          if (state.noticeModal) { state.noticeModal = false; render(); return; }
          if (state.sitesModal) { state.sitesModal = false; render(); return; }
        }
        return;
      }
      var action = btn.getAttribute ? btn.getAttribute('data-action') : '';
      var rec = currentRecord();

      if (action === 'sched-login') {
        if (auth && typeof auth.openDialog === 'function') auth.openDialog('login');
        return;
      }

      if (action === 'month-prev') { setMonth(util.shiftMonth(state.month, -1)); return; }
      if (action === 'month-next') { setMonth(util.shiftMonth(state.month, 1)); return; }
      if (action === 'month-today') { setMonth(util.todayKST().slice(0, 7)); return; }

      if (action === 'tab') {
        setTab(String(btn.getAttribute('data-tab') || 'matrix'));
        return;
      }

      if (action === 'part-filter') {
        state.partFilter = normalizePartFilter(currentTargetDef(), btn.getAttribute('data-part'));
        render();
        return;
      }

      /* ---- 매장 · 공장 관리 (최고관리자 hare01 전용 · 핸들러에서 재검사) ---- */
      if (action === 'manage-sites') {
        if (!requireSitesRoot()) return;
        state.sitesModal = true;
        state.modalDay = 0;
        state.empModal = false;
        render();
        return;
      }
      if (action === 'sm-close') { state.sitesModal = false; render(); return; }
      if (action === 'sm-toggle') { toggleSitesAccordion(btn); return; }
      if (action === 'sm-notice-save') { doSaveMonthNotice(true); return; }
      if (action.indexOf('sm-') === 0) { handleSitesModalAction(action, btn); return; }

      /* ---- 월별 법정공휴일 · 공지 (전 점포·공장 공통) ---- */
      if (action === 'notice-open') {
        if (!canManageMonthNotice(state.account)) { util.toast('월별 공휴일·공지는 관리자만 편집할 수 있습니다.', 'error'); return; }
        state.noticeModal = true;
        state.modalDay = 0;
        state.empModal = false;
        state.sitesModal = false;
        render();
        return;
      }
      if (action === 'notice-close') { state.noticeModal = false; render(); return; }
      if (action === 'notice-save') { doSaveMonthNotice(false); return; }

      if (action === 'brush') {
        var brush = btn.getAttribute('data-brush');
        var brushKind = isFactoryTarget(currentTargetDef()) ? 'factory' : 'store';
        if (brushKind === 'factory' && WORK_CODES.indexOf(brush) >= 0) brush = 'off';
        state.brush = (brush === 'cycle' || brush === 'blank' || (MARKS[brush] && brush !== 'pos')) ? brush : 'off';
        render();
        return;
      }

      if (action === 'cell') {
        if (!rec) return;
        if (rec.status === 'submitted') { util.toast('제출 완료된 스케줄입니다. 수정으로 되돌리면 편집할 수 있습니다.'); return; }
        var empId = btn.getAttribute('data-emp');
        var day = Number(btn.getAttribute('data-day'));
        var cellKind = isFactoryTarget(currentTargetDef()) ? 'factory' : 'store';
        var next = nextCellValue(cellValue(rec, empId, day), state.brush, cellKind);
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

      /* ---- 월간 캘린더: 칸을 누르면 그날 스케줄 입력 모달 ---- */
      if (action === 'day-open') {
        if (!rec) return;
        openDayModal(btn.getAttribute('data-day'));
        return;
      }
      if (action === 'dm-close') { closeDayModal(); return; }
      if (action === 'dm-save-close') { saveCloseDayModal(); return; }
      if (action === 'dm-prev-day') { moveDayModal(-1); return; }
      if (action === 'dm-next-day') { moveDayModal(1); return; }
      if (action === 'dm-state') {
        setModalState(String(btn.getAttribute('data-state') || ''));
        return;
      }
      if (action === 'dm-assign') {
        assignFromModal(String(btn.getAttribute('data-emp') || ''));
        return;
      }
      if (action === 'dm-pos') {
        togglePosFromModal(String(btn.getAttribute('data-emp') || ''));
        return;
      }

      /* ---- 직원 명단 관리 모달 (달력 화면) ---- */
      if (action === 'emp-manage') {
        if (!rec) return;
        if (rec.status === 'submitted') { util.toast('제출 완료된 스케줄입니다. 수정으로 되돌리면 직원 명단을 편집할 수 있습니다.'); return; }
        state.empModal = true;
        state.modalDay = 0;
        render();
        return;
      }
      if (action === 'em-close') { state.empModal = false; render(); return; }
      if (action === 'em-add') { doEmpModalAdd(); return; }
      if (action === 'em-save') { doEmpModalSave(String(btn.getAttribute('data-emp') || '')); return; }
      if (action === 'em-del') { doEmpModalDelete(String(btn.getAttribute('data-emp') || '')); return; }

      if (action === 'overtime-save') { doSaveOvertime(); return; }
      if (action === 'overtime-cancel') { state.editingOvertimeId = ''; render(); return; }
      if (action === 'overtime-edit') {
        if (!rec) return;
        if (!canManageScheduleOvertime(state.account, state.storeId)) { util.toast('연장근무 기록은 해당 매장/공장 관리자만 관리할 수 있습니다.', 'error'); return; }
        state.editingOvertimeId = String(btn.getAttribute('data-overtime-id') || '');
        render();
        return;
      }
      if (action === 'overtime-del') {
        if (!rec) return;
        if (!canManageScheduleOvertime(state.account, state.storeId)) { util.toast('연장근무 기록은 해당 매장/공장 관리자만 관리할 수 있습니다.', 'error'); return; }
        var oid = String(btn.getAttribute('data-overtime-id') || '');
        var orec = null;
        (rec.overtimeRecords || []).forEach(function (r) { if (r.id === oid) orec = r; });
        if (!orec) return;
        if (!askConfirm('「' + orec.empName + ' · ' + orec.date + '」 연장근무 기록을 삭제할까요?')) return;
        removeOvertimeRecord(rec, oid);
        if (state.editingOvertimeId === oid) state.editingOvertimeId = '';
        saveRecord(rec);
        render();
        util.toast('연장근무 기록을 삭제했습니다.');
        return;
      }
      if (action === 'overtime-csv') {
        if (!rec) return;
        if (!canManageScheduleOvertime(state.account, state.storeId)) { util.toast('연장근무 기록은 해당 매장/공장 관리자만 내려받을 수 있습니다.', 'error'); return; }
        var targetDefOt = findTarget(targets, state.storeId) || { id: state.storeId, name: '' };
        downloadCsvText(buildOvertimeCsv(rec, targetDefOt, state.month), overtimeCsvFilename(targetDefOt, state.month), '연장근무 기록 CSV 파일을 내려받았습니다');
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
        downloadCsvText(buildCsv(rec, targetDefCsv, state.month), csvFilename(targetDefCsv, state.month), 'CSV 파일을 내려받았습니다');
        return;
      }
      if (action === 'print') {
        /* 월간 캘린더 보기로 전환(모달이 열려 있으면 닫고) A4 가로 1장으로 인쇄 */
        if (state.tab !== 'calendar') {
          state.tab = 'calendar';
          state.editingOvertimeId = '';
          syncHash();
        }
        state.modalDay = 0;
        state.empModal = false;
        render();
        try {
          if (typeof window.print === 'function') window.print();
          else util.toast('이 환경에서는 인쇄할 수 없습니다.', 'error');
        } catch (err3) { /* ignore */ }
        return;
      }
      if (action === 'print-matrix') {
        if (state.tab !== 'matrix') {
          state.tab = 'matrix';
          state.editingOvertimeId = '';
          syncHash();
        }
        state.modalDay = 0;
        state.empModal = false;
        render();
        try {
          if (typeof window.print === 'function') window.print();
          else util.toast('이 환경에서는 인쇄할 수 없습니다.', 'error');
        } catch (err4) { /* ignore */ }
        return;
      }
    }

    function handleChange(e) {
      var t = e && e.target ? e.target : null;
      if (!t || !t.matches) return;
      var rec = currentRecord();
      var isTarget = false, isSetting = false, isMemo = false, isDmNote = false;
      try { isTarget = t.matches('[data-target-input]'); } catch (err) { isTarget = false; }
      try { isSetting = t.matches('[data-setting]'); } catch (err1) { isSetting = false; }
      try { isMemo = t.matches('[data-month-memo]'); } catch (err2) { isMemo = false; }
      try { isDmNote = t.matches('[data-day-modal-note]'); } catch (errDm) { isDmNote = false; }

      if (isDmNote) {
        /* 그날 스케줄 모달의 날짜 메모 — 입력 중 포커스를 잃지 않도록 다시 그리지 않고 바로 저장 */
        if (!rec || rec.status === 'submitted' || !state.modalDay) return;
        setDayNote(rec, state.modalDay, t.value);
        saveRecord(rec);
        return;
      }

      if (isTarget) {
        if (!rec || rec.status === 'submitted') return;
        var next = clampTarget(t.value);
        if (next !== rec.target) {
          rec.target = next;
          saveRecord(rec);
          util.toast('월 기준 휴무를 ' + next + '회로 설정했습니다.');
        }
        render();
        return;
      }

      if (isSetting) {
        if (!rec) return;
        if (rec.status === 'submitted') { render(); return; }
        var key = t.getAttribute ? String(t.getAttribute('data-setting') || '') : '';
        if (!setSetting(rec, key, t.checked === true)) return;
        if (key === 'useMiddle' && t.checked !== true && state.brush === 'middle') state.brush = 'off';
        saveRecord(rec);
        render();
        return;
      }

      if (isMemo) {
        if (!rec) return;
        if (rec.status === 'submitted') { render(); return; }
        setMonthMemo(rec, t.value);
        saveRecord(rec);
        render();
        return;
      }
    }

    /* 직원 관리 모달에서 입사일 · 연차 보정을 입력하는 동안 그 행의 연차 요약을 바로 갱신 (저장 전 미리보기) */
    function refreshEmpLeavePreview(empId) {
      var rec = currentRecord();
      if (!rec) return;
      var emp = null;
      (rec.employees || []).forEach(function (e) { if (e.id === empId) emp = e; });
      if (!emp) return;
      var host = null;
      try { host = container.querySelector('[data-em-leave-summary="' + empId + '"]'); } catch (e1) { host = null; }
      if (!host) return;
      var probe = {
        id: emp.id,
        name: emp.name,
        hireDate: fieldValue('[data-em-emp="' + empId + '"][data-em-field="hireDate"]'),
        leaveAdjust: fieldValue('[data-em-emp="' + empId + '"][data-em-field="leaveAdjust"]'),
        leaveAdjustMemo: fieldValue('[data-em-emp="' + empId + '"][data-em-field="leaveAdjustMemo"]')
      };
      var st = computeLeaveStatus(probe, state.data || null, state.storeId, String(state.month || '').slice(0, 4), util.todayKST());
      host.innerHTML = empLeaveStatusLineHtml(probe, st);
      host.className = 'sched-em-leave-summary' + (st.remaining < 0 ? ' is-over' : '');
    }

    /* 모달 날짜 메모 한글 입력 등 실시간 자동 저장 (재렌더 없이 레코드·localStorage만 갱신) */
    function handleInput(e) {
      var t = e && e.target ? e.target : null;
      if (!t || !t.matches) return;
      var rec = currentRecord();
      var isDmNote = false;
      try { isDmNote = t.matches('[data-day-modal-note]'); } catch (err) { isDmNote = false; }
      if (isDmNote) {
        if (!rec || rec.status === 'submitted' || !state.modalDay) return;
        setDayNote(rec, state.modalDay, t.value);
        saveRecord(rec);
        return;
      }
      var isEmLeave = false;
      try {
        isEmLeave = t.matches('[data-em-field="hireDate"]') || t.matches('[data-em-field="leaveAdjust"]') || t.matches('[data-em-field="leaveAdjustMemo"]');
      } catch (errEmLeave) { isEmLeave = false; }
      if (isEmLeave && state.empModal) {
        var emId = t.getAttribute ? String(t.getAttribute('data-em-emp') || '') : '';
        if (emId) refreshEmpLeavePreview(emId);
      }
    }

    function handleKeydown(e) {
      var t = e && e.target ? e.target : null;
      if (!t || !t.matches) return;
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        var isNew = false, isEmp = false, isTargetInput = false, isDmNote = false, isOvertimeField = false;
        var isEmNew = false, isEmEmp = false, isDayOpen = false;
        try {
          isNew = t.matches('[data-new-field]');
          isEmp = t.matches('[data-emp-field]');
          isTargetInput = t.matches('[data-target-input]');
          isDmNote = t.matches('[data-day-modal-note]');
          isOvertimeField = t.matches('[data-overtime-field]');
          isEmNew = t.matches('[data-em-new]');
          isEmEmp = t.matches('[data-em-emp]');
          isDayOpen = t.matches('[data-action="day-open"]');
        } catch (err2) { /* ignore */ }
        if (isDayOpen) {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
            if (e.preventDefault) e.preventDefault();
            openDayModal(t.getAttribute ? t.getAttribute('data-day') : '');
          }
          return;
        }
        if (e.key !== 'Enter') return;
        if (isTargetInput) {
          if (t.blur) t.blur(); /* blur → change 이벤트로 기준 휴무 저장 */
          return;
        }
        if (isDmNote) {
          if (e.preventDefault) e.preventDefault();
          flushModalNote(true);
          return;
        }
        if (isOvertimeField) {
          if (e.preventDefault) e.preventDefault();
          doSaveOvertime();
          return;
        }
        if (isEmNew) {
          if (e.preventDefault) e.preventDefault();
          doEmpModalAdd();
          return;
        }
        if (isEmEmp) {
          if (e.preventDefault) e.preventDefault();
          doEmpModalSave(String(t.getAttribute ? t.getAttribute('data-em-emp') || '' : ''));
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
        var isEmpField = false;
        try { isEmpField = t.matches('[data-emp-field]'); } catch (err3) { isEmpField = false; }
        if (state.modalDay) { closeDayModal(); return; }
        if (state.empModal) { state.empModal = false; render(); return; }
        if (state.noticeModal) { state.noticeModal = false; render(); return; }
        if (state.sitesModal) { state.sitesModal = false; render(); return; }
        if (state.editingEmpId && isEmpField) { state.editingEmpId = ''; render(); return; }
        if (state.editingOvertimeId) { state.editingOvertimeId = ''; render(); return; }
      }
    }

    function hasOpenEditor() {
      return !!(state.editingEmpId || state.modalDay || state.empModal || state.sitesModal || state.noticeModal || state.editingOvertimeId);
    }

    function onAdapterData(nextData) {
      data = nextData || emptyData();
      loaded = true;
      state.loading = false;
      state.locked = false;
      state.error = '';
      if (hasOpenEditor()) return; /* 편집 중에는 입력값 보호 */
      render();
    }

    function onAdapterError(err) {
      loaded = false;
      if (useFb && (isPermissionDenied(err) || !state.account)) {
        state.loading = false;
        state.locked = true;
        state.error = '';
        data = emptyData();
        render();
        return;
      }
      state.loading = true;
      state.error = '스케줄 저장소를 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
      render();
    }

    function teardownAdapter() {
      if (offAdapter) { try { offAdapter(); } catch (e) { /* ignore */ } offAdapter = null; }
    }

    function setupAdapter() {
      teardownAdapter();
      if (!useFb) {
        adapter = createAdapter('local');
        offAdapter = adapter.subscribe(onAdapterData, onAdapterError);
        return;
      }
      if (!state.account) {
        adapter = null;
        loaded = false;
        state.loading = false;
        state.locked = true;
        state.error = '';
        data = emptyData();
        render();
        return;
      }
      adapter = createFirebaseAdapter(state.account);
      loaded = false;
      state.loading = true;
      state.locked = false;
      state.error = '';
      render();
      offAdapter = adapter.subscribe(onAdapterData, onAdapterError);
    }

    var offAuth = (auth && auth.subscribe) ? auth.subscribe(function (account) {
      state.account = account || null;
      if (useFb) {
        var key = accountKeyOf(state.account);
        if (key === authKey) {
          if (loaded && !state.locked && !hasOpenEditor()) render();
          return;
        }
        authKey = key;
        setupAdapter();
        return;
      }
      if (!loaded) return;
      if (state.editingEmpId || state.modalDay || state.empModal) return; /* 편집 중에는 입력값 보호 */
      render();
    }) : function () {};

    /* 공통 사업장·파트 마스터(js/sites.js) 실시간 구독 — 다른 기기에서 매장·공장을 바꿔도 즉시 반영 */
    var offSites = (useFb && sites && typeof sites.subscribeMaster === 'function') ? sites.subscribeMaster(function () {
      refreshTargets();
      if (!loaded) return;
      if (hasOpenEditor()) return;
      if (state.view === 'store' && !findTarget(targets, state.storeId)) { state.view = 'hub'; state.storeId = ''; }
      render();
    }, function () { /* sites 공개 읽기 실패는 무시 — 기본 마스터로 계속 표시 */ }) : function () {};

    container.addEventListener('click', handleClick);
    container.addEventListener('change', handleChange);
    container.addEventListener('input', handleInput);
    container.addEventListener('keydown', handleKeydown);
    setupAdapter();

    return function cleanup() {
      try { if (offAdapter) offAdapter(); } catch (e) { /* ignore */ }
      try { if (offAuth) offAuth(); } catch (e2) { /* ignore */ }
      try { if (offSites) offSites(); } catch (e4) { /* ignore */ }
      container.removeEventListener('click', handleClick);
      container.removeEventListener('change', handleChange);
      container.removeEventListener('input', handleInput);
      container.removeEventListener('keydown', handleKeydown);
      try {
        if (document && document.body && document.body.classList) {
          document.body.classList.remove('sched-print-mode');
          document.body.classList.remove('sched-modal-open');
        }
      } catch (e3) { /* ignore */ }
    };
  }

  /* ---------- export ---------- */

  WS.views.schedule = {
    mount: mount,
    helpers: {
      STORAGE_KEY: STORAGE_KEY,
      FUTURE_BASE_PATH: FUTURE_BASE_PATH,
      OVERTIME_BASE_PATH: OVERTIME_BASE_PATH,
      PREVIEW_LABEL: PREVIEW_LABEL,
      REALTIME_LABEL: REALTIME_LABEL,
      LOGIN_LABEL: LOGIN_LABEL,
      LOGIN_REQUIRED_MESSAGE: LOGIN_REQUIRED_MESSAGE,
      EMPTY_ROSTER_HINT: EMPTY_ROSTER_HINT,
      EMPTY_ROSTER_MESSAGE: EMPTY_ROSTER_MESSAGE,
      EMPTY_TABLE_MESSAGE: EMPTY_TABLE_MESSAGE,
      EMPTY_DAY_MODAL_MESSAGE: EMPTY_DAY_MODAL_MESSAGE,
      MAX_NOTICE_MEMO_LEN: MAX_NOTICE_MEMO_LEN,
      canManageMonthNotice: canManageMonthNotice,
      normalizeMonthNotice: normalizeMonthNotice,
      normalizeNoticesMap: normalizeNoticesMap,
      monthNoticeOf: monthNoticeOf,
      monthNoticeTitleText: monthNoticeTitleText,
      monthNoticeBannerHtml: monthNoticeBannerHtml,
      monthNoticeModalHtml: monthNoticeModalHtml,
      MAX_LEAVE_MEMO_LEN: MAX_LEAVE_MEMO_LEN,
      MAX_LEAVE_ADJUST: MAX_LEAVE_ADJUST,
      ANNUAL_LEAVE_BASE: ANNUAL_LEAVE_BASE,
      ANNUAL_LEAVE_MAX: ANNUAL_LEAVE_MAX,
      normalizeHireDate: normalizeHireDate,
      parseLeaveAdjust: parseLeaveAdjust,
      normalizeLeaveAdjust: normalizeLeaveAdjust,
      formatAdjustDays: formatAdjustDays,
      leaveAdjustInputValue: leaveAdjustInputValue,
      wholeMonthsBetween: wholeMonthsBetween,
      leaveRefDateForYear: leaveRefDateForYear,
      computeAnnualLeaveQuota: computeAnnualLeaveQuota,
      computeAnnualLeaveUsage: computeAnnualLeaveUsage,
      computeLeaveStatus: computeLeaveStatus,
      leaveQuotaDetailText: leaveQuotaDetailText,
      leaveStatusText: leaveStatusText,
      leaveTitleText: leaveTitleText,
      tableLeaveSummaryHtml: tableLeaveSummaryHtml,
      calendarLeaveChipHtml: calendarLeaveChipHtml,
      empLeaveSummaryHtml: empLeaveSummaryHtml,
      firebaseAvailable: firebaseAvailable,
      isPermissionDenied: isPermissionDenied,
      canWriteOvertimeRole: canWriteOvertimeRole,
      accountKeyOf: accountKeyOf,
      syncBadgeMode: syncBadgeMode,
      syncBannerHtml: syncBannerHtml,
      loginRequiredHtml: loginRequiredHtml,
      DEFAULT_TARGET: DEFAULT_TARGET,
      TARGET_MIN: TARGET_MIN,
      TARGET_MAX: TARGET_MAX,
      DEFAULT_TAB: DEFAULT_TAB,
      TABS: TABS,
      TAB_ALIASES: TAB_ALIASES,
      DAY_MODAL_STATES: DAY_MODAL_STATES,
      DAY_MODAL_STATE_LABELS: DAY_MODAL_STATE_LABELS,
      FACTORY_DAY_MODAL_STATES: FACTORY_DAY_MODAL_STATES,
      FACTORY_CYCLE_ORDER: FACTORY_CYCLE_ORDER,
      FACTORY_CAL_LEGEND_TEXT: FACTORY_CAL_LEGEND_TEXT,
      FACTORY_CAL_STORE_LABEL: FACTORY_CAL_STORE_LABEL,
      SITES_MANAGE_BTN_LABEL: SITES_MANAGE_BTN_LABEL,
      SITES_ROOT_ONLY_TEXT: SITES_ROOT_ONLY_TEXT,
      POS_SHIFT_CODES: POS_SHIFT_CODES,
      CAL_LEGEND_TEXT: CAL_LEGEND_TEXT,
      normalizeTab: normalizeTab,
      defaultTabFor: defaultTabFor,
      scheduleRouteHash: scheduleRouteHash,
      formatDayModalTitle: formatDayModalTitle,
      dayModalStateAllowed: dayModalStateAllowed,
      dayModalStatesFor: dayModalStatesFor,
      dayModalSummaryText: dayModalSummaryText,
      MARKS: MARKS,
      WORK_CODES: WORK_CODES,
      OFF_CODES: OFF_CODES,
      MARK_CODES: MARK_CODES,
      CYCLE_ORDER: CYCLE_ORDER,
      OVERTIME_TIME_TYPES: OVERTIME_TIME_TYPES,
      OVERTIME_TIME_CODES: OVERTIME_TIME_CODES,
      OVERTIME_MIN_HOURS: OVERTIME_MIN_HOURS,
      OVERTIME_MAX_HOURS: OVERTIME_MAX_HOURS,
      SEED_ROSTERS: SEED_ROSTERS,
      SAMPLE_SCHEDULE: SAMPLE_SCHEDULE,
      SEED_SAMPLE_TARGET: SEED_SAMPLE_TARGET,
      trimStr: trimStr,
      isValidMonth: isValidMonth,
      isValidDateStr: isValidDateStr,
      weekdayOfDate: weekdayOfDate,
      clampTarget: clampTarget,
      normalizeCode: normalizeCode,
      weekdayOf: weekdayOf,
      formatDays: formatDays,
      formatHours: formatHours,
      targetsFromConfig: targetsFromConfig,
      findTarget: findTarget,
      isFactoryTarget: isFactoryTarget,
      visibleParts: visibleParts,
      findPart: findPart,
      partNameOf: partNameOf,
      groupEmployeesByPart: groupEmployeesByPart,
      normalizePartFilter: normalizePartFilter,
      canManageSites: canManageSites,
      accountLabel: accountLabel,
      submittedByLabel: submittedByLabel,
      canManageScheduleOvertime: canManageScheduleOvertime,
      emptyData: emptyData,
      normalizeSettings: normalizeSettings,
      seedEmployees: seedEmployees,
      normalizeOvertimeRecord: normalizeOvertimeRecord,
      normalizeRecord: normalizeRecord,
      normalizeData: normalizeData,
      seedSampleSchedule: seedSampleSchedule,
      newMonthRecord: newMonthRecord,
      ensureMonth: ensureMonth,
      displayName: displayName,
      addEmployee: addEmployee,
      updateEmployee: updateEmployee,
      removeEmployee: removeEmployee,
      cellValue: cellValue,
      setCell: setCell,
      isPos: isPos,
      setPosMark: setPosMark,
      togglePosMark: togglePosMark,
      clearPosMark: clearPosMark,
      posCountForDay: posCountForDay,
      posGroupsForDay: posGroupsForDay,
      legacyPosCount: legacyPosCount,
      nextCellValue: nextCellValue,
      setSetting: setSetting,
      setDayNote: setDayNote,
      setMonthMemo: setMonthMemo,
      newOvertimeId: newOvertimeId,
      parseTimeRangeHours: parseTimeRangeHours,
      resolveOvertimeHours: resolveOvertimeHours,
      overtimeTimeLabel: overtimeTimeLabel,
      buildOvertimeFields: buildOvertimeFields,
      addOvertimeRecord: addOvertimeRecord,
      updateOvertimeRecord: updateOvertimeRecord,
      removeOvertimeRecord: removeOvertimeRecord,
      sortedOvertimeRecords: sortedOvertimeRecords,
      overtimeSummary: overtimeSummary,
      computeRowSummary: computeRowSummary,
      dayOffBreakdown: dayOffBreakdown,
      dayShiftCounts: dayShiftCounts,
      computeDayOff: computeDayOff,
      dayOffTitle: dayOffTitle,
      dayShiftTitle: dayShiftTitle,
      filledCellCount: filledCellCount,
      totalOff: totalOff,
      totalAnnualHalf: totalAnnualHalf,
      totalShiftCounts: totalShiftCounts,
      cumulativeOffCount: cumulativeOffCount,
      offCumulativeMap: offCumulativeMap,
      calendarDayBuckets: calendarDayBuckets,
      statusInfo: statusInfo,
      csvCell: csvCell,
      csvFilename: csvFilename,
      overtimeCsvFilename: overtimeCsvFilename,
      buildCsv: buildCsv,
      buildOvertimeCsv: buildOvertimeCsv,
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
      calendarHtml: calendarHtml,
      partFilterHtml: partFilterHtml,
      factoryCalDayCellHtml: factoryCalDayCellHtml,
      factoryCalendarHtml: factoryCalendarHtml,
      dayStateButtonsHtml: dayStateButtonsHtml,
      dayModalChipHtml: dayModalChipHtml,
      dayModalPartChipsHtml: dayModalPartChipsHtml,
      dayModalPosSectionHtml: dayModalPosSectionHtml,
      dayModalHtml: dayModalHtml,
      empManageModalHtml: empManageModalHtml,
      sitesManageModalHtml: sitesManageModalHtml,
      partSelectOptions: partSelectOptions,
      overtimeLockedHtml: overtimeLockedHtml,
      overtimeFormHtml: overtimeFormHtml,
      overtimeHtml: overtimeHtml,
      tabsHtml: tabsHtml,
      settingsHtml: settingsHtml,
      storeHtml: storeHtml
    }
  };
})();
