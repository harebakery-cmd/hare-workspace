/*
 * HARE,HARE 업무 포털 — 설정 한 곳에 모으기
 * ------------------------------------------------------------
 * Firebase 공개 클라이언트 설정, 점포 6곳, 외부링크 4개, 사이드메뉴 구성을
 * 이 파일 하나에서만 관리합니다. (기존 1.28MB index.html에서 추출)
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};

  /* 현재 운영 중인 포털(main 브랜치 배포본) */
  var MAIN_PORTAL_URL = 'https://harebakery-cmd.github.io/hare-workspace/';

  /* Firebase 공개 클라이언트 설정 — 기존 index.html과 동일 (hare-workspace 프로젝트) */
  var FIREBASE_CONFIG = {
    apiKey: 'AIzaSyDpMBmbYQ8OIwgsCwmbpdSToI-3pBityDE',
    authDomain: 'hare-workspace.firebaseapp.com',
    databaseURL: 'https://hare-workspace-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'hare-workspace',
    storageBucket: 'hare-workspace.firebasestorage.app',
    messagingSenderId: '907758013964',
    appId: '1:907758013964:web:0113ca3a50c0ff5fa6a829'
  };

  /*
   * 최고관리자(hare01) — 기존 코드의 adminUid / adminEmail 매핑을 그대로 유지합니다.
   * hare01 로그인은 항상 이 Firebase 계정(이메일)으로 인증합니다.
   */
  var ADMIN = {
    id: 'hare01',
    uid: '2gGRDUrXlyNwMpw1xpLA3iH35Fd2',
    email: 'harebakery@gmail.com'
  };

  /*
   * 예약 아이디 — 가입 신청에서 사용할 수 없습니다.
   * hare02는 기존 포털에서 Firebase UID로 연결해 쓰던 관리자 아이디입니다.
   */
  var RESERVED_IDS = ['hare01', 'hare02'];

  /* 그 외 아이디의 내부 Firebase Auth 이메일 규칙: ${id}@hare-ws.internal */
  var ID_EMAIL_DOMAIN = 'hare-ws.internal';

  /* 기존 포털이 쓰던 Realtime Database 경로 (규칙 변경 없이 그대로 사용) */
  var PATHS = {
    shared: 'hareharePortal/shared',
    ticker: 'hareharePortal/shared/ticker',
    bulletin: 'hareharePortal/shared/bulletin',
    calendarEvents: 'hareharePortal/shared/calendarEvents',
    catalog: 'hareharePortal/shared/catalog',
    /* 원산지 선택값 실시간 동기화 — shared/catalog 공개 읽기/관리자 쓰기 규칙 아래 자식 노드 */
    catalogOriginSelection: 'hareharePortal/shared/catalog/originSelection',
    /* 재료·원산지 라벨 통합 저장소 — shared/catalog 아래 자식 노드 (규칙 재게시 불필요) */
    catalogIngredients: 'hareharePortal/shared/catalog/ingredients',
    /* AI 자동 판독 Worker URL 메타 — 관리자만 수정 (자동 write 0건) */
    catalogIngredientsMeta: 'hareharePortal/shared/catalog/ingredientsMeta',
    /* 쇼카드 점포 신청함 — shared/catalog 공개 읽기/관리자 쓰기 규칙 아래 자식 노드 (규칙 재게시 불필요 · 자동 write 0건) */
    catalogShowcardRequests: 'hareharePortal/shared/catalog/showcardRequests',
    /* 디자인 요청함(피오피·배너·케익 토퍼·라벨출력·기타) — shared/catalog 공개 읽기/관리자 쓰기 규칙 아래 자식 노드 (root-v14 · 규칙 재게시 불필요 · 자동 write 0건) */
    catalogDesignRequests: 'hareharePortal/shared/catalog/designRequests',
    /* 쇼카드 디자인·위치·프리셋 설정 — shared/catalog 공개 읽기/관리자 쓰기 규칙 아래 자식 노드 (root-v12 · 규칙 재게시 불필요 · 자동 write 0건) */
    catalogShowcardSettings: 'hareharePortal/shared/catalog/showcardSettings',
    /* 쇼카드 임시 저장함(자주 뽑는 묶음) — shared/catalog 공개 읽기/관리자 쓰기 규칙 아래 자식 노드 (root-v12 · 자동 write 0건) */
    catalogShowcardSaved: 'hareharePortal/shared/catalog/showcardSaved',
    /* 게시판별 열람 권한 — shared/catalog 공개 읽기/관리자 쓰기 규칙 아래 자식 노드 (규칙 재게시 불필요 · 자동 write 0건)
       구조: { [routeKey]: 'public' | 'staff' | 'manager' | 'admin' } */
    catalogBoardPermissions: 'hareharePortal/shared/catalog/boardPermissions',
    orders: 'hareharePortal/shared/orders',
    production: 'hareharePortal/shared/production',
    productionDiary: 'hareharePortal/shared/productionDiary',
    productionDiaryData: 'hareharePortal/shared/productionDiary/data',
    /* 포장실 경유 흐름 설정 실시간 동기화 — productionDiary 공개 읽기/쓰기 규칙 아래 */
    productionDiaryFlowSettings: 'hareharePortal/shared/productionDiary/flowSettings',
    productSubmissions: 'hareharePortal/shared/productSubmissions',
    productWorkflow: 'hareharePortal/shared/productWorkflow',
    /* 스케줄·사업장 마스터 — 실시간 Firebase 동기화 경로 (규칙 적용 완료: sites 공개 읽기/최고관리자 쓰기, schedules 승인 직원 읽기, scheduleOvertime 관리자 전용) */
    schedules: 'hareharePortal/shared/schedules',
    scheduleOvertime: 'hareharePortal/shared/scheduleOvertime',
    sites: 'hareharePortal/shared/sites',
    /* 직원 연락처 및 서류(점포별 사업자·통장·서류·담당자) — 실시간 Firebase 동기화 경로 (승인된 직원만 읽기) */
    storeContacts: 'hareharePortal/shared/storeContacts',
    identity: 'hareharePortal/identity',
    identityRequests: 'hareharePortal/identity/requests',
    identityProfiles: 'hareharePortal/identity/profiles'
  };

  /* 점포 6곳 — 기존 통합 카탈로그의 id/이름 그대로 */
  var STORES = [
    { id: 'dunsan', name: '둔산점' },
    { id: 'galleria', name: '갤러리아점' },
    { id: 'doan', name: '도안점' },
    { id: 'yuseong', name: '유성점' },
    { id: 'kundae', name: '건양대병원점' },
    { id: 'dungok', name: '둔곡점' }
  ];

  /*
   * 공장 4곳 — 실제 운영 생산일지 분류(catData 19개) 기준으로 파트를 연결합니다.
   *  · 도안/둔곡은 파트가 여러 개(도안 3 · 둔곡 6), 둔산/갤러리아는 1개(파트 구분 없음).
   *  · part.category 는 생산일지 분류 키와 같은 이름이며(예: 도안(빵,파이1)),
   *    새 공장·파트를 추가하면 '공장명(파트명)' 분류가 생산일지 분류 그리드에도 함께 표시됩니다.
   *  · 최고관리자(hare01)는 스케줄 허브의 `매장 · 공장 관리`에서 이름·파트·숨김을 바꿀 수 있고,
   *    실제 저장은 js/sites.js가 담당합니다 — Firebase 연결 시 hareharePortal/shared/sites 실시간 저장(최고관리자 전용),
   *    오프라인/테스트에서는 localStorage('hare-ws-sites-v2') 미리보기 저장.
   */
  var FACTORIES = [
    {
      id: 'factory-doan', name: '도안', kind: 'factory',
      parts: [
        { id: 'part-doan-bread-pie1', name: '빵,파이1', category: '도안(빵,파이1)' },
        { id: 'part-doan-bread-pie2', name: '빵,파이2', category: '도안(빵,파이2)' },
        { id: 'part-doan-cake', name: '케익', category: '도안(케익)' }
      ]
    },
    {
      id: 'factory-dunsan', name: '둔산', kind: 'factory',
      parts: [
        { id: 'part-dunsan-default', name: '둔산', category: '' }
      ]
    },
    {
      id: 'factory-galleria', name: '갤러리아', kind: 'factory',
      parts: [
        { id: 'part-galleria-default', name: '갤러리아', category: '' }
      ]
    },
    {
      id: 'factory-dungok', name: '둔곡', kind: 'factory',
      parts: [
        { id: 'part-dungok-bread-pie1', name: '빵,파이1', category: '둔곡(빵,파이1)' },
        { id: 'part-dungok-bread-pie2', name: '빵,파이2', category: '둔곡(빵,파이2)' },
        { id: 'part-dungok-cake', name: '케익', category: '둔곡(케익)' },
        { id: 'part-dungok-cookie-jam', name: '쿠키,쨈', category: '둔곡(쿠키,쨈)' },
        { id: 'part-dungok-dadae', name: '다대파트', category: '둔곡(다대파트)' },
        { id: 'part-dungok-gift-dadae', name: '선물용 및 다대', category: '둔곡(선물용 및 다대)' }
      ]
    }
  ];
  var SCHEDULE_TARGETS = STORES.map(function (store) {
    return { id: store.id, name: store.name, kind: 'store' };
  }).concat(FACTORIES);

  /* 외부링크 4개 — 모두 새 탭에서 엽니다 */
  var EXTERNAL_LINKS = [
    {
      id: 'membership-admin',
      no: '13-1',
      label: '하레하레 멤버십 관리자용',
      url: 'https://harehare-member.avionenpapier1.chatgpt.site/manage'
    },
    {
      id: 'allergen',
      no: '13-2',
      label: '알레르기 유발물질',
      url: 'https://harebakery-cmd.github.io/hare-allergen/'
    },
    {
      id: 'bread-store',
      no: '13-3',
      label: '빵 추가 - 매장',
      url: 'https://harebakery-cmd.github.io/bread-order/'
    },
    {
      id: 'bread-factory',
      no: '13-4',
      label: '빵 추가 - 공장',
      url: 'https://harebakery-cmd.github.io/bread-order-dp/'
    }
  ];

  /*
   * 기존 내장 앱 중 계속 연결해서 쓰는 외부 주소와 데이터베이스 주소.
   * 자세한 설명은 apps/README.md 참고.
   */
  /*
   * 별도 Firebase 프로젝트의 공개 클라이언트 설정(비밀키 없음).
   * - hare-order: 예전 내장 발주표 앱 프로젝트. main 포털 메뉴에서는 더 이상 열지 않고
   *   현재 발주표는 hare-workspace의 shared/catalog + shared/orders를 사용합니다.
   * - production-log-27c8f: 예전 생산일지 원본 저장소(REST 읽기 전용 폴백).
   */
  var EXTRA_FIREBASE = {
    hareOrder: {
      apiKey: 'AIzaSyCGzugccTwvFUcHzwumkPca0erVjXznKaA',
      authDomain: 'hare-order.firebaseapp.com',
      databaseURL: 'https://hare-order-default-rtdb.firebaseio.com',
      projectId: 'hare-order',
      storageBucket: 'hare-order.firebasestorage.app',
      messagingSenderId: '119764747020',
      appId: '1:119764747020:web:4b39a5f72c786b52e37f29'
    },
    productionLogLegacy: {
      databaseURL: 'https://production-log-27c8f-default-rtdb.asia-southeast1.firebasedatabase.app',
      dataUrl: 'https://production-log-27c8f-default-rtdb.asia-southeast1.firebasedatabase.app/data.json'
    }
  };

  var LEGACY_APPS = {
    order: {
      label: '제품 발주표 (예전 hare-order 앱)',
      url: 'https://harebakery-cmd.github.io/hare-order/',
      databaseURL: 'https://hare-order-default-rtdb.firebaseio.com',
      projectId: 'hare-order',
      note: '예전 별도 프로젝트 앱입니다. 운영 포털의 현재 발주표는 hare-workspace의 shared/catalog + shared/orders를 쓰며, 이 앱의 config/qty 데이터와는 별개입니다.'
    },
    newProduct: {
      label: '신제품 등록',
      url: 'https://harebakery-cmd.github.io/hare-new/',
      databaseURL: 'https://hare-allergen1-default-rtdb.asia-southeast1.firebasedatabase.app',
      projectId: 'hare-allergen1'
    },
    showcard: {
      label: '쇼카드 · 원산지(원라벨)',
      url: 'https://harebakery-cmd.github.io/showcard/',
      databaseURL: 'https://hare-allergen1-default-rtdb.asia-southeast1.firebasedatabase.app',
      projectId: 'hare-allergen1'
    },
    production: {
      label: '생산일지 (기존 내장 앱)',
      url: null,
      databaseURL: 'https://hare-workspace-default-rtdb.asia-southeast1.firebasedatabase.app',
      path: 'hareharePortal/shared/productionDiary/data'
    },
    productionLogLegacy: {
      label: '예전 생산일지 기록 (이관 원본)',
      url: 'https://production-log-27c8f-default-rtdb.asia-southeast1.firebasedatabase.app/data.json',
      databaseURL: 'https://production-log-27c8f-default-rtdb.asia-southeast1.firebasedatabase.app',
      dataPath: 'data'
    }
  };

  /*
   * 확정된 사이드메뉴 구성 · 순서
   * - view: 'dashboard' | 'notice' | 'calendar' | 'order' | 'production' | 'origin' | 'showcard' | 'recipe' | 'admin' | 'placeholder'
   * - hiddenInSidebar: true 인 항목은 라우팅/페이지 제목에는 쓰이지만 사이드메뉴에는 표시하지 않습니다(대시보드).
   * - 외부링크 그룹은 별도 collapsible 그룹으로 렌더링합니다.
   * - 관리자 그룹은 승인된 관리자(hare01 또는 role==='admin' && active===true)에게만 보입니다.
   */
  var MENU = [
    {
      group: '기본',
      items: [
        { id: 'dashboard', label: '대시보드', view: 'dashboard', hiddenInSidebar: true, description: '오늘의 발주·생산·원산지·공지·일정 요약을 한눈에 확인합니다.' },
        { id: 'notice', no: 1, label: '공지사항', view: 'notice' },
        { id: 'calendar', no: 2, label: '캘린더', view: 'calendar' }
      ]
    },
    {
      group: '발주 · 생산',
      items: [
        {
          id: 'order', no: 3, label: '제품 발주표(전지점)', view: 'order', mode: 'regular',
          description: '매장별 제품 발주 수량을 입력하고 전 지점 합계를 확인합니다.'
        },
        {
          id: 'dungok', no: 4, label: '제품 발주표(둔곡점, 단독)', view: 'order', mode: 'dungok',
          description: '둔곡점 자체 생산 수량만 따로 입력하고 확인합니다.'
        },
        {
          id: 'production', no: 7, label: '생산일지', view: 'production',
          description: '분류별 제품 생산·출고 수량을 일자별로 기록합니다.'
        }
      ]
    },
    {
      group: '제품 · 레시피',
      items: [
        {
          id: 'new-product', no: 5, label: '신제품 등록', view: 'new-product',
          description: '새 제품을 요청하고 최고관리자 확인 후 공통 제품 마스터에 반영합니다.'
        },
        {
          id: 'recipe', no: 6, label: '배합표', view: 'recipe',
          description: '제품별 배합 재료와 원가 계산표(단위 환산 · 오버헤드 · 목표 마진)를 관리합니다.'
        },
        {
          id: 'origin', no: 8, label: '원산지(원라벨 관리)', view: 'origin',
          description: '원산지 버전을 선택하고 이름표(원라벨) 문구를 확인 · 복사합니다.'
        },
        {
          id: 'showcard', no: 11, label: '쇼카드 및 POP 스튜디오', view: 'showcard',
          description: '제품 원산지 · 이름표(원라벨) · 쇼카드/POP 문구를 미리 보고 복사합니다.'
        },
        {
          id: 'cake', no: 12, label: '케이크 메뉴판', view: 'placeholder',
          placeholder: {
            status: 'planned',
            description: '케이크 메뉴판을 관리하고 출력합니다.',
            body: '새 뼈대에서 새로 만들 화면입니다. 아직 준비 중입니다.',
            source: '이관 예정'
          }
        }
      ]
    },
    {
      group: '인사 · 운영',
      items: [
        {
          id: 'schedule', no: 9, label: '스케줄', view: 'schedule',
          description: '점포·공장별 월간 근무·휴무표를 작성하고 제출합니다.'
        },
        {
          id: 'contacts', no: 10, label: '직원 연락처 및 서류', view: 'contacts',
          description: '점포 6곳의 사업자 · 통장 · 서류와 담당자 연락처를 확인하고, 담당자를 눌러 전화 · 문자 · 번호 복사를 합니다.'
        }
      ]
    },
    {
      group: '외부링크',
      collapsible: true,
      externalLinks: EXTERNAL_LINKS
    },
    {
      group: '관리자',
      adminOnly: true,
      items: [
        { id: 'admin-board', label: '게시판 관리', view: 'admin', adminOnly: true }
      ]
    }
  ];

  /* 메뉴 id → 항목 빠른 조회용 맵 */
  var MENU_ITEMS = {};
  MENU.forEach(function (group) {
    (group.items || []).forEach(function (item) { MENU_ITEMS[item.id] = item; });
  });

  WS.config = {
    version: 'skeleton-1',
    mainPortalUrl: MAIN_PORTAL_URL,
    firebase: FIREBASE_CONFIG,
    admin: ADMIN,
    reservedIds: RESERVED_IDS,
    idEmailDomain: ID_EMAIL_DOMAIN,
    paths: PATHS,
    stores: STORES,
    factories: FACTORIES,
    scheduleTargets: SCHEDULE_TARGETS,
    externalLinks: EXTERNAL_LINKS,
    extraFirebase: EXTRA_FIREBASE,
    legacyApps: LEGACY_APPS,
    menu: MENU,
    menuItems: MENU_ITEMS,
    defaultRoute: 'dashboard'
  };
})();
