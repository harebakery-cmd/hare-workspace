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
  /* 공통 사업장·파트 마스터(js/sites.js) — 스케줄에서 추가한 공장/파트 분류를 생산일지 분류 그리드에 병합 표시합니다.
     미리보기 표시만 하며 운영 DB의 catData 원본은 건드리지 않습니다. */
  var sitesLayer = WS.sites || null;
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
  /* 빈 중복 분류 — 이름표에 가운뎃점(·)이 들어간 둔곡(빵·파이1/2)은 실제 분류(쉼표)와 다른 중복 키.
   * inputData 수량 · records · memos 가 모두 0건일 때만 목록·이관에서 제외하고,
   * 1건이라도 데이터가 있으면 절대 숨기지 않는다. */
  var DEPRECATED_EMPTY_CATS = ['둔곡(빵·파이1)', '둔곡(빵·파이2)'];
  var CAT_DISPLAY_LABELS = { '마카롱,다쿠아즈': '선물용 및 다대', '공방': '2공장' };
  var COLS = ['둔산점', '갤러리아점', '도안점', '유성점', '건양대점', '둔곡점', '포장실'];
  var COL_COUNT_BY_CAT = {
    '도안(케익)': ['도안점', '둔산점', '갤러리아점', '유성점', '건양대점', '둔곡점', '포장실'],
    '도안(빵,파이2)': ['도안점', '유성점', '건양대점', '갤러리아점', '둔산점(토)', '둔곡점', '포장실']
  };

  /* 누적 집계 · 결산 · 저장 기록 탭용 상수 */
  var STORE_SHORT = {
    '둔산점': '둔산', '갤러리아점': '갤러리아', '도안점': '도안',
    '유성점': '유성', '건양대점': '건양대', '둔곡점': '둔곡', '포장실': '포장실'
  };
  var PERIOD_PRESETS = [
    { key: 'today', label: '오늘' },
    { key: '7d', label: '최근 7일' },
    { key: 'month', label: '이번 달' },
    { key: 'lastMonth', label: '지난 달' },
    { key: 'all', label: '전체' },
    { key: 'custom', label: '직접 기간' }
  ];
  var PROD_TABS = [
    { key: 'daily', label: '일일 입력' },
    { key: 'accum', label: '누적 집계' },
    { key: 'settle', label: '결산' },
    { key: 'records', label: '저장 기록' }
  ];
  /* Firebase update 경로 키로 쓸 수 없는 문자 (경로 분리 · 예약 문자) */
  var PATH_UNSAFE = /[.$#\[\]\/]/;

  /* ---------- 흐름 유형 (일반 direct / 포장실 경유 packing) ----------
   * 흐름 설정은 Firebase 실시간 동기화 경로 hareharePortal/shared/productionDiary/flowSettings 에
   *   { flowConfig, itemFlows, updatedAt } 로 저장되어 전 기기에 즉시 반영된다. (규칙: productionDiary 공개 읽기/쓰기)
   *   { mode: 'direct' | 'packing', producers: [...], packers: ['도안포장실'], packer: '도안포장실', distributors: [...] }
   *   · root-v15: packers 배열로 여러 포장실(도안포장실 · 둔곡포장실)을 동시에 쓸 수 있고, 기존 packer 문자열은 그대로 호환된다.
   * DB(flowSettings)가 비어 있으면 자동 write 0건 — 기본값(또는 이 기기 localStorage 참고값 + 가져오기 버튼)만 표시한다.
   * Firebase 연결이 없는 테스트/오프라인에서는 data.flowConfig/itemFlows(새 저장소) 또는
   * localStorage('hare-ws-production-flows') 미리보기 저장소를 그대로 사용한다.
   * 수량은 기존 inputData/{date}/{cat}/{item} 아래 하위 키로 저장해 기존 열(둔산점 등)과 절대 겹치지 않는다.
   *   · prod:{지점}  생산(입고)   · pack:{포장실}  포장   · dist:{지점}  배분(출고)   · loss  로스(폐기)
   * root-v15 재고 공식: 오늘 남은 수량 = 어제 남은 수량(이월) + 오늘 생산 − 오늘 배분 − 오늘 로스
   *   · 이월(prevLeftover)은 그 날짜 이전 기록들의 누적(생산 − 배분 − 로스)으로 자동 계산한다. (읽기 전용)
   *   · 0 → 완료 · +N → +N 남음(포장실 보관) · −N → −N 확인 필요(입력 점검)
   *   · 생산(prod) 수량·금액은 여전히 한 번만 계산하고, 포장(pack)·로스(loss)는 별도 열/요약으로만 집계한다.
   */
  var FLOW_STORE_KEY = 'hare-ws-production-flows';
  var FLOW_PREVIEW_VERSION = 2;
  var FLOW_SETTINGS_PATH = (cfg.paths && cfg.paths.productionDiaryFlowSettings)
    || (((cfg.paths && cfg.paths.productionDiary) || 'hareharePortal/shared/productionDiary') + '/flowSettings');
  var FLOW_STORES = ['둔산', '갤러리아', '도안', '유성', '건양대', '둔곡'];
  var FLOW_PACKERS = ['도안포장실', '둔곡포장실'];
  var FLOW_COL_SHORT = { '둔산점': '둔산', '갤러리아점': '갤러리아', '도안점': '도안', '유성점': '유성', '건양대점': '건양대', '둔곡점': '둔곡' };
  var FLOW_SHORT_COL = { '둔산': '둔산점', '갤러리아': '갤러리아점', '도안': '도안점', '유성': '유성점', '건양대': '건양대점', '둔곡': '둔곡점' };
  var FLOW_MODE_LABEL = { direct: '일반', packing: '포장실 경유' };
  var FLOW_PRESETS = [
    { key: 'cookie-doan', label: '쿠키(도안 거점)', producers: ['도안', '둔산', '갤러리아'], packers: ['도안포장실'], packer: '도안포장실', distributors: ['둔산', '갤러리아', '도안', '유성', '건양대', '둔곡'] },
    { key: 'cookie-dungok', label: '쿠키(둔곡 거점)', producers: ['둔곡'], packers: ['둔곡포장실'], packer: '둔곡포장실', distributors: ['둔산', '갤러리아', '도안', '유성', '건양대', '둔곡'] },
    { key: 'cookie-both', label: '쿠키(도안·둔곡 겸용)', producers: ['도안', '둔산', '갤러리아', '둔곡'], packers: ['도안포장실', '둔곡포장실'], packer: '도안포장실', distributors: ['둔산', '갤러리아', '도안', '유성', '건양대', '둔곡'] }
  ];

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
    var flows = sanitizeFlows({ flowConfig: src.flowConfig, itemFlows: src.itemFlows });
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
      unlockedDates: unlockedDates,
      flowConfig: flows.flowConfig,
      itemFlows: flows.itemFlows
    };
  }

  /* ---------------- 흐름 유형 순수 헬퍼 ---------------- */

  function defaultFlow() {
    return { mode: 'direct', producers: [], packers: [], packer: '', distributors: [] };
  }

  function defaultPackingFlow() {
    var p = FLOW_PRESETS[0];
    return normalizeFlowEntry({ mode: 'packing', producers: p.producers, packers: p.packers || [p.packer], packer: p.packer, distributors: p.distributors });
  }

  function pickFlowStores(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    list.forEach(function (s) {
      if (FLOW_STORES.indexOf(s) >= 0 && out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }

  /*
   * 흐름 정규화 (root-v15)
   *   · packers: ['도안포장실', '둔곡포장실'] 복수 포장실 지원 (허용된 포장실만 · 중복 제거 · 입력 순서 유지)
   *   · 기존 단일 문자열 `packer: '도안포장실'` 과 100% 하위 호환 — packer 는 packers[0] 로 항상 함께 채운다.
   */
  function normalizeFlowEntry(entry) {
    var e = isObject(entry) ? entry : {};
    var mode = e.mode === 'packing' ? 'packing' : 'direct';
    var producers = pickFlowStores(e.producers);
    var packers = [];
    function addPacker(v) {
      if (typeof v === 'string' && FLOW_PACKERS.indexOf(v) >= 0 && packers.indexOf(v) < 0) packers.push(v);
    }
    if (Array.isArray(e.packers)) e.packers.forEach(addPacker);
    addPacker(e.packer);
    var distributors = pickFlowStores(e.distributors);
    return { mode: mode, producers: producers, packers: packers, packer: packers[0] || '', distributors: distributors };
  }

  function sanitizeFlowConfig(raw) {
    var out = {};
    if (!isObject(raw)) return out;
    Object.keys(raw).forEach(function (k) {
      if (!k || k.charAt(0) === '_') return;
      if (!isObject(raw[k])) return;
      out[k] = normalizeFlowEntry(raw[k]);
    });
    return out;
  }

  function sanitizeItemFlows(raw) {
    var out = {};
    if (!isObject(raw)) return out;
    Object.keys(raw).forEach(function (k) {
      if (!k || k.indexOf('__') < 0) return;
      if (!isObject(raw[k])) return;
      out[k] = normalizeFlowEntry(raw[k]);
    });
    return out;
  }

  function sanitizeFlows(raw) {
    var src = isObject(raw) ? raw : {};
    return { flowConfig: sanitizeFlowConfig(src.flowConfig), itemFlows: sanitizeItemFlows(src.itemFlows) };
  }

  /* 흐름 설정 비교용 시그니처 (모든 필드 정규화된 순서) */
  function flowSignature(flow) {
    var n = normalizeFlowEntry(flow);
    return n.mode + '|' + n.producers.join(',') + '|' + n.packers.join(',') + '|' + n.distributors.join(',');
  }

  /* 분류·품목의 유효 흐름: 품목 예외(itemFlows[cat__name]) → 분류 기본(flowConfig[cat]) → 일반 */
  function resolveFlow(flowCtx, cat, name) {
    var ctx = isObject(flowCtx) ? flowCtx : {};
    var fc = isObject(ctx.flowConfig) ? ctx.flowConfig : {};
    var it = isObject(ctx.itemFlows) ? ctx.itemFlows : {};
    if (name !== undefined && name !== null && name !== '') {
      var override = it[cat + '__' + name];
      if (isObject(override)) return normalizeFlowEntry(override);
    }
    if (isObject(fc[cat])) return normalizeFlowEntry(fc[cat]);
    return defaultFlow();
  }

  function flowColKeys(flow) {
    var f = normalizeFlowEntry(flow);
    if (f.mode !== 'packing') return [];
    var cols = [];
    f.producers.forEach(function (s) { cols.push('prod:' + s); });
    f.packers.forEach(function (p) { cols.push('pack:' + p); });
    f.distributors.forEach(function (s) { cols.push('dist:' + s); });
    return cols;
  }

  function flowColKind(col) {
    var s = String(col || '');
    if (s === 'loss') return 'loss';
    var i = s.indexOf(':');
    return i < 0 ? '' : s.slice(0, i);
  }

  function flowColLabel(col) {
    var s = String(col || '');
    var i = s.indexOf(':');
    return i < 0 ? s : s.slice(i + 1);
  }

  function flowColAria(col) {
    var kind = flowColKind(col), label = flowColLabel(col);
    if (kind === 'prod') return '생산 ' + label;
    if (kind === 'pack') return '포장 ' + label;
    if (kind === 'dist') return '배분 ' + label;
    if (kind === 'loss') return '로스(폐기)';
    return label;
  }

  /*
   * 하루 입력 트리에서 흐름 열(prod/pack/dist/loss) 합계 · 남은 수량 계산 (root-v15)
   *   오늘 남은 수량 = 어제 남은 수량(이월, prevLeftover) + 오늘 생산 − 오늘 배분(보냄) − 오늘 로스(폐기)
   *   · packers 가 여러 곳이면 packTotal 은 포장실별 합계, pack{} 에 포장실별 수량을 담는다.
   *   · prevLeftover 를 주지 않으면 0 (기존 호출 100% 호환).
   */
  function computeFlowTotals(dayTree, cat, name, flow, prevLeftover) {
    var f = normalizeFlowEntry(flow);
    var prod = {}, dist = {}, pack = {};
    var prodTotal = 0, distTotal = 0, packTotal = 0, lossTotal = 0;
    var prev = Number(prevLeftover) || 0;
    if (!isFinite(prev)) prev = 0;
    f.producers.forEach(function (s) {
      var v = getCell(dayTree, cat, name, 'prod:' + s);
      prod[s] = v; prodTotal += v;
    });
    f.packers.forEach(function (p) {
      var pv = getCell(dayTree, cat, name, 'pack:' + p);
      pack[p] = pv; packTotal += pv;
    });
    f.distributors.forEach(function (s) {
      var v = getCell(dayTree, cat, name, 'dist:' + s);
      dist[s] = v; distTotal += v;
    });
    lossTotal = getCell(dayTree, cat, name, 'loss');
    /* pack:XXX 열 중 지금 흐름에 없는 과거 포장실 입력도 로스 계산과 무관하게 확인용으로만 합산 */
    var leftover = prev + prodTotal - distTotal - lossTotal;
    var isEmpty = (prev === 0 && prodTotal === 0 && distTotal === 0 && lossTotal === 0 && packTotal === 0);
    var status = isEmpty ? 'empty'
      : leftover === 0 ? 'ok' : leftover > 0 ? 'warn' : 'danger';
    return {
      flow: f, prod: prod, pack: pack, dist: dist,
      prodTotal: prodTotal, packTotal: packTotal, distTotal: distTotal, lossTotal: lossTotal,
      prevLeftover: prev, leftover: leftover, status: status
    };
  }

  /*
   * 이월(전일 남은 수량) 자동 계산 (root-v15)
   *   해당 날짜 이전 기록들 중 가장 가까운 이전 누적 흐름에서
   *   전일 남은 수량 = 이전 날짜들의 누적(생산 − 배분 − 로스)
   *   (포장실 경유 품목만 계산, 일반 품목은 0)
   */
  function computePrevLeftover(inputData, cat, name, date, flow, flowCtx) {
    if (!isObject(inputData)) return 0;
    var flowFor;
    if (flow !== undefined && flow !== null) flowFor = normalizeFlowEntry(flow);
    else if (isObject(flowCtx)) flowFor = resolveFlow(flowCtx, cat, name);
    else flowFor = defaultFlow();
    if (flowFor.mode !== 'packing') return 0;
    var prev = 0;
    Object.keys(inputData).forEach(function (d) {
      if (!util.isValidDateString(d) || String(d) >= String(date)) return;
      var day = inputData[d];
      if (!isObject(day)) return;
      var catTree = day[cat];
      if (!isObject(catTree)) return;
      var cell = catTree[name];
      if (!isObject(cell)) return;
      var prod = 0, dist = 0;
      flowFor.producers.forEach(function (st) { prod += sanitizeCellValue(cell['prod:' + st]); });
      flowFor.distributors.forEach(function (st) { dist += sanitizeCellValue(cell['dist:' + st]); });
      var loss = sanitizeCellValue(cell.loss);
      prev += prod - dist - loss;
    });
    return prev;
  }

  /* 남은 수량 배지 정보: 0이면 완료(초록) · 양수면 +N 남음(포장실 보관) · 음수면 −N 확인 필요(입력 점검) */
  function flowLeftoverInfo(totals) {
    var t = totals || {};
    var status = t.status || 'empty';
    var left = Number(t.leftover) || 0;
    if (status === 'empty') return { kind: 'empty', text: '–', title: '입력 없음' };
    if (status === 'ok') return { kind: 'ok', text: '완료', title: '이월 + 오늘 생산 − 오늘 배분 − 오늘 로스 = 0 (남은 수량 없음)' };
    if (status === 'warn') return { kind: 'warn', text: '+' + fmtInt(left) + ' 남음', title: '포장실에 ' + fmtInt(left) + '개가 남아 있습니다 (아직 보내지 않음 · 다음 날 이월)' };
    return { kind: 'danger', text: '−' + fmtInt(Math.abs(left)) + ' 확인 필요', title: '보낸 수량·로스가 이월 + 오늘 생산보다 ' + fmtInt(Math.abs(left)) + '개 많습니다 (입력 확인 필요)' };
  }

  /* 합계값으로 바로 배지 계산 — 이월(prevLeftover) · 로스(lossTotal)를 함께 반영 (기존 2인자 호출 호환) */
  function flowLeftoverFromTotals(prodTotal, distTotal, prevLeftover, lossTotal) {
    var prev = Number(prevLeftover) || 0;
    var prod = Number(prodTotal) || 0;
    var dist = Number(distTotal) || 0;
    var loss = Number(lossTotal) || 0;
    var left = prev + prod - dist - loss;
    var empty = (prev === 0 && prod === 0 && dist === 0 && loss === 0);
    return flowLeftoverInfo({
      prodTotal: prod, distTotal: dist, prevLeftover: prev, lossTotal: loss, leftover: left,
      status: empty ? 'empty' : left === 0 ? 'ok' : left > 0 ? 'warn' : 'danger'
    });
  }

  /* 이월 표시 텍스트: 0이면 – · 양수 +N · 음수 −N */
  function flowPrevText(prevLeftover) {
    var prev = Number(prevLeftover) || 0;
    if (prev === 0) return '–';
    return (prev > 0 ? '+' : '−') + fmtInt(Math.abs(prev));
  }

  /* 기존 열(둔산점 등) 레거시 입력 합계 — 흐름 전환 전 기록 호환용 */
  function legacyColsSum(dayTree, cat, name, cols) {
    var list = cols || COLS;
    var sum = 0;
    list.forEach(function (col) { sum += getCell(dayTree, cat, name, col); });
    return sum;
  }

  function validateFlowEntry(entry) {
    var e = normalizeFlowEntry(entry);
    if (e.mode !== 'packing') return '';
    if (!e.producers.length) return '만든 곳(생산)을 1곳 이상 선택해 주세요.';
    if (!e.packers.length) return '포장한 곳(포장)을 1곳 이상 선택해 주세요.';
    if (!e.distributors.length) return '보낸 곳(배분)을 1곳 이상 선택해 주세요.';
    return '';
  }

  /* 분류 단위 흐름 저장값: 기본 일반(필드 없음)은 null로 취급해 불필요한 저장을 막는다 */
  function flowConfigPatchValue(entry) {
    if (!isObject(entry)) return null;
    var n = normalizeFlowEntry(entry);
    if (n.mode === 'direct' && !n.producers.length && !n.packers.length && !n.distributors.length) return null;
    return n;
  }

  /*
   * 흐름 설정 최소 patch
   *   · flowConfig/<분류> · itemFlows/<분류__품목> 경로의 바뀐 키만 업데이트(null = 삭제)
   *   · 키에 update 경로로 못 쓰는 문자(., $, #, [, ], /)가 있으면 전체 flowConfig / itemFlows로 대체
   */
  function buildFlowPatch(before, after) {
    var b = sanitizeFlows(before);
    var a = sanitizeFlows(after);
    var updates = {};
    var wholeFlow = false, wholeItems = false;
    var fcKeys = uniqueList(Object.keys(b.flowConfig).concat(Object.keys(a.flowConfig)));
    fcKeys.forEach(function (k) {
      var bv = flowConfigPatchValue(b.flowConfig[k]);
      var av = flowConfigPatchValue(a.flowConfig[k]);
      if (JSON.stringify(bv) === JSON.stringify(av)) return;
      if (PATH_UNSAFE.test(k)) { wholeFlow = true; return; }
      updates['flowConfig/' + k] = av ? clone(av) : null;
    });
    if (wholeFlow) updates.flowConfig = Object.keys(a.flowConfig).length ? clone(a.flowConfig) : null;
    var itKeys = uniqueList(Object.keys(b.itemFlows).concat(Object.keys(a.itemFlows)));
    itKeys.forEach(function (k) {
      var bv = b.itemFlows[k] || null;
      var av = a.itemFlows[k] || null;
      if (JSON.stringify(bv) === JSON.stringify(av)) return;
      if (PATH_UNSAFE.test(k)) { wholeItems = true; return; }
      updates['itemFlows/' + k] = av ? clone(av) : null;
    });
    if (wholeItems) updates.itemFlows = Object.keys(a.itemFlows).length ? clone(a.itemFlows) : null;
    return updates;
  }

  /* 미이관 미리보기 저장소(localStorage) 읽기/쓰기 */
  function readPreviewFlows() {
    try {
      var raw = localStorage.getItem(FLOW_STORE_KEY);
      if (!raw) return { flowConfig: {}, itemFlows: {} };
      return sanitizeFlows(JSON.parse(raw));
    } catch (e) {
      return { flowConfig: {}, itemFlows: {} };
    }
  }

  function writePreviewFlows(flows) {
    var s = sanitizeFlows(flows);
    try {
      localStorage.setItem(FLOW_STORE_KEY, JSON.stringify({ v: FLOW_PREVIEW_VERSION, flowConfig: s.flowConfig, itemFlows: s.itemFlows }));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* Firebase 실시간 환경(WS.store.db 연결) 여부 — 단위 테스트/오프라인에서는 false */
  function flowFirebaseAvailable() {
    var st = WS.store;
    return !!(st && st.db && typeof st.ref === 'function' && typeof st.set === 'function' && typeof st.onValue === 'function');
  }

  /* flowSettings 저장 payload: { flowConfig, itemFlows, updatedAt } */
  function buildFlowSettingsPayload(flows) {
    var s = sanitizeFlows(flows);
    return {
      flowConfig: clone(s.flowConfig),
      itemFlows: clone(s.itemFlows),
      updatedAt: new Date().toISOString()
    };
  }

  /* inputData 어느 날짜 · 어느 열이든 해당 분류에 1 이상의 수량이 있는지 (안전 가드) */
  function catHasQuantity(inputData, cat) {
    if (!isObject(inputData)) return false;
    var days = Object.keys(inputData);
    for (var i = 0; i < days.length; i++) {
      var day = inputData[days[i]];
      if (!isObject(day)) continue;
      var prods = day[cat];
      if (!isObject(prods)) continue;
      var names = Object.keys(prods);
      for (var j = 0; j < names.length; j++) {
        var cell = prods[names[j]];
        if (!isObject(cell)) continue;
        var cols = Object.keys(cell);
        for (var k = 0; k < cols.length; k++) {
          var n = Number(cell[cols[k]]);
          if (isFinite(n) && n > 0) return true;
        }
      }
    }
    return false;
  }

  function catHasRecords(records, cat) {
    return normalizeRecords(records).some(function (r) { return !!(r && r.cat === cat); });
  }

  function catHasMemos(memos, cat) {
    if (!isObject(memos)) return false;
    var prefix = cat + '__';
    var days = Object.keys(memos);
    for (var i = 0; i < days.length; i++) {
      var day = memos[days[i]];
      if (!isObject(day)) continue;
      var keys = Object.keys(day);
      for (var j = 0; j < keys.length; j++) {
        if (keys[j].indexOf(prefix) === 0) return true;
      }
    }
    return false;
  }

  /* 빈 중복 분류 중 지울 수 있는 것: 수량 · 기록 · 메모가 모두 0건일 때만 true */
  function isDeprecatedEmptyCat(cat, inputData, records, memos) {
    if (DEPRECATED_EMPTY_CATS.indexOf(cat) < 0) return false;
    if (catHasQuantity(inputData, cat)) return false;
    if (catHasRecords(records, cat)) return false;
    if (catHasMemos(memos, cat)) return false;
    return true;
  }

  /* 이관 payload 용: 빈 중복 분류 키(및 그 _deletedItems)를 catData 에서 제외한 새 catData */
  function cleanDeprecatedEmptyCats(catData, inputData, records, memos) {
    if (!isObject(catData)) return catData;
    var out = null;
    DEPRECATED_EMPTY_CATS.forEach(function (cat) {
      if (!Object.prototype.hasOwnProperty.call(catData, cat)) return;
      if (!isDeprecatedEmptyCat(cat, inputData, records, memos)) return;
      if (!out) out = clone(catData);
      delete out[cat];
      if (isObject(out._deletedItems)) {
        delete out._deletedItems[cat];
        if (!Object.keys(out._deletedItems).length) delete out._deletedItems;
      }
    });
    return out || catData;
  }

  /* 분류 목록 — inputData 를 주면 빈 중복 분류(수량 0건)를 제외하고,
   * inputData 를 주지 않으면 판단 근거가 없으므로 절대 숨기지 않는다. */
  function getCategories(catData, inputData) {
    var data = isObject(catData) ? catData : {};
    var keys = Object.keys(data).filter(function (k) {
      return k !== '_deletedItems' && k.charAt(0) !== '_' && Array.isArray(data[k]);
    });
    var out = [];
    DEFAULT_CATS.forEach(function (c) { if (keys.indexOf(c) >= 0) out.push(c); });
    keys.filter(function (c) { return DEFAULT_CATS.indexOf(c) < 0; })
      .sort(function (a, b) { return String(a).localeCompare(String(b), 'ko'); })
      .forEach(function (c) { out.push(c); });
    if (inputData !== undefined && inputData !== null) {
      out = out.filter(function (c) {
        if (DEPRECATED_EMPTY_CATS.indexOf(c) < 0) return true;
        return catHasQuantity(inputData, c);
      });
    }
    return out.length ? out : DEFAULT_CATS.slice();
  }

  /* 공통 사이트 마스터의 추가 분류 목록 — 보임 처리된 공장 파트 중 catData에 아직 없는 분류(미리보기 병합 전용).
     운영 DB 원본 데이터는 일절 수정하지 않습니다. */
  function siteExtraCategoryList(catData) {
    if (!sitesLayer || typeof sitesLayer.productionExtraCategories !== 'function') return [];
    var base = isObject(catData) ? Object.keys(catData).filter(function (k) {
      return k !== '_deletedItems' && k.charAt(0) !== '_' && Array.isArray(catData[k]);
    }) : [];
    try { return sitesLayer.productionExtraCategories(null, base) || []; } catch (e) { return []; }
  }

  function isSiteExtraCategory(catData, cat) {
    return siteExtraCategoryList(catData).some(function (x) { return x && x.category === cat; });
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

  /*
   * 분류 하루 통계 (root-v15)
   *   · 포장실 경유 품목: 생산(prod) 열만 생산 합계에 넣고 포장(pack)·배분(dist)·로스(loss)는 이중 계산하지 않는다.
   *   · inputData 를 넘기면 이월(prevLeftover)까지 계산해 남은 수량 = 이월 + 생산 − 배분 − 로스 로 집계한다.
   */
  function computeCategoryStats(catData, dayTree, cat, dateKey, flowCtx, inputData) {
    var items = getEffectiveItems(catData, cat, dateKey);
    var cols = colsForCat(cat);
    var total = 0;
    var filled = 0;
    var perItem = {};
    var packingCount = 0, prodTotal = 0, distTotal = 0, packTotal = 0, lossTotal = 0, prevTotal = 0, leftoverTotal = 0, legacyTotal = 0;
    items.forEach(function (name) {
      var flow = resolveFlow(flowCtx, cat, name);
      var legacy = legacyColsSum(dayTree, cat, name, cols);
      var rowTotal;
      if (flow.mode === 'packing') {
        /* 포장실 경유: 생산(prod) 열만 생산 합계에 넣고 포장·배분·로스 열은 이중 계산하지 않는다 */
        var prev = computePrevLeftover(inputData, cat, name, dateKey, flow);
        var t = computeFlowTotals(dayTree, cat, name, flow, prev);
        rowTotal = legacy + t.prodTotal;
        packingCount++;
        prodTotal += t.prodTotal;
        distTotal += t.distTotal;
        packTotal += t.packTotal;
        lossTotal += t.lossTotal;
        prevTotal += prev;
        leftoverTotal += (prev + t.prodTotal - t.distTotal - t.lossTotal);
        legacyTotal += legacy;
        if (rowTotal > 0 || t.distTotal > 0 || t.packTotal > 0 || t.lossTotal > 0) filled++;
      } else {
        rowTotal = legacy;
        if (rowTotal > 0) filled++;
      }
      perItem[name] = rowTotal;
      total += rowTotal;
    });
    return {
      items: items, cols: cols, perItem: perItem, total: total, filled: filled, itemCount: items.length,
      packingCount: packingCount, prodTotal: prodTotal, distTotal: distTotal, packTotal: packTotal,
      lossTotal: lossTotal, prevTotal: prevTotal,
      leftoverTotal: leftoverTotal, legacyTotal: legacyTotal
    };
  }

  function computeDateTotal(catData, dayTree, dateKey, flowCtx) {
    var cats = getCategories(catData);
    var total = 0;
    cats.forEach(function (cat) {
      var items = getEffectiveItems(catData, cat, dateKey);
      var cols = colsForCat(cat);
      items.forEach(function (name) {
        var legacy = legacyColsSum(dayTree, cat, name, cols);
        var flow = resolveFlow(flowCtx, cat, name);
        if (flow.mode === 'packing') {
          var t = computeFlowTotals(dayTree, cat, name, flow);
          total += legacy + t.prodTotal;
        } else {
          total += legacy;
        }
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
    var prod = sanitizeQty(p.prod);
    var cleanDay = cleanInputDay(p.draftDay);
    var cleanMemos = cleanMemoDay(p.draftMemos);
    var record = { date: date, cat: cat, items: itemsCount, prod: prod, ship: ship, ts: now };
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
  function buildMigrationData(legacyFull, parts, date, unlockedDates, flows) {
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
    /* 이관 전 미리보기(localStorage)에 설정한 흐름 설정도 함께 이관 (있는 경우만) */
    if (isObject(flows)) {
      var sf = sanitizeFlows(flows);
      if (Object.keys(sf.flowConfig).length) merged.flowConfig = clone(sf.flowConfig);
      if (Object.keys(sf.itemFlows).length) merged.itemFlows = clone(sf.itemFlows);
    }
    /* 빈 중복 분류(둔곡(빵·파이1)·둔곡(빵·파이2))는 수량·기록·메모가 모두 0건일 때만 catData에서 제외해 깨끗하게 이관 */
    if (isObject(merged.catData)) {
      merged.catData = cleanDeprecatedEmptyCats(merged.catData, merged.inputData, merged.records, merged.memos);
    }
    return merged;
  }

  function fetchJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  /* 분류 바둑판 그리드: 6열 기준으로 마지막 줄 빈 칸 수 (2·3·6열 어디서든 직사각형 유지) */
  function catGridFillers(count) {
    var n = Number(count) || 0;
    if (n <= 0) return 0;
    var rem = n % 6;
    return rem === 0 ? 0 : 6 - rem;
  }

  function uniqueList(list) {
    var seen = {};
    var out = [];
    (list || []).forEach(function (x) {
      if (seen[x]) return;
      seen[x] = true;
      out.push(x);
    });
    return out;
  }

  /* 셀 수량 값: 유한한 양수만 정수로 (기존 getCell과 같은 기준) */
  function sanitizeCellValue(v) {
    var n = Number(v);
    if (!isFinite(n) || n <= 0) return 0;
    return Math.floor(n);
  }

  /* inputData에서 유효한 YYYY-MM-DD 날짜 키만, 기간 [from, to] 안에서 정렬해 반환 */
  function validDateKeys(inputData, from, to) {
    if (!isObject(inputData)) return [];
    return Object.keys(inputData).filter(function (k) {
      if (!util.isValidDateString(k)) return false;
      if (!isObject(inputData[k])) return false;
      if (from && k < from) return false;
      if (to && k > to) return false;
      return true;
    }).sort();
  }

  function prodDataDateRange(inputData) {
    var keys = validDateKeys(inputData, '', '');
    if (!keys.length) return null;
    return { from: keys[0], to: keys[keys.length - 1] };
  }

  function monthRange(ym) {
    var last = util.daysInMonth(ym);
    return { from: ym + '-01', to: ym + '-' + util.pad2(last) };
  }

  /*
   * 기간 프리셋 해석
   *   today · 7d(오늘 포함 7일) · month(이번 달 1일~말일) · lastMonth(지난 달 1일~말일)
   *   all(입력된 가장 이른 날 ~ 가장 늦은 날) · custom(직접 기간)
   *   반환: { from, to, invalid? } — 직접 기간이 잘못되면 invalid 문구
   */
  function resolvePeriod(preset, opts) {
    var o = opts || {};
    var today = o.today || util.todayKST();
    if (preset === 'today') return { from: today, to: today };
    if (preset === '7d') return { from: shiftDate(today, -6), to: today };
    if (preset === 'month') return monthRange(today.slice(0, 7));
    if (preset === 'lastMonth') return monthRange(util.shiftMonth(today.slice(0, 7), -1));
    if (preset === 'all') {
      var range = prodDataDateRange(o.inputData);
      return range || { from: '', to: '' };
    }
    if (preset === 'custom') {
      var f = o.from || '', t = o.to || '';
      if (!util.isValidDateString(f) || !util.isValidDateString(t)) {
        return { from: f, to: t, invalid: '시작일과 종료일을 모두 선택해 주세요.' };
      }
      if (f > t) return { from: f, to: t, invalid: '종료일이 시작일보다 이전입니다.' };
      return { from: f, to: t };
    }
    return { from: today, to: today };
  }

  function daysBetweenInclusive(a, b) {
    if (!util.isValidDateString(a) || !util.isValidDateString(b) || a > b) return 0;
    var pa = a.split('-'), pb = b.split('-');
    var da = Date.UTC(Number(pa[0]), Number(pa[1]) - 1, Number(pa[2]));
    var db = Date.UTC(Number(pb[0]), Number(pb[1]) - 1, Number(pb[2]));
    return Math.floor((db - da) / 86400000) + 1;
  }

  /* prices[name] → 양수 판매가 (문자·잘못된 값은 0 = 단가 없음) */
  function priceValue(prices, name) {
    if (!isObject(prices)) return 0;
    var n = Number(prices[name]);
    if (!isFinite(n) || n <= 0) return 0;
    return Math.round(n);
  }

  /* 입력 열 이름 → 지점 합계 버킷 (둔산점(토)는 둔산점에 합산) */
  function storeForCol(col) {
    if (COLS.indexOf(col) >= 0) return col;
    if (col === '둔산점(토)') return '둔산점';
    return '';
  }

  function fmtWon(n) {
    return '₩' + fmtInt(n);
  }

  function shareText(part, whole) {
    var p = Number(part) || 0, w = Number(whole) || 0;
    if (w <= 0) return '0%';
    return (Math.round((p / w) * 1000) / 10).toFixed(1) + '%';
  }

  /*
   * 누적 집계 — 기존 productionDiary 앱 규칙과 동일 + 흐름 유형(포장실 경유) 확장
   *   · 기간 내 날짜별 입력을 지점 7개 열(둔산점·갤러리아점·도안점·유성점·건양대점·둔곡점·포장실)로 합산
   *   · 품목 행은 기간의 가장 이른 날짜 기준 유효 품목(getEffectiveItems)만, 합계 0인 품목은 제외
   *   · 그 외 입력 열(둔산점(토)·생산·기타 등)과 잘못된 날짜 키는 집계하지 않음 (기존 규칙)
   *   · 포장실 경유(packing) 품목: 총 생산 합계는 생산(prod) 열만 + 기존 레거시 열(호환 유지),
   *     배분(출고) 합계는 배분(dist) 열만 + 기존 레거시 열, 잔여 = 생산 − 배분.
   *     포장(pack) 열은 중간 확인용이라 합계에 넣지 않는다. (이중 계산 금지)
   *     지점 열에는 그 지점으로 배분된 수량(+ 레거시)을 보여준다.
   */
  function computeAccum(params) {
    var p = params || {};
    var inputData = isObject(p.inputData) ? p.inputData : {};
    var catData = isObject(p.catData) ? p.catData : {};
    var flowCtx = { flowConfig: p.flowConfig, itemFlows: p.itemFlows };
    var category = p.category || '';
    var dates = validDateKeys(inputData, p.from || '', p.to || '');
    var allCats = getCategories(catData, inputData);
    var targetCats = category ? [category] : allCats;
    var sumMap = {};
    var flowMap = {};
    var activeMap = {};

    dates.forEach(function (d) {
      var day = inputData[d];
      if (!isObject(day)) return;
      targetCats.forEach(function (cat) {
        var prods = day[cat];
        if (!isObject(prods)) return;
        Object.keys(prods).forEach(function (name) {
          var cell = prods[name];
          if (!isObject(cell)) return;
          var key = cat + '|' + name;
          var flow = resolveFlow(flowCtx, cat, name);
          var bucket = null;
          for (var i = 0; i < COLS.length; i++) {
            var col = COLS[i];
            var n = sanitizeCellValue(cell[col]);
            if (n > 0) {
              if (!bucket) bucket = sumMap[key] || (sumMap[key] = {});
              bucket[col] = (bucket[col] || 0) + n;
              activeMap[d] = true;
            }
          }
          if (flow.mode === 'packing') {
            var fb = flowMap[key] || (flowMap[key] = { prod: {}, dist: {}, pack: {}, loss: 0 });
            flow.producers.forEach(function (s) {
              var pn = sanitizeCellValue(cell['prod:' + s]);
              if (pn > 0) { fb.prod[s] = (fb.prod[s] || 0) + pn; activeMap[d] = true; }
            });
            flow.distributors.forEach(function (s) {
              var dn = sanitizeCellValue(cell['dist:' + s]);
              if (dn > 0) { fb.dist[s] = (fb.dist[s] || 0) + dn; activeMap[d] = true; }
            });
            flow.packers.forEach(function (pk) {
              var kn = sanitizeCellValue(cell['pack:' + pk]);
              if (kn > 0) fb.pack[pk] = (fb.pack[pk] || 0) + kn;
            });
            var ln = sanitizeCellValue(cell.loss);
            if (ln > 0) { fb.loss = (fb.loss || 0) + ln; activeMap[d] = true; }
          }
        });
      });
    });

    var earliest = dates.length ? dates[0] : (p.from || '');
    var storeTotals = {};
    COLS.forEach(function (c) { storeTotals[c] = 0; });
    var rows = [];
    var total = 0;
    var distTotalAll = 0;
    var lossTotalAll = 0;
    var packTotalAll = 0;
    var leftoverAll = 0;
    var hasPacking = false;

    targetCats.forEach(function (cat) {
      var items = uniqueList(getEffectiveItems(catData, cat, earliest));
      items.forEach(function (name) {
        var key = cat + '|' + name;
        var bucket = sumMap[key];
        var fb = flowMap[key];
        if (!bucket && !fb) return;
        var flow = resolveFlow(flowCtx, cat, name);
        var values = [];
        if (flow.mode === 'packing') {
          var legacyTotal = 0;
          COLS.forEach(function (col) {
            var lv = (bucket && bucket[col]) || 0;
            legacyTotal += lv;
            var short = FLOW_COL_SHORT[col];
            var dv = (short && fb && fb.dist[short]) ? fb.dist[short] : 0;
            values.push(lv + dv);
          });
          var prodTotal = 0, distOnly = 0, lossOnly = 0, packOnly = 0;
          flow.producers.forEach(function (s) { prodTotal += (fb && fb.prod[s]) || 0; });
          flow.distributors.forEach(function (s) { distOnly += (fb && fb.dist[s]) || 0; });
          flow.packers.forEach(function (pk) { packOnly += (fb && fb.pack[pk]) || 0; });
          lossOnly = (fb && fb.loss) || 0;
          var rowTotal = legacyTotal + prodTotal;
          var rowDist = legacyTotal + distOnly;
          if (rowTotal <= 0 && rowDist <= 0 && lossOnly <= 0) return;
          /* 남은 수량 = 생산 − 배분 − 로스 (기간 합계 · 이월 시작값은 기간 밖이므로 제외) */
          var leftover = prodTotal - distOnly - lossOnly;
          COLS.forEach(function (col, ci) { storeTotals[col] += values[ci]; });
          rows.push({
            cat: cat, catLabel: getCatDisplayLabel(cat), name: name, values: values, total: rowTotal,
            flow: 'packing', legacyTotal: legacyTotal, prodTotal: prodTotal,
            distTotal: rowDist, lossTotal: lossOnly, packTotal: packOnly, leftover: leftover
          });
          total += rowTotal;
          distTotalAll += rowDist;
          lossTotalAll += lossOnly;
          packTotalAll += packOnly;
          leftoverAll += leftover;
          hasPacking = true;
        } else {
          if (!bucket) return;
          var rowTotalD = 0;
          COLS.forEach(function (col) {
            var v = bucket[col] || 0;
            values.push(v);
            rowTotalD += v;
            storeTotals[col] += v;
          });
          if (rowTotalD <= 0) return;
          rows.push({
            cat: cat, catLabel: getCatDisplayLabel(cat), name: name, values: values, total: rowTotalD,
            flow: 'direct', legacyTotal: rowTotalD, prodTotal: rowTotalD, distTotal: rowTotalD, lossTotal: 0, packTotal: 0, leftover: 0
          });
          total += rowTotalD;
          distTotalAll += rowTotalD;
        }
      });
    });

    return {
      from: p.from || '', to: p.to || '',
      dateCount: dates.length,
      activeDays: Object.keys(activeMap).length,
      rows: rows,
      itemCount: rows.length,
      total: total,
      storeTotals: storeTotals,
      hasPacking: hasPacking,
      distTotal: distTotalAll,
      lossTotal: lossTotalAll,
      packTotal: packTotalAll,
      leftoverTotal: leftoverAll
    };
  }

  /* 누적 집계 표 정렬: key = total | dist | leftover | name | cat | 'col:<열이름>' */
  function sortAccumRows(rows, sort) {
    var key = (sort && sort.key) || 'total';
    var dir = (sort && sort.dir) < 0 ? -1 : 1;
    var colIdx = key.indexOf('col:') === 0 ? COLS.indexOf(key.slice(4)) : -1;
    return (rows || []).slice().sort(function (a, b) {
      var av, bv;
      if (colIdx >= 0) { av = a.values[colIdx]; bv = b.values[colIdx]; }
      else if (key === 'name') { av = a.name; bv = b.name; }
      else if (key === 'cat') { av = a.catLabel; bv = b.catLabel; }
      else if (key === 'dist') { av = a.distTotal || 0; bv = b.distTotal || 0; }
      else if (key === 'loss') { av = a.lossTotal || 0; bv = b.lossTotal || 0; }
      else if (key === 'leftover') { av = a.leftover || 0; bv = b.leftover || 0; }
      else { av = a.total; bv = b.total; }
      if (typeof av === 'string' || typeof bv === 'string') {
        var cmp = String(av).localeCompare(String(bv), 'ko');
        if (cmp !== 0) return cmp * dir;
        return b.total - a.total;
      }
      if (av !== bv) return (av - bv) * dir;
      return String(a.name).localeCompare(String(b.name), 'ko');
    });
  }

  /*
   * 결산 — 기존 productionDiary 앱 규칙과 동일 + 흐름 유형(포장실 경유) 확장
   *   · 날짜별 유효 품목(getEffectiveItems(cat, 날짜))마다 그 분류의 입력 열(colsForCat: 포장실 · 둔산점(토) 포함)
   *     합계 = 수량, 금액 = 수량 × prices[name] (판매가 없으면 0원 · 수량은 포함)
   *   · 포장실 경유(packing) 품목: 수량·금액은 생산(prod) 열 + 레거시 열 기준으로만 한 번 계산(이중 계산 없음),
   *     지점별 요약은 그 지점으로 배분된 dist 열(+ 레거시) 기준. 잔여 = 생산 − 배분.
   *   · 분류별 / 품목별(분류·품목) 합계와 지점별 요약(입력 열 기준, 둔산점(토) → 둔산점)을 함께 반환
   */
  function computeSettlement(params) {
    var p = params || {};
    var inputData = isObject(p.inputData) ? p.inputData : {};
    var catData = isObject(p.catData) ? p.catData : {};
    var prices = isObject(p.prices) ? p.prices : {};
    var flowCtx = { flowConfig: p.flowConfig, itemFlows: p.itemFlows };
    var category = p.category || '';
    var dates = validDateKeys(inputData, p.from || '', p.to || '');
    var allCats = getCategories(catData, inputData);
    var targetCats = category ? [category] : allCats;
    var rowMap = {};
    var rowOrder = [];
    var storeQty = {};
    var storeAmount = {};
    COLS.forEach(function (c) { storeQty[c] = 0; storeAmount[c] = 0; });
    var activeMap = {};
    var hasPacking = false;

    dates.forEach(function (d) {
      var day = inputData[d];
      if (!isObject(day)) return;
      targetCats.forEach(function (cat) {
        var prods = day[cat];
        if (!isObject(prods)) return;
        var known = {};
        uniqueList(getEffectiveItems(catData, cat, d)).forEach(function (n) { known[n] = true; });
        var cols = colsForCat(cat);
        Object.keys(prods).forEach(function (name) {
          if (!known[name]) return;
          var cell = prods[name];
          if (!isObject(cell)) return;
          var flow = resolveFlow(flowCtx, cat, name);
          var legacyQty = 0;
          var byStore = {};
          cols.forEach(function (col) {
            var n = sanitizeCellValue(cell[col]);
            if (n <= 0) return;
            legacyQty += n;
            var store = storeForCol(col);
            if (store) byStore[store] = (byStore[store] || 0) + n;
          });
          var qty, prodQty = 0, distQty = 0, lossQty = 0, leftover = 0;
          if (flow.mode === 'packing') {
            hasPacking = true;
            flow.producers.forEach(function (s) { prodQty += sanitizeCellValue(cell['prod:' + s]); });
            flow.distributors.forEach(function (s) {
              var n = sanitizeCellValue(cell['dist:' + s]);
              if (n <= 0) return;
              distQty += n;
              var col = FLOW_SHORT_COL[s];
              if (col) byStore[col] = (byStore[col] || 0) + n;
            });
            lossQty = sanitizeCellValue(cell.loss);
            qty = legacyQty + prodQty;
            leftover = prodQty - distQty - lossQty;
            if (qty <= 0 && distQty <= 0 && lossQty <= 0) return;
          } else {
            qty = legacyQty;
            if (qty <= 0) return;
          }
          activeMap[d] = true;
          var price = priceValue(prices, name);
          var key = cat + '|' + name;
          var row = rowMap[key];
          if (!row) {
            row = rowMap[key] = {
              cat: cat, catLabel: getCatDisplayLabel(cat), name: name, price: price, hasPrice: price > 0,
              qty: 0, amount: 0, flow: flow.mode,
              legacyQty: 0, prodQty: 0, distQty: 0, lossQty: 0, leftover: 0
            };
            rowOrder.push(key);
          }
          if (flow.mode === 'packing') row.flow = 'packing';
          row.qty += qty;
          row.amount += qty * price;
          row.legacyQty += legacyQty;
          row.prodQty += prodQty;
          row.distQty += distQty;
          row.lossQty += lossQty;
          row.leftover += leftover;
          Object.keys(byStore).forEach(function (store) {
            storeQty[store] += byStore[store];
            storeAmount[store] += byStore[store] * price;
          });
        });
      });
    });

    var rows = rowOrder.map(function (k) { return rowMap[k]; });
    var buckets = {};
    var totalQty = 0, totalAmount = 0, noPriceCount = 0, noPriceQty = 0;
    var distTotalQty = 0, lossTotalQty = 0, leftoverQty = 0;
    rows.forEach(function (r) {
      var b = buckets[r.cat];
      if (!b) {
        b = buckets[r.cat] = { cat: r.cat, catLabel: r.catLabel, qty: 0, amount: 0, itemCount: 0, noPriceCount: 0, noPriceQty: 0, hasPacking: false };
      }
      b.qty += r.qty;
      b.amount += r.amount;
      b.itemCount += 1;
      if (r.flow === 'packing') b.hasPacking = true;
      totalQty += r.qty;
      totalAmount += r.amount;
      if (r.flow === 'packing') {
        distTotalQty += r.legacyQty + r.distQty;
        lossTotalQty += r.lossQty || 0;
        leftoverQty += r.leftover;
      } else {
        distTotalQty += r.qty;
      }
      if (!r.hasPrice) {
        b.noPriceCount += 1;
        b.noPriceQty += r.qty;
        noPriceCount += 1;
        noPriceQty += r.qty;
      }
    });
    var cats = targetCats.map(function (c) { return buckets[c]; }).filter(function (x) { return !!x; });

    return {
      from: p.from || '', to: p.to || '',
      dateCount: dates.length,
      activeDays: Object.keys(activeMap).length,
      rows: rows,
      cats: cats,
      storeQty: storeQty,
      storeAmount: storeAmount,
      totalQty: totalQty,
      totalAmount: totalAmount,
      noPriceCount: noPriceCount,
      noPriceQty: noPriceQty,
      hasPacking: hasPacking,
      distTotalQty: distTotalQty,
      lossTotalQty: lossTotalQty,
      leftoverQty: leftoverQty
    };
  }

  /* 결산 품목 표 정렬: key = cat | name | price | qty | amount */
  function sortSettleRows(rows, sort) {
    var key = (sort && sort.key) || 'amount';
    var dir = (sort && sort.dir) < 0 ? -1 : 1;
    return (rows || []).slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name; bv = b.name; }
      else if (key === 'cat') { av = a.catLabel; bv = b.catLabel; }
      else if (key === 'price') { av = a.price; bv = b.price; }
      else if (key === 'qty') { av = a.qty; bv = b.qty; }
      else { av = a.amount; bv = b.amount; }
      if (typeof av === 'string' || typeof bv === 'string') {
        var cmp = String(av).localeCompare(String(bv), 'ko');
        if (cmp !== 0) return cmp * dir;
        return b.amount - a.amount;
      }
      if (av !== bv) return (av - bv) * dir;
      return String(a.name).localeCompare(String(b.name), 'ko');
    });
  }

  /* 저장 기록 필터: 날짜 · 분류 · 검색어(분류명 · 날짜 · 저장 시각) */
  function filterRecords(records, params) {
    var p = params || {};
    var list = normalizeRecords(records).slice();
    list.sort(function (a, b) { return (Number(b && b.ts) || 0) - (Number(a && a.ts) || 0); });
    var date = p.date || '';
    var category = p.category || '';
    var q = String(p.search || '').trim().toLowerCase();
    return list.filter(function (r) {
      if (date && String(r.date || '') !== date) return false;
      if (category && String(r.cat || '') !== category) return false;
      if (q) {
        var hay = [String(r.date || ''), String(r.cat || ''), getCatDisplayLabel(r.cat || ''), util.formatDateTime(r.ts)].join(' ').toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  /* records에 등장하는 분류를 분류 순서대로 반환 (필터 드롭다운용) */
  function recordCategories(records, catData) {
    var have = {};
    normalizeRecords(records).forEach(function (r) { if (r.cat) have[r.cat] = true; });
    var order = getCategories(catData);
    var out = order.filter(function (c) { return have[c]; });
    Object.keys(have).filter(function (c) { return order.indexOf(c) < 0; })
      .sort(function (a, b) { return String(a).localeCompare(String(b), 'ko'); })
      .forEach(function (c) { out.push(c); });
    return out;
  }

  /* ---------- CSV ---------- */

  function csvCell(value) {
    var s = String(value === null || value === undefined ? '' : value);
    if (s.indexOf('"') >= 0 || s.indexOf(',') >= 0 || s.indexOf('\n') >= 0 || s.indexOf('\r') >= 0) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  /* 행 배열 → UTF-8 BOM 포함 CSV 문자열 (엑셀에서 한글 안 깨짐) */
  function buildCsv(rows) {
    return '\uFEFF' + (rows || []).map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  function sanitizeFilename(s) {
    return String(s || '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
  }

  function buildAccumCsvRows(result) {
    var hasPacking = !!(result && result.hasPacking);
    var header = ['분류', '품목'].concat(COLS);
    /* root-v15: 로스(폐기)를 별도 열로 함께 내보낸다 (생산·금액은 한 번만 계산) */
    if (hasPacking) header = header.concat(['배분 합계', '로스', '잔여']);
    header = header.concat(['합계']);
    var rows = [header];
    (result && result.rows ? result.rows : []).forEach(function (r) {
      var row = [r.catLabel, r.name].concat(r.values);
      if (hasPacking) row = row.concat([r.distTotal || 0, r.lossTotal || 0, r.leftover || 0]);
      row.push(r.total);
      rows.push(row);
    });
    return rows;
  }

  function buildSettleCsvRows(result) {
    var rows = [['분류', '품목', '단가', '수량', '금액', '비고']];
    (result && result.rows ? result.rows : []).forEach(function (r) {
      var note = [];
      if (!r.hasPrice) note.push('단가 없음');
      if (r.flow === 'packing') {
        note.push('포장실 경유 · 배분 ' + fmtInt((r.legacyQty || 0) + (r.distQty || 0)) + ' · 로스 ' + fmtInt(r.lossQty || 0) + ' · 잔여 ' + fmtInt(r.leftover || 0));
      }
      rows.push([r.catLabel, r.name, r.hasPrice ? r.price : '', r.qty, r.amount, note.join(' · ')]);
    });
    rows.push([]);
    rows.push(['[분류별 결산]', '분류', '수량', '금액', '단가 미등록']);
    rows.push(['', '', '', '', '']);
    (result && result.cats ? result.cats : []).forEach(function (c) {
      rows.push(['', c.catLabel, c.qty, c.amount, c.noPriceCount]);
    });
    rows.push([]);
    rows.push(['[지점별 결산]', '지점', '수량', '금액']);
    COLS.forEach(function (col) {
      rows.push(['', col, (result && result.storeQty ? result.storeQty[col] : 0) || 0, (result && result.storeAmount ? result.storeAmount[col] : 0) || 0]);
    });
    rows.push(['[합계]', '', '', (result && result.totalAmount) || 0]);
    return rows;
  }

  /*
   * 일일 입력 표 CSV 행: 날짜 · 분류 · 제품명 · 판매가 · (분류별 입력 열) · 합계 · 메모
   *   params.priceOf(name)가 있으면 그 판매가를, 없으면 params.prices[name]를 사용
   *   포장실 경유(packing) 품목이 있으면 그 품목의 흐름 열(생산/포장/배분) + 생산 합계·배분 합계·잔여로 내보낸다.
   */
  function buildDailyCsvRows(params) {
    var p = params || {};
    var cat = p.category;
    var cols = colsForCat(cat);
    var items = uniqueList(getEffectiveItems(p.catData, cat, p.date));
    var flowCtx = isObject(p.flows) ? p.flows : { flowConfig: p.flowConfig, itemFlows: p.itemFlows };
    var flows = items.map(function (name) { return resolveFlow(flowCtx, cat, name); });
    var hasPacking = flows.some(function (f) { return f.mode === 'packing'; });
    var hasDirect = flows.some(function (f) { return f.mode !== 'packing'; });
    var flowCols = [];
    if (hasPacking) {
      flows.forEach(function (f) {
        flowColKeys(f).forEach(function (k) { if (flowCols.indexOf(k) < 0) flowCols.push(k); });
      });
    }
    var directCols = (hasPacking && hasDirect) ? cols.slice() : [];
    var rows;
    if (!hasPacking) {
      rows = [['날짜', '분류', '제품명', '판매가'].concat(cols).concat(['합계', '메모'])];
    } else {
      /* root-v15: 이월 · 생산 합계 · 배분 합계 · 로스 · 남은 수량 (남은 수량 = 이월 + 생산 − 배분 − 로스) */
      rows = [['날짜', '분류', '제품명', '판매가'].concat(flowCols).concat(directCols).concat(['이월', '생산 합계', '배분 합계', '로스', '남은 수량', '메모'])];
    }
    items.forEach(function (name, idx) {
      var flow = flows[idx];
      var price = typeof p.priceOf === 'function' ? Number(p.priceOf(name)) || 0 : priceValue(p.prices, name);
      var memoKey = cat + '__' + name;
      var memo = (p.draftMemos && typeof p.draftMemos[memoKey] === 'string') ? p.draftMemos[memoKey].trim() : '';
      if (!hasPacking) {
        var total = 0;
        var vals = cols.map(function (col) {
          var v = getCell(p.draftDay, cat, name, col);
          total += v;
          return v;
        });
        rows.push([p.date, getCatDisplayLabel(cat), name, price > 0 ? price : ''].concat(vals).concat([total, memo]));
        return;
      }
      if (flow.mode === 'packing') {
        var allowed = flowColKeys(flow);
        var fvals = flowCols.map(function (k) {
          return allowed.indexOf(k) >= 0 ? getCell(p.draftDay, cat, name, k) : 0;
        });
        var prev = computePrevLeftover(p.inputData, cat, name, p.date, flow);
        var t = computeFlowTotals(p.draftDay, cat, name, flow, prev);
        var dvals = directCols.map(function () { return 0; });
        rows.push([p.date, getCatDisplayLabel(cat), name, price > 0 ? price : ''].concat(fvals).concat(dvals).concat([prev, t.prodTotal, t.distTotal, t.lossTotal, t.leftover, memo]));
      } else {
        var fvals0 = flowCols.map(function () { return 0; });
        var totalD = 0;
        var dvals2 = directCols.map(function (col) {
          var v = getCell(p.draftDay, cat, name, col);
          totalD += v;
          return v;
        });
        rows.push([p.date, getCatDisplayLabel(cat), name, price > 0 ? price : ''].concat(fvals0).concat(dvals2).concat([0, totalD, totalD, 0, 0, memo]));
      }
    });
    return rows;
  }

  /* ---------- 목록·항목 수정 (catData · prices 최소 patch) ---------- */

  function parsePriceInput(v) {
    if (v === null || v === undefined) return { ok: true, value: 0 };
    var s = String(v).trim().replace(/,/g, '');
    if (!s) return { ok: true, value: 0 };
    var n = Number(s);
    if (!isFinite(n) || n < 0) return { ok: false, value: 0 };
    n = Math.floor(n);
    return { ok: true, value: n > 0 ? n : 0 };
  }

  /* 현재 분류의 항목/판매가 드래프트 시작값 */
  function buildItemsDraft(catData, prices, cat) {
    var items = uniqueList(Array.isArray(catData && catData[cat]) ? catData[cat] : []);
    return items.map(function (name) {
      var p = priceValue(prices, name);
      return { originalName: name, name: name, price: p > 0 ? String(p) : '' };
    });
  }

  /*
   * 드래프트 → 저장 patch
   *   · 항목 추가/이름 변경/삭제/판매가 수정을 catData/<분류> · catData/_deletedItems/<분류> · prices/<품목>
   *     경로의 최소 patch로 구성 (삭제는 { name, deletedFrom: dateKey } 이력 보존)
   *   · 경로에 쓸 수 없는 문자가 있으면 전체 catData / prices 개체로 대체
   */
  function buildItemsPatch(params) {
    var p = params || {};
    var cat = String(p.cat || '');
    var catData = isObject(p.catData) ? p.catData : {};
    var prices = isObject(p.prices) ? p.prices : {};
    var draft = Array.isArray(p.draft) ? p.draft : [];
    var origList = Array.isArray(catData[cat]) ? catData[cat].slice() : [];
    var origUnique = uniqueList(origList);
    var errors = [];
    var newItems = [];
    var seen = {};
    var rowsNorm = [];

    draft.forEach(function (row, i) {
      var name = row && row.name !== undefined ? String(row.name).trim() : '';
      if (!name) { errors.push((i + 1) + '번째 항목의 제품명이 비어 있습니다.'); return; }
      if (seen[name]) { errors.push('제품명이 중복됩니다: ' + name); return; }
      var parsed = parsePriceInput(row ? row.price : '');
      if (!parsed.ok) { errors.push('“' + name + '”의 판매가는 숫자로 입력해 주세요.'); return; }
      seen[name] = true;
      newItems.push(name);
      rowsNorm.push({ originalName: row && row.originalName ? String(row.originalName) : '', name: name, price: parsed.value });
    });

    if (errors.length) {
      return { ok: false, errors: errors, updates: {}, changeCount: 0, summary: [], newItems: [], nextCatData: catData, nextPrices: prices, priceChanged: false, listChanged: false, removedCount: 0 };
    }

    var nextPrices = clone(prices);
    var priceChanged = false;
    var summary = [];
    var addedRows = 0;
    /* 원래 있던 이름 중 이번 드래프트에 그대로 남아 있는 것(이름 변경 포함) → 삭제로 보지 않음 */
    var keptOriginal = {};
    rowsNorm.forEach(function (row) { if (row.originalName) keptOriginal[row.originalName] = true; });

    rowsNorm.forEach(function (row) {
      var name = row.name, orig = row.originalName, price = row.price;
      var origPrice = orig ? priceValue(prices, orig) : 0;
      if (orig && orig !== name) {
        if (origPrice > 0 && nextPrices[orig] !== undefined) { delete nextPrices[orig]; priceChanged = true; }
        if (price > 0) { nextPrices[name] = price; priceChanged = true; }
        else if (nextPrices[name] !== undefined && priceValue(nextPrices, name) > 0) { delete nextPrices[name]; priceChanged = true; }
        summary.push('이름 변경 · ' + orig + ' → ' + name + (price > 0 ? ' (' + fmtInt(price) + '원)' : ''));
      } else if (orig) {
        if (price !== origPrice) {
          if (price > 0) nextPrices[name] = price; else delete nextPrices[name];
          priceChanged = true;
          summary.push(price > 0 ? ('판매가 수정 · ' + name + ' ' + fmtInt(price) + '원') : ('판매가 삭제 · ' + name));
        }
      } else {
        addedRows += 1;
        if (price > 0) { nextPrices[name] = price; priceChanged = true; }
        summary.push('항목 추가 · ' + name + (price > 0 ? ' (' + fmtInt(price) + '원)' : ''));
      }
    });

    var removed = origUnique.filter(function (n) { return !keptOriginal[n]; });
    var listChanged = JSON.stringify(origList) !== JSON.stringify(newItems);
    var nextCatData = clone(catData);
    var updates = {};
    var catSafe = !PATH_UNSAFE.test(cat);

    if (listChanged) {
      nextCatData[cat] = newItems.slice();
      if (!addedRows && !removed.length && origList.length > newItems.length) {
        summary.push('목록 정리 · 중복 항목 정리 (' + origList.length + ' → ' + newItems.length + '개)');
      }
    }

    if (removed.length) {
      var delSrc = (nextCatData._deletedItems && Array.isArray(nextCatData._deletedItems[cat])) ? clone(nextCatData._deletedItems[cat]) : [];
      var delNames = {};
      delSrc.forEach(function (d) { if (d && d.name) delNames[d.name] = true; });
      var dateKey = util.isValidDateString(p.dateKey) ? p.dateKey : util.todayKST();
      removed.forEach(function (n) {
        if (!delNames[n]) {
          delSrc.push({ name: n, deletedFrom: dateKey });
          delNames[n] = true;
        }
        summary.push('항목 삭제 · ' + n + ' (삭제일 ' + dateKey + ' 기록 보존)');
      });
      nextCatData._deletedItems = isObject(nextCatData._deletedItems) ? nextCatData._deletedItems : {};
      nextCatData._deletedItems[cat] = delSrc;
      if (catSafe) updates['catData/_deletedItems/' + cat] = delSrc;
    }

    if (listChanged) {
      if (catSafe) updates['catData/' + cat] = newItems.slice();
      else updates['catData'] = nextCatData;
    }

    if (priceChanged) {
      var priceUpdates = {};
      var badPriceKey = false;
      var allKeys = {};
      Object.keys(prices).forEach(function (k) { allKeys[k] = true; });
      Object.keys(nextPrices).forEach(function (k) { allKeys[k] = true; });
      Object.keys(allKeys).forEach(function (k) {
        var before = priceValue(prices, k);
        var after = priceValue(nextPrices, k);
        if (before === after) return;
        if (PATH_UNSAFE.test(k)) { badPriceKey = true; return; }
        priceUpdates[k] = after > 0 ? after : null;
      });
      if (badPriceKey) {
        updates['prices'] = nextPrices;
      } else {
        Object.keys(priceUpdates).forEach(function (k) { updates['prices/' + k] = priceUpdates[k]; });
      }
    }

    return {
      ok: true,
      errors: [],
      updates: updates,
      changeCount: summary.length,
      summary: summary,
      newItems: newItems,
      nextCatData: nextCatData,
      nextPrices: nextPrices,
      priceChanged: priceChanged,
      listChanged: listChanged,
      removedCount: removed.length
    };
  }

  /* ---------------- 뷰 ---------------- */

  function mount(container, item, params) {
    var today = util.todayKST();
    /* 대시보드 등에서 #/production?cat=<분류> 로 바로 열 때 초기 분류 */
    var initialCat = (params && typeof params.cat === 'string') ? params.cat : '';

    var state = {
      tab: 'daily',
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
      /* 누적 집계 탭 */
      accum: { preset: 'month', customFrom: '', customTo: '', category: '', search: '', sort: { key: 'total', dir: -1 } },
      /* 결산 탭 */
      settle: { preset: 'month', customFrom: '', customTo: '', category: '', sort: { key: 'amount', dir: -1 } },
      /* 저장 기록 탭 */
      rec: { date: '', category: '', search: '' },
      /* 예전 생산일지 저장소 전체 데이터 캐시 (읽기 전용 · 누적 집계/결산용) */
      legacyFull: null,
      legacyFullLoading: false,
      legacyFullError: '',
      dataRev: 0,
      accumMemo: null,
      settleMemo: null,
      /* 흐름 유형 미리보기 설정 (미이관 상태: localStorage 'hare-ws-production-flows') */
      previewFlows: readPreviewFlows(),
      /* 흐름 설정 실시간 동기화 (hareharePortal/shared/productionDiary/flowSettings) */
      flowLive: flowFirebaseAvailable(),
      flowReady: !flowFirebaseAvailable(),
      flowUpdatedAt: '',
      flowError: '',
      remoteFlows: { flowConfig: {}, itemFlows: {} },
      /* 목록·항목 수정 모달 */
      itemsCat: '',
      itemsDraft: null,
      itemsModalError: '',
      itemsSaving: false,
      /* 흐름 설정 모달 */
      flowModal: null,
      destroyed: false
    };

    var catalogUnsub = null;
    var newDataUnsub = null;
    var flowSettingsUnsub = null;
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
      '<div id="prod-tabs" class="prod-tabs" role="tablist" aria-label="생산일지 화면"></div>' +
      '<div id="prod-panel-daily" class="prod-panel" role="tabpanel" aria-labelledby="prod-tab-daily">' +
        '<section class="card data-card">' +
          '<div class="data-card-head" id="prod-toolbar"></div>' +
          '<div id="prod-banners" class="banner-wrap"></div>' +
          '<div id="prod-table"></div>' +
          '<div class="data-table-foot" id="prod-foot"></div>' +
        '</section>' +
        '<div id="prod-actionbar"></div>' +
      '</div>' +
      '<div id="prod-panel-accum" class="prod-panel" role="tabpanel" aria-labelledby="prod-tab-accum" hidden>' +
        '<div id="prod-accum-bar"></div>' +
        '<div id="prod-accum-kpis" class="kpi-grid kpi-grid-3" aria-live="polite"></div>' +
        '<div id="prod-accum-stores"></div>' +
        '<section class="card data-card">' +
          '<div class="data-card-head prod-agg-head">' +
            '<div class="data-card-title">' +
              '<div><h3>품목별 합계</h3><p id="prod-accum-sub" class="hint"></p></div>' +
              '<button type="button" class="btn btn-sm" data-prod-action="accum-csv">↓ CSV 다운로드</button>' +
            '</div>' +
          '</div>' +
          '<div id="prod-accum-table"></div>' +
        '</section>' +
      '</div>' +
      '<div id="prod-panel-settle" class="prod-panel" role="tabpanel" aria-labelledby="prod-tab-settle" hidden>' +
        '<div id="prod-settle-bar"></div>' +
        '<div id="prod-settle-kpis" class="kpi-grid kpi-grid-3" aria-live="polite"></div>' +
        '<div id="prod-settle-stores"></div>' +
        '<section class="card data-card">' +
          '<div class="data-card-head prod-agg-head">' +
            '<div class="data-card-title">' +
              '<div><h3>분류별 결산</h3><p id="prod-settle-cat-sub" class="hint"></p></div>' +
            '</div>' +
          '</div>' +
          '<div id="prod-settle-cats"></div>' +
        '</section>' +
        '<section class="card data-card">' +
          '<div class="data-card-head prod-agg-head">' +
            '<div class="data-card-title">' +
              '<div><h3>품목별 결산</h3><p id="prod-settle-item-sub" class="hint"></p></div>' +
              '<button type="button" class="btn btn-sm" data-prod-action="settle-csv">↓ 결산 CSV 다운로드</button>' +
            '</div>' +
          '</div>' +
          '<div id="prod-settle-items"></div>' +
        '</section>' +
      '</div>' +
      '<div id="prod-panel-records" class="prod-panel" role="tabpanel" aria-labelledby="prod-tab-records" hidden>' +
        '<div id="prod-rec-bar"></div>' +
        '<section class="card data-card">' +
          '<div class="data-card-head prod-agg-head">' +
            '<div class="data-card-title">' +
              '<div><h3>전체 저장 기록</h3><p id="prod-rec-sub" class="hint"></p></div>' +
              '<span class="count" id="prod-rec-count">0건</span>' +
            '</div>' +
          '</div>' +
          '<div id="prod-rec-table"></div>' +
        '</section>' +
      '</div>' +
      '<dialog id="prod-memo-dialog" class="ws-dialog" aria-label="메모 입력"></dialog>' +
      '<dialog id="prod-product-dialog" class="ws-dialog product-dialog" aria-label="제품 정보"></dialog>' +
      '<dialog id="prod-items-dialog" class="ws-dialog items-dialog" aria-label="목록·항목 수정"></dialog>' +
      '<dialog id="prod-flow-dialog" class="ws-dialog flow-dialog" aria-label="흐름 설정"></dialog>';

    var headHost = container.querySelector('#prod-head-action');
    var tabsHost = container.querySelector('#prod-tabs');
    var toolbarHost = container.querySelector('#prod-toolbar');
    var bannerHost = container.querySelector('#prod-banners');
    var tableHost = container.querySelector('#prod-table');
    var footHost = container.querySelector('#prod-foot');
    var actionBarHost = container.querySelector('#prod-actionbar');
    var accumBarHost = container.querySelector('#prod-accum-bar');
    var accumKpiHost = container.querySelector('#prod-accum-kpis');
    var accumStoresHost = container.querySelector('#prod-accum-stores');
    var accumSubHost = container.querySelector('#prod-accum-sub');
    var accumTableHost = container.querySelector('#prod-accum-table');
    var settleBarHost = container.querySelector('#prod-settle-bar');
    var settleKpiHost = container.querySelector('#prod-settle-kpis');
    var settleStoresHost = container.querySelector('#prod-settle-stores');
    var settleCatSubHost = container.querySelector('#prod-settle-cat-sub');
    var settleItemSubHost = container.querySelector('#prod-settle-item-sub');
    var settleCatsHost = container.querySelector('#prod-settle-cats');
    var settleItemsHost = container.querySelector('#prod-settle-items');
    var recBarHost = container.querySelector('#prod-rec-bar');
    var recSubHost = container.querySelector('#prod-rec-sub');
    var recCountHost = container.querySelector('#prod-rec-count');
    var recTableHost = container.querySelector('#prod-rec-table');
    var memoDialog = container.querySelector('#prod-memo-dialog');
    var productDialog = container.querySelector('#prod-product-dialog');
    var itemsDialog = container.querySelector('#prod-items-dialog');
    var flowDialog = container.querySelector('#prod-flow-dialog');

    function isReadOnly() {
      if (state.date === util.todayKST()) return false;
      return !state.data.unlockedDates[state.date];
    }

    /* 빈 중복 분류 안전 가드용 inputData: 전체 기간 데이터가 있는 쪽을 우선 사용 */
    function categoryGuardInput() {
      if (state.source === 'legacy' && state.legacyFull && isObject(state.legacyFull.inputData)) return state.legacyFull.inputData;
      return state.data.inputData;
    }

    function currentCategories() {
      var base = getCategories(state.data.catData, categoryGuardInput());
      /* 공통 사업장·파트 마스터의 추가 공장/파트 분류를 뒤에 병합 표시 (운영 DB 원본은 그대로) */
      var extras = siteExtraCategoryList(state.data.catData);
      if (!extras.length) return base;
      var out = base.slice();
      extras.forEach(function (x) {
        if (x && x.category && out.indexOf(x.category) < 0) out.push(x.category);
      });
      return out;
    }

    function ensureCategory() {
      var cats = currentCategories();
      if (initialCat && cats.indexOf(initialCat) >= 0) {
        /* #/production?cat=<분류> 딥링크: 데이터가 준비되면 해당 분류를 바로 연다 */
        state.category = initialCat;
        initialCat = '';
      } else if (!state.category || cats.indexOf(state.category) < 0) {
        state.category = pickDefaultCategory(cats);
      }
      return state.category;
    }

    function hasAnyFlow(flows) {
      var f = flows || currentFlows();
      return !!(Object.keys(f.flowConfig || {}).length || Object.keys(f.itemFlows || {}).length);
    }

    function remoteHasFlows() {
      var f = state.remoteFlows || {};
      return !!(Object.keys(f.flowConfig || {}).length || Object.keys(f.itemFlows || {}).length);
    }

    /* 실시간 모드에서 DB(flowSettings)가 비어 있을 때 참고용으로 보여 줄 기존 저장값:
       이 기기 localStorage 미리보기 → (없으면) 예전 data.flowConfig/itemFlows 순서. 자동 write 금지. */
    function referenceFlows() {
      var pv = sanitizeFlows(state.previewFlows || {});
      if (Object.keys(pv.flowConfig).length || Object.keys(pv.itemFlows).length) return pv;
      if (state.source === 'new') {
        var df = sanitizeFlows({
          flowConfig: isObject(state.data.flowConfig) ? state.data.flowConfig : {},
          itemFlows: isObject(state.data.itemFlows) ? state.data.itemFlows : {}
        });
        if (Object.keys(df.flowConfig).length || Object.keys(df.itemFlows).length) return df;
      }
      return { flowConfig: {}, itemFlows: {} };
    }

    function showsLocalReference() {
      return !!(state.flowLive && state.flowReady && !remoteHasFlows() && hasAnyFlow(referenceFlows()));
    }

    /* 현재 적용 중인 흐름 설정
       · 실시간 모드: flowSettings 실시간 값 (DB가 비어 있을 때만 기존 기기 참고값)
       · 테스트/오프라인: 새 저장소(new)는 data.flowConfig/itemFlows, 미이관은 기기 미리보기 */
    function currentFlows() {
      if (state.flowLive) {
        if (remoteHasFlows()) {
          return {
            flowConfig: isObject(state.remoteFlows.flowConfig) ? state.remoteFlows.flowConfig : {},
            itemFlows: isObject(state.remoteFlows.itemFlows) ? state.remoteFlows.itemFlows : {}
          };
        }
        return referenceFlows();
      }
      if (state.source === 'new') {
        return {
          flowConfig: isObject(state.data.flowConfig) ? state.data.flowConfig : {},
          itemFlows: isObject(state.data.itemFlows) ? state.data.itemFlows : {}
        };
      }
      return state.previewFlows || { flowConfig: {}, itemFlows: {} };
    }

    function flowsStoredOnDevice() {
      if (state.flowLive) return false;
      return state.source !== 'new';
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

    /* 일일 입력 상단 KPI 카드 → 표 헤더 옆 한 줄 요약 (제품 발주표 order-head-summary와 통일) */
    function headSummaryText() {
      var cat = ensureCategory();
      var stats = computeCategoryStats(state.data.catData, state.draftDay, cat, state.date, currentFlows(), state.data.inputData);
      var text = '입력 ' + stats.filled + '/' + stats.itemCount + ' · 생산 ' + fmtInt(stats.total) + '개';
      if (stats.packingCount > 0) {
        /* root-v15: 총 생산 · 총 배분 · 총 로스 · 현재 남음 (이월 포함) */
        text += ' · 배분 ' + fmtInt(stats.distTotal) + ' · 로스 ' + fmtInt(stats.lossTotal) + ' · 남음 ' + ((stats.leftoverTotal > 0 ? '+' : (stats.leftoverTotal < 0 ? '−' : '')) + fmtInt(Math.abs(stats.leftoverTotal)));
      }
      return text;
    }

    function updateHeadSummary() {
      var el = toolbarHost.querySelector('#prod-head-summary');
      var loadingEl = toolbarHost.querySelector('#prod-head-summary-loading');
      if (loadingEl) loadingEl.hidden = !state.loading;
      if (el) {
        el.hidden = !!state.loading;
        el.textContent = headSummaryText();
      }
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
      var flowCtx = currentFlows();
      var siteExtras = siteExtraCategoryList(state.data.catData);
      var extraSet = {};
      siteExtras.forEach(function (x) { if (x && x.category) extraSet[x.category] = true; });
      var cells = cats.map(function (c) {
        var active = c === cat;
        var isExtra = !!extraSet[c];
        var stats = computeCategoryStats(state.data.catData, state.draftDay, c, state.date, flowCtx, state.data.inputData);
        return '<button type="button" class="cat-grid-cell' + (active ? ' is-active' : '') + (isExtra ? ' is-site-extra' : '') + '" role="tab" aria-selected="' + (active ? 'true' : 'false') + '" data-prod-action="category" data-category="' + esc(c) + '" title="' + esc(getCatDisplayLabel(c) + (isExtra ? ' · 미리보기 추가 분류(스케줄 사업장 마스터)' : '') + ' · 입력 품목 ' + stats.filled + ' / ' + stats.itemCount) + '">' +
          '<span class="cat-grid-name">' + esc(getCatDisplayLabel(c)) + '</span>' +
          '<span class="cat-grid-count">' + stats.filled + '</span>' + (isExtra ? '<span class="cat-grid-extra-tag">추가</span>' : '') + '</button>';
      }).join('');
      var fillers = '';
      var fillerCount = catGridFillers(cats.length);
      for (var f = 0; f < fillerCount; f++) fillers += '<span class="cat-grid-filler" aria-hidden="true"></span>';
      var flowPreviewBadge = state.flowLive
        ? '<span class="badge badge-ok flow-sync-badge" title="Firebase 실시간 동기화 — 저장하면 모든 기기에 즉시 반영됩니다">실시간 동기화</span>'
        : ((flowsStoredOnDevice() && hasAnyFlow(flowCtx))
          ? '<span class="badge badge-warn flow-preview-badge" title="미이관 상태에서는 흐름 설정이 이 기기(브라우저)에만 저장됩니다">흐름 · 기기 미리보기</span>'
          : '');

      toolbarHost.innerHTML =
        '<div class="data-card-title prod-table-head">' +
          '<div>' +
            '<div class="prod-title-line">' +
              '<h3 class="prod-table-title">수량 입력 <small>(단위: 개)</small></h3>' +
              '<span class="order-head-summary prod-head-summary" id="prod-head-summary" aria-live="polite"' + (state.loading ? ' hidden' : '') + '>' + esc(headSummaryText()) + '</span>' +
              (state.loading ? '<span class="order-head-summary prod-head-summary" id="prod-head-summary-loading">불러오는 중…</span>' : '') +
              flowPreviewBadge +
            '</div>' +
            '<p>' + (state.source === 'legacy'
              ? '예전 생산일지 저장소에서 불러온 기록입니다.'
              : '현재 분류 · ' + esc(getCatDisplayLabel(cat))) + '</p>' +
          '</div>' +
          '<div class="prod-head-actions">' +
            '<button type="button" class="btn btn-sm" data-prod-action="flow-settings">흐름 설정</button>' +
            '<button type="button" class="btn btn-sm" data-prod-action="edit-items">목록·항목 수정</button>' +
            '<button type="button" class="btn btn-sm" data-prod-action="export-daily-csv">↓ CSV(엑셀)</button>' +
            '<span class="status-badge ' + badgeClass(status.kind) + '"><span class="status-dot ' + dotClass(status.kind) + '"></span>' + esc(status.text) + '</span>' +
          '</div>' +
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
        '<div class="cat-grid-wrap">' +
          '<p class="cat-grid-hint">분류 선택 — 칸을 클릭하면 해당 분류 품목만 표시됩니다</p>' +
          '<div class="cat-grid" role="tablist" aria-label="생산 분류 선택">' + cells + fillers + '</div>' +
          (siteExtras.length
            ? '<p class="hint cat-grid-site-note" data-site-extra-note>미리보기 추가 분류 ' + siteExtras.length + '개 — 스케줄의 <b>매장 · 공장 관리</b>에서 추가된 공장·파트 분류를 함께 보여 줍니다(' + esc(siteExtras.map(function (x) { return x.category; }).join(', ')) + '). 운영 DB 분류 원본은 변경하지 않습니다.</p>'
            : '') +
        '</div>' +
        '<div id="prod-preview-strip" class="preview-strip" hidden></div>';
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
        html += '<div class="banner banner-warn"><span>예전 생산일지 기록을 불러와 보여주고 있어요. 오늘 수량을 입력하고 <strong>[생산일지 저장]</strong>을 한 번 누르면, 예전 기록 전체가 새 저장소로 자동 함께 옮겨집니다.</span></div>';
      }
      if (state.catalogError) {
        html += '<div class="banner banner-warn"><span>제품 마스터를 불러오지 못해 품목이 “미연결”로 표시됩니다. ' + esc(state.catalogError) + '</span></div>';
      }
      if (state.flowError) {
        html += '<div class="banner banner-warn" role="alert"><span>' + esc(state.flowError) + '</span></div>';
      }
      if (showsLocalReference()) {
        html += '<div class="banner banner-warn" data-flow-import-banner><span>아직 실시간 동기화에 저장되지 않은 흐름 설정이 이 기기에 남아 있어 참고용으로 표시합니다. 저장하거나 <strong>이 기기 설정 가져오기</strong>로 전 기기에 반영해 주세요.</span>' +
          '<span class="banner-actions"><button type="button" class="btn btn-sm" data-prod-action="flow-import-local">이 기기 설정 가져오기</button></span></div>';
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

    function productCellInner(name) {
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
      return '<button type="button" class="product-link' + (linked ? '' : ' is-unlinked') + '" data-prod-action="product" data-name="' + esc(name) + '" title="' + (linked ? '제품 마스터 정보 보기' : '제품 마스터 미연결 · 유사 후보 보기') + '">' + esc(name) + '</button>' + linkBadge + salesHint + priceTag;
    }

    function memoCellHtml(cat, name, readOnly) {
      var memoKey = cat + '__' + name;
      var memoText = typeof state.draftMemos[memoKey] === 'string' ? state.draftMemos[memoKey].trim() : '';
      return '<td><button type="button" class="memo-btn' + (memoText ? ' has-memo' : '') + '" data-prod-action="memo" data-name="' + esc(name) + '"' + (readOnly ? ' disabled' : '') + ' title="' + esc(memoText || '메모 입력') + '">' +
        (memoText ? '<span class="memo-dot"></span>메모' : '메모') + '</button></td>';
    }

    /* 일반(direct) 표 — 기존과 동일한 지점별 수량 입력 표 (하단 표시 합계 행 없음) */
    function renderDirectTableHtml(cat, names, cols, readOnly) {
      var head = '<tr><th class="col-name">제품</th>' +
        cols.map(function (col, idx) { return '<th data-prod-col-head="' + idx + '">' + esc(col) + '</th>'; }).join('') +
        '<th>합계</th><th>메모</th></tr>';

      var body = '';
      names.forEach(function (name) {
        var rowTotal = 0;
        var tds = '';
        cols.forEach(function (col, idx) {
          var v = getCell(state.draftDay, cat, name, col);
          rowTotal += v;
          var dirty = v !== getCell(state.baselineDay, cat, name, col);
          tds += '<td><input type="number" class="qty-input' + (dirty ? ' is-dirty' : '') + '" min="0" max="' + MAX_QTY + '" step="1" inputmode="numeric" placeholder="0"' +
            ' value="' + (v > 0 ? v : '') + '" data-prod-input data-cat="' + esc(cat) + '" data-name="' + esc(name) + '" data-col-idx="' + idx + '"' +
            ' aria-label="' + esc(name + ' ' + col + ' 수량') + '"' + (readOnly ? ' disabled' : '') + '></td>';
        });
        body += '<tr data-prod-row data-name="' + esc(name) + '">' +
          '<th scope="row" class="col-name">' + productCellInner(name) + '</th>' + tds +
          '<td class="is-total' + (rowTotal === 0 ? ' is-zero' : '') + '" data-prod-row-total>' + (rowTotal > 0 ? fmtInt(rowTotal) : '–') + '</td>' +
          memoCellHtml(cat, name, readOnly) +
        '</tr>';
      });

      return '<div class="table-scroll" data-prod-scroll>' +
          '<table class="data-table production-table">' +
            '<thead>' + head + '</thead>' +
            '<tbody>' + body + '</tbody>' +
          '</table>' +
        '</div>';
    }

    /* 포장실 경유(packing) 단계별 표 바로 위 접이식 입력 도움말 (기본 접힘, 일반 표에는 미표시) — root-v15: 만든 곳·포장한 곳·보낸 곳·버린 수량(로스) */
    function flowHelpHtml() {
      return '<details class="flow-help">' +
        '<summary class="flow-help-summary">입력 도움말 — 왼쪽에서 오른쪽으로 4칸만 순서대로 적어 주세요</summary>' +
        '<div class="flow-help-body">' +
          '<ul class="flow-help-steps">' +
            '<li class="flow-help-step is-prod"><b>① 만든 곳 <span>(생산)</span></b><span class="flow-help-desc">오늘 실제로 구운 · 만든 곳 칸에 입력</span></li>' +
            '<li class="flow-help-step is-pack"><b>② 포장한 곳 <span>(포장)</span></b><span class="flow-help-desc">모이는 포장실(<code class="flow-help-code">도안포장실</code> · <code class="flow-help-code">둔곡포장실</code>) 수량 입력 — 두 곳을 같이 쓰면 각각 입력</span></li>' +
            '<li class="flow-help-step is-dist"><b>③ 보낸 곳 <span>(배분)</span></b><span class="flow-help-desc">포장을 마치고 각 매장으로 보낸 수량 입력</span></li>' +
            '<li class="flow-help-step is-loss"><b>④ 버린 수량 <span>(로스)</span></b><span class="flow-help-desc">깨짐 · 불량 · 시식으로 버린 수량 입력 (없으면 빈칸 = 0)</span></li>' +
          '</ul>' +
          '<p class="flow-help-formula"><b>남은 수량 = 어제 남은 수량(이월) + 오늘 생산 − 오늘 보낸 수량(배분) − 오늘 버린 수량(로스)</b></p>' +
          '<div class="flow-help-badges">' +
            '<div class="flow-help-badges-title"><b>남은 수량</b> 배지 확인</div>' +
            '<ul>' +
              '<li><span class="flow-badge is-ok">완료</span><span class="flow-help-desc">남은 수량 0 (정상)</span></li>' +
              '<li><span class="flow-badge is-warn">+N 남음</span><span class="flow-help-desc">N개가 포장실에 남아 아직 안 보냄 (다음 날 이월)</span></li>' +
              '<li><span class="flow-badge is-danger">−N 확인 필요</span><span class="flow-help-desc">보낸 수량 · 로스가 이월 + 생산보다 많음 (숫자 확인)</span></li>' +
            '</ul>' +
          '</div>' +
        '</div>' +
      '</details>';
    }

    /* 포장실 경유(packing) 표 — 이월 | ① 만든 곳(생산) → ② 포장한 곳(포장, 복수) → ③ 보낸 곳(배분) → ④ 버린 수량(로스) | 생산 합계 · 배분 합계 · 남은 수량 (root-v15) */
    function renderPackingTableHtml(cat, group, readOnly) {
      var flow = group.flow;
      var colDefs = [];
      var lastKind = '';
      flowColKeys(flow).forEach(function (key) {
        var kind = flowColKind(key);
        var first = kind !== lastKind;
        lastKind = kind;
        colDefs.push({ key: key, kind: kind, label: flowColLabel(key), aria: flowColAria(key), first: first });
      });
      var prodCount = colDefs.filter(function (c) { return c.kind === 'prod'; }).length;
      var packCount = colDefs.filter(function (c) { return c.kind === 'pack'; }).length;
      var distCount = colDefs.filter(function (c) { return c.kind === 'dist'; }).length;

      var groupHead =
        '<tr class="flow-group-row">' +
          '<th rowspan="2" class="col-name">제품</th>' +
          '<th rowspan="2" class="flow-prev-head flow-group-start" title="어제까지 남은 수량 (이월) — 이전 기록에서 자동 계산 · 읽기 전용">이월</th>' +
          (prodCount ? '<th colspan="' + prodCount + '" class="flow-group-head is-prod flow-group-start">① 만든 곳 (생산)</th>' : '') +
          (packCount ? '<th colspan="' + packCount + '" class="flow-group-head is-pack flow-group-start">② 포장한 곳 (포장)</th>' : '') +
          (distCount ? '<th colspan="' + distCount + '" class="flow-group-head is-dist flow-group-start">③ 보낸 곳 (배분)</th>' : '') +
          '<th rowspan="2" class="flow-group-head is-loss flow-group-start flow-loss-head" title="깨짐 · 불량 · 시식으로 버린 수량 (없으면 빈칸 = 0)">④ 버린 수량<small>로스(폐기)</small></th>' +
          '<th rowspan="2" class="flow-sum-head flow-group-start">생산 합계</th>' +
          '<th rowspan="2" class="flow-sum-head">배분 합계</th>' +
          '<th rowspan="2" class="flow-sum-head flow-left-head">남은 수량</th>' +
          '<th rowspan="2" class="flow-memo-head">메모</th>' +
        '</tr>';
      var colHead = '<tr class="flow-col-row">' + colDefs.map(function (c) {
        return '<th class="flow-col-head is-' + c.kind + (c.first ? ' flow-group-start' : '') + '" title="' + esc(c.aria) + '">' + esc(c.label) + '</th>';
      }).join('') + '</tr>';

      var flowCtx = currentFlows();
      var itemFlows = isObject(flowCtx.itemFlows) ? flowCtx.itemFlows : {};
      var legacyForGroup = 0;
      var sum = { prev: 0, prod: 0, pack: 0, dist: 0, loss: 0, left: 0 };
      var body = '';
      group.items.forEach(function (name) {
        var prev = computePrevLeftover(state.data.inputData, cat, name, state.date, flow);
        var t = computeFlowTotals(state.draftDay, cat, name, flow, prev);
        legacyForGroup += legacyColsSum(state.draftDay, cat, name, colsForCat(cat));
        sum.prev += prev; sum.prod += t.prodTotal; sum.pack += t.packTotal; sum.dist += t.distTotal; sum.loss += t.lossTotal; sum.left += t.leftover;
        var isOverride = isObject(itemFlows[cat + '__' + name]);
        var tds = '';
        colDefs.forEach(function (c) {
          var v = getCell(state.draftDay, cat, name, c.key);
          var dirty = v !== getCell(state.baselineDay, cat, name, c.key);
          tds += '<td class="flow-cell is-' + c.kind + (c.first ? ' flow-group-start' : '') + '">' +
            '<input type="number" class="qty-input' + (dirty ? ' is-dirty' : '') + '" min="0" max="' + MAX_QTY + '" step="1" inputmode="numeric" placeholder="0"' +
            ' value="' + (v > 0 ? v : '') + '" data-prod-input data-flow-col="' + esc(c.key) + '" data-cat="' + esc(cat) + '" data-name="' + esc(name) + '"' +
            ' aria-label="' + esc(name + ' ' + c.aria + ' 수량') + '"' + (readOnly ? ' disabled' : '') + '></td>';
        });
        var lossVal = getCell(state.draftDay, cat, name, 'loss');
        var lossDirty = lossVal !== getCell(state.baselineDay, cat, name, 'loss');
        var lossTd = '<td class="flow-cell is-loss flow-group-start">' +
          '<input type="number" class="qty-input' + (lossDirty ? ' is-dirty' : '') + '" min="0" max="' + MAX_QTY + '" step="1" inputmode="numeric" placeholder="0"' +
          ' value="' + (lossVal > 0 ? lossVal : '') + '" data-prod-input data-flow-col="loss" data-cat="' + esc(cat) + '" data-name="' + esc(name) + '"' +
          ' aria-label="' + esc(name + ' 로스(폐기) 수량') + '"' + (readOnly ? ' disabled' : '') + '></td>';
        var left = flowLeftoverInfo(t);
        var leftHtml = left.kind === 'empty'
          ? '<span class="is-zero">–</span>'
          : '<span class="flow-badge is-' + left.kind + '" title="' + esc(left.title) + '">' + esc(left.text) + '</span>';
        var prevHtml = '<span class="flow-prev-val' + (prev === 0 ? ' is-zero' : (prev > 0 ? ' is-pos' : ' is-neg')) + '">' + esc(flowPrevText(prev)) + '</span>';
        body += '<tr data-prod-row data-flow-mode="packing" data-name="' + esc(name) + '" data-prev-leftover="' + prev + '">' +
          '<th scope="row" class="col-name">' + productCellInner(name) +
            (isOverride ? '<span class="flow-badge is-override" title="이 품목만 다른 흐름으로 설정됨">품목 예외</span>' : '') +
          '</th>' +
          '<td class="flow-prev-cell flow-group-start" data-prod-prev="' + prev + '">' + prevHtml + '</td>' +
          tds + lossTd +
          '<td class="is-total flow-sum-cell flow-group-start' + (t.prodTotal === 0 ? ' is-zero' : '') + '" data-prod-prod-total>' + (t.prodTotal > 0 ? fmtInt(t.prodTotal) : '–') + '</td>' +
          '<td class="is-total flow-sum-cell' + (t.distTotal === 0 ? ' is-zero' : '') + '" data-prod-dist-total>' + (t.distTotal > 0 ? fmtInt(t.distTotal) : '–') + '</td>' +
          '<td class="flow-left-cell" data-prod-leftover>' + leftHtml + '</td>' +
          memoCellHtml(cat, name, readOnly) +
        '</tr>';
      });

      var sumLeft = flowLeftoverFromTotals(sum.prod, sum.dist, sum.prev, sum.loss);
      var sumLeftHtml = sumLeft.kind === 'empty'
        ? '<span class="is-zero">–</span>'
        : '<span class="flow-badge is-' + sumLeft.kind + '">' + esc(sumLeft.text) + '</span>';
      var strip = '<div class="flow-strip" data-flow-signature="' + esc(group.sig) + '">' +
        '<span class="flow-badge is-pack">포장실 경유</span>' +
        '<span class="flow-step"><b>① 만든 곳(생산)</b> ' + esc(flow.producers.join(' · ')) + '</span>' +
        '<span class="flow-arrow" aria-hidden="true">→</span>' +
        '<span class="flow-step"><b>② 포장한 곳(포장)</b> ' + esc(flow.packers.join(' · ')) + '</span>' +
        '<span class="flow-arrow" aria-hidden="true">→</span>' +
        '<span class="flow-step"><b>③ 보낸 곳(배분)</b> ' + esc(flow.distributors.join(' · ')) + '</span>' +
        '<span class="flow-arrow" aria-hidden="true">→</span>' +
        '<span class="flow-step"><b>④ 버린 수량(로스)</b> 표에서 입력</span>' +
        '<span class="flow-strip-note">남은 수량 = 이월 + 오늘 생산 − 오늘 배분 − 오늘 로스</span>' +
        (legacyForGroup > 0 ? '<span class="flow-strip-note">이전 방식 입력 ' + fmtInt(legacyForGroup) + '개는 집계·결산에 함께 반영</span>' : '') +
        (state.flowLive
          ? '<span class="flow-strip-note flow-sync-note">흐름 설정 · 실시간 동기화 (전 기기 반영)</span>'
          : (flowsStoredOnDevice() ? '<span class="flow-strip-note flow-preview-note">흐름 설정 · 이 기기 미리보기</span>' : '')) +
      '</div>' +
      '<div class="flow-totals" data-flow-totals role="group" aria-label="이 분류 합계">' +
        '<span class="flow-total-item"><small>이월</small><b>' + esc(flowPrevText(sum.prev)) + '</b></span>' +
        '<span class="flow-total-item"><small>총 생산</small><b>' + fmtInt(sum.prod) + '</b></span>' +
        '<span class="flow-total-item"><small>총 포장</small><b>' + fmtInt(sum.pack) + '</b></span>' +
        '<span class="flow-total-item"><small>총 배분</small><b>' + fmtInt(sum.dist) + '</b></span>' +
        '<span class="flow-total-item"><small>총 로스</small><b>' + fmtInt(sum.loss) + '</b></span>' +
        '<span class="flow-total-item is-left"><small>현재 남음</small>' + sumLeftHtml + '</span>' +
      '</div>';

      return '<div class="flow-block">' + strip +
        '<div class="table-scroll" data-prod-scroll>' +
          '<table class="data-table production-table flow-table">' +
            '<thead>' + groupHead + colHead + '</thead>' +
            '<tbody>' + body + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';
    }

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
        tableHost.innerHTML = isSiteExtraCategory(state.data.catData, cat)
          ? '<div class="empty" data-site-extra-empty>스케줄의 <b>매장 · 공장 관리</b>에서 추가된 공장·파트 분류입니다. 미리보기에는 아직 등록된 품목이 없습니다. (운영 DB의 생산일지 분류 원본은 변경되지 않습니다.)</div>'
          : '<div class="empty">이 분류에 등록된 품목이 없습니다. 기존 운영 포털의 ‘목록·항목 수정’에서 품목을 추가할 수 있습니다.</div>';
        return;
      }
      if (!visible.length) {
        tableHost.innerHTML = '<div class="empty">검색 결과가 없습니다. 검색어를 지워보세요.</div>';
        return;
      }

      /* 흐름 유형에 따라 일반 표 · 포장실 경유 3단계 표(같은 흐름끼리 묶어서)로 나눠 그린다 */
      var flowCtx = currentFlows();
      var directNames = [];
      var packingGroups = [];
      visible.forEach(function (name) {
        var flow = resolveFlow(flowCtx, cat, name);
        if (flow.mode === 'packing') {
          var sig = flowSignature(flow);
          var g = null;
          for (var gi = 0; gi < packingGroups.length; gi++) {
            if (packingGroups[gi].sig === sig) { g = packingGroups[gi]; break; }
          }
          if (!g) { g = { sig: sig, flow: flow, items: [] }; packingGroups.push(g); }
          g.items.push(name);
        } else {
          directNames.push(name);
        }
      });

      var html = '';
      var mixed = packingGroups.length > 0 && directNames.length > 0;
      if (packingGroups.length) html += flowHelpHtml();
      packingGroups.forEach(function (g) {
        html += renderPackingTableHtml(cat, g, readOnly);
      });
      if (directNames.length) {
        html += (mixed ? '<div class="flow-strip is-direct"><span class="flow-badge is-direct">일반</span><span class="flow-step">지점별 수량을 바로 입력합니다.</span></div>' : '') +
          renderDirectTableHtml(cat, directNames, cols, readOnly);
      }
      tableHost.innerHTML = html;
    }

    function renderFoot() {
      footHost.innerHTML =
        '<span>저장하면 이 날짜의 수량 · 메모 · 기록 1건 · 누적 저장 횟수가 함께 저장됩니다. 전체 저장 기록은 <strong>저장 기록</strong> 탭에서 볼 수 있습니다.</span>' +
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

    /* ---------- 누적 집계 · 결산 · 저장 기록 탭 ---------- */

    function aggInputData() {
      if (state.source === 'legacy') {
        return (state.legacyFull && isObject(state.legacyFull.inputData)) ? state.legacyFull.inputData : {};
      }
      return isObject(state.data.inputData) ? state.data.inputData : {};
    }

    function aggPending() {
      return state.source === 'legacy' && !state.legacyFull;
    }

    function ensureLegacyFull() {
      if (state.source !== 'legacy' || state.legacyFull || state.legacyFullLoading) return;
      state.legacyFullLoading = true;
      state.legacyFullError = '';
      fetchJson(LEGACY_FULL_URL).then(function (full) {
        if (state.destroyed) return;
        state.legacyFullLoading = false;
        state.legacyFull = isObject(full) ? full : {};
        state.dataRev = (state.dataRev || 0) + 1;
        if (state.tab === 'accum' || state.tab === 'settle') renderAll();
      }).catch(function (err) {
        if (state.destroyed) return;
        state.legacyFullLoading = false;
        state.legacyFullError = '전체 생산 기록(예전 생산일지 저장소)을 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
        if (state.tab === 'accum' || state.tab === 'settle') renderAll();
      });
    }

    function currentPeriod(cfg) {
      return resolvePeriod(cfg.preset, {
        today: util.todayKST(),
        inputData: aggInputData(),
        from: cfg.customFrom,
        to: cfg.customTo
      });
    }

    /* 집계 결과 메모 (검색어 입력·탭 재렌더링마다 전체 기간을 다시 계산하지 않도록) */
    function accumResultFor(period) {
      var f = currentFlows();
      var flowSig = JSON.stringify(f.flowConfig || {}) + JSON.stringify(f.itemFlows || {});
      var key = [state.source, state.dataRev || 0, period.from, period.to, state.accum.category, flowSig].join('|');
      if (state.accumMemo && state.accumMemo.key === key) return state.accumMemo.result;
      var result = computeAccum({
        inputData: aggInputData(),
        catData: state.data.catData,
        from: period.from, to: period.to,
        category: state.accum.category,
        flowConfig: f.flowConfig,
        itemFlows: f.itemFlows
      });
      state.accumMemo = { key: key, result: result };
      return result;
    }

    function settleResultFor(period) {
      var f = currentFlows();
      var flowSig = JSON.stringify(f.flowConfig || {}) + JSON.stringify(f.itemFlows || {});
      var key = [state.source, state.dataRev || 0, period.from, period.to, state.settle.category, flowSig].join('|');
      if (state.settleMemo && state.settleMemo.key === key) return state.settleMemo.result;
      var result = computeSettlement({
        inputData: aggInputData(),
        catData: state.data.catData,
        prices: state.data.prices,
        from: period.from, to: period.to,
        category: state.settle.category,
        flowConfig: f.flowConfig,
        itemFlows: f.itemFlows
      });
      state.settleMemo = { key: key, result: result };
      return result;
    }

    function setPreset(prefix, preset) {
      if (!preset) return;
      var cfg = prefix === 'accum' ? state.accum : state.settle;
      if (preset === 'custom' && cfg.preset !== 'custom') {
        var prev = currentPeriod(cfg);
        cfg.customFrom = (prev && !prev.invalid && prev.from) ? prev.from : (cfg.customFrom || '');
        cfg.customTo = (prev && !prev.invalid && prev.to) ? prev.to : (cfg.customTo || '');
      }
      cfg.preset = preset;
      if (prefix === 'accum') renderAccumTab(); else renderSettleTab();
    }

    function toggleSort(prefix, key) {
      if (!key) return;
      var cfg = prefix === 'accum' ? state.accum : state.settle;
      if (cfg.sort && cfg.sort.key === key) cfg.sort.dir = cfg.sort.dir < 0 ? 1 : -1;
      else cfg.sort = { key: key, dir: (key === 'cat' || key === 'name') ? 1 : -1 };
      if (prefix === 'accum') renderAccumResults(); else renderSettleResults();
    }

    function catSelectHtml(selected) {
      var cats = getCategories(state.data.catData, aggInputData());
      var opts = '<option value="">전체 분류</option>';
      cats.forEach(function (c) {
        opts += '<option value="' + esc(c) + '"' + (selected === c ? ' selected' : '') + '>' + esc(getCatDisplayLabel(c)) + '</option>';
      });
      return opts;
    }

    function periodBarHtml(prefix, cfg, period) {
      var custom = cfg.preset === 'custom';
      var pills = PERIOD_PRESETS.map(function (p) {
        return '<button type="button" class="pill' + (cfg.preset === p.key ? ' is-active' : '') + '" data-prod-action="' + prefix + '-preset" data-preset="' + p.key + '">' + esc(p.label) + '</button>';
      }).join('');
      var rangeText = '기간 없음';
      if (period.invalid) rangeText = '기간 확인 필요';
      else if (period.from && period.to) {
        rangeText = (period.from === period.to ? period.from : period.from + ' ~ ' + period.to) +
          ' · ' + daysBetweenInclusive(period.from, period.to) + '일';
      }
      return '<div class="prod-bar-row">' +
          '<div class="pill-group" role="group" aria-label="기간 선택">' + pills + '</div>' +
          (custom
            ? '<div class="prod-custom-range">' +
                '<input type="date" class="date-input" data-prod-' + prefix + '-from value="' + esc(cfg.customFrom || '') + '" aria-label="시작일">' +
                '<span class="date-sep">~</span>' +
                '<input type="date" class="date-input" data-prod-' + prefix + '-to value="' + esc(cfg.customTo || '') + '" aria-label="종료일">' +
              '</div>'
            : '') +
          '<span class="prod-period-label">' + esc(rangeText) + '</span>' +
        '</div>' +
        (period.invalid ? '<p class="prod-inline-warn" role="alert">' + esc(period.invalid) + '</p>' : '');
    }

    function storeCardsHtml(opts) {
      var o = opts || {};
      return '<div class="prod-store-cards">' + COLS.map(function (col) {
        var q = Number(o.qty && o.qty[col]) || 0;
        var a = Number(o.amount && o.amount[col]) || 0;
        var big, small;
        if (o.mode === 'amount') {
          big = fmtWon(a);
          small = fmtInt(q) + '개' + (o.grandAmount > 0 ? (' · ' + shareText(a, o.grandAmount)) : '');
        } else {
          big = fmtInt(q) + ' 개';
          small = '총합의 ' + shareText(q, o.grandQty);
        }
        return '<div class="prod-store-card' + (col === '포장실' ? ' is-pack' : '') + '">' +
          '<span class="prod-store-name">' + esc(STORE_SHORT[col] || col) + '</span>' +
          '<strong class="prod-store-value' + (o.mode === 'amount' ? ' is-amount' : '') + '">' + esc(big) + '</strong>' +
          '<span class="prod-store-sub">' + esc(small) + '</span>' +
        '</div>';
      }).join('') + '</div>';
    }

    /* --- 누적 집계 --- */

    function renderAccumTab() {
      var cfg = state.accum;
      var period = currentPeriod(cfg);
      accumBarHost.innerHTML =
        '<div class="prod-bar card">' +
          periodBarHtml('accum', cfg, period) +
          '<div class="prod-bar-row">' +
            '<label class="prod-filter-field"><span>분류</span><select class="prod-select" data-prod-accum-category aria-label="분류 필터">' + catSelectHtml(cfg.category) + '</select></label>' +
            '<label class="search-box"><span class="sr-only">품목 검색</span><input type="search" class="search-input" data-prod-accum-search placeholder="품목 검색" value="' + esc(cfg.search) + '" autocomplete="off"></label>' +
            '<span class="prod-bar-hint">기존 누적 집계와 같은 기준 · 지점 7개 열(둔산 · 갤러리아 · 도안 · 유성 · 건양대 · 둔곡 · 포장실) 합산</span>' +
          '</div>' +
        '</div>';
      renderAccumResults(period);
    }

    function accumSortHead(key, label, cls) {
      var sort = state.accum.sort || {};
      var active = sort.key === key;
      var arrow = active ? (sort.dir < 0 ? ' ↓' : ' ↑') : '';
      return '<th class="' + cls + '"><button type="button" class="prod-sort-btn' + (active ? ' is-active' : '') + '" data-prod-action="accum-sort" data-key="' + esc(key) + '" title="클릭하면 정렬">' + esc(label) + arrow + '</button></th>';
    }

    function renderAccumResults(period) {
      period = period || currentPeriod(state.accum);
      var cfg = state.accum;
      if (state.loading) {
        accumKpiHost.innerHTML = '';
        accumStoresHost.innerHTML = '';
        accumSubHost.textContent = '';
        accumTableHost.innerHTML = '<div class="loading-state">생산일지를 불러오는 중입니다…</div>';
        return;
      }
      if (aggPending()) {
        accumKpiHost.innerHTML = '';
        accumStoresHost.innerHTML = '';
        accumSubHost.textContent = state.legacyFullError ? '' : '불러오는 중…';
        accumTableHost.innerHTML = state.legacyFullError
          ? '<div class="empty is-error">' + esc(state.legacyFullError) + '</div>'
          : '<div class="loading-state">전체 생산 기록을 불러오는 중입니다…</div>';
        return;
      }
      if (period.invalid) {
        accumKpiHost.innerHTML = '';
        accumStoresHost.innerHTML = '';
        accumSubHost.textContent = '';
        accumTableHost.innerHTML = '<div class="empty">' + esc(period.invalid) + '</div>';
        return;
      }
      var result = accumResultFor(period);
      var scopeLabel = cfg.category ? getCatDisplayLabel(cfg.category) : '전체 분류';
      var hasPacking = !!result.hasPacking;

      accumKpiHost.innerHTML =
        '<article class="kpi-card">' +
          '<p class="kpi-label">집계 일수</p>' +
          '<p class="kpi-value">' + fmtInt(result.activeDays) + '<small> 일</small></p>' +
          '<p class="kpi-sub">기간 내 입력 날짜 ' + fmtInt(result.dateCount) + '일 · 수량 입력 기준</p>' +
        '</article>' +
        '<article class="kpi-card">' +
          '<p class="kpi-label">총 생산 합계</p>' +
          '<p class="kpi-value">' + fmtInt(result.total) + '<small> 개</small></p>' +
          '<p class="kpi-sub">' + esc(scopeLabel) + (hasPacking
            ? ' · 생산 열만 집계 · 총 배분 ' + fmtInt(result.distTotal) + ' · 총 로스 ' + fmtInt(result.lossTotal || 0) + ' · 현재 남음 ' + ((result.leftoverTotal > 0 ? '+' : (result.leftoverTotal < 0 ? '−' : '')) + fmtInt(Math.abs(result.leftoverTotal)))
            : ' · 지점·포장실 7개 열 합계') + '</p>' +
        '</article>' +
        '<article class="kpi-card">' +
          '<p class="kpi-label">집계 품목 수</p>' +
          '<p class="kpi-value">' + fmtInt(result.itemCount) + '<small> 개</small></p>' +
          '<p class="kpi-sub">수량 1개 이상 · ' + esc(scopeLabel) + '</p>' +
        '</article>';

      accumStoresHost.innerHTML = result.itemCount
        ? '<div class="prod-section-head"><h3>지점별 · 포장실별 합계</h3>' +
            (hasPacking ? '<p class="hint">포장실 경유 품목은 그 지점으로 배분된 수량(+ 기존 입력) 기준입니다.</p>' : '') +
          '</div>' +
          storeCardsHtml({ mode: 'qty', qty: result.storeTotals, grandQty: result.total })
        : '';

      var q = String(cfg.search || '').trim().toLowerCase();
      var rows = result.rows.filter(function (r) {
        if (!q) return true;
        return String(r.name).toLowerCase().indexOf(q) >= 0 || String(r.catLabel).toLowerCase().indexOf(q) >= 0;
      });
      var sorted = sortAccumRows(rows, cfg.sort);
      var visStore = {};
      COLS.forEach(function (c) { visStore[c] = 0; });
      var visTotal = 0, visDist = 0, visLoss = 0, visLeft = 0;
      var body = sorted.map(function (r) {
        var cells = r.values.map(function (v, ci) {
          visStore[COLS[ci]] += v;
          return '<td class="num-cell' + (v === 0 ? ' is-zero' : '') + '">' + (v > 0 ? fmtInt(v) : '–') + '</td>';
        }).join('');
        visTotal += r.total;
        var extra = '';
        if (hasPacking) {
          var isPack = r.flow === 'packing';
          visDist += r.distTotal || 0;
          visLoss += r.lossTotal || 0;
          visLeft += r.leftover || 0;
          extra = '<td class="num-cell' + ((r.distTotal || 0) === 0 ? ' is-zero' : '') + '">' + ((r.distTotal || 0) > 0 ? fmtInt(r.distTotal) : '–') + '</td>' +
            '<td class="num-cell' + ((r.lossTotal || 0) === 0 ? ' is-zero' : '') + '">' + ((r.lossTotal || 0) > 0 ? fmtInt(r.lossTotal) : '–') + '</td>' +
            '<td class="num-cell flow-left-cell' + (isPack ? '' : ' is-zero') + '">' + (isPack ? flowLeftoverFromTotals(r.total - (r.legacyTotal || 0), r.distTotal - (r.legacyTotal || 0), 0, r.lossTotal || 0).text : '–') + '</td>';
        }
        return '<tr>' +
          '<td class="cat-cell">' + esc(r.catLabel) + '</td>' +
          '<td class="item-cell">' + esc(r.name) + (r.flow === 'packing' ? ' <span class="flow-badge is-pack">포장실 경유</span>' : '') + '</td>' + cells + extra +
          '<td class="num-cell is-total">' + fmtInt(r.total) + '</td>' +
        '</tr>';
      }).join('');
      var footCells = COLS.map(function (c) {
        return '<td class="num-cell">' + (visStore[c] > 0 ? fmtInt(visStore[c]) : '–') + '</td>';
      }).join('');

      accumSubHost.textContent = period.from + ' ~ ' + period.to + ' · ' + scopeLabel + ' · 품목 ' + fmtInt(result.itemCount) + '개' +
        (q ? (' · ‘' + cfg.search.trim() + '’ 검색 결과 ' + fmtInt(rows.length) + '개') : '') +
        (state.source === 'legacy' ? ' · 예전 생산일지 저장소 기준' : '');

      if (!result.itemCount) {
        accumTableHost.innerHTML = '<div class="empty">선택한 기간에 입력된 수량이 없습니다. 기간이나 분류를 바꿔보세요.</div>';
        return;
      }
      if (!sorted.length) {
        accumTableHost.innerHTML = '<div class="empty">검색 결과가 없습니다. 검색어를 지워보세요.</div>';
        return;
      }

      accumTableHost.innerHTML =
        '<div class="table-scroll">' +
          '<table class="data-table prod-agg-table prod-accum-table">' +
            '<thead><tr>' +
              accumSortHead('cat', '분류', 'text-head') +
              accumSortHead('name', '품목', 'text-head') +
              COLS.map(function (c) { return accumSortHead('col:' + c, STORE_SHORT[c] || c, 'num-head'); }).join('') +
              (hasPacking
                ? accumSortHead('dist', '배분 합계', 'num-head') + accumSortHead('loss', '로스', 'num-head') + accumSortHead('leftover', '잔여', 'num-head')
                : '') +
              accumSortHead('total', hasPacking ? '생산 합계' : '합계', 'num-head') +
            '</tr></thead>' +
            '<tbody>' + body + '</tbody>' +
            '<tfoot><tr>' +
              '<td class="cat-cell">' + (q ? '검색 합계' : '전체 합계') + '</td><td class="item-cell">' + fmtInt(sorted.length) + '개 품목</td>' +
              footCells +
              (hasPacking
                ? '<td class="num-cell">' + (visDist > 0 ? fmtInt(visDist) : '–') + '</td>' +
                  '<td class="num-cell">' + (visLoss > 0 ? fmtInt(visLoss) : '–') + '</td>' +
                  '<td class="num-cell">' + (visLeft !== 0 ? (visLeft > 0 ? '+' : '−') + fmtInt(Math.abs(visLeft)) : '–') + '</td>'
                : '') +
              '<td class="num-cell is-total">' + fmtInt(visTotal) + '</td>' +
            '</tr></tfoot>' +
          '</table>' +
        '</div>';
    }

    /* --- 결산 --- */

    function renderSettleTab() {
      var cfg = state.settle;
      var period = currentPeriod(cfg);
      settleBarHost.innerHTML =
        '<div class="prod-bar card">' +
          periodBarHtml('settle', cfg, period) +
          '<div class="prod-bar-row">' +
            '<label class="prod-filter-field"><span>분류</span><select class="prod-select" data-prod-settle-category aria-label="분류 필터">' + catSelectHtml(cfg.category) + '</select></label>' +
            '<span class="prod-bar-hint">판매가(prices) 기준 단가 × 수량 = 예상 금액 · 판매가가 없는 품목은 수량만 포함하고 금액은 0원 처리</span>' +
          '</div>' +
        '</div>';
      renderSettleResults(period);
    }

    function settleSortHead(key, label, cls) {
      var sort = state.settle.sort || {};
      var active = sort.key === key;
      var arrow = active ? (sort.dir < 0 ? ' ↓' : ' ↑') : '';
      return '<th class="' + cls + '"><button type="button" class="prod-sort-btn' + (active ? ' is-active' : '') + '" data-prod-action="settle-sort" data-key="' + esc(key) + '" title="클릭하면 정렬">' + esc(label) + arrow + '</button></th>';
    }

    function renderSettleResults(period) {
      period = period || currentPeriod(state.settle);
      var cfg = state.settle;
      if (state.loading) {
        settleKpiHost.innerHTML = '';
        settleStoresHost.innerHTML = '';
        settleCatSubHost.textContent = '';
        settleItemSubHost.textContent = '';
        settleCatsHost.innerHTML = '<div class="loading-state">생산일지를 불러오는 중입니다…</div>';
        settleItemsHost.innerHTML = '';
        return;
      }
      if (aggPending()) {
        settleKpiHost.innerHTML = '';
        settleStoresHost.innerHTML = '';
        settleCatSubHost.textContent = state.legacyFullError ? '' : '불러오는 중…';
        settleItemSubHost.textContent = '';
        settleCatsHost.innerHTML = state.legacyFullError
          ? '<div class="empty is-error">' + esc(state.legacyFullError) + '</div>'
          : '<div class="loading-state">전체 생산 기록을 불러오는 중입니다…</div>';
        settleItemsHost.innerHTML = '';
        return;
      }
      if (period.invalid) {
        settleKpiHost.innerHTML = '';
        settleStoresHost.innerHTML = '';
        settleCatSubHost.textContent = '';
        settleItemSubHost.textContent = '';
        settleCatsHost.innerHTML = '<div class="empty">' + esc(period.invalid) + '</div>';
        settleItemsHost.innerHTML = '';
        return;
      }
      var result = settleResultFor(period);
      var scopeLabel = cfg.category ? getCatDisplayLabel(cfg.category) : '전체 분류';
      var hasPacking = !!result.hasPacking;

      settleKpiHost.innerHTML =
        '<article class="kpi-card">' +
          '<p class="kpi-label">총 예상 금액</p>' +
          '<p class="kpi-value is-amount" title="' + esc(fmtWon(result.totalAmount)) + '">' + esc(fmtWon(result.totalAmount)) + '</p>' +
          '<p class="kpi-sub">단가 × 수량 · ' + esc(scopeLabel) + ' · 품목 ' + fmtInt(result.rows.length) + '개' + (hasPacking ? ' · 포장실 경유는 생산 기준' : '') + '</p>' +
        '</article>' +
        '<article class="kpi-card">' +
          '<p class="kpi-label">총 수량</p>' +
          '<p class="kpi-value">' + fmtInt(result.totalQty) + '<small> 개</small></p>' +
          '<p class="kpi-sub">' + (hasPacking
            ? '생산 기준 합계 (단가 없음 포함) · 총 배분 ' + fmtInt(result.distTotalQty) + ' · 총 로스 ' + fmtInt(result.lossTotalQty || 0) + ' · 현재 남음 ' + ((result.leftoverQty > 0 ? '+' : (result.leftoverQty < 0 ? '−' : '')) + fmtInt(Math.abs(result.leftoverQty)))
            : '지점·포장실 입력 열 합계 (단가 없음 품목 포함)') + '</p>' +
        '</article>' +
        '<article class="kpi-card">' +
          '<p class="kpi-label">단가 미등록 품목</p>' +
          '<p class="kpi-value">' + fmtInt(result.noPriceCount) + '<small> 개</small></p>' +
          '<p class="kpi-sub">' + (result.noPriceCount ? ('금액 0원 처리 · 수량 ' + fmtInt(result.noPriceQty) + '개는 합계에 포함') : '모든 품목에 판매가가 등록되어 있습니다') + '</p>' +
        '</article>';

      settleStoresHost.innerHTML = result.totalQty > 0
        ? '<div class="prod-section-head"><h3>지점별 결산 요약</h3><p class="hint">' +
            (hasPacking
              ? '입력 열 기준 — 둔산점(토)은 둔산점에 합산 · 포장실 경유 품목은 배분(출고) 기준입니다.'
              : '입력 열 기준 — 둔산점(토)은 둔산점에 합산됩니다.') +
          '</p></div>' +
          storeCardsHtml({ mode: 'amount', qty: result.storeQty, amount: result.storeAmount, grandAmount: result.totalAmount, grandQty: result.totalQty })
        : '';

      if (!result.rows.length) {
        settleCatSubHost.textContent = '';
        settleItemSubHost.textContent = '';
        settleCatsHost.innerHTML = '<div class="empty">선택한 기간에 결산할 수량이 없습니다. 기간이나 분류를 바꿔보세요.</div>';
        settleItemsHost.innerHTML = '';
        return;
      }

      settleCatSubHost.textContent = period.from + ' ~ ' + period.to + ' · ' + scopeLabel + ' · 판매가(prices) 기준' +
        (hasPacking ? ' · 포장실 경유는 생산 기준 금액' : '') +
        (state.source === 'legacy' ? ' · 예전 생산일지 저장소 기준' : '');

      var catRows = result.cats.map(function (c) {
        return '<tr>' +
          '<td class="item-cell">' + esc(c.catLabel) + (c.hasPacking ? ' <span class="flow-badge is-pack">포장실 경유</span>' : '') + '</td>' +
          '<td class="num-cell">' + fmtInt(c.itemCount) + '</td>' +
          '<td class="num-cell">' + fmtInt(c.qty) + '</td>' +
          '<td class="num-cell is-total">' + esc(fmtWon(c.amount)) + '</td>' +
          '<td class="num-cell' + (c.noPriceCount ? '' : ' is-zero') + '">' + (c.noPriceCount ? fmtInt(c.noPriceCount) : '–') + '</td>' +
        '</tr>';
      }).join('');
      settleCatsHost.innerHTML =
        '<div class="table-scroll">' +
          '<table class="data-table prod-agg-table prod-settle-cats">' +
            '<thead><tr><th class="text-head">분류</th><th class="num-head">품목 수</th><th class="num-head">수량</th><th class="num-head">예상 금액</th><th class="num-head">단가 미등록</th></tr></thead>' +
            '<tbody>' + catRows + '</tbody>' +
            '<tfoot><tr><td class="item-cell">합계</td><td class="num-cell">' + fmtInt(result.rows.length) + '</td><td class="num-cell">' + fmtInt(result.totalQty) + '</td><td class="num-cell is-total">' + esc(fmtWon(result.totalAmount)) + '</td><td class="num-cell">' + fmtInt(result.noPriceCount) + '</td></tr></tfoot>' +
          '</table>' +
        '</div>';

      var sorted = sortSettleRows(result.rows, cfg.sort);
      var itemRows = sorted.map(function (r) {
        var isPack = r.flow === 'packing';
        var packNote = isPack
          ? '<span class="flow-sub">배분 ' + fmtInt((r.legacyQty || 0) + (r.distQty || 0)) + ' · 로스 ' + fmtInt(r.lossQty || 0) + ' · 잔여 ' + (r.leftover > 0 ? '+' : '') + fmtInt(r.leftover || 0) + '</span>'
          : '';
        return '<tr>' +
          '<td class="cat-cell">' + esc(r.catLabel) + (isPack ? ' <span class="flow-badge is-pack">포장실 경유</span>' : '') + '</td>' +
          '<td class="item-cell">' + esc(r.name) + packNote + '</td>' +
          '<td class="num-cell">' + (r.hasPrice ? esc(fmtWon(r.price)) : '<span class="badge badge-muted">단가 없음</span>') + '</td>' +
          '<td class="num-cell">' + fmtInt(r.qty) + '</td>' +
          '<td class="num-cell is-total' + (r.hasPrice ? '' : ' is-muted') + '">' + esc(fmtWon(r.amount)) + '</td>' +
        '</tr>';
      }).join('');
      settleItemSubHost.textContent = '품목 ' + fmtInt(result.rows.length) + '개 · 수량 ' + fmtInt(result.totalQty) + '개 · 금액 ' + fmtWon(result.totalAmount) +
        (hasPacking ? ' · 포장실 경유 품목은 생산 기준 금액으로 중복 없이 한 번만 계산' : '') +
        (result.noPriceCount ? (' · 단가 없음 ' + fmtInt(result.noPriceCount) + '건(수량 ' + fmtInt(result.noPriceQty) + '개)은 금액 0원 처리') : '') +
        ' · 열 머리글을 누르면 정렬됩니다.';
      settleItemsHost.innerHTML =
        '<div class="table-scroll">' +
          '<table class="data-table prod-agg-table prod-settle-items">' +
            '<thead><tr>' +
              settleSortHead('cat', '분류', 'text-head') +
              settleSortHead('name', '품목', 'text-head') +
              settleSortHead('price', '단가', 'num-head') +
              settleSortHead('qty', '수량', 'num-head') +
              settleSortHead('amount', '금액', 'num-head') +
            '</tr></thead>' +
            '<tbody>' + itemRows + '</tbody>' +
            '<tfoot><tr><td class="item-cell">합계</td><td></td><td></td><td class="num-cell">' + fmtInt(result.totalQty) + '</td><td class="num-cell is-total">' + esc(fmtWon(result.totalAmount)) + '</td></tr></tfoot>' +
          '</table>' +
        '</div>';
    }

    /* --- 저장 기록 --- */

    function renderRecordsTab() {
      var cfg = state.rec;
      var all = normalizeRecords(state.data.records);
      var cats = recordCategories(all, state.data.catData);
      var dateVal = util.isValidDateString(cfg.date) ? cfg.date : '';
      var opts = '<option value="">전체 분류</option>' + cats.map(function (c) {
        return '<option value="' + esc(c) + '"' + (cfg.category === c ? ' selected' : '') + '>' + esc(getCatDisplayLabel(c)) + '</option>';
      }).join('');
      var hasFilter = !!(cfg.date || cfg.category || cfg.search);
      recBarHost.innerHTML =
        '<div class="prod-bar card">' +
          '<div class="prod-bar-row">' +
            '<label class="prod-filter-field"><span>대상 날짜</span><input type="date" class="date-input" data-prod-rec-date value="' + esc(dateVal) + '" aria-label="기록 대상 날짜 필터"></label>' +
            '<label class="prod-filter-field"><span>분류</span><select class="prod-select" data-prod-rec-category aria-label="기록 분류 필터">' + opts + '</select></label>' +
            '<label class="search-box"><span class="sr-only">저장 기록 검색</span><input type="search" class="search-input" data-prod-rec-search placeholder="분류 · 날짜 검색" value="' + esc(cfg.search) + '" autocomplete="off"></label>' +
            '<button type="button" class="btn btn-sm btn-ghost" data-prod-action="rec-clear"' + (hasFilter ? '' : ' hidden') + '>필터 초기화</button>' +
          '</div>' +
        '</div>';
      renderRecordsTable();
    }

    function renderRecordsTable() {
      var cfg = state.rec;
      var all = normalizeRecords(state.data.records);
      var list = filterRecords(all, cfg);
      if (recCountHost) recCountHost.textContent = list.length + '건';
      if (recSubHost) recSubHost.textContent = '저장 시각 최신순 · 전체 ' + all.length + '건 중 ' + list.length + '건 표시 · 행을 누르면 해당 날짜 · 분류의 일일 입력으로 이동합니다.';
      if (!all.length) {
        recTableHost.innerHTML = '<div class="empty">아직 저장된 기록이 없습니다.</div>';
        return;
      }
      if (!list.length) {
        recTableHost.innerHTML = '<div class="empty">조건에 맞는 저장 기록이 없습니다. 필터를 바꿔보세요.</div>';
        return;
      }
      var rows = list.map(function (r) {
        var date = String(r.date || '');
        var cat = String(r.cat || '');
        return '<tr class="prod-rec-row" data-prod-action="open-record" data-date="' + esc(date) + '" data-cat="' + esc(cat) + '" title="클릭하면 일일 입력으로 이동">' +
          '<td class="prod-rec-time">' + esc(util.formatDateTime(r.ts)) + '</td>' +
          '<td class="prod-rec-date">' + esc(date || '-') + '</td>' +
          '<td class="prod-rec-cat">' + esc(getCatDisplayLabel(cat || '-')) + '</td>' +
          '<td class="num-cell">' + fmtInt(r.items || 0) + '</td>' +
          '<td class="num-cell">' + fmtInt(r.prod || 0) + '</td>' +
          '<td class="num-cell is-total">' + fmtInt(r.ship || 0) + '</td>' +
          '<td class="prod-rec-go"><span class="btn btn-sm btn-ghost">일일 입력 →</span></td>' +
        '</tr>';
      }).join('');
      recTableHost.innerHTML =
        '<div class="table-scroll prod-rec-scroll">' +
          '<table class="data-table prod-agg-table prod-rec-table">' +
            '<thead><tr>' +
              '<th class="text-head">저장 시각</th><th class="text-head">대상 날짜</th><th class="text-head">분류</th>' +
              '<th class="num-head">품목 수</th><th class="num-head">생산 합계</th><th class="num-head">출고 합계</th>' +
              '<th class="text-head">이동</th>' +
            '</tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
          '</table>' +
        '</div>';
    }

    function openRecordInDaily(date, cat) {
      if (!util.isValidDateString(date)) { util.toast('기록에 대상 날짜가 없습니다.', 'error'); return; }
      if (!confirmDiscard()) return;
      var cats = currentCategories();
      var nextCat = (cat && cats.indexOf(cat) >= 0) ? cat : state.category;
      state.tab = 'daily';
      state.date = date;
      state.category = nextCat;
      state.search = '';
      state.selectedName = '';
      state.saveError = '';
      state.error = '';
      if (state.source === 'legacy') {
        state.loading = true;
        renderAll();
        loadLegacyDay(date);
        return;
      }
      loadDraftFromData();
      renderAll();
    }

    /* --- CSV 다운로드 --- */

    function downloadCsv(filename, csvText) {
      try {
        var blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = sanitizeFilename(filename);
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          try { document.body.removeChild(a); URL.revokeObjectURL(url); } catch (e) { /* ignore */ }
        }, 400);
        return true;
      } catch (e) {
        return false;
      }
    }

    function exportAccumCsv() {
      var cfg = state.accum;
      var period = currentPeriod(cfg);
      if (state.loading || aggPending()) { util.toast('전체 생산 기록을 아직 불러오는 중입니다.', 'error'); return; }
      if (period.invalid) { util.toast(period.invalid, 'error'); return; }
      var result = accumResultFor(period);
      if (!result.rows.length) { util.toast('내보낼 누적 집계가 없습니다.', 'error'); return; }
      var suffix = period.from === period.to ? period.from : (period.from + '_' + period.to);
      var ok = downloadCsv('누적집계_' + suffix + '.csv', buildCsv(buildAccumCsvRows(result)));
      util.toast(ok ? '누적 집계 CSV를 다운로드했습니다. (' + fmtInt(result.rows.length) + '개 품목)' : 'CSV 다운로드에 실패했습니다.', ok ? undefined : 'error');
    }

    function exportSettleCsv() {
      var cfg = state.settle;
      var period = currentPeriod(cfg);
      if (state.loading || aggPending()) { util.toast('전체 생산 기록을 아직 불러오는 중입니다.', 'error'); return; }
      if (period.invalid) { util.toast(period.invalid, 'error'); return; }
      var result = settleResultFor(period);
      if (!result.rows.length) { util.toast('내보낼 결산 자료가 없습니다.', 'error'); return; }
      var suffix = period.from === period.to ? period.from : (period.from + '_' + period.to);
      var ok = downloadCsv('결산_' + suffix + '.csv', buildCsv(buildSettleCsvRows(result)));
      util.toast(ok ? '결산 CSV를 다운로드했습니다. (품목 ' + fmtInt(result.rows.length) + '개)' : 'CSV 다운로드에 실패했습니다.', ok ? undefined : 'error');
    }

    function exportDailyCsv() {
      var cat = ensureCategory();
      var f = currentFlows();
      var csvRows = buildDailyCsvRows({
        date: state.date, category: cat, catData: state.data.catData,
        draftDay: state.draftDay, draftMemos: state.draftMemos, prices: state.data.prices,
        inputData: state.data.inputData,
        flowConfig: f.flowConfig, itemFlows: f.itemFlows,
        priceOf: function (name) { return priceFor(name, resolveName(name)); }
      });
      var ok = downloadCsv('생산일지_' + state.date + '_' + getCatDisplayLabel(cat) + '.csv', buildCsv(csvRows));
      util.toast(ok ? '수량 입력 표 CSV를 다운로드했습니다. (' + fmtInt(csvRows.length - 1) + '개 품목)' : 'CSV 다운로드에 실패했습니다.', ok ? undefined : 'error');
    }

    /* --- 목록·항목 수정 모달 --- */

    function closeItemsDialog() {
      if (!itemsDialog) return;
      if (itemsDialog.open && typeof itemsDialog.close === 'function') itemsDialog.close();
      else itemsDialog.removeAttribute('open');
      state.itemsSaving = false;
      state.itemsModalError = '';
    }

    function openItemsDialog() {
      var cat = ensureCategory();
      state.itemsCat = cat;
      state.itemsDraft = buildItemsDraft(state.data.catData, state.data.prices, cat);
      state.itemsModalError = '';
      renderItemsDialog();
      if (typeof itemsDialog.showModal === 'function') {
        if (!itemsDialog.open) itemsDialog.showModal();
      } else {
        itemsDialog.setAttribute('open', '');
      }
    }

    function itemsPatchNow() {
      return buildItemsPatch({
        catData: state.data.catData,
        prices: state.data.prices,
        cat: state.itemsCat || state.category,
        draft: state.itemsDraft || [],
        dateKey: state.date
      });
    }

    function renderItemsDialog() {
      if (!itemsDialog) return;
      var cat = state.itemsCat || state.category;
      var legacy = state.source === 'legacy';
      var draft = state.itemsDraft || [];
      var patch = legacy ? { changeCount: 0 } : itemsPatchNow();
      var noticeHtml = legacy
        ? '<div class="banner banner-warn"><span>예전 생산일지 저장소에서 불러온 <strong>미이관 상태</strong>입니다. 새 저장소(hareharePortal/shared/productionDiary)로 이관되기 전에는 목록 · 판매가를 저장할 수 없습니다.</span></div>'
        : '';
      var errHtml = state.itemsModalError
        ? '<div class="banner banner-danger" role="alert"><span>' + esc(state.itemsModalError) + '</span></div>'
        : '';
      var rowsHtml = draft.map(function (row, idx) {
        return '<div class="items-edit-row">' +
          '<span class="items-edit-idx">' + util.pad2(idx + 1) + '</span>' +
          '<input type="text" class="items-edit-input" data-items-field="name" data-idx="' + idx + '" value="' + esc(row.name) + '" placeholder="제품명" aria-label="' + (idx + 1) + '번째 제품명" maxlength="80"' + (state.itemsSaving ? ' disabled' : '') + '>' +
          '<input type="text" inputmode="numeric" class="items-edit-input items-edit-price" data-items-field="price" data-idx="' + idx + '" value="' + esc(row.price) + '" placeholder="가격 미입력" aria-label="' + (idx + 1) + '번째 판매가(원)"' + (state.itemsSaving ? ' disabled' : '') + '>' +
          '<button type="button" class="items-edit-del" data-prod-action="items-remove" data-idx="' + idx + '" aria-label="' + esc((row.name || '새 제품') + ' 삭제') + '"' + (state.itemsSaving ? ' disabled' : '') + '>✕</button>' +
        '</div>';
      }).join('');
      var summaryText = legacy
        ? ('항목 ' + draft.length + '개 · 조회 전용')
        : ('항목 ' + draft.length + '개 · 변경 ' + fmtInt(patch.changeCount || 0) + '건');
      itemsDialog.innerHTML =
        '<div class="dialog-head">' +
          '<div>' +
            '<span class="eyebrow">CATEGORY ITEMS</span>' +
            '<h3>목록·항목 수정</h3>' +
            '<p class="dialog-sub">' + esc(getCatDisplayLabel(cat)) + ' · 대상 날짜 ' + esc(state.date) + '</p>' +
          '</div>' +
          '<button type="button" class="icon-btn dialog-close" data-prod-action="items-close" aria-label="닫기">✕</button>' +
        '</div>' +
        noticeHtml + errHtml +
        '<div class="items-edit-head"><span></span><span>제품명</span><span>판매가(원)</span><span></span></div>' +
        '<div class="items-edit-list" id="prod-items-list">' + (rowsHtml || '<div class="empty">이 분류에 등록된 품목이 없습니다. 아래에서 새 제품을 추가하세요.</div>') + '</div>' +
        '<div class="items-edit-tools">' +
          '<button type="button" class="btn btn-sm" data-prod-action="items-add"' + (state.itemsSaving ? ' disabled' : '') + '>+ 새 제품 추가</button>' +
          '<span class="items-edit-summary" id="prod-items-summary" aria-live="polite">' + esc(summaryText) + '</span>' +
        '</div>' +
        '<p class="hint">삭제한 제품은 <code>_deletedItems</code>에 ' + esc(state.date) + ' 날짜로 기록되어 지난 날짜 집계에는 그대로 반영됩니다. 판매가는 품목명 기준(prices)으로 저장됩니다.</p>' +
        '<div class="dialog-actions">' +
          '<button type="button" class="btn btn-sm btn-ghost" data-prod-action="items-close">닫기</button>' +
          '<button type="button" class="btn btn-primary btn-sm" data-prod-action="items-save"' + ((legacy || state.itemsSaving || !patch.changeCount) ? ' disabled' : '') + '>' + (state.itemsSaving ? '저장 중…' : '목록·판매가 저장') + '</button>' +
        '</div>';
    }

    function updateItemsDraftSummary() {
      if (!itemsDialog) return;
      if (state.source === 'legacy') return;
      var draft = state.itemsDraft || [];
      var summaryEl = itemsDialog.querySelector('#prod-items-summary');
      var saveBtn = itemsDialog.querySelector('[data-prod-action="items-save"]');
      var patch = itemsPatchNow();
      if (summaryEl) summaryEl.textContent = '항목 ' + draft.length + '개 · 변경 ' + fmtInt(patch.changeCount || 0) + '건';
      if (saveBtn) saveBtn.disabled = state.itemsSaving || !patch.changeCount;
    }

    function addItemsDraftRow() {
      if (state.itemsSaving) return;
      if (!Array.isArray(state.itemsDraft)) state.itemsDraft = [];
      state.itemsDraft.push({ originalName: '', name: '', price: '' });
      renderItemsDialog();
      var inputs = itemsDialog.querySelectorAll('[data-items-field="name"]');
      var last = inputs && inputs.length ? inputs[inputs.length - 1] : null;
      if (last && last.focus) { try { last.focus(); } catch (e) { /* ignore */ } }
    }

    function removeItemsDraftRow(idx) {
      if (state.itemsSaving || !Array.isArray(state.itemsDraft)) return;
      if (!(idx >= 0 && idx < state.itemsDraft.length)) return;
      state.itemsDraft.splice(idx, 1);
      renderItemsDialog();
    }

    function saveItemsEdit() {
      if (state.itemsSaving) return;
      if (state.source === 'legacy') {
        util.toast('예전 저장소(미이관) 상태에서는 목록 · 판매가를 저장할 수 없습니다.', 'error');
        return;
      }
      var patch = itemsPatchNow();
      if (!patch.ok) {
        state.itemsModalError = patch.errors.join(' ');
        renderItemsDialog();
        return;
      }
      if (!patch.changeCount || !Object.keys(patch.updates).length) {
        util.toast('변경된 내용이 없습니다.', 'error');
        return;
      }
      var updates = patch.updates;
      if (state.source === 'empty') {
        /* 새 저장소가 완전히 빈 상태: 기본 분류 전체(catData)가 함께 저장되어야 다음 로드에서 분류가 유지됩니다. */
        updates = { catData: patch.nextCatData };
        if (patch.priceChanged) updates.prices = patch.nextPrices;
      }
      state.itemsSaving = true;
      state.itemsModalError = '';
      renderItemsDialog();
      var p;
      try {
        p = store.update(PROD_DATA_PATH, updates);
      } catch (err) {
        state.itemsSaving = false;
        state.itemsModalError = 'Firebase에 연결하지 못했습니다. ' + (err && err.message ? err.message : '');
        renderItemsDialog();
        return;
      }
      p.then(function () {
        if (state.destroyed) return;
        state.itemsSaving = false;
        state.data.catData = patch.nextCatData;
        state.data.prices = patch.nextPrices;
        state.dataRev = (state.dataRev || 0) + 1;
        var wasEmpty = state.source === 'empty';
        if (wasEmpty) {
          state.source = 'new';
          subscribeNewData();
        }
        closeItemsDialog();
        util.toast('목록·판매가를 저장했습니다. (변경 ' + patch.changeCount + '건)');
        renderAll();
      }).catch(function (err) {
        if (state.destroyed) return;
        state.itemsSaving = false;
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        if (err && String(err.code || '') === 'PERMISSION_DENIED') {
          msg = 'Firebase 쓰기 권한이 없습니다. productionDiary 규칙을 확인해 주세요.';
        }
        state.itemsModalError = '저장하지 못했습니다. ' + msg;
        renderItemsDialog();
      });
    }

    /* --- 흐름 설정 모달 (분류 기본 흐름 + 개별 품목 예외) --- */

    function closeFlowDialog() {
      if (!flowDialog) return;
      if (flowDialog.open && typeof flowDialog.close === 'function') flowDialog.close();
      else flowDialog.removeAttribute('open');
      state.flowModal = null;
    }

    function openFlowDialog() {
      if (!flowDialog) return;
      var cat = ensureCategory();
      var draft = clone(sanitizeFlows(currentFlows()));
      if (!isObject(draft.flowConfig[cat])) draft.flowConfig[cat] = defaultFlow();
      else draft.flowConfig[cat] = normalizeFlowEntry(draft.flowConfig[cat]);
      state.flowModal = { cat: cat, draft: draft, error: '', saving: false };
      renderFlowDialog();
      if (typeof flowDialog.showModal === 'function') {
        if (!flowDialog.open) flowDialog.showModal();
      } else {
        flowDialog.setAttribute('open', '');
      }
    }

    function flowDraftEntry(scope, itemName) {
      var m = state.flowModal;
      if (!m || !m.draft) return null;
      if (scope === 'item') {
        var k = m.cat + '__' + itemName;
        return isObject(m.draft.itemFlows[k]) ? normalizeFlowEntry(m.draft.itemFlows[k]) : null;
      }
      if (!isObject(m.draft.flowConfig[m.cat])) m.draft.flowConfig[m.cat] = defaultFlow();
      return normalizeFlowEntry(m.draft.flowConfig[m.cat]);
    }

    function flowDraftSet(scope, itemName, entry) {
      var m = state.flowModal;
      if (!m || !m.draft) return;
      var n = normalizeFlowEntry(entry);
      if (scope === 'item') m.draft.itemFlows[m.cat + '__' + itemName] = n;
      else m.draft.flowConfig[m.cat] = n;
    }

    function flowEditorHtml(scope, itemName, entry) {
      var f = normalizeFlowEntry(entry);
      var itemAttr = esc(itemName || '');
      var presets = '<div class="flow-preset-row">' +
        '<span class="flow-preset-label">빠른 프리셋</span>' +
        FLOW_PRESETS.map(function (p) {
          var pk = (p.packers && p.packers.length) ? p.packers : [p.packer];
          return '<button type="button" class="pill flow-preset-btn" data-prod-action="flow-apply-preset" data-flow-scope="' + scope + '" data-flow-item="' + itemAttr + '" data-preset="' + esc(p.key) + '" title="만든 곳 ' + esc(p.producers.join('·')) + ' → 포장한 곳 ' + esc(pk.join('·')) + ' → 보낸 곳 6곳">' + esc(p.label) + '</button>';
        }).join('') +
      '</div>';
      function chipGroup(field, label, hint) {
        var isPacker = field === 'packers';
        var selected = isPacker ? (f.packers || []) : (f[field] || []);
        var opts = isPacker ? FLOW_PACKERS : FLOW_STORES;
        return '<div class="flow-field"><span class="flow-field-label">' + label + (hint ? ' <small>' + hint + '</small>' : '') + '</span><div class="flow-chip-group">' +
          opts.map(function (o) {
            var on = selected.indexOf(o) >= 0;
            return '<label class="flow-chip' + (on ? ' is-on' : '') + '"><input type="checkbox" data-flow-check data-flow-field="' + field + '" data-flow-scope="' + scope + '" data-flow-item="' + itemAttr + '" value="' + esc(o) + '"' + (on ? ' checked' : '') + '><span>' + esc(o) + '</span></label>';
          }).join('') +
        '</div></div>';
      }
      return '<div class="flow-editor">' + presets +
        chipGroup('producers', '① 만든 곳(생산)', '복수 선택') +
        chipGroup('packers', '② 포장한 곳(포장)', '복수 선택 — 도안포장실 · 둔곡포장실 둘 다 가능') +
        chipGroup('distributors', '③ 보낸 곳(배분)', '복수 선택') +
        '<p class="flow-mode-desc flow-loss-note"><strong>④ 버린 수량(로스)</strong>는 표에서 품목별로 바로 입력합니다. (깨짐 · 불량 · 시식 · 없으면 빈칸 = 0)</p>' +
      '</div>';
    }

    function renderFlowDialog() {
      if (!flowDialog) return;
      var m = state.flowModal;
      if (!m || !m.draft) { flowDialog.innerHTML = ''; return; }
      var cat = m.cat;
      var catEntry = normalizeFlowEntry(m.draft.flowConfig[cat] || defaultFlow());
      var items = getEffectiveItems(state.data.catData, cat, state.date);
      var before = sanitizeFlows(currentFlows());
      var updates = buildFlowPatch(before, m.draft);
      var changeCount = Object.keys(updates).length;
      var notice = '';
      if (state.flowLive) {
        notice = '<div class="banner banner-ok flow-sync-banner"><span><strong>실시간 동기화 (전 기기 반영)</strong> — 저장하면 승인된 모든 기기에 즉시 반영됩니다.</span></div>';
        if (showsLocalReference()) {
          notice += '<div class="banner banner-warn"><span>이 기기에 남아 있는 흐름 설정을 참고용으로 표시하고 있습니다. 실시간 동기화로 옮기려면 <strong>이 기기 설정 가져오기</strong>를 눌러 주세요.</span>' +
            '<span class="banner-actions"><button type="button" class="btn btn-sm" data-prod-action="flow-import-local"' + (m.saving ? ' disabled' : '') + '>이 기기 설정 가져오기</button></span></div>';
        }
      } else if (flowsStoredOnDevice()) {
        notice = '<div class="banner banner-warn"><span>지금은 <strong>미이관(예전 생산일지 저장소)</strong> 상태라 흐름 설정이 <strong>이 기기(브라우저) 미리보기</strong>에만 저장됩니다. 운영 데이터베이스에는 쓰지 않습니다.</span></div>';
      }
      var errHtml = m.error ? '<div class="banner banner-danger" role="alert"><span>' + esc(m.error) + '</span></div>' : '';

      var catEditor = '<div class="flow-section">' +
        '<div class="flow-section-head">' +
          '<div><span class="eyebrow">CATEGORY FLOW</span><h4>분류 기본 흐름 · ' + esc(getCatDisplayLabel(cat)) + '</h4></div>' +
          '<div class="flow-mode-toggle" role="group" aria-label="분류 흐름 유형">' +
            '<button type="button" class="flow-mode-btn' + (catEntry.mode === 'direct' ? ' is-active' : '') + '" data-prod-action="flow-set-mode" data-flow-scope="cat" data-mode="direct" aria-pressed="' + (catEntry.mode === 'direct' ? 'true' : 'false') + '">일반</button>' +
            '<button type="button" class="flow-mode-btn' + (catEntry.mode === 'packing' ? ' is-active' : '') + '" data-prod-action="flow-set-mode" data-flow-scope="cat" data-mode="packing" aria-pressed="' + (catEntry.mode === 'packing' ? 'true' : 'false') + '">포장실 경유</button>' +
          '</div>' +
        '</div>' +
        (catEntry.mode === 'packing'
          ? '<p class="flow-mode-desc">수량 입력 표가 <strong>① 만든 곳(생산) → ② 포장한 곳(포장) → ③ 보낸 곳(배분) → ④ 버린 수량(로스)</strong> 순서와 <strong>이월 · 남은 수량</strong> 자동 계산으로 바뀝니다.<br><strong>남은 수량 = 어제 남은 수량(이월) + 오늘 생산 − 오늘 보낸 수량(배분) − 오늘 버린 수량(로스)</strong></p>' + flowEditorHtml('cat', '', catEntry)
          : '<p class="flow-mode-desc">일반 — 기존처럼 지점별 수량을 바로 입력합니다. (기본값 · 기존 입력과 100% 동일)</p>') +
      '</div>';

      var itemRows = items.map(function (name) {
        var ov = m.draft.itemFlows[cat + '__' + name];
        var isOv = isObject(ov);
        var ovNorm = isOv ? normalizeFlowEntry(ov) : null;
        var modeVal = isOv ? ovNorm.mode : '';
        return '<div class="flow-item-row">' +
          '<div class="flow-item-line">' +
            '<span class="flow-item-name">' + esc(name) + '</span>' +
            '<select class="prod-select flow-item-select" data-flow-mode-select data-flow-item="' + esc(name) + '" aria-label="' + esc(name + ' 흐름 유형') + '">' +
              '<option value=""' + (modeVal === '' ? ' selected' : '') + '>분류 기본값 따름 (' + esc(FLOW_MODE_LABEL[catEntry.mode]) + ')</option>' +
              '<option value="direct"' + (modeVal === 'direct' ? ' selected' : '') + '>일반 (바로 지점)</option>' +
              '<option value="packing"' + (modeVal === 'packing' ? ' selected' : '') + '>포장실 경유</option>' +
            '</select>' +
          '</div>' +
          (modeVal === 'packing' ? '<div class="flow-item-editor">' + flowEditorHtml('item', name, ovNorm) + '</div>' : '') +
        '</div>';
      }).join('');

      var itemsSection = '<div class="flow-section">' +
        '<div class="flow-section-head"><div><span class="eyebrow">ITEM OVERRIDES</span><h4>개별 품목 예외</h4></div><span class="count">' + items.length + '품목</span></div>' +
        '<p class="flow-mode-desc">비워두면 분류 기본 흐름을 따릅니다. 특정 품목만 다르게 쓰고 싶을 때만 바꿔 주세요.</p>' +
        '<div class="flow-item-list">' + (itemRows || '<div class="empty">이 분류에 등록된 품목이 없습니다.</div>') + '</div>' +
      '</div>';

      flowDialog.innerHTML =
        '<div class="dialog-head">' +
          '<div>' +
            '<span class="eyebrow">FLOW SETTINGS</span>' +
            '<h3>흐름 설정</h3>' +
            '<p class="dialog-sub">' + esc(getCatDisplayLabel(cat)) + ' · 대상 날짜 ' + esc(state.date) + '</p>' +
          '</div>' +
          '<button type="button" class="icon-btn dialog-close" data-prod-action="flow-close" aria-label="닫기">✕</button>' +
        '</div>' +
        notice + errHtml + catEditor + itemsSection +
        '<div class="dialog-actions flow-dialog-actions">' +
          '<span class="flow-change-count" id="prod-flow-change" aria-live="polite">변경 ' + fmtInt(changeCount) + '건</span>' +
          '<button type="button" class="btn btn-sm btn-ghost" data-prod-action="flow-close"' + (m.saving ? ' disabled' : '') + '>취소</button>' +
          '<button type="button" class="btn btn-primary btn-sm" data-prod-action="flow-save"' + ((m.saving || !changeCount) ? ' disabled' : '') + '>' + (m.saving ? '저장 중…' : '흐름 설정 저장') + '</button>' +
        '</div>';
    }

    function saveFlowSettings() {
      var m = state.flowModal;
      if (!m || !m.draft || m.saving) return;
      var cat = m.cat;
      var draft = sanitizeFlows(m.draft);
      var errors = [];
      if (isObject(draft.flowConfig[cat])) {
        var ce = validateFlowEntry(draft.flowConfig[cat]);
        if (ce) errors.push(getCatDisplayLabel(cat) + ' · ' + ce);
      }
      Object.keys(draft.itemFlows).forEach(function (k) {
        if (k.indexOf(cat + '__') !== 0) return;
        var ie = validateFlowEntry(draft.itemFlows[k]);
        if (ie) errors.push(k.slice(cat.length + 2) + ' · ' + ie);
      });
      if (errors.length) {
        m.error = errors.join(' ');
        renderFlowDialog();
        return;
      }
      var before = sanitizeFlows(currentFlows());
      var updates = buildFlowPatch(before, draft);
      if (!Object.keys(updates).length) {
        util.toast('변경된 흐름 설정이 없습니다.', 'error');
        return;
      }

      if (state.flowLive) {
        /* 실시간 동기화: flowSettings 노드에 통째로 set → 전 기기 즉시 반영 (사용자가 저장을 누를 때만) */
        m.saving = true;
        m.error = '';
        renderFlowDialog();
        var payload = buildFlowSettingsPayload(draft);
        var fp;
        try {
          fp = store.set(FLOW_SETTINGS_PATH, payload);
        } catch (err) {
          m.saving = false;
          m.error = 'Firebase에 연결하지 못했습니다. ' + (err && err.message ? err.message : '');
          renderFlowDialog();
          return;
        }
        if (!fp || typeof fp.then !== 'function') fp = Promise.resolve(fp);
        fp.then(function () {
          if (state.destroyed) return;
          state.remoteFlows = { flowConfig: clone(draft.flowConfig), itemFlows: clone(draft.itemFlows) };
          state.flowUpdatedAt = payload.updatedAt;
          state.flowReady = true;
          state.flowError = '';
          state.dataRev = (state.dataRev || 0) + 1;
          state.flowModal = null;
          closeFlowDialog();
          util.toast('흐름 설정을 저장했습니다. (실시간 동기화 — 전 기기 반영)');
          renderAll();
        }).catch(function (err) {
          if (state.destroyed || !state.flowModal) return;
          state.flowModal.saving = false;
          var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
          if (err && String(err.code || '') === 'PERMISSION_DENIED') {
            msg = 'Firebase 쓰기 권한이 없습니다. productionDiary 규칙을 확인해 주세요.';
          }
          state.flowModal.error = '저장하지 못했습니다. ' + msg;
          renderFlowDialog();
        });
        return;
      }

      if (state.source === 'new') {
        /* 새 저장소: flowConfig · itemFlows 최소 patch로 저장 */
        m.saving = true;
        m.error = '';
        renderFlowDialog();
        var p;
        try {
          p = store.update(PROD_DATA_PATH, updates);
        } catch (err) {
          m.saving = false;
          m.error = 'Firebase에 연결하지 못했습니다. ' + (err && err.message ? err.message : '');
          renderFlowDialog();
          return;
        }
        p.then(function () {
          if (state.destroyed) return;
          state.data.flowConfig = clone(draft.flowConfig);
          state.data.itemFlows = clone(draft.itemFlows);
          state.dataRev = (state.dataRev || 0) + 1;
          state.flowModal = null;
          closeFlowDialog();
          util.toast('흐름 설정을 저장했습니다.');
          renderAll();
        }).catch(function (err) {
          if (state.destroyed || !state.flowModal) return;
          state.flowModal.saving = false;
          var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
          if (err && String(err.code || '') === 'PERMISSION_DENIED') {
            msg = 'Firebase 쓰기 권한이 없습니다. productionDiary 규칙을 확인해 주세요.';
          }
          state.flowModal.error = '저장하지 못했습니다. ' + msg;
          renderFlowDialog();
        });
        return;
      }

      /* 미이관(legacy/empty): 이 기기 localStorage 미리보기 저장만 — 운영 DB 쓰기 0건 */
      var ok = writePreviewFlows(draft);
      if (!ok) {
        m.error = '이 브라우저에 설정을 저장하지 못했습니다. 저장 공간을 확인해 주세요.';
        renderFlowDialog();
        return;
      }
      state.previewFlows = draft;
      state.flowModal = null;
      closeFlowDialog();
      util.toast('흐름 설정을 이 기기 미리보기에 저장했습니다. (미이관 상태라 운영 DB에는 저장하지 않습니다)');
      renderAll();
    }

    /* 이 기기에 남아 있는(참고 표시 중인) 흐름 설정을 flowSettings로 1회 가져오기 — 사용자가 버튼을 눌렀을 때만 write */
    function importLocalFlows() {
      if (!state.flowLive) return;
      if (state.flowModal && state.flowModal.saving) return;
      var refFlows = sanitizeFlows(referenceFlows());
      if (!Object.keys(refFlows.flowConfig).length && !Object.keys(refFlows.itemFlows).length) {
        util.toast('가져올 기기 저장 흐름 설정이 없습니다.', 'error');
        return;
      }
      var payload = buildFlowSettingsPayload(refFlows);
      if (state.flowModal) { state.flowModal.saving = true; state.flowModal.error = ''; renderFlowDialog(); }
      var fp;
      try {
        fp = store.set(FLOW_SETTINGS_PATH, payload);
      } catch (err) {
        var connMsg = 'Firebase에 연결하지 못했습니다. ' + (err && err.message ? err.message : '');
        if (state.flowModal) { state.flowModal.saving = false; state.flowModal.error = connMsg; renderFlowDialog(); }
        else util.toast(connMsg, 'error');
        return;
      }
      if (!fp || typeof fp.then !== 'function') fp = Promise.resolve(fp);
      fp.then(function () {
        if (state.destroyed) return;
        state.remoteFlows = { flowConfig: clone(refFlows.flowConfig), itemFlows: clone(refFlows.itemFlows) };
        state.flowUpdatedAt = payload.updatedAt;
        state.flowReady = true;
        state.flowError = '';
        state.dataRev = (state.dataRev || 0) + 1;
        if (state.flowModal) { state.flowModal.saving = false; renderFlowDialog(); }
        util.toast('이 기기의 흐름 설정을 실시간 동기화로 가져왔습니다. (전 기기 반영)');
        renderAll();
      }).catch(function (err) {
        if (state.destroyed) return;
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        if (err && String(err.code || '') === 'PERMISSION_DENIED') msg = 'Firebase 쓰기 권한이 없습니다. productionDiary 규칙을 확인해 주세요.';
        if (state.flowModal) { state.flowModal.saving = false; state.flowModal.error = '가져오지 못했습니다. ' + msg; renderFlowDialog(); }
        util.toast('흐름 설정을 가져오지 못했습니다.', 'error');
      });
    }

    /* --- 탭 전환 --- */

    function renderTabs() {
      if (tabsHost) {
        tabsHost.innerHTML = PROD_TABS.map(function (t) {
          var active = state.tab === t.key;
          return '<button type="button" class="prod-tab' + (active ? ' is-active' : '') + '" role="tab" id="prod-tab-' + t.key + '" aria-selected="' + (active ? 'true' : 'false') + '" aria-controls="prod-panel-' + t.key + '" data-prod-action="tab" data-tab="' + t.key + '">' + esc(t.label) + '</button>';
        }).join('');
      }
      PROD_TABS.forEach(function (t) {
        var panel = container.querySelector('#prod-panel-' + t.key);
        if (panel) panel.hidden = state.tab !== t.key;
      });
    }

    function switchTab(tab) {
      if (!tab || !PROD_TABS.some(function (t) { return t.key === tab; })) return;
      if (state.tab === tab) return;
      state.tab = tab;
      if (tab === 'accum' || tab === 'settle') ensureLegacyFull();
      renderAll();
    }

    function renderAll() {
      if (state.destroyed) return;
      renderTabs();
      if (state.tab === 'daily') {
        renderHeadAction();
        renderToolbar();
        renderBanners();
        renderTable();
        renderFoot();
        renderActionBar();
        if (!state.loading) updatePreviewStrip(state.selectedName);
        return;
      }
      headHost.innerHTML = '';
      if (state.tab === 'accum') renderAccumTab();
      else if (state.tab === 'settle') renderSettleTab();
      else if (state.tab === 'records') renderRecordsTab();
    }

    /* 입력 중 포커스 유지: 숫자·합계·상태만 갱신 (하단 표시 합계 행 없음) */
    function updateLive() {
      recalcDirty();
      updateHeadSummary();

      var rows = tableHost.querySelectorAll('tr[data-prod-row]');
      var cols = colsForCat(state.category);
      for (var i = 0; i < rows.length; i++) {
        var tr = rows[i];
        var inputs = tr.querySelectorAll('input[data-prod-input]');
        var rowTotal = 0, prodTotal = 0, distTotal = 0, lossTotal = 0;
        var isPackingRow = tr.getAttribute('data-flow-mode') === 'packing';
        for (var j = 0; j < inputs.length; j++) {
          var inp = inputs[j];
          var flowCol = inp.getAttribute('data-flow-col');
          var idx = Number(inp.getAttribute('data-col-idx'));
          var col = flowCol || cols[idx];
          if (!col) continue;
          var v = sanitizeQty(inp.value === '' ? 0 : inp.value);
          rowTotal += v;
          if (isPackingRow) {
            var kind = flowColKind(flowCol);
            if (kind === 'prod') prodTotal += v;
            else if (kind === 'dist') distTotal += v;
            else if (kind === 'loss') lossTotal += v;
          }
          var cat = inp.getAttribute('data-cat');
          var name = inp.getAttribute('data-name');
          var baseV = getCell(state.baselineDay, cat, name, col);
          if (v !== baseV) inp.classList.add('is-dirty');
          else inp.classList.remove('is-dirty');
        }
        if (isPackingRow) {
          var pCell = tr.querySelector('[data-prod-prod-total]');
          if (pCell) {
            pCell.textContent = prodTotal > 0 ? fmtInt(prodTotal) : '–';
            pCell.classList.toggle('is-zero', prodTotal === 0);
          }
          var dCell = tr.querySelector('[data-prod-dist-total]');
          if (dCell) {
            dCell.textContent = distTotal > 0 ? fmtInt(distTotal) : '–';
            dCell.classList.toggle('is-zero', distTotal === 0);
          }
          var lCell = tr.querySelector('[data-prod-leftover]');
          if (lCell) {
            /* root-v15: 남은 수량 = 이월 + 오늘 생산 − 오늘 배분 − 오늘 로스 */
            var prevRow = Number(tr.getAttribute('data-prev-leftover')) || 0;
            var left = flowLeftoverFromTotals(prodTotal, distTotal, prevRow, lossTotal);
            lCell.innerHTML = left.kind === 'empty'
              ? '<span class="is-zero">–</span>'
              : '<span class="flow-badge is-' + left.kind + '" title="' + esc(left.title) + '">' + esc(left.text) + '</span>';
          }
        } else {
          var cell = tr.querySelector('[data-prod-row-total]');
          if (cell) {
            cell.textContent = rowTotal > 0 ? fmtInt(rowTotal) : '–';
            cell.classList.toggle('is-zero', rowTotal === 0);
          }
        }
      }

      /* 흐름 표 합계 줄(이월 · 총 생산 · 총 포장 · 총 배분 · 총 로스 · 현재 남음) 실시간 갱신 */
      var blocks = tableHost.querySelectorAll('.flow-block');
      for (var bi = 0; bi < blocks.length; bi++) {
        var totHost = blocks[bi].querySelector('[data-flow-totals]');
        if (!totHost) continue;
        var bRows = blocks[bi].querySelectorAll('tr[data-prod-row]');
        var sPrev = 0, sProd = 0, sPack = 0, sDist = 0, sLoss = 0;
        for (var ri = 0; ri < bRows.length; ri++) {
          var btr = bRows[ri];
          sPrev += Number(btr.getAttribute('data-prev-leftover')) || 0;
          var bInputs = btr.querySelectorAll('input[data-prod-input]');
          for (var bj = 0; bj < bInputs.length; bj++) {
            var bIn = bInputs[bj];
            var bKind = flowColKind(bIn.getAttribute('data-flow-col'));
            var bVal = sanitizeQty(bIn.value === '' ? 0 : bIn.value);
            if (bKind === 'prod') sProd += bVal;
            else if (bKind === 'pack') sPack += bVal;
            else if (bKind === 'dist') sDist += bVal;
            else if (bKind === 'loss') sLoss += bVal;
          }
        }
        var sLeft = flowLeftoverFromTotals(sProd, sDist, sPrev, sLoss);
        var sLeftHtml = sLeft.kind === 'empty' ? '<span class="is-zero">–</span>' : '<span class="flow-badge is-' + sLeft.kind + '">' + esc(sLeft.text) + '</span>';
        totHost.innerHTML =
          '<span class="flow-total-item"><small>이월</small><b>' + esc(flowPrevText(sPrev)) + '</b></span>' +
          '<span class="flow-total-item"><small>총 생산</small><b>' + fmtInt(sProd) + '</b></span>' +
          '<span class="flow-total-item"><small>총 포장</small><b>' + fmtInt(sPack) + '</b></span>' +
          '<span class="flow-total-item"><small>총 배분</small><b>' + fmtInt(sDist) + '</b></span>' +
          '<span class="flow-total-item"><small>총 로스</small><b>' + fmtInt(sLoss) + '</b></span>' +
          '<span class="flow-total-item is-left"><small>현재 남음</small>' + sLeftHtml + '</span>';
      }

      /* 선택된 분류 칸의 입력 품목 수 실시간 갱신 */
      var gridCount = toolbarHost.querySelector('.cat-grid-cell.is-active .cat-grid-count');
      if (gridCount) {
        var curStats = computeCategoryStats(state.data.catData, state.draftDay, state.category, state.date, currentFlows(), state.data.inputData);
        gridCount.textContent = String(curStats.filled);
      }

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
      state.legacyFull = null;
      state.legacyFullLoading = false;
      state.legacyFullError = '';
      state.dataRev = (state.dataRev || 0) + 1;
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

    /* 흐름 설정 실시간 구독 (productionDiary/flowSettings) — DB가 비어 있으면(null) 아무것도 쓰지 않음 */
    function startFlowSettingsSync() {
      if (!state.flowLive) return;
      if (flowSettingsUnsub) { try { flowSettingsUnsub(); } catch (e) { /* ignore */ } flowSettingsUnsub = null; }
      flowSettingsUnsub = store.onValue(FLOW_SETTINGS_PATH, function (raw) {
        if (state.destroyed) return;
        state.remoteFlows = sanitizeFlows(raw);
        state.flowReady = true;
        state.flowError = '';
        state.flowUpdatedAt = (raw && typeof raw.updatedAt === 'string') ? raw.updatedAt : '';
        state.dataRev = (state.dataRev || 0) + 1;
        if (state.flowModal) return; /* 흐름 설정 편집 중에는 초안 유지 */
        if (state.loading) return;
        if (totalDirty() === 0) renderAll();
      }, function (err) {
        if (state.destroyed) return;
        state.flowReady = true;
        state.flowError = '흐름 설정 실시간 구독 오류: ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
        if (!state.loading) renderBanners();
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
      util.toast('변경사항을 되돌렸습니다.');
    }

    function doSave() {
      if (state.saving || state.migrating) return;
      if (isReadOnly()) { util.toast('잠긴 날짜입니다. 관리자 잠금 해제 후 수정할 수 있습니다.', 'error'); return; }
      recalcDirty();
      if (totalDirty() === 0) { util.toast('변경된 내용이 없습니다.', 'error'); return; }
      var cat = ensureCategory();
      var curFlows = currentFlows();
      var stats = computeCategoryStats(state.data.catData, state.draftDay, cat, state.date, curFlows);
      var hasPackingItems = stats.packingCount > 0;
      var parts = buildProductionSave({
        date: state.date,
        category: cat,
        draftDay: state.draftDay,
        draftMemos: state.draftMemos,
        itemsCount: stats.itemCount,
        /* 포장실 경유 품목이 있으면 생산 합계(prod)와 배분(출고) 합계(ship)를 나눠 기록한다.
           root-v15: 로스(loss)는 출고가 아니므로 ship = 전체 − 생산(prod) + 배분(dist) (배분·로스 중복 계산 없음) */
        prod: hasPackingItems ? stats.total : 0,
        ship: hasPackingItems ? (stats.total - stats.prodTotal + stats.distTotal) : stats.total,
        savedDays: state.data.savedDays,
        remoteRecords: state.data.records,
        now: Date.now()
      });
      var date = state.date;

      if (state.source === 'legacy') {
        var ok = window.confirm(
          '예전 생산일지 기록 전체를 새 저장소로 함께 옮긴 뒤, 지금 입력하신 내용을 저장합니다.\n' +
          '(한 번만 옮기면 다음부터는 이 창이 뜨지 않습니다.) 계속할까요?'
        );
        if (!ok) return;
        state.saving = true;
        state.migrating = true;
        state.saveError = '';
        renderHeadAction();
        updateHeadSummary();
        renderActionBar();
        fetchJson(LEGACY_FULL_URL).then(function (full) {
          if (state.destroyed) return null;
          /* 이 기기 미리보기에 설정해 둔 흐름 설정도 함께 이관 (실시간 모드에서는 flowSettings가 따로 관리) */
          var merged = buildMigrationData(full, parts, date, state.data.unlockedDates, state.flowLive ? null : curFlows);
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
      updateHeadSummary();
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
        state.dataRev = (state.dataRev || 0) + 1;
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
      if (e.target === itemsDialog) { closeItemsDialog(); return; }
      if (e.target === flowDialog) { closeFlowDialog(); return; }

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
      else if (action === 'tab') switchTab(btn.getAttribute('data-tab') || '');
      else if (action === 'accum-preset') setPreset('accum', btn.getAttribute('data-preset') || '');
      else if (action === 'settle-preset') setPreset('settle', btn.getAttribute('data-preset') || '');
      else if (action === 'accum-sort') toggleSort('accum', btn.getAttribute('data-key') || '');
      else if (action === 'settle-sort') toggleSort('settle', btn.getAttribute('data-key') || '');
      else if (action === 'accum-csv') exportAccumCsv();
      else if (action === 'settle-csv') exportSettleCsv();
      else if (action === 'open-record') openRecordInDaily(btn.getAttribute('data-date') || '', btn.getAttribute('data-cat') || '');
      else if (action === 'rec-clear') {
        state.rec = { date: '', category: '', search: '' };
        renderRecordsTab();
      }
      else if (action === 'edit-items') openItemsDialog();
      else if (action === 'export-daily-csv') exportDailyCsv();
      else if (action === 'items-close') closeItemsDialog();
      else if (action === 'items-add') addItemsDraftRow();
      else if (action === 'items-remove') removeItemsDraftRow(Number(btn.getAttribute('data-idx')));
      else if (action === 'items-save') saveItemsEdit();
      else if (action === 'flow-settings') openFlowDialog();
      else if (action === 'flow-close') closeFlowDialog();
      else if (action === 'flow-save') saveFlowSettings();
      else if (action === 'flow-set-mode') setFlowDraftMode(btn.getAttribute('data-flow-scope') === 'item' ? 'item' : 'cat', btn.getAttribute('data-flow-item') || '', btn.getAttribute('data-mode') === 'packing' ? 'packing' : 'direct');
      else if (action === 'flow-apply-preset') applyFlowPreset(btn.getAttribute('data-flow-scope') === 'item' ? 'item' : 'cat', btn.getAttribute('data-flow-item') || '', btn.getAttribute('data-preset') || '');
      else if (action === 'flow-import-local') importLocalFlows();
    }

    function setFlowDraftMode(scope, itemName, mode) {
      var m = state.flowModal;
      if (!m || !m.draft) return;
      if (scope === 'item') {
        var k = m.cat + '__' + itemName;
        var curE = isObject(m.draft.itemFlows[k]) ? normalizeFlowEntry(m.draft.itemFlows[k]) : defaultFlow();
        var hasFields = curE.producers.length > 0 || curE.packers.length > 0 || curE.distributors.length > 0;
        var base = (mode === 'packing' && !hasFields) ? defaultPackingFlow() : curE;
        flowDraftSet('item', itemName, { mode: mode, producers: base.producers, packers: base.packers, packer: base.packer, distributors: base.distributors });
      } else {
        var curC = flowDraftEntry('cat', '');
        var hasC = curC.producers.length > 0 || curC.packers.length > 0 || curC.distributors.length > 0;
        var baseC = (mode === 'packing' && !hasC) ? defaultPackingFlow() : curC;
        flowDraftSet('cat', '', { mode: mode, producers: baseC.producers, packers: baseC.packers, packer: baseC.packer, distributors: baseC.distributors });
      }
      m.error = '';
      renderFlowDialog();
    }

    function applyFlowPreset(scope, itemName, presetKey) {
      var m = state.flowModal;
      if (!m || !m.draft) return;
      var preset = null;
      FLOW_PRESETS.forEach(function (p) { if (p.key === presetKey) preset = p; });
      if (!preset) return;
      flowDraftSet(scope, itemName, { mode: 'packing', producers: preset.producers.slice(), packers: (preset.packers || [preset.packer]).slice(), packer: preset.packer, distributors: preset.distributors.slice() });
      m.error = '';
      renderFlowDialog();
    }

    function handleInput(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-prod-input]')) {
        if (isReadOnly()) return;
        var cat = t.getAttribute('data-cat');
        var name = t.getAttribute('data-name');
        var flowCol = t.getAttribute('data-flow-col');
        var col = flowCol || colsForCat(cat)[Number(t.getAttribute('data-col-idx'))];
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
      } else if (t.matches('[data-prod-accum-search]')) {
        state.accum.search = t.value;
        renderAccumResults();
      } else if (t.matches('[data-prod-rec-search]')) {
        state.rec.search = t.value;
        var clearBtn = recBarHost.querySelector('[data-prod-action="rec-clear"]');
        if (clearBtn) clearBtn.hidden = !(state.rec.date || state.rec.category || state.rec.search);
        renderRecordsTable();
      } else if (t.matches('[data-items-field]')) {
        var ridx = Number(t.getAttribute('data-idx'));
        var field = t.getAttribute('data-items-field');
        var itemRow = state.itemsDraft && state.itemsDraft[ridx];
        if (itemRow && (field === 'name' || field === 'price')) {
          itemRow[field] = t.value;
          updateItemsDraftSummary();
        }
      }
    }

    function handleChange(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-prod-date]')) { changeDate(t.value); return; }
      if (t.matches('[data-prod-accum-category]')) { state.accum.category = t.value; renderAccumTab(); return; }
      if (t.matches('[data-prod-settle-category]')) { state.settle.category = t.value; renderSettleTab(); return; }
      if (t.matches('[data-prod-accum-from]')) { state.accum.customFrom = t.value; renderAccumTab(); return; }
      if (t.matches('[data-prod-accum-to]')) { state.accum.customTo = t.value; renderAccumTab(); return; }
      if (t.matches('[data-prod-settle-from]')) { state.settle.customFrom = t.value; renderSettleTab(); return; }
      if (t.matches('[data-prod-settle-to]')) { state.settle.customTo = t.value; renderSettleTab(); return; }
      if (t.matches('[data-prod-rec-date]')) { state.rec.date = t.value; renderRecordsTab(); return; }
      if (t.matches('[data-prod-rec-category]')) { state.rec.category = t.value; renderRecordsTab(); return; }

      /* ---- 흐름 설정 모달 ---- */
      if (t.matches('[data-flow-mode-select]')) {
        var m = state.flowModal;
        if (!m || !m.draft) return;
        var itemName = t.getAttribute('data-flow-item') || '';
        var key = m.cat + '__' + itemName;
        var val = t.value;
        if (val === '') {
          delete m.draft.itemFlows[key];
        } else if (val === 'direct') {
          var prevD = isObject(m.draft.itemFlows[key]) ? normalizeFlowEntry(m.draft.itemFlows[key]) : defaultFlow();
          m.draft.itemFlows[key] = normalizeFlowEntry({ mode: 'direct', producers: prevD.producers, packers: prevD.packers, packer: prevD.packer, distributors: prevD.distributors });
        } else if (val === 'packing') {
          var prevP = isObject(m.draft.itemFlows[key]) ? normalizeFlowEntry(m.draft.itemFlows[key]) : null;
          if (prevP && (prevP.producers.length || prevP.packers.length || prevP.distributors.length)) {
            m.draft.itemFlows[key] = normalizeFlowEntry({ mode: 'packing', producers: prevP.producers, packers: prevP.packers, packer: prevP.packer, distributors: prevP.distributors });
          } else {
            m.draft.itemFlows[key] = defaultPackingFlow();
          }
        }
        m.error = '';
        renderFlowDialog();
        return;
      }
      if (t.matches('[data-flow-check]')) {
        var m2 = state.flowModal;
        if (!m2 || !m2.draft) return;
        var scope = t.getAttribute('data-flow-scope') === 'item' ? 'item' : 'cat';
        var fItem = t.getAttribute('data-flow-item') || '';
        var field = t.getAttribute('data-flow-field') || '';
        var entry = flowDraftEntry(scope, fItem);
        if (!entry) return;
        var list = Array.isArray(entry[field]) ? entry[field].slice() : [];
        var at = list.indexOf(t.value);
        if (t.checked) { if (at < 0) list.push(t.value); } else if (at >= 0) list.splice(at, 1);
        if (field === 'packers') {
          /* root-v15: 포장한 곳(포장) 복수 체크 — packer 는 normalizeFlowEntry 가 packers[0] 으로 맞춘다 */
          flowDraftSet(scope, fItem, { mode: 'packing', producers: entry.producers, packers: list, packer: list[0] || '', distributors: entry.distributors });
        } else {
          flowDraftSet(scope, fItem, { mode: 'packing', producers: field === 'producers' ? list : entry.producers, packers: entry.packers, packer: entry.packer, distributors: field === 'distributors' ? list : entry.distributors });
        }
        m2.error = '';
        renderFlowDialog();
        return;
      }
      if (t.matches('[data-flow-packer]')) {
        var m3 = state.flowModal;
        if (!m3 || !m3.draft) return;
        var scope3 = t.getAttribute('data-flow-scope') === 'item' ? 'item' : 'cat';
        var fItem3 = t.getAttribute('data-flow-item') || '';
        var entry3 = flowDraftEntry(scope3, fItem3);
        if (!entry3) return;
        flowDraftSet(scope3, fItem3, { mode: 'packing', producers: entry3.producers, packers: t.value ? [t.value] : [], packer: t.value, distributors: entry3.distributors });
        m3.error = '';
        renderFlowDialog();
        return;
      }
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

    startFlowSettingsSync();
    loadInitial();

    return function cleanup() {
      state.destroyed = true;
      if (catalogUnsub) { try { catalogUnsub(); } catch (e) { /* ignore */ } }
      if (newDataUnsub) { try { newDataUnsub(); } catch (e) { /* ignore */ } }
      if (flowSettingsUnsub) { try { flowSettingsUnsub(); } catch (e) { /* ignore */ } }
      container.removeEventListener('click', handleClick);
      container.removeEventListener('input', handleInput);
      container.removeEventListener('change', handleChange);
      container.removeEventListener('keydown', handleKeydown);
      container.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }

  WS.views.production = {
    mount: mount,
    helpers: {
      DEFAULT_CATS: DEFAULT_CATS,
      DEPRECATED_EMPTY_CATS: DEPRECATED_EMPTY_CATS,
      COLS: COLS,
      MAX_QTY: MAX_QTY,
      getCatDisplayLabel: getCatDisplayLabel,
      colsForCat: colsForCat,
      sanitizeQty: sanitizeQty,
      shiftDate: shiftDate,
      normalizeProdData: normalizeProdData,
      hasProdData: hasProdData,
      getCategories: getCategories,
      siteExtraCategoryList: siteExtraCategoryList,
      isSiteExtraCategory: isSiteExtraCategory,
      catHasQuantity: catHasQuantity,
      isDeprecatedEmptyCat: isDeprecatedEmptyCat,
      cleanDeprecatedEmptyCats: cleanDeprecatedEmptyCats,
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
      buildProductionSave: buildProductionSave,
      buildMigrationData: buildMigrationData,
      /* 확장 탭(누적 집계 · 결산 · 저장 기록) · 바둑판 분류 그리드 · 목록 편집 헬퍼 */
      STORE_SHORT: STORE_SHORT,
      PERIOD_PRESETS: PERIOD_PRESETS,
      PROD_TABS: PROD_TABS,
      catGridFillers: catGridFillers,
      uniqueList: uniqueList,
      validDateKeys: validDateKeys,
      prodDataDateRange: prodDataDateRange,
      resolvePeriod: resolvePeriod,
      daysBetweenInclusive: daysBetweenInclusive,
      priceValue: priceValue,
      storeForCol: storeForCol,
      computeAccum: computeAccum,
      sortAccumRows: sortAccumRows,
      computeSettlement: computeSettlement,
      sortSettleRows: sortSettleRows,
      filterRecords: filterRecords,
      recordCategories: recordCategories,
      csvCell: csvCell,
      buildCsv: buildCsv,
      sanitizeFilename: sanitizeFilename,
      buildAccumCsvRows: buildAccumCsvRows,
      buildSettleCsvRows: buildSettleCsvRows,
      buildDailyCsvRows: buildDailyCsvRows,
      parsePriceInput: parsePriceInput,
      buildItemsDraft: buildItemsDraft,
      buildItemsPatch: buildItemsPatch,
      /* 흐름 유형(일반 / 포장실 경유) 헬퍼 */
      FLOW_STORE_KEY: FLOW_STORE_KEY,
      FLOW_SETTINGS_PATH: FLOW_SETTINGS_PATH,
      flowFirebaseAvailable: flowFirebaseAvailable,
      buildFlowSettingsPayload: buildFlowSettingsPayload,
      FLOW_STORES: FLOW_STORES,
      FLOW_PACKERS: FLOW_PACKERS,
      FLOW_PRESETS: FLOW_PRESETS,
      FLOW_MODE_LABEL: FLOW_MODE_LABEL,
      defaultFlow: defaultFlow,
      defaultPackingFlow: defaultPackingFlow,
      normalizeFlowEntry: normalizeFlowEntry,
      sanitizeFlowConfig: sanitizeFlowConfig,
      sanitizeItemFlows: sanitizeItemFlows,
      sanitizeFlows: sanitizeFlows,
      flowSignature: flowSignature,
      resolveFlow: resolveFlow,
      flowColKeys: flowColKeys,
      flowColKind: flowColKind,
      flowColLabel: flowColLabel,
      flowColAria: flowColAria,
      computeFlowTotals: computeFlowTotals,
      computePrevLeftover: computePrevLeftover,
      flowLeftoverInfo: flowLeftoverInfo,
      flowLeftoverFromTotals: flowLeftoverFromTotals,
      flowPrevText: flowPrevText,
      legacyColsSum: legacyColsSum,
      validateFlowEntry: validateFlowEntry,
      flowConfigPatchValue: flowConfigPatchValue,
      buildFlowPatch: buildFlowPatch,
      readPreviewFlows: readPreviewFlows,
      writePreviewFlows: writePreviewFlows
    }
  };
})();
