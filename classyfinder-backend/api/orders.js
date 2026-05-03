// api/orders.js + api/payments.js combined
// Stripe Connect: buyers pay → platform takes fee → seller gets payout

const router      = require('express').Router();
const { supabase, supabaseAdmin } = require('../config/supabase');
const requireAuth = require('../middleware/auth');
const stripe      = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { sendOrderConfirmation, sendSaleNotification } = require('../services/email');

// ── CREATE PAYMENT INTENT ─────────────────────────────────────
// Called when buyer taps "Buy Now" or "Accept Offer"
router.post('/create-payment-intent', requireAuth, async (req, res) => {
  try {
    const { listing_id, offer_id } = req.body;
    const buyerId = req.user.id;

    // Get listing + seller profile
    const { data: listing } = await supabase
      .from('listings')
      .select('*, profiles(stripe_account_id, plan, full_name, wallet_balance)')
      .eq('id', listing_id)
      .single();

    if (!listing) return res.status(404).json({ error: 'Listing not found' });
    if (listing.status !== 'active') return res.status(400).json({ error: 'Listing no longer available' });
    if (listing.seller_id === buyerId) return res.status(400).json({ error: 'Cannot buy your own listing' });

    const price = offer_id
      ? (await supabase.from('offers').select('amount').eq('id', offer_id).single()).data?.amount
      : listing.price;

    const amount_cents     = Math.round(price * 100);
    const fee_rate         = listing.platform_fee || 0.08;
    const platform_fee     = Math.round(amount_cents * fee_rate);
    const seller_payout    = amount_cents - platform_fee;

    // Create Stripe Payment Intent with application fee
    const paymentIntent = await stripe.paymentIntents.create({
      amount: amount_cents,
      currency: 'usd',
      application_fee_amount: platform_fee,
      transfer_data: listing.profiles?.stripe_account_id
        ? { destination: listing.profiles.stripe_account_id }
        : undefined,
      metadata: {
        listing_id,
        buyer_id: buyerId,
        seller_id: listing.seller_id,
        platform_fee_cents: platform_fee
      }
    });

    // Create pending order record
    const { data: order } = await supabaseAdmin
      .from('orders')
      .insert({
        listing_id,
        buyer_id: buyerId,
        seller_id: listing.seller_id,
        amount: price,
        platform_fee: platform_fee / 100,
        seller_payout: seller_payout / 100,
        status: 'pending',
        payment_intent_id: paymentIntent.id
      })
      .select()
      .single();

    res.json({
      client_secret: paymentIntent.client_secret,
      order_id: order.id,
      amount: price,
      platform_fee: platform_fee / 100,
      seller_payout: seller_payout / 100
    });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── CONFIRM ORDER (after Stripe payment succeeds) ─────────────
router.post('/:id/confirm', requireAuth, async (req, res) => {
  try {
    const orderId = req.params.id;

    const { data: order } = await supabaseAdmin
      .from('orders')
      .select('*, listings(title, seller_id), profiles!orders_buyer_id_fkey(full_name, email)')
      .eq('id', orderId)
      .single();

    if (!order) return res.status(404).json({ error: 'Order not found' });

    // Mark order as paid, listing as sold
    await supabaseAdmin.from('orders').update({ status: 'paid' }).eq('id', orderId);
    await supabaseAdmin.from('listings').update({ status: 'sold' }).eq('id', order.listing_id);

    // Get seller profile for email
    const { data: seller } = await supabaseAdmin
      .from('profiles')
      .select('full_name, email')
      .eq('id', order.seller_id)
      .single();

    // Send confirmation emails
    await Promise.allSettled([
      sendOrderConfirmation({
        buyerName:    order.profiles?.full_name || 'Buyer',
        buyerEmail:   order.profiles?.email,
        listingTitle: order.listings?.title,
        amount:       order.amount,
        orderId,
        sellerName:   seller?.full_name
      }),
      sendSaleNotification({
        sellerName:   seller?.full_name || 'Seller',
        sellerEmail:  seller?.email,
        listingTitle: order.listings?.title,
        amount:       order.amount,
        payout:       order.seller_payout,
        orderId,
        buyerName:    order.profiles?.full_name
      })
    ]);

    res.json({ message: 'Order confirmed.', order_id: orderId });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── BUYER CONFIRMS RECEIPT ────────────────────────────────────
router.post('/:id/received', requireAuth, async (req, res) => {
  try {
    const { data: order } = await supabase
      .from('orders')
      .select('*')
      .eq('id', req.params.id)
      .eq('buyer_id', req.user.id)
      .single();

    if (!order) return res.status(404).json({ error: 'Order not found' });

    await supabaseAdmin.from('orders').update({
      buyer_confirmed: true,
      status: 'completed',
      completed_at: new Date().toISOString()
    }).eq('id', req.params.id);

    res.json({ message: 'Receipt confirmed. You can now leave a review.' });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── GET MY ORDERS ─────────────────────────────────────────────
router.get('/my', requireAuth, async (req, res) => {
  try {
    const { role = 'buyer' } = req.query;
    const field = role === 'seller' ? 'seller_id' : 'buyer_id';

    const { data, error } = await supabase
      .from('orders')
      .select('*, listings(title, photos, price), profiles(full_name, avatar_url)')
      .eq(field, req.user.id)
      .order('created_at', { ascending: false });

    if (error) return res.status(500).json({ error: error.message });
    res.json(data);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
