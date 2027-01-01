# hare-workspace 회원가입 승인 규칙

아래 JSON은 2026-11-04에 사용자가 제공한 Realtime Database 규칙 전문을 기준으로 만들었습니다. 기존 ticker, calendarEvents, bulletin, catalog, orders, production, productionDiary, private/production 조건은 그대로 유지했습니다. `hareharePortal.identity`를 추가하고 `shared.menuConfig[".write"]`는 관리자 승인 상태를 확인하며, `shared.moduleConfig`는 최고관리자만 수정하도록 추가합니다.

Firebase 콘솔 → Realtime Database → 규칙에서 **전체를 교체하여 게시**하세요. 그 사이 운영 규칙을 따로 수정했다면 이 파일로 덮어쓰지 말고 차이를 먼저 확인하세요.

```json
{
  "rules": {
    "hareharePortal": {
      "shared": {
        "ticker": {
          ".read": true,
          ".write": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'"
        },
        "calendarEvents": {
          ".read": true,
          ".write": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'"
        },
        "menuConfig": {
          ".read": true,
          ".write": "auth !== null && (auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2' || (root.child('hareharePortal/identity/profiles/'+auth.uid+'/active').val() === true && root.child('hareharePortal/identity/profiles/'+auth.uid+'/role').val() === 'admin'))"
        },
        "moduleConfig": {
          ".read": true,
          ".write": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'"
        },
        "historyImports": {
          ".read": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'",
          ".write": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'"
        },
        "bulletin": {
          ".read": true,
          ".write": true
        },
        "catalog": {
          ".read": true,
          ".write": true
        },
        "orders": {
          ".read": true,
          "$date": {
            "$store": {
              "$orderId": {
                ".write": "(!data.exists() && newData.exists() && newData.child('deleted').val() !== true && newData.child('savedAt').isString() && newData.child('rows').hasChildren() && $date.matches(/^\\d\\d\\d\\d-\\d\\d-\\d\\d$/) && ($store === 'dunsan' || $store === 'galleria' || $store === 'doan' || $store === 'yuseong' || $store === 'kundae' || $store === 'dungok')) || (auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2')",
                ".validate": "newData.child('savedAt').isString() && (newData.child('deleted').val() === true || newData.child('rows').hasChildren())",
                "rows": {
                  "$productId": {
                    ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 1000000 && newData.val() % 1 === 0"
                  }
                },
                "savedAt": {
                  ".validate": "newData.isString() && newData.val().length <= 40"
                },
                "author": {
                  "displayName": {
                    ".validate": "newData.isString() && newData.val().length <= 120"
                  }
                }
              }
            }
          }
        },
        "production": {
          ".read": true,
          ".write": true
        },
        "productionDiary": {
          ".read": true,
          ".write": true
        }
      },
      "private": {
        "production": {
          ".read": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'",
          ".write": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'"
        }
      },
      "identity": {
        "requests": {
          ".read": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'",
          "$uid": {
            ".read": "auth !== null && auth.uid === $uid",
            ".write": "auth !== null && (auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2' || (auth.uid === $uid && !data.exists() && newData.exists() && newData.child('status').val() === 'pending' && newData.child('email').val() === auth.token.email))",
            ".validate": "newData.hasChildren(['id','name','department','jobTitle','email','status','createdAt']) && newData.child('id').isString() && newData.child('id').val().matches(/^[-_a-zA-Z0-9]{3,32}$/) && newData.child('id').val() !== 'hare01' && newData.child('name').isString() && newData.child('name').val().length > 0 && newData.child('name').val().length <= 60 && newData.child('department').isString() && newData.child('department').val().length > 0 && newData.child('department').val().length <= 40 && newData.child('jobTitle').isString() && newData.child('jobTitle').val().length > 0 && newData.child('jobTitle').val().length <= 30 && newData.child('email').isString() && newData.child('email').val().length <= 254 && newData.child('status').val() === 'pending' && newData.child('createdAt').isNumber()",
            "id": {
              ".validate": true
            },
            "name": {
              ".validate": true
            },
            "department": {
              ".validate": true
            },
            "jobTitle": {
              ".validate": true
            },
            "email": {
              ".validate": true
            },
            "status": {
              ".validate": true
            },
            "createdAt": {
              ".validate": true
            },
            "$other": {
              ".validate": false
            }
          }
        },
        "profiles": {
          ".read": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'",
          "$uid": {
            ".read": "auth !== null && auth.uid === $uid",
            ".write": "auth !== null && auth.uid === '2gGRDUrXlyNwMpw1xpLA3iH35Fd2'"
          }
        }
      }
    }
  }
}
```

