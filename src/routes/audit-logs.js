document.addEventListener('DOMContentLoaded', () => {
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    if (!token) {
        window.location.href = '/pages/login.html';
        return;
    }

    const state = {
        page: 1,
        pageSize: 25,
        table: '',
        actor: '',
        action: '',
        startDate: '',
        endDate: '',
        logs: []
    };

    const auditSection = document.getElementById('auditSection');
    const forbiddenState = document.getElementById('forbiddenState');
    const tableBody = document.getElementById('auditTableBody');
    const paginationInfo = document.getElementById('paginationInfo');
    const prevPageBtn = document.getElementById('prevPageBtn');
    const nextPageBtn = document.getElementById('nextPageBtn');
    const pageSizeSelect = document.getElementById('pageSizeSelect');

    const diffModal = document.getElementById('diffModal');
    const diffModalTitle = document.getElementById('diffModalTitle');
    const diffModalMeta = document.getElementById('diffModalMeta');
    const diffOldValues = document.getElementById('diffOldValues');
    const diffNewValues = document.getElementById('diffNewValues');

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatTimestamp(isoString) {
        if (!isoString) return '—';
        const d = new Date(isoString);
        if (Number.isNaN(d.getTime())) return isoString;
        return d.toLocaleString('en-PH', {
            timeZone: 'Asia/Manila',
            year: 'numeric',
            month: 'short',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    }

    function getBadgeClass(action) {
        if (action === 'INSERT') return 'badge-action badge-insert';
        if (action === 'UPDATE') return 'badge-action badge-update';
        if (action === 'DELETE') return 'badge-action badge-delete';
        return 'badge-action';
    }

    async function loadAuditLogs() {
        tableBody.innerHTML = '<tr><td colspan="7">Loading audit logs...</td></tr>';

        const params = new URLSearchParams({
            page: String(state.page),
            pageSize: String(state.pageSize)
        });
        if (state.table) params.set('table', state.table);
        if (state.actor) params.set('actor', state.actor);
        if (state.action) params.set('action', state.action);
        if (state.startDate) params.set('startDate', state.startDate);
        if (state.endDate) params.set('endDate', state.endDate);

        try {
            const res = await fetch(`/api/admin/audit-logs?${params.toString()}`, {
                headers: {
                    Authorization: `Bearer ${token}`
                }
            });

            if (res.status === 401) {
                window.location.href = '/pages/login.html';
                return;
            }

            if (res.status === 403) {
                auditSection.style.display = 'none';
                forbiddenState.style.display = 'block';
                return;
            }

            const payload = await res.json();
            if (!res.ok) {
                throw new Error(payload.error || 'Failed to fetch audit logs.');
            }

            state.logs = payload.logs || [];
            renderTable(state.logs);
            renderPagination(payload.pagination);
        } catch (err) {
            tableBody.innerHTML = `<tr><td colspan="7" style="color: #b91c1c;">${escapeHtml(err.message)}</td></tr>`;
        }
    }

    function renderTable(logs) {
        if (!logs.length) {
            tableBody.innerHTML = '<tr><td colspan="7">No audit log records matched your filters.</td></tr>';
            return;
        }

        tableBody.innerHTML = logs.map((log, index) => `
            <tr>
                <td>${escapeHtml(formatTimestamp(log.timestamp))}</td>
                <td>${escapeHtml(log.actor_username)}</td>
                <td>${escapeHtml(log.actor_empno)}</td>
                <td><code>${escapeHtml(log.table_name)}</code></td>
                <td><span class="${getBadgeClass(log.action)}">${escapeHtml(log.action)}</span></td>
                <td>${escapeHtml(log.record_id)}</td>
                <td>
                    <button type="button" class="btn btn-sm view-diff-btn" data-index="${index}">
                        View Diff
                    </button>
                </td>
            </tr>
        `).join('');

        document.querySelectorAll('.view-diff-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const log = state.logs[Number(btn.dataset.index)];
                if (log) openDiffModal(log);
            });
        });
    }

    function renderPagination(pagination) {
        const { page, totalPages, totalCount, hasPrevPage, hasNextPage } = pagination;
        paginationInfo.textContent = `Page ${totalPages === 0 ? 0 : page} of ${totalPages} (${totalCount} total records)`;
        prevPageBtn.disabled = !hasPrevPage;
        nextPageBtn.disabled = !hasNextPage;
    }

    function openDiffModal(log) {
        diffModalTitle.textContent = `${log.action} on ${log.table_name} (Audit #${log.audit_id})`;
        diffModalMeta.textContent = `Actor: ${log.actor_username} (${log.actor_empno}) | Timestamp: ${formatTimestamp(log.timestamp)} | Record ID: ${log.record_id}`;
        diffOldValues.textContent = log.old_values ? JSON.stringify(log.old_values, null, 2) : 'null (No prior record)';
        diffNewValues.textContent = log.new_values ? JSON.stringify(log.new_values, null, 2) : 'null (Record deleted)';
        diffModal.style.display = 'flex';
    }

    document.getElementById('closeDiffModalBtn').addEventListener('click', () => {
        diffModal.style.display = 'none';
    });

    diffModal.addEventListener('click', (e) => {
        if (e.target === diffModal) diffModal.style.display = 'none';
    });

    document.getElementById('auditFilterForm').addEventListener('submit', (e) => {
        e.preventDefault();
        state.table = document.getElementById('filterTable').value.trim();
        state.actor = document.getElementById('filterActor').value.trim();
        state.action = document.getElementById('filterAction').value;
        state.startDate = document.getElementById('filterStartDate').value;
        state.endDate = document.getElementById('filterEndDate').value;
        state.page = 1;
        loadAuditLogs();
    });

    document.getElementById('resetFiltersBtn').addEventListener('click', () => {
        document.getElementById('auditFilterForm').reset();
        state.table = '';
        state.actor = '';
        state.action = '';
        state.startDate = '';
        state.endDate = '';
        state.page = 1;
        loadAuditLogs();
    });

    prevPageBtn.addEventListener('click', () => {
        if (state.page > 1) {
            state.page -= 1;
            loadAuditLogs();
        }
    });

    nextPageBtn.addEventListener('click', () => {
        state.page += 1;
        loadAuditLogs();
    });

    pageSizeSelect.addEventListener('change', () => {
        state.pageSize = Number(pageSizeSelect.value) || 25;
        state.page = 1;
        loadAuditLogs();
    });

    loadAuditLogs();
});