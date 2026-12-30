/*
 * 일정표(월캘린더) — hareharePortal/shared/calendarEvents (기존 데이터 그대로)
 * 일정 등록 · 수정 · 삭제는 Firebase 규칙상 최고관리자(hare01)만 가능합니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var store = WS.store;
  var auth = WS.auth;
  var esc = util.esc;

  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  function mount(container) {
    var today = util.todayKST();
    var state = {
      events: [],
      loading: true,
      error: '',
      ym: today.slice(0, 7),
      selected: today,
      formOpen: false,
      editingId: '',
      saving: false
    };

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">HARE,HARE · WORKSPACE</span>' +
          '<h2>일정표(월캘린더)</h2>' +
          '<p>날짜를 선택하면 그날의 일정을 볼 수 있습니다. 월 이동 버튼으로 일정을 살펴보세요.</p>' +
        '</div>' +
      '</div>' +
      '<div id="calendar-root"></div>';

    var root = container.querySelector('#calendar-root');

    function findEvent(id) {
      return state.events.filter(function (x) { return x.id === id; })[0] || null;
    }

    function eventsOn(date) {
      return state.events.filter(function (e) { return e && e.date === date; }).sort(function (a, b) {
        return String(a.time || '99:99').localeCompare(String(b.time || '99:99')) || String(a.title || '').localeCompare(String(b.title || ''));
      });
    }

    function eventDates() {
      var map = {};
      state.events.forEach(function (e) { if (e && e.date) map[e.date] = (map[e.date] || 0) + 1; });
      return map;
    }

    function readDraft() {
      var f = root.querySelector('#calendar-form');
      if (!f) return null;
      return {
        date: f.elements.date.value,
        time: f.elements.time.value,
        title: f.elements.title.value,
        description: f.elements.description.value
      };
    }

    function gridHtml() {
      var counts = eventDates();
      var first = util.firstWeekday(state.ym);
      var total = util.daysInMonth(state.ym);
      var cells = '';
      var i;
      for (i = 0; i < first; i++) cells += '<span class="cal-blank" aria-hidden="true"></span>';
      for (i = 1; i <= total; i++) {
        var date = state.ym + '-' + util.pad2(i);
        var count = counts[date] || 0;
        var cls = 'cal-day';
        if (date === today) cls += ' is-today';
        if (date === state.selected) cls += ' is-selected';
        if (count) cls += ' has-events';
        var dots = '';
        for (var d = 0; d < Math.min(count, 4); d++) dots += '<span class="cal-dot"></span>';
        cells += '' +
          '<button type="button" class="' + cls + '" data-date="' + date + '" aria-label="' + esc(util.formatDateLong(date)) + (count ? ' 일정 ' + count + '건' : '') + '"' + (date === state.selected ? ' aria-current="date"' : '') + '>' +
            '<span class="cal-day-num">' + i + '</span>' +
            (count ? '<span class="cal-dots">' + dots + (count > 4 ? '<span class="cal-more">+' + (count - 4) + '</span>' : '') + '</span>' : '') +
          '</button>';
      }
      return '' +
        '<section class="card cal-card">' +
          '<div class="cal-toolbar">' +
            '<div class="cal-nav">' +
              '<button type="button" class="icon-btn" data-cal="prev" aria-label="이전 달">‹</button>' +
              '<h3>' + esc(util.formatMonthTitle(state.ym)) + '</h3>' +
              '<button type="button" class="icon-btn" data-cal="next" aria-label="다음 달">›</button>' +
            '</div>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-cal="today">오늘</button>' +
          '</div>' +
          '<div class="cal-weekdays">' + WEEKDAYS.map(function (w, idx) {
            return '<span class="' + (idx === 0 ? 'is-sun' : idx === 6 ? 'is-sat' : '') + '">' + w + '</span>';
          }).join('') + '</div>' +
          '<div class="cal-grid">' + cells + '</div>' +
        '</section>';
    }

    function agendaHtml() {
      var account = auth.getAccount();
      var canEdit = auth.isRoot(account);
      var rows = eventsOn(state.selected);
      var list = rows.map(function (ev) {
        return '' +
          '<article class="event-item">' +
            '<div class="event-main">' +
              '<time class="event-time">' + esc(ev.time || '종일') + '</time>' +
              '<div>' +
                '<h4>' + esc(ev.title) + '</h4>' +
                (ev.description ? '<p>' + esc(ev.description) + '</p>' : '') +
              '</div>' +
            '</div>' +
            (canEdit ?
              '<div class="event-actions">' +
                '<button type="button" class="btn btn-sm btn-ghost" data-action="cal-edit" data-id="' + esc(ev.id) + '">수정</button>' +
                '<button type="button" class="btn btn-sm btn-ghost" data-action="cal-delete" data-id="' + esc(ev.id) + '">삭제</button>' +
              '</div>' : '') +
          '</article>';
      }).join('');

      var editing = state.editingId ? findEvent(state.editingId) : null;
      if (state.editingId && !editing) state.editingId = '';

      var form = '';
      if (canEdit && state.formOpen) {
        form =
          '<form id="calendar-form" class="cal-form" autocomplete="off">' +
            '<h3>' + (editing ? '일정 수정' : '일정 등록') + '</h3>' +
            '<div class="form-grid">' +
              '<label class="field">날짜<input name="date" type="date" required value="' + esc(editing ? editing.date : state.selected) + '"></label>' +
              '<label class="field">시간<input name="time" type="time" value="' + esc(editing ? (editing.time || '') : '') + '"></label>' +
              '<label class="field field-wide">제목<input name="title" maxlength="100" required value="' + esc(editing ? editing.title : '') + '"></label>' +
              '<label class="field field-wide">내용<textarea name="description" rows="3" maxlength="1000">' + esc(editing ? (editing.description || '') : '') + '</textarea></label>' +
            '</div>' +
            '<input type="hidden" name="editingId" value="' + esc(editing ? editing.id : '') + '">' +
            '<div class="form-actions">' +
              '<button type="submit" class="btn btn-primary">' + (editing ? '수정 저장' : '일정 등록') + '</button>' +
              '<button type="button" class="btn btn-ghost" data-action="cal-cancel">취소</button>' +
            '</div>' +
          '</form>';
      }

      return '' +
        '<section class="card cal-agenda">' +
          '<header class="card-head">' +
            '<div>' +
              '<span class="eyebrow">SELECTED DATE</span>' +
              '<h3>' + esc(util.formatDateLong(state.selected)) + ' 일정</h3>' +
            '</div>' +
            (canEdit && !state.formOpen ? '<button type="button" class="btn btn-primary btn-sm" data-action="cal-new">+ 일정 등록</button>' : '') +
          '</header>' +
          (canEdit ? '' : '<p class="hint">일정 등록·수정은 최고관리자(hare01) 로그인 후 할 수 있습니다.</p>') +
          '<div class="agenda-list">' + (list || '<div class="empty">이 날짜에 등록된 일정이 없습니다.</div>') + '</div>' +
          form +
        '</section>';
    }

    function render(keepDraft) {
      var draft = keepDraft ? readDraft() : null;

      if (state.error) {
        root.innerHTML = '<div class="card empty is-error" role="alert">' + esc(state.error) + '</div>';
        return;
      }
      if (state.loading) {
        root.innerHTML = '<div class="card empty">일정을 불러오는 중입니다…</div>';
        return;
      }

      root.innerHTML =
        '<div class="cal-layout">' +
          '<div class="cal-main">' + gridHtml() + '</div>' +
          '<div class="cal-side">' + agendaHtml() + '</div>' +
        '</div>';

      if (draft) {
        var form = root.querySelector('#calendar-form');
        if (form) {
          form.elements.date.value = draft.date;
          form.elements.time.value = draft.time;
          form.elements.title.value = draft.title;
          form.elements.description.value = draft.description;
        }
      }
    }

    function handleClick(e) {
      var calBtn = e.target.closest ? e.target.closest('[data-cal]') : null;
      if (calBtn && container.contains(calBtn)) {
        var dir = calBtn.getAttribute('data-cal');
        if (dir === 'prev') state.ym = util.shiftMonth(state.ym, -1);
        else if (dir === 'next') state.ym = util.shiftMonth(state.ym, 1);
        else if (dir === 'today') {
          state.ym = today.slice(0, 7);
          state.selected = today;
          state.formOpen = false;
          state.editingId = '';
        }
        render(false);
        return;
      }

      var dayBtn = e.target.closest ? e.target.closest('[data-date]') : null;
      if (dayBtn && container.contains(dayBtn)) {
        state.selected = dayBtn.getAttribute('data-date');
        state.formOpen = false;
        state.editingId = '';
        render(false);
        return;
      }

      var actionBtn = e.target.closest ? e.target.closest('[data-action]') : null;
      if (!actionBtn || !container.contains(actionBtn)) return;
      var action = actionBtn.getAttribute('data-action');
      var id = actionBtn.getAttribute('data-id');

      if (action === 'cal-new') {
        if (!auth.isRoot(auth.getAccount())) { util.toast('일정 등록은 최고관리자(hare01)만 할 수 있습니다.', 'error'); return; }
        state.formOpen = true;
        state.editingId = '';
        render(false);
        var f = root.querySelector('#calendar-form');
        if (f) { try { f.elements.title.focus(); } catch (err) { /* ignore */ } }
      } else if (action === 'cal-edit') {
        if (!auth.isRoot(auth.getAccount())) { util.toast('일정 수정은 최고관리자(hare01)만 할 수 있습니다.', 'error'); return; }
        state.editingId = id;
        state.formOpen = true;
        render(false);
      } else if (action === 'cal-cancel') {
        state.formOpen = false;
        state.editingId = '';
        render(false);
      } else if (action === 'cal-delete') {
        if (!auth.isRoot(auth.getAccount())) { util.toast('일정 삭제는 최고관리자(hare01)만 할 수 있습니다.', 'error'); return; }
        if (!window.confirm('이 일정을 삭제할까요?')) return;
        actionBtn.disabled = true;
        store.deleteCalendarEvent(id).then(function () {
          if (state.editingId === id) { state.editingId = ''; state.formOpen = false; }
          util.toast('일정을 삭제했습니다.');
          render(false);
        }).catch(function (err) {
          actionBtn.disabled = false;
          util.toast('삭제하지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
        });
      }
    }

    function handleSubmit(e) {
      if (e.target.id !== 'calendar-form') return;
      e.preventDefault();
      var form = e.target;
      if (!auth.isRoot(auth.getAccount())) {
        util.toast('일정 저장은 최고관리자(hare01)만 할 수 있습니다.', 'error');
        return;
      }
      var fd = new FormData(form);
      var date = String(fd.get('date') || '');
      var time = String(fd.get('time') || '');
      var title = String(fd.get('title') || '').trim();
      var description = String(fd.get('description') || '').trim();
      var id = String(fd.get('editingId') || '');
      if (!util.isValidDateString(date)) { util.toast('날짜를 확인해 주세요.', 'error'); return; }
      if (!title) { util.toast('일정 제목을 입력해 주세요.', 'error'); return; }
      if (title.length > 100) { util.toast('제목은 100자 이내로 입력해 주세요.', 'error'); return; }

      var old = id ? findEvent(id) : null;
      var now = new Date().toISOString();
      var payload = {
        date: date,
        time: time,
        title: title,
        description: description,
        createdAt: old ? (old.createdAt || now) : now,
        updatedAt: now
      };

      var submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      store.saveCalendarEvent(id || null, payload).then(function () {
        state.selected = date;
        state.ym = date.slice(0, 7);
        state.formOpen = false;
        state.editingId = '';
        util.toast(id ? '일정을 수정했습니다.' : '일정을 등록했습니다.');
        render(false);
      }).catch(function (err) {
        if (submit) submit.disabled = false;
        util.toast('저장하지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
      });
    }

    var offEvents = store.subscribeCalendarEvents(function (rows) {
      state.events = rows;
      state.loading = false;
      state.error = '';
      render(true);
    }, function (err) {
      state.loading = false;
      state.error = '일정을 불러오지 못했습니다. ' + (err && err.message ? err.message : '');
      render(false);
    });

    container.addEventListener('click', handleClick);
    container.addEventListener('submit', handleSubmit);

    render(false);

    return function cleanup() {
      if (offEvents) offEvents();
      container.removeEventListener('click', handleClick);
      container.removeEventListener('submit', handleSubmit);
    };
  }

  WS.views.calendar = { mount: mount };
})();
