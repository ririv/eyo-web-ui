import { describe, expect, it } from 'vitest';
import { mergeThemeOrder, themeListOrder, themeStackFromList } from './themeListOrder';

describe('themeListOrder', () => {
  it('keeps saved positions when a theme is enabled or disabled', () => {
    const saved = ['a', 'b', 'c'];
    expect(themeListOrder(saved, [], ['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(themeListOrder(saved, ['c'], ['a', 'b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('puts unrecorded enabled themes on top and other new themes last', () => {
    expect(themeListOrder(['a'], ['n'], ['a', 'n', 'x'])).toEqual(['n', 'a', 'x']);
  });

  it('shows enabled themes in their effective stacking order', () => {
    expect(themeListOrder(['a', 'b', 'c'], ['a', 'c'], ['a', 'b', 'c'])).toEqual(['c', 'b', 'a']);
  });

  it('hides enabled themes whose plugin is not loaded', () => {
    expect(themeListOrder(['gone', 'a', 'b'], ['b', 'gone', 'a'], ['a', 'b'])).toEqual(['a', 'b']);
  });
});

describe('themeStackFromList', () => {
  it('stacks enabled themes so the top row wins', () => {
    expect(themeStackFromList(['a', 'b', 'c'], new Set(['a', 'c']))).toEqual(['c', 'a']);
  });
});

describe('mergeThemeOrder', () => {
  it('keeps the position of themes that are not registered right now', () => {
    expect(mergeThemeOrder(['b', 'a'], ['a', 'gone', 'b'])).toEqual(['b', 'a', 'gone']);
    expect(mergeThemeOrder(['a'], ['gone', 'a'])).toEqual(['gone', 'a']);
  });

  it('keeps hidden enabled themes without a saved position on top', () => {
    expect(mergeThemeOrder(['a'], [], ['x', 'y'])).toEqual(['y', 'x', 'a']);
  });
});
