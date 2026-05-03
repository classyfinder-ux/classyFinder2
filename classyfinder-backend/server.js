// ============================================================
// CLASSYFINDER — NODE.JS / EXPRESS BACKEND
// Outreach Consult, LLC © 2026
// Stack: Node.js + Express + Supabase + Stripe + Twilio
// Deploy: Hostinger VPS or Node.js hosting
// ============================================================

const express     = require('express');
const cors        = require('cors');
const helmet      = require('helmet');
const rateLimit   = require('express-rate-limit');
require('dotenv').config();

const app = express();

// ── MIDDLEWARE ────────────────────────────────────────────────
app.use(helmet());
app.use(cors({ origin: ['https://classyfinder.com', 'http://localhost:3000'] }));
app.use(express.json({ limit: '10mb' }));

// Rate limiting
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 100 });
app.use('/api/', limiter);

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });
app.use('/api/auth/', authLimiter);

// ── ROUTES ────────────────────────────────────────────────────
app.use('/api/auth',      require('./api/auth'));
app.use('/api/auth',      require('./api/sms'));   // Twilio SMS
app.use('/api/waitlist',  require('./api/waitlist'));
app.use('/api/listings',  require('./api/listings'));
app.use('/api/orders',    require('./api/orders'));
app.use('/api/messages',  require('./api/messages'));
app.use('/api/offers',    require('./api/offers'));
app.use('/api/profile',   require('./api/profile'));
app.use('/api/alerts',    require('./api/alerts'));
app.use('/api/payments',  require('./api/payments'));
app.use('/api/webhooks',  require('./api/webhooks'));  // Stripe webhooks

// ── HEALTH CHECK ──────────────────────────────────────────────
app.get('/health', (req, res) => res.json({ status: 'ok', ts: new Date() }));

// ── ERROR HANDLER ─────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({ error: err.message || 'Server error' });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`ClassyFinder API running on port ${PORT}`));
