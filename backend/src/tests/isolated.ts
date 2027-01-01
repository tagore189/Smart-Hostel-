// Set these before loading application config. No external database is used.
process.env.NODE_ENV = 'test';
delete process.env.MONGODB_URI;
delete process.env.JWT_SECRET;
require('./runTests')
  .runAllTests()
  .catch(async () => {
    console.error('Integration suite aborted');
    await require('../config/db').closeDB();
    process.exitCode = 1;
  });
