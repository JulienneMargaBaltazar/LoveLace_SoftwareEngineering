import express from 'express';
import bcrypt from 'bcryptjs';
import { supabase } from '../config/supabaseClient.js';
import { requireAdmin, requireAuth, requireSuperadmin } from '../middleware/authMiddleware.js';
import { requireAnyRight, requireOneOfRights } from '../middleware/requireRight.js';

const router = express.Router();

const rightsModules = {
    customer: ['add-customer', 'delete-customer', 'edit-customer', 'restore-customer'],
    product: ['add-product', 'delete-product', 'edit-product', 'restore-product', 'add-price', 'edit-price', 'delete-price'],
    'human-resources': ['add-job', 'delete-job', 'edit-job', 'add-department', 'delete-department', 'edit-department', 'add-employee', 'delete-employee', 'edit-employee', 'restore-employee', 'view-job-history', 'add-job-history', 'delete-job-history', 'edit-job-history', 'view-salary'],
    sales: ['add-sale', 'edit-sale', 'delete-sale', 'add-sale-detail', 'view-sale-details', 'edit-sale-detail', 'delete-sale-detail'],
    reports: ['top-customers', 'top-products', 'all-employees', 'active-employees', 'employee-job-history', 'top-sales', 'product-master-list']
};

const ALLOWED_PAY_TERMS = new Set(['COD', '30D', '45D', '60D']);
const MAX_CUSTOMER_PAGE_SIZE = 100;
const DEFAULT_CUSTOMER_PAGE_SIZE = 25;
const ERP_TIMEZONE = process.env.ERP_TIMEZONE || 'Asia/Manila';

// Timezone-consistent YYYY-MM-DD for CURRENT_DATE comparisons (Asia/Manila)
const TODAY_ISO = () =>
    new Intl.DateTimeFormat('en-CA', {
        timeZone: ERP_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());

const escapeLikePattern = (value) =>
    value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');

// Guardrail: Extract authenticated actor userId from session or reject immediately
function getActorUserId(req) {
    const raw = req?.session?.userId;
    const actorId = raw !== undefined && raw !== null ? String(raw).trim() : '';
    return actorId || null;
}

// Map PostgreSQL RPC / Trigger SQLSTATE codes to clean HTTP status codes
function mapRpcErrorToHttp(err) {
    const code = String(err?.code || '');
    const rawMessage = String(err?.message || 'Database mutation failed.');
    const cleanedMessage = rawMessage
        .replace(/^(NOT_FOUND|CONFLICT|BAD_REQUEST):\s*/i, '')
        .trim();

    if (code === '28000') {
        return { status: 401, message: cleanedMessage };
    }
    if (code === 'P0002') {
        return { status: 404, message: cleanedMessage };
    }
    if (code === '23505' || code === '23514' || /^CONFLICT:/i.test(rawMessage)) {
        return { status: 409, message: cleanedMessage };
    }
    if (code === '22023' || /^BAD_REQUEST:/i.test(rawMessage)) {
        return { status: 400, message: cleanedMessage };
    }
    return null;
}

export const requireModuleRight = (module, action) => async (req, res, next) => {
    if (req.session.roleId === 1 || req.session.roleId === 2) return next();

    try {
        const normalizedModule = module.toLowerCase();
        const { data, error } = await supabase
            .from('user_rights')
            .select('action_key')
            .eq('user_id', String(req.session.userId))
            .eq('module_name', normalizedModule)
            .eq('action_key', action)
            .eq('is_allowed', true)
            .eq('is_deleted', false)
            .maybeSingle();

        if (error) throw error;
        if (!data) {
            return res.status(403).json({ error: `Forbidden: You do not have permission to perform '${action}'.` });
        }
        next();
    } catch (err) {
        console.error(`Error checking ${module} right:`, err.message);
        return res.status(500).json({ error: 'Unable to verify permission.' });
    }
};

const requireEmployeeRight = action => requireOneOfRights('human-resources', [action]);

// Expose current logged-in user's active rights for frontend UI gating
router.get('/my-rights', requireAuth, async (req, res) => {
    try {
        const roleId = Number(req.session.roleId || 0);
        if (roleId === 1 || roleId === 2) {
            return res.status(200).json({
                isAdmin: true,
                isSuperadmin: roleId === 1,
                roleId,
                today: TODAY_ISO(),
                timezone: ERP_TIMEZONE,
                rights: []
            });
        }

        const { data, error } = await supabase
            .from('user_rights')
            .select('module_name, action_key')
            .eq('user_id', String(req.session.userId))
            .eq('is_allowed', true)
            .eq('is_deleted', false);

        if (error) throw error;

        return res.status(200).json({
            isAdmin: false,
            isSuperadmin: false,
            roleId,
            today: TODAY_ISO(),
            timezone: ERP_TIMEZONE,
            rights: data || []
        });
    } catch (err) {
        console.error('Error fetching current user rights:', err.message);
        return res.status(500).json({ error: 'Failed to load user rights.' });
    }
});

// ---------------------------------------------------------
// STANDARD ADMIN & SUPERADMIN ROUTES (Protected by requireAdmin)
// ---------------------------------------------------------

// 1. GET /api/admin/users - Retrieve user directory
router.get('/users', requireAdmin, async (req, res) => {
    try {
        const requesterRoleId = Number(req.session.roleId);

        let query = supabase
            .from('app_user')
            .select('user_id, first_name, last_name, email, role_id, is_blocked, status, stamp')
            .order('first_name', { ascending: true });

        if (requesterRoleId === 2) {
            query = query.neq('role_id', 1);
        }

        const { data: users, error } = await query;
        if (error) throw error;

        res.status(200).json({ users });
    } catch (err) {
        console.error('Error fetching user directory:', err.message);
        res.status(500).json({ error: 'Internal server error while fetching users.' });
    }
});

// 2. POST /api/admin/users - Add a new user
router.post('/users', requireAdmin, async (req, res) => {
    try {
        const requesterRoleId = Number(req.session.roleId);
        const firstName = typeof req.body.first_name === 'string' ? req.body.first_name.trim() : '';
        const lastName = typeof req.body.last_name === 'string' ? req.body.last_name.trim() : '';
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const password = typeof req.body.password === 'string' ? req.body.password : '';
        const requestedRoleId = Number(req.body.role_id || 3);

        if (!email || !password) {
            return res.status(400).json({ error: 'Email and password are required.' });
        }

        if (password.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters.' });
        }

        const assignedRoleId = (requesterRoleId === 1 && [1, 2, 3].includes(requestedRoleId))
            ? requestedRoleId
            : 3;

        const hashedPassword = await bcrypt.hash(password, 10);

        const insertPayload = {
            email,
            password_hash: hashedPassword,
            role_id: assignedRoleId,
            status: 'active',
            is_blocked: false
        };
        if (firstName) insertPayload.first_name = firstName;
        if (lastName) insertPayload.last_name = lastName;

        const { data, error } = await supabase
            .from('app_user')
            .insert([insertPayload])
            .select('user_id, first_name, last_name, email, role_id, is_blocked, status, stamp');

        if (error) {
            if (error.code === '23505') {
                return res.status(409).json({ error: 'A user with this email already exists.' });
            }
            throw error;
        }

        res.status(201).json({ message: 'User created successfully.', user: data[0] });
    } catch (err) {
        console.error('Error creating user:', err.message);
        res.status(500).json({ error: 'Internal server error while creating user.' });
    }
});

// 2b. PUT /api/admin/users/:userId - Edit user profile details & role
router.put('/users/:userId', requireAdmin, async (req, res) => {
    try {
        const requesterRoleId = Number(req.session.roleId);
        const currentSessionUserId = String(req.session.userId || '');
        const { userId } = req.params;

        const firstName = typeof req.body.first_name === 'string' ? req.body.first_name.trim() : '';
        const lastName = typeof req.body.last_name === 'string' ? req.body.last_name.trim() : '';
        const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
        const hasRoleField = req.body.role_id !== undefined && req.body.role_id !== null;
        const nextRoleId = hasRoleField ? Number(req.body.role_id) : null;

        if (!firstName || !lastName || !email) {
            return res.status(400).json({ error: 'First name, last name, and email are required.' });
        }

        const { data: targetUser, error: fetchError } = await supabase
            .from('app_user')
            .select('user_id, role_id, is_blocked')
            .eq('user_id', userId)
            .maybeSingle();

        if (fetchError) throw fetchError;
        if (!targetUser) {
            return res.status(404).json({ error: 'Target user not found.' });
        }

        if (requesterRoleId === 2 && Number(targetUser.role_id) === 1) {
            return res.status(403).json({ error: 'Unauthorized: Cannot modify a Superadmin account.' });
        }

        const updatePayload = {
            first_name: firstName,
            last_name: lastName,
            email
        };

        if (hasRoleField && [1, 2, 3].includes(nextRoleId) && nextRoleId !== Number(targetUser.role_id)) {
            if (requesterRoleId !== 1) {
                return res.status(403).json({ error: 'Forbidden: Only Superadmins can change user roles.' });
            }
            if (currentSessionUserId && String(userId) === currentSessionUserId) {
                return res.status(403).json({ error: 'Action blocked: You cannot modify your own role.' });
            }
            if (Number(targetUser.role_id) === 1 && nextRoleId !== 1) {
                const { count, error: countError } = await supabase
                    .from('app_user')
                    .select('user_id', { count: 'exact', head: true })
                    .eq('role_id', 1)
                    .eq('is_blocked', false);

                if (countError) throw countError;
                if (count <= 1) {
                    return res.status(400).json({
                        error: 'Action blocked: Cannot demote the last remaining Superadmin account.'
                    });
                }
            }
            updatePayload.role_id = nextRoleId;
        }

        const { data: updated, error: updateError } = await supabase
            .from('app_user')
            .update(updatePayload)
            .eq('user_id', userId)
            .select('user_id, first_name, last_name, email, role_id, is_blocked, status, stamp')
            .single();

        if (updateError) {
            if (updateError.code === '23505') {
                return res.status(409).json({ error: 'Another account already uses this email address.' });
            }
            throw updateError;
        }

        return res.status(200).json({ message: 'User updated successfully.', user: updated });
    } catch (err) {
        console.error('Error updating user:', err.message);
        return res.status(500).json({ error: 'Internal server error while updating user.' });
    }
});

// 3. PATCH /api/admin/users/:userId/status - Toggle block/unblock status
router.patch('/users/:userId/status', requireAdmin, async (req, res) => {
    try {
        const requesterRoleId = Number(req.session.roleId);
        const currentSessionUserId = String(req.session.userId || '');
        const { userId } = req.params;
        const { is_blocked } = req.body;

        if (typeof is_blocked !== 'boolean') {
            return res.status(400).json({ error: 'is_blocked boolean value is required.' });
        }

        if (currentSessionUserId && String(userId) === currentSessionUserId && is_blocked) {
            return res.status(403).json({ error: 'Action blocked: You cannot block your own account.' });
        }

        const { data: targetUser, error: fetchError } = await supabase
            .from('app_user')
            .select('role_id, is_blocked, status')
            .eq('user_id', userId)
            .maybeSingle();

        if (fetchError) throw fetchError;
        if (!targetUser) {
            return res.status(404).json({ error: 'Target user not found.' });
        }

        if (requesterRoleId === 2 && Number(targetUser.role_id) === 1) {
            return res.status(403).json({ error: 'Unauthorized: Cannot modify Superadmin status.' });
        }

        if (Number(targetUser.role_id) === 1 && is_blocked === true) {
            const { count, error: countError } = await supabase
                .from('app_user')
                .select('user_id', { count: 'exact', head: true })
                .eq('role_id', 1)
                .eq('is_blocked', false);

            if (countError) throw countError;

            if (count <= 1) {
                return res.status(400).json({
                    error: 'Action blocked: Cannot disable or block the last remaining Superadmin.'
                });
            }
        }

        const nextStatus = is_blocked
            ? 'inactive'
            : (String(targetUser.status || '').toLowerCase() === 'inactive' ? 'active' : (targetUser.status || 'active'));

        const { error: updateError } = await supabase
            .from('app_user')
            .update({ is_blocked, status: nextStatus })
            .eq('user_id', userId);

        if (updateError) throw updateError;

        res.status(200).json({ message: `User successfully ${is_blocked ? 'blocked' : 'unblocked'}.` });
    } catch (err) {
        console.error('Error updating user status:', err.message);
        res.status(500).json({ error: 'Internal server error while updating user status.' });
    }
});

// ---------------------------------------------------------
// SUPERADMIN-ONLY ROUTES (Protected by requireSuperadmin)
// ---------------------------------------------------------

// 4. GET /api/admin/pending-users - Review pending registrations
router.get('/pending-users', requireSuperadmin, async (req, res) => {
    try {
        const { data: users, error } = await supabase
            .from('app_user')
            .select('user_id, first_name, last_name, email, role_id, status, stamp')
            .eq('status', 'pending')
            .order('stamp', { ascending: true });

        if (error) throw error;
        res.status(200).json({ users: users || [] });
    } catch (err) {
        console.error('Error fetching pending users:', err.message);
        res.status(500).json({ error: 'Internal server error while fetching pending users.' });
    }
});

// 5. PATCH /api/admin/users/:userId/approve - Approve pending user
router.patch('/users/:userId/approve', requireSuperadmin, async (req, res) => {
    try {
        const { userId } = req.params;
        const { role_id } = req.body || {};

        const updatePayload = { status: 'active', is_blocked: false };
        if (role_id && [1, 2, 3].includes(Number(role_id))) {
            updatePayload.role_id = Number(role_id);
        }

        const { data, error } = await supabase
            .from('app_user')
            .update(updatePayload)
            .eq('user_id', userId)
            .select('user_id, first_name, last_name, email, role_id, status, is_blocked');

        if (error) throw error;
        if (!data || data.length === 0) {
            return res.status(404).json({ error: 'Pending user not found.' });
        }

        res.status(200).json({ message: 'User approved and activated successfully.', user: data[0] });
    } catch (err) {
        console.error('Error approving user:', err.message);
        res.status(500).json({ error: 'Internal server error while approving user.' });
    }
});

// 5b. PATCH /api/admin/users/:userId/reject - Reject pending user registration
router.patch('/users/:userId/reject', requireSuperadmin, async (req, res) => {
    try {
        const { userId } = req.params;

        const { data: targetUser, error: fetchError } = await supabase
            .from('app_user')
            .select('user_id, status')
            .eq('user_id', userId)
            .maybeSingle();

        if (fetchError) throw fetchError;
        if (!targetUser) {
            return res.status(404).json({ error: 'User not found.' });
        }

        const { data, error } = await supabase
            .from('app_user')
            .update({ status: 'rejected', is_blocked: true })
            .eq('user_id', userId)
            .select('user_id, first_name, last_name, email, role_id, status, is_blocked');

        if (error) throw error;

        res.status(200).json({ message: 'User registration rejected.', user: data?.[0] || null });
    } catch (err) {
        console.error('Error rejecting user:', err.message);
        res.status(500).json({ error: 'Internal server error while rejecting user.' });
    }
});

// 6. PATCH /api/admin/users/:userId/role - Elevate or modify roles
router.patch('/users/:userId/role', requireSuperadmin, async (req, res) => {
    try {
        const { userId } = req.params;
        const { target_role_id } = req.body;
        const currentSessionUserId = String(req.session.userId || '');

        if (currentSessionUserId && String(userId) === currentSessionUserId) {
            return res.status(403).json({
                error: 'Action blocked: You cannot modify your own account role from the user directory.'
            });
        }

        const { data: targetUser, error: fetchError } = await supabase
            .from('app_user')
            .select('role_id, is_blocked')
            .eq('user_id', userId)
            .single();

        if (fetchError || !targetUser) {
            return res.status(404).json({ error: 'Target user not found.' });
        }

        if (targetUser.role_id === 1 && Number(target_role_id) !== 1) {
            const { count, error: countError } = await supabase
                .from('app_user')
                .select('user_id', { count: 'exact', head: true })
                .eq('role_id', 1)
                .eq('is_blocked', false);

            if (countError) throw countError;

            if (count <= 1) {
                return res.status(400).json({
                    error: 'Action blocked: Cannot demote the last remaining Superadmin account.'
                });
            }
        }

        const { data, error: updateError } = await supabase
            .from('app_user')
            .update({ role_id: Number(target_role_id) })
            .eq('user_id', userId)
            .select('user_id, email, role_id, is_blocked');

        if (updateError) throw updateError;

        res.status(200).json({ message: 'User role updated successfully.', user: data[0] });
    } catch (err) {
        console.error('Error updating user role:', err.message);
        res.status(500).json({ error: 'Internal server error while updating user role.' });
    }
});

const ALLOWED_AUDIT_ACTIONS = new Set(['INSERT', 'UPDATE', 'DELETE']);
const MAX_AUDIT_PAGE_SIZE = 100;
const DEFAULT_AUDIT_PAGE_SIZE = 25;

function extractAuditRecordId(newData, oldData) {
    const src = (newData && typeof newData === 'object' ? newData : null)
        || (oldData && typeof oldData === 'object' ? oldData : null);
    if (!src) return '—';

    const candidateKeys = [
        'transno', 'custno', 'prodcode', 'empno',
        'jobcode', 'deptcode', 'user_id', 'payment_id', 'id'
    ];
    for (const key of candidateKeys) {
        if (src[key] !== undefined && src[key] !== null && String(src[key]).trim() !== '') {
            return String(src[key]);
        }
    }
    return '—';
}

router.get('/audit-logs', requireSuperadmin, async (req, res) => {
    try {
        const rawTable = typeof req.query.table === 'string' ? req.query.table.trim() : '';
        const rawActor = typeof req.query.actor === 'string' ? req.query.actor.trim() : '';
        const rawAction = typeof req.query.action === 'string' ? req.query.action.trim().toUpperCase() : '';
        const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
        const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';

        const parsedPage = Number.parseInt(req.query.page, 10);
        const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

        const parsedPageSize = Number.parseInt(req.query.pageSize, 10);
        const pageSize = Number.isFinite(parsedPageSize) && parsedPageSize > 0
            ? Math.min(parsedPageSize, MAX_AUDIT_PAGE_SIZE)
            : DEFAULT_AUDIT_PAGE_SIZE;

        if (rawAction && !ALLOWED_AUDIT_ACTIONS.has(rawAction)) {
            return res.status(400).json({ error: 'Invalid action type. Allowed: INSERT, UPDATE, DELETE.' });
        }

        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;

        let query = supabase
            .from('v_audit_log_viewer')
            .select(
                'audit_id, table_name, operation, user_id, user_email, old_data, new_data, created_at',
                { count: 'exact' }
            );

        if (rawTable && rawTable.toLowerCase() !== 'all') {
            query = query.ilike('table_name', `%${escapeLikePattern(rawTable)}%`);
        }

        if (rawAction === 'DELETE') {
            query = query.or(
                'operation.eq.DELETE,and(operation.eq.UPDATE,new_data->>is_deleted.eq.true,old_data->>is_deleted.neq.true)'
            );
        } else if (rawAction === 'UPDATE') {
            query = query
                .eq('operation', 'UPDATE')
                .or('new_data->>is_deleted.is.null,new_data->>is_deleted.neq.true,old_data->>is_deleted.eq.true');
        } else if (rawAction) {
            query = query.eq('operation', rawAction);
        }

        if (startDate) {
            const startIso = /^\d{4}-\d{2}-\d{2}$/.test(startDate)
                ? `${startDate}T00:00:00+08:00`
                : startDate;
            query = query.gte('created_at', startIso);
        }

        if (endDate) {
            const endIso = /^\d{4}-\d{2}-\d{2}$/.test(endDate)
                ? `${endDate}T23:59:59.999+08:00`
                : endDate;
            query = query.lte('created_at', endIso);
        }

        if (rawActor) {
            const escapedActor = escapeLikePattern(rawActor);
            const { data: linkedUsers } = await supabase
                .from('users')
                .select('user_id')
                .or(`username.ilike.%${escapedActor}%,empno.ilike.%${escapedActor}%`);

            const matchedUserIds = (linkedUsers || [])
                .map(u => u.user_id)
                .filter(Boolean);

            if (matchedUserIds.length > 0) {
                query = query.or(
                    `user_email.ilike.%${escapedActor}%,user_id.in.(${matchedUserIds.join(',')})`
                );
            } else {
                query = query.ilike('user_email', `%${escapedActor}%`);
            }
        }

        const { data: rows, error, count } = await query
            .order('created_at', { ascending: false })
            .order('audit_id', { ascending: false })
            .range(from, to);

        if (error) throw error;

        const userIds = [...new Set((rows || []).map(r => r.user_id).filter(Boolean))];
        const empnoByUserId = new Map();

        if (userIds.length > 0) {
            const { data: linkedRows } = await supabase
                .from('users')
                .select('user_id, empno')
                .in('user_id', userIds);

            for (const u of linkedRows || []) {
                if (u.user_id && u.empno) {
                    empnoByUserId.set(String(u.user_id), String(u.empno));
                }
            }
        }

        const totalCount = count ?? 0;
        const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / pageSize);

        const logs = (rows || []).map(row => {
            const isSoftDelete =
                row.operation === 'UPDATE' &&
                row.new_data?.is_deleted === true &&
                row.old_data?.is_deleted !== true;

            return {
                audit_id: row.audit_id,
                timestamp: row.created_at,
                actor_user_id: row.user_id || null,
                actor_username: row.user_email || 'System',
                actor_empno: (row.user_id && empnoByUserId.get(String(row.user_id))) || 'N/A',
                table_name: row.table_name,
                action: isSoftDelete ? 'SOFT DELETE' : row.operation,
                record_id: extractAuditRecordId(row.new_data, row.old_data),
                old_values: row.old_data ?? null,
                new_values: row.new_data ?? null
            };
        });

        return res.status(200).json({
            success: true,
            logs,
            pagination: {
                page,
                pageSize,
                totalCount,
                totalPages,
                hasNextPage: page < totalPages,
                hasPrevPage: page > 1
            }
        });
    } catch (err) {
        console.error('Error fetching audit logs:', err.message);
        return res.status(500).json({ error: 'Failed to load audit log records.' });
    }
});

