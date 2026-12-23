-- Reconstructed schema from read-only Supabase catalog metadata, captured 2026-12-24.
-- No application rows or secrets are included. See README for reconstruction scope and security notes.

CREATE SCHEMA IF NOT EXISTS public;

CREATE SEQUENCE IF NOT EXISTS public.order_no_seq AS bigint START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;

CREATE TABLE IF NOT EXISTS public."products" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "slug" text NOT NULL,
    "name" text NOT NULL,
    "category" text DEFAULT 'Bracelets'::text NOT NULL,
    "price" numeric(10,2),
    "stock" integer DEFAULT 0 NOT NULL,
    "availability" text DEFAULT 'made_to_order'::text NOT NULL,
    "photo_url" text,
    "blurb" text,
    "description" text,
    "details" text[] DEFAULT '{}'::text[],
    "colours" text[] DEFAULT '{}'::text[],
    "instagram" text,
    "sort_order" integer DEFAULT 100 NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "products_availability_check" CHECK (availability = ANY (ARRAY['in_stock'::text, 'made_to_order'::text, 'sold_out'::text, 'hidden'::text])),
    CONSTRAINT "products_pkey" PRIMARY KEY (id),
    CONSTRAINT "products_slug_key" UNIQUE (slug),
    CONSTRAINT "products_stock_check" CHECK (stock >= 0)
);

CREATE TABLE IF NOT EXISTS public."profiles" (
    "id" uuid NOT NULL,
    "email" text,
    "full_name" text,
    "phone" text,
    "role" text DEFAULT 'customer'::text NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE,
    CONSTRAINT "profiles_pkey" PRIMARY KEY (id),
    CONSTRAINT "profiles_role_check" CHECK (role = ANY (ARRAY['customer'::text, 'admin'::text]))
);

CREATE TABLE IF NOT EXISTS public."orders" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "order_no" text NOT NULL,
    "user_id" uuid,
    "customer_name" text NOT NULL,
    "phone" text,
    "address" text,
    "notes" text,
    "status" text DEFAULT 'new'::text NOT NULL,
    "items_total" numeric(10,2),
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "orders_order_no_key" UNIQUE (order_no),
    CONSTRAINT "orders_pkey" PRIMARY KEY (id),
    CONSTRAINT "orders_status_check" CHECK (status = ANY (ARRAY['new'::text, 'confirmed'::text, 'packed'::text, 'shipped'::text, 'delivered'::text, 'cancelled'::text])),
    CONSTRAINT "orders_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public."order_items" (
    "id" uuid DEFAULT gen_random_uuid() NOT NULL,
    "order_id" uuid NOT NULL,
    "product_id" uuid,
    "product_slug" text,
    "product_name" text NOT NULL,
    "unit_price" numeric(10,2),
    "qty" integer NOT NULL,
    "line_total" numeric(10,2),
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    CONSTRAINT "order_items_pkey" PRIMARY KEY (id),
    CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL,
    CONSTRAINT "order_items_qty_check" CHECK (qty > 0 AND qty <= 99)
);

CREATE TABLE IF NOT EXISTS public."heartbeat" (
    "id" integer NOT NULL,
    "last_ping" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "heartbeat_pkey" PRIMARY KEY (id)
);

CREATE OR REPLACE FUNCTION public.admin_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v jsonb;
begin
 if not public.is_admin() then raise exception 'Not allowed'; end if;
 select jsonb_build_object(
 'orders', (select count(*) from public.orders),
 'customers', (select count(*) from public.profiles where role = 'customer'),
 'units', (select coalesce(sum(qty),0) from public.order_items),
 'revenue', (select coalesce(sum(line_total),0) from public.order_items),
 'low_stock', (select count(*) from public.products where availability = 'in_stock' and stock <= 2),
 'out_of_stock', (select count(*) from public.products where availability = 'sold_out' or (availability='in_stock' and stock = 0))
 ) into v;
 return v;
end; $function$

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 insert into public.profiles (id, email, full_name, phone)
 values (new.id, new.email,
 coalesce(new.raw_user_meta_data->>'full_name',''),
 coalesce(new.raw_user_meta_data->>'phone',''))
 on conflict (id) do nothing;
 return new;
end; $function$

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin');
$function$

CREATE OR REPLACE FUNCTION public.set_order_no()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
 if new.order_no is null or new.order_no = '' then
 new.order_no := 'SH-' || to_char(now() at time zone 'Asia/Kolkata','YYMMDD') || '-' || lpad(nextval('public.order_no_seq')::text, 3, '0');
 end if;
 return new;
end; $function$

CREATE OR REPLACE FUNCTION public.touch_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin new.updated_at := now(); return new; end; $function$

CREATE OR REPLACE FUNCTION public.decrement_stock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if new.product_id is not null then
 update public.products
 set stock = greatest(stock - new.qty, 0),
 availability = case when availability = 'in_stock' and stock - new.qty <= 0 then 'sold_out' else availability end
 where id = new.product_id and availability = 'in_stock';
 end if;
 return new;
end; $function$

