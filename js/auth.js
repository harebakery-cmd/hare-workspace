/*
 * HARE,HARE 업무 포털 — 아이디 · 비밀번호 로그인 / 가입 신청 / 권한
 * ------------------------------------------------------------
 * - 직원 UI에는 이메일 입력 칸이 없습니다. 아이디만 입력합니다.
 * - hare01  → 기존 매핑 이메일(admin.email)로 Firebase Auth 로그인
 * - 그 외   → ${id.trim().toLowerCase()}@hare-ws.internal 로 자동 변환
 * - 가입 신청 성공 시 hareharePortal/identity/requests/{uid} 에
 *   { id, name, department, jobTitle, email, status:'pending', createdAt } 저장
 *   (FIREBASE-IDENTITY-RULES.md 의 validate 조건과 정확히 같은 7개 필드)
 * - 로그인 시 hareharePortal/identity/profiles/{uid}.active === true 확인
 */
(function () {
  'use strict';

  var WS = window.HareWS = window.HareWS || {};
  var cfg = WS.config;
  var util = WS.util;
  var fb = WS.fb || {};
  var auth = fb.auth || null;
  var store = WS.store;

  var current = null;          /* 승인된 현재 계정 */
  var profileUnsub = null;     /* profiles/{uid} 실시간 구독 해제 함수 */
  var listeners = [];
  var signingIn = false;       /* 로그인/가입 처리 중 onAuthStateChanged 중복 처리 방지 */
  var dialogBound = false;

  /* ---------- 아이디 ↔ 내부 이메일 ---------- */
  function toInternalEmail(id) {
    var raw = String(id === null || id === undefined ? '' : id).trim();
    var lower = raw.toLowerCase();
    if (lower === cfg.admin.id) return cfg.admin.email;
    return lower + '@' + cfg.idEmailDomain;
  }

  function validateNewId(id) {
    var value = String(id === null || id === undefined ? '' : id).trim();
    if (!value) return '아이디를 입력해 주세요.';
    if (!/^[-_a-zA-Z0-9]{3,32}$/.test(value)) return '아이디는 영문, 숫자, -, _ 조합으로 3~32자여야 합니다.';
    if (cfg.reservedIds.indexOf(value.toLowerCase()) >= 0) return '이 아이디는 사용할 수 없습니다.';
    return '';
  }

  /* ---------- 계정 표현 ---------- */
  function displayNameOf(account) {
    if (!account) return '';
    if (account.isRoot || account.role === 'super' || account.id === cfg.admin.id) return '관리자';
    var parts = [account.name, account.department, account.jobTitle].filter(function (x) { return x; });
    return parts.join(' / ') || account.id || '';
  }

  function rootAccount(user) {
    return {
      uid: user.uid,
      id: cfg.admin.id,
      name: '관리자',
      department: '',
      jobTitle: '',
      role: 'super',
      active: true,
      isRoot: true,
      email: user.email || cfg.admin.email,
      displayName: '관리자'
    };
  }

  function profileAccount(uid, p) {
    var acc = {
      uid: uid,
      id: p.id || '',
      name: p.name || '',
      department: p.department || '',
      jobTitle: p.jobTitle || '',
      role: p.role || 'manager',
      active: p.active === true,
      isRoot: false,
      email: p.email || '',
      screenPermissions: Array.isArray(p.screenPermissions) ? p.screenPermissions.slice() : [],
      displayName: ''
    };
    acc.displayName = displayNameOf(acc);
    return acc;
  }

  function getAccount() { return current; }
  function isRoot(account) { return !!(account && account.isRoot === true); }
  function isAdmin(account) {
    if (!account || account.active !== true) return false;
    return account.isRoot === true || account.role === 'admin';
  }
  function canManageBulletin(item) {
    if (!current) return false;
    if (isAdmin(current)) return true;
    return !!(item && item.authorId && item.authorId === current.id);
  }

  function notify() {
    listeners.slice().forEach(function (fn) {
      try { fn(current); } catch (err) { if (window.console) console.error(err); }
    });
  }

  function setAccount(account) {
    current = account || null;
    notify();
  }

  /* 계정 상태(로그인/로그아웃/권한 변경) 구독. 구독 즉시 현재 값으로 한 번 호출합니다. */
  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.push(fn);
    try { fn(current); } catch (err) { if (window.console) console.error(err); }
    return function () {
      listeners = listeners.filter(function (x) { return x !== fn; });
    };
  }

  /* ---------- 프로필 실시간 구독 (권한 변경 · 사용 중지 반영) ---------- */
  function unwatchProfile() {
    if (profileUnsub) {
      try { profileUnsub(); } catch (e) { /* ignore */ }
      profileUnsub = null;
    }
  }

  function watchProfile(uid) {
    unwatchProfile();
    if (!fb.db) return;
    var ref = fb.db.ref(cfg.paths.identityProfiles + '/' + uid);
    var handler = function (snap) {
      var p = snap.val();
      if (p && p.active === true) {
        setAccount(profileAccount(uid, p));
        return;
      }
      if (signingIn) return;
      unwatchProfile();
      if (auth && auth.currentUser) auth.signOut().catch(function () {});
      setAccount(null);
      util.toast('계정이 사용 중지되어 로그아웃되었습니다.', 'error');
    };
    var onError = function (err) { if (window.console) console.warn('[hare-ws] 프로필 구독 오류', err); };
    ref.on('value', handler, onError);
    profileUnsub = function () { ref.off('value', handler); };
  }

  /* ---------- 오류 메시지 ---------- */
  function translateAuthError(err) {
    var code = err && err.code ? String(err.code) : '';
    var msg;
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found' || code === 'auth/invalid-email') {
      msg = '아이디 또는 비밀번호를 확인해 주세요.';
    } else if (code === 'auth/email-already-in-use') {
      msg = '이미 가입 신청된 아이디입니다. 승인을 기다리거나 최고관리자(hare01)에게 문의해 주세요.';
    } else if (code === 'auth/weak-password') {
      msg = '비밀번호는 6자 이상으로 설정해 주세요.';
    } else if (code === 'auth/too-many-requests') {
      msg = '시도가 많아 잠시 제한되었습니다. 잠시 후 다시 시도해 주세요.';
    } else if (code === 'auth/network-request-failed') {
      msg = '인터넷 연결을 확인해 주세요.';
    } else if (code === 'auth/operation-not-allowed') {
      msg = 'Firebase Authentication의 이메일/비밀번호 로그인이 꺼져 있습니다. 최고관리자에게 문의해 주세요.';
    } else if (code === 'auth/user-disabled') {
      msg = '사용 중지된 계정입니다. 최고관리자(hare01)에게 문의해 주세요.';
    } else {
      msg = err && err.message ? String(err.message) : '요청을 처리하지 못했습니다.';
    }
    return util.codedError(code || 'AUTH_ERROR', msg);
  }

  function isPermissionError(err) {
    return !!(err && (String(err.code || '') === 'PERMISSION_DENIED' || /permission_denied/i.test(String(err.message || ''))));
  }

  /* ---------- 로그인 ---------- */
  function signIn(inputId, password) {
    if (!auth || !fb.db) {
      return Promise.reject(util.codedError('NO_FIREBASE', fb.error || 'Firebase에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'));
    }
    var loginId = String(inputId === null || inputId === undefined ? '' : inputId).trim();
    var pw = String(password === null || password === undefined ? '' : password);
    if (!loginId) return Promise.reject(util.codedError('VALIDATION', '아이디를 입력해 주세요.'));
    if (!pw) return Promise.reject(util.codedError('VALIDATION', '비밀번호를 입력해 주세요.'));

    var email = toInternalEmail(loginId);
    signingIn = true;

    return auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(function () {
      return auth.setPersistence(firebase.auth.Auth.Persistence.SESSION);
    }).then(function () {
      return auth.signInWithEmailAndPassword(email, pw).catch(function (err) {
        throw translateAuthError(err);
      });
    }).then(function (cred) {
      var user = cred.user;
      if (user.uid === cfg.admin.uid) {
        unwatchProfile();
        var rootAcc = rootAccount(user);
        setAccount(rootAcc);
        return rootAcc;
      }
      return store.getProfile(user.uid).catch(function (err) {
        if (window.console) console.error('[hare-ws] 프로필 읽기 실패', err);
        return null;
      }).then(function (profile) {
        if (profile && profile.active === true) {
          var acc = profileAccount(user.uid, profile);
          setAccount(acc);
          watchProfile(user.uid);
          return acc;
        }
        var requestPromise = profile ? Promise.resolve(null) : store.getRequest(user.uid).catch(function () { return null; });
        return requestPromise.then(function (request) {
          return auth.signOut().catch(function () {}).then(function () {
            unwatchProfile();
            setAccount(null);
            if (request && request.status === 'pending') {
              throw util.codedError('PENDING', '승인 대기 중인 계정입니다. 최고관리자(hare01) 승인 후 로그인할 수 있습니다.');
            }
            throw util.codedError('INACTIVE', '이용할 수 없는 계정입니다. 최고관리자(hare01)에게 문의해 주세요.');
          });
        });
      });
    }).then(function (result) {
      signingIn = false;
      return result;
    }, function (err) {
      signingIn = false;
      throw err;
    });
  }

  /* ---------- 가입 신청 ---------- */
  function signUp(data) {
    if (!auth || !fb.db) {
      return Promise.reject(util.codedError('NO_FIREBASE', fb.error || 'Firebase에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'));
    }
    var input = data || {};
    var id = String(input.id === null || input.id === undefined ? '' : input.id).trim();
    var password = String(input.password === null || input.password === undefined ? '' : input.password);
    var name = String(input.name === null || input.name === undefined ? '' : input.name).trim();
    var department = String(input.department === null || input.department === undefined ? '' : input.department).trim();
    var jobTitle = String(input.jobTitle === null || input.jobTitle === undefined ? '' : input.jobTitle).trim();

    var idError = validateNewId(id);
    if (idError) return Promise.reject(util.codedError('VALIDATION', idError));
    if (password.length < 6) return Promise.reject(util.codedError('VALIDATION', '비밀번호는 6자 이상으로 입력해 주세요.'));
    if (!name || name.length > 60) return Promise.reject(util.codedError('VALIDATION', '이름은 1~60자로 입력해 주세요.'));
    if (!department || department.length > 40) return Promise.reject(util.codedError('VALIDATION', '부서/소속은 1~40자로 입력해 주세요.'));
    if (!jobTitle || jobTitle.length > 30) return Promise.reject(util.codedError('VALIDATION', '직급은 1~30자로 입력해 주세요.'));

    var email = toInternalEmail(id);
    signingIn = true;
    var created = null;

    return auth.createUserWithEmailAndPassword(email, password).catch(function (err) {
      throw translateAuthError(err);
    }).then(function (cred) {
      created = cred;
      var uid = cred.user.uid;
      /* FIREBASE-IDENTITY-RULES.md의 validate와 정확히 같은 7개 필드만 저장합니다. */
      return store.set(cfg.paths.identityRequests + '/' + uid, {
        id: id,
        name: name,
        department: department,
        jobTitle: jobTitle,
        email: email,
        status: 'pending',
        createdAt: Date.now()
      }).then(function () {
        return auth.signOut().catch(function () {});
      }).then(function () {
        signingIn = false;
        return { uid: uid, id: id, email: email };
      });
    }).catch(function (err) {
      var cleanup = (created && auth && auth.currentUser)
        ? auth.signOut().catch(function () {})
        : Promise.resolve();
      return cleanup.then(function () {
        signingIn = false;
        if (isPermissionError(err)) {
          throw util.codedError('PERMISSION_DENIED', '가입 신청 저장 권한이 없습니다. FIREBASE-IDENTITY-RULES.md 규칙을 확인하거나 최고관리자(hare01)에게 문의해 주세요.');
        }
        throw err;
      });
    });
  }

  function signOut() {
    if (!auth) {
      unwatchProfile();
      setAccount(null);
      return Promise.resolve();
    }
    return auth.signOut().catch(function (err) {
      if (window.console) console.error(err);
    }).then(function () {
      unwatchProfile();
      setAccount(null);
    });
  }

  /* ---------- 최고관리자 전용: 회원 승인 ---------- */
  function requireRoot() {
    if (!isRoot(current)) throw util.codedError('FORBIDDEN', '최고관리자(hare01)만 할 수 있습니다.');
  }

  /*
   * 승인: profiles/{uid} 생성 후 requests/{uid} 정리(삭제).
   * 현재 규칙은 requests 의 status 가 'pending' 일 때만 쓰기를 허용하므로
   * 상태 값을 'approved' 로 바꾸는 대신 신청 문서를 삭제합니다.
   */
  function approveRequest(uid, role) {
    if (!isRoot(current)) return Promise.reject(util.codedError('FORBIDDEN', '최고관리자(hare01)만 할 수 있습니다.'));
    if (!uid) return Promise.reject(util.codedError('VALIDATION', '신청 정보가 없습니다.'));
    if (role !== 'manager' && role !== 'admin') return Promise.reject(util.codedError('VALIDATION', '승인 권한을 선택해 주세요.'));

    return store.getRequest(uid).then(function (request) {
      if (!request || request.status !== 'pending') throw util.codedError('NOT_FOUND', '승인 대기 신청을 찾을 수 없습니다.');
      if (cfg.reservedIds.indexOf(String(request.id || '').toLowerCase()) >= 0) {
        throw util.codedError('VALIDATION', '예약된 아이디는 승인할 수 없습니다.');
      }
      return store.get(cfg.paths.identityProfiles).then(function (profiles) {
        var rows = profiles || {};
        var duplicate = Object.keys(rows).some(function (other) {
          return other !== uid && rows[other] && rows[other].id === request.id;
        });
        if (duplicate) throw util.codedError('VALIDATION', '이미 승인된 아이디입니다.');
        return store.setProfile(uid, {
          id: request.id,
          name: request.name,
          department: request.department,
          jobTitle: request.jobTitle,
          email: request.email || '',
          role: role,
          active: true,
          screenPermissions: [],
          approvedAt: Date.now()
        });
      }).then(function () {
        return store.removeRequest(uid);
      }).then(function () {
        return { uid: uid, id: request.id, role: role };
      });
    });
  }

  function rejectRequest(uid) {
    if (!isRoot(current)) return Promise.reject(util.codedError('FORBIDDEN', '최고관리자(hare01)만 할 수 있습니다.'));
    if (!uid) return Promise.reject(util.codedError('VALIDATION', '신청 정보가 없습니다.'));
    return store.removeRequest(uid);
  }

  function setProfileActive(uid, active) {
    if (!isRoot(current)) return Promise.reject(util.codedError('FORBIDDEN', '최고관리자(hare01)만 할 수 있습니다.'));
    if (!uid) return Promise.reject(util.codedError('VALIDATION', '계정 정보가 없습니다.'));
    return store.setProfileActive(uid, active === true);
  }

  /* ---------- 로그인/가입 신청 대화상자 ---------- */
  function setMessage(id, text, kind) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = text || '';
    el.className = 'form-message' + (kind ? ' is-' + kind : '');
  }

  function showNotice(text, kind) {
    var el = document.getElementById('auth-notice');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'auth-notice' + (kind ? ' is-' + kind : '');
    el.hidden = !text;
  }

  function clearMessages() {
    setMessage('login-message', '');
    setMessage('signup-message', '');
  }

  function switchTab(tab) {
    var dialog = document.getElementById('auth-dialog');
    if (!dialog) return;
    var isSignup = tab === 'signup';
    var tabs = dialog.querySelectorAll('[data-auth-tab]');
    for (var i = 0; i < tabs.length; i++) {
      var t = tabs[i];
      var selected = t.getAttribute('data-auth-tab') === (isSignup ? 'signup' : 'login');
      t.setAttribute('aria-selected', selected ? 'true' : 'false');
      t.className = 'auth-tab' + (selected ? ' is-active' : '');
    }
    var loginPanel = document.getElementById('panel-login');
    var signupPanel = document.getElementById('panel-signup');
    if (loginPanel) loginPanel.hidden = isSignup;
    if (signupPanel) signupPanel.hidden = !isSignup;
    var title = document.getElementById('auth-title');
    if (title) title.textContent = isSignup ? '가입 신청' : '직원 로그인';
  }

  function resetForms() {
    var loginForm = document.getElementById('login-form');
    var signupForm = document.getElementById('signup-form');
    if (loginForm) loginForm.reset();
    if (signupForm) signupForm.reset();
  }

  function openDialog(tab) {
    initDialog();
    var dialog = document.getElementById('auth-dialog');
    if (!dialog) return;
    resetForms();
    clearMessages();
    showNotice('');
    switchTab(tab === 'signup' ? 'signup' : 'login');
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    var focus = dialog.querySelector(tab === 'signup' ? '#signup-form input[name="id"]' : '#login-form input[name="id"]');
    if (focus) setTimeout(function () { try { focus.focus(); } catch (e) { /* ignore */ } }, 30);
  }

  function closeDialog() {
    var dialog = document.getElementById('auth-dialog');
    if (!dialog) return;
    if (dialog.open && typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
    resetForms();
    clearMessages();
    showNotice('');
  }

  function setBusy(form, busy, label) {
    var btn = form.querySelector('button[type="submit"]');
    if (!btn) return;
    btn.disabled = !!busy;
    if (busy) {
      btn.dataset.label = btn.textContent;
      btn.textContent = label || '처리 중…';
    } else if (btn.dataset.label) {
      btn.textContent = btn.dataset.label;
      delete btn.dataset.label;
    }
  }

  function initDialog() {
    if (dialogBound) return;
    var dialog = document.getElementById('auth-dialog');
    if (!dialog) return;
    dialogBound = true;

    dialog.addEventListener('click', function (e) { if (e.target === dialog) closeDialog(); });
    dialog.addEventListener('cancel', function () { resetForms(); clearMessages(); });

    var closeBtn = document.getElementById('auth-close');
    if (closeBtn) closeBtn.addEventListener('click', closeDialog);

    var tabs = dialog.querySelectorAll('[data-auth-tab]');
    for (var i = 0; i < tabs.length; i++) {
      (function (tab) {
        tab.addEventListener('click', function () { clearMessages(); switchTab(tab.getAttribute('data-auth-tab')); });
      })(tabs[i]);
    }

    var loginForm = document.getElementById('login-form');
    if (loginForm) {
      loginForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var msgId = 'login-message';
        setMessage(msgId, '');
        var fd = new FormData(loginForm);
        setBusy(loginForm, true, '로그인 중…');
        signIn(fd.get('id'), fd.get('password')).then(function (acc) {
          loginForm.reset();
          showNotice('');
          closeDialog();
          util.toast(acc.displayName + '님, 환영합니다.');
        }).catch(function (err) {
          setMessage(msgId, err && err.message ? err.message : '로그인하지 못했습니다.', 'error');
          if (err && err.code === 'PENDING') {
            /* 승인 대기 안내는 메시지로 충분합니다. */
          }
        }).then(function () { setBusy(loginForm, false); });
      });
    }

    var signupForm = document.getElementById('signup-form');
    if (signupForm) {
      signupForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var msgId = 'signup-message';
        setMessage(msgId, '');
        var fd = new FormData(signupForm);
        var payload = {
          id: fd.get('id'),
          password: fd.get('password'),
          name: fd.get('name'),
          department: fd.get('department'),
          jobTitle: fd.get('jobTitle')
        };
        setBusy(signupForm, true, '신청 중…');
        signUp(payload).then(function (result) {
          signupForm.reset();
          switchTab('login');
          showNotice('가입 신청이 완료되었습니다. 최고관리자(hare01) 승인 후 로그인할 수 있습니다.', 'ok');
          var loginForm = document.getElementById('login-form');
          if (loginForm && loginForm.elements.id) {
            loginForm.elements.id.value = result.id;
          }
          if (loginForm && loginForm.elements.password) {
            try { loginForm.elements.password.focus(); } catch (e2) { /* ignore */ }
          }
        }).catch(function (err) {
          setMessage(msgId, err && err.message ? err.message : '가입 신청을 하지 못했습니다.', 'error');
        }).then(function () { setBusy(signupForm, false); });
      });
    }
  }

  /* Firebase 로그인 상태 복원 (새로고침 · 다른 탭 로그인 반영) */
  function handleAuthState(user) {
    if (signingIn) return;
    if (!user) {
      unwatchProfile();
      if (current) setAccount(null);
      return;
    }
    if (user.uid === cfg.admin.uid) {
      unwatchProfile();
      setAccount(rootAccount(user));
      return;
    }
    store.getProfile(user.uid).then(function (profile) {
      if (!auth || !auth.currentUser || auth.currentUser.uid !== user.uid) return;
      if (profile && profile.active === true) {
        setAccount(profileAccount(user.uid, profile));
        watchProfile(user.uid);
      } else {
        unwatchProfile();
        setAccount(null);
        auth.signOut().catch(function () {});
      }
    }).catch(function (err) {
      if (window.console) console.error('[hare-ws] 로그인 상태 확인 실패', err);
      unwatchProfile();
      setAccount(null);
    });
  }

  function init() {
    initDialog();
    if (!auth) {
      if (window.console) console.error('[hare-ws] Firebase Auth를 시작하지 못했습니다:', fb.error || '알 수 없는 오류');
      return;
    }
    auth.onAuthStateChanged(handleAuthState);
  }

  WS.auth = {
    init: init,
    toInternalEmail: toInternalEmail,
    validateNewId: validateNewId,
    displayNameOf: displayNameOf,
    getAccount: getAccount,
    isRoot: isRoot,
    isAdmin: isAdmin,
    canManageBulletin: canManageBulletin,
    subscribe: subscribe,
    signIn: signIn,
    signUp: signUp,
    signOut: signOut,
    approveRequest: approveRequest,
    rejectRequest: rejectRequest,
    setProfileActive: setProfileActive,
    openDialog: openDialog,
    closeDialog: closeDialog,
    switchTab: switchTab
  };
})();