// ---------------------------------------------------------
// CUSTOMER MANAGEMENT ROUTES (Transaction-Scoped Audit RPCs)
// ---------------------------------------------------------

router.get('/customers', requireAuth, requireAnyRight('customer'), async (req, res) => {
    try {
        const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
        const statusParam = typeof req.query.status === 'string'
            ? req.query.status.trim().toLowerCase()
            : 'active';
        const payTerms = typeof req.query.payTerms === 'string' && req.query.payTerms.trim()
            ? req.query.payTerms.trim()
            : null;

        const status = ['active', 'deleted', 'all'].includes(statusParam)
            ? statusParam
            : 'active';

        const parsedPage = Number.parseInt(req.query.page, 10);
        const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

        const parsedPageSize = Number.parseInt(req.query.pageSize, 10);
        const pageSize = Number.isFinite(parsedPageSize) && parsedPageSize > 0
            ? Math.min(parsedPageSize, MAX_CUSTOMER_PAGE_SIZE)
            : DEFAULT_CUSTOMER_PAGE_SIZE;

        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;

        const useActiveView = status === 'active';
        let query = useActiveView
            ? supabase
                .from('v_active_customers')
                .select('custno, custname, address, payterm, is_blocked', { count: 'exact' })
            : supabase
                .from('customer')
                .select('custno, custname, address, payterm, is_blocked, is_deleted', { count: 'exact' });

        if (status === 'deleted') {
            query = query.eq('is_deleted', true);
        }

        if (payTerms) {
            query = query.eq('payterm', payTerms);
        }

        if (rawQ.length > 0) {
            const pattern = `%${escapeLikePattern(rawQ)}%`;
            query = query.or(
                `custno.ilike.${pattern},custname.ilike.${pattern},address.ilike.${pattern}`
            );
        }

        const { data, error, count } = await query
            .order('custname', { ascending: true })
            .order('custno', { ascending: true })
            .range(from, to);

        if (error) throw error;

        const totalCount = count ?? 0;
        const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / pageSize);

        return res.status(200).json({
            customers: (data || []).map((row) => ({
                ...row,
                is_deleted: useActiveView ? false : Boolean(row.is_deleted)
            })),
            pagination: {
                page,
                pageSize,
                totalCount,
                totalPages
            }
        });
    } catch (err) {
        console.error('Error fetching customers:', err.message);
        return res.status(500).json({ error: 'Failed to load customer records: ' + err.message });
    }
});

router.post('/customers', requireAuth, requireModuleRight('customer', 'add-customer'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const custno = typeof req.body.custno === 'string' ? req.body.custno.trim() : '';
    const custname = typeof req.body.custname === 'string' ? req.body.custname.trim() : '';
    const address = typeof req.body.address === 'string' ? req.body.address.trim() : '';
    const payterm = typeof req.body.payterm === 'string' ? req.body.payterm.trim() : '';

    const fields = {};
    if (!custno) fields.custno = 'Customer number is required.';
    else if (custno.length > 20) fields.custno = 'Customer number must be 20 characters or fewer.';

    if (!custname) fields.custname = 'Customer name is required.';
    else if (custname.length > 120) fields.custname = 'Customer name must be 120 characters or fewer.';

    if (!address) fields.address = 'Address is required.';
    else if (address.length > 255) fields.address = 'Address must be 255 characters or fewer.';

    if (!payterm || !ALLOWED_PAY_TERMS.has(payterm)) {
        fields.payterm = 'Select a valid payment term.';
    }

    if (Object.keys(fields).length > 0) {
        return res.status(400).json({ error: 'Validation failed.', fields });
    }

    try {
        const { error } = await supabase.rpc('rpc_create_customer', {
            p_actor_user_id: actorUserId,
            p_custno: custno,
            p_custname: custname,
            p_address: address,
            p_payterm: payterm
        });

        if (error) throw error;

        return res.status(201).json({ success: true, message: 'Customer created successfully.' });
    } catch (err) {
        if (err?.code === '23505') {
            return res.status(409).json({ error: 'Error: customer already exists' });
        }
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error creating customer:', err.message);
        return res.status(500).json({ error: 'Failed to create customer: ' + err.message });
    }
});

router.put('/customers/:custno', requireAuth, requireModuleRight('customer', 'edit-customer'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const custno = typeof req.params.custno === 'string' ? req.params.custno.trim() : '';
    const custname = typeof req.body.custname === 'string' ? req.body.custname.trim() : '';
    const address = typeof req.body.address === 'string' ? req.body.address.trim() : '';
    const payterm = typeof req.body.payterm === 'string' ? req.body.payterm.trim() : '';

    const fields = {};
    if (!custno) fields.custno = 'Customer number is required.';
    if (!custname) fields.custname = 'Customer name is required.';
    else if (custname.length > 120) fields.custname = 'Customer name must be 120 characters or fewer.';

    if (!address) fields.address = 'Address is required.';
    else if (address.length > 255) fields.address = 'Address must be 255 characters or fewer.';

    if (!payterm || !ALLOWED_PAY_TERMS.has(payterm)) {
        fields.payterm = 'Select a valid payment term.';
    }

    if (Object.keys(fields).length > 0) {
        return res.status(400).json({ error: 'Validation failed.', fields });
    }

    try {
        const { error } = await supabase.rpc('rpc_update_customer', {
            p_actor_user_id: actorUserId,
            p_custno: custno,
            p_custname: custname,
            p_address: address,
            p_payterm: payterm
        });

        if (error) throw error;

        return res.status(200).json({ success: true, message: 'Customer updated successfully.' });
    } catch (err) {
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error updating customer:', err.message);
        return res.status(500).json({ error: 'Failed to update customer: ' + err.message });
    }
});

const findBlockingCustomerRecords = async (custno) => {
    const blockers = [];

    const { data: salesRows, error: salesError } = await supabase
        .from('sales')
        .select('transno, salesdate, is_deleted')
        .eq('custno', custno)
        .eq('is_deleted', false)
        .limit(10);

    if (salesError) throw salesError;

    if (salesRows && salesRows.length > 0) {
        blockers.push({
            type: 'sales',
            count: salesRows.length,
            sampleIds: salesRows.map(row => row.transno),
            reason: `Customer has ${salesRows.length} active sale transaction(s) (${salesRows.map(r => r.transno).join(', ')}).`
        });
    }

    return blockers;
};

// Soft-delete customer (NEVER physical DELETE; trigger logs UPDATE via rpc_soft_delete_customer)
router.delete(
    '/customers/:custno',
    requireAuth,
    requireModuleRight('customer', 'delete-customer'),
    async (req, res) => {
        const actorUserId = getActorUserId(req);
        if (!actorUserId) {
            return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
        }

        const custno = typeof req.params.custno === 'string' ? req.params.custno.trim() : '';
        if (!custno) {
            return res.status(400).json({ error: 'Customer number is required.' });
        }

        try {
            const blockers = await findBlockingCustomerRecords(custno);
            if (blockers.length > 0) {
                return res.status(409).json({
                    error: `Cannot archive customer ${custno}: ${blockers.map(b => b.reason).join(' ')}`,
                    blockers
                });
            }

            const { data: updated, error } = await supabase.rpc('rpc_soft_delete_customer', {
                p_actor_user_id: actorUserId,
                p_custno: custno
            });

            if (error) throw error;

            return res.status(200).json({
                success: true,
                message: 'Customer archived successfully.',
                customer: updated
            });
        } catch (err) {
            const mapped = mapRpcErrorToHttp(err);
            if (mapped) return res.status(mapped.status).json({ error: mapped.message });

            console.error('Error soft-deleting customer:', err.message);
            return res.status(500).json({ error: 'Failed to archive customer: ' + err.message });
        }
    }
);

// Restore archived customer (sets deleted_at = NULL and is_deleted = false via rpc_restore_customer)
router.patch(
    '/customers/:custno/restore',
    requireAuth,
    requireModuleRight('customer', 'restore-customer'),
    async (req, res) => {
        const actorUserId = getActorUserId(req);
        if (!actorUserId) {
            return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
        }

        const custno = typeof req.params.custno === 'string' ? req.params.custno.trim() : '';
        if (!custno) {
            return res.status(400).json({ error: 'Customer number is required.' });
        }

        try {
            const { data: restored, error } = await supabase.rpc('rpc_restore_customer', {
                p_actor_user_id: actorUserId,
                p_custno: custno
            });

            if (error) throw error;

            return res.status(200).json({
                success: true,
                message: 'Customer restored successfully.',
                customer: restored
            });
        } catch (err) {
            const mapped = mapRpcErrorToHttp(err);
            if (mapped) return res.status(mapped.status).json({ error: mapped.message });

            console.error('Error restoring customer:', err.message);
            return res.status(500).json({ error: 'Failed to restore customer: ' + err.message });
        }
    }
);

router.patch('/customers/:custno/status', requireAuth, requireModuleRight('customer', 'edit-customer'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const { custno } = req.params;
    const { is_blocked } = req.body;

    try {
        const { error } = await supabase.rpc('rpc_set_customer_status', {
            p_actor_user_id: actorUserId,
            p_custno: String(custno).trim(),
            p_is_blocked: !!is_blocked
        });

        if (error) throw error;

        res.status(200).json({ success: true, message: 'Customer status updated.' });
    } catch (err) {
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error updating status:', err.message);
        res.status(500).json({ error: 'Failed to update status: ' + err.message });
    }
});

// ---------------------------------------------------------
// PRODUCT MANAGEMENT & PRICE HISTORY ROUTES (Transaction-Scoped Audit RPCs)
// ---------------------------------------------------------
const ALLOWED_UNITS = ['ea', 'pc'];
const POS_DECIMAL_REGEX = /^(?:\d+(?:\.\d{1,4})?|\.\d{1,4})$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseValidUnit(rawUnit) {
    if (typeof rawUnit !== 'string') return null;
    const cleaned = rawUnit.trim().toLowerCase();
    return ALLOWED_UNITS.includes(cleaned) ? cleaned : null;
}

function normalizePositiveDecimal(raw) {
    if (raw === null || raw === undefined || typeof raw === 'boolean') return null;
    const str = String(raw).trim();
    if (!POS_DECIMAL_REGEX.test(str)) return null;

    const [whole = '0', frac = ''] = str.split('.');
    const scaled = BigInt(whole || '0') * 10000n + BigInt(frac.padEnd(4, '0'));
    if (scaled <= 0n) return null;

    return str.startsWith('.') ? `0${str}` : str;
}

function formatDecimalStr(val) {
    if (val === null || val === undefined || val === '') return null;
    const str = String(val).trim();
    if (!/^\d+(\.\d+)?$/.test(str)) return null;
    const [whole, frac = ''] = str.split('.');
    return `${whole}.${frac.padEnd(2, '0').slice(0, 2)}`;
}

function normalizeIsoDate(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!ISO_DATE_REGEX.test(trimmed)) return null;
    const check = new Date(`${trimmed}T00:00:00Z`);
    if (Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== trimmed) {
        return null;
    }
    return trimmed;
}

async function getActiveProductOrError(prodcode) {
    const { data, error } = await supabase
        .from('product')
        .select('prodcode, description, unit, is_deleted')
        .eq('prodcode', prodcode)
        .maybeSingle();

    if (error) throw error;
    if (!data) {
        return { ok: false, status: 404, error: `Product "${prodcode}" not found.` };
    }
    if (data.is_deleted) {
        return { ok: false, status: 409, error: `Product "${prodcode}" is archived.` };
    }
    return { ok: true, product: data };
}

// GET /api/admin/products & /api/admin/product
router.get(
    ['/products', '/product'],
    requireAuth,
    requireAnyRight('product'),
    async (req, res) => {
        const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
        const unit = typeof req.query.unit === 'string' ? req.query.unit.trim() : '';
        const status = String(req.query.status || 'all').toLowerCase();
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 25));
        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;
        const today = TODAY_ISO();

        try {
            let query = supabase
                .from('product')
                .select('prodcode, description, unit, is_deleted', { count: 'exact' });

            if (status === 'inactive' || status === 'deleted' || status === 'archived') {
                query = query.eq('is_deleted', true);
            } else if (status === 'active') {
                query = query.eq('is_deleted', false);
            }

            if (q) {
                const escaped = q.replace(/[%_,]/g, '');
                query = query.or(`prodcode.ilike.%${escaped}%,description.ilike.%${escaped}%`);
            }

            if (unit && unit.toLowerCase() !== 'all') {
                query = query.ilike('unit', unit);
            }

            const { data: products, error: prodError, count } = await query
                .order('prodcode', { ascending: true })
                .range(from, to);

            if (prodError) throw prodError;

            const totalCount = count ?? 0;
            const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

            if (!products || products.length === 0) {
                return res.status(200).json({
                    products: [],
                    today,
                    pagination: {
                        page,
                        pageSize,
                        totalCount,
                        totalPages,
                        hasNextPage: page < totalPages,
                        hasPrevPage: page > 1
                    }
                });
            }

            const prodCodes = products.map(p => p.prodcode);
            const { data: priceRows, error: priceError } = await supabase
                .from('pricehist')
                .select('prodcode, unitprice, effdate, is_deleted')
                .in('prodcode', prodCodes)
                .eq('is_deleted', false)
                .lte('effdate', today);

            if (priceError) throw priceError;

            const activePriceByProd = new Map();
            for (const row of priceRows || []) {
                const current = activePriceByProd.get(row.prodcode);
                if (!current || String(row.effdate) > String(current.effdate)) {
                    activePriceByProd.set(row.prodcode, row);
                }
            }

            const enriched = products.map(p => {
                const activePriceRow = activePriceByProd.get(p.prodcode);
                const formattedPrice = formatDecimalStr(activePriceRow?.unitprice);
                const isArchived = Boolean(p.is_deleted);

                return {
                    ...p,
                    status: isArchived ? 'Inactive' : 'Active',
                    unitprice: formattedPrice,
                    active_price: formattedPrice,
                    active_effdate: activePriceRow?.effdate || null,
                    price_label: formattedPrice ?? 'No active price'
                };
            });

            return res.status(200).json({
                products: enriched,
                today,
                pagination: {
                    page,
                    pageSize,
                    totalCount,
                    totalPages,
                    hasNextPage: page < totalPages,
                    hasPrevPage: page > 1
                }
            });
        } catch (err) {
            console.error('Error loading product catalog:', err.message);
            return res.status(500).json({ error: 'Failed to load products: ' + err.message });
        }
    }
);

// POST /api/admin/product (Atomic product + initial pricehist insert in single transaction)
router.post('/product', requireAuth, requireModuleRight('product', 'add-product'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const cleanCode = typeof req.body.prodcode === 'string' ? req.body.prodcode.trim() : '';
    const cleanDesc = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    const validUnit = parseValidUnit(req.body.unit);
    const decimalPrice = normalizePositiveDecimal(req.body.unitprice);
    const effectiveDate = req.body.effdate ? normalizeIsoDate(req.body.effdate) : TODAY_ISO();

    if (!cleanCode || !cleanDesc || !validUnit || !decimalPrice) {
        return res.status(400).json({
            error: `Product code, description, valid unit (${ALLOWED_UNITS.join(', ')}), and a positive price (> 0) are required.`
        });
    }
    if (!effectiveDate) {
        return res.status(400).json({ error: 'Effective date must be a valid YYYY-MM-DD date.' });
    }

    try {
        const { error } = await supabase.rpc('rpc_create_product', {
            p_actor_user_id: actorUserId,
            p_prodcode: cleanCode,
            p_description: cleanDesc,
            p_unit: validUnit,
            p_unitprice: decimalPrice,
            p_effdate: effectiveDate
        });

        if (error) throw error;

        return res.status(201).json({ success: true, message: 'Product created successfully.' });
    } catch (err) {
        if (err?.code === '23505') {
            return res.status(409).json({ error: `Product code "${cleanCode}" already exists.` });
        }
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error creating product:', err.message);
        return res.status(500).json({ error: 'Failed to create product: ' + err.message });
    }
});

