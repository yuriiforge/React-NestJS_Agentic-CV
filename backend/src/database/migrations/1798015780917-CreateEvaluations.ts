import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateEvaluations1798015780917 implements MigrationInterface {
  name = 'CreateEvaluations1798015780917';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."evaluation_verdict" AS ENUM('strong_fit', 'possible_fit', 'not_fit')`,
    );
    await queryRunner.query(
      `CREATE TABLE "evaluations" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "application_id" uuid NOT NULL, "evaluator" character varying(50) NOT NULL, "model" character varying(100) NOT NULL, "verdict" "public"."evaluation_verdict" NOT NULL, "score" smallint NOT NULL, "summary" text NOT NULL, "requirements" jsonb NOT NULL, "concerns" text array NOT NULL, "interview_questions" text array NOT NULL, "usage" jsonb NOT NULL, "cost_usd" numeric(10,6), "duration_ms" integer NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_f683b433eba0e6dae7e19b29e29" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f9d0d1c00e5ef94fa54cd0155c" ON "evaluations"  ("application_id", "created_at") `,
    );
    await queryRunner.query(
      `ALTER TABLE "evaluations" ADD CONSTRAINT "FK_42613ea05dd223da68e45d77ed1" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "evaluations" DROP CONSTRAINT "FK_42613ea05dd223da68e45d77ed1"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_f9d0d1c00e5ef94fa54cd0155c"`,
    );
    await queryRunner.query(`DROP TABLE "evaluations"`);
    await queryRunner.query(`DROP TYPE "public"."evaluation_verdict"`);
  }
}
