// api/listings.js
const router      = require('express').Router();
const { supabase, supabaseAdmin } = require('../config/supabase');
const requireAuth = require('../middleware/auth');
const multer      = require('multer');
const { v4: uuid } = require('uuid');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// GET /api/listings/nearby — geo search (public)
router.get('/nearby', async (req, res) => {
  try {
    const { lat, lng, radius = 25, category, max_price, limit = 20, offset = 0 } = req.query;
    if (!lat || !lng) return res.status(400).json({ error: 'lat and lng required' });

    const { data, error } = await supabase.rpc('listings_near', {
      user_lat: parseFloat(lat),
      user_lng: parseFloat(lng),
      radius_km: parseFloat(radius),
      cat: category || null,
      max_price: max_price ? parseFloat(max_price) : null,
      lim: parseInt(limit),
      offs: parseInt(offset)
    });

    if (error) return res.status(500).json({ error: error.message });
    res.json({ listings: data, count: data.length });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/listings/search — text search (public)
router.get('/search', async (req, res) => {
  try {
    const { q, category, min_price, max_price, condition, limit = 20, offset = 0 } = req.query;

    let query = supabase
      .from('listings')
      .select('*, profiles(full_name, seller_rating, avatar_url)')
      .eq('status', 'active')
      .limit(parseInt(limit))
      .range(parseInt(offset), parseInt(offset) + parseInt(limit) - 1)
      .order('created_at', { ascending: false });

    if (q)          query = query.ilike('title', `%${q}%`);
    if (category)   query = query.eq('category', category);
    if (min_price)  query = query.gte('price', parseFloat(min_price));
    if (max_price)  query = query.lte('price', parseFloat(max_price));
    if (condition)  query = query.eq('condition', condition);

    const { data, error } = await query;
    if (error) return res.status(500).json({ error: error.message });
    res.json({ listings: data, count: data.length });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/listings/:id — single listing (public)
router.get('/:id', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('listings')
      .select('*, profiles(full_name, seller_rating, seller_sales, avatar_url, phone_verified, is_verified, city, state)')
      .eq('id', req.params.id)
      .single();

    if (error || !data) return res.status(404).json({ error: 'Listing not found' });

    // Increment view count
    await supabase.from('listings').update({ views: (data.views || 0) + 1 }).eq('id', req.params.id);

    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/listings — create listing (auth required)
router.post('/', requireAuth, async (req, res) => {
  try {
    const { title, description, price, category, condition, tags, sale_type, shipping, pickup, lat, lng, city, state, zip } = req.body;

    if (!title || !price || !category)
      return res.status(400).json({ error: 'Title, price, and category are required' });

    const { data, error } = await supabase
      .from('listings')
      .insert({
        seller_id: req.user.id,
        title, description, price: parseFloat(price),
        category, condition, tags, sale_type,
        shipping: Boolean(shipping),
        pickup: pickup !== false,
        lat, lng, city, state, zip
      })
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });
    res.status(201).json(data);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/listings/:id/photos — upload photos (auth required)
router.post('/:id/photos', requireAuth, upload.array('photos', 8), async (req, res) => {
  try {
    const listingId = req.params.id;
    const urls = [];

    for (const file of req.files) {
      const fileName = `listings/${listingId}/${uuid()}.${file.mimetype.split('/')[1]}`;
      const { error: uploadError } = await supabaseAdmin.storage
        .from('classyfinder-media')
        .upload(fileName, file.buffer, { contentType: file.mimetype });

      if (!uploadError) {
        const { data: { publicUrl } } = supabaseAdmin.storage
          .from('classyfinder-media')
          .getPublicUrl(fileName);
        urls.push(publicUrl);
      }
    }

    // Append to listing photos array
    const { data: listing } = await supabase.from('listings').select('photos').eq('id', listingId).single();
    const newPhotos = [...(listing?.photos || []), ...urls];

    await supabase.from('listings').update({ photos: newPhotos }).eq('id', listingId);
    res.json({ photos: newPhotos });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/listings/:id — update listing (auth required, own listing only)
router.patch('/:id', requireAuth, async (req, res) => {
  try {
    const allowed = ['title','description','price','category','condition','tags','status','sale_type','shipping','pickup'];
    const updates = {};
    allowed.forEach(k => { if (req.body[k] !== undefined) updates[k] = req.body[k]; });

    const { data, error } = await supabase
      .from('listings')
      .update(updates)
      .eq('id', req.params.id)
      .eq('seller_id', req.user.id)  // RLS also enforces this
      .select()
      .single();

    if (error) return res.status(400).json({ error: error.message });
    res.json(data);

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/listings/:id — soft delete (auth required)
router.delete('/:id', requireAuth, async (req, res) => {
  try {
    await supabase
      .from('listings')
      .update({ status: 'removed' })
      .eq('id', req.params.id)
      .eq('seller_id', req.user.id);
    res.json({ message: 'Listing removed.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
