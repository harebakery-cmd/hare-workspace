/*
 * 게시판 관리 (관리자 전용)
 * - 승인된 관리자(hare01 또는 role === 'admin' && active === true)에게만 메뉴가 보입니다.
 * - 탭 1: 회원 가입 승인 관리 (최고관리자 hare01 전용 동작)
 * - 탭 2: 원산지 버전 관리 (원산지가 다른 ¹·² 변형을 제품 1개로 묶어 버전 선택 · 이름표 미리보기)
 *         선택값은 이 기기(localStorage)의 v2 미리보기 값이며 운영 DB(main)에는 쓰지 않습니다.
 * - 탭 3: 게시판 설정 안내 (다음 단계 이관)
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
  var esc = util.esc;

  var ROLE_LABELS = { staff: '직원', manager: '매니저', admin: '관리자', super: '최고관리자' };

  var ORIGIN_FILTERS = [
    { key: 'all', label: '전체' },
    { key: 'milk', label: '우유 원산지 변경' },
    { key: 'mango', label: '망고·기타' },
    { key: 'recipe', label: '레시피 상이' }
  ];

  var ORIGIN_KIND_LABELS = {
    milk: '우유 원산지',
    mango: '망고·기타',
    recipe: '레시피 상이',
    other: '원산지 변경'
  };

  function roleLabel(role) {
    return ROLE_LABELS[role] || role || '';
  }

  function originKindLabel(kind) {
    return ORIGIN_KIND_LABELS[kind] || ORIGIN_KIND_LABELS.other;
  }

  function originMatchesFilter(kind, filter) {
    if (!filter || filter === 'all') return true;
    if (filter === 'mango') return kind === 'mango' || kind === 'other' || !kind;
    return kind === filter;
  }

  /* filterOriginGroups(index, search, filter) — 다중 원산지 제품(originOptions >= 2)만 1제품 1카드로 */
  function filterOriginGroups(index, search, filter) {
    var groups = (index && index.originGroups) || [];
    var q = String(search || '').trim().toLowerCase();
    var list = groups.filter(function (rep) {
      if (!originMatchesFilter(rep.originKind || 'other', filter || 'all')) return false;
      if (!q) return true;
      var active = productsLayer ? productsLayer.getActiveOrigin(rep) : null;
      var hay = [
        rep.canonicalName || rep.name || '',
        rep.category || '',
        rep.id || '',
        active ? active.originText : '',
        active ? active.label : '',
        (rep.originOptions || []).map(function (o) {
          return [o.label, o.shortLabel, o.diffSummary, o.sourceId, o.sourceName, (o.origins || []).join(' ')].join(' ');
        }).join(' ')
      ].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    list.sort(function (a, b) {
      var d = String(a.category || '').localeCompare(String(b.category || ''), 'ko');
      if (d) return d;
      return String(a.canonicalName || a.name || '').localeCompare(String(b.canonicalName || b.name || ''), 'ko');
    });
    return list;
  }

  function originFilterCounts(index) {
    var counts = { all: 0, milk: 0, mango: 0, recipe: 0 };
    var groups = (index && index.originGroups) || [];
    groups.forEach(function (rep) {
      var kind = rep.originKind || 'other';
      counts.all++;
      if (kind === 'milk') counts.milk++;
      else if (kind === 'mango' || kind === 'other') counts.mango++;
      else if (kind === 'recipe') counts.recipe++;
    });
    return counts;
  }

  function originCardHtml(rep) {
    var active = productsLayer ? productsLayer.getActiveOrigin(rep) : null;
    var options = (rep && rep.originOptions) || [];
    var name = rep.canonicalName || rep.name || '';
    var cid = rep.canonicalId || rep.id || '';
    var pills = options.map(function (o) {
      var isActive = !!(active && active.optionKey === o.key);
      return '<button type="button" class="origin-pill' + (isActive ? ' is-active' : '') + '"' +
        ' role="radio" aria-checked="' + (isActive ? 'true' : 'false') + '"' +
        ' data-action="select-origin" data-canonical-id="' + esc(cid) + '" data-option-key="' + esc(o.key) + '"' +
        ' title="' + esc(o.diffSummary || o.label || '') + '">' +
        esc(o.shortLabel || o.label || '') +
        '</button>';
    }).join('');
    var statusBadge = rep.active ? '' : '<span class="badge badge-muted">중단 제품</span>';
    var sourceRows = options.map(function (o) {
      return '<li>' +
        '<code>' + esc(o.sourceId) + '</code> ' +
        '<span class="origin-source-name">' + esc(o.sourceName) + '</span>' +
        ' <span class="origin-source-tags">' +
        (o.active ? '<span class="badge badge-ok">활성</span>' : '<span class="badge badge-muted">비활성</span>') +
        (o.isDefault ? ' <span class="badge badge-accent">대표</span>' : '') +
        (active && active.optionKey === o.key ? ' <span class="badge badge-warn">선택됨</span>' : '') +
        '</span>' +
        '<div class="origin-source-origins">' + esc((o.origins || []).join(' / ') || '원산지 미입력') + '</div>' +
        '</li>';
    }).join('');
    var activeDiff = active && active.option ? (active.option.diffSummary || active.label || '') : '';
    return '<article class="origin-card" data-canonical-id="' + esc(cid) + '">' +
      '<div class="origin-card-head">' +
        '<div class="origin-heading">' +
          '<h3 class="origin-name">' + esc(name) + '</h3>' +
          '<p class="origin-meta">' +
            '<span class="badge badge-muted">' + esc(rep.category || '미분류') + '</span>' +
            '<span class="origin-price">' + esc(productsLayer ? productsLayer.formatPrice(rep.price) : '') + '</span>' +
            '<span class="origin-option-count">원산지 버전 ' + options.length + '개</span>' +
            statusBadge +
          '</p>' +
        '</div>' +
        '<span class="badge badge-accent origin-kind">' + esc(originKindLabel(rep.originKind || 'other')) + '</span>' +
      '</div>' +
      '<div class="origin-pills" role="radiogroup" aria-label="' + esc(name) + ' 원산지 버전 선택">' + pills + '</div>' +
      '<p class="origin-active-line">' +
        '<span class="origin-active-cap">현재 선택</span>' +
        '<strong class="origin-active-label">' + esc(active ? active.label : '') + '</strong>' +
        '<span class="origin-active-diff">' + esc(activeDiff) + '</span>' +
        (active && active.selected ? '<span class="badge badge-warn">이 기기 선택</span>' : '<span class="badge badge-muted">기본값</span>') +
      '</p>' +
      '<div class="origin-preview">' +
        '<div class="origin-preview-head">' +
          '<span class="origin-preview-cap">이름표(원라벨) 출력 미리보기</span>' +
          '<button type="button" class="btn btn-sm" data-action="copy-label" data-canonical-id="' + esc(cid) + '">문구 복사</button>' +
        '</div>' +
        '<pre class="origin-label-text">' + esc(active ? active.labelText : '') + '</pre>' +
        '<p class="origin-origins-line">원산지 · ' + esc(active ? active.originText : '원산지 미입력') + '</p>' +
      '</div>' +
      '<details class="origin-sources">' +
        '<summary>원본 레코드 ' + options.length + '건 (¹·² 변형 포함 · 통합 대상)</summary>' +
        '<ul class="origin-source-list">' + sourceRows + '</ul>' +
      '</details>' +
    '</article>';
  }

  function originListHtml(opts) {
    var o = opts || {};
    var list = filterOriginGroups(o.index, o.search, o.filter);
    if (!list.length) {
      return '<div class="card empty">조건에 맞는 다중 원산지 제품이 없습니다.</div>';
    }
    return list.map(originCardHtml).join('');
  }

  function originResultsHtml(opts) {
    var o = opts || {};
    var index = o.index;
    var total = (index && index.originGroups && index.originGroups.length) || 0;
    var list = filterOriginGroups(index, o.search, o.filter);
    return '<div class="origin-list-head">' +
        '<strong>원산지 버전 제품</strong>' +
        '<span class="count" id="origin-count">' + list.length + ' / ' + total + '개</span>' +
      '</div>' +
      '<div id="origin-list" class="origin-list">' + originListHtml(o) + '</div>';
  }

  function originTabHtml(opts) {
    var o = opts || {};
    var notice =
      '<section class="card origin-notice-card">' +
        '<div class="origin-notice-row">' +
          '<span class="badge badge-warn">v2 미리보기</span>' +
          '<p>현재 선택값은 이 기기(<code>localStorage</code>)의 v2 미리보기 설정으로 저장되며, 운영 DB(<code>main</code>)에는 아직 쓰지 않습니다.</p>' +
        '</div>' +
      '</section>';
    if (o.loading) {
      return notice + '<div class="card empty">원산지 버전 목록을 불러오는 중입니다…</div>';
    }
    if (o.error) {
      return notice + '<div class="card empty is-error" role="alert">' + esc(o.error) + '</div>';
    }
    var index = o.index;
    var groups = (index && index.originGroups) || [];
    if (!groups.length) {
      return notice + '<div class="card empty">여러 원산지 버전이 있는 제품이 없습니다.</div>';
    }
    var counts = originFilterCounts(index);
    var currentFilter = o.filter || 'all';
    var chips = ORIGIN_FILTERS.map(function (f) {
      return '<button type="button" class="chip-btn' + (currentFilter === f.key ? ' is-active' : '') + '"' +
        ' data-origin-filter="' + f.key + '" aria-pressed="' + (currentFilter === f.key ? 'true' : 'false') + '">' +
        esc(f.label) + ' <span class="chip-count">' + (counts[f.key] || 0) + '</span>' +
        '</button>';
    }).join('');
    var toolbar =
      '<section class="card origin-toolbar-card">' +
        '<div class="origin-toolbar">' +
          '<label class="field origin-search-field">제품 · 원산지 검색' +
            '<input type="search" data-origin-search value="' + esc(o.search || '') + '" placeholder="예: 우유마들렌, 폴란드산, 망고" autocomplete="off">' +
          '</label>' +
          '<div class="origin-filter-chips" role="group" aria-label="원산지 변경 유형 필터">' + chips + '</div>' +
        '</div>' +
        '<p class="hint">원산지가 실제로 다른 중복 레코드만 제품 1개 카드로 묶었습니다. ¹·² 변형은 따로 보이지 않습니다.</p>' +
      '</section>';
    var results = '<section class="origin-results" id="origin-results">' + originResultsHtml(o) + '</section>';
    var footer =
      '<section class="card origin-footer-card">' +
        '<div class="origin-footer-row">' +
          '<button type="button" class="btn btn-dark btn-sm" data-action="export-origins">선택 내역 JSON 내보내기</button>' +
          '<span class="hint">실제 운영 DB 일괄 반영 전 검토 · 백업용입니다. 운영 DB에는 쓰지 않습니다.</span>' +
        '</div>' +
      '</section>';
    return notice + toolbar + results + footer;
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

  function downloadJson(filename, data) {
    var json = JSON.stringify(data, null, 2);
    var blob = new Blob([json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 1000);
  }

  function mount(container) {
    var account = auth.getAccount();
    if (!auth.isAdmin(account)) {
      container.innerHTML =
        '<div class="page-head"><div><span class="eyebrow">ADMIN</span><h2>게시판 관리</h2></div></div>' +
        '<div class="card empty is-error" role="alert">이 화면은 승인된 관리자만 사용할 수 있습니다.</div>';
      return null;
    }

    var root = auth.isRoot(account);
    var state = {
      tab: root ? 'approvals' : 'origin',
      requests: [],
      profiles: [],
      loadingRequests: root,
      loadingProfiles: root,
      error: '',
      status: '',
      catalogIndex: null,
      catalogLoading: true,
      catalogError: '',
      originSearch: '',
      originFilter: 'all'
    };

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">ADMIN · HARE,HARE</span>' +
          '<h2>게시판 관리</h2>' +
          '<p>회원 가입 승인과 원산지 버전 선택, 게시판 설정을 관리합니다.</p>' +
        '</div>' +
      '</div>' +
      '<div class="tabs" role="tablist" aria-label="게시판 관리 탭">' +
        '<button type="button" class="auth-tab" role="tab" data-admin-tab="approvals" id="admin-tab-approvals" aria-controls="admin-panel">회원 승인 관리</button>' +
        '<button type="button" class="auth-tab" role="tab" data-admin-tab="origin" id="admin-tab-origin" aria-controls="admin-panel">원산지 버전 관리</button>' +
        '<button type="button" class="auth-tab" role="tab" data-admin-tab="boards" id="admin-tab-boards" aria-controls="admin-panel">게시판 설정</button>' +
      '</div>' +
      '<p id="admin-status" class="form-message is-ok" role="status"></p>' +
      '<div id="admin-panel" role="tabpanel" aria-live="polite"></div>';

    var panel = container.querySelector('#admin-panel');

    function findRequest(uid) {
      return state.requests.filter(function (x) { return x.uid === uid; })[0] || null;
    }

    function findProfile(uid) {
      return state.profiles.filter(function (x) { return x.uid === uid; })[0] || null;
    }

    function approvalsHtml() {
      if (!root) {
        return '' +
          '<section class="card placeholder-card">' +
            '<span class="badge">최고관리자 전용</span>' +
            '<h3>회원 가입 승인 관리</h3>' +
            '<p>회원 가입 승인과 승인된 계정 관리는 최고관리자(hare01)만 할 수 있습니다.</p>' +
            '<p class="hint">현재 계정: ' + esc(account.displayName || account.name || account.id) + ' (' + esc(roleLabel(account.role)) + ')</p>' +
          '</section>';
      }

      var requestRows = state.requests.map(function (r) {
        return '' +
          '<article class="approval-card" data-uid="' + esc(r.uid) + '">' +
            '<div class="approval-main">' +
              '<strong>' + esc(r.name || '(이름 없음)') + ' · ' + esc(r.jobTitle || '') + '</strong>' +
              '<p class="notice-meta">' + esc(r.department || '') + ' · 아이디 ' + esc(r.id || '') + ' · ' + esc(r.email || '') + '</p>' +
              '<p class="hint">신청 시각 ' + esc(util.formatDateTime(r.createdAt)) + '</p>' +
            '</div>' +
            '<div class="approval-actions">' +
              '<label class="field field-inline">승인 권한' +
                '<select data-role-for="' + esc(r.uid) + '">' +
                  '<option value="manager">매니저</option>' +
                  '<option value="admin">관리자 · 게시판 메뉴 관리</option>' +
                '</select>' +
              '</label>' +
              '<button type="button" class="btn btn-primary btn-sm" data-action="approve" data-uid="' + esc(r.uid) + '">승인</button>' +
              '<button type="button" class="btn btn-sm btn-danger" data-action="reject" data-uid="' + esc(r.uid) + '">거절</button>' +
            '</div>' +
          '</article>';
      }).join('');

      var profileRows = state.profiles.map(function (p) {
        return '' +
          '<article class="approval-card" data-uid="' + esc(p.uid) + '">' +
            '<div class="approval-main">' +
              '<strong>' + esc(p.name || '(이름 없음)') + ' · ' + esc(p.jobTitle || roleLabel(p.role)) + '</strong>' +
              '<p class="notice-meta">' + esc(p.id || '') + ' · ' + esc(p.department || '') + ' · ' + esc(roleLabel(p.role)) + ' · ' + (p.active === true ? '사용' : '중지') + '</p>' +
            '</div>' +
            '<div class="approval-actions">' +
              '<button type="button" class="btn btn-sm' + (p.active === true ? '' : ' btn-primary') + '" data-action="toggle" data-uid="' + esc(p.uid) + '" data-active="' + (p.active === true ? 'true' : 'false') + '">' +
                (p.active === true ? '사용 중지' : '다시 사용') +
              '</button>' +
            '</div>' +
          '</article>';
      }).join('');

      return '' +
        (state.error ? '<div class="card empty is-error" role="alert">' + esc(state.error) + '</div>' : '') +
        '<section class="card admin-section">' +
          '<header class="card-head">' +
            '<div><h3>회원 가입 승인 대기</h3><p class="hint">신청자의 이름 · 소속 · 직급을 확인한 뒤 승인 권한을 선택하세요.</p></div>' +
            '<span class="count">' + state.requests.length + '건</span>' +
          '</header>' +
          '<div class="approval-list">' +
            (state.loadingRequests
              ? '<div class="empty">신청 목록을 불러오는 중입니다…</div>'
              : (requestRows || '<div class="empty">승인 대기 중인 신청이 없습니다.</div>')) +
          '</div>' +
        '</section>' +
        '<section class="card admin-section">' +
          '<header class="card-head">' +
            '<div><h3>승인된 계정</h3><p class="hint">사용을 중지하면 해당 직원은 다음 확인 시 자동으로 로그아웃됩니다.</p></div>' +
            '<span class="count">' + state.profiles.length + '명</span>' +
          '</header>' +
          '<div class="approval-list">' +
            (state.loadingProfiles
              ? '<div class="empty">승인된 계정을 불러오는 중입니다…</div>'
              : (profileRows || '<div class="empty">승인된 계정이 없습니다.</div>')) +
          '</div>' +
        '</section>';
    }

    function originHtml() {
      return originTabHtml({
        index: state.catalogIndex,
        loading: state.catalogLoading,
        error: state.catalogError,
        search: state.originSearch,
        filter: state.originFilter
      });
    }

    function refreshOriginResults() {
      var host = panel.querySelector('#origin-results');
      if (!host) return;
      host.innerHTML = originResultsHtml({
        index: state.catalogIndex,
        search: state.originSearch,
        filter: state.originFilter
      });
    }

    function boardsHtml() {
      var groups = cfg.menu.map(function (group) {
        var lines = [];
        if (group.items) {
          group.items.forEach(function (item) {
            lines.push('<li><span class="menu-no">' + esc(item.no !== undefined ? item.no : '·') + '</span><span>' + esc(item.label) + '</span></li>');
          });
        }
        if (group.externalLinks) {
          group.externalLinks.forEach(function (link) {
            lines.push('<li><span class="menu-no">' + esc(link.no || '·') + '</span><span>' + esc(link.label) + '</span></li>');
          });
        }
        return '' +
          '<div class="menu-summary-group">' +
            '<h4>' + esc(group.group) + '</h4>' +
            '<ul class="menu-summary-list">' + lines.join('') + '</ul>' +
          '</div>';
      }).join('');

      return '' +
        '<section class="card placeholder-card">' +
          '<span class="badge">이관 예정</span>' +
          '<h3>게시판 · 메뉴 설정</h3>' +
          '<p>게시판과 메뉴를 화면에서 편집하는 기능은 다음 단계에서 이관합니다. 지금 뼈대의 메뉴 구성은 <code>js/config.js</code>의 <code>menu</code> 배열 한 곳에서 관리합니다.</p>' +
          '<p class="hint">공지사항 · 일정표 데이터는 기존 경로를 그대로 사용합니다.</p>' +
        '</section>' +
        '<section class="card admin-section">' +
          '<header class="card-head"><h3>현재 메뉴 구성</h3><span class="count">' + cfg.menu.length + '개 그룹</span></header>' +
          '<div class="menu-summary">' + groups + '</div>' +
        '</section>' +
        '<section class="card admin-section">' +
          '<header class="card-head"><h3>데이터 경로</h3><span class="count">Realtime Database</span></header>' +
          '<ul class="path-list">' +
            '<li><code>' + esc(cfg.paths.bulletin) + '</code><span>공지사항</span></li>' +
            '<li><code>' + esc(cfg.paths.calendarEvents) + '</code><span>일정표</span></li>' +
            '<li><code>' + esc(cfg.paths.ticker) + '</code><span>전달사항</span></li>' +
            '<li><code>' + esc(cfg.paths.identityRequests) + '</code><span>가입 신청</span></li>' +
            '<li><code>' + esc(cfg.paths.identityProfiles) + '</code><span>승인 프로필</span></li>' +
            '<li><code>' + esc(cfg.paths.catalog) + '</code><span>제품 · 원산지 마스터(읽기 전용)</span></li>' +
          '</ul>' +
        '</section>';
    }

    function render() {
      if (!auth.isAdmin(auth.getAccount())) {
        panel.innerHTML = '<div class="card empty is-error" role="alert">이 화면은 승인된 관리자만 사용할 수 있습니다.</div>';
        return;
      }
      var tabs = container.querySelectorAll('[data-admin-tab]');
      for (var i = 0; i < tabs.length; i++) {
        var t = tabs[i];
        var selected = t.getAttribute('data-admin-tab') === state.tab;
        t.setAttribute('aria-selected', selected ? 'true' : 'false');
        t.className = 'auth-tab' + (selected ? ' is-active' : '');
      }
      panel.innerHTML = state.tab === 'approvals'
        ? approvalsHtml()
        : (state.tab === 'origin' ? originHtml() : boardsHtml());
      var statusHost = container.querySelector('#admin-status');
      if (statusHost) statusHost.textContent = state.status || '';
    }

    function handleOriginAction(btn) {
      var action = btn.getAttribute('data-action');
      var cid = btn.getAttribute('data-canonical-id');
      if (action === 'select-origin') {
        var optionKey = btn.getAttribute('data-option-key');
        if (!cid || !optionKey || !productsLayer) return;
        productsLayer.setOriginSelection(cid, optionKey);
        var entry = state.catalogIndex && state.catalogIndex.byId[cid];
        var active = entry ? productsLayer.getActiveOrigin(entry) : null;
        if (active) {
          util.toast((active.displayName || '') + ' → ' + active.label + ' 선택 (이 기기 미리보기)');
        }
        render();
        return;
      }
      if (action === 'copy-label') {
        if (!cid || !productsLayer) return;
        var labelEntry = state.catalogIndex && state.catalogIndex.byId[cid];
        var labelActive = labelEntry ? productsLayer.getActiveOrigin(labelEntry) : null;
        if (!labelActive) return;
        copyToClipboard(labelActive.labelText).then(function () {
          util.toast('이름표 문구를 복사했습니다.');
        }).catch(function () {
          util.toast('이름표 문구를 복사하지 못했습니다.', 'error');
        });
        return;
      }
      if (action === 'export-origins') {
        if (!productsLayer) return;
        try {
          var data = productsLayer.buildOriginExport(state.catalogIndex);
          var filename = 'hare-origin-selection-' + util.todayKST().replace(/-/g, '') + '.json';
          downloadJson(filename, data);
          util.toast('선택 내역 JSON을 내보냈습니다. (' + data.selections.length + '개 제품)');
        } catch (err) {
          util.toast('선택 내역을 내보내지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
        }
      }
    }

    function handleClick(e) {
      var tabBtn = e.target.closest ? e.target.closest('[data-admin-tab]') : null;
      if (tabBtn && container.contains(tabBtn)) {
        state.tab = tabBtn.getAttribute('data-admin-tab');
        render();
        return;
      }

      var filterBtn = e.target.closest ? e.target.closest('[data-origin-filter]') : null;
      if (filterBtn && container.contains(filterBtn)) {
        state.originFilter = filterBtn.getAttribute('data-origin-filter') || 'all';
        render();
        return;
      }

      var originBtn = e.target.closest ? e.target.closest('[data-action="select-origin"], [data-action="copy-label"], [data-action="export-origins"]') : null;
      if (originBtn && container.contains(originBtn)) {
        handleOriginAction(originBtn);
        return;
      }

      var btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-action');
      var uid = btn.getAttribute('data-uid');
      if (!uid) return;

      if (action === 'approve') {
        var req = findRequest(uid);
        if (!req) return;
        var select = container.querySelector('[data-role-for="' + uid.replace(/"/g, '\\"') + '"]');
        var role = select ? select.value : 'manager';
        if (!window.confirm(req.name + '님을 ' + roleLabel(role) + ' 권한으로 승인할까요?')) return;
        btn.disabled = true;
        auth.approveRequest(uid, role).then(function () {
          state.status = req.name + '님을 ' + roleLabel(role) + '(으)로 승인했습니다.';
          util.toast(state.status);
        }).catch(function (err) {
          state.status = '';
          util.toast('승인하지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
        }).then(function () {
          btn.disabled = false;
          render();
        });
      } else if (action === 'reject') {
        var target = findRequest(uid);
        if (!target) return;
        if (!window.confirm(target.name + '님의 가입 신청을 거절할까요? 신청 기록이 삭제됩니다.')) return;
        btn.disabled = true;
        auth.rejectRequest(uid).then(function () {
          state.status = target.name + '님의 가입 신청을 거절했습니다.';
          util.toast(state.status);
        }).catch(function (err) {
          util.toast('거절하지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
        }).then(function () {
          btn.disabled = false;
          render();
        });
      } else if (action === 'toggle') {
        var prof = findProfile(uid);
        if (!prof) return;
        var active = prof.active === true;
        if (!window.confirm(prof.name + ' 계정을 ' + (active ? '중지' : '다시 사용') + '할까요?')) return;
        btn.disabled = true;
        auth.setProfileActive(uid, !active).then(function () {
          state.status = prof.name + ' 계정을 ' + (active ? '중지' : '다시 사용') + '했습니다.';
          util.toast(state.status);
        }).catch(function (err) {
          util.toast('변경하지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
        }).then(function () {
          btn.disabled = false;
          render();
        });
      }
    }

    function handleInput(e) {
      var t = e.target;
      if (!t || !t.matches || !t.matches('[data-origin-search]')) return;
      state.originSearch = t.value || '';
      refreshOriginResults();
    }

    var offRequests = null;
    var offProfiles = null;
    var offCatalog = null;

    if (root) {
      offRequests = store.subscribeRequests(function (rows) {
        state.requests = rows;
        state.loadingRequests = false;
        state.error = '';
        render();
      }, function (err) {
        state.loadingRequests = false;
        state.error = '신청 목록을 읽지 못했습니다. Firebase 규칙(FIREBASE-IDENTITY-RULES.md)을 확인해 주세요. ' + (err && err.message ? err.message : '');
        render();
      });

      offProfiles = store.subscribeProfiles(function (rows) {
        state.profiles = rows;
        state.loadingProfiles = false;
        render();
      }, function (err) {
        state.loadingProfiles = false;
        if (!state.error) state.error = '승인된 계정을 읽지 못했습니다. ' + (err && err.message ? err.message : '');
        render();
      });
    }

    /* 원산지 버전 관리: shared/catalog 읽기 전용 구독 (운영 DB 쓰기 없음) */
    offCatalog = store.onValue(cfg.paths.catalog, function (raw) {
      state.catalogIndex = productsLayer ? productsLayer.buildProductIndex(raw) : null;
      state.catalogLoading = false;
      state.catalogError = '';
      if (state.tab === 'origin') render();
    }, function (err) {
      state.catalogLoading = false;
      state.catalogError = '제품·원산지 목록을 불러오지 못했습니다. ' + (err && err.message ? err.message : '연결 상태를 확인해 주세요.');
      if (state.tab === 'origin') render();
    });

    container.addEventListener('click', handleClick);
    container.addEventListener('input', handleInput);
    render();

    return function cleanup() {
      if (offRequests) offRequests();
      if (offProfiles) offProfiles();
      if (offCatalog) { try { offCatalog(); } catch (e) { /* ignore */ } }
      container.removeEventListener('click', handleClick);
      container.removeEventListener('input', handleInput);
    };
  }

  WS.views.admin = {
    mount: mount,
    helpers: {
      ORIGIN_FILTERS: ORIGIN_FILTERS,
      originKindLabel: originKindLabel,
      originMatchesFilter: originMatchesFilter,
      filterOriginGroups: filterOriginGroups,
      originFilterCounts: originFilterCounts,
      originCardHtml: originCardHtml,
      originListHtml: originListHtml,
      originResultsHtml: originResultsHtml,
      originTabHtml: originTabHtml
    }
  };
})();
