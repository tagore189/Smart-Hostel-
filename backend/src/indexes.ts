import { connectDB, closeDB } from './config/db';
import { Room, MealMenu } from './models';

// Run explicitly during a maintenance window on an existing installation.
// Never remove the old uniqueness constraint before its replacement exists.
async function main() {
  if (!process.env.MONGODB_URI) throw new Error();
  await connectDB();
  for (const [collection, fields] of [
    [Room.collection, ['roomNumber']],
    [MealMenu.collection, ['dayOfWeek', 'mealType']],
  ] as const) {
    const list = await collection.indexes();
    const legacy = list.find((i) => i.unique && Object.keys(i.key).join(',') === fields.join(','));
    if (!legacy?.name) continue;
    if (!list.some((i) => i.unique && Object.keys(i.key).join(',') === ['hostel', ...fields].join(',')))
      throw new Error();
    if (process.argv[2] === 'apply') await collection.dropIndex(legacy.name);
    console.log(
      collection.name,
      legacy.name,
      process.argv[2] === 'apply' ? 'retired' : 'legacy constraint found',
    );
  }
}
main()
  .catch(() => {
    console.error('Index check failed. Inspect database and index definitions.');
    process.exitCode = 1;
  })
  .finally(closeDB);
