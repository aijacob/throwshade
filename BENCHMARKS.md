# How accurate is throwshade?

Every number here comes from real Chrome screenshots of boxes whose CSS is known. The script draws a page, takes a screenshot, hands throwshade the picture and one point inside the box, and compares the answer with the CSS. For 2x screenshots it is also told the density, as you would with `--scale 2`.

The cases are random but repeatable. These numbers come from a set (seed 2026) that was not used while building the engine.

| Chrome screenshots of | Tests | Looks the same | Same CSS | Radius within 1px |
| --- | ---: | ---: | ---: | ---: |
| Shadows from 11 design systems | 76 | 100% | 89.5% | 100% |
| One black shadow | 40 | 97.5% | 70% | 100% |
| Two stacked shadows | 40 | 100% | 62.5% | 100% |
| Coloured shadows | 40 | 100% | 47.5% | 100% |
| Dark pages, with glows | 40 | 100% | 45% | 100% |
| White card on a white page | 40 | 95% | 67.5% | 95% |
| Cards with a border | 40 | 100% | 55% | 100% |
| Cards with a photo on top | 40 | 97.5% | 67.5% | 100% |
| Gradient pages | 40 | 100% | 52.5% | 100% |
| Cards packed in a row | 40 | 97.5% | 50% | 97.5% |
| Boxes with no shadow | 40 | 100% | 100% | 100% |
| All of them | 476 | 98.9% | 66.2% | 99.4% |

These were drawn on Chrome's graphics-card path, which is what a normal laptop or phone uses, at 1x and 2x.

| Other sources | Tests | Looks the same | Same CSS | Radius within 1px |
| --- | ---: | ---: | ---: | ---: |
| Software rendering (CI, Playwright) | 238 | 92.9% | 46.2% | 100% |
| JPEG at quality 92 | 192 | 46.9% | 21.9% | 58.3% |

- **Looks the same:** the measured shadow and the real one never differ by more than 2 colour levels out of 255, checked across the area around the box.
- **Same CSS:** every offset, blur and spread is identical and every opacity is within 0.01. This is lower than the first number because different CSS can paint the same pixels.
- **Names:** design-system shadows were named correctly 89.5% of the time (76 tests). Across all 476 tests, 2 got a name they should not have.

## Can you trust the confidence rating?

throwshade marks every answer high, medium or low. On PNG screenshots, answers marked high looked the same 97.8% of the time. On JPEG it was 95.2%.

## JPEG

JPEG is hit and miss. Compression blurs edges and adds colour speckle right where the shadow is. Plain cards on a plain page did best, and even there only 62.5% looked the same. Cards on white or gradient pages, and cards with photos, often failed. Use a PNG when you can, and check the confidence rating when you cannot.

## What this does not cover

- Safari and Firefox screenshots. Both blur in their own way. The curve is close to a Gaussian in all browsers, so expect good answers, but these numbers are for Chrome.
- Screenshots that were resized, filtered or photographed.
- Inset shadows, text shadows, and shadows that fall on a photo.

## Run it yourself

```bash
npm install
node bench/run.mjs --engine gpu --scale 1 --seed 2026 --out gpu1.json
node bench/run.mjs --engine gpu --scale 2 --seed 2026 --out gpu2.json
node bench/run.mjs --engine software --scale 1,2 --count 10 --seed 2026 --out software.json
node bench/run.mjs --engine gpu --scale 1,2 --count 8 --jpeg 92 --seed 2026 --out jpeg.json
node bench/summary.mjs gpu1.json gpu2.json software.json jpeg.json
```

Set `CHROME` to your Chrome if it is not at `/usr/bin/google-chrome`. Add `--verbose` to see every miss.
