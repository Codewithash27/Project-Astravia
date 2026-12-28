/**
 * Adds the quiz_attempts table to a database made before quiz scores were saved on the server.
 * Safe to run twice; touches nothing else.   npx tsx scripts/ensure-quiz-attempts.ts
 */
import { pool } from "../server/db";

async function main() {
  await pool.query(`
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
  `);
  console.log("quiz_attempts table ready");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
