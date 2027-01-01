/*
 * 게시판 관리 (관리자 전용)
 * - 승인된 관리자(hare01 또는 role === 'admin' && active === true)에게만 메뉴가 보입니다.
 * - 탭 1: 회원 가입 승인 관리 — 가입 승인(직원 · 매니저 · 관리자) + 승인된 계정 권한 변경 · 사용 중지 (최고관리자 hare01 전용 동작)
 * - 탭 2: 게시판 설정 — 게시판별 열람 권한(전체 공개 · 로그인 직원 이상 · 매니저 이상 · 관리자 전용)
 *         hareharePortal/shared/catalog/boardPermissions 에 실시간 저장(관리자 쓰기)되어
 *         사이드바 숨김 · 주소 직접 진입 차단 안내에 즉시 반영됩니다.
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
  var ROLE_VALUES = ['staff', 'manager', 'admin'];

  function roleLabel(role) {
    return ROLE_LABELS[role] || role || '';
  }

  /* 승인 · 권한 변경 드롭다운은 직원 · 매니저 · 관리자 3가지 (값이 없으면 기존 기본값 매니저) */
  function normalizeRole(role) {
    return ROLE_VALUES.indexOf(role) >= 0 ? role : 'manager';
  }

  function roleOptionsHtml(currentRole) {
    return ROLE_VALUES.map(function (r) {
      return '<option value="' + r + '"' + (r === currentRole ? ' selected' : '') + '>' + roleLabel(r) + '</option>';
    }).join('');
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
      status: '',
      boardDraft: {},
      boardLive: {},
      boardLoaded: false,
      boardError: '',
      savingBoard: false
    };

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">ADMIN · HARE,HARE</span>' +
          '<h2>게시판 관리</h2>' +
          '<p>회원 가입 승인과 게시판별 열람 권한을 관리합니다.</p>' +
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

    /* ---------------- 회원 승인 관리 탭 ---------------- */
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
                '<select data-role-for="' + esc(r.uid) + '" aria-label="' + esc((r.name || '신청자') + ' 승인 권한') + '">' +
                  roleOptionsHtml('manager') +
                '</select>' +
              '</label>' +
              '<button type="button" class="btn btn-primary btn-sm" data-action="approve" data-uid="' + esc(r.uid) + '">승인</button>' +
              '<button type="button" class="btn btn-sm btn-danger" data-action="reject" data-uid="' + esc(r.uid) + '">거절</button>' +
            '</div>' +
          '</article>';
      }).join('');

      var profileRows = state.profiles.map(function (p) {
        var curRole = normalizeRole(p.role);
        return '' +
          '<article class="approval-card" data-uid="' + esc(p.uid) + '">' +
            '<div class="approval-main">' +
              '<strong>' + esc(p.name || '(이름 없음)') + ' · ' + esc(p.jobTitle || roleLabel(curRole)) + '</strong>' +
              '<p class="notice-meta">' + esc(p.id || '') + ' · ' + esc(p.department || '') + ' · ' + esc(roleLabel(curRole)) + ' · ' + (p.active === true ? '사용' : '중지') + '</p>' +
            '</div>' +
            '<div class="approval-actions">' +
              '<label class="field field-inline board-role-change">권한 변경' +
                '<select data-role-change-for="' + esc(p.uid) + '" aria-label="' + esc((p.name || p.id || '계정') + ' 권한') + '">' +
                  roleOptionsHtml(curRole) +
                '</select>' +
              '</label>' +
              '<button type="button" class="btn btn-sm" data-action="change-role" data-uid="' + esc(p.uid) + '">변경</button>' +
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
            '<div><h3>승인된 계정</h3><p class="hint">권한을 바꾸면 해당 직원 화면에 바로 적용됩니다. 사용을 중지하면 다음 확인 시 자동으로 로그아웃됩니다.</p></div>' +
            '<span class="count">' + state.profiles.length + '명</span>' +
          '</header>' +
          '<div class="approval-list">' +
            (state.loadingProfiles
              ? '<div class="empty">승인된 계정을 불러오는 중입니다…</div>'
              : (profileRows || '<div class="empty">승인된 계정이 없습니다.</div>')) +
          '</div>' +
        '</section>';
    }

    /* ---------------- 게시판 설정 탭 ---------------- */
    function boardGroups() {
      var groups = [];
      (cfg.menu || []).forEach(function (group) {
        if (!group.items || !group.items.length) return;
        groups.push({
          name: group.group,
          items: group.items.map(function (item) {
            return {
              id: item.id,
              no: item.no !== undefined ? item.no : '·',
              label: item.label,
              fixed: auth.isFixedBoard(item.id),
              first: item.id === cfg.defaultRoute
            };
          })
        });
      });
      return groups;
    }

    function boardOptionsHtml(selected) {
      return auth.BOARD_VALUES.map(function (v) {
        return '<option value="' + esc(v) + '"' + (v === selected ? ' selected' : '') + '>' + esc(auth.boardPermLabel(v)) + '</option>';
      }).join('');
    }

    function boardsHtml() {
      var dirty = boardDirty();
      var syncBadge;
      if (dirty) syncBadge = '<span class="badge badge-warn" data-board-sync="dirty">미저장 변경 있음</span>';
      else if (state.boardLoaded) syncBadge = '<span class="badge badge-ok" data-board-sync="live">실시간 동기화</span>';
      else if (state.boardError) syncBadge = '<span class="badge badge-danger" data-board-sync="error">기본값 사용 중</span>';
      else syncBadge = '<span class="badge" data-board-sync="default">기본값 · 연결 대기</span>';

      var rows = boardGroups().map(function (group) {
        var items = group.items.map(function (it) {
          var control;
          if (it.fixed) {
            control = '<span class="board-perm-fixed" data-board-fixed="' + esc(it.id) + '">🔒 관리자 전용 (고정)</span>';
          } else {
            var value = state.boardDraft[it.id] || auth.boardPermission(it.id);
            control = '<select class="board-perm-select" data-board-perm="' + esc(it.id) + '" aria-label="' + esc(it.label + ' 열람 권한') + '">' +
              boardOptionsHtml(value) +
            '</select>';
          }
          return '' +
            '<div class="board-perm-row" data-board-row="' + esc(it.id) + '">' +
              '<span class="board-perm-name">' +
                '<span class="menu-no">' + esc(it.no) + '</span>' +
                '<span class="board-perm-label">' + esc(it.label) + '</span>' +
                (it.first ? '<span class="board-perm-tag">첫 화면</span>' : '') +
              '</span>' +
              control +
            '</div>';
        }).join('');
        return '' +
          '<div class="board-perm-group">' +
            '<h4 class="board-perm-group-title">' + esc(group.name) + '</h4>' +
            items +
          '</div>';
      }).join('');

      var footHint;
      if (dirty) footHint = '저장하지 않은 변경이 있습니다. <strong>설정 저장</strong>을 눌러 적용하세요.';
      else if (state.boardError) footHint = '권한 설정을 불러오지 못해 기본값으로 표시하고 있습니다.';
      else footHint = '권한이 없는 메뉴는 사이드바에서 숨겨지고, 주소로 직접 들어와도 열람이 막힙니다.';

      return '' +
        '<section class="card admin-section board-perm-card">' +
          '<header class="card-head">' +
            '<div>' +
              '<h3>게시판별 열람 권한</h3>' +
              '<p class="hint">메뉴마다 열람 범위를 고르고 <strong>설정 저장</strong>을 누르면 모든 기기에 바로 반영됩니다.</p>' +
            '</div>' +
            syncBadge +
          '</header>' +
          '<div class="board-perm-list">' + rows + '</div>' +
          '<p class="hint board-perm-legend">전체 공개 = 비로그인 포함 · 로그인 직원 이상 = 승인된 직원부터 · 매니저 이상 · 관리자 전용</p>' +
          '<div class="board-perm-foot">' +
            '<p class="hint">' + footHint + '</p>' +
            '<button type="button" class="btn btn-primary" data-action="save-board-perms"' + (dirty ? '' : ' disabled') + '>설정 저장</button>' +
          '</div>' +
          '<p class="hint board-perm-note">안내: 메뉴 숨김과 차단 안내는 이 화면에서 즉시 적용되며, 민감한 데이터베이스 경로의 실제 보안은 Firebase 보안 규칙에 따릅니다.</p>' +
        '</section>' +
        '<details class="card admin-paths">' +
          '<summary class="admin-paths-summary"><span>데이터 경로</span><span class="count">Realtime Database</span></summary>' +
          '<ul class="path-list">' +
            '<li><code>' + esc(cfg.paths.bulletin) + '</code><span>공지사항</span></li>' +
            '<li><code>' + esc(cfg.paths.calendarEvents) + '</code><span>캘린더</span></li>' +
            '<li><code>' + esc(cfg.paths.ticker) + '</code><span>전달사항</span></li>' +
            '<li><code>' + esc(cfg.paths.identityRequests) + '</code><span>가입 신청</span></li>' +
            '<li><code>' + esc(cfg.paths.identityProfiles) + '</code><span>승인 프로필</span></li>' +
            '<li><code>' + esc(cfg.paths.catalog) + '</code><span>제품 · 원산지 마스터(읽기 전용)</span></li>' +
            '<li><code>' + esc(cfg.paths.catalogBoardPermissions) + '</code><span>게시판별 열람 권한</span></li>' +
          '</ul>' +
        '</details>';
    }

    /* ---------------- 게시판 권한 상태 ---------------- */
    function cloneMap(map) {
      var out = {};
      Object.keys(map || {}).forEach(function (k) { out[k] = map[k]; });
      return out;
    }

    function readBoardLive() {
      var st = (typeof auth.boardState === 'function')
        ? auth.boardState()
        : { loaded: false, error: '', permissions: (typeof auth.effectiveBoardPermissions === 'function' ? auth.effectiveBoardPermissions() : {}) };
      state.boardLive = cloneMap(st.permissions || {});
      state.boardLoaded = st.loaded === true;
      state.boardError = st.error || '';
    }

    function boardDirty() {
      var keys = Object.keys(state.boardLive);
      for (var i = 0; i < keys.length; i++) {
        if (state.boardDraft[keys[i]] !== state.boardLive[keys[i]]) return true;
      }
      var draftKeys = Object.keys(state.boardDraft);
      for (var j = 0; j < draftKeys.length; j++) {
        if (state.boardLive[draftKeys[j]] !== state.boardDraft[draftKeys[j]]) return true;
      }
      return false;
    }

    readBoardLive();
    state.boardDraft = cloneMap(state.boardLive);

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
        if (state.tab === 'boards') {
          var wasDirty = boardDirty();
          readBoardLive();
          if (!wasDirty) state.boardDraft = cloneMap(state.boardLive);
        }
        render();
        return;
      }

      var btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-action');

      if (action === 'save-board-perms') {
        if (state.savingBoard) return;
        if (!boardDirty()) {
          util.toast('변경된 설정이 없습니다.');
          return;
        }
        if (!window.confirm('게시판 열람 권한을 저장할까요?\n저장하면 모든 기기에 바로 적용됩니다.')) return;
        state.savingBoard = true;
        btn.disabled = true;
        auth.updateBoardPermissions(state.boardDraft).then(function () {
          state.status = '게시판 열람 권한을 저장했습니다.';
          util.toast(state.status);
        }).catch(function (err) {
          state.status = '';
          util.toast('저장하지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
        }).then(function () {
          state.savingBoard = false;
          btn.disabled = false;
          render();
        });
        return;
      }

      var uid = btn.getAttribute('data-uid');
      if (!uid) return;

      if (action === 'approve') {
        var req = findRequest(uid);
        if (!req) return;
        var select = container.querySelector('[data-role-for="' + uid.replace(/"/g, '\\"') + '"]');
        var role = normalizeRole(select ? select.value : 'manager');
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
      } else if (action === 'change-role') {
        var prof = findProfile(uid);
        if (!prof) return;
        var curRole = normalizeRole(prof.role);
        var roleSel = container.querySelector('[data-role-change-for="' + uid.replace(/"/g, '\\"') + '"]');
        var newRole = normalizeRole(roleSel ? roleSel.value : curRole);
        if (newRole === curRole) {
          util.toast(prof.name + '님은 이미 ' + roleLabel(curRole) + ' 권한입니다.');
          return;
        }
        if (!window.confirm(prof.name + '님의 권한을 ' + roleLabel(curRole) + ' → ' + roleLabel(newRole) + '(으)로 바꿀까요?')) return;
        btn.disabled = true;
        auth.updateProfileRole(uid, newRole).then(function () {
          state.status = prof.name + '님의 권한을 ' + roleLabel(newRole) + '(으)로 변경했습니다.';
          util.toast(state.status);
        }).catch(function (err) {
          state.status = '';
          util.toast('권한을 바꾸지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
        }).then(function () {
          btn.disabled = false;
          render();
        });
      } else if (action === 'toggle') {
        var prof2 = findProfile(uid);
        if (!prof2) return;
        var active = prof2.active === true;
        if (!window.confirm(prof2.name + ' 계정을 ' + (active ? '중지' : '다시 사용') + '할까요?')) return;
        btn.disabled = true;
        auth.setProfileActive(uid, !active).then(function () {
          state.status = prof2.name + ' 계정을 ' + (active ? '중지' : '다시 사용') + '했습니다.';
          util.toast(state.status);
        }).catch(function (err) {
          util.toast('변경하지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
        }).then(function () {
          btn.disabled = false;
          render();
        });
      }
    }

    function handleChange(e) {
      var target = e && e.target ? e.target : null;
      if (!target || !target.getAttribute) return;
      var key = target.getAttribute('data-board-perm');
      if (!key) return;
      var value = target.value;
      if (auth.BOARD_VALUES.indexOf(value) < 0) return;
      state.boardDraft[key] = value;
      render();
    }

    var offRequests = null;
    var offProfiles = null;
    var offBoard = null;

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

    /* 게시판 권한 실시간 구독 — 다른 관리자가 저장하거나, 저장 직후 DB 반영을 바로 되돌려 표시 */
    if (typeof auth.subscribeBoardPermissions === 'function') {
      offBoard = auth.subscribeBoardPermissions(function () {
        var wasDirty = boardDirty();
        readBoardLive();
        if (!wasDirty) {
          state.boardDraft = cloneMap(state.boardLive);
        } else {
          Object.keys(state.boardLive).forEach(function (k) {
            if (!Object.prototype.hasOwnProperty.call(state.boardDraft, k)) state.boardDraft[k] = state.boardLive[k];
          });
        }
        if (state.tab === 'boards') render();
      });
    }

    container.addEventListener('click', handleClick);
    container.addEventListener('change', handleChange);
    render();

    return function cleanup() {
      if (offRequests) offRequests();
      if (offProfiles) offProfiles();
      if (offBoard) offBoard();
      container.removeEventListener('click', handleClick);
      container.removeEventListener('change', handleChange);
    };
  }

  WS.views.admin = {
    mount: mount,
    helpers: {
      roleLabel: roleLabel,
      normalizeRole: normalizeRole
    }
  };
})();
