# 하레 WS — clean-skeleton 뼈대 안내

`main` 브랜치는 **건드리지 않았습니다.** 이 문서는 별도 브랜치 `clean-skeleton`에 새로 만든 가벼운 뼈대를 설명합니다.
기존 운영 사이트(`main` → https://harebakery-cmd.github.io/hare-workspace/)는 그대로 유지됩니다.

## 1. 폴더 구조

```
hare-workspace/  (branch: clean-skeleton)
├── index.html                 가벼운 앱 셸 (약 8.7KB) · PWA 메타 · 로그인/가입 신청 대화상자
├── css/
│   └── theme.css              화이트/다크 모던 대시보드 테마 (#f7f8fa · #ffffff · #e5e8eb · #7c583c · system/light/dark)
├── js/
│   ├── config.js              Firebase 설정(+hare-order·예전 생산일지 공개 설정) · 점포 6곳 · 경로 · 메뉴 구성 (한 곳)
│   ├── util.js                HTML 이스케이프 · 한국시간 날짜 · 토스트
│   ├── store.js               Firebase RTDB 래퍼 · 공지/일정/전달사항 · 회원 신청/프로필
│   │                          · products/ingredients/recipes/storeRules 4-테이블 마스터 구조 헬퍼
│   ├── products.js            단일 제품 마스터 조회 레이어 (제품명·별칭·정규화명 → 가격·원산지·분류·지점)
│   ├── auth.js                아이디 ↔ 내부 이메일 변환 · 로그인 · 가입 신청 · 로그아웃 · 권한 구독 · 승인
│   ├── app.js                 해시 라우터 · 사이드메뉴 렌더링 · 로그인 영역 · 3단 테마 · 사이드바 드로어(기본 닫힘)
│   └── views/
│       ├── notice.js          공지사항 (hareharePortal/shared/bulletin)
│       ├── calendar.js        캘린더 · 월캘린더 (hareharePortal/shared/calendarEvents)
│       ├── order.js           제품 발주표(전지점·둔곡점 단독) (shared/catalog + shared/orders)
│       ├── production.js      생산일지 (shared/productionDiary/data, 비어 있으면 예전 production-log 원본 읽기 전용)
│       ├── dashboard.js       대시보드 (기본 첫 화면) — 오늘의 발주·생산·원산지·공지·일정 요약 (읽기 전용)
│       ├── admin.js           게시판 관리 (관리자 전용) · 회원 가입 승인 · 게시판 설정 탭
│       ├── origin.js          원산지(원라벨 관리) — 다중 원산지 35 선택 · 전체 제품 464 원산지/이름표 문구 확인·복사
│       ├── showcard.js        쇼카드 및 POP 스튜디오 — 제품 검색 · 원산지 전환 · 원라벨/쇼카드 문구 미리보기
│       ├── recipe.js          배합표 — 제품별 재료·단가·단위 환산·오버헤드·목표 마진 원가 계산 (shared/catalog 제품 레코드)
│       ├── new-product.js     신제품 등록 — 공개 등록 요청 → 최고관리자 확인·확정/반려 · 최근 3일 신제품 · 3칸 약칭 제품 수정 (shared/catalog + shared/productSubmissions)
│       ├── schedule.js        스케줄 — 점포·공장 선택 허브 → 월간 캘린더(기본 · 초심플 엑셀 스타일 · 날짜 칸 클릭 = 그날 스케줄 입력 모달 · 누적 휴무 윗첨자) | 전체 표(매트릭스 입력 오/미/마/포 · 휴/연/반/결) | 연장근무 관리(매장·공장 관리자 전용) · CSV/인쇄/제출 (localStorage 미리보기, Firebase 이관 어댑터 분리)
│       ├── contacts.js        직원 연락처 및 서류 — 7탭(매장 6곳+사무실) 담당자 최상단(구분/직급 배지·보기 토글) · 사업자/통장(팩스·이메일)/서류 · 통합 + 등록 모달 · 원클릭 연락(전화·문자·복사) (localStorage 미리보기, 관리자 전용 편집)
│       └── placeholder.js     아직 이관 전인 메뉴의 깔끔한 준비 화면 + 기존 외부 앱 연결
├── data/
│   └── product-name-audit.md  발주표 ↔ 생산일지 제품명 불일치 점검 리포트 (읽기 전용 분석 결과)
├── apps/
│   └── README.md              기존 내장 앱 · 외부 앱/DB 주소 · 메뉴별 연결 상태 문서
├── manifest.webmanifest       (기존 그대로 유지 — 하레 WS PWA)
├── sw.js                      (기존 그대로 유지 — network-first, same-origin)
├── icons/                     (기존 그대로 유지 — 192/512/apple-touch-icon)
├── FIREBASE-IDENTITY-RULES.md (기존 규칙 문서 — 그대로 유지)
└── PRODUCT_IDENTITY.md        (제품 ID · 원산지 설계 문서 — 그대로 유지)
```

### 기존 1.28MB `index.html` 대비 달라진 점

| 항목 | `main` (기존) | `clean-skeleton` (새 뼈대) |
| --- | --- | --- |
| `index.html` 크기 | 1,283,655 bytes (1.28MB) | **8,921 bytes (8.7KB)** — 약 99.3% 감소 |
| 구조 | HTML/CSS/JS/앱 4개/카탈로그 551개 제품이 한 파일에 내장 | 셸은 마크업만, 스타일은 `css/`, 로직은 `js/` |
| 내장 앱 4개 (`order`·`new`·`showcard`·`production`) | `index.html` 안에 HTML 통째로 내장(약 568KB) | 내장하지 않음 → 외부 앱 URL 연결 또는 준비 화면 (`apps/README.md`) |
| 제품 카탈로그 551개 | `index.html` 안에 JSON 내장 | 새 뼈대에서 제거 (데이터는 Firebase `shared/catalog`·`main`에 그대로) |
| 레거시 보조 파일 | `dashboard-enhancements.js/.css`, `legacy-master.js`, `portal-design.js`, `test-product-approval.cjs` | `clean-skeleton`에서는 제거 (전부 `main` 브랜치와 git 히스토리에 그대로 남아 있음) |
| 로그인 | 아이디 입력(또는 이메일) + hare01/ hare02 특수 처리 + 브라우저 로컬 계정 혼합 | **아이디 + 비밀번호 전용 Firebase 로그인** · 가입 신청 탭 · 승인 대기 안내 |
| 사이드메뉴 | 평면 목록 + 자료/관리/외부 링크 혼재 | 확정된 6개 그룹 · 정해진 순서 · 관리자 전용 그룹은 승인된 관리자에게만 노출 |
| PWA | manifest · sw.js · 아이콘 | **동일하게 유지** (메타 태그 · 아이콘 · 서비스워커 등록 그대로) |

> `main` 브랜치의 기존 파일을 지우거나 바꾸지 않았습니다. `clean-skeleton` 브랜치에서만 레거시 파일을 정리했습니다.

## 2. 확정 사이드메뉴 구성 · 순서

`js/config.js`의 `menu` 배열이 유일한 기준입니다.

| 번호 | 그룹 | 메뉴 | id | 새 뼈대 화면 |
| --- | --- | --- | --- | --- |
| — | (사이드메뉴 미노출) | **대시보드** | `dashboard` | 새 화면 (**기본 첫 화면**) — 2열 대칭 그리드: 1줄 캘린더|공지사항, 2줄 오늘의 발주 요약(전체 폭 · 매장 6곳 미니 카드), 3줄 생산일지 요약|원산지 현황 (모바일 1열: 캘린더 → 공지사항 → 오늘의 발주 요약 → 생산일지 요약 → 원산지 현황) · 읽기 전용 |
| 1 | 기본 | 공지사항 | `notice` | 새 화면 (실제 동작 · `shared/bulletin`) |
| 2 | 기본 | 캘린더 | `calendar` | 새 화면 (실제 동작 · `shared/calendarEvents`) |
| 3 | 발주 · 생산 | 제품 발주표(전지점) | `order` | 새 화면 (실제 동작 · `shared/catalog` + `shared/orders`) · `#/order?store=dunsan` 매장 바로 진입 |
| 4 | 발주 · 생산 | 제품 발주표(둔곡점, 단독) | `dungok` | 새 화면 (실제 동작 · `order.js`의 dungok 모드, 같은 `shared/orders`에서 지점만 dungok 필터) |
| 7 | 발주 · 생산 | 생산일지 | `production` | 새 화면 (실제 동작 · `shared/productionDiary/data`, 비어 있으면 예전 `production-log-27c8f` 원본 표시) |
| 5 | 제품 · 레시피 | 신제품 등록 | `new-product` | 새 화면 (실제 동작 · 공개 등록 요청 → 최고관리자 확인/확정/반려 · 최근 3일 신제품 · 3칸 약칭 제품 수정 · `shared/catalog` + `shared/productSubmissions`) |
| 6 | 제품 · 레시피 | 배합표 | `recipe` | 새 화면 (실제 동작 · `shared/catalog` 제품의 `배합표`·`배합표설정`·`recipeUpdatedAt` · 제품 마스터 검색 연동 · 미리보기/인쇄 · JSON/CSV 내보내기) |
| 8 | 제품 · 레시피 | 원산지(원라벨 관리) | `origin` | 새 화면 (다중 원산지 선택 35 · 전체 제품 원산지 464 · 이름표 문구 복사 · 선택 내역 JSON) |
| 11 | 제품 · 레시피 | 쇼카드 및 POP 스튜디오 | `showcard` | 새 화면 (제품 검색 · 원산지 전환 · 이름표/쇼카드 문구 미리보기·복사 · 쇼카드 앱 열기) |
| 12 | 제품 · 레시피 | 케이크 메뉴판 | `cake` | 준비 화면 (이관 예정) |
| 9 | 인사 · 운영 | 스케줄 | `schedule` | 새 화면 (실제 동작 · 점포·공장 선택 허브 → 월간 캘린더(기본) | 전체 표 | 연장근무 관리 · 날짜 칸 클릭 그날 스케줄 입력 모달 · 근무조(오/미/마/포) · 월 기준 휴무 · CSV/인쇄/제출 · `localStorage` 미리보기 저장) |
| 10 | 인사 · 운영 | 직원 연락처 및 서류 | `contacts` | 새 화면 (실제 동작 · 7탭(매장 6곳+사무실) · 담당자 연락처 최상단 + 구분(매장/공장/…)/직급 배지 · 매장·구분별 ↔ 전체 직급순 토글 · 사업자/통장·서류 · 통합 `+ 등록` 모달(담당자 추가/사업자·통장·기본 수정/서류 추가) · 담당자 클릭 → 전화/문자/번호 복사 팝업 · 전체 검색 · 관리자 전용 편집·CSV · `localStorage` 미리보기) |
| 13-1 | 외부링크 | 하레하레 멤버십 관리자용 | — | 새 탭 열기 |
| 13-2 | 외부링크 | 알레르기 유발물질 | — | 새 탭 열기 |
| 13-3 | 외부링크 | 빵 추가 - 매장 | — | 새 탭 열기 |
| 13-4 | 외부링크 | 빵 추가 - 공장 | — | 새 탭 열기 |
| — | 관리자 | 게시판 관리 | `admin-board` | 관리자 전용 · 회원 가입 승인 · 게시판 설정 탭 |

- **외부링크** 그룹은 접이식(`<details>`) 그룹이고 모든 링크는 `target="_blank" rel="noopener noreferrer"`로 새 탭에서 엽니다.
- **관리자** 그룹(게시판 관리)은 `hare01`(최고관리자)이거나 `role === 'admin' && active === true`인 승인된 관리자에게만 보입니다.
- **대시보드**는 `hiddenInSidebar: true`라서 사이드메뉴에는 보이지 않지만 기본 첫 화면(`defaultRoute: 'dashboard'`)이고, 상단 헤더 왼쪽(☰ 오른쪽)의 브랜드 로고(`H` 마크 + `HARE,HARE WORKSPACE`, `<a href="#/dashboard">`)를 누르면 언제든 대시보드로 이동합니다(사이드바 드로어는 자동 닫힘). 따라서 사이드메뉴 `기본` 그룹은 `공지사항` → `캘린더` 순서로 시작합니다.
- **앱 셸(2026-12-30 개편)**: 모든 화면 폭에서 상단 헤더 왼쪽이 `[☰] [H HARE,HARE WORKSPACE] [현재 페이지명]` 한 줄 배치입니다. 사이드바는 데스크톱·모바일 모두 **기본 닫힘 드로어**로, `☰` 클릭 시 왼쪽에서 슬라이드해 열리고 배경(scrim) 클릭 · 메뉴 선택 · `Esc` · 사이드바 내부 `✕` 버튼 · 브랜드 로고(`H`, 사이드바 안) 클릭 시 닫힙니다. 사이드메뉴 항목 앞 아이콘은 모두 은은한 `•` 도트(활성/hover 시 포인트 컬러)로 통일하고 외부링크만 우측에 은은한 `↗`를 둡니다.
- 라우트는 해시 방식입니다: `#/dashboard`(빈 해시·`#/`도 대시보드), `#/notice`, `#/calendar`, `#/order`, `#/order?store=dunsan`, `#/dungok?store=dungok`, `#/origin`, `#/showcard`, `#/admin-board` …

## 3. 아이디 + 비밀번호 간편 로그인 동작 원리

직원 UI에는 **이메일 입력 칸이 없습니다.** 로그인 탭은 `아이디 · 비밀번호`, 가입 신청 탭은 `아이디 · 비밀번호 · 이름 · 부서/소속 · 직급`만 받습니다.

### 내부 이메일 변환 규칙 (`js/auth.js` → `toInternalEmail`)

```
hare01            → harebakery@gmail.com     (기존 adminEmail 매핑 그대로 유지 · UID 2gGRDUrXlyNwMpw1xpLA3iH35Fd2)
그 외 모든 아이디  → ${id.trim().toLowerCase()}@hare-ws.internal
```

- 기존 `index.html`의 `adminUid = "2gGRDUrXlyNwMpw1xpLA3iH35Fd2"`, `adminEmail = "harebakery@gmail.com"`을 그대로 추출해 사용합니다.
- 기존 `hare02`(Firebase UID `RCzMyMkfCeMTfRqbBJtWw2wAecm2`로 연결하던 관리자)는 예약 아이디로 막아 두었습니다. 이메일을 아이디로 입력하는 기존 방식은 새 UI에서 지원하지 않습니다(필요하면 `js/config.js`에 매핑을 추가).
- 아이디 규칙은 `FIREBASE-IDENTITY-RULES.md`와 동일합니다: `^[-_a-zA-Z0-9]{3,32}$`, `hare01` 불가.

### 로그인 흐름

1. `signInWithEmailAndPassword(toInternalEmail(아이디), 비밀번호)`
2. `hare01`이면 UID가 `ADMIN.uid`인지 확인 → 최고관리자(`role: 'super'`, `isRoot: true`)
3. 그 외 계정은 `hareharePortal/identity/profiles/{uid}`를 읽어 **`active === true`** 인지 확인
   - 활성 → 로그인 완료, `profiles/{uid}` 실시간 구독(권한 변경·사용 중지 즉시 반영)
   - 프로필 없음 → `hareharePortal/identity/requests/{uid}` 확인
     - `status === 'pending'` → "승인 대기 중인 계정입니다. 최고관리자(hare01) 승인 후 로그인할 수 있습니다." 안내 후 로그아웃
     - 그 외 → "이용할 수 없는 계정입니다. 최고관리자(hare01)에게 문의해 주세요." 안내 후 로그아웃
4. 비밀번호 재설정 이메일은 보내지 않고, 화면에 **"비밀번호를 잊어버리신 경우 최고관리자(hare01)에게 초기화를 요청해 주세요."** 문구를 표시합니다.

### 가입 신청 흐름

1. 입력값 검증 (아이디 규칙 · 비밀번호 6자 이상 · 이름 1~60자 · 부서/소속 1~40자 · 직급 1~30자)
2. `createUserWithEmailAndPassword(toInternalEmail(아이디), 비밀번호)`
3. **가입 성공 즉시** `hareharePortal/identity/requests/{uid}`에 아래 **7개 필드만** 저장합니다. (규칙의 `.validate`와 정확히 같은 필드)

```json
{
  "id": "사용자가 입력한 아이디",
  "name": "이름",
  "department": "부서/소속",
  "jobTitle": "직급",
  "email": "내부 변환된 이메일 (auth.token.email 과 동일)",
  "status": "pending",
  "createdAt": 1799999999999
}
```

4. 저장 후 즉시 로그아웃하고 "가입 신청이 완료되었습니다. 최고관리자(hare01) 승인 후 로그인할 수 있습니다." 안내.

### 관리자 승인 흐름 (`게시판 관리` → `회원 가입 승인`)

- **최고관리자(hare01)만** `requests` 전체 읽기 · `profiles` 쓰기 권한이 있습니다(규칙상 root 전용). 그래서 승인 탭의 실제 동작 및 `requests`/`profiles` 목록 구독은 `hare01`일 때만 켜지고, 다른 관리자에게는 "최고관리자(hare01)만 할 수 있습니다" 안내가 표시됩니다.
- 승인: `profiles/{uid}` 생성(`id, name, department, jobTitle, email, role, active:true, screenPermissions:[], approvedAt`) → `requests/{uid}` **삭제**
  - 현재 규칙의 `requests/{uid}/.validate`는 `status === 'pending'`만 허용하므로 상태 필드를 `approved`로 바꿀 수 없습니다. 그래서 기존 포털과 동일하게 신청 문서를 삭제해 승인 대기 목록에서 정리합니다. (상태 이력이 필요하면 아래 4장의 선택 규칙 diff 참고)
- 거절: `requests/{uid}` 삭제
- 승인된 계정 목록: `profiles` 실시간 목록에서 `사용 중지 / 다시 사용`(`profiles/{uid}/active` 토글)

## 4. `FIREBASE-IDENTITY-RULES.md` 호환 체크리스트

| 규칙 (FIREBASE-IDENTITY-RULES.md) | 새 뼈대 코드 대응 | 상태 |
| --- | --- | --- |
| `identity/requests/$uid .write`: 본인 + `!data.exists()` + `status === 'pending'` + `email === auth.token.email` | 가입 신청에서 `set()` 1회, 정확히 7개 필드, `status:'pending'`, 내부 변환 이메일 그대로 저장 | ✅ 준수 |
| `identity/requests/$uid .validate`: `id` `^[-_a-zA-Z0-9]{3,32}$` · `hare01` 불가 · 이름/부서/직급 길이 제한 | 클라이언트 `validateNewId`·`signUp`이 같은 정규식/길이로 사전 검증 | ✅ 준수 |
| `identity/requests/$uid .read`: 본인만 | 승인 대기 로그인 확인 시 `requests/{uid}` 1회 읽기 | ✅ 준수 |
| `identity/requests .read`: 최고관리자 UID만 | 승인 탭 구독은 `isRoot(hare01)`일 때만 시작 | ✅ 준수 |
| `identity/profiles/$uid .read`: 본인만 | 로그인 직후 · 새로고침 시 `profiles/{uid}` 읽기 | ✅ 준수 |
| `identity/profiles .read`: 최고관리자 UID만 | 승인된 계정 목록 구독은 `hare01`일 때만 | ✅ 준수 |
| `identity/profiles .write`: 최고관리자 UID만 | `approveRequest`, `setProfileActive` 모두 `isRoot` 확인 후에만 호출 | ✅ 준수 |
| `identity/requests/$uid` 삭제 | root가 승인/거절 시 `remove()` (삭제에는 `.validate` 미적용) | ✅ 준수 |
| `shared/bulletin` read/write true | 공지사항 읽기/쓰기. 로그인 계정만 작성, 수정·삭제는 관리자(`admin`/`super`) 또는 작성자 (기존 포털과 동일한 UI 규칙) | ✅ 준수 (규칙 변경 없음) |
| `shared/calendarEvents` read true · write 최고관리자 | 캘린더 읽기. 일정 등록·수정·삭제 버튼은 `hare01`에게만 표시 | ✅ 준수 |
| `shared/ticker` read true · write 최고관리자 | 공지사항 상단에 전달사항 읽기 전용 표시 (관리는 아직 미이관) | ✅ 준수 |
| `shared/catalog` | 발주표·생산일지가 제품 마스터로 읽고, 관리자 품목 관리에서 바뀐 제품 필드만 최소 patch 로 씀 (규칙 `.write: true`, 앱에서 관리자만 허용) | ✅ 준수 (규칙 변경 없음) |
| `shared/orders` | 발주표 저장: `shared/orders/{date}/{storeId}/{pushKey}`에 **새 레코드만 push** + set. `savedAt`(문자열≤40자) · `rows`(양의 정수 수량, 최소 1개 키) · `store` 6곳 중 하나 · `date` YYYY-MM-DD 조건을 그대로 충족 | ✅ 준수 (규칙 변경 없음) |
| `shared/production` | 현재 새 생산일지 화면에서는 사용하지 않음 (통합 포털의 옛 단위 생산 기록 경로) | — |
| `shared/productionDiary` | 생산일지 읽기/저장: `data/inputData/{date}`, `data/memos/{date}`, `data/records`, `data/savedDays`, `data/unlockedDates/{date}`. 규칙 `.read: true` / `.write: true` | ✅ 준수 (규칙 변경 없음) |

**현재 규칙 그대로 추가 변경 없이 동작합니다.** 참고용 선택 diff 2가지:

### (선택 A) 승인/거절 상태 이력을 남기고 싶을 때 — `requests/$uid/.validate`

현재는 `status === 'pending'`만 허용해 삭제만 가능합니다. 이력을 남기려면 아래처럼 root가 `approved`/`rejected`로 바꾸는 것만 허용하세요.

```json
".validate": "newData.hasChildren(['id','name','department','jobTitle','email','status','createdAt']) && newData.child('id').isString() && newData.child('id').val().matches(/^[-_a-zA-Z0-9]{3,32}$/) && newData.child('id').val() !== 'hare01' && newData.child('name').isString() && newData.child('name').val().length > 0 && newData.child('name').val().length <= 60 && newData.child('department').isString() && newData.child('department').val().length > 0 && newData.child('department').val().length <= 40 && newData.child('jobTitle').isString() && newData.child('jobTitle').val().length > 0 && newData.child('jobTitle').val().length <= 30 && newData.child('email').isString() && newData.child('email').val().length <= 254 && (newData.child('status').val() === 'pending' || (auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2' && (newData.child('status').val() === 'approved' || newData.child('status').val() === 'rejected'))) && newData.child('createdAt').isNumber()"
```

> `$other: { ".validate": false }` 는 그대로 두면 `approvedAt` 같은 새 필드는 저장할 수 없습니다. 그대로 두고 `status`만 바꾸는 방식입니다.

### (선택 B) 다음 단계에서 4-테이블 마스터를 Firebase에 저장할 때 — `rules.hareharePortal` 아래에 추가

```json
"master": {
  ".read": true,
  ".write": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'",
  "products": {},
  "ingredients": {},
  "recipes": {},
  "storeRules": {}
}
```

새 뼈대의 `js/store.js`는 `products / ingredients / recipes / storeRules` 4-테이블의 정규화·빈 구조·원산지 이력 조회(`latestOrigin`) 헬퍼까지 준비해 두었고, 아직 Firebase 경로에는 연결하지 않았습니다(규칙에 해당 경로가 없기 때문). 이관 시 `hareharePortal/master` (또는 `shared/master`)로 연결하면 됩니다.

## 5. 진행 현황 · 다음 단계 (하나씩 이관하기)

**완료(2026-12-30)**
- ✅ **대시보드(기본 첫 화면)** — `js/views/dashboard.js` (발주·생산·원산지·공지·일정 요약, 읽기 전용)
- ✅ **제품 발주표(전지점)** — `js/views/order.js` (regular 모드)
- ✅ **제품 발주표(둔곡점, 단독)** — 같은 `js/views/order.js` (dungok 모드)
- ✅ **생산일지** — `js/views/production.js` (핵심 입력·합계·저장·기록·잠금 해제)
- ✅ **원산지(원라벨 관리)** — `js/views/origin.js` (다중 원산지 35 선택 · 전체 제품 464 원산지/이름표 문구 · localStorage 미리보기 선택 공유)
- ✅ **쇼카드 및 POP 스튜디오** — `js/views/showcard.js` (제품 마스터 연동 · 원산지 전환 · 원라벨/쇼카드 문구 미리보기·복사)
- ✅ **배합표** — `js/views/recipe.js` (운영 `main` 배합표 규칙 이관 · 등록 데이터 0건 빈 상태 · 제품 마스터 검색 연동 · 미리보기/인쇄 · JSON/CSV)
- ✅ **신제품 등록** — `js/views/new-product.js` (main `legacy-master.js` 규칙 이관 · 공개 등록 요청 → 최고관리자 확인·확정/반려 · 72시간 최근 신제품 · 3칸 약칭 · 제품 수정 이력 · 이미지 로컬 미리보기)
- ✅ **스케줄** — `js/views/schedule.js` (점포·공장 선택 허브 → 월간 캘린더(기본·달력 중심·초심플 엑셀 스타일) | 전체 표 | 연장근무 관리 · 날짜 칸 클릭 그날 스케줄 입력 모달(상태 선택 → 직원 이름 톡톡 · 날짜 메모 · 이전/다음날) · 직원 관리 모달 · 근무조 오픈/미들/마감/포스 · 누적 휴무 윗첨자 자동 계산 · 월간 메모 · A4 가로 캘린더 인쇄 · 매장·공장 관리자 전용 연장근무 기록 · CSV/제출 · localStorage 미리보기)
- ✅ **직원 연락처 및 서류** — `js/views/contacts.js` (매장 6곳(공통 사업장 마스터 연동)+사무실 7탭 · 담당자 연락처 최상단(구분 프리셋 8종+직접 입력 · 직급 12단계 정렬·파스텔 배지 · 매장·구분별/전체 직급순 토글) · 사업자·통장(팩스·이메일)·서류 · 통합 `+ 등록` 모달(점포 선택 + 담당자 추가/사업자·통장·기본 수정/서류 추가) · 담당자 클릭 → tel:/sms:/번호 복사 액션 팝업 · 전체 검색 · 관리자 전용·CSV · 예시 샘플 시딩 · localStorage 미리보기)
- ✅ **단일 제품 마스터 조회 레이어** — `js/products.js` (`resolveProduct` / `searchProducts` / `buildProductIndex` / `getPreview`)
- ✅ **제품명 불일치 점검 리포트** — `data/product-name-audit.md` (읽기 전용 분석, 운영 DB 미변경)

**다음 단계**
1. **원산지(원라벨) 운영 DB 연동** — `PRODUCT_IDENTITY.md`의 `originProfiles`/`ingredients` 이력 구조로 이관, 알레르기 `hare-allergen1` 원본과 `sourceRefs.allergen` 연결 (현재 선택값은 이 기기 localStorage 미리보기)
2. 그 외: 케이크 메뉴판
3. 게시판/메뉴 편집 화면(현재 `게시판 설정` 탭은 안내 화면) — `shared/menuConfig` 규칙 활용
4. 제품명 통일 데이터 정리(운영 DB 반영은 사용자 확인 후) — `data/product-name-audit.md` 참고

## 6. 로컬에서 확인하기

```
cd hare-workspace
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080/ 열기
```

- `clean-skeleton` 브랜치는 push만으로 GitHub Pages에 배포되지 않습니다(운영 배포는 `main` 기준). 운영 사이트를 바꾸지 않고 확인할 수 있습니다.
- `main`과 병합하기 전에는 위 표의 미이관 메뉴(케이크 메뉴판 등)가 준비 화면/외부 링크로 대체된다는 점을 꼭 확인하세요. 기존 1.28MB 포털은 `main`과 git 히스토리에 그대로 남아 있습니다.

## 7. 이관된 발주표 · 생산일지 상세 (2026-12-30)

### 7-1. 제품 발주표(전지점 · 둔곡점 단독) — `js/views/order.js`

**실제 데이터 경로 (모두 hare-workspace 기본 Realtime Database)**
- 제품·지점·발주 설정: `hareharePortal/shared/catalog`
  - `stores[{id,name}]` — 실제 값: `dunsan` 둔산점, `galleria` 갤러리아점, `doan` 도안점, `yuseong` 유성점, `kundae` 건대병원, `dungok` 둔곡점
  - `products[{id,name,category,price,storeIds,active,orderListed,orderCategories,orderAliases,orderRanks,hiddenStoreIds,...}]`
- 일자별 발주 기록: `hareharePortal/shared/orders/{YYYY-MM-DD}/{storeId}/{pushKey}`
  - 레코드: `{ savedAt, rows: { productId: 수량 }, author: { userId, name, role, department, displayName, savedAt }, deleted }`
  - 같은 날짜·매장의 레코드 중 `savedAt`이 가장 최신인 것(삭제 아님)을 읽습니다. (기존 포털 `orderRecords`와 동일)
  - 저장은 `push()`로 **새 레코드를 추가**하며 기존 레코드는 덮어쓰지 않습니다. `savedAt`은 이전 레코드보다 1ms 이상 뒤가 되도록 보정합니다.
- **둔곡점 단독 화면**: 별도 DB가 아니라 같은 `shared/orders`에서 지점을 `dungok` 하나만 필터한 화면입니다. 제품 필터(`hasOrder` 또는 `active && orderListed!==false && !hiddenStoreIds.includes('dungok') && storeIds.includes('dungok')`), 저장 경로(`.../orders/{date}/dungok`)도 동일합니다.
- **참고**: `hare-order` 프로젝트(`https://hare-order-default-rtdb.firebaseio.com`, `config`/`qty/{date}/{storeId}/{제품명}`)는 예전 별도 내장 앱의 DB이며, 현재 main 포털 메뉴에서는 열리지 않습니다. 공개 클라이언트 설정만 `js/config.js`의 `EXTRA_FIREBASE.hareOrder`에 기록해 두었습니다(쓰기 없음).

**이관된 기능**
- 날짜 선택(◀ / date / ▶ / 오늘, 기본 오늘 KST), 매장 pill 선택(전체/개별 매장)
- 전체 현황: 매장별 수량 읽기 전용 표 + 우측 품목별 `합계` 열(하단 `표시 합계` 행은 없음 — 2026-12-30 제거). 상단 4개 KPI 카드는 대시보드(오늘의 발주 요약)로 이동하고, 발주표는 페이지 헤더 우측에 저장 상태 dot 배지(`저장됨` / `변경 n건`)와 한 줄 요약(`표시 n품목 · 합계 n개`)만 표시
- 매장 직접 진입: `#/order?store=dunsan` · `#/dungok?store=dungok` (대시보드 매장 카드에서 이동)
- 매장 입력: 수량 입력, 행별 합계·헤더 요약 합계 실시간 갱신(하단 `표시 합계` 행 없음), 변경 개수 표시, 변경 취소, 하단 고정 저장 바
- 품목·분류 검색, 제품명 클릭 시 가격·원산지·알레르기·분류·지점 미리보기, 검색 시 첫 일치 제품의 미니 프리뷰
- 행 숨김(`hiddenStoreIds`) 제품은 해당 지점에서 제외(읽기 전용 규칙 유지 — 숨김 설정 변경은 미이관)
- 저장 시 기존 레코드 최신 rows 위에 입력 가능 제품 값을 반영(0 포함), 제품이 중단·판매 지점 아님인 경우 입력 불가
- 발주표 신규 날짜는 0부터 시작(이월 없음), 경고 없이 이동하지 않도록 미저장 변경 확인
- 모바일 가로 스크롤 + 첫 열/헤더 고정, 숫자 탭 정렬

**품목 관리 모달 (관리자 전용 · 2026-12-30 고도화)**
- 헤더 우측 `[품목 관리]` 버튼(최고관리자 `hare01` · 승인된 `admin`만 표시) → 탭 **현재 발주 품목** | **제품 추가**
- **현재 발주 품목** 상단 보기 모드 segmented control 3종(선택은 `sessionStorage` `hare-ws-omg-view`에 기억, 모바일 `<=700px` 기본 `점포별로 보기`, PC 기본 `한눈에 표 보기`):
  - **점포별로 보기** *(2026-12-30 신규)*: 상단 점포 pill 6곳(`둔산·갤러리아·도안·유성·건양대·둔곡`, 둔곡 단독 모드는 둔곡 고정) → 선택 점포 요약 1줄(`○○점: 보임 N개 · 숨김 M개`) → 카테고리별 접이식 섹션 헤더 우측 **`전체 보임` / `전체 숨김`** 일괄 토글 → 각 품목 행에 토글 스위치 하나(`보임` / `숨김`) + 제품명(약칭 배지) + 분류 배지. 토글은 기존과 동일하게 `hiddenStoreIds` / `storeIds` 최소 patch로 반영
  - **한눈에 표 보기(매트릭스)** *(2026-12-30 신규)*: 고정 품목 열 + 6개 지점 열 칼정렬 표(헤더·셀 `text-align:center`, `white-space:nowrap`, 카테고리 소제목 행). 셀 클릭 시 `✓`(보임, 포인트 틴트) ↔ `–`(숨김, 회색) 즉시 토글(셀 `min-height: 40px`). 모바일은 첫 열 sticky + 가로 스크롤
  - **제품별 편집**: 기존 `카테고리 → 제품` 카드 목록 그대로 — 카테고리 헤더 품목 수 배지 · `▲/▼` 순서(`catalog.categoryOrder`) · `+ 카테고리 추가` · 제품 행: 제품명 + 약칭 배지 · 분류 이동 `<select>` · `이름·약칭` 3칸 인라인 편집(고객 판매명 / 발주표 약칭 / 생산일지 약칭) · 지점별 표시/숨김 pill 6곳 · `▲/▼` 순서(`orderRanks`) · `발주표에서 빼기`(`orderListed:false`)
- **제품 추가**: 검색 → 상단 **기본 발주 지점 프리셋** `전체 6곳`(기본) / `둔곡 제외 5곳` / `둔곡만` → 제품명·현재 분류·약칭 리스트 + `[분류 선택(옵션)]` + `[+ 발주표에 추가]` 원클릭 → 드래프트에 `orderListed:true` + (지정 분류) + 선택 프리셋의 `storeIds` 로 즉시 추가, 토스트에 적용 지점 요약 표시. 하단 `#/new-product` 링크 유지
- 저장은 드래프트 → 확인 모달 → `store.update('hareharePortal/shared/catalog', patch)` 최소 multi-path만 전송(바뀜 제품의 바뀜 필드 + 바뀜 경우에만 `categoryOrder`). 전체 catalog 덮어쓰기 없음
- **이름 3칸 구조(선택 필드, 기존 레코드 100% 호환)**: `name` 고객 판매명(대표 · 쇼카드/원라벨/메뉴판) · `orderName` 발주표 약칭(비면 name) · `productionName` 생산일지 약칭(비면 name). `js/products.js`가 두 약칭을 별칭 인덱스에 넣어 `밀봉` 검색 ↔ `쌀카스테라` 같은 제품으로 연결합니다.
- 발주표 표시: `orderName`이 있으면 진하게 + 은은한 `name` 보조, 없거나 같으면 `name`만. 지점 헤더 표기는 `품목 | 둔산 | 갤러리아 | 도안 | 유성 | 건양대 | 둔곡 | 합계`(한 줄 고정)

**아직 기존 앱(운영 포털)에만 있는 세부 기능**
- 드래그 앤 드롭 순서 변경(새 뷰는 `▲/▼` 버튼)
- 제품 삭제·병합 등 카탈로그 관리자 도구
- 관리자 전체 데이터 백업/복원(JSON)
- 기존 앱 열기: 화면 하단의 “기존 운영 포털 열기 ↗” 링크로 main 포털에서 계속 사용 가능

### 7-2. 생산일지 — `js/views/production.js`

**실제 데이터 경로**
- 새 저장소: `hareharePortal/shared/productionDiary/data`
  - `catData`: `{ 분류: [제품명...], _deletedItems: { 분류: [{ name, deletedFrom }] } }` (실제 예전 데이터에는 21개 분류)
  - `inputData`: `{ YYYY-MM-DD: { 분류: { 제품명: { 지점/포장실: 수량 } } } }`
  - `memos`: `{ YYYY-MM-DD: { "분류__제품명": "메모" } }`
  - `prices`: `{ 제품명: 판매가 }`
  - `records`: `[{ date, cat, items, prod, ship, ts }]` (최신 100건)
  - `savedDays`: 누적 저장 횟수
  - `unlockedDates`: `{ YYYY-MM-DD: true }` (관리자 잠금 해제 날짜)
- 실제 조회(2026-12-30) 결과 **새 경로는 비어 있었고(null)**, 예전 원본 `production-log-27c8f-default-rtdb.../data`에 267일치(약 3.9MB)가 있었습니다.
  - 새 경로에 데이터가 있으면 새 경로를 실시간 구독합니다.
  - 새 경로가 비어 있으면 예전 원본을 분류/가격/기록/해당 날짜만 REST로 읽어 **읽기 전용으로 표시**하고 상단에 안내 배너를 표시합니다.
  - 이 상태에서 **[생산일지 저장]**을 누르면 사용자 확인 후 예전 원본 전체를 새 경로로 1회 이관(`set`)하고, 그 날짜의 변경분·메모·기록·savedDays를 함께 저장합니다. (테스트 중에는 쓰지 않았습니다.)
- 분류별 입력 열(`colsForCat`)은 기존 앱과 동일: 기본 7열(둔산점·갤러리아점·도안점·유성점·건양대점·둔곡점·포장실), `도안(케익)`과 `도안(빵,파이2)`은 열 순서가 다름. 표시명 `마카롱,다쿠아즈`→“선물용 및 다대”, `공방`→“2공장”.

**이관된 기능**
- 상단 **segmented 탭 4개**: `일일 입력 | 누적 집계 | 결산 | 저장 기록` (`.prod-tabs` / `.prod-tab.is-active`)
- **분류 바둑판 그리드**(`.cat-grid`): 둥근 pill 21개 나열을 6열 그리드(태블릿 ≤960px 3열, 모바일 ≤600px 2열 · 가로 스크롤 없음)로 교체. 각 칸에 분류명 + 입력 품목 수(`tabular-nums`), 선택 칸은 `--cal-today-bg` / `--cal-today-ink`(라이트 `#191f28` + 흰 글씨 / 다크 `#f2f4f6` + 어두운 글씨). 6열 기준으로 모자라는 칸은 `.cat-grid-filler`(`var(--surface-2)`)로 채워 직사각형 유지. 위에 안내 문구 `분류 선택 — 칸을 클릭하면 해당 분류 품목만 표시됩니다`
- 날짜 이동(◀ / date / ▶ / 오늘), 분류 내 품목 검색, 품목별 지점 수량 입력, 행 합계·열 합계·분류 합계 실시간, KPI(선택일 전체 합계·현재 분류 합계·입력 품목·누적 저장)
- 수량 입력 표 헤더 바: `수량 입력 (단위: 개)` + `목록·항목 수정` · `↓ CSV(엑셀)` 버튼 + 저장 상태 배지(저장 버튼은 상단 `생산일지 저장` 하나만 유지)
  - **목록·항목 수정** 모달: 현재 분류의 제품명·판매가 편집, 새 제품 추가, 삭제(`_deletedItems`에 `{ name, deletedFrom: 대상 날짜 }` 이력 보존). 확인 후 `productionDiary/data`의 `catData/<분류>` · `catData/_deletedItems/<분류>` · `prices/<품목>`만 최소 patch (`store.update`). 분류 목록에 중복 항목이 있으면 한 번만 보여주고 저장 시 정리. 예전 저장소에서 불러온 **미이관 상태(source='legacy')에서는 안내 배너를 띄우고 저장 버튼 비활성** (새 저장소에 catData만 먼저 씀으로써 예전 기록 화면이 사라지는 것을 방지). 새 저장소가 완전히 빈 상태(`empty`)면 기본 catData 전체를 함께 저장
  - **↓ CSV(엑셀)**: 현재 날짜 · 현재 분류의 수량 입력 표 — `날짜, 분류, 제품명, 판매가, (분류별 입력 열…), 합계, 메모` — UTF-8 BOM · 쉼표/인용/줄바꿈 이스케이프. 저장 전 드래프트 수량·메모를 그대로 내보냄
- **누적 집계** 탭 (기존 `productionDiary` 앱 계산 규칙 그대로 · 읽기 전용): 기간 프리셋 `오늘 · 최근 7일 · 이번 달 · 지난 달 · 전체 · 직접 기간` + 분류 필터 + 품목 검색, KPI 3개(`집계 일수 · 총 생산 합계 · 집계 품목 수`), 지점·포장실별 합계 카드(둔산·갤러리아·도안·유성·건양대·둔곡·포장실), 품목별 합계 표(열 머리글 클릭 정렬 · 숫자 칼정렬 · `tabular-nums`), `CSV 다운로드`(UTF-8 BOM)
  - 기존 앱 규칙: 기간 안 유효 날짜(YYYY-MM-DD 키만)를 지점 7개 열로 합산, 품목 행은 **기간의 가장 이른 날짜 기준 유효 품목**(`getEffectiveItems`)만, 합계 0은 제외, `둔산점(토)`·`생산`·`기타` 등 7개 열 외 입력 열은 제외, catData 중복 항목은 한 번만 집계
- **결산** 탭: 기간 프리셋 + 분류 필터, KPI 3개(`총 예상 금액 · 총 수량 · 단가 미등록 품목`), 지점별 결산 요약 카드(입력 열 기준 · `둔산점(토)`→둔산점 합산), 분류별 결산 표, 품목별 결산 표(단가 · 수량 · 금액 정렬 · 칼정렬), `결산 CSV 다운로드`(UTF-8 BOM)
  - 기존 앱 규칙: 날짜별 유효 품목마다 그 분류의 입력 열(`colsForCat` — 포장실·둔산점(토) 포함) 합계 = 수량, 금액 = 수량 × `prices[품목]`. 판매가가 없으면(0·문자·개체 값) `단가 없음` 배지 + 건수·수량 안내, 금액 0원 처리하되 수량에는 포함
  - 예전 결산 화면은 `도안점·둔산점·갤러리아점` 탭마다 자기 분류 묶음만 합산했으나(1공장·둔곡 분류 누락), 새 결산은 분류 필터로 전체 분류를 다루고 지점 요약은 입력 열 기준으로 나눔
- **저장 기록** 탭: 기존 하단 8건 제한 목록을 대체해 `records` 전체(최대 100건)를 카드형 표로 표시 — 대상 날짜 · 분류 필터 · 검색(분류명 · 날짜 · 저장 시각), 행을 누르면 해당 날짜 · 분류의 `일일 입력`으로 이동(미저장 변경이 있으면 확인)
- 예전 생산일지 저장소(`legacy`)에서 누적 집계 · 결산을 열면 전체 data(약 3.9MB)를 REST로 한 번만 읽어 캐시(`state.legacyFull`)하고, 날짜 범위·분류별 결과를 메모(`accumMemo` / `settleMemo`)해 검색어 입력까지 빠르게 반응
- 메모 입력/수정(날짜·분류·품목 단위, `memos/{date}/{분류__품목}`)
- 저장: `inputData/{date}`, `memos/{date}`, `records`(기존 기록과 ts 기준 병합·최신 100건), `savedDays+1`을 한 번에 저장
- 삭제된 품목의 날짜별 유효 처리(`_deletedItems.deletedFrom > 날짜`면 과거 날짜에 표시)
- 잠금 정책: 오늘(KST)만 자유 수정, 다른 날짜는 잠금. 최고관리자(hare01) 또는 로컬 관리자 비밀번호(`localStorage.adminPw`, 기본 `hare1234`)로 잠금 해제/다시 잠금. (`unlockedDates`는 새 경로일 때 DB에도 저장)
- 저장 전 미저장 변경 확인, 입력 중에는 원격 갱신 보류(포커스 보호)
- 모든 품목명을 단일 제품 마스터로 조회: 연결되면 가격·원산지·분류·지점 미리보기, 미연결이면 은은한 “미연결” 배지와 유사 후보 표시
- 수량 입력 표 · 누적 집계 · 결산 · 저장 기록 표에 가로·세로 1px hairline 구분선(`border-right` + 기존 `border-bottom`, `--line`)

**아직 기존 앱에만 있는 세부 기능**
- 항목 순서 드래그 변경, 셀 배경색/제품 색상 강조(`qtyColors`, `productColors`), 마카롱 세부 입력(`macaronDetail`), 고정 색상 규칙
- 전체 초기화/저장일 초기화, 관리자 패널의 날짜별 잠금 목록 관리(새 뷰는 현재 날짜 기준 잠금 해제/다시 잠금만 제공)
- 원격 셀 단위 자동 저장(기존 앱은 입력 즉시 REST PATCH) — 새 뷰는 **저장 버튼을 눌렀을 때만** 씁니다(의도된 안전 변경)
- 기존 앱 열기: 화면 하단 “기존 운영 포털 열기 ↗” 링크

## 8. 단일 제품 마스터 조회 레이어 — `js/products.js`

발주표(catalog) 제품 레코드를 기준으로 제품명을 한 곳에서 해석합니다.

| 함수 | 역할 |
| --- | --- |
| `buildProductIndex(catalog)` | `id` / 정규화 이름 / 공백·문장부호 제거 키 / `orderAliases` / 약칭(`orderName`·`productionName`) 별칭 인덱스 생성. 같은 이름이 여러 개면 활성·발주표 표시 제품을 대표로 우선 |
| `resolveProduct(index, 이름)` | 정확 일치 → 별칭 → 공백·문장부호 무시 일치 순으로 조회. 결과에 `id, name, displayName, orderName, productionName, price, category, origin, origins, allergens, stores, storeIds, aliases` 포함. 없으면 `{found:false, suggestions:[...]}` |
| `searchProducts(index, 검색어, opts)` | 제품명·별칭·카테고리 부분 검색 (검색 입력 미니 프리뷰용) |
| `getPreview(resolved)` | 화면 표시용 요약(연결 배지, 가격, 원산지, 알레르기, 분류, 지점, 미연결 시 유사 후보) |

- `order.js`: 검색 입력 시 첫 일치 제품의 미니 프리뷰 표시, 제품명 클릭 시 제품 정보 대화상자(가격·분류·원산지·알레르기·상태·지점).
- `production.js`: 각 품목명을 `resolveProduct`로 해석. 연결되면 미리보기 줄/대화상자에 마스터 정보 표시, 없으면 “미연결” 배지 + 유사 후보. 생산일지 품목을 클릭/포커스하면 미리보기가 갱신됩니다.
- 운영 데이터 기준 연결 현황과 불일치 목록은 **`data/product-name-audit.md`** 참고 (정확 일치 194개, 공백·문장부호만 다른 51개, 미연결 319개, 발주표에만 있는 고유 이름 309개 — 2026-12-30 읽기 전용 분석).

## 9. 테마 — 화이트/다크 3단(system/light/dark)

- `css/theme.css` 토큰: 라이트 배경 `#f7f8fa` · 카드 `#ffffff` · hairline `#e5e8eb` · 본문 `#191f28` · 보조 `#4e5968` · 힌트 `#8b95a1` · 포인트 에스프레소 브라운 `#7c583c`(호버 `#63452e`, 틴트 `#f4efea`), 다크 배경 `#111318` · 카드 `#1a1e26` · 테두리 `#2a2f3a` · 본문 `#f2f4f6` · 포인트 `#c69c7a`.
- `js/app.js`: 테마 키 `hare-ws-theme`에 `system` / `light` / `dark` 저장. 기본값 `system`이며 `matchMedia('(prefers-color-scheme: dark)')` 변화를 실시간 반영. 상단 토글을 누르면 system → light → dark 순환. `meta[name="theme-color"]`도 현재 테마 배경에 맞춰 갱신.
- `index.html` head 인라인 스크립트도 같은 키/규칙으로 첫 페인트 깜빡임을 방지합니다.
- 공지사항 · 캘린더 · 관리자 · 발주표 · 생산일지 · 준비 화면이 모두 같은 카드·버튼·입력·배지·표 컴포넌트 토큰을 사용합니다.

## 10. 검증 상태 (2026-12-30)

- JS 문법(`esprima`) 15개 파일 통과, `index.html` 스크립트 순서·용량(7.9KB)·참조 파일 확인, CSS 중괄호 균형 확인
- QuickJS 스모크 테스트 235개 통과: 발주 레코드 최신 선택/삭제 무시, 둔곡·전지점 제품 필터, 편집 가능 품목, dirty 계산, 저장 rows·레코드 형식(`savedAt`/`rows`/`author`/`deleted`), 매장별/총합계, 생산일지 분류·유효 품목·합계·메모·기록 병합(최대 100)·저장 payload·예전 원본 이관 병합, 제품 마스터 정확/정규화/별칭/미연결 조회, 원산지 버전 묶기·선택 공유·전체 제품 464 탭·쇼카드 미리보기, 대시보드 요약(6개 매장·발주 가능 품목 120·생산 요약·7일 일정·최신 공지 3건)
- 실제 운영 Firebase는 **읽기만** 수행(공개 메타: catalog, orders 1일치, productionDiary shallow, 예전 production-log 데이터) — **쓰기 테스트 없음**
- **미검증**: 실제 브라우저에서의 렌더링/터치 동작, 로그인 계정으로의 저장, 3.9MB 예전 생산일지 이관 저장(실행 시 시간·용량), 다크모드 실제 화면 대비. 운영 DB에 저장하기 전에 테스트 계정/백업으로 확인하세요.

## 11. 대시보드 · 원산지 · 쇼카드 (2026-12-30 추가)

### 11-1. 대시보드 — `js/views/dashboard.js` (기본 첫 화면 `#/dashboard`, 사이드메뉴 미노출)
- 상단 인사·오늘 날짜(KST) 한 줄 설명 (기존 우측 상단 빠른 이동 미니 버튼 4개는 왼쪽 사이드메뉴와 중복되어 제거)
- **확정 카드 배치**(`.dash-grid` · 2열 대칭 그리드, HTML 순서 그대로):
  - 1줄: **캘린더** (`#dash-calendar`) | **공지사항** (`#dash-notice`)
  - 2줄: **오늘의 발주 요약** (`#dash-orders`, `grid-column: 1 / -1` 전체 폭) — 매장 6곳 미니 카드는 데스크톱 `repeat(6, …)`, 980px 이하 `repeat(3, …)`, 700px 이하 `repeat(2, …)`, 420px 이하 1열
  - 3줄: **생산일지 요약** (`#dash-production`) | **원산지 현황** (`#dash-origin`)
  - 모바일(700px 이하): 1열 세로 스택 — `캘린더 → 공지사항 → 오늘의 발주 요약 → 생산일지 요약 → 원산지 현황` (별도 `order` 재배치 없음, HTML 순서와 동일)
- **오늘의 발주 요약**: 입력 완료 매장(`x / 6곳`) 요약 + 매장 6곳 미니 카드(등록 여부 배지 · 등록 시각 KST 타임스탬프 · 저장자, 미등록은 `미입력`/`아직 입력 전`) + `전체 발주 현황 →` 링크. 둔곡점 카드는 타지점 공통 품목만 집계하고 `#/order?store=dungok` 로 이동. 모두 `shared/catalog` · `shared/orders/{오늘}` 읽기 전용
- **캘린더 카드(월별 미니 달력)**: 1줄 왼쪽에 공지사항과 나란히 배치(`align-items: stretch`로 같은 줄 높이 균형). `01 · CALENDAR` eyebrow + **`2026년 12월`** 제목 + 우측 `‹` `오늘` `›` 둥근 hairline 버튼, 격자선 없는 7열(일~토) 월달력. 오늘(KST)은 둥근 알약 강조(라이트 `#191f28`/흰 글씨, 다크 `#f2f4f6`/어두운 글씨), 다른 날짜 선택 시 은은한 테두리·연한 배경. 일정이 있는 날은 숫자 아래 작은 점(dot). 하단 구분선 아래 왼쪽 `2026.12.30 · 일정 N건`(선택 날짜 기준 실시간), 오른쪽 `캘린더 보기 →` 알약 버튼(`#/calendar`). 모든 계산·이동은 읽기 전용 `shared/calendarEvents`로만 동작합니다.
- **생산일지 요약**: 오늘 생산 합계 · 입력 품목 수 · 누적 저장(`savedDays`, 회). 새 경로(`shared/productionDiary/data`)가 비어 있으면 예전 생산일지 DB 안내를 유지하고 생산일지 화면으로 연결
- **원산지 현황**: 다중 원산지 관리 제품 수(운영 기준 35개) — 누르면 `#/origin`
- **공지사항 최신 3건**(`shared/bulletin`) — 1줄 오른쪽에 캘린더와 나란히 배치, `#/notice`로 이동
- 실패·비로그인(권한 거부) 시에도 오류 없이 깔끔한 빈 상태 문구만 표시하고, 운영 DB 쓰기는 없습니다.

### 11-2. 원산지(원라벨 관리) — `js/views/origin.js`
- 기존 `admin.js` 안의 원산지 탭을 독립 메뉴로 이동. 관리자 전용이 아닌 모든 직원 화면입니다.
- 탭: **다중 원산지 선택 (35)** | **전체 제품 원산지 (464)** (운영 catalog 대표 제품 기준)
  - 다중 원산지: 기존 카드형 선택 UI(우유마들렌 `[국산]` `[폴란드산]` `[독일산]`, 이름표 출력 미리보기, 문구 복사, `선택 내역 JSON 내보내기`, localStorage 미리보기 안내)
  - 전체 제품: 단일 원산지 포함 464개 대표 제품 검색 → 원산지·이름표 문구 확인 & 복사 (60개씩 `더 보기`, 다중 원산지 제품은 같은 pills로 선택 전환)
- 상단에 `쇼카드 앱 열기 ↗` · `알레르기 앱 열기 ↗` · `쇼카드 · POP 미리보기 →` 은은한 링크
- 선택값은 `localStorage('hare-ws-origin-selection')`의 v2 미리보기 값이며 운영 DB에는 쓰지 않습니다. `storage` 이벤트와 `hare-ws-origin-change` 커스텀 이벤트로 쇼카드 화면과 실시간 공유합니다.

### 11-3. 쇼카드 및 POP 스튜디오 — `js/views/showcard.js`
- 상단 `쇼카드 앱 열기 ↗` (기존 `https://harebakery-cmd.github.io/showcard/`) 버튼 유지
- 제품 검색·선택(다중 원산지 제품은 바로가기 칩 제공) → 선택 제품의 **이름표(원라벨) 문구** · **쇼카드/POP 미리보기(제품명 · 가격 · 알레르기 · 원산지 · 지점)** · **쇼카드 문구** 카드 미리보기 + 각각 복사 버튼
- 다중 원산지 제품이면 이 화면에서도 `[국산]` `[폴란드산]` `[독일산]` 원산지 선택 전환 가능 (`origin.js`와 같은 localStorage 선택값 공유)
- 선택한 제품 id는 `localStorage('hare-ws-showcard-product')`에만 기억합니다. 운영 DB 쓰기 없음.

### 11-4. 공지사항 게시판 · 위지위그 에디터 — `js/views/notice.js`
- **기본 화면은 리스트 전용**(글쓰기 폼은 기본에서 완전히 숨김): 토스·노션식 게시판 표(PC: 번호/고정 배지 · 제목 · 작성자 · 작성일 · 🖼/📎 아이콘, 모바일: 카드형 리스트). `pinned: true` 공지는 최상단에 은은한 `고정` 배지와 함께 정렬됩니다. 행 클릭(또는 Enter/Space) → 상세 보기(제목 · 작성자 · 작성일 · 안전 렌더링 본문 · 수정/삭제/목록으로).
- **우측 상단 툴바**: 검색 입력창(제목 · 본문 plain-text · 작성자 실시간 필터 + ✕ 지우기) + `글쓰기` 버튼(로그인 계정에게 표시, 비로그인은 `로그인` 버튼 → 로그인 창). 작성·수정·삭제 권한 정책은 기존 그대로: 로그인 계정 작성 가능, 수정·삭제는 관리자(`admin`/`super`) 또는 작성자(`auth.canManageBulletin`).
- **글쓰기/수정 = 전용 편집 뷰**: `← 목록으로` · `취소` · `저장`, 제목(100자) + `상단 고정` 체크박스. `contenteditable` 기반 순수 JS/CSS 위지위그 툴바 — 실행 취소/다시 실행, 문단(`본문`·`제목 1`·`제목 2`·`인용`), B/I/U/S, 글자색 · 형광펜, 왼쪽/가운데/오른쪽 정렬, 글머리/번호 목록, 구분선, 링크 삽입, 서식 지우기.
- **이미지 삽입**: 툴바 `🖼 이미지 추가`(파일 선택, 복수 선택) + 에디터 **드래그 앤 드롭** + **클립보드 붙여넣기**. Cloudinary 등 외부 업로드 설정이 없으므로 **브라우저에서 최대 폭 1200px 리사이즈 + JPEG 0.82→0.7→0.6 자동 품질 압축(450KB 목표) 후 Data URL 로 본문 HTML 에 삽입**합니다(외부 키 발급·노출 없음, 에디터 하단 안내 문구 표시). 본문 이미지는 `max-width: 100%; border-radius: 8px;` 로 표시됩니다.
- **저장 형식**: `{ title, body, bodyFormat: 'html', pinned, authorId, authorName, createdAt, updatedAt }` (기존 `shared/bulletin` 필드에 `bodyFormat`·`pinned` 추가 — 기존 필드는 그대로 보존).
- **보안**: 저장 전·표시 전 모두 `sanitizeNoticeHtml(html)` 화이트리스트 새니타이저 통과 — 허용 태그 `p, br, div, span, h1, h2, h3, strong, b, em, i, u, s, strike, blockquote, ul, ol, li, hr, a, img` 와 안전한 `style` 속성(색·배경색·정렬·글자 크기/굵기/기울임·텍스트 장식·크기·여백 등)만 남기고 `script`·`iframe`·`object`·`embed`·`svg`·`on*` 핸들러·`javascript:`/`data:text/html`/`data:image/svg+xml` URL 은 차단합니다.
- **기존 평문 공지 호환**: `bodyFormat !== 'html'` 인 기존 공지는 HTML 처럼 보이는 문자도 이스케이프하고 `\n` 줄바꿈을 보존해 렌더링합니다. `bodyFormat === 'html'` 이고 태그가 없으면 줄바꿈만 `<br>` 로 보존합니다.
- **대시보드 요약 호환**: `dashboard.js`의 공지 카드에 본문 plain-text 한 줄 미리보기(`dash-item-excerpt`, `stripNoticeHtml`)를 추가해 HTML 태그·스크립트가 그대로 노출되지 않습니다.
- 관련 테스트: `smoke_views.py` (새니타이저 XSS 차단, 평문 하위 호환, 검색 필터, 정렬, 이미지 리사이즈 계산, 툴바/이미지 삽입 마커), `check_skeleton_v2.py`, `smoke_dashboard.py`.


## 8. 이관된 배합표 상세 (2026-12-31)

### 8-1. 기존(main) 배합표 규칙 — 그대로 계승

`main`의 1.28MB `index.html` 안에 있던 `recipePage()` · `updateRecipeTotals()` · `save-recipe` 핸들러를 조사해 규칙만 `js/views/recipe.js`로 옮겼습니다.

**데이터 경로 · 스키마 (기존과 호환 · 운영 DB 쓰기 없이 읽기만 확인)**
- `hareharePortal/shared/catalog` → `products[{key}]` 의 제품 레코드에 붙어 저장됩니다. (별도 `recipes`/`master` 경로는 운영 규칙에 없어 REST 읽기 401)
  - `배합표`: `[ { name, qty, unit, unitPrice, cost } ]` — `name` = 제품 구분명(재료명), `cost = Math.round(qty × 환산계수 × unitPrice)`
  - `배합표설정`: `{ 생산량, 오버헤드, 목표마진 }` — 화면 기본값 12개 · 15% · 30%
  - `recipeUpdatedAt` · `updatedAt`: ISO 시각
- 운영 DB 현재 상태(2026-12-31 읽기 전용 GET): 제품 551개 중 `배합표` 보유 **0개** (등록된 배합표 0건).

**계산식 (main `updateRecipeTotals` 그대로)**
- 단위 환산계수: `g`·`ml` 0.001 / `kg`·`L`·`개` 1 / `tbsp` 0.015 / `tsp` 0.005 / `꼬집` 0.001 (단가는 1 kg·L·개 기준)
- 행 금액 = 사용량 × 환산계수 × 단가
- 재료비 = 행 금액 합계 / 오버헤드 = 재료비 × 오버헤드% / 100 / 총 원가 = 재료비 + 오버헤드
- 개당 원가 = 총 원가 ÷ 생산량
- 개당 권장 판매가 = 개당 원가 ÷ (1 − 목표마진% ÷ 100) → 100원 단위 반올림 (`₩ 1,400`)
- 생산량 전체 권장가 = 개당 권장 판매가 × 생산량
- 설정 클램핑(저장 시): 생산량 max(1), 오버헤드 0~100, 목표마진 0~95
- 저장 시 제품 구분명이 비어 있는 행은 제외하고 1개 이상 필요 (`제품 구분명을 한 개 이상 입력해주세요.`)

**v2 화면 기능 (`js/views/recipe.js`)**
- 빈 상태: 등록 0건일 때 안내 + `＋ 첫 배합표 등록하기` 버튼 (제품 마스터 N개 제품 문구 자동)
- 배합표 게시판: 분류 → 제품명 순 목록 · 제품명/재료 검색 · 보기/편집 · 전체 JSON/CSV 내보내기
- 에디터: 제품 마스터 검색(`js/products.js` `searchProducts`/`resolveProduct`/`getPreview`) → 선택 시 가격 · 원산지(선택 버전) · 알레르기 · 약칭 · 판매 지점 자동 참조, 제품명 입력 시 정확 일치 제품 자동 참조 카드
- 재료 행 추가/삭제 · 단위 select 8종 · 금액 실시간 계산 · 제품 구분명 datalist(기존 저장 배합표의 이름)
- 배율 환산: 목표 생산량 또는 ×2 / ÷2 → 재료 사용량(qty)을 같은 배율로 환산(단가 유지), 생산량 갱신
- 요약 카드 6개(재료비 · 오버헤드 · 총 원가 · 개당 원가 · 생산량 전체 권장가 · 개당 권장 판매가)
- 미리보기/인쇄: A4 인쇄용 시트(`recipe-print-area`, `@media print`, `body.recipe-print-mode`) — 라이트/다크 모두 인쇄 시 흰 바탕·검정 글씨
- 내보내기: 현재 배합표(또는 저장 전 초안) JSON/CSV · 전체 배합표 JSON/CSV (CSV는 Excel용 BOM + 수식 인젝션 방지, JSON은 단위 환산표·요약 포함)
- 딥링크(하네스용): `#/recipe?product=<제품ID>&mode=edit` · `#/recipe?product=<제품ID>&mode=preview`

**권한 · DB 쓰기 (기존 규칙 문서는 변경하지 않음)**
- `FIREBASE-IDENTITY-RULES.md` 기준 `shared/catalog` 는 `.write: true` 라 DB 규칙 자체에는 계정 제한이 없습니다.
  또한 기존 `main`의 `save-recipe` 는 `requireAdmin()` 없이 저장됐고, `view-recipe` 는 "누구나 작성 가능" 주요 업무 5개에 포함되어 있었습니다. → **기존 코드의 쓰기 보안 취약점**으로 보고에 기록.
- v2 에서는 앱에서 `canEditRecipe(account)`(로그인 + `active === true` + `isRoot` 또는 `role === 'admin'`)로 저장을 가드합니다. 비로그인 클릭 시 로그인 대화상자, 일반 직원은 오류 토스트. 입력·미리보기·내보내기는 가드 없이 가능.
- 저장은 제품 레코드 전체를 덮어쓰지 않고 multi-path `update` 로 `products/{key}/배합표 · 배합표설정 · recipeUpdatedAt · updatedAt` 4개 필드만 기록합니다. (v2 발주표 품목 관리와 같은 방식)
- 서버 측 제한이 필요하면 `menuConfig` 처럼 관리자 UID/프로필 조건을 `catalog` 규칙에 추가해야 합니다(이번 작업에서는 규칙 자체를 바꾸지 않음).

## 9. 이관된 신제품 등록 상세 (2026-12-31)

### 9-1. 기존(main) 규칙 조사 결과
- 운영 `main`의 `view-newprod`는 `index.html` 내장 양식 위에 `dashboard-enhancements.js`가 동적으로 `legacy-master.js`를 불러와 덮어쓰는 구조입니다. 최종 화면 규칙은 `legacy-master.js`(제품 콘솔)를 기준으로 하였고, `index.html` 내장 `view-newprod`·`app-sources`의 옛 `new` 앱(hare-new)도 함께 조사했습니다.
- 옛 hare-new 앱은 별도 Firebase `hare-allergen1`의 `products/{id}`에 `제품이름·판매금액·원산지[3]·원산지이미지(Cloudinary 업로드 최대 3장)·배합표·비알레르기 Yes/No·판매점포·등록일시·등록상태`를 저장했습니다. 현재 `main`의 통합 콘솔은 이 DB를 쓰지 않고 `hareharePortal/shared/catalog`만 사용합니다.
- **등록 요청(공개)**: 누구나(비로그인 포함) 작성 → `hareharePortal/shared/productSubmissions`에 push+set. payload `{ name, price, originRanks[5], allergens, storeIds, category, submittedAt }`(v2에서 3칸 약칭 `orderName`·`productionName` 선택값 추가). 요청은 즉시 제품 목록에 반영되지 않습니다.
- **확인·확정(최고관리자 전용)**: 요청을 검토·수정 후 확정하면 `p-{요청키}` 제품 ID를 발급해 `shared/catalog → products[]`에 `isNew:true`, `active:true`, `orderListed:true`, `origins=originRanks 1~3순위`, `originRanks[5]`, `registeredAt/confirmedAt`, `confirmedBy:'hare01'`, `sourceSubmissionId`, `changeHistory[]`와 함께 추가하고 요청 문서를 삭제합니다. 같은 요청 재실행은 `sourceSubmissionId`로 중복을 막습니다.
- **최근 신제품**: `isNew && active && confirmedAt(또는 registeredAt)` 기준 72시간 안의 제품만 `등록된 신제품`에 표시하며, 관리자 완료(`boardDone:true`)면 N 배지/카운트에서 제외합니다.
- **제품 수정(최고관리자 전용)**: 제품명·금액·분류·알레르기·원산지 5순위·판매 지점·비고·3칸 약칭을 수정하고 `changeHistory`에 최대 50건(`at/by/summary/note`)을 남깁니다. 활성 제품 중복 이름은 차단합니다.
- **연동**: 확정된 제품은 같은 `catalog` 레코드이므로 발주표(`order.js`)는 `orderListed`·`storeIds`에 따라 품목으로 보이고, 원산지(`origin.js`)·쇼카드(`showcard.js`)는 `origins`/약칭을 그대로 읽습니다. 배합표는 제품 ID로 연결되며, 생산일지는 별도 `productionDiary/data/catData` 목록을 쓰므로 자동 추가되지 않습니다.

### 9-2. v2 화면 (`js/views/new-product.js`)
- 탭: **신제품 등록** | **등록된 신제품** | **제품 목록**. 최고관리자에게는 `등록된 신제품` 탭에 **확인 대기** 목록과 검토 폼(확정·반려·비고·수정 설명)이 표시됩니다.
- 등록 양식: 제품명(고객 판매명)·금액·발주표 약칭·생산일지 약칭·원산지 1~5순위·알레르기 22종 체크 + 기타 직접입력·판매/생산 지점 6곳·원산지 증빙 이미지(최대 3장)·실시간 등록 미리보기. 분류는 최고관리자만 확인/수정 단계에서 선택합니다(공개 요청은 `미분류`로 접수).
- 이미지: v2에는 외부 이미지 저장소 설정이 없어 **브라우저에서 최대 1200px JPEG로 자동 축소한 미리보기만** 제공하며 저장 payload에는 이미지 데이터를 넣지 않습니다(외부 업로드·`fetch` 없음).
- 상태: `NEW`(확정 후 72시간·미완료) / `완료`(`boardDone:true`) / 일반 제품. 최고관리자는 최근 신제품에 `완료 처리`/`완료 취소`를 사용할 수 있습니다.
- 임시 저장: 운영 `main`은 `shared/productWorkflow/drafts`(규칙 문서에 없고 비인증 읽기 401)를 쓰지만, v2에서는 최고관리자 입력을 브라우저 `localStorage('hare-ws-product-draft')`에만 임시 저장합니다(운영 DB 쓰기 없음).
- 권한: 제출은 기존처럼 공개, 확정·반려·제품 수정·완료 처리는 `canManageProducts(account) = active && isRoot`(최고관리자 hare01)만 가능합니다.
- 관련 테스트: `smoke_new_product_v2.py`, `check_skeleton_v2.py`.

### 9-3. 권한 · DB 규칙 확인 사항
- `shared/catalog`는 문서 규칙상 `.write: true`라 서버 측 계정 제한이 없습니다. 앱의 최고관리자 가드는 클라이언트 가드이며, 강제하려면 `catalog` 규칙에 관리자 UID/프로필 조건을 추가해야 합니다(이번 작업에서는 규칙·운영 DB 변경 없음).
- `shared/productSubmissions`·`shared/productWorkflow`는 `FIREBASE-IDENTITY-RULES.md`에 규칙이 없고 2026-12-31 읽기 전용 GET에서 HTTP 401을 반환했습니다. 공개 등록 요청/확인 대기 목록이 동작하려면 해당 경로의 서버 규칙(공개 push 허용 + 최고관리자 읽기/삭제)이 필요합니다.

## 10. 이관된 스케줄 상세 (2026-12-31)

### 10-1. 기존 main / DB 조사 결과
- 운영 `main`의 `view-schedule`은 "**연결된 스케줄 데이터가 없습니다.**" 안내만 있는 빈 화면이었습니다. 기존 schedule 데이터 구조·DB 경로는 없습니다.
- `hareharePortal/shared/schedules`·`schedule`·`scheduleData`·`scheduleStore` 등 후보 경로는 `FIREBASE-IDENTITY-RULES.md`의 규칙에 없고, 2026-12-31 읽기 전용 GET 결과 모두 **HTTP 401 (Permission denied)**였습니다.
- 점포 목록: `shared/catalog.stores`·`js/config.js` 모두 **매장 6곳**(`dunsan` 둔산점 · `galleria` 갤러리아점 · `doan` 도안점 · `yuseong` 유성점 · `kundae` 건양대병원점 · `dungok` 둔곡점)뿐이고, DB에 공장은 점포로 등록되어 있지 않습니다. (`config.stores` 6곳은 다른 화면 호환을 위해 그대로 유지)
- **공장 4곳 + 파트 매핑 (v30 · 2026-12-31)** — 사용자 확인: "공장은 도안·둔산·갤러리아·둔곡 이렇게 있고 그 안에서 파트가 더 나뉘면 도안이랑 둔곡이 나뉘는 걸로 알고 있음 / 공장 파트가 생산일지의 분류랑 비슷함". 운영 생산일지 `catData`를 읽기 전용으로 확인한 **실제 분류 19개**(가운뎃점 빈 중복 `둔곡(빵·파이1)`/`둔곡(빵·파이2)` 제외)를 근거로 `js/config.js`의 `FACTORIES`(→ `scheduleTargets`)와 공통 마스터 `js/sites.js`에 아래처럼 연결했습니다.
  - `도안`(`factory-doan`) — 파트 3: `빵,파이1`→`도안(빵,파이1)` · `빵,파이2`→`도안(빵,파이2)` · `케익`→`도안(케익)`
  - `둔산`(`factory-dunsan`) — 파트 1(파트 구분 없음): `둔산`(생산일지 분류 미연결)
  - `갤러리아`(`factory-galleria`) — 파트 1(파트 구분 없음): `갤러리아`(생산일지 분류 미연결)
  - `둔곡`(`factory-dungok`) — 파트 6: `빵,파이1` · `빵,파이2` · `케익` · `쿠키,쨈` · `다대파트` · `선물용 및 다대` → 각각 `둔곡(…)` 분류
  - 나머지 4개 분류(`1공장` · `공방` · `마카롱,다쿠아즈` · `쿠키,쨈`)는 매장·공장 4곳에 속하지 않는 전사/기존 분류로 파트 매핑에 넣지 않았습니다. (15개 = 3+3+3+6 매핑 + 4 = 19개)
  - 예전 임시 공장 `factory1`/`factory2`로 저장된 옛 미리보기 데이터가 `localStorage('hare-ws-schedule-v2')`에 남아 있어도 크래시 없이 무시되며, 대상 목록에는 나타나지 않습니다.

### 10-2. v2 화면 (`js/views/schedule.js`)
- 2단계 흐름: `#/schedule` 점포·공장 카드 허브 → 카드 클릭 시 `#/schedule?store=<id>&month=YYYY-MM[&tab=calendar|matrix|overtime]` (예전 `?tab=leave` 쿼리는 `overtime` 탭으로 안전 매핑, **쿼리 없는 진입은 `월간 캘린더`가 기본**).
- 허브 카드: 점포명 · 매장/공장 구분 · 등록 인원 · 월 기준 휴무 · 제출 상태 배지(`작성 전` / `작성 중` / `제출 완료 · 시각`) · 입력 칸 수 · 연장근무 건수. 월 이동(`‹ 2026년 12월 ›`, `이번 달`).
- 점포 월간 화면 상단 바: `← 점포 선택` · 점포명 · 월 이동 · `월 기준 휴무 [8]회`(1~31, 기본 8) · 근무조 설정 토글(`미들 사용` / `포스 담당자 표시`, 기본 둘 다 ON · `포스 담당자 표시`는 툴팁 `쓰는 달에만 켜고, 안 쓰는 달에는 꺼 두세요`) · `↓ CSV(엑셀)` · `인쇄 (월간 캘린더)` · `표 인쇄` · `제출 완료`/`수정으로 되돌리기`.
- 화면 탭 3개: **`월간 캘린더`(기본) | `전체 표`(기존 매트릭스 입력) | `연장근무 관리`** (해시 `&tab=` 로 유지 — 기본 탭 `calendar`는 해시에서 생략, 내부 탭 키 `calendar`/`matrix`/`overtime`).
- **근무조 확장 · `특`(special) 제거**
  - 셀 코드: 근무조 `open`(오) 오픈 · `middle`(미) 미들 · `close`(마) 마감 / 휴무·예외 `off`(휴) 휴무 · `annual`(연) 연차 · `half`(반) 반차(0.5) · `absent`(결) 결근·기타 / 빈칸 = 미지정.
  - **포스는 별도 근무 상태가 아니라 오픈/미들/마감 직원의 '포스 담당' 플래그**입니다: 레코드 `posMarks: { [empId]: { [day]: true } }`. 오픈/미들/마감인 직원에게만 켤 수 있고, 그 직원을 휴무·연차·반차·결근·비우기로 바꾸면 그날 포스 담당 플래그는 **자동 해제**됩니다(다시 근무조로 돌려도 복원되지 않음). 정규화(`normalizeRecord`)에서도 근무조가 아닌 셀의 남은 플래그를 정리합니다.
  - **예전 `'pos'` 셀 코드 호환**: 기존 데이터에 `pos`(포) 셀이 남아 있으면 지우거나 다른 근무조로 강제 변경하지 않고, 달력에 `포(기존):` 줄 + 안전 안내(`예전 방식의 포스(포) 셀 값이 N칸 있습니다…`), 전체 표/CSV에는 `포`, 직원 칩에는 `포스(기존)`으로 안전하게 표시만 합니다. 신규 입력(팔레트·모달·순환·브러시)에서는 포스를 완전히 제거했습니다.
  - `특`(특근·대체) 팔레트·순환·범례·일별 요약·CSV·신규 입력에서 완전 제거. 예전 `localStorage`에 저장된 `'special'` 값은 크래시 없이 빈칸(미지정)으로 읽어 무시합니다.
  - 팔레트(전체 표): `근무조: 오 오픈 · 미 미들 · 마 마감` / `휴무/예외: 휴 휴무 · 연 연차 · 반 반차 · 결 결근` / `도구: 순환 · 지우기` (포스 상태 버튼 없음).
  - 순환 모드: 미지정 → 오픈 → 미들 → 마감 → 휴 → 연 → 반 → 결 → 미지정. 브러시 모드는 선택값을 셀 클릭/탭으로 바로 찍음.
  - 포스 담당자인 셀은 전체 표에서 `오(포)` / `미(포)` / `마(포)`로 간결 표시(`has-pos`, `aria-label` 예: `송민 1일 오픈(포스)`). `포스 담당자 표시` OFF면 `(포)` 표시를 숨기고(기록 보존).
  - 직원 `표시 이름(달력용 별칭)` 지원(미지정 시 이름 그대로) — 추가/수정 폼에서 입력, 달력·캘린더 인쇄에는 별칭이 짧게 표시.
  - 표 하단에 기존 `일별 휴무 인원` 행과 함께 **`일별 근무조`(오·미·마·포 인원) 행** 추가. 그날 데이터가 있는데 오픈 또는 마감이 0명이면 `인력 부족` 강조 + 툴팁(예: `6일 마감 0명`).
  - `미들 사용`을 끄면 팔레트의 `미들` 버튼과 표/달력의 미들 표시를 숨기고(기존 입력값은 보존), `포스 담당자 표시`를 끄면 날짜 모달의 3번 `포스 담당자 지정` 영역과 달력 `(포스)`·전체 표 `(포)`·요약 `포스 N` 표시를 모두 숨깁니다(저장된 `posMarks`·카운트 데이터는 보존).
- **월간 캘린더 탭 (기본 · 초심플 엑셀 스타일, 2026-12-31 v27 개편)**
  - 상단 좌측 점포명·`월간 스케줄`·`월 기준 휴무 8회`, 우측 큰 **`YYYY.MM`** 제목(예: `2026.12`). 그 아래 아주 작은 1줄 범례: `줄 순서: 오픈 → 미들 → 마감 → 휴무(누적) · 포스 담당은 이름 뒤 (포스) · 칸을 누르면 바로 배정`.
  - 일요일~토요일 7열 격자. **알약 배지·색 태그(오/미/마/포 박스)·`오픈 0`/`마감 0` 경고 배지 없이** 깔끔한 텍스트 줄로만 표시(주말 날짜 숫자만 토 파랑/일 빨강, 오늘 칸은 얇은 테두리).
  - 각 날짜 칸 구성: 1) 날짜 숫자 + 메모(예: `1 새해첫날`) → 2) `오픈` 줄(별칭/이름만 공백 나열, 빈 줄도 자리 유지) → 3) `미들` 줄(`미들 사용` ON이고 그날 미들 인원이 있을 때만 `미:` 연한 글씨와 함께 한 줄, 없으면 줄 자체 생략) → 4) `마감` 줄 → 5) 맨 아래 **굵은 휴무 줄**(박스/배경 없음): 이름 + 누적 휴무 윗첨자(예: `서연²`), `연`/`반`/`결`은 작은 글씨 태그, 월 기준 휴무 초과 시에만 빨강 + `!`.
  - **포스 담당 표기**: 별도 `포:` 줄 없이 `오픈`/`미들`/`마감` 줄 안에서 이름 뒤에 `(포스)` (예: 오픈 줄 `서연(포스) 지훈`, 미들 줄 `수민(포스) 현우`, 마감 줄 `예진(포스)` — `.sched-cal-pos`). `포스 담당자 표시` OFF면 `(포스)` 표기를 깔끔히 숨깁니다.
  - **누적 휴무 윗첨자 자동 계산**: 그 달 1일부터 해당 날짜까지의 휴무(`off`) 횟수를 세어 `이름<sup>1</sup>` … `이름<sup>10</sup>`으로 표시(10 이상도 `<sup>`로 깨짐 없음). 연차/반차/결근 이름에는 윗첨자 대신 `연`/`반`/`결` 태그만 붙습니다(휴무 횟수에 미포함).
  - **날짜 칸 클릭/탭 → 그날 스케줄 입력 모달** (아래 참고) — 날짜 메모 편집도 이 모달 안에서 합니다(예전 달력 상단 메모 입력줄 제거).
  - 달력 아래: `휴무 누적` 요약(직원별 `이름 n/기준`, 초과 시 빨강) + **`직원 관리` 버튼**(명단 관리 모달) + **월간 비고 / 변경 메모** textarea(change 시 자동 저장, 최대 2000자, 인쇄에도 출력).
  - `인쇄 (월간 캘린더)` → 전체 표 탭에서 눌러도 캘린더 탭으로 전환 후 **A4 가로 1장**에 같은 초심플 엑셀 스타일(날짜 메모·오픈/미들/마감 줄 + 이름 뒤 `(포스)`·굵은 휴무 윗첨자·휴무 누적·월간 메모만 출력, 범례·입력 UI·모달·직원 관리 버튼은 숨김)으로 출력. `표 인쇄` → 기존 매트릭스 표 가로 인쇄.
