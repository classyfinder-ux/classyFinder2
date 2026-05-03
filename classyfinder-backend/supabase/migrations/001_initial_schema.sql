-- ============================================================
-- CLASSYFINDER — SUPABASE DATABASE SCHEMA
-- Outreach Consult, LLC © 2026
-- Run this in: Supabase Dashboard → SQL Editor → New Query
-- ============================================================

-- ── EXTENSIONS ───────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "postgis";   -- for geo search

-- ── USERS (extends Supabase auth.users) ──────────────────────
CREATE TABLE public.profiles (
  id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name     TEXT NOT NULL,
  phone         TEXT UNIQUE,
  phone_verified BOOLEAN DEFAULT FALSE,
  avatar_url    TEXT,
  role          TEXT DEFAULT 'buyer' CHECK (role IN ('buyer','seller','both','business')),
  plan          TEXT DEFAULT 'free' CHECK (plan IN ('free','pro','business')),
  plan_expires  TIMESTAMPTZ,
  seller_rating NUMERIC(3,2) DEFAULT 0,
  seller_sales  INTEGER DEFAULT 0,
  bio           TEXT,
  city          TEXT,
  state         TEXT,
  zip           TEXT,
  lat           NUMERIC(10,7),
  lng           NUMERIC(10,7),
  stripe_customer_id     TEXT,
  stripe_account_id      TEXT,  -- Stripe Connect for payouts
  wallet_balance         NUMERIC(10,2) DEFAULT 0,
  is_verified   BOOLEAN DEFAULT FALSE,
  is_banned     BOOLEAN DEFAULT FALSE,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ── WAITLIST ──────────────────────────────────────────────────
CREATE TABLE public.waitlist (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name       TEXT,
  email      TEXT UNIQUE NOT NULL,
  zip        TEXT,
  city       TEXT,
  role       TEXT DEFAULT 'buyer',
  source     TEXT DEFAULT 'landing',
  ip_address TEXT,
  notified   BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ── LISTINGS ──────────────────────────────────────────────────
CREATE TABLE public.listings (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seller_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  description   TEXT,
  price         NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  category      TEXT NOT NULL,
  condition     TEXT DEFAULT 'good' CHECK (condition IN ('new','like_new','good','fair','parts')),
  photos        TEXT[] DEFAULT '{}',
  tags          TEXT[] DEFAULT '{}',
  status        TEXT DEFAULT 'active' CHECK (status IN ('draft','active','sold','expired','removed')),
  sale_type     TEXT DEFAULT 'fixed' CHECK (sale_type IN ('fixed','offers','auction')),
  shipping      BOOLEAN DEFAULT FALSE,
  pickup        BOOLEAN DEFAULT TRUE,
  lat           NUMERIC(10,7),
  lng           NUMERIC(10,7),
  city          TEXT,
  state         TEXT,
  zip           TEXT,
  views         INTEGER DEFAULT 0,
  saves         INTEGER DEFAULT 0,
  boost_expires TIMESTAMPTZ,
  platform_fee  NUMERIC(5,4) DEFAULT 0.08,  -- 8% default
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW(),
  expires_at    TIMESTAMPTZ DEFAULT NOW() + INTERVAL '60 days'
);
CREATE INDEX idx_listings_seller    ON public.listings(seller_id);
CREATE INDEX idx_listings_status    ON public.listings(status);
CREATE INDEX idx_listings_category  ON public.listings(category);
CREATE INDEX idx_listings_location  ON public.listings USING GIST (
  ST_Point(lng::float8, lat::float8)
) WHERE lat IS NOT NULL AND lng IS NOT NULL;

-- ── SALE EVENTS ───────────────────────────────────────────────
CREATE TABLE public.sale_events (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organizer_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  description   TEXT,
  event_type    TEXT DEFAULT 'garage' CHECK (event_type IN ('garage','estate','community','thrift','pawn','moving')),
  start_date    DATE NOT NULL,
  end_date      DATE,
  start_time    TIME,
  end_time      TIME,
  address       TEXT,
  lat           NUMERIC(10,7),
  lng           NUMERIC(10,7),
  city          TEXT,
  state         TEXT,
  zip           TEXT,
  photos        TEXT[] DEFAULT '{}',
  status        TEXT DEFAULT 'upcoming' CHECK (status IN ('upcoming','active','completed','cancelled')),
  participant_count INTEGER DEFAULT 1,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_events_organizer ON public.sale_events(organizer_id);
CREATE INDEX idx_events_dates     ON public.sale_events(start_date);

-- ── ORDERS / TRANSACTIONS ─────────────────────────────────────
CREATE TABLE public.orders (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id        UUID NOT NULL REFERENCES public.listings(id),
  buyer_id          UUID NOT NULL REFERENCES public.profiles(id),
  seller_id         UUID NOT NULL REFERENCES public.profiles(id),
  amount            NUMERIC(10,2) NOT NULL,
  platform_fee      NUMERIC(10,2) NOT NULL,
  seller_payout     NUMERIC(10,2) NOT NULL,
  status            TEXT DEFAULT 'pending' CHECK (status IN ('pending','paid','shipped','received','completed','disputed','refunded','cancelled')),
  payment_intent_id TEXT,           -- Stripe Payment Intent
  fulfillment_type  TEXT DEFAULT 'pickup' CHECK (fulfillment_type IN ('pickup','shipping')),
  tracking_number   TEXT,
  buyer_confirmed   BOOLEAN DEFAULT FALSE,
  seller_confirmed  BOOLEAN DEFAULT FALSE,
  dispute_reason    TEXT,
  created_at        TIMESTAMPTZ DEFAULT NOW(),
  completed_at      TIMESTAMPTZ,
  refunded_at       TIMESTAMPTZ
);
CREATE INDEX idx_orders_buyer    ON public.orders(buyer_id);
CREATE INDEX idx_orders_seller   ON public.orders(seller_id);
CREATE INDEX idx_orders_listing  ON public.orders(listing_id);
CREATE INDEX idx_orders_status   ON public.orders(status);

-- ── REVIEWS ───────────────────────────────────────────────────
CREATE TABLE public.reviews (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id    UUID NOT NULL UNIQUE REFERENCES public.orders(id),
  reviewer_id UUID NOT NULL REFERENCES public.profiles(id),
  reviewee_id UUID NOT NULL REFERENCES public.profiles(id),
  rating      SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_reviews_reviewee ON public.reviews(reviewee_id);

-- ── MESSAGES ──────────────────────────────────────────────────
CREATE TABLE public.conversations (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id  UUID REFERENCES public.listings(id) ON DELETE SET NULL,
  buyer_id    UUID NOT NULL REFERENCES public.profiles(id),
  seller_id   UUID NOT NULL REFERENCES public.profiles(id),
  last_msg    TEXT,
  last_msg_at TIMESTAMPTZ DEFAULT NOW(),
  buyer_unread  INTEGER DEFAULT 0,
  seller_unread INTEGER DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(listing_id, buyer_id, seller_id)
);

CREATE TABLE public.messages (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id       UUID NOT NULL REFERENCES public.profiles(id),
  body            TEXT NOT NULL,
  read            BOOLEAN DEFAULT FALSE,
  created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_msgs_conv   ON public.messages(conversation_id);
CREATE INDEX idx_msgs_sender ON public.messages(sender_id);

-- ── OFFERS ────────────────────────────────────────────────────
CREATE TABLE public.offers (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id  UUID NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  buyer_id    UUID NOT NULL REFERENCES public.profiles(id),
  seller_id   UUID NOT NULL REFERENCES public.profiles(id),
  amount      NUMERIC(10,2) NOT NULL,
  status      TEXT DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','countered','expired')),
  counter_amount NUMERIC(10,2),
  expires_at  TIMESTAMPTZ DEFAULT NOW() + INTERVAL '48 hours',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ── SAVED LISTINGS ────────────────────────────────────────────
CREATE TABLE public.saved_listings (
  user_id    UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  listing_id UUID REFERENCES public.listings(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, listing_id)
);

-- ── DEAL ALERTS ───────────────────────────────────────────────
CREATE TABLE public.alerts (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  keyword    TEXT,
  category   TEXT,
  max_price  NUMERIC(10,2),
  radius_km  INTEGER DEFAULT 25,
  lat        NUMERIC(10,7),
  lng        NUMERIC(10,7),
  active     BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_alerts_user ON public.alerts(user_id);

-- ── BOOSTS ────────────────────────────────────────────────────
CREATE TABLE public.boosts (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  listing_id   UUID NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  seller_id    UUID NOT NULL REFERENCES public.profiles(id),
  boost_type   TEXT NOT NULL CHECK (boost_type IN ('1day','3day','7day')),
  amount_paid  NUMERIC(10,2) NOT NULL,
  starts_at    TIMESTAMPTZ DEFAULT NOW(),
  expires_at   TIMESTAMPTZ NOT NULL,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

-- ── PLATFORM FEES LEDGER ──────────────────────────────────────
CREATE TABLE public.fee_ledger (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id   UUID NOT NULL REFERENCES public.orders(id),
  amount     NUMERIC(10,2) NOT NULL,
  type       TEXT DEFAULT 'platform_fee',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================
ALTER TABLE public.profiles        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waitlist        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listings        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_events     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offers          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_listings  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boosts          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_ledger      ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE POLICY "Public profiles visible to all"   ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users update own profile"          ON public.profiles FOR UPDATE USING (auth.uid() = id);

-- WAITLIST (insert-only from public, read only by service role)
CREATE POLICY "Anyone can join waitlist"          ON public.waitlist FOR INSERT WITH CHECK (true);

-- LISTINGS
CREATE POLICY "Active listings visible to all"    ON public.listings FOR SELECT USING (status = 'active' OR seller_id = auth.uid());
CREATE POLICY "Sellers manage own listings"       ON public.listings FOR ALL USING (seller_id = auth.uid());

-- SALE EVENTS
CREATE POLICY "Events visible to all"             ON public.sale_events FOR SELECT USING (true);
CREATE POLICY "Organizers manage own events"      ON public.sale_events FOR ALL USING (organizer_id = auth.uid());

-- ORDERS
CREATE POLICY "Parties see own orders"            ON public.orders FOR SELECT USING (buyer_id = auth.uid() OR seller_id = auth.uid());
CREATE POLICY "Buyers create orders"              ON public.orders FOR INSERT WITH CHECK (buyer_id = auth.uid());
CREATE POLICY "Parties update own orders"         ON public.orders FOR UPDATE USING (buyer_id = auth.uid() OR seller_id = auth.uid());

-- REVIEWS
CREATE POLICY "Reviews visible to all"            ON public.reviews FOR SELECT USING (true);
CREATE POLICY "Reviewers create own reviews"      ON public.reviews FOR INSERT WITH CHECK (reviewer_id = auth.uid());

-- CONVERSATIONS
CREATE POLICY "Parties see own conversations"     ON public.conversations FOR SELECT USING (buyer_id = auth.uid() OR seller_id = auth.uid());
CREATE POLICY "Buyers start conversations"        ON public.conversations FOR INSERT WITH CHECK (buyer_id = auth.uid());
CREATE POLICY "Parties update conversations"      ON public.conversations FOR UPDATE USING (buyer_id = auth.uid() OR seller_id = auth.uid());

-- MESSAGES
CREATE POLICY "Parties see own messages"          ON public.messages FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_id AND (c.buyer_id = auth.uid() OR c.seller_id = auth.uid())));
CREATE POLICY "Parties send messages"             ON public.messages FOR INSERT
  WITH CHECK (sender_id = auth.uid() AND EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_id AND (c.buyer_id = auth.uid() OR c.seller_id = auth.uid())));

-- OFFERS
CREATE POLICY "Parties see own offers"            ON public.offers FOR SELECT USING (buyer_id = auth.uid() OR seller_id = auth.uid());
CREATE POLICY "Buyers make offers"                ON public.offers FOR INSERT WITH CHECK (buyer_id = auth.uid());
CREATE POLICY "Parties update offers"             ON public.offers FOR UPDATE USING (buyer_id = auth.uid() OR seller_id = auth.uid());

-- SAVED LISTINGS
CREATE POLICY "Users see own saved"               ON public.saved_listings FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users save listings"               ON public.saved_listings FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users unsave listings"             ON public.saved_listings FOR DELETE USING (user_id = auth.uid());

-- ALERTS
CREATE POLICY "Users manage own alerts"           ON public.alerts FOR ALL USING (user_id = auth.uid());

-- BOOSTS
CREATE POLICY "Sellers see own boosts"            ON public.boosts FOR SELECT USING (seller_id = auth.uid());
CREATE POLICY "Sellers create boosts"             ON public.boosts FOR INSERT WITH CHECK (seller_id = auth.uid());

-- ============================================================
-- FUNCTIONS & TRIGGERS
-- ============================================================

-- Auto-create profile when user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'role', 'buyer')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Update seller rating after review
CREATE OR REPLACE FUNCTION public.update_seller_rating()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE public.profiles
  SET
    seller_rating = (SELECT AVG(rating)::NUMERIC(3,2) FROM public.reviews WHERE reviewee_id = NEW.reviewee_id),
    seller_sales  = (SELECT COUNT(*) FROM public.orders WHERE seller_id = NEW.reviewee_id AND status = 'completed'),
    updated_at    = NOW()
  WHERE id = NEW.reviewee_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_review_created
  AFTER INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.update_seller_rating();

-- Update listing platform fee based on seller plan
CREATE OR REPLACE FUNCTION public.set_platform_fee()
RETURNS TRIGGER AS $$
DECLARE seller_plan TEXT;
BEGIN
  SELECT plan INTO seller_plan FROM public.profiles WHERE id = NEW.seller_id;
  NEW.platform_fee := CASE seller_plan
    WHEN 'pro'      THEN 0.03
    WHEN 'business' THEN 0.00
    ELSE 0.08
  END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER set_listing_fee
  BEFORE INSERT ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.set_platform_fee();

-- Update updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER listings_updated_at  BEFORE UPDATE ON public.listings  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER profiles_updated_at  BEFORE UPDATE ON public.profiles  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Geo search function: find listings within radius
CREATE OR REPLACE FUNCTION public.listings_near(
  user_lat  FLOAT,
  user_lng  FLOAT,
  radius_km FLOAT DEFAULT 25,
  cat       TEXT  DEFAULT NULL,
  max_price FLOAT DEFAULT NULL,
  lim       INT   DEFAULT 20,
  offs      INT   DEFAULT 0
)
RETURNS TABLE (
  id UUID, title TEXT, price NUMERIC, category TEXT,
  photos TEXT[], city TEXT, state TEXT,
  distance_km FLOAT, seller_rating NUMERIC,
  seller_id UUID, status TEXT, created_at TIMESTAMPTZ
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    l.id, l.title, l.price, l.category,
    l.photos, l.city, l.state,
    ROUND((ST_Distance(
      ST_Point(l.lng::float8, l.lat::float8)::geography,
      ST_Point(user_lng, user_lat)::geography
    ) / 1000)::NUMERIC, 2)::FLOAT AS distance_km,
    p.seller_rating,
    l.seller_id, l.status, l.created_at
  FROM public.listings l
  JOIN public.profiles p ON p.id = l.seller_id
  WHERE
    l.status = 'active'
    AND l.lat IS NOT NULL
    AND ST_DWithin(
      ST_Point(l.lng::float8, l.lat::float8)::geography,
      ST_Point(user_lng, user_lat)::geography,
      radius_km * 1000
    )
    AND (cat IS NULL OR l.category = cat)
    AND (max_price IS NULL OR l.price <= max_price)
  ORDER BY
    CASE WHEN l.boost_expires > NOW() THEN 0 ELSE 1 END,
    distance_km ASC,
    l.created_at DESC
  LIMIT lim OFFSET offs;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
