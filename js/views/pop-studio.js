/*
 * 피오피(POP) 스튜디오 — 쇼카드 및 POP 스튜디오의 `피오피` 탭 (root-v15)
 * ------------------------------------------------------------
 * 별도 사이트(https://harehare-pop-studio.avionenpapier1.chatgpt.site/)의 기능을
 * 하레 워크스페이스 안으로 옮겨, 화면을 나가지 않고 바로 편집 · 출력합니다.
 *
 *  · 4종 템플릿: 일반 제품 / 상시 혜택 / 시즌 제품 / 세일·단기 이벤트
 *  · 문서 설정: 세로/가로 · 용지 A6/A5/A4/A3/A2 · 로고 카테고리 한글/영어
 *  · 공통 제품 목록 연동: WS.products(활성 제품) 검색 · 판매 지점(전체/도안/둔산/갤러리아/유성/건양대/둔곡) · 분류 필터
 *      → 선택 시 제품명 · 가격(점포별 금액 우선) · 설명 자동 채움
 *  · 자유 편집 대지: 오브젝트 선택 · 드래그 이동 · 화살표 1px / Shift+화살표 10px ·
 *      우클릭 잠금/해제 · 정렬(왼쪽/가운데/오른쪽) · 레이어(맨 뒤로/맨 앞으로) ·
 *      가이드(안전 영역/재단선) 토글 · 줌(-/+) · 초기화
 *  · 글자 스타일: 항목별 글자 크기(px/pt) · 색상(color + hex)
 *  · 이미지: 제품 이미지 첨부(자동 리사이즈 Data URL) + 크기/회전/자르기/그림자 ·
 *      배경 이미지 업로드/밝기 조절
 *  · 출력: 출력 미리보기 + 실제 인쇄(window.print · 다크모드에서도 흰 바탕/실제 용지 비율 유지) +
 *      A2 분할 출력(A3 2장 · 겹침 5mm) + 프로젝트 JSON 저장
 *  · 템플릿 보관함: 이름 붙여 저장/불러오기/삭제 — localStorage('hare-ws-pop-templates')만 사용 (운영 DB 자동 write 0건)
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util || {};
  var esc = util.esc || function (v) { return String(v === null || v === undefined ? '' : v); };

  /* ---------------- 상수 ---------------- */

  var TEMPLATE_KEY = 'hare-ws-pop-templates';
  var MAX_TEMPLATES = 20;
  var MAX_IMAGE_SIDE = 1280;

  var TEMPLATE_TYPES = [
    { id: 'general', label: '일반 제품', desc: '제품명 · 가격 · 설명' },
    { id: 'always',  label: '상시 혜택', desc: '혜택 · 대상 · 이용 안내' },
    { id: 'season',  label: '시즌 제품', desc: '시즌 배지 · 카피 · 제품' },
    { id: 'sale',    label: '세일·단기 이벤트', desc: '배지 · 할인 · 기간' }
  ];
  var TEMPLATE_TYPE_IDS = ['general', 'always', 'season', 'sale'];
  var TEMPLATE_TYPE_LABEL = { general: '일반 제품', always: '상시 혜택', season: '시즌 제품', sale: '세일·단기 이벤트' };

  var PAPER_SIZES = ['A6', 'A5', 'A4', 'A3', 'A2'];
  var PAPER_MM = { A6: [105, 148], A5: [148, 210], A4: [210, 297], A3: [297, 420], A2: [420, 594] };
  var LOGO_LANGS = [{ id: 'ko', label: '한글' }, { id: 'en', label: '영어' }];

  /* 판매 지점 필터 — 공통 제품 카탈로그의 storeIds 와 같은 id */
  var STORES = [
    { id: '', name: '전체', short: '' },
    { id: 'doan', name: '도안', short: '도안' },
    { id: 'dunsan', name: '둔산', short: '둔산' },
    { id: 'galleria', name: '갤러리아', short: '갤러리아' },
    { id: 'yuseong', name: '유성', short: '유성' },
    { id: 'kundae', name: '건양대', short: '건양대' },
    { id: 'dungok', name: '둔곡', short: '둔곡' }
  ];
  var STORE_BY_ID = {};
  STORES.forEach(function (s) { STORE_BY_ID[s.id] = s; });

  var FIELD_DEFS = {
    general: [
      { key: 'productName', label: '제품명', input: 'text', required: true },
      { key: 'price', label: '가격', input: 'text', required: true },
      { key: 'description', label: '짧은 설명 / 포인트', input: 'textarea', required: false },
      { key: 'footer', label: '하단 안내 / 추가 설명', input: 'textarea', required: false }
    ],
    always: [
      { key: 'title', label: '혜택 배지', input: 'text', required: true },
      { key: 'mainCopy', label: '메인 카피', input: 'textarea', required: true },
      { key: 'benefit', label: '할인 혜택', input: 'text', required: false },
      { key: 'audience', label: '대상 안내', input: 'text', required: false },
      { key: 'notice', label: '이용 안내', input: 'textarea', required: false },
      { key: 'footer', label: '하단 안내', input: 'textarea', required: false }
    ],
    season: [
      { key: 'badge', label: '시즌 배지', input: 'text', required: true },
      { key: 'productName', label: '제품명', input: 'text', required: true },
      { key: 'price', label: '가격', input: 'text', required: true },
      { key: 'description', label: '시즌 설명 / 카피', input: 'textarea', required: false },
      { key: 'footer', label: '하단 안내 / 시즌 한정 문구', input: 'textarea', required: false }
    ],
    sale: [
      { key: 'badges', label: '이벤트 배지 (| 로 구분)', input: 'text', required: true },
      { key: 'mainCopy', label: '메인 카피', input: 'textarea', required: true },
      { key: 'discount', label: '할인율 / 혜택', input: 'text', required: true },
      { key: 'date', label: '기간 안내', input: 'text', required: false },
      { key: 'footer', label: '하단 안내 / 추가 설명', input: 'textarea', required: false }
    ]
  };

  var ITEM_LABELS = {
    productName: '제품명', price: '가격', description: '짧은 설명', footer: '하단 안내',
    image: '제품 이미지', rule: '장식선', badge: '시즌 배지', title: '혜택 배지',
    mainCopy: '메인 카피', benefit: '할인 혜택', audience: '대상 안내', notice: '이용 안내',
    badges: '이벤트 배지', discount: '할인율 / 혜택', date: '기간 안내'
  };

  /* ---------------- 기본 레이아웃 · 글자 스타일 (참고 사이트와 같은 좌표 %, 글자 px) ---------------- */

  var DEFAULT_LAYOUTS = {
    general: {
      portrait:  { productName: { x: 16, y: 26, w: 68 }, price: { x: 16, y: 37, w: 68 }, description: { x: 16, y: 45, w: 68 }, image: { x: 15, y: 53, w: 70, h: 35 }, footer: { x: 15.6, y: 93, w: 68.8 } },
      landscape: { productName: { x: 9, y: 27, w: 35 }, price: { x: 9, y: 41, w: 35 }, description: { x: 9, y: 52, w: 35 }, image: { x: 51, y: 27, w: 40, h: 60 }, footer: { x: 15.6, y: 93, w: 68.8 } }
    },
    season: {
      portrait:  { badge: { x: 15, y: 24, w: 70 }, productName: { x: 16, y: 31, w: 68 }, price: { x: 16, y: 41, w: 68 }, description: { x: 16, y: 49, w: 68 }, image: { x: 15, y: 57, w: 70, h: 31 }, footer: { x: 15.6, y: 93, w: 68.8 } },
      landscape: { badge: { x: 9, y: 24, w: 35 }, productName: { x: 9, y: 31, w: 35 }, price: { x: 9, y: 45, w: 35 }, description: { x: 9, y: 56, w: 35 }, image: { x: 51, y: 27, w: 40, h: 60 }, footer: { x: 15.6, y: 93, w: 68.8 } }
    },
    always: {
      portrait:  { title: { x: 15, y: 24, w: 70 }, mainCopy: { x: 15.6, y: 29, w: 68.8 }, benefit: { x: 15.6, y: 40, w: 68.8 }, audience: { x: 15.6, y: 51, w: 68.8 }, notice: { x: 15.6, y: 62, w: 68.8 }, image: { x: 15, y: 72, w: 70, h: 19 }, footer: { x: 15.6, y: 93, w: 68.8 } },
      landscape: { title: { x: 9, y: 24, w: 35 }, mainCopy: { x: 9, y: 32, w: 35 }, benefit: { x: 9, y: 52, w: 35 }, audience: { x: 9, y: 66, w: 35 }, notice: { x: 9, y: 79, w: 35 }, image: { x: 51, y: 27, w: 40, h: 60 }, footer: { x: 15.6, y: 93, w: 68.8 } }
    },
    sale: {
      portrait:  { badges: { x: 15, y: 24, w: 70 }, mainCopy: { x: 15.6, y: 31, w: 68.8 }, discount: { x: 15.6, y: 43, w: 68.8 }, date: { x: 15.6, y: 58, w: 68.8 }, image: { x: 15, y: 70, w: 70, h: 21 }, footer: { x: 15.6, y: 93, w: 68.8 } },
      landscape: { badges: { x: 9, y: 24, w: 35 }, mainCopy: { x: 9, y: 32, w: 35 }, discount: { x: 9, y: 53, w: 35 }, date: { x: 9, y: 72, w: 35 }, image: { x: 51, y: 27, w: 40, h: 60 }, footer: { x: 15.6, y: 93, w: 68.8 } }
    }
  };
  TEMPLATE_TYPE_IDS.forEach(function (t) {
    ['portrait', 'landscape'].forEach(function (o) {
      DEFAULT_LAYOUTS[t][o].rule = { x: 15.6, y: 19.2, w: 68.8, h: 5, z: 1 };
    });
  });

  var DEFAULT_TYPOGRAPHY = {
    general: { productName: { size: 22, color: '#4b3427' }, price: { size: 21, color: '#4b3427' }, description: { size: 11, color: '#4b3427' }, footer: { size: 9, color: '#8c674f' } },
    always: { title: { size: 11, color: '#b96439' }, mainCopy: { size: 20, color: '#4b3427' }, benefit: { size: 16, color: '#4b3427' }, audience: { size: 12, color: '#4b3427' }, notice: { size: 9, color: '#4b3427' }, footer: { size: 9, color: '#8c674f' } },
    season: { badge: { size: 11, color: '#b96439' }, productName: { size: 22, color: '#4b3427' }, price: { size: 21, color: '#4b3427' }, description: { size: 11, color: '#4b3427' }, footer: { size: 9, color: '#8c674f' } },
    sale: { badges: { size: 11, color: '#b96439' }, mainCopy: { size: 22, color: '#4b3427' }, discount: { size: 28, color: '#d86024' }, date: { size: 11, color: '#4b3427' }, footer: { size: 9, color: '#8c674f' } }
  };

  var DEFAULT_FIELDS = {
    general: { productName: '제품명을 입력하세요', price: '5,500원', description: '제품의 특징과 맛을 한 줄로 간결하게 소개하세요.', footer: '원재료, 알레르기 정보, 보관 방법 등 추가 안내' },
    always: { title: '상시 혜택', mainCopy: '매일, 더 맛있게 누리는 혜택', benefit: '전 메뉴 10% 할인', audience: '하레하레 멤버십 회원', notice: '결제 시 멤버십 바코드를 제시해주세요.', footer: '회원 혜택은 매장별 운영 기준에 따라 달라질 수 있습니다.' },
    season: { badge: 'AUTUMN', productName: '시즌 제품명', price: '6,500원', description: '계절의 감성과 제품의 특징을 간단하고 매력적으로 소개하세요.', footer: '지금만 즐길 수 있는 시즌 한정 메뉴' },
    sale: { badges: 'NEW|1개월 한정', mainCopy: '메인 이벤트 카피를 입력하세요.', discount: '최대 30% OFF', date: '2026. 09. 17 (목) ~ 2026. 10. 15 (목)', footer: '이벤트에 대한 추가 정보와 유의사항을 입력하세요.' }
  };

  function clone(v) {
    if (v === undefined) return undefined;
    return JSON.parse(JSON.stringify(v));
  }

  function initialState() {
    return {
      type: 'general',
      orientation: 'portrait',
      size: 'A3',
      logoLanguage: 'en',
      layouts: clone(DEFAULT_LAYOUTS),
      typography: clone(DEFAULT_TYPOGRAPHY),
      typoUnit: 'px',
      frame: true,
      guide: false,
      zoom: 1,
      imageScale: 100,
      imageRotation: 0,
      imageCrop: false,
      imageCropX: 50,
      imageCropY: 50,
      imageShadow: false,
      backgroundOpacity: 100,
      productImage: '',
      productFile: '',
      backgroundImage: '',
      backgroundFile: '',
      fields: clone(DEFAULT_FIELDS)
    };
  }

  /* ---------------- 순수 헬퍼 ---------------- */

  function normalizeState(value) {
    var def = initialState();
    if (!value || typeof value !== 'object') return def;
    var out = def;
    out.type = TEMPLATE_TYPE_IDS.indexOf(value.type) >= 0 ? value.type : def.type;
    out.orientation = value.orientation === 'landscape' ? 'landscape' : 'portrait';
    out.size = PAPER_SIZES.indexOf(value.size) >= 0 ? value.size : def.size;
    out.logoLanguage = value.logoLanguage === 'ko' ? 'ko' : 'en';
    out.typoUnit = value.typoUnit === 'pt' ? 'pt' : 'px';
    out.frame = value.frame !== false;
    out.guide = value.guide === true;
    out.zoom = Number(value.zoom) > 0 ? Math.max(0.5, Math.min(1.5, Number(value.zoom))) : 1;
    out.imageScale = clampNum(value.imageScale, 20, 300, 100);
    out.imageRotation = clampNum(value.imageRotation, -180, 180, 0);
    out.imageCrop = value.imageCrop === true;
    out.imageCropX = clampNum(value.imageCropX, 0, 100, 50);
    out.imageCropY = clampNum(value.imageCropY, 0, 100, 50);
    out.imageShadow = value.imageShadow === true;
    out.backgroundOpacity = clampNum(value.backgroundOpacity, 30, 100, 100);
    out.productImage = typeof value.productImage === 'string' ? value.productImage : '';
    out.productFile = typeof value.productFile === 'string' ? value.productFile : '';
    out.backgroundImage = typeof value.backgroundImage === 'string' ? value.backgroundImage : '';
    out.backgroundFile = typeof value.backgroundFile === 'string' ? value.backgroundFile : '';
    out.fields = {};
    TEMPLATE_TYPE_IDS.forEach(function (t) {
      out.fields[t] = {};
      (FIELD_DEFS[t] || []).forEach(function (d) {
        var fv = value.fields && value.fields[t] ? value.fields[t][d.key] : undefined;
        out.fields[t][d.key] = typeof fv === 'string' ? fv : DEFAULT_FIELDS[t][d.key];
      });
    });
    out.layouts = {};
    TEMPLATE_TYPE_IDS.forEach(function (t) {
      out.layouts[t] = {};
      ['portrait', 'landscape'].forEach(function (o) {
        out.layouts[t][o] = {};
        Object.keys(DEFAULT_LAYOUTS[t][o]).forEach(function (k) {
          var base = DEFAULT_LAYOUTS[t][o][k];
          var src = value.layouts && value.layouts[t] && value.layouts[t][o] && value.layouts[t][o][k];
          out.layouts[t][o][k] = {
            x: clampNum(src && src.x, 0, 95, base.x),
            y: clampNum(src && src.y, 0, 95, base.y),
            w: clampNum(src && src.w, 5, 100, base.w),
            h: base.h !== undefined ? clampNum(src && src.h, 5, 100, base.h) : undefined,
            z: src && Number(src.z) > 0 ? Number(src.z) : (Number(base.z) > 0 ? Number(base.z) : undefined),
            align: src && (src.align === 'left' || src.align === 'right' || src.align === 'center') ? src.align : undefined,
            locked: src && src.locked === true ? true : undefined
          };
          if (out.layouts[t][o][k].h === undefined) delete out.layouts[t][o][k].h;
          if (out.layouts[t][o][k].z === undefined) delete out.layouts[t][o][k].z;
          if (out.layouts[t][o][k].align === undefined) delete out.layouts[t][o][k].align;
          if (out.layouts[t][o][k].locked === undefined) delete out.layouts[t][o][k].locked;
        });
      });
    });
    out.typography = {};
    TEMPLATE_TYPE_IDS.forEach(function (t) {
      out.typography[t] = {};
      Object.keys(DEFAULT_TYPOGRAPHY[t]).forEach(function (k) {
        var base = DEFAULT_TYPOGRAPHY[t][k];
        var src = value.typography && value.typography[t] && value.typography[t][k];
        out.typography[t][k] = {
          size: clampNum(src && src.size, 8, 72, base.size),
          color: (src && /^#[0-9a-fA-F]{6}$/.test(String(src.color || ''))) ? String(src.color).toLowerCase() : base.color
        };
      });
    });
    return out;
  }

  function clampNum(v, min, max, fallback) {
    var n = Number(v);
    if (!isFinite(n)) return fallback;
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function itemLayout(st, key) {
    var t = (st && st.layouts && st.layouts[st.type]) || {};
    var o = t[st.orientation] || t.portrait || {};
    return o[key] || { x: 0, y: 0, w: 50 };
  }

  function itemZ(st, key) {
    var pos = itemLayout(st, key);
    var z = Number(pos.z);
    if (isFinite(z) && z > 0) return z;
    var keys = Object.keys((st.layouts && st.layouts[st.type] && st.layouts[st.type][st.orientation]) || {});
    return keys.indexOf(key) + 2 || 2;
  }

  function objectAlign(st, key) {
    var a = itemLayout(st, key).align;
    return (a === 'left' || a === 'right' || a === 'center') ? a : 'center';
  }

  function placementStyle(st, key) {
    var pos = itemLayout(st, key);
    var x = clampNum(pos.x, 0, 95, 0);
    var y = clampNum(pos.y, 0, 95, 0);
    var w = clampNum(pos.w, 5, 100, 50);
    var h = (pos.h !== undefined && pos.h !== null) ? ('height:' + clampNum(pos.h, 5, 100, 20) + '%;') : '';
    return 'left:' + x + '%;top:' + y + '%;width:' + w + '%;' + h + 'z-index:' + itemZ(st, key) + ';';
  }

  function fontStyle(st, key) {
    var cfg = (st.typography && st.typography[st.type] && st.typography[st.type][key]) || { size: 12, color: '#4b3427' };
    var size = clampNum(cfg.size, 8, 72, 12);
    var color = /^#[0-9a-fA-F]{6}$/.test(String(cfg.color || '')) ? cfg.color : '#4b3427';
    return 'font-size:' + (size * 100 / (st.orientation === 'landscape' ? 690 : 480)).toFixed(3) + 'cqw;color:' + color + ';';
  }

  function paperDims(st) {
    var size = PAPER_SIZES.indexOf(st && st.size) >= 0 ? st.size : 'A3';
    var sheet = PAPER_MM[size];
    var portrait = !st || st.orientation !== 'landscape';
    return { w: portrait ? sheet[0] : sheet[1], h: portrait ? sheet[1] : sheet[0], paperW: portrait ? sheet[0] : sheet[1], sheet: sheet };
  }

  /* 글자 단위 변환 — px 기준 저장, pt(1pt = 1.333px) 표시 */
  function toDisplaySize(px, unit) {
    var n = Number(px) || 0;
    return unit === 'pt' ? Math.round(n * 0.75 * 10) / 10 : Math.round(n * 10) / 10;
  }
  function fromDisplaySize(value, unit) {
    var n = Number(value) || 0;
    return unit === 'pt' ? Math.round(n * 1.3333 * 10) / 10 : Math.round(n * 10) / 10;
  }

  function formatWon(n) {
    var num = Math.round(Number(n) || 0);
    return String(num).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원';
  }

  /* ---------------- 공통 제품 목록 (WS.products 활성 제품) ---------------- */

  /*
   * 공통 제품 목록 — WS.products 인덱스의 활성 제품(운영 카탈로그 377종 · 원산지 변형 포함)을 그대로 씁니다.
   * (참고 사이트와 같은 기준 — active !== false 인 제품 전체)
   */
  function buildCatalogProducts(index) {
    var list = [];
    var seen = {};
    var src = (index && Array.isArray(index.products)) ? index.products : ((index && index.canonicalProducts) || []);
    src.forEach(function (e) {
      if (!e || typeof e !== 'object') return;
      if (e.active === false) return;
      var id = e.id || e.canonicalId || '';
      if (!id || seen[id]) return;
      seen[id] = true;
      var raw = e.raw || {};
      var storeIds = Array.isArray(e.storeIds) ? e.storeIds.slice() : [];
      var sp = raw.storePrices || raw['점포별금액'] || {};
      list.push({
        id: id,
        name: e.name || e.canonicalName || '',
        price: Number(e.price) || 0,
        category: e.category || '미분류',
        description: String(e.description || raw.description || ''),
        storeIds: storeIds,
        storePrices: (sp && typeof sp === 'object' && !Array.isArray(sp)) ? sp : {},
        active: e.active !== false
      });
    });
    list.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ko'); });
    return list;
  }

  function normalizeQuery(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, '');
  }

  function filterCatalogProducts(list, opts) {
    var o = opts || {};
    var q = normalizeQuery(o.query);
    var storeId = String(o.storeId || '');
    var category = String(o.category || '');
    return (list || []).filter(function (p) {
      if (!p) return false;
      if (q) {
        var hay = normalizeQuery(p.name) + ' ' + normalizeQuery(p.category);
        if (hay.indexOf(q) < 0) return false;
      }
      if (storeId && (p.storeIds || []).indexOf(storeId) < 0) return false;
      if (category && String(p.category || '미분류') !== category) return false;
      return true;
    });
  }

  function catalogCategories(list) {
    var seen = {};
    var out = [];
    (list || []).forEach(function (p) {
      var c = String(p.category || '미분류');
      if (!seen[c]) { seen[c] = true; out.push(c); }
    });
    out.sort(function (a, b) { return String(a).localeCompare(String(b), 'ko'); });
    return out;
  }

  /* 점포별 별도 금액(storePrices · 점포별금액)이 있으면 기본 금액보다 우선 */
  function resolveStorePrice(product, storeId) {
    if (!product) return 0;
    var base = Number(product.price) || 0;
    if (!storeId) return base;
    var sp = product.storePrices || {};
    var s = STORE_BY_ID[storeId];
    var cands = [];
    function add(k) { if (k && cands.indexOf(k) < 0) cands.push(String(k)); }
    add(storeId);
    if (s) {
      add(s.short);
      add(s.short + '점');
      add(s.name + '점');
      if (storeId === 'kundae') { add('건양대병원'); add('건양대병원점'); }
    }
    for (var i = 0; i < cands.length; i++) {
      var v = sp[cands[i]];
      if (v === undefined || v === null || v === '') continue;
      var n = Number(String(v).replace(/[^0-9]/g, ''));
      if (isFinite(n) && n > 0) return n;
    }
    return base;
  }

  /* 제품 선택 → 현재 템플릿의 제품명 · 가격(점포별 금액 우선) · 설명 자동 채움 (state 를 직접 갱신) */
  function fillFieldsFromProduct(st, product, storeId) {
    if (!st || !product) return st;
    var type = st.type;
    if (type !== 'general' && type !== 'season') return st;
    var f = st.fields[type];
    f.productName = product.name || f.productName;
    var price = resolveStorePrice(product, storeId);
    if (price > 0) f.price = formatWon(price);
    if (product.description) f.description = product.description;
    return st;
  }

  /* ---------------- 템플릿 보관함 (localStorage 'hare-ws-pop-templates' 전용) ---------------- */

  function normalizeTemplates(raw) {
    var arr = Array.isArray(raw) ? raw : [];
    var out = [];
    var seen = {};
    arr.forEach(function (rec, i) {
      if (!rec || typeof rec !== 'object') return;
      var id = String(rec.id || ('tpl-' + i + '-' + (Number(rec.savedAt) || 0)));
      if (seen[id]) return;
      seen[id] = true;
      var name = String(rec.name || '').trim();
      if (!name) name = TEMPLATE_TYPE_LABEL[(rec.state && rec.state.type) || 'general'] + ' ' + ((rec.state && rec.state.size) || 'A3');
      out.push({ id: id, name: name, savedAt: Number(rec.savedAt) || 0, state: normalizeState(rec.state) });
    });
    out.sort(function (a, b) { return b.savedAt - a.savedAt; });
    return out.slice(0, MAX_TEMPLATES);
  }

  function readTemplates() {
    try {
      var raw = localStorage.getItem(TEMPLATE_KEY);
      if (!raw) return [];
      return normalizeTemplates(JSON.parse(raw));
    } catch (e) { return []; }
  }

  function writeTemplates(list) {
    var norm = normalizeTemplates(list);
    try {
      localStorage.setItem(TEMPLATE_KEY, JSON.stringify(norm));
      return true;
    } catch (e) { return false; }
  }

  function makeTemplateId(now) {
    return 'pop-' + (Number(now) || Date.now()) + '-' + Math.random().toString(36).slice(2, 6);
  }

  /* 목록에 새 템플릿 추가 (최대 20개 · 오래된 것부터 정리) */
  function addTemplate(list, name, state, now) {
    var arr = (list || []).slice();
    var nm = String(name || '').trim() || (TEMPLATE_TYPE_LABEL[state.type] + ' ' + state.size);
    var rec = { id: makeTemplateId(now), name: nm, savedAt: Number(now) || Date.now(), state: normalizeState(state) };
    arr.unshift(rec);
    arr.sort(function (a, b) { return b.savedAt - a.savedAt; });
    return arr.slice(0, MAX_TEMPLATES);
  }

  function removeTemplate(list, id) {
    return (list || []).filter(function (r) { return r && r.id !== id; });
  }

  /* ---------------- 인쇄 계획 (A2 분할 = A3 2장 · 겹침 5mm) ---------------- */

  function buildPrintPlan(st, tile) {
    var portrait = !st || st.orientation !== 'landscape';
    var dims = paperDims(st || { size: 'A3', orientation: 'portrait' });
    if (!tile) {
      return {
        tile: false, pages: 1, orientation: portrait ? 'portrait' : 'landscape',
        paperW: dims.w, paperH: dims.h, canvasW: dims.w, canvasH: dims.h, overlapMm: 0, offsetMm: 0
      };
    }
    /* A2 분할: A2 원본을 A3 2장으로 나눠 인쇄 (가운데 5mm 겹침) */
    var a2 = portrait ? { w: PAPER_MM.A2[0], h: PAPER_MM.A2[1] } : { w: PAPER_MM.A2[1], h: PAPER_MM.A2[0] };
    var tileW = portrait ? a2.w : PAPER_MM.A3[0];   /* 세로 A2 → 가로 방향 A3 2장(420×297)이 위아래로 */
    var tileH = portrait ? PAPER_MM.A3[0] : a2.h;   /* 가로 A2 → 세로 방향 A3 2장(297×420)이 좌우로 */
    var overlap = 5;
    var offset = (portrait ? tileH : tileW) - overlap;
    return {
      tile: true, pages: 2, orientation: portrait ? 'portrait' : 'landscape',
      paperW: tileW, paperH: tileH, canvasW: a2.w, canvasH: a2.h,
      overlapMm: overlap, offsetMm: offset, sourceSize: 'A2'
    };
  }

  /* 인쇄용 페이지 HTML (window.print 시 body.pop-print-mode 로 출력) */
  function buildPrintRootHtml(st, tile) {
    var plan = buildPrintPlan(st, tile);
    var stPrint = normalizeState(clone(st || {}));
    if (tile) { stPrint.size = 'A2'; stPrint.zoom = 1; }
    var canvas = canvasHtml(stPrint, { print: true });
    var pages = '';
    var i;
    if (!plan.tile) {
      pages = '<section class="pop-print-page" style="width:' + plan.paperW + 'mm;height:' + plan.paperH + 'mm;">' +
        '<div class="pop-print-canvas" style="width:' + plan.canvasW + 'mm;height:' + plan.canvasH + 'mm;">' + canvas + '</div>' +
      '</section>';
    } else {
      /* A3 1페이지 = 원본 앞쪽(위/왼쪽), 2페이지 = 겹침(5mm)만큼 당긴 뒤쪽(아래/오른쪽) */
      for (i = 1; i <= plan.pages; i++) {
        var off = '';
        if (i === plan.pages) off = (plan.orientation === 'portrait') ? ('top:-' + plan.offsetMm + 'mm;') : ('left:-' + plan.offsetMm + 'mm;');
        pages += '<section class="pop-print-page pop-print-tile pop-print-tile-' + i + '" style="width:' + plan.paperW + 'mm;height:' + plan.paperH + 'mm;">' +
          '<div class="pop-print-canvas" style="width:' + plan.canvasW + 'mm;height:' + plan.canvasH + 'mm;' + off + '">' + canvas + '</div>' +
        '</section>';
      }
    }
    var pageCss = '@page{size:' + plan.paperW + 'mm ' + plan.paperH + 'mm;margin:0;}';
    return { plan: plan, css: pageCss, html: pages };
  }

  /* ---------------- 대지(canvas) HTML ---------------- */

  function logoMarkup(lang) {
    if (lang === 'ko') {
      return '<span class="pop-logo-wordmark pop-logo-ko" aria-label="하레,하레 로고"><span class="pop-logo-mark">H</span><span class="pop-logo-text">하레,하레</span></span>';
    }
    return '<span class="pop-logo-wordmark pop-logo-en" aria-label="HARE,HARE logo"><span class="pop-logo-mark">H</span><span class="pop-logo-text">HARE,HARE</span></span>';
  }

  function imageStageHtml(st) {
    var img = st.productImage
      ? '<div class="image-stage filled"><img src="' + esc(st.productImage) + '" alt="제품 이미지" draggable="false"></div>'
      : '<div class="image-stage"><div class="image-placeholder">＋<br>제품 이미지 첨부</div></div>';
    var overlay = st.productImage
      ? '<div class="image-edit-overlay" aria-label="제품 이미지 편집">' +
          '<button type="button" class="image-handle crop-handle" data-pop-img-action="crop" aria-label="자르기 전환">자르기</button>' +
          '<button type="button" class="image-handle rotate-handle" data-pop-img-action="rotate" aria-label="드래그하여 회전">↻</button>' +
          '<button type="button" class="image-handle scale-handle" data-pop-img-action="scale" aria-label="드래그하여 크기 조절">⤡</button>' +
          '<button type="button" class="image-handle pan-handle" data-pop-img-action="pan" aria-label="드래그하여 이미지 위치 이동">✥</button>' +
        '</div>'
      : '';
    return img + overlay;
  }

  function movable(st, key, inner, extraClass) {
    var pos = itemLayout(st, key);
    var selected = st._selected === key ? ' is-selected' : '';
    var locked = pos.locked ? ' is-locked' : '';
    var title = '클릭해 선택 · 드래그로 이동 · 우클릭으로 잠금/해제';
    if (key === 'image') title = '클릭해 제품 이미지 선택 · 드래그로 이동 · 우클릭으로 잠금/해제';
    if (key === 'rule') title = '드래그로 장식선 이동 · 우클릭 잠금/해제';
    var role = key === 'image' ? ' role="button" tabindex="0" aria-label="제품 이미지 선택 또는 교체"' : '';
    return '<div class="movable-item movable-' + key + (extraClass ? ' ' + extraClass : '') + locked + selected + '" data-pop-item="' + key + '"' + role + ' title="' + title + '" style="' + placementStyle(st, key) + '">' + inner + '</div>';
  }

  function movableText(st, key, value, cls) {
    return movable(st, key, '<div class="sticker-text ' + cls + '" style="' + fontStyle(st, key) + 'text-align:' + objectAlign(st, key) + ';">' + esc(value).replace(/\n/g, '<br>') + '</div>', 'movable-text');
  }

  function badgeRow(st, key, inner) {
    var align = { left: 'flex-start', center: 'center', right: 'flex-end' }[objectAlign(st, key)];
    return '<div class="badge-row" style="justify-content:' + align + ';">' + inner + '</div>';
  }

  function fieldBlock(st, key, label, value, cls) {
    return '<div class="field-block ' + (cls || '') + '">' +
      '<div class="field-label">' + esc(label) + '</div>' +
      '<div class="field-value" style="' + fontStyle(st, key) + 'text-align:' + objectAlign(st, key) + ';">' + esc(value).replace(/\n/g, '<br>') + '</div>' +
    '</div>';
  }

  function bodyItemsHtml(st) {
    var f = st.fields[st.type];
    var image = movable(st, 'image', imageStageHtml(st), 'movable-image');
    if (st.type === 'general') {
      return movableText(st, 'productName', f.productName, 'sticker-name') +
        movableText(st, 'price', f.price, 'sticker-price') +
        movableText(st, 'description', f.description, 'sticker-description') + image;
    }
    if (st.type === 'season') {
      return movable(st, 'badge', '<div class="free-badge" style="' + fontStyle(st, 'badge') + 'text-align:' + objectAlign(st, 'badge') + ';">' + esc(f.badge) + '</div>', 'movable-text') +
        movableText(st, 'productName', f.productName, 'sticker-name') +
        movableText(st, 'price', f.price, 'sticker-price') +
        movableText(st, 'description', f.description, 'sticker-description') + image;
    }
    if (st.type === 'always') {
      return movable(st, 'title', badgeRow(st, 'title', '<span class="pop-badge" style="' + fontStyle(st, 'title') + '">✦ ' + esc(f.title) + ' ✦</span>'), 'movable-text') +
        movable(st, 'mainCopy', fieldBlock(st, 'mainCopy', '메인 카피', f.mainCopy, 'main-copy'), 'movable-text') +
        movable(st, 'benefit', fieldBlock(st, 'benefit', '할인 혜택', f.benefit, ''), 'movable-text') +
        movable(st, 'audience', fieldBlock(st, 'audience', '대상 안내', f.audience, ''), 'movable-text') +
        movable(st, 'notice', fieldBlock(st, 'notice', '이용 안내', f.notice, 'notice'), 'movable-text') + image;
    }
    var badgeItems = String(f.badges || '').split('|').filter(function (s) { return String(s).trim(); }).map(function (item) {
      return '<span class="pop-badge" style="' + fontStyle(st, 'badges') + '">' + esc(String(item).trim()) + '</span>';
    }).join('');
    return movable(st, 'badges', badgeRow(st, 'badges', badgeItems), 'movable-text') +
      movable(st, 'mainCopy', fieldBlock(st, 'mainCopy', '메인 카피', f.mainCopy, 'main-copy'), 'movable-text') +
      movable(st, 'discount', '<div class="discount-block"><div class="field-label">할인 혜택</div><div class="discount-value" style="' + fontStyle(st, 'discount') + 'text-align:' + objectAlign(st, 'discount') + ';">' + esc(f.discount).replace(/(OFF|할인)/, '<span>$1</span>') + '</div></div>', 'movable-text') +
      movable(st, 'date', fieldBlock(st, 'date', '기간 안내', f.date, 'notice'), 'movable-text') + image;
  }

  function canvasHtml(st, opts) {
    var o = opts || {};
    var dims = paperDims(st);
    var canvasClass = 'pop-canvas type-' + st.type + ' ' + st.orientation +
      (st.size === 'A6' || st.size === 'A5' ? ' size-small' : (st.size === 'A2' ? ' size-large' : ' size-medium')) +
      (st.frame === false ? ' frame-off' : '') +
      (st.imageCrop ? ' image-cropped' : '') +
      (st.imageShadow ? ' image-shadowed' : '') +
      (o.print ? ' pop-canvas-print' : '');
    var style = 'aspect-ratio:' + dims.w + ' / ' + dims.h + ';--product-scale:' + (st.imageScale / 100) + ';--product-rotation:' + st.imageRotation + 'deg;--product-crop-x:' + st.imageCropX + '%;--product-crop-y:' + st.imageCropY + '%';
    if (o.print) style += ';width:' + dims.w + 'mm;height:' + dims.h + 'mm';
    var rulePos = itemLayout(st, 'rule');
    var footerStyle = fontStyle(st, 'footer') + placementStyle(st, 'footer') + 'text-align:' + objectAlign(st, 'footer') + ';bottom:auto;right:auto;';
    var footerCls = 'pop-footer movable-item' + (itemLayout(st, 'footer').locked ? ' is-locked' : '') + (st._selected === 'footer' ? ' is-selected' : '');
    var bgStyle = (st.backgroundImage ? 'background-image:url(' + JSON.stringify(st.backgroundImage) + ');' : '') + 'opacity:' + (st.backgroundOpacity / 100) + ';';
    var guideCls = 'guide-layer' + (st.guide ? ' visible' : '');
    return '<div class="' + canvasClass + '" data-pop-canvas-widget tabindex="0" aria-label="POP 편집 대지. 오브젝트 선택 후 화살표 키로 이동" style="' + style + '">' +
      '<div class="pop-background" style="' + bgStyle + '"></div>' +
      '<svg class="master-frame master-frame-portrait" viewBox="0 0 1000 1414" preserveAspectRatio="none" aria-hidden="true">' +
        '<path class="master-outline" d="M102 40 H898 L950 92 V1322 L898 1374 H102 L50 1322 V92 Z"/>' +
        '<path class="master-corner" d="M42 84 L95 31 M905 1383 L958 1330"/>' +
      '</svg>' +
      '<svg class="master-frame master-frame-landscape" viewBox="0 0 1414 1000" preserveAspectRatio="none" aria-hidden="true">' +
        '<path class="master-outline" d="M102 40 H1312 L1364 92 V908 L1312 960 H102 L50 908 V92 Z"/>' +
        '<path class="master-corner" d="M42 84 L95 31 M1319 969 L1372 916"/>' +
      '</svg>' +
      '<div class="pop-content">' +
        '<div class="movable-item movable-rule' + (rulePos && rulePos.locked ? ' is-locked' : '') + (st._selected === 'rule' ? ' is-selected' : '') + '" data-pop-item="rule" title="드래그로 장식선 이동 · 우클릭 잠금/해제" style="' + placementStyle(st, 'rule') + '">' +
          '<svg viewBox="0 0 688 24" preserveAspectRatio="none" aria-hidden="true"><path d="M0 12 H688" stroke="#bf9474" stroke-width="1.25"/><path d="M293 12 C317 12 330 8 344 2 C358 8 371 12 395 12 C371 12 358 16 344 22 C330 16 317 12 293 12 Z" fill="#bf9474"/></svg>' +
        '</div>' +
        '<div class="pop-header"><div class="logo-wrap">' + logoMarkup(st.logoLanguage) + '</div></div>' +
        '<div class="pop-body free-layout">' + bodyItemsHtml(st) + '</div>' +
        '<div class="' + footerCls + '" data-pop-item="footer" title="클릭해 선택 · 드래그로 이동 · 우클릭으로 잠금/해제" style="' + footerStyle + '">' + esc(st.fields[st.type].footer || '') + '</div>' +
      '</div>' +
      '<div class="snap-guide snap-guide-x" aria-hidden="true"></div>' +
      '<div class="snap-guide snap-guide-y" aria-hidden="true"></div>' +
      '<div class="drag-measure" aria-hidden="true"></div>' +
      '<div class="' + guideCls + '">' +
        '<span class="guide-label guide-label-top">안전 영역</span>' +
        '<span class="guide-label guide-label-bottom">재단선 기준</span>' +
      '</div>' +
    '</div>';
  }

  /* ---------------- 브라우저 DOM 상태 ---------------- */

  var DOM = null;   /* { container, root, st, catalog, filtered, tpls, unsub, selectedDrive... } */

  function fireToast(msg, kind) {
    if (util.toast) util.toast(msg, kind);
  }

  function mount(container) {
    if (!container) return function () {};
    unmount();
    var dom = {
      container: container,
      root: null,
      st: initialState(),
      catalog: [],
      catalogLoading: true,
      catalogError: '',
      catQuery: '',
      catStore: '',
      catCategory: '',
      catSelectedId: '',
      tpls: readTemplates(),
      tplName: '',
      printTile: false,
      unsubCatalog: null,
      drag: null,
      imgDrag: null,
      listening: false
    };
    dom.st._selected = null;
    DOM = dom;

    container.innerHTML =
      '<div class="pop-studio" data-pop-studio>' +
        '<div class="pop-layout">' +
          '<aside class="pop-templates" aria-label="피오피 템플릿">' +
            '<div class="pop-side-head"><span class="eyebrow">POP STUDIO</span><h3>피오피 템플릿</h3><p class="hint">템플릿을 고르고 내용을 채운 뒤 대지에서 자유롭게 배치하세요.</p></div>' +
            '<div class="pop-template-list" id="pop-template-list" role="tablist" aria-label="피오피 템플릿 종류">' + templateListHtml() + '</div>' +
            '<section class="pop-tpl-store" aria-label="템플릿 보관함">' +
              '<div class="pop-tpl-head"><h4>템플릿 보관함</h4><span class="pop-tpl-count" data-pop-tpl-count>0 / ' + MAX_TEMPLATES + '</span></div>' +
              '<div class="pop-tpl-save-row">' +
                '<input type="text" class="pop-input" data-pop-tpl-name maxlength="40" placeholder="템플릿 이름" aria-label="템플릿 이름">' +
                '<button type="button" class="btn btn-sm" data-pop-action="save-template">현재 템플릿 저장</button>' +
              '</div>' +
              '<div class="pop-tpl-list" data-pop-tpl-list></div>' +
            '</section>' +
          '</aside>' +
          '<section class="pop-stage-wrap" aria-label="편집 대지">' +
            '<div class="pop-stage-toolbar">' +
              '<div class="pop-stage-title"><span class="live-dot"></span><b data-pop-stage-title>일반 제품 POP</b><span class="badge badge-muted" data-pop-stage-size>A3 · 세로</span></div>' +
              '<div class="pop-stage-tools">' +
                '<button type="button" class="pop-tool-btn" data-pop-action="toggle-guide" aria-pressed="false"><span aria-hidden="true">⌗</span> 가이드</button>' +
                '<button type="button" class="pop-tool-btn" data-pop-action="zoom-out" aria-label="축소">−</button>' +
                '<span class="pop-zoom-value" data-pop-zoom>100%</span>' +
                '<button type="button" class="pop-tool-btn" data-pop-action="zoom-in" aria-label="확대">+</button>' +
              '</div>' +
            '</div>' +
            '<div class="pop-stage-actions">' +
              '<button type="button" class="btn btn-sm btn-ghost" data-pop-action="reset">초기화</button>' +
              '<button type="button" class="btn btn-sm" data-pop-action="save-json">프로젝트 JSON 저장</button>' +
              '<button type="button" class="btn btn-sm btn-primary" data-pop-action="print-preview">출력 미리보기</button>' +
            '</div>' +
            '<div class="pop-canvas-well">' +
              '<div class="pop-canvas-scale" data-pop-scale></div>' +
            '</div>' +
            '<div class="pop-stage-footer"><span>항목 드래그로 이동 · 우클릭으로 잠금/해제 · 선택 후 화살표 키(1px) · Shift+화살표(10px)</span></div>' +
          '</section>' +
          '<aside class="pop-inspector" aria-label="피오피 설정">' +
            '<div class="pop-inspector-scroll">' +
              '<section class="pop-sec"><div class="pop-sec-head"><h4>문서 설정</h4><span class="pop-mini-badge">MASTER</span></div>' +
                '<div class="pop-control-label">방향</div>' +
                '<div class="pop-seg" data-pop-orient-group role="group" aria-label="방향">' +
                  '<button type="button" data-pop-orient="portrait">세로</button>' +
                  '<button type="button" data-pop-orient="landscape">가로</button>' +
                '</div>' +
                '<div class="pop-control-label">출력 사이즈</div>' +
                '<div class="pop-size-grid" data-pop-size-group role="group" aria-label="출력 사이즈">' +
                  PAPER_SIZES.map(function (s) { return '<button type="button" data-pop-size="' + s + '">' + s + '</button>'; }).join('') +
                '</div>' +
                '<div class="pop-control-label">로고 카테고리</div>' +
                '<div class="pop-seg" data-pop-logo-group role="group" aria-label="로고 카테고리">' +
                  LOGO_LANGS.map(function (l) { return '<button type="button" data-pop-logo="' + l.id + '">' + l.label + '</button>'; }).join('') +
                '</div>' +
              '</section>' +
              '<section class="pop-sec" data-pop-catalog-section>' +
                '<div class="pop-sec-head"><h4>공통 제품 목록</h4><span class="pop-optional-note" data-pop-cat-count>불러오는 중…</span></div>' +
                '<label class="pop-field"><span>제품명 검색</span><input type="search" class="pop-input" data-pop-cat-search placeholder="예: 우유마들렌, 샤브레" autocomplete="off"></label>' +
                '<div class="pop-cat-filters">' +
                  '<label class="pop-field"><span>판매 지점</span><select class="pop-input" data-pop-cat-store aria-label="판매 지점">' + STORES.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.id ? s.name : '전체 지점') + '</option>'; }).join('') + '</select></label>' +
                  '<label class="pop-field"><span>분류</span><select class="pop-input" data-pop-cat-cat aria-label="제품 분류"><option value="">전체 분류</option></select></label>' +
                '</div>' +
                '<label class="pop-field"><span>제품 선택</span><select class="pop-input" data-pop-cat-product aria-label="제품 선택"><option value="">제품 목록을 불러오는 중…</option></select></label>' +
                '<p class="pop-cat-status" data-pop-cat-status role="status">제품명과 금액(점포별 금액 우선)을 업무 포털 공통 목록과 연결합니다.</p>' +
              '</section>' +
              '<section class="pop-sec">' +
                '<div class="pop-sec-head"><h4>콘텐츠</h4><span class="pop-required-note">필수 항목 *</span></div>' +
                '<div class="pop-fields" data-pop-fields></div>' +
              '</section>' +
              '<section class="pop-sec">' +
                '<div class="pop-sec-head"><h4>오브젝트 정렬</h4><span class="pop-optional-note" data-pop-selected-name>대지에서 선택</span></div>' +
                '<select class="pop-input" data-pop-object-select aria-label="오브젝트 선택"><option value="">대지에서 오브젝트 선택</option></select>' +
                '<div class="pop-control-label">단락 정렬</div>' +
                '<div class="pop-seg pop-align-group" data-pop-align-group role="group" aria-label="단락 정렬">' +
                  '<button type="button" data-pop-align="left">왼쪽</button>' +
                  '<button type="button" data-pop-align="center">가운데</button>' +
                  '<button type="button" data-pop-align="right">오른쪽</button>' +
                '</div>' +
                '<div class="pop-control-label">오브젝트 배치</div>' +
                '<div class="pop-object-actions">' +
                  '<button type="button" class="btn btn-sm btn-ghost" data-pop-order="back">맨 뒤로</button>' +
                  '<button type="button" class="btn btn-sm btn-ghost" data-pop-order="front">맨 앞으로</button>' +
                '</div>' +
                '<p class="pop-hint">드래그 중 대지의 중심선에 맞춰집니다. 선택한 오브젝트는 화살표 키로 1px, Shift와 함께 누르면 10px 이동합니다.</p>' +
              '</section>' +
              '<section class="pop-sec">' +
                '<div class="pop-sec-head"><h4>글자 스타일</h4>' +
                  '<div class="pop-unit-toggle" role="group" aria-label="글자 크기 단위">' +
                    '<button type="button" data-pop-typo-unit="px">px</button><button type="button" data-pop-typo-unit="pt">pt</button>' +
                  '</div>' +
                '</div>' +
                '<div class="pop-typo-controls" data-pop-typo></div>' +
              '</section>' +
              '<section class="pop-sec">' +
                '<div class="pop-sec-head"><h4>이미지</h4><span class="pop-optional-note">선택</span></div>' +
                '<label class="pop-upload-card" for="pop-product-upload">' +
                  '<span class="pop-upload-icon" aria-hidden="true">＋</span>' +
                  '<span><b>제품 이미지 업로드</b><small>PNG, JPG · 투명 배경 권장 · 자동 리사이즈</small></span>' +
                  '<input type="file" id="pop-product-upload" accept="image/png,image/jpeg,image/webp" data-pop-upload="product">' +
                '</label>' +
                '<div class="pop-uploaded-row" data-pop-product-file-row hidden><span data-pop-product-file-name></span><button type="button" class="pop-remove-file" data-pop-action="remove-product">삭제</button></div>' +
                '<label class="pop-upload-card" for="pop-background-upload">' +
                  '<span class="pop-upload-icon" aria-hidden="true">＋</span>' +
                  '<span><b>배경 이미지 업로드</b><small>시즌 · 세일 템플릿 배경으로 사용</small></span>' +
                  '<input type="file" id="pop-background-upload" accept="image/png,image/jpeg,image/webp" data-pop-upload="background">' +
                '</label>' +
                '<div class="pop-uploaded-row" data-pop-background-file-row hidden><span data-pop-background-file-name></span><button type="button" class="pop-remove-file" data-pop-action="remove-background">삭제</button></div>' +
                '<div class="pop-range-row"><label for="pop-image-scale">제품 이미지 크기</label><output data-pop-out="imageScale">100%</output></div>' +
                '<input type="range" id="pop-image-scale" min="20" max="300" step="1" value="100" data-pop-range="imageScale">' +
                '<div class="pop-range-row"><label for="pop-image-rotation">이미지 회전</label><output data-pop-out="imageRotation">0°</output></div>' +
                '<input type="range" id="pop-image-rotation" min="-180" max="180" step="1" value="0" data-pop-range="imageRotation">' +
                '<label class="pop-check"><input type="checkbox" data-pop-check="imageCrop"> 자르기 (영역에 맞춰 채우기)</label>' +
                '<div class="pop-crop-controls" data-pop-crop-controls hidden>' +
                  '<div class="pop-range-row"><label for="pop-image-crop-x">가로 위치</label><output data-pop-out="imageCropX">50%</output></div>' +
                  '<input type="range" id="pop-image-crop-x" min="0" max="100" step="1" value="50" data-pop-range="imageCropX">' +
                  '<div class="pop-range-row"><label for="pop-image-crop-y">세로 위치</label><output data-pop-out="imageCropY">50%</output></div>' +
                  '<input type="range" id="pop-image-crop-y" min="0" max="100" step="1" value="50" data-pop-range="imageCropY">' +
                '</div>' +
                '<label class="pop-check"><input type="checkbox" data-pop-check="imageShadow"> 그림자 효과</label>' +
                '<p class="pop-hint">원본 비율 유지 · 확대 시 원본 해상도보다 크게 인쇄하면 화질이 떨어질 수 있습니다.</p>' +
                '<div class="pop-range-row"><label for="pop-background-opacity">배경 밝기</label><output data-pop-out="backgroundOpacity">100%</output></div>' +
                '<input type="range" id="pop-background-opacity" min="30" max="100" step="1" value="100" data-pop-range="backgroundOpacity">' +
              '</section>' +
              '<section class="pop-sec">' +
                '<div class="pop-sec-head"><h4>출력 옵션</h4></div>' +
                '<label class="pop-switch-row"><span><b>기본 틀</b><small>외곽선 · 구분선 · 장식 표시</small></span><input type="checkbox" data-pop-check="frame" checked><span class="pop-switch" aria-hidden="true"></span></label>' +
                '<label class="pop-switch-row"><span><b>가이드 표시</b><small>안전 영역과 재단선 안내</small></span><input type="checkbox" data-pop-check="guide"><span class="pop-switch" aria-hidden="true"></span></label>' +
                '<button type="button" class="pop-split-print-btn" data-pop-action="tile-print"><span aria-hidden="true">▦</span><span><b>A2 분할 출력</b><small>A3 2장 · 겹침 5mm</small></span><em>›</em></button>' +
              '</section>' +
            '</div>' +
          '</aside>' +
        '</div>' +
        '<dialog class="ws-dialog pop-print-dialog" id="pop-print-dialog" aria-label="출력 미리보기"></dialog>' +
      '</div>';

    dom.root = container.querySelector('[data-pop-studio]');

    /* 이벤트 — 루트에 위임 (대지·검사기 DOM 이 다시 그려져도 유지) */
    dom.onClick = function (e) { handleClick(e); };
    dom.onInput = function (e) { handleInput(e); };
    dom.onChange = function (e) { handleChange(e); };
    dom.onKeydown = function (e) { handleKeydown(e); };
    dom.onPointerDown = function (e) { handlePointerDown(e); };
    dom.onPointerMove = function (e) { handlePointerMove(e); };
    dom.onPointerUp = function (e) { handlePointerUp(e); };
    dom.onContextMenu = function (e) { handleContextMenu(e); };
    dom.root.addEventListener('click', dom.onClick);
    dom.root.addEventListener('input', dom.onInput);
    dom.root.addEventListener('change', dom.onChange);
    dom.root.addEventListener('keydown', dom.onKeydown);
    dom.root.addEventListener('pointerdown', dom.onPointerDown);
    dom.root.addEventListener('pointermove', dom.onPointerMove);
    dom.root.addEventListener('pointerup', dom.onPointerUp);
    dom.root.addEventListener('pointercancel', dom.onPointerUp);
    dom.root.addEventListener('contextmenu', dom.onContextMenu);
    dom.onAfterPrint = function () { endPrintMode(); };
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('afterprint', dom.onAfterPrint);

    renderAll();
    loadCatalog();

    return function cleanup() {
      if (DOM !== dom) return;
      try { if (dom.unsubCatalog) dom.unsubCatalog(); } catch (e1) { /* ignore */ }
      try { dom.root.removeEventListener('click', dom.onClick); } catch (e2) { /* ignore */ }
      try { dom.root.removeEventListener('input', dom.onInput); } catch (e3) { /* ignore */ }
      try { dom.root.removeEventListener('change', dom.onChange); } catch (e4) { /* ignore */ }
      try { dom.root.removeEventListener('keydown', dom.onKeydown); } catch (e5) { /* ignore */ }
      try { dom.root.removeEventListener('pointerdown', dom.onPointerDown); } catch (e6) { /* ignore */ }
      try { dom.root.removeEventListener('pointermove', dom.onPointerMove); } catch (e7) { /* ignore */ }
      try { dom.root.removeEventListener('pointerup', dom.onPointerUp); } catch (e8) { /* ignore */ }
      try { dom.root.removeEventListener('pointercancel', dom.onPointerUp); } catch (e9) { /* ignore */ }
      try { dom.root.removeEventListener('contextmenu', dom.onContextMenu); } catch (e10) { /* ignore */ }
      if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('afterprint', dom.onAfterPrint);
      endPrintMode();
      DOM = null;
    };
  }

  function unmount() {
    if (DOM && DOM.cleanup) { try { DOM.cleanup(); } catch (e) { /* ignore */ } }
    DOM = null;
  }

  /* ---------------- 렌더 ---------------- */

  function templateListHtml() {
    return TEMPLATE_TYPES.map(function (t) {
      return '<button type="button" class="pop-template-item" role="tab" data-pop-type="' + t.id + '" aria-selected="false">' +
        '<span class="pop-template-dot" aria-hidden="true"></span>' +
        '<span><b>' + esc(t.label) + '</b><small>' + esc(t.desc) + '</small></span>' +
      '</button>';
    }).join('');
  }

  function activeTypeLabel() {
    return TEMPLATE_TYPE_LABEL[DOM.st.type] || '일반 제품';
  }

  function renderAll() {
    if (!DOM || !DOM.root) return;
    renderTemplateButtons();
    renderTemplateStore();
    renderFields();
    renderTypography();
    renderCanvas();
    renderInspectorValues();
    renderCatalogUi();
  }

  function renderTemplateButtons() {
    var buttons = DOM.root.querySelectorAll('[data-pop-type]');
    for (var i = 0; i < buttons.length; i++) {
      var on = buttons[i].getAttribute('data-pop-type') === DOM.st.type;
      buttons[i].classList.toggle('is-active', on);
      buttons[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  function renderTemplateStore() {
    var countEl = DOM.root.querySelector('[data-pop-tpl-count]');
    if (countEl) countEl.textContent = DOM.tpls.length + ' / ' + MAX_TEMPLATES;
    var listEl = DOM.root.querySelector('[data-pop-tpl-list]');
    if (!listEl) return;
    if (!DOM.tpls.length) {
      listEl.innerHTML = '<p class="pop-tpl-empty">저장된 템플릿이 없습니다.</p>';
      return;
    }
    listEl.innerHTML = DOM.tpls.map(function (rec) {
      return '<div class="pop-stored-template">' +
        '<button type="button" class="pop-load-template" data-pop-load-tpl="' + esc(rec.id) + '"><b>' + esc(rec.name) + '</b><small>' + esc(TEMPLATE_TYPE_LABEL[rec.state.type] || 'POP') + ' · ' + esc(rec.state.size) + ' · ' + esc(rec.state.orientation === 'landscape' ? '가로' : '세로') + '</small></button>' +
        '<button type="button" class="pop-delete-template" data-pop-delete-tpl="' + esc(rec.id) + '" aria-label="' + esc(rec.name) + ' 삭제">×</button>' +
      '</div>';
    }).join('');
  }

  function renderFields() {
    var host = DOM.root.querySelector('[data-pop-fields]');
    if (!host) return;
    var defs = FIELD_DEFS[DOM.st.type] || [];
    var values = DOM.st.fields[DOM.st.type] || {};
    host.innerHTML = defs.map(function (d) {
      var id = 'pop-field-' + d.key;
      var label = '<label for="' + id + '">' + esc(d.label) + (d.required ? '<span class="pop-req">*</span>' : '') + '</label>';
      var input = d.input === 'textarea'
        ? '<textarea id="' + id + '" class="pop-input" rows="2" data-pop-field="' + d.key + '" data-pop-focus-item="' + d.key + '">' + esc(values[d.key] || '') + '</textarea>'
        : '<input id="' + id + '" type="text" class="pop-input" data-pop-field="' + d.key + '" data-pop-focus-item="' + d.key + '" value="' + esc(values[d.key] || '') + '">';
      return '<div class="pop-field-row">' + label + input + '</div>';
    }).join('');
  }

  function renderTypography() {
    var host = DOM.root.querySelector('[data-pop-typo]');
    if (!host) return;
    var unit = DOM.st.typoUnit || 'px';
    var defs = FIELD_DEFS[DOM.st.type] || [];
    var typo = DOM.st.typography[DOM.st.type] || {};
    host.innerHTML = defs.map(function (d) {
      var cfg = typo[d.key] || { size: 12, color: '#4b3427' };
      var shown = toDisplaySize(cfg.size, unit);
      return '<div class="pop-typo-row">' +
        '<label for="pop-typo-size-' + d.key + '">' + esc(d.label) + '</label>' +
        '<div class="pop-typo-inputs">' +
          '<input id="pop-typo-size-' + d.key + '" type="number" min="' + (unit === 'pt' ? 6 : 8) + '" max="' + (unit === 'pt' ? 54 : 72) + '" step="0.5" value="' + shown + '" data-pop-font-size="' + d.key + '" aria-label="' + esc(d.label) + ' 글자 크기 (' + unit + ')"><span>' + unit + '</span>' +
          '<input type="color" value="' + esc(cfg.color) + '" data-pop-font-color="' + d.key + '" aria-label="' + esc(d.label) + ' 글자 색상">' +
          '<input type="text" class="pop-hex-input" maxlength="7" value="' + esc(cfg.color) + '" data-pop-font-hex="' + d.key + '" aria-label="' + esc(d.label) + ' 글자 색상 hex">' +
        '</div>' +
      '</div>';
    }).join('');
    var unitBtns = DOM.root.querySelectorAll('[data-pop-typo-unit]');
    for (var i = 0; i < unitBtns.length; i++) {
      unitBtns[i].classList.toggle('is-active', unitBtns[i].getAttribute('data-pop-typo-unit') === unit);
    }
  }

  function renderCanvas() {
    if (!DOM || !DOM.root) return;
    var scaleHost = DOM.root.querySelector('[data-pop-scale]');
    if (!scaleHost) return;
    scaleHost.innerHTML = canvasHtml(DOM.st, {});
    if (scaleHost.style) scaleHost.style.transform = 'scale(' + DOM.st.zoom + ')';
    var zoomEl = DOM.root.querySelector('[data-pop-zoom]');
    if (zoomEl) zoomEl.textContent = Math.round(DOM.st.zoom * 100) + '%';
    var titleEl = DOM.root.querySelector('[data-pop-stage-title]');
    if (titleEl) titleEl.textContent = activeTypeLabel() + ' POP';
    var sizeEl = DOM.root.querySelector('[data-pop-stage-size]');
    if (sizeEl) sizeEl.textContent = DOM.st.size + ' · ' + (DOM.st.orientation === 'landscape' ? '가로' : '세로');
    var gbtn = DOM.root.querySelector('[data-pop-action="toggle-guide"]');
    if (gbtn) gbtn.setAttribute('aria-pressed', DOM.st.guide ? 'true' : 'false');
    renderObjectControls();
  }

  function layoutKeys() {
    var t = DOM.st.layouts[DOM.st.type] || {};
    var o = t[DOM.st.orientation] || {};
    return Object.keys(o);
  }

  function selectedKey() {
    return DOM.st._selected || '';
  }

  function renderObjectControls() {
    var st = DOM.st;
    var keys = layoutKeys();
    var sel = selectedKey();
    if (sel && keys.indexOf(sel) < 0) { st._selected = null; sel = ''; }
    var nameEl = DOM.root.querySelector('[data-pop-selected-name]');
    if (nameEl) nameEl.textContent = sel ? (ITEM_LABELS[sel] || sel) + (itemLayout(st, sel).locked ? ' · 잠김' : '') : '대지에서 선택';
    var selEl = DOM.root.querySelector('[data-pop-object-select]');
    if (selEl) {
      selEl.innerHTML = '<option value="">대지에서 오브젝트 선택</option>' + keys.map(function (k) {
        return '<option value="' + esc(k) + '">' + esc(ITEM_LABELS[k] || k) + '</option>';
      }).join('');
      selEl.value = sel || '';
    }
    var alignBtns = DOM.root.querySelectorAll('[data-pop-align]');
    for (var i = 0; i < alignBtns.length; i++) {
      var disabled = !sel || sel === 'image' || sel === 'rule';
      alignBtns[i].disabled = disabled;
      alignBtns[i].classList.toggle('is-active', !disabled && objectAlign(st, sel) === alignBtns[i].getAttribute('data-pop-align'));
    }
    var backBtn = DOM.root.querySelector('[data-pop-order="back"]');
    var frontBtn = DOM.root.querySelector('[data-pop-order="front"]');
    if (backBtn) backBtn.disabled = !sel;
    if (frontBtn) frontBtn.disabled = !sel;
  }

  function renderInspectorValues() {
    var st = DOM.st;
    var root = DOM.root;
    var i;
    var orientBtns = root.querySelectorAll('[data-pop-orient]');
    for (i = 0; i < orientBtns.length; i++) orientBtns[i].classList.toggle('is-active', orientBtns[i].getAttribute('data-pop-orient') === st.orientation);
    var sizeBtns = root.querySelectorAll('[data-pop-size]');
    for (i = 0; i < sizeBtns.length; i++) sizeBtns[i].classList.toggle('is-active', sizeBtns[i].getAttribute('data-pop-size') === st.size);
    var logoBtns = root.querySelectorAll('[data-pop-logo]');
    for (i = 0; i < logoBtns.length; i++) logoBtns[i].classList.toggle('is-active', logoBtns[i].getAttribute('data-pop-logo') === st.logoLanguage);
    ['imageScale', 'imageRotation', 'imageCropX', 'imageCropY', 'backgroundOpacity'].forEach(function (k) {
      var r = root.querySelector('[data-pop-range="' + k + '"]');
      if (r && document.activeElement !== r) r.value = st[k];
      var out = root.querySelector('[data-pop-out="' + k + '"]');
      if (out) out.textContent = st[k] + (k === 'imageRotation' ? '°' : '%');
    });
    var cropChk = root.querySelector('[data-pop-check="imageCrop"]');
    if (cropChk) cropChk.checked = !!st.imageCrop;
    var shadowChk = root.querySelector('[data-pop-check="imageShadow"]');
    if (shadowChk) shadowChk.checked = !!st.imageShadow;
    var frameChk = root.querySelector('[data-pop-check="frame"]');
    if (frameChk) frameChk.checked = st.frame !== false;
    var guideChk = root.querySelector('[data-pop-check="guide"]');
    if (guideChk) guideChk.checked = !!st.guide;
    var cropBox = root.querySelector('[data-pop-crop-controls]');
    if (cropBox) cropBox.hidden = !st.imageCrop;
    var pRow = root.querySelector('[data-pop-product-file-row]');
    if (pRow) { pRow.hidden = !st.productImage; var pn = root.querySelector('[data-pop-product-file-name]'); if (pn) pn.textContent = st.productFile || '제품 이미지'; }
    var bRow = root.querySelector('[data-pop-background-file-row]');
    if (bRow) { bRow.hidden = !st.backgroundImage; var bn = root.querySelector('[data-pop-background-file-name]'); if (bn) bn.textContent = st.backgroundFile || '배경 이미지'; }
  }

  /* ---------------- 공통 제품 목록 UI ---------------- */

  function loadCatalog() {
    var cfg = WS.config || {};
    var path = (cfg.paths && cfg.paths.catalog) || 'hareharePortal/shared/catalog';
    var store = WS.store || {};
    if (typeof store.onValue !== 'function') { DOM.catalogLoading = false; DOM.catalogError = '저장소 연결을 찾을 수 없습니다.'; renderCatalogUi(); return; }
    DOM.catalogLoading = true;
    try {
      DOM.unsubCatalog = store.onValue(path, function (raw) {
        if (!DOM) return;
        var list = [];
        try {
          if (WS.products && typeof WS.products.buildProductIndex === 'function') {
            list = buildCatalogProducts(WS.products.buildProductIndex(raw));
          }
        } catch (e1) { list = []; }
        if (!list.length) {
          var prods = raw && raw.products;
          var arr = Array.isArray(prods) ? prods : (prods && typeof prods === 'object' ? Object.keys(prods).map(function (k) { return prods[k]; }) : []);
          list = buildCatalogProducts({ canonicalProducts: arr.map(function (p) {
            return { id: p.id, name: p.name, price: p.price, category: p.category, description: p.description, storeIds: p.storeIds, active: p.active, raw: p };
          }) });
        }
        DOM.catalog = list;
        DOM.catalogLoading = false;
        DOM.catalogError = '';
        renderCatalogUi();
      }, function (err) {
        if (!DOM) return;
        DOM.catalogLoading = false;
        DOM.catalogError = err && err.message ? err.message : '연결 상태를 확인해 주세요.';
        renderCatalogUi();
      });
    } catch (e) {
      DOM.catalogLoading = false;
      DOM.catalogError = e && e.message ? e.message : '연결 오류';
      renderCatalogUi();
    }
  }

  function renderCatalogUi() {
    if (!DOM || !DOM.root) return;
    var root = DOM.root;
    var catSel = root.querySelector('[data-pop-cat-cat]');
    if (catSel) {
      var cats = catalogCategories(DOM.catalog);
      var cur = DOM.catCategory;
      catSel.innerHTML = '<option value="">전체 분류</option>' + cats.map(function (c) {
        return '<option value="' + esc(c) + '"' + (c === cur ? ' selected' : '') + '>' + esc(c) + '</option>';
      }).join('');
      if (cats.indexOf(cur) < 0) DOM.catCategory = '';
    }
    var matches = filterCatalogProducts(DOM.catalog, { query: DOM.catQuery, storeId: DOM.catStore, category: DOM.catCategory });
    var prodSel = root.querySelector('[data-pop-cat-product]');
    if (prodSel) {
      if (DOM.catalogLoading) {
        prodSel.innerHTML = '<option value="">제품 목록을 불러오는 중…</option>';
      } else if (DOM.catalogError && !DOM.catalog.length) {
        prodSel.innerHTML = '<option value="">제품을 불러오지 못했습니다</option>';
      } else {
        var shown = matches.slice(0, 300);
        prodSel.innerHTML = '<option value="">제품 선택 (' + matches.length + '종)</option>' + shown.map(function (p) {
          return '<option value="' + esc(p.id) + '"' + (p.id === DOM.catSelectedId ? ' selected' : '') + '>' + esc(p.name) + ' · ' + esc(p.category) + '</option>';
        }).join('');
        if (DOM.catSelectedId && !matches.some(function (p) { return p.id === DOM.catSelectedId; })) DOM.catSelectedId = '';
      }
    }
    var countEl = root.querySelector('[data-pop-cat-count]');
    if (countEl) countEl.textContent = DOM.catalogLoading ? '불러오는 중…' : (DOM.catalog.length + '종 활성 제품');
    var statusEl = root.querySelector('[data-pop-cat-status]');
    if (statusEl) {
      if (DOM.catalogLoading) statusEl.textContent = '공통 제품 목록을 불러오는 중입니다…';
      else if (DOM.catalogError && !DOM.catalog.length) statusEl.textContent = '공통 목록 연결 실패: ' + DOM.catalogError + ' · 직접 입력은 가능합니다.';
      else statusEl.textContent = matches.length + '종 일치' + (matches.length > 300 ? ' (상위 300종 표시 · 검색으로 좁혀 주세요)' : '') + ' · 업무 포털 공통 제품';
    }
  }

  function applySelectedProduct(id) {
    if (!DOM || !id) return;
    var product = null;
    DOM.catalog.forEach(function (p) { if (p.id === id) product = p; });
    if (!product) return;
    if (DOM.st.type !== 'general' && DOM.st.type !== 'season') {
      fireToast('제품 목록은 일반 제품 · 시즌 제품 템플릿에서 사용합니다.', 'error');
      return;
    }
    fillFieldsFromProduct(DOM.st, product, DOM.catStore);
    DOM.catSelectedId = id;
    var statusEl = DOM.root.querySelector('[data-pop-cat-status]');
    var usedPrice = resolveStorePrice(product, DOM.catStore);
    var storeName = DOM.catStore ? (STORE_BY_ID[DOM.catStore] ? STORE_BY_ID[DOM.catStore].name : DOM.catStore) : '전체';
    if (statusEl) {
      statusEl.textContent = product.name + ' · ' + formatWon(usedPrice) + (DOM.catStore ? ' (' + storeName + ' 점포별 금액 우선)' : ' (기본 금액)') + ' → 콘텐츠에 채웠습니다.';
    }
    renderFields();
    renderCanvas();
    fireToast(product.name + ' 정보를 채웠습니다. ' + formatWon(usedPrice));
  }

  /* ---------------- 이벤트 처리 ---------------- */

  function findEl(target, attr) {
    var el = target;
    while (el && el !== DOM.root) {
      if (el.getAttribute && el.getAttribute(attr) !== null && el.getAttribute(attr) !== undefined) return el;
      el = el.parentNode;
    }
    return null;
  }

  function handleClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var actionBtn = t.closest('[data-pop-action]');
    if (actionBtn) {
      var action = actionBtn.getAttribute('data-pop-action');
      if (action === 'save-template') { saveTemplate(); return; }
      if (action === 'reset') { resetState(); return; }
      if (action === 'save-json') { downloadProjectJson(); return; }
      if (action === 'print-preview') { openPrintDialog(false); return; }
      if (action === 'tile-print') { openPrintDialog(true); return; }
      if (action === 'toggle-guide') { DOM.st.guide = !DOM.st.guide; renderCanvas(); renderInspectorValues(); return; }
      if (action === 'zoom-in') { DOM.st.zoom = Math.min(1.3, Math.round((DOM.st.zoom + 0.1) * 10) / 10); renderCanvas(); return; }
      if (action === 'zoom-out') { DOM.st.zoom = Math.max(0.6, Math.round((DOM.st.zoom - 0.1) * 10) / 10); renderCanvas(); return; }
      if (action === 'remove-product') { DOM.st.productImage = ''; DOM.st.productFile = ''; renderCanvas(); renderInspectorValues(); return; }
      if (action === 'remove-background') { DOM.st.backgroundImage = ''; DOM.st.backgroundFile = ''; renderCanvas(); renderInspectorValues(); return; }
    }
    var typeBtn = t.closest('[data-pop-type]');
    if (typeBtn) {
      DOM.st.type = typeBtn.getAttribute('data-pop-type');
      DOM.st._selected = null;
      renderAll();
      return;
    }
    var orientBtn = t.closest('[data-pop-orient]');
    if (orientBtn) { DOM.st.orientation = orientBtn.getAttribute('data-pop-orient'); DOM.st._selected = null; renderAll(); return; }
    var sizeBtn = t.closest('[data-pop-size]');
    if (sizeBtn) { DOM.st.size = sizeBtn.getAttribute('data-pop-size'); renderCanvas(); renderInspectorValues(); return; }
    var logoBtn = t.closest('[data-pop-logo]');
    if (logoBtn) { DOM.st.logoLanguage = logoBtn.getAttribute('data-pop-logo'); renderCanvas(); renderInspectorValues(); return; }
    var unitBtn = t.closest('[data-pop-typo-unit]');
    if (unitBtn) { DOM.st.typoUnit = unitBtn.getAttribute('data-pop-typo-unit') === 'pt' ? 'pt' : 'px'; renderTypography(); return; }
    var alignBtn = t.closest('[data-pop-align]');
    if (alignBtn) {
      var sel = selectedKey();
      if (!sel || sel === 'image' || sel === 'rule') return;
      itemLayout(DOM.st, sel).align = alignBtn.getAttribute('data-pop-align');
      renderCanvas();
      return;
    }
    var orderBtn = t.closest('[data-pop-order]');
    if (orderBtn) {
      var sk = selectedKey();
      if (!sk) return;
      var layout = DOM.st.layouts[DOM.st.type][DOM.st.orientation];
      var toFront = orderBtn.getAttribute('data-pop-order') === 'front';
      var keys = Object.keys(layout).sort(function (a, b) { return itemZ(DOM.st, a) - itemZ(DOM.st, b); }).filter(function (k) { return k !== sk; });
      if (toFront) keys.push(sk); else keys.unshift(sk);
      keys.forEach(function (k, idx) { layout[k].z = idx + 2; });
      renderCanvas();
      return;
    }
    var loadBtn = t.closest('[data-pop-load-tpl]');
    if (loadBtn) { loadTemplateRecord(loadBtn.getAttribute('data-pop-load-tpl')); return; }
    var delBtn = t.closest('[data-pop-delete-tpl]');
    if (delBtn) { deleteTemplateRecord(delBtn.getAttribute('data-pop-delete-tpl')); return; }
    var imgBtn = t.closest('[data-pop-img-action]');
    if (imgBtn) {
      var mode = imgBtn.getAttribute('data-pop-img-action');
      if (mode === 'crop') { DOM.st.imageCrop = !DOM.st.imageCrop; renderCanvas(); renderInspectorValues(); }
      return;
    }
    var itemEl = t.closest('[data-pop-item]');
    if (itemEl) {
      selectObject(itemEl.getAttribute('data-pop-item'));
      return;
    }
    /* 출력 미리보기 대화상자 버튼 */
    var dlg = DOM.root.querySelector('#pop-print-dialog');
    if (dlg && dlg.contains(t)) {
      var da = t.getAttribute('data-pop-dialog-action');
      if (da === 'close') { closeDialog(dlg); return; }
      if (da === 'print') { doPrint(DOM.printTile); return; }
    }
  }

  function selectObject(key) {
    if (!DOM) return;
    DOM.st._selected = key || null;
    renderCanvas();
  }

  function handleInput(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.hasAttribute('data-pop-field')) {
      var key = t.getAttribute('data-pop-field');
      DOM.st.fields[DOM.st.type][key] = t.value;
      renderCanvas();
      var focusItem = t.getAttribute('data-pop-focus-item');
      if (focusItem && DOM.st._selected !== focusItem) { DOM.st._selected = focusItem; renderObjectControls(); }
      return;
    }
    if (t.hasAttribute('data-pop-font-size')) {
      var fk = t.getAttribute('data-pop-font-size');
      var val = Number(t.value);
      if (!isFinite(val)) return;
      DOM.st.typography[DOM.st.type][fk].size = clampNum(fromDisplaySize(val, DOM.st.typoUnit || 'px'), 8, 72, 12);
      renderCanvas();
      return;
    }
    if (t.hasAttribute('data-pop-font-color')) {
      var ck = t.getAttribute('data-pop-font-color');
      var cv = String(t.value || '').toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(cv)) return;
      DOM.st.typography[DOM.st.type][ck].color = cv;
      var hex = DOM.root.querySelector('[data-pop-font-hex="' + ck + '"]');
      if (hex && hex !== t) hex.value = cv;
      renderCanvas();
      return;
    }
    if (t.hasAttribute('data-pop-font-hex')) {
      var hk = t.getAttribute('data-pop-font-hex');
      var hv = String(t.value || '').trim().toLowerCase();
      if (hv && hv.charAt(0) !== '#') hv = '#' + hv;
      if (!/^#[0-9a-f]{6}$/.test(hv)) return;
      DOM.st.typography[DOM.st.type][hk].color = hv;
      var picker = DOM.root.querySelector('[data-pop-font-color="' + hk + '"]');
      if (picker) picker.value = hv;
      renderCanvas();
      return;
    }
    if (t.hasAttribute('data-pop-range')) {
      var rk = t.getAttribute('data-pop-range');
      DOM.st[rk] = Number(t.value);
      var out = DOM.root.querySelector('[data-pop-out="' + rk + '"]');
      if (out) out.textContent = DOM.st[rk] + (rk === 'imageRotation' ? '°' : '%');
      renderCanvas();
      if (rk === 'imageCropX' || rk === 'imageCropY' || rk === 'imageScale' || rk === 'imageRotation') renderInspectorValues();
      return;
    }
    if (t.hasAttribute('data-pop-cat-search')) {
      DOM.catQuery = t.value;
      renderCatalogUi();
      return;
    }
    if (t.hasAttribute('data-pop-tpl-name')) {
      DOM.tplName = t.value;
      return;
    }
  }

  function handleChange(e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    if (t.hasAttribute('data-pop-upload')) {
      var which = t.getAttribute('data-pop-upload');
      var file = t.files && t.files[0];
      if (file) readImageFile(file, which);
      try { t.value = ''; } catch (e1) { /* ignore */ }
      return;
    }
    if (t.hasAttribute('data-pop-check')) {
      var ck = t.getAttribute('data-pop-check');
      if (ck === 'frame') DOM.st.frame = !!t.checked;
      else if (ck === 'guide') DOM.st.guide = !!t.checked;
      else if (ck === 'imageCrop') DOM.st.imageCrop = !!t.checked;
      else if (ck === 'imageShadow') DOM.st.imageShadow = !!t.checked;
      renderCanvas();
      renderInspectorValues();
      return;
    }
    if (t.hasAttribute('data-pop-cat-store')) { DOM.catStore = t.value; renderCatalogUi(); return; }
    if (t.hasAttribute('data-pop-cat-cat')) { DOM.catCategory = t.value; renderCatalogUi(); return; }
    if (t.hasAttribute('data-pop-cat-product')) { DOM.catSelectedId = t.value; applySelectedProduct(t.value); return; }
    if (t.hasAttribute('data-pop-object-select')) { selectObject(t.value || null); return; }
  }

  function handleKeydown(e) {
    var t = e.target;
    if (!t) return;
    /* 대지 포커스 시 화살표 이동 */
    var canvas = DOM.root.querySelector('[data-pop-canvas-widget]');
    if (DOM.st._selected && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      var inInput = t.tagName && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
      if (inInput) return;
      var dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      var item = findEl(t, 'data-pop-item');
      if (!item && t !== canvas && !(t.closest && t.closest('[data-pop-canvas-widget]'))) return;
      var pos = itemLayout(DOM.st, DOM.st._selected);
      if (pos.locked) return;
      if (e.preventDefault) e.preventDefault();
      var pixels = e.shiftKey ? 10 : 1;
      var el = DOM.root.querySelector('.pop-canvas [data-pop-item="' + DOM.st._selected + '"]');
      var host = DOM.root.querySelector('[data-pop-canvas-widget]');
      var rect = host && host.getBoundingClientRect ? host.getBoundingClientRect() : { width: 480, height: 680 };
      var w = rect.width || 480, h = rect.height || 680;
      var itemW = el && el.getBoundingClientRect ? (el.getBoundingClientRect().width / w * 100) : pos.w;
      var itemH = el && el.getBoundingClientRect ? (el.getBoundingClientRect().height / h * 100) : 10;
      pos.x = clampNum(pos.x + dir[0] * pixels / w * 100, 0, Math.max(0, 100 - itemW), pos.x);
      pos.y = clampNum(pos.y + dir[1] * pixels / h * 100, 0, Math.max(0, 100 - itemH), pos.y);
      if (el) { el.style.left = pos.x + '%'; el.style.top = pos.y + '%'; }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      var imgItem = t.closest ? t.closest('.movable-image') : null;
      if (imgItem) {
        e.preventDefault();
        selectObject('image');
        var input = DOM.root.querySelector('#pop-product-upload');
        if (input && input.click) input.click();
      }
    }
    if (e.key === 'Escape') {
      var dlg = DOM.root.querySelector('#pop-print-dialog');
      if (dlg && dlg.open) closeDialog(dlg);
    }
  }

  /* ----- 대지 드래그(포인터) · 우클릭 잠금 ----- */

  function applySelectionClasses() {
    if (!DOM || !DOM.root) return;
    var sel = DOM.st._selected || '';
    var items = DOM.root.querySelectorAll('.pop-canvas [data-pop-item]');
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle('is-selected', items[i].getAttribute('data-pop-item') === sel);
    }
  }

  function handlePointerDown(e) {
    if (!DOM) return;
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('[data-pop-img-action]')) return;
    var host = e.target && e.target.closest ? e.target.closest('[data-pop-canvas-widget]') : null;
    if (!host) return;
    var item = e.target.closest('[data-pop-item]');
    if (!item) { DOM.st._selected = null; applySelectionClasses(); renderObjectControls(); return; }
    var key = item.getAttribute('data-pop-item');
    /* 드래그 중에는 대지를 다시 그리지 않는다 — 선택 표시만 바로 바꾼다 */
    DOM.st._selected = key;
    applySelectionClasses();
    renderObjectControls();
    if (host.focus) { try { host.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    var pos = itemLayout(DOM.st, key);
    if (pos.locked) return;
    var rect = host.getBoundingClientRect();
    var itemRect = item.getBoundingClientRect();
    DOM.drag = {
      key: key, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
      x: pos.x, y: pos.y, width: itemRect.width / rect.width * 100, height: itemRect.height / rect.height * 100,
      rect: rect, host: host, item: item
    };
    try { item.setPointerCapture(e.pointerId); } catch (e1) { /* ignore */ }
    item.classList.add('dragging');
    if (e.preventDefault) e.preventDefault();
  }

  function handlePointerMove(e) {
    if (!DOM) return;
    var drag = DOM.drag;
    if (!drag || e.pointerId !== drag.pointerId) return;
    var pos = itemLayout(DOM.st, drag.key);
    var nx = drag.x + (e.clientX - drag.startX) / drag.rect.width * 100;
    var ny = drag.y + (e.clientY - drag.startY) / drag.rect.height * 100;
    nx = clampNum(nx, 0, Math.max(0, 100 - drag.width), drag.x);
    ny = clampNum(ny, 0, Math.max(0, 100 - drag.height), drag.y);
    var snapX = Math.abs((nx + drag.width / 2 - 50) * drag.rect.width / 100) <= 12;
    var snapY = Math.abs((ny + drag.height / 2 - 50) * drag.rect.height / 100) <= 12;
    pos.x = Math.round((snapX ? 50 - drag.width / 2 : nx) * 100) / 100;
    pos.y = Math.round((snapY ? 50 - drag.height / 2 : ny) * 100) / 100;
    drag.item.style.left = pos.x + '%';
    drag.item.style.top = pos.y + '%';
    var gx = drag.host.querySelector('.snap-guide-x');
    var gy = drag.host.querySelector('.snap-guide-y');
    if (gx) gx.classList.toggle('visible', snapX);
    if (gy) gy.classList.toggle('visible', snapY);
  }

  function handlePointerUp(e) {
    if (!DOM || !DOM.drag) return;
    var drag = DOM.drag;
    if (e && e.pointerId !== undefined && e.pointerId !== drag.pointerId) return;
    drag.item.classList.remove('dragging');
    var gx = drag.host.querySelector('.snap-guide-x');
    var gy = drag.host.querySelector('.snap-guide-y');
    if (gx) gx.classList.remove('visible');
    if (gy) gy.classList.remove('visible');
    DOM.drag = null;
  }

  function handleContextMenu(e) {
    if (!DOM) return;
    var item = e.target && e.target.closest ? e.target.closest('[data-pop-item]') : null;
    if (!item) return;
    e.preventDefault();
    var key = item.getAttribute('data-pop-item');
    var pos = itemLayout(DOM.st, key);
    pos.locked = !pos.locked;
    DOM.st._selected = key;
    renderCanvas();
    fireToast(pos.locked ? '위치를 잠갔습니다.' : '위치 잠금을 해제했습니다.');
  }

  /* ---------------- 이미지 업로드 (자동 리사이즈 Data URL) ---------------- */

  function readImageFile(file, which) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var dataUrl = String(reader.result || '');
      resizeImageDataUrl(dataUrl, MAX_IMAGE_SIDE).then(function (resized) {
        if (!DOM) return;
        if (which === 'background') { DOM.st.backgroundImage = resized; DOM.st.backgroundFile = file.name || '배경 이미지'; }
        else { DOM.st.productImage = resized; DOM.st.productFile = file.name || '제품 이미지'; }
        renderCanvas();
        renderInspectorValues();
        fireToast('이미지를 적용했습니다.');
      }).catch(function () {
        /* 리사이즈를 못 하면 원본 Data URL 그대로 적용 */
        if (!DOM) return;
        if (which === 'background') { DOM.st.backgroundImage = dataUrl; DOM.st.backgroundFile = file.name || '배경 이미지'; }
        else { DOM.st.productImage = dataUrl; DOM.st.productFile = file.name || '제품 이미지'; }
        renderCanvas();
        renderInspectorValues();
        fireToast('이미지를 적용했습니다.');
      });
    };
    reader.onerror = function () { fireToast('이미지를 읽지 못했습니다.', 'error'); };
    reader.readAsDataURL(file);
  }

  function resizeImageDataUrl(dataUrl, maxSide) {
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
            ctx.drawImage(img, 0, 0, tw, th);
            var isPng = /^data:image\/png/i.test(dataUrl);
            var out = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.86);
            resolve(out);
          } catch (e) { reject(e); }
        };
        img.onerror = function () { reject(new Error('이미지 형식을 읽지 못했습니다.')); };
        img.src = dataUrl;
      } catch (e) { reject(e); }
    });
  }

  /* ---------------- 템플릿 · 초기화 · JSON · 인쇄 ---------------- */

  function saveTemplate() {
    if (!DOM) return;
    var nameInput = DOM.root.querySelector('[data-pop-tpl-name]');
    var name = nameInput ? String(nameInput.value || '').trim() : DOM.tplName;
    var st = clone(DOM.st);
    delete st._selected;
    DOM.tpls = addTemplate(DOM.tpls, name, st, Date.now());
    if (!writeTemplates(DOM.tpls)) { fireToast('템플릿을 저장하지 못했습니다. (저장 공간 부족)', 'error'); return; }
    if (nameInput) nameInput.value = '';
    DOM.tplName = '';
    renderTemplateStore();
    fireToast('템플릿을 저장했습니다: ' + (name || (TEMPLATE_TYPE_LABEL[st.type] + ' ' + st.size)));
  }

  function loadTemplateRecord(id) {
    var rec = null;
    DOM.tpls.forEach(function (r) { if (r.id === id) rec = r; });
    if (!rec) return;
    var st = normalizeState(clone(rec.state));
    st._selected = null;
    DOM.st = st;
    renderAll();
    fireToast('템플릿을 불러왔습니다: ' + rec.name);
  }

  function deleteTemplateRecord(id) {
    var rec = null;
    DOM.tpls.forEach(function (r) { if (r.id === id) rec = r; });
    if (!rec) return;
    var ok = true;
    try { if (typeof window !== 'undefined' && typeof window.confirm === 'function') ok = window.confirm('"' + rec.name + '" 템플릿을 삭제할까요?'); } catch (e) { ok = true; }
    if (!ok) return;
    DOM.tpls = removeTemplate(DOM.tpls, id);
    writeTemplates(DOM.tpls);
    renderTemplateStore();
    fireToast('템플릿을 삭제했습니다.');
  }

  function resetState() {
    if (!DOM) return;
    var keepTpls = DOM.tpls;
    var st = initialState();
    st._selected = null;
    DOM.st = st;
    DOM.tpls = keepTpls;
    renderAll();
    fireToast('기본 템플릿으로 초기화했습니다.');
  }

  function downloadProjectJson() {
    if (!DOM) return;
    try {
      var st = clone(DOM.st);
      delete st._selected;
      var blob = new Blob([JSON.stringify(st, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'harehare-pop-' + st.type + '-' + st.size + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 400);
      fireToast('프로젝트 JSON을 저장했습니다.');
    } catch (e) {
      fireToast('프로젝트 JSON을 저장하지 못했습니다.', 'error');
    }
  }

  function dialogHtml(tile, plan, previewPagesHtml, meta) {
    return '<div class="dialog-head">' +
        '<div><span class="eyebrow">PRINT PREVIEW</span><h3>' + (tile ? 'A2 분할 출력 미리보기' : '출력 미리보기') + '</h3><p class="dialog-sub" data-pop-print-meta>' + esc(meta) + '</p></div>' +
        '<button type="button" class="icon-btn dialog-close" data-pop-dialog-action="close" aria-label="닫기">✕</button>' +
      '</div>' +
      '<div class="pop-print-preview' + (tile ? ' is-tile' : '') + '">' + previewPagesHtml + '</div>' +
      '<div class="dialog-actions">' +
        '<span class="pop-print-plan">' + (tile ? 'A2 원본 · A3 2장 · 가운데 겹침 5mm' : (plan.paperW + '×' + plan.paperH + 'mm · 실제 용지 비율')) + '</span>' +
        '<button type="button" class="btn btn-sm btn-ghost" data-pop-dialog-action="close">닫기</button>' +
        '<button type="button" class="btn btn-primary btn-sm" data-pop-dialog-action="print">인쇄하기</button>' +
      '</div>';
  }

  function openPrintDialog(tile) {
    if (!DOM) return;
    var dlg = DOM.root.querySelector('#pop-print-dialog');
    if (!dlg) return;
    DOM.printTile = !!tile;
    var st = clone(DOM.st);
    delete st._selected;
    if (tile) { st.size = 'A2'; }
    var plan = buildPrintPlan(tile ? normalizeState(Object.assign({}, st, { size: 'A2' })) : st, tile);
    var previewSt = normalizeState(st);
    previewSt._selected = null;
    var meta;
    var pagesHtml = '';
    var i;
    if (tile) {
      meta = 'A2 원본 · ' + (plan.orientation === 'portrait' ? '세로 ' : '가로 ') + plan.canvasW + '×' + plan.canvasH + 'mm · A3 2장 · 겹침 5mm';
      for (i = 1; i <= 2; i++) {
        pagesHtml += '<div class="pop-preview-tile"><div class="pop-preview-tile-label">A3 ' + i + '페이지</div><div class="pop-preview-canvas is-tile"><div class="pop-preview-inner">' + canvasHtml(previewSt, {}) + '</div></div></div>';
      }
    } else {
      meta = previewSt.size + ' · ' + (previewSt.orientation === 'landscape' ? '가로' : '세로') + ' · ' + plan.paperW + '×' + plan.paperH + 'mm · 인쇄 안전 영역 포함';
      pagesHtml = '<div class="pop-preview-canvas"><div class="pop-preview-inner">' + canvasHtml(previewSt, {}) + '</div></div>';
    }
    dlg.innerHTML = dialogHtml(tile, plan, pagesHtml, meta);
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); }
    else { dlg.setAttribute('open', ''); }
  }

  function closeDialog(dlg) {
    if (!dlg) return;
    if (dlg.open && typeof dlg.close === 'function') dlg.close();
    else dlg.removeAttribute('open');
  }

  function ensurePrintRoot() {
    var root = document.getElementById('pop-print-root');
    if (!root) {
      root = document.createElement('div');
      root.id = 'pop-print-root';
      root.className = 'pop-print-root';
      root.setAttribute('aria-hidden', 'true');
      document.body.appendChild(root);
    }
    return root;
  }

  function endPrintMode() {
    try {
      if (document.body && document.body.classList) document.body.classList.remove('pop-print-mode');
      var root = document.getElementById('pop-print-root');
      if (root && root.parentNode) root.parentNode.removeChild(root);
      var st = document.getElementById('pop-print-page-style');
      if (st && st.parentNode) st.parentNode.removeChild(st);
    } catch (e) { /* ignore */ }
  }

  function doPrint(tile) {
    if (!DOM) return;
    var st = clone(DOM.st);
    delete st._selected;
    if (tile) st.size = 'A2';
    var built = buildPrintRootHtml(st, !!tile);
    var root = ensurePrintRoot();
    root.innerHTML = built.html;
    var styleEl = document.getElementById('pop-print-page-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'pop-print-page-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = built.css;
    document.body.classList.add('pop-print-mode');
    var dlg = DOM.root.querySelector('#pop-print-dialog');
    if (dlg && dlg.open) closeDialog(dlg);
    try {
      window.print();
    } catch (e) {
      fireToast('이 환경에서는 인쇄할 수 없습니다.', 'error');
      endPrintMode();
      return;
    }
    /* window.print() 가 바로 끝나지 않는 브라우저도 있어 afterprint + 여유 정리 */
    setTimeout(function () { if (!document.body.classList.contains('pop-print-mode')) return; /* afterprint 대기 */ }, 600);
    setTimeout(endPrintMode, 60000);
  }

  /* ---------------- export ---------------- */

  WS.popStudio = {
    TEMPLATE_KEY: TEMPLATE_KEY,
    MAX_TEMPLATES: MAX_TEMPLATES,
    TEMPLATE_TYPES: TEMPLATE_TYPES,
    PAPER_SIZES: PAPER_SIZES,
    PAPER_MM: PAPER_MM,
    STORES: STORES,
    FIELD_DEFS: FIELD_DEFS,
    DEFAULT_LAYOUTS: DEFAULT_LAYOUTS,
    DEFAULT_TYPOGRAPHY: DEFAULT_TYPOGRAPHY,
    DEFAULT_FIELDS: DEFAULT_FIELDS,
    mount: mount,
    unmount: unmount,
    helpers: {
      initialState: initialState,
      normalizeState: normalizeState,
      clone: clone,
      clampNum: clampNum,
      itemLayout: itemLayout,
      itemZ: itemZ,
      objectAlign: objectAlign,
      placementStyle: placementStyle,
      fontStyle: fontStyle,
      paperDims: paperDims,
      toDisplaySize: toDisplaySize,
      fromDisplaySize: fromDisplaySize,
      formatWon: formatWon,
      buildCatalogProducts: buildCatalogProducts,
      filterCatalogProducts: filterCatalogProducts,
      catalogCategories: catalogCategories,
      resolveStorePrice: resolveStorePrice,
      fillFieldsFromProduct: fillFieldsFromProduct,
      normalizeTemplates: normalizeTemplates,
      addTemplate: addTemplate,
      removeTemplate: removeTemplate,
      readTemplates: readTemplates,
      writeTemplates: writeTemplates,
      buildPrintPlan: buildPrintPlan,
      buildPrintRootHtml: buildPrintRootHtml,
      canvasHtml: canvasHtml,
      logoMarkup: logoMarkup
    }
  };
})();
