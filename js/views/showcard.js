/*
 * 쇼카드 및 POP 스튜디오 (root-v15 · 6탭 · 6종 통합 디자인 신청 + 피오피 스튜디오 + 이미지 A4 인쇄)
 * ------------------------------------------------------------
 * 1) 점포 신청 (기본 진입) — root-v14 · 6종 통합 영수증형 장바구니 일괄 신청
 *    - 왼쪽 입력 상단에 신청 종류 6종 버튼: 쇼카드 | 피오피 | 배너(실사 출력) | 케익 토퍼 | 라벨출력 | 기타
 *      선택한 종류에 따라 입력 필드만 전환됩니다. (쇼카드일 때만 미니 실시간 미리보기 표시)
 *    - 쇼카드: 점포 → 제품 검색 → 사이즈(표준 90×60 · 작은 85×48 · 쿠키 60×60) → 디자인(기본/시즌1/시즌2)
 *      → 원산지 표시 유무 · 코팅 O/X · 수량 1~20 → 요청 사항(선택) → [+ 추가하기]
 *    - 피오피: 크기(A3/A4/A5/A6) · 방향(가로/세로) · 수량 · 공통 내용 · 코팅(O/X) · 요청 사항(선택) (안내: 상단 여백은 A5에만 적용됩니다.)
 *    - 배너(실사 출력): 출력 규격 5종(현수막·폼보드·행사용 1/2·기타) · 수량 · 요청 사항(선택)
 *    - 케익 토퍼: 토퍼 문구 4종 · 수량 (안내: 수량은 재고 상황에 따라 달라집니다.)
 *    - 라벨출력: 라벨 크기 4종(v3560/v3510/v3320/v3420) · 품목명 · 수량 · 요청 사항(선택)
 *    - 기타: 요청 사항(필수)
 *    - [+ 추가하기]는 오른쪽 영수증 신청서에 종류 배지(쇼카드/피오피/배너/토퍼/라벨/기타)와 함께 담습니다.
 *      같은 옵션 조합은 새 줄 없이 수량만 합산합니다.
 *    - 오른쪽 영수증 신청서(HARE,HARE 디자인 신청서): 분류 요약
 *      `쇼카드 N건 → A4 출력함 · 기타 디자인 M건 → 디자인 요청함` · [신청하기] 1회 클릭으로 자동 분기 전송합니다.
 *      - 쇼카드 → shared/catalog/showcardRequests (A4 출력함)
 *      - 피오피·배너·케익 토퍼·라벨출력·기타 → shared/catalog/designRequests (디자인 요청함)
 *      (관리자 실시간 모드는 경로별 store.update 1회 batch patch, 비로그인/직원은 localStorage)
 *    - 영수증 초안은 localStorage('hare-ws-showcard-draft-receipt')에 자동 보존됩니다. (운영 DB 자동 write 0건)
 *    - 점포별 별도 금액(storePrices / 점포별금액)이 카탈로그에 있으면 기본 금액보다 우선 적용
 * 2) A4 출력함
 *    - 대기/완료 필터 · 점포 필터 · 사이즈별 묶음 탭
 *    - 같은 사이즈끼리 A4(210×297mm) 한 장에 자동 배치(점선 재단선 포함)
 *        표준  90×60mm → 2열 × 4행 = 8장/페이지
 *        작은  85×48mm → 2열 × 5행 = 10장/페이지
 *        쿠키  60×60mm → 3열 × 4행 = 12장/페이지
 *    - root-v13: A4 시트를 CSS grid(열 수 고정 · 가운데 정렬 블록)로 배치해 마지막 줄의 홀수 카드도 왼쪽부터 차례로 정렬
 *    - [A4 인쇄 / PDF] window.print() (@media print 에서 헤더·탭·버튼 숨기고 A4 시트만 출력)
 *    - [전체 완료 처리] · 개별 삭제/수정
 *    - 접이식 [임시 저장함] — 현재 선택 카드 / A4 출력함 묶음을 이름을 붙여 저장하고
 *      다시 [출력함에 추가](1장 / 전체 묶음) · 삭제 · JSON 가져오기/내보내기
 * 3) 디자인 요청함 (root-v14)
 *    - 신청 종류: 피오피 · 배너(실사 출력) · 케익 토퍼 · 라벨출력 · 기타 (쇼카드는 기존 A4 출력함)
 *    - 상단 요약(진행 중 N건 · 시작 전 M건 · 완료 K건) · 점포 필터(전체/전 지점/둔산/갤러리아/도안/건양대/유성/둔곡)
 *      · 상태 필터(전체/시작 전/진행 중/완료) · 정렬(최신순/오래된순)
 *    - 날짜별 그룹 카드(예: 2026년 12월 28일 월 · 1건) · 점포 배지 · 종류 제목 · 핵심 스펙 · 요청 시간 · 상태 배지
 *      · 관리자 의견 메모 · 관리자/권한 보유 시 상태 변경 / 의견 수정 / 수정 / 삭제
 *    - 저장: shared/catalog/designRequests 실시간 읽기(공개) · 관리자만 쓰기 · 이 기기 fallback localStorage('hare-ws-design-requests')
 *    - [기존 신청 3건 불러오기] — 클릭 시에만 누락된 기존 신청을 store.update 1회 batch(로컬은 localStorage)로 가져옵니다. (자동 write 0건)
 * 3-1) 피오피 (root-v15 · js/views/pop-studio.js)
 *    - 별도 사이트였던 HAREHARE POP Studio를 탭 안으로 통합 (4종 템플릿 · 용지 A6~A2 · 자유 편집 대지 ·
 *      공통 제품 목록 연동 · 글자 스타일 px/pt · 이미지 편집 · 출력 미리보기/A2 분할 출력 · 템플릿 보관함)
 *    - 저장은 localStorage('hare-ws-pop-templates')만 사용 (운영 DB 자동 write 0건)
 * 4) 이미지 A4 인쇄 (root-v15 · 기존 '미리보기 · 원산지' 탭 정리)
 *    - 원라벨 관리(등록/수정/삭제)는 '원산지(원라벨 관리)' 게시판에서 하고, 여기서는 안내 링크만 제공합니다.
 *    - 쇼카드 이미지(배경 디자인 8종) · 원라벨 라벨 사진 · 직접 업로드한 쇼카드 이미지를 골라
 *      A4 한 장에 자동 배치(열 2/3/4 · 여백 · 재단선 점선)해 인쇄합니다.
 *    - 기존 '점포 신청 → A4 출력함'의 원산지 데이터 자동 연결은 그대로 유지됩니다.
 * 5) 관리 (root-v12 + root-v13)
 *    - 예전 원본 쇼카드 앱(https://harebakery-cmd.github.io/showcard/)의 디자인 · 폰트 · 좌표 · 프리셋 이식
 *    - root-v13: 배경 디자인 이미지(PNG 8종) 변경 위치 안내 박스(GitHub hare-allergen images/showcard)
 *    - 기본 쇼카드 / 시즌 쇼카드 모드 · 카드 종류별 크기(mm) · 항목별 크기(pt)/줄간격/색상/정렬
 *    - 항목별 X/Y 좌표 미세조정(▲▼◀▶ + 초기화) · 스타일 프리셋 슬롯(stylePresets.list1/list2) · 실시간 미니 미리보기
 *    - 관리자(canManageCatalog)만 저장/초기화 — 일반/비로그인은 읽기 전용 미리보기 + 잠금 안내
 *    - [저장] 은 변경이 있을 때만 활성화되며 store.update(CATALOG_PATH, { showcardSettings }) 1회 최소 patch
 *
 * 디자인은 예전 쇼카드 앱의
 *  - 실제 배경 디자인 이미지(hare-allergen/images/showcard/{type}.png) + CardFrame SVG 폴백
 *  - Freesentation 웹폰트(3Light~9Black) · 절대 좌표(translate(-50%,-50%) 중심 앵커) · pt/mm 실제 단위
 *  - 가격 표기("2,8") · 시즌 배경/장식 · no-origin 레이아웃
 *  을 그대로 재현했습니다.
 *
 * 저장 경로: harewsharePortal/shared/catalog/showcardRequests/{id}
 *            harewsharePortal/shared/catalog/designRequests/{id} (root-v14 · 디자인 요청함)
 *            harewsharePortal/shared/catalog/showcardSettings (root-v12 · 관리자 저장)
 *            harewsharePortal/shared/catalog/showcardSaved/{id} (root-v12 · 임시 저장함)
 *  - shared/catalog 는 읽기 공개 · 쓰기 관리자(hare01/active admin) 규칙이라
 *    읽기는 실시간 구독(onValue)으로 동작하고, 쓰기는 관리자만 가능합니다.
 *  - 비로그인/일반 직원은 localStorage('hare-ws-showcard-requests' / 'hare-ws-showcard-saved' /
 *    'hare-ws-showcard-settings')에 저장하며 "규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간" 안내를 표시합니다.
 *  - 로드·구독·미리보기 시 자동 write 0건 (사용자가 신청/완료/삭제/저장할 때만 저장).
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var store = WS.store;
  var cfg = WS.config;
  var productsLayer = WS.products;
  var esc = util.esc;

  var SELECTED_KEY = 'hare-ws-showcard-product';
  var REQUESTS_KEY = 'hare-ws-showcard-requests';
  var SETTINGS_KEY = 'hare-ws-showcard-settings';
  var SAVED_KEY = 'hare-ws-showcard-saved';
  var RECEIPT_KEY = 'hare-ws-showcard-draft-receipt';
  var DESIGN_KEY = 'hare-ws-design-requests';
  var CATALOG_PATH = (cfg.paths && cfg.paths.catalog) || 'hareharePortal/shared/catalog';
  var REQUESTS_PATH = (cfg.paths && cfg.paths.catalogShowcardRequests)
    || (((cfg.paths && cfg.paths.catalog) || 'hareharePortal/shared/catalog') + '/showcardRequests');
  var DESIGN_PATH = (cfg.paths && cfg.paths.catalogDesignRequests) || (CATALOG_PATH + '/designRequests');
  var SETTINGS_PATH = (cfg.paths && cfg.paths.catalogShowcardSettings) || (CATALOG_PATH + '/showcardSettings');
  var SAVED_PATH = (cfg.paths && cfg.paths.catalogShowcardSaved) || (CATALOG_PATH + '/showcardSaved');
  var SHOWCARD_URL = 'https://harebakery-cmd.github.io/showcard/';
  var QUICK_LIMIT = 8;
  var MAX_QTY = 20;

  /* ---------------- 사이즈 3종 · A4 자동 배치 규격 ---------------- */
  var SIZES = {
    std:    { key: 'std',    label: '표준', dims: '90×60mm', w: 90, h: 60, cols: 2, rows: 4, perPage: 8 },
    small:  { key: 'small',  label: '작은', dims: '85×48mm', w: 85, h: 48, cols: 2, rows: 5, perPage: 10 },
    cookie: { key: 'cookie', label: '쿠키', dims: '60×60mm', w: 60, h: 60, cols: 3, rows: 4, perPage: 12 }
  };
  var SIZE_KEYS = ['std', 'small', 'cookie'];

  var SEASONS = {
    basic: { key: 'basic', label: '기본' },
    s1:    { key: 's1',    label: '시즌1' },
    s2:    { key: 's2',    label: '시즌2' }
  };
  var SEASON_KEYS = ['basic', 's1', 's2'];

  /* ---------------- root-v14 · 6종 통합 신청 종류 · 디자인 요청 규격 ---------------- */
  var REQUEST_TYPES = [
    { key: 'showcard', label: '쇼카드', badge: '쇼카드' },
    { key: 'pop',      label: '피오피', badge: '피오피' },
    { key: 'banner',   label: '배너(실사 출력)', badge: '배너' },
    { key: 'topper',   label: '케익 토퍼', badge: '토퍼' },
    { key: 'label',    label: '라벨출력', badge: '라벨' },
    { key: 'etc',      label: '기타', badge: '기타' }
  ];
  var REQUEST_TYPE_KEYS = REQUEST_TYPES.map(function (t) { return t.key; });
  var DESIGN_TYPES = {
    pop:    { key: 'pop',    label: '피오피',       badge: '피오피' },
    banner: { key: 'banner', label: '배너(실사 출력)', badge: '배너' },
    topper: { key: 'topper', label: '케익 토퍼',     badge: '토퍼' },
    label:  { key: 'label',  label: '라벨출력',     badge: '라벨' },
    etc:    { key: 'etc',    label: '기타',         badge: '기타' }
  };
  var DESIGN_TYPE_KEYS = ['pop', 'banner', 'topper', 'label', 'etc'];
  var DESIGN_STATUS = {
    before:   { key: 'before',   label: '시작 전', cls: 'sc-dsr-status-before' },
    progress: { key: 'progress', label: '진행 중', cls: 'sc-dsr-status-progress' },
    done:     { key: 'done',     label: '완료',    cls: 'sc-dsr-status-done' }
  };
  var DESIGN_STATUS_KEYS = ['before', 'progress', 'done'];
  var POP_SIZES = ['A3', 'A4', 'A5', 'A6'];
  var POP_ORIENTATIONS = ['가로', '세로'];
  var BANNER_SPECS = [
    { key: 'banner-1075', label: '1075 × 2105 mm · 사방타공 O · 현수막' },
    { key: 'banner-980',  label: '980 × 340 mm · 폼보드 · 시즌용' },
    { key: 'banner-3000', label: '3000 × 800 mm · 행사용 1' },
    { key: 'banner-3800', label: '3800 × 600 mm · 행사용 2' },
    { key: 'banner-etc',  label: '기타' }
  ];
  var TOPPER_MESSAGES = ['해피벌스데이', '사랑해요', '감사해요', '축하해요'];
  var LABEL_SIZES = [
    { key: 'v3560', label: 'v3560 (189개) · 선물용 이름표', desc: '선물용 이름표' },
    { key: 'v3510', label: 'v3510 (65개) · 서비스 스티커', desc: '서비스 스티커' },
    { key: 'v3320', label: 'v3320 (18개) · 하레치즈라벨, 갤 선물주문', desc: '하레치즈라벨, 갤 선물주문' },
    { key: 'v3420', label: 'v3420 (84개) · 갤 모찌스티커', desc: '갤 모찌스티커' }
  ];
  var POP_NOTICE = '상단 여백은 A5에만 적용됩니다.';
  var TOPPER_NOTICE = '수량은 재고 상황에 따라 달라집니다.';
  var DESIGN_MAX_QTY = 999;
  /* 기존 디자인 신청 3건 (2027-01-01 이전 사이트에서 옮겨온 기록 · 버튼 클릭 시에만 저장) */
  var LEGACY_DESIGN_REQUESTS = [
    {
      id: 'legacy-20261228-gyh-label', type: 'label', storeId: 'kundae', qty: 15, status: 'progress',
      adminMemo: '라벨지 주문 중', createdAt: '2026-12-28T07:44:00.000Z', createdBy: '기존 신청', updatedAt: '',
      fields: { labelSize: 'v3510', itemName: '서비스스티커', note: '' }
    },
    {
      id: 'legacy-20261211-all-etc', type: 'etc', storeId: '', qty: 1, status: 'progress',
      adminMemo: '친절직원+고객의소리 합치는 중', createdAt: '2026-12-11T06:57:00.000Z', createdBy: '기존 신청', updatedAt: '',
      fields: { note: '친절 직원 사원 패널 + 사원명 + 사유' }
    },
    {
      id: 'legacy-20261205-dg-etc', type: 'etc', storeId: 'dungok', qty: 1, status: 'before',
      adminMemo: '', createdAt: '2026-12-05T03:51:00.000Z', createdBy: '기존 신청', updatedAt: '',
      fields: { note: '문보라 사물함,신발장 이름표' }
    }
  ];

  /* A4 세로 210×297mm — 카드 블록(가로 170~180mm × 세로 240mm)을 가운데 배치 */
  var A4 = { w: 210, h: 297, padTop: 28.5, padBottom: 28.5 };

  /* 예전 쇼카드 기준 필드 위치 (% of card, 중심 앵커) · 필드 상자 폭(%) */
  var FIELD_WIDTH = { description: 92, name: 94, origin: 56, price: 42, allergen: 94 };
  var CARD_POS = {
    std:    { description: { x: 50, y: 13 }, name: { x: 50, y: 29 }, origin: { x: 34, y: 63 }, price: { x: 79, y: 57 }, allergen: { x: 50, y: 90 } },
    small:  { description: { x: 50, y: 14 }, name: { x: 50, y: 30 }, origin: { x: 34, y: 64 }, price: { x: 79, y: 57 }, allergen: { x: 50, y: 90 } },
    cookie: { description: { x: 50, y: 11 }, name: { x: 50, y: 32 }, origin: { x: 50, y: 66 }, price: { x: 50, y: 79 }, allergen: { x: 50, y: 92 } }
  };

  var STORE_SHORT_OVERRIDE = { kundae: '건양대' };

  /* ============================================================
   * root-v12 · 예전 쇼카드 원본 디자인 · 폰트 · 좌표 · 프리셋 이식
   *  - 기본값은 예전 운영 DB(showcard_settings.json)의 실제 값 그대로
   *  - 모든 좌표는 카드 폭/높이 대비 % (translate(-50%,-50%) 중심 앵커)
   *  - 폰트 크기는 pt, 카드 크기는 mm 실제 단위 그대로 사용
   * ============================================================ */
  var DESIGN_BASE_URL = 'https://harebakery-cmd.github.io/hare-allergen/images/showcard/';
  var FONT_STACK_FREESENTATION = "'Freesentation', 'Pretendard', -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', sans-serif";

  /* 예전 원본의 카드 종류 8종 (기본 4 + 시즌 4) */
  var CARD_TYPE_LIST = [
    { id: 'standard',      label: '표준',           short: '표준',     mode: 'basic',  size: 'std',    season: 'basic', showOrigin: true },
    { id: 'small',         label: '작은사이즈',       short: '작은',     mode: 'basic',  size: 'small',  season: 'basic', showOrigin: true },
    { id: 'cookie',        label: '쿠키사이즈',       short: '쿠키',     mode: 'basic',  size: 'cookie', season: 'basic', showOrigin: true },
    { id: 'no-origin',     label: '원산지 없는 버전', short: '원산지 OFF', mode: 'basic',  size: 'std',    season: 'basic', showOrigin: false },
    { id: 'season',        label: '시즌1 표준',       short: '시즌1 표준', mode: 'season', size: 'std',    season: 's1',    showOrigin: true },
    { id: 'season-2',      label: '시즌2 표준',       short: '시즌2 표준', mode: 'season', size: 'std',    season: 's2',    showOrigin: true },
    { id: 'season-small',  label: '시즌1 작은',       short: '시즌1 작은', mode: 'season', size: 'small',  season: 's1',    showOrigin: true },
    { id: 'season-cookie', label: '시즌1 쿠키',       short: '시즌1 쿠키', mode: 'season', size: 'cookie', season: 's1',    showOrigin: true }
  ];
  var CARD_TYPE_KEYS = CARD_TYPE_LIST.map(function (t) { return t.id; });
  var CARD_TYPE_BY_ID = {};
  CARD_TYPE_LIST.forEach(function (t) { CARD_TYPE_BY_ID[t.id] = t; });

  /* root-v13 · 관리 탭 배경 디자인 이미지 변경 안내 (실제 DESIGN_BASE_URL · CARD_TYPE_LIST 와 1:1) */
  var BG_GUIDE_URL = 'https://github.com/harebakery-cmd/hare-allergen/tree/main/images/showcard';
  var BG_GUIDE_FILES = [
    { file: 'standard.png',      label: '표준',       dims: '90×60' },
    { file: 'small.png',         label: '작은',       dims: '85×48' },
    { file: 'cookie.png',        label: '쿠키',       dims: '60×60' },
    { file: 'no-origin.png',     label: '원산지 OFF', dims: '90×60' },
    { file: 'season.png',        label: '시즌1',      dims: '90×60' },
    { file: 'season-2.png',      label: '시즌2',      dims: '90×60' },
    { file: 'season-small.png',  label: '시즌 작은',  dims: '85×48' },
    { file: 'season-cookie.png', label: '시즌 쿠키',  dims: '60×60' }
  ];
  var BG_GUIDE_TIP = '같은 파일명과 권장 비율(mm)으로 덮어쓰기 업로드하면 배포 후 자동 반영됩니다. 바뀐 직후 안 보이면 새로고침(캐시 갱신)해 주세요.';

  /* 관리 탭에서 항목별로 편집하는 필드 (원본 필드 키 · pt 크기 키 · 한글 라벨) */
  var MANAGE_FIELDS = [
    { key: 'description', label: '제품 설명',          sizeKey: 'descriptionSize', min: 4, max: 48, step: 0.5 },
    { key: 'name',        label: '제품명',            sizeKey: 'nameSize',        min: 6, max: 56, step: 0.5 },
    { key: 'origin',      label: '원산지 표기',        sizeKey: 'originSize',      min: 4, max: 40, step: 0.5 },
    { key: 'price',       label: '가격',              sizeKey: 'priceSize',       min: 6, max: 56, step: 0.5 },
    { key: 'allergen',    label: '하단 표기 (알레르기)', sizeKey: 'allergenSize',    min: 4, max: 30, step: 0.5 }
  ];
  var MANAGE_FIELD_BY_KEY = {};
  MANAGE_FIELDS.forEach(function (f) { MANAGE_FIELD_BY_KEY[f.key] = f; });
  var MANAGE_MODES = [{ key: 'basic', label: '기본 쇼카드' }, { key: 'season', label: '시즌 쇼카드' }];
  var PRESET_SLOTS = [{ key: 'list1', label: '리스트 1' }, { key: 'list2', label: '리스트 2' }];
  var ALIGN_OPTIONS = [{ key: 'left', label: '왼쪽' }, { key: 'center', label: '가운데' }, { key: 'right', label: '오른쪽' }];

  /* 예전 운영 DB(showcard_settings.json) 기본값 — 카드 크기(mm) */
  var DEFAULT_SIZES = {
    'cookie': { width: 60, height: 60 },
    'no-origin': { width: 90, height: 60 },
    'season': { width: 90, height: 60 },
    'season-2': { width: 90, height: 60 },
    'season-cookie': { width: 60, height: 60 },
    'season-small': { width: 85, height: 48 },
    'small': { width: 85, height: 48 },
    'standard': { width: 90, height: 60 }
  };
  /* 예전 운영 DB 기본값 — 카드 종류별 텍스트 좌표 (% · 중심 앵커) */
  var DEFAULT_POSITIONS = {
    'cookie': { allergen: { x: 50, y: 84 }, description: { x: 50, y: 18 }, name: { x: 50, y: 28 }, origin: { x: 50, y: 50 }, price: { x: 86, y: 48 } },
    'no-origin': { allergen: { x: 50, y: 90 }, description: { x: 50, y: 59 }, name: { x: 50, y: 35 }, origin: { x: 50, y: 69 }, price: { x: 62, y: 65 } },
    'season': { allergen: { x: 50, y: 80 }, description: { x: 50, y: 29 }, name: { x: 50, y: 40 }, origin: { x: 50, y: 55 }, price: { x: 62, y: 70 } },
    'season-2': { allergen: { x: 75, y: 88 }, description: { x: 50, y: 12 }, name: { x: 50, y: 39 }, origin: { x: 45, y: 59 }, price: { x: 65, y: 61 } },
    'season-cookie': { allergen: { x: 74, y: 88 }, description: { x: 50, y: 12 }, name: { x: 50, y: 32 }, origin: { x: 44, y: 46 }, price: { x: 72, y: 49 } },
    'season-small': { allergen: { x: 50, y: 85 }, description: { x: 50, y: 18 }, name: { x: 50, y: 33 }, origin: { x: 50, y: 50 }, price: { x: 60, y: 65 } },
    'small': { allergen: { x: 50, y: 85 }, description: { x: 50, y: 19 }, name: { x: 50, y: 29 }, origin: { x: 50, y: 57 }, price: { x: 70, y: 69 } },
    'standard': { allergen: { x: 50, y: 84 }, description: { x: 50, y: 18 }, name: { x: 50, y: 29 }, origin: { x: 50, y: 55 }, price: { x: 67, y: 66 } }
  };
  /* 예전 운영 DB styleProfiles.basic / .season */
  var DEFAULT_STYLE_PROFILES = {
    basic: {
      fonts: {"allergenSize": 7, "descriptionSize": 10.5, "nameSize": 20, "originSize": 8.5, "priceLabelSize": 0, "priceSize": 17},
      lineHeights: {"allergen": 1.2, "description": 1.3, "name": 1.15, "origin": 1.05, "price": 1},
      fontFamilies: {"price": "mw2yafyf3mu8j"},
      colors: {"allergen": "#868583", "description": "#8a7a6a", "name": "#231916", "origin": "#595757", "price": "#231916", "priceLabel": "#ff0000"},
      alignments: {"allergen": "center", "description": "center", "name": "center", "origin": "center", "price": "right"}
    },
    season: {
      fonts: {"allergenSize": 6, "descriptionSize": 10, "nameSize": 22, "originSize": 8, "priceLabelSize": 7, "priceSize": 18},
      lineHeights: {"allergen": 1.4, "description": 1.3, "name": 1, "origin": 1, "price": 1},
      fontFamilies: {"name": "mw4i1si5wug2q", "price": "mw4i1xviqm2b5"},
      colors: {"allergen": "#3b3535", "description": "#e33535", "name": "#272220", "origin": "#595757", "price": "#4e403b", "priceLabel": "#ff0000"},
      alignments: {"allergen": "center", "description": "center", "name": "center", "origin": "center", "price": "right"}
    }
  };
  /* 예전 운영 DB stylePresets (basic/season × list1/list2 — 구조 호환) */
  var DEFAULT_STYLE_PRESETS = {
    basic: {
      list1: {"alignments": {"allergen": "center", "description": "center", "name": "center", "origin": "center", "price": "right"}, "colors": {"allergen": "#868583", "description": "#8a7a6a", "name": "#231916", "origin": "#595757", "price": "#231916", "priceLabel": "#ff0000"}, "fontFamilies": {"price": "mw2yafyf3mu8j"}, "fonts": {"allergenSize": 7, "descriptionSize": 10.5, "nameSize": 20, "originSize": 8.5, "priceLabelSize": 0, "priceSize": 17}, "lineHeights": {"allergen": 1.2, "description": 1.3, "name": 1.15, "origin": 1.05, "price": 1}},
      list2: {"alignments": {"allergen": "center", "description": "center", "name": "center", "origin": "center", "price": "right"}, "colors": {"allergen": "#868583", "description": "#8a7a6a", "name": "#231916", "origin": "#595757", "price": "#231916", "priceLabel": "#ff0000"}, "fonts": {"allergenSize": 7, "descriptionSize": 10.5, "nameSize": 20, "originSize": 8, "priceLabelSize": 0, "priceSize": 17}, "lineHeights": {"allergen": 1.2, "description": 1.3, "name": 1.15, "origin": 1, "price": 1}}
    },
    season: {
      list1: {"alignments": {"allergen": "left", "description": "center", "name": "center", "origin": "left", "price": "right"}, "colors": {"allergen": "#3b3535", "description": "#8a7a6a", "name": "#4e403b", "origin": "#595757", "price": "#4e403b", "priceLabel": "#ff0000"}, "fontFamilies": {"name": "mw1dcj0g3fyn8", "price": "mw1dcj0g3fyn8"}, "fonts": {"allergenSize": 6, "descriptionSize": 7, "nameSize": 26, "originSize": 8, "priceLabelSize": 7, "priceSize": 18}, "lineHeights": {"allergen": 1.4, "description": 1.3, "name": 1.15, "origin": 1, "price": 1}},
      list2: {"alignments": {"allergen": "left", "description": "center", "name": "center", "origin": "left", "price": "right"}, "colors": {"allergen": "#3b3535", "description": "#8a7a6a", "name": "#4e403b", "origin": "#595757", "price": "#4e403b", "priceLabel": "#ff0000"}, "fontFamilies": {"name": "mw4i1si5wug2q", "price": "mw4i1xviqm2b5"}, "fonts": {"allergenSize": 6, "descriptionSize": 7, "nameSize": 26, "originSize": 8, "priceLabelSize": 7, "priceSize": 18}, "lineHeights": {"allergen": 1.4, "description": 1.3, "name": 1.15, "origin": 1, "price": 1}}
    }
  };

  function assign() {
    var out = {};
    for (var i = 0; i < arguments.length; i++) {
      var src = arguments[i];
      if (!src || typeof src !== 'object') continue;
      Object.keys(src).forEach(function (k) { out[k] = src[k]; });
    }
    return out;
  }

  function cloneJson(v) {
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; }
  }

  function numText(v) {
    var n = Number(v);
    if (!isFinite(n)) return '0';
    return String(Math.round(n * 1000) / 1000);
  }

  /* 원본 DEFAULT_STYLE_PROFILE (legacy 최상위 색상·폰트가 비었을 때의 안전한 폴백) */
  var DEFAULT_STYLE_PROFILE = {
    fonts: { descriptionSize: 7, nameSize: 20, originSize: 9, priceSize: 17, priceLabelSize: 6, allergenSize: 9 },
    lineHeights: { description: 1.3, name: 1.15, origin: 1.05, price: 1, allergen: 1.4 },
    fontFamilies: { description: null, name: null, origin: null, price: null, allergen: null },
    colors: { description: '#8a7a6a', name: '#231916', price: '#231916', priceLabel: '#ff0000', origin: '#595757', allergen: '#868583' },
    alignments: { description: 'center', name: 'center', origin: 'center', price: 'center', allergen: 'center' }
  };

  var DEFAULT_SETTINGS = {
    sizes: cloneJson(DEFAULT_SIZES),
    fonts: { allergenSize: 9, descriptionSize: 7, nameSize: 20, originSize: 9, priceLabelSize: 6, priceSize: 17 },
    lineHeights: { allergen: 1.4, description: 1.3, name: 1.15, origin: 1.05, price: 1 },
    fontFamilies: { description: null, name: null, origin: null, price: null, allergen: null },
    customFonts: [],
    descriptionColor: '#8a7a6a',
    nameColor: '#231916',
    priceColor: '#231916',
    originColor: '#595757',
    allergenColor: '#868583',
    positions: cloneJson(DEFAULT_POSITIONS),
    styleProfiles: cloneJson(DEFAULT_STYLE_PROFILES),
    stylePresets: cloneJson(DEFAULT_STYLE_PRESETS)
  };

  function getStyleMode(typeOrMode) {
    return String(typeOrMode || '').indexOf('season') === 0 ? 'season' : 'basic';
  }

  /* 원본 normalizeStyleProfile: legacy(최상위 fonts/lineHeights/색상) 위에 프로파일을 덮어씀 */
  function normalizeStyleProfile(profile, legacy) {
    var l = legacy || {};
    var legacyColors = {};
    if (l.descriptionColor) legacyColors.description = l.descriptionColor;
    if (l.nameColor) legacyColors.name = l.nameColor;
    if (l.priceColor) legacyColors.price = l.priceColor;
    if (l.originColor) legacyColors.origin = l.originColor;
    if (l.allergenColor) legacyColors.allergen = l.allergenColor;
    return {
      fonts: assign({}, DEFAULT_STYLE_PROFILE.fonts, l.fonts || {}, (profile || {}).fonts || {}),
      lineHeights: assign({}, DEFAULT_STYLE_PROFILE.lineHeights, l.lineHeights || {}, (profile || {}).lineHeights || {}),
      fontFamilies: assign({}, DEFAULT_STYLE_PROFILE.fontFamilies, l.fontFamilies || {}, (profile || {}).fontFamilies || {}),
      colors: assign({}, DEFAULT_STYLE_PROFILE.colors, legacyColors, (profile || {}).colors || {}),
      alignments: assign({}, DEFAULT_STYLE_PROFILE.alignments, (profile || {}).alignments || {})
    };
  }

  function getStyleProfile(settings, typeOrMode) {
    var s = settings || DEFAULT_SETTINGS;
    var mode = getStyleMode(typeOrMode);
    var saved = s.styleProfiles && s.styleProfiles[mode];
    return normalizeStyleProfile(saved, s);
  }

  /* 원본 mergeSettings: 저장된 설정 위에 기본값을 안전하게 덮어씀 */
  function mergeSettings(loaded) {
    var base = cloneJson(DEFAULT_SETTINGS);
    if (!loaded || typeof loaded !== 'object') return base;
    var out = assign({}, base, loaded);
    out.sizes = assign({}, base.sizes, loaded.sizes || {});
    out.fonts = assign({}, base.fonts, loaded.fonts || {});
    out.lineHeights = assign({}, base.lineHeights, loaded.lineHeights || {});
    out.fontFamilies = assign({}, base.fontFamilies, loaded.fontFamilies || {});
    out.customFonts = Array.isArray(loaded.customFonts) ? loaded.customFonts : [];
    out.positions = {};
    CARD_TYPE_KEYS.forEach(function (id) {
      out.positions[id] = assign({}, base.positions[id], (loaded.positions || {})[id] || {});
    });
    var lp = loaded.styleProfiles || {};
    out.styleProfiles = {
      basic: normalizeStyleProfile(lp.basic, out),
      season: normalizeStyleProfile(lp.season, out)
    };
    var lps = loaded.stylePresets || {};
    out.stylePresets = {
      basic: assign({ list1: null, list2: null }, lps.basic || {}),
      season: assign({ list1: null, list2: null }, lps.season || {})
    };
    return out;
  }

  function readLocalSettingsRaw() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return null;
      var raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (e) { return null; }
  }

  function readLocalSettings() {
    var raw = readLocalSettingsRaw();
    return raw ? mergeSettings(raw) : null;
  }

  function writeLocalSettings(settings) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings || DEFAULT_SETTINGS));
    } catch (e) { /* 저장할 수 없으면 이번 화면에서만 유지 */ }
  }

  /* 원본 getPos: 저장된 좌표 → 없으면 기본 좌표 → 최종 50,50 */
  function getPos(settings, typeKey, field) {
    var fallback = (DEFAULT_POSITIONS[typeKey] && DEFAULT_POSITIONS[typeKey][field]) || { x: 50, y: 50 };
    var saved = settings && settings.positions && settings.positions[typeKey] && settings.positions[typeKey][field];
    return saved || fallback;
  }

  function getCardSize(settings, typeKey, sizeKey) {
    var saved = settings && settings.sizes && settings.sizes[typeKey];
    if (saved && Number(saved.width) > 0 && Number(saved.height) > 0) {
      return { width: Number(saved.width), height: Number(saved.height) };
    }
    var d = DEFAULT_SIZES[typeKey];
    if (d) return { width: d.width, height: d.height };
    var s = SIZES[sizeKey] || SIZES.std;
    return { width: s.w, height: s.h };
  }

  /* 우리 카드(사이즈 3 × 시즌 3 × 원산지 ON/OFF) → 예전 원본 카드 종류(type) 매핑 */
  function cardTypeFor(sizeKey, season, showOrigin) {
    if (season === 'basic') {
      if (!showOrigin) return 'no-origin';
      return sizeKey === 'cookie' ? 'cookie' : (sizeKey === 'small' ? 'small' : 'standard');
    }
    if (season === 's2') {
      return sizeKey === 'std' ? 'season-2' : (sizeKey === 'cookie' ? 'season-cookie' : 'season-small');
    }
    return sizeKey === 'cookie' ? 'season-cookie' : (sizeKey === 'small' ? 'season-small' : 'season');
  }

  function designImageFor(typeKey) {
    return DESIGN_BASE_URL + (CARD_TYPE_BY_ID[typeKey] ? typeKey : 'standard') + '.png';
  }

  /* 원본 resolveFontFamily: 업로드 커스텀 폰트가 없으면 Freesentation 으로 폴백 */
  function resolveFontFamily(fieldKey, settings, profile) {
    var id = profile && profile.fontFamilies && profile.fontFamilies[fieldKey];
    if (!id || id === 'freesentation') return "'Freesentation', sans-serif";
    if (id === 'system-sans') return "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    if (id === 'serif') return "Georgia, 'Times New Roman', serif";
    if (id === 'monospace') return "Consolas, 'Courier New', monospace";
    var list = (settings && settings.customFonts) || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id && list[i].family) return "'" + list[i].family + "'";
    }
    return "'Freesentation', sans-serif";
  }

  /* 현재 화면(또는 테스트)에서 사용하는 활성 설정 접근자 — 마운트 시 state.settings.data 로 연결 */
  var activeSettingsProvider = null;
  function effectiveSettings(settings) {
    if (settings) return settings;
    if (activeSettingsProvider) {
      try {
        var s = activeSettingsProvider();
        if (s) return s;
      } catch (e) { /* ignore */ }
    }
    return DEFAULT_SETTINGS;
  }

  /* ---------------- 기본 유틸 ---------------- */
  function readSelectedId() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return '';
      return localStorage.getItem(SELECTED_KEY) || '';
    } catch (e) { return ''; }
  }

  function writeSelectedId(id) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      if (id) localStorage.setItem(SELECTED_KEY, String(id));
      else localStorage.removeItem(SELECTED_KEY);
    } catch (e) { /* ignore */ }
  }

  function clampQty(v) {
    var n = Math.round(Number(v));
    if (!isFinite(n) || n < 1) n = 1;
    if (n > MAX_QTY) n = MAX_QTY;
    return n;
  }

  function findCanonicalEntry(index, cid) {
    if (!index || !cid) return null;
    var entry = index.byId && index.byId[cid];
    if (!entry) return null;
    var canonId = entry.canonicalId || entry.id;
    return (index.byId && index.byId[canonId]) || entry;
  }

  function account() {
    return (WS.auth && typeof WS.auth.getAccount === 'function') ? WS.auth.getAccount() : null;
  }

  function storeList() {
    var list = ((cfg && cfg.stores) || []).map(function (s) {
      var name = String(s.name || s.id || '');
      return { id: s.id, name: name, short: STORE_SHORT_OVERRIDE[s.id] || name.replace(/점$/, '') };
    });
    return list;
  }

  function storeById(id) {
    var list = storeList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function storeLabel(id) {
    if (!id) return '전체';
    var s = storeById(id);
    return s ? s.name : String(id);
  }

  /* ---------------- 가격 · 원산지 · 알레르기 문구 ---------------- */
  function parsePriceNumber(price) {
    var raw = String(price === null || price === undefined ? '' : price).trim();
    if (!raw) return NaN;
    var compact = raw.match(/^([0-9]+),([0-9])$/);
    if (compact) return parseInt(compact[1], 10) * 1000 + parseInt(compact[2], 10) * 100;
    var digits = raw.replace(/[^0-9]/g, '');
    return digits ? parseInt(digits, 10) : NaN;
  }

  /* 예전 쇼카드와 같은 "2,8"(=2,800원) 표기 */
  function formatCardPrice(price) {
    var n = parsePriceNumber(price);
    if (isNaN(n) || n <= 0) return '—';
    if (n % 100 === 0) return Math.floor(n / 1000) + ',' + Math.floor((n % 1000) / 100);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function entryStorePrices(entry) {
    var raw = (entry && entry.raw) || {};
    var sp = raw.storePrices || raw['점포별금액'] || {};
    return (sp && typeof sp === 'object' && !Array.isArray(sp)) ? sp : {};
  }

  /* 점포별 별도 금액이 있으면 기본 금액보다 우선 적용. 없으면 기본 금액. */
  function resolveStorePrice(entry, storeId) {
    if (!entry) return 0;
    var base = Number(entry.price) || 0;
    if (!storeId) return base;
    var sp = entryStorePrices(entry);
    var st = storeById(storeId);
    var cands = [];
    function add(k) { if (k && cands.indexOf(k) < 0) cands.push(String(k)); }
    add(storeId);
    if (st) {
      add(st.short);
      add(st.name);
      add(String(st.name).replace(/점$/, ''));
      if (storeId === 'kundae') { add('건양대'); add('건양대병원'); add('건양대병원점'); }
    }
    for (var i = 0; i < cands.length; i++) {
      var v = sp[cands[i]];
      if (v === undefined || v === null || v === '') continue;
      var n = Number(String(v).replace(/[^0-9]/g, ''));
      if (isFinite(n) && n > 0) return n;
    }
    return base;
  }

  function formatCardAllergens(text) {
    var parts = String(text || '').split(/[,/·\n]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    return parts.length ? parts.join(' · ') : '해당없음';
  }

  function formatCardOrigin(originText) {
    return String(originText || '').split(' / ').map(function (s) { return s.trim(); }).filter(Boolean).join(', ');
  }

  /* ---------------- 카드 모델 · 렌더 ---------------- */
  function buildCardModel(entry, opts) {
    var o = opts || {};
    if (!entry) return null;
    var storeId = o.storeId || '';
    var sizeKey = SIZES[o.size] ? o.size : 'std';
    var season = SEASONS[o.season] ? o.season : 'basic';
    var showOrigin = o.showOrigin !== false;
    var active = productsLayer ? productsLayer.getActiveOrigin(entry) : null;
    var origins = active ? active.origins : (entry.origins || []);
    var originRaw = active ? active.originText : (origins.length ? origins.join(' / ') : '');
    var priceNum = resolveStorePrice(entry, storeId);
    var basePrice = Number(entry.price) || 0;
    return {
      id: o.id || '',
      productId: entry.canonicalId || entry.id || '',
      productName: entry.canonicalName || entry.name || '',
      description: String(entry.description || ''),
      storeId: storeId,
      storeName: storeId ? storeLabel(storeId) : '전체',
      size: sizeKey,
      season: season,
      showOrigin: showOrigin,
      qty: clampQty(o.qty === undefined ? 1 : o.qty),
      priceNum: priceNum,
      priceText: formatCardPrice(priceNum),
      storePriceApplied: !!(storeId && priceNum > 0 && priceNum !== basePrice),
      originText: formatCardOrigin(originRaw) || '원산지 미입력',
      allergensText: formatCardAllergens(entry.allergens),
      status: o.status === 'printed' ? 'printed' : 'pending',
      originLabel: (active && active.options && active.options.length > 1) ? active.label : ''
    };
  }

  /* 신청 레코드 → 인쇄/시트용 카드 */
  function recordToCard(rec, index) {
    if (!rec) return null;
    var sizeKey = SIZES[rec.size] ? rec.size : 'std';
    var entry = null;
    if (index && rec.productId) {
      entry = index.byId[rec.productId] || null;
      if (entry && entry.canonicalId && index.byId[entry.canonicalId]) entry = index.byId[entry.canonicalId];
    }
    return {
      id: rec.id,
      productId: rec.productId || '',
      productName: rec.productName || '제품명',
      description: rec.description || (entry && entry.description) || '',
      storeId: rec.storeId || '',
      storeName: storeLabel(rec.storeId),
      size: sizeKey,
      season: SEASONS[rec.season] ? rec.season : 'basic',
      showOrigin: rec.showOrigin !== false,
      qty: 1,
      priceText: rec.priceText || '—',
      originText: rec.originText || '',
      allergensText: rec.allergensText || '해당없음'
    };
  }

  /* 예전 쇼카드 CardFrame: 모서리 챔퍼 사각형(#BC9272) + 청록 포인트(#9ED1D7) */
  function frameSvgHtml(w, h) {
    var chamfer = Math.max(4, Math.min(w, h) * 0.045);
    var ca = chamfer * 0.62;
    var pts = [
      chamfer + ',0', (w - chamfer) + ',0', w + ',' + chamfer, w + ',' + (h - chamfer),
      (w - chamfer) + ',' + h, chamfer + ',' + h, '0,' + (h - chamfer), '0,' + chamfer
    ].join(' ');
    var sw = 0.18;
    return '<svg class="sc-frame" viewBox="-0.2 -0.2 ' + (w + 0.4) + ' ' + (h + 0.4) + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<polygon points="' + pts + '" fill="none" stroke="#BC9272" stroke-width="' + sw + '"/>' +
      '<line x1="' + (chamfer - ca * 0.6).toFixed(2) + '" y1="' + (ca * 0.6).toFixed(2) + '" x2="' + (ca * 0.6).toFixed(2) + '" y2="' + (chamfer - ca * 0.6).toFixed(2) + '" stroke="#9ED1D7" stroke-width="' + (sw * 1.7).toFixed(2) + '" stroke-linecap="round"/>' +
      '<line x1="' + (w - chamfer + ca * 0.6).toFixed(2) + '" y1="' + (h - ca * 0.6).toFixed(2) + '" x2="' + (w - ca * 0.6).toFixed(2) + '" y2="' + (h - chamfer + ca * 0.6).toFixed(2) + '" stroke="#9ED1D7" stroke-width="' + (sw * 1.7).toFixed(2) + '" stroke-linecap="round"/>' +
    '</svg>';
  }

  /* 원본 absPosStyle: left/top 은 카드 폭/높이 대비 %, 상자 중심 앵커 — 다른 필드와 독립 */
  function absPosCss(settings, typeKey, field) {
    var p = getPos(settings, typeKey, field);
    var w = FIELD_WIDTH[field] || 90;
    return 'position:absolute;left:' + numText(p.x) + '%;top:' + numText(p.y) + '%;transform:translate(-50%,-50%);width:' + w + '%;';
  }

  /* 원본 CardTextOverlay 의 필드별 타이포그래피(폰트·크기·색상·정렬·줄간격) */
  function fieldStyle(settings, profile, typeKey, field) {
    var css = absPosCss(settings, typeKey, field);
    var f = profile.fonts || {};
    var lh = profile.lineHeights || {};
    var colors = profile.colors || {};
    var align = profile.alignments || {};
    var fam = resolveFontFamily(field, settings, profile);
    var sizePt = Number(f[field + 'Size']);
    if (!isFinite(sizePt)) sizePt = 8;
    if (field === 'description') {
      css += 'font-family:' + fam + ';font-size:' + numText(sizePt) + 'pt;color:' + (colors.description || '#8a7a6a') +
        ';text-align:' + (align.description || 'center') + ';line-height:' + numText(lh.description || 1.3) + ';';
    } else if (field === 'name') {
      css += 'font-family:' + fam + ';font-size:' + numText(sizePt) + 'pt;font-weight:900;color:' + (colors.name || '#231916') +
        ';text-align:' + (align.name || 'center') + ';line-height:' + numText(lh.name || 1.15) + ';';
    } else if (field === 'origin') {
      css += 'font-family:' + fam + ';font-size:' + numText(sizePt) + 'pt;color:' + (colors.origin || '#595757') +
        ';text-align:' + (align.origin || 'center') + ';line-height:' + numText(lh.origin || 1.05) + ';word-break:keep-all;overflow-wrap:anywhere;';
    } else if (field === 'allergen') {
      css += 'font-family:' + fam + ';font-size:' + numText(sizePt) + 'pt;color:' + (colors.allergen || '#868583') +
        ';text-align:' + (align.allergen || 'center') + ';line-height:' + numText(lh.allergen || 1.4) +
        ';border-top:0.5px solid #e0d8cc;padding-top:' + numText(sizePt * 0.5) + 'pt;';
    }
    return css;
  }

  /* 원본 PriceBlock: 낱개/세트 금액 행 · 할인 표시 (우리 카드는 단일 금액이라 한 행) */
  function priceBlockHtml(card, settings, profile) {
    var align = (profile.alignments && profile.alignments.price) || 'center';
    var flexAlign = align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';
    var fam = resolveFontFamily('price', settings, profile);
    var pSize = Number(profile.fonts.priceSize);
    if (!isFinite(pSize)) pSize = 17;
    var pLh = profile.lineHeights.price !== undefined ? profile.lineHeights.price : 1;
    var color = profile.colors.price || '#231916';
    var gap = numText(pSize * 0.16) + 'pt';
    var gap2 = numText(pSize * 0.2) + 'pt';
    var priceText = String(card.priceText === undefined || card.priceText === null || card.priceText === '' ? '—' : card.priceText);
    return '<div class="sc-price-block" style="display:flex;flex-direction:column;align-items:' + flexAlign + ';gap:' + gap + ';">' +
      '<div class="sc-price-row" style="display:flex;align-items:baseline;justify-content:' + flexAlign + ';gap:' + gap2 + ';width:100%;white-space:nowrap;">' +
        '<strong class="sc-price-amt" style="font-family:' + fam + ';font-size:' + numText(pSize) + 'pt;font-weight:900;color:' + color + ';line-height:' + numText(pLh) + ';white-space:nowrap;">' + esc(priceText) + '</strong>' +
      '</div></div>';
  }

  /*
   * cardHtml(card, { fill: true, settings })
   *  - fill: true  → 부모 칸(.sc-slot, mm 크기)을 100% 채움 (A4 시트용)
   *  - fill: false → 카드 자체에 mm 크기 지정 (실시간 미리보기용, 실제 크기 그대로)
   *  - 예전 원본 ShowCard + CardFrame + CardTextOverlay 렌더링 규칙 그대로:
   *    실제 배경 디자인 이미지(showcard/{type}.png) → 그 아래 CardFrame SVG 폴백,
   *    텍스트는 settings.positions[type][field] 의 % 절대 좌표(중심 앵커)로 배치
   */
  function cardHtml(card, opts) {
    var o = opts || {};
    var c = card || {};
    var settings = effectiveSettings(o.settings);
    var sizeKey = SIZES[c.size] ? c.size : 'std';
    var season = SEASONS[c.season] ? c.season : 'basic';
    var showOrigin = c.showOrigin !== false;
    var typeKey = cardTypeFor(sizeKey, season, showOrigin);
    var box = getCardSize(settings, typeKey, sizeKey);
    var profile = getStyleProfile(settings, typeKey);
    var style = o.fill ? '' : ' style="width:' + numText(box.width) + 'mm;height:' + numText(box.height) + 'mm"';
    var html = '<div class="sc-card sc-size-' + sizeKey + ' sc-season-' + season + (showOrigin ? '' : ' sc-no-origin') +
      '" data-card-size="' + sizeKey + '" data-card-season="' + season + '" data-card-origin="' + (showOrigin ? 'on' : 'off') +
      '" data-card-type="' + typeKey + '"' + style + '>';
    html += frameSvgHtml(box.width, box.height);
    if (season !== 'basic') html += '<span class="sc-season-deco" aria-hidden="true"></span>';
    html += '<img class="sc-design-img" src="' + esc(designImageFor(typeKey)) + '" alt="" aria-hidden="true" onerror="this.hidden=true">';
    html += '<div class="sc-overlay">';
    if (c.description) {
      html += '<div class="sc-field sc-desc" style="' + fieldStyle(settings, profile, typeKey, 'description') + '">' + esc(c.description) + '</div>';
    }
    html += '<div class="sc-field sc-name" style="' + fieldStyle(settings, profile, typeKey, 'name') + '">' + esc(c.productName || c.name || '제품명') + '</div>';
    if (showOrigin) {
      html += '<div class="sc-field sc-origin" style="' + fieldStyle(settings, profile, typeKey, 'origin') + '">' + esc(c.originText || '') + '</div>';
    }
    var priceAlign = (profile.alignments && profile.alignments.price) || 'center';
    html += '<div class="sc-field sc-price" style="' + absPosCss(settings, typeKey, 'price') + 'text-align:' + priceAlign + ';">' + priceBlockHtml(c, settings, profile) + '</div>';
    if (showOrigin) {
      var allergenCss = fieldStyle(settings, profile, typeKey, 'allergen');
      if (!c.allergensText) {
        var aSize = Number(profile.fonts.allergenSize) || 6;
        var aLh = Number(profile.lineHeights.allergen) || 1.4;
        allergenCss += 'min-height:' + numText(aSize * aLh) + 'pt;';
      }
      html += '<div class="sc-field sc-allergen" style="' + allergenCss + '">' + esc(c.allergensText || '해당없음') + '</div>';
    }
    html += '</div></div>';
    return html;
  }

  /* ---------------- A4 자동 배치 ---------------- */
  function expandCards(cards, sizeKey) {
    var size = SIZES[sizeKey] || SIZES.std;
    var out = [];
    (cards || []).forEach(function (c) {
      if ((SIZES[c.size] ? c.size : 'std') !== size.key) return;
      var n = clampQty(c.qty === undefined ? 1 : c.qty);
      for (var i = 0; i < n; i++) {
        var unit = {};
        for (var k in c) { if (Object.prototype.hasOwnProperty.call(c, k)) unit[k] = c[k]; }
        unit.qty = 1;
        unit.copyIndex = i;
        out.push(unit);
      }
    });
    return out;
  }

  function paginateCards(cards, sizeKey) {
    var size = SIZES[sizeKey] || SIZES.std;
    var pages = [];
    for (var i = 0; i < (cards || []).length; i += size.perPage) pages.push(cards.slice(i, i + size.perPage));
    return pages;
  }

  function buildSheetsHtml(cards, sizeKey, opts) {
    var size = SIZES[sizeKey] || SIZES.std;
    var settings = effectiveSettings(opts && opts.settings);
    var pages = paginateCards(cards, sizeKey);
    if (!pages.length) return '';
    return pages.map(function (pageCards, pi) {
      return '<div class="a4-sheet a4-sheet-' + size.key + '" data-sheet-size="' + size.key + '" data-sheet-page="' + (pi + 1) +
        '" data-sheet-cols="' + size.cols + '" data-sheet-rows="' + size.rows + '" data-sheet-capacity="' + size.perPage + '">' +
        pageCards.map(function (card) {
          var cSizeKey = SIZES[card.size] ? card.size : 'std';
          var cSeason = SEASONS[card.season] ? card.season : 'basic';
          var cType = cardTypeFor(cSizeKey, cSeason, card.showOrigin !== false);
          var cBox = getCardSize(settings, cType, cSizeKey);
          return '<div class="sc-slot sc-slot-' + size.key + '" data-slot style="width:' + numText(cBox.width) + 'mm;height:' + numText(cBox.height) + 'mm">' +
            cardHtml(card, { fill: true, settings: settings }) + '</div>';
        }).join('') +
      '</div>';
    }).join('');
  }

  /* ---------------- 신청함 저장소 ---------------- */
  function normalizeRequest(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var r = {};
    for (var k in raw) { if (Object.prototype.hasOwnProperty.call(raw, k)) r[k] = raw[k]; }
    r.id = String(r.id || fallbackId || '');
    if (!r.id) return null;
    r.storeId = String(r.storeId || '');
    r.productId = String(r.productId || '');
    r.productName = String(r.productName || '');
    r.priceText = String(r.priceText === null || r.priceText === undefined ? '—' : r.priceText);
    r.originText = String(r.originText || '');
    r.allergensText = String(r.allergensText || '');
    r.description = String(r.description || '');
    r.size = SIZES[r.size] ? r.size : 'std';
    r.season = SEASONS[r.season] ? r.season : 'basic';
    r.showOrigin = r.showOrigin !== false;
    /* root-v14 · 쇼카드 코팅 O/X · 요청 사항(선택) — 기존 레코드(없음)는 코팅 O로 호환 */
    r.coating = !(r.coating === false || r.coating === 'X' || r.coating === 'x' || r.coating === 0 || r.coating === '0');
    r.note = String(r.note || '');
    r.qty = clampQty(r.qty === undefined ? 1 : r.qty);
    r.status = r.status === 'printed' ? 'printed' : 'pending';
    r.createdAt = String(r.createdAt || '');
    r.createdBy = String(r.createdBy || '');
    return r;
  }

  function normalizeRequestsMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (k) {
      var row = normalizeRequest(raw[k], k);
      if (row) out[row.id] = row;
    });
    return out;
  }

  function readLocalRequestsMap() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return {};
      var raw = localStorage.getItem(REQUESTS_KEY);
      if (!raw) return {};
      return normalizeRequestsMap(JSON.parse(raw));
    } catch (e) { return {}; }
  }

  function writeLocalRequestsMap(map) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      localStorage.setItem(REQUESTS_KEY, JSON.stringify(map || {}));
    } catch (e) { /* 저장할 수 없으면 이번 화면에서만 유지 */ }
  }

  function newRequestId() {
    var random = '';
    try {
      if (window.crypto && crypto.randomUUID) random = crypto.randomUUID().replace(/-/g, '');
    } catch (e) { random = ''; }
    if (!random) random = Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2);
    return 'scr-' + Date.now().toString(36) + '-' + random.slice(0, 6);
  }

  function compareRequestsAsc(a, b) {
    var ca = String(a.createdAt || '');
    var cb = String(b.createdAt || '');
    if (ca !== cb) return ca.localeCompare(cb);
    return String(a.id || '').localeCompare(String(b.id || ''));
  }

  function compareRequestsDesc(a, b) { return compareRequestsAsc(b, a); }

  /* ---------------- root-v12 · 임시 저장함(자주 뽑는 쇼카드 묶음) ---------------- */
  function normalizeSavedCardEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var name = String(raw.productName || raw.name || '').trim();
    if (!name) return null;
    return {
      productId: String(raw.productId || ''),
      productName: name,
      description: String(raw.description || ''),
      priceText: String(raw.priceText === undefined || raw.priceText === null || raw.priceText === '' ? '—' : raw.priceText),
      originText: String(raw.originText !== undefined ? raw.originText : (raw.origin || '')),
      allergensText: String(raw.allergensText !== undefined ? raw.allergensText : (raw.allergens || '')),
      size: SIZES[raw.size] ? raw.size : 'std',
      season: SEASONS[raw.season] ? raw.season : 'basic',
      showOrigin: raw.showOrigin !== false,
      qty: clampQty(raw.qty === undefined ? 1 : raw.qty),
      storeId: String(raw.storeId || '')
    };
  }

  function savedCardFromRecord(rec) {
    if (!rec) return null;
    return normalizeSavedCardEntry({
      productId: rec.productId, productName: rec.productName, description: rec.description,
      priceText: rec.priceText, originText: rec.originText, allergensText: rec.allergensText,
      size: rec.size, season: rec.season, showOrigin: rec.showOrigin, qty: rec.qty, storeId: rec.storeId
    });
  }

  function normalizeSavedBundle(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || fallbackId || '');
    if (!id) return null;
    var cards = [];
    if (Array.isArray(raw.cards)) {
      raw.cards.forEach(function (c) {
        var n = normalizeSavedCardEntry(c);
        if (n) cards.push(n);
      });
    }
    if (!cards.length) return null;
    var name = String(raw.name || raw.productName || cards[0].productName || '쇼카드 묶음').trim() || '쇼카드 묶음';
    return {
      id: id,
      name: name,
      cards: cards,
      createdAt: String(raw.createdAt || ''),
      createdBy: String(raw.createdBy || '')
    };
  }

  function normalizeSavedMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (k) {
      var row = normalizeSavedBundle(raw[k], k);
      if (row) out[row.id] = row;
    });
    return out;
  }

  function readLocalSavedMap() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return {};
      var raw = localStorage.getItem(SAVED_KEY);
      if (!raw) return {};
      return normalizeSavedMap(JSON.parse(raw));
    } catch (e) { return {}; }
  }

  function writeLocalSavedMap(map) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      localStorage.setItem(SAVED_KEY, JSON.stringify(map || {}));
    } catch (e) { /* 저장할 수 없으면 이번 화면에서만 유지 */ }
  }

  function newBundleId() {
    var random = '';
    try {
      if (window.crypto && crypto.randomUUID) random = crypto.randomUUID().replace(/-/g, '');
    } catch (e) { random = ''; }
    if (!random) random = Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2);
    return 'scb-' + Date.now().toString(36) + '-' + random.slice(0, 6);
  }

  function bundleTotalQty(bundle) {
    var total = 0;
    ((bundle && bundle.cards) || []).forEach(function (c) { total += clampQty(c.qty === undefined ? 1 : c.qty); });
    return total;
  }

  function makeBundle(name, cards, createdBy) {
    var list = [];
    (cards || []).forEach(function (c) {
      var n = normalizeSavedCardEntry(c);
      if (n) list.push(n);
    });
    if (!list.length) return null;
    var autoName = list[0].productName + (list.length > 1 ? ' 외 ' + (list.length - 1) + '장' : ' ' + (SIZES[list[0].size] ? SIZES[list[0].size].label : '표준'));
    var nm = String(name || '').trim() || autoName;
    return {
      id: newBundleId(),
      name: nm,
      cards: list,
      createdAt: new Date().toISOString(),
      createdBy: String(createdBy || '')
    };
  }

  /* 예전 원본 showcard_saved.json 항목 → 우리 임시 저장함 묶음(1장)으로 변환 (가져오기 호환) */
  function convertOldSavedCardToBundle(row) {
    if (!row || typeof row !== 'object') return null;
    var typeId = String(row.type || row.cardType || 'standard');
    if (!CARD_TYPE_BY_ID[typeId]) typeId = 'standard';
    var meta = CARD_TYPE_BY_ID[typeId];
    var priceRaw = (row.price === undefined || row.price === null) ? '' : String(row.price).trim();
    var priceText = priceRaw ? formatCardPrice(priceRaw) : '—';
    if (priceRaw && priceText === '—') priceText = priceRaw;
    var allergensRaw = Array.isArray(row.allergens) ? row.allergens.join(', ') : String(row.allergens || '');
    var originRaw = Array.isArray(row.origin)
      ? row.origin.map(function (o) { return typeof o === 'string' ? o : (o && o.name) || ''; }).filter(Boolean).join(' / ')
      : String(row.origin || '');
    var card = normalizeSavedCardEntry({
      productName: row.name || '제품명',
      description: row.description || row.message || '',
      priceText: priceText,
      originText: formatCardOrigin(originRaw),
      allergensText: formatCardAllergens(allergensRaw),
      size: meta.size,
      season: meta.season,
      showOrigin: meta.showOrigin,
      qty: 1
    });
    if (!card) return null;
    return {
      id: newBundleId(),
      name: String(row.name || '저장된 카드').trim() || '저장된 카드',
      cards: [card],
      createdAt: row.savedAt ? new Date(Number(row.savedAt)).toISOString() : '',
      createdBy: ''
    };
  }

  /* JSON 텍스트 → 묶음 배열. 우리 보냄 형식 + 예전 원본 showcard_saved.json 형식 모두 호환 */
  function parseSavedImport(text) {
    var parsed;
    try { parsed = JSON.parse(String(text || '')); } catch (e) { return { error: 'JSON 형식이 올바르지 않습니다.' }; }
    var rows = [];
    if (Array.isArray(parsed)) {
      parsed.forEach(function (row) { rows.push(row); });
    } else if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed.cards) || parsed.type || parsed.cardType) rows.push(parsed);
      else Object.keys(parsed).forEach(function (k) { rows.push(parsed[k]); });
    }
    var bundles = [];
    rows.forEach(function (row) {
      if (!row || typeof row !== 'object') return;
      if (Array.isArray(row.cards)) {
        var copy = { id: newBundleId(), name: row.name, cards: row.cards, createdAt: row.createdAt, createdBy: row.createdBy };
        var b = normalizeSavedBundle(copy, copy.id);
        if (b) bundles.push(b);
      } else if (row.type || row.cardType || row.price !== undefined) {
        var old = convertOldSavedCardToBundle(row);
        if (old) bundles.push(old);
      } else if (row.productName || row.name) {
        var c = normalizeSavedCardEntry(row);
        if (c) bundles.push({ id: newBundleId(), name: c.productName, cards: [c], createdAt: '', createdBy: '' });
      }
    });
    if (!bundles.length) return { error: '가져올 수 있는 쇼카드 저장 항목이 없습니다.' };
    return { bundles: bundles };
  }

  /* ============================================================
   * root-v14 · 6종 통합 디자인 신청 (피오피 · 배너 · 케익 토퍼 · 라벨출력 · 기타) + 디자인 요청함
   *  - 디자인 요청 레코드: { id, type, storeId, qty, fields, status, adminMemo, createdAt, createdBy, updatedAt }
   *  - 상태: before(시작 전) / progress(진행 중) / done(완료)
   *  - 저장: shared/catalog/designRequests/{id} (공개 읽기 · 관리자 쓰기) / localStorage('hare-ws-design-requests')
   * ============================================================ */
  function designTrim(v) { return String(v === null || v === undefined ? '' : v).trim(); }

  function designTypeLabel(key) {
    if (key === 'showcard') return '쇼카드';
    return DESIGN_TYPES[key] ? DESIGN_TYPES[key].label : String(key || '');
  }

  function designBadgeLabel(key) {
    if (key === 'showcard') return '쇼카드';
    return DESIGN_TYPES[key] ? DESIGN_TYPES[key].badge : String(key || '');
  }

  function normalizeDesignTypeKey(raw) {
    var s = designTrim(raw);
    var lower = s.toLowerCase();
    if (DESIGN_TYPES[lower]) return lower;
    var map = {
      '피오피': 'pop', 'pop': 'pop',
      '배너': 'banner', '배너(실사 출력)': 'banner', '배너(실사출력)': 'banner', 'banner': 'banner',
      '케익 토퍼': 'topper', '케익토퍼': 'topper', '토퍼': 'topper', 'topper': 'topper',
      '라벨출력': 'label', '라벨': 'label', 'label': 'label',
      '기타': 'etc', 'etc': 'etc'
    };
    return map[s] || map[lower] || '';
  }

  /* 디자인 요청 점포 옵션 — 전 지점 + 매장 6곳 (원본 사이트 순서) */
  function designStoreOptions() {
    var out = [{ id: '', label: '전 지점' }];
    var order = ['dunsan', 'galleria', 'doan', 'kundae', 'yuseong', 'dungok'];
    order.forEach(function (id) {
      var s = storeById(id);
      if (s) out.push({ id: s.id, label: s.name });
    });
    return out;
  }

  function designStoreLabel(id) {
    if (!id) return '전 지점';
    return storeLabel(id);
  }

  function normalizeDesignStoreId(v) {
    var raw = designTrim(v);
    if (!raw || raw === 'all' || raw === '전 지점' || raw === '전체' || raw === '전지점') return '';
    var list = storeList();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === raw || list[i].name === raw || list[i].short === raw) return list[i].id;
    }
    return '';
  }

  function clampDesignQty(v) {
    var n = Math.round(Number(v));
    if (!isFinite(n) || n < 1) n = 1;
    if (n > DESIGN_MAX_QTY) n = DESIGN_MAX_QTY;
    return n;
  }

  function bannerSpecByKey(key) {
    for (var i = 0; i < BANNER_SPECS.length; i++) if (BANNER_SPECS[i].key === key) return BANNER_SPECS[i];
    return null;
  }

  function bannerSpecLabel(key, specOther) {
    if (key === 'banner-etc') return designTrim(specOther) || '기타 (규격 미입력)';
    var s = bannerSpecByKey(key);
    return s ? s.label : (designTrim(key) || '규격 미선택');
  }

  function labelSizeByKey(key) {
    for (var i = 0; i < LABEL_SIZES.length; i++) if (LABEL_SIZES[i].key === key) return LABEL_SIZES[i];
    return null;
  }

  function labelSizeLabel(key) {
    var s = labelSizeByKey(key);
    return s ? s.label : (designTrim(key) || '라벨 미선택');
  }

  function labelSizeDesc(key) {
    var s = labelSizeByKey(key);
    return s ? s.desc : '';
  }

  function defaultDesignValues(type) {
    if (type === 'pop') return { size: 'A4', orientation: '가로', qty: 1, content: '', coating: true, note: '' };
    if (type === 'banner') return { spec: '', specOther: '', qty: 1, note: '' };
    if (type === 'topper') return { message: '', qty: 1 };
    if (type === 'label') return { labelSize: '', itemName: '', qty: 1, note: '' };
    return { note: '' };
  }

  function copyDesignValues(type, src) {
    var out = {};
    var base = src || {};
    Object.keys(base).forEach(function (k) { out[k] = base[k]; });
    return out;
  }

  function normalizeDesignValues(type, raw) {
    var d = defaultDesignValues(type);
    var src = raw || {};
    var qty = type === 'etc' ? 1 : clampDesignQty(src.qty === undefined ? d.qty : src.qty);
    if (type === 'pop') {
      var psize = POP_SIZES.indexOf(String(src.size)) >= 0 ? String(src.size) : d.size;
      var porient = String(src.orientation) === '세로' ? '세로' : '가로';
      var coat = !(src.coating === false || src.coating === 'X' || src.coating === 'x' || src.coating === 0 || src.coating === '0');
      return { size: psize, orientation: porient, qty: qty, content: String(src.content || ''), coating: coat, note: String(src.note || '') };
    }
    if (type === 'banner') {
      var spec = '';
      var specOther = designTrim(src.specOther);
      var rawSpec = designTrim(src.spec);
      if (bannerSpecByKey(rawSpec)) spec = rawSpec;
      else if (rawSpec) {
        for (var i = 0; i < BANNER_SPECS.length; i++) {
          if (BANNER_SPECS[i].label === rawSpec) { spec = BANNER_SPECS[i].key; break; }
        }
        if (!spec) { spec = 'banner-etc'; if (!specOther) specOther = rawSpec; }
      }
      return { spec: spec, specOther: specOther, qty: qty, note: String(src.note || '') };
    }
    if (type === 'topper') {
      var msg = String(src.message || '');
      return { message: TOPPER_MESSAGES.indexOf(msg) >= 0 ? msg : '', qty: qty };
    }
    if (type === 'label') {
      var ls = designTrim(src.labelSize);
      var matched = labelSizeByKey(ls);
      if (!matched) {
        for (var j = 0; j < LABEL_SIZES.length; j++) {
          if (LABEL_SIZES[j].label === ls) { matched = LABEL_SIZES[j]; break; }
        }
      }
      if (!matched && ls) {
        var mm = ls.match(/^v\d{4}/);
        if (mm) matched = labelSizeByKey(mm[0]);
      }
      return { labelSize: matched ? matched.key : '', itemName: String(src.itemName || ''), qty: qty, note: String(src.note || '') };
    }
    return { note: String(src.note !== undefined ? src.note : (src.content !== undefined ? src.content : '')) };
  }

  /* 폼 값(수량 포함) → 레코드 fields(수량 제외) */
  function designFieldsFromValues(type, values) {
    var vals = normalizeDesignValues(type, values);
    var out = {};
    Object.keys(vals).forEach(function (k) { if (k !== 'qty') out[k] = vals[k]; });
    return out;
  }

  function designValuesFromRecord(rec) {
    var type = rec && DESIGN_TYPES[rec.type] ? rec.type : 'etc';
    var raw = copyDesignValues(type, rec && rec.fields ? rec.fields : {});
    raw.qty = rec && rec.qty !== undefined ? rec.qty : 1;
    return normalizeDesignValues(type, raw);
  }

  function designFormValid(type, values) {
    var v = values || {};
    if (!DESIGN_TYPES[type]) return false;
    if (type === 'pop') {
      return POP_SIZES.indexOf(String(v.size)) >= 0 && (v.orientation === '가로' || v.orientation === '세로') && designTrim(v.content) !== '';
    }
    if (type === 'banner') {
      if (!bannerSpecByKey(v.spec)) return false;
      if (v.spec === 'banner-etc') return designTrim(v.specOther) !== '';
      return true;
    }
    if (type === 'topper') return TOPPER_MESSAGES.indexOf(String(v.message)) >= 0;
    if (type === 'label') return !!labelSizeByKey(v.labelSize) && designTrim(v.itemName) !== '';
    if (type === 'etc') return designTrim(v.note) !== '';
    return false;
  }

  function designFormHint(type, values) {
    var v = values || {};
    if (type === 'pop') return designTrim(v.content) ? '' : '공통 내용을 입력해 주세요. (예: 아메리카노 4,500원 · 원두 미국산)';
    if (type === 'banner') {
      if (!bannerSpecByKey(v.spec)) return '출력 규격을 선택해 주세요.';
      if (v.spec === 'banner-etc') return '기타 규격 내용을 직접 입력해 주세요.';
      return '';
    }
    if (type === 'topper') return TOPPER_MESSAGES.indexOf(String(v.message)) >= 0 ? '' : '토퍼 문구를 선택해 주세요.';
    if (type === 'label') {
      if (!labelSizeByKey(v.labelSize)) return '라벨 크기를 선택해 주세요.';
      return designTrim(v.itemName) ? '' : '품목명을 입력해 주세요. (예: 서비스스티커)';
    }
    if (type === 'etc') return designTrim(v.note) ? '' : '요청 사항을 입력해 주세요. (필수)';
    return '';
  }

  function normalizeDesignStatus(raw) {
    var label = designTrim(raw);
    var s = label.toLowerCase();
    if (s === 'done' || s === 'complete' || s === 'completed' || label === '완료') return 'done';
    if (s === 'progress' || s === 'inprogress' || s === 'in_progress' || label === '진행 중' || label === '진행중') return 'progress';
    return 'before';
  }

  function designStatusLabel(key) {
    return DESIGN_STATUS[key] ? DESIGN_STATUS[key].label : DESIGN_STATUS.before.label;
  }

  function normalizeDesignRequest(raw, fallbackId) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || fallbackId || '');
    if (!id) return null;
    var type = normalizeDesignTypeKey(raw.type);
    if (!type) return null;
    var merged = assign({}, raw, raw.fields && typeof raw.fields === 'object' ? raw.fields : {});
    if (raw.qty !== undefined) merged.qty = raw.qty;
    else if (raw.fields && raw.fields.qty !== undefined) merged.qty = raw.fields.qty;
    var vals = normalizeDesignValues(type, merged);
    var qty = type === 'etc' ? 1 : vals.qty;
    var fields = {};
    Object.keys(vals).forEach(function (k) { if (k !== 'qty') fields[k] = vals[k]; });
    return {
      id: id,
      type: type,
      storeId: normalizeDesignStoreId(raw.storeId),
      qty: qty,
      fields: fields,
      status: normalizeDesignStatus(raw.status),
      adminMemo: String(raw.adminMemo !== undefined ? raw.adminMemo : (raw.memo || '')),
      createdAt: String(raw.createdAt || ''),
      createdBy: String(raw.createdBy || ''),
      updatedAt: String(raw.updatedAt || '')
    };
  }

  function normalizeDesignMap(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw).forEach(function (k) {
      var row = normalizeDesignRequest(raw[k], k);
      if (row) out[row.id] = row;
    });
    return out;
  }

  function readLocalDesignMap() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return {};
      var raw = localStorage.getItem(DESIGN_KEY);
      if (!raw) return {};
      return normalizeDesignMap(JSON.parse(raw));
    } catch (e) { return {}; }
  }

  function writeLocalDesignMap(map) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      localStorage.setItem(DESIGN_KEY, JSON.stringify(map || {}));
    } catch (e) { /* 저장할 수 없으면 이번 화면에서만 유지 */ }
  }

  function newDesignId() {
    var random = '';
    try {
      if (window.crypto && crypto.randomUUID) random = crypto.randomUUID().replace(/-/g, '');
    } catch (e) { random = ''; }
    if (!random) random = Math.random().toString(16).slice(2) + Math.random().toString(16).slice(2);
    return 'dsr-' + Date.now().toString(36) + '-' + random.slice(0, 6);
  }

  function compareDesignAsc(a, b) {
    var ca = String((a && a.createdAt) || '');
    var cb = String((b && b.createdAt) || '');
    if (ca !== cb) return ca.localeCompare(cb);
    return String((a && a.id) || '').localeCompare(String((b && b.id) || ''));
  }

  function compareDesignDesc(a, b) { return compareDesignAsc(b, a); }

  function legacyDesignRequests() {
    return LEGACY_DESIGN_REQUESTS.map(function (r) {
      var copy = JSON.parse(JSON.stringify(r));
      return normalizeDesignRequest(copy, copy.id) || copy;
    });
  }

  function legacyDesignMissing(existingIds) {
    var have = {};
    (existingIds || []).forEach(function (id) { have[String(id)] = true; });
    return legacyDesignRequests().filter(function (r) { return !have[r.id]; });
  }

  /* ISO 시각 → 한국시간(KST) 날짜 키 · 제목(2026년 12월 28일 월) · 시각(16:44) */
  function designDateParts(iso) {
    var d = new Date(String(iso || ''));
    if (isNaN(d.getTime())) return { dateKey: '', label: '날짜 미상', time: '' };
    var k = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    var y = k.getUTCFullYear(), m = k.getUTCMonth() + 1, day = k.getUTCDate();
    var wd = ['일', '월', '화', '수', '목', '금', '토'][k.getUTCDay()];
    return {
      dateKey: y + '-' + util.pad2(m) + '-' + util.pad2(day),
      label: y + '년 ' + m + '월 ' + day + '일 ' + wd,
      time: util.pad2(k.getUTCHours()) + ':' + util.pad2(k.getUTCMinutes())
    };
  }

  function designCounts(list) {
    var c = { before: 0, progress: 0, done: 0, total: 0, active: 0 };
    (list || []).forEach(function (r) {
      var s = DESIGN_STATUS[r && r.status] ? r.status : 'before';
      c[s]++;
      c.total++;
    });
    c.active = c.before + c.progress;
    return c;
  }

  /* opts: { store: 'all' | '' | storeId, status: 'all' | before | progress | done, sort: 'desc' | 'asc' } */
  function filterDesignList(list, opts) {
    var o = opts || {};
    var store = o.store === undefined ? 'all' : String(o.store);
    var status = o.status || 'all';
    var sort = o.sort === 'asc' ? 'asc' : 'desc';
    var out = (list || []).filter(function (r) {
      if (store !== 'all' && String(r.storeId || '') !== store) return false;
      if (status !== 'all' && (r.status || 'before') !== status) return false;
      return true;
    });
    out.sort(sort === 'asc' ? compareDesignAsc : compareDesignDesc);
    return out;
  }

  function groupDesignByDate(list) {
    var groups = [];
    var map = {};
    (list || []).forEach(function (r) {
      var dp = designDateParts(r && r.createdAt);
      var key = dp.dateKey || 'unknown';
      if (!map[key]) {
        map[key] = { dateKey: key, heading: dp.label || '날짜 미상', count: 0, items: [] };
        groups.push(map[key]);
      }
      map[key].count++;
      map[key].items.push(r);
    });
    return groups;
  }

  function designRecordSpecs(r) {
    var rec = r || {};
    var type = DESIGN_TYPES[rec.type] ? rec.type : 'etc';
    var vals = designValuesFromRecord(rec);
    var qty = type === 'etc' ? 1 : clampDesignQty(rec.qty === undefined ? vals.qty : rec.qty);
    var out = [];
    if (type === 'pop') {
      out.push(['사이즈', vals.size]);
      out.push(['방향', vals.orientation]);
      out.push(['수량', qty + '개']);
      out.push(['코팅', vals.coating ? 'O' : 'X']);
    } else if (type === 'banner') {
      out.push(['출력 규격', bannerSpecLabel(vals.spec, vals.specOther)]);
      out.push(['수량', qty + '개']);
    } else if (type === 'topper') {
      out.push(['토퍼 문구', vals.message || '']);
      out.push(['수량', qty + '개']);
    } else if (type === 'label') {
      var desc = labelSizeDesc(vals.labelSize);
      out.push(['라벨 크기', String(vals.labelSize || '') + (desc ? ' · ' + desc : '')]);
      out.push(['품목명', vals.itemName || '']);
      out.push(['수량', qty + '개']);
    }
    return out;
  }

  function designRecordSummary(r) {
    var rec = r || {};
    var type = DESIGN_TYPES[rec.type] ? rec.type : 'etc';
    var vals = designValuesFromRecord(rec);
    if (type === 'pop') return '피오피 · ' + vals.size + ' ' + vals.orientation;
    if (type === 'banner') return '배너 · ' + bannerSpecLabel(vals.spec, vals.specOther);
    if (type === 'topper') return '케익 토퍼 · ' + (vals.message || '');
    if (type === 'label') return '라벨출력 · ' + (vals.labelSize || '') + ' · ' + (vals.itemName || '');
    return '기타';
  }

  function dfAttrs(scope, type, id, field) {
    var s = ' data-df="' + esc(field) + '" data-df-scope="' + esc(scope || 'new') + '" data-df-type="' + esc(type) + '"';
    if (scope === 'edit' && id) s += ' data-df-id="' + esc(id) + '"';
    return s;
  }

  function dfSetAttrs(scope, type, id, field, value) {
    var s = ' data-action="df-set" data-df-scope="' + esc(scope || 'new') + '" data-df-type="' + esc(type) + '" data-df-field="' + esc(field) + '" data-df-value="' + esc(value) + '"';
    if (scope === 'edit' && id) s += ' data-df-id="' + esc(id) + '"';
    return s;
  }

  /* 디자인 종류별 입력 필드 HTML (새 신청서 · 인박스 수정 폼 공용 — 순수 함수) */
  function designFieldsHtml(type, values, opts) {
    var o = opts || {};
    var scope = o.scope || 'new';
    var id = o.id || '';
    var t = DESIGN_TYPES[type] ? type : 'etc';
    var v = normalizeDesignValues(t, values || {});
    var idAttr = (scope === 'edit' && id) ? ' data-df-id="' + esc(id) + '"' : '';
    var A = function (field) { return dfAttrs(scope, t, id, field); };
    var S = function (field, value) { return dfSetAttrs(scope, t, id, field, value); };
    var noteField = '<label class="sc-df-field"><span class="sc-df-label">요청 사항 <small>(선택)</small></span>' +
        '<textarea class="sc-df-input" rows="2" placeholder="필요한 문구와 내용을 구체적으로 적어 주시면 작업에 도움이 됩니다."' + A('note') + '>' + esc(v.note || '') + '</textarea></label>';
    if (t === 'pop') {
      return '<div class="sc-df-body" data-df-body="pop">' +
          '<div class="sc-df-grid">' +
            '<div class="sc-df-field sc-df-span"><span class="sc-df-label">크기 <em>*</em></span>' +
              '<div class="sc-seg">' + POP_SIZES.map(function (k) {
                return '<button type="button" class="sc-seg-btn' + (v.size === k ? ' is-active' : '') + '"' + S('size', k) + '>' + esc(k) + '</button>';
              }).join('') + '</div></div>' +
            '<div class="sc-df-field"><span class="sc-df-label">방향 <em>*</em></span>' +
              '<div class="sc-seg">' + POP_ORIENTATIONS.map(function (k) {
                return '<button type="button" class="sc-seg-btn' + (v.orientation === k ? ' is-active' : '') + '"' + S('orientation', k) + '>' + esc(k) + '</button>';
              }).join('') + '</div></div>' +
            '<label class="sc-df-field sc-df-qty-field"><span class="sc-df-label">수량 <em>*</em></span>' +
              '<input type="number" class="sc-df-input sc-df-qty" min="1" max="' + DESIGN_MAX_QTY + '" step="1" value="' + esc(v.qty) + '"' + A('qty') + ' aria-label="수량"></label>' +
          '</div>' +
          '<label class="sc-df-field"><span class="sc-df-label">공통 내용 <em>*</em></span>' +
            '<textarea class="sc-df-input" rows="2" placeholder="POP에 들어갈 문구를 적어 주세요. (예: 아메리카노 4,500원 · 원두 미국산)"' + A('content') + '>' + esc(v.content || '') + '</textarea></label>' +
          '<div class="sc-df-field"><span class="sc-df-label">코팅 <em>*</em></span>' +
            '<div class="sc-seg sc-seg-sm">' +
              '<button type="button" class="sc-seg-btn' + (v.coating ? ' is-active' : '') + '"' + S('coating', 'O') + '>O</button>' +
              '<button type="button" class="sc-seg-btn' + (!v.coating ? ' is-active' : '') + '"' + S('coating', 'X') + '>X</button>' +
            '</div></div>' +
          noteField +
          '<p class="hint sc-df-notice" data-df-notice>입력한 내용과 코팅 여부가 신청서에 함께 전달됩니다. ' + esc(POP_NOTICE) + '</p>' +
        '</div>';
    }
    if (t === 'banner') {
      var specOpts = '<option value="">규격을 선택해 주세요</option>' + BANNER_SPECS.map(function (s) {
        return '<option value="' + esc(s.key) + '"' + (v.spec === s.key ? ' selected' : '') + '>' + esc(s.label) + '</option>';
      }).join('');
      return '<div class="sc-df-body" data-df-body="banner">' +
          '<label class="sc-df-field"><span class="sc-df-label">출력 규격 <em>*</em></span>' +
            '<select class="sc-df-input" data-df="spec" data-df-scope="' + esc(scope) + '" data-df-type="banner"' + idAttr + '>' + specOpts + '</select></label>' +
          (v.spec === 'banner-etc' ? '<label class="sc-df-field"><span class="sc-df-label">기타 규격 <em>*</em></span>' +
            '<input type="text" class="sc-df-input" placeholder="예: 2000 × 900 mm · 현수막" value="' + esc(v.specOther || '') + '"' + A('specOther') + '></label>' : '') +
          '<label class="sc-df-field sc-df-qty-field"><span class="sc-df-label">수량 <em>*</em></span>' +
            '<input type="number" class="sc-df-input sc-df-qty" min="1" max="' + DESIGN_MAX_QTY + '" step="1" value="' + esc(v.qty) + '"' + A('qty') + ' aria-label="수량"></label>' +
          noteField +
        '</div>';
    }
    if (t === 'topper') {
      var msgOpts = '<option value="">문구를 선택해 주세요</option>' + TOPPER_MESSAGES.map(function (m) {
        return '<option value="' + esc(m) + '"' + (v.message === m ? ' selected' : '') + '>' + esc(m) + '</option>';
      }).join('');
      return '<div class="sc-df-body" data-df-body="topper">' +
          '<label class="sc-df-field"><span class="sc-df-label">토퍼 문구 <em>*</em></span>' +
            '<select class="sc-df-input" data-df="message" data-df-scope="' + esc(scope) + '" data-df-type="topper"' + idAttr + '>' + msgOpts + '</select></label>' +
          '<label class="sc-df-field sc-df-qty-field"><span class="sc-df-label">수량 <em>*</em></span>' +
            '<input type="number" class="sc-df-input sc-df-qty" min="1" max="' + DESIGN_MAX_QTY + '" step="1" value="' + esc(v.qty) + '"' + A('qty') + ' aria-label="수량"></label>' +
          '<p class="hint sc-df-notice" data-df-notice>' + esc(TOPPER_NOTICE) + '</p>' +
        '</div>';
    }
    if (t === 'label') {
      var sizeOpts = '<option value="">라벨 크기를 선택해 주세요</option>' + LABEL_SIZES.map(function (s) {
        return '<option value="' + esc(s.key) + '"' + (v.labelSize === s.key ? ' selected' : '') + '>' + esc(s.label) + '</option>';
      }).join('');
      return '<div class="sc-df-body" data-df-body="label">' +
          '<label class="sc-df-field"><span class="sc-df-label">라벨 크기 <em>*</em></span>' +
            '<select class="sc-df-input" data-df="labelSize" data-df-scope="' + esc(scope) + '" data-df-type="label"' + idAttr + '>' + sizeOpts + '</select></label>' +
          '<label class="sc-df-field"><span class="sc-df-label">품목명 <em>*</em></span>' +
            '<input type="text" class="sc-df-input" placeholder="예: 서비스스티커" value="' + esc(v.itemName || '') + '"' + A('itemName') + '></label>' +
          '<label class="sc-df-field sc-df-qty-field"><span class="sc-df-label">수량 <em>*</em></span>' +
            '<input type="number" class="sc-df-input sc-df-qty" min="1" max="' + DESIGN_MAX_QTY + '" step="1" value="' + esc(v.qty) + '"' + A('qty') + ' aria-label="수량"></label>' +
          noteField +
        '</div>';
    }
    return '<div class="sc-df-body" data-df-body="etc">' +
        '<label class="sc-df-field"><span class="sc-df-label">요청 사항 <em>*</em></span>' +
          '<textarea class="sc-df-input" rows="3" placeholder="필요한 문구와 내용을 구체적으로 적어 주세요. (예: 문보라 사물함, 신발장 이름표)"' + A('note') + '>' + esc(v.note || '') + '</textarea></label>' +
        '<p class="hint sc-df-notice">기타 디자인 요청은 [신청하기]를 누르면 디자인 요청함으로 전송됩니다.</p>' +
      '</div>';
  }

  function designEditFormHtml(rec, draft) {
    var type = DESIGN_TYPES[rec.type] ? rec.type : 'etc';
    var d = draft || { storeId: rec.storeId || '', values: designValuesFromRecord(rec) };
    var storeOpts = designStoreOptions().map(function (s) {
      return '<option value="' + esc(s.id) + '"' + (String(d.storeId || '') === s.id ? ' selected' : '') + '>' + esc(s.label) + '</option>';
    }).join('');
    var idAttr = esc(rec.id || '');
    return '<div class="sc-dsr-edit" data-dsr-edit="' + idAttr + '">' +
        '<div class="sc-df-grid">' +
          '<label class="sc-df-field"><span class="sc-df-label">점포</span>' +
            '<select class="sc-df-input" data-df="storeId" data-df-scope="edit" data-df-type="' + esc(type) + '" data-df-id="' + idAttr + '">' + storeOpts + '</select></label>' +
        '</div>' +
        designFieldsHtml(type, d.values || designValuesFromRecord(rec), { scope: 'edit', id: rec.id }) +
        '<div class="sc-dsr-edit-btns">' +
          '<button type="button" class="btn btn-sm btn-ghost" data-action="dsr-edit-cancel" data-dsr-id="' + idAttr + '">취소</button>' +
          '<button type="button" class="btn btn-sm btn-primary" data-action="dsr-edit-save" data-dsr-id="' + idAttr + '">저장</button>' +
        '</div>' +
      '</div>';
  }

  /* 디자인 요청 카드 HTML (순수 함수)
   * opts: { editable, editing, editDraft, memoEditing, memoDraft } */
  function designCardHtml(r, opts) {
    var o = opts || {};
    var rec = r || {};
    var type = DESIGN_TYPES[rec.type] ? rec.type : 'etc';
    var status = DESIGN_STATUS[rec.status] ? rec.status : 'before';
    var st = DESIGN_STATUS[status];
    var dp = designDateParts(rec.createdAt);
    var editable = !!o.editable;
    var idAttr = esc(rec.id || '');
    if (o.editing && o.editDraft) {
      return '<article class="sc-dsr-card is-editing" data-dsr-card="' + idAttr + '" data-dsr-type="' + esc(type) + '" data-dsr-status="' + esc(status) + '">' +
          '<header class="sc-dsr-card-head">' +
            '<span class="badge sc-dsr-store" data-dsr-store>' + esc(designStoreLabel(rec.storeId)) + '</span>' +
            '<span class="sc-dsr-status ' + st.cls + '" data-dsr-status-badge>' + esc(st.label) + '</span>' +
          '</header>' +
          designEditFormHtml(rec, o.editDraft) +
        '</article>';
    }
    var specs = designRecordSpecs(rec);
    var specsHtml = specs.map(function (pair) {
      return '<span class="sc-dsr-spec"><em>' + esc(pair[0]) + '</em><strong>' + esc(pair[1]) + '</strong></span>';
    }).join('');
    var vals = designValuesFromRecord(rec);
    var extraHtml = '';
    if (type === 'pop' && designTrim(vals.content)) {
      extraHtml += '<p class="sc-dsr-text"><em>공통 내용</em> <span>' + esc(vals.content) + '</span></p>';
    }
    if (type === 'etc') {
      extraHtml += '<p class="sc-dsr-etc-text" data-dsr-text>' + esc(vals.note || '') + '</p>';
    }
    var noteHtml = '';
    if (type !== 'etc' && designTrim(vals.note)) {
      noteHtml = '<p class="sc-dsr-text sc-dsr-note"><em>요청 사항</em> <span>' + esc(vals.note) + '</span></p>';
    }
    var memo = designTrim(rec.adminMemo);
    var memoBlock;
    if (o.memoEditing) {
      memoBlock = '<div class="sc-dsr-memo-edit" data-dsr-memo-edit="' + idAttr + '">' +
          '<label class="sc-df-label" for="dsr-memo-' + idAttr + '">관리자 의견</label>' +
          '<textarea class="sc-df-input sc-dsr-memo-input" id="dsr-memo-' + idAttr + '" rows="2" data-dsr-memo-input data-dsr-id="' + idAttr + '" placeholder="진행 상황이나 전달할 의견을 적어 주세요">' + esc(o.memoDraft || '') + '</textarea>' +
          '<div class="sc-dsr-memo-btns">' +
            '<button type="button" class="btn btn-sm btn-ghost" data-action="dsr-memo-cancel" data-dsr-id="' + idAttr + '">취소</button>' +
            '<button type="button" class="btn btn-sm btn-primary" data-action="dsr-memo-save" data-dsr-id="' + idAttr + '">의견 저장</button>' +
          '</div>' +
        '</div>';
    } else {
      memoBlock = '<p class="sc-dsr-memo' + (memo ? '' : ' is-empty') + '" data-dsr-memo><em>의견</em> <span>' + esc(memo || '아직 없음') + '</span></p>';
    }
    var actions;
    if (editable) {
      var statusOpts = DESIGN_STATUS_KEYS.map(function (k) {
        return '<option value="' + k + '"' + (k === status ? ' selected' : '') + '>' + esc(DESIGN_STATUS[k].label) + '</option>';
      }).join('');
      actions = '<div class="sc-dsr-actions">' +
          '<label class="sc-dsr-status-change"><span class="sc-dsr-action-cap">상태 변경</span>' +
            '<select class="sc-select sc-dsr-status-select" data-dsr-status-select data-dsr-id="' + idAttr + '" aria-label="상태 변경">' + statusOpts + '</select></label>' +
          '<button type="button" class="btn btn-sm" data-action="dsr-memo-edit" data-dsr-id="' + idAttr + '">의견 수정</button>' +
          '<button type="button" class="btn btn-sm btn-ghost" data-action="dsr-edit" data-dsr-id="' + idAttr + '">수정</button>' +
          '<button type="button" class="btn btn-sm btn-ghost sc-req-del" data-action="dsr-delete" data-dsr-id="' + idAttr + '">삭제</button>' +
        '</div>';
    } else {
      actions = '<p class="hint sc-dsr-lock" data-dsr-lock>관리자 로그인 시 상태 변경 · 의견 수정 · 수정 · 삭제할 수 있습니다.</p>';
    }
    var srcBadge = (rec._source === 'remote') ? '실시간' : (o.sourceLabel || '이 기기');
    return '<article class="sc-dsr-card" data-dsr-card="' + idAttr + '" data-dsr-type="' + esc(type) + '" data-dsr-status="' + esc(status) + '">' +
        '<header class="sc-dsr-card-head">' +
          '<span class="badge sc-dsr-store" data-dsr-store>' + esc(designStoreLabel(rec.storeId)) + '</span>' +
          '<span class="sc-dsr-status ' + st.cls + '" data-dsr-status-badge>' + esc(st.label) + '</span>' +
        '</header>' +
        '<h4 class="sc-dsr-title">' + esc(designTypeLabel(type)) + ' <span class="sc-dsr-kind">' + esc(designBadgeLabel(type)) + '</span></h4>' +
        (specsHtml ? '<div class="sc-dsr-specs">' + specsHtml + '</div>' : '') +
        extraHtml + noteHtml +
        '<p class="sc-dsr-meta"><time>' + esc(dp.time || '') + '</time> · <span class="badge badge-muted">' + esc(srcBadge) + '</span></p>' +
        memoBlock +
        actions +
      '</article>';
  }

  /* ---------------- root-v13/v14 · 영수증형 신청서 장바구니 ----------------
   * 왼쪽에서 고른 항목을 오른쪽 영수증 신청서에 담아 두고 한 번에 신청합니다.
   *  - 쇼카드: 점포+제품+사이즈+디자인+원산지+코팅+요청 사항 조합이 같으면 수량 합산
   *  - 디자인 요청(피오피·배너·케익 토퍼·라벨출력·기타): 같은 스펙이면 수량 합산 (기타는 매번 별도 줄)
   *  - 초안은 이 기기 localStorage('hare-ws-showcard-draft-receipt')에만 자동 보존 (DB write 0건)
   * ------------------------------------------------------------------------- */
  function isDesignReceiptItem(it) {
    return !!(it && DESIGN_TYPES[it.type]);
  }

  function receiptLineKey(it) {
    var x = it || {};
    if (isDesignReceiptItem(x)) {
      var f = x.fields || {};
      var t = x.type;
      var parts;
      if (t === 'pop') parts = [t, f.size || '', f.orientation || '', f.coating === false ? 'X' : 'O', designTrim(f.content), designTrim(f.note)];
      else if (t === 'banner') parts = [t, f.spec || '', designTrim(f.specOther), designTrim(f.note)];
      else if (t === 'topper') parts = [t, f.message || ''];
      else if (t === 'label') parts = [t, f.labelSize || '', designTrim(f.itemName), designTrim(f.note)];
      else parts = [t, designTrim(f.note), String(x.addedAt || '')];
      return 'design|' + String(x.storeId || '') + '||' + parts.join('|');
    }
    return [
      String(x.storeId || ''),
      String(x.productId || x.productName || ''),
      SIZES[x.size] ? x.size : 'std',
      SEASONS[x.season] ? x.season : 'basic',
      x.showOrigin === false ? '0' : '1',
      x.coating === false ? '0' : '1',
      designTrim(x.note)
    ].join('|');
  }

  function normalizeDesignReceiptItem(raw) {
    var type = normalizeDesignTypeKey(raw && raw.type);
    if (!type) return null;
    var merged = copyDesignValues(type, raw.fields && typeof raw.fields === 'object' ? raw.fields : {});
    if (raw.qty !== undefined) merged.qty = raw.qty;
    var vals = normalizeDesignValues(type, merged);
    var qty = type === 'etc' ? 1 : vals.qty;
    var fields = {};
    Object.keys(vals).forEach(function (k) { if (k !== 'qty') fields[k] = vals[k]; });
    return {
      type: type,
      storeId: normalizeDesignStoreId(raw.storeId),
      qty: qty,
      fields: fields,
      addedAt: String(raw.addedAt || raw.createdAt || '')
    };
  }

  function normalizeReceiptItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (isDesignReceiptItem(raw)) return normalizeDesignReceiptItem(raw);
    var name = String(raw.productName || raw.name || '').trim();
    if (!name) return null;
    var priceText = raw.priceText === undefined || raw.priceText === null || raw.priceText === '' ? '—' : String(raw.priceText);
    return {
      type: 'showcard',
      productId: String(raw.productId || ''),
      productName: name,
      description: String(raw.description || ''),
      priceText: priceText,
      originText: String(raw.originText || ''),
      allergensText: String(raw.allergensText || ''),
      storeId: String(raw.storeId || ''),
      size: SIZES[raw.size] ? raw.size : 'std',
      season: SEASONS[raw.season] ? raw.season : 'basic',
      showOrigin: raw.showOrigin !== false,
      coating: !(raw.coating === false || raw.coating === 'X' || raw.coating === 'x' || raw.coating === 0 || raw.coating === '0'),
      note: String(raw.note || ''),
      qty: clampQty(raw.qty === undefined ? 1 : raw.qty),
      addedAt: String(raw.addedAt || raw.createdAt || '')
    };
  }

  /* 배열(또는 { items: [...] }) → 정상 항목만 남기고 같은 옵션 줄은 수량 합산 */
  function normalizeReceiptList(raw) {
    var arr = Array.isArray(raw) ? raw : ((raw && Array.isArray(raw.items)) ? raw.items : []);
    var out = [];
    var atKey = {};
    arr.forEach(function (r) {
      var it = normalizeReceiptItem(r);
      if (!it) return;
      var k = receiptLineKey(it);
      if (Object.prototype.hasOwnProperty.call(atKey, k)) {
        var ex = out[atKey[k]];
        if (ex.type === 'etc') return;
        ex.qty = isDesignReceiptItem(ex) ? clampDesignQty(ex.qty + it.qty) : clampQty(ex.qty + it.qty);
        return;
      }
      atKey[k] = out.length;
      out.push(it);
    });
    return out;
  }

  function readLocalReceipt() {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return [];
      var raw = localStorage.getItem(RECEIPT_KEY);
      if (!raw) return [];
      return normalizeReceiptList(JSON.parse(raw));
    } catch (e) { return []; }
  }

  function writeLocalReceipt(items) {
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      var list = normalizeReceiptList(items || []);
      if (list.length) localStorage.setItem(RECEIPT_KEY, JSON.stringify(list));
      else localStorage.removeItem(RECEIPT_KEY);
    } catch (e) { /* 저장할 수 없으면 이번 화면에서만 유지 */ }
  }

  /* 영수증 합계 — 총 N건 + 쇼카드 A4 장수 예상 + 분류별 건수 */
  function receiptTotals(items) {
    var list = items || [];
    var showcardKinds = 0;
    var designKinds = 0;
    var cards = 0;
    var bySize = {};
    list.forEach(function (it) {
      if (isDesignReceiptItem(it)) { designKinds++; return; }
      showcardKinds++;
      var q = clampQty(it && it.qty === undefined ? 1 : it.qty);
      cards += q;
      var s = (it && SIZES[it.size]) ? it.size : 'std';
      bySize[s] = (bySize[s] || 0) + q;
    });
    var pages = 0;
    var sizes = [];
    SIZE_KEYS.forEach(function (k) {
      var n = bySize[k] || 0;
      if (!n) return;
      var meta = SIZES[k];
      var p = Math.ceil(n / meta.perPage);
      pages += p;
      sizes.push({ size: k, label: meta.label, dims: meta.dims, cards: n, pages: p, perPage: meta.perPage });
    });
    return { kinds: list.length, showcardKinds: showcardKinds, designKinds: designKinds, cards: cards, bySize: bySize, a4Pages: pages, sizes: sizes };
  }

  function receiptCountText(t) {
    if (!t.designKinds) return t.kinds + '종 · ' + t.cards + '장';
    return t.kinds + '건';
  }

  function receiptTotalText(t) {
    if (!t.designKinds) return '총 ' + t.kinds + '종 · ' + t.cards + '장';
    if (!t.showcardKinds) return '총 ' + t.designKinds + '건';
    return '총 ' + t.kinds + '건 · 쇼카드 ' + t.cards + '장';
  }

  function receiptSubmitLabel(t, submitting) {
    if (submitting) return '보내는 중…';
    var count = '<span class="sc-receipt-submit-count">' + t.kinds + '건</span>';
    if (!t.designKinds) return '신청하기 (A4 출력함으로 보내기) ' + count;
    if (!t.showcardKinds) return '신청하기 (디자인 요청함으로 보내기) ' + count;
    return '신청하기 (자동 분류 전송) ' + count;
  }

  /* 영수증 상단 점포 요약 — 한 곳이면 점포명, 여러 곳이면 "둔산점 외 1곳" */
  function receiptStoreSummary(items) {
    var names = [];
    (items || []).forEach(function (it) {
      var nm = isDesignReceiptItem(it) ? designStoreLabel(it.storeId) : storeLabel(it && it.storeId ? it.storeId : '');
      if (names.indexOf(nm) < 0) names.push(nm);
    });
    if (!names.length) return '';
    return names.length === 1 ? names[0] : (names[0] + ' 외 ' + (names.length - 1) + '곳');
  }

  function designReceiptLineHtml(it, idx, key) {
    var type = it.type;
    var f = it.fields || {};
    var qty = it.qty === undefined ? 1 : it.qty;
    var isEtc = type === 'etc';
    var badge = designBadgeLabel(type);
    var title = designTypeLabel(type);
    var opts = [];
    if (type === 'pop') {
      opts.push(f.size || '');
      opts.push(f.orientation || '');
      opts.push('코팅 ' + (f.coating === false ? 'X' : 'O'));
    } else if (type === 'banner') {
      opts.push(bannerSpecLabel(f.spec, f.specOther));
    } else if (type === 'topper') {
      opts.push(f.message || '');
    } else if (type === 'label') {
      opts.push(f.labelSize || '');
      if (f.itemName) opts.push(f.itemName);
    } else {
      opts.push(f.note || '');
    }
    var extra = '';
    if (type === 'pop' && designTrim(f.content)) extra += ' · ' + designTrim(f.content);
    if (type !== 'etc' && designTrim(f.note)) extra += ' · 요청: ' + designTrim(f.note);
    var subParts = [designStoreLabel(it.storeId)];
    if (!isEtc) subParts.push('수량 ' + qty + '개');
    return '<li class="sc-receipt-line sc-receipt-line-design' + (isEtc ? ' is-etc' : '') + '" data-receipt-line="' + esc(key) + '" data-receipt-type="' + esc(type) + '">' +
        '<span class="sc-receipt-no">' + (idx + 1) + '</span>' +
        '<div class="sc-receipt-body">' +
          '<span class="sc-receipt-title-row"><span class="sc-receipt-typebadge sc-type-' + esc(type) + '" data-receipt-badge="' + esc(badge) + '">' + esc(badge) + '</span>' +
          '<strong class="sc-receipt-name">' + esc(title) + '</strong></span>' +
          '<span class="sc-receipt-opts">' + esc(opts.filter(Boolean).join(' · ') + extra) + '</span>' +
          '<span class="sc-receipt-sub">' + esc(subParts.join(' · ')) + '</span>' +
        '</div>' +
        (isEtc ? '' :
          '<div class="sc-receipt-qty" role="group" aria-label="' + esc(title) + ' 수량">' +
            '<button type="button" class="sc-receipt-qty-btn" data-action="rcpt-dec" data-rcpt-key="' + esc(key) + '"' + (qty <= 1 ? ' disabled' : '') + ' aria-label="수량 줄이기">−</button>' +
            '<span class="sc-receipt-qty-num" data-receipt-qty>' + qty + '</span>' +
            '<button type="button" class="sc-receipt-qty-btn" data-action="rcpt-inc" data-rcpt-key="' + esc(key) + '"' + (qty >= DESIGN_MAX_QTY ? ' disabled' : '') + ' aria-label="수량 늘리기">+</button>' +
          '</div>') +
        '<button type="button" class="sc-receipt-x" data-action="rcpt-remove" data-rcpt-key="' + esc(key) + '" aria-label="' + esc(title) + ' 삭제">×</button>' +
      '</li>';
  }

  /* 영수증 한 줄 — 종류 배지 · 이름/제품명 · 옵션 요약 · 점포/금액 · 수량 − n + · × 삭제 */
  function receiptLineHtml(it, idx) {
    var key = receiptLineKey(it);
    if (isDesignReceiptItem(it)) return designReceiptLineHtml(it, idx, key);
    var size = SIZES[it.size] || SIZES.std;
    var season = SEASONS[it.season] || SEASONS.basic;
    var qty = clampQty(it.qty === undefined ? 1 : it.qty);
    var noteText = designTrim(it.note);
    return '<li class="sc-receipt-line" data-receipt-line="' + esc(key) + '" data-receipt-type="showcard">' +
        '<span class="sc-receipt-no">' + (idx + 1) + '</span>' +
        '<div class="sc-receipt-body">' +
          '<span class="sc-receipt-title-row"><span class="sc-receipt-typebadge sc-type-showcard" data-receipt-badge="쇼카드">쇼카드</span>' +
          '<strong class="sc-receipt-name">' + esc(it.productName) + '</strong></span>' +
          '<span class="sc-receipt-opts">' + esc(size.label + ' ' + String(size.dims).replace(/mm$/, '') + ' · ' + season.label + ' · 원산지 ' + (it.showOrigin === false ? 'X' : 'O') + ' · 코팅 ' + (it.coating === false ? 'X' : 'O')) + '</span>' +
          '<span class="sc-receipt-sub">' + esc(storeLabel(it.storeId || '')) + ' · ' + esc(it.priceText || '—') + (noteText ? ' · 요청: ' + esc(noteText) : '') + '</span>' +
        '</div>' +
        '<div class="sc-receipt-qty" role="group" aria-label="' + esc(it.productName) + ' 수량">' +
          '<button type="button" class="sc-receipt-qty-btn" data-action="rcpt-dec" data-rcpt-key="' + esc(key) + '"' + (qty <= 1 ? ' disabled' : '') + ' aria-label="수량 줄이기">−</button>' +
          '<span class="sc-receipt-qty-num" data-receipt-qty>' + qty + '</span>' +
          '<button type="button" class="sc-receipt-qty-btn" data-action="rcpt-inc" data-rcpt-key="' + esc(key) + '"' + (qty >= MAX_QTY ? ' disabled' : '') + ' aria-label="수량 늘리기">+</button>' +
        '</div>' +
        '<button type="button" class="sc-receipt-x" data-action="rcpt-remove" data-rcpt-key="' + esc(key) + '" aria-label="' + esc(it.productName) + ' 삭제">×</button>' +
      '</li>';
  }

  /* 영수증 신청서 전체 HTML (순수 함수 — 마운트/테스트 공용)
   * opts: { notice, submitting, localNote } */
  function receiptHtml(items, opts) {
    var o = opts || {};
    var list = items || [];
    var totals = receiptTotals(list);
    var notice = o.notice || null;
    var submitting = !!o.submitting;
    var html = '<header class="sc-receipt-head">' +
        '<div class="sc-receipt-title">' +
          '<span class="sc-receipt-brand">HARE,HARE</span>' +
          '<h3>디자인 신청서</h3>' +
          '<span class="sc-receipt-kinds">쇼카드 · 피오피 · 배너 · 케익 토퍼 · 라벨출력 · 기타</span>' +
        '</div>' +
        '<span class="sc-receipt-count badge badge-muted" data-sc-receipt-count>' + esc(receiptCountText(totals)) + '</span>' +
      '</header>';
    var metaParts = [];
    if (list.length) {
      if (list[0].addedAt) metaParts.push('작성 ' + util.formatDateTime(list[0].addedAt));
      metaParts.push('점포 ' + receiptStoreSummary(list));
    } else {
      metaParts.push('아직 담은 항목이 없습니다');
    }
    html += '<p class="sc-receipt-meta hint" data-sc-receipt-meta>' + esc(metaParts.join(' · ')) + '</p>';
    if (notice) {
      var splitNotice = (notice.showKinds !== undefined || notice.designKinds !== undefined);
      var nShow = splitNotice ? (notice.showKinds || 0) : (notice.kinds || 0);
      var nDesign = splitNotice ? (notice.designKinds || 0) : 0;
      var nShowCards = notice.showCards !== undefined ? notice.showCards : notice.cards;
      var nTitle, nSub, nBtns = '';
      if (splitNotice) {
        if (nShow && nDesign) nTitle = '쇼카드 ' + nShow + '건 → A4 출력함, 디자인 요청 ' + nDesign + '건 → 디자인 요청함으로 보냈어요!';
        else if (nShow) nTitle = nShow + '건(' + (nShowCards || 0) + '장)을 A4 출력함으로 보냈어요!';
        else nTitle = '디자인 요청 ' + nDesign + '건을 디자인 요청함으로 보냈어요!';
        var subs = [];
        if (nShow) subs.push((notice.a4Pages ? 'A4 ' + notice.a4Pages + '장 예상 · ' : '') + '같은 사이즈끼리 자동 배치됩니다.');
        if (nDesign) subs.push('디자인 요청함에서 진행 상태를 확인할 수 있습니다.');
        nSub = subs.join(' ');
        if (nShow) nBtns += '<button type="button" class="btn btn-sm btn-primary" data-action="rcpt-goto-a4">A4 출력함 보기</button>';
        if (nDesign) nBtns += '<button type="button" class="btn btn-sm btn-primary" data-action="rcpt-goto-design">디자인 요청함 보기</button>';
      } else {
        nTitle = notice.kinds + '건(' + notice.cards + '장)을 A4 출력함으로 보냈어요!';
        nSub = (notice.a4Pages ? 'A4 ' + notice.a4Pages + '장 예상 · ' : '') + '같은 사이즈끼리 자동 배치됩니다.';
        nBtns = '<button type="button" class="btn btn-sm btn-primary" data-action="rcpt-goto-a4">A4 출력함 보기</button>';
      }
      html += '<div class="sc-receipt-notice" data-sc-receipt-notice>' +
          '<strong class="sc-receipt-notice-title">' + esc(nTitle) + '</strong>' +
          '<span class="hint sc-receipt-notice-sub">' + esc(nSub) + '</span>' +
          nBtns +
        '</div>';
    }
    html += '<div class="sc-receipt-rule" aria-hidden="true"></div>';
    if (list.length) {
      html += '<ol class="sc-receipt-lines">' + list.map(function (it, i) { return receiptLineHtml(it, i); }).join('') + '</ol>';
    } else {
      html += '<div class="sc-receipt-empty">' +
          '<span class="sc-receipt-empty-mark" aria-hidden="true">🧾</span>' +
          '<strong>아직 담은 신청 항목이 없습니다</strong>' +
          '<p class="hint">왼쪽 위 <b>신청 종류</b>(쇼카드 · 피오피 · 배너 · 케익 토퍼 · 라벨출력 · 기타)를 고르고 항목을 채운 뒤 <b>+ 추가하기</b>를 누르면 여기에 영수증처럼 차례로 담깁니다.</p>' +
        '</div>';
    }
    html += '<div class="sc-receipt-rule" aria-hidden="true"></div>';
    var sizeSum = totals.sizes.map(function (p) {
      return p.label + ' ' + p.cards + '장 → A4 ' + p.pages + '장';
    }).join(' · ');
    var splitText = list.length
      ? '쇼카드 ' + totals.showcardKinds + '건 → A4 출력함 · 기타 디자인 ' + totals.designKinds + '건 → 디자인 요청함'
      : '';
    html += '<footer class="sc-receipt-foot">' +
        '<div class="sc-receipt-total-row">' +
          '<strong class="sc-receipt-total" data-sc-receipt-total>' + esc(receiptTotalText(totals)) + '</strong>' +
          '<span class="sc-receipt-a4" data-sc-receipt-a4>' + (totals.a4Pages ? 'A4 ' + totals.a4Pages + '장 예상' : (totals.designKinds ? '디자인 요청 ' + totals.designKinds + '건' : 'A4 0장')) + '</span>' +
        '</div>' +
        (splitText ? '<p class="sc-receipt-split" data-sc-receipt-split>' + esc(splitText) + '</p>' : '') +
        '<p class="hint sc-receipt-sizes" data-sc-receipt-sizes>' + esc(sizeSum || '사이즈별로 A4 한 장에 자동 배치됩니다.') + '</p>' +
        '<div class="sc-receipt-btns">' +
          '<button type="button" class="btn btn-sm btn-ghost" data-action="rcpt-clear"' + ((list.length && !submitting) ? '' : ' disabled') + '>비우기</button>' +
          '<button type="button" class="btn btn-primary sc-receipt-submit" data-action="rcpt-submit"' + ((list.length && !submitting) ? '' : ' disabled') + '>' +
            receiptSubmitLabel(totals, submitting) +
          '</button>' +
        '</div>' +
        '<p class="hint sc-receipt-local">' + esc(o.localNote || '영수증 초안은 이 기기에 자동 보관됩니다. [신청하기]를 누르면 쇼카드는 A4 출력함, 나머지 디자인은 디자인 요청함으로 전송됩니다.') + '</p>' +
      '</footer>';
    return html;
  }

  /* ---------------- 예전 미리보기 모델 (탭 3 · 원산지) ---------------- */
  function buildPreviewModel(entry, manualIngId) {
    if (!entry) return null;
    var active = productsLayer ? productsLayer.getActiveOrigin(entry) : null;
    var options = (active && active.options) || entry.originOptions || [];
    var hasOptions = options.length > 1;
    var origins = active ? active.origins : (entry.origins || []);
    var originText = active ? active.originText : (origins.length ? origins.join(' / ') : '원산지 미입력');
    var title = entry.canonicalName || entry.name || '';
    var abbrLabels = [];
    var abbrOrder = String(entry.orderName || '').trim();
    var abbrProd = String(entry.productionName || '').trim();
    if (abbrOrder && abbrOrder !== title && abbrLabels.indexOf(abbrOrder) < 0) abbrLabels.push(abbrOrder);
    if (abbrProd && abbrProd !== title && abbrLabels.indexOf(abbrProd) < 0) abbrLabels.push(abbrProd);
    var abbrText = abbrLabels.join(' / ');
    var labelText = active ? active.labelText : (productsLayer && productsLayer.buildOriginLabelText
      ? productsLayer.buildOriginLabelText(title, origins)
      : (title + '\n원산지: ' + originText));
    var ingApi = WS.ingredients || null;
    var linkedIngredients = [];
    var allIngredients = [];
    var manualIngredient = null;
    if (ingApi) {
      try { linkedIngredients = ingApi.matchForProduct ? ingApi.matchForProduct(entry) : []; } catch (e1) { linkedIngredients = []; }
      try { allIngredients = ingApi.getList ? ingApi.getList() : []; } catch (e2) { allIngredients = []; }
      if (manualIngId && ingApi.getById) {
        try { manualIngredient = ingApi.getById(manualIngId); } catch (e3) { manualIngredient = null; }
      }
    }
    return {
      canonicalId: entry.canonicalId || entry.id || '',
      id: entry.id || '',
      title: title,
      displayName: title,
      abbrText: abbrText,
      categoryText: entry.category || '미분류',
      priceText: productsLayer ? productsLayer.formatPrice(entry.price) : '',
      allergensText: (entry.allergens && String(entry.allergens).trim()) ? String(entry.allergens) : '알레르기 정보 없음',
      originText: originText,
      originLabel: hasOptions && active ? active.label : '',
      originShortLabel: hasOptions && active ? active.shortLabel : '',
      originOptionKey: active ? active.optionKey : '',
      originIsExplicit: !!(active && active.selected),
      originRealtime: !!(productsLayer && productsLayer.isOriginRealtime && productsLayer.isOriginRealtime()),
      originOptions: options,
      hasOptions: hasOptions,
      labelText: labelText,
      linkedIngredients: linkedIngredients,
      allIngredients: allIngredients,
      manualIngredient: manualIngredient,
      storesText: (entry.stores && entry.stores.length) ? entry.stores.join(' · ') : '지정된 지점 없음',
      active: entry.active !== false
    };
  }

  /* ---------- 연결된 재료·라벨 (WS.ingredients) ---------- */

  function showcardIngItemHtml(ing) {
    var api = WS.ingredients || {};
    var title = api.displayTitle ? api.displayTitle(ing) : (ing.ingredientName || ing.productName || '');
    var sub = [];
    if (ing.productName) sub.push('제품명 · ' + ing.productName);
    if (ing.weight) sub.push('중량 · ' + ing.weight);
    if (ing.ingredients) sub.push('원재료 · ' + ing.ingredients);
    if (ing.allergens && ing.allergens.length) sub.push('알레르기 · ' + ing.allergens.join(', '));
    if (ing.importer) sub.push('수입원 · ' + ing.importer);
    var thumb = api.thumbHtml ? api.thumbHtml(ing, { viewable: true, action: 'showcard-ing-view' }) : '';
    return '<div class="showcard-ing-item" data-ing-id="' + esc(ing.id) + '">' +
        thumb +
        '<div class="showcard-ing-info">' +
          '<strong class="showcard-ing-title">' + esc(title) + '</strong>' +
          (sub.length ? '<span class="hint showcard-ing-sub">' + esc(sub.join(' · ')) + '</span>' : '') +
        '</div>' +
        '<div class="showcard-ing-actions">' +
          '<button type="button" class="btn btn-sm" data-action="copy-ing-origin" data-ing-id="' + esc(ing.id) + '">원산지 문구 복사</button>' +
          (ing.labelImageDataUrl ? '<button type="button" class="btn btn-sm btn-ghost" data-action="showcard-ing-view" data-ing-id="' + esc(ing.id) + '">라벨 사진 보기</button>' : '') +
        '</div>' +
      '</div>';
  }

  function showcardIngSectionHtml(pv) {
    var api = WS.ingredients;
    if (!api) return '';
    var linked = (pv && pv.linkedIngredients) || [];
    var all = (pv && pv.allIngredients) || [];
    var manual = (pv && pv.manualIngredient) || null;
    var linkedHtml = linked.length
      ? '<div class="showcard-ing-list">' + linked.map(showcardIngItemHtml).join('') + '</div>'
      : '<p class="hint showcard-ing-empty">이 제품의 원산지 · 배합표 재료명과 일치하는 등록 재료가 없습니다.' +
          (all.length ? ' 아래에서 재료를 직접 선택해 원산지 문구와 증빙 라벨 사진을 확인할 수 있습니다.' : ' <a href="#/origin?tab=library">원라벨 화면에서 재료·라벨 등록하기 →</a>') + '</p>';
    var selectHtml = all.length
      ? '<label class="field showcard-ing-select-field">재료 직접 선택' +
          '<select data-showcard-ing-select>' +
            '<option value="">라이브러리에서 재료 선택…</option>' +
            all.map(function (ing) {
              var t = api.displayTitle ? api.displayTitle(ing) : ing.ingredientName;
              return '<option value="' + esc(ing.id) + '"' + (manual && manual.id === ing.id ? ' selected' : '') + '>' + esc(t) + (ing.productName ? ' · ' + esc(ing.productName) : '') + '</option>';
            }).join('') +
          '</select>' +
        '</label>'
      : '<p class="hint showcard-ing-empty">등록된 재료·라벨이 없습니다. <a href="#/origin?tab=library">원라벨 화면에서 재료·라벨 등록하기 →</a></p>';
    var manualHtml = manual && manual.id
      ? '<div class="showcard-ing-manual" data-showcard-ing-manual>' +
          '<span class="origin-preview-cap">직접 선택한 재료 · 원산지 문구와 증빙 라벨</span>' +
          showcardIngItemHtml(manual) +
          '<p class="showcard-ing-phrase">원산지 문구: <strong data-showcard-ing-phrase>' + esc(api.displayTitle ? api.displayTitle(manual) : manual.ingredientName) + '</strong></p>' +
        '</div>'
      : '';
    return '<section class="showcard-ing-section" data-showcard-ing-section>' +
        '<div class="origin-preview-head">' +
          '<span class="origin-preview-cap">연결된 재료·라벨</span>' +
          '<span class="hint">제품 원산지 · 배합표 재료명과 자동 연결 (사진 클릭 시 확대)</span>' +
        '</div>' +
        linkedHtml +
        '<div class="showcard-ing-picker-row">' + selectHtml + '</div>' +
        manualHtml +
      '</section>';
  }

  /* 쇼카드용 텍스트: 제품명 · 가격 · 알레르기 · 원산지 */
  function buildShowcardText(pv) {
    var p = pv || {};
    var lines = [];
    lines.push(String(p.title || '').trim());
    lines.push('가격: ' + (p.priceText || '가격 미입력'));
    lines.push('알레르기: ' + (p.allergensText || '알레르기 정보 없음'));
    lines.push('원산지: ' + (p.originText || '원산지 미입력'));
    return lines.join('\n');
  }

  function searchResultsHtml(opts) {
    var o = opts || {};
    var index = o.index;
    var q = String(o.search || '').trim();
    if (!index) return '';
    if (!q) {
      var groups = (index.originGroups || []).slice(0, QUICK_LIMIT);
      if (!groups.length) return '<div class="empty dash-empty">제품을 검색해 선택하세요.</div>';
      return '<p class="showcard-quick-title">다중 원산지 제품 바로가기</p>' +
        '<div class="showcard-quick-chips">' +
          groups.map(function (g) {
            var cid = g.canonicalId || g.id;
            return '<button type="button" class="chip-btn' + (o.selectedId === cid ? ' is-active' : '') + '" data-action="pick" data-canonical-id="' + esc(cid) + '">' + esc(g.canonicalName || g.name) + '</button>';
          }).join('') +
        '</div>';
    }
    var raw = productsLayer ? productsLayer.searchProducts(index, q, { limit: 24 }) : [];
    var seen = {};
    var results = [];
    raw.forEach(function (r) {
      var entry = r && r.entry;
      if (!entry) return;
      var cid = entry.canonicalId || entry.id;
      if (!cid || seen[cid]) return;
      seen[cid] = true;
      results.push(entry);
    });
    if (!results.length) return '<div class="empty dash-empty">검색 결과가 없습니다.</div>';
    return results.slice(0, 12).map(function (entry) {
      var cid = entry.canonicalId || entry.id;
      var canon = findCanonicalEntry(index, cid) || entry;
      var active = productsLayer ? productsLayer.getActiveOrigin(canon) : null;
      var options = (canon.originOptions || []);
      return '<button type="button" class="showcard-result' + (o.selectedId === cid ? ' is-active' : '') + '" data-action="pick" data-canonical-id="' + esc(cid) + '">' +
        '<span class="showcard-result-name">' + esc(canon.canonicalName || canon.name) + '</span>' +
        '<span class="showcard-result-meta">' + esc(canon.category || '미분류') + ' · ' + esc(productsLayer ? productsLayer.formatPrice(canon.price) : '') +
          (canon.orderName && canon.orderName !== (canon.canonicalName || canon.name) ? ' · 약칭 ' + esc(canon.orderName) : '') +
          (options.length > 1 ? ' · 원산지 버전 ' + options.length + '개' : '') +
          (active && options.length > 1 ? ' · ' + esc(active.shortLabel || active.label) : '') +
        '</span>' +
      '</button>';
    }).join('');
  }

  function previewHtml(opts) {
    var o = opts || {};
    if (o.loading) return '<div class="empty dash-empty">제품 목록을 불러오는 중입니다…</div>';
    if (o.error) return '<div class="empty dash-empty">' + esc(o.error) + '</div>';
    var pv = o.preview;
    if (!pv) {
      return '<div class="showcard-empty">' +
        '<span class="badge badge-muted">미리보기</span>' +
        '<h3>제품을 선택하면 카드가 나타납니다</h3>' +
        '<p class="hint">이름표(원라벨) 문구와 쇼카드용 텍스트(제품명 · 가격 · 알레르기 · 원산지)를 미리 확인하고 복사할 수 있습니다.</p>' +
      '</div>';
    }
    var cid = pv.canonicalId || pv.id || '';
    var options = pv.originOptions || [];
    var pills = pv.hasOptions
      ? options.map(function (opt) {
          var isActive = opt.key === pv.originOptionKey;
          return '<button type="button" class="origin-pill' + (isActive ? ' is-active' : '') + '"' +
            ' role="radio" aria-checked="' + (isActive ? 'true' : 'false') + '"' +
            ' data-action="select-origin" data-canonical-id="' + esc(cid) + '" data-option-key="' + esc(opt.key) + '"' +
            ' title="' + esc(opt.diffSummary || opt.label || '') + '">' +
            esc(opt.shortLabel || opt.label || '') +
          '</button>';
        }).join('')
      : '';

    var originBox = pv.hasOptions
      ? '<div class="showcard-origin-box">' +
          '<span class="origin-preview-cap">원산지 버전 선택 <small>(' + (pv.originRealtime ? '실시간 동기화 · 전 기기 공유' : '원산지 관리 화면과 실시간 공유') + ')</small></span>' +
          '<div class="origin-pills" role="radiogroup" aria-label="' + esc(pv.title) + ' 원산지 버전 선택">' + pills + '</div>' +
          '<p class="origin-active-line">' +
            '<span class="origin-active-cap">현재 선택</span>' +
            '<strong class="origin-active-label">' + esc(pv.originLabel || pv.originShortLabel) + '</strong>' +
            (pv.originIsExplicit ? '<span class="badge badge-warn">' + (pv.originRealtime ? '관리자 선택' : '이 기기 선택') + '</span>' : '<span class="badge badge-muted">기본값</span>') +
          '</p>' +
          (pv.originRealtime ? '<p class="hint" data-showcard-origin-sync>' + ((productsLayer && productsLayer.canManageOriginSelection && productsLayer.canManageOriginSelection()) ? '선택하면 실시간으로 전 기기(원산지·쇼카드)에 반영됩니다.' : '원산지 선택 변경은 관리자만 저장할 수 있습니다. (읽기 전용)') + '</p>' : '') +
        '</div>'
      : '';

    return '<header class="card-head showcard-preview-head">' +
        '<div>' +
          '<span class="eyebrow">' + (pv.hasOptions ? 'MULTI ORIGIN' : 'PRODUCT MASTER') + '</span>' +
          '<h3>' + esc(pv.title) + '</h3>' +
          '<p class="origin-meta">' +
            '<span class="badge badge-muted">' + esc(pv.categoryText) + '</span>' +
            (pv.abbrText ? '<span class="badge badge-abbr" title="발주표 · 생산일지 약칭">약칭 · ' + esc(pv.abbrText) + '</span>' : '') +
            '<span class="origin-price">' + esc(pv.priceText) + '</span>' +
            (pv.active ? '' : '<span class="badge badge-muted">중단 제품</span>') +
          '</p>' +
        '</div>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-action="clear-pick">선택 해제</button>' +
      '</header>' +
      originBox +
      '<div class="showcard-cards">' +
        '<div class="showcard-card-block">' +
          '<div class="origin-preview-head">' +
            '<span class="origin-preview-cap">이름표(원라벨) 출력 미리보기</span>' +
            '<button type="button" class="btn btn-sm" data-action="copy-label" data-canonical-id="' + esc(cid) + '">이름표 문구 복사</button>' +
          '</div>' +
          '<pre class="origin-label-text">' + esc(pv.labelText) + '</pre>' +
          '<p class="origin-origins-line">원산지 · ' + esc(pv.originText) + '</p>' +
        '</div>' +
        '<div class="showcard-card-block">' +
          '<div class="origin-preview-head">' +
            '<span class="origin-preview-cap">쇼카드 · POP 미리보기</span>' +
            '<button type="button" class="btn btn-sm btn-primary" data-action="copy-showcard" data-canonical-id="' + esc(cid) + '">쇼카드 문구 복사</button>' +
          '</div>' +
          '<div class="showcard-pop-preview">' +
            '<strong class="pop-name">' + esc(pv.title) + '</strong>' +
            '<span class="pop-price">' + esc(pv.priceText) + '</span>' +
            '<dl class="pop-meta">' +
              '<div><dt>알레르기</dt><dd>' + esc(pv.allergensText) + '</dd></div>' +
              '<div><dt>원산지</dt><dd>' + esc(pv.originText) + (pv.originLabel ? ' <span class="badge badge-accent">' + esc(pv.originLabel) + '</span>' : '') + '</dd></div>' +
              '<div><dt>지점</dt><dd>' + esc(pv.storesText) + '</dd></div>' +
            '</dl>' +
          '</div>' +
          '<pre class="origin-label-text showcard-text-preview" data-showcard-text>' + esc(buildShowcardText(pv)) + '</pre>' +
        '</div>' +
      '</div>' +
      showcardIngSectionHtml(pv);
  }

  function copyToClipboard(text) {
    if (typeof navigator !== 'undefined' && navigator && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('복사 실패'));
      } catch (e) {
        reject(e);
      }
    });
  }

  function notifyOriginChange() {
    try {
      if (typeof window.dispatchEvent === 'function' && typeof window.CustomEvent === 'function') {
        window.dispatchEvent(new window.CustomEvent('hare-ws-origin-change'));
      }
    } catch (e) { /* ignore */ }
  }

  /* ---------------- 탭 1 · 점포 신청 검색 결과 ---------------- */
  function reqSearchResultsHtml(o) {
    var opts = o || {};
    var index = opts.index;
    var q = String(opts.search || '').trim();
    var selectedId = opts.selectedId || '';
    var storeId = opts.storeId || '';
    if (!index) return '';
    if (!q) {
      return '<p class="hint sc-req-hint">고객 판매명 · 약칭 · 카테고리로 검색하세요. (예: 우유마들렌, 마들렌, 초코)</p>';
    }
    var raw = productsLayer ? productsLayer.searchProducts(index, q, { limit: 24 }) : [];
    var seen = {};
    var out = [];
    raw.forEach(function (r) {
      var entry = r && r.entry;
      if (!entry) return;
      var cid = entry.canonicalId || entry.id;
      if (!cid || seen[cid]) return;
      seen[cid] = true;
      out.push(findCanonicalEntry(index, cid) || entry);
    });
    if (!out.length) return '<div class="empty dash-empty">검색 결과가 없습니다.</div>';
    return out.slice(0, 12).map(function (entry) {
      var cid = entry.canonicalId || entry.id;
      var basePrice = Number(entry.price) || 0;
      var price = resolveStorePrice(entry, storeId);
      var storePriceNote = (storeId && price > 0 && price !== basePrice) ? ' (점포별 금액)' : '';
      var opts2 = (entry.originOptions || []);
      var name = entry.canonicalName || entry.name || '';
      return '<button type="button" class="showcard-result' + (selectedId === cid ? ' is-active' : '') + '" data-action="req-pick" data-canonical-id="' + esc(cid) + '">' +
        '<span class="showcard-result-name">' + esc(name) + '</span>' +
        '<span class="showcard-result-meta">' + esc(entry.category || '미분류') + ' · ' + esc(productsLayer ? productsLayer.formatPrice(price) : '') + esc(storePriceNote) +
          (entry.orderName && entry.orderName !== name ? ' · 약칭 ' + esc(entry.orderName) : '') +
          (opts2.length > 1 ? ' · 원산지 버전 ' + opts2.length + '개' : '') +
        '</span>' +
      '</button>';
    }).join('');
  }

  /* ---------------- root-v15 · 이미지 A4 인쇄 헬퍼 ---------------- */

  var IMGPRINT_GAP_MM = 4;
  var IMGPRINT_GROUPS = ['쇼카드 이미지', '원라벨 이미지', '직접 업로드'];

  /* A4(210×297mm) 자동 배치 계산 — 열 수(2/3/4) · 여백(mm) · 4:3 칸 비율 · 페이지당 칸 수 */
  function computeImageA4Layout(opts) {
    var o = opts || {};
    var cols = Math.floor(Number(o.cols) || 2);
    if (cols < 1) cols = 1;
    if (cols > 6) cols = 6;
    var m = Number(o.margin);
    if (!isFinite(m) || m < 0) m = 10;
    if (m > 40) m = 40;
    var gap = IMGPRINT_GAP_MM;
    var pageW = 210, pageH = 297;
    var usableW = pageW - m * 2;
    var usableH = pageH - m * 2;
    var cellW = Math.round(((usableW - gap * (cols - 1)) / cols) * 10) / 10;
    var cellH = Math.round((cellW * 0.75) * 10) / 10;
    var rows = Math.floor((usableH + gap) / (cellH + gap));
    if (rows < 1) rows = 1;
    return {
      cols: cols, rows: rows, perPage: cols * rows, cellW: cellW, cellH: cellH,
      gap: gap, margin: m, pageW: pageW, pageH: pageH, usableW: usableW, usableH: usableH
    };
  }

  function paginateImages(images, perPage) {
    var list = Array.isArray(images) ? images : [];
    var n = Math.max(1, Math.floor(Number(perPage) || 1));
    var pages = [];
    for (var i = 0; i < list.length; i += n) pages.push(list.slice(i, i + n));
    return pages;
  }

  /*
   * 이미지 A4 인쇄 소스 목록
   *   · 쇼카드 이미지 — 배경 디자인 이미지 8종 (designImageFor)
   *   · 원라벨 이미지 — WS.ingredients 라벨 사진 (labelImageDataUrl)
   *   · 직접 업로드   — 사용자가 올린 쇼카드 이미지 (Data URL)
   */
  function imgprintSources(cardTypes, designFn, ingredients, uploads) {
    var out = [];
    (cardTypes || []).forEach(function (t) {
      if (!t || !t.id) return;
      out.push({
        key: 'card:' + t.id, group: '쇼카드 이미지', label: '쇼카드 · ' + (t.label || t.id),
        sub: (t.mode === 'season' ? '시즌 쇼카드 배경' : '기본 쇼카드 배경'),
        url: typeof designFn === 'function' ? designFn(t.id) : ''
      });
    });
    (ingredients || []).forEach(function (it) {
      if (!it || !it.labelImageDataUrl) return;
      out.push({
        key: 'label:' + it.id, group: '원라벨 이미지',
        label: it.ingredientName || it.productName || '라벨',
        sub: it.productName ? ('제품명 · ' + it.productName) : '원라벨 라벨 사진',
        url: it.labelImageDataUrl
      });
    });
    (uploads || []).forEach(function (u) {
      if (!u || !u.dataUrl) return;
      out.push({ key: 'upload:' + u.id, group: '직접 업로드', label: u.name || '업로드 이미지', sub: '직접 업로드한 쇼카드 이미지', url: u.dataUrl });
    });
    return out;
  }

  /* 선택한 이미지를 A4 페이지들로 자동 배치 — 페이지마다 .img-a4-page (210×297mm) */
  function imgA4PagesHtml(images, layout, opts) {
    var o = opts || {};
    var lay = layout || computeImageA4Layout(opts);
    var pages = paginateImages(images || [], lay.perPage);
    var cutCls = (o.cut === false) ? '' : ' has-cut';
    return pages.map(function (page, pi) {
      var cells = page.map(function (img, ii) {
        var slot = pi * lay.perPage + ii + 1;
        return '<div class="img-a4-cell" data-img-slot="' + slot + '">' +
          '<img src="' + esc(img && img.url ? img.url : '') + '" alt="' + esc((img && img.label) || ('이미지 ' + slot)) + '">' +
        '</div>';
      }).join('');
      return '<section class="img-a4-page" data-img-page="' + (pi + 1) + '" style="width:' + lay.pageW + 'mm;height:' + lay.pageH + 'mm;">' +
        '<div class="img-a4-grid' + cutCls + '" style="padding:' + lay.margin + 'mm;gap:' + lay.gap + 'mm;grid-template-columns:repeat(' + lay.cols + ',minmax(0,1fr));grid-auto-rows:' + lay.cellH + 'mm;">' +
          cells +
        '</div>' +
      '</section>';
    }).join('');
  }

  function buildImgPrintRootHtml(images, opts) {
    var layout = computeImageA4Layout(opts);
    var pages = imgA4PagesHtml(images, layout, opts);
    var count = Array.isArray(images) ? images.length : 0;
    var pageCount = paginateImages(images || [], layout.perPage).length;
    return { layout: layout, count: count, pageCount: pageCount, html: pages };
  }

  /* ---------------- 뷰 ---------------- */
  function mount(container) {
    var state = {
      index: null,
      loading: true,
      error: '',
      tab: 'request',
      /* root-v15 · 예전 '미리보기 · 원산지' 상태 (탭은 '이미지 A4 인쇄'로 정리 · 헬퍼는 유지) */
      search: '',
      selectedId: readSelectedId(),
      manualIngId: '',
      /* root-v15 · 이미지 A4 인쇄 (쇼카드·원라벨 이미지 / 직접 업로드 → A4 자동 배치) */
      imgprint: { uploads: [], selected: {}, cols: 2, margin: 10, cut: true },
      /* 탭 1 · 점포 신청 (root-v14 · 신청 종류 6종 + 통합 영수증) */
      req: { type: 'showcard', storeId: '', productId: '', size: 'std', season: 'basic', showOrigin: true, coating: true, note: '', qty: 1, search: '' },
      /* root-v14 · 디자인 종류별 입력값 (피오피·배너·케익 토퍼·라벨출력·기타) */
      reqDesign: {
        pop: defaultDesignValues('pop'),
        banner: defaultDesignValues('banner'),
        topper: defaultDesignValues('topper'),
        label: defaultDesignValues('label'),
        etc: defaultDesignValues('etc')
      },
      /* root-v14 · 디자인 요청함 (shared/catalog/designRequests 실시간 읽기 + 이 기기 저장 fallback) */
      dsr: {
        live: false, ready: false, error: '', remote: {}, local: readLocalDesignMap(),
        filterStore: 'all', filterStatus: 'all', sort: 'desc',
        memoEditId: '', memoDraft: '', editId: '', editDraft: null
      },
      editingId: '',
      /* 탭 2 · A4 출력함 */
      a4: { size: 'std', status: 'pending', storeId: '' },
      /* 신청함 (shared/catalog/showcardRequests 실시간 읽기 + 이 기기 저장 fallback) */
      requests: { live: false, ready: false, error: '', remote: {}, local: readLocalRequestsMap(), unsub: null },
      /* root-v12 · 관리 탭(디자인 설정) — shared/catalog/showcardSettings 실시간 읽기 + 관리자만 저장 */
      settings: {
        loaded: false, live: false, error: '',
        base: cloneJson(DEFAULT_SETTINGS),
        data: cloneJson(DEFAULT_SETTINGS),
        dirty: false, saving: false, savedAt: '',
        mode: 'basic', type: 'standard', presetStatus: ''
      },
      /* root-v12 · 임시 저장함 — shared/catalog/showcardSaved 실시간 읽기 + 관리자 실시간 쓰기 */
      saved: { live: false, ready: false, error: '', remote: {}, local: readLocalSavedMap(), open: null, nameDraft: '', saveBusy: false },
      /* root-v13 · 영수증형 신청서 장바구니 (이 기기 초안 자동 보존 · 신청하기 시 일괄 전송) */
      receipt: { items: readLocalReceipt(), submitting: false, notice: null }
    };

    var localSettingsInit = readLocalSettings();
    if (localSettingsInit) {
      state.settings.base = localSettingsInit;
      state.settings.data = cloneJson(localSettingsInit);
      state.settings.loaded = true;
    } else if (!firebaseAvailable()) {
      state.settings.loaded = true;
    }
    activeSettingsProvider = function () { return state.settings.data; };

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">SHOWCARD · POP</span>' +
          '<h2>쇼카드 및 POP 스튜디오</h2>' +
          '<p>점포에서 쇼카드 · 피오피 · 배너(실사 출력) · 케익 토퍼 · 라벨출력 · 기타 디자인을 신청합니다. 왼쪽 위 <b>신청 종류</b>를 고르고 항목을 채워 [+ 추가하기]로 오른쪽 영수증 신청서에 차곡차곡 담은 뒤, [신청하기] 한 번으로 쇼카드는 A4 출력함에, 나머지 디자인은 디자인 요청함에 자동으로 나뉘어 전송됩니다.</p>' +
        '</div>' +
        '<div class="page-actions">' +
          '<a class="link-quiet" href="#/origin">원산지 관리 →</a>' +
          '<a class="btn btn-sm btn-ghost" href="' + esc(SHOWCARD_URL) + '" target="_blank" rel="noopener noreferrer">기존 쇼카드 열기 ↗</a>' +
        '</div>' +
      '</div>' +
      '<div class="tabs showcard-tabs" role="tablist" aria-label="쇼카드 스튜디오 탭">' +
        '<button type="button" class="auth-tab is-active" role="tab" data-sc-tab="request" aria-selected="true">점포 신청</button>' +
        '<button type="button" class="auth-tab" role="tab" data-sc-tab="a4" aria-selected="false">A4 출력함 <span class="sc-tab-count" id="sc-tab-count-a4">(0)</span></button>' +
        '<button type="button" class="auth-tab" role="tab" data-sc-tab="pop" aria-selected="false">피오피</button>' +
        '<button type="button" class="auth-tab" role="tab" data-sc-tab="design" aria-selected="false">디자인 요청함 <span class="sc-tab-count" id="sc-tab-count-design">(0)</span></button>' +
        '<button type="button" class="auth-tab" role="tab" data-sc-tab="imgprint" aria-selected="false">이미지 A4 인쇄</button>' +
        '<button type="button" class="auth-tab" role="tab" data-sc-tab="manage" aria-selected="false">관리</button>' +
      '</div>' +

      /* ---------- 탭 1 · 점포 신청 (root-v14 · 6종 통합 영수증 신청서) ---------- */
      '<section class="sc-panel" data-sc-panel="request" role="tabpanel">' +
        '<div class="sc-request-layout">' +
          '<div class="sc-request-left">' +
            '<section class="card sc-request-form">' +
              '<div class="sc-step sc-type-step">' +
                '<div class="sc-step-head"><span class="sc-step-no">0</span><h3>신청 종류</h3><p class="hint">6가지 중 원하는 출력물을 고르세요. 종류에 따라 입력 항목이 바뀝니다.</p></div>' +
                '<div id="sc-type-tabs" class="sc-type-tabs" role="tablist" aria-label="신청 종류"></div>' +
              '</div>' +
              '<div id="sc-req-editing"></div>' +
              '<div class="sc-step">' +
                '<div class="sc-step-head"><span class="sc-step-no">1</span><h3>점포 선택</h3><p class="hint" id="sc-store-hint">점포별 별도 금액이 있으면 자동 우선 적용됩니다. 담은 항목은 담았을 때의 점포가 유지됩니다.</p></div>' +
                '<div id="sc-store-chips" class="sc-chip-row"></div>' +
              '</div>' +
              '<div id="sc-req-showcard-body" class="sc-req-type-body">' +
                '<div class="sc-step">' +
                  '<div class="sc-step-head"><span class="sc-step-no">2</span><h3>제품 검색</h3><p class="hint">고객 판매명 · 약칭 · 카테고리로 찾습니다.</p></div>' +
                  '<label class="search-box showcard-search-box"><span class="sr-only">제품 검색</span>' +
                    '<input type="search" class="search-input" data-sc-req-search placeholder="예: 우유마들렌, 초코, 마들렌" autocomplete="off">' +
                  '</label>' +
                  '<div id="sc-req-results" class="sc-req-results"></div>' +
                  '<div id="sc-req-selected" class="sc-req-selected"></div>' +
                '</div>' +
                '<div class="sc-step">' +
                  '<div class="sc-step-head"><span class="sc-step-no">3</span><h3>사이즈</h3><p class="hint">같은 사이즈끼리 A4 한 장에 모여 출력됩니다.</p></div>' +
                  '<div id="sc-size-btns" class="sc-seg"></div>' +
                '</div>' +
                '<div class="sc-step">' +
                  '<div class="sc-step-head"><span class="sc-step-no">4</span><h3>디자인</h3><p class="hint">기본 · 시즌1 · 시즌2 배경을 고릅니다.</p></div>' +
                  '<div id="sc-season-btns" class="sc-seg"></div>' +
                '</div>' +
                '<div class="sc-step">' +
                  '<div class="sc-step-head"><span class="sc-step-no">5</span><h3>원산지 표시 유무 · 코팅 · 수량</h3><p class="hint">원산지 OFF는 원산지·알레르기 없이 크게 표시합니다.</p></div>' +
                  '<div class="sc-opt-row">' +
                    '<label class="sc-switch"><input type="checkbox" data-sc-origin-toggle checked><span>원산지 표시</span></label>' +
                    '<div class="sc-coating"><span class="sc-opt-label">코팅</span><div id="sc-coating-btns" class="sc-seg sc-seg-sm"></div></div>' +
                    '<div class="sc-qty">' +
                      '<span class="sc-opt-label sc-qty-label">수량</span>' +
                      '<button type="button" class="sc-qty-btn" data-action="req-qty-down" aria-label="수량 줄이기">−</button>' +
                      '<input type="number" class="sc-qty-input" min="1" max="' + MAX_QTY + '" step="1" data-sc-qty value="1" aria-label="수량">' +
                      '<button type="button" class="sc-qty-btn" data-action="req-qty-up" aria-label="수량 늘리기">+</button>' +
                      '<span class="hint">장 (1~' + MAX_QTY + ')</span>' +
                    '</div>' +
                  '</div>' +
                '</div>' +
                '<div class="sc-step">' +
                  '<div class="sc-step-head"><span class="sc-step-no">6</span><h3>요청 사항 <small>(선택)</small></h3><p class="hint">문구 수정 · 배치 등 전달할 내용이 있으면 적어 주세요.</p></div>' +
                  '<textarea class="sc-df-input" rows="2" data-sc-req-note placeholder="예: 가격 글씨 조금 크게, 문구 수정 등"></textarea>' +
                '</div>' +
              '</div>' +
              '<div id="sc-req-design-body" class="sc-req-type-body" hidden>' +
                '<div id="sc-req-design-fields"></div>' +
              '</div>' +
              '<div id="sc-req-submit" class="sc-req-submit"></div>' +
            '</section>' +
            '<section class="card sc-request-preview" id="sc-req-preview-card">' +
              '<header class="card-head">' +
                '<div>' +
                  '<span class="eyebrow">LIVE PREVIEW</span>' +
                  '<h3>선택 제품 미니 미리보기</h3>' +
                  '<p class="hint" id="sc-req-preview-meta"></p>' +
                '</div>' +
                '<span class="badge badge-muted">실제 크기(mm)</span>' +
              '</header>' +
              '<div id="sc-req-card-preview" class="sc-card-stage"></div>' +
              '<div id="sc-req-a4-info" class="sc-a4-info"></div>' +
            '</section>' +
            '<section class="card sc-request-preview" id="sc-req-design-preview" hidden>' +
              '<div id="sc-req-design-summary"></div>' +
            '</section>' +
          '</div>' +
          '<section class="card sc-receipt-card" aria-label="디자인 신청서 영수증">' +
            '<div id="sc-receipt" class="sc-receipt" data-sc-receipt></div>' +
          '</section>' +
        '</div>' +
      '</section>' +

      /* ---------- 탭 2 · A4 출력함 ---------- */
      '<section class="sc-panel" data-sc-panel="a4" role="tabpanel" hidden>' +
        '<div class="card sc-a4-toolbar">' +
          '<div class="sc-a4-row">' +
            '<div class="sc-a4-group">' +
              '<span class="origin-preview-cap">사이즈별 묶음</span>' +
              '<div id="sc-a4-size-tabs" class="sc-seg"></div>' +
            '</div>' +
            '<div class="sc-a4-group">' +
              '<span class="origin-preview-cap">상태</span>' +
              '<div id="sc-a4-status-filter" class="sc-chip-row"></div>' +
            '</div>' +
            '<div class="sc-a4-group">' +
              '<span class="origin-preview-cap">점포</span>' +
              '<select id="sc-a4-store" data-sc-a4-store class="sc-select"></select>' +
            '</div>' +
          '</div>' +
          '<div class="sc-a4-row sc-a4-actions">' +
            '<span id="sc-a4-summary" class="sc-a4-summary"></span>' +
            '<div class="sc-a4-btns">' +
              '<button type="button" class="btn btn-sm" data-action="a4-complete-all" id="sc-a4-complete-btn">전체 완료 처리</button>' +
              '<button type="button" class="btn btn-primary" data-action="a4-print" id="sc-a4-print-btn">A4 인쇄 / PDF</button>' +
            '</div>' +
          '</div>' +
          '<p id="sc-a4-sync-note" class="hint sc-a4-sync-note"></p>' +
        '</div>' +
        '<section class="card sc-saved-card" id="sc-saved-card" aria-label="임시 저장함">' +
          '<div id="sc-saved"></div>' +
        '</section>' +
        '<div class="sc-a4-layout">' +
          '<section class="card sc-a4-preview-card">' +
            '<header class="card-head">' +
              '<div>' +
                '<span class="eyebrow">A4 AUTO LAYOUT</span>' +
                '<h3>A4 자동 배치 시트</h3>' +
                '<p class="hint" id="sc-a4-page-info"></p>' +
              '</div>' +
              '<span class="badge badge-muted">210 × 297mm · 점선 = 재단선</span>' +
            '</header>' +
            '<div id="sc-a4-sheets" class="sc-a4-sheets"></div>' +
          '</section>' +
          '<section class="card sc-a4-list-card">' +
            '<header class="card-head">' +
              '<div>' +
                '<h3>신청 목록</h3>' +
                '<p class="hint" id="sc-a4-list-info"></p>' +
              '</div>' +
            '</header>' +
            '<div id="sc-a4-list" class="sc-a4-list"></div>' +
          '</section>' +
        '</div>' +
      '</section>' +

      /* ---------- 탭 · 피오피 스튜디오 (root-v15 · js/views/pop-studio.js) ---------- */
      '<section class="sc-panel" data-sc-panel="pop" role="tabpanel" hidden>' +
        '<div id="sc-pop-root" class="sc-pop-root"></div>' +
      '</section>' +

      /* ---------- 탭 3 · 디자인 요청함 (root-v14 · 피오피·배너·케익 토퍼·라벨출력·기타) ---------- */
      '<section class="sc-panel" data-sc-panel="design" role="tabpanel" hidden>' +
        '<div class="card sc-dsr-toolbar">' +
          '<div class="sc-dsr-top">' +
            '<div class="sc-dsr-summary-wrap">' +
              '<span class="eyebrow">DESIGN REQUESTS</span>' +
              '<h3>디자인 요청함</h3>' +
              '<p class="sc-dsr-summary" id="sc-dsr-summary" data-dsr-summary></p>' +
            '</div>' +
            '<div id="sc-dsr-legacy" class="sc-dsr-legacy"></div>' +
          '</div>' +
          '<div class="sc-a4-row sc-dsr-filters">' +
            '<div class="sc-a4-group"><span class="origin-preview-cap">점포</span><div id="sc-dsr-store-filter" class="sc-chip-row"></div></div>' +
            '<div class="sc-a4-group"><span class="origin-preview-cap">상태</span><div id="sc-dsr-status-filter" class="sc-chip-row"></div></div>' +
            '<div class="sc-a4-group"><span class="origin-preview-cap">정렬</span><div id="sc-dsr-sort" class="sc-seg"></div></div>' +
          '</div>' +
          '<p id="sc-dsr-sync-note" class="hint sc-a4-sync-note"></p>' +
        '</div>' +
        '<div id="sc-dsr-list" class="sc-dsr-list"></div>' +
      '</section>' +

      /* ---------- 탭 4 · 이미지 A4 인쇄 (root-v15 · 원라벨 관리는 원산지 게시판으로 안내만) ---------- */
      '<section class="sc-panel" data-sc-panel="imgprint" role="tabpanel" hidden>' +
        '<div class="card sc-imgprint-guide">' +
          '<div>' +
            '<span class="eyebrow">IMAGE · A4 PRINT</span>' +
            '<h3>이미지 A4 인쇄</h3>' +
            '<p class="hint">쇼카드 이미지 · 원라벨 라벨 사진 · 직접 업로드한 쇼카드 이미지를 골라 A4 한 장에 자동으로 배치해 인쇄합니다. 원라벨 등록 · 수정 · 삭제는 <a href="#/origin?tab=library">원산지(원라벨 관리)</a> 게시판에서 하고, 여기서는 불러온 이미지를 A4로 출력만 합니다.</p>' +
          '</div>' +
          '<a class="btn btn-sm btn-ghost" href="#/origin?tab=library" data-sc-imgprint-origin-link>원산지(원라벨 관리)로 이동 →</a>' +
        '</div>' +
        '<div class="card sc-imgprint-toolbar">' +
          '<div class="sc-imgprint-toolrow">' +
            '<label class="sc-imgprint-field sc-imgprint-upload"><span>직접 업로드 (여러 장 선택 가능)</span>' +
              '<input type="file" accept="image/*" multiple data-sc-imgprint-file class="sc-imgprint-file">' +
            '</label>' +
            '<label class="sc-imgprint-field"><span>한 줄에</span>' +
              '<select class="sc-select" data-sc-imgprint-cols aria-label="한 줄에 배치할 이미지 수"><option value="2">2장</option><option value="3">3장</option><option value="4">4장</option></select>' +
            '</label>' +
            '<label class="sc-imgprint-field"><span>여백</span>' +
              '<select class="sc-select" data-sc-imgprint-margin aria-label="용지 여백"><option value="0">0mm</option><option value="10">10mm</option><option value="15">15mm</option></select>' +
            '</label>' +
            '<label class="sc-switch sc-imgprint-switch"><input type="checkbox" data-sc-imgprint-cut checked><span>재단선 점선 표시</span></label>' +
          '</div>' +
          '<div class="sc-imgprint-toolrow sc-imgprint-actions">' +
            '<span id="sc-imgprint-info" class="sc-imgprint-info"></span>' +
            '<div class="sc-imgprint-btns">' +
              '<button type="button" class="btn btn-sm btn-ghost" data-action="imgprint-clear">선택 해제</button>' +
              '<button type="button" class="btn btn-sm btn-ghost" data-action="imgprint-select-all">전체 선택</button>' +
              '<button type="button" class="btn btn-primary" data-action="imgprint-print" id="sc-imgprint-print-btn">A4 인쇄 / PDF</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="sc-imgprint-layout">' +
          '<section class="card sc-imgprint-picker">' +
            '<header class="card-head"><div><h3>이미지 고르기</h3><p class="hint" id="sc-imgprint-source-info"></p></div></header>' +
            '<div id="sc-imgprint-sources" class="sc-imgprint-sources"></div>' +
          '</section>' +
          '<section class="card sc-imgprint-preview-card">' +
            '<header class="card-head"><div><h3>A4 자동 배치 미리보기</h3><p class="hint" id="sc-imgprint-page-info"></p></div><span class="badge badge-muted">A4 210 × 297mm</span></header>' +
            '<div id="sc-imgprint-pages" class="sc-imgprint-pages"></div>' +
          '</section>' +
        '</div>' +
      '</section>' +

      /* ---------- 탭 5 · 관리 (root-v12 디자인 · 위치 · 프리셋) ---------- */
      '<section class="sc-panel" data-sc-panel="manage" role="tabpanel" hidden>' +
        '<div id="sc-manage-root"></div>' +
      '</section>';

    /* root-v15: 예전 '미리보기 · 원산지' 탭 제거 — 헬퍼(previewHtml 등)는 남아 있고 호스트는 null 로 둡니다. */
    var resultsHost = null;
    var previewHost = null;
    var popRoot = container.querySelector('#sc-pop-root');
    var imgprintSourcesHost = container.querySelector('#sc-imgprint-sources');
    var imgprintPagesHost = container.querySelector('#sc-imgprint-pages');
    var imgprintInfoHost = container.querySelector('#sc-imgprint-info');
    var imgprintPageInfoHost = container.querySelector('#sc-imgprint-page-info');
    var imgprintSourceInfoHost = container.querySelector('#sc-imgprint-source-info');
    var imgprintColsSel = container.querySelector('[data-sc-imgprint-cols]');
    var imgprintMarginSel = container.querySelector('[data-sc-imgprint-margin]');
    var imgprintCutChk = container.querySelector('[data-sc-imgprint-cut]');
    var popMounted = false;
    var popCleanup = null;
    var reqSearchInput = container.querySelector('[data-sc-req-search]');
    var reqChipsHost = container.querySelector('#sc-store-chips');
    var reqResultsHost = container.querySelector('#sc-req-results');
    var reqSelectedHost = container.querySelector('#sc-req-selected');
    var reqSizeHost = container.querySelector('#sc-size-btns');
    var reqSeasonHost = container.querySelector('#sc-season-btns');
    var reqQtyInput = container.querySelector('[data-sc-qty]');
    var reqOriginInput = container.querySelector('[data-sc-origin-toggle]');
    var reqPreviewHost = container.querySelector('#sc-req-card-preview');
    var reqMetaHost = container.querySelector('#sc-req-preview-meta');
    var reqA4InfoHost = container.querySelector('#sc-req-a4-info');
    var reqSubmitHost = container.querySelector('#sc-req-submit');
    var reqEditingHost = container.querySelector('#sc-req-editing');
    var reqTypeHost = container.querySelector('#sc-type-tabs');
    var reqShowcardBody = container.querySelector('#sc-req-showcard-body');
    var reqDesignBody = container.querySelector('#sc-req-design-body');
    var reqDesignFieldsHost = container.querySelector('#sc-req-design-fields');
    var reqPreviewCard = container.querySelector('#sc-req-preview-card');
    var reqDesignPreviewHost = container.querySelector('#sc-req-design-preview');
    var reqDesignSummaryHost = container.querySelector('#sc-req-design-summary');
    var reqCoatingHost = container.querySelector('#sc-coating-btns');
    var reqNoteInput = container.querySelector('[data-sc-req-note]');
    var reqStoreHintHost = container.querySelector('#sc-store-hint');
    var receiptHost = container.querySelector('#sc-receipt');
    var designTabCountHost = container.querySelector('#sc-tab-count-design');
    var dsrSummaryHost = container.querySelector('#sc-dsr-summary');
    var dsrStoreFilterHost = container.querySelector('#sc-dsr-store-filter');
    var dsrStatusFilterHost = container.querySelector('#sc-dsr-status-filter');
    var dsrSortHost = container.querySelector('#sc-dsr-sort');
    var dsrSyncNoteHost = container.querySelector('#sc-dsr-sync-note');
    var dsrLegacyHost = container.querySelector('#sc-dsr-legacy');
    var dsrListHost = container.querySelector('#sc-dsr-list');
    var a4SizeTabsHost = container.querySelector('#sc-a4-size-tabs');
    var a4StatusHost = container.querySelector('#sc-a4-status-filter');
    var a4StoreSel = container.querySelector('#sc-a4-store');
    var a4SummaryHost = container.querySelector('#sc-a4-summary');
    var a4SyncNoteHost = container.querySelector('#sc-a4-sync-note');
    var a4SheetsHost = container.querySelector('#sc-a4-sheets');
    var a4ListHost = container.querySelector('#sc-a4-list');
    var a4PageInfoHost = container.querySelector('#sc-a4-page-info');
    var a4ListInfoHost = container.querySelector('#sc-a4-list-info');
    var a4PrintBtn = container.querySelector('#sc-a4-print-btn');
    var a4CompleteBtn = container.querySelector('#sc-a4-complete-btn');
    var tabCountHost = container.querySelector('#sc-tab-count-a4');
    var savedHost = container.querySelector('#sc-saved');
    var manageRoot = container.querySelector('#sc-manage-root');
    var a4StoreBuilt = false;

    /* ---------------- 신청함 상태 · 저장 ---------------- */
    function firebaseAvailable() {
      var st = WS.store;
      return !!(st && st.db && typeof st.ref === 'function' && typeof st.onValue === 'function' && typeof st.set === 'function');
    }

    /* 관리자(isRoot 또는 active admin)만 shared/catalog/showcardRequests 에 저장할 수 있습니다. */
    function canWriteRealtime() {
      if (!firebaseAvailable()) return false;
      if (state.requests.error) return false;
      return !!(productsLayer && typeof productsLayer.canManageOriginSelection === 'function' && productsLayer.canManageOriginSelection());
    }

    /* root-v12 · 관리자/최고관리자만 디자인 설정 저장·초기화 · 임시 저장함 실시간 저장 */
    function canManageCatalog() {
      var acc = account();
      if (!acc) return false;
      if (acc.isRoot === true) return true;
      return acc.active === true && acc.role === 'admin';
    }

    function canWriteSavedRealtime() {
      if (!firebaseAvailable()) return false;
      if (state.saved.error) return false;
      return canManageCatalog();
    }

    function mergedRequests() {
      var out = {};
      Object.keys(state.requests.remote || {}).forEach(function (k) {
        out[k] = Object.assign({}, state.requests.remote[k], { _source: 'remote' });
      });
      Object.keys(state.requests.local || {}).forEach(function (k) {
        out[k] = Object.assign({}, state.requests.local[k], { _source: 'local' });
      });
      return Object.keys(out).map(function (k) { return out[k]; });
    }

    function findMergedRequest(id) {
      var list = mergedRequests();
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    }

    function setLocalMap(map) {
      writeLocalRequestsMap(map);
      state.requests.local = map;
    }

    function saveRequest(rec) {
      if (canWriteRealtime()) {
        var path = REQUESTS_PATH + '/' + rec.id;
        return Promise.resolve(WS.store.set(path, rec)).then(function () {
          state.requests.remote[rec.id] = rec;
          /* 관리자가 저장하면 같은 id의 이 기기 사본은 제거해 이중 표시를 막습니다. */
          var local = readLocalRequestsMap();
          if (local[rec.id]) { delete local[rec.id]; setLocalMap(local); }
          renderRequests();
          return rec;
        });
      }
      var map = readLocalRequestsMap();
      map[rec.id] = rec;
      setLocalMap(map);
      renderRequests();
      return Promise.resolve(rec);
    }

    function removeRequest(id) {
      var rec = findMergedRequest(id);
      if (!rec) return Promise.resolve();
      var local = readLocalRequestsMap();
      var inLocal = !!local[id];
      var inRemote = rec._source === 'remote';
      if (inRemote && !canWriteRealtime()) {
        util.toast('관리자가 저장한 신청은 관리자 로그인 시 삭제할 수 있습니다.', 'error');
        return Promise.resolve();
      }
      var jobs = [];
      if (inRemote && canWriteRealtime()) {
        jobs.push(Promise.resolve(WS.store.set(REQUESTS_PATH + '/' + id, null)).then(function () {
          delete state.requests.remote[id];
        }));
      }
      if (inLocal) {
        delete local[id];
        setLocalMap(local);
      }
      return Promise.all(jobs).then(function () {
        renderRequests();
        util.toast('신청을 삭제했습니다.');
      });
    }

    function syncNoteHtml() {
      var rq = state.requests;
      if (rq.live && !rq.error) {
        if (canWriteRealtime()) {
          return '<span class="sc-sync-on">● 실시간 동기화</span> — 관리자 로그인: 신청함이 shared/catalog/showcardRequests에 저장되어 전 기기에 실시간 반영됩니다.';
        }
        return '<span class="sc-sync-on">● 실시간 동기화 (읽기)</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간. 지금 신청한 내역은 이 기기에 저장되고, 관리자가 저장한 신청함은 실시간으로 표시됩니다.';
      }
      if (rq.ready && rq.error) {
        return '<span class="sc-sync-off">● 실시간 연결 없음</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간. (' + esc(rq.error) + ')';
      }
      return '<span class="sc-sync-off">● 이 기기 저장</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간.';
    }

    /* ============================================================
     * root-v14 · 디자인 요청함 상태 · 저장 (shared/catalog/designRequests)
     * ============================================================ */
    function canWriteDesignRealtime() {
      if (!firebaseAvailable()) return false;
      if (state.dsr.error) return false;
      return canManageCatalog();
    }

    function mergedDesignRequests() {
      var out = {};
      Object.keys(state.dsr.remote || {}).forEach(function (k) {
        out[k] = Object.assign({}, state.dsr.remote[k], { _source: 'remote' });
      });
      Object.keys(state.dsr.local || {}).forEach(function (k) {
        out[k] = Object.assign({}, state.dsr.local[k], { _source: 'local' });
      });
      return Object.keys(out).map(function (k) { return out[k]; });
    }

    function findMergedDesign(id) {
      var list = mergedDesignRequests();
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    }

    function setLocalDesignMap(map) {
      writeLocalDesignMap(map);
      state.dsr.local = map;
    }

    function cleanDesignRecord(rec) {
      var out = {};
      for (var k in rec) { if (Object.prototype.hasOwnProperty.call(rec, k) && k !== '_source') out[k] = rec[k]; }
      return out;
    }

    /* 이 기기(local) 기록은 로컬 체험으로 편집 가능, 실시간(remote) 기록은 관리자만 편집 가능 */
    function canEditDesignRecord(rec) {
      if (!rec) return false;
      if (rec._source === 'remote') return canWriteDesignRealtime();
      return true;
    }

    function designSyncNoteHtml() {
      var d = state.dsr;
      if (d.live && !d.error) {
        if (canWriteDesignRealtime()) {
          return '<span class="sc-sync-on">● 실시간 동기화</span> — 관리자 로그인: 디자인 요청함이 shared/catalog/designRequests에 저장되어 전 기기에 실시간 반영됩니다.';
        }
        return '<span class="sc-sync-on">● 실시간 동기화 (읽기)</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간. 지금 신청한 내역은 이 기기의 로컬 체험으로 저장되고, 관리자가 저장한 디자인 요청은 실시간으로 표시됩니다. (운영 DB 쓰기는 관리자 로그인 시에만) ';
      }
      if (d.ready && d.error) {
        return '<span class="sc-sync-off">● 실시간 연결 없음</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간. (' + esc(d.error) + ')';
      }
      return '<span class="sc-sync-off">● 이 기기 저장</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간.';
    }

    function saveDesignRecord(rec) {
      var inRemote = rec._source === 'remote' || !!state.dsr.remote[rec.id];
      var clean = cleanDesignRecord(rec);
      if (inRemote) {
        if (!canWriteDesignRealtime()) {
          util.toast('관리자가 저장한 디자인 요청은 관리자 로그인 시 변경할 수 있습니다.', 'error');
          return Promise.resolve(null);
        }
        return Promise.resolve(WS.store.set(DESIGN_PATH + '/' + clean.id, clean)).then(function () {
          state.dsr.remote[clean.id] = clean;
          var local = readLocalDesignMap();
          if (local[clean.id]) { delete local[clean.id]; setLocalDesignMap(local); }
          renderDesignRequests();
          return clean;
        });
      }
      var map = readLocalDesignMap();
      map[clean.id] = clean;
      setLocalDesignMap(map);
      renderDesignRequests();
      return Promise.resolve(clean);
    }

    function setDesignStatus(id, status) {
      var rec = findMergedDesign(id);
      if (!rec || !DESIGN_STATUS[status]) return;
      if (!canEditDesignRecord(rec)) {
        util.toast('관리자가 저장한 디자인 요청은 관리자 로그인 시 상태를 변경할 수 있습니다.', 'error');
        renderDesignRequests();
        return;
      }
      var next = cleanDesignRecord(rec);
      next.status = status;
      next.updatedAt = new Date().toISOString();
      saveDesignRecord(assign({}, next, { _source: rec._source })).then(function (saved) {
        if (saved) util.toast('상태를 "' + designStatusLabel(status) + '"로 변경했습니다.');
      }).catch(function (err) {
        util.toast('상태를 변경하지 못했습니다. ' + (err && err.message ? err.message : ''), 'error');
        renderDesignRequests();
      });
    }

    function saveDesignMemo(id, text) {
      var rec = findMergedDesign(id);
      if (!rec) return;
      if (!canEditDesignRecord(rec)) {
        util.toast('관리자가 저장한 디자인 요청은 관리자 로그인 시 의견을 수정할 수 있습니다.', 'error');
        return;
      }
      var next = cleanDesignRecord(rec);
      next.adminMemo = designTrim(text);
      next.updatedAt = new Date().toISOString();
      state.dsr.memoEditId = '';
      state.dsr.memoDraft = '';
      saveDesignRecord(assign({}, next, { _source: rec._source })).then(function (saved) {
        if (saved) util.toast('관리자 의견을 저장했습니다.');
      });
    }

    function saveDesignEdit(id) {
      var rec = findMergedDesign(id);
      if (!rec || state.dsr.editId !== id || !state.dsr.editDraft) return;
      if (!canEditDesignRecord(rec)) {
        util.toast('관리자가 저장한 디자인 요청은 관리자 로그인 시 수정할 수 있습니다.', 'error');
        return;
      }
      var draft = state.dsr.editDraft;
      var type = rec.type;
      if (!designFormValid(type, draft.values)) {
        util.toast('입력 내용을 확인해 주세요. ' + designFormHint(type, draft.values), 'error');
        return;
      }
      var vals = normalizeDesignValues(type, draft.values);
      var next = cleanDesignRecord(rec);
      next.storeId = normalizeDesignStoreId(draft.storeId);
      next.qty = type === 'etc' ? 1 : vals.qty;
      next.fields = designFieldsFromValues(type, vals);
      next.updatedAt = new Date().toISOString();
      saveDesignRecord(assign({}, next, { _source: rec._source })).then(function (saved) {
        if (!saved) return;
        state.dsr.editId = '';
        state.dsr.editDraft = null;
        renderDesignRequests();
        util.toast('디자인 요청을 수정했습니다.');
      });
    }

    function removeDesignRecord(id) {
      var rec = findMergedDesign(id);
      if (!rec) return;
      var inRemote = rec._source === 'remote';
      var local = readLocalDesignMap();
      var inLocal = !!local[id];
      if (inRemote && !canWriteDesignRealtime()) {
        util.toast('관리자가 저장한 디자인 요청은 관리자 로그인 시 삭제할 수 있습니다.', 'error');
        return;
      }
      if (inRemote && canWriteDesignRealtime()) {
        Promise.resolve(WS.store.set(DESIGN_PATH + '/' + id, null)).then(function () {
          delete state.dsr.remote[id];
          if (inLocal) { delete local[id]; setLocalDesignMap(local); }
          renderDesignRequests();
          util.toast('디자인 요청을 삭제했습니다.');
        }).catch(function (err) {
          util.toast('삭제하지 못했습니다. ' + (err && err.message ? err.message : ''), 'error');
        });
        return;
      }
      if (inLocal) {
        delete local[id];
        setLocalDesignMap(local);
        renderDesignRequests();
        util.toast('디자인 요청을 삭제했습니다.');
      }
    }

    /* 기존 신청 3건 불러오기 — 클릭 시에만 저장(중복 id 자동 제외) */
    function importLegacyDesignRequests() {
      var all = mergedDesignRequests();
      var missing = legacyDesignMissing(all.map(function (r) { return r.id; }));
      if (!missing.length) {
        util.toast('기존 신청 3건이 이미 모두 들어와 있습니다.');
        renderDesignRequests();
        return;
      }
      var recs = missing.map(function (r) { return normalizeDesignRequest(JSON.parse(JSON.stringify(r)), r.id) || r; });
      if (canWriteDesignRealtime()) {
        var patch = {};
        recs.forEach(function (r) { patch[r.id] = r; });
        var job;
        if (typeof WS.store.update === 'function') job = WS.store.update(DESIGN_PATH, patch);
        else job = Promise.all(recs.map(function (r) { return WS.store.set(DESIGN_PATH + '/' + r.id, r); }));
        Promise.resolve(job).then(function () {
          recs.forEach(function (r) { state.dsr.remote[r.id] = r; });
          var local = readLocalDesignMap();
          var changed = false;
          recs.forEach(function (r) { if (local[r.id]) { delete local[r.id]; changed = true; } });
          if (changed) setLocalDesignMap(local);
          renderDesignRequests();
          util.toast('기존 신청 ' + recs.length + '건을 디자인 요청함에 불러왔습니다.');
        }).catch(function (err) {
          util.toast('기존 신청을 불러오지 못했습니다. ' + (err && err.message ? err.message : ''), 'error');
          renderDesignRequests();
        });
        return;
      }
      var map = readLocalDesignMap();
      recs.forEach(function (r) { map[r.id] = r; });
      setLocalDesignMap(map);
      renderDesignRequests();
      util.toast('기존 신청 ' + recs.length + '건을 이 기기에 불러왔습니다.');
    }

    /* ============================================================
     * root-v12 · 관리 탭(디자인 설정) — 상태 · 저장 · 렌더
     * ============================================================ */
    function clampManageNum(v, min, max) {
      var n = Number(v);
      if (!isFinite(n)) return null;
      if (min !== undefined && n < min) n = min;
      if (max !== undefined && n > max) n = max;
      return Math.round(n * 100) / 100;
    }

    function markSettingsDirty() {
      state.settings.dirty = true;
    }

    function settingsStatusText() {
      var st = state.settings;
      if (!st.loaded) return '저장된 설정을 불러오는 중입니다…';
      if (st.error) return '설정을 불러오지 못했습니다. ' + st.error;
      if (!canManageCatalog()) return '관리자만 설정을 변경 · 저장할 수 있습니다. 현재 설정은 읽기 전용 미리보기입니다.';
      if (st.saving) return '저장 중…';
      if (st.dirty) return '저장되지 않은 변경사항이 있습니다. [저장]을 누르면 모든 기기(점포)에 반영됩니다.';
      if (st.savedAt) return util.formatDateTime(st.savedAt) + ' 저장됨 — 모든 기기(점포)에 반영됩니다.';
      return '항목별 글자 크기 · 줄간격 · 색상 · 정렬 · 좌표 · 카드 크기를 바꾸고 [저장]을 누르면 모든 기기(점포)에 반영됩니다.';
    }

    function syncSettingsFromRemote(raw) {
      var st = state.settings;
      st.live = true;
      st.error = '';
      st.loaded = true;
      var merged = (raw && typeof raw === 'object') ? mergeSettings(raw) : null;
      if (!merged) {
        var local = readLocalSettings();
        merged = local || cloneJson(DEFAULT_SETTINGS);
      }
      st.base = merged;
      if (!st.dirty) st.data = cloneJson(merged);
    }

    function saveSettings() {
      var st = state.settings;
      if (!canManageCatalog()) {
        util.toast('관리자만 쇼카드 설정을 저장할 수 있습니다.', 'error');
        return Promise.resolve(false);
      }
      if (st.saving) return Promise.resolve(false);
      if (!st.dirty) { util.toast('변경사항이 없습니다.'); return Promise.resolve(false); }
      st.saving = true;
      renderManageSavebar();
      var payload = cloneJson(st.data);
      var afterSave = function () {
        st.base = cloneJson(payload);
        st.dirty = false;
        st.saving = false;
        st.savedAt = new Date().toISOString();
        util.toast('쇼카드 설정을 저장했습니다. 모든 기기(점포)에 반영됩니다.');
        renderAll();
        return true;
      };
      var onFail = function (err) {
        st.saving = false;
        renderManageSavebar();
        util.toast('쇼카드 설정을 저장하지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.'), 'error');
        return false;
      };
      if (firebaseAvailable() && !st.error) {
        var job;
        if (typeof WS.store.update === 'function') {
          /* 최소 patch: shared/catalog 경로에 showcardSettings 키 1개만 update */
          var patch = {};
          patch.showcardSettings = payload;
          job = WS.store.update(CATALOG_PATH, patch);
        } else {
          job = WS.store.set(SETTINGS_PATH, payload);
        }
        return Promise.resolve(job).then(afterSave).catch(onFail);
      }
      /* 오프라인/로컬(파이어베이스 없음): 이 기기 저장 — 사용자가 저장을 누를 때만 write */
      writeLocalSettings(payload);
      return Promise.resolve().then(afterSave);
    }

    function resetManageDefaults() {
      var st = state.settings;
      if (!canManageCatalog()) {
        util.toast('관리자만 기본값으로 초기화할 수 있습니다.', 'error');
        return;
      }
      var mode = st.mode;
      var data = st.data;
      data.styleProfiles = data.styleProfiles || {};
      data.styleProfiles[mode] = cloneJson(DEFAULT_STYLE_PROFILES[mode]);
      CARD_TYPE_LIST.forEach(function (t) {
        if (t.mode !== mode) return;
        data.sizes[t.id] = cloneJson(DEFAULT_SIZES[t.id]);
        data.positions[t.id] = cloneJson(DEFAULT_POSITIONS[t.id]);
      });
      st.dirty = true;
      st.presetStatus = (mode === 'season' ? '시즌' : '기본') + ' 쇼카드 설정을 기본값으로 되돌렸습니다. [저장]을 누르면 반영됩니다.';
      renderManage();
    }

    /* ---------- 임시 저장함 상태 · 저장 ---------- */
    function mergedSavedBundles() {
      var out = {};
      Object.keys(state.saved.remote || {}).forEach(function (k) {
        out[k] = assign({}, state.saved.remote[k], { _source: 'remote' });
      });
      Object.keys(state.saved.local || {}).forEach(function (k) {
        out[k] = assign({}, state.saved.local[k], { _source: 'local' });
      });
      return Object.keys(out).map(function (k) { return out[k]; });
    }

    function findSavedBundle(id) {
      var list = mergedSavedBundles();
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
      return null;
    }

    function setLocalSavedMap(map) {
      writeLocalSavedMap(map);
      state.saved.local = map;
    }

    function saveSavedBundle(bundle) {
      if (!bundle) return Promise.resolve(null);
      var rec = cloneJson(bundle);
      delete rec._source;
      if (canWriteSavedRealtime()) {
        var path = SAVED_PATH + '/' + rec.id;
        return Promise.resolve(WS.store.set(path, rec)).then(function () {
          state.saved.remote[rec.id] = rec;
          var local = readLocalSavedMap();
          if (local[rec.id]) { delete local[rec.id]; setLocalSavedMap(local); }
          renderSaved();
          return rec;
        });
      }
      var map = readLocalSavedMap();
      map[rec.id] = rec;
      setLocalSavedMap(map);
      renderSaved();
      return Promise.resolve(rec);
    }

    function removeSavedBundle(id) {
      var bundle = findSavedBundle(id);
      if (!bundle) return Promise.resolve();
      var local = readLocalSavedMap();
      var inLocal = !!local[id];
      var inRemote = bundle._source === 'remote';
      if (inRemote && !canWriteSavedRealtime()) {
        util.toast('관리자가 저장한 임시 저장함은 관리자 로그인 시 삭제할 수 있습니다.', 'error');
        return Promise.resolve();
      }
      var jobs = [];
      if (inRemote && canWriteSavedRealtime()) {
        jobs.push(Promise.resolve(WS.store.set(SAVED_PATH + '/' + id, null)).then(function () {
          delete state.saved.remote[id];
        }));
      }
      if (inLocal) { delete local[id]; setLocalSavedMap(local); }
      return Promise.all(jobs).then(function () {
        renderSaved();
        util.toast('임시 저장함에서 삭제했습니다.');
      });
    }

    function savedSyncNoteHtml() {
      var sv = state.saved;
      if (sv.live && !sv.error) {
        if (canWriteSavedRealtime()) {
          return '<span class="sc-sync-on">● 실시간 동기화</span> — 관리자 로그인: 임시 저장함이 shared/catalog/showcardSaved에 저장되어 전 기기에 실시간 반영됩니다.';
        }
        return '<span class="sc-sync-on">● 실시간 동기화 (읽기)</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간. 지금 저장한 묶음은 이 기기에 저장되고, 관리자가 저장한 묶음은 실시간으로 표시됩니다.';
      }
      if (sv.ready && sv.error) {
        return '<span class="sc-sync-off">● 실시간 연결 없음</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간. (' + esc(sv.error) + ')';
      }
      return '<span class="sc-sync-off">● 이 기기 저장</span> — 규칙 추가 전까지 이 기기 저장 / 관리자 로그인 시 실시간.';
    }

    function addSavedBundleToQueue(id, onlyOne) {
      var bundle = findSavedBundle(id);
      if (!bundle) return;
      var cards = onlyOne ? bundle.cards.slice(0, 1) : bundle.cards.slice();
      if (!cards.length) return;
      var acc = account();
      var createdBy = acc ? (acc.id || acc.displayName || acc.name || acc.uid || '') : '비로그인';
      var jobs = [];
      cards.forEach(function (c) {
        var rec = {
          id: newRequestId(),
          storeId: c.storeId || '',
          productId: c.productId || '',
          productName: c.productName || '제품명',
          priceText: c.priceText || '—',
          originText: c.originText || '',
          allergensText: c.allergensText || '',
          description: c.description || '',
          size: SIZES[c.size] ? c.size : 'std',
          season: SEASONS[c.season] ? c.season : 'basic',
          showOrigin: c.showOrigin !== false,
          qty: onlyOne ? 1 : clampQty(c.qty === undefined ? 1 : c.qty),
          status: 'pending',
          createdAt: new Date().toISOString(),
          createdBy: createdBy
        };
        jobs.push(saveRequest(rec));
      });
      Promise.all(jobs).then(function () {
        renderRequests();
        util.toast((onlyOne ? '1장' : bundle.cards.length + '장 묶음') + '을 [A4 출력함]에 추가했습니다.');
      }).catch(function (err) {
        util.toast('출력함에 추가하지 못했습니다. ' + (err && err.message ? err.message : ''), 'error');
      });
    }

    function saveCurrentSelectionAsBundle() {
      if (state.loading || state.error) return;
      var entry = findCanonicalEntry(state.index, state.req.productId);
      if (!entry) {
        util.toast('먼저 [점포 신청] 탭에서 제품을 선택해 주세요.', 'error');
        return;
      }
      var model = buildCardModel(entry, {
        storeId: state.req.storeId, size: state.req.size, season: state.req.season, showOrigin: state.req.showOrigin, qty: 1
      });
      var acc = account();
      var bundle = makeBundle(state.saved.nameDraft, [savedCardFromRecord(model)], acc ? (acc.id || acc.uid || '') : '');
      if (!bundle) { util.toast('저장할 카드가 없습니다.', 'error'); return; }
      state.saved.saveBusy = true;
      saveSavedBundle(bundle).then(function () {
        state.saved.saveBusy = false;
        state.saved.nameDraft = '';
        state.saved.open = true;
        renderSaved();
        util.toast('임시 저장함에 "' + bundle.name + '"을(를) 저장했습니다.');
      }).catch(function (err) {
        state.saved.saveBusy = false;
        util.toast('임시 저장함에 저장하지 못했습니다. ' + (err && err.message ? err.message : ''), 'error');
      });
    }

    function saveQueueAsBundle() {
      var list = filteredA4Requests();
      if (!list.length) {
        util.toast('저장할 [A4 출력함] 카드가 없습니다. 먼저 쇼카드를 신청해 주세요.', 'error');
        return;
      }
      var cards = list.map(savedCardFromRecord).filter(Boolean);
      var acc = account();
      var bundle = makeBundle(state.saved.nameDraft, cards, acc ? (acc.id || acc.uid || '') : '');
      if (!bundle) { util.toast('저장할 카드가 없습니다.', 'error'); return; }
      state.saved.saveBusy = true;
      saveSavedBundle(bundle).then(function () {
        state.saved.saveBusy = false;
        state.saved.nameDraft = '';
        state.saved.open = true;
        renderSaved();
        util.toast('임시 저장함에 "' + bundle.name + '"을(를) 저장했습니다.');
      }).catch(function (err) {
        state.saved.saveBusy = false;
        util.toast('임시 저장함에 저장하지 못했습니다. ' + (err && err.message ? err.message : ''), 'error');
      });
    }

    function exportSavedJson() {
      var map = {};
      mergedSavedBundles().forEach(function (b) {
        var rec = cloneJson(b);
        delete rec._source;
        map[b.id] = rec;
      });
      try {
        if (typeof Blob === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
          util.toast('이 환경에서는 내보내기를 지원하지 않습니다.', 'error');
          return;
        }
        var blob = new Blob([JSON.stringify(map, null, 2)], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'hare-showcard-saved.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1000);
        util.toast('임시 저장함을 JSON 파일로 내보냈습니다.');
      } catch (e) {
        util.toast('내보내지 못했습니다.', 'error');
      }
    }

    function importSavedJsonText(text) {
      var parsed = parseSavedImport(text);
      if (parsed.error) { util.toast(parsed.error, 'error'); return Promise.resolve(0); }
      var chain = Promise.resolve(0);
      parsed.bundles.forEach(function (bundle) {
        chain = chain.then(function (n) {
          return saveSavedBundle(bundle).then(function () { return n + 1; });
        });
      });
      return chain.then(function (n) {
        state.saved.open = true;
        renderSaved();
        util.toast(n + '개 묶음을 임시 저장함에 가져왔습니다.');
        return n;
      }).catch(function (err) {
        util.toast('가져오지 못했습니다. ' + (err && err.message ? err.message : ''), 'error');
        return 0;
      });
    }

    /* ---------- 임시 저장함 렌더 ---------- */
    function savedBundleRowHtml(b) {
      var total = bundleTotalQty(b);
      var first = b.cards[0] || {};
      var sizeMeta = SIZES[first.size] ? (SIZES[first.size].label + ' ' + SIZES[first.size].dims) : '';
      var more = b.cards.length > 1 ? ' 외 ' + (b.cards.length - 1) + '장' : '';
      return '<div class="sc-saved-row" data-saved-row="' + esc(b.id) + '">' +
        '<div class="sc-saved-main">' +
          '<strong class="sc-saved-name">' + esc(b.name) + '</strong>' +
          '<div class="sc-saved-tags">' +
            '<span class="badge badge-muted">' + b.cards.length + '장 묶음 · 총 ' + total + '장</span>' +
            '<span class="badge badge-muted">' + esc(sizeMeta + more) + '</span>' +
            '<span class="badge badge-muted">' + (b._source === 'remote' ? '실시간' : '이 기기') + '</span>' +
          '</div>' +
          '<span class="hint sc-saved-sub">' + esc(first.productName || '') + (b.createdAt ? ' · ' + esc(util.formatDateTime(b.createdAt)) : '') + '</span>' +
        '</div>' +
        '<div class="sc-saved-actions">' +
          (b.cards.length > 1 ? '<button type="button" class="btn btn-sm btn-ghost" data-action="saved-add-one" data-saved-id="' + esc(b.id) + '">1장 추가</button>' : '') +
          '<button type="button" class="btn btn-sm" data-action="saved-add-all" data-saved-id="' + esc(b.id) + '">' + (b.cards.length > 1 ? '전체 묶음 추가' : '출력함에 추가') + '</button>' +
          '<button type="button" class="btn btn-sm btn-ghost sc-req-del" data-action="saved-delete" data-saved-id="' + esc(b.id) + '">삭제</button>' +
        '</div>' +
      '</div>';
    }

    function savedHtml() {
      var sv = state.saved;
      var list = mergedSavedBundles().sort(function (a, b) {
        return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
      });
      var count = list.length;
      var open = (sv.open === null || sv.open === undefined) ? count > 0 : !!sv.open;
      var html = '<div class="sc-saved-head">' +
        '<button type="button" class="sc-saved-toggle" data-action="saved-toggle" aria-expanded="' + (open ? 'true' : 'false') + '">' +
          '<span class="sc-saved-caret" aria-hidden="true">' + (open ? '▾' : '▸') + '</span>' +
          '<strong>임시 저장함</strong>' +
          '<span class="sc-tab-count">(' + count + ')</span>' +
          '<span class="hint">자주 뽑는 쇼카드 묶음을 이름을 붙여 저장하고 다시 출력함에 추가합니다.</span>' +
        '</button>' +
      '</div>';
      if (!open) return html;
      html += '<div class="sc-saved-body">' +
        '<div class="sc-saved-savebar">' +
          '<label class="search-box sc-saved-namebox"><span class="sr-only">저장 이름</span>' +
            '<input type="search" class="search-input" data-sc-saved-name placeholder="저장 이름 (비우면 제품명 자동)" value="' + esc(sv.nameDraft || '') + '" autocomplete="off">' +
          '</label>' +
          '<div class="sc-saved-btns">' +
            '<button type="button" class="btn btn-sm" data-action="saved-save-current">현재 선택 카드 저장</button>' +
            '<button type="button" class="btn btn-sm" data-action="saved-save-queue">A4 출력함 묶음 저장</button>' +
          '</div>' +
        '</div>' +
        '<p class="hint sc-saved-sync">' + savedSyncNoteHtml() + '</p>' +
        (count
          ? '<div class="sc-saved-list">' + list.map(savedBundleRowHtml).join('') + '</div>'
          : '<div class="sc-saved-empty"><span class="badge badge-muted">임시 저장함 비어 있음</span><p class="hint">[현재 선택 카드 저장]은 점포 신청 탭에서 고른 제품을, [A4 출력함 묶음 저장]은 지금 화면의 출력함 목록을 한 묶음으로 저장합니다.</p></div>') +
        '<details class="sc-saved-io"><summary>JSON 가져오기 / 내보내기 <span class="hint">(예전 쇼카드 저장 목록 형식도 가져올 수 있습니다)</span></summary>' +
          '<div class="sc-saved-io-row">' +
            '<button type="button" class="btn btn-sm btn-ghost" data-action="saved-export">JSON 내보내기</button>' +
            '<label class="btn btn-sm btn-ghost sc-saved-import-label">JSON 가져오기<input type="file" accept="application/json,.json" data-sc-saved-import hidden></label>' +
          '</div>' +
          '<p class="hint">내보내기는 이 기기에 보이는 임시 저장함을 JSON 파일로 저장합니다. 가져오기는 우리 형식과 예전 원본 showcard_saved.json(제품별 1장)을 모두 임시 저장함으로 변환합니다. (운영 DB 자동 복사 없음)</p>' +
        '</details>' +
      '</div>';
      return html;
    }

    function renderSaved() {
      if (!savedHost) return;
      savedHost.innerHTML = savedHtml();
    }

    /* ---------- 관리 탭 렌더 ---------- */
    function manageTypeListForMode(mode) {
      return CARD_TYPE_LIST.filter(function (t) { return t.mode === mode; });
    }

    function manageCurrentType() {
      var st = state.settings;
      var list = manageTypeListForMode(st.mode);
      var found = null;
      list.forEach(function (t) { if (t.id === st.type) found = t; });
      if (!found) { found = list[0]; st.type = found.id; }
      return found;
    }

    function manageSampleData() {
      var entry = (state.loading || state.error) ? null : findCanonicalEntry(state.index, state.req.productId);
      if (!entry) entry = (state.loading || state.error) ? null : findCanonicalEntry(state.index, state.selectedId);
      if (entry) {
        var model = buildCardModel(entry, { storeId: state.req.storeId, size: 'std', season: 'basic', showOrigin: true, qty: 1 });
        return {
          productName: model.productName,
          description: model.description || '제품 설명',
          priceText: model.priceText,
          originText: model.originText,
          allergensText: model.allergensText
        };
      }
      return {
        productName: '우유마들렌',
        description: '부드러운 우유 마들렌',
        priceText: '3,2',
        originText: '밀가루(밀:미국산), 우유(원유:국산), 계란(국산)',
        allergensText: '계란 · 우유 · 밀'
      };
    }

    function sampleCardForType(typeId, sample) {
      var meta = CARD_TYPE_BY_ID[typeId] || CARD_TYPE_BY_ID.standard;
      var s = sample || manageSampleData();
      return {
        productName: s.productName, description: s.description, priceText: s.priceText,
        originText: s.originText, allergensText: s.allergensText,
        size: meta.size, season: meta.season, showOrigin: meta.showOrigin, qty: 1
      };
    }

    function managePreviewHtml() {
      var st = state.settings;
      var settings = st.data;
      var type = manageCurrentType();
      var sample = manageSampleData();
      var card = sampleCardForType(type.id, sample);
      var box = getCardSize(settings, type.id, type.size);
      return '<div class="sc-mg-stage"><div class="sc-mg-stage-card">' + cardHtml(card, { settings: settings }) + '</div></div>' +
        '<p class="hint sc-mg-preview-meta">' + esc(type.label + ' · ' + numText(box.width) + '×' + numText(box.height) + 'mm · ' + (st.mode === 'season' ? '시즌' : '기본') + ' 쇼카드 · 실제 크기(mm) 그대로') + '</p>' +
        '<div class="sc-mg-compare">' +
          '<span class="origin-preview-cap">디자인 비교 (기본 / 시즌1 / 시즌2)</span>' +
          '<div class="sc-mg-compare-row">' +
            '<div class="sc-mg-compare-item"><span>기본</span><div class="sc-mg-mini">' + cardHtml(sampleCardForType('standard', sample), { settings: settings }) + '</div></div>' +
            '<div class="sc-mg-compare-item"><span>시즌1</span><div class="sc-mg-mini">' + cardHtml(sampleCardForType('season', sample), { settings: settings }) + '</div></div>' +
            '<div class="sc-mg-compare-item"><span>시즌2</span><div class="sc-mg-mini">' + cardHtml(sampleCardForType('season-2', sample), { settings: settings }) + '</div></div>' +
          '</div>' +
        '</div>';
    }

    function renderManagePreview() {
      if (!manageRoot || !manageRoot.querySelector) return;
      var host = manageRoot.querySelector('#sc-mg-preview');
      if (host) host.innerHTML = managePreviewHtml();
    }

    function renderManageSavebar() {
      if (!manageRoot || !manageRoot.querySelector) return;
      var st = state.settings;
      var statusEl = manageRoot.querySelector('#sc-mg-save-status');
      if (statusEl) statusEl.textContent = settingsStatusText();
      var btn = manageRoot.querySelector('#sc-mg-save-btn');
      if (btn) {
        btn.disabled = !(canManageCatalog() && st.dirty && st.loaded && !st.saving);
        btn.textContent = st.saving ? '저장 중…' : '저장';
      }
      var resetBtn = manageRoot.querySelector('[data-action="mg-reset-defaults"]');
      if (resetBtn) resetBtn.disabled = !canManageCatalog();
    }

    function manageFieldBlockHtml(field, profile, disabled) {
      var dis = disabled ? ' disabled' : '';
      var fontVal = profile.fonts[field.sizeKey];
      var lhVal = profile.lineHeights[field.key];
      var colorVal = profile.colors[field.key] || '#000000';
      var alignVal = profile.alignments[field.key] || 'center';
      return '<div class="sc-mg-field" data-mg-field="' + field.key + '">' +
        '<div class="sc-mg-field-head"><strong>' + esc(field.label) + '</strong>' +
          (field.key === 'price' ? '<span class="hint">세트·낱개 가격 라벨 크기/색상 포함</span>' : '') +
        '</div>' +
        '<div class="sc-mg-grid">' +
          '<label class="sc-mg-control">크기' +
            '<span class="sc-mg-num"><input type="number" inputmode="decimal" data-mg-font="' + field.sizeKey + '" value="' + numText(fontVal) + '" step="' + field.step + '" min="' + field.min + '" max="' + field.max + '"' + dis + '><em>pt</em></span>' +
          '</label>' +
          '<label class="sc-mg-control">줄간격' +
            '<span class="sc-mg-num"><input type="number" inputmode="decimal" data-mg-lh="' + field.key + '" value="' + numText(lhVal) + '" step="0.05" min="0.8" max="2.5"' + dis + '><em>배</em></span>' +
          '</label>' +
          '<label class="sc-mg-control">' + (field.key === 'price' ? '금액 색상' : '글자 색상') +
            '<span class="sc-mg-color"><input type="color" data-mg-color="' + field.key + '" value="' + esc(colorVal) + '"' + dis + '><code data-mg-hex="' + field.key + '">' + esc(colorVal) + '</code></span>' +
          '</label>' +
          '<label class="sc-mg-control">정렬' +
            '<select data-mg-align="' + field.key + '"' + dis + '>' + ALIGN_OPTIONS.map(function (o) {
              return '<option value="' + o.key + '"' + (alignVal === o.key ? ' selected' : '') + '>' + o.label + '</option>';
            }).join('') + '</select>' +
          '</label>' +
          (field.key === 'price' ? (
            '<label class="sc-mg-control">가격 라벨 크기' +
              '<span class="sc-mg-num"><input type="number" inputmode="decimal" data-mg-font="priceLabelSize" value="' + numText(profile.fonts.priceLabelSize) + '" step="0.5" min="0" max="20"' + dis + '><em>pt</em></span>' +
            '</label>' +
            '<label class="sc-mg-control">가격 라벨 색상' +
              '<span class="sc-mg-color"><input type="color" data-mg-color="priceLabel" value="' + esc(profile.colors.priceLabel || '#ff0000') + '"' + dis + '><code data-mg-hex="priceLabel">' + esc(profile.colors.priceLabel || '#ff0000') + '</code></span>' +
            '</label>'
          ) : '') +
        '</div>' +
      '</div>';
    }

    function managePositionBlockHtml(settings, typeId, field, disabled) {
      var dis = disabled ? ' disabled' : '';
      var p = getPos(settings, typeId, field.key);
      var dp = (DEFAULT_POSITIONS[typeId] && DEFAULT_POSITIONS[typeId][field.key]) || { x: 50, y: 50 };
      var moved = Number(p.x) !== Number(dp.x) || Number(p.y) !== Number(dp.y);
      return '<div class="sc-mg-pos" data-mg-pos="' + field.key + '">' +
        '<div class="sc-mg-pos-head">' +
          '<strong>' + esc(field.label) + '</strong>' +
          '<span class="sc-mg-pos-xy">' +
            '<label>X <input type="number" inputmode="decimal" data-mg-pos-x="' + field.key + '" value="' + numText(p.x) + '" step="1" min="0" max="100"' + dis + '></label>' +
            '<label>Y <input type="number" inputmode="decimal" data-mg-pos-y="' + field.key + '" value="' + numText(p.y) + '" step="1" min="0" max="100"' + dis + '></label>' +
          '</span>' +
          (moved ? '<button type="button" class="btn btn-sm btn-ghost sc-mg-pos-reset" data-action="mg-pos-reset" data-field="' + field.key + '"' + dis + '>초기화</button>' : '') +
        '</div>' +
        '<div class="sc-mg-pad" role="group" aria-label="' + esc(field.label) + ' 위치 미세조정">' +
          '<span></span>' +
          '<button type="button" class="sc-mg-nudge" data-action="mg-nudge" data-field="' + field.key + '" data-dx="0" data-dy="-1" aria-label="' + esc(field.label) + ' 위로"' + dis + '>▲</button>' +
          '<span></span>' +
          '<button type="button" class="sc-mg-nudge" data-action="mg-nudge" data-field="' + field.key + '" data-dx="-1" data-dy="0" aria-label="' + esc(field.label) + ' 왼쪽"' + dis + '>◀</button>' +
          '<span class="sc-mg-pad-center">' + numText(p.x) + '·' + numText(p.y) + '</span>' +
          '<button type="button" class="sc-mg-nudge" data-action="mg-nudge" data-field="' + field.key + '" data-dx="1" data-dy="0" aria-label="' + esc(field.label) + ' 오른쪽"' + dis + '>▶</button>' +
          '<span></span>' +
          '<button type="button" class="sc-mg-nudge" data-action="mg-nudge" data-field="' + field.key + '" data-dx="0" data-dy="1" aria-label="' + esc(field.label) + ' 아래로"' + dis + '>▼</button>' +
          '<span></span>' +
        '</div>' +
      '</div>';
    }

    function managePresetHtml(settings, mode, disabled) {
      var dis = disabled ? ' disabled' : '';
      var presets = (settings.stylePresets && settings.stylePresets[mode]) || {};
      var rows = PRESET_SLOTS.map(function (slot) {
        var exists = !!presets[slot.key];
        return '<div class="sc-mg-preset-row">' +
          '<span class="sc-mg-preset-name">' + esc(slot.label) + (exists ? ' <span class="sc-mg-preset-ok">✓</span>' : '') + '</span>' +
          '<button type="button" class="btn btn-sm" data-action="mg-preset-save" data-slot="' + slot.key + '"' + dis + '>현재값 저장</button>' +
          '<button type="button" class="btn btn-sm btn-ghost" data-action="mg-preset-load" data-slot="' + slot.key + '"' + (disabled || !exists ? ' disabled' : '') + '>불러오기</button>' +
        '</div>';
      }).join('');
      return '<section class="card sc-mg-card">' +
        '<header class="card-head"><div><span class="eyebrow">PRESETS</span><h3>스타일 프리셋 슬롯</h3>' +
        '<p class="hint">리스트 1·2는 글자 설정 저장 슬롯입니다. 현재값을 저장한 뒤 [저장]을 눌러야 모든 기기에 반영됩니다.</p></div></header>' +
        '<div class="sc-mg-presets">' + rows + '</div>' +
        '<p class="hint sc-mg-preset-status" data-mg-preset-status>' + esc(state.settings.presetStatus || '') + '</p>' +
      '</section>';
    }

    /* root-v13 · 배경 디자인 이미지(PNG 8종) 변경 위치 안내 박스 (항상 펼침) */
    function manageBgGuideHtml() {
      var rows = BG_GUIDE_FILES.map(function (f) {
        return '<li class="sc-bg-guide-file" data-bg-file="' + esc(f.file) + '">' +
            '<code class="sc-bg-guide-fname">' + esc(f.file) + '</code>' +
            '<span class="sc-bg-guide-flabel">' + esc(f.label) + ' ' + esc(f.dims) + '</span>' +
          '</li>';
      }).join('');
      return '<section class="card sc-bg-guide" data-sc-bg-guide aria-label="배경 디자인 이미지 변경 안내">' +
          '<header class="sc-bg-guide-head">' +
            '<span class="sc-bg-guide-icon" aria-hidden="true">🖼️</span>' +
            '<div>' +
              '<span class="eyebrow">BACKGROUND DESIGN</span>' +
              '<h3>배경 디자인 이미지(PNG 8종)는 어디서 바꾸나요?</h3>' +
              '<p class="hint">쇼카드 배경 그림은 이 앱 안이 아니라 GitHub 저장소의 이미지 폴더에서 파일을 바꿔 끼우는 방식입니다. 최고관리자가 여기서 글자·좌표·크기를 바꾸고, 배경 그림은 아래 경로에서 교체하세요.</p>' +
            '</div>' +
          '</header>' +
          '<div class="sc-bg-guide-where">' +
            '<span class="origin-preview-cap">변경 위치</span>' +
            '<p class="sc-bg-guide-path">GitHub 저장소 <code>harebakery-cmd/hare-allergen</code> → <code>images/showcard/</code> 폴더</p>' +
            '<a class="btn btn-sm sc-bg-guide-link" href="' + esc(BG_GUIDE_URL) + '" target="_blank" rel="noopener noreferrer">GitHub에서 images/showcard 폴더 열기 ↗</a>' +
          '</div>' +
          '<div class="sc-bg-guide-files-wrap">' +
            '<span class="origin-preview-cap">파일명 8종 (권장 크기 mm)</span>' +
            '<ul class="sc-bg-guide-files">' + rows + '</ul>' +
          '</div>' +
          '<p class="sc-bg-guide-tip"><strong>교체 팁</strong> ' + esc(BG_GUIDE_TIP) + '</p>' +
        '</section>';
    }

    function renderManage() {
      if (!manageRoot) return;
      var st = state.settings;
      var settings = st.data;
      var type = manageCurrentType();
      var canManage = canManageCatalog();
      var dis = !canManage;
      var profile = getStyleProfile(settings, st.mode);
      var size = getCardSize(settings, type.id, type.size);
      var modesHtml = MANAGE_MODES.map(function (m) {
        return '<button type="button" class="sc-seg-btn' + (st.mode === m.key ? ' is-active' : '') + '" data-action="mg-mode" data-mode="' + m.key + '">' + esc(m.label) + '</button>';
      }).join('');
      var typesHtml = manageTypeListForMode(st.mode).map(function (t) {
        var b = getCardSize(settings, t.id, t.size);
        return '<button type="button" class="sc-seg-btn' + (st.type === t.id ? ' is-active' : '') + '" data-action="mg-type" data-type="' + t.id + '">' +
          esc(t.short) + ' <small>' + numText(b.width) + '×' + numText(b.height) + 'mm</small></button>';
      }).join('');
      var fieldsHtml = MANAGE_FIELDS.map(function (f) { return manageFieldBlockHtml(f, profile, dis); }).join('');
      var positionsHtml = MANAGE_FIELDS.map(function (f) { return managePositionBlockHtml(settings, type.id, f, dis); }).join('');
      var html = '' +
        (canManage ? '' : '<div class="sc-manage-lock" data-sc-manage-lock>🔒 관리자(또는 최고관리자)만 설정을 변경 · 저장할 수 있습니다. 지금은 저장된 설정을 읽기 전용으로 미리 봅니다.</div>') +
        '<div class="sc-manage-topbar">' +
          '<div class="sc-manage-modes sc-seg" role="tablist" aria-label="쇼카드 관리 구분">' + modesHtml + '</div>' +
          '<div class="sc-manage-savebar">' +
            '<span class="sc-mg-save-status" id="sc-mg-save-status">' + esc(settingsStatusText()) + '</span>' +
            '<div class="sc-mg-savebtns">' +
              '<button type="button" class="btn btn-sm btn-ghost" data-action="mg-reset-defaults"' + (canManage ? '' : ' disabled') + '>기본값 초기화</button>' +
              '<button type="button" class="btn btn-primary btn-sm" data-action="mg-save" id="sc-mg-save-btn"' + ((canManage && st.dirty && st.loaded && !st.saving) ? '' : ' disabled') + '>' + (st.saving ? '저장 중…' : '저장') + '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        manageBgGuideHtml() +
        '<div class="sc-manage-types-row"><span class="origin-preview-cap">편집 대상 카드</span><div class="sc-manage-types sc-seg">' + typesHtml + '</div></div>' +
        '<div class="sc-manage-layout">' +
          '<div class="sc-manage-controls">' +
            '<section class="card sc-mg-card">' +
              '<header class="card-head"><div><span class="eyebrow">TYPOGRAPHY</span><h3>' + (st.mode === 'season' ? '시즌' : '기본') + ' 쇼카드 글자 설정</h3>' +
              '<p class="hint">항목별 크기(pt) · 줄간격 · 색상 · 정렬을 바꾸면 오른쪽 미리보기에 즉시 반영됩니다.</p></div></header>' +
              '<div class="sc-mg-fields">' + fieldsHtml + '</div>' +
            '</section>' +
            '<section class="card sc-mg-card">' +
              '<header class="card-head"><div><span class="eyebrow">POSITION · SIZE</span><h3>위치 · 카드 크기 — ' + esc(type.label) + '</h3>' +
              '<p class="hint">좌표는 카드 폭/높이 대비 %(중심 앵커)입니다. ▲▼◀▶ 버튼으로 1%씩 미세 조정합니다.</p></div></header>' +
              '<div class="sc-mg-size-row">' +
                '<label class="sc-mg-control">가로' +
                  '<span class="sc-mg-num"><input type="number" inputmode="decimal" data-mg-size="width" value="' + numText(size.width) + '" step="1" min="20" max="220"' + (dis ? ' disabled' : '') + '><em>mm</em></span>' +
                '</label>' +
                '<label class="sc-mg-control">세로' +
                  '<span class="sc-mg-num"><input type="number" inputmode="decimal" data-mg-size="height" value="' + numText(size.height) + '" step="1" min="20" max="220"' + (dis ? ' disabled' : '') + '><em>mm</em></span>' +
                '</label>' +
              '</div>' +
              '<div class="sc-mg-pos-grid">' + positionsHtml + '</div>' +
            '</section>' +
            managePresetHtml(settings, st.mode, dis) +
          '</div>' +
          '<div class="sc-manage-preview">' +
            '<section class="card sc-mg-preview-card">' +
              '<header class="card-head"><div><span class="eyebrow">LIVE PREVIEW</span><h3>실시간 미니 프리뷰</h3>' +
              '<p class="hint">숫자 · 색상 · 위치 변경이 즉시 반영됩니다. 카드는 다크모드에서도 흰 바탕/원본 색상(mm·pt)을 유지합니다.</p></div></header>' +
              '<div id="sc-mg-preview" class="sc-mg-preview">' + managePreviewHtml() + '</div>' +
            '</section>' +
          '</div>' +
        '</div>';
      manageRoot.innerHTML = html;
    }

    /* ---------------- 탭 3 · 미리보기 · 원산지 (root-v7) ---------------- */
    function currentEntry() {
      return findCanonicalEntry(state.index, state.selectedId);
    }

    function renderResults() {
      if (!resultsHost || state.loading || state.error) return;
      resultsHost.innerHTML = searchResultsHtml({
        index: state.index,
        search: state.search,
        selectedId: state.selectedId
      });
    }

    function renderPreview() {
      if (!previewHost) return;
      var entry = currentEntry();
      if (!entry && state.selectedId) {
        state.selectedId = '';
        writeSelectedId('');
      }
      previewHost.innerHTML = previewHtml({
        loading: state.loading,
        error: state.error,
        preview: entry ? buildPreviewModel(entry, state.manualIngId) : null
      });
    }

    /* ---------------- root-v15 · 피오피 탭 (WS.popStudio) · 이미지 A4 인쇄 ---------------- */

    function ensurePopStudio() {
      if (!popRoot || popMounted) return;
      if (WS.popStudio && typeof WS.popStudio.mount === 'function') {
        try {
          popCleanup = WS.popStudio.mount(popRoot);
          popMounted = true;
        } catch (err) {
          popRoot.innerHTML = '<div class="empty is-error">피오피 스튜디오를 불러오지 못했습니다. ' + esc(err && err.message ? err.message : '') + '</div>';
        }
      } else {
        popRoot.innerHTML = '<div class="empty is-error">피오피 스튜디오 모듈을 찾을 수 없습니다.</div>';
      }
    }

    function imgprintIngredients() {
      try { return (WS.ingredients && WS.ingredients.getList) ? WS.ingredients.getList() : []; } catch (e) { return []; }
    }

    function imgprintSourceList() {
      return imgprintSources(CARD_TYPE_LIST, designImageFor, imgprintIngredients(), state.imgprint.uploads);
    }

    function imgprintSelectedImages() {
      var sel = state.imgprint.selected || {};
      return imgprintSourceList().filter(function (s) { return !!sel[s.key]; });
    }

    /*
     * 이미지 A4 인쇄 탭 렌더
     *   · 왼쪽: 쇼카드 이미지(배경 디자인 8종) · 원라벨 이미지(WS.ingredients 라벨 사진) · 직접 업로드
     *   · 오른쪽: 고른 이미지를 A4 자동 배치(열 2/3/4 · 여백 · 재단선 점선)한 페이지 미리보기
     */
    function renderImgPrint() {
      if (!imgprintSourcesHost || !imgprintPagesHost) return;
      var sources = imgprintSourceList();
      var sel = state.imgprint.selected || (state.imgprint.selected = {});
      var i;
      for (i = sources.length - 1; i >= 0; i--) { /* noop — 키 정리는 아래 filter */ }
      Object.keys(sel).forEach(function (k) {
        if (!sources.some(function (s) { return s.key === k; })) delete sel[k];
      });
      var html = '';
      IMGPRINT_GROUPS.forEach(function (group) {
        var items = sources.filter(function (s) { return s.group === group; });
        if (!items.length) return;
        html += '<div class="sc-imgprint-group" data-imgprint-group="' + esc(group) + '">' +
          '<div class="sc-imgprint-group-head"><h4>' + esc(group) + '</h4><span class="hint">' + items.length + '개</span></div>' +
          '<div class="sc-imgprint-grid">' + items.map(function (s) {
            var on = !!sel[s.key];
            return '<label class="sc-imgprint-item' + (on ? ' is-on' : '') + '">' +
              '<input type="checkbox" data-sc-imgpick="' + esc(s.key) + '"' + (on ? ' checked' : '') + '>' +
              '<span class="sc-imgprint-thumb"><img src="' + esc(s.url) + '" alt="" loading="lazy"></span>' +
              '<span class="sc-imgprint-meta"><b>' + esc(s.label) + '</b><small>' + esc(s.sub || '') + '</small></span>' +
              '<span class="sc-imgprint-checkmark" aria-hidden="true">✓</span>' +
            '</label>';
          }).join('') + '</div>' +
        '</div>';
      });
      var labelCount = sources.filter(function (s) { return s.group === '원라벨 이미지'; }).length;
      if (!labelCount) {
        html += '<p class="hint sc-imgprint-empty-labels">등록된 원라벨 라벨 사진이 없습니다. 라벨 사진은 <a href="#/origin?tab=library">원산지(원라벨 관리)</a> 게시판의 재료 · 라벨 라이브러리에서 등록합니다.</p>';
      }
      imgprintSourcesHost.innerHTML = html;

      var selected = sources.filter(function (s) { return !!sel[s.key]; });
      var layout = computeImageA4Layout({ cols: state.imgprint.cols, margin: state.imgprint.margin });
      var pages = paginateImages(selected, layout.perPage);
      if (imgprintColsSel) imgprintColsSel.value = String(state.imgprint.cols);
      if (imgprintMarginSel) imgprintMarginSel.value = String(state.imgprint.margin);
      if (imgprintCutChk) imgprintCutChk.checked = state.imgprint.cut !== false;
      if (imgprintInfoHost) imgprintInfoHost.textContent = selected.length
        ? (selected.length + '장 선택 → A4 ' + pages.length + '장 (' + layout.cols + '열 × ' + layout.rows + '행 · 페이지당 ' + layout.perPage + '칸)')
        : '인쇄할 이미지를 골라 주세요.';
      if (imgprintPageInfoHost) imgprintPageInfoHost.textContent = selected.length
        ? ('A4 ' + pages.length + '장 · 페이지당 ' + layout.perPage + '칸 (' + layout.cols + '열 × ' + layout.rows + '행) · 칸 ' + layout.cellW + '×' + layout.cellH + 'mm')
        : '이미지를 선택하면 A4 배치가 자동으로 만들어집니다.';
      if (imgprintSourceInfoHost) imgprintSourceInfoHost.textContent = sources.length + '개 이미지 · 쇼카드 ' +
        sources.filter(function (s) { return s.group === '쇼카드 이미지'; }).length + ' · 원라벨 ' + labelCount + ' · 직접 업로드 ' + state.imgprint.uploads.length;
      if (!selected.length) {
        imgprintPagesHost.innerHTML = '<div class="empty sc-imgprint-empty"><span class="badge badge-muted">선택 없음</span><p class="hint">왼쪽에서 쇼카드 이미지 · 원라벨 라벨 사진을 고르거나 직접 업로드해 보세요.</p></div>';
        return;
      }
      var sheets = imgA4PagesHtml(selected, layout, { cut: state.imgprint.cut });
      imgprintPagesHost.innerHTML = sheets
        .replace(/<section class="img-a4-page"/g, '<div class="img-a4-preview-box"><section class="img-a4-page"')
        .replace(/<\/section>/g, '</section></div>');
    }

    function resizeUploadImage(dataUrl, maxSide) {
      return new Promise(function (resolve, reject) {
        try {
          var img = new Image();
          img.onload = function () {
            try {
              var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
              var scale = Math.min(1, maxSide / Math.max(w, h));
              var tw = Math.max(1, Math.round(w * scale)), th = Math.max(1, Math.round(h * scale));
              var canvas = document.createElement('canvas');
              canvas.width = tw; canvas.height = th;
              var ctx = canvas.getContext('2d');
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, tw, th);
              ctx.drawImage(img, 0, 0, tw, th);
              resolve(canvas.toDataURL('image/jpeg', 0.86));
            } catch (e) { reject(e); }
          };
          img.onerror = function () { reject(new Error('이미지 형식을 읽지 못했습니다.')); };
          img.src = dataUrl;
        } catch (e) { reject(e); }
      });
    }

    function handleImgPrintFiles(files) {
      if (!files || !files.length) return;
      var list = [];
      for (var i = 0; i < files.length && i < 12; i++) list.push(files[i]);
      util.toast('이미지를 처리하는 중…');
      var jobs = list.map(function (file) {
        return new Promise(function (resolve) {
          var reader = new FileReader();
          reader.onload = function () {
            var raw = String(reader.result || '');
            var id = 'up-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
            resizeUploadImage(raw, 1400).then(function (out) {
              resolve({ id: id, name: file.name || '업로드 이미지', dataUrl: out });
            }).catch(function () {
              resolve({ id: id, name: file.name || '업로드 이미지', dataUrl: raw });
            });
          };
          reader.onerror = function () { resolve(null); };
          reader.readAsDataURL(file);
        });
      });
      Promise.all(jobs).then(function (results) {
        var added = 0;
        results.forEach(function (u) {
          if (!u) return;
          state.imgprint.uploads.push(u);
          state.imgprint.selected['upload:' + u.id] = true;
          added++;
        });
        if (added) util.toast(added + '장의 이미지를 추가했습니다.');
        else util.toast('이미지를 읽지 못했습니다.', 'error');
        renderImgPrint();
      });
    }

    function cleanupImgPrintMode() {
      try {
        if (document.body && document.body.classList) document.body.classList.remove('sc-imgprint-mode');
        var root = document.getElementById('sc-imgprint-root');
        if (root && root.parentNode) root.parentNode.removeChild(root);
      } catch (e) { /* ignore */ }
    }

    function printImgPrint() {
      var selected = imgprintSelectedImages();
      if (!selected.length) { util.toast('먼저 인쇄할 이미지를 선택해 주세요.', 'error'); return; }
      var built = buildImgPrintRootHtml(selected, { cols: state.imgprint.cols, margin: state.imgprint.margin, cut: state.imgprint.cut });
      var root = null;
      try { root = document.getElementById('sc-imgprint-root'); } catch (e) { root = null; }
      if (!root) {
        root = document.createElement('div');
        root.id = 'sc-imgprint-root';
        root.className = 'img-a4-print-root';
        document.body.appendChild(root);
      }
      root.innerHTML = built.html;
      if (document.body && document.body.classList) document.body.classList.add('sc-imgprint-mode');
      try {
        window.print();
      } catch (e2) {
        cleanupImgPrintMode();
        util.toast('인쇄 창을 열지 못했습니다.', 'error');
        return;
      }
      setTimeout(cleanupImgPrintMode, 1500);
    }

    /* ---------------- 탭 1 · 점포 신청 ---------------- */
    function reqCardModel() {
      if (state.loading || state.error) return null;
      var entry = findCanonicalEntry(state.index, state.req.productId);
      if (!entry) return null;
      return buildCardModel(entry, {
        storeId: state.req.storeId,
        size: state.req.size,
        season: state.req.season,
        showOrigin: state.req.showOrigin,
        qty: state.req.qty
      });
    }

    function renderReqTypeTabs() {
      if (!reqTypeHost) return;
      reqTypeHost.innerHTML = REQUEST_TYPES.map(function (t) {
        var on = state.req.type === t.key;
        return '<button type="button" class="sc-type-btn' + (on ? ' is-active' : '') + '" role="tab" aria-selected="' + (on ? 'true' : 'false') + '" data-action="req-type" data-type="' + esc(t.key) + '">' + esc(t.label) + '</button>';
      }).join('');
    }

    function renderReqChips() {
      if (!reqChipsHost) return;
      var isShowcard = state.req.type === 'showcard';
      var html;
      if (isShowcard) {
        html = '<button type="button" class="chip-btn' + (state.req.storeId === '' ? ' is-active' : '') + '" data-action="req-store" data-store-id="">전체</button>';
        html += storeList().map(function (s) {
          return '<button type="button" class="chip-btn' + (state.req.storeId === s.id ? ' is-active' : '') + '" data-action="req-store" data-store-id="' + esc(s.id) + '" title="' + esc(s.name) + '">' + esc(s.short) + '</button>';
        }).join('');
      } else {
        html = designStoreOptions().map(function (s) {
          return '<button type="button" class="chip-btn' + (String(state.req.storeId || '') === s.id ? ' is-active' : '') + '" data-action="req-store" data-store-id="' + esc(s.id) + '" title="' + esc(s.label) + '">' + esc(s.label) + '</button>';
        }).join('');
      }
      reqChipsHost.innerHTML = html;
      if (reqStoreHintHost) {
        reqStoreHintHost.textContent = isShowcard
          ? '점포별 별도 금액이 있으면 자동 우선 적용됩니다. 담은 항목은 담았을 때의 점포가 유지됩니다.'
          : '전 지점 또는 신청할 점포를 고르세요. 담은 항목은 담았을 때의 점포가 유지됩니다.';
      }
    }

    function renderReqResults() {
      if (!reqResultsHost) return;
      if (state.loading || state.error) {
        reqResultsHost.innerHTML = previewHtml({ loading: state.loading, error: state.error, preview: null });
        return;
      }
      reqResultsHost.innerHTML = reqSearchResultsHtml({
        index: state.index,
        search: state.req.search,
        selectedId: state.req.productId,
        storeId: state.req.storeId
      });
    }

    function renderReqSelected() {
      if (!reqSelectedHost) return;
      var entry = (state.loading || state.error) ? null : findCanonicalEntry(state.index, state.req.productId);
      if (!entry) {
        if (state.req.productId) state.req.productId = '';
        reqSelectedHost.innerHTML = '<p class="hint sc-req-hint">아직 선택된 제품이 없습니다.</p>';
        return;
      }
      var base = Number(entry.price) || 0;
      var price = resolveStorePrice(entry, state.req.storeId);
      var note = (state.req.storeId && price > 0 && price !== base) ? ' <span class="badge badge-warn">점포별 금액 적용</span>' : '';
      reqSelectedHost.innerHTML =
        '<div class="sc-req-selected-box">' +
          '<div>' +
            '<span class="origin-preview-cap">선택한 제품</span>' +
            '<strong class="sc-req-selected-name">' + esc(entry.canonicalName || entry.name) + '</strong>' +
            '<p class="origin-meta"><span class="badge badge-muted">' + esc(entry.category || '미분류') + '</span>' +
              '<span class="origin-price">' + esc(productsLayer ? productsLayer.formatPrice(price) : '') + '</span>' + note +
            '</p>' +
          '</div>' +
        '</div>';
    }

    function renderReqOptions() {
      if (reqSizeHost) {
        reqSizeHost.innerHTML = SIZE_KEYS.map(function (k) {
          var s = SIZES[k];
          return '<button type="button" class="sc-seg-btn' + (state.req.size === k ? ' is-active' : '') + '" data-action="req-size" data-size="' + k + '">' +
            esc(s.label) + ' <small>' + esc(s.dims) + '</small></button>';
        }).join('');
      }
      if (reqSeasonHost) {
        reqSeasonHost.innerHTML = SEASON_KEYS.map(function (k) {
          var s = SEASONS[k];
          return '<button type="button" class="sc-seg-btn' + (state.req.season === k ? ' is-active' : '') + '" data-action="req-season" data-season="' + k + '">' + esc(s.label) + '</button>';
        }).join('');
      }
      if (reqCoatingHost) {
        reqCoatingHost.innerHTML =
          '<button type="button" class="sc-seg-btn' + (state.req.coating !== false ? ' is-active' : '') + '" data-action="req-coating" data-coating="1">O</button>' +
          '<button type="button" class="sc-seg-btn' + (state.req.coating === false ? ' is-active' : '') + '" data-action="req-coating" data-coating="0">X</button>';
      }
      if (reqQtyInput && reqQtyInput.value !== undefined && String(reqQtyInput.value) !== String(state.req.qty)) {
        reqQtyInput.value = String(state.req.qty);
      }
      if (reqOriginInput && reqOriginInput.checked !== undefined) reqOriginInput.checked = state.req.showOrigin !== false;
      if (reqNoteInput && reqNoteInput.value !== undefined && String(reqNoteInput.value || '') !== String(state.req.note || '')) {
        reqNoteInput.value = state.req.note || '';
      }
    }

    /* ---------------- root-v14 · 신청 종류 전환 · 디자인 입력 필드 ---------------- */
    function renderReqMode() {
      var isShowcard = state.req.type === 'showcard';
      if (reqShowcardBody) reqShowcardBody.hidden = !isShowcard;
      if (reqDesignBody) reqDesignBody.hidden = isShowcard;
      if (reqPreviewCard) reqPreviewCard.hidden = !isShowcard;
      if (reqDesignPreviewHost) reqDesignPreviewHost.hidden = isShowcard;
    }

    function currentDesignValues(type) {
      var t = DESIGN_TYPES[type] ? type : state.req.type;
      if (!state.reqDesign[t]) state.reqDesign[t] = defaultDesignValues(t);
      return state.reqDesign[t];
    }

    function renderDesignFields() {
      if (!reqDesignFieldsHost) return;
      var type = state.req.type;
      if (!DESIGN_TYPES[type]) { reqDesignFieldsHost.innerHTML = ''; return; }
      reqDesignFieldsHost.innerHTML = designFieldsHtml(type, currentDesignValues(type), { scope: 'new' });
    }

    function renderDesignPreview() {
      if (!reqDesignSummaryHost) return;
      var type = state.req.type;
      if (!DESIGN_TYPES[type]) { reqDesignSummaryHost.innerHTML = ''; return; }
      var vals = currentDesignValues(type);
      var ok = designFormValid(type, vals);
      var hint = designFormHint(type, vals);
      var rec = { type: type, storeId: state.req.storeId, qty: vals.qty !== undefined ? vals.qty : 1, fields: designFieldsFromValues(type, vals) };
      var specs = designRecordSpecs(rec);
      var specsHtml = specs.map(function (p) {
        return '<span class="sc-dsr-spec"><em>' + esc(p[0]) + '</em><strong>' + esc(p[1]) + '</strong></span>';
      }).join('');
      var details = [];
      if (type === 'pop' && designTrim(vals.content)) {
        details.push('<p class="sc-dsr-text"><em>공통 내용</em> <span>' + esc(vals.content) + '</span></p>');
      }
      if (type === 'etc') {
        details.push('<p class="sc-dsr-etc-text">' + esc(vals.note || '요청 사항을 입력하면 여기에 미리 보입니다.') + '</p>');
      }
      if (type !== 'etc' && designTrim(vals.note)) {
        details.push('<p class="sc-dsr-text"><em>요청 사항</em> <span>' + esc(vals.note) + '</span></p>');
      }
      var notice = type === 'pop' ? POP_NOTICE : (type === 'topper' ? TOPPER_NOTICE : '');
      reqDesignSummaryHost.innerHTML = '<header class="card-head"><div>' +
          '<span class="eyebrow">DESIGN REQUEST</span>' +
          '<h3>' + esc(designTypeLabel(type)) + ' 신청 요약</h3>' +
          '<p class="hint">' + esc(designStoreLabel(state.req.storeId)) + ' · [신청하기]를 누르면 디자인 요청함으로 전송됩니다.</p>' +
        '</div>' +
        '<span class="badge ' + (ok ? 'badge-accent' : 'badge-muted') + '" data-df-valid>' + (ok ? '담을 준비 완료' : '입력 필요') + '</span>' +
      '</header>' +
      '<div class="sc-df-summary-card" data-df-summary>' +
        '<div class="sc-df-summary-title"><span class="sc-receipt-typebadge sc-type-' + esc(type) + '">' + esc(designBadgeLabel(type)) + '</span><strong>' + esc(designTypeLabel(type)) + '</strong></div>' +
        (specsHtml ? '<div class="sc-dsr-specs">' + specsHtml + '</div>' : '') +
        details.join('') +
        (notice ? '<p class="hint sc-df-notice">' + esc(notice) + '</p>' : '') +
        '<p class="hint sc-df-hint" data-df-hint>' + esc(ok ? '왼쪽 아래 [+ 추가하기]로 영수증에 담은 뒤, [신청하기]로 한 번에 보냅니다.' : hint) + '</p>' +
      '</div>';
    }

    function pendingCountForSize(sizeKey, storeId) {
      return mergedRequests().filter(function (r) {
        return r.status === 'pending' && r.size === sizeKey && (!storeId || r.storeId === storeId);
      }).length;
    }

    function renderReqPreview() {
      if (!reqPreviewHost) return;
      var entry = (state.loading || state.error) ? null : findCanonicalEntry(state.index, state.req.productId);
      if (!entry) {
        if (state.req.productId) state.req.productId = '';
        reqPreviewHost.innerHTML = '<div class="sc-card-stage-empty"><span class="badge badge-muted">실시간 미리보기</span>' +
          '<p class="hint">점포와 제품을 선택하면 실제 크기 쇼카드가 여기에 나타납니다.</p></div>';
        if (reqMetaHost) reqMetaHost.textContent = '실제 크기(90×60mm · 85×48mm · 60×60mm) 그대로 미리 보여줍니다.';
        if (reqA4InfoHost) reqA4InfoHost.innerHTML = '';
        renderReqSubmitState();
        return;
      }
      var card = reqCardModel();
      reqPreviewHost.innerHTML = '<div class="sc-card-stage-card">' + cardHtml(card) + '</div>';
      var size = SIZES[card.size];
      var pages = Math.ceil(card.qty / size.perPage);
      if (reqMetaHost) {
        reqMetaHost.textContent = card.storeName + ' · ' + size.label + ' ' + size.dims + ' · ' + SEASONS[card.season].label +
          ' · 원산지 표시 ' + (card.showOrigin ? 'ON' : 'OFF') + ' · ' + card.qty + '장';
      }
      if (reqA4InfoHost) {
        var pendingSame = pendingCountForSize(card.size, state.req.storeId);
        reqA4InfoHost.innerHTML =
          '<div class="sc-a4-info-row"><strong>' + card.qty + '장 → A4 ' + pages + '장</strong>' +
            '<span class="hint">1장에 ' + size.perPage + '칸 (' + size.cols + '열 × ' + size.rows + '행) · 이 점포·사이즈 대기 ' + pendingSame + '장</span></div>' +
          '<div class="sc-a4-info-row"><span class="hint">가격 ' + esc(card.priceText) + (card.storePriceApplied ? ' <span class="badge badge-warn">점포별 금액 우선 적용</span>' : ' (기본 금액)') + '</span></div>';
      }
      renderReqSubmitState();
    }

    function renderReqEditing() {
      if (!reqEditingHost) return;
      if (!state.editingId) { reqEditingHost.innerHTML = ''; return; }
      var rec = findMergedRequest(state.editingId);
      reqEditingHost.innerHTML = '<div class="sc-editing-banner"><span class="badge badge-warn">수정 중</span> ' +
        esc(rec ? rec.productName : '') + ' 신청을 수정하고 있습니다. <button type="button" class="btn btn-sm btn-ghost" data-action="req-cancel-edit">수정 취소</button></div>';
    }

    function renderDesignSubmitState() {
      if (!reqSubmitHost) return;
      var type = state.req.type;
      var vals = currentDesignValues(type);
      var ok = designFormValid(type, vals);
      var hint = designFormHint(type, vals);
      reqSubmitHost.innerHTML =
        '<button type="button" class="btn btn-primary sc-submit-btn sc-add-btn" data-action="req-add"' + (ok ? '' : ' disabled') + '>+ 추가하기</button>' +
        '<p class="hint sc-submit-hint">' + esc(ok ? '누르면 오른쪽 영수증 신청서에 담깁니다. [신청하기]를 누르면 디자인 요청함으로 전송됩니다.' : (hint || '입력 항목을 채워 주세요.')) + '</p>';
    }

    function renderReqSubmitState() {
      if (!reqSubmitHost) return;
      if (state.req.type !== 'showcard') { renderDesignSubmitState(); return; }
      var entry = (state.loading || state.error) ? null : findCanonicalEntry(state.index, state.req.productId);
      var editing = !!state.editingId;
      if (editing) {
        reqSubmitHost.innerHTML =
          '<button type="button" class="btn btn-primary sc-submit-btn" data-action="req-submit"' + (entry ? '' : ' disabled') + '>수정 저장</button>' +
          '<button type="button" class="btn btn-ghost" data-action="req-cancel-edit">수정 취소</button>' +
          '<p class="hint sc-submit-hint">' + (entry ? '수정 내용을 저장하면 [A4 출력함]의 해당 신청이 갱신됩니다.' : '제품을 선택하면 수정 내용을 저장할 수 있습니다.') + '</p>';
        return;
      }
      reqSubmitHost.innerHTML =
        '<button type="button" class="btn btn-primary sc-submit-btn sc-add-btn" data-action="req-add"' + (entry ? '' : ' disabled') + '>+ 추가하기</button>' +
        '<p class="hint sc-submit-hint">' + (entry ? '누르면 오른쪽 영수증 신청서에 담깁니다. (바로 신청되지 않습니다)' : '제품을 검색해 선택하면 영수증에 담을 수 있습니다.') + '</p>';
    }

    /* ---------------- root-v13 · 영수증 신청서 렌더 · 조작 ---------------- */
    function receiptLocalNote() {
      if (canWriteRealtime()) {
        return '관리자 로그인: [신청하기]를 누르면 쇼카드는 A4 출력함(showcardRequests), 피오피·배너·케익 토퍼·라벨출력·기타는 디자인 요청함(designRequests)으로 한 번에 전송됩니다.';
      }
      return '영수증 초안은 이 기기에 자동 보관됩니다. [신청하기]를 누르면 쇼카드는 A4 출력함, 피오피·배너·케익 토퍼·라벨출력·기타는 디자인 요청함으로 전송됩니다.';
    }

    function renderReceipt() {
      if (!receiptHost) return;
      receiptHost.innerHTML = receiptHtml(state.receipt.items, {
        notice: state.receipt.notice,
        submitting: state.receipt.submitting,
        localNote: receiptLocalNote()
      });
    }

    function persistReceipt() {
      writeLocalReceipt(state.receipt.items);
    }

    function receiptItemByKey(key) {
      var list = state.receipt.items || [];
      for (var i = 0; i < list.length; i++) if (receiptLineKey(list[i]) === key) return list[i];
      return null;
    }

    function addCurrentDesignToReceipt() {
      var type = state.req.type;
      var vals = currentDesignValues(type);
      if (!designFormValid(type, vals)) {
        util.toast(designFormHint(type, vals) || '입력 항목을 채워 주세요.', 'error');
        return;
      }
      var norm = normalizeDesignValues(type, vals);
      var item = {
        type: type,
        storeId: normalizeDesignStoreId(state.req.storeId),
        qty: type === 'etc' ? 1 : clampDesignQty(norm.qty),
        fields: designFieldsFromValues(type, norm),
        addedAt: new Date().toISOString()
      };
      if (type === 'etc') {
        var guard = 0;
        while (guard < 50 && state.receipt.items.some(function (x) { return receiptLineKey(x) === receiptLineKey(item); })) {
          guard++;
          item.addedAt = new Date(new Date(item.addedAt).getTime() + 1).toISOString();
        }
      }
      var key = receiptLineKey(item);
      var next = state.receipt.items.map(function (it) { return assign({}, it); });
      var merged = false;
      var prevQty = 0;
      for (var i = 0; i < next.length; i++) {
        if (receiptLineKey(next[i]) === key) {
          if (type === 'etc') break;
          prevQty = clampDesignQty(next[i].qty);
          next[i].qty = clampDesignQty(prevQty + item.qty);
          merged = true;
          break;
        }
      }
      if (!merged) next.push(item);
      state.receipt.items = next;
      state.receipt.notice = null;
      persistReceipt();
      /* 연속 추가 준비: 수량은 1로, 라벨 품목명·기타 내용은 비움 (같은 스펙은 수량 합산) */
      if (type === 'etc') {
        state.reqDesign.etc.note = '';
      } else {
        if (type === 'label' && state.reqDesign.label) state.reqDesign.label.itemName = '';
        if (state.reqDesign[type]) state.reqDesign[type].qty = 1;
      }
      renderRequestPanel();
      var totals = receiptTotals(state.receipt.items);
      var title = designRecordSummary(item);
      if (merged) {
        util.toast('같은 요청이 이미 담겨 있어 수량을 합쳤어요. ' + title + ' (' + prevQty + '→' + clampDesignQty(prevQty + item.qty) + '개 · 총 ' + totals.kinds + '건)');
      } else {
        util.toast('영수증에 담았어요. ' + title + (type === 'etc' ? '' : ' ×' + item.qty + '개') + ' (총 ' + totals.kinds + '건)');
      }
    }

    function addCurrentToReceipt() {
      if (state.loading || state.error) return;
      if (state.editingId) { util.toast('수정 중에는 [수정 저장]을 눌러 주세요.', 'error'); return; }
      if (state.req.type !== 'showcard') { addCurrentDesignToReceipt(); return; }
      var entry = findCanonicalEntry(state.index, state.req.productId);
      if (!entry) { util.toast('먼저 제품을 검색해 선택해 주세요.', 'error'); return; }
      var model = buildCardModel(entry, {
        storeId: state.req.storeId,
        size: state.req.size,
        season: state.req.season,
        showOrigin: state.req.showOrigin,
        qty: state.req.qty
      });
      var item = {
        type: 'showcard',
        productId: model.productId,
        productName: model.productName,
        description: model.description,
        priceText: model.priceText,
        originText: model.originText,
        allergensText: model.allergensText,
        storeId: model.storeId,
        size: model.size,
        season: model.season,
        showOrigin: model.showOrigin,
        coating: state.req.coating !== false,
        note: designTrim(state.req.note),
        qty: clampQty(model.qty),
        addedAt: new Date().toISOString()
      };
      var key = receiptLineKey(item);
      var next = state.receipt.items.map(function (it) { return assign({}, it); });
      var merged = false;
      var prevQty = 0;
      for (var i = 0; i < next.length; i++) {
        if (receiptLineKey(next[i]) === key) {
          prevQty = clampQty(next[i].qty);
          next[i].qty = clampQty(prevQty + item.qty);
          merged = true;
          break;
        }
      }
      if (!merged) next.push(item);
      state.receipt.items = next;
      state.receipt.notice = null;
      persistReceipt();
      /* 연속 추가가 편하도록 제품 선택·검색어·수량·요청 사항만 초기화하고 점포/사이즈/디자인/원산지/코팅은 유지 */
      state.req.productId = '';
      state.req.search = '';
      state.req.note = '';
      state.req.qty = 1;
      if (reqSearchInput && reqSearchInput.value !== undefined) reqSearchInput.value = '';
      if (reqNoteInput && reqNoteInput.value !== undefined) reqNoteInput.value = '';
      renderRequestPanel();
      if (reqSearchInput && typeof reqSearchInput.focus === 'function') {
        try { reqSearchInput.focus(); } catch (e) { /* ignore */ }
      }
      var totals = receiptTotals(state.receipt.items);
      var sizeMeta = SIZES[item.size] || SIZES.std;
      var seasonMeta = SEASONS[item.season] || SEASONS.basic;
      var label = item.productName + ' ' + sizeMeta.label + ' · ' + seasonMeta.label + ' · 원산지 ' + (item.showOrigin ? 'ON' : 'OFF');
      if (merged) {
        util.toast('같은 옵션이 이미 담겨 있어 수량을 합쳤어요. ' + label + ' (' + prevQty + '→' + clampQty(prevQty + item.qty) + '장 · 총 ' + totals.kinds + '종 ' + totals.cards + '장)');
      } else {
        util.toast('영수증에 담았어요. ' + label + ' ×' + item.qty + '장 (총 ' + totals.kinds + '종 ' + totals.cards + '장)');
      }
    }

    function changeReceiptQty(key, delta) {
      var item = receiptItemByKey(key);
      if (!item) return;
      if (item.type === 'etc') return;
      var isDesign = isDesignReceiptItem(item);
      var cur = isDesign ? clampDesignQty(item.qty) : clampQty(item.qty);
      var nextQty = isDesign ? clampDesignQty(cur + delta) : clampQty(cur + delta);
      if (nextQty === cur) return;
      item.qty = nextQty;
      state.receipt.notice = null;
      persistReceipt();
      renderReceipt();
    }

    function removeReceiptItem(key) {
      var before = state.receipt.items.length;
      state.receipt.items = state.receipt.items.filter(function (it) { return receiptLineKey(it) !== key; });
      if (state.receipt.items.length === before) return;
      state.receipt.notice = null;
      persistReceipt();
      renderReceipt();
      util.toast('영수증에서 삭제했습니다.');
    }

    function clearReceipt() {
      if (!state.receipt.items.length) return;
      state.receipt.items = [];
      state.receipt.notice = null;
      persistReceipt();
      renderReceipt();
      util.toast('영수증을 비웠습니다.');
    }

    function receiptDoneToast(notice) {
      var s = notice.showKinds || 0;
      var d = notice.designKinds || 0;
      if (s && d) return '쇼카드 ' + s + '건 → A4 출력함, 디자인 요청 ' + d + '건 → 디자인 요청함으로 보냈어요!';
      if (s) return s + '건(' + (notice.showCards || 0) + '장)을 A4 출력함으로 보냈어요!';
      if (d) return '디자인 요청 ' + d + '건을 디자인 요청함으로 보냈어요!';
      return '';
    }

    function submitReceipt() {
      if (state.receipt.submitting) return;
      var items = state.receipt.items.slice();
      if (!items.length) {
        util.toast('영수증에 담긴 항목이 없습니다. 먼저 [+ 추가하기]로 담아 주세요.', 'error');
        return;
      }
      var totals = receiptTotals(items);
      var acc = account();
      var createdBy = acc ? (acc.id || acc.displayName || acc.name || acc.uid || '') : '비로그인';
      var now = new Date().toISOString();
      var showItems = items.filter(function (it) { return !isDesignReceiptItem(it); });
      var designItems = items.filter(function (it) { return isDesignReceiptItem(it); });
      var showRecs = showItems.map(function (it) {
        return {
          id: newRequestId(),
          storeId: it.storeId || '',
          productId: it.productId || '',
          productName: it.productName || '제품명',
          priceText: it.priceText || '—',
          originText: it.originText || '',
          allergensText: it.allergensText || '',
          description: it.description || '',
          size: SIZES[it.size] ? it.size : 'std',
          season: SEASONS[it.season] ? it.season : 'basic',
          showOrigin: it.showOrigin !== false,
          coating: it.coating !== false,
          note: designTrim(it.note),
          qty: clampQty(it.qty === undefined ? 1 : it.qty),
          status: 'pending',
          createdAt: now,
          createdBy: createdBy
        };
      });
      var designRecs = designItems.map(function (it) {
        var type = it.type;
        return {
          id: newDesignId(),
          type: type,
          storeId: normalizeDesignStoreId(it.storeId),
          qty: type === 'etc' ? 1 : clampDesignQty(it.qty === undefined ? 1 : it.qty),
          fields: designFieldsFromValues(type, assign({}, it.fields || {}, { qty: it.qty })),
          status: 'before',
          adminMemo: '',
          createdAt: now,
          createdBy: createdBy,
          updatedAt: now
        };
      });
      var showCards = 0;
      showRecs.forEach(function (r) { showCards += r.qty; });
      state.receipt.submitting = true;
      renderReceipt();
      var notice = {
        showKinds: showRecs.length, designKinds: designRecs.length,
        showCards: showCards, cards: showCards, kinds: showRecs.length,
        a4Pages: totals.a4Pages, size: showRecs.length ? showRecs[0].size : 'std',
        at: new Date().toISOString()
      };
      var afterSuccess = function () {
        state.receipt.submitting = false;
        state.receipt.items = [];
        state.receipt.notice = notice;
        persistReceipt();
        state.req.qty = 1;
        renderRequestPanel();
        renderRequests();
        renderDesignRequests();
        util.toast(receiptDoneToast(notice));
      };
      var onFail = function (err) {
        state.receipt.submitting = false;
        renderReceipt();
        util.toast('신청을 저장하지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.'), 'error');
      };
      if (canWriteRealtime()) {
        /* 관리자 실시간 모드: 경로별로 한 번의 batch update 로 일괄 추가 (기존 다른 신청 보존) */
        var jobs = [];
        if (showRecs.length) {
          var patch = {};
          showRecs.forEach(function (r) { patch[r.id] = r; });
          var showJob;
          if (typeof WS.store.update === 'function') showJob = WS.store.update(REQUESTS_PATH, patch);
          else showJob = Promise.all(showRecs.map(function (r) { return WS.store.set(REQUESTS_PATH + '/' + r.id, r); }));
          jobs.push(Promise.resolve(showJob).then(function () {
            showRecs.forEach(function (r) { state.requests.remote[r.id] = r; });
            var local = readLocalRequestsMap();
            var changed = false;
            showRecs.forEach(function (r) { if (local[r.id]) { delete local[r.id]; changed = true; } });
            if (changed) setLocalMap(local);
          }));
        }
        if (designRecs.length) {
          var designPatch = {};
          designRecs.forEach(function (r) { designPatch[r.id] = r; });
          var designJob;
          if (typeof WS.store.update === 'function') designJob = WS.store.update(DESIGN_PATH, designPatch);
          else designJob = Promise.all(designRecs.map(function (r) { return WS.store.set(DESIGN_PATH + '/' + r.id, r); }));
          jobs.push(Promise.resolve(designJob).then(function () {
            designRecs.forEach(function (r) { state.dsr.remote[r.id] = r; });
            var dlocal = readLocalDesignMap();
            var dchanged = false;
            designRecs.forEach(function (r) { if (dlocal[r.id]) { delete dlocal[r.id]; dchanged = true; } });
            if (dchanged) setLocalDesignMap(dlocal);
          }));
        }
        Promise.all(jobs).then(afterSuccess).catch(onFail);
        return;
      }
      /* 비로그인/직원: 이 기기(localStorage)에 한 번에 저장 — 쇼카드/디자인은 각각 다른 키 */
      if (showRecs.length) {
        var map = readLocalRequestsMap();
        showRecs.forEach(function (r) { map[r.id] = r; });
        setLocalMap(map);
      }
      if (designRecs.length) {
        var dmap = readLocalDesignMap();
        designRecs.forEach(function (r) { dmap[r.id] = r; });
        setLocalDesignMap(dmap);
      }
      afterSuccess();
    }

    function gotoA4FromReceipt() {
      var notice = state.receipt.notice;
      if (notice && notice.size && SIZES[notice.size]) state.a4.size = notice.size;
      state.a4.status = 'pending';
      state.a4.storeId = '';
      setTab('a4');
      renderRequests();
    }

    function gotoDesignFromReceipt() {
      state.dsr.filterStore = 'all';
      state.dsr.filterStatus = 'all';
      setTab('design');
      renderDesignRequests();
    }

    function renderRequestPanel() {
      renderReqTypeTabs();
      renderReqChips();
      renderReqResults();
      renderReqSelected();
      renderReqOptions();
      renderReqMode();
      renderReqPreview();
      renderDesignFields();
      renderDesignPreview();
      renderReqEditing();
      renderReceipt();
      renderReqSubmitState();
    }

    /* ---------------- 탭 2 · A4 출력함 ---------------- */
    function filteredA4Requests() {
      return mergedRequests().filter(function (r) {
        if (r.size !== state.a4.size) return false;
        if (state.a4.status !== 'all' && r.status !== state.a4.status) return false;
        if (state.a4.storeId && r.storeId !== state.a4.storeId) return false;
        return true;
      }).sort(compareRequestsAsc);
    }

    function renderA4Toolbar() {
      if (a4SizeTabsHost) {
        a4SizeTabsHost.innerHTML = SIZE_KEYS.map(function (k) {
          var s = SIZES[k];
          var pending = pendingCountForSize(k, state.a4.storeId);
          return '<button type="button" class="sc-seg-btn' + (state.a4.size === k ? ' is-active' : '') + '" data-action="a4-size" data-size="' + k + '">' +
            esc(s.label) + ' <small>' + esc(s.dims) + ' · ' + s.perPage + '장/장</small>' +
            (pending ? ' <span class="sc-seg-count">' + pending + '</span>' : '') + '</button>';
        }).join('');
      }
      if (a4StatusHost) {
        var statuses = [{ key: 'pending', label: '대기' }, { key: 'printed', label: '완료' }, { key: 'all', label: '전체' }];
        var all = mergedRequests().filter(function (r) { return r.size === state.a4.size && (!state.a4.storeId || r.storeId === state.a4.storeId); });
        a4StatusHost.innerHTML = statuses.map(function (st) {
          var n = st.key === 'all' ? all.length : all.filter(function (r) { return r.status === st.key; }).length;
          return '<button type="button" class="chip-btn' + (state.a4.status === st.key ? ' is-active' : '') + '" data-action="a4-status" data-status="' + st.key + '">' +
            esc(st.label) + ' <span class="chip-count">' + n + '</span></button>';
        }).join('');
      }
      if (a4StoreSel && a4StoreSel.innerHTML !== undefined && !a4StoreBuilt) {
        a4StoreSel.innerHTML = '<option value="">전체 점포</option>' + storeList().map(function (s) {
          return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>';
        }).join('');
        a4StoreBuilt = true;
      }
      if (a4StoreSel && a4StoreSel.value !== undefined) a4StoreSel.value = state.a4.storeId || '';
    }

    function reqRowHtml(r) {
      var size = SIZES[r.size] || SIZES.std;
      var season = SEASONS[r.season] || SEASONS.basic;
      return '<div class="sc-req-row' + (r.status === 'printed' ? ' is-printed' : '') + '" data-req-row="' + esc(r.id) + '">' +
          '<div class="sc-req-main">' +
            '<strong class="sc-req-name">' + esc(r.productName) + '</strong>' +
            '<div class="sc-req-tags">' +
              '<span class="badge badge-muted">' + esc(size.label + ' ' + size.dims) + '</span>' +
              '<span class="badge badge-muted">' + esc(season.label) + '</span>' +
              (r.showOrigin ? '' : '<span class="badge badge-muted">원산지 OFF</span>') +
              '<span class="badge ' + (r.status === 'printed' ? 'badge-accent' : 'badge-warn') + '">' + (r.status === 'printed' ? '출력 완료' : '대기') + '</span>' +
              '<span class="badge badge-muted">' + (r._source === 'remote' ? '실시간' : '이 기기') + '</span>' +
            '</div>' +
            '<span class="hint sc-req-sub">' + esc(storeLabel(r.storeId)) + ' · 수량 ' + r.qty + '장 · ' + esc(r.priceText) +
              (r.coating === false ? ' · 코팅 X' : '') + (r.note ? ' · 요청: ' + esc(r.note) : '') +
              (r.originText ? ' · ' + esc(r.originText) : '') + '</span>' +
          '</div>' +
          '<div class="sc-req-actions">' +
            '<button type="button" class="btn btn-sm btn-ghost" data-action="req-edit" data-req-id="' + esc(r.id) + '">수정</button>' +
            '<button type="button" class="btn btn-sm btn-ghost" data-action="req-toggle" data-req-id="' + esc(r.id) + '">' + (r.status === 'printed' ? '대기로' : '완료') + '</button>' +
            '<button type="button" class="btn btn-sm btn-ghost sc-req-del" data-action="req-delete" data-req-id="' + esc(r.id) + '">삭제</button>' +
          '</div>' +
        '</div>';
    }

    function renderRequests() {
      var all = mergedRequests();
      var pendingAll = all.filter(function (r) { return r.status === 'pending'; }).length;
      if (tabCountHost) tabCountHost.textContent = '(' + pendingAll + ')';

      renderA4Toolbar();

      var list = filteredA4Requests();
      var cards = expandCards(list, state.a4.size);
      var size = SIZES[state.a4.size];
      var pages = paginateCards(cards, state.a4.size);

      if (a4SheetsHost) {
        if (pages.length) {
          a4SheetsHost.innerHTML = '<div class="sc-a4-sheet-viewport">' + buildSheetsHtml(cards, state.a4.size, { settings: state.settings.data }) + '</div>';
        } else {
          a4SheetsHost.innerHTML = '<div class="sc-a4-empty"><span class="badge badge-muted">A4 시트</span>' +
            '<p class="hint">' + esc(size.label + ' ' + size.dims) + ' 묶음에 출력할 신청 카드가 없습니다. [점포 신청] 탭에서 쇼카드를 신청해 보세요.</p></div>';
        }
      }
      if (a4ListHost) {
        a4ListHost.innerHTML = list.length
          ? list.slice().sort(compareRequestsDesc).map(reqRowHtml).join('')
          : '<div class="empty dash-empty">조건에 맞는 신청이 없습니다.</div>';
      }
      if (a4SummaryHost) {
        a4SummaryHost.innerHTML = '<strong>' + cards.length + '장 → A4 ' + pages.length + '장</strong>' +
          '<span class="hint">1장에 ' + size.perPage + '칸 (' + size.cols + '열 × ' + size.rows + '행) · 대기 ' + pendingAll + '건</span>';
      }
      if (a4PageInfoHost) {
        a4PageInfoHost.textContent = cards.length
          ? '페이지당 ' + size.perPage + '장 (' + size.cols + '열 × ' + size.rows + '행) · 총 ' + pages.length + '페이지' + (pages.length ? ' · ' + pages[0].length + '장/' + size.perPage + '칸' : '')
          : '신청한 카드가 생기면 같은 사이즈끼리 A4 한 장에 자동으로 배치됩니다.';
      }
      if (a4ListInfoHost) {
        a4ListInfoHost.textContent = '표시 ' + list.length + '건 · 사이즈별 묶음 [' + size.label + ' ' + size.dims + ']';
      }
      if (a4SyncNoteHost) a4SyncNoteHost.innerHTML = syncNoteHtml();
      if (a4PrintBtn && a4PrintBtn.disabled !== undefined) a4PrintBtn.disabled = !cards.length;
      var pendingInFilter = all.filter(function (r) {
        return r.status === 'pending' && r.size === state.a4.size && (!state.a4.storeId || r.storeId === state.a4.storeId);
      }).length;
      if (a4CompleteBtn && a4CompleteBtn.disabled !== undefined) a4CompleteBtn.disabled = !pendingInFilter;
    }

    /* ---------------- 탭 3 · 디자인 요청함 (root-v14) ---------------- */
    function renderDesignFilters(storeScoped) {
      if (dsrStoreFilterHost) {
        var storeOpts = [{ id: 'all', label: '전체' }].concat(designStoreOptions().map(function (s) { return { id: s.id, label: s.label }; }));
        dsrStoreFilterHost.innerHTML = storeOpts.map(function (s) {
          var on = String(state.dsr.filterStore) === String(s.id);
          return '<button type="button" class="chip-btn' + (on ? ' is-active' : '') + '" data-action="dsr-store" data-store="' + esc(s.id) + '">' + esc(s.label) + '</button>';
        }).join('');
      }
      if (dsrStatusFilterHost) {
        var counts = designCounts(storeScoped || []);
        var statusOpts = [{ key: 'all', label: '전체', n: counts.total }].concat(DESIGN_STATUS_KEYS.map(function (k) { return { key: k, label: DESIGN_STATUS[k].label, n: counts[k] }; }));
        dsrStatusFilterHost.innerHTML = statusOpts.map(function (s) {
          return '<button type="button" class="chip-btn' + (state.dsr.filterStatus === s.key ? ' is-active' : '') + '" data-action="dsr-status" data-status="' + esc(s.key) + '">' + esc(s.label) + ' <span class="chip-count">' + s.n + '</span></button>';
        }).join('');
      }
      if (dsrSortHost) {
        var sorts = [{ key: 'desc', label: '최신순' }, { key: 'asc', label: '오래된순' }];
        dsrSortHost.innerHTML = sorts.map(function (s) {
          return '<button type="button" class="sc-seg-btn' + (state.dsr.sort === s.key ? ' is-active' : '') + '" data-action="dsr-sort" data-sort="' + s.key + '">' + esc(s.label) + '</button>';
        }).join('');
      }
    }

    function renderDesignLegacy(all) {
      if (!dsrLegacyHost) return;
      var missing = legacyDesignMissing(all.map(function (r) { return r.id; }));
      if (!missing.length) {
        dsrLegacyHost.innerHTML = '<span class="badge sc-dsr-legacy-done" data-dsr-legacy-done>기존 신청 3건 불러오기 완료</span>';
        return;
      }
      var label = missing.length === LEGACY_DESIGN_REQUESTS.length ? '기존 신청 3건 불러오기' : ('기존 신청 ' + missing.length + '건 더 불러오기');
      dsrLegacyHost.innerHTML = '<button type="button" class="btn btn-sm" data-action="dsr-legacy-import">' + esc(label) + ' <span class="sc-dsr-legacy-count">' + missing.length + '/3</span></button>' +
        '<span class="hint">예전 사이트의 디자인 신청 3건(12-28 라벨출력 · 12-11 기타 · 12-05 기타)을 그대로 가져옵니다.</span>';
    }

    function designCardOpts(r) {
      var editing = state.dsr.editId === r.id && !!state.dsr.editDraft;
      return {
        editable: canEditDesignRecord(r),
        memoEditing: state.dsr.memoEditId === r.id,
        memoDraft: state.dsr.memoEditId === r.id ? state.dsr.memoDraft : '',
        editing: editing,
        editDraft: editing ? state.dsr.editDraft : null
      };
    }

    function renderDesignRequests() {
      var all = mergedDesignRequests();
      var active = all.filter(function (r) { return r.status !== 'done'; }).length;
      if (designTabCountHost) designTabCountHost.textContent = '(' + active + ')';

      var storeScoped = all.filter(function (r) {
        if (state.dsr.filterStore === 'all') return true;
        return String(r.storeId || '') === String(state.dsr.filterStore);
      });
      var c = designCounts(storeScoped);
      if (dsrSummaryHost) {
        dsrSummaryHost.innerHTML = '<strong data-dsr-summary-text>진행 중 ' + c.progress + '건 · 시작 전 ' + c.before + '건 · 완료 ' + c.done + '건</strong>' +
          '<span class="badge badge-muted">전체 ' + c.total + '건</span>';
      }
      renderDesignFilters(storeScoped);
      if (dsrSyncNoteHost) dsrSyncNoteHost.innerHTML = designSyncNoteHtml();
      renderDesignLegacy(all);

      if (!dsrListHost) return;
      var filtered = filterDesignList(all, { store: state.dsr.filterStore, status: state.dsr.filterStatus, sort: state.dsr.sort });
      var groups = groupDesignByDate(filtered);
      if (!filtered.length) {
        var msg = all.length
          ? '조건에 맞는 디자인 요청이 없습니다. 필터를 바꿔 보세요.'
          : '아직 디자인 요청이 없습니다. [점포 신청] 탭에서 피오피 · 배너(실사 출력) · 케익 토퍼 · 라벨출력 · 기타를 신청하면 여기에 날짜별로 모입니다.';
        dsrListHost.innerHTML = '<div class="card sc-dsr-empty" data-dsr-empty><span class="badge badge-muted">디자인 요청함</span><p class="hint">' + esc(msg) + '</p></div>';
        return;
      }
      dsrListHost.innerHTML = groups.map(function (g) {
        return '<section class="sc-dsr-group" data-dsr-date="' + esc(g.dateKey) + '">' +
            '<header class="sc-dsr-group-head"><h3>' + esc(g.heading) + ' <span class="sc-dsr-group-count">· ' + g.count + '건</span></h3></header>' +
            '<div class="sc-dsr-cards">' + g.items.map(function (r) { return designCardHtml(r, designCardOpts(r)); }).join('') + '</div>' +
          '</section>';
      }).join('');
    }

    function buildPrintRoot() {
      var root = null;
      try { root = document.getElementById('showcard-print-root'); } catch (e) { root = null; }
      if (!root) {
        root = document.createElement('div');
        root.id = 'showcard-print-root';
        document.body.appendChild(root);
      }
      var list = filteredA4Requests();
      var cards = expandCards(list, state.a4.size);
      root.innerHTML = buildSheetsHtml(cards, state.a4.size, { settings: state.settings.data });
      return cards.length > 0;
    }

    function beforePrint() {
      if (state.tab !== 'a4') return;
      if (!buildPrintRoot()) return;
      if (document.body && document.body.classList) document.body.classList.add('showcard-print-mode');
    }

    function afterPrint() {
      if (document.body && document.body.classList) document.body.classList.remove('showcard-print-mode');
      cleanupImgPrintMode();
    }

    function printA4() {
      if (state.tab !== 'a4') setTab('a4');
      if (!buildPrintRoot()) {
        util.toast('인쇄할 카드가 없습니다. 먼저 쇼카드를 신청해 주세요.', 'error');
        return;
      }
      if (document.body && document.body.classList) document.body.classList.add('showcard-print-mode');
      try {
        window.print();
      } catch (e) {
        afterPrint();
        util.toast('인쇄 창을 열지 못했습니다.', 'error');
        return;
      }
      setTimeout(afterPrint, 1200);
    }

    function setTab(tab) {
      /* root-v15 최종 탭 순서: 점포 신청 | A4 출력함 | 피오피 | 디자인 요청함 | 이미지 A4 인쇄 | 관리 */
      if (['request', 'a4', 'pop', 'design', 'imgprint', 'manage'].indexOf(tab) < 0) tab = 'request';
      state.tab = tab;
      var tabs = container.querySelectorAll ? container.querySelectorAll('[data-sc-tab]') : [];
      for (var i = 0; i < tabs.length; i++) {
        var on = tabs[i].getAttribute('data-sc-tab') === tab;
        if (tabs[i].classList) tabs[i].classList.toggle('is-active', on);
        tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
      }
      var panels = container.querySelectorAll ? container.querySelectorAll('[data-sc-panel]') : [];
      for (var j = 0; j < panels.length; j++) {
        panels[j].hidden = panels[j].getAttribute('data-sc-panel') !== tab;
      }
      if (tab === 'a4') { renderRequests(); renderSaved(); }
      if (tab === 'pop') ensurePopStudio();
      if (tab === 'design') renderDesignRequests();
      if (tab === 'imgprint') renderImgPrint();
      if (tab === 'manage') renderManage();
    }

    /* ---------------- 신청 · 수정 · 완료 · 삭제 ---------------- */
    function submitRequest() {
      /* root-v13: 새 신청은 오른쪽 영수증 장바구니의 [신청하기]로만 일괄 전송합니다. 이 함수는 A4 출력함의 [수정 저장] 전용입니다. */
      if (!state.editingId) {
        util.toast('제품을 영수증에 담은 뒤 [신청하기 (A4 출력함으로 보내기)]를 눌러 주세요.', 'error');
        return;
      }
      if (state.loading || state.error) return;
      var entry = findCanonicalEntry(state.index, state.req.productId);
      if (!entry) {
        util.toast('먼저 제품을 검색해 선택해 주세요.', 'error');
        return;
      }
      var model = buildCardModel(entry, {
        storeId: state.req.storeId,
        size: state.req.size,
        season: state.req.season,
        showOrigin: state.req.showOrigin,
        qty: state.req.qty
      });
      var existing = state.editingId ? findMergedRequest(state.editingId) : null;
      var acc = account();
      var rec = {
        id: state.editingId || newRequestId(),
        storeId: model.storeId,
        productId: model.productId,
        productName: model.productName,
        priceText: model.priceText,
        originText: model.originText,
        allergensText: model.allergensText,
        description: model.description,
        size: model.size,
        season: model.season,
        showOrigin: model.showOrigin,
        qty: model.qty,
        status: existing ? existing.status : 'pending',
        createdAt: existing ? existing.createdAt : new Date().toISOString(),
        createdBy: existing ? existing.createdBy : (acc ? (acc.id || acc.displayName || acc.name || acc.uid || '') : '비로그인')
      };
      var wasEditing = !!state.editingId;
      saveRequest(rec).then(function () {
        util.toast(wasEditing ? '신청을 수정했습니다.' : '쇼카드를 신청했습니다. [A4 출력함]에서 A4로 인쇄하세요.');
        state.editingId = '';
        state.req.qty = 1;
        renderReqOptions();
        renderReqEditing();
        renderReqPreview();
      }).catch(function (err) {
        var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        util.toast('신청을 저장하지 못했습니다. ' + msg, 'error');
      });
    }

    function startEditRequest(id) {
      var rec = findMergedRequest(id);
      if (!rec) return;
      state.editingId = id;
      state.req.storeId = rec.storeId || '';
      state.req.productId = rec.productId || '';
      state.req.size = rec.size || 'std';
      state.req.season = rec.season || 'basic';
      state.req.showOrigin = rec.showOrigin !== false;
      state.req.qty = rec.qty || 1;
      state.req.search = rec.productName || '';
      if (reqSearchInput) reqSearchInput.value = state.req.search;
      setTab('request');
      renderRequestPanel();
    }

    function toggleRequestStatus(id) {
      var rec = findMergedRequest(id);
      if (!rec) return;
      if (rec._source === 'remote' && !canWriteRealtime()) {
        util.toast('관리자가 저장한 신청은 관리자 로그인 시 변경할 수 있습니다.', 'error');
        return;
      }
      var next = {};
      for (var k in rec) { if (Object.prototype.hasOwnProperty.call(rec, k) && k !== '_source') next[k] = rec[k]; }
      next.status = rec.status === 'printed' ? 'pending' : 'printed';
      saveRequest(next).then(function () {
        util.toast(next.status === 'printed' ? '출력 완료로 표시했습니다.' : '대기로 되돌렸습니다.');
      }).catch(function (err) {
        util.toast('상태를 변경하지 못했습니다. ' + (err && err.message ? err.message : ''), 'error');
      });
    }

    function completeAllPending() {
      var targets = mergedRequests().filter(function (r) {
        return r.status === 'pending' && r.size === state.a4.size && (!state.a4.storeId || r.storeId === state.a4.storeId);
      });
      if (!targets.length) return;
      var blocked = 0;
      var jobs = [];
      targets.forEach(function (rec) {
        if (rec._source === 'remote' && !canWriteRealtime()) { blocked++; return; }
        var next = {};
        for (var k in rec) { if (Object.prototype.hasOwnProperty.call(rec, k) && k !== '_source') next[k] = rec[k]; }
        next.status = 'printed';
        jobs.push(saveRequest(next));
      });
      Promise.all(jobs).then(function () {
        var done = targets.length - blocked;
        if (done > 0) util.toast(done + '건을 출력 완료로 처리했습니다.');
        if (blocked > 0) util.toast(blocked + '건은 관리자가 저장한 신청이라 관리자 로그인 시 변경할 수 있습니다.', 'error');
      });
    }

    /* ---------------- root-v12 · 관리 탭 입력 처리 ---------------- */
    function manageGuard() {
      if (!canManageCatalog()) {
        util.toast('관리자만 설정을 변경할 수 있습니다. (읽기 전용)', 'error');
        return false;
      }
      return true;
    }

    function updateManageHex(key, value) {
      if (!manageRoot || !manageRoot.querySelector) return;
      var el = manageRoot.querySelector('[data-mg-hex="' + key + '"]');
      if (el) el.textContent = value;
    }

    function ensureManageProfile() {
      var st = state.settings;
      st.data.styleProfiles = st.data.styleProfiles || {};
      st.data.styleProfiles[st.mode] = getStyleProfile(st.data, st.mode);
      return st.data.styleProfiles[st.mode];
    }

    function applyManageFont(t) {
      if (!manageGuard()) return;
      var key = t.getAttribute ? t.getAttribute('data-mg-font') : '';
      var field = null;
      MANAGE_FIELDS.forEach(function (f) { if (f.sizeKey === key) field = f; });
      if (!field) return;
      var v = clampManageNum(t.value, field.min, field.max);
      if (v === null) return;
      var profile = ensureManageProfile();
      profile.fonts[key] = v;
      markSettingsDirty();
      renderManagePreview();
      renderManageSavebar();
    }

    function applyManageLineHeight(t) {
      if (!manageGuard()) return;
      var key = t.getAttribute ? t.getAttribute('data-mg-lh') : '';
      if (!MANAGE_FIELD_BY_KEY[key]) return;
      var v = clampManageNum(t.value, 0.8, 2.5);
      if (v === null) return;
      var profile = ensureManageProfile();
      profile.lineHeights[key] = v;
      markSettingsDirty();
      renderManagePreview();
      renderManageSavebar();
    }

    function applyManageColor(t) {
      if (!manageGuard()) return;
      var key = t.getAttribute ? t.getAttribute('data-mg-color') : '';
      if (!key) return;
      var val = String(t.value || '').trim();
      if (!/^#[0-9a-fA-F]{6}$/.test(val)) return;
      var profile = ensureManageProfile();
      profile.colors[key] = val.toLowerCase();
      updateManageHex(key, val.toLowerCase());
      markSettingsDirty();
      renderManagePreview();
      renderManageSavebar();
    }

    function applyManageAlign(t) {
      if (!manageGuard()) return;
      var key = t.getAttribute ? t.getAttribute('data-mg-align') : '';
      if (!MANAGE_FIELD_BY_KEY[key]) return;
      var val = String(t.value || 'center');
      if (['left', 'center', 'right'].indexOf(val) < 0) return;
      var profile = ensureManageProfile();
      profile.alignments[key] = val;
      markSettingsDirty();
      renderManagePreview();
      renderManageSavebar();
    }

    function applyManagePos(t) {
      if (!manageGuard()) return;
      var isX = t.matches('[data-mg-pos-x]');
      var key = t.getAttribute ? t.getAttribute(isX ? 'data-mg-pos-x' : 'data-mg-pos-y') : '';
      if (!MANAGE_FIELD_BY_KEY[key]) return;
      var v = clampManageNum(t.value, 0, 100);
      if (v === null) return;
      var typeId = manageCurrentType().id;
      var cur = getPos(state.settings.data, typeId, key);
      state.settings.data.positions[typeId] = state.settings.data.positions[typeId] || {};
      state.settings.data.positions[typeId][key] = isX ? { x: v, y: Number(cur.y) } : { x: Number(cur.x), y: v };
      markSettingsDirty();
      renderManagePreview();
      renderManageSavebar();
    }

    function applyManageSize(t) {
      if (!manageGuard()) return;
      var dim = t.getAttribute ? t.getAttribute('data-mg-size') : '';
      if (dim !== 'width' && dim !== 'height') return;
      var v = clampManageNum(t.value, 20, 220);
      if (v === null) return;
      var typeId = manageCurrentType().id;
      var box = getCardSize(state.settings.data, typeId, manageCurrentType().size);
      state.settings.data.sizes[typeId] = { width: dim === 'width' ? v : box.width, height: dim === 'height' ? v : box.height };
      markSettingsDirty();
      renderManagePreview();
      renderManageSavebar();
    }

    function handleSavedImportFile(t) {
      var files = t.files;
      var file = files && files[0];
      if (!file) return;
      try {
        if (typeof FileReader === 'undefined') {
          util.toast('이 환경에서는 파일 가져오기를 지원하지 않습니다.', 'error');
          return;
        }
        var reader = new FileReader();
        reader.onload = function () { importSavedJsonText(String(reader.result || '')); };
        reader.onerror = function () { util.toast('파일을 읽지 못했습니다.', 'error'); };
        reader.readAsText(file);
      } catch (e) {
        util.toast('파일을 읽지 못했습니다.', 'error');
      }
    }

    /* ---------------- 이벤트 ---------------- */
    function handleClick(e) {
      var tabBtn = e.target.closest ? e.target.closest('[data-sc-tab]') : null;
      if (tabBtn && container.contains(tabBtn)) {
        setTab(tabBtn.getAttribute('data-sc-tab'));
        return;
      }
      var actionBtn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!actionBtn || !container.contains(actionBtn)) return;
      var action = actionBtn.getAttribute('data-action');
      var cid = actionBtn.getAttribute('data-canonical-id') || state.selectedId;
      var reqId = actionBtn.getAttribute('data-req-id');

      /* root-v15 · 이미지 A4 인쇄 */
      if (action === 'imgprint-clear') { state.imgprint.selected = {}; renderImgPrint(); return; }
      if (action === 'imgprint-select-all') {
        imgprintSourceList().forEach(function (s) { state.imgprint.selected[s.key] = true; });
        renderImgPrint();
        return;
      }
      if (action === 'imgprint-print') { printImgPrint(); return; }

      /* 탭 1 · 점포 신청 */
      if (action === 'req-type') {
        var nt = actionBtn.getAttribute('data-type');
        if (REQUEST_TYPE_KEYS.indexOf(nt) < 0 || state.req.type === nt) return;
        state.req.type = nt;
        if (nt !== 'showcard' && state.editingId) state.editingId = '';
        renderRequestPanel();
        return;
      }
      if (action === 'req-store') {
        state.req.storeId = actionBtn.getAttribute('data-store-id') || '';
        renderReqChips();
        renderReqResults();
        renderReqSelected();
        renderReqPreview();
        renderDesignPreview();
        return;
      }
      if (action === 'req-coating') {
        state.req.coating = actionBtn.getAttribute('data-coating') !== '0';
        renderReqOptions();
        return;
      }
      if (action === 'req-pick') {
        state.req.productId = actionBtn.getAttribute('data-canonical-id') || '';
        renderReqResults();
        renderReqSelected();
        renderReqPreview();
        return;
      }
      if (action === 'req-size') {
        var sz = actionBtn.getAttribute('data-size');
        if (SIZES[sz]) state.req.size = sz;
        renderReqOptions();
        renderReqPreview();
        return;
      }
      if (action === 'req-season') {
        var sn = actionBtn.getAttribute('data-season');
        if (SEASONS[sn]) state.req.season = sn;
        renderReqOptions();
        renderReqPreview();
        return;
      }
      if (action === 'req-qty-up' || action === 'req-qty-down') {
        state.req.qty = clampQty((state.req.qty || 1) + (action === 'req-qty-up' ? 1 : -1));
        renderReqOptions();
        renderReqPreview();
        return;
      }
      if (action === 'req-add') {
        addCurrentToReceipt();
        return;
      }
      if (action === 'req-submit') {
        submitRequest();
        return;
      }
      /* root-v13 · 영수증 신청서 장바구니 */
      if (action === 'rcpt-inc' || action === 'rcpt-dec') {
        changeReceiptQty(actionBtn.getAttribute('data-rcpt-key') || '', action === 'rcpt-inc' ? 1 : -1);
        return;
      }
      if (action === 'rcpt-remove') {
        removeReceiptItem(actionBtn.getAttribute('data-rcpt-key') || '');
        return;
      }
      if (action === 'rcpt-clear') {
        clearReceipt();
        return;
      }
      if (action === 'rcpt-submit') {
        submitReceipt();
        return;
      }
      if (action === 'rcpt-goto-a4') {
        gotoA4FromReceipt();
        return;
      }
      if (action === 'rcpt-goto-design') {
        gotoDesignFromReceipt();
        return;
      }
      /* root-v14 · 디자인 종류별 입력 필드 세그먼트 버튼 */
      if (action === 'df-set') {
        var dfScope = actionBtn.getAttribute('data-df-scope') || 'new';
        var dfType = actionBtn.getAttribute('data-df-type') || state.req.type;
        var dfId = actionBtn.getAttribute('data-df-id') || '';
        applyDesignField(dfScope, dfType, dfId, actionBtn.getAttribute('data-df-field') || '', actionBtn.getAttribute('data-df-value') || '');
        if (dfScope === 'edit') {
          renderDesignRequests();
        } else {
          renderDesignFields();
          renderDesignSubmitState();
          renderDesignPreview();
        }
        return;
      }
      if (action === 'req-cancel-edit') {
        state.editingId = '';
        renderReqEditing();
        renderReqSubmitState();
        return;
      }

      /* 탭 3 · 디자인 요청함 (root-v14) */
      if (action === 'dsr-store') {
        var dsStore = actionBtn.getAttribute('data-store');
        state.dsr.filterStore = (dsStore === null || dsStore === undefined) ? 'all' : String(dsStore);
        renderDesignRequests();
        return;
      }
      if (action === 'dsr-status') {
        state.dsr.filterStatus = actionBtn.getAttribute('data-status') || 'all';
        renderDesignRequests();
        return;
      }
      if (action === 'dsr-sort') {
        state.dsr.sort = actionBtn.getAttribute('data-sort') === 'asc' ? 'asc' : 'desc';
        renderDesignRequests();
        return;
      }
      if (action === 'dsr-legacy-import') {
        importLegacyDesignRequests();
        return;
      }
      if (action === 'dsr-memo-edit') {
        var memoId = actionBtn.getAttribute('data-dsr-id') || '';
        var memoRec = findMergedDesign(memoId);
        if (!memoRec) return;
        if (!canEditDesignRecord(memoRec)) {
          util.toast('관리자가 저장한 디자인 요청은 관리자 로그인 시 의견을 수정할 수 있습니다.', 'error');
          return;
        }
        state.dsr.memoEditId = memoId;
        state.dsr.memoDraft = memoRec.adminMemo || '';
        state.dsr.editId = '';
        state.dsr.editDraft = null;
        renderDesignRequests();
        return;
      }
      if (action === 'dsr-memo-cancel') {
        state.dsr.memoEditId = '';
        state.dsr.memoDraft = '';
        renderDesignRequests();
        return;
      }
      if (action === 'dsr-memo-save') {
        saveDesignMemo(actionBtn.getAttribute('data-dsr-id') || '', state.dsr.memoDraft);
        return;
      }
      if (action === 'dsr-edit') {
        var editRecId = actionBtn.getAttribute('data-dsr-id') || '';
        var editRec = findMergedDesign(editRecId);
        if (!editRec) return;
        if (!canEditDesignRecord(editRec)) {
          util.toast('관리자가 저장한 디자인 요청은 관리자 로그인 시 수정할 수 있습니다.', 'error');
          return;
        }
        state.dsr.editId = editRecId;
        state.dsr.editDraft = { storeId: editRec.storeId || '', values: designValuesFromRecord(editRec) };
        state.dsr.memoEditId = '';
        state.dsr.memoDraft = '';
        renderDesignRequests();
        return;
      }
      if (action === 'dsr-edit-cancel') {
        state.dsr.editId = '';
        state.dsr.editDraft = null;
        renderDesignRequests();
        return;
      }
      if (action === 'dsr-edit-save') {
        saveDesignEdit(actionBtn.getAttribute('data-dsr-id') || '');
        return;
      }
      if (action === 'dsr-delete') {
        removeDesignRecord(actionBtn.getAttribute('data-dsr-id') || '');
        return;
      }

      /* 탭 2 · A4 출력함 */
      if (action === 'a4-size') {
        var asz = actionBtn.getAttribute('data-size');
        if (SIZES[asz]) state.a4.size = asz;
        renderRequests();
        return;
      }
      if (action === 'a4-status') {
        state.a4.status = actionBtn.getAttribute('data-status') || 'pending';
        renderRequests();
        return;
      }
      if (action === 'a4-print') { printA4(); return; }
      if (action === 'a4-complete-all') { completeAllPending(); return; }
      if (action === 'req-edit') { startEditRequest(reqId); return; }
      if (action === 'req-toggle') { toggleRequestStatus(reqId); return; }
      if (action === 'req-delete') { removeRequest(reqId); return; }

      /* root-v12 · 임시 저장함 (탭 2) */
      if (action === 'saved-toggle') { var svCount = mergedSavedBundles().length; var svOpen = (state.saved.open === null || state.saved.open === undefined) ? svCount > 0 : !!state.saved.open; state.saved.open = !svOpen; renderSaved(); return; }
      if (action === 'saved-save-current') { saveCurrentSelectionAsBundle(); return; }
      if (action === 'saved-save-queue') { saveQueueAsBundle(); return; }
      if (action === 'saved-add-all') { addSavedBundleToQueue(actionBtn.getAttribute('data-saved-id'), false); return; }
      if (action === 'saved-add-one') { addSavedBundleToQueue(actionBtn.getAttribute('data-saved-id'), true); return; }
      if (action === 'saved-delete') { removeSavedBundle(actionBtn.getAttribute('data-saved-id')); return; }
      if (action === 'saved-export') { exportSavedJson(); return; }

      /* root-v12 · 관리 탭(디자인 설정) */
      if (action === 'mg-mode') {
        var mm = actionBtn.getAttribute('data-mode');
        if (mm === 'basic' || mm === 'season') {
          state.settings.mode = mm;
          state.settings.type = mm === 'season' ? 'season' : 'standard';
          state.settings.presetStatus = '';
          renderManage();
        }
        return;
      }
      if (action === 'mg-type') {
        var mt = actionBtn.getAttribute('data-type');
        if (CARD_TYPE_BY_ID[mt]) { state.settings.type = mt; renderManage(); }
        return;
      }
      if (action === 'mg-nudge') {
        if (!manageGuard()) return;
        var nField = actionBtn.getAttribute('data-field');
        var ndx = Number(actionBtn.getAttribute('data-dx')) || 0;
        var ndy = Number(actionBtn.getAttribute('data-dy')) || 0;
        if (!MANAGE_FIELD_BY_KEY[nField]) return;
        var typeId = manageCurrentType().id;
        var cur = getPos(state.settings.data, typeId, nField);
        var nx = Math.max(0, Math.min(100, Math.round((Number(cur.x) + ndx) * 10) / 10));
        var ny = Math.max(0, Math.min(100, Math.round((Number(cur.y) + ndy) * 10) / 10));
        state.settings.data.positions[typeId] = state.settings.data.positions[typeId] || {};
        state.settings.data.positions[typeId][nField] = { x: nx, y: ny };
        markSettingsDirty();
        renderManage();
        return;
      }
      if (action === 'mg-pos-reset') {
        if (!manageGuard()) return;
        var rField = actionBtn.getAttribute('data-field');
        if (!MANAGE_FIELD_BY_KEY[rField]) return;
        var rType = manageCurrentType().id;
        state.settings.data.positions[rType] = state.settings.data.positions[rType] || {};
        state.settings.data.positions[rType][rField] = cloneJson(DEFAULT_POSITIONS[rType][rField]);
        markSettingsDirty();
        renderManage();
        return;
      }
      if (action === 'mg-preset-save') {
        if (!manageGuard()) return;
        var slotSave = actionBtn.getAttribute('data-slot');
        if (slotSave !== 'list1' && slotSave !== 'list2') return;
        var stt = state.settings;
        stt.data.stylePresets = stt.data.stylePresets || { basic: {}, season: {} };
        stt.data.stylePresets[stt.mode] = stt.data.stylePresets[stt.mode] || {};
        stt.data.stylePresets[stt.mode][slotSave] = cloneJson(getStyleProfile(stt.data, stt.mode));
        stt.dirty = true;
        stt.presetStatus = (stt.mode === 'season' ? '시즌' : '기본') + ' 쇼카드 · ' + (slotSave === 'list1' ? '리스트 1' : '리스트 2') + '에 현재값을 저장했습니다. [저장]을 누르면 모든 기기에 반영됩니다.';
        renderManage();
        return;
      }
      if (action === 'mg-preset-load') {
        if (!manageGuard()) return;
        var slotLoad = actionBtn.getAttribute('data-slot');
        var stl = state.settings;
        var preset = stl.data.stylePresets && stl.data.stylePresets[stl.mode] && stl.data.stylePresets[stl.mode][slotLoad];
        if (!preset) {
          stl.presetStatus = (slotLoad === 'list1' ? '리스트 1' : '리스트 2') + '에 저장된 설정이 없습니다.';
          renderManage();
          return;
        }
        stl.data.styleProfiles = stl.data.styleProfiles || {};
        stl.data.styleProfiles[stl.mode] = normalizeStyleProfile(cloneJson(preset), stl.data);
        stl.dirty = true;
        stl.presetStatus = (slotLoad === 'list1' ? '리스트 1' : '리스트 2') + ' 설정을 불러왔습니다. [저장]을 누르면 모든 기기에 반영됩니다.';
        renderManage();
        return;
      }
      if (action === 'mg-save') { saveSettings(); return; }
      if (action === 'mg-reset-defaults') { resetManageDefaults(); return; }

      /* 탭 3 · 미리보기 · 원산지 (root-v7) */
      if (action === 'pick') {
        pickProduct(cid);
        return;
      }
      if (action === 'clear-pick') {
        pickProduct('');
        return;
      }
      if (action === 'showcard-ing-view' || action === 'copy-ing-origin') {
        var ingId = actionBtn.getAttribute('data-ing-id');
        var ing = (WS.ingredients && WS.ingredients.getById) ? WS.ingredients.getById(ingId) : null;
        if (!ing) return;
        if (action === 'showcard-ing-view') {
          if (ing.labelImageDataUrl && WS.ingredients.openLightbox) {
            WS.ingredients.openLightbox(ing.labelImageDataUrl, WS.ingredients.displayTitle(ing) + (ing.productName ? ' · ' + ing.productName : ''));
          }
          return;
        }
        var phrase = WS.ingredients.displayTitle ? WS.ingredients.displayTitle(ing) : (ing.ingredientName || '');
        copyToClipboard(phrase).then(function () {
          util.toast('원산지 문구를 복사했습니다. ' + phrase);
        }).catch(function () {
          util.toast('원산지 문구를 복사하지 못했습니다.', 'error');
        });
        return;
      }
      if (action === 'select-origin') {
        var optionKey = actionBtn.getAttribute('data-option-key');
        if (!cid || !optionKey || !productsLayer) return;
        if (productsLayer.isOriginRealtime && productsLayer.isOriginRealtime()) {
          if (!productsLayer.canManageOriginSelection()) {
            util.toast('원산지 선택은 관리자만 변경할 수 있습니다. (읽기 전용)', 'error');
            return;
          }
          productsLayer.saveOriginSelection(cid, optionKey).then(function () {
            var entryR = findCanonicalEntry(state.index, cid);
            var activeR = entryR ? productsLayer.getActiveOrigin(entryR) : null;
            if (activeR) util.toast((activeR.displayName || '') + ' → ' + activeR.label + ' 선택 (실시간 동기화 — 전 기기 반영)');
            renderAll();
          }).catch(function (err) {
            var msg = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
            util.toast('원산지 선택을 저장하지 못했습니다. ' + msg, 'error');
            renderAll();
          });
          return;
        }
        productsLayer.setOriginSelection(cid, optionKey);
        notifyOriginChange();
        var entry = findCanonicalEntry(state.index, cid);
        var active = entry ? productsLayer.getActiveOrigin(entry) : null;
        if (active) util.toast((active.displayName || '') + ' → ' + active.label + ' 선택 (이 기기 미리보기)');
        renderAll();
        return;
      }
      if (action === 'copy-label' || action === 'copy-showcard') {
        var entry2 = findCanonicalEntry(state.index, cid);
        if (!entry2) return;
        var pv = buildPreviewModel(entry2);
        var text = action === 'copy-showcard' ? buildShowcardText(pv) : pv.labelText;
        copyToClipboard(text).then(function () {
          util.toast(action === 'copy-showcard' ? '쇼카드 문구를 복사했습니다.' : '이름표 문구를 복사했습니다.');
        }).catch(function () {
          util.toast('문구를 복사하지 못했습니다.', 'error');
        });
      }
    }

    function pickProduct(cid) {
      if (cid !== state.selectedId) state.manualIngId = '';
      state.selectedId = cid || '';
      writeSelectedId(state.selectedId);
      renderResults();
      renderPreview();
      if (previewHost && previewHost.scrollIntoView) {
        try { previewHost.scrollIntoView({ block: 'nearest' }); } catch (e) { /* ignore */ }
      }
    }

    /* root-v14 · 디자인 입력 필드 값 반영 (scope: 'new' 신청 폼 / 'edit' 인박스 수정 폼) */
    function applyDesignField(scope, type, id, field, value) {
      if (scope === 'edit') {
        if (!state.dsr.editId || state.dsr.editId !== id || !state.dsr.editDraft) return;
        if (field === 'storeId') {
          state.dsr.editDraft.storeId = normalizeDesignStoreId(value);
          return;
        }
        var rec = findMergedDesign(id);
        var base = state.dsr.editDraft.values || (rec ? designValuesFromRecord(rec) : defaultDesignValues(type));
        var tvals = assign({}, base);
        if (field === 'qty') tvals.qty = clampDesignQty(value);
        else if (field === 'coating') tvals.coating = !(value === false || value === 'X' || value === 'x' || value === '0' || value === 0);
        else tvals[field] = String(value === null || value === undefined ? '' : value);
        state.dsr.editDraft.values = normalizeDesignValues(type, tvals);
        return;
      }
      var vals = assign({}, currentDesignValues(type));
      if (field === 'qty') vals.qty = clampDesignQty(value);
      else if (field === 'coating') vals.coating = !(value === false || value === 'X' || value === 'x' || value === '0' || value === 0);
      else vals[field] = String(value === null || value === undefined ? '' : value);
      state.reqDesign[type] = normalizeDesignValues(type, vals);
    }

    function handleInput(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-showcard-search]')) {
        state.search = t.value || '';
        renderResults();
        return;
      }
      if (t.matches('[data-sc-req-search]')) {
        state.req.search = t.value || '';
        renderReqResults();
        return;
      }
      if (t.matches('[data-sc-qty]')) {
        var v = Number(t.value);
        if (isFinite(v) && v >= 1 && v <= MAX_QTY) {
          state.req.qty = Math.round(v);
          renderReqPreview();
        }
        return;
      }
      if (t.matches('[data-sc-req-note]')) {
        state.req.note = t.value || '';
        return;
      }
      /* root-v14 · 디자인 입력 필드 (텍스트·숫자·textarea) */
      if (t.matches('[data-df]')) {
        var dfScope = t.getAttribute ? (t.getAttribute('data-df-scope') || 'new') : 'new';
        var dfType = t.getAttribute ? (t.getAttribute('data-df-type') || state.req.type) : state.req.type;
        var dfId = t.getAttribute ? (t.getAttribute('data-df-id') || '') : '';
        var dfField = t.getAttribute ? (t.getAttribute('data-df') || '') : '';
        applyDesignField(dfScope, dfType, dfId, dfField, t.value);
        if (dfScope !== 'edit') {
          renderDesignSubmitState();
          renderDesignPreview();
        }
        return;
      }
      if (t.matches('[data-dsr-memo-input]')) {
        state.dsr.memoDraft = t.value || '';
        return;
      }
      /* root-v12 · 임시 저장함 이름 · 관리 탭 실시간 입력 */
      if (t.matches('[data-sc-saved-name]')) {
        state.saved.nameDraft = t.value || '';
        return;
      }
      if (t.matches('[data-mg-font]')) { applyManageFont(t); return; }
      if (t.matches('[data-mg-lh]')) { applyManageLineHeight(t); return; }
      if (t.matches('[data-mg-color]')) { applyManageColor(t); return; }
      if (t.matches('[data-mg-pos-x]') || t.matches('[data-mg-pos-y]')) { applyManagePos(t); return; }
      if (t.matches('[data-mg-size]')) { applyManageSize(t); return; }
    }

    function handleChange(e) {
      var t = e.target;
      if (!t || !t.matches) return;
      /* root-v15 · 이미지 A4 인쇄 */
      if (t.matches('[data-sc-imgprint-file]')) { handleImgPrintFiles(t.files); try { t.value = ''; } catch (e0) { /* ignore */ } return; }
      if (t.matches('[data-sc-imgpick]')) {
        var pickKey = t.getAttribute ? (t.getAttribute('data-sc-imgpick') || '') : '';
        if (pickKey) {
          if (t.checked) state.imgprint.selected[pickKey] = true;
          else delete state.imgprint.selected[pickKey];
          renderImgPrint();
        }
        return;
      }
      if (t.matches('[data-sc-imgprint-cols]')) { state.imgprint.cols = Number(t.value) || 2; renderImgPrint(); return; }
      if (t.matches('[data-sc-imgprint-margin]')) { var mv = Number(t.value); state.imgprint.margin = isFinite(mv) ? mv : 10; renderImgPrint(); return; }
      if (t.matches('[data-sc-imgprint-cut]')) { state.imgprint.cut = !!t.checked; renderImgPrint(); return; }
      if (t.matches('[data-showcard-ing-select]')) {
        state.manualIngId = t.value || '';
        renderPreview();
        return;
      }
      if (t.matches('[data-sc-origin-toggle]')) {
        state.req.showOrigin = !!t.checked;
        renderReqPreview();
        return;
      }
      if (t.matches('[data-sc-qty]')) {
        state.req.qty = clampQty(t.value);
        if (t.value !== undefined) t.value = String(state.req.qty);
        renderReqPreview();
        return;
      }
      if (t.matches('[data-sc-a4-store]')) {
        state.a4.storeId = t.value || '';
        renderRequests();
        return;
      }
      /* root-v14 · 디자인 입력 select(규격·문구·라벨 크기·점포)만 change 로 처리 —
         텍스트 입력은 input 에서 이미 반영되므로 blur change 로 폼을 다시 그리지 않습니다(포커스 유지). */
      if (t.matches('[data-df]')) {
        var dfFieldChk = t.getAttribute ? (t.getAttribute('data-df') || '') : '';
        if (['spec', 'message', 'labelSize', 'storeId'].indexOf(dfFieldChk) < 0) return;
        var dfScope = t.getAttribute ? (t.getAttribute('data-df-scope') || 'new') : 'new';
        var dfType = t.getAttribute ? (t.getAttribute('data-df-type') || state.req.type) : state.req.type;
        var dfId = t.getAttribute ? (t.getAttribute('data-df-id') || '') : '';
        applyDesignField(dfScope, dfType, dfId, dfFieldChk, t.value);
        if (dfScope === 'edit') {
          renderDesignRequests();
        } else {
          renderDesignFields();
          renderDesignSubmitState();
          renderDesignPreview();
        }
        return;
      }
      if (t.matches('[data-dsr-status-select]')) {
        var dsrId = t.getAttribute ? (t.getAttribute('data-dsr-id') || '') : '';
        setDesignStatus(dsrId, t.value);
        return;
      }
      /* root-v12 · 관리 탭 select/색상/숫자 확정 · 임시 저장함 JSON 가져오기 */
      if (t.matches('[data-mg-align]')) { applyManageAlign(t); return; }
      if (t.matches('[data-mg-font]')) { applyManageFont(t); return; }
      if (t.matches('[data-mg-lh]')) { applyManageLineHeight(t); return; }
      if (t.matches('[data-mg-color]')) { applyManageColor(t); return; }
      if (t.matches('[data-mg-pos-x]') || t.matches('[data-mg-pos-y]')) { applyManagePos(t); renderManage(); return; }
      if (t.matches('[data-mg-size]')) { applyManageSize(t); renderManage(); return; }
      if (t.matches('[data-sc-saved-import]')) { handleSavedImportFile(t); return; }
    }

    function onStorage(e) {
      var key = e && e.key;
      if (key && key !== (productsLayer && productsLayer.ORIGIN_SELECTION_KEY) && key !== REQUESTS_KEY && key !== DESIGN_KEY && key !== SETTINGS_KEY && key !== SAVED_KEY && key !== RECEIPT_KEY) return;
      if (key === RECEIPT_KEY) {
        state.receipt.items = readLocalReceipt();
        if (!state.receipt.items.length) state.receipt.notice = null;
        renderReceipt();
        return;
      }
      if (key === REQUESTS_KEY) {
        state.requests.local = readLocalRequestsMap();
        renderRequests();
        return;
      }
      if (key === DESIGN_KEY) {
        state.dsr.local = readLocalDesignMap();
        renderDesignRequests();
        return;
      }
      if (key === SAVED_KEY) {
        state.saved.local = readLocalSavedMap();
        renderSaved();
        return;
      }
      if (key === SETTINGS_KEY) {
        var localS = readLocalSettings();
        if (localS && !state.settings.dirty) {
          state.settings.base = localS;
          state.settings.data = cloneJson(localS);
          state.settings.loaded = true;
        }
        renderAll();
        return;
      }
      if (state.loading || state.error) return;
      renderResults();
      renderPreview();
    }

    function onOriginChange() {
      if (state.loading || state.error) return;
      renderResults();
      renderPreview();
      renderRequestPanel();
    }

    function renderAll() {
      if (state.loading || state.error) {
        if (resultsHost) resultsHost.innerHTML = '';
        if (previewHost) previewHost.innerHTML = previewHtml({ loading: state.loading, error: state.error, preview: null });
        renderRequestPanel();
        renderRequests();
        renderDesignRequests();
        renderSaved();
        renderManage();
        if (state.tab === 'imgprint') renderImgPrint();
        return;
      }
      renderResults();
      renderPreview();
      renderRequestPanel();
      renderRequests();
      renderDesignRequests();
      renderSaved();
      renderManage();
      if (state.tab === 'imgprint') renderImgPrint();
    }

    /* ---------------- 실시간 구독 ---------------- */
    var offCatalog = store.onValue(cfg.paths.catalog, function (raw) {
      state.index = productsLayer ? productsLayer.buildProductIndex(raw) : null;
      state.loading = false;
      state.error = '';
      renderAll();
    }, function (err) {
      state.loading = false;
      state.error = '제품·원산지 목록을 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
      renderAll();
    });

    /* 신청함 실시간 읽기 — shared/catalog 는 읽기 공개(200). 쓰기는 관리자만(비로그인/직원은 이 기기 저장). */
    var offRequests = null;
    if (firebaseAvailable()) {
      try {
        offRequests = store.onValue(REQUESTS_PATH, function (raw) {
          state.requests.remote = normalizeRequestsMap(raw);
          state.requests.live = true;
          state.requests.ready = true;
          state.requests.error = '';
          renderRequests();
        }, function (err) {
          state.requests.live = false;
          state.requests.ready = true;
          state.requests.error = err && err.message ? err.message : '권한 없음';
          renderRequests();
        });
      } catch (e) {
        state.requests.live = false;
        state.requests.ready = true;
        state.requests.error = e && e.message ? e.message : '연결 오류';
      }
    }

    /* root-v14 · 디자인 요청함 실시간 읽기 — shared/catalog/designRequests 공개 읽기 · 자동 write 0건 */
    var offDesign = null;
    if (firebaseAvailable()) {
      try {
        offDesign = store.onValue(DESIGN_PATH, function (raw) {
          state.dsr.remote = normalizeDesignMap(raw);
          state.dsr.live = true;
          state.dsr.ready = true;
          state.dsr.error = '';
          renderDesignRequests();
        }, function (err) {
          state.dsr.live = false;
          state.dsr.ready = true;
          state.dsr.error = err && err.message ? err.message : '권한 없음';
          renderDesignRequests();
        });
      } catch (e) {
        state.dsr.live = false;
        state.dsr.ready = true;
        state.dsr.error = e && e.message ? e.message : '연결 오류';
      }
    }

    /* root-v12 · 관리 설정 실시간 읽기 — shared/catalog 공개 읽기(비로그인 가능) · 자동 write 0건 */
    var offSettings = null;
    var offSaved = null;
    if (firebaseAvailable()) {
      try {
        offSettings = store.onValue(SETTINGS_PATH, function (raw) {
          syncSettingsFromRemote(raw);
          renderAll();
        }, function (err) {
          state.settings.live = false;
          state.settings.loaded = true;
          state.settings.error = err && err.message ? err.message : '권한 없음';
          renderAll();
        });
      } catch (e) {
        state.settings.loaded = true;
        state.settings.error = e && e.message ? e.message : '연결 오류';
      }
      try {
        offSaved = store.onValue(SAVED_PATH, function (raw) {
          state.saved.remote = normalizeSavedMap(raw);
          state.saved.live = true;
          state.saved.ready = true;
          state.saved.error = '';
          renderSaved();
        }, function (err) {
          state.saved.live = false;
          state.saved.ready = true;
          state.saved.error = err && err.message ? err.message : '권한 없음';
          renderSaved();
        });
      } catch (e) {
        state.saved.live = false;
        state.saved.ready = true;
        state.saved.error = e && e.message ? e.message : '연결 오류';
        renderSaved();
      }
    }

    var offOriginSync = (productsLayer && productsLayer.subscribeOriginSelection)
      ? productsLayer.subscribeOriginSelection(function () { if (!state.loading && !state.error) renderAll(); })
      : null;
    var offIngredients = (WS.ingredients && WS.ingredients.subscribe)
      ? WS.ingredients.subscribe(function () { if (!state.loading && !state.error) { renderPreview(); if (state.tab === 'imgprint') renderImgPrint(); } })
      : null;
    var offAuth = (WS.auth && WS.auth.subscribe) ? WS.auth.subscribe(function () { renderAll(); }) : null;

    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    container.addEventListener('change', handleChange);
    window.addEventListener('storage', onStorage);
    window.addEventListener('hare-ws-origin-change', onOriginChange);
    window.addEventListener('beforeprint', beforePrint);
    window.addEventListener('afterprint', afterPrint);
    renderRequestPanel();
    renderRequests();
    renderDesignRequests();
    renderSaved();
    renderAll();

    return function cleanup() {
      if (offCatalog) { try { offCatalog(); } catch (e) { /* ignore */ } }
      if (offRequests) { try { offRequests(); } catch (e) { /* ignore */ } }
      if (offDesign) { try { offDesign(); } catch (e) { /* ignore */ } }
      if (offSettings) { try { offSettings(); } catch (e) { /* ignore */ } }
      if (offSaved) { try { offSaved(); } catch (e) { /* ignore */ } }
      if (offOriginSync) { try { offOriginSync(); } catch (e) { /* ignore */ } }
      if (offIngredients) { try { offIngredients(); } catch (e) { /* ignore */ } }
      if (offAuth) { try { offAuth(); } catch (e) { /* ignore */ } }
      activeSettingsProvider = null;
      container.removeEventListener('click', handleClick);
      container.removeEventListener('input', handleInput);
      container.removeEventListener('change', handleChange);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('hare-ws-origin-change', onOriginChange);
      window.removeEventListener('beforeprint', beforePrint);
      window.removeEventListener('afterprint', afterPrint);
      try {
        if (popCleanup) popCleanup();
        else if (popMounted && WS.popStudio && WS.popStudio.unmount) WS.popStudio.unmount();
      } catch (ep) { /* ignore */ }
      popCleanup = null;
      popMounted = false;
      try {
        var pr = document.getElementById('showcard-print-root');
        if (pr && pr.parentNode) pr.parentNode.removeChild(pr);
      } catch (e) { /* ignore */ }
      cleanupImgPrintMode();
      if (document.body && document.body.classList) document.body.classList.remove('showcard-print-mode');
    };
  }

  WS.views.showcard = {
    mount: mount,
    helpers: {
      SELECTED_KEY: SELECTED_KEY,
      REQUESTS_KEY: REQUESTS_KEY,
      REQUESTS_PATH: REQUESTS_PATH,
      SHOWCARD_URL: SHOWCARD_URL,
      MAX_QTY: MAX_QTY,
      SIZES: SIZES,
      SIZE_KEYS: SIZE_KEYS,
      SEASONS: SEASONS,
      SEASON_KEYS: SEASON_KEYS,
      A4: A4,
      CARD_POS: CARD_POS,
      FIELD_WIDTH: FIELD_WIDTH,
      buildPreviewModel: buildPreviewModel,
      buildShowcardText: buildShowcardText,
      showcardIngItemHtml: showcardIngItemHtml,
      showcardIngSectionHtml: showcardIngSectionHtml,
      searchResultsHtml: searchResultsHtml,
      previewHtml: previewHtml,
      /* root-v8 */
      clampQty: clampQty,
      parsePriceNumber: parsePriceNumber,
      formatCardPrice: formatCardPrice,
      resolveStorePrice: resolveStorePrice,
      formatCardAllergens: formatCardAllergens,
      formatCardOrigin: formatCardOrigin,
      buildCardModel: buildCardModel,
      recordToCard: recordToCard,
      frameSvgHtml: frameSvgHtml,
      cardHtml: cardHtml,
      expandCards: expandCards,
      paginateCards: paginateCards,
      buildSheetsHtml: buildSheetsHtml,
      reqSearchResultsHtml: reqSearchResultsHtml,
      normalizeRequest: normalizeRequest,
      normalizeRequestsMap: normalizeRequestsMap,
      readLocalRequestsMap: readLocalRequestsMap,
      writeLocalRequestsMap: writeLocalRequestsMap,
      /* root-v12 · 관리(디자인 설정) · 임시 저장함 */
      SETTINGS_KEY: SETTINGS_KEY,
      SAVED_KEY: SAVED_KEY,
      SETTINGS_PATH: SETTINGS_PATH,
      SAVED_PATH: SAVED_PATH,
      CATALOG_PATH: CATALOG_PATH,
      DESIGN_BASE_URL: DESIGN_BASE_URL,
      CARD_TYPE_LIST: CARD_TYPE_LIST,
      CARD_TYPE_KEYS: CARD_TYPE_KEYS,
      MANAGE_FIELDS: MANAGE_FIELDS,
      MANAGE_MODES: MANAGE_MODES,
      PRESET_SLOTS: PRESET_SLOTS,
      DEFAULT_SETTINGS: DEFAULT_SETTINGS,
      DEFAULT_SIZES: DEFAULT_SIZES,
      DEFAULT_POSITIONS: DEFAULT_POSITIONS,
      DEFAULT_STYLE_PROFILES: DEFAULT_STYLE_PROFILES,
      DEFAULT_STYLE_PRESETS: DEFAULT_STYLE_PRESETS,
      mergeSettings: mergeSettings,
      normalizeStyleProfile: normalizeStyleProfile,
      getStyleProfile: getStyleProfile,
      getStyleMode: getStyleMode,
      getPos: getPos,
      getCardSize: getCardSize,
      cardTypeFor: cardTypeFor,
      designImageFor: designImageFor,
      /* root-v15 · 이미지 A4 인쇄 */
      IMGPRINT_GAP_MM: IMGPRINT_GAP_MM,
      IMGPRINT_GROUPS: IMGPRINT_GROUPS,
      computeImageA4Layout: computeImageA4Layout,
      paginateImages: paginateImages,
      imgprintSources: imgprintSources,
      imgA4PagesHtml: imgA4PagesHtml,
      buildImgPrintRootHtml: buildImgPrintRootHtml,
      resolveFontFamily: resolveFontFamily,
      absPosCss: absPosCss,
      fieldStyle: fieldStyle,
      priceBlockHtml: priceBlockHtml,
      readLocalSettings: readLocalSettings,
      writeLocalSettings: writeLocalSettings,
      normalizeSavedCardEntry: normalizeSavedCardEntry,
      savedCardFromRecord: savedCardFromRecord,
      normalizeSavedBundle: normalizeSavedBundle,
      normalizeSavedMap: normalizeSavedMap,
      readLocalSavedMap: readLocalSavedMap,
      writeLocalSavedMap: writeLocalSavedMap,
      bundleTotalQty: bundleTotalQty,
      makeBundle: makeBundle,
      convertOldSavedCardToBundle: convertOldSavedCardToBundle,
      parseSavedImport: parseSavedImport,
      /* root-v13 · 영수증형 신청서 장바구니 · 배경 안내 */
      RECEIPT_KEY: RECEIPT_KEY,
      BG_GUIDE_URL: BG_GUIDE_URL,
      BG_GUIDE_FILES: BG_GUIDE_FILES,
      BG_GUIDE_TIP: BG_GUIDE_TIP,
      receiptLineKey: receiptLineKey,
      normalizeReceiptItem: normalizeReceiptItem,
      normalizeReceiptList: normalizeReceiptList,
      readLocalReceipt: readLocalReceipt,
      writeLocalReceipt: writeLocalReceipt,
      receiptTotals: receiptTotals,
      receiptStoreSummary: receiptStoreSummary,
      receiptLineHtml: receiptLineHtml,
      receiptHtml: receiptHtml,
      /* root-v14 · 6종 통합 디자인 신청 + 디자인 요청함 */
      DESIGN_KEY: DESIGN_KEY,
      DESIGN_PATH: DESIGN_PATH,
      REQUEST_TYPES: REQUEST_TYPES,
      REQUEST_TYPE_KEYS: REQUEST_TYPE_KEYS,
      DESIGN_TYPES: DESIGN_TYPES,
      DESIGN_TYPE_KEYS: DESIGN_TYPE_KEYS,
      DESIGN_STATUS: DESIGN_STATUS,
      DESIGN_STATUS_KEYS: DESIGN_STATUS_KEYS,
      POP_SIZES: POP_SIZES,
      POP_ORIENTATIONS: POP_ORIENTATIONS,
      BANNER_SPECS: BANNER_SPECS,
      TOPPER_MESSAGES: TOPPER_MESSAGES,
      LABEL_SIZES: LABEL_SIZES,
      POP_NOTICE: POP_NOTICE,
      TOPPER_NOTICE: TOPPER_NOTICE,
      DESIGN_MAX_QTY: DESIGN_MAX_QTY,
      LEGACY_DESIGN_REQUESTS: LEGACY_DESIGN_REQUESTS,
      designTypeLabel: designTypeLabel,
      designBadgeLabel: designBadgeLabel,
      normalizeDesignTypeKey: normalizeDesignTypeKey,
      designStoreOptions: designStoreOptions,
      designStoreLabel: designStoreLabel,
      normalizeDesignStoreId: normalizeDesignStoreId,
      clampDesignQty: clampDesignQty,
      bannerSpecByKey: bannerSpecByKey,
      bannerSpecLabel: bannerSpecLabel,
      labelSizeByKey: labelSizeByKey,
      labelSizeLabel: labelSizeLabel,
      defaultDesignValues: defaultDesignValues,
      normalizeDesignValues: normalizeDesignValues,
      designFieldsFromValues: designFieldsFromValues,
      designValuesFromRecord: designValuesFromRecord,
      designFormValid: designFormValid,
      designFormHint: designFormHint,
      normalizeDesignStatus: normalizeDesignStatus,
      designStatusLabel: designStatusLabel,
      normalizeDesignRequest: normalizeDesignRequest,
      normalizeDesignMap: normalizeDesignMap,
      readLocalDesignMap: readLocalDesignMap,
      writeLocalDesignMap: writeLocalDesignMap,
      legacyDesignRequests: legacyDesignRequests,
      legacyDesignMissing: legacyDesignMissing,
      designDateParts: designDateParts,
      designCounts: designCounts,
      filterDesignList: filterDesignList,
      groupDesignByDate: groupDesignByDate,
      designRecordSpecs: designRecordSpecs,
      designRecordSummary: designRecordSummary,
      designFieldsHtml: designFieldsHtml,
      designEditFormHtml: designEditFormHtml,
      designCardHtml: designCardHtml,
      isDesignReceiptItem: isDesignReceiptItem,
      normalizeDesignReceiptItem: normalizeDesignReceiptItem,
      receiptCountText: receiptCountText,
      receiptTotalText: receiptTotalText,
      receiptSubmitLabel: receiptSubmitLabel
    }
  };
})();
