import { SAMPLE_PEOPLE, sampleDataSql } from './sample-data';

console.log(sampleDataSql().join('\n'));

console.error('Sample users (sign in with any of these):');
for (const person of SAMPLE_PEOPLE) {
  console.error(`  ${person.email.padEnd(26)} ${person.role}`);
}
