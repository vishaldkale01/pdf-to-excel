const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('a clean checkout logs processing, errors and master updates in LOG_DIR', t => {
    const temp = mkdtempSync(path.join(tmpdir(), 'fir-logs-'));
    t.after(() => rmSync(temp, { recursive: true, force: true }));
    const dir = path.join(temp, 'logs');
    execFileSync(process.execPath, ['-e', `
        const logger = require('./logs/logger');
        logger.info('start');
        logger.warn('warning');
        logger.error('error');
        logger.logProcessing('sample.pdf', 1, 0, 'Success');
        logger.logMasterMerge('sample.pdf', 1, 'Success', { totalRowsProcessed: 1 });
        logger.end();
    `], { cwd: path.join(__dirname, '..'), env: { ...process.env, LOG_DIR: dir } });

    const entries = name => readFileSync(path.join(dir, name), 'utf8')
        .trim().split(/\r?\n/).map(line => JSON.parse(line));
    const processing = entries('processing.log');
    assert.ok(processing.some(e => e.event === 'processing' && e.records === 1));
    assert.deepEqual(entries('error.log').map(e => e.message), ['error']);
    const merges = entries('master_merge.log');
    assert.equal(merges.length, 1);
    assert.equal(merges[0].added, 1);
    assert.equal(merges[0].totalRowsProcessed, 1);
});
