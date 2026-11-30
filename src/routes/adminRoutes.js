import express from 'express';
import bcrypt from 'bcryptjs';
import { supabase } from '../config/supabaseClient.js';
import { requireAdmin, requireAuth, requireSuperadmin } from '../middleware/authMiddleware.js';
import { requireAnyRight, requireOneOfRights } from '../middleware/requireRight.js';

const router = express.Router();

const rightsModules = {
    customer: ['add-customer', 'delete-customer', 'edit-customer', 'restore-customer'],
    product: ['add-product', 'delete-product', 'edit-product', 'add-price', 'edit-price', 'delete-price'],
    'human-resources': ['add-job', 'delete-job', 'edit-job', 'add-department', 'delete-department', 'edit-department', 'add-employee', 'delete-employee', 'edit-employee', 'view-job-history', 'add-job-history', 'delete-job-history', 'edit-job-history'],
    sales: ['add-sale', 'edit-sale', 'delete-sale', 'add-sale-detail', 'view-sale-details', 'edit-sale-detail', 'delete-sale-detail'],
    reports: ['top-customers', 'top-products', 'all-employees', 'active-employees', 'employee-job-history', 'top-sales', 'product-master-list']
};

const ALLOWED_PAY_TERMS = new Set(['COD', '30D', '45D', '60D']);
const MAX_CUSTOMER_PAGE_SIZE = 100;
const DEFAULT_CUSTOMER_PAGE_SIZE = 25;

const escapeLikePattern = (value) =>
    value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');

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
            return res.status(403).json({ error: `You do not have permission to perform '${action}'.` });
        }
        next();
    } catch (err) {
        console.error(`Error checking ${module} right:`, err.message);
        return res.status(500).json({ error: 'Unable to verify permission.' });
    }
};

const requireEmployeeRight = action => requireOneOfRights('human-resources', [action]);

// ---------------------------------------------------------
// STANDARD ADMIN & SUPERADMIN ROUTES (Protected by requireAdmin)
// ---------------------------------------------------------

// 1. GET /api/admin/users - Retrieve user directory
router.get('/users', requireAdmin, async (req, res) => {
    try {
        const requesterRoleId = req.session.roleId;

        let query = supabase
            .from('app_user')
            .select('user_id, first_name, last_name, email, role_id, is_blocked, status, stamp');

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
        const { email, password } = req.body;

        const hashedPassword = await bcrypt.hash(password, 10);

        const { data, error } = await supabase
            .from('app_user')
            .insert([{
                email,
                password_hash: hashedPassword,
                role_id: 3, // FORCE new users to be regular users by default
                status: 'active',
                is_blocked: false
            }])
            .select();

        if (error) throw error;

        res.status(201).json({ message: 'User created successfully', user: data[0] });
    } catch (err) {
        console.error('Error creating user:', err.message);
        res.status(500).json({ error: 'Internal server error while creating user.' });
    }
});

