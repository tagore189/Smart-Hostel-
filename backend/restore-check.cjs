// Uses only a throwaway replica set. Requires mongodump and mongorestore on PATH.
const { MongoMemoryReplSet } = require('mongodb-memory-server');
const { MongoClient, GridFSBucket } = require('mongoose').mongo;
const { once } = require('node:events');
const run = require('node:util').promisify(require('node:child_process').execFile);
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
async function check() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hostel-check-'));
  const rs = await MongoMemoryReplSet.create({
    replSet: { count: 1, args: process.platform === 'win32' ? [] : ['--nounixsocket'] },
  });
  const client = new MongoClient(rs.getUri());
  try {
    await client.connect();
    const db = client.db('smart_hostel');
    await db.collection('entries').createIndex({ hostel: 1, key: 1 }, { unique: true });
    await db.collection('entries').insertMany([
      { hostel: 'east', key: '101' },
      { hostel: 'west', key: '101' },
    ]);
    const file = new GridFSBucket(db, { bucketName: 'complaintFiles' }).openUploadStream('fixture.txt');
    file.end('test file');
    await once(file, 'finish');
    const options = ['--uri=' + rs.getUri(), '--gzip', '--numParallelCollections=1'];
    await run('mongodump', [...options, '--db=smart_hostel', '--out=' + dir], {
      stdio: 'inherit',
      timeout: 45000,
      killSignal: 'SIGKILL',
    });
    await run(
      'mongorestore',
      [...options, '--nsFrom=smart_hostel.*', '--nsTo=rehearsal.*', '--stopOnError', dir],
      { stdio: 'inherit', timeout: 45000, killSignal: 'SIGKILL' },
    );
    const target = client.db('rehearsal');
    assert.equal(await target.collection('entries').countDocuments(), 2);
    assert((await target.collection('entries').indexes()).some((i) => i.unique && i.key.hostel && i.key.key));
    const chunks = [];
    for await (const part of new GridFSBucket(target, { bucketName: 'complaintFiles' }).openDownloadStream(
      file.id,
    ))
      chunks.push(part);
    assert.equal(Buffer.concat(chunks).toString(), 'test file');
    console.log('Restore verified for tenant records, unique index and GridFS attachment');
  } finally {
    await client.close();
    await rs.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