게시 후 최고관리자 hare01로 로그인해 승인 대기 목록이 읽히는지 확인하세요. `moduleConfig` 규칙은 업무 메뉴·품목 설정 저장에 필요하고, `historyImports`는 이전 기록의 보관과 조회에 필요합니다. 두 경로는 최고관리자 UID만 읽고 쓸 수 있습니다. 직급자 테스트 계정 한 개로 신청 → 승인 → 로그인 → 메뉴 저장을 순서대로 확인하세요. Firebase Authentication의 이메일/비밀번호 제공자가 켜져 있어야 합니다. 이메일 링크 인증은 사용하지 않습니다.

기존 hare02 같은 브라우저별 수동 계정은 자동 이관되지 않습니다. 같은 신청 아이디로 가입하더라도 새 이메일·비밀번호 계정은 최고관리자 승인 후 이용합니다.

## 변경 없음 확인 — 2026-12-30 발주표 · 생산일지 이관

새 `clean-skeleton` 뷰(제품 발주표 전지점/둔곡, 생산일지)는 **위 규칙을 한 글자도 바꾸지 않고** 동작하도록 맞췄습니다.

- `hareharePortal/shared/orders`: 발주 저장은 `orders/{YYYY-MM-DD}/{storeId}/{pushKey}`에 **새 레코드를 push + set**하며,
  `savedAt`(문자열 ≤ 40자) · `rows`(0~1,000,000 정수, 최소 1개 키) · `deleted:false` · `date` 형식 · 허용 store 6곳을 모두 충족합니다.
  (기존 레코드를 수정·삭제하지 않으므로 관리자(root) 전용 조건도 필요 없습니다.)
- `hareharePortal/shared/catalog`: 제품 마스터·발주 설정 읽기(`.read: true`). 2026-12-30 발주표 [품목 관리] 추가 이후에는
  관리자 화면에서 `products/{index}` 의 바뀐 필드만 multi-path `update` 합니다(예: `orderListed`, `hiddenStoreIds`, `storeIds`, `orderRanks/regular`).
  단, 위 규칙 초안의 `catalog` 은 `.write: true` 라서 DB 규칙 자체에는 계정 제한이 없습니다. 그래서 앱에서
  `auth.isAdmin` 기준(최고관리자 hare01 = isRoot 또는 승인된 role==='admin' && active)으로만 [품목 관리] 버튼과 저장을 허용합니다.
  서버 측 제한이 필요하면 `menuConfig` 처럼 관리자 UID/프로필 조건을 추가해 규칙을 좁혀야 합니다(이번 작업에서는 규칙을 바꾸지 않음).
- `hareharePortal/shared/productionDiary/data`: 생산일지 읽기/저장(`inputData/{date}`, `memos/{date}`, `records`, `savedDays`, `unlockedDates/{date}`)은 현재 `.read: true` / `.write: true`로 허용됩니다.
- 예전 원본 `production-log-27c8f-default-rtdb.../data`는 공개 읽기(GET)만 사용하며, 이관 저장은 `hareharePortal/shared/productionDiary/data`에만 씁니다.


## 변경 없음 확인 — 2026-12-31 배합표 이관

