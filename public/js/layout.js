function initMobileDrawer() {
  if (document.getElementById('mobile-drawer-backdrop')) return;

  const sidebar = document.querySelector('body.admin-layout .sidebar');
  if (!sidebar) return;

  const topbar = document.createElement('div');
  topbar.id = 'mobile-topbar';
  topbar.className = 'mobile-topbar';

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.id = 'mobile-drawer-toggle';
  toggleBtn.className = 'mobile-drawer-toggle';
  toggleBtn.setAttribute('aria-label', 'Toggle navigation');
  toggleBtn.textContent = '☰';

  const backdrop = document.createElement('div');
  backdrop.id = 'mobile-drawer-backdrop';
  backdrop.className = 'mobile-drawer-backdrop';

  topbar.appendChild(toggleBtn);
  document.body.prepend(topbar);
  document.body.appendChild(backdrop);

  function setDrawerState(open) {
    sidebar.classList.toggle('drawer-open', open);
    backdrop.classList.toggle('active', open);
  }

  toggleBtn.addEventListener('click', () => {
    setDrawerState(!sidebar.classList.contains('drawer-open'));
  });

  backdrop.addEventListener('click', () => setDrawerState(false));

  sidebar.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => setDrawerState(false));
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 768) {
      setDrawerState(false);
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

function initMobileDrawer() {
  if (document.getElementById('mobile-drawer-backdrop')) return;

  const sidebar = document.querySelector('body.admin-layout .sidebar');
  if (!sidebar) return;

  const toggleBtn =
    document.getElementById('mobile-drawer-toggle') ||
    document.querySelector('[data-drawer-toggle], .hamburger, .menu-toggle');

  const backdrop = document.createElement('div');
  backdrop.id = 'mobile-drawer-backdrop';
  backdrop.className = 'mobile-drawer-backdrop';
  document.body.appendChild(backdrop);

  function isDrawerOpen() {
    return sidebar.classList.contains('drawer-open');
  }

  function setDrawerState(open) {
    sidebar.classList.toggle('drawer-open', open);
    backdrop.classList.toggle('active', open);
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setDrawerState(!isDrawerOpen());
    });
  }

  sidebar.addEventListener('click', (e) => {
    e.stopPropagation();
    const link = e.target.closest('a');
    if (link) {
      setDrawerState(false);
    }
  });

  backdrop.addEventListener('click', (e) => {
    e.stopPropagation();
    setDrawerState(false);
  });

  document.addEventListener('click', (e) => {
    if (!isDrawerOpen()) return;
    if (!sidebar.contains(e.target) && (!toggleBtn || !toggleBtn.contains(e.target))) {
      setDrawerState(false);
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 768) {
      setDrawerState(false);
    }
  });
}