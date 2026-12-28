// Two ways Chrome paints: in software (CI, Playwright) and on the graphics card (real laptops).
export const ENGINES = {
  software: [],
  gpu: ['--use-vulkan=swiftshader', '--use-angle=swiftshader', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-unsafe-swiftshader'],
};
