import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDecisionsAndAuditLog1798464758382 implements MigrationInterface {
  name = 'AddDecisionsAndAuditLog1798464758382';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "audit_events" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "action" character varying(50) NOT NULL, "actor" character varying(100) NOT NULL, "position_id" uuid, "application_id" uuid, "subject_id" uuid, "details" jsonb NOT NULL DEFAULT '{}', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_910f64d901a5c3e9878f0d4a407" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f65766c40b2839c144a20e9d3e" ON "audit_events"  ("application_id", "created_at") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_56e04f413c24478782956f8d70" ON "audit_events"  ("position_id", "created_at") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."decision_kind" AS ENUM('advance', 'reject')`,
    );
    await queryRunner.query(
      `CREATE TABLE "decisions" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "application_id" uuid NOT NULL, "decision" "public"."decision_kind" NOT NULL, "reason" text NOT NULL DEFAULT '', "decided_by" character varying(100) NOT NULL, "evaluation_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_48eee6fa229cd5e43648f6a2ec3" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a748f6943a4ceeaf0c1d7ff31a" ON "decisions"  ("application_id", "created_at") `,
    );
    await queryRunner.query(
      `ALTER TABLE "decisions" ADD CONSTRAINT "FK_493f91586c9f0bce4ba71c41c78" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "decisions" ADD CONSTRAINT "FK_c358f45512a771f92f150e67944" FOREIGN KEY ("evaluation_id") REFERENCES "evaluations"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "decisions" DROP CONSTRAINT "FK_c358f45512a771f92f150e67944"`,
    );
    await queryRunner.query(
      `ALTER TABLE "decisions" DROP CONSTRAINT "FK_493f91586c9f0bce4ba71c41c78"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a748f6943a4ceeaf0c1d7ff31a"`,
    );
    await queryRunner.query(`DROP TABLE "decisions"`);
    await queryRunner.query(`DROP TYPE "public"."decision_kind"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_56e04f413c24478782956f8d70"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_f65766c40b2839c144a20e9d3e"`,
    );
    await queryRunner.query(`DROP TABLE "audit_events"`);
  }
}
