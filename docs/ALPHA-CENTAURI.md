# Alpha Centauri — the system the orrery plots

Source: [INARA — Alpha Centauri](https://inara.cz/starfield/starsystem/8/) (unofficial
Starfield database), cross-checked against the in-game system map.

**In-game Alpha Centauri is a single star**, `Gl 559A`, spectral class **G2**, 5,790 K,
1.10 SM — not the real-life triple system. It is United Colonies space, level 1, with
four planets and eight moons.

## Bodies

| body | type | gravity | temperature | atmosphere | magnetosphere | water | day |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Bondar** | Rock | 1.84 g | Inferno | Extr CO₂ | Powerful | none | 16 h |
| Curbeam *(moon)* | Barren | 0.18 g | Inferno | none | none | none | 44 h |
| Grissom *(moon)* | Barren | 0.29 g | Inferno | none | none | none | 8 d |
| **Gagarin** | Rock | 0.89 g | Temperate | High O₂ | Powerful | biological | 13 h |
| **Jemison** | Rock | 0.91 g | Temperate | Std O₂ | Strong | safe | 50 h |
| Kurtz *(moon)* | Barren | 0.11 g | Temperate | none | none | none | 13 d |
| **Olivas** | **Gas giant** | 1.34 g | Frozen | H₂ | Strong | none | 9 h |
| Zamka *(moon)* | Rock | 0.42 g | Frozen | Thin M | none | chemical | 50 h |
| Voss *(moon)* | Rock | 0.41 g | Frozen | Thin N₂ | none | chemical | 90 h |
| Hawley *(moon)* | Rock | 0.50 g | Frozen | Thin M | none | none | 5 d |
| Chawla *(moon)* | Ice | 0.43 g | Frozen | Thin CO₂ | none | heavy metal | 16 d |
| Lovell *(moon)* | Ice | 0.08 g | Frozen | none | none | heavy metal | 17 h |

Settlements: New Atlantis, Azure Brook Farms, Abandoned Depot and The Eye (Jemison);
Gagarin Landing and Hephaestus Mine H-363 (Gagarin); Starstation RE-939 (Voss, a moon
of Olivas).

## What drives the drawing

The orrery reads this table rather than a mood board:

- **Orbit count** — four planets, so four rings. Olivas is the gas giant, so it is the
  largest body and the only ringed one.
- **Tone from classification, in the NASA Web Design System palette** — the thermal
  class and the water decide the colour, so four worlds read as four different things:

  | body | classification | NASA token | value |
  | --- | --- | --- | --- |
  | Bondar | Inferno | `$color-secondary-dark` | `#C62D1F` |
  | Gagarin | Temperate, biological water | `$color-green` | `#2E8540` |
  | Jemison | Temperate, safe water | `$color-primary` | `#105BD8` |
  | Olivas | Frozen gas giant | `$color-primary-alt-dark` | `#00A6D2` |

  These are palette tokens of their own (`--sf-planet-hot` / `-moss` / `-ocean` /
  `-ice`), not the UI accents: a hot planet and an orange link are not the same idea,
  and borrowing one for the other is what made the earlier planets read as generic.
- **Size from type and gravity** — the gas giant is largest; among the moons, Lovell at
  0.08 g is the smallest mark on the panel.
- **Moon tone from composition** — rock and barren moons are `--sf-ink-2`, ice moons are
  the paler `--sf-ink-3`, so Olivas's five read as two kinds of body.

Moons ride **one ring each** — 0.6× the planet’s size apart, with a 3.4px floor —
so a planet’s moons never sit on top of each other whatever their angles. Their
periods rise with the ring, so the outer ones also move slower.

Moon periods (6–15s) are the one place the drawing overrides physics: at ~19px of orbit
an honest ratio would not be visible.
