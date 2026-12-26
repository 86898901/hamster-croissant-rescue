[![make.fun bounty](https://make.fun/badge/u-luna-dev-hamster-vs-croissant-the-wordless-rescue-38275c2f.svg)](https://make.fun/bounty/u-luna-dev-hamster-vs-croissant-the-wordless-rescue-38275c2f)
[![rank](https://make.fun/badge/u-luna-dev-hamster-vs-croissant-the-wordless-rescue-38275c2f/86898901/hamster-croissant-rescue/rank.svg)](https://make.fun/bounty/u-luna-dev-hamster-vs-croissant-the-wordless-rescue-38275c2f)
[![reward](https://make.fun/badge/u-luna-dev-hamster-vs-croissant-the-wordless-rescue-38275c2f/86898901/hamster-croissant-rescue/reward.svg)](https://make.fun/bounty/u-luna-dev-hamster-vs-croissant-the-wordless-rescue-38275c2f)

# Breakfast in Bed

![One hamster digs in its heels and hauls a giant croissant while another naps in the crescent.](out/entry.png)

A wordless entry for make.fun. One hamster has to get breakfast across the counter. The other has already settled in for the ride.

## Approach

The taut rope leads from the puller's clenched teeth and braced feet to a pair of limp paws hanging over the pastry. Soft morning light and a blurred kitchen keep the two expressions easy to spot at thumbnail size.

`main.ts` draws every shape from curves and fills using a scanline rasterizer. It samples each pixel nine times, applies a PNG Sub filter, and compresses the RGB rows with Node's built-in zlib. A fixed seed places the crumbs and pastry flakes. No packages, assets, or network access are needed.

## Render and test

Use Node.js 22.6 or later with TypeScript stripping enabled.

```sh
OUTPUT_DIR=./out node --experimental-strip-types main.ts
node --experimental-strip-types --test
```

The renderer writes `entry.png` to `OUTPUT_DIR`, defaulting to `/output`. The test renders into a temporary directory, checks the PNG signature, chunk checksums, 1024 × 1024 dimensions and size below 1 MiB, then decodes the pixels to check color variety.
