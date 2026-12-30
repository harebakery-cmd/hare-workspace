/*
 * 공지사항 — hareharePortal/shared/bulletin (기존 데이터 그대로)
 * 전달사항(ticker)은 읽기 전용으로 함께 표시합니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var store = WS.store;
  var auth = WS.auth;
  var esc = util.esc;

  function mount(container) {
    var state = {
      items: [],
      ticker: [],
      loading: true,
      error: '',
      viewingId: '',
      editingId: '',
      saving: false
    };

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">HARE,HARE · WORKSPACE</span>' +
          '<h2>공지사항</h2>' +
          '<p>매장 공지와 전달사항을 확인합니다. 제목을 누르면 전체 내용을 볼 수 있습니다.</p>' +
        '</div>' +
      '</div>' +
      '<div id="notice-ticker" class="ticker-strip" hidden></div>' +
      '<div id="notice-root"></div>';

    var root = container.querySelector('#notice-root');
    var tickerHost = container.querySelector('#notice-ticker');

    function findItem(id) {
      return state.items.filter(function (x) { return x.id === id; })[0] || null;
    }

    function renderTicker() {
      if (!state.ticker.length) {
        tickerHost.hidden = true;
        tickerHost.innerHTML = '';
        return;
      }
      tickerHost.hidden = false;
      tickerHost.innerHTML =
        '<strong class="ticker-label">전달사항</strong>' +
        '<div class="ticker-items">' +
          state.ticker.map(function (t) { return '<span>' + esc(t.text) + '</span>'; }).join('') +
        '</div>';
    }

    function readDraft() {
      var f = root.querySelector('#notice-form');
      if (!f) return null;
      return { title: f.elements.title.value, body: f.elements.body.value };
    }

    function detailHtml(item, account) {
      var canManage = auth.canManageBulletin(item);
      return '' +
        '<div class="notice-detail-head">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-action="back">← 공지 목록</button>' +
          '<span class="badge">공지사항</span>' +
        '</div>' +
        '<article class="card notice-detail">' +
          '<h3>' + esc(item.title) + '</h3>' +
          '<p class="notice-meta">' + esc(item.authorName || '계정 사용자') + ' · ' + esc(util.formatDateTime(item.updatedAt || item.createdAt)) + '</p>' +
          '<div class="notice-body">' + esc(item.body || '') + '</div>' +
          (canManage ?
            '<div class="notice-actions">' +
              '<button type="button" class="btn btn-sm" data-action="edit" data-id="' + esc(item.id) + '">수정</button>' +
              '<button type="button" class="btn btn-sm btn-danger" data-action="delete" data-id="' + esc(item.id) + '">삭제</button>' +
            '</div>' : '') +
        '</article>';
    }

    function listHtml(account) {
      var editing = state.editingId ? findItem(state.editingId) : null;
      if (state.editingId && !editing) state.editingId = '';

      var composer = '';
      if (account) {
        composer =
          '<form id="notice-form" class="card notice-compose" autocomplete="off">' +
            '<h3>' + (editing ? '공지사항 수정' : '새 공지 등록') + '</h3>' +
            '<label class="field">제목' +
              '<input name="title" maxlength="100" required placeholder="공지 제목" value="' + esc(editing ? editing.title : '') + '">' +
            '</label>' +
            '<label class="field">내용' +
              '<textarea name="body" rows="4" maxlength="1500" required placeholder="공지 내용을 입력하세요.">' + esc(editing ? editing.body : '') + '</textarea>' +
            '</label>' +
            '<input type="hidden" name="editingId" value="' + esc(editing ? editing.id : '') + '">' +
            '<div class="form-actions">' +
              '<button type="submit" class="btn btn-primary">' + (editing ? '수정 저장' : '공지 등록') + '</button>' +
              (editing ? '<button type="button" class="btn btn-ghost" data-action="cancel-edit">취소</button>' : '') +
              '<span class="hint">' + esc(account.displayName || account.name || '') + ' 계정으로 작성합니다.</span>' +
            '</div>' +
          '</form>';
      } else {
        composer =
          '<div class="card notice-compose is-guest">' +
            '<p>공지사항 작성은 로그인 후 이용할 수 있습니다.</p>' +
            '<button type="button" class="btn btn-primary btn-sm" data-action="login">로그인</button>' +
          '</div>';
      }

      var rows = state.items.map(function (item) {
        var canManage = auth.canManageBulletin(item);
        return '' +
          '<article class="notice-item">' +
            '<div class="notice-item-main">' +
              '<button type="button" class="notice-title" data-action="open" data-id="' + esc(item.id) + '">' + esc(item.title) + '</button>' +
              '<span class="notice-meta">' + esc(item.authorName || '계정 사용자') + ' · ' + esc(util.formatDateTime(item.updatedAt || item.createdAt)) + '</span>' +
            '</div>' +
            (canManage ?
              '<div class="notice-item-actions">' +
                '<button type="button" class="btn btn-sm btn-ghost" data-action="edit" data-id="' + esc(item.id) + '">수정</button>' +
                '<button type="button" class="btn btn-sm btn-ghost" data-action="delete" data-id="' + esc(item.id) + '">삭제</button>' +
              '</div>' : '') +
          '</article>';
      }).join('');

      return '' +
        composer +
        '<section class="card notice-board">' +
          '<header class="card-head">' +
            '<h3>공지 목록</h3>' +
            '<span class="count">' + state.items.length + '건</span>' +
          '</header>' +
          '<div class="notice-list">' +
            (rows || '<div class="empty">등록된 공지사항이 없습니다.</div>') +
          '</div>' +
        '</section>';
    }

    function render(keepDraft) {
      var draft = keepDraft ? readDraft() : null;
      var account = auth.getAccount();

      if (state.error) {
        root.innerHTML = '<div class="card empty is-error" role="alert">' + esc(state.error) + '</div>';
        return;
      }
      if (state.loading) {
        root.innerHTML = '<div class="card empty">공지사항을 불러오는 중입니다…</div>';
        return;
      }

      var viewing = state.viewingId ? findItem(state.viewingId) : null;
      if (state.viewingId && !viewing) state.viewingId = '';

      if (viewing) {
        root.innerHTML = detailHtml(viewing, account);
        return;
      }

      root.innerHTML = listHtml(account);

      if (draft) {
        var form = root.querySelector('#notice-form');
        if (form) {
          form.elements.title.value = draft.title;
          form.elements.body.value = draft.body;
        }
      }
    }

    function handleClick(e) {
      var btn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-id');

      if (action === 'open') {
        state.viewingId = id;
        state.editingId = '';
        render(false);
      } else if (action === 'back') {
        state.viewingId = '';
        render(false);
      } else if (action === 'edit') {
        if (!auth.getAccount()) { util.toast('로그인 후 수정할 수 있습니다.', 'error'); return; }
        state.editingId = id;
        state.viewingId = '';
        render(false);
        var form = root.querySelector('#notice-form');
        if (form) {
          form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          try { form.elements.title.focus(); } catch (err) { /* ignore */ }
        }
      } else if (action === 'cancel-edit') {
        state.editingId = '';
        render(false);
      } else if (action === 'delete') {
        var item = findItem(id);
        var account = auth.getAccount();
        if (!item) return;
        if (!auth.canManageBulletin(item)) { util.toast('삭제 권한이 없습니다.', 'error'); return; }
        if (!window.confirm('이 공지사항을 삭제할까요?')) return;
        btn.disabled = true;
        store.deleteBulletin(id).then(function () {
          if (state.viewingId === id) state.viewingId = '';
          if (state.editingId === id) state.editingId = '';
          util.toast('공지사항을 삭제했습니다.');
          render(false);
        }).catch(function (err) {
          btn.disabled = false;
          util.toast('삭제하지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
        });
      } else if (action === 'login') {
        auth.openDialog('login');
      }
    }

    function handleSubmit(e) {
      if (e.target.id !== 'notice-form') return;
      e.preventDefault();
      var form = e.target;
      var account = auth.getAccount();
      if (!account) { util.toast('로그인 후 공지사항을 작성할 수 있습니다.', 'error'); return; }
      var fd = new FormData(form);
      var title = String(fd.get('title') || '').trim();
      var body = String(fd.get('body') || '').trim();
      var id = String(fd.get('editingId') || '');
      if (!title) { util.toast('공지 제목을 입력해 주세요.', 'error'); return; }
      if (title.length > 100) { util.toast('제목은 100자 이내로 입력해 주세요.', 'error'); return; }
      if (!body) { util.toast('공지 내용을 입력해 주세요.', 'error'); return; }
      if (body.length > 1500) { util.toast('내용은 1500자 이내로 입력해 주세요.', 'error'); return; }

      var old = id ? findItem(id) : null;
      if (id && (!old || !auth.canManageBulletin(old))) {
        util.toast('수정 권한이 없습니다.', 'error');
        return;
      }
      var now = new Date().toISOString();
      var entry = {
        title: title,
        body: body,
        authorId: old ? (old.authorId || account.id) : account.id,
        authorName: old ? (old.authorName || account.displayName || account.name) : (account.displayName || account.name),
        createdAt: old ? (old.createdAt || now) : now,
        updatedAt: now
      };

      var submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      store.saveBulletin(id || null, entry).then(function () {
        state.editingId = '';
        util.toast(id ? '공지사항을 수정했습니다.' : '공지사항을 등록했습니다.');
        render(false);
      }).catch(function (err) {
        if (submit) submit.disabled = false;
        util.toast('저장하지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
      });
    }

    var offBulletin = store.subscribeBulletin(function (rows) {
      state.items = rows;
      state.loading = false;
      state.error = '';
      render(true);
    }, function (err) {
      state.loading = false;
      state.error = '공지사항을 불러오지 못했습니다. ' + (err && err.message ? err.message : '');
      render(false);
    });

    var offTicker = store.subscribeTicker(function (rows) {
      state.ticker = rows.filter(function (t) { return t && typeof t.text === 'string' && t.text.trim(); });
      renderTicker();
    }, function () { /* 전달사항은 없어도 공지사항은 정상 표시 */ });

    container.addEventListener('click', handleClick);
    container.addEventListener('submit', handleSubmit);

    render(false);

    return function cleanup() {
      if (offBulletin) offBulletin();
      if (offTicker) offTicker();
      container.removeEventListener('click', handleClick);
      container.removeEventListener('submit', handleSubmit);
    };
  }

  WS.views.notice = { mount: mount };
})();
