import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root = new URL('../2-my-fixes-survive/expected/invoice-protection/', import.meta.url);
const receipt = JSON.parse(readFileSync(new URL('receipt.json', root)));
for (const [path, hash] of Object.entries(receipt.files)) assert.equal(createHash('sha256').update(readFileSync(new URL(path, root))).digest('hex'), hash, path);
assert.deepEqual(receipt.cases.map(c => c.case), ['unguarded', 'guarded', 'cleared']);
for (const c of receipt.cases) {
  assert.equal(c.exitCodes.length, 7); assert.ok(c.exitCodes.every(code => code === 0));
  assert.ok(c.commands.every(args => !args.includes('--protect')), 'the deprecated --protect is not used');
  const record = c.commands[3], upgrade = c.commands[5];
  assert.equal(record.includes('--guard') && record[record.indexOf('--guard') + 1] === receipt.guard, c.guarded);
  assert.ok(upgrade.includes('--upgrade'));
  assert.equal(upgrade.includes('--clearance') && upgrade[upgrade.indexOf('--clearance') + 1] === receipt.guard, c.cleared);
  assert.equal(/Withheld 1 change/.test(c.upgradeOutput), c.guarded && !c.cleared, `${c.case} upgrade output`);
}
const temp = mkdtempSync(join(tmpdir(), 'invoice-protection-'));
function diff(before, after) {
  const output = join(temp, `${Math.random()}.json`);
  const r = spawnSync('cub', ['config','diff',fileURLToPath(new URL(before,root)),fileURLToPath(new URL(after,root)),'--out',output],{encoding:'utf8',timeout:30000});
  assert.equal(r.status,0,r.stderr || r.error?.message);
  return JSON.parse(readFileSync(output));
}
try {
  for (const c of receipt.cases) {
    const fields = diff(receipt.localEdits, c.result).changes.flatMap(change => change.fields);
    const replicas = fields.find(f => f.path === '/spec/replicas');
    assert.equal(replicas ? replicas.after : 4, c.replicasAfter, `${c.case} replicas`);
    assert.deepEqual(fields.filter(f => f.path !== '/spec/replicas').map(f => [f.path, f.operation]),
      [['/spec/template/spec/containers/api/livenessProbe','add']], `${c.case} other changes`);
  }
  assert.equal(diff(receipt.expectedGuarded,'guarded-after.yaml').equal,true);
  assert.equal(diff('unguarded-after.yaml','cleared-after.yaml').equal,true);
} finally { rmSync(temp,{recursive:true,force:true}); }
console.log('Unguarded, guarded and cleared same-field observations verified offline.');
