import { afterEach, describe, expect, it, vi } from 'vitest';
import { cvFileName, printCv } from './print-cv';

const BANGLA_RAFI = String.fromCodePoint(0x09b0, 0x09ab, 0x09bf);

describe('cvFileName', () => {
  it('starts with a word in the language of the paper', () => {
    expect(cvFileName('Rafi Ahmed', 'pt')).toBe('Curriculo_Rafi_Ahmed');
    expect(cvFileName('Rafi Ahmed', 'en')).toBe('CV_Rafi_Ahmed');
    expect(cvFileName('Rafi Ahmed', 'bn')).toBe('CV_Rafi_Ahmed');
  });

  it('can never add a slash, a dot, a quote, a tag or a space', () => {
    const name = cvFileName('../../etc/passwd <b>"Rafi"</b>.pdf;rm -rf', 'pt');
    expect(name).toBe('Curriculo_etc_passwd_b_Rafi_b_pdf_rm_rf');
    expect(name).toMatch(/^[\p{L}\p{M}\p{N}_]+$/u);
  });

  it('keeps Bangla letters and their vowel signs, and accents', () => {
    expect(cvFileName(BANGLA_RAFI, 'bn')).toBe(`CV_${BANGLA_RAFI}`);
    expect(cvFileName('José Conceição', 'pt')).toBe('Curriculo_José_Conceição');
    expect(cvFileName('José', 'pt')).toBe('Curriculo_José'); // an accent written as its own mark
  });

  it('uses only the word when the name has no letters', () => {
    expect(cvFileName('', 'pt')).toBe('Curriculo');
    expect(cvFileName('  ...  ', 'en')).toBe('CV');
  });
});

describe('printCv', () => {
  afterEach(() => vi.restoreAllMocks());

  it('names the PDF while printing and puts the page title back afterwards', () => {
    document.title = 'banglarmokh';
    let during = '';
    const print = vi.spyOn(window, 'print').mockImplementation(() => {
      during = document.title;
    });
    printCv('Rafi Ahmed', 'pt');
    expect(print).toHaveBeenCalledTimes(1);
    expect(during).toBe('Curriculo_Rafi_Ahmed');
    window.dispatchEvent(new Event('afterprint'));
    expect(document.title).toBe('banglarmokh');
    // the listener runs once only
    document.title = 'something else';
    window.dispatchEvent(new Event('afterprint'));
    expect(document.title).toBe('something else');
  });
});
