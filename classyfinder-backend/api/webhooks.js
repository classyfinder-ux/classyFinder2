// api/webhooks.js
// Stripe sends events here — must be raw body, not parsed JSON
const express         = require('express');
const router          = express.Router();
const stripe          = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { supabaseAdmin } = require('../config/supabase');

// IMPORTANT: Stripe webhooks need raw body
router.post('/stripe',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const sig = req.headers['stripe-signature'];
    let event;

    try {
      event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
    } catch (err) {
      return res.status(400).json({ error: `Webhook error: ${err.message}` });
    }

    switch (event.type) {

      case 'payment_intent.succeeded': {
        const pi = event.data.object;
        await supabaseAdmin.from('orders')
          .update({ status: 'paid' })
          .eq('payment_intent_id', pi.id);
        break;
      }

      case 'payment_intent.payment_failed': {
        const pi = event.data.object;
        await supabaseAdmin.from('orders')
          .update({ status: 'cancelled' })
          .eq('payment_intent_id', pi.id);
        break;
      }

      case 'charge.refunded': {
        const charge = event.data.object;
        // Find order by payment intent
        const { data: order } = await supabaseAdmin
          .from('orders')
          .select('id')
          .eq('payment_intent_id', charge.payment_intent)
          .single();
        if (order) {
          await supabaseAdmin.from('orders').update({
            status: 'refunded',
            refunded_at: new Date().toISOString()
          }).eq('id', order.id);
        }
        break;
      }

      case 'account.updated': {
        // Stripe Connect — seller account updated
        const account = event.data.object;
        await supabaseAdmin.from('profiles')
          .update({ stripe_account_id: account.id })
          .eq('stripe_account_id', account.id);
        break;
      }

      default:
        break;
    }

    res.json({ received: true });
  }
);

module.exports = router;
