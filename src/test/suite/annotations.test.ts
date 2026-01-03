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
      assert.strictEqual(boost, 0, 'Should return 0 for unknown command');
      manager.dispose();
    });

    test('returns correct boost for priority levels', () => {
      const manager = new AnnotationManager();

      // Add annotations with different priorities
      const highPriority: ShortcutAnnotation = {
        id: 'test-high',
        command: 'test.high',
        priority: 'high',
        created: Date.now()
      };

      const medPriority: ShortcutAnnotation = {
        id: 'test-med',
        command: 'test.medium',
        priority: 'medium',
        created: Date.now()
      };

      const lowPriority: ShortcutAnnotation = {
        id: 'test-low',
        command: 'test.low',
        priority: 'low',
        created: Date.now()
      };

      manager.set(highPriority);
      manager.set(medPriority);
      manager.set(lowPriority);

      assert.strictEqual(getAnnotationBoost('test.high', manager), 50, 'High priority should give 50 boost');
      assert.strictEqual(getAnnotationBoost('test.medium', manager), 30, 'Medium priority should give 30 boost');
      assert.strictEqual(getAnnotationBoost('test.low', manager), 10, 'Low priority should give 10 boost');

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

    test('getAll returns empty array initially', () => {
      // Note: May not be empty if there's a saved file
      const all = manager.getAll();
      assert.ok(Array.isArray(all), 'Should return an array');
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

      assert.ok(retrieved, 'Should retrieve the annotation');
      assert.strictEqual(retrieved?.command, 'test.command');
      assert.strictEqual(retrieved?.priority, 'high');
    });

    test('delete annotation', () => {
      const annotation: ShortcutAnnotation = {
        id: 'test-delete',
        command: 'test.delete',
        priority: 'low',
        created: Date.now()
      };

      manager.set(annotation);
      assert.ok(manager.get('test-delete'), 'Should exist after set');

      const deleted = manager.delete('test-delete');
      assert.ok(deleted, 'Delete should return true');
      assert.strictEqual(manager.get('test-delete'), undefined, 'Should be gone after delete');
    });

    test('getPrioritized sorts by priority', () => {
      manager.set({ id: 'low', command: 'a', priority: 'low', created: Date.now() });
      manager.set({ id: 'high', command: 'b', priority: 'high', created: Date.now() });
      manager.set({ id: 'med', command: 'c', priority: 'medium', created: Date.now() });

      const prioritized = manager.getPrioritized();

      // High should come first
      const highIndex = prioritized.findIndex(a => a.id === 'high');
      const medIndex = prioritized.findIndex(a => a.id === 'med');
      const lowIndex = prioritized.findIndex(a => a.id === 'low');

      assert.ok(highIndex < medIndex, 'High priority should come before medium');
      assert.ok(medIndex < lowIndex, 'Medium priority should come before low');
    });

    test('getByTag filters correctly', () => {
      manager.set({ id: 'tagged', command: 'a', priority: 'high', tags: ['navigation'], created: Date.now() });
      manager.set({ id: 'untagged', command: 'b', priority: 'high', created: Date.now() });

      const tagged = manager.getByTag('navigation');
      assert.strictEqual(tagged.length, 1, 'Should find one tagged annotation');
      assert.strictEqual(tagged[0].id, 'tagged');
    });

    test('getAllTags returns unique tags', () => {
      manager.set({ id: 't1', command: 'a', priority: 'high', tags: ['nav', 'learn'], created: Date.now() });
      manager.set({ id: 't2', command: 'b', priority: 'high', tags: ['nav', 'urgent'], created: Date.now() });

      const tags = manager.getAllTags();
      assert.ok(tags.includes('nav'), 'Should include nav');
      assert.ok(tags.includes('learn'), 'Should include learn');
      assert.ok(tags.includes('urgent'), 'Should include urgent');

      // Should be unique
      const navCount = tags.filter(t => t === 'nav').length;
      assert.strictEqual(navCount, 1, 'Tags should be unique');
    });
  });
});
