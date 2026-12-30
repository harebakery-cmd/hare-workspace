/*
 * 준비 화면 — 아직 새 뼈대로 이관되지 않은 내부 메뉴를 안전하게 연결합니다.
 * 외부 앱이 있는 메뉴는 새 탭으로 여는 버튼을 보여줍니다.
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  WS.views = WS.views || {};

  var util = WS.util;
  var cfg = WS.config;
  var esc = util.esc;

  function mount(container, item) {
    var p = (item && item.placeholder) || {};
    var isExternal = p.status === 'external';
    var label = item ? item.label : (p.title || '메뉴');
    var description = p.description || '';
    var body = p.body || '';
    var url = p.url || '';
    var urlLabel = p.urlLabel || '기존 앱 열기';
    var source = p.source || '';

    container.innerHTML =
      '<div class="page-head">' +
        '<div>' +
          '<span class="eyebrow">HARE,HARE · WORKSPACE</span>' +
          '<h2>' + esc(label) + '</h2>' +
          '<p>' + esc(description) + '</p>' +
        '</div>' +
      '</div>' +
      '<section class="card placeholder-card">' +
        '<span class="badge' + (isExternal ? ' badge-accent' : '') + '">' + (isExternal ? '기존 앱 연결' : '이관 예정') + '</span>' +
        '<h3>' + esc(label) + '</h3>' +
        '<p>' + esc(body) + '</p>' +
        (url ?
          '<div class="placeholder-actions">' +
            '<a class="btn btn-primary" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' +
              esc(urlLabel) + ' <span aria-hidden="true">↗</span>' +
            '</a>' +
          '</div>' : '') +
        (source ? '<p class="hint">데이터 · ' + esc(source) + '</p>' : '') +
        '<hr class="divider">' +
        '<p class="hint">' +
          '새 뼈대(clean-skeleton)에서는 아직 이관 전입니다. 지금은 ' +
          '<a href="' + esc(cfg.mainPortalUrl) + '" target="_blank" rel="noopener noreferrer">현재 운영 포털</a>' +
          '에서 계속 사용할 수 있습니다.' +
        '</p>' +
      '</section>';

    return null;
  }

  WS.views.placeholder = { mount: mount };
})();
