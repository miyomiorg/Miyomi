// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createElement, type ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ListingScore } from '../src/components/ListingScore';

function render(props: ComponentProps<typeof ListingScore>) {
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(createElement(ListingScore, props));
  return container;
}

it.each([true, false])('shows only an outline when unrated, compact=%s', compact => {
  const card = render({ compact, ratingCount: 0, downloads: 0 });
  expect(card.querySelectorAll('svg')).toHaveLength(1);
  expect(card.querySelector('svg')?.getAttribute('fill')).toBe('none');
  expect(card.querySelector('.sr-only')?.textContent).toBe('No ratings yet');
  card.querySelector('.sr-only')?.remove();
  expect(card.textContent).toBe('');
});

it('keeps the vote count accessible and the visible footer compact', () => {
  const card = render({ rating: 4.25, ratingCount: 12, downloads: 218830 });
  expect(card.querySelector('svg')?.getAttribute('fill')).toBe('currentColor');
  expect(card.textContent).toContain('4.3 out of 5 from 12 ratings');
  card.querySelectorAll('.sr-only').forEach(node => node.remove());
  expect(card.querySelector('.listing-star')?.textContent).toBe('4.3');
  expect(card.querySelector('.listing-downloads')?.textContent).toBe('218.8K');
});

it('keeps downloads while ratings are unavailable and skips unknown scores in search', () => {
  const card = render({ downloads: 10338 });
  expect(card.querySelector('.listing-star')).toBeNull();
  expect(card.textContent).toContain('10.3K');
  expect(render({ suggestion: true }).innerHTML).toBe('');
  expect(render({ ratingCount: 0, suggestion: true }).querySelector('svg')?.getAttribute('fill')).toBe('none');
});