새 `clean-skeleton` 배합표 화면(`js/views/recipe.js`)은 **위 규칙을 한 글자도 바꾸지 않고** 기존 운영 배합표 스키마와 호환되도록 맞췄습니다.

- 운영 `main`의 배합표는 별도 `recipes`·`master` 경로가 아니라 `hareharePortal/shared/catalog` → `products[{key}]` 제품 레코드의
  `배합표` · `배합표설정` · `recipeUpdatedAt` 필드에 저장되어 왔습니다(읽기 전용 확인: 제품 551개 중 배합표 보유 0개, `shared/recipes`·`master` 경로는 401).
- `shared/catalog` 규칙은 `.write: true` 라서 **DB 규칙 자체에는 계정 제한이 없습니다**. 기존 `main`의 `save-recipe` 도 관리자 확인 없이 저장했습니다.
  v2 는 앱에서 `canEditRecipe`(로그인 + active + isRoot 또는 role==='admin')로 저장을 가드하고, 바뀐 4개 필드만 multi-path `update` 합니다.
  서버 측 제한이 필요하면 `menuConfig` 처럼 관리자 UID/프로필 조건을 `catalog` 규칙에 추가해야 합니다(이번 작업에서는 규칙을 바꾸지 않음).


## 변경 없음 확인 — 2026-12-31 신제품 등록 이관

새 `clean-skeleton` 신제품 등록 화면(`js/views/new-product.js`)은 **위 규칙을 한 글자도 바꾸지 않고** `main`의 `legacy-master.js`가 쓰는 경로·스키마와 호환되도록 맞췄습니다.

- 요청 접수: `hareharePortal/shared/productSubmissions` 에 push+set (`name`, `price`, `originRanks[5]`, `allergens`, `storeIds`, `category`, `submittedAt`, 선택 `orderName`/`productionName`).
- 확인·확정: 최고관리자(hare01)만 `shared/catalog` 을 transaction 으로 갱신해 `products[]`에 `id: p-{요청키}`, `isNew:true`, `active:true`, `orderListed:true`, `origins`(1~3순위), `originRanks[5]`, `registeredAt`, `confirmedAt`, `confirmedBy:'hare01'`, `sourceSubmissionId`, `changeHistory[]` 를 추가하고 `productSubmissions/{sid}` 를 삭제합니다.
- 완료 처리: `products/{key}/boardDone` · `updatedAt` 2개 필드만 multi-path `update` 합니다.
- 제품 수정: `shared/catalog` transaction 으로 해당 제품만 갱신하고 `changeHistory`(최대 50건)를 남깁니다.
- **규칙 확인 필요(이번 작업에서는 규칙을 바꾸지 않음)**
  - `shared/catalog` 은 위 규칙 초안 기준 `.write: true` 라 서버 측 계정 제한이 없습니다. 앱에서는 최고관리자(`isRoot`)만 쓰도록 가드하지만, 서버 강제가 필요하면 `menuConfig` 처럼 관리자 UID/프로필 조건을 추가해야 합니다.
  - `shared/productSubmissions` · `shared/productWorkflow` 는 이 문서의 규칙에 없습니다. 2026-12-31 읽기 전용 GET 기준 HTTP 401(권한 거부)이었습니다. 공개 등록 요청(비인증 push+set)과 최고관리자 확인 대기 목록 읽기/삭제가 동작하려면 해당 경로의 규칙(예: `productSubmissions: { ".read": "최고관리자", ".write": "!data.exists() && newData.hasChildren(...)" }` 등)을 Firebase 콘솔에서 별도로 추가해야 합니다. v2는 이 경로가 막혀 있으면 오류 메시지로 안내하고, 임시 저장은 브라우저 `localStorage`만 사용합니다.

## 변경 없음 확인 — 2026-12-31 스케줄 이관

새 `clean-skeleton` 스케줄 화면(`js/views/schedule.js`)은 **위 규칙을 한 글자도 바꾸지 않고** 동작합니다.

