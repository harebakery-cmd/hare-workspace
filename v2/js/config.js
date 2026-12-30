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
    orders: 'hareharePortal/shared/orders',
    production: 'hareharePortal/shared/production',
    productionDiary: 'hareharePortal/shared/productionDiary',
    productionDiaryData: 'hareharePortal/shared/productionDiary/data',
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
   * - view: 'notice' | 'calendar' | 'admin' | 'placeholder'
   * - 외부링크 그룹은 별도 collapsible 그룹으로 렌더링합니다.
   * - 관리자 그룹은 승인된 관리자(hare01 또는 role==='admin' && active===true)에게만 보입니다.
   */
  var MENU = [
    {
      group: '기본',
      items: [
        { id: 'notice', no: 1, label: '공지사항', view: 'notice' },
        { id: 'calendar', no: 2, label: '일정표(월캘린더)', view: 'calendar' }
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
          id: 'new-product', no: 5, label: '신제품 등록', view: 'placeholder', externalApp: true,
          placeholder: {
            status: 'external',
            description: '새 제품 정보를 등록하고 알레르기 · 원산지 자료를 관리합니다.',
            body: '기존 신제품 등록 앱(hare-new)으로 바로 연결합니다.',
            url: 'https://harebakery-cmd.github.io/hare-new/',
            urlLabel: '신제품 등록 앱 열기',
            source: '기존 신제품 앱 · Firebase 프로젝트 hare-allergen1'
          }
        },
        {
          id: 'recipe', no: 6, label: '배합표', view: 'placeholder',
          placeholder: {
            status: 'planned',
            description: '제품별 배합과 원가 계산표를 관리합니다.',
            body: '새 뼈대의 4-테이블 마스터 구조(products · ingredients · recipes · storeRules)로 이관할 첫 번째 후보입니다. 아직 이관 전이며, 현재 운영 포털(main)에서 계속 사용할 수 있습니다.',
            source: '기존 내장 배합표 · 다음 단계 이관 대상'
          }
        },
        {
          id: 'origin', no: 8, label: '원산지(원라벨 관리)', view: 'placeholder', externalApp: true,
          placeholder: {
            status: 'external',
            description: '제품 원산지를 확인하고 원산지 라벨(원라벨)을 출력합니다.',
            body: '기존 쇼카드 앱을 열고 상단의 원산지(원라벨) 탭에서 사용합니다. 원산지 · 알레르기 원본 데이터는 hare-allergen1 프로젝트에 있습니다.',
            url: 'https://harebakery-cmd.github.io/showcard/',
            urlLabel: '쇼카드 앱 열기 (원산지 탭)',
            source: '기존 쇼카드 앱 · Firebase 프로젝트 hare-allergen1'
          }
        },
        {
          id: 'showcard', no: 11, label: '쇼카드 및 POP 스튜디오', view: 'placeholder', externalApp: true,
          placeholder: {
            status: 'external',
            description: '매장 쇼카드와 POP를 만들고 출력합니다.',
            body: '기존 쇼카드 앱(showcard)으로 바로 연결합니다.',
            url: 'https://harebakery-cmd.github.io/showcard/',
            urlLabel: '쇼카드 및 POP 앱 열기',
            source: '기존 쇼카드 앱 · Firebase 프로젝트 hare-allergen1'
          }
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
          id: 'schedule', no: 9, label: '스케줄', view: 'placeholder',
          placeholder: {
            status: 'planned',
            description: '직원 근무 스케줄을 관리합니다.',
            body: '기존 포털에서도 연결된 스케줄 데이터가 없는 준비 단계 화면이었습니다. 스케줄 데이터 구조는 다음 단계에서 설계합니다.',
            source: '이관 예정'
          }
        },
        {
          id: 'contacts', no: 10, label: '직원 연락처 및 서류', view: 'placeholder',
          placeholder: {
            status: 'planned',
            description: '직원 연락처와 사내 서류를 확인합니다.',
            body: '기존 포털에서도 안내 화면만 있던 메뉴입니다. 연락처 · 서류 보관 구조는 다음 단계에서 설계합니다.',
            source: '이관 예정'
          }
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
    externalLinks: EXTERNAL_LINKS,
    extraFirebase: EXTRA_FIREBASE,
    legacyApps: LEGACY_APPS,
    menu: MENU,
    menuItems: MENU_ITEMS,
    defaultRoute: 'notice'
  };
})();