- **그날 스케줄 입력 모달** (달력 칸 클릭/탭, Enter/Space)
  - 헤더: `12월 6일 (일)` 제목 + 이전날/다음날(`‹` `›`, 월 첫날/마지막 날은 비활성) + 닫기(`✕`). 바깥 배경 클릭·Esc로도 닫힘.
  - **날짜 메모/행사** 입력 칸(예: `새해첫날, 신년회`, 최대 60자) — input/change 즉시 자동 저장. 모달을 닫거나 날짜를 옮길 때도 DOM 값 flush.
  - **빠른 근무조 배정(상태 고르고 → 이름 톡톡)**: 1번 섹션 `1. 배정할 근무조 · 상태를 먼저 선택하세요`에서 위 상태 버튼 `오픈 · 미들 · 마감 · 휴무 · 연차 · 반차 · 결근 · 비우기` 중 선택(기본 `오픈`; `미들 사용` OFF면 `미들` 버튼 숨김) → 2번 섹션 `2. 적용할 직원 이름을 누르세요` + 보조 안내 `지금 누르면 「<선택한 상태>」로 바로 배정됩니다`(예: `지금 누르면 「휴무」로 바로 배정됩니다`) 아래 점포 직원 전체의 큰 칩(이름 + 현재 배정 상태: 오픈/미들/…/휴무/미지정, 포스 담당이면 `오픈(포스)`·`미들(포스)`·`마감(포스)`)을 누르면 즉시 그 상태로 배정/이동, `비우기`는 해제. 이미 다른 상태여도 누르면 한 번에 이동합니다.
  - **3번 섹션 `3. 포스 담당자 지정 (선택)`** (`포스 담당자 표시` ON일 때만): 그날 `오픈`/`미들`/`마감`에 배정된 직원이 근무조별 칩으로 나오고, 이름을 누르면 포스 담당 ON(✓, `(포스)`)/OFF 토글(여러 명 가능). 근무조가 아닌 상태에는 켤 수 없고, 휴무 등으로 바꾸면 자동 해제. 배정된 근무조가 없으면 안내 문구만 표시.
  - 실시간 자동 저장 + 모달 뒤 달력의 줄·누적 윗첨자·`(포스)` 즉시 재계산. 하단 요약 한 줄(`오픈 3 · 미들 1 · 마감 3 · 포스 1 · 휴무 1`, 0명인 휴무/예외와 설정 OFF 근무조는 생략) + `닫기` / `저장 후 닫기`.
  - **`제출 완료`(읽기 전용) 상태**: 날짜 칸을 누르면 조회 전용 모달이 열리고 `제출 완료된 스케줄입니다. 읽기 전용으로 조회만 할 수 있습니다. (수정으로 되돌리면 편집할 수 있습니다.)` 안내, 상태 버튼·직원 칩·저장 버튼 비활성, 메모 readonly. 핸들러에서도 제출 상태 편집을 재차 차단합니다. `직원 관리`도 같은 안내만 표시.
  - 모바일(≤760px): 하단 시트(화면 하단에서 올라오는 시트)로 표시, 상태 버튼 44px·직원 칩 3열(큰 탭 영역)으로 엄지손가락 배정에 맞춤.