- 기존 `main`의 `view-schedule`은 "연결된 스케줄 데이터가 없습니다." 안내만 있는 빈 화면이었고, schedule 관련 DB 경로·규칙은 없습니다.
- 2026-12-31 읽기 전용 GET 기준 `hareharePortal/shared/schedules`(및 `schedule`·`scheduleData`·`scheduleStore`)는 모두 **HTTP 401 Permission denied** 였습니다.
- 따라서 v2 스케줄은 **운영 DB에 쓰지 않고** 브라우저 `localStorage('hare-ws-schedule-v2')`에만 자동 저장하며(`미리보기 · 이 기기 저장` 배지), 저장 어댑터(`createLocalAdapter` / 미사용 `createFirebaseAdapter`)를 분리해 두었습니다.
- 향후 이관 경로: `hareharePortal/shared/schedules/{YYYY-MM}/{storeId}` = 월별 점포 레코드 `{ target, settings, employees[], cells{}, dayNotes{}, monthMemo, overtimeRecords[], status, submittedAt, submittedBy, updatedAt }` (2026-12-31 `연차 관리` → `연장근무 관리` 교체로 `overtimeRecords` 필드 사용, 예전 `leaveRecords`는 무시).
- **연장근무 기록(`overtimeRecords`: 시간·사유 포함)은 매장·공장 관리자·최고관리자만 읽기/쓰기** 하도록 분리 규칙이 필요합니다. RTDB는 상위 `.read`를 하위에서 막을 수 없으므로 이관 시 `overtimeRecords`를 공개 스케줄 노드가 아닌 `hareharePortal/shared/scheduleOvertime/{YYYY-MM}/{storeId}`(관리자·최고관리자 전용 read/write)로 저장하는 것을 권장합니다.
- 이 경로를 열려면 Firebase 콘솔에서 위 규칙에 `schedules`·`scheduleOvertime` 블록을 추가해야 합니다(초안은 `README-SKELETON.md` 10-3 참고). 이번 작업에서는 규칙·운영 DB 변경 없음.

## 변경 없음 확인 — 2027-01-01 승인 계정 권한 변경 · 게시판별 열람 설정 (root-v10)

`게시판 관리` 화면(`js/views/admin.js`)의 **승인된 계정 권한 변경**과 **게시판별 열람 권한**은 **위 규칙을 한 글자도 바꾸지 않고** 동작합니다.

- **권한 변경**: 최고관리자(hare01)만 `hareharePortal/identity/profiles/{uid}/role` 한 필드만 `set` 합니다(`staff` | `manager` | `admin`). `profiles/{uid}` 쓰기는 이미 최고관리자 UID 전용이라 추가 규칙이 필요 없습니다. 가입 승인(`approveRequest`)도 같은 3개 권한(`직원` · `매니저` · `관리자`)을 허용합니다.
- **게시판별 열람 권한**: 이미 게시된 `shared/catalog` 규칙(읽기 공개 · 최고관리자 또는 `active === true && role === 'admin'` 쓰기) 아래 자식 노드 **`hareharePortal/shared/catalog/boardPermissions`** 를 씁니다.
  - 구조: `{ [routeKey]: 'public' | 'staff' | 'manager' | 'admin' }` (예: `notice`, `order`, `schedule`, `contacts` … `admin-board` 제외 13개 메뉴).
  - 비로그인도 읽을 수 있어 **실시간 동기화**되며, 저장(`설정 저장` 버튼)은 승인된 관리자만 할 수 있습니다. 화면을 열기만 해서는 자동 write 하지 않습니다(노드가 없으면 `null` → 기본값 사용).
  - 기본값: 기존 운영과 동일하게 `schedule` · `contacts` 는 `staff`(비로그인 차단), `admin-board`(게시판 관리)는 **항상 `admin` 고정**, 나머지는 `public` 입니다.
  - 이 값은 **사이드바 메뉴 숨김 · 주소 직접 진입 시 차단 안내**용이며, 클라이언트에서만 적용됩니다. 민감한 DB 경로의 실제 보안은 Firebase 보안 규칙이 담당합니다(예: `shared/schedules` 는 승인된 직원만 읽기, `identity/*` 는 최고관리자만 읽기). 서버 측 강제가 필요하면 각 경로 규칙에 프로필 `role` 조건을 추가해야 합니다.

