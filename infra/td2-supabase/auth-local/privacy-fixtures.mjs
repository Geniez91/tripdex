import { verify } from './http-cases.mjs'

const role = 'td2_auth_app_runtime'
const policy = 'td2_privacy_case'
const catalogTables = ['photoContest','city']
const grants = {
  relationship:'SELECT, INSERT, UPDATE (status), DELETE',
  userBlock:'SELECT, INSERT, DELETE',
  photoContest:'SELECT, UPDATE (id)',
  photoContestVote:'SELECT, INSERT, UPDATE ("submissionId")',
  city:'SELECT'
}


const tableNames = [...Object.keys(grants),'photoContestSubmission']
const sqlNames = names => names.map(name=>"'"+name+"'").join(',')
export const privacyPrivilegeQuery = `WITH inspected AS (
  SELECT c.oid,c.relname,c.relrowsecurity,pg_get_userbyid(c.relowner) AS owner
  FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE n.nspname='public' AND c.relname IN (${sqlNames(tableNames)}) AND c.relkind='r'
)
SELECT
  (SELECT count(*)=${tableNames.length} AND bool_and(owner='td2_auth_app_owner') FROM inspected) AS relations,
  NOT EXISTS (SELECT 1 FROM inspected
    WHERE relrowsecurity <> (relname NOT IN (${sqlNames(catalogTables)}))) AS rls,
  NOT EXISTS (SELECT 1 FROM inspected WHERE
    has_any_column_privilege('${role}',oid,'SELECT,INSERT,UPDATE,REFERENCES')
    OR has_table_privilege('${role}',oid,'DELETE,TRUNCATE,TRIGGER'))
    AND NOT has_any_column_privilege('${role}','public."user"','UPDATE') AS privileges,
  NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND policyname IN
    ('${policy}','${policy}_user','td2_storage_case_update','td2_storage_case_submission',
     'td2_auth_case_read','td2_auth_case_insert')) AS policies;`

export function privacyPrivilegeIssue(state) {
  for (const [field,code] of [
    ['relations','PRIVACY_RELATIONS_MISMATCH'], ['rls','PRIVACY_RLS_MISMATCH'],
    ['privileges','PRIVACY_RUNTIME_GRANTS_PRESENT'], ['policies','PRIVACY_POLICIES_PRESENT']
  ]) {
    if (state?.[field] !== true) return code
  }
  return null
}


export const privacyRuntimeQuery = `WITH expected(name,can_insert,can_delete,updates) AS (VALUES
  ('user',true,false,ARRAY['profileVisibility','updatedAt']),
  ('trip',false,false,ARRAY['coverStoragePath','updatedAt']),
  ('relationship',true,true,ARRAY['status']),
  ('userBlock',true,true,ARRAY[]::text[]),
  ('photoContest',false,false,ARRAY['id']),
  ('photoContestSubmission',true,false,ARRAY[]::text[]),
  ('photoContestVote',true,false,ARRAY['submissionId']),
  ('city',false,false,ARRAY[]::text[]))
SELECT name,
  coalesce(row_security_active(c.oid)
    AND has_table_privilege(c.oid,'SELECT')
    AND has_table_privilege(c.oid,'INSERT')=can_insert
    AND has_table_privilege(c.oid,'DELETE')=can_delete
    AND NOT has_table_privilege(c.oid,'UPDATE,TRUNCATE,REFERENCES,TRIGGER')
    AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid
      AND a.attnum>0 AND NOT a.attisdropped AND (
        has_column_privilege(c.oid,a.attnum,'UPDATE')<>(a.attname::text=ANY(updates))
        OR has_column_privilege(c.oid,a.attnum,'INSERT')<>can_insert
        OR has_column_privilege(c.oid,a.attnum,'REFERENCES'))),false) AS safe
FROM expected
LEFT JOIN pg_class c ON c.relnamespace='public'::regnamespace AND c.relname=name AND c.relkind='r'
ORDER BY name;`

export function baseRuntimePrivilegeIssue(state,{storageOnly,privacyOnly}) {
  if (state?.submission_select !== (storageOnly || privacyOnly)) return 'RUNTIME_SUBMISSION_SELECT_MISMATCH'
  return state?.minimal === true ? null : 'RUNTIME_BASE_PRIVILEGES_MISMATCH'
}

export function validPrivacyRuntime(rows) {
  const expected = ['user','trip',...tableNames]
  return Array.isArray(rows) && rows.length===expected.length
    && expected.every(name=>rows.filter(row=>row?.name===name && row.safe===true).length===1)
}