- **직원 명단 관리 모달** (`직원 관리`, 달력 화면 아래)
  - 달력 화면만 봐도 직원 추가·편집·삭제 가능: 추가 폼(이름 필수 · 표시 이름 · 직책 · 메모) + 기존 직원 행(이름·표시 이름·직책·메모 인라인 입력 → `저장`/`삭제`). 빈 이름 거부, 삭제는 확인 후(해당 직원 셀도 삭제). 기존 전체 표의 직원 추가/인라인 수정/삭제(✎/✕)도 그대로 유지.
- 직원 추가(전체 표: 이름 필수 · 표시 이름/직책/메모 선택, 빈 이름 거부) · 인라인 수정(✎) · 삭제(✕, 확인 후). 처음 미리보기에는 샘플 직원 명단이 들어 있으며(`샘플` 태그) 그대로 수정·삭제할 수 있습니다.
- **샘플 데이터**: 이미 저장된 `localStorage`가 완전히 비어 있을 때 첫 진입에 한해 첫 점포(둔산점)에만 예시 근무조(1~10일 오픈/미들/마감 + 여러 날 휴무로 윗첨자 ¹ ² ³ + 포스 담당 샘플 `서연(포스)`·`예진(포스)` 등), 날짜 메모(1일·25일), 월간 메모를 채워 사진 같은 결과물을 바로 보여 줍니다. 이미 저장된 데이터(빈 월만 있는 경우 포함)는 절대 덮어쓰지 않으며, 다음 달로 이동할 때는 샘플을 다시 넣지 않습니다.
- CSV(매트릭스): UTF-8 BOM(`\uFEFF`) · CRLF · RFC4180 인용, `= + - @ \t \r`(및 앞 공백 뒤 수식)로 시작하는 셀에 `'` 접두어로 수식 인젝션 방어. 날짜 칸에는 `오/미/마/휴/연/반/결` 기호(포스 담당은 `오(포)`/`미(포)`/`마(포)`, 예전 `pos` 셀은 `포`), 하단에 `일별 휴무 인원` 행과 `일별 근무조` 행(오픈/미들/마감 인원 + `포스 N` 담당자 수)이 함께 나갑니다. 파일명 `스케줄_<점포>_<YYYY-MM>.csv`.
- CSV(연장근무 기록): 관리자만 내려받기 가능. UTF-8 BOM · CRLF · 수식 인젝션 방어. `날짜, 요일, 직원, 시간 구분, 시간, 시간수(h), 사유, 수정일, 작성자` + 총 건수·총 시간. 파일명 `연장근무_<점포>_<YYYY-MM>.csv`.
- 반응형: ≤760px 에서 카드 1~2열, 탭 3등분, 전체 표·달력·연장근무 표는 가로 스크롤 + 40px 셀 높이 유지, 날짜 모달/직원 관리 모달은 하단 시트.
- **공장 4곳 파트별 휴무 달력 (v30 · 매장 화면과 다른 초심플 UI)** — `targetDef.kind === 'factory'` 화면은 매장 스타일(`오픈/미들/마감 + 포스`)이 아니라 **휴무만 체크하는 달력**입니다.
  - 상단 `미들 사용` / `포스 담당자 표시` 토글을 **숨기고**, 기본 탭은 매장과 같이 `월간 캘린더` | `전체 표` | `연장근무 관리` (인쇄 버튼 라벨은 `인쇄 (휴무 달력)`).
  - **월간 캘린더**: 날짜 칸에 `날짜 + 메모 → 파트별 휴무자만` 표시. 파트가 2개 이상이면 `빵,파이1: 서연¹ 지훈²`처럼 파트 라벨을 붙이고, **휴무 없는 파트는 생략**합니다. 파트가 1개인 공장(둔산·갤러리아)은 라벨 없이 이름 + 누적 윗첨자만 굵게. 연차·반차·결근은 작은 글씨 `연·반·결` 태그, 기준 초과는 빨강 + `!`(CSS).
  - **파트 필터**: 파트가 2개 이상인 공장 상단에 `파트 보기 [전체] [빵,파이1] …` 칩 — 전체 또는 특정 파트만 봅니다. 달력 아래 **파트별 휴무 누적 요약**(파트별 직원 `n/기준`, 초과 빨강) + `직원 관리` 버튼.
  - **날짜 클릭 모달 (공장 전용)**: `1. 배정할 상태를 먼저 선택하세요` → **휴무 · 연차 · 반차 · 결근 · 비우기**만(오픈/미들/마감/포스 없음, 기본 선택 `휴무`) → `2. 적용할 직원 이름을 누르세요` — 직원이 **파트별 섹션**(파트 라벨 + 인원)으로 묶여 있어 해당 파트 직원을 톡톡 눌러 바로 체크. 요약 줄은 `휴무 N · 연차 N` 형태. 제출 완료 시 읽기 전용 안내·비활성은 매장과 동일.
  - **전체 표**: 팔레트가 `휴 · 연 · 반 · 결 · 순환 · 지우기` 6개만(근무조 없음, 순환은 빈칸→휴→연→반→결→빈칸). 직원이 **파트별 그룹 행**(`빵,파이1  2명` 헤더 행)으로 묶여 표시됩니다. `일별 근무조` 행은 없고 `일별 휴무 인원` 행·`휴무 / 기준` 요약은 유지.
  - **직원 소속 파트**: 직원 추가 폼·인라인 수정·직원 관리 모달에 `소속 파트` 선택(공장만). 새 달 승계·정규화(`employee.part`)에서도 보존됩니다.
  - **CSV(공장)**: `직원, 파트, 직책, 메모, 1일…` 헤더에 파트 열 포함, `일별 근무조` 행 없음, BOM·수식 인젝션 방어·RFC4180 인용 그대로. 파일명 `스케줄_도안_2026-12.csv`.
  - 인쇄는 같은 초심플 달력(파트 라벨·윗첨자·파트별 누적·월간 메모)을 A4 가로 1장으로 출력합니다.
