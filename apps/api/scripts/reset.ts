import { ResetSql } from '@ballot/adapters-cloudflare/reset-sql';

console.log(
  ResetSql.system()
    .map((sql) => `${sql};`)
    .join('\n'),
);
