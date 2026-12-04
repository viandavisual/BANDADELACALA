-- BANDA DE LA CALA v1.180 · canvi de compte en el mateix dispositiu.
-- Executar UNA vegada a Supabase > SQL Editor abans de publicar el PATCH.
-- No es modifiquen les polítiques RLS de la taula ni els comptes d'usuari.
-- La prova de possessió exigeix el parell p256dh/auth de la subscripció existent.

CREATE OR REPLACE FUNCTION public.banda_claim_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_changed integer := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000'; END IF;
  IF p_endpoint IS NULL OR length(p_endpoint) < 20 OR length(p_endpoint) > 4096
    OR p_endpoint !~ '^https://' OR p_p256dh IS NULL OR length(p_p256dh) < 20
    OR p_auth IS NULL OR length(p_auth) < 12 THEN
    RETURN false;
  END IF;

  -- Una fila del dispositiu no pot passar a un altre compte sense la prova de possessió.
  INSERT INTO public.push_subscriptions AS existing
    (user_id, endpoint, p256dh, auth, user_agent, updated_at)
  VALUES
    (v_uid, p_endpoint, p_p256dh, p_auth, left(coalesce(p_user_agent,''),300), now())
  ON CONFLICT (endpoint) DO UPDATE
    SET user_id = EXCLUDED.user_id,
        user_agent = EXCLUDED.user_agent,
        updated_at = EXCLUDED.updated_at
  WHERE existing.p256dh = EXCLUDED.p256dh
    AND existing.auth = EXCLUDED.auth;

  GET DIAGNOSTICS v_changed = ROW_COUNT;
  RETURN v_changed = 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.banda_release_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_deleted integer := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000'; END IF;
  IF p_endpoint IS NULL OR p_p256dh IS NULL OR p_auth IS NULL THEN RETURN false; END IF;

  -- Només elimina el vincle d'AQUEST dispositiu amb el compte que tanca sessió.
  -- No esborra la subscripció PushManager del navegador, ni les d'altres dispositius.
  DELETE FROM public.push_subscriptions
   WHERE user_id = v_uid
     AND endpoint = p_endpoint
     AND p256dh = p_p256dh
     AND auth = p_auth;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.banda_claim_push_subscription(text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.banda_release_push_subscription(text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.banda_claim_push_subscription(text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.banda_release_push_subscription(text,text,text) TO authenticated;
