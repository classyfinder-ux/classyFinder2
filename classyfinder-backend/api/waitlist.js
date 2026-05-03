// api/waitlist.js
const router         = require('express').Router();
const { supabaseAdmin } = require('../config/supabase');
const { sendWaitlistConfirmation } = require('../services/email');

// POST /api/waitlist — public, no auth required
router.post('/', async (req, res) => {
  try {
    const { name, email, zip, role = 'buyer', source = 'landing' } = req.body;

    if (!email) return res.status(400).json({ error: 'Email is required' });

    // Upsert — don't error if already on list
    const { data, error } = await supabaseAdmin
      .from('waitlist')
      .upsert({ name, email, zip, role, source, ip_address: req.ip }, { onConflict: 'email' })
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });

    // Send confirmation email
    await sendWaitlistConfirmation({ name: name || 'neighbor', email, role, zip });

    res.json({ message: 'You\'re on the list! Check your email for confirmation.' });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/waitlist — admin only (service role)
router.get('/', async (req, res) => {
  const apiKey = req.headers['x-admin-key'];
  if (apiKey !== process.env.ADMIN_API_KEY)
    return res.status(403).json({ error: 'Forbidden' });

  const { data, error } = await supabaseAdmin
    .from('waitlist')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json({ count: data.length, waitlist: data });
});

module.exports = router;