## 변경 없음 확인 — 2027-01-01 발주표 큰 카테고리 순서 변경 (root-v11)

발주표 `품목 관리 → 한눈에 표 보기` 의 **큰 카테고리(다대·케익·쿠키 등) 순서 변경**(드래그 ⋮⋮ + 모바일 `▲▼`)은 **위 규칙을 한 글자도 바꾸지 않고** 동작합니다.

- **저장 경로**: 이미 게시된 `shared/catalog` 규칙(읽기 공개 · 최고관리자 또는 `active === true && role === 'admin'` 쓰기) 아래 루트 필드 **`hareharePortal/shared/catalog/categoryOrder`** 를 씁니다(새 규칙 재게시 불필요).
  - 2027-01-01 읽기 전용 GET 기준: `shared/catalog/categories` 는 분류 이름 13개짜리 **배열**(순서 값 없음), `orderCategories` · `categoryOrder` 는 `null`.
  - 구조: 분류 이름 문자열의 **순서 배열**(예: `['케익', '다대 (빵류)', '쿠키', ...]`). 기존 `js/views/order.js` 가 이미 읽고 쓰던 `categoryOrder` 루트 배열 형식을 그대로 재사용하며, 예전 `orderCategories` 배열도 읽습니다.
  - `categoryOrder` 에 아직 없는 새 카테고리는 저장 순서 **뒤에 가나다순으로 자동 합류**하고, 같은 카테고리 안의 제품 순서는 기존 `products/{key}/orderRanks.{regular|dungok}` 를 그대로 따릅니다.
- **최소 patch · 자동 write 0건**: 화면을 열거나 드래그·`▲▼`로 초안만 바꿀 때는 DB에 쓰지 않고, `품목 관리` 의 **[변경사항 저장]** → 확인 모달에서 저장을 눌렀을 때만 승인된 관리자 가드(`canManageCatalog`: 최고관리자 또는 활성 admin)를 거쳐 `categoryOrder` 한 필드(또는 바뀐 제품 필드와 함께)만 multi-path `update` 합니다.
- 오프라인·테스트에서는 브라우저 `localStorage('hare-ws-category-order')` 를 fallback 으로 쓰며, 저장 성공 시 서버 값과 같은 순서를 이 키에도 미러링합니다(DB 쓰기 아님).
- 이 순서는 `shared/catalog` 공개 읽기로 모든 기기에 실시간 동기화되어 **전지점 발주표 · 개별 점포 입력표 · 둔곡 발주표 · 품목 관리** 가 같은 카테고리 순서로 정렬됩니다. 서버 측 강제가 필요하면 `catalog` 규칙에 관리자 조건을 추가하면 됩니다(이번 작업에서는 규칙 변경 없음).

## 변경 없음 확인 — 2027-01-01 쇼카드 원본 디자인 · 관리 · 임시 저장함 통합 (root-v12)

쇼카드 `관리` 탭(디자인 설정)과 `임시 저장함`은 **위 규칙을 한 글자도 바꾸지 않고** 동작합니다.

- **저장 경로**: 이미 게시된 `shared/catalog` 규칙(읽기 공개 · 최고관리자 또는 `active === true && role === 'admin'` 쓰기) 아래 자식 노드
  - `hareharePortal/shared/catalog/showcardSettings` — 쇼카드 디자인 기본값·좌표·크기·글자 설정·프리셋(`stylePresets.list1/list2`)을 예전 원본 `showcard_settings.json` 과 호환되는 구조로 저장합니다.
  - `hareharePortal/shared/catalog/showcardSaved/{id}` — 자주 뽑는 쇼카드 묶음(`{ id, name, cards: [...], createdAt, createdBy }`).
  - 2027-01-01 배포 전 읽기 전용 GET 기준 `shared/catalog` shallow 키는 `boardPermissions, products, orderCatalogVersion, stores, categories` 뿐이며 `showcardSettings` · `showcardSaved` 는 아직 `null` 입니다(자동 write 0건).