// PUT /api/admin/product/:prodcode
router.put('/product/:prodcode', requireAuth, requireModuleRight('product', 'edit-product'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const cleanCode = typeof req.params.prodcode === 'string' ? req.params.prodcode.trim() : '';
    const cleanDesc = typeof req.body.description === 'string' ? req.body.description.trim() : '';
    const validUnit = parseValidUnit(req.body.unit);
    const hasPriceInput = req.body.unitprice !== undefined && String(req.body.unitprice).trim() !== '';

    if (!cleanCode || !cleanDesc || !validUnit) {
        return res.status(400).json({
            error: `Description and a valid unit (${ALLOWED_UNITS.join(', ')}) are required.`
        });
    }

    let decimalPrice = null;
    let effectiveDate = null;

    if (hasPriceInput) {
        if (req.session.roleId !== 1 && req.session.roleId !== 2) {
            const { data: priceRight, error: rightErr } = await supabase
                .from('user_rights')
                .select('action_key')
                .eq('user_id', actorUserId)
                .eq('module_name', 'product')
                .in('action_key', ['add-price', 'edit-price'])
                .eq('is_allowed', true)
                .eq('is_deleted', false)
                .limit(1);

            if (rightErr) {
                return res.status(500).json({ error: 'Unable to verify price permission.' });
            }
            if (!priceRight || priceRight.length === 0) {
                return res.status(403).json({
                    error: 'Forbidden: You do not have permission (add-price) to modify product prices.'
                });
            }
        }

        decimalPrice = normalizePositiveDecimal(req.body.unitprice);
        if (!decimalPrice) {
            return res.status(400).json({ error: 'Unit price must be a positive decimal amount (> 0).' });
        }
        effectiveDate = req.body.effdate ? normalizeIsoDate(req.body.effdate) : TODAY_ISO();
        if (!effectiveDate) {
            return res.status(400).json({ error: 'Effective date must be a valid YYYY-MM-DD date.' });
        }
    }

    try {
        const { error } = await supabase.rpc('rpc_update_product', {
            p_actor_user_id: actorUserId,
            p_prodcode: cleanCode,
            p_description: cleanDesc,
            p_unit: validUnit,
            p_unitprice: decimalPrice,
            p_effdate: effectiveDate
        });

        if (error) throw error;

        return res.status(200).json({ success: true, message: 'Product updated successfully.' });
    } catch (err) {
        if (err?.code === '23505') {
            return res.status(409).json({
                error: `Conflict: A price entry for ${cleanCode} on ${effectiveDate} already exists.`
            });
        }
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error updating product:', err.message);
        return res.status(500).json({ error: 'Failed to update product: ' + err.message });
    }
});

// DELETE /api/admin/product/:prodcode (Soft-delete via rpc_soft_delete_product)
router.delete('/product/:prodcode', requireAuth, requireModuleRight('product', 'delete-product'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const prodcode = typeof req.params.prodcode === 'string' ? req.params.prodcode.trim() : '';
    if (!prodcode) {
        return res.status(400).json({ error: 'Product code is required.' });
    }

    try {
        const { count: salesCount, error: salesError } = await supabase
            .from('salesdetail')
            .select('*', { count: 'exact', head: true })
            .eq('prodcode', prodcode)
            .eq('is_deleted', false);

        if (salesError && salesError.code !== '42P01') throw salesError;

        if ((salesCount || 0) > 0) {
            return res.status(409).json({
                error: `[409 CONFLICT] ACTIVE_CHILDREN_EXIST: Cannot soft-delete product "${prodcode}" due to ${salesCount} active salesdetail record(s).`
            });
        }

        const { error } = await supabase.rpc('rpc_soft_delete_product', {
            p_actor_user_id: actorUserId,
            p_prodcode: prodcode
        });

        if (error) throw error;

        return res.status(200).json({ success: true, message: 'Product deleted successfully.' });
    } catch (err) {
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error deleting product:', err.message);
        return res.status(500).json({ error: 'Failed to delete product: ' + err.message });
    }
});

// PATCH /api/admin/product/:prodcode/restore (Restore via rpc_restore_product)
router.patch(
    '/product/:prodcode/restore',
    requireAuth,
    requireOneOfRights('product', ['restore-product', 'edit-product']),
    async (req, res) => {
        const actorUserId = getActorUserId(req);
        if (!actorUserId) {
            return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
        }

        const prodcode = typeof req.params.prodcode === 'string' ? req.params.prodcode.trim() : '';
        if (!prodcode) {
            return res.status(400).json({ error: 'Product code is required.' });
        }

        try {
            const { data: restored, error } = await supabase.rpc('rpc_restore_product', {
                p_actor_user_id: actorUserId,
                p_prodcode: prodcode
            });

            if (error) throw error;

            return res.status(200).json({
                success: true,
                message: `Product "${prodcode}" restored to active status.`,
                product: restored
            });
        } catch (err) {
            const mapped = mapRpcErrorToHttp(err);
            if (mapped) return res.status(mapped.status).json({ error: mapped.message });

            console.error('Error restoring product:', err.message);
            return res.status(500).json({ error: 'Failed to restore product: ' + err.message });
        }
    }
);

// GET /api/admin/product/:prodcode/prices
router.get('/product/:prodcode/prices', requireAuth, requireAnyRight('product'), async (req, res) => {
    const prodcode = typeof req.params.prodcode === 'string' ? req.params.prodcode.trim() : '';
    if (!prodcode) {
        return res.status(400).json({ error: 'Product code is required.' });
    }

    try {
        const { data: product, error: prodError } = await supabase
            .from('product')
            .select('prodcode, description, unit, is_deleted')
            .eq('prodcode', prodcode)
            .maybeSingle();

        if (prodError) throw prodError;
        if (!product) {
            return res.status(404).json({ error: `Product "${prodcode}" not found.` });
        }

        const { data: rows, error: priceError } = await supabase
            .from('pricehist')
            .select('prodcode, unitprice, effdate, is_deleted')
            .eq('prodcode', prodcode)
            .eq('is_deleted', false)
            .order('effdate', { ascending: false });

        if (priceError) throw priceError;

        const today = TODAY_ISO();
        const activeRow = (rows || []).find(r => String(r.effdate) <= today);
        const activeEffdate = activeRow ? String(activeRow.effdate) : null;

        const prices = (rows || []).map(row => {
            const eff = String(row.effdate);
            let status = 'Superseded';
            if (eff > today) {
                status = 'Scheduled';
            } else if (eff === activeEffdate) {
                status = 'Active';
            }
            return {
                prodcode: row.prodcode,
                effdate: eff,
                unitprice: formatDecimalStr(row.unitprice) ?? String(row.unitprice),
                status
            };
        });

        return res.status(200).json({
            product,
            today,
            prices
        });
    } catch (err) {
        console.error('Error loading price history:', err.message);
        return res.status(500).json({ error: 'Failed to load price history: ' + err.message });
    }
});

// POST /api/admin/product/:prodcode/prices
router.post('/product/:prodcode/prices', requireAuth, requireModuleRight('product', 'add-price'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const prodcode = typeof req.params.prodcode === 'string' ? req.params.prodcode.trim() : '';
    const unitprice = normalizePositiveDecimal(req.body.unitprice);
    const effdate = normalizeIsoDate(req.body.effdate);

    if (!prodcode) {
        return res.status(400).json({ error: 'Product code is required.' });
    }
    if (!unitprice) {
        return res.status(400).json({ error: 'Price must be a valid decimal greater than 0.' });
    }
    if (!effdate) {
        return res.status(400).json({ error: 'Effective date must be a valid YYYY-MM-DD date.' });
    }

    try {
        const prodCheck = await getActiveProductOrError(prodcode);
        if (!prodCheck.ok) {
            return res.status(prodCheck.status).json({ error: prodCheck.error });
        }

        const { data: existing, error: dupError } = await supabase
            .from('pricehist')
            .select('prodcode, effdate, unitprice, is_deleted')
            .eq('prodcode', prodcode)
            .eq('effdate', effdate)
            .maybeSingle();

        if (dupError) throw dupError;

        if (existing && existing.is_deleted === false) {
            return res.status(409).json({
                error: `A price entry for "${prodcode}" on effective date ${effdate} already exists.`
            });
        }

        if (existing && existing.is_deleted === true) {
            const { data: restored, error: restoreError } = await supabase
                .from('pricehist')
                .update({
                    unitprice,
                    is_deleted: false
                })
                .eq('prodcode', prodcode)
                .eq('effdate', effdate)
                .select('prodcode, unitprice, effdate, is_deleted')
                .single();

            if (restoreError) throw restoreError;

            return res.status(201).json({
                success: true,
                message: 'Price entry restored and updated successfully.',
                price: restored
            });
        }

        const { data: created, error: insertError } = await supabase
            .from('pricehist')
            .insert({
                prodcode,
                unitprice,
                effdate,
                is_deleted: false
            })
            .select('prodcode, unitprice, effdate, is_deleted')
            .single();

        if (insertError) throw insertError;

        return res.status(201).json({
            success: true,
            message: 'Price entry added successfully.',
            price: created
        });
    } catch (err) {
        if (err?.code === '23505') {
            return res.status(409).json({
                error: `A price entry for "${prodcode}" on effective date ${effdate} already exists.`
            });
        }
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error creating price entry:', err.message);
        return res.status(500).json({ error: 'Failed to create price entry: ' + err.message });
    }
});

// PUT /api/admin/product/:prodcode/prices/:effdate
router.put('/product/:prodcode/prices/:effdate', requireAuth, requireModuleRight('product', 'edit-price'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const prodcode = typeof req.params.prodcode === 'string' ? req.params.prodcode.trim() : '';
    const originalEffDate = normalizeIsoDate(req.params.effdate);
    const nextEffDate = req.body.effdate !== undefined ? normalizeIsoDate(req.body.effdate) : originalEffDate;
    const unitprice = normalizePositiveDecimal(req.body.unitprice);

    if (!prodcode || !originalEffDate || !nextEffDate) {
        return res.status(400).json({ error: 'Product code and valid YYYY-MM-DD effective date are required.' });
    }
    if (!unitprice) {
        return res.status(400).json({ error: 'Price must be a valid decimal greater than 0.' });
    }

    try {
        const { data: updated, error } = await supabase.rpc('rpc_update_price_entry', {
            p_actor_user_id: actorUserId,
            p_prodcode: prodcode,
            p_original_effdate: originalEffDate,
            p_next_effdate: nextEffDate,
            p_unitprice: unitprice
        });

        if (error) throw error;

        return res.status(200).json({
            success: true,
            message: 'Price entry updated successfully.',
            price: updated
        });
    } catch (err) {
        if (err?.code === '23505') {
            return res.status(409).json({
                error: `A price entry for "${prodcode}" on effective date ${nextEffDate} already exists.`
            });
        }
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error updating price entry:', err.message);
        return res.status(500).json({ error: 'Failed to update price entry: ' + err.message });
    }
});

// DELETE /api/admin/product/:prodcode/prices/:effdate
router.delete('/product/:prodcode/prices/:effdate', requireAuth, requireModuleRight('product', 'delete-price'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const prodcode = typeof req.params.prodcode === 'string' ? req.params.prodcode.trim() : '';
    const effdate = normalizeIsoDate(req.params.effdate);

    if (!prodcode || !effdate) {
        return res.status(400).json({ error: 'Product code and valid YYYY-MM-DD effective date are required.' });
    }

    try {
        const { error } = await supabase.rpc('rpc_soft_delete_price_entry', {
            p_actor_user_id: actorUserId,
            p_prodcode: prodcode,
            p_effdate: effdate
        });

        if (error) throw error;

        return res.status(200).json({
            success: true,
            message: `Price entry for ${effdate} deleted.`
        });
    } catch (err) {
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error deleting price entry:', err.message);
        return res.status(500).json({ error: 'Failed to delete price entry: ' + err.message });
    }
});

// ---------------------------------------------------------
// HUMAN RESOURCES ROUTES (Direct `employee` Table)
// ---------------------------------------------------------

const MAX_EMPLOYEE_PAGE_SIZE = 500;
const DEFAULT_EMPLOYEE_PAGE_SIZE = 500;
const ALLOWED_GENDERS = new Set(['M', 'F']);

function normalizeEmpNo(val) {
    return String(val ?? '').trim().toUpperCase();
}

function normalizeDeptCode(val) {
    return String(val ?? '').trim().toUpperCase();
}

function normalizeEmpName(val) {
    return String(val ?? '').trim().replace(/\s+/g, ' ');
}

function parseEmployeeNames(body) {
    let firstname = normalizeEmpName(body.firstname ?? body.first_name);
    let lastname = normalizeEmpName(body.lastname ?? body.last_name);

    if ((!firstname || !lastname) && body.empname) {
        const parts = normalizeEmpName(body.empname).split(' ');
        if (parts.length >= 2) {
            firstname = firstname || parts[0];
            lastname = lastname || parts.slice(1).join(' ');
        }
    }
    return { firstname, lastname };
}

function normalizeGender(val) {
    if (val === undefined || val === null || String(val).trim() === '') return null;
    const cleaned = String(val).trim().toUpperCase();
    return ALLOWED_GENDERS.has(cleaned) ? cleaned : null;
}

async function getEmployeeActionRights(req) {
    const roleId = Number(req.session?.roleId || 0);
    if (roleId === 1 || roleId === 2) {
        return {
            canViewJobHistory: true,
            canEditEmployee: true,
            canDeleteEmployee: true,
            canRestoreEmployee: true,
            canViewSalary: true
        };
    }

    const actorUserId = req.session?.userId ?? req.session?.user_id ?? req.user?.id ?? null;
    if (!actorUserId) {
        return {
            canViewJobHistory: false,
            canEditEmployee: false,
            canDeleteEmployee: false,
            canRestoreEmployee: false,
            canViewSalary: false
        };
    }

    try {
        const { data, error } = await supabase
            .from('user_rights')
            .select('action_key')
            .eq('user_id', actorUserId)
            .eq('module_name', 'human-resources')
            .in('action_key', ['view-job-history', 'edit-employee', 'delete-employee', 'restore-employee', 'view-salary'])
            .eq('is_allowed', true)
            .eq('is_deleted', false);

        if (error) {
            console.warn('Warning checking user_rights for employees:', error.message);
            return {
                canViewJobHistory: false,
                canEditEmployee: false,
                canDeleteEmployee: false,
                canRestoreEmployee: false,
                canViewSalary: false
            };
        }

        const granted = new Set((data || []).map(r => r.action_key));
        return {
            canViewJobHistory: granted.has('view-job-history'),
            canEditEmployee: granted.has('edit-employee'),
            canDeleteEmployee: granted.has('delete-employee'),
            canRestoreEmployee: granted.has('restore-employee') || granted.has('edit-employee'),
            canViewSalary: granted.has('view-salary')
        };
    } catch (err) {
        console.warn('Warning checking employee rights:', err.message);
        return {
            canViewJobHistory: false,
            canEditEmployee: false,
            canDeleteEmployee: false,
            canRestoreEmployee: false,
            canViewSalary: false
        };
    }
}

function buildEmployeeActions(isArchived, rights) {
    return {
        history: Boolean(rights.canViewJobHistory),
        edit: !isArchived && Boolean(rights.canEditEmployee),
        delete: !isArchived && Boolean(rights.canDeleteEmployee),
        restore: isArchived && Boolean(rights.canRestoreEmployee)
    };
}

function formatEmployeeStatus(row) {
    if (Boolean(row.is_deleted)) return 'Archived';
    if (row.sepdate) return 'Separated';
    return 'Active';
}

const findBlockingEmployeeRecords = async (empno) => {
    const blockers = [];

    const [salesRes, historyRes] = await Promise.all([
        supabase
            .from('sales')
            .select('transno, salesdate', { count: 'exact' })
            .eq('empno', empno)
            .or('is_deleted.eq.false,is_deleted.is.null')
            .limit(10),
        supabase
            .from('jobhistory')
            .select('effdate, jobcode', { count: 'exact' })
            .eq('empno', empno)
            .or('is_deleted.eq.false,is_deleted.is.null')
            .limit(10)
    ]);

    if (salesRes.error && salesRes.error.code !== '42P01') throw salesRes.error;
    if (historyRes.error && historyRes.error.code !== '42P01') throw historyRes.error;

    const salesCount = salesRes.count ?? (salesRes.data?.length || 0);
    if (salesCount > 0) {
        const sampleIds = (salesRes.data || []).map(r => r.transno);
        blockers.push({
            type: 'sales',
            label: 'Active Sales Transactions',
            count: salesCount,
            sampleIds,
            reason: `${salesCount} active sale transaction${salesCount === 1 ? '' : 's'} (${sampleIds.join(', ')})`
        });
    }

    const historyCount = historyRes.count ?? (historyRes.data?.length || 0);
    if (historyCount > 0) {
        const sampleIds = (historyRes.data || []).map(r => `${r.jobcode} (${r.effdate})`);
        blockers.push({
            type: 'jobhistory',
            label: 'Active Job History Records',
            count: historyCount,
            sampleIds,
            reason: `${historyCount} active job history record${historyCount === 1 ? '' : 's'} (${sampleIds.join(', ')})`
        });
    }

    return blockers;
};

