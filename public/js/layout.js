function initMobileDrawer() {
  const sidebar = document.querySelector('body.admin-layout .sidebar');
  if (!sidebar) return;

  if (sidebar.dataset.drawerReady === 'true') return;
  sidebar.dataset.drawerReady = 'true';

  let backdrop = document.getElementById('mobile-drawer-backdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'mobile-drawer-backdrop';
    backdrop.className = 'mobile-drawer-backdrop';
    document.body.appendChild(backdrop);
  }

  function isOpen() {
    return sidebar.classList.contains('drawer-open');
  }

  function setDrawer(open) {
    sidebar.classList.toggle('drawer-open', open);
    backdrop.classList.toggle('active', open);
  }

  backdrop.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDrawer(false);
  });

  sidebar.addEventListener('click', (e) => {
    if (e.target.closest('a')) {
      setDrawer(false);
    }
  });

  document.addEventListener('click', (e) => {
    const toggleBtn = e.target.closest(
      '#mobile-drawer-toggle, [data-drawer-toggle], .hamburger, .menu-toggle, .mobile-menu-btn, .sidebar-toggle'
    );

    if (toggleBtn) {
      e.preventDefault();
      e.stopPropagation();
      setDrawer(!isOpen());
      return;
    }

    if (isOpen() && !sidebar.contains(e.target)) {
      setDrawer(false);
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 768) {
      setDrawer(false);
    }
  });
}

function applyLayoutAndPermissions() {
  initMobileDrawer();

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
  document.addEventListener('DOMContentLoaded', initMobileDrawer);
} else {
  initMobileDrawer();
}

document.addEventListener('userLoaded', applyLayoutAndPermissions);