-- ====================================================================
-- MIGRATION: Part 3 Admin Order Visibility & Hindi Catalog Polish
-- Store: Arun Gopal Traders (Maharajganj, UP)
-- Scope:
--   1. Extend get_all_orders_for_admin() with payment_metadata, transaction_id,
--      gateway_payment_id, amount_paid, paid_at, refund_amount, refund_reason, refunded_at
--      using public.is_store_admin() guard.
--   2. Fix mistransliterated / untranslated Hindi product names (name_hi) in public.products.
-- ====================================================================

CREATE OR REPLACE FUNCTION public.get_all_orders_for_admin()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  _result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_store_admin() THEN
    RAISE EXCEPTION 'Access denied: admin privileges required' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_agg(
    jsonb_build_object(
      'id', o.id,
      'order_no', o.order_no,
      'user_id', o.user_id,
      'customer_name', o.customer_name,
      'customer_phone', o.customer_phone,
      'customer_email', o.customer_email,
      'order_type', o.order_type,
      'address', o.address,
      'payment_method', o.payment_method,
      'payment_status', o.payment_status,
      'payment_metadata', o.payment_metadata,
      'transaction_id', o.transaction_id,
      'gateway_payment_id', o.gateway_payment_id,
      'amount_paid', o.amount_paid,
      'paid_at', o.paid_at,
      'refund_amount', o.refund_amount,
      'refund_reason', o.refund_reason,
      'refunded_at', o.refunded_at,
      'coupon_code', o.coupon_code,
      'subtotal', o.subtotal,
      'discount', o.discount,
      'delivery_fee', o.delivery_fee,
      'total', o.total,
      'status', o.status,
      'notes', o.notes,
      'created_at', o.created_at,
      'updated_at', o.updated_at,
      'invoice_no', o.invoice_no,
      'order_items', COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', oi.id,
              'order_id', oi.order_id,
              'product_id', oi.product_id,
              'variant_id', oi.variant_id,
              'name', oi.name,
              'name_en', oi.name_en,
              'name_hi', oi.name_hi,
              'variant_label', oi.variant_label,
              'variant_label_en', oi.variant_label_en,
              'variant_label_hi', oi.variant_label_hi,
              'image_url', oi.image_url,
              'mrp', oi.mrp,
              'price', oi.price,
              'qty', oi.qty
            )
          )
          FROM public.order_items oi
          WHERE oi.order_id = o.id
        ),
        '[]'::jsonb
      ),
      'order_events', COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', oe.id,
              'order_id', oe.order_id,
              'status', oe.status,
              'note', oe.note,
              'created_at', oe.created_at
            ) ORDER BY oe.created_at ASC
          )
          FROM public.order_events oe
          WHERE oe.order_id = o.id
        ),
        '[]'::jsonb
      )
    ) ORDER BY o.created_at DESC
  ) INTO _result
  FROM public.orders o;

  RETURN COALESCE(_result, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_all_orders_for_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_all_orders_for_admin() TO authenticated;

-- Clean up mistransliterated or mixed-language product Hindi titles
UPDATE public.products
SET name_hi = CASE
  WHEN slug = 'haldiram-s-aloo-bhujia' OR name_hi LIKE '%आलओओ%' THEN 'हल्दीराम आलू भुजिया'
  WHEN slug = 'rajdhani-chana-sattu' OR name_hi LIKE '%सटयू%' THEN 'राजधानी चना सत्तू'
  WHEN slug = 'fortune-soya-chunks' OR name_hi LIKE '%चयूनकस%' THEN 'फॉर्च्यून सोयाबीन चंक्स'
  WHEN slug = 'gala-kingkong-grass-floor-broom' OR lower(trim(COALESCE(name_hi, ''))) = 'fool wala jhadu' THEN 'फूल झाड़ू'
  WHEN slug = 'india-gate-basmati-rice' OR name_hi LIKE 'India Gate Basmati%' THEN 'इंडिया गेट बासमती चावल'
  WHEN lower(name) LIKE '%harpic%' OR name_hi LIKE '%हार्पिक Disinfectant%' THEN 'हार्पिक बाथरूम क्लीनर'
  WHEN lower(name) LIKE '%vim%' AND lower(name) LIKE '%dishwash%' OR name_hi LIKE '%विम Lemon%' THEN 'विम लेमन डिशवॉश बार'
  WHEN lower(name) = 'black phenyl' OR lower(trim(COALESCE(name_hi, ''))) = 'black phenyl' THEN 'ब्लैक फिनाइल'
  WHEN lower(name) LIKE '%dettol antiseptic%' OR lower(trim(COALESCE(name_hi, ''))) = 'dettol antiseptic liquid' THEN 'डेटॉल एंटीसेप्टिक लिक्विड'
  WHEN lower(name) LIKE '%steel scrubber%' OR lower(trim(COALESCE(name_hi, ''))) = 'steel scrubber ball' THEN 'स्टील स्क्रबर बॉल'
  ELSE name_hi
END
WHERE slug IN (
  'haldiram-s-aloo-bhujia',
  'rajdhani-chana-sattu',
  'fortune-soya-chunks',
  'gala-kingkong-grass-floor-broom',
  'india-gate-basmati-rice'
)
   OR name_hi LIKE '%आलओओ%'
   OR name_hi LIKE '%सटयू%'
   OR name_hi LIKE '%चयूनकस%'
   OR lower(trim(COALESCE(name_hi, ''))) IN (
     'fool wala jhadu',
     'black phenyl',
     'dettol antiseptic liquid',
     'steel scrubber ball'
   )
   OR name_hi LIKE 'India Gate Basmati%'
   OR name_hi LIKE 'हार्पिक Disinfectant%'
   OR name_hi LIKE 'विम Lemon%';