// 1. View & search employees directly from `employee`
router.get('/employees', requireAuth, requireAnyRight('human-resources'), async (req, res) => {
    try {
        const search = String(req.query.search ?? req.query.q ?? '').trim();

        const rawDept = String(req.query.department ?? req.query.deptcode ?? '').trim();
        const rawJob = String(req.query.job ?? req.query.jobcode ?? '').trim();
        const deptFilter = rawDept && !['all', 'undefined', 'null'].includes(rawDept.toLowerCase())
            ? normalizeDeptCode(rawDept)
            : '';
        const jobFilter = rawJob && !['all', 'undefined', 'null'].includes(rawJob.toLowerCase())
            ? normalizeJobCode(rawJob)
            : '';

        const statusParam = String(req.query.status ?? 'active').trim().toLowerCase();

        const parsedPage = Number.parseInt(req.query.page, 10);
        const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

        const parsedPageSize = Number.parseInt(req.query.pageSize, 10);
        const pageSize = Number.isFinite(parsedPageSize) && parsedPageSize > 0
            ? Math.min(parsedPageSize, MAX_EMPLOYEE_PAGE_SIZE)
            : DEFAULT_EMPLOYEE_PAGE_SIZE;

        const rights = await getEmployeeActionRights(req);

        let query = supabase
            .from('employee')
            .select(
                'empno, firstname, lastname, gender, birthdate, hiredate, sepdate, deptcode, jobcode, is_deleted',
                { count: 'exact' }
            )
            .order('empno');

        if (statusParam === 'active') {
            query = query.or('is_deleted.eq.false,is_deleted.is.null').is('sepdate', null);
        } else if (statusParam === 'separated') {
            query = query.or('is_deleted.eq.false,is_deleted.is.null').not('sepdate', 'is', null);
        } else if (statusParam === 'directory') {
            query = query.or('is_deleted.eq.false,is_deleted.is.null');
        } else if (statusParam === 'archived' || statusParam === 'deleted') {
            query = query.eq('is_deleted', true);
        } else if (statusParam === 'inactive') {
            query = query.or('is_deleted.eq.true,sepdate.not.is.null');
        } else if (statusParam !== 'all') {
            query = query.or('is_deleted.eq.false,is_deleted.is.null');
        }

        if (search && !['undefined', 'null'].includes(search.toLowerCase())) {
            const escaped = escapeLikePattern(search);
            query = query.or(
                `empno.ilike.%${escaped}%,firstname.ilike.%${escaped}%,lastname.ilike.%${escaped}%`
            );
        }

        const [empRes, deptRes, jobRes] = await Promise.all([
            query,
            supabase.from('department').select('deptcode, deptname'),
            supabase.from('job').select('jobcode, jobdesc')
        ]);

        if (empRes.error) throw empRes.error;
        if (deptRes.error) throw deptRes.error;
        if (jobRes.error) throw jobRes.error;

        const deptMap = new Map((deptRes.data || []).map(d => [normalizeDeptCode(d.deptcode), d.deptname]));
        const jobMap = new Map((jobRes.data || []).map(j => [normalizeJobCode(j.jobcode), j.jobdesc]));

        const allRows = empRes.data || [];
        const latestAssignmentByEmp = new Map();
        const linkedUserByEmp = new Map();

        if (allRows.length > 0) {
            const empNos = allRows.map(r => r.empno);
            const [histRes, usersRes] = await Promise.all([
                supabase
                    .from('job_history')
                    .select('empno, deptcode, jobcode, salary, effdate')
                    .in('empno', empNos)
                    .order('effdate', { ascending: false }),
                supabase
                    .from('users')
                    .select('empno, username')
                    .in('empno', empNos)
            ]);

            if (!histRes.error && histRes.data) {
                for (const h of histRes.data) {
                    if (!latestAssignmentByEmp.has(h.empno)) {
                        latestAssignmentByEmp.set(h.empno, h);
                    }
                }
            }

            if (!usersRes.error && usersRes.data) {
                for (const u of usersRes.data) {
                    const key = String(u.empno || '').trim();
                    if (key && !linkedUserByEmp.has(key)) {
                        linkedUserByEmp.set(key, u.username);
                    }
                }
            }
        }

        let mappedEmployees = allRows.map(employee => {
            const fullName = `${employee.firstname || ''} ${employee.lastname || ''}`.trim();
            const isArchived = Boolean(employee.is_deleted);
            const latest = latestAssignmentByEmp.get(employee.empno) || {};
            const deptCode = employee.deptcode || latest.deptcode || null;
            const jobCode = employee.jobcode || latest.jobcode || null;
            const deptName = deptCode ? (deptMap.get(normalizeDeptCode(deptCode)) || null) : null;
            const jobTitle = jobCode ? (jobMap.get(normalizeJobCode(jobCode)) || null) : null;
            const linkedUsername = linkedUserByEmp.get(String(employee.empno || '').trim()) || null;

            const item = {
                empno: employee.empno,
                firstname: employee.firstname,
                lastname: employee.lastname,
                empname: fullName,
                deptcode: deptCode,
                deptname: deptName,
                department: deptName || deptCode || 'Unassigned',
                jobcode: jobCode,
                jobdesc: jobTitle,
                jobtitle: jobTitle,
                job_title: jobTitle || jobCode || 'Unassigned',
                linked_username: linkedUsername,
                gender: employee.gender,
                birthdate: employee.birthdate,
                hiredate: employee.hiredate,
                sepdate: employee.sepdate,
                is_deleted: isArchived,
                status: formatEmployeeStatus(employee),
                actions: buildEmployeeActions(isArchived, rights)
            };

            if (rights.canViewSalary) {
                item.salary = latest.salary ?? null;
            }

            return item;
        });

        if (deptFilter) {
            mappedEmployees = mappedEmployees.filter(
                e => normalizeDeptCode(e.deptcode) === deptFilter
            );
        }
        if (jobFilter) {
            mappedEmployees = mappedEmployees.filter(
                e => normalizeJobCode(e.jobcode) === jobFilter
            );
        }

        const totalCount = mappedEmployees.length;
        const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / pageSize);
        const from = (page - 1) * pageSize;
        const employees = mappedEmployees.slice(from, from + pageSize);

        res.json({
            employees,
            canViewSalary: rights.canViewSalary,
            pagination: {
                page,
                pageSize,
                totalCount,
                totalPages,
                hasNextPage: page < totalPages,
                hasPrevPage: page > 1
            }
        });
    } catch (err) {
        console.error('Error fetching employees:', err.message);
        res.status(500).json({ error: 'Failed to load employee records.' });
    }
});

// 2. Create employee (Transaction-scoped audit RPC)
router.post('/employees', requireAuth, requireEmployeeRight('add-employee'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const empno = normalizeEmpNo(req.body.empno ?? req.body.emp_no);
    const { firstname, lastname } = parseEmployeeNames(req.body);
    const jobcode = normalizeJobCode(req.body.jobcode ?? req.body.job_code);
    const deptcode = normalizeDeptCode(req.body.deptcode ?? req.body.dept_code);
    const gender = normalizeGender(req.body.gender);
    const birthdate = req.body.birthdate ? normalizeIsoDate(req.body.birthdate) : null;
    const hiredate = req.body.hiredate ? normalizeIsoDate(req.body.hiredate) : TODAY_ISO();

    if (!empno || !firstname || !lastname || !jobcode || !deptcode) {
        return res.status(400).json({ error: 'Employee number, name, job, and department are required.' });
    }
    if (req.body.gender && !gender) {
        return res.status(400).json({ error: 'Gender must be "M" or "F".' });
    }
    if (req.body.birthdate && !birthdate) {
        return res.status(400).json({ error: 'Birth date must be a valid YYYY-MM-DD date.' });
    }
    if (!hiredate) {
        return res.status(400).json({ error: 'Hire date must be a valid YYYY-MM-DD date.' });
    }

    try {
        const [deptRes, jobRes, existingRes, rights] = await Promise.all([
            supabase.from('department').select('deptcode, is_deleted').eq('deptcode', deptcode).maybeSingle(),
            supabase.from('job').select('jobcode, is_deleted').eq('jobcode', jobcode).maybeSingle(),
            supabase.from('employee').select('empno, firstname, lastname, is_deleted'),
            getEmployeeActionRights(req)
        ]);

        if (deptRes.error) throw deptRes.error;
        if (jobRes.error) throw jobRes.error;
        if (existingRes.error) throw existingRes.error;

        if (!deptRes.data || Boolean(deptRes.data.is_deleted)) {
            return res.status(400).json({ error: `Department "${deptcode}" does not exist or is archived.` });
        }
        if (!jobRes.data || Boolean(jobRes.data.is_deleted)) {
            return res.status(400).json({ error: `Job "${jobcode}" does not exist or is archived.` });
        }

        const activeRows = (existingRes.data || []).filter(e => !Boolean(e.is_deleted));
        const fullNameLower = `${firstname} ${lastname}`.toLowerCase();
        const duplicate = activeRows.find(
            e =>
                normalizeEmpNo(e.empno) === empno ||
                `${normalizeEmpName(e.firstname)} ${normalizeEmpName(e.lastname)}`.toLowerCase() === fullNameLower
        );

        if (duplicate) {
            const codeMatches = normalizeEmpNo(duplicate.empno) === empno;
            return res.status(409).json({
                error: codeMatches
                    ? `Employee number "${empno}" already exists.`
                    : `Employee "${firstname} ${lastname}" already exists.`
            });
        }

        const { data, error } = await supabase.rpc('rpc_create_employee', {
            p_actor_user_id: actorUserId,
            p_empno: empno,
            p_firstname: firstname,
            p_lastname: lastname,
            p_jobcode: jobcode,
            p_deptcode: deptcode,
            p_gender: gender,
            p_birthdate: birthdate,
            p_hiredate: hiredate
        });

        if (error) throw error;

        const fullName = `${data.firstname} ${data.lastname}`.trim();
        return res.status(201).json({
            success: true,
            employee: {
                ...data,
                empname: fullName,
                is_deleted: false,
                status: formatEmployeeStatus(data),
                actions: buildEmployeeActions(false, rights)
            },
            message: 'Employee created successfully.'
        });
    } catch (err) {
        if (err?.code === '23505') {
            return res.status(409).json({ error: 'Duplicate employee number or name.' });
        }
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error creating employee:', err.message);
        return res.status(500).json({ error: 'Failed to create employee record.' });
    }
});

// 3. Edit employee (Transaction-scoped audit RPC)
const handleUpdateEmployee = async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const targetEmpNo = normalizeEmpNo(req.params.empno);
    const empno = normalizeEmpNo(req.body.empno ?? req.body.emp_no ?? targetEmpNo);
    const { firstname, lastname } = parseEmployeeNames(req.body);
    const jobcode = normalizeJobCode(req.body.jobcode ?? req.body.job_code);
    const deptcode = normalizeDeptCode(req.body.deptcode ?? req.body.dept_code);

    if (!targetEmpNo || !empno || !firstname || !lastname || !jobcode || !deptcode) {
        return res.status(400).json({ error: 'Employee name, job, and department are required.' });
    }

    let gender = null;
    if (req.body.gender !== undefined && req.body.gender !== null && req.body.gender !== '') {
        gender = normalizeGender(req.body.gender);
        if (!gender) return res.status(400).json({ error: 'Gender must be "M" or "F".' });
    }

    let birthdate = null;
    if (req.body.birthdate !== undefined && req.body.birthdate !== null && req.body.birthdate !== '') {
        birthdate = normalizeIsoDate(req.body.birthdate);
        if (!birthdate) return res.status(400).json({ error: 'Birth date must be a valid YYYY-MM-DD date.' });
    }

    let hiredate = null;
    if (req.body.hiredate !== undefined && req.body.hiredate !== null && req.body.hiredate !== '') {
        hiredate = normalizeIsoDate(req.body.hiredate);
        if (!hiredate) return res.status(400).json({ error: 'Hire date must be a valid YYYY-MM-DD date.' });
    }

    const hasSepDateField = req.body.sepdate !== undefined || req.body.separation_date !== undefined;
    let nextSepDate = null;
    if (hasSepDateField) {
        const rawSepDate = req.body.sepdate !== undefined ? req.body.sepdate : req.body.separation_date;
        if (rawSepDate !== null && rawSepDate !== '') {
            nextSepDate = normalizeIsoDate(rawSepDate);
            if (!nextSepDate) {
                return res.status(400).json({ error: 'Separation date must be a valid YYYY-MM-DD date.' });
            }
        }
    }

    try {
        const [deptRes, jobRes, activeEmpsRes, rights] = await Promise.all([
            supabase.from('department').select('deptcode, is_deleted').eq('deptcode', deptcode).maybeSingle(),
            supabase.from('job').select('jobcode, is_deleted').eq('jobcode', jobcode).maybeSingle(),
            supabase.from('employee').select('empno, firstname, lastname, hiredate, sepdate, is_deleted').or('is_deleted.eq.false,is_deleted.is.null'),
            getEmployeeActionRights(req)
        ]);

        if (deptRes.error) throw deptRes.error;
        if (jobRes.error) throw jobRes.error;
        if (activeEmpsRes.error) throw activeEmpsRes.error;

        if (!deptRes.data || Boolean(deptRes.data.is_deleted)) {
            return res.status(400).json({ error: `Department "${deptcode}" does not exist or is archived.` });
        }
        if (!jobRes.data || Boolean(jobRes.data.is_deleted)) {
            return res.status(400).json({ error: `Job "${jobcode}" does not exist or is archived.` });
        }

        const activeRows = activeEmpsRes.data || [];
        const current = activeRows.find(e => normalizeEmpNo(e.empno) === targetEmpNo);
        if (!current) {
            return res.status(404).json({ error: 'Employee not found.' });
        }

        const effectiveHireDate = hiredate ?? current.hiredate;
        const effectiveSepDate = hasSepDateField ? nextSepDate : current.sepdate;

        if (effectiveSepDate && effectiveHireDate && effectiveSepDate < effectiveHireDate) {
            return res.status(400).json({
                error: `Separation date (${effectiveSepDate}) cannot be earlier than hire date (${effectiveHireDate}).`
            });
        }

        const fullNameLower = `${firstname} ${lastname}`.toLowerCase();
        const duplicate = activeRows.find(e => {
            const rowNo = normalizeEmpNo(e.empno);
            if (rowNo === targetEmpNo) return false;
            return (
                rowNo === empno ||
                `${normalizeEmpName(e.firstname)} ${normalizeEmpName(e.lastname)}`.toLowerCase() === fullNameLower
            );
        });

        if (duplicate) {
            const codeMatches = normalizeEmpNo(duplicate.empno) === empno;
            return res.status(409).json({
                error: codeMatches
                    ? `Employee number "${empno}" already exists.`
                    : `Employee "${firstname} ${lastname}" already exists.`
            });
        }

        const { data: finalData, error } = await supabase.rpc('rpc_update_employee', {
            p_actor_user_id: actorUserId,
            p_target_empno: current.empno,
            p_empno: empno,
            p_firstname: firstname,
            p_lastname: lastname,
            p_jobcode: jobcode,
            p_deptcode: deptcode,
            p_gender: gender,
            p_birthdate: birthdate,
            p_hiredate: hiredate,
            p_update_sepdate: hasSepDateField,
            p_sepdate: nextSepDate
        });

        if (error) throw error;

        const fullName = `${finalData.firstname} ${finalData.lastname}`.trim();
        const isArchived = Boolean(finalData.is_deleted);
        return res.json({
            success: true,
            employee: {
                ...finalData,
                empname: fullName,
                is_deleted: isArchived,
                status: formatEmployeeStatus(finalData),
                actions: buildEmployeeActions(isArchived, rights)
            },
            message: 'Employee updated successfully.'
        });
    } catch (err) {
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error updating employee:', err.message);
        return res.status(500).json({ error: 'Failed to update employee record.' });
    }
};

router.put('/employees/:empno', requireAuth, requireEmployeeRight('edit-employee'), handleUpdateEmployee);
router.patch('/employees/:empno', requireAuth, requireEmployeeRight('edit-employee'), handleUpdateEmployee);

// 3b. Record or clear employee separation date
router.patch('/employees/:empno/separation', requireAuth, requireEmployeeRight('edit-employee'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const targetEmpNo = normalizeEmpNo(req.params.empno);
    if (!targetEmpNo) {
        return res.status(400).json({ error: 'Employee number is required.' });
    }

    const rawSepDate = req.body.sepdate !== undefined ? req.body.sepdate : req.body.separation_date;
    let parsedSepDate = null;

    if (rawSepDate !== null && rawSepDate !== undefined && String(rawSepDate).trim() !== '') {
        parsedSepDate = normalizeIsoDate(rawSepDate);
        if (!parsedSepDate) {
            return res.status(400).json({
                error: 'Separation date must be a valid YYYY-MM-DD date.',
                fields: { sepdate: 'Enter a valid YYYY-MM-DD date.' }
            });
        }
    }

    try {
        const { data: empRow, error: fetchErr } = await supabase
            .from('employee')
            .select('empno, hiredate, sepdate, is_deleted')
            .eq('empno', targetEmpNo)
            .maybeSingle();

        if (fetchErr) throw fetchErr;
        if (!empRow || Boolean(empRow.is_deleted)) {
            return res.status(404).json({ error: 'Employee not found.' });
        }

        if (parsedSepDate && empRow.hiredate && parsedSepDate < empRow.hiredate) {
            return res.status(400).json({
                error: `Separation date (${parsedSepDate}) cannot be earlier than hire date (${empRow.hiredate}).`,
                fields: {
                    sepdate: `Separation date must be on or after hire date (${empRow.hiredate}).`
                }
            });
        }

        const { data: updated, error: rpcErr } = await supabase.rpc('rpc_set_employee_separation', {
            p_actor_user_id: actorUserId,
            p_empno: empRow.empno,
            p_sepdate: parsedSepDate
        });

        if (rpcErr) throw rpcErr;

        const rights = await getEmployeeActionRights(req);
        const isArchived = Boolean(updated.is_deleted);

        return res.status(200).json({
            success: true,
            employee: {
                ...updated,
                empname: `${updated.firstname} ${updated.lastname}`.trim(),
                is_deleted: isArchived,
                status: formatEmployeeStatus(updated),
                actions: buildEmployeeActions(isArchived, rights)
            },
            message: parsedSepDate
                ? `Employee marked as Separated effective ${parsedSepDate}.`
                : 'Employee separation date cleared; status restored to Active.'
        });
    } catch (err) {
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error updating employee separation:', err.message);
        return res.status(500).json({ error: 'Failed to update employee separation date.' });
    }
});

// 4. Soft-delete employee (blocks if active dependent child records exist)
router.delete('/employees/:empno', requireAuth, requireEmployeeRight('delete-employee'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const targetEmpNo = normalizeEmpNo(req.params.empno);

    try {
        const { data: empRow, error: fetchErr } = await supabase
            .from('employee')
            .select('empno, firstname, lastname, is_deleted')
            .eq('empno', targetEmpNo)
            .maybeSingle();

        if (fetchErr) throw fetchErr;
        if (!empRow || Boolean(empRow.is_deleted)) {
            return res.status(404).json({ error: 'Employee not found.' });
        }

        const blockers = await findBlockingEmployeeRecords(empRow.empno);
        if (blockers.length > 0) {
            const fullName = `${empRow.firstname} ${empRow.lastname}`.trim();
            return res.status(409).json({
                code: 'ACTIVE_DEPENDENCIES_EXIST',
                error: `Cannot delete employee "${fullName}" (${empRow.empno}) because active dependent records exist: ${blockers.map(b => b.reason).join('; ')}.`,
                employee: { empno: empRow.empno, empname: fullName },
                blockers
            });
        }

        const { data, error } = await supabase.rpc('rpc_soft_delete_employee', {
            p_actor_user_id: actorUserId,
            p_empno: empRow.empno
        });

        if (error) throw error;

        const rights = await getEmployeeActionRights(req);
        res.json({
            success: true,
            employee: {
                ...data,
                empname: `${data.firstname} ${data.lastname}`.trim(),
                is_deleted: true,
                status: 'Archived',
                stamp: data.stamp ?? null,
                actions: buildEmployeeActions(true, rights)
            },
            message: 'Employee deleted successfully.'
        });
    } catch (err) {
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error deleting employee:', err.message);
        res.status(500).json({ error: 'Failed to delete employee record.' });
    }
});

