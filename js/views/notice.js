/*
 * 공지사항 — hareharePortal/shared/bulletin (기존 데이터 그대로)
 * - 기본 화면: 게시판 리스트(우측 상단 검색 · 글쓰기) → 행 클릭 시 상세 보기
 * - 글쓰기/수정: contenteditable 기반 위지위그 에디터(서식 툴바 · 이미지 추가/드래그/붙여넣기)
 * - 저장 본문은 화이트리스트 새니타이저(sanitizeNoticeHtml)를 거친 HTML,
 *   기존 평문 공지(bodyFormat 없음)는 줄바꿈을 보존해 안전하게 렌더링합니다.
 * - 전달사항(ticker)은 읽기 전용으로 함께 표시합니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var store = WS.store;
  var auth = WS.auth;
  var esc = util.esc;

  /* ---------- 상수 ---------- */
  var MAX_TITLE = 100;
  var MAX_PLAIN_LENGTH = 20000;        /* HTML 본문(이미지 없음) 최대 길이 */
  var MAX_HTML_LENGTH = 1800000;       /* HTML 본문(이미지 Data URL 포함) 최대 길이 */
  var IMAGE_MAX_WIDTH = 1200;          /* 이미지 최대 폭(px) */
  var IMAGE_QUALITY_STEPS = [0.82, 0.7, 0.6];
  var IMAGE_TARGET_BYTES = 450000;     /* Data URL 문자가 이보다 길면 품질을 낮춰 재시도 */

  /* ============================================================
   * 1) 새니타이저 · 텍스트 유틸 (DOM 없이 동작 — QuickJS 테스트 가능)
   * ============================================================ */

  var ALLOWED_TAGS = ['p', 'br', 'div', 'span', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'strike',
    'blockquote', 'ul', 'ol', 'li', 'hr', 'a', 'img'];
  var ALLOWED_TAG_MAP = {};
  ALLOWED_TAGS.forEach(function (t) { ALLOWED_TAG_MAP[t] = true; });
  var VOID_TAG_MAP = { br: true, hr: true, img: true };
  var DANGER_PAIRED = ['script', 'style', 'iframe', 'object', 'template', 'svg', 'math', 'noscript', 'textarea',
    'select', 'form', 'frameset', 'applet'];
  var DANGER_LINGER = ['script', 'style', 'iframe', 'object', 'embed', 'template', 'svg', 'math', 'noscript',
    'textarea', 'select', 'option', 'link', 'meta', 'base', 'form', 'applet', 'frame', 'frameset'];

  var SAFE_CSS_PROPS = {
    'color': true,
    'background-color': true,
    'text-align': true,
    'text-decoration': true,
    'text-decoration-line': true,
    'text-decoration-color': true,
    'font-size': true,
    'font-weight': true,
    'font-style': true,
    'border-radius': true,
    'max-width': true,
    'width': true,
    'height': true,
    'margin-left': true,
    'margin-right': true,
    'padding-left': true,
    'padding-right': true,
    'line-height': true,
    'vertical-align': true
  };

  var TAG_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g;
  var ATTR_RE = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

  function codePointString(cp) {
    if (!isFinite(cp) || cp < 0 || cp > 0x10FFFF) return '';
    if (typeof String.fromCodePoint === 'function') {
      try { return String.fromCodePoint(cp); } catch (e) { /* fallthrough */ }
    }
    if (cp <= 0xFFFF) return String.fromCharCode(cp);
    cp -= 0x10000;
    return String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
  }

  function decodeEntities(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, hex) { return codePointString(parseInt(hex, 16)); })
      .replace(/&#(\d+);/g, function (_, dec) { return codePointString(parseInt(dec, 10)); })
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&amp;/gi, '&');
  }

  /* 위험 요소(script/iframe/object/embed 등)는 내용째 제거하고, 남은 위험 태그도 지웁니다. */
  function stripDangerousBlocks(html) {
    var out = String(html === null || html === undefined ? '' : html);
    out = out.replace(/<!--[\s\S]*?-->/g, '');
    for (var pass = 0; pass < 3; pass++) {
      for (var i = 0; i < DANGER_PAIRED.length; i++) {
        var tag = DANGER_PAIRED[i];
        var re = new RegExp('<' + tag + '\\b[^>]*>[\\s\\S]*?<\\/' + tag + '\\s*>', 'gi');
        out = out.replace(re, '');
      }
    }
    for (var j = 0; j < DANGER_LINGER.length; j++) {
      var t = DANGER_LINGER[j];
      out = out.replace(new RegExp('<\\/?' + t + '\\b[^>]*>', 'gi'), '');
    }
    return out;
  }

  function sanitizeStyle(raw) {
    var decls = String(raw === null || raw === undefined ? '' : raw).split(';');
    var out = [];
    for (var i = 0; i < decls.length; i++) {
      var part = decls[i].replace(/^\s+|\s+$/g, '');
      if (!part) continue;
      var idx = part.indexOf(':');
      if (idx < 0) continue;
      var prop = part.slice(0, idx).replace(/^\s+|\s+$/g, '').toLowerCase();
      var val = part.slice(idx + 1).replace(/^\s+|\s+$/g, '');
      if (!SAFE_CSS_PROPS[prop]) continue;
      if (!val || val.length > 120) continue;
      if (/[<>"'\\{}]/.test(val)) continue;
      if (/url\s*\(|expression|javascript|vbscript|@import|behavior|-moz-binding|var\s*\(/i.test(val)) continue;
      if (!/^[#(),.%\s\-+\/a-zA-Z0-9]+$/.test(val)) continue;
      out.push(prop + ': ' + val);
    }
    return out.join('; ');
  }

  /* URL 허용 목록: 링크는 http/https/mailto/tel/상대경로, 이미지는 http/https/data:image(png|jpeg|gif|webp;base64)/상대경로 */
  function sanitizeUrl(raw, isImage) {
    var v = String(raw === null || raw === undefined ? '' : raw).replace(/^\s+|\s+$/g, '');
    if (!v) return '';
    v = decodeEntities(v);
    var compact = v.replace(/[\u0000-\u0020\u007f-\u009f]/g, '');
    if (!compact) return '';
    var schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.\-]*):/.exec(compact);
    if (isImage) {
      if (schemeMatch) {
        var s = schemeMatch[1].toLowerCase();
        if (s === 'http' || s === 'https') return compact;
        if (s === 'data') {
          if (/^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i.test(compact)) return compact;
          return '';
        }
        return '';
      }
      if (/^[\/#.]/.test(compact)) return compact;
      if (/^[a-zA-Z0-9\-_][a-zA-Z0-9\-_.\/?=&%]*$/.test(compact)) return compact;
      return '';
    }
    if (schemeMatch) {
      var sc = schemeMatch[1].toLowerCase();
      if (sc === 'http' || sc === 'https' || sc === 'mailto' || sc === 'tel') return compact;
      return '';
    }
    if (/^[\/#.]/.test(compact)) return compact;
    if (/^[^:<>"']+$/.test(compact)) return compact;
    return '';
  }

  function sanitizeAttrs(tag, attrText) {
    var out = '';
    var href = '';
    var re = new RegExp(ATTR_RE.source, 'g');
    var m;
    while ((m = re.exec(attrText))) {
      var name = String(m[1] || '').toLowerCase();
      if (!name || name.indexOf('on') === 0) continue;
      var value = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : ''));
      if (name === 'style') {
        var css = sanitizeStyle(value);
        if (css) out += ' style="' + esc(css) + '"';
        continue;
      }
      if (tag === 'a' && name === 'href') {
        var safeHref = sanitizeUrl(value, false);
        if (safeHref) { out += ' href="' + esc(safeHref) + '"'; href = safeHref; }
        continue;
      }
      if (tag === 'img' && name === 'src') {
        var safeSrc = sanitizeUrl(value, true);
        if (safeSrc) out += ' src="' + esc(safeSrc) + '"';
        continue;
      }
      if ((tag === 'img' || tag === 'a') && (name === 'alt' || name === 'title')) {
        var txt = String(value || '').slice(0, 200);
        if (txt) out += ' ' + name + '="' + esc(txt) + '"';
        continue;
      }
      if (tag === 'img' && (name === 'width' || name === 'height')) {
        var num = String(value || '').replace(/^\s+|\s+$/g, '');
        if (/^\d{1,5}$/.test(num)) out += ' ' + name + '="' + num + '"';
        continue;
      }
      if ((tag === 'p' || tag === 'div' || tag === 'h1' || tag === 'h2' || tag === 'h3') && name === 'align') {
        var al = String(value || '').toLowerCase();
        if (al === 'left' || al === 'center' || al === 'right') out += ' align="' + al + '"';
        continue;
      }
    }
    if (href && /^https?:\/\//i.test(href)) out += ' target="_blank" rel="noopener noreferrer"';
    return out;
  }

  /*
   * 화이트리스트 새니타이저.
   * - 허용 태그: ALLOWED_TAGS (p, br, div, span, h1, h2, h3, strong, b, em, i, u, s, strike, blockquote, ul, ol, li, hr, a, img)
   * - 허용 속성: 안전한 style(화이트리스트 속성·값), a[href], img[src|alt|title|width|height], title/alt, p·div·h1~h3[align]
   * - script/iframe/object/embed/on* 핸들러/javascript: URL 등은 모두 차단
   * - 태그 중첩은 스택으로 균형을 맞춥니다.
   */
  function sanitizeNoticeHtml(html) {
    var src = stripDangerousBlocks(html);
    var out = '';
    var stack = [];
    var last = 0;
    var m;
    TAG_RE.lastIndex = 0;

    function appendText(text) {
      if (!text) return;
      out += text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    while ((m = TAG_RE.exec(src))) {
      appendText(src.slice(last, m.index));
      last = TAG_RE.lastIndex;
      var closing = m[1] === '/';
      var tag = String(m[2] || '').toLowerCase();
      var rawAttrs = m[3] || '';
      if (!ALLOWED_TAG_MAP[tag]) continue;
      if (closing) {
        if (VOID_TAG_MAP[tag]) continue;
        var at = stack.lastIndexOf(tag);
        if (at < 0) continue;
        while (stack.length > at) out += '</' + stack.pop() + '>';
        continue;
      }
      var selfClose = /\/\s*$/.test(rawAttrs);
      var attrs = sanitizeAttrs(tag, rawAttrs.replace(/\/\s*$/, ''));
      if (VOID_TAG_MAP[tag]) {
        out += '<' + tag + attrs + '>';
        continue;
      }
      out += '<' + tag + attrs + '>';
      if (selfClose) out += '</' + tag + '>';
      else if (stack.length < 100) stack.push(tag);
    }
    appendText(src.slice(last));
    while (stack.length) out += '</' + stack.pop() + '>';
    return out;
  }

  /* HTML → plain text (검색 · 요약 · 편집 전환용) */
  function stripTags(html) {
    var out = stripDangerousBlocks(html);
    out = out.replace(/<\s*br\s*\/?\s*>/gi, '\n');
    out = out.replace(/<\/(p|div|h1|h2|h3|li|blockquote|tr)\s*>/gi, '\n');
    out = out.replace(/<[^>]*>/g, '');
    out = decodeEntities(out);
    out = out.replace(/\u00a0/g, ' ');
    out = out.replace(/[ \t]*\n[ \t]*/g, '\n');
    out = out.replace(/\n{2,}/g, '\n');
    return out.replace(/^\s+|\s+$/g, '');
  }

  function hasHtmlTags(body) {
    return /<\/?(p|div|br|span|h1|h2|h3|strong|b|em|i|u|s|strike|blockquote|ul|ol|li|hr|a|img)\b[^>]*>/i.test(String(body || ''));
  }

  /*
   * HTML 본문인지 판별:
   * - bodyFormat === 'html' 인 새 공지만 HTML 경로(새니타이즈 렌더링)
   * - bodyFormat !== 'html' 인 기존 공지(형식 필드 없음 포함)는 HTML 처럼 보이는 문자라도
   *   평문으로 이스케이프하고 줄바꿈(\n)을 보존해 렌더링합니다.
   */
  function isHtmlBody(body, format) {
    return format === 'html';
  }

  function noticePlainText(item) {
    if (!item) return '';
    var body = item.body === null || item.body === undefined ? '' : String(item.body);
    if (isHtmlBody(body, item.bodyFormat)) return stripTags(body);
    return body;
  }

  function noticeExcerpt(item, max) {
    var plain = noticePlainText(item).replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    var limit = max || 80;
    if (plain.length <= limit) return plain;
    return plain.slice(0, limit) + '…';
  }

  /* 상세 보기 본문 HTML (새 공지: 새니타이즈한 HTML / 기존 평문: 이스케이프 + 줄바꿈 보존) */
  function noticeBodyHtml(item) {
    var body = item && item.body !== null && item.body !== undefined ? String(item.body) : '';
    if (isHtmlBody(body, item && item.bodyFormat)) {
      var clean = sanitizeNoticeHtml(body);
      /* bodyFormat 은 html 인데 태그가 없는 경우에도 줄바꿈은 보존 */
      if (!hasHtmlTags(body)) clean = clean.replace(/\r\n|\r|\n/g, '<br>');
      return '<div class="notice-body is-html">' + clean + '</div>';
    }
    var plain = esc(body).replace(/\r\n|\r|\n/g, '<br>');
    return '<div class="notice-body is-plain">' + plain + '</div>';
  }

  function plainToEditorHtml(text) {
    var raw = String(text === null || text === undefined ? '' : text);
    if (!raw) return '';
    return esc(raw).replace(/\r\n|\r|\n/g, '<br>');
  }

  function noticeToEditorHtml(item) {
    if (!item) return '';
    var body = item.body === null || item.body === undefined ? '' : String(item.body);
    if (isHtmlBody(body, item.bodyFormat)) return sanitizeNoticeHtml(body);
    return plainToEditorHtml(body);
  }

  function isEditorEmpty(html) {
    var s = String(html === null || html === undefined ? '' : html);
    if (/<img\b/i.test(s)) return false;
    if (/<hr\b/i.test(s)) return false;
    return stripTags(s).replace(/\s+/g, '') === '';
  }

  function hasImage(item) {
    var body = item && item.body !== null && item.body !== undefined ? String(item.body) : '';
    return /<img\b[^>]*>/i.test(body);
  }

  function hasAttachment(item) {
    if (!item) return false;
    var a = Array.isArray(item.attachments) ? item.attachments : [];
    var f = Array.isArray(item.files) ? item.files : [];
    return a.length > 0 || f.length > 0;
  }

  /* 상단 고정(pinned) 우선, 그 다음 최신 수정/작성순 */
  function sortNotices(rows) {
    return (rows || []).filter(function (r) { return r && r.id; }).slice().sort(function (a, b) {
      var pa = a.pinned === true ? 1 : 0;
      var pb = b.pinned === true ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
    });
  }

  /* 제목 · 본문(plain) · 작성자 실시간 검색 */
  function filterNotices(items, query) {
    var list = (items || []).slice();
    var q = String(query === null || query === undefined ? '' : query).replace(/^\s+|\s+$/g, '').toLowerCase();
    if (!q) return list;
    return list.filter(function (item) {
      if (!item) return false;
      var hay = [item.title || '', item.authorName || '', noticePlainText(item)].join('\n').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  function countText(total, shown, query) {
    var q = String(query === null || query === undefined ? '' : query).replace(/^\s+|\s+$/g, '');
    if (q) return '검색 ' + shown + '건 / 전체 ' + total + '건';
    return total + '건';
  }

  /* 이미지 리사이즈 계산(최대 폭 1200px, 확대는 하지 않음) */
  function fitImageSize(w, h, maxWidth) {
    var max = maxWidth || IMAGE_MAX_WIDTH;
    var width = Number(w) || 0;
    var height = Number(h) || 0;
    if (width <= 0 || height <= 0) return { width: max, height: 0, scaled: false };
    if (width <= max) return { width: Math.round(width), height: Math.round(height), scaled: false };
    var ratio = max / width;
    return { width: max, height: Math.max(1, Math.round(height * ratio)), scaled: true };
  }

  /* ============================================================
   * 2) 화면 (리스트 · 상세 · 위지위그 에디터)
   * ============================================================ */

  function svgIcon(paths) {
    return '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  }

  /* 목록 · 버튼용 작은 SVG 아이콘 (이모지 대신 어느 환경에서나 깔끔하게 렌더링) */
  var ICON_PENCIL = '<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m13.5 3.5 3 3L7 16H4v-3z"/><path d="m11.5 5.5 3 3"/></svg>';
  var ICON_IMAGE = '<svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="13" rx="2.5"/><circle cx="7" cy="8" r="1.3"/><path d="m3.5 14 4-4 3 3 2.5-2.5 3.5 3.5"/></svg>';
  var ICON_CLIP = '<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 6.5 8 12a2 2 0 0 0 2.8 2.8l5.7-5.7a3.5 3.5 0 0 0-5-5L5.6 10a5 5 0 0 0 7 7l5-5"/></svg>';
  var ICON_PIN = '<svg viewBox="0 0 20 20" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 17 8l-3 1-3 3-1 4-5-5 4-1 3-3z"/><path d="m7 13-3.5 3.5"/></svg>';

  var COMMANDS = {
    undo: 'undo',
    redo: 'redo',
    bold: 'bold',
    italic: 'italic',
    underline: 'underline',
    strikeThrough: 'strikeThrough',
    justifyLeft: 'justifyLeft',
    justifyCenter: 'justifyCenter',
    justifyRight: 'justifyRight',
    insertUnorderedList: 'insertUnorderedList',
    insertOrderedList: 'insertOrderedList',
    insertHorizontalRule: 'insertHorizontalRule'
  };

  var STATE_COMMANDS = ['bold', 'italic', 'underline', 'strikeThrough', 'justifyLeft', 'justifyCenter',
    'justifyRight', 'insertUnorderedList', 'insertOrderedList'];

  function toolbarHtml() {
    return '' +
      '<div class="ed-group">' +
        '<button type="button" class="ed-btn" data-cmd="undo" title="실행 취소" aria-label="실행 취소">' +
          svgIcon('<path d="M7 5 3.5 8.5 7 12"/><path d="M3.5 8.5H12a4.5 4.5 0 0 1 0 9H8"/>') +
        '</button>' +
        '<button type="button" class="ed-btn" data-cmd="redo" title="다시 실행" aria-label="다시 실행">' +
          svgIcon('<path d="m13 5 3.5 3.5L13 12"/><path d="M16.5 8.5H8a4.5 4.5 0 0 0 0 9h4"/>') +
        '</button>' +
      '</div>' +
      '<div class="ed-group">' +
        '<select class="ed-select" data-cmd="block" aria-label="문단 서식" title="문단 서식">' +
          '<option value="p">본문</option>' +
          '<option value="h1">제목 1</option>' +
          '<option value="h2">제목 2</option>' +
          '<option value="blockquote">인용</option>' +
        '</select>' +
      '</div>' +
      '<div class="ed-group">' +
        '<button type="button" class="ed-btn ed-b" data-cmd="bold" title="굵게 (Ctrl+B)" aria-label="굵게" aria-pressed="false">B</button>' +
        '<button type="button" class="ed-btn ed-i" data-cmd="italic" title="기울임 (Ctrl+I)" aria-label="기울임" aria-pressed="false">I</button>' +
        '<button type="button" class="ed-btn ed-u" data-cmd="underline" title="밑줄 (Ctrl+U)" aria-label="밑줄" aria-pressed="false">U</button>' +
        '<button type="button" class="ed-btn ed-s" data-cmd="strikeThrough" title="취소선" aria-label="취소선" aria-pressed="false">S</button>' +
      '</div>' +
      '<div class="ed-group">' +
        '<label class="ed-btn ed-color" title="글자색">' +
          '<span class="ed-color-glyph">가</span>' +
          '<input type="color" data-color="fore" value="#e03131" aria-label="글자색">' +
        '</label>' +
        '<label class="ed-btn ed-color ed-highlight" title="형광펜">' +
          '<span class="ed-color-glyph">형</span>' +
          '<input type="color" data-color="hilite" value="#ffe066" aria-label="형광펜">' +
        '</label>' +
      '</div>' +
      '<div class="ed-group">' +
        '<button type="button" class="ed-btn" data-cmd="justifyLeft" title="왼쪽 정렬" aria-label="왼쪽 정렬" aria-pressed="false">' +
          svgIcon('<path d="M3 5h14M3 9h9M3 13h14M3 17h7"/>') +
        '</button>' +
        '<button type="button" class="ed-btn" data-cmd="justifyCenter" title="가운데 정렬" aria-label="가운데 정렬" aria-pressed="false">' +
          svgIcon('<path d="M3 5h14M5.5 9h9M3 13h14M6.5 17h7"/>') +
        '</button>' +
        '<button type="button" class="ed-btn" data-cmd="justifyRight" title="오른쪽 정렬" aria-label="오른쪽 정렬" aria-pressed="false">' +
          svgIcon('<path d="M3 5h14M8 9h9M3 13h14M10 17h7"/>') +
        '</button>' +
      '</div>' +
      '<div class="ed-group">' +
        '<button type="button" class="ed-btn" data-cmd="insertUnorderedList" title="글머리 목록" aria-label="글머리 목록" aria-pressed="false">' +
          svgIcon('<path d="M7 5h10M7 10h10M7 15h10"/><circle cx="3.5" cy="5" r="1" fill="currentColor" stroke="none"/><circle cx="3.5" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="3.5" cy="15" r="1" fill="currentColor" stroke="none"/>') +
        '</button>' +
        '<button type="button" class="ed-btn" data-cmd="insertOrderedList" title="번호 목록" aria-label="번호 목록" aria-pressed="false">' +
          svgIcon('<path d="M8 5h9M8 10h9M8 15h9"/><path d="M3.2 3.8h.9V7M3.2 9.2h1.5c.4 0 .6.3.6.7 0 .7-1.2 1-1.9 1.6h2M3.2 13.9h1.4c.5 0 .8.3.8.7 0 .4-.3.7-.8.7H3.6l1.4 1.4" stroke-width="1.2"/>') +
        '</button>' +
        '<button type="button" class="ed-btn" data-cmd="insertHorizontalRule" title="구분선" aria-label="구분선">' +
          svgIcon('<path d="M3 10h14"/><path d="M3 5h14M3 15h14" opacity=".35"/>') +
        '</button>' +
        '<button type="button" class="ed-btn" data-cmd="link" title="링크 삽입" aria-label="링크 삽입">' +
          svgIcon('<path d="M8.5 11.5a3.5 3.5 0 0 0 5 0l2-2a3.5 3.5 0 0 0-5-5l-1 1"/><path d="M11.5 8.5a3.5 3.5 0 0 0-5 0l-2 2a3.5 3.5 0 0 0 5 5l1-1"/>') +
        '</button>' +
        '<button type="button" class="ed-btn" data-cmd="removeFormat" title="서식 지우기" aria-label="서식 지우기"><span class="ed-glyph">Tx</span></button>' +
      '</div>' +
      '<div class="ed-group ed-group-image">' +
        '<button type="button" class="ed-btn ed-image-btn" data-cmd="image" title="이미지 추가" aria-label="이미지 추가">' + ICON_IMAGE + ' 이미지 추가</button>' +
      '</div>';
  }

  function mount(container) {
    var state = {
      items: [],
      ticker: [],
      loading: true,
      error: '',
      mode: 'list',            /* list | detail | edit */
      viewingId: '',
      editingId: '',           /* '' = 새 글 */
      returnViewingId: '',
      pendingViewId: '',
      query: '',
      draft: null,
      imageBusy: 0
    };

    var savedRange = null;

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

    function scrollTop() {
      try {
        var main = document.getElementById('main');
        if (main) main.scrollTop = 0;
      } catch (e) { /* ignore */ }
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

    /* ---------------- 리스트 ---------------- */

    function noticeRowsHtml(items, query) {
      if (!items.length) {
        var q = String(query || '').replace(/^\s+|\s+$/g, '');
        if (q) {
          return '<div class="empty notice-empty">' +
            esc('‘' + q + '’ 검색 결과가 없습니다.') +
            '<button type="button" class="btn btn-ghost btn-sm notice-empty-clear" data-action="clear-search">검색어 지우기</button>' +
          '</div>';
        }
        return '<div class="empty notice-empty">등록된 공지사항이 없습니다.</div>';
      }
      var total = items.length;
      return items.map(function (item, idx) {
        var pinned = item.pinned === true;
        var hasImg = hasImage(item);
        var hasAttach = hasAttachment(item);
        var icon = hasImg
          ? '<span class="notice-file-icon" title="이미지 포함" aria-label="이미지 포함">' + ICON_IMAGE + '</span>'
          : (hasAttach ? '<span class="notice-file-icon" title="첨부파일" aria-label="첨부파일">' + ICON_CLIP + '</span>' : '');
        return '' +
          '<div class="notice-row' + (pinned ? ' is-pinned' : '') + '" role="listitem" tabindex="0" data-action="open" data-id="' + esc(item.id) + '" aria-label="' + esc(item.title) + '">' +
            '<span class="nr-no">' + (pinned ? '<span class="notice-pin-badge">고정</span>' : String(total - idx)) + '</span>' +
            '<span class="nr-title">' +
              (pinned ? '<span class="notice-pin-badge notice-pin-inline" aria-hidden="true">' + ICON_PIN + ' 고정</span>' : '') +
              '<span class="nr-title-text">' + esc(item.title) + '</span>' +
              (hasImg ? '<span class="nr-inline-icon" aria-hidden="true">' + ICON_IMAGE + '</span>' : '') +
            '</span>' +
            '<span class="nr-author">' + esc(item.authorName || '계정 사용자') + '</span>' +
            '<span class="nr-date">' + esc(util.formatDateTime(item.updatedAt || item.createdAt)) + '</span>' +
            '<span class="nr-file">' + icon + '</span>' +
          '</div>';
      }).join('');
    }

    function listHtml(account) {
      var filtered = filterNotices(state.items, state.query);
      var actionBtn = account
        ? '<button type="button" class="btn btn-primary btn-sm notice-write-btn" data-action="new"><span class="notice-write-ico" aria-hidden="true">' + ICON_PENCIL + '</span> 글쓰기</button>'
        : '<button type="button" class="btn btn-ghost btn-sm notice-write-btn" data-action="login">로그인</button>';
      return '' +
        '<section class="card notice-board" aria-label="공지 목록">' +
          '<div class="notice-toolbar">' +
            '<div class="notice-toolbar-title">' +
              '<h3>공지 목록</h3>' +
              '<span class="count" id="notice-count">' + esc(countText(state.items.length, filtered.length, state.query)) + '</span>' +
            '</div>' +
            '<div class="notice-toolbar-actions">' +
              '<div class="notice-search" role="search">' +
                '<span class="notice-search-icon" aria-hidden="true">' + svgIcon('<circle cx="9" cy="9" r="5.5"/><path d="m13.5 13.5 3.5 3.5"/>') + '</span>' +
                '<input type="search" id="notice-search" class="notice-search-input" placeholder="공지 검색" title="제목 · 내용 · 작성자 검색" aria-label="제목 · 내용 · 작성자 검색" autocomplete="off" value="' + esc(state.query) + '">' +
                '<button type="button" class="notice-search-clear" data-action="clear-search" aria-label="검색어 지우기" title="검색어 지우기"' + (state.query ? '' : ' hidden') + '>✕</button>' +
              '</div>' +
              actionBtn +
            '</div>' +
          '</div>' +
          '<div class="notice-head-row" aria-hidden="true">' +
            '<span class="nh-no">번호</span>' +
            '<span class="nh-title">제목</span>' +
            '<span class="nh-author">작성자</span>' +
            '<span class="nh-date">작성일</span>' +
            '<span class="nh-file"></span>' +
          '</div>' +
          '<div class="notice-list" id="notice-rows" role="list">' + noticeRowsHtml(filtered, state.query) + '</div>' +
        '</section>';
    }

    function applyFilterDom() {
      var rowsHost = root.querySelector('#notice-rows');
      if (!rowsHost) return;
      var filtered = filterNotices(state.items, state.query);
      rowsHost.innerHTML = noticeRowsHtml(filtered, state.query);
      var countEl = root.querySelector('#notice-count');
      if (countEl) countEl.textContent = countText(state.items.length, filtered.length, state.query);
      var clearBtn = root.querySelector('.notice-search .notice-search-clear');
      if (clearBtn) clearBtn.hidden = !state.query;
    }

    /* ---------------- 상세 ---------------- */

    function detailHtml(item, account) {
      var canManage = account ? auth.canManageBulletin(item) : false;
      return '' +
        '<div class="notice-detail-head">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-action="back">← 목록으로</button>' +
          '<span class="badge">' + (item.pinned === true ? ICON_PIN + ' 고정 공지' : '공지사항') + '</span>' +
        '</div>' +
        '<article class="card notice-detail">' +
          '<h3>' + esc(item.title) + '</h3>' +
          '<p class="notice-meta">' + esc(item.authorName || '계정 사용자') + ' · ' + esc(util.formatDateTime(item.updatedAt || item.createdAt)) + '</p>' +
          noticeBodyHtml(item) +
          '<div class="notice-actions">' +
            (canManage ?
              '<button type="button" class="btn btn-sm" data-action="edit" data-id="' + esc(item.id) + '">수정</button>' +
              '<button type="button" class="btn btn-sm btn-danger" data-action="delete" data-id="' + esc(item.id) + '">삭제</button>' : '') +
            '<button type="button" class="btn btn-ghost btn-sm notice-actions-back" data-action="back">목록으로</button>' +
          '</div>' +
        '</article>';
    }

    /* ---------------- 에디터 ---------------- */

    function editorHtml(editing, account) {
      var draft = state.draft && state.draft.editingId === (editing ? editing.id : '') ? state.draft : null;
      var title = draft ? draft.title : (editing ? editing.title : '');
      var pinned = draft ? draft.pinned : !!(editing && editing.pinned === true);
      var authorName = account ? (account.displayName || account.name || '') : '';
      return '' +
        '<div class="notice-editor-head">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-action="back">← 목록으로</button>' +
          '<span class="notice-editor-mode">' + (editing ? '공지사항 수정' : '새 공지 작성') + '</span>' +
        '</div>' +
        '<form id="notice-form" class="card notice-editor" autocomplete="off" novalidate>' +
          '<input type="hidden" name="editingId" value="' + esc(editing ? editing.id : '') + '">' +
          '<div class="notice-editor-top">' +
            '<label class="field notice-title-field">제목' +
              '<input name="title" maxlength="100" required placeholder="공지 제목을 입력하세요" value="' + esc(title) + '">' +
            '</label>' +
            '<label class="notice-pin-toggle" title="목록 맨 위에 고정합니다">' +
              '<input type="checkbox" name="pinned"' + (pinned ? ' checked' : '') + '>' +
              '<span>상단 고정</span>' +
            '</label>' +
          '</div>' +
          '<div class="editor-shell" id="notice-editor-shell">' +
            '<div class="editor-toolbar" role="toolbar" aria-label="서식 도구">' + toolbarHtml() + '</div>' +
            '<div class="editor-surface notice-body is-html" id="notice-editor" contenteditable="true" role="textbox" aria-multiline="true" aria-label="공지 내용" data-placeholder="공지 내용을 입력하세요. 이미지를 끌어다 놓거나 붙여넣을 수 있습니다."></div>' +
            '<div class="editor-foot">' +
              '<span class="editor-hint"><span class="editor-hint-icon" aria-hidden="true">' + ICON_IMAGE + '</span> 이미지는 최대 폭 1200px로 자동 압축되어 본문에 저장됩니다. (외부 저장소 없이 브라우저에서 처리)</span>' +
              '<span class="editor-count" id="notice-editor-count"></span>' +
            '</div>' +
          '</div>' +
          '<input type="file" id="notice-image-input" accept="image/*" multiple hidden>' +
          '<div class="form-actions notice-editor-actions">' +
            '<button type="submit" class="btn btn-primary">저장</button>' +
            '<button type="button" class="btn btn-ghost" data-action="cancel-edit">취소</button>' +
            '<span class="hint">' + esc(authorName ? authorName + ' 계정으로 작성합니다.' : '로그인 후 작성할 수 있습니다.') + '</span>' +
          '</div>' +
        '</form>';
    }

    function initEditorDom(editing) {
      var editor = root.querySelector('#notice-editor');
      if (!editor) return;
      var draft = state.draft && state.draft.editingId === (editing ? editing.id : '') ? state.draft : null;
      var initial = draft ? draft.html : noticeToEditorHtml(editing);
      editor.innerHTML = initial || '';
      savedRange = null;
      updateEditorCount();
    }

    function captureDraft() {
      if (state.mode !== 'edit') return;
      var form = root.querySelector('#notice-form');
      var editor = root.querySelector('#notice-editor');
      if (!form || !editor) return;
      state.draft = {
        editingId: state.editingId,
        title: form.elements.title ? form.elements.title.value : '',
        pinned: !!(form.elements.pinned && form.elements.pinned.checked),
        html: editor.innerHTML
      };
    }

    /* ---------------- 렌더 ---------------- */

    function render(keepDraft) {
      if (keepDraft) captureDraft();
      var account = auth.getAccount();

      if (state.error) {
        root.innerHTML = '<div class="card empty is-error" role="alert">' + esc(state.error) + '</div>';
        return;
      }
      if (state.loading) {
        root.innerHTML = '<div class="card empty">공지사항을 불러오는 중입니다…</div>';
        return;
      }

      if (state.pendingViewId && findItem(state.pendingViewId)) {
        if (state.mode !== 'edit') {
          state.viewingId = state.pendingViewId;
          state.mode = 'detail';
        }
        state.pendingViewId = '';
      }

      if (state.mode === 'edit') {
        var editing = state.editingId ? findItem(state.editingId) : null;
        if (state.editingId && !editing) {
          state.editingId = '';
          state.mode = 'list';
        } else {
          root.innerHTML = editorHtml(editing, account);
          initEditorDom(editing);
          return;
        }
      }

      var viewing = state.viewingId ? findItem(state.viewingId) : null;
      if (state.mode === 'detail' && viewing) {
        root.innerHTML = detailHtml(viewing, account);
        return;
      }

      state.mode = 'list';
      state.viewingId = '';
      root.innerHTML = listHtml(account);
    }

    /* ---------------- 에디터 동작 ---------------- */

    function getEditor() { return root.querySelector('#notice-editor'); }

    function focusEditor() {
      var editor = getEditor();
      if (!editor) return null;
      try { editor.focus(); } catch (e) { /* ignore */ }
      return editor;
    }

    function focusTitle() {
      setTimeout(function () {
        var input = root.querySelector('#notice-form input[name="title"]');
        if (input) { try { input.focus(); } catch (e) { /* ignore */ } }
      }, 30);
    }

    function saveRange() {
      var editor = getEditor();
      if (!editor || !window.getSelection) return;
      try {
        var sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        var r = sel.getRangeAt(0);
        if (editor.contains(r.commonAncestorContainer)) savedRange = r.cloneRange();
      } catch (e) { /* ignore */ }
    }

    function restoreRange() {
      var editor = getEditor();
      if (!editor || !savedRange || !window.getSelection) return;
      try {
        if (!editor.contains(savedRange.commonAncestorContainer)) return;
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(savedRange);
      } catch (e) { /* ignore */ }
    }

    function updateEditorCount() {
      var editor = getEditor();
      var el = root.querySelector('#notice-editor-count');
      if (!editor || !el) return;
      var html = editor.innerHTML || '';
      var text = stripTags(html).replace(/\s+/g, '');
      var imgs = (html.match(/<img\b/gi) || []).length;
      el.textContent = text.length + '자' + (imgs ? ' · 이미지 ' + imgs + '개' : '');
    }

    function updateToolbarState() {
      var toolbar = root.querySelector('.editor-toolbar');
      var editor = getEditor();
      if (!toolbar || !editor) return;
      for (var i = 0; i < STATE_COMMANDS.length; i++) {
        var cmd = STATE_COMMANDS[i];
        var btn = toolbar.querySelector('[data-cmd="' + cmd + '"]');
        if (!btn) continue;
        var on = false;
        try { on = document.queryCommandState(cmd); } catch (e) { on = false; }
        if (on) btn.classList.add('is-active'); else btn.classList.remove('is-active');
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      var blockSel = toolbar.querySelector('select[data-cmd="block"]');
      if (blockSel) {
        var block = '';
        try { block = String(document.queryCommandValue('formatBlock') || '').toLowerCase(); } catch (e2) { block = ''; }
        if (block === 'h1' || block === 'h2' || block === 'blockquote') blockSel.value = block;
        else blockSel.value = 'p';
      }
    }

    function runCommand(cmd, value) {
      var editor = getEditor();
      if (!editor) return;
      focusEditor();
      restoreRange();
      try { document.execCommand('styleWithCSS', false, true); } catch (e) { /* ignore */ }
      try { document.execCommand(cmd, false, value === undefined ? null : value); } catch (e2) { /* ignore */ }
      updateEditorCount();
      updateToolbarState();
      saveRange();
    }

    function insertLink() {
      var editor = getEditor();
      if (!editor) return;
      focusEditor();
      restoreRange();
      var sel = window.getSelection ? window.getSelection() : null;
      var hasSel = !!(sel && sel.rangeCount && !sel.isCollapsed && editor.contains(sel.getRangeAt(0).commonAncestorContainer));
      var raw = window.prompt('링크할 주소를 입력하세요. (예: https://example.com)', 'https://');
      if (raw === null) return;
      var value = String(raw || '').replace(/^\s+|\s+$/g, '');
      if (!value || value === 'https://') { runCommand('unlink'); return; }
      if (!/^[a-zA-Z][a-zA-Z0-9+.\-]*:/.test(value)) value = 'https://' + value;
      var safe = sanitizeUrl(value, false);
      if (!safe || !/^(https?:|mailto:|tel:)/i.test(safe)) {
        util.toast('올바른 링크 주소가 아닙니다.', 'error');
        return;
      }
      focusEditor();
      restoreRange();
      if (!hasSel) {
        try { document.execCommand('insertHTML', false, '<a href="' + esc(safe) + '">' + esc(safe) + '</a>'); } catch (e) { /* ignore */ }
      } else {
        try { document.execCommand('createLink', false, safe); } catch (e2) { /* ignore */ }
      }
      updateEditorCount();
      saveRange();
    }

    function applyColor(kind, color) {
      if (!getEditor()) return;
      focusEditor();
      restoreRange();
      try { document.execCommand('styleWithCSS', false, true); } catch (e) { /* ignore */ }
      var hex = /^#[0-9a-fA-F]{6}$/.test(String(color || '')) ? color : (kind === 'hilite' ? '#ffe066' : '#e03131');
      if (kind === 'hilite') {
        var ok = false;
        try { ok = document.execCommand('hiliteColor', false, hex); } catch (e2) { ok = false; }
        if (!ok) { try { document.execCommand('backColor', false, hex); } catch (e3) { /* ignore */ } }
      } else {
        try { document.execCommand('foreColor', false, hex); } catch (e4) { /* ignore */ }
      }
      updateEditorCount();
      saveRange();
    }

    /* ---------- 이미지 추가 (리사이즈 1200px · JPEG 0.8 자동 압축, Data URL fallback) ---------- */

    function triggerImagePicker() {
      var input = root.querySelector('#notice-image-input');
      if (!input) return;
      saveRange();
      try { input.click(); } catch (e) { /* ignore */ }
    }

    function updateImageBusy() {
      var shell = root.querySelector('#notice-editor-shell');
      if (!shell) return;
      if (state.imageBusy > 0) shell.classList.add('is-uploading');
      else shell.classList.remove('is-uploading');
      var btn = shell.querySelector('.ed-image-btn');
      if (btn) btn.disabled = state.imageBusy > 0;
    }

    function readAndResizeImage(file) {
      return new Promise(function (resolve, reject) {
        if (typeof FileReader === 'undefined' || typeof Image === 'undefined' || !document.createElement) {
          reject(new Error('이 브라우저에서는 이미지 처리를 지원하지 않습니다.'));
          return;
        }
        var reader = new FileReader();
        reader.onerror = function () { reject(new Error('파일을 읽지 못했습니다.')); };
        reader.onload = function () {
          var img = new Image();
          img.onerror = function () { reject(new Error('이미지를 열지 못했습니다.')); };
          img.onload = function () {
            try {
              var size = fitImageSize(img.naturalWidth || img.width, img.naturalHeight || img.height, IMAGE_MAX_WIDTH);
              var canvas = document.createElement('canvas');
              canvas.width = size.width;
              canvas.height = size.height || size.width;
              var ctx = canvas.getContext('2d');
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(0, 0, canvas.width, canvas.height);
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              var dataUrl = '';
              for (var i = 0; i < IMAGE_QUALITY_STEPS.length; i++) {
                dataUrl = canvas.toDataURL('image/jpeg', IMAGE_QUALITY_STEPS[i]);
                if (dataUrl.length <= IMAGE_TARGET_BYTES) break;
              }
              resolve({ dataUrl: dataUrl, width: canvas.width, height: canvas.height, scaled: size.scaled });
            } catch (err) {
              reject(err);
            }
          };
          img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
      });
    }

    function insertImageAtCursor(dataUrl, alt) {
      var editor = getEditor();
      if (!editor || !dataUrl) return;
      var sel = window.getSelection ? window.getSelection() : null;
      var range = null;
      try {
        if (savedRange && editor.contains(savedRange.commonAncestorContainer)) range = savedRange.cloneRange();
      } catch (e) { range = null; }
      focusEditor();
      if (!range) {
        /* 본문에 커서를 둔 적이 없으면 맨 끝에 추가 */
        try {
          range = document.createRange();
          range.selectNodeContents(editor);
          range.collapse(false);
        } catch (e1) { range = null; }
      }
      if (!range) return;
      try {
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (e2) { /* ignore */ }
      var imgHtml = '<img src="' + esc(dataUrl) + '" alt="' + esc(String(alt || '이미지').slice(0, 120)) + '">';
      var inserted = false;
      try { inserted = document.execCommand('insertHTML', false, imgHtml + '<p><br></p>'); } catch (e3) { inserted = false; }
      if (!inserted) {
        try {
          var wrap = document.createElement('div');
          wrap.innerHTML = imgHtml;
          range.deleteContents();
          range.insertNode(wrap.firstChild);
          range.collapse(false);
        } catch (e4) { /* ignore */ }
      }
      updateEditorCount();
      saveRange();
    }

    function addImageFiles(files) {
      var list = (files || []).filter(function (f) { return f && /^image\//i.test(f.type || ''); });
      if (!list.length) {
        util.toast('이미지 파일만 추가할 수 있습니다.', 'error');
        return;
      }
      state.imageBusy += list.length;
      updateImageBusy();
      list.forEach(function (file) {
        readAndResizeImage(file).then(function (result) {
          insertImageAtCursor(result.dataUrl, file.name || '이미지');
        }).catch(function (err) {
          util.toast((file.name || '이미지') + '을(를) 추가하지 못했습니다.', 'error');
        }).then(function () {
          state.imageBusy = Math.max(0, state.imageBusy - 1);
          updateImageBusy();
        });
      });
    }

    /* ---------------- 이벤트 ---------------- */

    function handleMouseDown(e) {
      var btn = e.target && e.target.closest ? e.target.closest('.editor-toolbar .ed-btn, .editor-toolbar .ed-select') : null;
      if (!btn) return;
      /* 툴바 클릭으로 에디터 선택 영역이 풀리지 않도록 기본 동작을 막습니다. */
      if (btn.tagName === 'BUTTON') e.preventDefault();
    }

    function handleClick(e) {
      var target = e.target;
      var cmdEl = target && target.closest ? target.closest('[data-cmd]') : null;
      if (cmdEl && container.contains(cmdEl) && cmdEl.tagName === 'BUTTON') {
        var cmd = cmdEl.getAttribute('data-cmd');
        if (!cmdEl.disabled) {
          if (cmd === 'image') { e.preventDefault(); triggerImagePicker(); return; }
          if (cmd === 'link') { e.preventDefault(); insertLink(); return; }
          if (cmd === 'removeFormat') {
            e.preventDefault();
            runCommand('removeFormat');
            runCommand('formatBlock', 'p');
            runCommand('unlink');
            return;
          }
          if (COMMANDS[cmd]) { e.preventDefault(); runCommand(COMMANDS[cmd]); return; }
        }
      }

      var btn = target && target.closest ? target.closest('[data-action]') : null;
      if (!btn || !container.contains(btn)) return;
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-id');

      if (action === 'new') {
        var acc = auth.getAccount();
        if (!acc) {
          util.toast('로그인 후 공지사항을 작성할 수 있습니다.', 'error');
          auth.openDialog('login');
          return;
        }
        state.mode = 'edit';
        state.editingId = '';
        state.returnViewingId = '';
        state.viewingId = '';
        state.pendingViewId = '';
        state.draft = null;
        savedRange = null;
        render(false);
        focusTitle();
      } else if (action === 'open') {
        state.mode = 'detail';
        state.viewingId = id;
        state.editingId = '';
        state.draft = null;
        render(false);
        scrollTop();
      } else if (action === 'back') {
        state.mode = 'list';
        state.viewingId = '';
        state.editingId = '';
        state.pendingViewId = '';
        state.draft = null;
        render(false);
        scrollTop();
      } else if (action === 'edit') {
        if (!auth.getAccount()) { util.toast('로그인 후 수정할 수 있습니다.', 'error'); return; }
        var editItem = findItem(id);
        if (!editItem) return;
        if (!auth.canManageBulletin(editItem)) { util.toast('수정 권한이 없습니다.', 'error'); return; }
        state.mode = 'edit';
        state.editingId = id;
        state.returnViewingId = id;
        state.viewingId = '';
        state.draft = null;
        savedRange = null;
        render(false);
        focusTitle();
      } else if (action === 'cancel-edit') {
        var backId = state.editingId ? state.returnViewingId : '';
        state.draft = null;
        state.editingId = '';
        if (backId && findItem(backId)) {
          state.mode = 'detail';
          state.viewingId = backId;
        } else {
          state.mode = 'list';
          state.viewingId = '';
        }
        render(false);
      } else if (action === 'clear-search') {
        var input = root.querySelector('#notice-search');
        state.query = '';
        if (input) {
          input.value = '';
          try { input.focus(); } catch (e1) { /* ignore */ }
        }
        applyFilterDom();
      } else if (action === 'delete') {
        var item = findItem(id);
        if (!item) return;
        if (!auth.canManageBulletin(item)) { util.toast('삭제 권한이 없습니다.', 'error'); return; }
        if (!window.confirm('이 공지사항을 삭제할까요?')) return;
        btn.disabled = true;
        store.deleteBulletin(id).then(function () {
          if (state.viewingId === id) { state.viewingId = ''; state.mode = 'list'; }
          if (state.editingId === id) { state.editingId = ''; state.mode = 'list'; }
          if (state.pendingViewId === id) state.pendingViewId = '';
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

    function handleInput(e) {
      var t = e.target;
      if (!t) return;
      if (t.id === 'notice-search') {
        state.query = t.value || '';
        applyFilterDom();
        return;
      }
      if (t.id === 'notice-editor') {
        saveRange();
        updateEditorCount();
        return;
      }
      if (t.type === 'color' && t.getAttribute && t.hasAttribute('data-color')) {
        applyColor(t.getAttribute('data-color'), t.value);
      }
    }

    function handleChange(e) {
      var t = e.target;
      if (!t) return;
      if (t.matches && t.matches('select[data-cmd="block"]')) {
        runCommand('formatBlock', String(t.value || 'p'));
        return;
      }
      if (t.id === 'notice-image-input') {
        var files = t.files ? Array.prototype.slice.call(t.files) : [];
        t.value = '';
        if (files.length) addImageFiles(files);
        return;
      }
      if (t.type === 'color' && t.getAttribute && t.hasAttribute('data-color')) {
        applyColor(t.getAttribute('data-color'), t.value);
      }
    }

    function handleKeyDown(e) {
      if (e.key === 'Enter' || e.key === ' ') {
        var row = e.target && e.target.closest ? e.target.closest('.notice-row[data-action="open"]') : null;
        if (row && e.target === row) {
          e.preventDefault();
          row.click();
        }
      }
    }

    function handleDragOver(e) {
      var shell = e.target && e.target.closest ? e.target.closest('#notice-editor-shell') : null;
      if (!shell) return;
      var dt = e.dataTransfer;
      if (!dt || !dt.types) return;
      var types = Array.prototype.slice.call(dt.types);
      if (types.indexOf('Files') < 0 && types.indexOf('application/x-moz-file') < 0) return;
      e.preventDefault();
      try { dt.dropEffect = 'copy'; } catch (err) { /* ignore */ }
      shell.classList.add('is-dragover');
    }

    function handleDragLeave(e) {
      var shell = e.target && e.target.closest ? e.target.closest('#notice-editor-shell') : null;
      if (!shell) return;
      if (e.relatedTarget && shell.contains(e.relatedTarget)) return;
      shell.classList.remove('is-dragover');
    }

    function handleDrop(e) {
      var shell = e.target && e.target.closest ? e.target.closest('#notice-editor-shell') : null;
      if (!shell) return;
      var dt = e.dataTransfer;
      if (!dt || !dt.files || !dt.files.length) return;
      e.preventDefault();
      shell.classList.remove('is-dragover');
      saveRange();
      addImageFiles(Array.prototype.slice.call(dt.files));
    }

    function handlePaste(e) {
      if (!e.target || !e.target.closest || !e.target.closest('#notice-editor')) return;
      var cd = e.clipboardData || window.clipboardData;
      if (!cd) return;
      var files = [];
      if (cd.items && cd.items.length) {
        for (var i = 0; i < cd.items.length; i++) {
          var it = cd.items[i];
          if (it && it.kind === 'file' && /^image\//i.test(it.type || '')) {
            var f = it.getAsFile();
            if (f) files.push(f);
          }
        }
      } else if (cd.files && cd.files.length) {
        for (var j = 0; j < cd.files.length; j++) {
          if (/^image\//i.test(cd.files[j].type || '')) files.push(cd.files[j]);
        }
      }
      if (files.length) {
        e.preventDefault();
        saveRange();
        addImageFiles(files);
      }
    }

    function handleSubmit(e) {
      if (!e.target || e.target.id !== 'notice-form') return;
      e.preventDefault();
      var form = e.target;
      var account = auth.getAccount();
      if (!account) { util.toast('로그인 후 공지사항을 작성할 수 있습니다.', 'error'); return; }
      var editor = root.querySelector('#notice-editor');
      var title = String(form.elements.title ? form.elements.title.value : '').replace(/^\s+|\s+$/g, '');
      var pinned = !!(form.elements.pinned && form.elements.pinned.checked);
      var id = String(form.elements.editingId ? form.elements.editingId.value : '');
      var body = sanitizeNoticeHtml(editor ? editor.innerHTML : '');
      if (!title) { util.toast('공지 제목을 입력해 주세요.', 'error'); return; }
      if (title.length > MAX_TITLE) { util.toast('제목은 100자 이내로 입력해 주세요.', 'error'); return; }
      if (isEditorEmpty(body)) { util.toast('공지 내용을 입력해 주세요.', 'error'); return; }
      var hasImg = /<img\b/i.test(body);
      if (body.length > (hasImg ? MAX_HTML_LENGTH : MAX_PLAIN_LENGTH)) {
        util.toast(hasImg ? '본문(이미지 포함) 용량이 너무 큽니다. 이미지를 줄여 다시 시도해 주세요.' : '내용이 너무 깁니다.', 'error');
        return;
      }

      var old = id ? findItem(id) : null;
      if (id && (!old || !auth.canManageBulletin(old))) {
        util.toast('수정 권한이 없습니다.', 'error');
        return;
      }
      var now = new Date().toISOString();
      var entry = {
        title: title,
        body: body,
        bodyFormat: 'html',
        pinned: pinned,
        authorId: old ? (old.authorId || account.id) : account.id,
        authorName: old ? (old.authorName || account.displayName || account.name) : (account.displayName || account.name),
        createdAt: old ? (old.createdAt || now) : now,
        updatedAt: now
      };

      var submit = form.querySelector('button[type="submit"]');
      if (submit) submit.disabled = true;
      store.saveBulletin(id || null, entry).then(function (savedId) {
        state.mode = 'list';
        state.editingId = '';
        state.draft = null;
        state.viewingId = savedId || id || '';
        state.pendingViewId = state.viewingId;
        util.toast(id ? '공지사항을 수정했습니다.' : '공지사항을 등록했습니다.');
        render(false);
      }).catch(function (err) {
        if (submit) submit.disabled = false;
        util.toast('저장하지 못했습니다: ' + (err && err.message ? err.message : '오류'), 'error');
      });
    }

    function onSelectionChange() {
      var editor = getEditor();
      if (!editor || !window.getSelection) return;
      try {
        var sel = window.getSelection();
        if (sel && sel.rangeCount && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
          saveRange();
          updateToolbarState();
        }
      } catch (e) { /* ignore */ }
    }

    var offBulletin = store.subscribeBulletin(function (rows) {
      state.items = sortNotices(rows);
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

    var lastAccountKey = null;
    var authReady = false;
    var offAuth = auth.subscribe(function (acc) {
      var key = acc ? String(acc.uid || acc.id || 'acc') : '';
      if (!authReady) { authReady = true; lastAccountKey = key; return; }
      if (key === lastAccountKey) return;
      lastAccountKey = key;
      if (state.mode !== 'edit') render(false);
    });

    container.addEventListener('click', handleClick);
    container.addEventListener('submit', handleSubmit);
    container.addEventListener('input', handleInput);
    container.addEventListener('change', handleChange);
    container.addEventListener('keydown', handleKeyDown);
    container.addEventListener('mousedown', handleMouseDown);
    container.addEventListener('dragover', handleDragOver);
    container.addEventListener('dragleave', handleDragLeave);
    container.addEventListener('drop', handleDrop);
    container.addEventListener('paste', handlePaste);
    document.addEventListener('selectionchange', onSelectionChange);

    render(false);

    return function cleanup() {
      if (offBulletin) offBulletin();
      if (offTicker) offTicker();
      if (offAuth) offAuth();
      container.removeEventListener('click', handleClick);
      container.removeEventListener('submit', handleSubmit);
      container.removeEventListener('input', handleInput);
      container.removeEventListener('change', handleChange);
      container.removeEventListener('keydown', handleKeyDown);
      container.removeEventListener('mousedown', handleMouseDown);
      container.removeEventListener('dragover', handleDragOver);
      container.removeEventListener('dragleave', handleDragLeave);
      container.removeEventListener('drop', handleDrop);
      container.removeEventListener('paste', handlePaste);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }

  WS.views.notice = {
    mount: mount,
    helpers: {
      ALLOWED_TAGS: ALLOWED_TAGS.slice(),
      MAX_TITLE: MAX_TITLE,
      MAX_PLAIN_LENGTH: MAX_PLAIN_LENGTH,
      MAX_HTML_LENGTH: MAX_HTML_LENGTH,
      IMAGE_MAX_WIDTH: IMAGE_MAX_WIDTH,
      sanitizeNoticeHtml: sanitizeNoticeHtml,
      sanitizeUrl: sanitizeUrl,
      sanitizeStyle: sanitizeStyle,
      stripTags: stripTags,
      decodeEntities: decodeEntities,
      hasHtmlTags: hasHtmlTags,
      isHtmlBody: isHtmlBody,
      noticePlainText: noticePlainText,
      noticeExcerpt: noticeExcerpt,
      noticeBodyHtml: noticeBodyHtml,
      plainToEditorHtml: plainToEditorHtml,
      noticeToEditorHtml: noticeToEditorHtml,
      isEditorEmpty: isEditorEmpty,
      hasImage: hasImage,
      hasAttachment: hasAttachment,
      sortNotices: sortNotices,
      filterNotices: filterNotices,
      countText: countText,
      fitImageSize: fitImageSize
    }
  };
})();
