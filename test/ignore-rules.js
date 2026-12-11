'use strict';

const assert = require('assert');
const mm = require('..');

describe('large ignore rule sets', () => {
  it('keeps layered include and negation rules effective and ordered', () => {
    const paths = [
      'src/app.js',
      'src/app.test.js',
      'src/app.spec.js',
      'src/generated/bundle.js',
      'src/generated/keep.js',
      'dist/app.js'
    ];
    const rules = [
      'src/**/*.js',
      '!src/**/*.test.js',
      '!src/**/*.spec.js',
      'src/generated/**',
      '!src/generated/keep.js'
    ];

    assert.deepStrictEqual(mm(paths, rules), [
      'src/app.js',
      'src/generated/bundle.js'
    ]);

    assert.deepStrictEqual(mm(['bar', 'baz', 'foo'], ['*', '!bar']), ['baz', 'foo']);
    assert.deepStrictEqual(mm(['bar', 'baz', 'foo'], ['!bar', '*']), ['bar', 'baz', 'foo']);
  });

  it('preserves per-rule onResult notifications and reusable matcher semantics', () => {
    const events = [];
    mm(['a.js', 'b.txt'], ['*.js', '!a.js'], {
      onResult(state) {
        events.push(`${state.glob}:${state.input}`);
      }
    });

    assert.deepStrictEqual(events, [
      '*.js:a.js',
      '*.js:b.txt',
      '!a.js:a.js',
      '!a.js:b.txt'
    ]);

    const matchesRules = mm.createIgnoreMatcher(['*.js', '!a.js']);
    assert.strictEqual(matchesRules('b.js'), true);
    assert.strictEqual(matchesRules('a.js'), false);
    assert.strictEqual(matchesRules('b.txt'), false);
  });

  it('returns identical results when the same rule set is matched repeatedly', function() {
    this.timeout(60000);

    const ruleCount = 1000;
    const pathsPerPackage = 20;
    const packageCount = ruleCount / 2;
    const rules = [];

    for (let packageIndex = 0; packageIndex < packageCount; packageIndex++) {
      rules.push(`packages/pkg-${packageIndex}/src/**/*.js`);
      rules.push(`!packages/pkg-${packageIndex}/src/**/*.test.js`);
    }

    const paths = [];
    for (let index = 0; index < packageCount * pathsPerPackage; index++) {
      const packageIndex = index % packageCount;
      const occurrence = Math.floor(index / packageCount);
      const suffix = occurrence < 5 ? `__tests__/case-${occurrence}.test.js` : `module-${occurrence}.js`;
      paths.push(`packages/pkg-${packageIndex}/src/${suffix}`);
    }

    const firstRun = mm(paths, rules);
    assert.deepStrictEqual(mm(paths, rules), firstRun);

    const ruleSet = mm.createIgnoreRuleSet(rules);
    const reusableFirst = ruleSet.filter(paths);
    assert.deepStrictEqual(ruleSet.filter(paths), reusableFirst);
    assert.deepStrictEqual(ruleSet.filterByInputOrder(paths).length, firstRun.length);

    assert.strictEqual(ruleSet.rules.length, ruleCount);
    assert.strictEqual(firstRun.length, packageCount * (pathsPerPackage - 5));
    assert.ok(firstRun.every(path => !path.endsWith('.test.js')));
    assert.deepStrictEqual(reusableFirst, firstRun);
  });

  it('does not carry regex lastIndex state between reusable runs', () => {
    const ruleSet = mm.createIgnoreRuleSet(['*.js'], { flags: 'gi' });
    const paths = Array.from({ length: 1000 }, (_, index) => `file-${index}.js`);

    const first = ruleSet.filter(paths);
    const second = ruleSet.filter(paths);

    assert.strictEqual(first.length, paths.length);
    assert.deepStrictEqual(second, first);
    assert.deepStrictEqual(ruleSet.filter(paths), first);
  });

  it('keeps brace expansion order stable and matching independent of expansion order', () => {
    const pattern = 'src/{zebra,alpha,{middle,beta},gamma}/file.js';
    const firstExpansion = mm.braceExpand(pattern);

    for (let index = 0; index < 100; index++) {
      assert.deepStrictEqual(mm.braceExpand(pattern), firstExpansion);
    }

    const ruleSet = mm.createIgnoreRuleSet([pattern]);
    for (const path of [
      'src/zebra/file.js',
      'src/alpha/file.js',
      'src/middle/file.js',
      'src/beta/file.js',
      'src/gamma/file.js'
    ]) {
      assert.strictEqual(ruleSet.match(path), true, path);
    }
    assert.strictEqual(ruleSet.match('src/other/file.js'), false);
  });

  it('matches backslash and slash paths identically with explicit cross-platform mode', () => {
    const rules = ['src/**/*.js'];
    const slashPaths = ['src/.hidden/a.js', 'src/normal.js', 'src/.dot.js'];
    const backslashPaths = ['src\\.hidden\\a.js', 'src\\normal.js', 'src\\.dot.js'];

    assert.deepStrictEqual(mm(slashPaths, rules, { crossPlatform: true }), ['src/normal.js']);
    assert.deepStrictEqual(mm(backslashPaths, rules, { crossPlatform: true }), ['src/normal.js']);

    const dotOptions = { crossPlatform: true, dot: true };
    const expectedDotPaths = ['src/.hidden/a.js', 'src/normal.js', 'src/.dot.js'];
    assert.deepStrictEqual(mm(slashPaths, rules, dotOptions), expectedDotPaths);
    assert.deepStrictEqual(mm(backslashPaths, rules, dotOptions), expectedDotPaths);

    assert.strictEqual(mm.isMatch('src/.hidden/a.js', 'src/**/.*/**/*.js', { crossPlatform: true }), true);
    assert.strictEqual(mm.isMatch('src\\.hidden\\a.js', 'src/**/.*/**/*.js', { crossPlatform: true }), true);
    assert.strictEqual(mm.isMatch('.dotfile', '.*'), true);
    assert.strictEqual(mm.isMatch('.dotfile', '*'), false);
  });
});
