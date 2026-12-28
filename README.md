<p align="center">
  <a href="https://aijacob.github.io/throwshade/"><img src="https://raw.githubusercontent.com/aijacob/throwshade/main/assets/banner.png" alt="throwshade: get the real CSS box-shadow from a screenshot" width="100%"></a>
</p>

<h1 align="center">Get the CSS box-shadow from a screenshot</h1>

<p align="center"><b>Click a card in a picture and copy the shadow it was made with.</b><br>Offset, blur, spread, opacity, colour, layers and border-radius, measured from the pixels.</p>

<p align="center">
  <a href="https://aijacob.github.io/throwshade/"><img src="https://img.shields.io/badge/try_it_in_your_browser-3d1f78?style=for-the-badge" alt="Try it in your browser"></a>
  <a href="#command-line"><img src="https://img.shields.io/badge/use_the_command_line-ffc738?style=for-the-badge" alt="Use the command line"></a>
</p>

<p align="center">
  <a href="https://github.com/aijacob/throwshade/actions/workflows/ci.yml"><img src="https://github.com/aijacob/throwshade/actions/workflows/ci.yml/badge.svg?branch=main" alt="Test status"></a>
  <a href="https://www.npmjs.com/package/throwshade"><img src="https://img.shields.io/npm/v/throwshade?color=3d1f78" alt="npm version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache_2.0-3d1f78" alt="Apache 2.0 licence"></a>
  <img src="https://img.shields.io/badge/uploads-none-3d1f78" alt="Nothing is uploaded">
  <img src="https://img.shields.io/badge/AI_guessing-none-3d1f78" alt="It measures, it does not guess">
</p>

<p align="center">
  <a href="#try-it">Try it</a> &nbsp;|&nbsp;
  <a href="#what-people-use-it-for">What for</a> &nbsp;|&nbsp;
  <a href="#which-shadows-it-knows-by-name">Shadows it knows</a> &nbsp;|&nbsp;
  <a href="#how-accurate-is-it">Accuracy</a> &nbsp;|&nbsp;
  <a href="#command-line">Command line</a> &nbsp;|&nbsp;
  <a href="#agent-skill">Agent skill</a> &nbsp;|&nbsp;
  <a href="#questions">Questions</a>
</p>