- **매장 · 공장 관리 (최고관리자 `hare01` 전용 · v30)** — 스케줄 허브 상단의 `⚙ 매장 · 공장 관리` 버튼. 비로그인·일반 직원에게는 `🔒 매장 · 공장 관리 [관리자 전용]`으로 표시되고 모달 자체를 렌더하지 않으며, **핸들러에서도 `account.isRoot === true`(최고관리자 hare01) 재검사**로 차단합니다.
  - 공통 마스터 `js/sites.js` — `localStorage('hare-ws-sites-v2')` 미리보기 저장(운영 DB 쓰기 0건). 인터페이스: `defaultMaster` · `normalizeMaster` · `getMaster` · `saveMaster` · `listTargets` · `addStore/updateStore` · `addFactory/updateFactory` · `addPart/updatePart` · `productionExtraCategories` · `canManageSites` · `createFirebaseAdapter`(미사용 이관용).
  - **매장**: 이름 수정 · 숨김/다시 보이기 · 새 매장 추가(이름 입력) → 허브 `매장` 섹션에 카드 자동 추가. 중복/빈 이름 거부, 숨긴 매장은 허브·대상 목록에서 빠지되 저장된 스케줄 데이터는 보존.
  - **공장**: 이름 수정 · 숨김/다시 보이기 · 새 공장 추가(이름 + 파트 목록). 파트 목록은 줄바꿈 또는 `/`로 구분(`빵,파이1 / 케이크` — 파트 이름 안의 쉼표는 허용). 파트가 비어 있으면 공장 이름 그대로 1파트.
  - **파트**: 기존 공장에 파트 추가 · 이름 수정 · 숨김/다시 보이기. 파트를 새로 만들면 생산일지 분류 키가 `공장명(파트명)`(예: `둔산(빵,파이1)`, `새공장(빵,파이1)`)으로 함께 만들어지고, 이름을 바꿔도 분류 키는 처음 이름 그대로 유지해 기존 연결을 끊지 않습니다.
  - **생산일지 연동 (`js/views/production.js`)**: 마스터의 보임 공장·보임 파트 중 `category`가 있는데 운영 `catData`에 아직 없는 분류만 **`미리보기 추가 분류`**로 분류 그리드 뒤에 병합 표시(`추가` 태그·점선 칩·`data-site-extra-note` 안내 `미리보기 추가 분류 N개 — 스케줄의 매장 · 공장 관리에서 추가된 공장·파트 분류… 운영 DB 분류 원본은 변경하지 않습니다`). 해당 분류를 열면 `스케줄의 매장 · 공장 관리에서 추가된 공장·파트 분류입니다. 미리보기에는 아직 등록된 품목이 없습니다.` 안내만 표시되고, `getCategories`/`catData` 원본은 건드리지 않습니다(운영 DB 쓰기 0건). 기본 마스터 4곳은 실제 19개 분류와 모두 일치하므로 추가 분류 0개입니다.
  - **허브 구분**: `매장 · 6곳`(근무조 · 포스 · 휴무) 섹션과 `공장 · 4곳`(파트별 휴무 달력) 섹션으로 나눠 카드 표시. 공장 카드에는 `파트 N개 · 이름…` 한 줄과 `휴무 달력 보기 →`가 추가됩니다.
