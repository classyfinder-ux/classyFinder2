# ClassyFinder — Deployment Guide
# Hostinger (Node.js) + Supabase + Stripe + Twilio
# Outreach Consult, LLC © 2026

---

## ARCHITECTURE OVERVIEW

```
classyfinder.com (Hostinger)
├── / → ClassyFinder_Landing.html    (waitlist)
├── /app → ClassyFinder_Final.html   (main app)
└── /api/* → Node.js backend         (Hostinger Node.js hosting)
                    ↕
              Supabase
         ├── Auth (email + magic link)
         ├── PostgreSQL database
         ├── Realtime (messages)
         └── Storage (listing photos)
                    ↕
              Stripe Connect       (payments + payouts)
              Twilio               (SMS verification)
              Nodemailer/Gmail     (transactional email)
```

---

## STEP 1 — SUPABASE SETUP (20 minutes)

1. Log in at supabase.com → New Project
   - Name: ClassyFinder
   - Password: generate strong one, save it
   - Region: US East (closest to Cleveland)

2. Go to SQL Editor → New Query
   - Paste entire contents of: supabase/migrations/001_initial_schema.sql
   - Click Run

3. Go to Settings → API
   - Copy: Project URL, anon key, service_role key → paste into .env

4. Go to Authentication → Settings
   - Site URL: https://classyfinder.com
   - Redirect URLs: https://classyfinder.com/auth/confirmed
   - Enable email confirmations: ON (default)
   - Enable phone auth: OFF (we use Twilio directly)

5. Customize email templates: Authentication → Email Templates
   Confirm signup subject: "Confirm your ClassyFinder email 🏡"
   Reset password subject: "Reset your ClassyFinder password"

6. Go to Storage → Create bucket
   - Name: classyfinder-media
   - Public: YES (listing photos are public)
   - File size limit: 10MB
   - Allowed MIME types: image/jpeg, image/png, image/webp

7. Storage → Policies → classyfinder-media
   Add policy: "Authenticated users can upload"
   ```sql
   CREATE POLICY "Auth users upload media"
   ON storage.objects FOR INSERT
   WITH CHECK (auth.role() = 'authenticated');
   ```

---

## STEP 2 — STRIPE SETUP (30 minutes)

1. stripe.com → Create account → Activate (need SSN/EIN for Outreach Consult LLC)

2. Developers → API Keys → copy Secret + Publishable keys → paste into .env

3. Enable Stripe Connect (for seller payouts):
   - Connect → Settings → Enable
   - Onboarding type: Standard (sellers create their own Stripe accounts)

4. Developers → Webhooks → Add endpoint
   - URL: https://classyfinder.com/api/webhooks/stripe
   - Events to listen to:
     ✓ payment_intent.succeeded
     ✓ payment_intent.payment_failed
     ✓ charge.refunded
     ✓ account.updated
   - Copy Signing Secret → STRIPE_WEBHOOK_SECRET in .env

5. Replace STRIPE_PUBLISHABLE_KEY in ClassyFinder_Final.html:
   Search for: STRIPE_PUBLISHABLE_KEY (currently empty string)
   Replace with: pk_live_your_actual_key

---

## STEP 3 — TWILIO SETUP (15 minutes)

1. twilio.com → Create account → Verify email + phone

2. Console Dashboard → copy Account SID + Auth Token → paste into .env

3. Buy a phone number: Phone Numbers → Manage → Buy a Number
   - US number, SMS capable
   - Cost: ~$1.15/month
   - Copy number → TWILIO_PHONE_NUMBER in .env

4. (Recommended for production) Verify → Create Service
   - Name: ClassyFinder SMS
   - Copy Service SID → TWILIO_VERIFY_SID in .env
   - Swap the sendSMSCode function in api/auth.js to use Verify

---

## STEP 4 — GMAIL SMTP SETUP (10 minutes)

1. Use hello@classyfinder.com (set up in Hostinger email first)
   OR create a Gmail account: hello.classyfinder@gmail.com (simpler to start)

2. Google Account → Security → 2-Step Verification → ON
3. Google Account → Security → App Passwords
   - App: Mail → Device: Other → "ClassyFinder Server"
   - Copy the 16-char password → SMTP_PASS in .env

For production volume (>200 emails/day): switch to SendGrid
   - sendgrid.com → free tier: 100/day
   - SMTP_HOST=smtp.sendgrid.net
   - SMTP_USER=apikey
   - SMTP_PASS=your_sendgrid_api_key

