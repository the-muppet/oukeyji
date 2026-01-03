/**
 * Tests for annotations module.
 */
import * as assert from 'assert';
import { getAnnotationBoost, AnnotationManager, ShortcutAnnotation } from '../../learning/annotations';

suite('Annotations', () => {
  suite('getAnnotationBoost', () => {
    test('returns 0 for unknown command', () => {
      const manager = new AnnotationManager();
      const boost = getAnnotationBoost('unknown.command', manager);
      assert.strictEqual(boost, 0);
      manager.dispose();
    });

    test('returns correct boost for priority levels', () => {
      const manager = new AnnotationManager();

      manager.set({ id: 'test-high', command: 'test.high', priority: 'high', created: Date.now() });
      manager.set({ id: 'test-med', command: 'test.medium', priority: 'medium', created: Date.now() });
      manager.set({ id: 'test-low', command: 'test.low', priority: 'low', created: Date.now() });

      assert.strictEqual(getAnnotationBoost('test.high', manager), 50);
      assert.strictEqual(getAnnotationBoost('test.medium', manager), 30);
      assert.strictEqual(getAnnotationBoost('test.low', manager), 10);

      manager.dispose();
    });
  });

  suite('AnnotationManager', () => {
    let manager: AnnotationManager;

    setup(() => {
      manager = new AnnotationManager();
    });

    teardown(() => {
      manager.dispose();
    });

    test('getAll returns array', () => {
      const all = manager.getAll();
      assert.ok(Array.isArray(all));
    });

    test('set and get annotation', () => {
      const annotation: ShortcutAnnotation = {
        id: 'test-1',
        command: 'test.command',
        priority: 'high',
        created: Date.now()
      };

      manager.set(annotation);
      const retrieved = manager.get('test-1');

      assert.ok(retrieved);
      assert.strictEqual(retrieved?.command, 'test.command');
      assert.strictEqual(retrieved?.priority, 'high');
    });

    test('delete annotation', () => {
      manager.set({ id: 'test-delete', command: 'test.delete', priority: 'low', created: Date.now() });
      assert.ok(manager.get('test-delete'));

      const deleted = manager.delete('test-delete');
      assert.ok(deleted);
      assert.strictEqual(manager.get('test-delete'), undefined);
    });

    test('getPrioritized sorts by priority', () => {
      manager.set({ id: 'low', command: 'a', priority: 'low', created: Date.now() });
      manager.set({ id: 'high', command: 'b', priority: 'high', created: Date.now() });
      manager.set({ id: 'med', command: 'c', priority: 'medium', created: Date.now() });

      const prioritized = manager.getPrioritized();
      const highIdx = prioritized.findIndex(a => a.id === 'high');
      const medIdx = prioritized.findIndex(a => a.id === 'med');
      const lowIdx = prioritized.findIndex(a => a.id === 'low');

      assert.ok(highIdx < medIdx);
      assert.ok(medIdx < lowIdx);
    });

    test('getByTag filters correctly', () => {
      manager.set({ id: 'tagged', command: 'a', priority: 'high', tags: ['navigation'], created: Date.now() });
      manager.set({ id: 'untagged', command: 'b', priority: 'high', created: Date.now() });

      const tagged = manager.getByTag('navigation');
      assert.strictEqual(tagged.length, 1);
      assert.strictEqual(tagged[0].id, 'tagged');
    });

    test('getAllTags returns unique tags', () => {
      manager.set({ id: 't1', command: 'a', priority: 'high', tags: ['nav', 'learn'], created: Date.now() });
      manager.set({ id: 't2', command: 'b', priority: 'high', tags: ['nav', 'urgent'], created: Date.now() });

      const tags = manager.getAllTags();
      assert.ok(tags.includes('nav'));
      assert.ok(tags.includes('learn'));
      assert.ok(tags.includes('urgent'));
      assert.strictEqual(tags.filter(t => t === 'nav').length, 1);
    });
  });
});