- **연장근무 관리 탭** (매장 6곳 + 공장 4곳 = 전체 10곳 동일) — 2026-12-31 사용자 정정으로 `연차 관리`(연차 기록)를 **연장근무 작성란**으로 전면 교체
  - 권한: `canManageScheduleOvertime(account, storeId)` = `account.active === true` 이고 (`account.isRoot` | `role` 이 `super`/`admin`/`manager`/`store_manager` | `account.managedStores`/`account.stores`에 해당 점포 포함). 최고관리자 `hare01`(isRoot) 포함. 기존 `js/auth.js` 계정 필드(`active`, `isRoot`, `role`, `displayName`) 기준.
  - 입력 항목: **직원 선택**(명단 드롭다운 + 직접 입력 폴백) · **날짜(일별)**(`YYYY-MM-DD`, 조회 중인 달 범위) · **시간** · **사유**(최대 200자) → 추가/수정/삭제. 날짜순 목록 표, 상단 요약 바 `총 N건 · 총 N시간`(연장근무 합계), `↓ 연장근무 기록 CSV(엑셀)`.
  - **시간 프리셋** (`timeType`): `range` **시간 지정**(기본 선택 · 시작~종료 예 `18:00~20:00` → 2시간 자동 계산, 자정 넘김 지원 예 `22:00~01:00` = 3h) / `h1` 1시간 / `h1_5` 1.5시간 / `h2` 2시간 / `h3` 3시간 / `custom` 시간 직접 입력(0.5~12h). 연장근무 시간은 **0.5~12시간** 범위만 허용(범위 밖·형식 오류는 저장 거부 + 안내).
  - 권한 없는 일반 직원·비로그인: `연장근무 관리` 탭에 **🔒 연장근무 관리** + **🔒 연장근무 기록(시간·사유)은 해당 매장/공장 관리자만 확인·관리할 수 있습니다.** 잠금 안내만 표시하고 사유·시간·이름·목록·CSV를 DOM에도 렌더하지 않습니다. 저장/수정/삭제/CSV 액션도 핸들러에서 재검사로 차단.
  - **개인정보 보호**: 사유와 상세 시간은 월간 캘린더·인쇄 화면·대시보드에 절대 표시하지 않습니다(달력에는 기존 셀 상태인 `연`/`반` 이름만 표시).
  - 제출 완료된 스케줄에서도 연장근무 기록은 관리자가 계속 추가·수정할 수 있습니다(스케줄 셀 편집만 잠금).
  - **기존 `연`(연차) / `반`(반차) 셀 상태 코드는 실제 근무표 휴무 구분이라 그대로 유지**합니다(연장근무 탭과 무관).

