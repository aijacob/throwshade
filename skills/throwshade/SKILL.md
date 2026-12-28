---
name: throwshade
description: Measure the real CSS box-shadow and border-radius of a card, button, dialog or any other box in a screenshot, instead of guessing them by eye. Use when rebuilding a UI from a screenshot, mockup, Dribbble shot or design export, when asked "what shadow is this", "match this shadow" or "copy this card", when checking whether a built page matches a design, or before writing any box-shadow that is meant to look like one in a picture. Needs an image file. Not for inventing a new shadow from scratch.
license: MIT
---

# throwshade

Shadows cannot be read off a picture by looking. Measure them.

## Steps

1. Get the path of the picture. It must be a file on disk at its original size. Use a PNG. JPEG is unreliable: only trust it when `confidence` is `high`. If the user pasted an image and you have no file, ask them to save it and give you the path.
2. Run the tool:

   ```bash
   npx -y github:aijacob/throwshade <picture> --json
   ```

   This measures every box that casts a shadow. For one box, add a point inside it in picture pixels: `--at 420,300`. If it reports no box there, give a rough rectangle instead: `--box x,y,width,height`. Rough is fine, it finds the edges itself.
3. Pick the box you need by its `box` (picture pixels) or `size` (CSS pixels).
4. Use `css`, `radiusCss` and `border` as they are. For another platform, add `--format tailwind`, `figma`, `swiftui`, `flutter`, `react-native` or `tokens` and use `code`.

## Reading the result

| Field | What to do with it |
| --- | --- |
| `match` | The shadow is a known one, such as Tailwind `shadow-lg`. If the project uses that system, write its class or token, not the raw values. |
| `scale` | Picture pixels per CSS pixel. If `scaleKnown` is false and the screenshot came from a Retina or phone screen, run again with `--scale 2` or `--scale 3`. Everything halves or thirds. |
| `confidence` | `high`: use it. `medium`: use it and say so. `low`: something got in the way. Crop closer, or pass `--box`, and try again. |
| `fit.within1` | Share of pixels around the box that the answer reproduces to within 1 colour level of 255. |
| `notes: ["tint"]` | The colour and opacity are one of several pairs that paint the same pixels. If the brand colour is known, prefer it. |
| `unsure` | That edge of the box could not be seen and was worked out from the shadow. |

## Rules

- Never fill in a shadow the tool did not find. If it finds none, the box has none, or the picture is not good enough. Say which.
- Do not round or "clean up" the numbers. They are already tidy.
- Different layers belong together. Keep all of them, in the same order.
- It cannot read inset shadows, text shadows, rotated boxes, or shadows on top of a photo. Say so instead of guessing.

## Checking your work

After building the page, take a screenshot of it and measure the same box again. If the two results have the same `css` and `radiusCss`, the shadow matches. Small differences are fine when `match` is the same or when offsets, blur and spread agree to within 1px.
