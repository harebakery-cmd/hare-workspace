# 기존 내장 앱 · 외부 연결 주소 정리

이 문서는 기존 운영 포털(`main` 브랜치의 1.28MB `index.html`)에서 쓰던 외부 앱 · 데이터베이스 주소를
새 뼈대(`clean-skeleton`)에서 어떻게 연결하는지 정리한 것입니다. (2026-12-30 추출 · 외부 URL 200 확인)

새 포털은 기존 내장 앱을 다시 `index.html` 안에 욱여넣지 않고, 외부 앱이 있는 메뉴는 **새 탭으로 연결**하며
나머지는 깔끔한 `준비 화면`으로 안내합니다.

## 1. 메뉴별 연결 상태

| 메뉴 (id) | 새 뼈대 연결 | 주소 / 데이터 경로 |
| --- | --- | --- |
| 공지사항 (`notice`) | 새 화면 (실제 동작) | `hareharePortal/shared/bulletin` |
| 캘린더 (`calendar`) | 새 화면 (실제 동작) | `hareharePortal/shared/calendarEvents` |
| 제품 발주표(전지점) (`order`) | 새 화면 (실제 동작 · `js/views/order.js`) | `hareharePortal/shared/catalog` + `hareharePortal/shared/orders/{date}/{storeId}/{pushKey}` |
| 제품 발주표(둔곡점, 단독) (`dungok`) | 새 화면 (실제 동작 · 같은 `order.js`의 dungok 모드) | 같은 `shared/orders`에서 지점 `dungok`만 필터 (별도 DB 아님) |
| 생산일지 (`production`) | 새 화면 (실제 동작 · `js/views/production.js`) | `hareharePortal/shared/productionDiary/data` (비어 있으면 `production-log-27c8f.../data` 읽기 전용 표시 → 첫 저장 시 이관) |
| 신제품 등록 (`new-product`) | 외부 앱 연결 | https://harebakery-cmd.github.io/hare-new/ |
| 배합표 (`recipe`) | 새 화면 (실제 동작 · `js/views/recipe.js`) | `hareharePortal/shared/catalog` → `products[].배합표 · 배합표설정 · recipeUpdatedAt` (기존 운영 배합표와 같은 스키마) |
| 원산지(원라벨 관리) (`origin`) | 외부 앱 연결 (탭 안내) | https://harebakery-cmd.github.io/showcard/ — 상단 "원산지(원라벨)" 탭 |
| 쇼카드 및 POP 스튜디오 (`showcard`) | 외부 앱 연결 | https://harebakery-cmd.github.io/showcard/ |
| 케이크 메뉴판 (`cake`) | 준비 화면 (이관 예정) | 신규 화면 |
| 스케줄 (`schedule`) | 준비 화면 (이관 예정) | 기존에도 연결 데이터 없음 |
| 직원 연락처 및 서류 (`contacts`) | 준비 화면 (이관 예정) | 기존에도 안내 화면만 있음 |
| 게시판 관리 (`admin-board`) | 새 화면 (관리자 전용, 실제 동작) | `hareharePortal/identity/requests`, `profiles` |

> 기존 `index.html`의 `<script id="app-sources">`에는 `order` · `new` · `showcard` · `production` 4개 앱의
> HTML이 통째로 들어 있었습니다(약 568KB). 새 뼈대는 이 4개를 내장하지 않고, 위 표처럼 외부 URL 또는 준비 화면으로 연결합니다.

## 2. 기존 내장 앱 4개의 기준 주소

| 앱 key | 이름 | base URL (`<base href>`) | 사용하던 Firebase 프로젝트 |
| --- | --- | --- | --- |
| `order` | 제품 발주표 (예전 내장 앱 · 현재 메뉴에서 열지 않음) | https://harebakery-cmd.github.io/hare-order/ | `hare-order` (예전 별도 프로젝트 · `config`/`qty/{date}/{storeId}/{제품명}`) |
| `new` | 신제품 등록 | https://harebakery-cmd.github.io/hare-new/ | `hare-allergen1` |
| `showcard` | 쇼카드 · 원산지(원라벨) | https://harebakery-cmd.github.io/showcard/ | `hare-allergen1` |
| `production` | 생산일지 (내장) | 없음 (새 뷰로 이관 완료) | `hare-workspace` (`hareharePortal/shared/productionDiary/data`) + 예전 원본 `production-log-27c8f` |