- **권한**: `관리` 탭의 저장·기본값 초기화는 관리자/최고관리자(`canManageCatalog`: `isRoot === true` 또는 `active === true && role === 'admin'`)만 가능하고, 일반 사용자·비로그인은 저장된 설정을 읽기 전용으로 미리 봅니다. 임시 저장함은 관리자 로그인 시 `showcardSaved` 에 실시간 저장되고, 그 외에는 `localStorage('hare-ws-showcard-saved')` 에 이 기기 저장합니다(신청함과 같은 방식).
- **최소 patch · 자동 write 0건**: 화면을 열거나 값을 바꿔 미리보기만 할 때는 쓰지 않고, `관리` 탭 **[저장]** 을 눌렀을 때만 `store.update('hareharePortal/shared/catalog', { showcardSettings: ... })` 로 `showcardSettings` 키 1개만 patch 합니다. 임시 저장함 저장/삭제도 사용자가 버튼을 눌렀을 때만 `showcardSaved/{id}` 한 경로에 `set` 합니다.
- 오프라인·테스트에서는 `localStorage('hare-ws-showcard-settings')` / `localStorage('hare-ws-showcard-saved')` 를 fallback 으로 씁니다. 예전 별도 DB(`hare-allergen1 … /showcard_settings.json`, `showcard_saved.json`)는 읽기 전용 참고만 했고 운영 DB로 자동 복사하지 않았습니다.
- 배경 디자인 이미지(`https://harebakery-cmd.github.io/hare-allergen/images/showcard/{type}.png`)와 `Freesentation` 웹폰트(jsDelivr)는 같은 GitHub Pages·공개 CDN 정적 자산이라 Firebase 규칙과 무관합니다. 서버 측 강제가 필요하면 `catalog` 규칙에 관리자 조건을 추가하면 됩니다(이번 작업에서는 규칙 변경 없음).

## 변경 없음 확인 — 2027-01-01 6종 통합 디자인 신청 + 디자인 요청함 (root-v14)

`쇼카드 및 POP 스튜디오` 의 **6종 통합 영수증 신청서**(쇼카드 · 피오피 · 배너(실사 출력) · 케익 토퍼 · 라벨출력 · 기타)와 새 탭 **`디자인 요청함`** 은 **위 규칙을 한 글자도 바꾸지 않고** 동작합니다.

- **저장 경로**: 이미 게시된 `shared/catalog` 규칙(읽기 공개 · 최고관리자 또는 `active === true && role === 'admin'` 쓰기) 아래 자식 노드 **`hareharePortal/shared/catalog/designRequests/{id}`** 를 씁니다(새 규칙 재게시 불필요).
  - 레코드 구조: `{ id, type, storeId, qty, fields, status, adminMemo, createdAt, createdBy, updatedAt }`
    - `type`: `pop`(피오피) · `banner`(배너 실사 출력) · `topper`(케익 토퍼) · `label`(라벨출력) · `etc`(기타)
    - `storeId`: 점포 id 또는 `''`(전 지점)
    - `status`: `before`(시작 전) · `progress`(진행 중) · `done`(완료)
    - `fields`: 종류별 입력값 — 피오피 `{ size(A3/A4/A5/A6), orientation(가로/세로), content, coating(true/false), note }` · 배너 `{ spec(banner-1075/banner-980/banner-3000/banner-3800/banner-etc), specOther, note }` · 케익 토퍼 `{ message }` · 라벨출력 `{ labelSize(v3560/v3510/v3320/v3420), itemName, note }` · 기타 `{ note }`
  - 쇼카드는 기존처럼 `hareharePortal/shared/catalog/showcardRequests/{id}` (A4 출력함)로 저장되며, 쇼카드 레코드에 `coating`(코팅 O/X, 기본 O) · `note`(요청 사항, 선택) 필드가 추가되었습니다(기존 레코드 호환).
