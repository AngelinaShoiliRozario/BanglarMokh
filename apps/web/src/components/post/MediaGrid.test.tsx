import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import i18n from '@/i18n';
import { MediaGrid, PictureStack, type GridPicture } from './MediaGrid';

const wide = (n: number): GridPicture => ({ src: `https://x.test/${n}.webp`, width: 1600, height: 1000 });
const tall = (n: number): GridPicture => ({ src: `https://x.test/${n}.webp`, width: 900, height: 1400 });
const many = (n: number, make = wide) => Array.from({ length: n }, (_, i) => make(i));

async function draw(pictures: GridPicture[]) {
  await i18n.changeLanguage('en');
  return render(<MediaGrid pictures={pictures} author="Rafi Ahmed" />);
}

describe('MediaGrid (the photo grid of a post)', () => {
  it('draws nothing for a post without pictures', async () => {
    const { container } = await draw([]);
    expect(container).toBeEmptyDOMElement();
  });

  it('one picture is drawn alone, with a plain description', async () => {
    await draw([tall(1)]);
    expect(screen.getAllByRole('img')).toHaveLength(1);
    expect(screen.getByRole('img')).toHaveAccessibleName('Photo by Rafi Ahmed');
  });

  it.each([2, 3, 4, 5])('%i pictures: every picture is drawn once, no "+N"', async (n) => {
    await draw(many(n));
    expect(screen.getAllByRole('img')).toHaveLength(n);
    expect(screen.queryByText(/^\+\d+$/)).not.toBeInTheDocument();
  });

  it.each([
    [6, 1],
    [8, 3],
    [10, 5],
  ])('%i pictures: only five are drawn and the last one says "+%i"', async (n, more) => {
    await draw(many(n));
    expect(screen.getAllByRole('img')).toHaveLength(5);
    expect(screen.getByText(`+${more}`)).toBeInTheDocument();
  });

  it('describes each picture with its place in the post, so a screen reader can follow', async () => {
    await draw(many(3));
    expect(screen.getAllByRole('img').map((img) => img.getAttribute('alt'))).toEqual([
      'Photo 1 of 3 by Rafi Ahmed',
      'Photo 2 of 3 by Rafi Ahmed',
      'Photo 3 of 3 by Rafi Ahmed',
    ]);
  });

  it('two wide pictures sit on top of each other, two tall ones sit side by side', async () => {
    const stacked = await draw(many(2, wide));
    expect(stacked.container.firstElementChild).toHaveClass('grid-rows-2');
    stacked.unmount();
    const side = await draw(many(2, tall));
    expect(side.container.firstElementChild).toHaveClass('grid-cols-2');
    expect(side.container.firstElementChild).not.toHaveClass('grid-rows-2');
  });

  it('three pictures: a wide first one is big on top; a tall first one is big on the left', async () => {
    const top = await draw(many(3, wide));
    expect(top.container.querySelector('.col-span-2')).not.toBeNull();
    top.unmount();
    const left = await draw(many(3, tall));
    expect(left.container.querySelector('.row-span-2')).not.toBeNull();
  });

  it('the first picture loads at once, the others when they come near the screen', async () => {
    await draw(many(4));
    const imgs = screen.getAllByRole('img');
    expect(imgs[0]).not.toHaveAttribute('loading');
    for (const img of imgs.slice(1)) expect(img).toHaveAttribute('loading', 'lazy');
  });
});

describe('PictureStack (the post page)', () => {
  it('shows every picture, one under the other, even when there are more than five', async () => {
    await i18n.changeLanguage('en');
    render(<PictureStack pictures={many(8)} author="Rafi Ahmed" />);
    expect(screen.getAllByRole('img')).toHaveLength(8);
    expect(screen.queryByText(/^\+\d+$/)).not.toBeInTheDocument();
  });

  it('reserves the space of each picture before it loads, so the page does not jump', async () => {
    await i18n.changeLanguage('en');
    render(<PictureStack pictures={[tall(1)]} author="Rafi Ahmed" />);
    const img = screen.getByRole('img');
    expect(img).toHaveAttribute('width', '900');
    expect(img).toHaveAttribute('height', '1400');
  });
});
