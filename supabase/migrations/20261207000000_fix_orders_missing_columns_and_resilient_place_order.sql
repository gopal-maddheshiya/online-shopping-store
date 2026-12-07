-- ====================================================================
-- MIGRATION: Fix Missing Columns on public.orders & public.billing_audit_logs
--            and Ensure Store Pickup Has No Minimum Order in place_order()
-- Store: Arun Gopal Traders (Maharajganj, UP)
-- Root cause resolved:
--   Live Supabase was missing orders.paid_at, orders.transaction_id, and
--   billing_audit_logs.changed_by_user_id, causing _generate_invoice_for_order_internal()
--   inside place_order() to abort every order with SQLSTATE 42703:
--   `record "_ord" has no field "paid_at"`.
-- ====================================================================

CREATE SEQUENCE IF NOT EXISTS public.order_number_seq START WITH 1001 MINVALUE 1;
CREATE SEQUENCE IF NOT EXISTS public.invoice_number_seq START WITH 1001 MINVALUE 1;

-- 1. Idempotently ensure all order billing & payment columns exist on public.orders
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'pending';
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS transaction_id text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS paid_at timestamptz;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS gateway_order_id text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS gateway_payment_id text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS amount_paid numeric(12,2) DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_attempts int DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_error text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS payment_metadata jsonb DEFAULT '{}'::jsonb;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS invoice_no text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS refund_amount numeric(12,2) DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS refund_reason text;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS refunded_at timestamptz;

-- 2. Idempotently ensure billing_audit_logs has changed_by_user_id for refund/payment auditing
ALTER TABLE public.billing_audit_logs ADD COLUMN IF NOT EXISTS changed_by_user_id uuid REFERENCES auth.users(id);

