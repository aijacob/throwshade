# Contributing

Thanks for helping. The most useful thing you can send is **a screenshot that throwshade got wrong**, together with the CSS that made it. Open an issue with both.

## Working on the code

```bash
git clone https://github.com/aijacob/throwshade
cd throwshade
npm install
npm test
```

- `src/model.js` paints a shadow the way a browser does.
- `src/detect.js` finds boxes in a picture.
- `src/fit.js` runs the model backwards to get from pixels to CSS.
- `src/known.js` is generated. Run `node scripts/known.mjs <folder>` to rebuild it from published packages.
- `web/` is the page. `npm run build` packs it into `docs/index.html`.

If you change anything in `src/fit.js` or `src/detect.js`, run the benchmark before and after and put both in the pull request. `BENCHMARKS.md` says how. The tests catch breakage, the benchmark catches getting slightly worse.

## Adding a design system

Add it to `scripts/known.mjs` so the values come from a published package, not from memory, and run the script.
