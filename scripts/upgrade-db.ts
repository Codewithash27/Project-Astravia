/**
 * Adds the tables that newer versions need to an existing database, and gives plans already saved or sold the
 * features their plan has now. Never removes anything, and is safe to run again.   npx tsx scripts/upgrade-db.ts
 * (A new, empty database only needs `npm run db:push`.)
 */
import { pool } from "../server/db";

const TABLES = `
  CREATE TABLE IF NOT EXISTS quiz_attempts (
    id serial PRIMARY KEY,
    user_id integer NOT NULL,
    lesson_id integer NOT NULL,
    answers jsonb NOT NULL,
    score integer NOT NULL,
    total integer NOT NULL,
    submit_key text NOT NULL,
    completed_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE UNIQUE INDEX IF NOT EXISTS quiz_attempts_user_submit_uidx ON quiz_attempts (user_id, submit_key);
  CREATE INDEX IF NOT EXISTS quiz_attempts_lesson_idx ON quiz_attempts (lesson_id);

  CREATE TABLE IF NOT EXISTS announcements (
    id serial PRIMARY KEY,
    tenant_id integer NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    audience text NOT NULL,
    target_id integer,
    created_by integer NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS announcements_tenant_idx ON announcements (tenant_id);

  CREATE TABLE IF NOT EXISTS notifications (
    id serial PRIMARY KEY,
    user_id integer NOT NULL,
    kind text NOT NULL,
    title text NOT NULL,
    body text NOT NULL DEFAULT '',
    link text,
    announcement_id integer,
    read_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, id);
  CREATE INDEX IF NOT EXISTS notifications_announcement_idx ON notifications (announcement_id);

  CREATE TABLE IF NOT EXISTS study_plans (
    user_id integer NOT NULL,
    course_id integer NOT NULL,
    target_date date NOT NULL,
    days jsonb NOT NULL,
    CONSTRAINT study_plans_user_id_course_id_pk PRIMARY KEY (user_id, course_id)
  );

  CREATE TABLE IF NOT EXISTS forum_threads (
    id serial PRIMARY KEY,
    course_id integer NOT NULL,
    user_id integer NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    answer_id integer,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_activity_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS forum_threads_course_idx ON forum_threads (course_id, last_activity_at);

  CREATE TABLE IF NOT EXISTS forum_replies (
    id serial PRIMARY KEY,
    thread_id integer NOT NULL,
    user_id integer NOT NULL,
    body text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS forum_replies_thread_idx ON forum_replies (thread_id, id);
`;

/**
 * Flow gained the practice test, Elite the practice test and study plan. Runs once: after that some list has
 * "practice", and a list of only exams and certificates is one an admin picked.
 */
const PLANS = `
  DO $$
  DECLARE target text; col text;
  BEGIN
    IF EXISTS (
      SELECT 1 FROM packages WHERE 'practice' = ANY(access_features)
      UNION ALL SELECT 1 FROM orders WHERE 'practice' = ANY(access_features)
      UNION ALL SELECT 1 FROM batches WHERE 'practice' = ANY(features)
    ) THEN RETURN; END IF;
    FOREACH target IN ARRAY ARRAY['packages', 'orders', 'batches'] LOOP
      col := CASE target WHEN 'batches' THEN 'features' ELSE 'access_features' END;
      EXECUTE format('UPDATE %I SET %I = NULL WHERE %I @> ARRAY[''ai'',''exams'',''certificate'']', target, col, col);
      EXECUTE format('UPDATE %I SET %I = ARRAY[''exams'',''certificate'',''practice''] WHERE %I @> ARRAY[''exams'',''certificate''] AND cardinality(%I) = 2', target, col, col, col);
    END LOOP;
  END $$;
`;

pool
  .query(TABLES)
  .then(() => pool.query(PLANS))
  .then(() => console.log("Database is up to date"))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