export function privacyFixtures({owner,accounts,contestIds}) {
  verify(accounts.every(({email})=>/^[ab]-[0-9a-f]{12}@example\.com$/.test(email))
    && contestIds.every(id=>/^[a-f0-9-]{36}$/.test(id)))
  const users = `SELECT id FROM public."user" WHERE email IN ('${accounts.map(x=>x.email).join("','")}')`
  const pair = (first,second) => `"${first}" IN (${users}) AND "${second}" IN (${users})`
  const predicate = {
    relationship:pair('firstUserId','secondUserId'),
    userBlock:pair('blockerId','blockedId'),
    photoContest:`id IN ('${contestIds.join("','")}')`,
    photoContestSubmission:`"contestId" IN ('${contestIds.join("','")}') AND "userId" IN (${users})`,
    photoContestVote:`"contestId" IN ('${contestIds.join("','")}') AND "userId" IN (${users})`,
    city:'false'
  }
  async function grant() {
    // Contest SQL takes a row lock; enable RLS before granting even a column-level UPDATE.
    for (const table of catalogTables) await owner.query(`ALTER TABLE public."${table}" ENABLE ROW LEVEL SECURITY`)
    for (const [table,privileges] of Object.entries(grants)) {
      await owner.query(`GRANT ${privileges} ON public."${table}" TO ${role};
        CREATE POLICY ${policy} ON public."${table}" TO ${role}
        USING (${predicate[table]}) WITH CHECK (${table==='photoContest' ? 'false' : predicate[table]});`)
    }
    await owner.query(`GRANT UPDATE ("profileVisibility","updatedAt") ON public."user" TO ${role};
      CREATE POLICY ${policy}_user ON public."user" FOR UPDATE TO ${role}
        USING (email IN ('${accounts.map(x=>x.email).join("','")}'));
      GRANT INSERT ON public."photoContestSubmission" TO ${role};
      CREATE POLICY ${policy} ON public."photoContestSubmission" FOR INSERT TO ${role}
        WITH CHECK (${predicate.photoContestSubmission});`)
  }
  async function clearPair() {
    // The pair is matched by both synthetic account IDs, never by a broad user or table filter.
    await owner.query(`DELETE FROM public."userBlock" WHERE ${predicate.userBlock};
      DELETE FROM public.relationship WHERE ${predicate.relationship};`)
  }
  async function cleanup({removeFixtures=true}={}) {
    if (removeFixtures) {
      await clearPair()
      await owner.query('DELETE FROM public."photoContestVote" WHERE "contestId"=ANY($1::text[])',[contestIds])
      await owner.query('DELETE FROM public."photoContestSubmission" WHERE "contestId"=ANY($1::text[])',[contestIds])
      await owner.query('DELETE FROM public."photoContest" WHERE id=ANY($1::text[])',[contestIds])
    }
    const {rows:[result]} = await owner.query(`SELECT NOT EXISTS(SELECT 1 FROM public."userBlock" WHERE ${predicate.userBlock})
      AND NOT EXISTS(SELECT 1 FROM public.relationship WHERE ${predicate.relationship})
      AND NOT EXISTS(SELECT 1 FROM public."photoContest" WHERE id=ANY($1::text[]))
      AND NOT EXISTS(SELECT 1 FROM public."photoContestSubmission" WHERE "contestId"=ANY($1::text[]))
      AND NOT EXISTS(SELECT 1 FROM public."photoContestVote" WHERE "contestId"=ANY($1::text[])) AS absent`,[contestIds])
    verify(result.absent)
    for (const [table,privileges] of Object.entries(grants)) {
      await owner.query(`DROP POLICY ${policy} ON public."${table}";
        REVOKE ${privileges} ON public."${table}" FROM ${role};`)
    }
    await owner.query(`DROP POLICY ${policy}_user ON public."user";
      REVOKE UPDATE ("profileVisibility","updatedAt") ON public."user" FROM ${role};
      DROP POLICY ${policy} ON public."photoContestSubmission";
      REVOKE INSERT ON public."photoContestSubmission" FROM ${role};`)
    for (const table of catalogTables) await owner.query(`ALTER TABLE public."${table}" DISABLE ROW LEVEL SECURITY`)
  }
  return {verifyRuntime:async app => {
    if (!validPrivacyRuntime((await app.query(privacyRuntimeQuery)).rows)) {
      throw Object.assign(Error(),{code:'PRIVACY_RUNTIME_ACL_MISMATCH'})
    }
  },check:async () => {
    const issue = privacyPrivilegeIssue((await owner.query(privacyPrivilegeQuery)).rows[0])
    if (issue) throw Object.assign(Error(),{code:issue})
  },grant,cleanup,clearPair}
}