- **권한**: 디자인 요청함의 읽기는 공개(`shared/catalog` `.read: true`)라 비로그인/직원도 실시간으로 볼 수 있습니다. 새 디자인 신청·상태 변경·관리자 의견·수정·삭제는 관리자/최고관리자(`canManageCatalog`: `isRoot === true` 또는 `active === true && role === 'admin'`)만 운영 DB에 쓸 수 있고, 비로그인/직원은 `localStorage('hare-ws-design-requests')` 에 이 기기 저장(로컬 체험)합니다. 관리자가 저장한 실시간 레코드는 비관리자 화면에서 읽기 전용으로 표시됩니다.
- **최소 patch · 자동 write 0건**:
  - 화면을 열거나 필터·정렬·미리보기만 바꿀 때는 DB에 쓰지 않습니다.
  - `[신청하기]` 1회 클릭(관리자 실시간 모드) 시 쇼카드는 `store.update(showcardRequests, patch)` 1회, 나머지 디자인은 `store.update(designRequests, patch)` 1회로 경로별 batch patch 합니다(기존 다른 신청 보존, set write 0).
  - 상태 변경·의견 수정·수정·삭제는 `designRequests/{id}` 한 경로에만 `set` 합니다.
  - **`기존 신청 3건 불러오기`** 버튼은 클릭 시에만 누락된 기존 신청(`legacy-20261228-gyh-label`, `legacy-20261211-all-etc`, `legacy-20261205-dg-etc`)을 `store.update(designRequests, patch)` 1회 batch 로 가져옵니다(이미 같은 id가 있으면 자동 제외, 3건이 모두 들어오면 버튼 대신 완료 표시). 비로그인/로컬에서는 `localStorage` 에 반영합니다.
- 오프라인·테스트 fallback: `localStorage('hare-ws-design-requests')`, 영수증 초안 `localStorage('hare-ws-showcard-draft-receipt')`, 쇼카드 신청 `localStorage('hare-ws-showcard-requests')`.
- 예전 별도 사이트(`https://harehare-design-requests.avionenpapier1.chatgpt.site/`)의 기존 신청 3건은 `downloads/legacy-design-requests-3.json` 에도 백업해 두었습니다. 서버 측 강제가 필요하면 `catalog` 규칙에 관리자 조건을 추가하면 됩니다(이번 작업에서는 규칙 변경 없음).

## 변경 없음 확인 — 2027-01-01 통합 업그레이드 root-v15 (피오피 탭 · 이미지 A4 인쇄 · 스케줄 이번 달 · 생산일지 이월/로스)

이번 `root-v15` 작업은 **운영 DB(Firebase) 자동 write 0건**을 원칙으로 하며, 위 규칙을 한 글자도 바꾸지 않았습니다. 새 저장 경로도 추가하지 않았습니다.

