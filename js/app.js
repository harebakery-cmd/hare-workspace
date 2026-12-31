/*
 * HARE,HARE 업무 포털 — 앱 셸
 * 해시 라우터 · 사이드메뉴 렌더링 · 로그인 영역 · 테마 전환 · 모바일 메뉴
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  var cfg = WS.config;
  var util = WS.util;
  var auth = WS.auth;
  var esc = util.esc;

  var sidebar = document.getElementById('sidebar');
  var scrim = document.getElementById('mobile-scrim');
  var menuEl = document.getElementById('menu');
  var viewEl = document.getElementById('view');
  var titleEl = document.getElementById('page-title');
  var authArea = document.getElementById('auth-area');
  var menuToggle = document.getElementById('menu-toggle');
  var sidebarClose = document.getElementById('sidebar-close');
  var themeToggle = document.getElementById('theme-toggle');
  var mainEl = document.getElementById('main');
  var sidebarFoot = document.getElementById('sidebar-foot');

  var currentRoute = null;
  var currentCleanup = null;
  var lastAccountKey = null;

  var ROLE_LABELS = { staff: '직원', manager: '매니저', admin: '관리자', super: '최고관리자' };

  /* ---------------- 테마 (system / light / dark 3단) ---------------- */
  var THEME_KEY = 'hare-ws-theme';
  var THEME_MODES = ['system', 'light', 'dark'];
  var THEME_LABELS = { system: '시스템 설정', light: '라이트 모드', dark: '다크 모드' };
  var SYSTEM_ICON = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg>';
  var SUN_ICON = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>';
  var MOON_ICON = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.2 15.1A8.5 8.5 0 0 1 8.9 3.8 8.7 8.7 0 1 0 20.2 15.1Z"/></svg>';
  var systemDarkQuery = (window.matchMedia) ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function effectiveTheme(mode) {
    if (mode === 'light' || mode === 'dark') return mode;
    return (systemDarkQuery && systemDarkQuery.matches) ? 'dark' : 'light';
  }

  function applyTheme(mode) {
    var nextMode = THEME_MODES.indexOf(mode) >= 0 ? mode : 'system';
    var resolved = effectiveTheme(nextMode);
    var dark = resolved === 'dark';
    var rootEl = document.documentElement;
    rootEl.dataset.theme = resolved;
    rootEl.dataset.themeMode = nextMode;
    rootEl.style.colorScheme = dark ? 'dark' : 'light';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#111318' : '#f7f8fa');
    if (themeToggle) {
      var label = '테마: ' + THEME_LABELS[nextMode] + ' · 클릭하여 전환';
      themeToggle.setAttribute('aria-label', label);
      themeToggle.setAttribute('title', label);
      themeToggle.setAttribute('data-mode', nextMode);
      themeToggle.innerHTML = nextMode === 'system' ? SYSTEM_ICON : (dark ? MOON_ICON : SUN_ICON);
    }
    try { localStorage.setItem(THEME_KEY, nextMode); } catch (e) { /* ignore */ }
  }

  function initTheme() {
    var stored = null;
    try { stored = localStorage.getItem(THEME_KEY); } catch (e) { stored = null; }
    if (THEME_MODES.indexOf(stored) < 0) stored = 'system';
    applyTheme(stored);
    if (themeToggle) {
      themeToggle.addEventListener('click', function () {
        var current = document.documentElement.dataset.themeMode || 'system';
        var next = THEME_MODES[(THEME_MODES.indexOf(current) + 1) % THEME_MODES.length];
        applyTheme(next);
        util.toast('테마: ' + THEME_LABELS[next]);
      });
    }
    if (systemDarkQuery) {
      var onSystemChange = function () {
        if ((document.documentElement.dataset.themeMode || 'system') === 'system') applyTheme('system');
      };
      if (systemDarkQuery.addEventListener) systemDarkQuery.addEventListener('change', onSystemChange);
      else if (systemDarkQuery.addListener) systemDarkQuery.addListener(onSystemChange);
    }
  }

  /* ---------------- 사이드바 드로어 (모든 화면 폭 공통 · 기본 닫힘) ---------------- */
  function openSidebar() {
    if (!sidebar) return;
    sidebar.classList.add('is-open');
    sidebar.setAttribute('aria-hidden', 'false');
    if (menuToggle) {
      menuToggle.setAttribute('aria-expanded', 'true');
      menuToggle.setAttribute('aria-label', '메뉴 닫기');
    }
    if (scrim) {
      scrim.hidden = false;
      requestAnimationFrame(function () { scrim.classList.add('is-visible'); });
    }
  }

  function closeSidebar() {
    if (!sidebar) return;
    sidebar.classList.remove('is-open');
    sidebar.setAttribute('aria-hidden', 'true');
    if (menuToggle) {
      menuToggle.setAttribute('aria-expanded', 'false');
      menuToggle.setAttribute('aria-label', '메뉴 열기');
    }
    if (scrim) {
      scrim.classList.remove('is-visible');
      scrim.hidden = true;
    }
  }

  /* ---------------- 사이드메뉴 ---------------- */
  function sidebarHtml(account) {
    var html = '';
    cfg.menu.forEach(function (group) {
      if (group.adminOnly && !auth.isAdmin(account)) return;

      if (group.collapsible && group.externalLinks) {
        html += '' +
          '<details class="menu-group menu-collapse" open>' +
            '<summary class="menu-label">' + esc(group.group) + '</summary>' +
            '<div class="menu-items">' +
              group.externalLinks.map(function (link) {
                return '' +
                  '<a class="menu-item menu-link" href="' + esc(link.url) + '" target="_blank" rel="noopener noreferrer">' +
                    '<span class="menu-icon" aria-hidden="true"></span>' +
                    '<span class="menu-text">' + esc(link.label) + '</span>' +
                    '<span class="menu-ext" aria-hidden="true">↗</span>' +
                  '</a>';
              }).join('') +
            '</div>' +
          '</details>';
        return;
      }

      var items = (group.items || []).filter(function (item) {
        return !item.hiddenInSidebar;
      }).map(function (item) {
        return '' +
          '<a class="menu-item" href="#/' + esc(item.id) + '" data-route="' + esc(item.id) + '"' + (item.adminOnly ? ' data-admin-only="true"' : '') + '>' +
            '<span class="menu-icon" aria-hidden="true"></span>' +
            '<span class="menu-text">' + esc(item.label) + '</span>' +
          '</a>';
      }).join('');

      html += '' +
        '<div class="menu-group">' +
          '<p class="menu-label">' + esc(group.group) + '</p>' +
          '<div class="menu-items">' + items + '</div>' +
        '</div>';
    });

    if (sidebarFoot) {
      sidebarFoot.innerHTML = account
        ? '<span class="live-dot"></span><span>' + esc(account.displayName || account.name || account.id) + ' 님 로그인</span>'
        : '<span class="live-dot is-off"></span><span>HARE,HARE · WORKSPACE</span>';
    }
    return html;
  }

  function renderSidebar(account) {
    if (!menuEl) return;
    menuEl.innerHTML = sidebarHtml(account);
    markActive(currentRoute);
  }

  function markActive(route) {
    if (!menuEl) return;
    var links = menuEl.querySelectorAll('a[data-route]');
    for (var i = 0; i < links.length; i++) {
      var a = links[i];
      var active = a.getAttribute('data-route') === route;
      a.classList.toggle('is-active', active);
      if (active) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
  }

  /* ---------------- 로그인 영역 ---------------- */
  function renderAuthArea(account) {
    if (!authArea) return;
    if (account) {
      authArea.innerHTML = '' +
        '<span class="user-chip" title="' + esc(account.id || '') + '">' +
          '<span class="user-avatar" aria-hidden="true">' + esc((account.displayName || account.name || '?').slice(0, 1)) + '</span>' +
          '<span class="user-meta">' +
            '<span class="user-name">' + esc(account.displayName || account.name || account.id) + '</span>' +
            '<span class="user-role">' + esc(ROLE_LABELS[account.role] || account.role || '') + '</span>' +
          '</span>' +
        '</span>' +
        '<button type="button" class="btn btn-sm btn-ghost" id="logout-btn">로그아웃</button>';
    } else {
      authArea.innerHTML = '<button type="button" class="btn btn-sm btn-primary" id="login-btn">로그인</button>';
    }
  }

  /* ---------------- 라우터 ---------------- */
  /* 해시 라우트 · 쿼리 파라미터 파싱 (#/order?store=dunsan) */
  function parseLocationHash() {
    var raw = String(location.hash || '').replace(/^#\/?/, '');
    var query = '';
    var qIdx = raw.indexOf('?');
    if (qIdx >= 0) {
      query = raw.slice(qIdx + 1);
      raw = raw.slice(0, qIdx);
    }
    try { raw = decodeURIComponent(raw); } catch (e) { /* ignore */ }
    var params = {};
    if (query) {
      query.split('&').forEach(function (pair) {
        if (!pair) return;
        var eq = pair.indexOf('=');
        var k = eq >= 0 ? pair.slice(0, eq) : pair;
        var v = eq >= 0 ? pair.slice(eq + 1) : '';
        try { k = decodeURIComponent(k.replace(/\+/g, ' ')); } catch (e1) { /* ignore */ }
        try { v = decodeURIComponent(v.replace(/\+/g, ' ')); } catch (e2) { /* ignore */ }
        if (k) params[k] = v;
      });
    }
    return { route: raw || cfg.defaultRoute, params: params };
  }

  function renderRoute() {
    var parsed = parseLocationHash();
    var route = parsed.route;
    var params = parsed.params;
    var item = cfg.menuItems[route];
    if (!item) {
      route = cfg.defaultRoute;
      params = {};
      item = cfg.menuItems[route];
      if (location.hash !== '#/' + route) {
        try { history.replaceState(null, '', '#/' + route); } catch (e) { location.hash = '#/' + route; }
      }
    }

    currentRoute = route;
    if (titleEl) titleEl.textContent = item.label;
    document.title = item.label + ' · HARE,HARE 업무 포털';

    if (currentCleanup) {
      try { currentCleanup(); } catch (err) { if (window.console) console.error(err); }
      currentCleanup = null;
    }
    if (viewEl) viewEl.innerHTML = '';

    var account = auth.getAccount();

    if (item.adminOnly && !auth.isAdmin(account)) {
      if (viewEl) {
        viewEl.innerHTML =
          '<div class="page-head"><div><span class="eyebrow">HARE,HARE · WORKSPACE</span><h2>' + esc(item.label) + '</h2></div></div>' +
          '<div class="card empty is-error" role="alert">이 화면은 승인된 관리자만 사용할 수 있습니다.</div>';
      }
      markActive(route);
      closeSidebar();
      return;
    }

    var view = item.view;
    if (view === 'dashboard' && WS.views.dashboard) currentCleanup = WS.views.dashboard.mount(viewEl, item, params);
    else if (view === 'notice' && WS.views.notice) currentCleanup = WS.views.notice.mount(viewEl, item, params);
    else if (view === 'calendar' && WS.views.calendar) currentCleanup = WS.views.calendar.mount(viewEl, item, params);
    else if (view === 'order' && WS.views.order) currentCleanup = WS.views.order.mount(viewEl, item, params);
    else if (view === 'production' && WS.views.production) currentCleanup = WS.views.production.mount(viewEl, item, params);
    else if (view === 'origin' && WS.views.origin) currentCleanup = WS.views.origin.mount(viewEl, item, params);
    else if (view === 'showcard' && WS.views.showcard) currentCleanup = WS.views.showcard.mount(viewEl, item, params);
    else if (view === 'recipe' && WS.views.recipe) currentCleanup = WS.views.recipe.mount(viewEl, item, params);
    else if (view === 'new-product' && WS.views['new-product']) currentCleanup = WS.views['new-product'].mount(viewEl, item, params);
    else if (view === 'schedule' && WS.views.schedule) currentCleanup = WS.views.schedule.mount(viewEl, item, params);
    else if (view === 'contacts' && WS.views.contacts) currentCleanup = WS.views.contacts.mount(viewEl, item, params);
    else if (view === 'admin' && WS.views.admin) currentCleanup = WS.views.admin.mount(viewEl, item, params);
    else if (WS.views.placeholder) currentCleanup = WS.views.placeholder.mount(viewEl, item, params);

    markActive(route);
    closeSidebar();
    if (mainEl) mainEl.scrollTop = 0;
  }

  /* ---------------- 이벤트 연결 ---------------- */
  function bindShellEvents() {
    if (menuToggle) {
      menuToggle.addEventListener('click', function () {
        var isOpen = sidebar && sidebar.classList.contains('is-open');
        if (isOpen) closeSidebar();
        else openSidebar();
      });
    }
    if (scrim) scrim.addEventListener('click', closeSidebar);
    if (sidebarClose) sidebarClose.addEventListener('click', closeSidebar);

    if (menuEl) {
      menuEl.addEventListener('click', function (e) {
        var link = e.target.closest ? e.target.closest('a') : null;
        if (link) closeSidebar();
      });
    }

    /* 사이드바 안 브랜드 링크 → 대시보드 이동과 함께 드로어 닫기 */
    if (sidebar) {
      sidebar.addEventListener('click', function (e) {
        var link = e.target.closest ? e.target.closest('a.brand') : null;
        if (link) closeSidebar();
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (sidebar && sidebar.classList.contains('is-open')) closeSidebar();
      }
    });

    if (authArea) {
      authArea.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('button') : null;
        if (!btn) return;
        if (btn.id === 'login-btn') auth.openDialog('login');
        else if (btn.id === 'logout-btn') {
          auth.signOut().then(function () { util.toast('로그아웃되었습니다.'); });
        }
      });
    }

    /* 좌상단 브랜드 로고(하레하레 워크스페이스) → 대시보드 홈 (#/dashboard) */
    var homeBtn = document.getElementById('home-btn');
    if (homeBtn) {
      homeBtn.addEventListener('click', function (e) {
        closeSidebar();
        var target = '#/' + cfg.defaultRoute;
        if (location.hash === target) {
          e.preventDefault();
          renderRoute();
        }
      });
    }

    window.addEventListener('hashchange', renderRoute);
  }

  /* ---------------- 시작 ---------------- */
  function start() {
    initTheme();
    bindShellEvents();
    auth.init();

    auth.subscribe(function (account) {
      renderSidebar(account);
      renderAuthArea(account);
      var key = account
        ? [account.uid, account.role, account.active, account.displayName, account.department, account.jobTitle].join('|')
        : '';
      if (key !== lastAccountKey) {
        lastAccountKey = key;
        if (currentRoute) renderRoute();
      }
    });

    renderRoute();

    /* PWA 서비스 워커 (기존 sw.js 그대로 유지) */
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {});
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
