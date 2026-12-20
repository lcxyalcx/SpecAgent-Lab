# Local typefaces

The site serves its own WOFF2 files. Each family is distributed under the SIL Open Font License 1.1. The Latin fonts are unmodified files from Fontsource Variable 5.3.2. File names below link to their upstream copies.

| File | Style and weight | License |
| --- | --- | --- |
| [source-serif-4.woff2](https://cdn.jsdelivr.net/npm/@fontsource-variable/source-serif-4@5.3.2/files/source-serif-4-latin-wght-normal.woff2) | Source Serif 4, Latin, upright 200–900 | [OFL](source-serif-4-OFL.txt) |
| [source-serif-4-italic.woff2](https://cdn.jsdelivr.net/npm/@fontsource-variable/source-serif-4@5.3.2/files/source-serif-4-latin-wght-italic.woff2) | Source Serif 4, Latin, italic 200–900 | [OFL](source-serif-4-OFL.txt) |
| [inter.woff2](https://cdn.jsdelivr.net/npm/@fontsource-variable/inter@5.3.2/files/inter-latin-wght-normal.woff2) | Inter, Latin, upright 100–900 | [OFL](inter-OFL.txt) |
| [noto-serif-sc.woff2](https://raw.githubusercontent.com/google/fonts/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/notoserifsc/NotoSerifSC%5Bwght%5D.ttf) | Noto Serif SC, local Chinese subset, upright 500–600 | [OFL](noto-serif-sc-OFL.txt) |

The license files come from Google Fonts for [Source Serif 4](https://github.com/google/fonts/blob/01aa15d05749e35be9167f3f44e6a243f00cd2fc/ofl/sourceserif4/OFL.txt), [Inter](https://github.com/google/fonts/blob/b0928647ba26c8d55548aa19feb2f7aeba622d4a/ofl/inter/OFL.txt) and [Noto Serif SC](https://github.com/google/fonts/blob/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/notoserifsc/OFL.txt). The font files retain their embedded copyright notices.

## Updating Chinese headings

The [subset script](../../../scripts/subset-headings.py) collects Chinese characters and punctuation in `.ts` and `.tsx` files under `src/app` and `src/components`. Add any characters from dynamic content to `EXTRA` when necessary. Keep a system serif fallback for other Chinese text.

To refresh the subset, download the pinned [upstream TTF](https://raw.githubusercontent.com/google/fonts/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/notoserifsc/NotoSerifSC%5Bwght%5D.ttf) and save it outside the repository. Run the following from the repository root in a Python 3.12 virtual environment.

```sh
python -m pip install fonttools==4.69.1 brotli==1.2.1
python scripts/subset-headings.py "/path/to/NotoSerifSC[wght].ttf"
python scripts/subset-headings.py
```

The script validates the source SHA-256, restricts the weight axis, removes hinting and saves the WOFF2 subset. Running it without an argument checks coverage without rewriting the file. These Python packages are only required to refresh or check the subset.
