import 'dotenv/config';
import express from 'express';
import cookieSession from 'cookie-session';
import path from 'path';
import { fileURLToPath } from 'url';
import authRoutes from './src/routes/authRoutes.js';
import { supabase } from './src/config/supabaseClient.js';
import { requireAuth } from './src/middleware/authMiddleware.js';
import adminRoutes from './src/routes/adminRoutes.js';
import { requireAnyRight } from './src/middleware/requireRight.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;

// 1. Core Global Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 2. Cookie-Based Session Middleware (Persists across Vercel serverless functions)
app.use(
  cookieSession({
    name: 'lovelace_session',
    keys: [process.env.SESSION_SECRET || 'your-super-secret-key-change-in-production'],
    maxAge: 1000 * 60 * 60 * 24, // 1 day
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    sameSite: 'lax'
  })
);

// 3. Protected Page Route (Reports)
app.get(['/reports', '/reports.html', '/user-reports.html'], requireAnyRight('reports'), (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'pages', 'reports.html'));
});

// 4. Static Asset & Page Serving (supports both /landingpage.html and /pages/landingpage.html)
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(path.join(__dirname, 'public', 'pages')));

// 5. Clean Extensionless Page Routes for All 14 Consolidated Pages
const pages = [
  'customers',
  'dashboard',
  'forgotpassword',
  'hr',
  'landingpage',
  'login',
  'passwordreset',
  'products',
  'reports',
  'sales',
  'set-password',
  'signup',
  'terms',
  'users'
];

pages.forEach((page) => {
  app.get(`/${page}`, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', `${page}.html`));
  });
});

// Root '/' -> landingpage.html
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'pages', 'landingpage.html'));
});

// 6. API Routes
app.use('/api/auth', authRoutes);
app.use('/api/admin/reports', requireAnyRight('reports'));
app.use('/api/admin', adminRoutes);

app.get('/api/dashboard', requireAuth, (req, res) => {
  supabase
    .from('user_rights')
    .select('module_name, action_key, is_allowed')
    .eq('user_id', String(req.session.userId))
    .eq('is_deleted', false)
    .eq('is_allowed', true)
    .then(({ data: rights, error }) => {
      if (error) {
        console.error('Dashboard rights error:', error.message);
        return res.status(500).json({ error: 'Unable to load user rights.' });
      }

      return res.status(200).json({
        message: 'Welcome to the protected dashboard!',
        userSessionData: {
          userId: req.session.userId,
          email: req.session.email,
          roleId: req.session.roleId,
          firstName: req.session.firstName,
          lastName: req.session.lastName
        },
        rights: rights || []
      });
    })
    .catch((error) => {
      console.error('Dashboard rights error:', error);
      return res.status(500).json({ error: 'Unable to load user rights.' });
    });
});
app.get('/audit-logs', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'pages', 'audit-logs.html'));
});
// 7. Database Connection Test & Server Startup (Local/Codespaces only; Vercel imports `app`)
async function testConnection() {
  console.log('🔄 Pinging Supabase database instance...');
  const { data, error } = await supabase.from('app_user').select('*').limit(1);
  if (error) {
    console.error('❌ Connection failed:', error.message);
  } else {
    console.log('✅ Active connection ping successful!');
  }
}

if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, async () => {
    console.log(`🚀 Server is running on port ${PORT}`);
    await testConnection();
  });
}

export default app;