-- 3. Update place_order() so Store Pickup orders work for any positive cart amount
--    (consistent with Cart UI: min_order_value applies to Home Delivery only)
--    and guard against blank customer_name cleanly.
DROP FUNCTION IF EXISTS public.place_order(jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.place_order(
  _order_payload jsonb,
  _items_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  _new_order_id uuid;
  _new_order_no text;
  _item jsonb;
  _var_id uuid;
  _prod_id uuid;
  _var_stock int;
  _qty int;
  _var_price numeric(10,2);
  _var_mrp numeric(10,2);
  _var_label text;
  _var_label_en text;
  _var_label_hi text;
  _prod_name text;
  _prod_name_en text;
  _prod_name_hi text;
  _img_url text;
  _calc_subtotal numeric(10,2) := 0;
  _delivery_fee numeric(10,2) := 0;
  _delivery_enabled boolean := true;
  _discount numeric(10,2) := 0;
  _final_total numeric(10,2) := 0;
  _free_thresh numeric(10,2) := 499;
  _min_order numeric(10,2) := 99;
  _clean_name text;
  _clean_phone text;
  _order_type text;
  _payment_method text;
  _coupon_code text;
  _coupon record;
  _validated_items jsonb := '[]'::jsonb;
  _invoice_json jsonb;
BEGIN
  IF _items_payload IS NULL OR jsonb_typeof(_items_payload) <> 'array' OR jsonb_array_length(_items_payload) = 0 THEN
    RAISE EXCEPTION 'Order items cannot be empty';
  END IF;

  SELECT
    free_delivery_threshold,
    min_order_value,
    delivery_fee,
    COALESCE(delivery_enabled, true)
  INTO _free_thresh, _min_order, _delivery_fee, _delivery_enabled
  FROM public.store_settings
  WHERE id = 1;

  _order_type := lower(trim(COALESCE(_order_payload->>'order_type', 'delivery')));
  IF _order_type NOT IN ('delivery', 'pickup') THEN
    _order_type := 'delivery';
  END IF;
  IF NOT _delivery_enabled THEN
    _order_type := 'pickup';
  END IF;

  _payment_method := lower(trim(COALESCE(_order_payload->>'payment_method', 'cod')));
  IF _payment_method NOT IN ('cod', 'pay_at_store', 'upi', 'qr', 'card') THEN
    RAISE EXCEPTION 'Unsupported payment method: %', _payment_method;
  END IF;
  IF _order_type = 'pickup' AND _payment_method = 'cod' THEN
    _payment_method := 'pay_at_store';
  END IF;

  _clean_name := NULLIF(TRIM(COALESCE(_order_payload->>'customer_name', '')), '');
  IF _clean_name IS NULL THEN
    RAISE EXCEPTION 'Please provide your full name';
  END IF;

  _clean_phone := regexp_replace(COALESCE(_order_payload->>'customer_phone', ''), '\D', '', 'g');
  IF length(_clean_phone) > 10 THEN
    _clean_phone := right(_clean_phone, 10);
  END IF;
  IF length(_clean_phone) <> 10 THEN
    RAISE EXCEPTION 'Please provide a valid 10-digit mobile number';
  END IF;

  -- Lock & validate every variant strictly from DB catalog (no client-trusted prices)
  FOR _item IN SELECT * FROM jsonb_array_elements(_items_payload)
  LOOP
    _var_id := NULLIF(trim(_item->>'variant_id'), '')::uuid;
    _qty := COALESCE((_item->>'qty')::int, 1);

    IF _var_id IS NULL THEN
      RAISE EXCEPTION 'Each order item must reference a valid variant_id';
    END IF;
    IF _qty <= 0 OR _qty > 200 THEN
      RAISE EXCEPTION 'Invalid item quantity: %', _qty;
    END IF;

    SELECT
      pv.product_id,
      pv.price,
      pv.mrp,
      pv.label,
      pv.label_en,
      pv.label_hi,
      pv.stock,
      p.name,
      p.name_en,
      p.name_hi,
      p.image_url
    INTO
      _prod_id,
      _var_price,
      _var_mrp,
      _var_label,
      _var_label_en,
      _var_label_hi,
      _var_stock,
      _prod_name,
      _prod_name_en,
      _prod_name_hi,
      _img_url
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    WHERE pv.id = _var_id
      AND pv.is_active = true
      AND p.is_active = true
    FOR UPDATE OF pv;

    IF NOT FOUND OR _var_price IS NULL THEN
      RAISE EXCEPTION 'Product variant % is unavailable or inactive', _var_id;
    END IF;

    IF _var_stock < _qty THEN
      RAISE EXCEPTION 'Insufficient stock for % (%) — only % left', _prod_name, _var_label, _var_stock;
    END IF;

    UPDATE public.product_variants
    SET stock = stock - _qty
    WHERE id = _var_id;

    _calc_subtotal := _calc_subtotal + (_var_price * _qty);

    _validated_items := _validated_items || jsonb_build_object(
      'product_id', _prod_id,
      'variant_id', _var_id,
      'name', _prod_name,
      'name_en', COALESCE(_prod_name_en, _prod_name),
      'name_hi', _prod_name_hi,
      'variant_label', COALESCE(_var_label, 'Standard'),
      'variant_label_en', COALESCE(_var_label_en, _var_label, 'Standard'),
      'variant_label_hi', _var_label_hi,
      'image_url', _img_url,
      'mrp', GREATEST(COALESCE(_var_mrp, _var_price), _var_price),
      'price', _var_price,
      'qty', _qty
    );
  END LOOP;

  -- Enforce minimum order threshold for Home Delivery (Store Pickup has no minimum)
  IF _order_type = 'delivery' AND _calc_subtotal < COALESCE(_min_order, 0) THEN
    RAISE EXCEPTION 'Minimum order amount for home delivery is ₹%', _min_order;
  END IF;

  -- Compute delivery charge server-side
  IF _order_type = 'pickup' OR _calc_subtotal >= COALESCE(_free_thresh, 499) THEN
    _delivery_fee := 0;
  ELSE
    _delivery_fee := GREATEST(COALESCE(_delivery_fee, 0), 0);
  END IF;

  -- Authoritative coupon validation & redemption tracking
  _coupon_code := upper(NULLIF(trim(_order_payload->>'coupon_code'), ''));
  _discount := 0;

  IF _coupon_code IS NOT NULL THEN
    SELECT * INTO _coupon
    FROM public.coupons
    WHERE upper(code) = _coupon_code
      AND is_active = true
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invalid or inactive coupon code: %', _coupon_code;
    END IF;

    IF _coupon.starts_at IS NOT NULL AND now() < _coupon.starts_at THEN
      RAISE EXCEPTION 'Coupon % is not active yet', _coupon_code;
    END IF;
    IF _coupon.ends_at IS NOT NULL AND now() > _coupon.ends_at THEN
      RAISE EXCEPTION 'Coupon % has expired', _coupon_code;
    END IF;
    IF _coupon.usage_limit IS NOT NULL AND _coupon.used_count >= _coupon.usage_limit THEN
      RAISE EXCEPTION 'Coupon % usage limit has been reached', _coupon_code;
    END IF;
    IF _calc_subtotal < COALESCE(_coupon.min_order, 0) THEN
      RAISE EXCEPTION 'Minimum order ₹% required for coupon %', _coupon.min_order, _coupon_code;
    END IF;

    IF _coupon.discount_type = 'percent' THEN
      _discount := ROUND((_calc_subtotal * _coupon.value) / 100.0, 2);
      IF _coupon.max_discount IS NOT NULL AND _coupon.max_discount > 0 THEN
        _discount := LEAST(_discount, _coupon.max_discount);
      END IF;
    ELSE
      _discount := _coupon.value;
    END IF;

    _discount := LEAST(GREATEST(_discount, 0), _calc_subtotal);

    UPDATE public.coupons
    SET used_count = used_count + 1
    WHERE id = _coupon.id;
  END IF;

  _final_total := GREATEST(_calc_subtotal + _delivery_fee - _discount, 0);

  -- Insert order (always force status='placed', payment_status='pending', user_id=auth.uid())
  INSERT INTO public.orders (
    user_id,
    customer_name,
    customer_phone,
    customer_email,
    order_type,
    address,
    payment_method,
    payment_status,
    coupon_code,
    subtotal,
    discount,
    delivery_fee,
    total,
    status,
    notes
  ) VALUES (
    auth.uid(),
    _clean_name,
    _clean_phone,
    NULLIF(TRIM(_order_payload->>'customer_email'), ''),
    _order_type,
    COALESCE(_order_payload->'address', '{}'::jsonb),
    _payment_method,
    'pending',
    _coupon_code,
    _calc_subtotal,
    _discount,
    _delivery_fee,
    _final_total,
    'placed',
    NULLIF(TRIM(_order_payload->>'notes'), '')
  )
  RETURNING id, order_no INTO _new_order_id, _new_order_no;

  -- Insert strictly server-verified order_items rows
  FOR _item IN SELECT * FROM jsonb_array_elements(_validated_items)
  LOOP
    INSERT INTO public.order_items (
      order_id,
      product_id,
      variant_id,
      name,
      name_en,
      name_hi,
      variant_label,
      variant_label_en,
      variant_label_hi,
      image_url,
      mrp,
      price,
      qty
    ) VALUES (
      _new_order_id,
      (_item->>'product_id')::uuid,
      (_item->>'variant_id')::uuid,
      _item->>'name',
      _item->>'name_en',
      NULLIF(_item->>'name_hi', ''),
      _item->>'variant_label',
      _item->>'variant_label_en',
      NULLIF(_item->>'variant_label_hi', ''),
      NULLIF(_item->>'image_url', ''),
      (_item->>'mrp')::numeric,
      (_item->>'price')::numeric,
      (_item->>'qty')::int
    );
  END LOOP;

  _invoice_json := public._generate_invoice_for_order_internal(_new_order_id);

  RETURN jsonb_build_object(
    'success', true,
    'order_id', _new_order_id,
    'order_no', _new_order_no,
    'invoice_no', _invoice_json->>'invoice_no',
    'total', _final_total,
    'subtotal', _calc_subtotal,
    'delivery_fee', _delivery_fee,
    'discount', _discount,
    'status', 'placed',
    'payment_status', 'pending'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.place_order(jsonb, jsonb) TO anon, authenticated;