// 5. Restore soft-deleted employee
router.patch(
    '/employees/:empno/restore',
    requireAuth,
    requireOneOfRights('human-resources', ['restore-employee', 'edit-employee']),
    async (req, res) => {
        const actorUserId = getActorUserId(req);
        if (!actorUserId) {
            return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
        }

        const targetEmpNo = normalizeEmpNo(req.params.empno);
        if (!targetEmpNo) {
            return res.status(400).json({ error: 'Employee number is required.' });
        }

        try {
            const { data: restored, error } = await supabase.rpc('rpc_restore_employee', {
                p_actor_user_id: actorUserId,
                p_empno: targetEmpNo
            });

            if (error) throw error;

            const rights = await getEmployeeActionRights(req);
            const restoredStatus = formatEmployeeStatus(restored);

            return res.status(200).json({
                success: true,
                employee: {
                    ...restored,
                    empname: `${restored.firstname} ${restored.lastname}`.trim(),
                    is_deleted: false,
                    status: restoredStatus,
                    stamp: restored.stamp ?? null,
                    actions: buildEmployeeActions(false, rights)
                },
                message: `Employee restored to ${restoredStatus} status.`
            });
        } catch (err) {
            const mapped = mapRpcErrorToHttp(err);
            if (mapped) return res.status(mapped.status).json({ error: mapped.message });

            console.error('Error restoring employee:', err.message);
            return res.status(500).json({ error: 'Failed to restore employee record.' });
        }
    }
);

// ---------------------------------------------------------
// EMPLOYEE JOB HISTORY ROUTES (Promotion / Transfer / Salary)
// ---------------------------------------------------------

const ALLOWED_JOB_CHANGE_TYPES = new Set(['Hire', 'Promotion', 'Transfer', 'Adjustment']);

function normalizeJobChangeType(val) {
    const raw = String(val ?? '').trim();
    const matched = [...ALLOWED_JOB_CHANGE_TYPES].find(
        t => t.toLowerCase() === raw.toLowerCase()
    );
    return matched || null;
}

async function getJobHistoryRights(req) {
    const roleId = Number(req.session?.roleId ?? req.session?.role_id ?? 0);
    if (roleId === 1 || roleId === 2 || Boolean(req.session?.isSuperAdmin)) {
        return {
            canView: true,
            canAdd: true,
            canEdit: true,
            canDelete: true,
            canViewSalary: true
        };
    }

    const userId = getActorUserId(req);
    if (!userId) {
        return {
            canView: false,
            canAdd: false,
            canEdit: false,
            canDelete: false,
            canViewSalary: false
        };
    }

    const { data, error } = await supabase
        .from('user_rights')
        .select('action_key')
        .eq('user_id', userId)
        .eq('module_name', 'human-resources')
        .in('action_key', [
            'view-job-history',
            'add-job-history',
            'edit-job-history',
            'delete-job-history',
            'view-salary'
        ])
        .eq('is_allowed', true)
        .eq('is_deleted', false);

    if (error) throw error;

    const granted = new Set((data || []).map(r => r.action_key));
    return {
        canView: granted.has('view-job-history'),
        canAdd: granted.has('add-job-history'),
        canEdit: granted.has('edit-job-history'),
        canDelete: granted.has('delete-job-history'),
        canViewSalary: granted.has('view-salary')
    };
}

function mapJobHistoryRpcError(err) {
    const code = String(err?.code || '');
    const msg = String(err?.message || 'Job history operation failed.');
    if (code === '42501' || /^FORBIDDEN_ARCHIVED:/i.test(msg)) {
        return {
            status: 403,
            message: msg.replace(/^FORBIDDEN_ARCHIVED:\s*/i, '').trim()
        };
    }
    if (code === '23505' || /^CONFLICT_DUPLICATE_DATE:/i.test(msg)) {
        return {
            status: 409,
            message: msg.replace(/^CONFLICT_DUPLICATE_DATE:\s*/i, '').trim()
        };
    }
    return mapRpcErrorToHttp(err);
}

// 1. GET /api/admin/employees/:empno/job-history
router.get(
    '/employees/:empno/job-history',
    requireAuth,
    requireEmployeeRight('view-job-history'),
    async (req, res) => {
        const empno = normalizeEmpNo(req.params.empno);
        if (!empno) {
            return res.status(400).json({ error: 'Employee number is required.' });
        }

        try {
            const [empRes, histRes, rights] = await Promise.all([
                supabase
                    .from('employee')
                    .select('empno, firstname, lastname, deptcode, jobcode, hiredate, sepdate, is_deleted')
                    .eq('empno', empno)
                    .maybeSingle(),
                supabase
                    .from('jobhistory')
                    .select('empno, jobcode, deptcode, effdate, salary, change_type, is_deleted, stamp')
                    .eq('empno', empno)
                    .or('is_deleted.eq.false,is_deleted.is.null')
                    .order('effdate', { ascending: false }),
                getJobHistoryRights(req)
            ]);

            if (empRes.error) throw empRes.error;
            if (histRes.error) throw histRes.error;

            if (!empRes.data) {
                return res.status(404).json({ error: `Employee "${empno}" not found.` });
            }

            const today = TODAY_ISO();
            const rows = histRes.data || [];
            const activeEntry = rows.find(r => String(r.effdate) <= today) || null;

            const records = rows.map(row => {
                const formattedSalary = formatDecimalStr(row.salary);
                const record = {
                    empno: row.empno,
                    jobcode: row.jobcode,
                    deptcode: row.deptcode,
                    effdate: String(row.effdate),
                    change_type: row.change_type || 'Hire',
                    is_active_role: activeEntry ? String(row.effdate) === String(activeEntry.effdate) : false,
                    salaryRedacted: !rights.canViewSalary
                };
                if (rights.canViewSalary) {
                    record.salary = formattedSalary;
                }
                return record;
            });

            const employeePayload = {
                ...empRes.data,
                is_deleted: Boolean(empRes.data.is_deleted),
                active_jobcode: activeEntry?.jobcode || empRes.data.jobcode || null,
                active_deptcode: activeEntry?.deptcode || empRes.data.deptcode || null
            };
            if (rights.canViewSalary) {
                employeePayload.active_salary = formatDecimalStr(activeEntry?.salary);
            }

            return res.status(200).json({
                employee: employeePayload,
                today,
                rights,
                canViewSalary: rights.canViewSalary,
                records
            });
        } catch (err) {
            console.error('Error loading employee job history:', err.message);
            return res.status(500).json({ error: 'Failed to load job history.' });
        }
    }
);

// 2. POST /api/admin/employees/:empno/job-history (Record Hire / Promotion / Transfer / Adjustment)
router.post(
    '/employees/:empno/job-history',
    requireAuth,
    requireEmployeeRight('add-job-history'),
    async (req, res) => {
        const actorUserId = getActorUserId(req);
        if (!actorUserId) {
            return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
        }

        const empno = normalizeEmpNo(req.params.empno);
        const deptcode = normalizeDeptCode(req.body.deptcode ?? req.body.dept_code);
        const jobcode = normalizeJobCode(req.body.jobcode ?? req.body.job_code);
        const effdate = normalizeIsoDate(req.body.effdate ?? req.body.effective_date);
        const changeType = normalizeJobChangeType(req.body.change_type ?? req.body.changeType);
        const salary = normalizePositiveDecimal(req.body.salary);

        if (!empno || !deptcode || !jobcode || !effdate || !changeType || !salary) {
            return res.status(400).json({
                error: 'Department, job, valid effective date (YYYY-MM-DD), change type (Hire/Promotion/Transfer/Adjustment), and salary (> 0) are required.'
            });
        }

        try {
            const { data, error } = await supabase.rpc('rpc_add_job_history', {
                p_actor_user_id: actorUserId,
                p_empno: empno,
                p_deptcode: deptcode,
                p_jobcode: jobcode,
                p_effdate: effdate,
                p_change_type: changeType,
                p_salary: salary
            });

            if (error) throw error;

            return res.status(201).json({
                success: true,
                message: 'Job history entry recorded.',
                entry: data?.entry || null,
                employee: data?.employee || null
            });
        } catch (err) {
            const mapped = mapJobHistoryRpcError(err);
            if (mapped) return res.status(mapped.status).json({ error: mapped.message });

            console.error('Error recording job history:', err.message);
            return res.status(500).json({ error: 'Failed to record job history entry.' });
        }
    }
);

// 3. PUT /api/admin/employees/:empno/job-history (Edit entry + recalculate active job/dept/salary)
router.put(
    '/employees/:empno/job-history',
    requireAuth,
    requireEmployeeRight('edit-job-history'),
    async (req, res) => {
        const actorUserId = getActorUserId(req);
        if (!actorUserId) {
            return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
        }

        const empno = normalizeEmpNo(req.params.empno);
        const origJobcode = normalizeJobCode(req.body.orig_jobcode ?? req.body.jobcode);
        const origEffdate = normalizeIsoDate(req.body.orig_effdate ?? req.body.effdate);
        const deptcode = normalizeDeptCode(req.body.deptcode ?? req.body.dept_code);
        const jobcode = normalizeJobCode(req.body.jobcode ?? req.body.job_code);
        const effdate = normalizeIsoDate(req.body.effdate ?? req.body.effective_date);
        const changeType = normalizeJobChangeType(req.body.change_type ?? req.body.changeType);
        const salary = normalizePositiveDecimal(req.body.salary);

        if (!empno || !origJobcode || !origEffdate || !deptcode || !jobcode || !effdate || !changeType || !salary) {
            return res.status(400).json({
                error: 'Original key, department, job, valid effective date, change type, and salary (> 0) are required.'
            });
        }

        try {
            const { data, error } = await supabase.rpc('rpc_update_job_history', {
                p_actor_user_id: actorUserId,
                p_empno: empno,
                p_orig_jobcode: origJobcode,
                p_orig_effdate: origEffdate,
                p_deptcode: deptcode,
                p_jobcode: jobcode,
                p_effdate: effdate,
                p_change_type: changeType,
                p_salary: salary
            });

            if (error) throw error;

            return res.status(200).json({
                success: true,
                message: 'Job history entry updated.',
                entry: data?.entry || null,
                employee: data?.employee || null
            });
        } catch (err) {
            const mapped = mapJobHistoryRpcError(err);
            if (mapped) return res.status(mapped.status).json({ error: mapped.message });

            console.error('Error updating job history:', err.message);
            return res.status(500).json({ error: 'Failed to update job history entry.' });
        }
    }
);

// 4. DELETE /api/admin/employees/:empno/job-history (Soft-delete entry + recalculate active job/dept/salary)
router.delete(
    '/employees/:empno/job-history',
    requireAuth,
    requireEmployeeRight('delete-job-history'),
    async (req, res) => {
        const actorUserId = getActorUserId(req);
        if (!actorUserId) {
            return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
        }

        const empno = normalizeEmpNo(req.params.empno);
        const jobcode = normalizeJobCode(req.body?.jobcode ?? req.query?.jobcode);
        const effdate = normalizeIsoDate(req.body?.effdate ?? req.query?.effdate);

        if (!empno || !jobcode || !effdate) {
            return res.status(400).json({
                error: 'Employee number, job code, and effective date (YYYY-MM-DD) are required.'
            });
        }

        try {
            const { data, error } = await supabase.rpc('rpc_delete_job_history', {
                p_actor_user_id: actorUserId,
                p_empno: empno,
                p_jobcode: jobcode,
                p_effdate: effdate
            });

            if (error) throw error;

            return res.status(200).json({
                success: true,
                message: 'Job history entry deleted.',
                deleted: data?.deleted || null,
                employee: data?.employee || null
            });
        } catch (err) {
            const mapped = mapJobHistoryRpcError(err);
            if (mapped) return res.status(mapped.status).json({ error: mapped.message });

            console.error('Error deleting job history:', err.message);
            return res.status(500).json({ error: 'Failed to delete job history entry.' });
        }
    }
);

// ---------------------------------------------------------
// JOB DEFINITION ROUTES (Columns: jobcode, jobdesc, is_deleted, [optional: grade/description])
// ---------------------------------------------------------

const JOB_LIMITS = {
    jobcode: 4,
    title: 20,
    description: 100
};

function normalizeJobCode(val) {
    return String(val ?? '').trim().toUpperCase();
}

function normalizeJobText(val) {
    return String(val ?? '').trim().replace(/\s+/g, ' ');
}

const requireJobRight = action => requireOneOfRights('human-resources', [action]);

// 1. List & search job definitions (excludes archived by default so dropdowns only get active jobs)
router.get('/jobs', requireAuth, requireAnyRight('human-resources'), async (req, res) => {
    try {
        const search = String(req.query.search || '').trim();
        const includeArchived = String(req.query.include_archived || '').toLowerCase() === 'true';

        let query = supabase
            .from('job')
            .select('*')
            .order('jobcode');

        if (!includeArchived) {
            query = query.or('is_deleted.eq.false,is_deleted.is.null');
        }

        if (search) {
            const escaped = search.replace(/[%_]/g, '\\$&');
            query = query.or(`jobcode.ilike.%${escaped}%,jobdesc.ilike.%${escaped}%`);
        }

        const { data, error } = await query;
        if (error) throw error;

        const jobs = (data || []).map(j => {
            const title = j.jobtitle ?? j.title ?? j.jobdesc ?? '';
            const description = j.description ?? j.grade ?? j.jobdesc ?? '';
            const archived = Boolean(j.is_deleted);
            return {
                ...j,
                job_code: j.jobcode,
                title,
                jobdesc: j.jobdesc ?? title,
                description,
                grade: j.grade ?? description,
                status: archived ? 'Archived' : 'Active',
                is_deleted: archived
            };
        });

        return res.json({ jobs });
    } catch (err) {
        console.error('Error fetching jobs:', err.message);
        return res.status(500).json({ error: 'Failed to load job records.' });
    }
});

// 2. Create job definition (Transaction-scoped audit RPC)
router.post('/jobs', requireAuth, requireJobRight('add-job'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const jobcode = normalizeJobCode(req.body.job_code ?? req.body.jobcode);
    const title = normalizeJobText(req.body.title ?? req.body.jobtitle ?? req.body.jobdesc);
    const description = normalizeJobText(req.body.description ?? req.body.grade ?? '');

    if (!jobcode || !title) {
        return res.status(400).json({ error: 'Job code and job title are required.' });
    }
    if (jobcode.length > JOB_LIMITS.jobcode) {
        return res.status(400).json({ error: `Job code must be ${JOB_LIMITS.jobcode} characters or fewer.` });
    }
    if (title.length > JOB_LIMITS.title) {
        return res.status(400).json({ error: `Job title must be ${JOB_LIMITS.title} characters or fewer.` });
    }
    if (description.length > JOB_LIMITS.description) {
        return res.status(400).json({ error: `Description/grade must be ${JOB_LIMITS.description} characters or fewer.` });
    }

    try {
        const { data: existingRows, error: lookupError } = await supabase
            .from('job')
            .select('jobcode, jobdesc, is_deleted');

        if (lookupError) throw lookupError;

        const activeRows = (existingRows || []).filter(j => !Boolean(j.is_deleted));
        const duplicate = activeRows.find(
            j =>
                normalizeJobCode(j.jobcode) === jobcode ||
                normalizeJobText(j.jobdesc).toLowerCase() === title.toLowerCase()
        );

        if (duplicate) {
            const codeMatches = normalizeJobCode(duplicate.jobcode) === jobcode;
            return res.status(409).json({
                error: codeMatches
                    ? `Job code "${jobcode}" already exists.`
                    : `Job title "${title}" already exists.`
            });
        }

        const { data, error } = await supabase.rpc('rpc_create_job', {
            p_actor_user_id: actorUserId,
            p_jobcode: jobcode,
            p_jobdesc: title
        });

        if (error) throw error;

        return res.status(201).json({
            job: {
                ...data,
                job_code: data.jobcode,
                title: data.jobdesc,
                status: 'Active'
            },
            message: 'Job created successfully.'
        });
    } catch (err) {
        if (err?.code === '23505') {
            return res.status(409).json({ error: 'Duplicate job code or title.' });
        }
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error creating job:', err.message);
        return res.status(500).json({ error: 'Failed to create job record.' });
    }
});

// 3. Edit job definition (Transaction-scoped audit RPC)
const handleUpdateJob = async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const targetCode = normalizeJobCode(req.params.jobcode);
    const jobcode = normalizeJobCode(req.body.job_code ?? req.body.jobcode ?? targetCode);
    const title = normalizeJobText(req.body.title ?? req.body.jobtitle ?? req.body.jobdesc);
    const description = normalizeJobText(req.body.description ?? req.body.grade ?? '');

    if (!targetCode || !jobcode || !title) {
        return res.status(400).json({ error: 'Job code and job title are required.' });
    }
    if (jobcode.length > JOB_LIMITS.jobcode) {
        return res.status(400).json({ error: `Job code must be ${JOB_LIMITS.jobcode} characters or fewer.` });
    }
    if (title.length > JOB_LIMITS.title) {
        return res.status(400).json({ error: `Job title must be ${JOB_LIMITS.title} characters or fewer.` });
    }
    if (description.length > JOB_LIMITS.description) {
        return res.status(400).json({ error: `Description/grade must be ${JOB_LIMITS.description} characters or fewer.` });
    }

    try {
        const { data: allRows, error: fetchErr } = await supabase
            .from('job')
            .select('*');

        if (fetchErr) throw fetchErr;

        const activeRows = (allRows || []).filter(j => !Boolean(j.is_deleted));
        const current = activeRows.find(j => normalizeJobCode(j.jobcode) === targetCode);

        if (!current) {
            return res.status(404).json({ error: 'Job not found.' });
        }

        const duplicate = activeRows.find(j => {
            const rowCode = normalizeJobCode(j.jobcode);
            if (rowCode === targetCode) return false;
            return (
                rowCode === jobcode ||
                normalizeJobText(j.jobdesc).toLowerCase() === title.toLowerCase()
            );
        });

        if (duplicate) {
            const codeMatches = normalizeJobCode(duplicate.jobcode) === jobcode;
            return res.status(409).json({
                error: codeMatches
                    ? `Job code "${jobcode}" already exists.`
                    : `Job title "${title}" already exists.`
            });
        }

        const { data, error } = await supabase.rpc('rpc_update_job', {
            p_actor_user_id: actorUserId,
            p_target_jobcode: current.jobcode,
            p_jobcode: jobcode,
            p_jobdesc: title
        });

        if (error) throw error;

        return res.json({
            job: {
                ...data,
                job_code: data.jobcode,
                title: data.jobdesc,
                status: data.is_deleted ? 'Archived' : 'Active'
            },
            message: 'Job updated successfully.'
        });
    } catch (err) {
        if (err?.code === '23505') {
            return res.status(409).json({ error: 'Duplicate job code or title.' });
        }
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error updating job:', err.message);
        return res.status(500).json({ error: 'Failed to update job record.' });
    }
};

router.put('/jobs/:jobcode', requireAuth, requireJobRight('edit-job'), handleUpdateJob);
router.patch('/jobs/:jobcode', requireAuth, requireJobRight('edit-job'), handleUpdateJob);

