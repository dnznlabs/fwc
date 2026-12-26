# FWC brand, v1

| File | What it is |
|:--|:--|
| `brand.html` | The brand guide, one self-contained page, full font |
| `brand-landscape.html` | The guide as a single US Letter landscape page |
| `brand.pdf` | The one-pager as a PDF, printed from `brand-landscape.html` with headless Chromium. This is the file the dapp links to |
| `assets/tokens.css` | Colour, spacing and font tokens, light and dark |
| `assets/favicon.svg` | The favicon: an f beside the block |
| `assets/mark.svg` | The fwc mark as a path; fill it with the ink colour |
| `assets/jetbrains-mono-500-subset.woff2` | The dapp's only font file: JetBrains Mono Medium 2.211, 110 glyphs, 5,056 bytes |
| `assets/OFL.txt` | The font's licence |
| `brand-sheet/` | The design canvas boards the guide was made from, and their layout |

The typeface is JetBrains Mono, SIL Open Font License.

## The dapp is a one-weight rendition

The guide uses the full font. The on-chain dapp ships one weight, Medium (500), because every byte of the page is stored on Ethereum. 500 is the weight that holds at both 13px table text and 60px headlines: 400 reads thin at headline size and in dark mode, 700 clogs when small.

The dapp's font is a fixed 500 instance with no hinting and no code ligatures, holding U+0020–007E and `· × – — ‘ ’ “ ” … ← ↑ → ↓ ↗ Ξ`. Anything else, such as accented or non-Latin names and emoji, renders in the system monospace.

Hierarchy in the dapp, without weight:

- **Size:** headlines, section heads and figures are each a step larger, with tighter tracking.
- **Case and spacing:** labels and vote tallies are small capitals with wide tracking.
- **Colour:** titles and key values are ink; supporting text is muted.
- **Rules:** section heads sit on a 1px ink rule.
- **Fill:** a solid fill marks the primary button, and brackets mark the current nav item.

The mark needs ExtraBold, so in the dapp it is a drawn SVG path and not type.

This is deliberate: do not add weights to the dapp to match the guide.