![A pointer clicks three boxes in a screenshot, one after the other. Each time, the CSS box-shadow and border-radius of that box appear next to it, then the output switches to Tailwind classes.](https://raw.githubusercontent.com/aijacob/throwshade/main/assets/demo.gif)

**throwshade is a free, open source tool that extracts the CSS `box-shadow` and `border-radius` from an image.** Give it a screenshot and it finds the cards, buttons and dialogs in it, measures how the colour fades around each one, and works out the CSS that paints the same pixels. If the shadow comes from a design system, it tells you the name, such as Tailwind CSS `shadow-2xl`.

- **Measured, not guessed:** a formula run backwards, so the same picture always gives the same answer
- **Every part of the shadow:** x and y offset, blur, spread, colour and opacity, and up to three stacked layers
- **Seven formats:** CSS, Tailwind, Figma, SwiftUI, Flutter, React Native and design tokens
- **Private:** it runs in your browser or your terminal, and your screenshot never leaves your device

## Everyone guesses the shadow

When you rebuild a design from a picture, an eyedropper gives you the colours and a ruler gives you the sizes. For shadows I could not find anything, so people go by eye. AI coding tools go by eye too, and you get the same faint grey blur under every card.

![The same card three times. The screenshot, the usual guess with a small grey shadow, and what throwshade measured, which looks the same as the screenshot.](https://raw.githubusercontent.com/aijacob/throwshade/main/assets/compare.png)

| Way to get a shadow | Works from a picture | Gives real values |
| --- | :---: | :---: |
| Box-shadow generator | No, you build a new one with sliders | Only for the new one |
| Browser inspector | No, it needs the live page | Yes |
| Eyedropper | Yes | Colour only |
| Asking an AI to look at it | Yes | An estimate |
| **throwshade** | **Yes** | **Yes, with a score for how well they fit** |

## Try it

**In your browser:** open [aijacob.github.io/throwshade](https://aijacob.github.io/throwshade/), paste a screenshot and click a box. There is a sample if you have none at hand. The page is a single file, so you can save it and use it without internet.

**In a terminal**, with Node 20 or newer:

```bash
npx throwshade shot.png
```

```text
340 × 424px box at 72,84  That's Tailwind CSS shadow-2xl.
  border-radius: 20px;
  box-shadow: 0 25px 50px -12px rgba(0, 0, 0, .25);
  100.0% of the pixels around it are within 1 colour level of 255

380 × 104px box at 484,96
  border-radius: 14px;
  box-shadow:
    0 2px 4px rgba(0, 0, 0, .08),
    0 12px 32px rgba(0, 0, 0, .14);
  100.0% of the pixels around it are within 1 colour level of 255
```

## What people use it for

| You have | You get |
| --- | --- |
| A Dribbble or Behance shot you want to build | The CSS for its cards and buttons |
| A client's mockup as a PNG, without the Figma file | Shadow and corner values to type into Figma or your code |
| A screenshot of an app you like | The shadow in SwiftUI, Flutter or React Native |
| A page that looks like Tailwind or Material UI | The name of the class or elevation it uses |
| A build that should match a design | The same box measured in both pictures, side by side |
| An AI agent turning a screenshot into code | Real numbers instead of a made-up shadow |

## Which shadows it knows by name

It compares what it finds with 76 shadows from 11 design systems. All of them were read from the published packages.

| Design system | What it calls them |
| --- | --- |
| [Tailwind CSS](SHADOWS.md#tailwind-css) | `shadow-2xs` to `shadow-2xl`, with the old v3 names |
| [Bootstrap](SHADOWS.md#bootstrap) | `shadow-sm`, `shadow`, `shadow-lg` |
| [Material UI](SHADOWS.md#material-ui) | `elevation 1` to `elevation 24` |
| [Mantine](SHADOWS.md#mantine), [Chakra UI](SHADOWS.md#chakra-ui) | `xs` to `xl`, `xs` to `2xl` |
| [Ant Design](SHADOWS.md#ant-design), [Fluent 2](SHADOWS.md#fluent-2) | `boxShadow`, `shadow2` to `shadow64` |
| [Shopify Polaris](SHADOWS.md#shopify-polaris), [GitHub Primer](SHADOWS.md#github-primer), [Atlassian](SHADOWS.md#atlassian), [Open Props](SHADOWS.md#open-props) | Their own token names |

**[SHADOWS.md](SHADOWS.md) lists the CSS value of every one**, if you only want to look something up.

## How accurate is it?

<!-- bench -->
I drew **476 boxes** with known shadows in real Chrome, took screenshots, and measured them back.

- **98.9%** looked the same: no pixel I checked was more than 2 colour levels out of 255 off.
- **89.5%** of the design-system shadows got the right name.
- **99.4%** had the corner radius right to within 1px.
- JPEG is much weaker, at 46.9%. Use PNG screenshots.

Every answer comes with a confidence rating. On PNG screenshots, the ones marked high looked the same 97.8% of the time.
<!-- /bench -->

[BENCHMARKS.md](BENCHMARKS.md) has every category, the method, and the commands to run it yourself.

### What it cannot do

- **Other kinds of shadow:** inset shadows, text shadows, rotated boxes, and shadows that fall on a photo.
- **Changed pictures:** anything resized, filtered or photographed off a screen gives wrong numbers.
- **JPEG:** it goes wrong about half the time. Trust it only when the confidence is high.
- **Twins:** black at 10% and dark grey at 11% can paint the same pixels. You get the simpler one.
- **Safari and Firefox:** the benchmark is Chrome only. It should come close on the others, but I have not measured it.

## Command line

```bash
npx throwshade shot.png                      # every box that casts a shadow
npx throwshade shot.png --at 420,300         # the box under one point
npx throwshade shot.png --format tailwind    # classes instead of CSS
npx throwshade shot.png --json               # for scripts and agents
```

| Option | What it does |
| --- | --- |
| `--at x,y` | Measure the box under this point. Points are in picture pixels |
| `--box x,y,w,h` | Measure a box you point out. Rough is fine, it finds the edges |
| `--format name` | `css`, `tailwind`, `figma`, `swiftui`, `flutter`, `react-native` or `tokens` |
| `--scale n` | Use `2` for Retina and `3` for most iPhone screenshots. Mac screenshots are recognised without it |
| `--preview file.png` | Save a picture of the measured shadow, to put next to the original |
| `--json` | Everything it measured, including how well it fits |

It exits with 0 when it finds a shadow, 1 when there is none, and 2 when something went wrong.

## Agent skill

The skill teaches a coding agent to measure the shadows in a mockup before it writes any CSS, and to check its own page against the design afterwards. It works with Codex, Cursor and other agents that read skills.

```bash
npx skills add aijacob/throwshade
```

Any other agent that can run a command can use `npx throwshade shot.png --json`.

## In your own code

```bash
npm install throwshade
```

```js
import { readImage, measureAll, format } from 'throwshade';

for (const box of measureAll(readImage('shot.png'))) {
  console.log(box.size, box.css, box.match?.name);
  console.log(format(box, 'tailwind'));
}
```

In the browser, import `throwshade/browser` and pass it `{ width, height, data }` from a canvas.

## How it works

A browser paints a shadow with a fixed recipe: take the box, move it, grow it, blur it, tint it. throwshade has that recipe as a formula and runs it backwards.

1. **Find the boxes.** It looks for flat areas with straight sides and round corners, for islands in smooth surroundings, and for pairs of edges. That last one finds white cards on white pages, even when the top edge cannot be seen.
2. **Read the fade.** It samples up to 2,400 pixels around the box, and leaves out text, icons and the shadows of neighbouring boxes.
3. **Search.** It looks for the offset, blur, spread and opacity that repaint those pixels, and keeps the fewest layers that do the job.
4. **Tidy up.** People write `24px`, not `23.7px`. It moves to whole numbers as long as the picture stays the same.
5. **Look for a name** in the 76 known shadows.

Chrome blurs shadows differently on a graphics card and in software. Screenshots from Playwright or CI usually take the second path, and have slightly tighter shadows for the same CSS. throwshade models both and picks the one that fits.

## Questions

### How do I get the box-shadow from an image?

Open the [web page](https://aijacob.github.io/throwshade/), paste the image and click the box you want. Then press Copy. In a terminal, run `npx throwshade image.png`.

### How do I find out which Tailwind shadow a card uses?

Take a PNG screenshot of the card with some of the page around it and open it in throwshade. If the shadow is a Tailwind one, it says so and gives you the class, for example `shadow-lg`. The values behind each class are in [SHADOWS.md](SHADOWS.md#tailwind-css).

### Is this a box-shadow generator?

No, it is the opposite. A generator makes a new shadow from sliders. throwshade starts from a picture and finds the shadow that is already there.

### Can it copy a shadow from a live website?

Use your browser's inspector for that, because it has the exact CSS. throwshade is for when all you have is a picture.

### Can it get the shadow from a Figma export?

Yes, if it is a PNG at its original size with some background around the box. Choose the Figma format to get the effect values back.

### Does it work for phone apps?

It writes SwiftUI, Flutter and React Native, and `--scale 3` fits most iPhone screenshots. I have tested 3x pictures made in Chrome, not screenshots from a real phone.

### Do my screenshots leave my computer?

No. The web page and the command line tool work offline and send nothing anywhere.

## Contributing

The best thing you can send is a screenshot it got wrong. [Open an issue](https://github.com/aijacob/throwshade/issues/new/choose) or read [CONTRIBUTING.md](CONTRIBUTING.md).

If it saved you from squinting at a shadow, a star helps other people find it.

## Licence

Apache 2.0, by [Athul Iyju Jacob](https://athuliyjujacob.com) at [Old Port](https://oldport.ae). The web page uses the [Gabarito](https://github.com/naipefoundry/gabarito) typeface under the SIL Open Font License.

**Using throwshade in your own project?** If you share it or something built on it, keep the [NOTICE](https://github.com/aijacob/throwshade/blob/main/NOTICE) file with it, as the licence asks. A visible credit is optional and always welcome:

```md
[![Made with throwshade](https://img.shields.io/badge/made_with-throwshade-3d1f78)](https://github.com/aijacob/throwshade)
```