// 4. Soft-delete (archive) job (Transaction-scoped audit RPC)
router.delete('/jobs/:jobcode', requireAuth, requireJobRight('delete-job'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const targetCode = normalizeJobCode(req.params.jobcode);

    try {
        const { data: jobRow, error: fetchErr } = await supabase
            .from('job')
            .select('*')
            .eq('jobcode', targetCode)
            .maybeSingle();

        if (fetchErr) throw fetchErr;
        if (!jobRow || Boolean(jobRow.is_deleted)) {
            return res.status(404).json({ error: 'Job not found.' });
        }

        const { count: activeEmpCount, error: empErr } = await supabase
            .from('employee')
            .select('empno', { count: 'exact', head: true })
            .eq('jobcode', jobRow.jobcode)
            .or('is_deleted.eq.false,is_deleted.is.null')
            .is('sepdate', null);

        if (empErr) throw empErr;

        if ((activeEmpCount || 0) > 0) {
            return res.status(409).json({
                error: `Cannot archive job "${jobRow.jobdesc || jobRow.jobcode}" because it is currently assigned to ${activeEmpCount} active employee${activeEmpCount === 1 ? '' : 's'}. Reassign them before archiving.`
            });
        }

        const { data, error } = await supabase.rpc('rpc_soft_delete_job', {
            p_actor_user_id: actorUserId,
            p_jobcode: jobRow.jobcode
        });

        if (error) throw error;

        return res.json({
            job: data,
            message: 'Job archived successfully.'
        });
    } catch (err) {
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error archiving job:', err.message);
        return res.status(500).json({ error: 'Failed to archive job record.' });
    }
});

// 5. Restore archived job (Transaction-scoped audit RPC)
router.patch('/jobs/:jobcode/restore', requireAuth, requireJobRight('edit-job'), async (req, res) => {
    const actorUserId = getActorUserId(req);
    if (!actorUserId) {
        return res.status(401).json({ error: 'Unauthorized: Authenticated session user context is required.' });
    }

    const targetCode = normalizeJobCode(req.params.jobcode);

    try {
        const { data: jobRow, error: fetchErr } = await supabase
            .from('job')
            .select('*')
            .eq('jobcode', targetCode)
            .maybeSingle();

        if (fetchErr) throw fetchErr;
        if (!jobRow) {
            return res.status(404).json({ error: 'Job not found.' });
        }
        if (!Boolean(jobRow.is_deleted)) {
            return res.status(400).json({ error: 'Job is already active.' });
        }

        const { data, error } = await supabase.rpc('rpc_restore_job', {
            p_actor_user_id: actorUserId,
            p_jobcode: jobRow.jobcode
        });

        if (error) throw error;

        return res.json({
            job: {
                ...data,
                job_code: data.jobcode,
                title: data.jobdesc,
                status: 'Active'
            },
            message: 'Job restored successfully.'
        });
    } catch (err) {
        const mapped = mapRpcErrorToHttp(err);
        if (mapped) return res.status(mapped.status).json({ error: mapped.message });

        console.error('Error restoring job:', err.message);
        return res.status(500).json({ error: 'Failed to restore job record.' });
    }
});

// ---------------------------------------------------------
// HELPER: Generate Next Sequential Transaction Number
// ---------------------------------------------------------
async function generateNextTransNo(supabase) {
    const { data, error } = await supabase
        .from('sales')
        .select('transno')
        .like('transno', 'TR%')
        .order('transno', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error) throw error;

    const lastNum = data?.transno ? parseInt(data.transno.replace(/\D/g, ''), 10) || 0 : 0;
    return `TR${String(lastNum + 1).padStart(6, '0')}`;
}

// ---------------------------------------------------------
// SALES MANAGEMENT ROUTES
// ---------------------------------------------------------
function toExactMoney(val) {
    return Number((Math.round((Number(val) + Number.EPSILON) * 100) / 100).toFixed(2));
}

async function userHasSaleRight(req, actionKey) {
    const roleId = Number(req.session?.roleId || 0);
    if (roleId === 1 || roleId === 2) return true;

    const actorUserId = getActorUserId(req);
    if (!actorUserId) return false;

    const { data, error } = await supabase
        .from('user_rights')
        .select('action_key')
        .eq('user_id', actorUserId)
        .eq('module_name', 'sales')
        .eq('action_key', actionKey)
        .eq('is_allowed', true)
        .eq('is_deleted', false)
        .maybeSingle();

    if (error) throw error;
    return Boolean(data);
}

async function assertSaleIsActive(transno) {
    const { data: sale, error } = await supabase
        .from('sales')
        .select('transno, salesdate, is_deleted, deleted_at')
        .eq('transno', transno)
        .maybeSingle();

    if (error) throw error;
    if (!sale) {
        const err = new Error(`Sale transaction ${transno} not found.`);
        err.status = 404;
        throw err;
    }
    if (sale.is_deleted === true || sale.deleted_at !== null) {
        const err = new Error(
            `Transaction ${transno} is Voided/Archived. Restore it first before modifying line items or recording payments.`
        );
        err.status = 409;
        err.code = 'SALE_VOIDED';
        throw err;
    }
    return sale;
}

async function getEffectivePriceAsOf(prodcode, salesDate) {
    const { data, error } = await supabase
        .from('pricehist')
        .select('unitprice, effdate')
        .eq('prodcode', prodcode)
        .eq('is_deleted', false)
        .lte('effdate', salesDate)
        .order('effdate', { ascending: false })
        .limit(1)
        .maybeSingle();

    if (error) throw error;
    return data && data.unitprice !== null ? toExactMoney(data.unitprice) : null;
}

router.get(
    '/sales/effective-price',
    requireAuth,
    requireOneOfRights('sales', ['add-sale', 'add-sale-detail']),
    async (req, res) => {
        try {
            const prodcode = typeof req.query.prodcode === 'string' ? req.query.prodcode.trim() : '';
            const salesDate = typeof req.query.salesDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.salesDate.trim())
                ? req.query.salesDate.trim()
                : TODAY_ISO();

            if (!prodcode) {
                return res.status(400).json({ success: false, error: 'Product code is required.' });
            }

            const { data: activeProd, error: prodErr } = await supabase
                .from('product_active')
                .select('prodcode, description')
                .eq('prodcode', prodcode)
                .maybeSingle();

            if (prodErr) throw prodErr;
            if (!activeProd) {
                return res.status(400).json({ success: false, error: `Product ${prodcode} is inactive or does not exist.` });
            }

            const unitPrice = await getEffectivePriceAsOf(prodcode, salesDate);
            if (unitPrice === null) {
                return res.status(400).json({
                    success: false,
                    unpriced: true,
                    error: `Product ${prodcode} has no effective price on or before ${salesDate}.`
                });
            }

            return res.status(200).json({
                success: true,
                prodcode,
                description: activeProd.description || '',
                salesDate,
                unit_price: unitPrice
            });
        } catch (err) {
            console.error('Error fetching effective price:', err.message);
            return res.status(500).json({ success: false, error: 'Failed to verify effective product price.' });
        }
    }
);

router.get(
    '/sales/options',
    requireAuth,
    requireOneOfRights('sales', ['add-sale', 'edit-sale', 'add-sale-detail']),
    async (req, res) => {
        try {
            const [customerRes, employeeRes, productRes, activeMasterRes] = await Promise.all([
                supabase.from('customer_active').select('custno, custname').order('custname'),
                supabase.from('employee_active').select('empno, firstname, lastname').order('lastname'),
                supabase.from('pricehist_active').select('prodcode, unitprice, effdate').order('effdate', { ascending: false }),
                supabase.from('product_active').select('prodcode, description').order('prodcode')
            ]);

            if (customerRes.error) throw customerRes.error;
            if (employeeRes.error) throw employeeRes.error;
            if (productRes.error) throw productRes.error;
            if (activeMasterRes.error && activeMasterRes.error.code !== '42P01') throw activeMasterRes.error;

            const productMap = new Map();
            (productRes.data || []).forEach(p => {
                if (!productMap.has(p.prodcode)) {
                    productMap.set(p.prodcode, {
                        prodcode: p.prodcode,
                        description: '',
                        unitprice: toExactMoney(p.unitprice || 0)
                    });
                }
            });

            (activeMasterRes.data || []).forEach(p => {
                if (!productMap.has(p.prodcode)) {
                    productMap.set(p.prodcode, {
                        prodcode: p.prodcode,
                        description: p.description || '',
                        unitprice: null
                    });
                } else {
                    productMap.get(p.prodcode).description = p.description || '';
                }
            });

            res.status(200).json({
                customers: customerRes.data || [],
                employees: (employeeRes.data || []).map(employee => ({
                    empno: employee.empno,
                    empname: `${employee.firstname || ''} ${employee.lastname || ''}`.trim()
                })),
                products: Array.from(productMap.values())
            });
        } catch (err) {
            console.error('Error fetching sales options:', err.message);
            res.status(500).json({ error: 'Failed to load sales form options.' });
        }
    }
);

router.post(
    '/sales',
    requireAuth,
    requireModuleRight('sales', 'add-sale'),
    requireModuleRight('sales', 'add-sale-detail'),
    async (req, res) => {
        const { custno, empno, salesdate, items } = req.body;
        const effectiveSalesDate = typeof salesdate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(salesdate.trim())
            ? salesdate.trim()
            : TODAY_ISO();

        if (!custno || !empno || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({
                error: 'Customer, employee, and at least one sale item are required.'
            });
        }

        const mergedQuantityMap = new Map();
        for (const item of items) {
            const prodcode = typeof item?.prodcode === 'string' ? item.prodcode.trim() : '';
            const quantity = Number(item?.quantity);
            if (!prodcode || !Number.isInteger(quantity) || quantity <= 0) {
                return res.status(400).json({
                    error: 'Each sale item must include a product code and a positive whole-number quantity.'
                });
            }
            mergedQuantityMap.set(prodcode, (mergedQuantityMap.get(prodcode) || 0) + quantity);
        }

        const uniqueProdcodes = Array.from(mergedQuantityMap.keys());

        try {
            const [customerRes, employeeRes, activeProdRes] = await Promise.all([
                supabase.from('customer_active').select('custno').eq('custno', custno).maybeSingle(),
                supabase.from('employee_active').select('empno').eq('empno', empno).maybeSingle(),
                supabase.from('product_active').select('prodcode').in('prodcode', uniqueProdcodes)
            ]);

            if (customerRes.error) throw customerRes.error;
            if (employeeRes.error) throw employeeRes.error;
            if (activeProdRes.error) throw activeProdRes.error;
            if (!customerRes.data) return res.status(400).json({ error: 'Selected customer is not active.' });
            if (!employeeRes.data) return res.status(400).json({ error: 'Selected employee is not active.' });

            const activeProductSet = new Set((activeProdRes.data || []).map(p => p.prodcode));
            const normalizedItems = [];

            for (const [prodcode, quantity] of mergedQuantityMap.entries()) {
                if (!activeProductSet.has(prodcode)) {
                    return res.status(400).json({ error: `Product ${prodcode} is not active.` });
                }

                const effectiveUnitPrice = await getEffectivePriceAsOf(prodcode, effectiveSalesDate);
                if (effectiveUnitPrice === null) {
                    return res.status(400).json({
                        error: `Product ${prodcode} has no effective price on or before ${effectiveSalesDate}.`
                    });
                }

                const lineTotal = toExactMoney(quantity * effectiveUnitPrice);
                normalizedItems.push({
                    prodcode,
                    quantity,
                    unit_price: effectiveUnitPrice,
                    line_total: lineTotal
                });
            }

            const transno = await generateNextTransNo(supabase);

            const { data: sale, error: saleError } = await supabase
                .from('sales')
                .insert({
                    transno,
                    salesdate: effectiveSalesDate,
                    custno,
                    empno,
                    is_deleted: false,
                    deleted_at: null
                })
                .select()
                .single();

            if (saleError) throw saleError;

            const detailRows = normalizedItems.map(item => ({
                transno,
                prodcode: item.prodcode,
                quantity: item.quantity,
                unit_price: item.unit_price
            }));

            const { error: detailError } = await supabase
                .from('salesdetail')
                .insert(detailRows);

            if (detailError) {
                await supabase.from('sales').delete().eq('transno', transno);
                throw detailError;
            }

            res.status(201).json({ success: true, transno, sale, items: normalizedItems });
        } catch (err) {
            console.error('Error creating sale:', err.message);
            res.status(500).json({ error: 'Failed to create sale transaction.' });
        }
    }
);

router.get('/sales/:transno/details', requireAuth, async (req, res) => {
    try {
        const { transno } = req.params;

        const [saleRes, detailRes, paymentRes, custRes, empRes, prodRes] = await Promise.all([
            supabase.from('sales').select('transno, salesdate, custno, empno, is_deleted, deleted_at').eq('transno', transno).maybeSingle(),
            supabase.from('salesdetail').select('*').eq('transno', transno),
            supabase.from('payment').select('*').eq('transno', transno).order('payment_date', { ascending: true }),
            supabase.from('customer').select('custno, custname'),
            supabase.from('employee').select('empno, firstname, lastname'),
            supabase.from('product').select('prodcode, description, unit')
        ]);

        if (saleRes.error) throw saleRes.error;
        if (!saleRes.data) return res.status(404).json({ error: 'Sale transaction not found.' });
        if (detailRes.error) throw detailRes.error;
        if (paymentRes.error && paymentRes.error.code !== '42P01') throw paymentRes.error;

        const isDeleted = saleRes.data.is_deleted === true || saleRes.data.deleted_at !== null;
        const effectiveSalesDate = String(saleRes.data.salesdate).slice(0, 10);

        const customerName = (custRes.data || []).find(c => c.custno === saleRes.data.custno)?.custname || saleRes.data.custno;
        const emp = (empRes.data || []).find(e => e.empno === saleRes.data.empno);
        const employeeName = emp ? `${emp.firstname || ''} ${emp.lastname || ''}`.trim() : saleRes.data.empno;
        const prodMap = new Map((prodRes.data || []).map(p => [p.prodcode, p]));

        const visibleRows = (detailRes.data || []).filter(row => isDeleted || row.is_deleted !== true);
        const items = [];
        let totalAmount = 0;

        for (const row of visibleRows) {
            const unitPrice = row.unit_price !== undefined && row.unit_price !== null
                ? toExactMoney(row.unit_price)
                : (await getEffectivePriceAsOf(row.prodcode, effectiveSalesDate)) || 0;
            const quantity = Number(row.quantity) || 0;
            const lineTotal = toExactMoney(quantity * unitPrice);
            totalAmount = toExactMoney(totalAmount + lineTotal);
            const prod = prodMap.get(row.prodcode);

            items.push({
                prodcode: row.prodcode,
                description: prod?.description || row.prodcode,
                unit: prod?.unit || 'ea',
                quantity,
                unit_price: unitPrice,
                line_total: lineTotal
            });
        }

        const activePayments = (paymentRes.data || []).filter(p => p.is_deleted !== true);
        const paidAmount = activePayments.reduce(
            (sum, p) => toExactMoney(sum + (Number(p.amount) || 0)),
            0
        );
        const balanceDue = isDeleted ? 0 : toExactMoney(Math.max(0, totalAmount - paidAmount));

        return res.status(200).json({
            success: true,
            sale: {
                ...saleRes.data,
                customerName,
                employeeName,
                is_deleted: isDeleted,
                totalAmount,
                paidAmount,
                balanceDue
            },
            items,
            payments: activePayments
        });
    } catch (err) {
        console.error('Error fetching sale details:', err.message);
        return res.status(500).json({ error: 'Failed to load sale details.' });
    }
});

router.patch('/sales/:transno', requireAuth, requireModuleRight('sales', 'edit-sale'), async (req, res) => {
    try {
        const transno = String(req.params.transno || '').trim();
        await assertSaleIsActive(transno);

        const updates = {};
        if (typeof req.body.custno === 'string' && req.body.custno.trim()) updates.custno = req.body.custno.trim();
        if (typeof req.body.empno === 'string' && req.body.empno.trim()) updates.empno = req.body.empno.trim();
        if (typeof req.body.salesdate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.salesdate.trim())) {
            updates.salesdate = req.body.salesdate.trim();
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({ error: 'No valid sale header fields provided.' });
        }

        const { data, error } = await supabase
            .from('sales')
            .update(updates)
            .eq('transno', transno)
            .select()
            .single();

        if (error) throw error;
        return res.status(200).json({ success: true, sale: data });
    } catch (err) {
        return res.status(err.status || 500).json({ error: err.message, code: err.code });
    }
});

router.put('/sales/:transno/items', requireAuth, async (req, res) => {
    try {
        const { transno } = req.params;
        const { items } = req.body;

        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ error: 'A sale must retain at least one line item.' });
        }

        const sale = await assertSaleIsActive(transno);
        const effectiveSalesDate = String(sale.salesdate).slice(0, 10);

        const { data: existingRows, error: existErr } = await supabase
            .from('salesdetail')
            .select('*')
            .eq('transno', transno);

        if (existErr) throw existErr;

        const activeExistingMap = new Map(
            (existingRows || [])
                .filter(r => r.is_deleted !== true)
                .map(r => [r.prodcode, r])
        );
        const allExistingMap = new Map((existingRows || []).map(r => [r.prodcode, r]));

        const mergedMap = new Map();
        for (const item of items) {
            const prodcode = typeof item?.prodcode === 'string' ? item.prodcode.trim() : '';
            const quantity = Number(item?.quantity);
            if (!prodcode || !Number.isInteger(quantity) || quantity <= 0) {
                return res.status(400).json({ error: 'Each line item requires a valid product and positive quantity.' });
            }
            mergedMap.set(prodcode, (mergedMap.get(prodcode) || 0) + quantity);
        }

        let hasAddedItems = false;
        let hasEditedItems = false;
        let hasDeletedItems = false;

        for (const [prodcode, quantity] of mergedMap.entries()) {
            const prev = activeExistingMap.get(prodcode);
            if (!prev) {
                hasAddedItems = true;
            } else if (Number(prev.quantity) !== quantity) {
                hasEditedItems = true;
            }
        }
        for (const oldProdcode of activeExistingMap.keys()) {
            if (!mergedMap.has(oldProdcode)) {
                hasDeletedItems = true;
            }
        }

        if (hasAddedItems && !(await userHasSaleRight(req, 'add-sale-detail'))) {
            return res.status(403).json({ error: "Forbidden: Missing 'add-sale-detail' permission to add line items." });
        }
        if (hasEditedItems && !(await userHasSaleRight(req, 'edit-sale-detail'))) {
            return res.status(403).json({ error: "Forbidden: Missing 'edit-sale-detail' permission to modify line item quantities." });
        }
        if (hasDeletedItems && !(await userHasSaleRight(req, 'delete-sale-detail'))) {
            return res.status(403).json({ error: "Forbidden: Missing 'delete-sale-detail' permission to remove line items." });
        }

        const updatedItems = [];
        let newTotalAmount = 0;

        for (const [prodcode, quantity] of mergedMap.entries()) {
            const existing = allExistingMap.get(prodcode);
            let unitPrice = existing && existing.unit_price !== undefined && existing.unit_price !== null
                ? toExactMoney(existing.unit_price)
                : await getEffectivePriceAsOf(prodcode, effectiveSalesDate);

            if (unitPrice === null) {
                return res.status(400).json({
                    error: `Product ${prodcode} has no effective price on or before ${effectiveSalesDate}.`
                });
            }

            const lineTotal = toExactMoney(quantity * unitPrice);
            newTotalAmount = toExactMoney(newTotalAmount + lineTotal);
            updatedItems.push({ prodcode, quantity, unit_price: unitPrice, line_total: lineTotal });
        }

        for (const oldRow of (existingRows || [])) {
            if (!mergedMap.has(oldRow.prodcode)) {
                if ('is_deleted' in oldRow) {
                    const { error: softDelErr } = await supabase
                        .from('salesdetail')
                        .update({ is_deleted: true })
                        .eq('transno', transno)
                        .eq('prodcode', oldRow.prodcode);
                    if (softDelErr) throw softDelErr;
                } else {
                    const { error: hardDelErr } = await supabase
                        .from('salesdetail')
                        .delete()
                        .eq('transno', transno)
                        .eq('prodcode', oldRow.prodcode);
                    if (hardDelErr) throw hardDelErr;
                }
            }
        }

        for (const item of updatedItems) {
            const existing = allExistingMap.get(item.prodcode);
            if (existing) {
                const updateFields = { quantity: item.quantity };
                if ('unit_price' in existing) updateFields.unit_price = item.unit_price;
                if ('is_deleted' in existing) updateFields.is_deleted = false;

                const { error: updErr } = await supabase
                    .from('salesdetail')
                    .update(updateFields)
                    .eq('transno', transno)
                    .eq('prodcode', item.prodcode);
                if (updErr) throw updErr;
            } else {
                const insertRow = {
                    transno,
                    prodcode: item.prodcode,
                    quantity: item.quantity,
                    unit_price: item.unit_price
                };
                const { error: insErr } = await supabase.from('salesdetail').insert([insertRow]);
                if (insErr) {
                    const { error: fallbackErr } = await supabase
                        .from('salesdetail')
                        .insert([{ transno, prodcode: item.prodcode, quantity: item.quantity }]);
                    if (fallbackErr) throw fallbackErr;
                }
            }
        }

        const { data: paymentRes } = await supabase
            .from('payment')
            .select('*')
            .eq('transno', transno);

        const paidAmount = (paymentRes || [])
            .filter(p => p.is_deleted !== true)
            .reduce((sum, p) => toExactMoney(sum + (Number(p.amount) || 0)), 0);

        const balanceDue = toExactMoney(Math.max(0, newTotalAmount - paidAmount));

        return res.status(200).json({
            success: true,
            transno,
            totalAmount: newTotalAmount,
            balanceDue,
            items: updatedItems
        });
    } catch (err) {
        console.error('Error updating sale items:', err.message);
        return res.status(err.status || 500).json({ error: err.message, code: err.code });
    }
});

