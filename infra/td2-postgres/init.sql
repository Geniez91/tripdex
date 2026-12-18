\set ON_ERROR_STOP on
-- Bootstrap only: the official image runs this once on a new named volume.
CREATE ROLE td2_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE td2_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
SELECT format('ALTER ROLE td2_runtime PASSWORD %L', btrim(pg_read_file('/run/secrets/runtime-password'), E'\r\n ')) \gexec
CREATE ROLE anon NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE ROLE authenticated NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE DATABASE tripdex_fresh OWNER td2_owner;
CREATE DATABASE tripdex_upgrade OWNER td2_owner;
REVOKE ALL ON DATABASE postgres FROM PUBLIC;
REVOKE ALL ON DATABASE tripdex_fresh FROM PUBLIC;
REVOKE ALL ON DATABASE tripdex_upgrade FROM PUBLIC;
GRANT CONNECT ON DATABASE tripdex_fresh TO td2_runtime;
GRANT CONNECT ON DATABASE tripdex_upgrade TO td2_runtime;

\connect tripdex_fresh
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO td2_runtime;
CREATE SCHEMA td2_guard AUTHORIZATION td2_admin;
CREATE TABLE td2_guard.cluster_identity (marker text PRIMARY KEY, purpose text NOT NULL CHECK (purpose='td2-pg-qualification'));
INSERT INTO td2_guard.cluster_identity VALUES (btrim(pg_read_file('/run/secrets/cluster-marker'), E'\r\n '), 'td2-pg-qualification');
REVOKE ALL ON SCHEMA td2_guard FROM PUBLIC;
REVOKE ALL ON td2_guard.cluster_identity FROM PUBLIC;
GRANT USAGE ON SCHEMA td2_guard TO td2_runtime;
GRANT SELECT ON td2_guard.cluster_identity TO td2_runtime;

\connect tripdex_upgrade
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO td2_runtime;
CREATE SCHEMA td2_guard AUTHORIZATION td2_admin;
CREATE TABLE td2_guard.cluster_identity (marker text PRIMARY KEY, purpose text NOT NULL CHECK (purpose='td2-pg-qualification'));
INSERT INTO td2_guard.cluster_identity VALUES (btrim(pg_read_file('/run/secrets/cluster-marker'), E'\r\n '), 'td2-pg-qualification');
REVOKE ALL ON SCHEMA td2_guard FROM PUBLIC;
REVOKE ALL ON td2_guard.cluster_identity FROM PUBLIC;
GRANT USAGE ON SCHEMA td2_guard TO td2_runtime;
GRANT SELECT ON td2_guard.cluster_identity TO td2_runtime;