## 3. 외부 앱 · 데이터베이스 주소 (4곳)

| 용도 | 주소 |
| --- | --- |
| 메인 포털 Firebase (`hare-workspace`) | https://hare-workspace-default-rtdb.asia-southeast1.firebasedatabase.app |
| 발주 앱 Firebase (`hare-order`) | https://hare-order-default-rtdb.firebaseio.com |
| 알레르기 · 신제품 · 쇼카드 Firebase (`hare-allergen1`) | https://hare-allergen1-default-rtdb.asia-southeast1.firebasedatabase.app |
| 예전 생산일지 기록 원본 (`production-log-27c8f`) | https://production-log-27c8f-default-rtdb.asia-southeast1.firebasedatabase.app/data.json |

메인 포털의 Firebase 공개 클라이언트 설정은 `js/config.js`의 `FIREBASE_CONFIG`에 들어 있습니다.
나머지 프로젝트의 공개 클라이언트 설정(apiKey 등)은 `main` 브랜치 `index.html`(git 히스토리)에 그대로 남아 있습니다.

## 4. 외부링크 4개 (모두 새 탭으로 열기)

| 번호 | 이름 | 주소 |
| --- | --- | --- |
| 13-1 | 하레하레 멤버십 관리자용 | https://harehare-member.avionenpapier1.chatgpt.site/manage |
| 13-2 | 알레르기 유발물질 | https://harebakery-cmd.github.io/hare-allergen/ |
| 13-3 | 빵 추가 - 매장 | https://harebakery-cmd.github.io/bread-order/ |
| 13-4 | 빵 추가 - 공장 | https://harebakery-cmd.github.io/bread-order-dp/ |

## 5. 점포 6곳 (기존 통합 카탈로그 기준)

| id | 이름 |
| --- | --- |
| `dunsan` | 둔산점 |
| `galleria` | 갤러리아점 |
| `doan` | 도안점 |
| `yuseong` | 유성점 |
| `kundae` | 건양대병원점 |
| `dungok` | 둔곡점 |

## 6. 2026-12-30 이관 메모 — 현재 발주표·생산일지의 실제 경로

- **발주표(전지점·둔곡)**는 `hare-order` 프로젝트가 아니라 main 포털의 통합 발주표 데이터(`hareharePortal/shared/catalog` + `hareharePortal/shared/orders/{YYYY-MM-DD}/{storeId}/{pushKey}`)를 사용합니다.
  - 레코드 예: `{ savedAt, rows: { productId: qty }, author: { userId, name, role, department, displayName, savedAt }, deleted }`
  - 둔곡점 단독은 같은 경로에서 `storeId = dungok`만 필터한 화면입니다.
  - `hare-order`(`https://hare-order-default-rtdb.firebaseio.com`, `config` + `qty/{date}/{storeId}/{safeKey(제품명)}`)는 예전 별도 내장 앱 소스에만 남아 있으며, 공개 클라이언트 설정은 `js/config.js`의 `extraFirebase.hareOrder`에 보관합니다.
- **생산일지**는 `hareharePortal/shared/productionDiary/data`에 저장합니다. 조회 시점에 새 경로는 비어 있었고 예전 원본 `https://production-log-27c8f-default-rtdb.asia-southeast1.firebasedatabase.app/data`에 267일치(약 3.9MB)가 있었습니다. 새 뷰는 새 경로 우선, 비어 있으면 예전 원본 표시, 저장 시 전체 이관 후 변경분 저장입니다.
- 제품명 불일치 분석은 `data/product-name-audit.md`를 참고하세요.
