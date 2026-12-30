# 하레 WS — clean-skeleton 뼈대 안내

`main` 브랜치는 **건드리지 않았습니다.** 이 문서는 별도 브랜치 `clean-skeleton`에 새로 만든 가벼운 뼈대를 설명합니다.
기존 운영 사이트(`main` → https://harebakery-cmd.github.io/hare-workspace/)는 그대로 유지됩니다.

## 1. 폴더 구조

```
hare-workspace/  (branch: clean-skeleton)
├── index.html                 가벼운 앱 셸 (7.5KB) · PWA 메타 · 로그인/가입 신청 대화상자
├── css/
│   └── theme.css              따뜻한 베이커리 미니멀 테마 (크림화이트 #faf9f6 · 갈색 #a87c5b · 다크모드)
├── js/
│   ├── config.js              Firebase 설정 · 점포 6곳 · 외부링크 4개 · 사이드메뉴 구성 (한 곳)
│   ├── util.js                HTML 이스케이프 · 한국시간 날짜 · 토스트
│   ├── store.js               Firebase RTDB 래퍼 · 공지/일정/전달사항 · 회원 신청/프로필
│   │                          · products/ingredients/recipes/storeRules 4-테이블 마스터 구조 헬퍼
│   ├── auth.js                아이디 ↔ 내부 이메일 변환 · 로그인 · 가입 신청 · 로그아웃 · 권한 구독 · 승인
│   ├── app.js                 해시 라우터 · 사이드메뉴 렌더링 · 로그인 영역 · 테마 · 모바일 메뉴
│   └── views/
│       ├── notice.js          공지사항 (hareharePortal/shared/bulletin)
│       ├── calendar.js        일정표 · 월캘린더 (hareharePortal/shared/calendarEvents)
│       ├── admin.js           게시판 관리 (관리자 전용) · 회원 가입 승인 탭
│       └── placeholder.js     아직 이관 전인 메뉴의 깔끔한 준비 화면 + 기존 외부 앱 연결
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
| `index.html` 크기 | 1,283,655 bytes (1.28MB) | **7,665 bytes (7.5KB)** — 약 99.4% 감소 |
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
| 1 | 기본 | 공지사항 | `notice` | 새 화면 (실제 동작 · `shared/bulletin`) |
| 2 | 기본 | 일정표(월캘린더) | `calendar` | 새 화면 (실제 동작 · `shared/calendarEvents`) |
| 3 | 발주 · 생산 | 제품 발주표(전지점) | `order` | 기존 외부 앱 연결 (hare-order) |
| 4 | 발주 · 생산 | 제품 발주표(둔곡점, 단독) | `dungok` | 준비 화면 (이관 예정) |
| 7 | 발주 · 생산 | 생산일지 | `production` | 준비 화면 (이관 예정) |
| 5 | 제품 · 레시피 | 신제품 등록 | `new-product` | 기존 외부 앱 연결 (hare-new) |
| 6 | 제품 · 레시피 | 배합표 | `recipe` | 준비 화면 (이관 예정) |
| 8 | 제품 · 레시피 | 원산지(원라벨 관리) | `origin` | 기존 쇼카드 앱 연결 (원산지 탭 안내) |
| 11 | 제품 · 레시피 | 쇼카드 및 POP 스튜디오 | `showcard` | 기존 외부 앱 연결 (showcard) |
| 12 | 제품 · 레시피 | 케이크 메뉴판 | `cake` | 준비 화면 (이관 예정) |
| 9 | 인사 · 운영 | 스케줄 | `schedule` | 준비 화면 (이관 예정) |
| 10 | 인사 · 운영 | 직원 연락처 및 서류 | `contacts` | 준비 화면 (이관 예정) |
| 13-1 | 외부링크 | 하레하레 멤버십 관리자용 | — | 새 탭 열기 |
| 13-2 | 외부링크 | 알레르기 유발물질 | — | 새 탭 열기 |
| 13-3 | 외부링크 | 빵 추가 - 매장 | — | 새 탭 열기 |
| 13-4 | 외부링크 | 빵 추가 - 공장 | — | 새 탭 열기 |
| — | 관리자 | 게시판 관리 | `admin-board` | 관리자 전용 · 회원 가입 승인 탭 포함 |

- **외부링크** 그룹은 접이식(`<details>`) 그룹이고 모든 링크는 `target="_blank" rel="noopener noreferrer"`로 새 탭에서 엽니다.
- **관리자** 그룹(게시판 관리)은 `hare01`(최고관리자)이거나 `role === 'admin' && active === true`인 승인된 관리자에게만 보입니다.
- 라우트는 해시 방식입니다: `#/notice`, `#/calendar`, `#/order`, `#/admin-board` …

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
| `shared/calendarEvents` read true · write 최고관리자 | 일정표 읽기. 일정 등록·수정·삭제 버튼은 `hare01`에게만 표시 | ✅ 준수 |
| `shared/ticker` read true · write 최고관리자 | 공지사항 상단에 전달사항 읽기 전용 표시 (관리는 아직 미이관) | ✅ 준수 |
| `shared/catalog` · `orders` · `production` · `productionDiary` | 새 뼈대에서 아직 직접 읽고 쓰지 않음 (다음 단계) | — |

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

## 5. 다음 단계 (하나씩 이관하기)

1. **발주표(전지점·둔곡)** — `shared/orders` + `shared/catalog` 구조를 `products`/`storeRules` 마스터에 연결, `order` 준비 화면을 실제 화면으로 교체
2. **원산지(원라벨)** — `PRODUCT_IDENTITY.md`의 `originProfiles`/`ingredients` 이력 구조로 이관, 알레르기 `hare-allergen1` 원본과 `sourceRefs.allergen` 연결
3. **배합표** — `recipes` 테이블(제품 ↔ 원재료 ↔ 배합비율)과 원가 계산 연결
4. 그 외: 생산일지 · 신제품 등록 · 쇼카드 · 케이크 메뉴판 · 스케줄 · 직원 연락처/서류
5. 게시판/메뉴 편집 화면(현재 `게시판 설정` 탭은 안내 화면) — `shared/menuConfig` 규칙 활용

## 6. 로컬에서 확인하기

```
cd hare-workspace
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080/ 열기
```

- `clean-skeleton` 브랜치는 push만으로 GitHub Pages에 배포되지 않습니다(운영 배포는 `main` 기준). 운영 사이트를 바꾸지 않고 확인할 수 있습니다.
- `main`과 병합하기 전에는 위 표의 미이관 메뉴(발주·생산·배합표·원산지 등)가 준비 화면/외부 링크로 대체된다는 점을 꼭 확인하세요. 기존 1.28MB 포털은 `main`과 git 히스토리에 그대로 남아 있습니다.
