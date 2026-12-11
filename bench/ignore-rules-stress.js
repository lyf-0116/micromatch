'use strict';

const assert = require('assert');
const mm = require('..');

const ruleCount = Number(process.env.RULE_COUNT || 1000);
const pathCount = Number(process.env.PATH_COUNT || 10000);

const round = value => Math.round(value * 100) / 100;

function createWorkload(rulesTotal, pathsTotal) {
  const packageCount = Math.floor(rulesTotal / 2);
  const rules = [];

  for (let packageIndex = 0; packageIndex < packageCount; packageIndex++) {
    rules.push(`packages/pkg-${packageIndex}/src/**/*.js`);
    rules.push(`!packages/pkg-${packageIndex}/src/**/*.test.js`);
  }

  while (rules.length < rulesTotal) {
    rules.push(`auxiliary/${rules.length}/**/*.js`);
  }

  const paths = [];
  for (let index = 0; index < pathsTotal; index++) {
    const packageIndex = packageCount === 0 ? 0 : index % packageCount;
    const occurrence = Math.floor(index / Math.max(packageCount, 1));
    const isTest = occurrence % 5 === 0;
    const file = isTest
      ? `__tests__/case-${occurrence}.test.js`
      : `module-${occurrence}.js`;
    paths.push(`packages/pkg-${packageIndex}/src/${file}`);
  }

  return { rules, paths };
}

function measure(label, rules, paths) {
  if (global.gc) global.gc();
  const heapBefore = process.memoryUsage().heapUsed;

  const compileStart = performance.now();
  const ruleSet = mm.createIgnoreRuleSet(rules);
  const compileMs = performance.now() - compileStart;

  const matchStart = performance.now();
  const first = ruleSet.filter(paths);
  const firstMs = performance.now() - matchStart;

  const repeatStart = performance.now();
  const second = ruleSet.filter(paths);
  const repeatMs = performance.now() - repeatStart;

  assert.deepStrictEqual(second, first);
  assert.strictEqual(ruleSet.rules.length, rules.length);
  assert.ok(first.every(path => !path.endsWith('.test.js')));
  const matchCount = first.length;

  const heapAfterMatch = process.memoryUsage().heapUsed;
  first.length = 0;
  second.length = 0;
  if (global.gc) global.gc();
  const heapAfterGc = process.memoryUsage().heapUsed;

  const operations = rules.length * paths.length;
  const result = {
    label,
    rules: rules.length,
    paths: paths.length,
    matches: matchCount,
    compileMs: round(compileMs),
    firstMatchMs: round(firstMs),
    repeatMatchMs: round(repeatMs),
    msPerRule: round(firstMs / rules.length),
    nsPerRulePath: round((firstMs * 1e6) / operations),
    heapBeforeMb: round(heapBefore / 1024 / 1024),
    heapAfterMatchMb: round(heapAfterMatch / 1024 / 1024),
    heapAfterGcMb: round(heapAfterGc / 1024 / 1024)
  };

  console.log(JSON.stringify(result, null, 2));
  return ruleSet;
}

const workload = createWorkload(ruleCount, pathCount);
const mainRuleSet = measure('1000 rules x 10000 paths', workload.rules, workload.paths);

for (const count of [100, 500, 1000]) {
  const scaled = createWorkload(count, pathCount);
  measure(`scaling ${count} rules`, scaled.rules, scaled.paths);
}

console.log('ruleSet retained keys:', Object.keys(mainRuleSet).join(', '));
console.log('stress verification passed');
