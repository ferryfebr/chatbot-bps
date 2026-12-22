(function () {
  'use strict';

  var loadingScreen = document.getElementById('loadingScreen');
  if (loadingScreen) {
    var startedAt = Date.now();
    var hideLoading = function () {
      var delay = Math.max(0, 3000 - (Date.now() - startedAt));
      setTimeout(function () {
        loadingScreen.classList.add('is-hidden');
        setTimeout(function () {
          if (loadingScreen && loadingScreen.parentNode) {
            loadingScreen.parentNode.removeChild(loadingScreen);
          }
        }, 420);
      }, delay);
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', hideLoading, { once: true });
    } else {
      hideLoading();
    }
  }

  var sidebar = document.getElementById('sidebar');
  var toggle = document.getElementById('sidebar-toggle');
  var closeBtn = document.getElementById('sidebar-close');
  var backdrop = document.getElementById('sidebar-backdrop');
  if (!sidebar || !toggle) return;

  var mobileQuery = window.matchMedia('(max-width: 1024px)');

  function setOpen(open) {
    var isOpen = !!open && mobileQuery.matches;
    sidebar.classList.toggle('sidebar--open', isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
    if (backdrop) backdrop.hidden = !isOpen;
  }

  function close() {
    if (sidebar.classList.contains('sidebar--open')) {
      setOpen(false);
      toggle.focus();
    }
  }

  toggle.addEventListener('click', function () {
    setOpen(!sidebar.classList.contains('sidebar--open'));
  });

  if (closeBtn) closeBtn.addEventListener('click', close);
  if (backdrop) backdrop.addEventListener('click', close);

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') close();
  });

  if (mobileQuery.addEventListener) {
    mobileQuery.addEventListener('change', function () { setOpen(false); });
  }

  sidebar.addEventListener('click', function (event) {
    if (event.target.closest('.h-main, #desktopNewChatBtn, #desktopSettingsBtn')) {
      close();
    }
  });
})();
