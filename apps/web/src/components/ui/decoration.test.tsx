import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Screen } from '@/components/layout/Screen';
import { brand } from '@/brand';
import { Logo } from './Logo';
import { Watermark } from './Watermark';

describe('Watermark (the faint folk pattern)', () => {
  it('is only decoration: hidden from screen readers and never catches a tap', () => {
    const { container } = render(<Watermark tone="light" />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveClass('pointer-events-none');
    // Gone for people who ask for more contrast, or use a forced-colours theme.
    expect(svg?.getAttribute('class')).toContain('contrast-more:hidden');
    expect(svg?.getAttribute('class')).toContain('forced-colors:hidden');
  });

  it('draws only from the page itself: no outside addresses, no scripts, no pictures to download', () => {
    const { container } = render(<Watermark tone="dark" />);
    const html = container.innerHTML;
    expect(html).not.toMatch(/https?:/i);
    expect(html).not.toMatch(/<script|<image|<foreignObject|onload|onerror|javascript:/i);
    // Every reference points to a part of the same drawing.
    const refs = [...container.querySelectorAll('use')].map((u) => u.getAttribute('href'));
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) expect(ref).toMatch(/^#[A-Za-z0-9_-]+$/);
  });

  it('gives each copy its own ids, so two screens on the page never use each other’s pattern', () => {
    const { container } = render(
      <>
        <Watermark />
        <Watermark />
      </>,
    );
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('gets fainter or stronger with the tone', () => {
    const opacity = (tone: 'light' | 'dark' | 'hero') => Number(render(<Watermark tone={tone} />).container.querySelector('rect[width="100%"]')?.getAttribute('opacity'));
    expect(opacity('light')).toBeLessThan(opacity('dark'));
    expect(opacity('dark')).toBeLessThan(opacity('hero'));
  });
});

describe('Screen', () => {
  it('draws the pattern behind its content when a tone is asked for, and the content stays in front', () => {
    const { container } = render(
      <Screen tone="light">
        <p>Content</p>
      </Screen>,
    );
    expect(container.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByText('Content')).toBeInTheDocument();
  });

  it('draws the faint light pattern by default, like the screens of the design', () => {
    const { container } = render(<Screen>Plain</Screen>);
    expect(container.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  });

  it('draws no pattern when the tone is "none" (full-screen photos and video)', () => {
    const { container } = render(<Screen tone="none">Photo</Screen>);
    expect(container.querySelector('svg')).toBeNull();
  });
});

describe('Logo', () => {
  it('comes from our own domain (never another website) and is a plain PNG file', () => {
    const { container } = render(<Logo label="logo" />);
    const src = container.querySelector('img')?.getAttribute('src') ?? '';
    expect(src).toMatch(/^\/brand\/[a-z-]+\.png$/);
  });

  it('is decoration (no spoken name) when the name is already written next to it', () => {
    const { container } = render(<Logo />);
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('aria-hidden', 'true');
  });

  it('has a spoken name when asked, and fixed sizes so the page does not jump while it loads', () => {
    render(<Logo variant="full" height={100} label={`${brand.name} logo`} priority />);
    const img = screen.getByRole('img', { name: 'banglarmokh logo' });
    expect(img).toHaveAttribute('width', '108');
    expect(img).toHaveAttribute('height', '100');
    expect(img).toHaveAttribute('fetchpriority', 'high');
  });
});
