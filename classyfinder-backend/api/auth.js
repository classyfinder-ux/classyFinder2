// api/auth.js
// Supabase handles: password hashing, JWT tokens, email confirmation
// We handle: SMS verification via Twilio, profile creation

const router     = require('express').Router();
const { supabase, supabaseAdmin } = require('../config/supabase');
const twilio     = require('twilio');
const requireAuth = require('../middleware/auth');

const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

// ── REGISTER ──────────────────────────────────────────────────
// Step 1: Create account → Supabase sends confirmation email automatically
router.post('/register', async (req, res) => {
  try {
    const { full_name, email, password, phone, role = 'buyer' } = req.body;

    if (!full_name || !email || !password || !phone)
      return res.status(400).json({ error: 'All fields required' });
    if (password.length < 8)
      return res.status(400).json({ error: 'Password must be at least 8 characters' });

    // Create user in Supabase Auth
    // Supabase automatically sends a confirmation email to the user
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: 'https://classyfinder.com/auth/confirmed',
        data: { full_name, role, phone }  // stored in raw_user_meta_data
      }
    });

    if (error) return res.status(400).json({ error: error.message });

    // Update profile with phone (trigger creates the profile row)
    if (data.user) {
      await supabaseAdmin
        .from('profiles')
        .update({ phone, role, full_name })
        .eq('id', data.user.id);

      // Send SMS verification code via Twilio
      await sendSMSCode(phone, data.user.id);
    }

    res.json({
      message: 'Account created. Check your email to confirm, and your phone for the SMS code.',
      user_id: data.user?.id,
      email_confirmed: data.user?.email_confirmed_at ? true : false
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── SEND SMS CODE ─────────────────────────────────────────────
async function sendSMSCode(phone, userId) {
  // Generate 6-digit code
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  const expires = new Date(Date.now() + 10 * 60 * 1000); // 10 min

  // Store in Supabase (use admin client — not user-accessible)
  await supabaseAdmin.from('profiles').update({
    sms_code: code,
    sms_code_expires: expires.toISOString()
  }).eq('id', userId).catch(() => {});
  // Note: add sms_code + sms_code_expires columns to profiles if using this approach
  // OR use Twilio Verify service (recommended for production):

  // Twilio Verify (production — more secure, handles retries automatically)
  // await twilioClient.verify.v2.services(process.env.TWILIO_VERIFY_SID)
  //   .verifications.create({ to: phone, channel: 'sms' });

  // Basic Twilio SMS (simpler, fine for launch)
  await twilioClient.messages.create({
    body: `Your ClassyFinder verification code is: ${code}. Valid for 10 minutes.`,
    from: process.env.TWILIO_PHONE_NUMBER,
    to: phone
  });

  return code;
}

// ── VERIFY SMS CODE ───────────────────────────────────────────
router.post('/verify-sms', requireAuth, async (req, res) => {
  try {
    const { code } = req.body;
    const userId = req.user.id;

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('sms_code, sms_code_expires')
      .eq('id', userId)
      .single();

    if (!profile?.sms_code)
      return res.status(400).json({ error: 'No code pending. Request a new one.' });

    if (new Date() > new Date(profile.sms_code_expires))
      return res.status(400).json({ error: 'Code expired. Request a new one.' });

    if (profile.sms_code !== code.toString())
      return res.status(400).json({ error: 'Incorrect code.' });

    // Mark phone as verified, clear code
    await supabaseAdmin.from('profiles').update({
      phone_verified: true,
      sms_code: null,
      sms_code_expires: null
    }).eq('id', userId);

    res.json({ message: 'Phone verified successfully.' });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── RESEND SMS CODE ───────────────────────────────────────────
router.post('/resend-sms', requireAuth, async (req, res) => {
  try {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('phone, phone_verified')
      .eq('id', req.user.id)
      .single();

    if (profile?.phone_verified)
      return res.status(400).json({ error: 'Phone already verified.' });

    if (!profile?.phone)
      return res.status(400).json({ error: 'No phone number on file.' });

    await sendSMSCode(profile.phone, req.user.id);
    res.json({ message: 'New code sent.' });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── LOGIN ─────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) return res.status(401).json({ error: error.message });

    // Fetch profile
    const { data: profile } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .single();

    res.json({
      access_token:  data.session.access_token,
      refresh_token: data.session.refresh_token,
      user: { ...data.user, profile }
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── REFRESH TOKEN ─────────────────────────────────────────────
router.post('/refresh', async (req, res) => {
  try {
    const { refresh_token } = req.body;
    const { data, error } = await supabase.auth.refreshSession({ refresh_token });
    if (error) return res.status(401).json({ error: error.message });
    res.json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── LOGOUT ────────────────────────────────────────────────────
router.post('/logout', requireAuth, async (req, res) => {
  await supabase.auth.signOut();
  res.json({ message: 'Signed out.' });
});

// ── FORGOT PASSWORD ───────────────────────────────────────────
// Supabase sends the reset email automatically
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://classyfinder.com/auth/reset-password'
    });
    res.json({ message: 'If that email exists, a reset link has been sent.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