CREATE OR REPLACE FUNCTION public.guard_profile_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is not null and new.role is distinct from old.role and not public.is_admin() then
 new.role := old.role;
 end if;
 return new;
end; $function$

CREATE OR REPLACE FUNCTION public.place_order(p_name text, p_phone text, p_address text, p_notes text, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
 v_order public.orders;
 v_item jsonb;
 v_prod public.products;
 v_qty int;
 v_total numeric := 0;
 v_all boolean := true;
begin
 if p_name is null or length(trim(p_name)) = 0 then
 raise exception 'A name is needed on the order';
 end if;
 if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
 raise exception 'The bag is empty';
 end if;

 insert into public.orders (order_no, user_id, customer_name, phone, address, notes)
 values ('', auth.uid(), left(trim(p_name), 120), nullif(left(trim(coalesce(p_phone,'')), 40), ''),
 nullif(left(trim(coalesce(p_address,'')), 400), ''), nullif(left(trim(coalesce(p_notes,'')), 400), ''))
 returning * into v_order;

 for v_item in select * from jsonb_array_elements(p_items) loop
 select * into v_prod from public.products where slug = v_item->>'slug' and availability <> 'hidden';
 if v_prod.id is null then continue; end if;
 v_qty := greatest(1, least(99, coalesce((v_item->>'qty')::int, 1)));
 insert into public.order_items (order_id, product_id, product_slug, product_name, unit_price, qty, line_total)
 values (v_order.id, v_prod.id, v_prod.slug, v_prod.name, v_prod.price, v_qty,
 case when v_prod.price is not null then v_prod.price * v_qty else null end);
 if v_prod.price is null then
 v_all := false;
 else
 v_total := v_total + v_prod.price * v_qty;
 end if;
 end loop;

 update public.orders set items_total = case when v_all then v_total else null end where id = v_order.id;
 return jsonb_build_object('id', v_order.id, 'order_no', v_order.order_no,
 'total', case when v_all then v_total else null end);
end; $function$

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
CREATE TRIGGER order_items_decrement_stock AFTER INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION decrement_stock();
CREATE TRIGGER orders_touch BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER set_order_no BEFORE INSERT ON orders FOR EACH ROW EXECUTE FUNCTION set_order_no();
CREATE TRIGGER products_touch BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER guard_profile_role BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION guard_profile_role();

ALTER TABLE public."products" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."orders" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."order_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."heartbeat" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "order_items_insert" ON public."order_items" AS PERMISSIVE FOR INSERT TO "anon", "authenticated" WITH CHECK (true);
CREATE POLICY "order_items_select" ON public."order_items" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((EXISTS ( SELECT 1
 FROM orders o
 WHERE ((o.id = order_items.order_id) AND (((o.user_id IS NOT NULL) AND (o.user_id = auth.uid())) OR is_admin())))));
CREATE POLICY "orders_admin_delete" ON public."orders" AS PERMISSIVE FOR DELETE TO "authenticated" USING (is_admin());
CREATE POLICY "orders_admin_update" ON public."orders" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "orders_insert" ON public."orders" AS PERMISSIVE FOR INSERT TO "anon", "authenticated" WITH CHECK (((user_id IS NULL) OR (user_id = auth.uid())));
CREATE POLICY "orders_select" ON public."orders" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((((user_id IS NOT NULL) AND (user_id = auth.uid())) OR is_admin()));
CREATE POLICY "products_admin_delete" ON public."products" AS PERMISSIVE FOR DELETE TO "authenticated" USING (is_admin());
CREATE POLICY "products_admin_insert" ON public."products" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (is_admin());
CREATE POLICY "products_admin_update" ON public."products" AS PERMISSIVE FOR UPDATE TO "authenticated" USING (is_admin()) WITH CHECK (is_admin());
CREATE POLICY "products_read" ON public."products" AS PERMISSIVE FOR SELECT TO PUBLIC USING (((availability <> 'hidden'::text) OR is_admin()));
CREATE POLICY "profiles_insert" ON public."profiles" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((id = auth.uid()));
CREATE POLICY "profiles_select" ON public."profiles" AS PERMISSIVE FOR SELECT TO PUBLIC USING (((id = auth.uid()) OR is_admin()));
CREATE POLICY "profiles_update" ON public."profiles" AS PERMISSIVE FOR UPDATE TO PUBLIC USING (((id = auth.uid()) OR is_admin())) WITH CHECK (((id = auth.uid()) OR is_admin()));

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON TABLE public.products TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.products TO authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;
GRANT SELECT, UPDATE ON TABLE public.orders TO authenticated;
GRANT SELECT ON TABLE public.order_items TO authenticated;
GRANT INSERT ON TABLE public.heartbeat TO service_role;

REVOKE EXECUTE ON FUNCTION public.admin_summary() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_order_no() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.touch_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.decrement_stock() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_profile_role() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.place_order(text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.place_order(text, text, text, text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;

-- This application grant list intentionally excludes the live project's extra
-- TRUNCATE, TRIGGER, and REFERENCES privileges for anon/authenticated.
-- Product-photo storage bucket and Storage policies are managed separately.
