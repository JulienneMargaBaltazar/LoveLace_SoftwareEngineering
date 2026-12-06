function initSidebarToggle() {
  const sidebar = document.querySelector('body.admin-layout .sidebar');
  if (!sidebar || sidebar.dataset.sidebarToggleReady === 'true') return;
  sidebar.dataset.sidebarToggleReady = 'true';

  let mobileBtn = document.getElementById('mobile-sidebar-btn');
  if (!mobileBtn) {
    mobileBtn = document.createElement('button');
    mobileBtn.type = 'button';
    mobileBtn.id = 'mobile-sidebar-btn';
    mobileBtn.className = 'mobile-sidebar-btn';
    mobileBtn.setAttribute('aria-label', 'Toggle sidebar');
    mobileBtn.textContent = '☰';
    document.body.appendChild(mobileBtn);
  }

  function isOpen() {
    return sidebar.classList.contains('sidebar-open');
  }

  function setOpen(open) {
    sidebar.classList.toggle('sidebar-open', open);
  }

  mobileBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(!isOpen());
  });

  sidebar.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.target.closest('a')) {
      setOpen(false);
    }
  });

  document.addEventListener('click', (e) => {
    const customToggle = e.target.closest(
      '#mobile-drawer-toggle, [data-drawer-toggle], .hamburger, .menu-toggle, .mobile-menu-btn, .sidebar-toggle'
    );

    if (customToggle) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(!isOpen());
      return;
    }

    if (isOpen() && !sidebar.contains(e.target) && !mobileBtn.contains(e.target)) {
      setOpen(false);
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 768) {
      setOpen(false);
    }
  });
}

function applyLayoutAndPermissions() {
  initSidebarToggle();

  const user = window.CURRENT_USER;
  if (!user || !user.id) return;

  const roleLabel = user.role === 'superadmin' ? 'Superadmin' : user.role === 'admin' ? 'Admin' : 'User';

  const nameEl = document.getElementById('user-name');
  const profileEl = document.getElementById('userProfileInfo');
  const roleEl = document.getElementById('user-role');
  const badgeEl = document.getElementById('roleBadge');

  if (nameEl) nameEl.textContent = user.name;
  if (profileEl) profileEl.innerText = user.name;
  if (roleEl) roleEl.textContent = roleLabel;
  if (badgeEl) badgeEl.innerText = roleLabel;
  document.querySelectorAll('.role, .user-badge-top').forEach((el) => {
    el.textContent = roleLabel;
  });

  document.querySelectorAll('[data-role]').forEach((el) => {
    const allowed = el.getAttribute('data-role').split(',').map((r) => r.trim());
    if (!allowed.includes(user.role)) el.remove();
  });

  document.querySelectorAll('[data-right]').forEach((el) => {
    if (!window.hasRight(el.getAttribute('data-right').trim())) el.remove();
  });

  document.querySelectorAll('[data-module]').forEach((el) => {
    if (!window.hasModuleAccess(el.getAttribute('data-module').trim())) el.remove();
  });

  const currentPath = window.location.pathname;
  document.querySelectorAll('nav a, .sidebar a').forEach((link) => {
    if (link.getAttribute('href') === currentPath) link.classList.add('active');
  });

  document.querySelectorAll('[data-logout]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      window.logoutUser();
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSidebarToggle);
} else {
  initSidebarToggle();
}

document.addEventListener('userLoaded', applyLayoutAndPermissions);