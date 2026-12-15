\set ON_ERROR_STOP on
\getenv auth_password TD2_AUTH_DB_PASSWORD
\getenv storage_password TD2_STORAGE_DB_PASSWORD
\getenv rest_password TD2_REST_DB_PASSWORD
\getenv app_password TD2_APP_DB_PASSWORD

-- Only on the new dedicated cluster, before Auth/Storage are started.
\echo TD2_SQL_STAGE TARGET_GUARD
BEGIN;
DO $td2$
BEGIN
  IF current_database() <> 'postgres' OR session_user <> 'supabase_admin'
      OR current_user <> 'supabase_admin'
      OR NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user)
      OR current_setting('server_version_num')::integer / 10000 <> 17
      OR EXISTS (SELECT 1 FROM pg_database WHERE datname = 'tripdex_auth_storage') THEN
    RAISE EXCEPTION 'TD2_BOOTSTRAP_TARGET_REFUSED';
  END IF;
END
$td2$;
\echo TD2_SQL_STAGE AUTH_ROLE_PASSWORD
ALTER ROLE supabase_auth_admin PASSWORD :'auth_password';
\echo TD2_SQL_STAGE STORAGE_ROLE_PASSWORD
ALTER ROLE supabase_storage_admin PASSWORD :'storage_password';
\echo TD2_SQL_STAGE REST_ROLE_CREATE
CREATE ROLE td2_rest LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'rest_password';
\echo TD2_SQL_STAGE REST_ROLE_MEMBERSHIP
GRANT anon, authenticated, service_role TO td2_rest;
\echo TD2_SQL_STAGE APP_OWNER_CREATE
CREATE ROLE td2_auth_app_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
\echo TD2_SQL_STAGE APP_RUNTIME_CREATE
CREATE ROLE td2_auth_app_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'app_password';
\echo TD2_SQL_STAGE PLATFORM_PUBLIC_CONNECT_REVOKE
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;
\echo TD2_SQL_STAGE PLATFORM_SERVICE_CONNECT_GRANT
GRANT CONNECT ON DATABASE postgres TO supabase_auth_admin, supabase_storage_admin, td2_rest;
\echo TD2_SQL_STAGE TEMPLATE_PUBLIC_CONNECT_REVOKE
REVOKE CONNECT ON DATABASE template1 FROM PUBLIC;
\echo TD2_SQL_STAGE ROLES_COMMIT
COMMIT;
\echo TD2_SQL_STAGE APP_DATABASE_CREATE
CREATE DATABASE tripdex_auth_storage OWNER td2_auth_app_owner ALLOW_CONNECTIONS false;
\echo TD2_SQL_STAGE APP_PUBLIC_ACCESS_REVOKE
REVOKE ALL ON DATABASE tripdex_auth_storage FROM PUBLIC;
\echo TD2_SQL_STAGE APP_RUNTIME_CONNECT_GRANT
GRANT CONNECT ON DATABASE tripdex_auth_storage TO td2_auth_app_runtime;
\echo TD2_SQL_STAGE APP_DATABASE_ENABLE
ALTER DATABASE tripdex_auth_storage ALLOW_CONNECTIONS true;
