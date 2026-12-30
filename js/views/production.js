/*
 * 생산일지 — 기존 내장 productionDiary 앱과 같은 데이터를 사용하는 모던 뷰
 * ------------------------------------------------------------
 * 데이터 경로: hareharePortal/shared/productionDiary/data
 *   · catData     : { 분류: [제품명...], _deletedItems: { 분류: [{name, deletedFrom}] } }
 *   · inputData   : { YYYY-MM-DD: { 분류: { 제품명: { 지점/포장실: 수량 } } } }
 *   · memos       : { YYYY-MM-DD: { "분류__제품명": "메모" } }
 *   · records     : [{ date, cat, items, prod, ship, ts }] (최대 100건)
 *   · prices      : { 제품명: 판매가 }
 *   · savedDays   : 누적 저장 횟수
 *   · unlockedDates : { YYYY-MM-DD: true }  (관리자가 잠금 해제한 날짜)
 *
 * · 예전 원본(production-log-27c8f.../data)이 새 경로에 아직 이관되지 않았고 새 경로가 비어 있으면
 *   예전 기록을 읽기 전용으로 보여줍니다. 이 상태에서 [저장]을 누르면 사용자 확인 후
 *   예전 기록 전체를 새 경로로 이관(PUT)한 뒤 오늘 변경분을 저장합니다. (테스트 쓰기 없음)
 * · 오늘(KST) 이외의 날짜는 잠금 상태이며, 관리자 잠금 해제(unlockedDates)가 있어야 수정됩니다.
 * · 제품명은 js/products.js 의 단일 제품 마스터 인덱스로 가격·원산지·분류·지점을 함께 조회합니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var store = WS.store;
  var auth = WS.auth;
  var cfg = WS.config;
  var productsLayer = WS.products;
  var esc = util.esc;

  var PROD_DATA_PATH = cfg.paths.productionDiaryData;
  var CATALOG_PATH = cfg.paths.catalog;
  var LEGACY = (cfg.extraFirebase && cfg.extraFirebase.productionLogLegacy) || {};
  var LEGACY_DB_URL = LEGACY.databaseURL || 'https://production-log-27c8f-default-rtdb.asia-southeast1.firebasedatabase.app';
  var LEGACY_BASE = LEGACY_DB_URL + '/data';
  var LEGACY_FULL_URL = LEGACY.dataUrl || (LEGACY_DB_URL + '/data.json');
  var MAX_QTY = 1000000;

  var DEFAULT_CATS = [
    '도안(빵,파이1)', '도안(빵,파이2)', '도안(케익)',
    '1공장', '공방', '마카롱,다쿠아즈', '쿠키,쨈',
    '둔산(빵,파이1)', '둔산(빵,파이2)', '둔산(케익)',
    '갤러리아(빵,파이1)', '갤러리아(빵,파이2)', '갤러리아(케익)'
  ];
  var CAT_DISPLAY_LABELS = { '마카롱,다쿠아즈': '선물용 및 다대', '공방': '2공장' };
  var COLS = ['둔산점', '갤러리아점', '도안점', '유성점', '건양대점', '둔곡점', '포장실'];
  var COL_COUNT_BY_CAT = {
    '도안(케익)': ['도안점', '둔산점', '갤러리아점', '유성점', '건양대점', '둔곡점', '포장실'],
    '도안(빵,파이2)': ['도안점', '유성점', '건양대점', '갤러리아점', '둔산점(토)', '둔곡점', '포장실']
  };

  var DEFAULT_CAT_DATA = {"도안(빵,파이1)": ["크랜베리롤치즈캄파뉴", "콘치즈캄파뉴", "감자치아바타", "올리브치아", "넛츠스틱", "모닝빵", "파이만주", "마늘홀릭", "뽀드득소세지", "야채소세지빵", "명장팥빵", "소금빵", "스트링치즈소금빵", "커피번", "에그타르트", "모카빵", "소보로빵", "팥고구마식빵", "에그소금빵", "무화과치아바타", "바질토마토", "명란소금빵", "올리브베이글", "블루베리베이글", "명란파빵", "양파빵", "쌀캄파뉴", "무가당빵(팥)", "무가당빵(듀럼)", "무가당빵(코코넛)", "올리브맛도리", "피자부어스트", "초코바게트", "모짜파니니", "찹쌀떡 품은 소금빵"], "도안(빵,파이2)": ["못난이녹차인절미", "찹쌀꽈배기", "어니언베이글", "추억의밤모스", "애플데니쉬", "몽블랑", "쑥설기", "츄러스", "쪽파프리글", "생도넛", "갈릭몽블랑", "야끼소바", "우유폭탄", "계절과일팡도르", "화이트롤", "시나몬브레드", "레몬시트롱", "메론크림빵", "초코소라빵", "라구피자", "오키나와", "모구모구 화이트", "모구모구 초코", "말차인절미", "딸기모찌", "초코 산딸기", "계절과일 몽블랑", "계절과일 크로와상", "두바이 쫀득 쿠키", "생크림 모카번", "두바이 에그타르트", "슈크림 붕어빵", "딸기 품은 크붕이", "가나슈 초코 바게트", "식빵러스크(체크만)", "마늘빵(체크만)"], "도안(케익)": ["계절생크림1호", "계절생크림2호", "계절생크림3호", "토끼", "블루베리케익", "쇼콜라하트케익", "키리쉬1호", "키리쉬2호", "키리쉬3호", "딸기밭", "쌀로만든과일밭", "모둠타르트", "초코밭테디", "제리의 치즈케이크", "하레치즈 케이크", "순수우유롤(H)", "순수우유롤(P)", "순수망고롤(H)", "순수망고롤(P)", "미니티라미스", "미니딸기티라미스", "미니망고티라", "미니크림치즈과일타르트", "제리치즈(조각)", "미니 아메르", "더블치즈케이크", "마시멜로우 속 캬또", "꿈씨의포근하레", "미니과일밭", "미니키리쉬", "딸망밭", "두바이 마시멜로우", "두바이 딸기범벅"], "1공장": ["하레치즈", "우유모찌롤", "초코모찌롤", "말차모찌롤", "사브레", "하트", "초코사브레", "곰돌이", "늑구 얼굴, 귀", "미니타르트", "타르트", "몽블랑", "크라상", "애플", "브릴뤠", "만주피", "파이만주", "마롱파이", "밀크스틱", "레몬시트롱", "솔트 휘낭시에", "초코 휘낭시에", "무화과 휘낭시에"], "공방": ["닭가슴살 샐러드", "매콤닭가슴살 샌드위치", "비어햄 샌드위치", "반미 샌드위치", "에그&햄 샌드위치", "에그 샌드위치", "햄 샌드위치", "포카치아 샌드위치", "두부치아바타 버거", "햄치즈 치아바타", "새우바질페스토치아바타", "치키BBQ치아바타", "우유식빵", "하레식빵", "48시간 호밀빵", "통밀빵", "햄에그토스트", "호두과자", "하레치즈", "100%호밀빵", "초코모찌롤", "바게트", "호두바게트", "레몬시트롱", "휘낭시에", "호두찰식빵", "크로와상", "파니니", "어니언베이글", "버터떡"], "마카롱,다쿠아즈": ["마카롱류", "버터롤", "모카롤", "호두파운드", "오렌지파운드", "쇼콜라오랑쥬", "찹쌀카스테라", "팥카스테라", "아몬드캬라멜파운드", "벌꿀카스테라", "우유모찌롤", "초코모찌롤", "말차모찌롤", "파네토네", "호두쉬폰", "쌀쉬폰", "밀봉", "초코우유마들렌", "우유마들렌", "쌀치즈카스테라", "대전샌드 카라멜", "대전샌드 딸기", "밀크스틱", "호두과자", "휘낭시에", "레몬시트롱", "미니당근", "미니초코산딸기", "미니오렌지살구", "미니살라망드", "식빵러스크", "하레러스크", "아그작러스크"], "쿠키,쨈": ["곰돌이쿠키", "하트쿠키", "복샌드쿠키", "말쿠키", "브로드네쥬", "코코넛쿠키", "로얄쇼콜라", "세자무", "샤브레", "초코샤브레", "쉘", "뽀로", "땅콩쿠키", "쇼콜라프로겐트", "치즈스틱", "크랜베리쿠키", "바통", "모카초코칩쿠키", "오트밀초코쿠키", "카페브릭", "메종쿠키", "샤브레티쿠키", "생초콜릿(다크)", "쑥인절미", "하레치즈볼", "병딸기쨈", "쫀득쿠키"], "둔산(빵,파이1)": ["감자치아바타", "올리브치아바타", "미니쌀식빵", "우유식빵", "팡도미", "통밀식빵", "크랜베리식빵", "로겐호밀빵", "공주알밤식빵", "모닝빵", "애플파이", "크로와상", "레몬크로와상", "소금빵", "어니언베이글", "추억의밤모스", "명장팥빵", "버터크림빵", "야채소세지빵", "갈릭토스트", "우유마들렌", "초코우유마들렌", "우유폭탄", "생도넛", "바질소금빵", "야끼소바빵", "감자베이컨", "쌀치즈카스테라", "살라망드", "뽀로", "쉘", "러스크", "생크림커피번", "빵오초코", "명란감자빵", "쨈치즈꼬다리", "완두앙금빵", "초코가나슈빵", "딸기붕어", "슈크림붕어", "딸기모찌", "두바이 에그타르트", "두바이 쫀득 쿠키", "쌀단팥빵"], "둔산(빵,파이2)": ["몽블랑", "못난이녹차인절미", "뽀드득소세지", "마늘홀릭", "파이만주", "플레인스콘", "얼그레이스콘", "찹쌀꽈배기", "고로케", "소보로", "팥도넛", "커피번", "바질토마토", "연탄빵", "에그타르트", "사과크럼블타르트", "쪽파프리글", "어니언크림", "명란소금빵", "리얼우유크림도넛", "시나몬브레드", "단짠단짠양파빵", "블루베리치즈번", "쫀득감자빵", "갈릭소세지데니쉬", "깜빵", "계절과일팡도르", "메론크림빵", "찰옥수수빵", "쌀꽈배기", "태산앙금팥빵", "딸기파이", "고구마듬뿍페스츄리", "월넛크림브레드", "무가담빵", "쌀캄파뉴", "포카치아샌드위치", "모구모구", "초코 모구모구"], "둔산(케익)": ["계절생크림1호", "계절생크림2호", "계절생크림3호", "강아지케이크", "곰돌이케이크", "망고밭", "블루베리케익", "키리쉬1호", "키리쉬2호", "키리쉬3호", "쇼콜라하트케익", "딸기밭", "크림치즈딸기타르트", "쌀로만든딸기밭", "미니망고", "쇼콜라테디", "크럼블레어", "망고케이크", "커피카라멜", "제리의 치즈케이크", "딸기몽블랑", "그래놀라요거트", "생체리초코케이크", "체리치즈(조각)", "피치요거트케이크", "요거! 귤 케이크", "미니! 귤 케이크", "무화과케이크", "초코쏙테디", "딸망밭", "쁘띠초코밭", "쌀과일밭", "모둠타르트", "미니피치", "샤인밭", "미니망고", "미니망고티라", "미니티라", "미니딸기티라", "눈사람", "고백하레"], "갤러리아(빵,파이1)": ["크랜베리롤치즈캄파뉴", "감자치아바타", "올리브치아바타", "쌀식빵", "우유식빵", "팡도미식빵", "공주알밤식빵", "모닝빵", "소금빵", "애플파이", "크로와상", "시나몬 브레드", "마늘홀릭", "어니언크림치즈", "몽블랑", "추억의맘모스빵", "커피번", "통밀식빵", "롱뽀드득 소시지", "햄치즈명란마요", "바질토마토", "단팥빵", "야채소세지빵", "파이만쥬", "에그타르트", "초코 마들렌", "우유 마들렌", "코코팡", "쌀꽈배기", "쪽파프리글", "우유 폭탄", "새우바질페스토치아바타", "치킨BBQ치아바타", "햄치즈 치아바타", "야끼소바", "에그소금빵", "앙버터소금빵", "할라피뇨/페페로니 프레첼", "무화과 치아바타", "소보로빵", "양파빵", "슈크림 브레산", "메론빵", "갈릭 베이컨", "올리브 베이글", "시금치 베이글", "블루베리 베이글"], "갤러리아(빵,파이2)": ["라구피자", "당근라페 샌드위치", "구름빵", "연탄빵", "옥수수빵", "명란바게트", "매콤칠리소세지", "무가당 쌀캄파뉴", "레몬시트롱", "딸기크로와상", "모구모구 화이트", "모구모구 초코", "두바이 쫀득 쿠키", "두바이 에그타르트", "땅콩 쿠키", "바통쿠키"], "갤러리아(케익)": ["계절생크림1호", "계절생크림2호", "키리쉬1호", "키리쉬2호", "딸기밭", "딸망밭", "쌀딸기밭", "블루베리", "초코밭테디", "쇼콜라하트", "미니망고티라미스", "미니티라미스", "미니딸기티라미스", "미니밤티라미스", "딸크치", "초코테디", "치즈테디", "홀케이크", "쁘띠케이크"]};

  /* ---------------- 순수 계산 헬퍼 ---------------- */

  function clone(value) {
    return JSON.parse(JSON.stringify(value === undefined ? null : value));
  }

  function isObject(v) {
    return !!(v && typeof v === 'object' && !Array.isArray(v));
  }

  function sanitizeQty(value) {
    var n = Number(value);
    if (!isFinite(n) || isNaN(n)) n = 0;
    n = Math.floor(n);
    if (n < 0) n = 0;
    if (n > MAX_QTY) n = MAX_QTY;
    return n;
  }

  function fmtInt(n) {
    var num = Math.round(Number(n) || 0);
    return String(num).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function shiftDate(dateStr, delta) {
    if (!util.isValidDateString(dateStr)) return util.todayKST();
    var parts = dateStr.split('-');
    var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + Number(delta || 0)));
    return d.getUTCFullYear() + '-' + util.pad2(d.getUTCMonth() + 1) + '-' + util.pad2(d.getUTCDate());
  }

  function getCatDisplayLabel(cat) {
    return CAT_DISPLAY_LABELS[cat] || cat;
  }

  function colsForCat(cat) {
    if (COL_COUNT_BY_CAT[cat]) return COL_COUNT_BY_CAT[cat].slice();
    return COLS.slice();
  }

  function normalizeRecords(raw) {
    if (Array.isArray(raw)) return raw.filter(function (x) { return x && typeof x === 'object'; });
    if (isObject(raw)) return Object.keys(raw).map(function (k) { return raw[k]; }).filter(function (x) { return x && typeof x === 'object'; });
    return [];
  }

  function hasProdData(raw) {
    if (!isObject(raw)) return false;
    if (isObject(raw.catData) && Object.keys(raw.catData).length) return true;
    if (isObject(raw.inputData) && Object.keys(raw.inputData).length) return true;
    if (Number(raw.savedDays) > 0) return true;
    if (normalizeRecords(raw.records).length) return true;
    return false;
  }

  function normalizeProdData(raw) {
    var src = isObject(raw) ? raw : {};
    var catData = isObject(src.catData) ? clone(src.catData) : clone(DEFAULT_CAT_DATA);
    var inputData = isObject(src.inputData) ? clone(src.inputData) : {};
    var memos = isObject(src.memos) ? clone(src.memos) : {};
    var prices = isObject(src.prices) ? clone(src.prices) : {};
    var unlockedDates = isObject(src.unlockedDates) ? clone(src.unlockedDates) : {};
    var savedDays = Number(src.savedDays);
    if (!isFinite(savedDays) || savedDays < 0) savedDays = 0;
    savedDays = Math.floor(savedDays);
    return {
      catData: catData,
      inputData: inputData,
      memos: memos,
      prices: prices,
      records: normalizeRecords(src.records),
      savedDays: savedDays,
      unlockedDates: unlockedDates
    };
  }

  function getCategories(catData) {
    var data = isObject(catData) ? catData : {};
    var keys = Object.keys(data).filter(function (k) {
      return k !== '_deletedItems' && k.charAt(0) !== '_' && Array.isArray(data[k]);
    });
    var out = [];
    DEFAULT_CATS.forEach(function (c) { if (keys.indexOf(c) >= 0) out.push(c); });
    keys.filter(function (c) { return DEFAULT_CATS.indexOf(c) < 0; })
      .sort(function (a, b) { return String(a).localeCompare(String(b), 'ko'); })
      .forEach(function (c) { out.push(c); });
    return out.length ? out : DEFAULT_CATS.slice();
  }

  /* 날짜 기준 유효 품목 목록 (삭제된 제품도 deletedFrom > 날짜면 포함) */
  function getEffectiveItems(catData, cat, dateKey) {
    var data = isObject(catData) ? catData : {};
    var current = Array.isArray(data[cat]) ? data[cat].slice() : [];
    var delRoot = data._deletedItems && data._deletedItems[cat];
    var extra = [];
    if (Array.isArray(delRoot)) {
      delRoot.forEach(function (d) {
        if (d && typeof d.name === 'string' && String(d.deletedFrom || '') > dateKey && current.indexOf(d.name) < 0) {
          extra.push(d.name);
        }
      });
    }
    return current.concat(extra);
  }

  function getCell(dayTree, cat, name, col) {
    if (!isObject(dayTree)) return 0;
    var c = dayTree[cat];
    if (!isObject(c)) return 0;
    var cell = c[name];
    if (!isObject(cell)) return 0;
    var n = Number(cell[col]);
    if (!isFinite(n) || n <= 0) return 0;
    return Math.floor(n);
  }

  function setCell(dayTree, cat, name, col, value) {
    var n = sanitizeQty(value);
    if (!isObject(dayTree)) return dayTree;
    if (!isObject(dayTree[cat])) {
      if (n <= 0) return dayTree;
      dayTree[cat] = {};
    }
    if (!isObject(dayTree[cat][name])) {
      if (n <= 0) return dayTree;
      dayTree[cat][name] = {};
    }
    if (n > 0) dayTree[cat][name][col] = n;
    else delete dayTree[cat][name][col];
    if (!Object.keys(dayTree[cat][name]).length) delete dayTree[cat][name];
    if (!Object.keys(dayTree[cat]).length) delete dayTree[cat];
    return dayTree;
  }

  /* 입력 트리에서 0보다 큰 값만 남긴 저장용 구조 */
  function cleanInputDay(dayTree) {
    var out = {};
    if (!isObject(dayTree)) return out;
    Object.keys(dayTree).forEach(function (cat) {
      var prods = dayTree[cat];
      if (!isObject(prods)) return;
      Object.keys(prods).forEach(function (name) {
        var cell = prods[name];
        if (!isObject(cell)) return;
        Object.keys(cell).forEach(function (col) {
          var n = sanitizeQty(cell[col]);
          if (!(n > 0)) return;
          if (!out[cat]) out[cat] = {};
          if (!out[cat][name]) out[cat][name] = {};
          out[cat][name][col] = n;
        });
      });
    });
    return out;
  }

  function cleanMemoDay(memoDay) {
    var out = {};
    if (!isObject(memoDay)) return out;
    Object.keys(memoDay).forEach(function (key) {
      if (typeof memoDay[key] !== 'string') return;
      var text = memoDay[key].trim();
      if (text) out[key] = text;
    });
    return out;
  }

  function flattenDay(dayTree) {
    var map = {};
    if (!isObject(dayTree)) return map;
    Object.keys(dayTree).forEach(function (cat) {
      var prods = dayTree[cat];
      if (!isObject(prods)) return;
      Object.keys(prods).forEach(function (name) {
        var cell = prods[name];
        if (!isObject(cell)) return;
        Object.keys(cell).forEach(function (col) {
          var n = sanitizeQty(cell[col]);
          if (n > 0) map[cat + '|' + name + '|' + col] = n;
        });
      });
    });
    return map;
  }

  function countInputDiff(aDay, bDay) {
    var a = flattenDay(aDay);
    var b = flattenDay(bDay);
    var keys = {};
    Object.keys(a).forEach(function (k) { keys[k] = true; });
    Object.keys(b).forEach(function (k) { keys[k] = true; });
    var count = 0;
    Object.keys(keys).forEach(function (k) {
      if ((a[k] || 0) !== (b[k] || 0)) count++;
    });
    return count;
  }

  function countMemoDiff(aMemos, bMemos) {
    var a = isObject(aMemos) ? aMemos : {};
    var b = isObject(bMemos) ? bMemos : {};
    var keys = {};
    Object.keys(a).forEach(function (k) { keys[k] = true; });
    Object.keys(b).forEach(function (k) { keys[k] = true; });
    var count = 0;
    Object.keys(keys).forEach(function (k) {
      var av = typeof a[k] === 'string' ? a[k].trim() : '';
      var bv = typeof b[k] === 'string' ? b[k].trim() : '';
      if (av !== bv) count++;
    });
    return count;
  }

  function mergeRecords(remoteRecords, newRecord) {
    var list = normalizeRecords(remoteRecords).slice();
    var seen = {};
    list.forEach(function (r) { if (r && r.ts !== undefined) seen[String(r.ts)] = true; });
    if (newRecord && !seen[String(newRecord.ts)]) list.unshift(newRecord);
    list.sort(function (a, b) { return (Number(b && b.ts) || 0) - (Number(a && a.ts) || 0); });
    if (list.length > 100) list.length = 100;
    return list;
  }

  function computeCategoryStats(catData, dayTree, cat, dateKey) {
    var items = getEffectiveItems(catData, cat, dateKey);
    var cols = colsForCat(cat);
    var total = 0;
    var filled = 0;
    var perItem = {};
    items.forEach(function (name) {
      var rowTotal = 0;
      cols.forEach(function (col) { rowTotal += getCell(dayTree, cat, name, col); });
      perItem[name] = rowTotal;
      total += rowTotal;
      if (rowTotal > 0) filled++;
    });
    return { items: items, cols: cols, perItem: perItem, total: total, filled: filled, itemCount: items.length };
  }

  function computeDateTotal(catData, dayTree, dateKey) {
    var cats = getCategories(catData);
    var total = 0;
    cats.forEach(function (cat) {
      var items = getEffectiveItems(catData, cat, dateKey);
      var cols = colsForCat(cat);
      items.forEach(function (name) {
        cols.forEach(function (col) { total += getCell(dayTree, cat, name, col); });
      });
    });
    return total;
  }

  /*
   * 저장 payload 구성 (기존 productionDiary 앱의 저장 규칙과 동일한 필드)
   *  - record   : { date, cat, items, prod: 0, ship, ts }
   *  - records  : 원격 기록과 병합 후 최신 100건
   *  - savedDays: 기존 + 1
   *  - inputDay : 해당 날짜의 입력 트리 (0 값 제외)
   *  - memoDay  : 해당 날짜의 메모 트리
   */
  function buildProductionSave(params) {
    var p = params || {};
    var date = p.date;
    var cat = p.category;
    var now = Number(p.now) || Date.now();
    var itemsCount = Number(p.itemsCount) || 0;
    var ship = sanitizeQty(p.ship);
    var cleanDay = cleanInputDay(p.draftDay);
    var cleanMemos = cleanMemoDay(p.draftMemos);
    var record = { date: date, cat: cat, items: itemsCount, prod: 0, ship: ship, ts: now };
    var records = mergeRecords(p.remoteRecords, record);
    var savedDays = (Number(p.savedDays) || 0) + 1;
    var updates = {};
    updates['inputData/' + date] = Object.keys(cleanDay).length ? cleanDay : null;
    updates['memos/' + date] = Object.keys(cleanMemos).length ? cleanMemos : null;
    updates.records = records;
    updates.savedDays = savedDays;
    return {
      record: record,
      records: records,
      savedDays: savedDays,
      inputDay: Object.keys(cleanDay).length ? cleanDay : null,
      memoDay: Object.keys(cleanMemos).length ? cleanMemos : null,
      updates: updates
    };
  }

  /* 예전 원본 전체를 새 경로로 이관할 때 병합할 데이터 구성 */
  function buildMigrationData(legacyFull, parts, date, unlockedDates) {
    var merged = isObject(legacyFull) ? clone(legacyFull) : {};
    if (!isObject(merged.inputData)) merged.inputData = {};
    if (parts.inputDay) merged.inputData[date] = clone(parts.inputDay);
    else delete merged.inputData[date];
    if (!isObject(merged.memos)) merged.memos = {};
    if (parts.memoDay) merged.memos[date] = clone(parts.memoDay);
    else delete merged.memos[date];
    merged.records = clone(parts.records);
    merged.savedDays = parts.savedDays;
    merged.unlockedDates = clone(isObject(unlockedDates) ? unlockedDates : {});
    return merged;
  }

  function fetchJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  /* 모바일 가로 스크롤 분류 탭: 스크롤 가능 여부 · 오른쪽 끝 도달 여부 (페이드 힌트 제어용) */
  function catPillsScrollState(strip) {
    if (!strip || typeof strip.scrollWidth !== 'number' || typeof strip.clientWidth !== 'number') {
      return { scrollable: false, atEnd: true };
    }
    var max = strip.scrollWidth - strip.clientWidth;
    var scrollable = max > 2;
    return { scrollable: scrollable, atEnd: !scrollable || (strip.scrollLeft || 0) >= max - 2 };
  }

  /* ---------------- 뷰 ---------------- */

  function mount(container, item) {
    var today = util.todayKST();

    var state = {
      date: today,
      category: '',
      search: '',
      source: '',           /* 'new' | 'legacy' | 'empty' */
      loading: true,
      error: '',
      saveError: '',
      saving: false,
      migrating: false,
      data: normalizeProdData(null),
      draftDay: {},
      baselineDay: {},
      draftMemos: {},
      baselineMemos: {},
      dirtyCells: 0,
      dirtyMemos: 0,
      selectedName: '',
      index: null,
      catalogError: '',
      memoKey: '',
      memoTargetName: '',
      destroyed: false
    };

    var catalogUnsub = null;
    var newDataUnsub = null;
    var currentLegacyDayDate = '';

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">PRODUCTION · DAILY LOG</span>' +
          '<h2>생산일지</h2>' +
          '<p>분류를 선택해 지점·포장실별 생산·출고 수량을 입력합니다. 오늘 날짜만 자유롭게 수정할 수 있고, 지난 날짜는 관리자 잠금 해제 후 수정됩니다.</p>' +
        '</div>' +
        '<div class="page-actions" id="prod-head-action"></div>' +
      '</div>' +
      '<div id="prod-kpis" class="kpi-grid" aria-live="polite"></div>' +
      '<section class="card data-card">' +
        '<div class="data-card-head" id="prod-toolbar"></div>' +
        '<div id="prod-banners" class="banner-wrap"></div>' +
        '<div id="prod-table"></div>' +
        '<div class="data-table-foot" id="prod-foot"></div>' +
      '</section>' +
      '<div id="prod-actionbar"></div>' +
      '<section class="card records-card">' +
        '<header class="card-head">' +
          '<div><h3>최근 저장 기록</h3><p class="hint">저장 버튼을 누를 때마다 기록이 1건씩 남습니다. 최신 100건까지 보관됩니다.</p></div>' +
          '<span class="count" id="prod-records-count">0건</span>' +
        '</header>' +
        '<div id="prod-records"></div>' +
      '</section>' +
      '<dialog id="prod-memo-dialog" class="ws-dialog" aria-label="메모 입력"></dialog>' +
      '<dialog id="prod-product-dialog" class="ws-dialog product-dialog" aria-label="제품 정보"></dialog>';

    var headHost = container.querySelector('#prod-head-action');
    var kpiHost = container.querySelector('#prod-kpis');
    var toolbarHost = container.querySelector('#prod-toolbar');
    var bannerHost = container.querySelector('#prod-banners');
    var tableHost = container.querySelector('#prod-table');
    var footHost = container.querySelector('#prod-foot');
    var actionBarHost = container.querySelector('#prod-actionbar');
    var recordsHost = container.querySelector('#prod-records');
    var recordsCountHost = container.querySelector('#prod-records-count');
    var memoDialog = container.querySelector('#prod-memo-dialog');
    var productDialog = container.querySelector('#prod-product-dialog');

    function isReadOnly() {
      if (state.date === util.todayKST()) return false;
      return !state.data.unlockedDates[state.date];
    }

    function currentCategories() {
      return getCategories(state.data.catData);
    }

    function ensureCategory() {
      var cats = currentCategories();
      if (!state.category || cats.indexOf(state.category) < 0) {
        state.category = pickDefaultCategory(cats);
      }
      return state.category;
    }

    function pickDefaultCategory(cats) {
      var list = cats || currentCategories();
      var day = state.draftDay || {};
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        var prods = day[c];
        if (isObject(prods)) {
          var keys = Object.keys(prods);
          for (var j = 0; j < keys.length; j++) {
            var cell = prods[keys[j]];
            if (isObject(cell)) {
              var cols = Object.keys(cell);
              for (var k = 0; k < cols.length; k++) {
                if (sanitizeQty(cell[cols[k]]) > 0) return c;
              }
            }
          }
        }
      }
      return list[0] || DEFAULT_CATS[0];
    }

    function loadDraftFromData() {
      var day = isObject(state.data.inputData) ? state.data.inputData[state.date] : null;
      var mem = isObject(state.data.memos) ? state.data.memos[state.date] : null;
      state.baselineDay = isObject(day) ? clone(day) : {};
      state.draftDay = clone(state.baselineDay);
      state.baselineMemos = isObject(mem) ? clone(mem) : {};
      state.draftMemos = clone(state.baselineMemos);
      state.dirtyCells = 0;
      state.dirtyMemos = 0;
      state.selectedName = '';
      ensureCategory();
    }

    function recalcDirty() {
      state.dirtyCells = countInputDiff(state.draftDay, state.baselineDay);
      state.dirtyMemos = countMemoDiff(state.draftMemos, state.baselineMemos);
    }

    function totalDirty() {
      return state.dirtyCells + state.dirtyMemos;
    }

    function confirmDiscard() {
      if (totalDirty() === 0) return true;
      return window.confirm('저장하지 않은 변경사항이 있습니다. 버리고 이동할까요?');
    }

    /* ---------- 제품 마스터 연결 ---------- */

    function resolveName(name) {
      if (!productsLayer || !state.index) return null;
      return productsLayer.resolveProduct(state.index, name);
    }

    function isLinked(name) {
      var r = resolveName(name);
      return !!(r && r.found);
    }

    function priceFor(name, resolved) {
      var legacyPrice = Number(state.data.prices && state.data.prices[name]);
      if (isFinite(legacyPrice) && legacyPrice > 0) return legacyPrice;
      if (resolved && resolved.found && resolved.price > 0) return resolved.price;
      return 0;
    }

    function previewHtmlForName(name) {
      var resolved = resolveName(name);
      var pv = productsLayer && productsLayer.getPreview
        ? productsLayer.getPreview(resolved || { found: false, query: name, suggestions: [] })
        : null;
      if (!pv) {
        return '<span class="badge badge-muted">미연결</span><strong class="preview-name">' + esc(name) + '</strong>';
      }
      if (!pv.linked) {
        var sug = (pv.suggestions || []).map(function (s) { return esc(s.name); }).join(', ');
        return '<span class="badge badge-muted">미연결</span>' +
          '<strong class="preview-name">' + esc(name) + '</strong>' +
          '<span class="preview-item">발주표 마스터에 같은 이름이 없습니다.</span>' +
          (sug ? '<span class="preview-item preview-origin">유사 후보 · ' + sug + '</span>' : '');
      }
      return '<span class="badge ' + (resolved && resolved.match === 'exact' ? 'badge-accent' : 'badge-warn') + '">' + esc(pv.badge) + '</span>' +
        '<strong class="preview-name">' + esc(name) + '</strong>' +
        (pv.title !== name ? '<span class="preview-item preview-sales-name">고객 판매명 · ' + esc(pv.title) + '</span>' : '') +
        '<span class="preview-item">' + esc(pv.priceText) + '</span>' +
        '<span class="preview-item">' + esc(pv.categoryText) + '</span>' +
        (pv.originLabel ? '<span class="preview-item preview-origin-version">원산지 버전 · ' + esc(pv.originLabel) + '</span>' : '') +
        '<span class="preview-item preview-origin">원산지 · ' + esc(pv.originText) + '</span>' +
        '<span class="preview-item">지점 · ' + esc(pv.storesText) + '</span>';
    }

    function updatePreviewStrip(name) {
      var strip = toolbarHost.querySelector('#prod-preview-strip');
      if (!strip) return;
      var cat = ensureCategory();
      var items = getEffectiveItems(state.data.catData, cat, state.date);
      var q = String(state.search || '').trim().toLowerCase();
      var visible = items.filter(function (n) { return !q || String(n).toLowerCase().indexOf(q) >= 0; });
      var target = name || state.selectedName;
      if (target && visible.indexOf(target) < 0 && !name) target = '';
      if (!target) {
        if (visible.length) target = visible[0];
        else if (q && productsLayer && state.index) {
          var res = productsLayer.searchProducts(state.index, state.search, { limit: 1 });
          if (res.length) {
            var e = res[0].entry;
            var pv = productsLayer.getPreview(productsLayer.resolveProduct(state.index, e.name));
            strip.hidden = false;
            strip.innerHTML = '<span class="badge badge-muted">품목 검색</span>' +
              '<strong class="preview-name">' + esc(pv.title) + '</strong>' +
              '<span class="preview-item">' + esc(pv.priceText) + '</span>' +
              '<span class="preview-item">' + esc(pv.categoryText) + '</span>' +
              (pv.originLabel ? '<span class="preview-item preview-origin-version">원산지 버전 · ' + esc(pv.originLabel) + '</span>' : '') +
              '<span class="preview-item preview-origin">원산지 · ' + esc(pv.originText) + '</span>' +
              '<span class="preview-item">지점 · ' + esc(pv.storesText) + '</span>';
            return;
          }
        }
      }
      if (!target) {
        strip.hidden = true;
        strip.innerHTML = '';
        return;
      }
      strip.hidden = false;
      strip.innerHTML = previewHtmlForName(target);
    }

    function closeProductDialog() {
      if (!productDialog) return;
      if (productDialog.open && typeof productDialog.close === 'function') productDialog.close();
      else productDialog.removeAttribute('open');
    }

    function openProductDialog(name) {
      if (!productDialog) return;
      state.selectedName = name;
      updatePreviewStrip(name);
      var resolved = resolveName(name);
      var pv = productsLayer && productsLayer.getPreview
        ? productsLayer.getPreview(resolved || { found: false, query: name, suggestions: [] })
        : null;
      var body = '';
      if (!pv || !pv.linked) {
        var suggestions = (pv && pv.suggestions) || [];
        body =
          '<dl class="info-list">' +
            '<div><dt>생산일지 품목명</dt><dd>' + esc(name) + '</dd></div>' +
            '<div><dt>연결 상태</dt><dd><span class="badge badge-muted">미연결</span> 발주표 제품 마스터에 같은 이름이 없습니다.</dd></div>' +
            '<div><dt>유사 후보</dt><dd>' + (suggestions.length
              ? '<span class="info-chips">' + suggestions.map(function (s) {
                  return '<span class="info-chip">' + esc(s.name) + (s.category ? ' · ' + esc(s.category) : '') + '</span>';
                }).join('') + '</span>'
              : '<span class="info-muted">비슷한 이름의 제품이 없습니다.</span>') + '</dd></div>' +
          '</dl>' +
          '<p class="hint">제품명이 통일되면 가격·원산지·분류·지점 정보가 자동으로 함께 표시됩니다. data/product-name-audit.md에서 불일치 목록을 확인할 수 있습니다.</p>' +
          '<div class="dialog-actions"><button type="button" class="btn btn-primary btn-sm" data-prod-action="close-product">닫기</button></div>';
      } else {
        var originOptionChips2 = (pv.originOptions && pv.originOptions.length > 1)
          ? '<span class="info-chips">' + pv.originOptions.map(function (o) {
              return '<span class="info-chip' + (o.key === pv.originOptionKey ? ' is-current' : '') + '">' + esc(o.shortLabel || o.label) + '</span>';
            }).join('') + '</span>'
          : '';
        body =
          '<dl class="info-list">' +
            '<div><dt>가격</dt><dd>' + esc(pv.priceText) + '</dd></div>' +
            '<div><dt>분류</dt><dd>' + esc(pv.categoryText) + '</dd></div>' +
            (pv.originLabel ? '<div><dt>원산지 버전</dt><dd><span class="badge badge-accent">' + esc(pv.originLabel) + '</span> ' + originOptionChips2 + '</dd></div>' : '') +
            '<div><dt>원산지</dt><dd>' + esc(pv.originText) + '</dd></div>' +
            '<div><dt>이름표 문구</dt><dd><pre class="label-text-preview">' + esc(pv.labelText) + '</pre></dd></div>' +
            (pv.title !== name || pv.displayName !== name ? '<div><dt>고객 판매명</dt><dd>' + esc(pv.displayName || pv.title) + '</dd></div>' : '') +
            (pv.orderName ? '<div><dt>발주표 약칭</dt><dd>' + esc(pv.orderName) + '</dd></div>' : '') +
            (pv.productionName ? '<div><dt>생산일지 약칭</dt><dd>' + esc(pv.productionName) + '</dd></div>' : '') +
            '<div><dt>알레르기</dt><dd>' + esc(pv.allergensText) + '</dd></div>' +
            '<div><dt>지점</dt><dd>' + ((resolved.stores && resolved.stores.length)
              ? '<span class="info-chips">' + resolved.stores.map(function (s) { return '<span class="info-chip">' + esc(s) + '</span>'; }).join('') + '</span>'
              : '<span class="info-muted">지정된 지점 없음</span>') + '</dd></div>' +
            '<div><dt>제품 마스터</dt><dd>' + esc(resolved.name) + ' · ' + esc(resolved.id) + '</dd></div>' +
          '</dl>' +
          '<div class="dialog-actions"><button type="button" class="btn btn-primary btn-sm" data-prod-action="close-product">닫기</button></div>';
      }
      productDialog.innerHTML =
        '<div class="dialog-head">' +
          '<div>' +
            '<span class="eyebrow">PRODUCT MASTER</span>' +
            '<h3>' + esc(name) + '</h3>' +
            '<p class="dialog-sub">' + esc((pv && pv.badge) || '미연결') + '</p>' +
          '</div>' +
          '<button type="button" class="icon-btn dialog-close" data-prod-action="close-product" aria-label="닫기">✕</button>' +
        '</div>' + body;
      if (typeof productDialog.showModal === 'function') {
        if (!productDialog.open) productDialog.showModal();
      } else {
        productDialog.setAttribute('open', '');
      }
    }

    /* ---------- KPI / 헤더 / 툴바 ---------- */

    function saveStateInfo() {
      if (state.migrating) return { kind: 'accent', text: '기록 이관 중…' };
      if (state.saving) return { kind: 'accent', text: '저장 중…' };
      if (isReadOnly()) return { kind: 'warn', text: '잠금 상태' };
      var dirty = totalDirty();
      if (dirty > 0) return { kind: 'warn', text: '변경 ' + dirty + '건' };
      return { kind: 'ok', text: '저장됨' };
    }

    function dotClass(kind) {
      return kind === 'ok' ? 'is-ok' : kind === 'warn' ? 'is-warn' : kind === 'accent' ? 'is-accent' : kind === 'danger' ? 'is-danger' : '';
    }

    function badgeClass(kind) {
      return kind === 'ok' ? 'is-ok' : kind === 'warn' ? 'is-warn' : kind === 'accent' ? 'is-accent' : kind === 'danger' ? 'is-danger' : '';
    }

    function renderKpis() {
      var cat = ensureCategory();
      var stats = computeCategoryStats(state.data.catData, state.draftDay, cat, state.date);
      var dayTotal = computeDateTotal(state.data.catData, state.draftDay, state.date);
      var records = normalizeRecords(state.data.records);

      kpiHost.innerHTML =
        '<article class="kpi-card">' +
          '<p class="kpi-label">선택일 생산 합계</p>' +
          '<p class="kpi-value">' + fmtInt(dayTotal) + '<small> 개</small></p>' +
          '<p class="kpi-sub">' + esc(util.formatDateLong(state.date)) + ' · 전체 분류</p>' +
        '</article>' +
        '<article class="kpi-card">' +
          '<p class="kpi-label">현재 분류 합계</p>' +
          '<p class="kpi-value">' + fmtInt(stats.total) + '<small> 개</small></p>' +
          '<p class="kpi-sub">' + esc(getCatDisplayLabel(cat)) + '</p>' +
        '</article>' +
        '<article class="kpi-card">' +
          '<p class="kpi-label">입력 품목</p>' +
          '<p class="kpi-value">' + stats.filled + '<small> / ' + stats.itemCount + '개</small></p>' +
          '<p class="kpi-sub">선택 분류 · 수량 1개 이상</p>' +
        '</article>' +
        '<article class="kpi-card">' +
          '<p class="kpi-label">누적 저장</p>' +
          '<p class="kpi-value">' + fmtInt(state.data.savedDays) + '<small> 회</small></p>' +
          '<p class="kpi-sub">최근 기록 ' + records.length + '건</p>' +
        '</article>';
    }

    function renderHeadAction() {
      var disabled = (isReadOnly() || totalDirty() === 0 || state.saving || state.migrating) ? ' disabled' : '';
      headHost.innerHTML = '<button type="button" class="btn btn-primary" data-prod-action="save"' + disabled + '>' +
        (state.migrating ? '이관 중…' : (state.saving ? '저장 중…' : '생산일지 저장')) + '</button>';
    }

    function renderToolbar() {
      var cat = ensureCategory();
      var cats = currentCategories();
      var status = saveStateInfo();
      var pills = cats.map(function (c) {
        var active = c === cat;
        var stats = computeCategoryStats(state.data.catData, state.draftDay, c, state.date);
        return '<button type="button" class="cat-pill' + (active ? ' is-active' : '') + '" role="tab" aria-selected="' + (active ? 'true' : 'false') + '" data-prod-action="category" data-category="' + esc(c) + '">' +
          esc(getCatDisplayLabel(c)) + '<span class="pill-count">' + stats.filled + '</span></button>';
      }).join('');

      toolbarHost.innerHTML =
        '<div class="data-card-title">' +
          '<div>' +
            '<h3>' + esc(getCatDisplayLabel(cat)) + '</h3>' +
            '<p>' + (state.source === 'legacy'
              ? '예전 생산일지 저장소에서 불러온 기록입니다.'
              : '일자와 분류를 고르고 지점별 수량을 입력하세요.') + '</p>' +
          '</div>' +
          '<span class="status-badge ' + badgeClass(status.kind) + '"><span class="status-dot ' + dotClass(status.kind) + '"></span>' + esc(status.text) + '</span>' +
        '</div>' +
        '<div class="ws-toolbar">' +
          '<div class="ws-toolbar-group">' +
            '<div class="date-nav" role="group" aria-label="생산일지 날짜">' +
              '<button type="button" class="icon-btn" data-prod-action="date-prev" aria-label="이전 날짜">‹</button>' +
              '<input type="date" class="date-input" data-prod-date value="' + esc(state.date) + '" aria-label="생산일지 날짜 선택">' +
              '<button type="button" class="icon-btn" data-prod-action="date-next" aria-label="다음 날짜">›</button>' +
              '<button type="button" class="btn btn-sm btn-ghost" data-prod-action="date-today">오늘</button>' +
            '</div>' +
          '</div>' +
          '<div class="ws-toolbar-group">' +
            '<label class="search-box"><span class="sr-only">품목 검색</span>' +
              '<input type="search" class="search-input" data-prod-search placeholder="이 분류에서 품목 검색" value="' + esc(state.search) + '" autocomplete="off">' +
            '</label>' +
          '</div>' +
        '</div>' +
        '<div class="cat-pills-wrap"><div class="cat-pills" role="tablist" aria-label="생산 분류 선택">' + pills + '</div></div>' +
        '<div id="prod-preview-strip" class="preview-strip" hidden></div>';
      syncCatPillOverflow();
    }

    function syncCatPillOverflow() {
      var wrap = toolbarHost.querySelector('.cat-pills-wrap');
      var strip = toolbarHost.querySelector('.cat-pills');
      if (!wrap || !strip || !wrap.classList) return;
      function update() {
        var s = catPillsScrollState(strip);
        wrap.classList.toggle('is-scrollable', s.scrollable);
        wrap.classList.toggle('is-at-end', s.atEnd);
      }
      if (strip.addEventListener) strip.addEventListener('scroll', update, { passive: true });
      update();
    }

    function handleResize() {
      if (state.destroyed) return;
      syncCatPillOverflow();
    }

    function renderBanners() {
      var html = '';
      if (state.error) {
        html += '<div class="banner banner-danger" role="alert"><span>' + esc(state.error) + '</span></div>';
      }
      if (state.saveError) {
        html += '<div class="banner banner-danger" role="alert"><span>' + esc(state.saveError) + '</span>' +
          '<span class="banner-actions"><button type="button" class="btn btn-sm btn-ghost" data-prod-action="dismiss-error">닫기</button></span></div>';
      }
      if (state.source === 'legacy') {
        html += '<div class="banner banner-warn"><span>새 저장소(hareharePortal/shared/productionDiary)가 비어 있어 <strong>예전 생산일지 기록(production-log-27c8f)</strong>을 표시하고 있습니다. 저장을 누르면 예전 기록 전체를 새 저장소로 이관한 뒤 저장합니다.</span></div>';
      }
      if (state.catalogError) {
        html += '<div class="banner banner-warn"><span>제품 마스터를 불러오지 못해 품목이 “미연결”로 표시됩니다. ' + esc(state.catalogError) + '</span></div>';
      }
      if (!state.loading && isReadOnly()) {
        html += '<div class="banner banner-warn"><span><strong>' + esc(state.date) + '</strong> 은 잠금 상태입니다. 오늘 날짜가 아니면 관리자만 수정할 수 있습니다.</span>' +
          '<span class="banner-actions"><button type="button" class="btn btn-sm" data-prod-action="unlock">잠금 해제</button></span></div>';
      } else if (!state.loading && state.date !== util.todayKST() && !isReadOnly()) {
        html += '<div class="banner banner-ok"><span><strong>' + esc(state.date) + '</strong> 잠금이 해제되어 수정할 수 있습니다. 수정 후 다시 잠가 주세요.</span>' +
          '<span class="banner-actions"><button type="button" class="btn btn-sm btn-ghost" data-prod-action="relock">다시 잠금</button></span></div>';
      }
      bannerHost.innerHTML = html;
      bannerHost.hidden = !html;
    }

    /* ---------- 테이블 ---------- */

    function renderTable() {
      if (state.loading) {
        tableHost.innerHTML = '<div class="loading-state">생산일지를 불러오는 중입니다…</div>';
        return;
      }
      if (state.error && !state.data) {
        tableHost.innerHTML = '<div class="empty is-error">' + esc(state.error) + '</div>';
        return;
      }
      var cat = ensureCategory();
      var cats = currentCategories();
      if (cats.indexOf(cat) < 0) {
        tableHost.innerHTML = '<div class="empty">표시할 분류가 없습니다.</div>';
        return;
      }
      var items = getEffectiveItems(state.data.catData, cat, state.date);
      var cols = colsForCat(cat);
      var q = String(state.search || '').trim().toLowerCase();
      var visible = items.filter(function (name) { return !q || String(name).toLowerCase().indexOf(q) >= 0; });
      var readOnly = isReadOnly();

      if (!items.length) {
        tableHost.innerHTML = '<div class="empty">이 분류에 등록된 품목이 없습니다. 기존 운영 포털의 ‘목록·항목 수정’에서 품목을 추가할 수 있습니다.</div>';
        return;
      }
      if (!visible.length) {
        tableHost.innerHTML = '<div class="empty">검색 결과가 없습니다. 검색어를 지워보세요.</div>';
        return;
      }

      var head = '<tr><th class="col-name">제품</th>' +
        cols.map(function (col, idx) { return '<th data-prod-col-head="' + idx + '">' + esc(col) + '</th>'; }).join('') +
        '<th>합계</th><th>메모</th></tr>';

      var body = '';
      visible.forEach(function (name) {
        var resolved = resolveName(name);
        var linked = !!(resolved && resolved.found);
        var price = priceFor(name, resolved);
        var priceTag = price > 0
          ? '<span class="price-tag">' + esc(productsLayer ? productsLayer.formatPrice(price) : ('₩' + fmtInt(price))) + '</span>'
          : '';
        var linkBadge = linked ? '' : '<span class="link-badge">미연결</span>';
        var salesHint = (linked && resolved && resolved.name && resolved.name !== name)
          ? '<span class="prod-sales-hint" title="고객 판매명">→ ' + esc(resolved.name) + '</span>'
          : '';
        var memoKey = cat + '__' + name;
        var memoText = typeof state.draftMemos[memoKey] === 'string' ? state.draftMemos[memoKey].trim() : '';
        var rowTotal = 0;
        body += '<tr data-prod-row data-name="' + esc(name) + '">';
        body += '<th scope="row" class="col-name">' +
          '<button type="button" class="product-link' + (linked ? '' : ' is-unlinked') + '" data-prod-action="product" data-name="' + esc(name) + '" title="' + (linked ? '제품 마스터 정보 보기' : '제품 마스터 미연결 · 유사 후보 보기') + '">' + esc(name) + '</button>' + linkBadge + salesHint + priceTag +
          '</th>';
        cols.forEach(function (col, idx) {
          var v = getCell(state.draftDay, cat, name, col);
          rowTotal += v;
          var dirty = v !== getCell(state.baselineDay, cat, name, col);
          body += '<td><input type="number" class="qty-input' + (dirty ? ' is-dirty' : '') + '" min="0" max="' + MAX_QTY + '" step="1" inputmode="numeric" placeholder="0"' +
            ' value="' + (v > 0 ? v : '') + '" data-prod-input data-cat="' + esc(cat) + '" data-name="' + esc(name) + '" data-col-idx="' + idx + '"' +
            ' aria-label="' + esc(name + ' ' + col + ' 수량') + '"' + (readOnly ? ' disabled' : '') + '></td>';
        });
        body += '<td class="is-total' + (rowTotal === 0 ? ' is-zero' : '') + '" data-prod-row-total>' + (rowTotal > 0 ? fmtInt(rowTotal) : '–') + '</td>';
        body += '<td><button type="button" class="memo-btn' + (memoText ? ' has-memo' : '') + '" data-prod-action="memo" data-name="' + esc(name) + '"' + (readOnly ? ' disabled' : '') + ' title="' + esc(memoText || '메모 입력') + '">' +
          (memoText ? '<span class="memo-dot"></span>메모' : '메모') + '</button></td>';
        body += '</tr>';
      });

      var stats = computeCategoryStats(state.data.catData, state.draftDay, cat, state.date);
      var footCols = '';
      cols.forEach(function (col, idx) {
        var sum = 0;
        visible.forEach(function (name) { sum += getCell(state.draftDay, cat, name, col); });
        footCols += '<td data-prod-col-total="' + idx + '">' + fmtInt(sum) + '</td>';
      });
      var shownTotal = 0;
      visible.forEach(function (name) { shownTotal += stats.perItem[name] || 0; });

      tableHost.innerHTML =
        '<div class="table-scroll" data-prod-scroll>' +
          '<table class="data-table production-table">' +
            '<thead>' + head + '</thead>' +
            '<tbody>' + body + '</tbody>' +
            '<tfoot><tr><th scope="row">표시 합계</th>' + footCols +
              '<td class="is-total" data-prod-grand-total>' + fmtInt(shownTotal) + '</td><td></td></tr></tfoot>' +
          '</table>' +
        '</div>';
    }

    function renderFoot() {
      footHost.innerHTML =
        '<span>저장하면 이 날짜의 수량 · 메모 · 기록 1건 · 누적 저장 횟수가 함께 저장됩니다. 오늘 날짜 이외는 관리자 잠금 해제 후 수정됩니다.</span>' +
        '<a class="link-quiet" href="' + esc(cfg.mainPortalUrl) + '" target="_blank" rel="noopener noreferrer">기존 운영 포털 열기 ↗</a>';
    }

    function renderActionBar() {
      var show = !state.loading && (totalDirty() > 0 || state.saving || state.migrating || isReadOnly());
      if (!show) {
        actionBarHost.innerHTML = '';
        return;
      }
      var status = saveStateInfo();
      var canSave = !isReadOnly() && totalDirty() > 0 && !state.saving && !state.migrating;
      actionBarHost.innerHTML =
        '<div class="action-bar' + (totalDirty() > 0 ? ' is-dirty' : '') + '">' +
          '<div class="action-bar-info">' +
            '<span class="status-badge ' + badgeClass(status.kind) + '"><span class="status-dot ' + dotClass(status.kind) + '"></span>' + esc(status.text) + '</span>' +
            '<span><strong>' + esc(getCatDisplayLabel(state.category)) + '</strong> · ' + esc(util.formatDateLong(state.date)) + '</span>' +
          '</div>' +
          '<div class="action-bar-actions">' +
            '<button type="button" class="btn btn-sm btn-ghost" data-prod-action="discard"' + (canSave ? '' : ' disabled') + '>변경 취소</button>' +
            '<button type="button" class="btn btn-primary" data-prod-action="save"' + (canSave ? '' : ' disabled') + '>' +
              (state.migrating ? '이관 중…' : (state.saving ? '저장 중…' : '생산일지 저장')) + '</button>' +
          '</div>' +
        '</div>';
    }

    function renderRecords() {
      var records = normalizeRecords(state.data.records).slice().sort(function (a, b) {
        return (Number(b && b.ts) || 0) - (Number(a && a.ts) || 0);
      });
      if (recordsCountHost) recordsCountHost.textContent = records.length + '건';
      if (!records.length) {
        recordsHost.innerHTML = '<div class="empty">아직 저장된 기록이 없습니다.</div>';
        return;
      }
      var rows = records.slice(0, 8).map(function (r) {
        return '<tr>' +
          '<td>' + esc(r.date || '-') + '</td>' +
          '<td>' + esc(getCatDisplayLabel(r.cat || '-')) + '</td>' +
          '<td class="num-cell">' + fmtInt(r.items || 0) + '</td>' +
          '<td class="num-cell is-total">' + fmtInt(r.ship || 0) + '</td>' +
          '<td>' + esc(util.formatDateTime(r.ts)) + '</td>' +
        '</tr>';
      }).join('');
      recordsHost.innerHTML =
        '<div class="table-scroll records-scroll">' +
          '<table class="data-table compact">' +
            '<thead><tr><th class="col-name">날짜</th><th>분류</th><th>품목수</th><th>출고합계</th><th>저장 시각</th></tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
          '</table>' +
        '</div>';
    }

    function renderAll() {
      if (state.destroyed) return;
      renderHeadAction();
      renderKpis();
      renderToolbar();
      renderBanners();
      renderTable();
      renderFoot();
      renderActionBar();
      renderRecords();
      if (!state.loading) updatePreviewStrip(state.selectedName);
    }

    /* 입력 중 포커스 유지: 숫자·합계·상태만 갱신 */
    function updateLive() {
      recalcDirty();
      renderKpis();

      var rows = tableHost.querySelectorAll('tr[data-prod-row]');
      var colsLen = colsForCat(state.category).length;
      var colTotals = [];
      for (var c = 0; c < colsLen; c++) colTotals.push(0);
      var grand = 0;
      for (var i = 0; i < rows.length; i++) {
        var tr = rows[i];
        var inputs = tr.querySelectorAll('input[data-prod-input]');
        var rowTotal = 0;
        for (var j = 0; j < inputs.length; j++) {
          var inp = inputs[j];
          var idx = Number(inp.getAttribute('data-col-idx'));
          var v = sanitizeQty(inp.value === '' ? 0 : inp.value);
          rowTotal += v;
          if (idx >= 0 && idx < colsLen) colTotals[idx] += v;
          var cat = inp.getAttribute('data-cat');
          var name = inp.getAttribute('data-name');
          var baseV = getCell(state.baselineDay, cat, name, colsForCat(cat)[idx]);
          var isDirty = v !== baseV;
          if (isDirty) inp.classList.add('is-dirty');
          else inp.classList.remove('is-dirty');
        }
        grand += rowTotal;
        var cell = tr.querySelector('[data-prod-row-total]');
        if (cell) {
          cell.textContent = rowTotal > 0 ? fmtInt(rowTotal) : '–';
          cell.classList.toggle('is-zero', rowTotal === 0);
        }
      }
      for (var k = 0; k < colsLen; k++) {
        var fc = tableHost.querySelector('tfoot td[data-prod-col-total="' + k + '"]');
        if (fc) fc.textContent = fmtInt(colTotals[k]);
      }
      var gc = tableHost.querySelector('[data-prod-grand-total]');
      if (gc) gc.textContent = fmtInt(grand);

      renderHeadAction();
      renderActionBar();
      var badge = toolbarHost.querySelector('.status-badge');
      if (badge) {
        var st = saveStateInfo();
        badge.className = 'status-badge ' + badgeClass(st.kind);
        badge.innerHTML = '<span class="status-dot ' + dotClass(st.kind) + '"></span>' + esc(st.text);
      }
    }

    /* ---------- 메모 대화상자 ---------- */

    function closeMemoDialog() {
      if (!memoDialog) return;
      if (memoDialog.open && typeof memoDialog.close === 'function') memoDialog.close();
      else memoDialog.removeAttribute('open');
    }

    function openMemoDialog(name) {
      if (isReadOnly()) { util.toast('잠긴 날짜의 메모는 수정할 수 없습니다.', 'error'); return; }
      var cat = ensureCategory();
      var key = cat + '__' + name;
      state.memoKey = key;
      state.memoTargetName = name;
      var current = typeof state.draftMemos[key] === 'string' ? state.draftMemos[key] : '';
      memoDialog.innerHTML =
        '<div class="dialog-head">' +
          '<div>' +
            '<span class="eyebrow">MEMO</span>' +
            '<h3>메모</h3>' +
            '<p class="dialog-sub">' + esc(getCatDisplayLabel(cat)) + ' › ' + esc(name) + ' · ' + esc(state.date) + '</p>' +
          '</div>' +
          '<button type="button" class="icon-btn dialog-close" data-prod-action="close-memo" aria-label="닫기">✕</button>' +
        '</div>' +
        '<textarea id="prod-memo-text" maxlength="500" placeholder="이 날짜의 품목 메모를 입력하세요.">' + esc(current) + '</textarea>' +
        '<div class="dialog-actions">' +
          '<button type="button" class="btn btn-sm btn-ghost" data-prod-action="close-memo">취소</button>' +
          '<button type="button" class="btn btn-primary btn-sm" data-prod-action="save-memo">메모 저장</button>' +
        '</div>';
      if (typeof memoDialog.showModal === 'function') {
        if (!memoDialog.open) memoDialog.showModal();
      } else {
        memoDialog.setAttribute('open', '');
      }
      var ta = memoDialog.querySelector('#prod-memo-text');
      if (ta) setTimeout(function () { try { ta.focus(); } catch (e) { /* ignore */ } }, 30);
    }

    function saveMemoFromDialog() {
      var ta = memoDialog.querySelector('#prod-memo-text');
      if (!ta) return;
      var key = state.memoKey;
      var text = String(ta.value || '').trim();
      if (text) state.draftMemos[key] = text;
      else delete state.draftMemos[key];
      closeMemoDialog();
      recalcDirty();
      renderTable();
      updateLive();
      renderKpis();
    }

    /* ---------- 잠금 해제 / 다시 잠금 ---------- */

    function persistUnlockedDate(date, unlocked) {
      if (state.source === 'new') {
        try {
          return store.set(PROD_DATA_PATH + '/unlockedDates/' + date, unlocked ? true : null).catch(function (err) {
            util.toast('잠금 상태 저장 실패: ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.'), 'error');
          });
        } catch (e) {
          util.toast('Firebase에 연결하지 못했습니다.', 'error');
        }
      }
      return Promise.resolve();
    }

    function unlockDate() {
      if (!isReadOnly()) return;
      var account = auth.getAccount();
      var isRoot = auth.isRoot(account);
      if (!isRoot) {
        var expected = 'hare1234';
        try { expected = localStorage.getItem('adminPw') || 'hare1234'; } catch (e) { expected = 'hare1234'; }
        var pw = window.prompt('잠긴 날짜입니다. 수정하려면 관리자 비밀번호를 입력하세요.');
        if (pw === null) return;
        if (pw !== expected) { util.toast('비밀번호가 올바르지 않습니다.', 'error'); return; }
      } else if (!window.confirm(state.date + ' 날짜의 잠금을 해제할까요?')) {
        return;
      }
      state.data.unlockedDates[state.date] = true;
      persistUnlockedDate(state.date, true).then(function () {
        if (state.source === 'legacy') util.toast('이관 전에는 이 기기에만 잠금 해제가 적용됩니다.');
      });
      util.toast(state.date + ' 잠금을 해제했습니다.');
      renderAll();
    }

    function relockDate() {
      if (state.date === util.todayKST()) return;
      delete state.data.unlockedDates[state.date];
      persistUnlockedDate(state.date, false);
      util.toast(state.date + ' 날짜를 다시 잠갔습니다.');
      renderAll();
    }

    /* ---------- 데이터 불러오기 ---------- */

    function applyNewData(raw) {
      state.data = normalizeProdData(raw);
      state.source = 'new';
      state.loading = false;
      state.error = '';
    }

    function subscribeNewData() {
      if (newDataUnsub) { try { newDataUnsub(); } catch (e) { /* ignore */ } newDataUnsub = null; }
      newDataUnsub = store.onValue(PROD_DATA_PATH, function (raw) {
        if (state.destroyed) return;
        if (state.saving || state.migrating) return;
        if (totalDirty() > 0) return; /* 입력 중 원격 갱신은 보류 */
        if (!hasProdData(raw)) return;
        applyNewData(raw);
        loadDraftFromData();
        renderAll();
      }, function (err) {
        if (state.destroyed) return;
        state.error = '생산일지 실시간 구독 오류: ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
        renderBanners();
      });
    }

    function loadLegacyDay(date) {
      currentLegacyDayDate = date;
      var base = LEGACY_BASE;
      var enc = encodeURIComponent(date);
      return Promise.all([
        fetchJson(base + '/inputData/' + enc + '.json').catch(function () { return null; }),
        fetchJson(base + '/memos/' + enc + '.json').catch(function () { return null; })
      ]).then(function (res) {
        if (state.destroyed || currentLegacyDayDate !== date) return;
        state.data.inputData[date] = isObject(res[0]) ? res[0] : {};
        state.data.memos[date] = isObject(res[1]) ? res[1] : {};
        state.loading = false;
        state.error = '';
        loadDraftFromData();
        renderAll();
      }).catch(function (err) {
        state.loading = false;
        state.error = '예전 생산일지 기록을 불러오지 못했습니다. ' + (err && err.message ? err.message : '');
        loadDraftFromData();
        renderAll();
      });
    }

    function loadLegacyMeta() {
      var base = LEGACY_BASE;
      state.loading = true;
      state.error = '';
      renderAll();
      return Promise.all([
        fetchJson(base + '/catData.json').catch(function () { return null; }),
        fetchJson(base + '/prices.json').catch(function () { return null; }),
        fetchJson(base + '/savedDays.json').catch(function () { return null; }),
        fetchJson(base + '/unlockedDates.json').catch(function () { return null; }),
        fetchJson(base + '/records.json').catch(function () { return null; })
      ]).then(function (res) {
        if (state.destroyed) return null;
        var meta = {
          catData: res[0], prices: res[1], savedDays: res[2],
          unlockedDates: res[3], records: res[4]
        };
        var hasLegacy = isObject(meta.catData) && Object.keys(meta.catData).length > 0;
        if (!hasLegacy && !meta.savedDays && !normalizeRecords(meta.records).length) {
          /* 예전 원본도 비어 있음 → 새 경로에서 빈 상태로 시작 */
          state.source = 'empty';
          state.data = normalizeProdData(null);
          state.loading = false;
          loadDraftFromData();
          renderAll();
          return null;
        }
        state.source = 'legacy';
        state.data = normalizeProdData({
          catData: meta.catData,
          prices: meta.prices,
          savedDays: meta.savedDays,
          unlockedDates: meta.unlockedDates,
          records: meta.records,
          inputData: {},
          memos: {}
        });
        return loadLegacyDay(state.date);
      }).catch(function (err) {
        state.loading = false;
        state.error = '예전 생산일지 기록을 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
        state.data = normalizeProdData(null);
        loadDraftFromData();
        renderAll();
        return null;
      });
    }

    function loadInitial() {
      state.loading = true;
      renderAll();
      var p;
      try {
        p = store.get(PROD_DATA_PATH);
      } catch (err) {
        state.loading = false;
        state.error = 'Firebase에 연결하지 못했습니다. ' + (err && err.message ? err.message : '');
        state.data = normalizeProdData(null);
        state.source = 'empty';
        loadDraftFromData();
        renderAll();
        return;
      }
      p.then(function (raw) {
        if (state.destroyed) return null;
        if (hasProdData(raw)) {
          applyNewData(raw);
          loadDraftFromData();
          renderAll();
          subscribeNewData();
          return null;
        }
        return loadLegacyMeta();
      }).catch(function (err) {
        if (state.destroyed) return;
        state.loading = false;
        state.error = '생산일지를 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
        state.data = normalizeProdData(null);
        state.source = 'empty';
        loadDraftFromData();
        renderAll();
      });
    }

    /* ---------- 날짜 / 분류 / 저장 ---------- */

    function changeDate(nextDate) {
      if (!util.isValidDateString(nextDate) || nextDate === state.date) { renderToolbar(); return; }
      if (!confirmDiscard()) { renderToolbar(); return; }
      state.date = nextDate;
      state.search = '';
      state.saveError = '';
      state.error = '';
      state.selectedName = '';
      if (state.source === 'legacy') {
        state.loading = true;
        renderAll();
        loadLegacyDay(nextDate);
        return;
      }
      loadDraftFromData();
      renderAll();
    }

    function changeCategory(cat) {
      if (cat === state.category) return;
      state.category = cat;
      state.search = '';
      state.selectedName = '';
      renderAll();
      var scroller = tableHost.querySelector('[data-prod-scroll]');
      if (scroller) scroller.scrollTop = 0;
    }

    function discardDraft() {
      if (totalDirty() === 0) return;
      state.draftDay = clone(state.baselineDay);
      state.draftMemos = clone(state.baselineMemos);
      state.dirtyCells = 0;
      state.dirtyMemos = 0;
      renderTable();
      updateLive();
      renderKpis();
      util.toast('변경사항을 되돌렸습니다.');
    }

    function doSave() {
      if (state.saving || state.migrating) return;
      if (isReadOnly()) { util.toast('잠긴 날짜입니다. 관리자 잠금 해제 후 수정할 수 있습니다.', 'error'); return; }
      recalcDirty();
      if (totalDirty() === 0) { util.toast('변경된 내용이 없습니다.', 'error'); return; }
      var cat = ensureCategory();
      var stats = computeCategoryStats(state.data.catData, state.draftDay, cat, state.date);
      var parts = buildProductionSave({
        date: state.date,
        category: cat,
        draftDay: state.draftDay,
        draftMemos: state.draftMemos,
        itemsCount: stats.itemCount,
        ship: stats.total,
        savedDays: state.data.savedDays,
        remoteRecords: state.data.records,
        now: Date.now()
      });
      var date = state.date;

      if (state.source === 'legacy') {
        var ok = window.confirm(
          '새 저장소(hareharePortal/shared/productionDiary)에 생산일지 데이터가 아직 없습니다.\n' +
          '예전 생산일지 기록 전체(production-log-27c8f)를 새 저장소로 그대로 이관한 뒤\n' +
          '이 날짜의 변경분을 저장합니다. 계속할까요?'
        );
        if (!ok) return;
        state.saving = true;
        state.migrating = true;
        state.saveError = '';
        renderHeadAction();
        renderKpis();
        renderActionBar();
        fetchJson(LEGACY_FULL_URL).then(function (full) {
          if (state.destroyed) return null;
          var merged = buildMigrationData(full, parts, date, state.data.unlockedDates);
          return store.set(PROD_DATA_PATH, merged).then(function () {
            if (state.destroyed) return;
            state.saving = false;
            state.migrating = false;
            applyNewData(merged);
            state.baselineDay = clone(parts.inputDay || {});
            state.draftDay = clone(state.baselineDay);
            state.baselineMemos = clone(parts.memoDay || {});
            state.draftMemos = clone(state.baselineMemos);
            state.dirtyCells = 0;
            state.dirtyMemos = 0;
            subscribeNewData();
            util.toast('예전 기록을 새 저장소로 이관하고 저장했습니다.');
            renderAll();
          });
        }).catch(function (err) {
          if (state.destroyed) return;
          state.saving = false;
          state.migrating = false;
          var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
          if (err && String(err.code || '') === 'PERMISSION_DENIED') {
            msg = 'Firebase 쓰기 권한이 없습니다. productionDiary 규칙을 확인해 주세요.';
          }
          state.saveError = '이관·저장하지 못했습니다. ' + msg;
          util.toast('생산일지를 저장하지 못했습니다.', 'error');
          renderBanners();
          updateLive();
        });
        return;
      }

      state.saving = true;
      state.saveError = '';
      renderHeadAction();
      renderKpis();
      renderActionBar();

      var updates = parts.updates;
      var wasEmpty = state.source === 'empty';
      if (wasEmpty) {
        /* 새 저장소도 예전 원본도 비어 있던 경우: 기본 분류 목록을 함께 저장해 다음부터 바로 읽게 합니다. */
        updates.catData = state.data.catData;
      }
      var p;
      try {
        p = store.update(PROD_DATA_PATH, updates);
      } catch (err) {
        state.saving = false;
        state.saveError = 'Firebase에 연결하지 못했습니다. ' + (err && err.message ? err.message : '');
        renderBanners();
        updateLive();
        return;
      }
      p.then(function () {
        if (state.destroyed) return;
        state.saving = false;
        if (parts.inputDay) state.data.inputData[date] = clone(parts.inputDay);
        else delete state.data.inputData[date];
        if (parts.memoDay) state.data.memos[date] = clone(parts.memoDay);
        else delete state.data.memos[date];
        state.data.records = parts.records;
        state.data.savedDays = parts.savedDays;
        state.baselineDay = clone(parts.inputDay || {});
        state.draftDay = clone(state.baselineDay);
        state.baselineMemos = clone(parts.memoDay || {});
        state.draftMemos = clone(state.baselineMemos);
        state.dirtyCells = 0;
        state.dirtyMemos = 0;
        if (wasEmpty) {
          state.source = 'new';
          subscribeNewData();
        }
        util.toast('생산일지를 저장했습니다. (기록 1건 추가)');
        renderAll();
      }).catch(function (err) {
        if (state.destroyed) return;
        state.saving = false;
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        if (err && String(err.code || '') === 'PERMISSION_DENIED') {
          msg = 'Firebase 쓰기 권한이 없습니다. productionDiary 규칙을 확인해 주세요.';
        }
        state.saveError = '저장하지 못했습니다. ' + msg;
        util.toast('생산일지를 저장하지 못했습니다.', 'error');
        renderBanners();
        updateLive();
      });
    }

    /* ---------- 이벤트 ---------- */

    function handleClick(e) {
      if (e.target === productDialog) { closeProductDialog(); return; }
      if (e.target === memoDialog) { closeMemoDialog(); return; }

      var row = e.target.closest ? e.target.closest('tr[data-prod-row]') : null;
      var btn = e.target.closest ? e.target.closest('[data-prod-action]') : null;
      if (row && (!btn || btn.getAttribute('data-prod-action') !== 'memo')) {
        var rn = row.getAttribute('data-name');
        if (rn && state.selectedName !== rn) {
          state.selectedName = rn;
          updatePreviewStrip(rn);
        }
      }
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-prod-action');

      if (action === 'date-prev') changeDate(shiftDate(state.date, -1));
      else if (action === 'date-next') changeDate(shiftDate(state.date, 1));
      else if (action === 'date-today') changeDate(util.todayKST());
      else if (action === 'category') changeCategory(btn.getAttribute('data-category') || '');
      else if (action === 'save') doSave();
      else if (action === 'discard') discardDraft();
      else if (action === 'dismiss-error') { state.saveError = ''; renderBanners(); }
      else if (action === 'unlock') unlockDate();
      else if (action === 'relock') relockDate();
      else if (action === 'memo') openMemoDialog(btn.getAttribute('data-name') || '');
      else if (action === 'close-memo') closeMemoDialog();
      else if (action === 'save-memo') saveMemoFromDialog();
      else if (action === 'product') openProductDialog(btn.getAttribute('data-name') || '');
      else if (action === 'close-product') closeProductDialog();
    }

    function handleInput(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-prod-input]')) {
        if (isReadOnly()) return;
        var cat = t.getAttribute('data-cat');
        var name = t.getAttribute('data-name');
        var idx = Number(t.getAttribute('data-col-idx'));
        var col = colsForCat(cat)[idx];
        if (!col) return;
        var raw = t.value;
        var n = raw === '' ? 0 : sanitizeQty(raw);
        if (raw !== '' && Number(raw) !== n) t.value = String(n);
        setCell(state.draftDay, cat, name, col, n);
        updateLive();
      } else if (t.matches('[data-prod-search]')) {
        state.search = t.value;
        renderTable();
        recalcDirty();
        updateLive();
        updatePreviewStrip('');
      }
    }

    function handleChange(e) {
      var t = e.target;
      if (t && t.matches && t.matches('[data-prod-date]')) changeDate(t.value);
    }

    function handleKeydown(e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches('[data-prod-input]')) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        var inputs = tableHost.querySelectorAll('input[data-prod-input]');
        for (var i = 0; i < inputs.length; i++) {
          if (inputs[i] === t) {
            var next = inputs[i + 1];
            if (next) { next.focus(); try { next.select(); } catch (err) { /* ignore */ } }
            break;
          }
        }
      }
    }

    function handleFocusIn(e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches('[data-prod-input]')) return;
      var name = t.getAttribute('data-name');
      if (name && state.selectedName !== name) {
        state.selectedName = name;
        updatePreviewStrip(name);
      }
    }

    function handleBeforeUnload(e) {
      if (totalDirty() > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    }

    /* ---------- 시작 ---------- */

    state.data = normalizeProdData(null);
    ensureCategory();
    renderAll();

    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    container.addEventListener('change', handleChange);
    container.addEventListener('keydown', handleKeydown);
    container.addEventListener('focusin', handleFocusIn);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('resize', handleResize);

    catalogUnsub = store.onValue(CATALOG_PATH, function (raw) {
      if (state.destroyed) return;
      state.index = productsLayer ? productsLayer.buildProductIndex(raw) : null;
      state.catalogError = '';
      if (totalDirty() === 0 && !state.loading) renderAll();
    }, function (err) {
      if (state.destroyed) return;
      state.catalogError = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
      if (!state.loading) renderAll();
    });

    loadInitial();

    return function cleanup() {
      state.destroyed = true;
      if (catalogUnsub) { try { catalogUnsub(); } catch (e) { /* ignore */ } }
      if (newDataUnsub) { try { newDataUnsub(); } catch (e) { /* ignore */ } }
      container.removeEventListener('click', handleClick);
      container.removeEventListener('input', handleInput);
      container.removeEventListener('change', handleChange);
      container.removeEventListener('keydown', handleKeydown);
      container.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('resize', handleResize);
    };
  }

  WS.views.production = {
    mount: mount,
    helpers: {
      DEFAULT_CATS: DEFAULT_CATS,
      COLS: COLS,
      MAX_QTY: MAX_QTY,
      getCatDisplayLabel: getCatDisplayLabel,
      colsForCat: colsForCat,
      sanitizeQty: sanitizeQty,
      shiftDate: shiftDate,
      normalizeProdData: normalizeProdData,
      hasProdData: hasProdData,
      getCategories: getCategories,
      getEffectiveItems: getEffectiveItems,
      getCell: getCell,
      setCell: setCell,
      cleanInputDay: cleanInputDay,
      cleanMemoDay: cleanMemoDay,
      flattenDay: flattenDay,
      countInputDiff: countInputDiff,
      countMemoDiff: countMemoDiff,
      mergeRecords: mergeRecords,
      computeCategoryStats: computeCategoryStats,
      computeDateTotal: computeDateTotal,
      catPillsScrollState: catPillsScrollState,
      buildProductionSave: buildProductionSave,
      buildMigrationData: buildMigrationData
    }
  };
})();
