\set ON_ERROR_STOP on
BEGIN READ ONLY;
SELECT current_database() = 'postgres' AND session_user = 'supabase_storage_admin'
  AND current_user = 'supabase_storage_admin' AS expected_identity \gset
\if :expected_identity
  SELECT json_build_object(
    'stage','storage-sql',
    'schemaUsage',has_schema_privilege(current_user,'storage','USAGE'),
    'schemaCreate',has_schema_privilege(current_user,'storage','CREATE'),
    'bucketTable',to_regclass('storage.buckets') IS NOT NULL,
    'bucketSelect',COALESCE(has_table_privilege(current_user,to_regclass('storage.buckets'),'SELECT'),false),
    'bucketInsert',COALESCE(has_table_privilege(current_user,to_regclass('storage.buckets'),'INSERT'),false),
    'migrationTable',to_regclass('storage.migrations') IS NOT NULL
  );
  SELECT to_regclass('storage.migrations') IS NOT NULL AS have_migrations \gset
  \if :have_migrations
    SELECT json_build_object('stage','storage-migrations','applied',count(*)) FROM storage.migrations;
  \endif
\else
  \echo {"stage":"storage-sql","errorCode":"UNEXPECTED_SQL_IDENTITY"}
  SELECT 1 / 0;
\endif
ROLLBACK;
