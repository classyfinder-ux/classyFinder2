// api/sms.js
// Twilio SMS verification endpoint
// Credentials: provided by Outreach Consult, LLC

const router  = require('express').Router();
const twilio  = require('twilio');

const TWILIO_SID   = 'D11QRHW233VNUTP9EQ42JKXS';
const TWILIO_TOKEN = 'd441298fc0ed6ee61d73b29e1a0a0d2b';
const TWILIO_FROM  = '+18555050047';

const client = twilio(TWILIO_SID, TWILIO_TOKEN);

// In-memory code store (use Redis in production)
const pendingCodes = new Map();

// POST /api/auth/send-sms
router.post('/send-sms', async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ error: 'Phone number required' });

    // Generate 6-digit code
    const code    = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = Date.now() + 10 * 60 * 1000; // 10 minutes

    // Store code
    pendingCodes.set(phone, { code, expires });

    // Send via Twilio
    await client.messages.create({
      body: `Your ClassyFinder verification code is: ${code}. Valid for 10 minutes. Do not share this code.`,
      from: TWILIO_FROM,
      to: phone
    });

    // In production: don't return the code
    // In dev (localhost): return it for testing
    const isDev = process.env.NODE_ENV !== 'production';
    res.json({ sent: true, ...(isDev ? { code } : {}) });

  } catch (err) {
    console.error('SMS error:', err.message);
    res.status(500).json({ error: 'Failed to send SMS: ' + err.message });
  }
});

// POST /api/auth/verify-sms
router.post('/verify-sms', async (req, res) => {
  try {
    const { phone, code } = req.body;
    if (!phone || !code) return res.status(400).json({ error: 'Phone and code required' });

    const stored = pendingCodes.get(phone);
    if (!stored)                    return res.status(400).json({ error: 'No code pending. Request a new one.' });
    if (Date.now() > stored.expires) return res.status(400).json({ error: 'Code expired. Request a new one.' });
    if (stored.code !== code.toString()) return res.status(400).json({ error: 'Incorrect code.' });

    // Clear code after successful verify
    pendingCodes.delete(phone);
    res.json({ verified: true });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/resend-sms
router.post('/resend-sms', async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone) return res.status(400).json({ error: 'Phone required' });
    // Reuse send-sms logic
    req.body = { phone };
    return router.handle(req, res);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
