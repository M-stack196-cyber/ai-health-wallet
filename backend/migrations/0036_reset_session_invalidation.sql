CREATE FUNCTION public.consume_reset_sessions_on_security_version_change() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE public.patient_password_reset_sessions
    SET consumed_at = COALESCE(consumed_at, clock_timestamp())
    WHERE patient_id = NEW.id AND consumed_at IS NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_reset_sessions_on_security_version_change() FROM PUBLIC, health_wallet_app;

CREATE TRIGGER patient_reset_sessions_security_version
AFTER UPDATE OF security_version ON public.patients
FOR EACH ROW
WHEN (OLD.security_version IS DISTINCT FROM NEW.security_version)
EXECUTE FUNCTION public.consume_reset_sessions_on_security_version_change();

CREATE FUNCTION public.consume_reset_sessions_on_account_status_change() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE public.patient_password_reset_sessions
    SET consumed_at = COALESCE(consumed_at, clock_timestamp())
    WHERE patient_id = NEW.id AND consumed_at IS NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.consume_reset_sessions_on_account_status_change() FROM PUBLIC, health_wallet_app;

CREATE TRIGGER patient_reset_sessions_account_status
AFTER UPDATE OF account_status ON public.patients
FOR EACH ROW
WHEN (OLD.account_status IS DISTINCT FROM NEW.account_status)
EXECUTE FUNCTION public.consume_reset_sessions_on_account_status_change();

CREATE FUNCTION public.erase_reset_sessions_after_account_erasure() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  DELETE FROM public.patient_password_reset_sessions WHERE patient_id = NEW.patient_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.erase_reset_sessions_after_account_erasure() FROM PUBLIC, health_wallet_app;

CREATE TRIGGER patient_reset_sessions_erasure
AFTER UPDATE OF state ON public.patient_deletion_requests
FOR EACH ROW
WHEN (NEW.state = 'erased' AND OLD.state IS DISTINCT FROM NEW.state)
EXECUTE FUNCTION public.erase_reset_sessions_after_account_erasure();