router.delete('/sales/:transno', requireAuth, requireModuleRight('sales', 'delete-sale'), async (req, res) => {
    try {
        const transno = String(req.params.transno || '').trim();
        if (!transno) {
            return res.status(400).json({ error: 'Transaction number is required.' });
        }

        await assertSaleIsActive(transno);

        const { data: activePayments, error: payErr } = await supabase
            .from('payment')
            .select('payment_id, amount, payment_date, payment_method, is_deleted')
            .eq('transno', transno);

        if (payErr && payErr.code !== '42P01') throw payErr;

        const blockingPayments = (activePayments || []).filter(p => p.is_deleted !== true);
        if (blockingPayments.length > 0) {
            const totalPaid = blockingPayments.reduce((sum, p) => toExactMoney(sum + (Number(p.amount) || 0)), 0);
            return res.status(409).json({
                code: 'DEPENDENCY_BLOCKED',
                error: `Cannot void/delete ${transno}: ${blockingPayments.length} recorded payment(s) totaling ${totalPaid.toFixed(2)} exist.`,
                dependencies: {
                    paymentCount: blockingPayments.length,
                    totalPaid,
                    payments: blockingPayments.map(p => ({
                        payment_id: p.payment_id ?? null,
                        payment_date: p.payment_date ?? null,
                        payment_method: p.payment_method ?? null,
                        amount: toExactMoney(p.amount || 0)
                    }))
                }
            });
        }

        const nowIso = new Date().toISOString();

        const { error: detErr } = await supabase
            .from('salesdetail')
            .update({ is_deleted: true })
            .eq('transno', transno);

        if (detErr) throw detErr;

        const { error: delErr } = await supabase
            .from('sales')
            .update({ is_deleted: true, deleted_at: nowIso })
            .eq('transno', transno);

        if (delErr) throw delErr;

        return res.status(200).json({
            success: true,
            transno,
            deleted_at: nowIso,
            status: 'Voided/Archived'
        });
    } catch (err) {
        console.error('Error deleting sale:', err.message);
        return res.status(err.status || 500).json({ error: err.message, code: err.code });
    }
});

router.patch('/sales/:transno/restore', requireAuth, requireModuleRight('sales', 'delete-sale'), async (req, res) => {
    try {
        const transno = String(req.params.transno || '').trim();
        if (!transno) {
            return res.status(400).json({ error: 'Transaction number is required.' });
        }

        const { data: sale, error: saleErr } = await supabase
            .from('sales')
            .select('transno, is_deleted, deleted_at')
            .eq('transno', transno)
            .maybeSingle();

        if (saleErr) throw saleErr;
        if (!sale) {
            return res.status(404).json({ error: `Transaction ${transno} not found.` });
        }
        if (sale.is_deleted !== true && sale.deleted_at === null) {
            return res.status(400).json({ error: `Transaction ${transno} is already active.` });
        }

        const { error: detRestoreErr } = await supabase
            .from('salesdetail')
            .update({ is_deleted: false })
            .eq('transno', transno);

        if (detRestoreErr) throw detRestoreErr;

        const { error: restoreErr } = await supabase
            .from('sales')
            .update({ is_deleted: false, deleted_at: null })
            .eq('transno', transno);

        if (restoreErr) throw restoreErr;

        return res.status(200).json({
            success: true,
            transno,
            deleted_at: null,
            message: `Transaction ${transno} restored to active status.`
        });
    } catch (err) {
        console.error('Error restoring sale:', err.message);
        return res.status(500).json({ error: 'Failed to restore sale transaction.' });
    }
});

const ALLOWED_PAYMENT_METHODS = new Set([
    'Cash',
    'Bank Transfer',
    'Credit Card',
    'Debit Card',
    'Check',
    'E-Wallet'
]);

router.post('/sales/:transno/payments', requireAuth, requireModuleRight('sales', 'add-sale'), async (req, res) => {
    try {
        const transno = typeof req.params.transno === 'string' ? req.params.transno.trim() : '';
        const payment_date = typeof req.body.payment_date === 'string' ? req.body.payment_date.trim() : '';
        const payment_method = typeof req.body.payment_method === 'string' ? req.body.payment_method.trim() : '';
        const reference_note = typeof req.body.reference_note === 'string' ? req.body.reference_note.trim() : '';
        const rawAmount = Number(req.body.amount);

        if (!transno) {
            return res.status(400).json({ error: 'Transaction number is required.' });
        }

        await assertSaleIsActive(transno);

        if (!payment_date || !/^\d{4}-\d{2}-\d{2}$/.test(payment_date)) {
            return res.status(400).json({ error: 'A valid payment date (YYYY-MM-DD) is required.' });
        }
        if (!Number.isFinite(rawAmount) || toExactMoney(rawAmount) <= 0) {
            return res.status(400).json({ error: 'Payment amount must be greater than 0.00.' });
        }
        if (!payment_method || !ALLOWED_PAYMENT_METHODS.has(payment_method)) {
            return res.status(400).json({ error: 'Select a valid payment method.' });
        }
        if (reference_note.length > 255) {
            return res.status(400).json({ error: 'Reference note must be 255 characters or fewer.' });
        }

        const actorUserId = getActorUserId(req);
        const normalizedAmount = toExactMoney(rawAmount);

        const { data, error } = await supabase.rpc('rpc_record_sale_payment', {
            p_actor_user_id: actorUserId,
            p_transno: transno,
            p_payment_date: payment_date,
            p_amount: normalizedAmount,
            p_payment_method: payment_method,
            p_reference_note: reference_note || null
        });

        if (error) {
            const msg = String(error.message || '');
            if (msg.includes('NOT_FOUND:') || error.code === 'P0002') {
                return res.status(404).json({
                    error: msg.replace(/^.*NOT_FOUND:\s*/, '') || 'Sale transaction not found.'
                });
            }
            if (msg.includes('VALIDATION_ERROR:') || error.code === '22023') {
                return res.status(400).json({
                    error: msg.replace(/^.*VALIDATION_ERROR:\s*/, '') || 'Payment validation failed.'
                });
            }
            throw error;
        }

        const updated = Array.isArray(data) ? data[0] : data;
        const totalAmount = toExactMoney(updated?.total_amount ?? 0);
        const paidAmount = toExactMoney(updated?.total_paid ?? 0);
        const balanceDue = toExactMoney(updated?.balance_due ?? 0);
        const status = updated?.payment_status || (
            paidAmount <= 0 ? 'Unpaid' : (balanceDue <= 0 ? 'Paid' : 'Partially Paid')
        );

        return res.status(201).json({
            success: true,
            sale: {
                transno,
                totalAmount,
                paidAmount,
                balanceDue,
                status
            }
        });
    } catch (err) {
        console.error('Error recording sale payment:', err.message);
        return res.status(err.status || 500).json({ error: err.message, code: err.code });
    }
});

async function buildActiveTransactionBalances({ custno = null } = {}) {
    let salesQuery = supabase
        .from('sales')
        .select('transno, salesdate, custno, empno, stamp, is_deleted, deleted_at')
        .or('is_deleted.eq.false,is_deleted.is.null')
        .is('deleted_at', null)
        .order('salesdate', { ascending: false })
        .order('transno', { ascending: false });

    if (custno) {
        salesQuery = salesQuery.eq('custno', custno);
    }

    const [salesRes, customerRes, employeeRes, lineRes, priceRes, paymentRes] = await Promise.all([
        salesQuery,
        supabase.from('customer').select('custno, custname, payterm, is_deleted'),
        supabase.from('employee').select('empno, firstname, lastname'),
        supabase.from('salesdetail_active').select('transno, prodcode, quantity'),
        supabase
            .from('pricehist')
            .select('prodcode, unitprice, effdate, is_deleted')
            .eq('is_deleted', false)
            .order('effdate', { ascending: false }),
        supabase
            .from('payment')
            .select('*')
            .order('payment_date', { ascending: true })
    ]);

    if (salesRes.error) throw salesRes.error;
    if (customerRes.error) throw customerRes.error;
    if (employeeRes.error) throw employeeRes.error;
    if (lineRes.error) throw lineRes.error;
    if (priceRes.error) throw priceRes.error;
    if (paymentRes.error && paymentRes.error.code !== '42P01') throw paymentRes.error;

    const activeSales = (salesRes.data || []).filter(s => s.is_deleted !== true && s.deleted_at === null);
    const activeSaleMap = new Map(activeSales.map(s => [s.transno, s]));

    const customerMap = new Map(
        (customerRes.data || []).map(c => [c.custno, c])
    );

    const employeeMap = new Map(
        (employeeRes.data || []).map(e => [
            e.empno,
            `${e.firstname || ''} ${e.lastname || ''}`.trim()
        ])
    );

    const pricesByProd = {};
    for (const p of priceRes.data || []) {
        pricesByProd[p.prodcode] ||= [];
        pricesByProd[p.prodcode].push(p);
    }

    const totalsMap = {};
    for (const item of lineRes.data || []) {
        const sale = activeSaleMap.get(item.transno);
        if (!sale) continue;

        const sDate = String(sale.salesdate || '').slice(0, 10);
        const matched = (pricesByProd[item.prodcode] || []).find(p => p.effdate <= sDate);
        const unitPrice = matched ? toExactMoney(matched.unitprice) : 0;

        const lineTotal = toExactMoney((Number(item.quantity) || 0) * unitPrice);
        totalsMap[item.transno] = toExactMoney((totalsMap[item.transno] || 0) + lineTotal);
    }

    const paidMap = {};
    const historyMap = {};
    for (const pay of paymentRes.data || []) {
        if (pay.is_deleted === true) continue;
        if (!activeSaleMap.has(pay.transno)) continue;

        const amount = toExactMoney(Number(pay.amount) || 0);
        paidMap[pay.transno] = toExactMoney((paidMap[pay.transno] || 0) + amount);

        historyMap[pay.transno] ||= [];
        historyMap[pay.transno].push({
            payment_id: pay.payment_id ?? pay.id ?? null,
            payment_date: pay.payment_date ?? pay.paid_at ?? null,
            amount,
            payment_method: pay.payment_method ?? null,
            reference_note: pay.reference_note ?? null
        });
    }

    const transactions = activeSales.map(sale => {
        const totalAmount = toExactMoney(totalsMap[sale.transno] || 0);
        const totalPaid = toExactMoney(paidMap[sale.transno] || 0);
        const remainingBalance = toExactMoney(Math.max(0, totalAmount - totalPaid));
        const paymentHistory = historyMap[sale.transno] || [];
        const cust = customerMap.get(sale.custno);

        let status = 'Paid';
        if (remainingBalance > 0 && totalPaid > 0) {
            status = 'Partially Paid';
        } else if (remainingBalance > 0) {
            status = 'Unpaid';
        }

        return {
            transno: sale.transno,
            salesdate: sale.salesdate,
            custno: sale.custno,
            customerName: cust?.custname || sale.custno,
            empno: sale.empno,
            employeeName: employeeMap.get(sale.empno) || sale.empno,
            totalAmount,
            totalPaid,
            remainingBalance,
            status,
            paymentCount: paymentHistory.length,
            paymentHistory
        };
    });

    return { transactions, customers: customerRes.data || [] };
}

router.get('/balances/transactions', requireAuth, async (req, res) => {
    try {
        const custno = typeof req.query.custno === 'string' && req.query.custno.trim()
            ? req.query.custno.trim()
            : null;
        const onlyOpen = String(req.query.onlyOpen || '').toLowerCase() === 'true';

        const { transactions } = await buildActiveTransactionBalances({ custno });

        const filtered = onlyOpen
            ? transactions.filter(t => t.remainingBalance > 0)
            : transactions;

        return res.status(200).json({
            success: true,
            transactions: filtered
        });
    } catch (err) {
        console.error('Error loading transaction balances:', err.message);
        return res.status(500).json({ error: 'Failed to load transaction balance view.' });
    }
});

router.get('/balances/customers', requireAuth, async (req, res) => {
    try {
        const onlyUnpaid = String(req.query.onlyUnpaid || '').toLowerCase() === 'true';
        const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

        const { transactions, customers } = await buildActiveTransactionBalances();

        const customerBalances = new Map();
        for (const c of customers) {
            if (c.is_deleted === true) continue;
            customerBalances.set(c.custno, {
                custno: c.custno,
                custname: c.custname || c.custno,
                payterm: c.payterm || null,
                totalBilled: 0,
                totalPaid: 0,
                netOutstandingBalance: 0,
                activeTransactionCount: 0,
                openInvoiceCount: 0
            });
        }

        for (const tx of transactions) {
            if (!customerBalances.has(tx.custno)) {
                customerBalances.set(tx.custno, {
                    custno: tx.custno,
                    custname: tx.customerName || tx.custno,
                    payterm: null,
                    totalBilled: 0,
                    totalPaid: 0,
                    netOutstandingBalance: 0,
                    activeTransactionCount: 0,
                    openInvoiceCount: 0
                });
            }

            const entry = customerBalances.get(tx.custno);
            entry.totalBilled = toExactMoney(entry.totalBilled + tx.totalAmount);
            entry.totalPaid = toExactMoney(entry.totalPaid + tx.totalPaid);
            entry.netOutstandingBalance = toExactMoney(
                entry.netOutstandingBalance + tx.remainingBalance
            );
            entry.activeTransactionCount += 1;
            if (tx.remainingBalance > 0) {
                entry.openInvoiceCount += 1;
            }
        }

        let results = Array.from(customerBalances.values());

        if (onlyUnpaid) {
            results = results.filter(c => c.netOutstandingBalance > 0);
        }

        if (search) {
            results = results.filter(c =>
                `${c.custno} ${c.custname}`.toLowerCase().includes(search)
            );
        }

        results.sort((a, b) => b.netOutstandingBalance - a.netOutstandingBalance || a.custname.localeCompare(b.custname));

        return res.status(200).json({
            success: true,
            onlyUnpaid,
            customers: results
        });
    } catch (err) {
        console.error('Error loading customer balances:', err.message);
        return res.status(500).json({ error: 'Failed to load customer balance view.' });
    }
});

router.get('/balances/customers/:custno/open-invoices', requireAuth, async (req, res) => {
    try {
        const custno = typeof req.params.custno === 'string' ? req.params.custno.trim() : '';
        if (!custno) {
            return res.status(400).json({ error: 'Customer number is required.' });
        }

        const { transactions } = await buildActiveTransactionBalances({ custno });
        const openInvoices = transactions.filter(tx => tx.remainingBalance > 0);

        const netOutstandingBalance = openInvoices.reduce(
            (sum, tx) => toExactMoney(sum + tx.remainingBalance),
            0
        );

        return res.status(200).json({
            success: true,
            custno,
            openInvoiceCount: openInvoices.length,
            netOutstandingBalance,
            invoices: openInvoices
        });
    } catch (err) {
        console.error('Error loading customer open invoices:', err.message);
        return res.status(500).json({ error: 'Failed to load customer open invoices.' });
    }
});

