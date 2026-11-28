import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// jsdom does not implement scrolling; the shell calls window.scrollTo after navigation and scrollIntoView for the skip link.
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'scrollTo', { value: vi.fn(), writable: true });
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), writable: true });
}

afterEach(() => {
  if (typeof document === 'undefined') return; // suites that run in the node environment (e.g. contrast.test.ts)
  cleanup();
  localStorage.clear();
  document.documentElement.setAttribute('data-theme', 'editorial');
  document.title = '';
});
