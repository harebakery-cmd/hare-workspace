/*
 * HARE,HARE 업무 포털 — 공통 유틸리티
 * HTML 이스케이프, 한국시간 날짜/시간, 토스트 메시지
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};

  function esc(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /* 오늘 날짜 (Asia/Seoul 기준 YYYY-MM-DD) */
  function todayKST() {
    try {
      return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
    } catch (e) {
      var now = new Date(Date.now() + 9 * 60 * 60 * 1000);
      return now.getUTCFullYear() + '-' + pad2(now.getUTCMonth() + 1) + '-' + pad2(now.getUTCDate());
    }
  }

  function isValidDateString(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
  }

  function daysInMonth(ym) {
    var parts = String(ym || '').split('-');
    var y = Number(parts[0]), m = Number(parts[1]);
    if (!y || !m) return 30;
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }

  /* 해당 월 1일의 요일 (일요일=0) */
  function firstWeekday(ym) {
    var parts = String(ym || '').split('-');
    var y = Number(parts[0]), m = Number(parts[1]);
    if (!y || !m) return 0;
    return new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  }

  function shiftMonth(ym, delta) {
    var parts = String(ym || todayKST().slice(0, 7)).split('-');
    var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1 + delta, 1));
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1);
  }

  function formatMonthTitle(ym) {
    var parts = String(ym || '').split('-');
    return Number(parts[0]) + '년 ' + Number(parts[1]) + '월';
  }

  /* 'YYYY-MM-DD' → '2026년 12월 30일 (수)' */
  function formatDateLong(dateStr) {
    if (!isValidDateString(dateStr)) return '';
    var parts = dateStr.split('-');
    var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
    var week = ['일', '월', '화', '수', '목', '금', '토'][d.getUTCDay()];
    return Number(parts[0]) + '년 ' + Number(parts[1]) + '월 ' + Number(parts[2]) + '일 (' + week + ')';
  }

  /* ISO 문자열 · 타임스탬프 → '2026. 12. 30. 오후 3:20' (한국시간) */
  function formatDateTime(value) {
    if (value === null || value === undefined || value === '') return '';
    var d = typeof value === 'number' ? new Date(value) : new Date(String(value));
    if (isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit'
      }).format(d);
    } catch (e) {
      return d.toLocaleString();
    }
  }

  /* RTDB 값(객체 또는 배열)을 배열로 정규화. 키를 id로 보장 */
  function toList(raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.filter(function (x) { return x; }).map(function (x) {
        return typeof x === 'object' ? x : { id: String(x) };
      });
    }
    if (typeof raw !== 'object') return [];
    return Object.keys(raw).map(function (key) {
      var row = raw[key];
      if (!row || typeof row !== 'object') return null;
      if (!row.id) {
        var copy = {};
        for (var k in row) { if (Object.prototype.hasOwnProperty.call(row, k)) copy[k] = row[k]; }
        copy.id = key;
        return copy;
      }
      return row;
    }).filter(function (x) { return x; });
  }

  function codedError(code, message) {
    var err = new Error(message);
    err.code = code;
    return err;
  }

  var toastTimer = null;

  function toast(message, kind) {
    var host = document.getElementById('toast');
    if (!host) return;
    host.textContent = String(message || '');
    host.className = 'toast show' + (kind ? ' toast-' + kind : '');
    host.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      host.className = 'toast';
    }, 3400);
  }

  WS.util = {
    esc: esc,
    pad2: pad2,
    todayKST: todayKST,
    isValidDateString: isValidDateString,
    daysInMonth: daysInMonth,
    firstWeekday: firstWeekday,
    shiftMonth: shiftMonth,
    formatMonthTitle: formatMonthTitle,
    formatDateLong: formatDateLong,
    formatDateTime: formatDateTime,
    toList: toList,
    codedError: codedError,
    toast: toast
  };
})();
