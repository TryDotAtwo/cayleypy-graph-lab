# Gallery sources

The catalog and application come from [AnimationForCayleyPy, revision 9f36918](https://github.com/TryDotAtwo/AnimationForCayleyPy/tree/9f3691897bbbcb49348b3ddbd51bd1f118da3526). The original standalone HTML embeds the catalog for CayleyPy 0.1.0 and the four scripts in its `cayleypy_gallery/static` directory. The local edition uses all 25 graph definitions, generator permutations, example states and exported paths. It adapts the illustrations, controls and English descriptions for the CayleyPy site.

The 2D illustrations use the original gallery's pinned p5.js distribution, served locally. The 3D puzzle viewer uses Canvas 2D and rotates the puzzle geometry directly.

The Mini Pyramorphix reconstruction uses the oriented centers and move convention of the [Twizzle puzzle geometry](https://alpha.twizzle.net/explore/?puzzle=pyramorphix) used by CayleyPy. Its geometric moves are matched to the catalog's full sticker permutations before rendering.

| Library | Source | License |
| --- | --- | --- |
| p5.js 1.7.0 | [Source release](https://github.com/processing/p5.js/tree/v1.7.0) · [Distribution](https://cdnjs.cloudflare.com/ajax/libs/p5.js/1.7.0/p5.min.js) | [LGPL 2.1](vendor/p5-LICENSE.txt) |
