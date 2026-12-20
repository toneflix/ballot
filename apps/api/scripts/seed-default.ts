import { DEFAULT_DATA, defaultDataSql } from './sample-data';

console.log(defaultDataSql().join('\n'));

console.error('Default users (sign in with any of these):');
for (const person of DEFAULT_DATA.people) {
  console.error(`  ${person.email.padEnd(26)} ${person.role}`);
}
