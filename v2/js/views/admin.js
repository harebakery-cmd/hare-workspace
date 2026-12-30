/*
 * 게시판 관리 (관리자 전용)
 * - 승인된 관리자(hare01 또는 role === 'admin' && active === true)에게만 메뉴가 보입니다.
 * - 탭 1: 회원 가입 승인 관리 (최고관리자 hare01 전용 동작)
 * - 탭 2: 게시판 설정 안내 (다음 단계 이관)
 *
 * 원산지 선택 · 이름표 미리보기 기능은 원산지(원라벨 관리) 화면(origin.js)으로,
 * 쇼카드·POP 미리보기는 쇼카드 및 POP 스튜디오(showcard.js)로 이동했습니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var store = WS.store;
  var auth = WS.auth;
  var cfg = WS.config;
  var esc = util.esc;

  var ROLE_LABELS = { staff: '직원', manager: '매니저', admin: '관리자', super: '최고관리자' };

  function roleLabel(role) {
    return ROLE_LABELS[role] || role || '';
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
      tab: 'approvals',
      requests: [],
      profiles: [],
      loadingRequests: root,
      loadingProfiles: root,
      error: '',
      status: ''
    };

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">ADMIN · HARE,HARE</span>' +
          '<h2>게시판 관리</h2>' +
          '<p>회원 가입 승인과 게시판 설정을 관리합니다.</p>' +
        '</div>' +
      '</div>' +
      '<div class="tabs" role="tablist" aria-label="게시판 관리 탭">' +
        '<button type="button" class="auth-tab" role="tab" data-admin-tab="approvals" id="admin-tab-approvals" aria-controls="admin-panel">회원 승인 관리</button>' +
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
          '<p class="hint">공지사항 · 캘린더 데이터는 기존 경로를 그대로 사용합니다.</p>' +
        '</section>' +
        '<section class="card admin-section">' +
          '<header class="card-head"><h3>현재 메뉴 구성</h3><span class="count">' + cfg.menu.length + '개 그룹</span></header>' +
          '<div class="menu-summary">' + groups + '</div>' +
        '</section>' +
        '<section class="card admin-section">' +
          '<header class="card-head"><h3>데이터 경로</h3><span class="count">Realtime Database</span></header>' +
          '<ul class="path-list">' +
            '<li><code>' + esc(cfg.paths.bulletin) + '</code><span>공지사항</span></li>' +
            '<li><code>' + esc(cfg.paths.calendarEvents) + '</code><span>캘린더</span></li>' +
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
      panel.innerHTML = state.tab === 'approvals' ? approvalsHtml() : boardsHtml();
      var statusHost = container.querySelector('#admin-status');
      if (statusHost) statusHost.textContent = state.status || '';
    }

    function handleClick(e) {
      var tabBtn = e.target.closest ? e.target.closest('[data-admin-tab]') : null;
      if (tabBtn && container.contains(tabBtn)) {
        state.tab = tabBtn.getAttribute('data-admin-tab');
        render();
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

    var offRequests = null;
    var offProfiles = null;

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

    container.addEventListener('click', handleClick);
    render();

    return function cleanup() {
      if (offRequests) offRequests();
      if (offProfiles) offProfiles();
      container.removeEventListener('click', handleClick);
    };
  }

  WS.views.admin = {
    mount: mount,
    helpers: {
      roleLabel: roleLabel
    }
  };
})();
