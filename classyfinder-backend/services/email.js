// services/email.js
// Uses Nodemailer with Gmail SMTP (or any SMTP provider)
// For production: swap to SendGrid, Mailgun, or AWS SES for higher volume

const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: process.env.SMTP_PORT || 587,
  secure: false,
  auth: {
    user: process.env.SMTP_USER,  // hello@classyfinder.com
    pass: process.env.SMTP_PASS   // Gmail App Password (not regular password)
  }
});

const FROM = '"ClassyFinder" <hello@classyfinder.com>';

// ── BASE HTML TEMPLATE ────────────────────────────────────────
function baseTemplate(content) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: 'Inter', Arial, sans-serif; background:#f5f3ff; color:#1a0a3e; }
  .wrap { max-width:560px; margin:32px auto; background:white; border-radius:16px; overflow:hidden; box-shadow:0 4px 24px rgba(108,63,207,.1); }
  .header { background:linear-gradient(135deg,#6c3fcf,#ec4899); padding:32px 40px; text-align:center; }
  .logo { color:white; font-size:26px; font-weight:800; letter-spacing:-.5px; }
  .logo span { font-weight:400; opacity:.9; }
  .body { padding:36px 40px; }
  h2 { font-size:22px; font-weight:700; margin-bottom:12px; color:#1a0a3e; }
  p { font-size:15px; color:#3d3456; line-height:1.7; margin-bottom:16px; }
  .btn { display:inline-block; background:linear-gradient(135deg,#6c3fcf,#ec4899); color:white; text-decoration:none; padding:13px 28px; border-radius:10px; font-weight:700; font-size:15px; margin:8px 0 20px; }
  .info-box { background:#f5f3ff; border:1.5px solid #e0d9f7; border-radius:10px; padding:16px 20px; margin:20px 0; font-size:14px; }
  .footer { padding:24px 40px; border-top:1px solid #f0edf9; text-align:center; font-size:12px; color:#9b8abf; }
  .footer a { color:#6c3fcf; text-decoration:none; }
</style>
</head>
<body>
<div class="wrap">
  <div class="header">
    <div class="logo">Classy<span>Finder</span></div>
  </div>
  <div class="body">${content}</div>
  <div class="footer">
    <p>© 2026 ClassyFinder · <strong>Outreach Consult, LLC</strong><br>
    <a href="https://classyfinder.com/privacy">Privacy Policy</a> ·
    <a href="https://classyfinder.com/terms">Terms of Service</a> ·
    <a href="mailto:hello@classyfinder.com">Contact Us</a></p>
  </div>
</div>
</body>
</html>`;
}

// ── WAITLIST CONFIRMATION ─────────────────────────────────────
async function sendWaitlistConfirmation({ name, email, role, zip }) {
  const roleText = role === 'seller' ? 'selling items' : role === 'both' ? 'buying and selling' : 'finding deals';
  const html = baseTemplate(`
    <h2>You're on the list, ${name}! 🎉</h2>
    <p>Thanks for joining the ClassyFinder waitlist. You'll be among the first to know when we launch in your area.</p>
    <div class="info-box">
      <strong>Your waitlist details:</strong><br>
      Interest: ${roleText}${zip ? `<br>Area: ${zip}` : ''}
    </div>
    <p>We're building something special — America's neighborhood marketplace for garage sales, thrift finds, and local deals. We can't wait to show you.</p>
    <p>In the meantime, if you know neighbors who'd love this, share the word. The more sellers in your area, the better the experience for everyone on launch day.</p>
    <p style="margin-top:24px">See you soon,<br><strong>The ClassyFinder Team</strong></p>
  `);

  return transporter.sendMail({
    from: FROM,
    to: email,
    subject: 'You\'re on the ClassyFinder waitlist 🏡',
    html
  });
}

// ── WELCOME (post-registration) ───────────────────────────────
async function sendWelcome({ name, email }) {
  const html = baseTemplate(`
    <h2>Welcome to ClassyFinder, ${name}! 🏡</h2>
    <p>Your account is set up and ready to go. You can now browse sales near you, list your own items, and connect with neighbors.</p>
    <a href="https://classyfinder.com" class="btn">Open ClassyFinder →</a>
    <div class="info-box">
      <strong>Quick start:</strong><br>
      📍 Set your location to see sales near you<br>
      🏷️ List your first item — it takes 2 minutes<br>
      🔔 Set a deal alert to get notified of items you want
    </div>
    <p>Questions? Reply to this email or reach us at <a href="mailto:hello@classyfinder.com">hello@classyfinder.com</a>.</p>
  `);

  return transporter.sendMail({
    from: FROM,
    to: email,
    subject: 'Welcome to ClassyFinder 🏡',
    html
  });
}

// ── ORDER CONFIRMATION (buyer) ────────────────────────────────
async function sendOrderConfirmation({ buyerName, buyerEmail, listingTitle, amount, orderId, sellerName }) {
  const html = baseTemplate(`
    <h2>Order confirmed! 🎉</h2>
    <p>Hi ${buyerName}, your payment was successful.</p>
    <div class="info-box">
      <strong>${listingTitle}</strong><br>
      Amount paid: <strong>$${amount.toFixed(2)}</strong><br>
      Seller: ${sellerName}<br>
      Order ID: <code>${orderId}</code>
    </div>
    <p>Your seller has been notified and will be in touch to arrange pickup or shipping.</p>
    <a href="https://classyfinder.com/orders/${orderId}" class="btn">Track Your Order →</a>
    <div class="info-box">
      🛡️ <strong>Buyer Protection is active.</strong> If your item doesn't arrive or doesn't match the description, contact us within 48 hours of confirmed delivery for a full refund.
    </div>
  `);

  return transporter.sendMail({
    from: FROM,
    to: buyerEmail,
    subject: `Order confirmed — ${listingTitle}`,
    html
  });
}

// ── SALE NOTIFICATION (seller) ────────────────────────────────
async function sendSaleNotification({ sellerName, sellerEmail, listingTitle, amount, payout, orderId, buyerName }) {
  const html = baseTemplate(`
    <h2>You made a sale! 💸</h2>
    <p>Hi ${sellerName}, someone purchased your listing.</p>
    <div class="info-box">
      <strong>${listingTitle}</strong><br>
      Sale price: $${amount.toFixed(2)}<br>
      Your payout: <strong>$${payout.toFixed(2)}</strong><br>
      Buyer: ${buyerName}<br>
      Order ID: <code>${orderId}</code>
    </div>
    <p>Contact your buyer through the app to arrange pickup or confirm shipping details.</p>
    <a href="https://classyfinder.com/orders/${orderId}" class="btn">View Order →</a>
    <p>Funds will be released to your wallet once the buyer confirms receipt.</p>
  `);

  return transporter.sendMail({
    from: FROM,
    to: sellerEmail,
    subject: `You sold: ${listingTitle} 🎉`,
    html
  });
}

// ── OFFER RECEIVED (seller) ───────────────────────────────────
async function sendOfferReceived({ sellerName, sellerEmail, listingTitle, offerAmount, buyerName, offerId }) {
  const html = baseTemplate(`
    <h2>New offer on your listing</h2>
    <p>Hi ${sellerName}, ${buyerName} made an offer on <strong>${listingTitle}</strong>.</p>
    <div class="info-box">
      Offer amount: <strong>$${offerAmount.toFixed(2)}</strong>
    </div>
    <p>Log in to accept, decline, or counter this offer. Offers expire after 48 hours.</p>
    <a href="https://classyfinder.com/offers/${offerId}" class="btn">View Offer →</a>
  `);

  return transporter.sendMail({
    from: FROM,
    to: sellerEmail,
    subject: `New offer on: ${listingTitle}`,
    html
  });
}

// ── OFFER ACCEPTED (buyer) ────────────────────────────────────
async function sendOfferAccepted({ buyerName, buyerEmail, listingTitle, amount, offerId }) {
  const html = baseTemplate(`
    <h2>Your offer was accepted! 🎉</h2>
    <p>Hi ${buyerName}, your offer on <strong>${listingTitle}</strong> for <strong>$${amount.toFixed(2)}</strong> was accepted.</p>
    <a href="https://classyfinder.com/offers/${offerId}/checkout" class="btn">Complete Purchase →</a>
    <p>Complete your payment to secure this item. Your offer will expire if payment isn't received within 24 hours.</p>
  `);

  return transporter.sendMail({
    from: FROM,
    to: buyerEmail,
    subject: `Offer accepted — ${listingTitle}`,
    html
  });
}

// ── DEAL ALERT MATCH ──────────────────────────────────────────
async function sendAlertMatch({ userName, userEmail, keyword, listingTitle, listingPrice, listingId, distance }) {
  const html = baseTemplate(`
    <h2>Deal alert: new match found 🔔</h2>
    <p>Hi ${userName}, a new listing matches your alert for <strong>"${keyword}"</strong>.</p>
    <div class="info-box">
      <strong>${listingTitle}</strong><br>
      Price: $${listingPrice.toFixed(2)}${distance ? `<br>Distance: ~${distance} miles away` : ''}
    </div>
    <a href="https://classyfinder.com/listing/${listingId}" class="btn">View Listing →</a>
    <p style="font-size:13px;color:#9b8abf">To manage your alerts, visit your ClassyFinder alerts page.</p>
  `);

  return transporter.sendMail({
    from: FROM,
    to: userEmail,
    subject: `Deal alert: "${keyword}" — ${listingTitle}`,
    html
  });
}

// ── PASSWORD RESET ────────────────────────────────────────────
// Supabase handles this automatically — no custom template needed
// But you can override in Supabase Dashboard → Auth → Email Templates

module.exports = {
  sendWaitlistConfirmation,
  sendWelcome,
  sendOrderConfirmation,
  sendSaleNotification,
  sendOfferReceived,
  sendOfferAccepted,
  sendAlertMatch
};