// 3. PATCH /api/admin/users/:userId/status - Toggle block/unblock status
router.patch('/users/:userId/status', requireAdmin, async (req, res) => {
    try {
        const requesterRoleId = req.session.roleId;
        const { userId } = req.params;
        const { is_blocked } = req.body;

        const { data: targetUser, error: fetchError } = await supabase
            .from('app_user')
            .select('role_id, is_blocked')
            .eq('user_id', userId)
            .single();

        if (fetchError || !targetUser) {
            return res.status(404).json({ error: 'Target user not found.' });
        }

        if (requesterRoleId === 2 && targetUser.role_id === 1) {
            return res.status(403).json({ error: 'Unauthorized: Cannot modify Superadmin status.' });
        }

        if (targetUser.role_id === 1 && is_blocked === true) {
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

        const { error: updateError } = await supabase
            .from('app_user')
            .update({ is_blocked })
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
            .eq('status', 'pending');

        if (error) throw error;
        res.status(200).json({ users });
    } catch (err) {
        console.error('Error fetching pending users:', err.message);
        res.status(500).json({ error: 'Internal server error while fetching pending users.' });
    }
});

// 5. PATCH /api/admin/users/:userId/approve - Approve pending user
router.patch('/users/:userId/approve', requireSuperadmin, async (req, res) => {
    try {
        const { userId } = req.params;
        const { role_id } = req.body;

        const updatePayload = { status: 'active' };
        if (role_id) updatePayload.role_id = role_id;

        const { data, error } = await supabase
            .from('app_user')
            .update(updatePayload)
            .eq('user_id', userId)
            .select();

        if (error) throw error;
        res.status(200).json({ message: 'User approved and activated successfully.', user: data[0] });
    } catch (err) {
        console.error('Error approving user:', err.message);
        res.status(500).json({ error: 'Internal server error while approving user.' });
    }
});

// 6. PATCH /api/admin/users/:userId/role - Elevate or modify roles
router.patch('/users/:userId/role', requireSuperadmin, async (req, res) => {
    try {
        const { userId } = req.params;
        const { target_role_id } = req.body;
        const currentSessionUserId = req.session.userId;

        if (currentSessionUserId && userId === currentSessionUserId) {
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

// ---------------------------------------------------------
// CUSTOMER MANAGEMENT ROUTES
// ---------------------------------------------------------

router.get('/customers', requireAuth, async (req, res) => {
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
        const { error } = await supabase
            .from('customer')
            .insert([{
                custno,
                custname,
                address,
                payterm,
                stamp: new Date().toISOString(),
                is_blocked: false,
                is_deleted: false
            }]);

        if (error) throw error;

        return res.status(201).json({ success: true, message: 'Customer created successfully.' });
    } catch (err) {
        if (err?.code === '23505') {
            return res.status(409).json({ error: 'Error: customer already exists' });
        }

        console.error('Error creating customer:', err.message);
        return res.status(500).json({ error: 'Failed to create customer: ' + err.message });
    }
});

router.put('/customers/:custno', requireAuth, requireModuleRight('customer', 'edit-customer'), async (req, res) => {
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
        const { data: existing, error: fetchError } = await supabase
            .from('customer')
            .select('custno, is_deleted')
            .eq('custno', custno)
            .maybeSingle();

        if (fetchError) throw fetchError;
        if (!existing) {
            return res.status(404).json({ error: 'Customer not found.' });
        }
        if (existing.is_deleted) {
            return res.status(409).json({ error: 'Soft-deleted customers cannot be edited unless restored first.' });
        }

        const { error } = await supabase
            .from('customer')
            .update({
                custname,
                address,
                payterm,
                stamp: new Date().toISOString()
            })
            .eq('custno', custno);

        if (error) throw error;

        return res.status(200).json({ success: true, message: 'Customer updated successfully.' });
    } catch (err) {
        console.error('Error updating customer:', err.message);
        return res.status(500).json({ error: 'Failed to update customer: ' + err.message });
    }
});
const logCustomerAudit = async ({ actorUserId, action, custno, details }) => {
    try {
        const { error } = await supabase
            .from('audit_log')
            .insert([{
                user_id: actorUserId ? String(actorUserId) : null,
                module_name: 'customer',
                action,
                target_id: custno,
                details: typeof details === 'string' ? details : JSON.stringify(details),
                stamp: new Date().toISOString()
            }]);

        if (error) {
            console.error('Audit log insert warning:', error.message);
        }
    } catch (err) {
        console.error('Audit log error:', err.message);
    }
};

const findBlockingCustomerRecords = async (custno) => {
    const blockers = [];

    // Check active sales records linked to this customer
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

// Soft-delete customer (NEVER physical DELETE)
router.delete(
    '/customers/:custno',
    requireAuth,
    requireModuleRight('customer', 'delete-customer'),
    async (req, res) => {
        const custno = typeof req.params.custno === 'string' ? req.params.custno.trim() : '';
        if (!custno) {
            return res.status(400).json({ error: 'Customer number is required.' });
        }

        try {
            const { data: existing, error: fetchError } = await supabase
                .from('customer')
                .select('custno, custname, is_deleted, deleted_at')
                .eq('custno', custno)
                .maybeSingle();

            if (fetchError) throw fetchError;
            if (!existing) {
                return res.status(404).json({ error: 'Customer not found.' });
            }

            if (existing.is_deleted || existing.deleted_at) {
                return res.status(409).json({ error: 'Customer is already archived.' });
            }

            const blockers = await findBlockingCustomerRecords(custno);
            if (blockers.length > 0) {
                return res.status(409).json({
                    error: `Cannot archive customer ${custno}: ${blockers.map(b => b.reason).join(' ')}`,
                    blockers
                });
            }

            const now = new Date().toISOString();
            const { data: updated, error: updateError } = await supabase
                .from('customer')
                .update({
                    is_deleted: true,
                    deleted_at: now,
                    stamp: now
                })
                .eq('custno', custno)
                .select('custno, custname, is_deleted, deleted_at')
                .single();

            if (updateError) throw updateError;

            await logCustomerAudit({
                actorUserId: req.session.userId,
                action: 'SOFT_DELETE_CUSTOMER',
                custno,
                details: { custname: existing.custname, deleted_at: now }
            });

            return res.status(200).json({
                success: true,
                message: 'Customer archived successfully.',
                customer: updated
            });
        } catch (err) {
            console.error('Error soft-deleting customer:', err.message);
            return res.status(500).json({ error: 'Failed to archive customer: ' + err.message });
        }
    }
);

// Restore archived customer (sets deleted_at = NULL and is_deleted = false)
router.patch(
    '/customers/:custno/restore',
    requireAuth,
    requireModuleRight('customer', 'restore-customer'),
    async (req, res) => {
        const custno = typeof req.params.custno === 'string' ? req.params.custno.trim() : '';
        if (!custno) {
            return res.status(400).json({ error: 'Customer number is required.' });
        }

        try {
            const { data: existing, error: fetchError } = await supabase
                .from('customer')
                .select('custno, custname, is_deleted, deleted_at')
                .eq('custno', custno)
                .maybeSingle();

            if (fetchError) throw fetchError;
            if (!existing) {
                return res.status(404).json({ error: 'Customer not found.' });
            }

            const now = new Date().toISOString();
            const { data: restored, error: restoreError } = await supabase
                .from('customer')
                .update({
                    is_deleted: false,
                    deleted_at: null,
                    stamp: now
                })
                .eq('custno', custno)
                .select('custno, custname, is_deleted, deleted_at')
                .single();

            if (restoreError) throw restoreError;

            await logCustomerAudit({
                actorUserId: req.session.userId,
                action: 'RESTORE_CUSTOMER',
                custno,
                details: { custname: existing.custname, restored_at: now }
            });

            return res.status(200).json({
                success: true,
                message: 'Customer restored successfully.',
                customer: restored
            });
        } catch (err) {
            console.error('Error restoring customer:', err.message);
            return res.status(500).json({ error: 'Failed to restore customer: ' + err.message });
        }
    }
);
router.patch('/customers/:custno/status', requireAuth, requireModuleRight('customer', 'edit-customer'), async (req, res) => {
    const { custno } = req.params;
    const { is_blocked } = req.body;

    try {
        const { error } = await supabase
            .from('customer')
            .update({
                is_blocked: !!is_blocked,
                stamp: new Date().toISOString()
            })
            .eq('custno', custno);

        if (error) throw error;

        res.status(200).json({ success: true, message: 'Customer status updated.' });
    } catch (err) {
        console.error('Error updating status:', err.message);
        res.status(500).json({ error: 'Failed to update status: ' + err.message });
    }
});
// ---------------------------------------------------------
// PRODUCT MANAGEMENT & PRICE HISTORY ROUTES
// ---------------------------------------------------------
const TODAY_ISO = () => new Date().toISOString().slice(0, 10);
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

function hasEditPriceRight(req) {
    const roleId = Number(req.user?.roleId ?? req.session?.roleId ?? 0);
    if (roleId === 1 || roleId === 2) return true;

    const rights =
        req.moduleRights ||
        req.user?.permissions ||
        req.session?.permissions ||
        [];

    return Array.isArray(rights) && (rights.includes('edit-price') || rights.includes('product:edit-price'));
}

async function getActiveProductOrError(prodcode) {
    const { data, error } = await supabase
        .from('product')
        .select('prodcode, is_deleted')
        .eq('prodcode', prodcode)
        .maybeSingle();

    if (error) throw error;
    if (!data) {
        return { ok: false, status: 404, error: `Product "${prodcode}" not found.` };
    }
    if (data.is_deleted) {
        return {
            ok: false,
            status: 409,
            error: `Cannot modify price history for soft-deleted product "${prodcode}".`
        };
    }
    return { ok: true, product: data };
}

router.get('/product', requireAuth, async (req, res) => {
    try {
        const [productsRes, pricesRes] = await Promise.all([
            supabase.from('product').select('prodcode, description, unit').eq('is_deleted', false).order('prodcode'),
            supabase.from('pricehist_active').select('prodcode, unitprice')
        ]);
        if (productsRes.error) throw productsRes.error;
        if (pricesRes.error) throw pricesRes.error;

        const prices = Object.fromEntries((pricesRes.data || []).map(price => [price.prodcode, price.unitprice]));
        res.status(200).json({
            products: (productsRes.data || []).map(product => ({
                ...product,
                unitprice: prices[product.prodcode] ?? null
            }))
        });
    } catch (err) {
        console.error('Error fetching products:', err.message);
        res.status(500).json({ error: 'Failed to load product records: ' + err.message });
    }
});

router.post('/product', requireAuth, requireModuleRight('product', 'add-product'), async (req, res) => {
    const { prodcode, description, unit, unitprice, effdate } = req.body;
    const validUnit = parseValidUnit(unit);
    const decimalPrice = normalizePositiveDecimal(unitprice);
    const effectiveDate = effdate ? normalizeIsoDate(effdate) : TODAY_ISO();

    if (!prodcode?.trim() || !description?.trim() || !validUnit || !decimalPrice) {
        return res.status(400).json({
            error: 'Product code, description, valid unit (ea, pc), and a positive price (> 0) are required.'
        });
    }
    if (!effectiveDate) {
        return res.status(400).json({ error: 'Effective date must be a valid YYYY-MM-DD date.' });
    }

    try {
        const { error: productError } = await supabase.from('product').insert({
            prodcode: prodcode.trim(),
            description: description.trim(),
            unit: validUnit,
            is_deleted: false
        });
        if (productError) throw productError;

        const { error: priceError } = await supabase.from('pricehist').insert({
            prodcode: prodcode.trim(),
            unitprice: decimalPrice,
            effdate: effectiveDate,
            is_deleted: false
        });
        if (priceError) throw priceError;

        res.status(201).json({ success: true, message: 'Product created successfully.' });
    } catch (err) {
        console.error('Error creating product:', err.message);
        res.status(500).json({ error: 'Failed to create product: ' + err.message });
    }
});

router.put('/product/:prodcode', requireAuth, requireModuleRight('product', 'edit-product'), async (req, res) => {
    const { prodcode } = req.params;
    const { description, unit, unitprice, effdate } = req.body;
    const validUnit = parseValidUnit(unit);

    if (!description?.trim() || !validUnit) {
        return res.status(400).json({ error: 'Description and a valid unit (ea, pc) are required.' });
    }

    try {
        const check = await getActiveProductOrError(prodcode);
        if (!check.ok) return res.status(check.status).json({ error: check.error });

        const { error: productError } = await supabase
            .from('product')
            .update({ description: description.trim(), unit: validUnit })
            .eq('prodcode', prodcode)
            .eq('is_deleted', false);
        if (productError) throw productError;

        if (unitprice !== undefined && unitprice !== '') {
            const decimalPrice = normalizePositiveDecimal(unitprice);
            if (!decimalPrice) {
                return res.status(400).json({ error: 'Unit price must be a positive decimal amount (> 0).' });
            }
            const effectiveDate = effdate ? normalizeIsoDate(effdate) : TODAY_ISO();
            if (!effectiveDate) {
                return res.status(400).json({ error: 'Effective date must be a valid YYYY-MM-DD date.' });
            }

            const { error: priceError } = await supabase.from('pricehist').insert({
                prodcode,
                unitprice: decimalPrice,
                effdate: effectiveDate,
                is_deleted: false
            });

            if (priceError) {
                if (priceError.code === '23505') {
                    return res.status(409).json({
                        error: `Conflict: A price entry for ${prodcode} on ${effectiveDate} already exists.`
                    });
                }
                throw priceError;
            }
        }

        res.status(200).json({ success: true, message: 'Product updated successfully.' });
    } catch (err) {
        console.error('Error updating product:', err.message);
        res.status(500).json({ error: 'Failed to update product: ' + err.message });
    }
});

router.delete('/product/:prodcode', requireAuth, requireModuleRight('product', 'delete-product'), async (req, res) => {
    try {
        const { data: product, error } = await supabase
            .from('product')
            .update({ is_deleted: true })
            .eq('prodcode', req.params.prodcode)
            .eq('is_deleted', false)
            .select('prodcode')
            .maybeSingle();
        if (error) throw error;
        if (!product) return res.status(404).json({ error: 'Product not found.' });

        res.status(200).json({ success: true, message: 'Product deleted successfully.' });
    } catch (err) {
        console.error('Error deleting product:', err.message);
        res.status(500).json({ error: 'Failed to delete product: ' + err.message });
    }
});

// GET /api/admin/product/:prodcode/prices
router.get('/product/:prodcode/prices', requireAuth, async (req, res) => {
    const { prodcode } = req.params;
    try {
        const [productRes, historyRes, activeRes] = await Promise.all([
            supabase.from('product').select('prodcode, description, unit, is_deleted').eq('prodcode', prodcode).maybeSingle(),
            supabase.from('pricehist')
                .select('prodcode, effdate, unitprice')
                .eq('prodcode', prodcode)
                .eq('is_deleted', false)
                .order('effdate', { ascending: false }),
            supabase.from('pricehist_active')
                .select('unitprice, effdate')
                .eq('prodcode', prodcode)
                .maybeSingle()
        ]);

        if (productRes.error) throw productRes.error;
        if (historyRes.error) throw historyRes.error;
        if (activeRes.error) throw activeRes.error;
        if (!productRes.data) return res.status(404).json({ error: 'Product not found.' });

        const today = TODAY_ISO();
        const activeEffDate = activeRes.data?.effdate || null;

        const prices = (historyRes.data || []).map(row => ({
            prodcode: row.prodcode,
            effdate: row.effdate,
            unitprice: row.unitprice,
            status: row.effdate === activeEffDate
                ? 'Active'
                : (row.effdate > today ? 'Scheduled' : 'Historical')
        }));

        res.status(200).json({
            product: productRes.data,
            currentPrice: activeRes.data || null,
            prices
        });
    } catch (err) {
        console.error('Error fetching price history:', err.message);
        res.status(500).json({ error: 'Failed to load price history.' });
    }
});

// POST /api/admin/product/:prodcode/prices
router.post('/product/:prodcode/prices', requireAuth, requireModuleRight('product', 'add-price'), async (req, res) => {
    const { prodcode } = req.params;
    const { unitprice, effdate } = req.body;

    const decimalPrice = normalizePositiveDecimal(unitprice);
    const effectiveDate = normalizeIsoDate(effdate);

    if (!decimalPrice) {
        return res.status(400).json({ error: 'Price amount must be greater than 0.' });
    }
    if (!effectiveDate) {
        return res.status(400).json({ error: 'A valid effective date (YYYY-MM-DD) is required.' });
    }

    try {
        const check = await getActiveProductOrError(prodcode);
        if (!check.ok) return res.status(check.status).json({ error: check.error });

        const { data: existing, error: dupError } = await supabase
            .from('pricehist')
            .select('effdate')
            .eq('prodcode', prodcode)
            .eq('effdate', effectiveDate)
            .eq('is_deleted', false)
            .maybeSingle();
        if (dupError) throw dupError;

        if (existing) {
            return res.status(409).json({
                error: `Conflict: A price entry already exists for product ${prodcode} on effective date ${effectiveDate}.`
            });
        }

        const { error: insertError } = await supabase
            .from('pricehist')
            .insert({
                prodcode,
                unitprice: decimalPrice,
                effdate: effectiveDate,
                is_deleted: false
            });

        if (insertError) {
            if (insertError.code === '23505') {
                return res.status(409).json({
                    error: `Conflict: A price entry already exists for product ${prodcode} on effective date ${effectiveDate}.`
                });
            }
            throw insertError;
        }

        res.status(201).json({ success: true, message: 'Price entry added successfully.' });
    } catch (err) {
        console.error('Error adding price entry:', err.message);
        res.status(500).json({ error: 'Failed to add price entry.' });
    }
});

// PUT /api/admin/product/:prodcode/prices/:effdate
router.put('/product/:prodcode/prices/:effdate', requireAuth, requireModuleRight('product', 'edit-price'), async (req, res) => {
    const { prodcode, effdate: rawOriginalEffdate } = req.params;
    const { unitprice, effdate: rawNewEffdate } = req.body;

    const originalEffdate = normalizeIsoDate(rawOriginalEffdate);
    const targetEffdate = rawNewEffdate ? normalizeIsoDate(rawNewEffdate) : originalEffdate;
    const decimalPrice = normalizePositiveDecimal(unitprice);

    if (!decimalPrice) {
        return res.status(400).json({ error: 'Price amount must be greater than 0.' });
    }
    if (!originalEffdate || !targetEffdate) {
        return res.status(400).json({ error: 'Valid effective dates (YYYY-MM-DD) are required.' });
    }

    try {
        const check = await getActiveProductOrError(prodcode);
        if (!check.ok) return res.status(check.status).json({ error: check.error });

        if (targetEffdate !== originalEffdate) {
            const { data: conflict, error: conflictErr } = await supabase
                .from('pricehist')
                .select('effdate')
                .eq('prodcode', prodcode)
                .eq('effdate', targetEffdate)
                .eq('is_deleted', false)
                .maybeSingle();
            if (conflictErr) throw conflictErr;

            if (conflict) {
                return res.status(409).json({
                    error: `Conflict: A price entry already exists for product ${prodcode} on effective date ${targetEffdate}.`
                });
            }
        }

        const { data: updated, error: updateError } = await supabase
            .from('pricehist')
            .update({ unitprice: decimalPrice, effdate: targetEffdate })
            .eq('prodcode', prodcode)
            .eq('effdate', originalEffdate)
            .eq('is_deleted', false)
            .select('prodcode, effdate, unitprice')
            .maybeSingle();

        if (updateError) {
            if (updateError.code === '23505') {
                return res.status(409).json({
                    error: `Conflict: A price entry already exists for product ${prodcode} on effective date ${targetEffdate}.`
                });
            }
            throw updateError;
        }
        if (!updated) {
            return res.status(404).json({ error: 'Price entry not found.' });
        }

        res.status(200).json({ success: true, message: 'Price entry updated successfully.', price: updated });
    } catch (err) {
        console.error('Error updating price entry:', err.message);
        res.status(500).json({ error: 'Failed to update price entry.' });
    }
});

// DELETE /api/admin/product/:prodcode/prices/:effdate
router.delete('/product/:prodcode/prices/:effdate', requireAuth, requireModuleRight('product', 'delete-price'), async (req, res) => {
    const { prodcode } = req.params;
    const effdate = normalizeIsoDate(req.params.effdate);
    if (!effdate) {
        return res.status(400).json({ error: 'Invalid effective date format.' });
    }

    try {
        const check = await getActiveProductOrError(prodcode);
        if (!check.ok) return res.status(check.status).json({ error: check.error });

        const { data: deletedRow, error: deleteError } = await supabase
            .from('pricehist')
            .update({ is_deleted: true })
            .eq('prodcode', prodcode)
            .eq('effdate', effdate)
            .eq('is_deleted', false)
            .select('prodcode, effdate')
            .maybeSingle();

        if (deleteError) throw deleteError;
        if (!deletedRow) {
            return res.status(404).json({ error: 'Price entry not found.' });
        }

        const { data: revertedActive, error: activeError } = await supabase
            .from('pricehist_active')
            .select('unitprice, effdate')
            .eq('prodcode', prodcode)
            .maybeSingle();
        if (activeError) throw activeError;

        res.status(200).json({
            success: true,
            message: 'Price entry deleted successfully.',
            currentPrice: revertedActive || null
        });
    } catch (err) {
        console.error('Error deleting price entry:', err.message);
        res.status(500).json({ error: 'Failed to delete price entry.' });
    }
});

router.get(
    ['/products', '/product'],
    requireAuth,
    async (req, res) => {
        const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
        const unit = typeof req.query.unit === 'string' ? req.query.unit.trim() : '';
        const status = String(req.query.status || 'all').toLowerCase();
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 8));
        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;
        const today = TODAY_ISO();

        try {
            let query = supabase
                .from('product')
                .select('prodcode, description, unit, is_deleted', { count: 'exact' });

            // Support 'inactive', 'deleted', and 'archived'
            if (status === 'inactive' || status === 'deleted' || status === 'archived') {
                query = query.eq('is_deleted', true);
            } else if (status === 'active') {
                query = query.eq('is_deleted', false);
            }

            // Case-insensitive search on product code or description
            if (q) {
                const escaped = q.replace(/[%_,]/g, '');
                query = query.or(`prodcode.ilike.%${escaped}%,description.ilike.%${escaped}%`);
            }

            // Unit of measure filter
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

            // Single batch query for active prices from pricehist (no N+1)
            const prodCodes = products.map(p => p.prodcode);
            const { data: priceRows, error: priceError } = await supabase
                .from('pricehist')
                .select('prodcode, unitprice, effdate, is_deleted')
                .in('prodcode', prodCodes)
                .eq('is_deleted', false)
                .lte('effdate', today);

            if (priceError) throw priceError;

            // Pick the latest effective price per product as of today
            const activePriceByProd = new Map();
            for (const row of priceRows || []) {
                const current = activePriceByProd.get(row.prodcode);
                if (!current || String(row.effdate) > String(current.effdate)) {
                    activePriceByProd.set(row.prodcode, row);
                }
            }

            const formatDecimalStr = (val) => {
                if (val === null || val === undefined || val === '') return null;
                const str = String(val).trim();
                if (!/^\d+(\.\d+)?$/.test(str)) return null;
                const [whole, frac = ''] = str.split('.');
                return `${whole}.${frac.padEnd(2, '0').slice(0, 2)}`;
            };

            const enriched = products.map(p => {
                const activePriceRow = activePriceByProd.get(p.prodcode);
                const formattedPrice = formatDecimalStr(activePriceRow?.unitprice);
                const isArchived = Boolean(p.is_deleted);

                return {
                    ...p,
                    status: isArchived ? 'Inactive' : 'Active',
                    unitprice: formattedPrice,
                    active_price: formattedPrice,
                    price_label: formattedPrice ?? 'No active price'
                };
            });

            return res.status(200).json({
                products: enriched,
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

router.post('/product', requireAuth, requireModuleRight('product', 'add-product'), async (req, res) => {
    const { prodcode, description, unit, unitprice } = req.body;
    const cleanCode = typeof prodcode === 'string' ? prodcode.trim() : '';
    const cleanDesc = typeof description === 'string' ? description.trim() : '';
    const validUnit = parseValidUnit(unit);
    const price = Number(unitprice);

    if (!cleanCode || !cleanDesc || !validUnit || !Number.isFinite(price) || price < 0) {
        return res.status(400).json({
            error: `Product code, description, valid unit (${ALLOWED_UNITS.join(', ')}), and a non-negative price are required.`
        });
    }

    try {
        const { data: existingActive, error: dupError } = await supabase
            .from('product')
            .select('prodcode')
            .ilike('prodcode', cleanCode)
            .eq('is_deleted', false)
            .maybeSingle();

        if (dupError) throw dupError;
        if (existingActive) {
            return res.status(409).json({
                error: `Product code "${cleanCode}" already exists.`
            });
        }

        const { error: rpcError } = await supabase.rpc('create_product_with_price', {
            p_prodcode: cleanCode,
            p_description: cleanDesc,
            p_unit: validUnit,
            p_unitprice: price,
            p_effdate: TODAY_ISO()
        });

        if (rpcError) {
            if (rpcError.code === '23505' || String(rpcError.message).includes('DUPLICATE_ACTIVE_PRODUCT')) {
                return res.status(409).json({ error: `Product code "${cleanCode}" already exists.` });
            }
            if (rpcError.code === '23514' || rpcError.code === '22P02') {
                return res.status(400).json({ error: 'Invalid unit or product data.' });
            }
            throw rpcError;
        }

        res.status(201).json({ success: true, message: 'Product created successfully.' });
    } catch (err) {
        console.error('Error creating product:', err.message);
        res.status(500).json({ error: 'Failed to create product: ' + err.message });
    }
});

router.put('/product/:prodcode', requireAuth, requireModuleRight('product', 'edit-product'), async (req, res) => {
    const cleanCode = typeof req.params.prodcode === 'string' ? req.params.prodcode.trim() : '';
    const { description, unit, unitprice } = req.body;
    const cleanDesc = typeof description === 'string' ? description.trim() : '';
    const validUnit = parseValidUnit(unit);
    const hasPriceInput = unitprice !== undefined && unitprice !== '';
    const price = hasPriceInput ? Number(unitprice) : null;

    if (!cleanCode || !cleanDesc || !validUnit) {
        return res.status(400).json({
            error: `Description and a valid unit (${ALLOWED_UNITS.join(', ')}) are required.`
        });
    }
    if (hasPriceInput && (!Number.isFinite(price) || price < 0)) {
        return res.status(400).json({ error: 'Unit price must be a valid non-negative number.' });
    }
    if (hasPriceInput && !hasEditPriceRight(req)) {
        return res.status(403).json({
            error: 'Forbidden: You do not have permission (edit-price) to modify product prices.'
        });
    }

    try {
        const { data: product, error: productError } = await supabase
            .from('product')
            .update({ description: cleanDesc, unit: validUnit })
            .eq('prodcode', cleanCode)
            .eq('is_deleted', false)
            .select('prodcode')
            .maybeSingle();

        if (productError) {
            if (productError.code === '23514') {
                return res.status(400).json({ error: 'Invalid unit value for product.' });
            }
            throw productError;
        }

        if (!product) return res.status(404).json({ error: 'Product not found.' });

        if (hasPriceInput) {
            const today = TODAY_ISO();
            const { error: priceError } = await supabase
                .from('pricehist')
                .upsert(
                    {
                        prodcode: cleanCode,
                        unitprice: price,
                        effdate: today,
                        is_deleted: false
                    },
                    { onConflict: 'prodcode,effdate' }
                );

            if (priceError) throw priceError;
        }

        res.status(200).json({ success: true, message: 'Product updated successfully.' });
    } catch (err) {
        console.error('Error updating product:', err.message);
        res.status(500).json({ error: 'Failed to update product: ' + err.message });
    }
});

router.delete('/product/:prodcode', requireAuth, requireModuleRight('product', 'delete-product'), async (req, res) => {
    const prodcode = typeof req.params.prodcode === 'string' ? req.params.prodcode.trim() : '';
    if (!prodcode) {
        return res.status(400).json({ error: 'Product code is required.' });
    }

    try {
        // 1. Check for active child records before soft-deleting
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

        // 2. Soft-delete only (never hard DELETE)
        const { data: product, error } = await supabase
            .from('product')
            .update({ is_deleted: true })
            .eq('prodcode', prodcode)
            .eq('is_deleted', false)
            .select('prodcode')
            .maybeSingle();

        if (error) throw error;
        if (!product) return res.status(404).json({ error: 'Product not found.' });

        res.status(200).json({ success: true, message: 'Product deleted successfully.' });
    } catch (err) {
        console.error('Error deleting product:', err.message);
        res.status(500).json({ error: 'Failed to delete product: ' + err.message });
    }
});

router.patch('/product/:prodcode/restore', requireAuth, requireModuleRight('product', 'edit-product'), async (req, res) => {
    const prodcode = typeof req.params.prodcode === 'string' ? req.params.prodcode.trim() : '';
    if (!prodcode) {
        return res.status(400).json({ error: 'Product code is required.' });
    }

    try {
        const { data: target, error: targetError } = await supabase
            .from('product')
            .select('prodcode, is_deleted')
            .eq('prodcode', prodcode)
            .maybeSingle();

        if (targetError) throw targetError;
        if (!target) {
            return res.status(404).json({ error: `Product "${prodcode}" not found.` });
        }
        if (!target.is_deleted) {
            return res.status(400).json({ error: `Product "${prodcode}" is already active.` });
        }

        // Guardrail: block restore if an active product already uses this code
        const { data: activeDup, error: dupError } = await supabase
            .from('product')
            .select('prodcode')
            .ilike('prodcode', prodcode)
            .eq('is_deleted', false)
            .maybeSingle();

        if (dupError) throw dupError;
        if (activeDup) {
            return res.status(409).json({
                error: `Cannot restore "${prodcode}" because an active product with that code already exists.`
            });
        }

        const { data: restored, error: restoreError } = await supabase
            .from('product')
            .update({ is_deleted: false })
            .eq('prodcode', prodcode)
            .eq('is_deleted', true)
            .select('prodcode, description, unit, is_deleted')
            .maybeSingle();

        if (restoreError) throw restoreError;
        if (!restored) {
            return res.status(404).json({ error: `Inactive product "${prodcode}" could not be restored.` });
        }

        return res.status(200).json({
            success: true,
            message: `Product "${prodcode}" restored to active status.`,
            product: restored
        });
    } catch (err) {
        console.error('Error restoring product:', err.message);
        return res.status(500).json({ error: 'Failed to restore product: ' + err.message });
    }
});

// List active price history entries for a product (ordered newest effdate first)
router.get('/product/:prodcode/prices', requireAuth, async (req, res) => {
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

        const { data: prices, error: priceError } = await supabase
            .from('pricehist')
            .select('prodcode, unitprice, effdate, is_deleted')
            .eq('prodcode', prodcode)
            .eq('is_deleted', false)
            .order('effdate', { ascending: false });

        if (priceError) throw priceError;

        return res.status(200).json({
            product,
            prices: prices || []
        });
    } catch (err) {
        console.error('Error loading price history:', err.message);
        return res.status(500).json({ error: 'Failed to load price history: ' + err.message });
    }
});

// Add a new price history entry (> 0, past/today/future effdate) -> 409 on duplicate effdate
router.post('/product/:prodcode/prices', requireAuth, requireModuleRight('product', 'edit-price'), async (req, res) => {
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
            .select('prodcode, effdate')
            .eq('prodcode', prodcode)
            .eq('effdate', effdate)
            .eq('is_deleted', false)
            .maybeSingle();

        if (dupError) throw dupError;
        if (existing) {
            return res.status(409).json({
                error: `A price entry for "${prodcode}" on effective date ${effdate} already exists.`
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

        if (insertError) {
            if (insertError.code === '23505') {
                return res.status(409).json({
                    error: `A price entry for "${prodcode}" on effective date ${effdate} already exists.`
                });
            }
            throw insertError;
        }

        return res.status(201).json({
            success: true,
            message: 'Price entry added successfully.',
            price: created
        });
    } catch (err) {
        console.error('Error creating price entry:', err.message);
        return res.status(500).json({ error: 'Failed to create price entry: ' + err.message });
    }
});

// Edit an existing price history entry (identified by original effdate)
router.put('/product/:prodcode/prices/:effdate', requireAuth, requireModuleRight('product', 'edit-price'), async (req, res) => {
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
        const prodCheck = await getActiveProductOrError(prodcode);
        if (!prodCheck.ok) {
            return res.status(prodCheck.status).json({ error: prodCheck.error });
        }

        if (nextEffDate !== originalEffDate) {
            const { data: conflict, error: conflictError } = await supabase
                .from('pricehist')
                .select('prodcode, effdate')
                .eq('prodcode', prodcode)
                .eq('effdate', nextEffDate)
                .eq('is_deleted', false)
                .maybeSingle();

            if (conflictError) throw conflictError;
            if (conflict) {
                return res.status(409).json({
                    error: `A price entry for "${prodcode}" on effective date ${nextEffDate} already exists.`
                });
            }
        }

        const { data: updated, error: updateError } = await supabase
            .from('pricehist')
            .update({ unitprice, effdate: nextEffDate })
            .eq('prodcode', prodcode)
            .eq('effdate', originalEffDate)
            .eq('is_deleted', false)
            .select('prodcode, unitprice, effdate, is_deleted')
            .maybeSingle();

        if (updateError) {
            if (updateError.code === '23505') {
                return res.status(409).json({
                    error: `A price entry for "${prodcode}" on effective date ${nextEffDate} already exists.`
                });
            }
            throw updateError;
        }
        if (!updated) {
            return res.status(404).json({ error: 'Active price entry not found.' });
        }

        return res.status(200).json({
            success: true,
            message: 'Price entry updated successfully.',
            price: updated
        });
    } catch (err) {
        console.error('Error updating price entry:', err.message);
        return res.status(500).json({ error: 'Failed to update price entry: ' + err.message });
    }
});

// Soft-delete an erroneous or future-scheduled price entry
router.delete('/product/:prodcode/prices/:effdate', requireAuth, requireModuleRight('product', 'edit-price'), async (req, res) => {
    const prodcode = typeof req.params.prodcode === 'string' ? req.params.prodcode.trim() : '';
    const effdate = normalizeIsoDate(req.params.effdate);

    if (!prodcode || !effdate) {
        return res.status(400).json({ error: 'Product code and valid YYYY-MM-DD effective date are required.' });
    }

    try {
        const prodCheck = await getActiveProductOrError(prodcode);
        if (!prodCheck.ok) {
            return res.status(prodCheck.status).json({ error: prodCheck.error });
        }

        const { data: deletedRow, error: deleteError } = await supabase
            .from('pricehist')
            .update({ is_deleted: true })
            .eq('prodcode', prodcode)
            .eq('effdate', effdate)
            .eq('is_deleted', false)
            .select('prodcode, effdate, is_deleted')
            .maybeSingle();

        if (deleteError) throw deleteError;
        if (!deletedRow) {
            return res.status(404).json({ error: 'Active price entry not found.' });
        }

        return res.status(200).json({
            success: true,
            message: `Price entry for ${effdate} deleted.`
        });
    } catch (err) {
        console.error('Error deleting price entry:', err.message);
        return res.status(500).json({ error: 'Failed to delete price entry: ' + err.message });
    }
});

// ---------------------------------------------------------
// HUMAN RESOURCES ROUTES
// ---------------------------------------------------------

router.get('/employees', requireAuth, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('employee')
            .select('empno, firstname, lastname, jobcode, deptcode, gender, hiredate, sepdate')
            .eq('is_deleted', false)
            .order('empno');
        if (error) throw error;

        res.json({
            employees: (data || []).map(employee => ({
                ...employee,
                empname: `${employee.firstname || ''} ${employee.lastname || ''}`.trim()
            }))
        });
    } catch (err) {
        console.error('Error fetching employees:', err.message);
        res.status(500).json({ error: 'Failed to load employee records.' });
    }
});

router.post('/employees', requireAuth, requireEmployeeRight('add-employee'), async (req, res) => {
    const { empno, empname, jobcode, deptcode } = req.body;
    const [firstname, ...lastParts] = String(empname || '').trim().split(/\s+/);
    const lastname = lastParts.join(' ');

    if (!empno?.trim() || !firstname || !lastname || !jobcode?.trim() || !deptcode?.trim()) {
        return res.status(400).json({ error: 'Employee number, name, job, and department are required.' });
    }

    try {
        const { error } = await supabase.from('employee').insert({
            empno: empno.trim(),
            firstname,
            lastname,
            jobcode: jobcode.trim(),
            deptcode: deptcode.trim(),
            is_deleted: false
        });
        if (error) throw error;
        res.status(201).json({ success: true, message: 'Employee created successfully.' });
    } catch (err) {
        console.error('Error creating employee:', err.message);
        res.status(500).json({ error: 'Failed to create employee record.' });
    }
});

router.put('/employees/:empno', requireAuth, requireEmployeeRight('edit-employee'), async (req, res) => {
    const { empname, jobcode, deptcode } = req.body;
    const [firstname, ...lastParts] = String(empname || '').trim().split(/\s+/);
    const lastname = lastParts.join(' ');

    if (!firstname || !lastname || !jobcode?.trim() || !deptcode?.trim()) {
        return res.status(400).json({ error: 'Employee name, job, and department are required.' });
    }

    try {
        const { data, error } = await supabase
            .from('employee')
            .update({ firstname, lastname, jobcode: jobcode.trim(), deptcode: deptcode.trim() })
            .eq('empno', req.params.empno)
            .eq('is_deleted', false)
            .select('empno')
            .maybeSingle();
        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Employee not found.' });
        res.json({ success: true, message: 'Employee updated successfully.' });
    } catch (err) {
        console.error('Error updating employee:', err.message);
        res.status(500).json({ error: 'Failed to update employee record.' });
    }
});

router.delete('/employees/:empno', requireAuth, requireEmployeeRight('delete-employee'), async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('employee')
            .update({ is_deleted: true })
            .eq('empno', req.params.empno)
            .eq('is_deleted', false)
            .select('empno')
            .maybeSingle();
        if (error) throw error;
        if (!data) return res.status(404).json({ error: 'Employee not found.' });
        res.json({ success: true, message: 'Employee deleted successfully.' });
    } catch (err) {
        console.error('Error deleting employee:', err.message);
        res.status(500).json({ error: 'Failed to delete employee record.' });
    }
});

// ---------------------------------------------------------
// SALES MANAGEMENT ROUTES
// ---------------------------------------------------------

router.get('/sales/options', requireAuth, async (req, res) => {
    try {
        const [customerRes, employeeRes, productRes] = await Promise.all([
            supabase.from('customer_active').select('custno, custname').order('custname'),
            supabase.from('employee_active').select('empno, firstname, lastname').order('lastname'),
            supabase.from('pricehist_active').select('prodcode').order('prodcode')
        ]);

        if (customerRes.error) throw customerRes.error;
        if (employeeRes.error) throw employeeRes.error;
        if (productRes.error) throw productRes.error;

        const products = [...new Set((productRes.data || []).map(product => product.prodcode))].map(prodcode => ({
            prodcode
        }));

        res.status(200).json({
            customers: customerRes.data || [],
            employees: (employeeRes.data || []).map(employee => ({
                empno: employee.empno,
                empname: `${employee.firstname || ''} ${employee.lastname || ''}`.trim()
            })),
            products
        });
    } catch (err) {
        console.error('Error fetching sales options:', err.message);
        res.status(500).json({ error: 'Failed to load sales form options.' });
    }
});

router.post('/sales', requireAuth, requireModuleRight('sales', 'add-sale'), async (req, res) => {
    const { custno, empno, items } = req.body;

    if (!custno || !empno || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
            error: 'Customer, employee, and at least one sale item are required.'
        });
    }

    const normalizedItems = items.map(item => ({
        prodcode: typeof item?.prodcode === 'string' ? item.prodcode.trim() : '',
        quantity: Number(item?.quantity)
    }));

    if (normalizedItems.some(item => !item.prodcode || !Number.isInteger(item.quantity) || item.quantity <= 0)) {
        return res.status(400).json({
            error: 'Each sale item must include a product code and a positive whole-number quantity.'
        });
    }

    try {
        const [customerRes, employeeRes, priceRes] = await Promise.all([
            supabase.from('customer_active').select('custno').eq('custno', custno).maybeSingle(),
            supabase.from('employee_active').select('empno').eq('empno', empno).maybeSingle(),
            supabase.from('pricehist_active').select('prodcode').in(
                'prodcode',
                [...new Set(normalizedItems.map(item => item.prodcode))]
            )
        ]);

        if (customerRes.error) throw customerRes.error;
        if (employeeRes.error) throw employeeRes.error;
        if (priceRes.error) throw priceRes.error;
        if (!customerRes.data) return res.status(400).json({ error: 'Selected customer is not active.' });
        if (!employeeRes.data) return res.status(400).json({ error: 'Selected employee is not active.' });

        const activeProducts = new Set((priceRes.data || []).map(product => product.prodcode));
        const missingProduct = normalizedItems.find(item => !activeProducts.has(item.prodcode));
        if (missingProduct) {
            return res.status(400).json({ error: `Product ${missingProduct.prodcode} is not active or has no price.` });
        }

        const transno = `TR-${Date.now()}-${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;
        const { data: sale, error: saleError } = await supabase.rpc('create_sale_transaction', {
            p_transno: transno,
            p_salesdate: new Date().toISOString().slice(0, 10),
            p_custno: custno,
            p_empno: empno,
            p_items: normalizedItems
        });

        if (saleError) throw saleError;

        res.status(201).json({ success: true, sale });
    } catch (err) {
        console.error('Error creating sale:', err.message);
        res.status(500).json({ error: 'Failed to create sale transaction.' });
    }
});

router.get('/sales', requireAuth, async (req, res) => {
    try {
        const { data: salesRecords, error: salesError } = await supabase
            .from('sales')
            .select('transno, salesdate, custno, empno, stamp, is_deleted')
            .order('salesdate', { ascending: false });

        if (salesError) throw salesError;

        const [customerRes, employeeRes, lineRes, priceRes] = await Promise.all([
            supabase.from('customer_active').select('custno, custname'),
            supabase.from('employee_active').select('empno, firstname, lastname'),
            supabase.from('salesdetail_active').select('transno, prodcode, quantity'),
            supabase.from('pricehist_active').select('prodcode, unitprice, effdate').order('effdate', { ascending: false })
        ]);

        if (customerRes.error) throw customerRes.error;
        if (employeeRes.error) throw employeeRes.error;
        if (lineRes.error) throw lineRes.error;
        if (priceRes.error) throw priceRes.error;

        const customerMap = {};
        (customerRes.data || []).forEach(c => { customerMap[c.custno] = c.custname; });

        const employeeMap = {};
        (employeeRes.data || []).forEach(e => {
            employeeMap[e.empno] = `${e.firstname || ''} ${e.lastname || ''}`.trim();
        });

        const latestPrices = {};
        (priceRes.data || []).forEach(p => {
            if (!latestPrices[p.prodcode]) {
                latestPrices[p.prodcode] = Number(p.unitprice) || 0;
            }
        });

        const totalsMap = {};
        (lineRes.data || []).forEach(item => {
            const unitPrice = latestPrices[item.prodcode] || 0;
            const lineTotal = (Number(item.quantity) || 0) * unitPrice;
            totalsMap[item.transno] = (totalsMap[item.transno] || 0) + lineTotal;
        });

        const formattedSales = (salesRecords || []).map(sale => {
            const isDeleted = sale.is_deleted === true;
            const computedTotal = isDeleted ? 0.00 : (totalsMap[sale.transno] || 0.00);

            return {
                transno: sale.transno,
                salesdate: sale.salesdate,
                custno: sale.custno,
                customerName: customerMap[sale.custno] || sale.custno,
                empno: sale.empno,
                employeeName: employeeMap[sale.empno] || sale.empno,
                status: isDeleted ? 'Deleted' : 'Completed',
                stamp: sale.stamp,
                totalSales: computedTotal
            };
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
    if (value < '2010-01-01' || value > '2011-12-31') {
        throw new Error(`${field} must be between 2010-01-01 and 2011-12-31.`);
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
            const { data, error } = await supabase
                .from('employee_job_history')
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
                salary: row.salary
            }));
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
                supabase.from('salesdetail').select('transno, prodcode, quantity'),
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
                        lineTotal: (Number(detail.quantity) || 0) * (Number(price?.unitprice) || 0)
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
        const targetUserId = req.params.id;
        const body = req.body;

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

        for (const right of rightsToProcess) {
            const { error: upsertError } = await supabase
                .from('user_rights')
                .upsert({
                    user_id: targetUserId,
                    module_name: right.module_name,
                    action_key: right.action_key,
                    is_allowed: right.is_allowed,
                    is_deleted: !right.is_allowed,
                    stamp: new Date()
                }, { onConflict: 'user_id,module_name,action_key' });

            if (upsertError) {
                console.error('Supabase upsert error:', upsertError);
                throw upsertError;
            }
        }

        return res.status(200).json({ success: true, message: 'Rights updated successfully.' });
    } catch (err) {
        console.error('Error updating rights:', err);
        return res.status(500).json({ error: err.message });
    }
});

// ---------------------------------------------------------
// ADDITIONAL REPORTS & LOOKUP ROUTES
// ---------------------------------------------------------

router.get('/reports/top-customers', requireAuth, async (req, res) => {
    try {
        const { topN = 10 } = req.query;
        const { data, error } = await supabase
            .from('sales_summary_view')
            .select('custno, custname, totalSales')
            .order('totalSales', { ascending: false })
            .limit(Number(topN));

        if (error) throw error;
        return res.status(200).json({ records: data || [] });
    } catch (err) {
        console.error('Error fetching top customers:', err);
        return res.status(500).json({ error: 'Failed to generate top customers report.' });
    }
});

router.get('/reports/product-master', requireAuth, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('app_product')
            .select('prodcode, description, unit, unitprice')
            .order('prodcode', { ascending: true });

        if (error) throw error;
        return res.status(200).json({ records: data || [] });
    } catch (err) {
        console.error('Error fetching product master:', err);
        return res.status(500).json({ error: 'Failed to generate product master list.' });
    }
});

router.get('/reports/top-products', requireAuth, async (req, res) => {
    try {
        const { topN = 10 } = req.query;
        const { data, error } = await supabase
            .from('product_sales_summary')
            .select('prodcode, description, totalQuantity, totalRevenue')
            .order('totalRevenue', { ascending: false })
            .limit(Number(topN));

        if (error) throw error;
        return res.status(200).json({ records: data || [] });
    } catch (err) {
        console.error('Error fetching top products:', err);
        return res.status(500).json({ error: 'Failed to generate top products report.' });
    }
});

router.get('/reports/active-employees', requireAuth, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('app_employee')
            .select('empno, firstname, lastname, gender, hiredate, sepdate')
            .is('sepdate', null)
            .order('empno', { ascending: true });

        if (error) throw error;
        return res.status(200).json({ records: data || [] });
    } catch (err) {
        console.error('Error fetching active employees:', err);
        return res.status(500).json({ error: 'Failed to fetch active employees.' });
    }
});

router.get('/reports/all-employees', requireAuth, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from('app_employee')
            .select('empno, firstname, lastname, gender, hiredate, sepdate')
            .order('empno', { ascending: true });

        if (error) throw error;
        return res.status(200).json({ records: data || [] });
    } catch (err) {
        console.error('Error fetching all employees:', err);
        return res.status(500).json({ error: 'Failed to fetch employee roster.' });
    }
});

router.get('/reports/employee-history', requireAuth, async (req, res) => {
    try {
        const { empNo } = req.query;
        if (!empNo) {
            return res.status(400).json({ error: 'empno is required' });
        }

        const { data: emp, error: empErr } = await supabase
            .from('employee')
            .select('*')
            .eq('empno', empNo)
            .single();

        if (empErr) throw empErr;

        const { data: history, error: histErr } = await supabase
            .from('jobhistory')
            .select('*')
            .eq('empno', empNo)
            .eq('is_deleted', false)
            .order('effdate', { ascending: false });

        if (histErr) throw histErr;

        const fullName = `${emp.firstname || emp.empname || ''} ${emp.lastname || ''}`.trim();

        const records = (history || []).map(h => ({
            empno: emp.empno,
            empName: fullName,
            jobcode: h.jobcode,
            deptcode: h.deptcode,
            effdate: h.effdate,
            salary: h.salary
        }));

        res.json({ records });
    } catch (err) {
        console.error('Error in employee-history report:', err);
        res.status(500).json({ error: 'Failed to generate report.' });
    }
});

router.get('/reports/top-sales', requireAuth, async (req, res) => {
    try {
        const { topN = 10 } = req.query;
        const { data, error } = await supabase
            .from('sales_transactions_view')
            .select('transno, salesdate, customerName, employeeName, totalSales')
            .order('totalSales', { ascending: false })
            .limit(Number(topN));

        if (error) throw error;
        return res.status(200).json({ records: data || [] });
    } catch (err) {
        console.error('Error fetching top sales:', err);
        return res.status(500).json({ error: 'Failed to load top sales.' });
    }
});

router.get('/jobs', requireAuth, async (req, res) => {
    try {
        const { data, error } = await supabase.from('job').select('*');
        if (error) throw error;
        res.json({ jobs: data });
    } catch (err) {
        res.status(500).json({ error: err.message });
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