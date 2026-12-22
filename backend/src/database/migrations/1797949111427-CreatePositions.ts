import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePositions1797949111427 implements MigrationInterface {
  name = 'CreatePositions1797949111427';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."position_status" AS ENUM('open', 'closed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "positions" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "title" character varying(200) NOT NULL, "description" text NOT NULL, "must_have" text array NOT NULL, "nice_to_have" text array NOT NULL DEFAULT '{}', "min_years_experience" smallint NOT NULL DEFAULT '0', "location" character varying(200) NOT NULL DEFAULT 'Remote', "status" "public"."position_status" NOT NULL DEFAULT 'open', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_17e4e62ccd5749b289ae3fae6f3" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ea854ab9703fbd1b45f881f19d" ON "positions"  ("status", "created_at") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ea854ab9703fbd1b45f881f19d"`,
    );
    await queryRunner.query(`DROP TABLE "positions"`);
    await queryRunner.query(`DROP TYPE "public"."position_status"`);
  }
}
