import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddEvaluationTrace1798017109337 implements MigrationInterface {
  name = 'AddEvaluationTrace1798017109337';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "evaluations" ADD "trace" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "evaluations" DROP COLUMN "trace"`);
  }
}
