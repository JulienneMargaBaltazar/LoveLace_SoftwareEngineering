window.RIGHTS_CATALOGUE = {
  customers: ['customer.view', 'customer.add', 'customer.edit', 'customer.delete', 'customer.export', 'customer.restore'],
  products: ['product.view', 'product.add', 'product.edit', 'product.delete', 'product.adjust_stock', 'product.export'],
  hr: ['hr.view', 'hr.add', 'hr.edit', 'hr.delete', 'hr.view_job_history', 'hr.edit_job_history', 'hr.manage_departments', 'hr.export'],
  sales: ['sales.view', 'sales.add', 'sales.edit', 'sales.void', 'sales.view_invoices', 'sales.export'],
  reports: ['top-customers', 'top-products', 'all-employees', 'active-employees', 'employee-job-history', 'top-sales', 'product-master-list'],
  admin: ['users.view', 'users.assign_rights', 'users.manage_status', 'audit.view', 'records.restore']
};

window.CURRENT_USER = { id: null, name: '', email: '', roleId: null, role: 'user', rights: [] };

function normalizeRole(rawRole) {
  const val = String(rawRole ?? '').toLowerCase();
  if (val === '1' || val === 'superadmin') return 'superadmin';
  if (val === '2' || val === 'admin') return 'admin';
  return 'user';
}

function formatRoleLabel(role) {
  if (role === 'superadmin') return 'Superadmin';
  if (role === 'admin') return 'Admin';
  return 'User';
}

function handleRoleChangedRedirect(message, seconds = 4) {
  const msg = message || 'Your role has changed. Please log in again.';
  try {
    sessionStorage.setItem('reloginNotice', msg);
  } catch (_) {}

  if (document.getElementById('roleChangeTimeoutModal')) return;

  let remaining = seconds;
  const overlay = document.createElement('div');
  overlay.id = 'roleChangeTimeoutModal';
  overlay.style.cssText =
    'position:fixed;inset:0;background:rgba(15,23,42,0.65);display:flex;align-items:center;justify-content:center;z-index:100000;padding:16px;';

  overlay.innerHTML = `
    <div style="background:#fff;color:#0f172a;max-width:420px;width:100%;border-radius:12px;padding:24px;box-shadow:0 20px 40px rgba(0,0,0,0.25);font-family:system-ui,sans-serif;">
      <h3 style="margin:0 0 8px;font-size:18px;font-weight:700;">Session Stopped</h3>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#334155;"></p>
      <p id="roleChangeCountdown" style="margin:0 0 18px;font-size:13px;color:#64748b;">Redirecting to login in ${remaining}s...</p>
      <button id="roleChangeLoginNow" type="button" style="width:100%;padding:10px 14px;border:0;border-radius:8px;background:#262262;color:#fff;font-weight:600;cursor:pointer;">
        Log in again now
      </button>
    </div>
  `;

  if (!window.__roleChangeFetchWrapped) {
    window.__roleChangeFetchWrapped = true;
    const nativeFetch = window.fetch.bind(window);

    window.fetch = async function (...args) {
      const response = await nativeFetch(...args);

      if (response.status === 401) {
        try {
          const cloned = response.clone();
          const data = await cloned.json();
          if (data && data.code === 'ROLE_CHANGED') {
            handleRoleChangedRedirect(data.error, 4);
          }
        } catch (_) {}
      }

      return response;
    };
  }

  overlay.querySelector('p').textContent = msg;
  document.body.appendChild(overlay);

  const goLogin = () => {
    window.location.href = '/login.html';
  };

  document.getElementById('roleChangeLoginNow').addEventListener('click', goLogin);

  const timer = setInterval(() => {
    remaining -= 1;
    const label = document.getElementById('roleChangeCountdown');
    if (remaining <= 0) {
      clearInterval(timer);
      goLogin();
    } else if (label) {
      label.textContent = `Redirecting to login in ${remaining}s...`;
    }
  }, 1000);
}

window.loadCurrentUserSession = async function () {
  const publicPages = [
    '/', '/landingpage', '/landingpage.html',
    '/login', '/login.html',
    '/signup', '/signup.html',
    '/forgotpassword', '/forgotpassword.html',
    '/passwordreset', '/passwordreset.html',
    '/set-password', '/set-password.html',
    '/terms', '/terms.html'
  ];

  try {
    const res = await fetch('/api/dashboard', { credentials: 'include' });
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      if (res.status === 401 && errBody && errBody.code === 'ROLE_CHANGED') {
        handleRoleChangedRedirect(errBody.error, 4);
        return null;
      }
      if (!publicPages.includes(window.location.pathname)) {
        window.location.href = '/login.html';
      }
      return null;
    }

    const data = await res.json();
    const session = data.userSessionData || {};
    const first = session.firstName || session.first_name || '';
    const last = session.lastName || session.last_name || '';
    const fullName = `${first} ${last}`.trim() || session.email || 'User';
    const role = normalizeRole(session.roleId ?? session.role_id);
    const roleLabel = formatRoleLabel(role);

    const activeRights = Array.isArray(data.rights)
      ? data.rights.filter((r) => r.is_allowed).map((r) => r.action_key)
      : [];

    window.CURRENT_USER = {
      id: session.userId || session.user_id || session.id,
      name: fullName,
      email: session.email || '',
      roleId: session.roleId ?? session.role_id,
      role,
      rights: role === 'superadmin' ? ['*'] : activeRights
    };

    const nameEl = document.getElementById('user-name');
    const profileEl = document.getElementById('userProfileInfo');
    const roleEl = document.getElementById('user-role');
    const badgeEl = document.getElementById('roleBadge');

    if (nameEl) nameEl.textContent = fullName;
    if (profileEl) profileEl.innerText = fullName;
    if (roleEl) roleEl.textContent = roleLabel;
    if (badgeEl) badgeEl.innerText = roleLabel;
    document.querySelectorAll('.role, .user-badge-top').forEach((el) => {
      el.textContent = roleLabel;
    });

    document.dispatchEvent(new CustomEvent('userLoaded', { detail: window.CURRENT_USER }));
    return window.CURRENT_USER;
  } catch (err) {
    console.error('Failed to load user session:', err);
    return null;
  }
};

window.hasRole = (...roles) => roles.includes(window.CURRENT_USER.role);
window.hasRight = (right) => window.CURRENT_USER.role === 'superadmin' || window.CURRENT_USER.rights.includes('*') || window.CURRENT_USER.rights.includes(right);
window.hasModuleAccess = (prefix) => {
  if (window.CURRENT_USER.role === 'superadmin' || window.CURRENT_USER.rights.includes('*')) return true;
  const catalogueKeys = window.RIGHTS_CATALOGUE[prefix] || [];
  return window.CURRENT_USER.rights.some((r) => r.startsWith(prefix) || catalogueKeys.includes(r));
};
window.logoutUser = async () => {
  try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }); }
  finally { window.location.href = '/login.html'; }
};

document.addEventListener('DOMContentLoaded', () => { window.loadCurrentUserSession(); });