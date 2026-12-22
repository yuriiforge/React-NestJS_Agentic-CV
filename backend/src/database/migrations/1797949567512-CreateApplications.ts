import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateApplications1797949567512 implements MigrationInterface {
  name = 'CreateApplications1797949567512';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "applications" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "position_id" uuid NOT NULL, "full_name" character varying(200) NOT NULL, "email" character varying(320) NOT NULL, "phone" character varying(50), "location" character varying(200), "total_years_experience" smallint NOT NULL, "skills" text array NOT NULL, "experience" jsonb NOT NULL DEFAULT '[]', "education" jsonb NOT NULL DEFAULT '[]', "cover_letter" text NOT NULL DEFAULT '', "links" text array NOT NULL DEFAULT '{}', "submitted_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_938c0a27255637bde919591888f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_792bc5ab2620ac6c8d2e21d4de" ON "applications"  ("position_id", "submitted_at") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_304d561ae34c957df8d3667d50" ON "applications"  ("position_id", "email") `,
    );
    await queryRunner.query(
      `ALTER TABLE "applications" ADD CONSTRAINT "FK_d50e3eb557c28a4692e5ce3415f" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "applications" DROP CONSTRAINT "FK_d50e3eb557c28a4692e5ce3415f"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_304d561ae34c957df8d3667d50"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_792bc5ab2620ac6c8d2e21d4de"`,
    );
    await queryRunner.query(`DROP TABLE "applications"`);
  }
}