### 10-3. 저장 구조 — localStorage 미리보기 ↔ 향후 Firebase 이관
- **공통 사업장·파트 마스터 (`js/sites.js`)**: `localStorage('hare-ws-sites-v2')`에 `{ version: 1, updatedAt, stores: [{ id, name, kind: 'store', hidden }], factories: [{ id, name, kind: 'factory', hidden, parts: [{ id, name, category, hidden }] }] }` 한 덩어리로 저장합니다. 기본값은 `config.stores`(6곳)·`config.factories`(공장 4곳 + 파트)에서 만들고, 저장값이 없거나 일부가 망가져 있어도 `normalizeMaster`가 기본값과 안전하게 병합합니다(크래시 없음). 향후 Firebase 이관 시 단일 경로 `hareharePortal/shared/sites`에 그대로 옮기며, **최고관리자(hare01) 전용 쓰기**로 잠급니다. 아래 규칙 초안은 아직 적용하지 않았습니다(운영 규칙 변경 0건).
- 운영 DB에 검증된 schedule 경로·쓰기 규칙이 없으므로 **v2는 운영 DB에 쓰지 않고** 브라우저 `localStorage('hare-ws-schedule-v2')`에 자동 저장합니다. 화면에는 항상 `미리보기 · 이 기기 저장` 배지와 안내 배너를 표시합니다.
- 저장 어댑터를 분리했습니다: `createLocalAdapter()`(현재 사용) / `createFirebaseAdapter()`(미사용, 이관용). 공통 인터페이스는 `subscribe(cb, errCb)` · `saveMonth(monthKey, storeId, record)`.
- 데이터는 월별·점포별 레코드 한 덩어리이며, Firebase 이관 시 그대로 `hareharePortal/shared/schedules/{YYYY-MM}/{storeId}` 문서가 됩니다:
  `{ target: 8, settings: { useMiddle: true, splitPos: true }, employees: [{ id, name, alias, role, memo, sample }], cells: { [empId]: { [day]: 'open'|'middle'|'close'|'pos'|'off'|'annual'|'half'|'absent' } }, dayNotes: { [day]: '새해첫날' }, monthMemo: '…', overtimeRecords: [{ id, empId, empName, date, timeType: 'range'|'h1'|'h1_5'|'h2'|'h3'|'custom', timeRange: '18:00~20:00', hours: 2, reason: '…', updatedAt, updatedBy }], status: 'draft'|'submitted', submittedAt, submittedBy: { id, name }, updatedAt }`
- 새 달을 열면 가장 가까운 이전 달의 명단·기준 휴무·근무조 설정을 승계하고 셀·날짜 메모·월간 메모·연장근무 기록은 빈 상태로 시작합니다(`ensureMonth` · `newMonthRecord`).
- **하위 호환**: 예전 미리보기 `localStorage`에 남아 있는 `leaveRecords`(연차 기록)는 크래시 없이 무시하며 `overtimeRecords`(연장근무 목록)와 섞지 않습니다(정규화 시 레코드에서 제외).
- **연장근무 기록(`overtimeRecords`)은 사유(민감 정보)를 포함하므로 서버 규칙에서 반드시 분리해야 합니다.** Realtime Database 규칙은 상위에서 허용한 `.read`를 하위에서 다시 막을 수 없으므로, 이관 시 `overtimeRecords`는 공개 스케줄 노드 밖의 관리자 전용 경로 `hareharePortal/shared/scheduleOvertime/{YYYY-MM}/{storeId}` 로 저장하고 `schedules/{month}/{storeId}` 에는 넣지 않는 것을 권장합니다(예: 어댑터에서 `overtimeRecords`를 분리 저장). 아래 초안은 그 구조를 전제로 합니다.
- **필요한 Realtime Database 규칙 초안** (아직 적용하지 않음 — 운영 규칙 변경 0건):
```json
"schedules": {
  ".read": true,
  "$month": {
    "$store": {
      ".write": "auth !== null && (auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2' || (root.child('hareharePortal/identity/profiles/'+auth.uid+'/active').val() === true))",
      ".validate": "newData.hasChildren(['target','employees','cells','status','updatedAt']) && newData.child('target').isNumber() && newData.child('target').val() >= 1 && newData.child('target').val() <= 31 && (newData.child('status').val() === 'draft' || newData.child('status').val() === 'submitted')",
      "$other": { ".validate": true }
    }
  }
},
"scheduleOvertime": {
  "$month": {
    "$store": {
      ".read": "auth !== null && (auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2' || (root.child('hareharePortal/identity/profiles/'+auth.uid+'/active').val() === true && (root.child('hareharePortal/identity/profiles/'+auth.uid+'/role').val() === 'admin' || root.child('hareharePortal/identity/profiles/'+auth.uid+'/role').val() === 'manager' || root.child('hareharePortal/identity/profiles/'+auth.uid+'/role').val() === 'store_manager')))",
      ".write": "auth !== null && (auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2' || (root.child('hareharePortal/identity/profiles/'+auth.uid+'/active').val() === true && (root.child('hareharePortal/identity/profiles/'+auth.uid+'/role').val() === 'admin' || root.child('hareharePortal/identity/profiles/'+auth.uid+'/role').val() === 'manager' || root.child('hareharePortal/identity/profiles/'+auth.uid+'/role').val() === 'store_manager')))",
      ".validate": "newData.hasChildren(['overtimeRecords'])"
    }
  }
}
```
  (월/점포 키 검증 `$month.matches(/^\d{4}-\d{2}$/)`, 허용 store 8곳 검증은 `orders` 규칙과 같은 방식으로 추가 권장. 점포별 `managedStores` 제한은 프로필에 필드를 추가한 뒤 규칙에 반영해야 합니다.)
- **`shared/sites` 규칙 초안 (공통 사업장·파트 마스터 · v30 — 아직 적용하지 않음 · 운영 규칙 변경 0건)**:
```json
"sites": {
  ".read": true,
  ".write": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'",
  ".validate": "newData.hasChildren(['stores','factories','updatedAt']) && newData.child('stores').isArray() && newData.child('factories').isArray()",
  "stores": {
    "$storeId": {
      ".validate": "newData.hasChildren(['id','name','kind','hidden']) && newData.child('kind').val() === 'store' && newData.child('name').isString() && newData.child('name').val().length >= 1 && newData.child('name').val().length <= 30"
    }
  },
  "factories": {
    "$factoryId": {
      ".validate": "newData.hasChildren(['id','name','kind','hidden','parts']) && newData.child('kind').val() === 'factory' && newData.child('parts').isArray()",
      "parts": {
        "$partId": {
          ".validate": "newData.hasChildren(['id','name','category','hidden']) && newData.child('name').isString() && newData.child('name').val().length >= 1 && newData.child('name').val().length <= 40"
        }
      }
    }
  }
}
```
  (`sites`는 공개 읽기 / **최고관리자 Firebase UID(`hare01` = `2gGRDUrXlyNwMpw1xpLA3iH35Fd2`)만 쓰기** — 매장·공장·파트 추가/수정/숨김은 앱에서도 `account.isRoot === true`만 허용합니다. `category`는 생산일지 분류 키 `공장명(파트명)`이며, 운영 DB의 `productionDiary/data/catData` 원본과는 별개로 유지됩니다. 이관 시 `productionDiary` 쓰기 규칙도 관리자 전용으로 잠가야 합니다.)
- 관련 테스트: `smoke_schedule_v2.py`, `check_skeleton_v2.py`.

### 10-4. 직원 연락처 및 서류 (v31 → v32 · 2026-12-31)

**기존 main / DB 조사 결과**
- 운영 `main`의 `view-docs`(직원 연락처 및 서류)는 "사내 문서함 및 주소록 데이터베이스가 연동됩니다." 안내 문구만 있는 **빈 화면**이었습니다(실제 연락처·사업자·서류 데이터 0건).
- `hareharePortal/shared/contacts` · `shared/documents` · `shared/stores` · `shared/storeContacts` · `shared/employees` 등 후보 경로는 `FIREBASE-IDENTITY-RULES.md`의 규칙에 없고, 2026-12-31 읽기 전용 GET 결과 모두 **HTTP 401 (Permission denied)**였습니다. → v2는 운영 DB에 쓰지 않고 브라우저 `localStorage('hare-ws-contacts-v2')` 미리보기 저장만 사용합니다(**운영 DB 쓰기 0건**).

**v2 화면 (`js/views/contacts.js`)** — `#/contacts` (`?store=<id>` 로 점포/사무실 바로 진입, `?q=<검색어>` 로 검색 결과 진입)
- **탭 7곳 = 매장 6곳 + 사무실**: 매장 목록은 `js/sites.js`의 `listTargets()` 중 `kind === 'store'`를 그대로 읽습니다(`둔산 · 갤러리아 · 도안 · 유성 · 건양대병원 · 둔곡`). 그 뒤에 **`사무실`(`id: 'office'`)** 탭을 기본으로 붙입니다(총 7탭). 최고관리자가 스케줄의 `매장 · 공장 관리`에서 매장을 추가하면 이 화면의 탭에도 **자동으로** 나타나고(사무실은 항상 마지막), 숨긴 매장은 탭에서 빠집니다(저장된 연락처 데이터는 보존).
- **섹션 순서 (v32)**: 점포 탭/검색창 바로 아래 **① 담당자 연락처(최상단!)** → **② 사업자 정보 · 통장/계좌 정보(2열 카드, 모바일 1열)** → **③ 서류 · 참고 자료**. 섹션마다 흩어져 있던 `✎ 수정` · `+ 서류 추가` · `+ 담당자 추가` 버튼은 없앴고, 관리자는 상단 헤더 우측의 통합 **`+ 등록`** 버튼 하나로 등록·수정합니다(서류 행의 작은 `✎` · `✕` 만 유지, 담당자는 행 클릭 팝업의 `✎ 수정` · `✕ 삭제`).
- **통합 `+ 등록` 모달**: 상단 헤더 우측(모바일에서는 전체 너비) `+ 등록` → 모달 안에 **점포 · 사무실 선택 드롭다운**(기본값: 현재 열려 있는 점포, 7곳=`js/sites.js` 매장 6곳+사무실) + **3개 탭 `담당자 추가` | `사업자 · 통장 · 기본 수정` | `서류 추가`**. 점포를 바꾸면 그 점포의 사업자·통장 정보가 바로 불러와집니다. 저장하면 그 점포로 화면이 전환됩니다. 모달을 닫으면 Esc · 배경 클릭.
  - `담당자 추가`: **구분** 드롭다운(`매장 · 공장 · 1공장 · 2공장 · 공장(케익) · 배송 · 포장 · 관리부` 프리셋 + `직접 입력` 칸) · **직급** 드롭다운(`대표 · 이사 · 전무 · 상무 · 실장 · 부장 · 차장 · 과장 · 팀장 · 선임대리 · 대리 · 주임` + `직접 입력`, 드롭다운 선택 시 직급 입력칸에 자동 반영) · 이름 · 연락처 · 메모. 수정 시 기존 값이 미리 채워집니다.
  - `사업자 · 통장 · 기본 수정`: 상호 · 대표자 · 사업자등록번호 · 개업일 · 업태/종목 · 주소 · 매장 전화 · **팩스(선택) · 이메일(선택)** · 사업자 메모 + 은행 · 계좌번호 · 예금주 · 정산 메모.
  - `서류 추가`: 제목 · 메모 · 링크(Drive 등 http/https) · 선택적 이미지 미리보기(480px JPEG·320KB 제한, 이 기기에만 저장). 이미지 미리보기를 그려 다시 그려도 입력 중이던 제목·메모·링크는 유지합니다.
- **담당자 연락처 (최상단 · 직급 · 이름 · 연락처 · 메모)**: PC는 표, 모바일(≤760px)은 카드 리스트. **행/카드/번호를 누르면** 액션 팝업 — 제목 `<직급> <이름>`, `<점포> · <구분>` 라벨, 번호 크게 표시, 안내 `이 번호로 연결하거나 복사할 수 있어요.`, 버튼 3개: **📞 전화 걸기**(`tel:<숫자만>`) · **💬 문자 보내기**(`sms:<숫자만>`) · **📋 번호 복사**(클립보드 + `복사했어요!` 토스트, `execCommand` 폴백). 관리자에게는 같은 팝업 하단에 `✎ 수정` · `✕ 삭제`. Esc · 배경 클릭으로 닫힙니다.
- **담당자 하위 구분(`group`)**: 기존 `'store'` → `'매장'`, `'factory'` → `'공장'`으로 자동 변환(하위 호환, `group`이 없으면 `매장`). 그 외는 유연한 문자열(프리셋 8종 + 직접 입력). 검색·CSV·액션 팝업에 모두 반영됩니다.
- **보기 토글 (담당자 목록 상단)**:
  - **`매장 · 구분별` (기본)**: 그 점포에 실제 있는 구분만 순서대로 섹션 표시 — `매장 → 배송 → 포장 → 공장 → 1공장 → 2공장 → 공장(케익) → 관리부 → 기타`. 각 섹션은 직급순 정렬, 소제목 색상(매장 코랄 · 공장계열 파랑 · 배송/포장 초록 · 관리부 슬레이트 · 기타 회색).
  - **`전체 직급순`**: 모든 구분을 합쳐 단일 표로 **직급순 정렬**하고 각 행에 작은 `매장`/`공장` 텍스트 태그 표시.