router.get('/sales', requireAuth, async (req, res) => {
    try {
        const { search = '', status = 'all', startDate = '', endDate = '' } = req.query;

        let salesQuery = supabase
            .from('sales')
            .select('transno, salesdate, custno, empno, stamp, is_deleted, deleted_at')
            .order('salesdate', { ascending: false })
            .order('transno', { ascending: false });

        if (startDate) {
            salesQuery = salesQuery.gte('salesdate', startDate);
        }
        if (endDate) {
            salesQuery = salesQuery.lte('salesdate', endDate);
        }

        const [salesRes, customerRes, employeeRes, lineRes, priceRes, paymentRes] = await Promise.all([
            salesQuery,
            supabase.from('customer').select('custno, custname'),
            supabase.from('employee').select('empno, firstname, lastname'),
            supabase.from('salesdetail').select('*'),
            supabase.from('pricehist').select('prodcode, unitprice, effdate, is_deleted').eq('is_deleted', false).order('effdate', { ascending: false }),
            supabase.from('payment').select('transno, amount, is_deleted')
        ]);

        if (salesRes.error) throw salesRes.error;
        if (customerRes.error) throw customerRes.error;
        if (employeeRes.error) throw employeeRes.error;
        if (lineRes.error) throw lineRes.error;
        if (priceRes.error) throw priceRes.error;
        if (paymentRes.error && paymentRes.error.code !== '42P01') throw paymentRes.error;

        const customerMap = {};
        (customerRes.data || []).forEach(c => { customerMap[c.custno] = c.custname; });

        const employeeMap = {};
        (employeeRes.data || []).forEach(e => {
            employeeMap[e.empno] = `${e.firstname || ''} ${e.lastname || ''}`.trim();
        });

        const saleDeletedMap = {};
        const saleDateMap = {};
        (salesRes.data || []).forEach(s => {
            saleDeletedMap[s.transno] = s.is_deleted === true || s.deleted_at !== null;
            saleDateMap[s.transno] = String(s.salesdate || '').slice(0, 10);
        });

        const pricesByProd = {};
        (priceRes.data || []).forEach(p => {
            pricesByProd[p.prodcode] ||= [];
            pricesByProd[p.prodcode].push(p);
        });

        const totalsMap = {};
        (lineRes.data || []).forEach(item => {
            const parentDeleted = Boolean(saleDeletedMap[item.transno]);
            if (!parentDeleted && item.is_deleted === true) return;

            let unitPrice = 0;
            if (item.unit_price !== undefined && item.unit_price !== null) {
                unitPrice = toExactMoney(item.unit_price);
            } else {
                const sDate = saleDateMap[item.transno] || '';
                const matched = (pricesByProd[item.prodcode] || []).find(p => p.effdate <= sDate);
                unitPrice = matched ? toExactMoney(matched.unitprice) : 0;
            }
            const lineTotal = toExactMoney((Number(item.quantity) || 0) * unitPrice);
            totalsMap[item.transno] = toExactMoney((totalsMap[item.transno] || 0) + lineTotal);
        });

        const paidMap = {};
        (paymentRes.data || []).forEach(pay => {
            if (pay.is_deleted !== true) {
                paidMap[pay.transno] = toExactMoney((paidMap[pay.transno] || 0) + (Number(pay.amount) || 0));
            }
        });

        const keyword = search.trim().toLowerCase();
        const statusFilter = status.trim().toLowerCase();

        const formattedSales = (salesRes.data || [])
            .map(sale => {
                const isDeleted = sale.is_deleted === true || sale.deleted_at !== null;
                const totalAmount = toExactMoney(totalsMap[sale.transno] || 0.00);
                const totalPaid = toExactMoney(paidMap[sale.transno] || 0.00);
                const balanceDue = isDeleted ? 0.00 : toExactMoney(Math.max(0, totalAmount - totalPaid));

                let computedStatus = 'Paid';
                if (isDeleted) {
                    computedStatus = 'Voided/Archived';
                } else if (balanceDue > 0 && totalPaid > 0) {
                    computedStatus = 'Partially Paid';
                } else if (balanceDue > 0) {
                    computedStatus = 'Unpaid';
                }

                return {
                    transno: sale.transno,
                    salesdate: sale.salesdate,
                    custno: sale.custno,
                    customerName: customerMap[sale.custno] || sale.custno,
                    empno: sale.empno,
                    employeeName: employeeMap[sale.empno] || sale.empno,
                    totalAmount,
                    totalPaid,
                    balanceDue,
                    status: computedStatus,
                    is_deleted: isDeleted,
                    deleted_at: sale.deleted_at || null,
                    stamp: sale.stamp
                };
            })
            .filter(sale => {
                if (statusFilter !== 'all') {
                    const normalizedFilter = ['deleted', 'archived', 'voided'].includes(statusFilter)
                        ? 'voided/archived'
                        : statusFilter;
                    if (sale.status.toLowerCase() !== normalizedFilter) return false;
                }
                if (keyword) {
                    const haystack = `${sale.transno} ${sale.customerName} ${sale.employeeName}`.toLowerCase();
                    if (!haystack.includes(keyword)) return false;
                }
                return true;
            });

        res.status(200).json({ success: true, sales: formattedSales });
    } catch (err) {
        console.error('Error fetching sales:', err.message);
        res.status(500).json({ error: 'Failed to load sales records: ' + err.message });
    }
});

// ---------------------------------------------------------
// REPORT ROUTES (Read-only)
// ---------------------------------------------------------

const reportKeys = new Set([
    'top-customers',
    'product-master',
    'top-products',
    'active-employees',
    'all-employees',
    'employee-history',
    'top-sales'
]);

const reportActionByKey = {
    'top-customers': 'top-customers',
    'product-master': 'product-master-list',
    'top-products': 'top-products',
    'active-employees': 'active-employees',
    'all-employees': 'all-employees',
    'employee-history': 'employee-job-history',
    'top-sales': 'top-sales'
};

const parseReportDate = (value, field) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new Error(`${field} must use YYYY-MM-DD format.`);
    }
    return value;
};

const parseReportTopN = value => {
    const topN = Number(value);
    if (!Number.isInteger(topN) || topN < 1 || topN > 100) {
        throw new Error('topN must be a whole number between 1 and 100.');
    }
    return topN;
};

async function requireReportRight(req, res, next) {
    const { reportKey } = req.params;
    if (!reportKeys.has(reportKey)) return res.status(404).json({ error: 'Unknown report.' });
    if (req.session.roleId === 1 || req.session.roleId === 2) return next();

    try {
        if (reportKey === 'employee-history') {
            const { data, error } = await supabase
                .from('user_rights')
                .select('action_key')
                .eq('user_id', String(req.session.userId))
                .eq('is_allowed', true)
                .eq('is_deleted', false)
                .or(
                    'and(module_name.eq.reports,action_key.eq.employee-job-history),' +
                    'and(module_name.eq.human-resources,action_key.in.(view-job-history,view-salary))'
                )
                .limit(1)
                .maybeSingle();

            if (error) throw error;
            if (!data) return res.status(403).json({ error: 'You do not have permission to view employee history.' });
            return next();
        }

        const { data, error } = await supabase
            .from('user_rights')
            .select('action_key')
            .eq('user_id', String(req.session.userId))
            .eq('module_name', 'reports')
            .eq('action_key', reportActionByKey[reportKey])
            .eq('is_allowed', true)
            .eq('is_deleted', false)
            .maybeSingle();
        if (error) throw error;
        if (!data) return res.status(403).json({ error: 'You do not have permission to open this report.' });
        next();
    } catch (err) {
        console.error('Error checking report right:', err.message);
        res.status(500).json({ error: 'Unable to verify report access.' });
    }
}

router.get('/reports/options', requireAuth, requireAnyRight('reports'), async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('employee_active')
            .select('empno, firstname, lastname')
            .order('lastname');
        if (error) throw error;
        res.json({
            employees: (data || []).map(employee => ({
                empno: employee.empno,
                empname: `${employee.firstname || ''} ${employee.lastname || ''}`.trim()
            }))
        });
    } catch (err) {
        console.error('Error fetching report options:', err.message);
        res.status(500).json({ error: 'Failed to load report options.' });
    }
});

router.get('/reports/:reportKey', requireAuth, requireReportRight, async (req, res) => {
    const { reportKey } = req.params;
    try {
        let records = [];

        if (reportKey === 'product-master') {
            const [productsRes, pricesRes] = await Promise.all([
                supabase.from('product').select('prodcode, description, unit').eq('is_deleted', false).order('prodcode'),
                supabase.from('pricehist_active').select('prodcode, unitprice')
            ]);
            if (productsRes.error) throw productsRes.error;
            if (pricesRes.error) throw pricesRes.error;
            const prices = Object.fromEntries((pricesRes.data || []).map(price => [price.prodcode, price.unitprice]));
            records = (productsRes.data || []).map(product => ({
                prodcode: product.prodcode,
                description: product.description,
                unit: product.unit,
                unitprice: prices[product.prodcode] || 0
            }));
        } else if (reportKey === 'active-employees' || reportKey === 'all-employees') {
            const source = reportKey === 'active-employees' ? 'employee_active' : 'employee';
            const query = supabase.from(source).select('empno, firstname, lastname, gender, hiredate, sepdate');
            const { data, error } = await query.order('empno');
            if (error) throw error;
            records = data || [];
        } else if (reportKey === 'employee-history') {
            if (typeof req.query.empNo !== 'string' || !req.query.empNo.trim()) {
                return res.status(400).json({ error: 'empNo is required.' });
            }

            const roleId = Number(req.session?.roleId || 0);
            const userId = req.session?.userId ?? req.session?.user_id;
            let canViewSalary = roleId === 1 || roleId === 2;

            if (!canViewSalary && userId) {
                const { data: rightRow, error: rightErr } = await supabase
                    .from('user_rights')
                    .select('action_key')
                    .eq('user_id', String(userId))
                    .eq('module_name', 'human-resources')
                    .eq('action_key', 'view-salary')
                    .eq('is_allowed', true)
                    .eq('is_deleted', false)
                    .limit(1)
                    .maybeSingle();

                if (rightErr) throw rightErr;
                canViewSalary = Boolean(rightRow);
            }

            const { data, error } = await supabase
                .from('jobhistory')
                .select('empno, jobcode, deptcode, effdate, salary, employee:employee(empno, firstname, lastname)')
                .eq('empno', req.query.empNo.trim())
                .order('effdate', { ascending: false });
            if (error) throw error;

            records = (data || []).map(row => ({
                empno: row.empno,
                empName: `${row.employee?.firstname || ''} ${row.employee?.lastname || ''}`.trim(),
                jobcode: row.jobcode,
                deptcode: row.deptcode,
                effdate: row.effdate,
                salary: canViewSalary ? row.salary : null,
                salaryRedacted: !canViewSalary
            }));

            return res.json({ canViewSalary, records });
        } else {
            const fromDate = parseReportDate(req.query.fromDate, 'fromDate');
            const toDate = parseReportDate(req.query.toDate, 'toDate');
            if (fromDate > toDate) throw new Error('fromDate cannot be after toDate.');
            const topN = parseReportTopN(req.query.topN);

            const [salesRes, detailsRes, pricesRes, customersRes, productsRes, employeesRes] = await Promise.all([
                supabase.from('sales')
                    .select('transno, salesdate, custno, empno')
                    .eq('is_deleted', false)
                    .gte('salesdate', fromDate)
                    .lte('salesdate', toDate),
                supabase.from('salesdetail').select('transno, prodcode, quantity, unit_price'),
                supabase.from('pricehist').select('prodcode, unitprice, effdate, is_deleted')
                    .eq('is_deleted', false)
                    .lte('effdate', toDate)
                    .order('effdate', { ascending: false }),
                supabase.from('customer_active').select('custno, custname'),
                supabase.from('product').select('prodcode, description'),
                supabase.from('employee').select('empno, firstname, lastname')
            ]);
            if (salesRes.error) throw salesRes.error;
            if (detailsRes.error) throw detailsRes.error;
            if (pricesRes.error) throw pricesRes.error;
            if (customersRes.error) throw customersRes.error;
            if (productsRes.error) throw productsRes.error;
            if (employeesRes.error) throw employeesRes.error;

            const customers = Object.fromEntries((customersRes.data || []).map(row => [row.custno, row.custname]));
            const products = Object.fromEntries((productsRes.data || []).map(row => [row.prodcode, row.description]));
            const employees = Object.fromEntries((employeesRes.data || []).map(row => [
                row.empno, `${row.firstname || ''} ${row.lastname || ''}`.trim()
            ]));
            const salesById = Object.fromEntries((salesRes.data || []).map(sale => [sale.transno, sale]));
            const detailsByProduct = {};
            (pricesRes.data || []).forEach(price => {
                detailsByProduct[price.prodcode] ||= [];
                detailsByProduct[price.prodcode].push(price);
            });
            const lines = (detailsRes.data || [])
                .filter(detail => salesById[detail.transno])
                .map(detail => {
                    const sale = salesById[detail.transno];
                    const price = (detailsByProduct[detail.prodcode] || [])
                        .find(candidate => candidate.effdate <= sale.salesdate);
                    return {
                        ...detail,
                        ...sale,
                        lineTotal: (Number(detail.quantity) || 0) * (Number(detail.unit_price ?? price?.unitprice) || 0)
                    };
                });
            const amount = line => Number(line.lineTotal) || 0;

            if (reportKey === 'top-customers') {
                const grouped = {};
                lines.forEach(line => {
                    grouped[line.custno] = (grouped[line.custno] || 0) + amount(line);
                });
                records = Object.entries(grouped)
                    .map(([custno, totalSales]) => ({ custno, custname: customers[custno] || custno, totalSales }))
                    .sort((a, b) => b.totalSales - a.totalSales).slice(0, topN);
            } else if (reportKey === 'top-products') {
                const grouped = {};
                lines.forEach(line => {
                    grouped[line.prodcode] ||= { totalQuantity: 0, totalRevenue: 0 };
                    grouped[line.prodcode].totalQuantity += Number(line.quantity) || 0;
                    grouped[line.prodcode].totalRevenue += amount(line);
                });
                records = Object.entries(grouped)
                    .map(([prodcode, totals]) => ({ prodcode, description: products[prodcode] || prodcode, ...totals }))
                    .sort((a, b) => b.totalRevenue - a.totalRevenue).slice(0, topN);
            } else {
                const grouped = {};
                lines.forEach(line => {
                    grouped[line.transno] ||= {
                        transno: line.transno,
                        salesdate: line.salesdate,
                        customerName: customers[line.custno] || line.custno,
                        employeeName: employees[line.empno] || line.empno,
                        totalSales: 0
                    };
                    grouped[line.transno].totalSales += amount(line);
                });
                records = Object.values(grouped).sort((a, b) => b.totalSales - a.totalSales).slice(0, topN);
            }
        }

        res.json({ records });
    } catch (err) {
        if (err.message.includes('must ') || err.message.includes('cannot ') || err.message.includes('required')) {
            return res.status(400).json({ error: err.message });
        }
        console.error(`Error generating ${reportKey} report:`, err.message);
        res.status(500).json({ error: 'Failed to generate report.' });
    }
});

router.put('/reports/rights/:userId/:reportKey', requireAdmin, async (req, res) => {
    const { userId, reportKey } = req.params;
    if (!reportKeys.has(reportKey)) return res.status(404).json({ error: 'Unknown report.' });
    const { error } = await supabase.rpc('set_module_right', {
        p_actor_user_id: String(req.session.userId),
        p_target_user_id: userId,
        p_module: 'reports',
        p_action: reportActionByKey[reportKey],
        p_granted: true
    });
    if (error) {
        console.error('Error granting report right:', error.message);
        return res.status(500).json({ error: 'Failed to grant report right.' });
    }
    res.status(204).send();
});

router.delete('/reports/rights/:userId/:reportKey', requireAdmin, async (req, res) => {
    const { userId, reportKey } = req.params;
    if (!reportKeys.has(reportKey)) return res.status(404).json({ error: 'Unknown report.' });
    const { error } = await supabase.rpc('set_module_right', {
        p_actor_user_id: String(req.session.userId),
        p_target_user_id: userId,
        p_module: 'reports',
        p_action: reportActionByKey[reportKey],
        p_granted: false
    });
    if (error) {
        console.error('Error revoking report right:', error.message);
        return res.status(500).json({ error: 'Failed to revoke report right.' });
    }
    res.status(204).send();
});

// ---------------------------------------------------------
// GRANULAR RIGHTS MANAGEMENT ROUTES (Protected by requireAdmin)
// ---------------------------------------------------------

router.get('/users/:userId/rights', requireAdmin, async (req, res) => {
    const { userId } = req.params;

    try {
        const { data, error } = await supabase
            .from('user_rights')
            .select('module_name, action_key, is_allowed')
            .eq('user_id', String(userId))
            .eq('is_deleted', false)
            .eq('is_allowed', true);

        if (error) throw error;

        return res.status(200).json({
            success: true,
            modules: rightsModules,
            rights: data || []
        });
    } catch (err) {
        console.error('Error fetching user rights:', err.message);
        return res.status(500).json({ error: 'Failed to load user rights.' });
    }
});

router.put('/users/:id/rights', requireAdmin, async (req, res) => {
    try {
        const requesterRoleId = Number(req.session.roleId);
        const targetUserId = String(req.params.id).trim();
        const body = req.body;

        const { data: targetUser, error: userErr } = await supabase
            .from('app_user')
            .select('user_id, role_id')
            .eq('user_id', targetUserId)
            .maybeSingle();

        if (userErr) throw userErr;
        if (!targetUser) {
            return res.status(404).json({ error: 'Target user not found.' });
        }

        if (requesterRoleId === 2 && Number(targetUser.role_id) === 1) {
            return res.status(403).json({ error: 'Unauthorized: Cannot modify Superadmin permissions.' });
        }

        let rightsToProcess = [];

        if (Array.isArray(body.rights)) {
            rightsToProcess = body.rights;
        } else if (body.module && body.action !== undefined) {
            rightsToProcess = [{
                module_name: body.module,
                action_key: body.action,
                is_allowed: body.granted !== undefined ? body.granted : (body.is_allowed !== undefined ? body.is_allowed : true)
            }];
        }

        if (rightsToProcess.length === 0) {
            return res.status(400).json({ error: 'Invalid payload: no valid rights data provided.' });
        }

        const { data: existingRows, error: fetchRightsErr } = await supabase
            .from('user_rights')
            .select('module_name, action_key')
            .eq('user_id', targetUserId);

        if (fetchRightsErr) throw fetchRightsErr;

        const existingKeys = new Set(
            (existingRows || []).map(r => `${r.module_name}:${r.action_key}`)
        );

        const toInsert = [];
        const toUpdate = [];

        for (const right of rightsToProcess) {
            const moduleName = String(right.module_name || '').trim().toLowerCase();
            const actionKey = String(right.action_key || '').trim();
            if (!moduleName || !actionKey) continue;

            const isAllowed = Boolean(right.is_allowed);
            const key = `${moduleName}:${actionKey}`;

            if (existingKeys.has(key)) {
                toUpdate.push({ module_name: moduleName, action_key: actionKey, is_allowed: isAllowed });
            } else if (isAllowed) {
                toInsert.push({
                    user_id: targetUserId,
                    module_name: moduleName,
                    action_key: actionKey,
                    is_allowed: true,
                    is_deleted: false
                });
            }
        }

        if (toInsert.length > 0) {
            const { error: insertErr } = await supabase
                .from('user_rights')
                .insert(toInsert);
            if (insertErr) throw insertErr;
        }

        for (const row of toUpdate) {
            const { error: updateErr } = await supabase
                .from('user_rights')
                .update({
                    is_allowed: row.is_allowed,
                    is_deleted: !row.is_allowed
                })
                .eq('user_id', targetUserId)
                .eq('module_name', row.module_name)
                .eq('action_key', row.action_key);

            if (updateErr) throw updateErr;
        }

        return res.status(200).json({ success: true, message: 'Rights updated successfully.' });
    } catch (err) {
        console.error('Error updating rights:', err);
        return res.status(500).json({ error: err.message || 'Failed to update rights.' });
    }
});

router.get('/departments', requireAuth, async (req, res) => {
    try {
        const { data: depts, error } = await supabase
            .from('department')
            .select('*')
            .eq('is_deleted', false);

        if (error) throw error;
        res.status(200).json({ departments: depts || [] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

export default router;