import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateScreeningRuns1798018675506 implements MigrationInterface {
  name = 'CreateScreeningRuns1798018675506';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."screening_run_status" AS ENUM('running', 'completed', 'budget_exceeded', 'failed', 'interrupted')`,
    );
    await queryRunner.query(
      `CREATE TABLE "screening_runs" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "position_id" uuid NOT NULL, "evaluator" character varying(50) NOT NULL, "status" "public"."screening_run_status" NOT NULL DEFAULT 'running', "max_cost_usd" numeric(10,4) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "finished_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_c1f6152e9876ffb2c35bf01b752" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_screening_runs_one_running_per_position" ON "screening_runs"  ("position_id") WHERE "status" = 'running'`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4ed2de6e505c92ddbdb3eab6d7" ON "screening_runs"  ("position_id", "created_at") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."screening_item_status" AS ENUM('pending', 'running', 'succeeded', 'failed', 'skipped')`,
    );
    await queryRunner.query(
      `CREATE TABLE "screening_items" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "run_id" uuid NOT NULL, "application_id" uuid NOT NULL, "ordinal" integer NOT NULL, "status" "public"."screening_item_status" NOT NULL DEFAULT 'pending', "evaluation_id" uuid, "error" text, "started_at" TIMESTAMP WITH TIME ZONE, "finished_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_23064d5ea895b250992c850785b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_64e14fed04c305452b8ba7baa4" ON "screening_items"  ("run_id", "application_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "screening_runs" ADD CONSTRAINT "FK_1985577437738a107418ed1942f" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "screening_items" ADD CONSTRAINT "FK_9968abb74edd0fc006aa67815e1" FOREIGN KEY ("run_id") REFERENCES "screening_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "screening_items" ADD CONSTRAINT "FK_1a46d56c629e6f9c5a946abd4e3" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "screening_items" ADD CONSTRAINT "FK_f59c67abcb9a8b8e9b5c1aa4cd7" FOREIGN KEY ("evaluation_id") REFERENCES "evaluations"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "screening_items" DROP CONSTRAINT "FK_f59c67abcb9a8b8e9b5c1aa4cd7"`,
    );
    await queryRunner.query(
      `ALTER TABLE "screening_items" DROP CONSTRAINT "FK_1a46d56c629e6f9c5a946abd4e3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "screening_items" DROP CONSTRAINT "FK_9968abb74edd0fc006aa67815e1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "screening_runs" DROP CONSTRAINT "FK_1985577437738a107418ed1942f"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_64e14fed04c305452b8ba7baa4"`,
    );
    await queryRunner.query(`DROP TABLE "screening_items"`);
    await queryRunner.query(`DROP TYPE "public"."screening_item_status"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_4ed2de6e505c92ddbdb3eab6d7"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_screening_runs_one_running_per_position"`,
    );
    await queryRunner.query(`DROP TABLE "screening_runs"`);
    await queryRunner.query(`DROP TYPE "public"."screening_run_status"`);
  }
}