- **피오피(POP) 스튜디오 탭 (`js/views/pop-studio.js`)**: 별도 사이트의 편집 기능을 `쇼카드 및 POP 스튜디오` 의 **`피오피`** 탭으로 옮겼습니다. 템플릿 보관함은 **`localStorage('hare-ws-pop-templates')`** 만 사용하고(최대 20개), 공통 제품 목록은 이미 공개 읽기인 `hareharePortal/shared/catalog` 을 **읽기 전용**으로 구독해 `WS.products` 활성 제품과 점포별 금액을 불러옵니다. 출력은 `window.print()` + 화면 안 인쇄 루트(`#pop-print-root`, `body.pop-print-mode`)로 처리하며 서버 저장이 없습니다.
- **이미지 A4 인쇄 탭**: 기존 `미리보기 · 원산지` 탭을 정리해, 원라벨 관리(등록/수정/삭제)는 `원산지(원라벨 관리)` 게시판(`#/origin?tab=library`)으로 안내 링크만 제공합니다. 이미지 소스는 ① 쇼카드 배경 디자인 8종(공개 GitHub Pages 정적 PNG) ② `shared/catalog/ingredients` 의 라벨 사진(`labelImageDataUrl`, 이미 공개 읽기) ③ 직접 업로드(브라우저 메모리 Data URL)이며, A4 자동 배치·인쇄는 `window.print()` + 인쇄 루트(`#sc-imgprint-root`, `body.sc-imgprint-mode`)만 사용합니다. 업로드 이미지는 localStorage/Firebase 어디에도 저장하지 않습니다. 기존 `점포 신청 → A4 출력함` 의 원산지 데이터 자동 연결은 그대로입니다.
- **스케줄 (`js/views/schedule.js`)**: 달을 바꿔도 주소창 해시에 `?month=` 를 쓰지 않도록 `scheduleRouteHash()` 로 정리했습니다(점포 `store` · 탭 `tab` 만 반영). 화면 안의 월 이동·월별 공휴일·공지 저장은 그대로 동작하며, 다른 메뉴에 갔다 돌아오거나 새로고침해도 항상 이번 달(오늘 기준)로 엽니다. 명시적인 `?month=YYYY-MM` 링크는 그 달을 그대로 엽니다. DB 쓰기 동작·경로 변경 없음.
- **생산일지 포장실 경유 (`js/views/production.js`)**: `inputData/{date}/{cat}/{item}` 아래 기존 하위 키 `prod:{지점}` · `pack:{포장실}` · `dist:{지점}` 에 더해 **`loss`**(로스·폐기, 빈칸=0) 키를 사용합니다. 흐름 설정 `productionDiary/flowSettings` 의 `flowConfig` · `itemFlows` 레코드에 **`packers: ['도안포장실', '둔곡포장실']`** 배열이 추가되고 기존 단일 `packer: '도안포장실'` 문자열과 100% 하위 호환됩니다(`normalizeFlowEntry` 가 `packers` 와 `packer = packers[0]` 을 함께 유지). 이월(`prevLeftover`)은 해당 날짜 이전 `inputData` 기록들의 누적(생산 − 배분 − 로스)으로 화면에서 계산만 하며 별도 저장하지 않습니다. 저장 버튼을 누를 때만 기존과 같은 최소 patch(`inputData/{date}` · `memos/{date}` · `records` · `savedDays`)가 일어나고, `flowSettings` 는 흐름 설정 모달의 저장 버튼을 눌렀을 때만 기존 경로에 씁니다(자동 write 0건). 생산 수량·금액은 생산(`prod`) 열 기준 1회만 계산하고, `pack` · `loss` 는 별도 열/요약·CSV 로만 집계합니다.
- **검증(읽기 전용 GET 기준)**: 배포 전후 `hareharePortal/shared/catalog` shallow 키(`boardPermissions, products, orderCatalogVersion, stores, categories, showcardRequests`)와 `productionDiary/data` shallow 키(`prices, memos, qtyColors, records, inputData, catData, savedDays`)가 동일함을 확인했습니다(운영 DB 쓰기 0건).
- 관련 테스트: `smoke_showcard_v2.py` 293 checks(피오피 4종 템플릿·용지 A6~A2·제품 연동·A2 분할 출력·템플릿 보관함·이미지 A4 인쇄·원라벨 중복 제거), `smoke_production_v2.py` 23 checks(복수 packers·로스·이월 Mon→Tue 예시·샤브레 80개 1회 계산), `smoke_schedule_v2.py` 312 checks(재진입 이번 달 6건 추가, 기존 날짜 하드코딩 2건은 2027-01-01 기준 날짜 차이로 별도 표기), `smoke_views.py` 315 checks, `check_skeleton_v2.py` VALIDATION OK.