---

## STEP 5 — HOSTINGER DEPLOYMENT

### Option A: Hostinger VPS (recommended — full control)
1. Purchase VPS plan → SSH access
2. SSH into server:
   ```bash
   ssh root@your.server.ip
   ```
3. Install Node.js 20:
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt-get install -y nodejs
   ```
4. Install PM2 (keeps Node.js running):
   ```bash
   npm install -g pm2
   ```
5. Upload your files (use FileZilla or git):
   ```bash
   git clone https://github.com/YOUR_USERNAME/classyfinder-backend /var/www/classyfinder
   cd /var/www/classyfinder
   npm install
   cp .env.example .env
   nano .env   # fill in your values
   pm2 start server.js --name classyfinder
   pm2 startup && pm2 save
   ```
6. Install Nginx as reverse proxy:
   ```bash
   sudo apt install nginx
   ```
   Create /etc/nginx/sites-available/classyfinder:
   ```nginx
   server {
     listen 80;
     server_name classyfinder.com www.classyfinder.com;

     # Landing page
     location / {
       root /var/www/html;
       index ClassyFinder_Landing.html;
       try_files $uri $uri/ =404;
     }

     # Main app
     location /app {
       root /var/www/html;
       try_files /ClassyFinder_Final.html =404;
     }

     # API
     location /api {
       proxy_pass http://localhost:4000;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection 'upgrade';
       proxy_set_header Host $host;
       proxy_cache_bypass $http_upgrade;
     }
   }
   ```
7. Enable HTTPS (free with Let's Encrypt):
   ```bash
   sudo apt install certbot python3-certbot-nginx
   sudo certbot --nginx -d classyfinder.com -d www.classyfinder.com
   ```

### Option B: Hostinger Shared Hosting + Node.js addon
   - Upload HTML files via File Manager
   - Use Hostinger's Node.js setup in hPanel
   - Set startup file: server.js
   - Add environment variables in hPanel → Node.js → Environment Variables

---

## STEP 6 — CONNECT FRONTEND TO BACKEND

Update ClassyFinder_Final.html — replace the empty Stripe key:
```js
// Find this line:
var stripeKey = '';
// Replace with:
var stripeKey = 'pk_live_your_publishable_key';
```

Update the API base URL (add near top of main script):
```js
var API_BASE = 'https://classyfinder.com/api';
```

Update the waitlist form in ClassyFinder_Landing.html:
```js
// Find: 'https://formspree.io/f/YOUR_FORM_ID'
// Replace with: API_BASE + '/waitlist'
```

---

## STEP 7 — DNS CONFIGURATION (Hostinger)

In Hostinger hPanel → Domains → classyfinder.com → DNS Zone:

| Type  | Name | Value                     |
|-------|------|---------------------------|
| A     | @    | your.server.ip            |
| A     | www  | your.server.ip            |
| MX    | @    | mail.hostinger.com        |
| TXT   | @    | v=spf1 include:hostinger.com ~all |

Propagation: 1–24 hours.

---

## EMAIL FLOW SUMMARY

| Trigger                    | Email sent to    | Handled by              |
|----------------------------|------------------|-------------------------|
| Waitlist signup            | Signee           | Nodemailer (services/email.js) |
| Account registration       | New user         | Supabase (auto)         |
| Email confirmation click   | —                | Supabase (auto)         |
| Password reset             | User             | Supabase (auto)         |
| SMS code                   | Phone (SMS)      | Twilio                  |
| Purchase confirmed         | Buyer + Seller   | Nodemailer              |
| Offer received             | Seller           | Nodemailer              |
| Offer accepted             | Buyer            | Nodemailer              |
| Deal alert match           | User             | Nodemailer (cron job)   |

---

## TOTAL MONTHLY COST ESTIMATE (launch phase)

| Service            | Cost/month    |
|--------------------|---------------|
| Hostinger VPS      | ~$8–15        |
| Supabase (free)    | $0            |
| Twilio SMS         | ~$1 + $0.0075/SMS |
| Stripe             | 2.9% + 30¢/transaction (no monthly fee) |
| Gmail SMTP         | $0            |
| **Total fixed**    | **~$10–16/mo** |

Supabase free tier: 500MB database, 1GB storage, 50k monthly active users.
Upgrade when you hit limits (~$25/mo for Pro).