- **직급 정렬 순서**: `대표 → 이사 → 전무 → 상무 → 실장 → 부장 → 차장 → 과장 → 팀장 → 선임대리 → 대리 → 주임 → 그 외(가나다순)` (같은 직급은 이름 가나다순).
- **파스텔 직급 배지 (다크모드 대비 유지)**: `대표`/`이사` 딥 블루(흰 글씨) · `전무` 중립/실버 · `상무` 연한 회보라/그레이 · `실장`/`과장` 파스텔 노랑 · `부장` 파스텔 연두 · `차장` 파스텔 주황/피치 · `팀장` 파스텔 코랄/레드 · `선임대리`/`대리` 파스텔 하늘 · `주임` 파스텔 연분홍 · 그 외 중립 회색.
- **사업자 정보 카드**: 상호 · 대표자 · 사업자등록번호(`복사`) · 개업일 · 업태·종목 · 사업장 주소(`복사`) · 매장 전화(`연결`/`복사`) · **팩스(`복사`)** · **이메일(`메일` mailto · `복사`)** · 메모. 팩스/이메일은 사무실(`office`) 또는 값이 있는 점포에 표시됩니다. **통장/계좌 카드**: 은행 · 계좌번호(`복사`) · 예금주 · 정산/용도 메모. PC 2열 / 모바일(≤760px) 1열.
- **서류 · 참고 자료**: 제목 + 메모 + 외부 링크(열기·다운로드) + 선택적 이미지 미리보기. PDF·문서 파일은 업로드하지 않고 Drive 같은 링크로 등록합니다. 이미지는 브라우저에서 최대 480px JPEG(품질 0.72)로 줄여 `data:image/...` 형태로 이 기기에만 저장하며, 320KB 를 넘으면 거부합니다(운영 DB·외부 업로드 0건). 링크는 `http(s)`만 허용하고 `javascript:` 같은 스킴은 차단합니다.
- **전체 검색**: 상단 검색창 하나로 이름 · 직급 · **구분** · 연락처(표시/숫자) · 사업자등록번호 · 은행 · 계좌 · 주소 · 팩스 · 이메일 · 점포명 · 서류 제목을 모든 점포·사무실에서 찾습니다. 결과는 담당자 목록과 점포 정보 카드로 나뉘고, 담당자를 누르면 바로 액션 팝업이 열립니다.
- **전화번호 표기**: `01012345678` → `010-1234-5678`, `0421234567` → `042-123-4567`, `0212345678` → `02-1234-5678`, `15881234` → `1588-1234`, `+82 10 1234 5678` → `+82-10-1234-5678`. `tel:`/`sms:` 에는 숫자와 맨 앞 `+`만 남겨 넣으므로 스킴 주입(`javascript:` 등)이 불가능하고, 숫자가 3자리 미만/20자리 초과면 링크를 만들지 않습니다.
- **권한**: 조회·검색·연락·복사는 미리보기 열람 포함 누구나. **사업자/통장 수정 · 서류 추가/수정/삭제 · 담당자 추가/수정/삭제 · CSV 내보내기**는 `canManageContacts(account, storeId)` = `active === true` 이고 (`isRoot` | `role ∈ super/admin/manager/store_manager` | `managedStores` 포함)일 때만. 비관리자 화면은 `+ 등록` 버튼과 CSV·편집 버튼을 렌더하지 않고 `🔒 등록·수정은 관리자만 가능` 만 보이며, **핸들러(등록 모달 저장 포함)에서도 선택한 점포 기준으로 `canManageContacts` 를 재검사**해 토스트로 차단합니다. 모달 입력 중 계정 권한이 바뀌어도 저장이 차단됩니다.
- **민감 정보 안내**: 화면 상단에 `민감 정보` 배지 + `사업자등록번호 · 계좌번호 · 개인 연락처가 들어 있는 화면입니다…` 안내, 그리고 항상 `미리보기 · 이 기기 저장` 배지를 표시합니다.
- **첫 진입 예시 데이터**: `localStorage` 키가 **아예 없을 때만** 7곳에 `(예시)` 가상 값(상호 `둔산점(예시)`, 사업자등록번호 `000-00-00000`, 매장 전화 `042-000-0000`, 사무실 팩스 `042-000-0001` · 이메일 `office@example.com`, 은행 `예시은행`, 계좌 `000-00-00000`, 담당자 `(예시)김하레` / `010-0000-0001` 등, 서류 `사업자등록증(예시)` 등)을 넣어 화면 구성을 바로 볼 수 있게 합니다. 매장 샘플은 `매장`+`공장` 담당자를 함께 시딩하고, 도안은 `매장/배송/포장/공장(케익)`, 유성은 `매장/1공장/2공장`, 사무실은 `관리부`(대표·상무·실장·선임대리·주임) 예시를 둡니다. **실제 직원 이름·휴대폰·매장/사무실 전화·팩스·이메일·실제 계좌번호는 절대 넣지 않았고**, 이미 저장된 값(빈 점포 포함)은 절대 덮어쓰지 않습니다(`group` 없는 기존 데이터는 `매장`으로 표시).
- **CSV**: `↓ 현재 점포 CSV` · `↓ 전체 점포 CSV` (관리자만). UTF-8 BOM · CRLF · RFC4180 인용, `= + - @ 탭 CR` 로 시작하는 셀에 `'` 접두어(수식 인젝션 방어). 첫 블록은 점포별 사업자·통장 정보(팩스 · 이메일 포함), 두 번째 블록은 담당자 연락처(`점포, 구분, 직급, 이름, 연락처, 메모`) — `구분` 열에 `매장`/`공장` 등이 들어갑니다. 파일명 `연락처_<점포>.csv` · `연락처_전체.csv`(금지 문자 치환).
- 관련 테스트: `smoke_contacts_v2.py`(7탭 연동·구분 프리셋·섹션 순서·직급 12단계 정렬/배지·보기 토글·통합 `+ 등록` 모달(점포 선택/3탭/저장/권한 재검사)·검색·포맷/스킴 방어·권한·CRUD·샘플 시딩/보존·실제 개인정보 0건·CSV 구분 열·XSS·DB 쓰기 0건), `check_skeleton_v2.py`.

**저장 구조 — localStorage 미리보기 ↔ 향후 Firebase 이관**
- `localStorage('hare-ws-contacts-v2')` 한 덩어리:
  `{ version: 1, updatedAt, sample, stores: { [storeId]: { sample, biz: { name, owner, bizNo, openDate, bizType, address, phone, fax, email, memo }, bank: { bank, account, holder, memo }, docs: [{ id, title, memo, url, image }], staff: [{ id, group, rank, name, phone, memo }] } } }` — `storeId` 에는 매장 6곳 id + `office`(사무실). `group` 이 없는 기존 데이터는 정규화 시 `'매장'` 으로 변환됩니다.
- 저장값이 깨져 있으면 원본을 `hare-ws-contacts-v2-backup` 에 보관하고 예시 데이터로 안전 복구합니다(크래시 없음). `normalizeData` 가 모든 필드를 trim·길이 제한·스킴 검증 후 정규화합니다.
- **향후 Firebase 이관 시 경로**: `hareharePortal/shared/storeContacts/{storeId}` (점포별 문서 하나 = 위 `{ biz, bank, docs, staff }`). `createFirebaseAdapter()` 는 이관용 자리만 잡아 둔 미사용 어댑터입니다.
- **필요한 Realtime Database 규칙 초안** (아직 적용하지 않음 — 운영 규칙 변경 0건):
```json
"storeContacts": {
  "$storeId": {
    ".read": "auth !== null && (auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2' || root.child('hareharePortal/identity/profiles/'+auth.uid+'/active').val() === true)",
    ".write": "auth !== null && (auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2' || (root.child('hareharePortal/identity/profiles/'+auth.uid+'/active').val() === true && (root.child('hareharePortal/identity/profiles/'+auth.uid+'/role').val() === 'admin' || root.child('hareharePortal/identity/profiles/'+auth.uid+'/role').val() === 'manager' || root.child('hareharePortal/identity/profiles/'+auth.uid+'/role').val() === 'store_manager')))",
    ".validate": "newData.hasChildren(['biz','bank','docs','staff']) && newData.child('biz').hasChildren(['name','bizNo']) && newData.child('docs').isArray() && newData.child('staff').isArray()",
    "biz": {
      "bizNo": { ".validate": "newData.isString() && newData.val().length <= 40" },
      "phone": { ".validate": "newData.isString() && newData.val().length <= 40" },
      "$other": { ".validate": true }
    },
    "bank": {
      "account": { ".validate": "newData.isString() && newData.val().length <= 60" },
      "$other": { ".validate": true }
    },
    "staff": {
      "$staffId": {
        ".validate": "newData.hasChildren(['name','phone']) && newData.child('name').isString() && newData.child('name').val().length >= 1 && newData.child('name').val().length <= 40 && newData.child('phone').isString() && newData.child('phone').val().length <= 40"
      }
    },
    "docs": {
      "$docId": {
        ".validate": "newData.hasChildren(['title']) && newData.child('title').isString() && newData.child('title').val().length >= 1 && newData.child('title').val().length <= 120"
      }
    }
  }
}
```
  (**읽기: 승인된 활성 직원 이상 / 쓰기: 최고관리자 또는 관리자 계열 역할만.** 사업자·계좌·개인 연락처가 들어 있으므로 `shared` 아래 다른 노드처럼 `.read: true` 공개 읽기는 절대 쓰지 않습니다. 점포별 담당 관리자 제한은 프로필에 `managedStores` 필드를 추가한 뒤 `$storeId` 조건에 반영해야 합니다.)

### 10-5. Firebase 실시간 동기화 스위치 ON (root-v2 · 2026-12-31)
- 도림님이 Firebase 콘솔에 `downloads/firebase-rules-v2-ready.json` 규칙을 게시한 뒤(읽기 전용 GET 검증: `sites` 200 null · `catalog` 200 551개 · `storeContacts`/`scheduleOvertime`/`productSubmissions`/`schedules` 401), `js/sites.js` · `js/views/schedule.js` · `js/views/contacts.js`의 Firebase 어댑터를 실제로 켰습니다.
- 공통 분기: `WS.store.db`가 연결되어 있고 `typeof WS.store.ref === 'function'`이면 `firebaseAvailable() === true` → 실시간 모드. 단위/QuickJS 테스트·오프라인에서는 기존 localStorage 미리보기 어댑터로 그대로 동작합니다(`js/store.js`가 `db`·`ref`를 export).
- `js/sites.js`: `hareharePortal/shared/sites` 실시간 `onValue` 구독. DB가 `null`이면 메모리 기본값(매장 6 + 공장 4 · 파트 11개 · 분류 매핑 9개)만 표시하고 자동 write 0건. 최고관리자(hare01)가 저장할 때만 `set`. 스케줄 화면도 `sites.subscribeMaster`로 다른 기기 변경을 즉시 반영.
- `js/views/schedule.js`: `schedules/{YYYY-MM}/{storeId}` 실시간 구독·저장 + 연장근무 기록(`overtimeRecords`, 사유 포함)은 `scheduleOvertime/{YYYY-MM}/{storeId}` 관리자 전용 경로에 분리 저장(메인 문서에는 넣지 않음). 비로그인/401 → `로그인 후 스케줄을 볼 수 있습니다` 잠금 안내(샘플·localStorage 미리보기와 섞지 않음). 빈 점포/월은 깨끗한 빈 명단 + `직원 관리에서 직원을 추가하세요` 안내(샘플 직원 자동 시딩·자동 write 0건). 배지는 `실시간 동기화` / 비로그인 `로그인 필요`.
- `js/views/contacts.js`: `storeContacts/{storeId}` 실시간 구독·저장. 비로그인/비승인(401) → `🔒 직원 연락처 및 서류는 승인된 직원만 열람할 수 있습니다. (로그인 필요)`만 표시하고 `(예시)` 샘플을 절대 시딩하지 않음. 승인 + 빈 점포 → 깔끔한 빈 상태 + 관리자 `+ 등록 버튼으로 첫 담당자·사업자·통장·서류를 등록하세요` 안내. 배지는 `실시간 동기화` / 비로그인 `로그인 필요`.
- 관련 테스트: `smoke_firebase_sync_v2.py`(31 checks, QuickJS 목 DB), 기존 회귀 1,114 checks.

### 10-6. 포장실 경유 흐름 설정 · 원산지 선택값 실시간 동기화 ON (root-v3 · 2026-12-31)
- **추가 규칙 게시 없이** 이미 열려 있는 `hareharePortal/shared/productionDiary`(읽기/쓰기 공개) 와 `shared/catalog`(읽기 공개 · 쓰기 hare01/active admin) 아래 자식 노드만 사용합니다.
- `js/views/production.js` — **`hareharePortal/shared/productionDiary/flowSettings`** 실시간 구독·저장:
  - 값 형식 `{ flowConfig, itemFlows, updatedAt }`. `WS.store.db` 연결 시 `onValue`로 전 기기 즉시 반영, 흐름 설정 모달에서 저장하면 이 노드에 `set`.
  - DB가 `null`이면 **자동 write 0건** — 기본값(또는 이 기기 `localStorage('hare-ws-production-flows')` 참고값 + `이 기기 설정 가져오기` 버튼, 클릭 시에만 1회 write)으로 표시. 안내 문구는 `실시간 동기화 (전 기기 반영)` / 배지 `실시간 동기화`.
  - 테스트/오프라인(`WS.store.db` 없음)에서는 기존 `localStorage` 미리보기·`data.flowConfig` 경로 그대로 유지.
- `js/products.js` · `js/views/origin.js` · `js/views/showcard.js` — **`hareharePortal/shared/catalog/originSelection`** 실시간 동기화:
  - `products.js`가 로드 시 `onValue`로 구독(읽기 전용·자동 write 0건)하고 `getOriginSelection()`/`getActiveOrigin()`이 전 기기 선택값을 공유. DB가 `null`이면 기본 원산지만 표시.
  - 관리자(`isRoot` 또는 `active && role === 'admin'`)가 원산지 버전을 선택할 때만 `originSelection` 자식 노드에 `{ canonicalId: optionKey }` 맵을 `set`. 비관리자는 읽기 전용 안내(저장 차단).
  - `origin.js` 안내 배지: 실시간 모드 `실시간 동기화` + `선택값은 관리자 저장 즉시 전 기기(원산지·쇼카드)에 반영됩니다.` / 오프라인은 기존 `v2 미리보기 · localStorage` 안내 유지.
- `js/views/contacts.js`: 등록 모달 정보 탭 힌트를 실시간 모드 `저장하면 승인된 직원 기기에 실시간으로 반영됩니다.` / 오프라인 기존 문구로 분기.
- `sw.js` 캐시 `hare-ws-v2-root-v3`.
- 관련 테스트: `smoke_firebase_sync_v2.py` 63 checks(신규 production·originSelection·힌트 검증 32건 추가), 기존 회귀 1,114 checks.

### 10-7. 품목 관리 `한눈에 표 보기` 드래그 앤 드롭 순서 변경 (root-v4 · 2026-12-31)
- **정렬 필드**: 기존 `orderRanks` 재사용. 전지점 모드는 `orderRanks.regular`, 둔곡 단독 모드는 `orderRanks.dungok`(0..n-1 정수). 기존 데이터에 `orderRanks`가 없으면 지금처럼 분류 → 이름순 fallback으로 표시되고, 드래그한 분류의 제품에만 순서값을 부여합니다.
- **UI (`js/views/order.js` · `css/theme.css`)**: `한눈에 표 보기`의 각 품목 셀 왼쪽에 `⋮⋮` inline SVG 손잡이(`.omg-grip`) 추가. 같은 카테고리 안에서만 드롭 허용(다른 카테고리 행으로 드롭 차단 — 분류 변경 사고 방지). 검색어 입력 중에는 드래그 잠금 + 상단 안내 한 줄(`.omg-matrix-search-note`).
- **입력 방식**: PC 마우스는 HTML5 Drag & Drop(`dragstart`/`dragover`/`drop`/`dragend`), 모바일·터치는 Pointer Events(`pointerdown`/`pointermove`/`pointerup`/`pointercancel` + `elementFromPoint` + 떠 있는 고스트 칩). 드래그는 품목 셀의 손잡이에서만 시작하므로 점포 셀 `✓/–` 클릭 토글과 충돌하지 않습니다.
- **드래그 표시**: 잡은 행 `.is-dragging`(반투명+강조), 드롭 대상 행 위/아래 `.drop-before`/`.drop-after` 액센트 라인, 드래그 중 점포 셀 버튼 클릭 차단(`.is-drag-active`).
- **저장**: 기존 `[변경사항 저장]` 흐름 그대로 — 변경된 제품의 `products/{key}/orderRanks/{regular|dungok}` 필드만 최소 multi-path patch로 `shared/catalog`에 저장(전체 catalog 덮어쓰기 없음, 다른 필드 보존). 저장 후 `한눈에 표 보기` · `점포별로 보기` · `제품별 편집` · 발주표(전지점·개별 점포·둔곡 단독) 모두 같은 순서로 즉시 갱신됩니다.
- `sw.js` 캐시 `hare-ws-v2-root-v4`.
- 관련 테스트: `smoke_views.py` 308 checks(신규 드래그 19건 추가), 기존 회귀 1,177 checks 통과.

