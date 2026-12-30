# 기존 내장 앱 · 외부 연결 주소 정리

이 문서는 기존 운영 포털(`main` 브랜치의 1.28MB `index.html`)에서 쓰던 외부 앱 · 데이터베이스 주소를
새 뼈대(`clean-skeleton`)에서 어떻게 연결하는지 정리한 것입니다. (2026-12-30 추출 · 외부 URL 200 확인)

새 포털은 기존 내장 앱을 다시 `index.html` 안에 욱여넣지 않고, 외부 앱이 있는 메뉴는 **새 탭으로 연결**하며
나머지는 깔끔한 `준비 화면`으로 안내합니다.

## 1. 메뉴별 연결 상태

| 메뉴 (id) | 새 뼈대 연결 | 주소 / 데이터 경로 |
| --- | --- | --- |
| 공지사항 (`notice`) | 새 화면 (실제 동작) | `hareharePortal/shared/bulletin` |
| 일정표(월캘린더) (`calendar`) | 새 화면 (실제 동작) | `hareharePortal/shared/calendarEvents` |
| 제품 발주표(전지점) (`order`) | 외부 앱 연결 | https://harebakery-cmd.github.io/hare-order/ |
| 제품 발주표(둔곡점, 단독) (`dungok`) | 준비 화면 (이관 예정) | `hareharePortal/shared/orders` |
| 생산일지 (`production`) | 준비 화면 (이관 예정) | `hareharePortal/shared/productionDiary` |
| 신제품 등록 (`new-product`) | 외부 앱 연결 | https://harebakery-cmd.github.io/hare-new/ |
| 배합표 (`recipe`) | 준비 화면 (이관 예정) | 다음 단계 4-테이블 마스터 이관 대상 |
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
| `order` | 제품 발주표 | https://harebakery-cmd.github.io/hare-order/ | `hare-order` |
| `new` | 신제품 등록 | https://harebakery-cmd.github.io/hare-new/ | `hare-allergen1` |
| `showcard` | 쇼카드 · 원산지(원라벨) | https://harebakery-cmd.github.io/showcard/ | `hare-allergen1` |
| `production` | 생산일지 (내장) | 없음 (외부 URL 없음 · 이관 예정) | `hare-workspace` (`hareharePortal/shared/productionDiary`) |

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