### 10-8. 스케줄 입사일 연차 자동 계산·보정 · 문구 개선 · 배합표 제품 검색 아코디언 (root-v5 · 2026-12-31)
- **`js/views/schedule.js` — 입사일 기반 연차 자동 계산** (도림님 노션 수식 그대로):
  - 직원 필드 추가(기존 데이터·직원과 100% 하위 호환): `hireDate` (`YYYY-MM-DD`, 선택·빈칸 허용) · `leaveAdjust` (숫자, 기본 0, 0.5 단위, ±365일) · `leaveAdjustMemo` (짧은 메모, 선택). `normalizeRecord` · `addEmployee` · `updateEmployee` · `newMonthRecord`(다음 달 승계) 모두 반영.
  - `computeAnnualLeaveQuota(emp, refDate)`: 입사 당해 연도 → 입사일~기준일 **만 개월 수**(`floor`, 음수 방지), 이후 연도 → `min(15 + floor((기준연도 - 입사연도 - 1) / 2), 25)`, 입사 전 연도 → 0. `total = max(0, base + leaveAdjust)`(0.5 단위). 입사일 미입력 시 `base: null` · 보정만 있으면 `total = max(0, 보정)`.
  - **기준일**: 보고 있는 연도가 올해면 오늘, 과거/미래 연도면 그 해 `12-31`.
  - `computeAnnualLeaveUsage(data, storeId, emp, year)`: 보고 있는 연도의 해당 점포/공장 전체 월(`YYYY-*`) 데이터에서 `annual`(1) + `half`(0.5) 합산(월별 직원 id가 바뀐 달은 같은 이름으로 연결). `remaining = total - usedYear`, 0 미만이면 빨강 초과 표시.
  - **표시**: `전체 표` 우측 요약 열 `연차 13 / 17일`(초과 시 `연차 초과 2.5일` 빨강) · `월간 캘린더` 하단 누적 요약 칩 `연차 잔여 13일`(인쇄 제외 `sched-no-print`) · `직원 관리` 모달 행별 `부여 17일 (자동 15 + 보정 2) · 사용 4일 · 잔여 13일` 실시간 요약 + `입사일`·`연차 보정(±일)`·`보정 메모` 입력칸. 직원 추가 폼과 `전체 표` 인라인 편집에서도 입사일·보정 입력 가능.
- **`직원 관리` 버튼 상단 툴바 추가** (`data-emp-manage-top`) + 빈 명단 안내 문구 통일:
  - 월간 캘린더 `아직 등록된 직원이 없습니다. 위 [직원 관리] 버튼에서 직원을 추가하세요.` · 전체 표 `아직 등록된 직원이 없습니다. 위 입력칸이나 [직원 관리]에서 직원을 추가해 주세요.` · 날짜 모달 `등록된 직원이 없습니다. 상단 [직원 관리]에서 먼저 직원을 추가해 주세요.`
- **`js/views/production.js` — 예전 생산일지 안내 문구 순화**: 배너 `예전 생산일지 기록을 불러와 보여주고 있어요. 오늘 수량을 입력하고 [생산일지 저장]을 한 번 누르면, 예전 기록 전체가 새 저장소로 자동 함께 옮겨집니다.` / 이관 확인 팝업 개발자 용어 제거(한 번만 옮기면 다음부터 뜨지 않는다는 안내).
- **`js/views/recipe.js` — 제품 연결 / 제품명 검색 기본 접힘 아코디언**: `data-recipe-picker-accordion` 헤더(`제품 연결 · 선택된 제품 없음` 또는 `제품 연결 · 모니닝빵` + 카테고리·판매가 요약 + `검색 열기 ▾`/`접기 ▴`) 클릭으로 검색 입력칸·결과 목록 펼침. 제품을 선택하면 자동으로 다시 접힘. 검색어가 남아 있으면 펼쳐진 상태로 렌더.
- `sw.js` 캐시 `hare-ws-v2-root-v5`.
- 관련 테스트: `smoke_schedule_v2.py` 293 checks(신규 24건), `smoke_recipe_v2.py` 108 checks(신규 4건), `smoke_views.py` 311 checks(신규 3건), `smoke_firebase_sync_v2.py` 63 checks(문구·캐시 갱신), 기존 회귀 전부 통과.

### 10-9. 매장·공장 관리 기본 접힘 아코디언 + 월별 법정공휴일·공지 (root-v6 · 2026-12-31)
- **`매장 · 공장 관리` 모달 아코디언 (`js/views/schedule.js` · `css/theme.css`)**:
  - `매장 · 6곳` 섹션 · `공장 · 4곳` 섹션 · 각 공장 카드 안의 `도안 · 3파트` 파트 목록을 기본 접힘 아코디언(`data-action="sm-toggle"` · `data-sm-toggle="stores|factories|parts:<공장id>"` · `aria-expanded` · `data-sm-panel` hidden · `펼치기 ▾`/`접기 ▴`)으로 정리. 열림 상태는 `state.smOpen`(기본 `{}` = 모두 접힘). 행·입력칸은 DOM에 유지되어 저장 후에도 상태 보존.
- **월별 법정공휴일 수 + 고정 공지 메모 (`data.notices[YYYY-MM]`)**:
  - `normalizeMonthNotice({ holidays, memo })` — 공휴일 0~31 정수, memo 공백·줄바꿈 정리 최대 200자, 둘 다 비면 null(삭제).
  - **저장 경로(실시간)**: `hareharePortal/shared/schedules/{YYYY-MM}/_notice` (전 점포·공장 공통 키). 기존 게시된 `schedules/$month/$store` 규칙 검증(`target` 1~31 숫자 · `status` draft|submitted)을 맞추기 위해 `target: 1, status: 'submitted', holidays, memo, updatedAt, updatedBy` 를 저장하고, `buildData`는 `_` 로 시작하는 키를 스케줄 레코드에서 제외합니다. 쓰기 권한은 게시된 규칙과 동일(최고관리자 hare01 또는 active admin — `canManageMonthNotice`). DB가 비어 있어도 자동 write 0건.
  - **오프라인/테스트**: `localStorage('hare-ws-schedule-v2').notices` fallback.
  - **표시**: 점포·공장 스케줄 화면 상단 배너 (`data-sched-month-notice` · `2026년 12월 · 법정공휴일 3일 · 1/1 신정 · 1/11 시무식`) — `sched-no-print`를 붙이지 않아 **A4 인쇄 헤더에도 그대로 출력**(인쇄 전용 축소 스타일 별도). 월간 캘린더·전체 표·어느 탭에서나 동일.
  - **편집**: 점포 화면 툴바 `월별 공휴일·공지` 버튼(관리자만, `data-notice-open-top`) → 전용 모달(`data-notice-modal` · `data-notice-field="holidays|memo"` · 저장 → `notice-save`), 또는 `매장 · 공장 관리` 모달의 `월별 공휴일 · 공지` 섹션(`data-sm-notice-holidays` · `data-sm-notice-memo` · `sm-notice-save`). 0일·빈 메모로 저장하면 공지 삭제.
- `sw.js` 캐시 `hare-ws-v2-root-v6` (루트 `main` 서비스워커 동일).
- 관련 테스트: `smoke_schedule_v2.py` 306 checks(root-v6 신규 13건), `smoke_firebase_sync_v2.py` 66 checks(신규 3건: `_notice` 구독·저장·레코드 제외), 기존 회귀 전부 통과.

### 10-10. 재료·원산지 통합 저장소 + AI 라벨 판독 + 원라벨·배합표·쇼카드 3곳 실시간 연동 (root-v7 · 2026-12-31)
- **데이터 모델 — `hareharePortal/shared/catalog/ingredients/{id}`** (이미 게시된 `shared/catalog` 공개 읽기 · 관리자 쓰기 규칙 아래 자식 노드, 규칙 재게시 불필요):
  - `{ id: 'ing-…', ingredientName, productName, origin, weight, ingredients, allergens[], importer, labelImageDataUrl, updatedAt, updatedBy }`
  - 기존 `products` · `stores` · `categories` · `orderCatalogVersion` · `originSelection` 노드는 건드리지 않습니다. 로드·구독은 읽기만 하며 자동 write 0건, 저장·삭제는 관리자(최고관리자 hare01 또는 active admin)가 버튼을 누를 때만 실행합니다. 오프라인/테스트(`WS.store.db` 없음)는 `localStorage('hare-ws-ingredients-preview')` 미리보기.
- **`js/ingredients.js` 신규 모듈 (`WS.ingredients`)**:
  - 정규화(`normalizeIngredient` · `normalizeAllergens`), 원산지 포맷(`formatOriginLabel` — '미국' → '미국산', 복수 원산지 지원), 표시 제목(`displayTitle` — `호두(미국산)`), 매칭(`findByIngredientName` · `matchForProduct` — 제품 `origins` · `배합표` 재료명과 라이브러리 재료명 자동 연결).
  - **라벨 사진 자동 압축**: `<input type="file" accept="image/*">`(모바일 촬영 · 사진 보관함 모두 가능) → canvas로 최대 900px(800~1000px 범위) · JPEG quality 0.68 · 120KB 이하가 될 때까지 품질/크기 조절 → `data:image/jpeg;base64,…` 저장.
  - **AI 자동 판독**: Worker URL을 `shared/catalog/ingredientsMeta/ocrWorkerUrl`에 저장(관리자만 수정 · 자동 write 0건), 오프라인/테스트는 `localStorage('hare-ws-ocr-worker-url')` fallback. 요청 `POST { imageBase64, mimeType }` → 응답 `{ ok: true, result: { ingredientName, productName, origin, weight, ingredients, allergens, importer, rawNotes } }` → 등록/편집 폼 칸 자동 채움. Worker 미설정 시 `AI 판독 설정에 Cloudflare Worker 주소를 먼저 연결해 주세요.` 안내 후 수동 입력·사진 압축 저장·3곳 연동은 그대로 동작.
  - 공통 UI: 라이브러리 탭 HTML(`libraryTabHtml` — 툴바 · AI 설정 모달 · 등록/편집 폼 · 카드 목록 · 검색), 재료 선택 항목(`pickItemHtml`), 라벨 확대 라이트박스(`openLightbox`), 전체화면 마운트(`mountLibrary`).
- **원산지(원라벨 관리) `js/views/origin.js`**: `재료 · 라벨 라이브러리` 탭 추가(`data-origin-tab="library"`, `#/origin?tab=library` 딥링크). 툴바 `＋ 재료·라벨 등록` · `AI 판독 설정` · Worker 연결 배지, 사진 미리보기/압축 정보 · `AI 자동 판독` 실행 버튼, `재료명(원산지)` 카드 · 썸네일 클릭 확대 · 편집/삭제, 비관리자 읽기 전용 안내.
- **배합표 `js/views/recipe.js`**: 각 재료 행 이름 입력칸 옆 `라벨 불러오기` 버튼 → 라이브러리 선택 모달(검색) → `재료명` 자동 채움 + 행 옆 원산지 배지(`미국산`)와 `라벨 사진` 보기 버튼. 등록된 재료가 없으면 `#/origin?tab=library` 원라벨 화면으로 이동하는 안내 링크. 라이브러리 실시간 변경 시 편집 중 입력값을 유지한 채 배지만 갱신.
- **쇼카드 및 POP 스튜디오 `js/views/showcard.js`**: 미리보기 하단 `연결된 재료·라벨` 섹션 — 제품 원산지 텍스트/배합표 재료명과 자동 매칭된 재료 카드(썸네일 확대 · `원산지 문구 복사` · `라벨 사진 보기`), `재료 직접 선택` 드롭다운으로 수동 선택한 재료의 원산지 문구 + 증빙 라벨 사진 확대.
- **경로·캐시**: `js/config.js` `paths.catalogIngredients` · `catalogIngredientsMeta` 추가, `index.html`에 `./js/ingredients.js` 로드, `sw.js` 캐시 `hare-ws-v2-root-v7`(루트 `main` 서비스워커 PRECACHE에 `./js/ingredients.js` 포함).
- 관련 테스트: `smoke_ingredients_v2.py` 83 checks(정규화·매칭 · Worker 미설정/성공/실패 mock · 실시간 쓰기 0건/경로 격리/관리자 가드 · 압축 규격 · 라이브러리/배합표/쇼카드 HTML), `smoke_views.py` 311, `smoke_firebase_sync_v2.py` 66(캐시 v7 갱신), 기존 회귀 포함 총 1,326 checks + `check_skeleton_v2.py VALIDATION OK`.

---

## root-v15 (2027-01-01) — 피오피 탭 · 이미지 A4 인쇄 · 스케줄 이번 달 · 생산일지 이월/로스

- **`sw.js` 캐시**: `hare-ws-v2-root-v15`
- **`js/views/pop-studio.js` (신규 · `index.html`에서 `showcard.js` 보다 먼저 로드)**: `쇼카드 및 POP 스튜디오` 상단 탭에 **`피오피`** 탭 추가. 4종 템플릿(`일반 제품` · `상시 혜택` · `시즌 제품` · `세일·단기 이벤트`), 문서 설정(세로/가로 · A6/A5/A4/A3/A2 · 로고 한글/영어), 공통 제품 목록(활성 제품 검색 · 판매 지점 전체/도안/둔산/갤러리아/유성/건양대/둔곡 · 분류 필터 → 제품명·가격(점포별 금액 우선)·설명 자동 채움), 자유 편집 대지(오브젝트 선택·드래그·화살표 1px/Shift 10px·우클릭 잠금·정렬·레이어·가이드·줌·초기화), 글자 스타일(px/pt·color+hex), 이미지(제품 이미지 자동 리사이즈 Data URL·크기/회전/자르기/그림자·배경 이미지·밝기), 출력(`출력 미리보기` · `window.print()` · 다크모드에서도 흰 바탕/실제 용지 비율 · **`A2 분할 출력 (A3 2장 · 겹침 5mm)`** · 프로젝트 JSON 저장), 템플릿 보관함(`localStorage('hare-ws-pop-templates')` · 최대 20개 · 자동 DB write 0건).
- **`쇼카드 및 POP 스튜디오` 탭 정리 (최종 순서)**: `점포 신청 | A4 출력함 | 피오피 | 디자인 요청함 | 이미지 A4 인쇄 | 관리`.
  - 기존 `미리보기 · 원산지` 탭 제거 → **`이미지 A4 인쇄`** 탭으로 교체. 원라벨 등록·수정·삭제는 `원산지(원라벨 관리)` 게시판으로 안내 링크만 제공(`href="#/origin?tab=library"`).
  - 쇼카드 이미지(배경 디자인 8종) · 원라벨 라벨 사진(WS.ingredients) · 직접 업로드(여러 장)를 골라 A4 자동 배치(열 2/3/4 · 여백 0/10/15mm · 재단선 점선 · 페이지당 칸 수 자동 계산) 후 `window.print()` 인쇄.
  - 기존 `점포 신청 → A4 출력함` 의 원산지 데이터 자동 연결은 그대로 유지. 예전 미리보기 헬퍼(`previewHtml` 등)는 삭제하지 않고 유지합니다.
- **스케줄 (`js/views/schedule.js` · `js/app.js`)**: `scheduleRouteHash()` 가 주소 해시에 월(`?month=`)을 남기지 않고 점포·탭만 반영합니다. 화면 안에서 이전/다음 달을 보거나 월별 공휴일·공지를 저장한 직후에는 현재 화면이 유지되고, 다른 메뉴에 갔다가 `#/schedule` 로 돌아오거나 새로고침하면 **항상 이번 달(오늘 기준)** 로 엽니다. 이미 스케줄 화면에서 사이드바 `스케줄` 을 다시 누르면 오늘 기준 이번 달로 다시 엽니다. 명시적인 `?month=YYYY-MM` 링크는 그 달을 그대로 엽니다.
- **생산일지 › 포장실 경유 (`js/views/production.js` · `css/theme.css`)**:
  - **복수 포장실**: `packers: ['도안포장실', '둔곡포장실']` 체크박스(복수 선택) + 기존 단일 `packer: '도안포장실'` 100% 하위 호환. 열은 `pack:도안포장실`, `pack:둔곡포장실` 로 각각 생성.
  - **로스(폐기) 입력 열**: `loss` 키(빈칸 = 0).
  - **이월 자동 계산**: `이월 = 이전 날짜들의 누적(생산 − 배분 − 로스)` (읽기 전용 컬럼 `data-prod-prev`). 공식 **`남은 수량 = 이월 + 오늘 생산 − 오늘 배분 − 오늘 로스`**. 배지: `0 → 완료` · `+N → +N 남음` · `−N → −N 확인 필요`.
  - 예시 검증: 월요일 생산 100 → `+100 남음`, 화요일 배분 100 → 이월 100 · 남음 0 `완료`(빨간 경고 없음) / `둔곡(쿠키,쨈) > 샤브레` 생산 둔곡 80 · 포장 둔곡 80 · 배분 도안 80 → **80개(₩368,000) 한 번만** 계산(240 뻥튀기 금지).
  - **이중 계산 방지**: 누적 집계·결산의 생산 수량·금액은 `prod` 열(+ 기존 레거시) 기준 1회만 계산하고 `pack` · `loss` 는 별도 컬럼/요약(`총 생산 · 총 배분 · 총 로스 · 현재 남음`)과 CSV 로만 집계합니다. 흐름 유형 설정 모달 문구는 `① 만든 곳(생산)` · `② 포장한 곳(포장)` · `③ 보낸 곳(배분)` · `④ 버린 수량(로스)` 로 다듬고 프리셋에 `쿠키(도안·둔곡 겸용)` 을 추가했습니다.
- **테스트**: `smoke_showcard_v2.py` 293 · `smoke_production_v2.py` 23(신규) · `smoke_schedule_v2.py` 312(2건은 2027-01-01 기준 날짜 하드코딩 차이로 별도 표기) · `smoke_views.py` 315 · `smoke_firebase_sync_v2.py` 66 · `smoke_permissions_v2.py` 110 · `smoke_category_order_v2.py` 125 · `smoke_ingredients_v2.py` 83 · `smoke_origin_v2.py` 82 · `smoke_recipe_v2.py` 108 · `smoke_new_product_v2.py` 95 · `smoke_contacts_v2.py` 100 · `check_skeleton_v2.py` VALIDATION OK. 캐시 기대값은 전부 `root-v15` 로 갱신.
