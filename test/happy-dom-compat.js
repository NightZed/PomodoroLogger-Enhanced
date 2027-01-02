'use strict';

/**
 * Test-environment shims shared by the jsdom and happy-dom Jest environments.
 *
 * `jest.config.js` loads this file from `setupFilesAfterEnv`, before any test
 * module is evaluated and before the test framework runs. The five shims below
 * align happy-dom with the jsdom behaviour the suite was written against:
 *
 * 1. Hide the `AnimationEvent` / `TransitionEvent` constructors so antd's
 *    `@rc-component/motion` treats CSS transitions as unsupported, exactly as
 *    it does under jsdom.
 * 2. Insert an HTML5 doctype when the document has none, which
 *    `@hello-pangea/dnd` requires.
 * 3. Give `SVGElement` zero-valued layout metrics when the environment leaves
 *    them undefined (happy-dom only implements them on `HTMLElement`/`Element`).
 * 4. Normalise hex colours in `getComputedStyle` results to `rgb()` / `rgba()`.
 * 5. Drop happy-dom's stale selector-match and computed-style caches after
 *    attribute changes so descendant styles are recomputed like jsdom does.
 *
 * All five are meant to be no-ops under jsdom: it already lacks the animation
 * event constructors, creates its test document with `<!DOCTYPE html>`, returns
 * zero for SVG layout metrics, and serialises the colour properties below as
 * `rgb()` / `rgba()`. This file must not touch product code or test assertions.
 * Every shim depends on a third-party or engine implementation detail noted at
 * the shim itself; when upgrading happy-dom, `@rc-component/motion`, antd,
 * `@hello-pangea/dnd` or styled-components, rerun `test/happyDomCompat.test.ts`
 * and the heavy interaction suites listed in `docs/testing.md`.
 */

// ---------------------------------------------------------------------------
// 1. Hide CSS animation event constructors from `window` and its prototype chain
// ---------------------------------------------------------------------------
// `@rc-component/motion/es/util/motion.js` (bundled into antd) evaluates
// `getVendorPrefixes(canUseDom(), window)` at module load time. It deletes the
// unprefixed `animationend` / `transitionend` entries from its vendor map when
// `'AnimationEvent' in win` / `'TransitionEvent' in win` is false, which makes
// `supportTransition` false. antd Popover/Select motion then completes
// synchronously (no `ant-zoom-big-leave` classes left behind), so the panel
// unmounts and focus returns immediately, as under jsdom.
//
// happy-dom defines both constructors as own, configurable properties on the
// Window instance. jsdom does not define them at all, so the loop finds
// nothing and does nothing there.
//
// Maintenance risk: this relies on rc-motion's feature check being a presence
// check (`in`) evaluated when the module is first imported, and on the
// constructors staying configurable. If rc-motion switches to a different
// detection (e.g. reading `window.AnimationEvent` truthiness or checking a
// style property) or antd starts depending on real motion events, remove this
// shim and re-evaluate the motion-related suites.
const ANIMATION_EVENT_CONSTRUCTORS = ['AnimationEvent', 'TransitionEvent'];

for (const root of new Set([window, globalThis])) {
    for (const constructorName of ANIMATION_EVENT_CONSTRUCTORS) {
        let target = root;
        while (target) {
            const descriptor = Object.getOwnPropertyDescriptor(target, constructorName);
            if (descriptor && descriptor.configurable) {
                delete target[constructorName];
            }
            target = Object.getPrototypeOf(target);
        }
    }
}

// ---------------------------------------------------------------------------
// 2. Ensure an HTML5 doctype exists
// ---------------------------------------------------------------------------
// `@hello-pangea/dnd/dist/dnd.cjs.js` checks `document.doctype` before a drag
// starts and warns (plus refuses to support the drag) when the HTML5 doctype is
// missing. The Jest jsdom environment builds its document from
// `<!DOCTYPE html>`, while happy-dom's default document has no doctype. Only
// documents without one are touched, so jsdom is unchanged.
//
// Maintenance risk: this depends on happy-dom's default document staying
// doctype-less (if a future version adds one, this becomes a no-op) and on
// `document.implementation.createDocumentType` working in both environments.
if (typeof document !== 'undefined' && document.doctype == null) {
    const doctype = document.implementation.createDocumentType('html', '', '');
    document.insertBefore(doctype, document.firstChild);
}

// ---------------------------------------------------------------------------
// 3. Zero-valued layout metrics for SVG elements
// ---------------------------------------------------------------------------
// `src/components/Visualization/Bar/Bar.tsx` measures its `<svg>` with
// `element.clientHeight` / `clientWidth`. jsdom reports zero, so the component
// falls back to the height prop. happy-dom leaves `clientWidth`,
// `clientHeight`, `offsetWidth` and `offsetHeight` undefined on SVG elements
// (its getters live on `HTMLElement`, which SVG elements do not inherit), and
// measurements built from undefined turn into `NaN` (React then receives
// invalid `y` / `height` attributes and logs warnings that the console gate
// fails on).
//
// Each getter reads any inherited getter first (jsdom's `Element` getters for
// `clientWidth` / `scrollWidth` already return 0 on SVG) and returns 0 when the
// property is missing or yields `undefined` / a non-finite number. HTML
// elements are untouched because the getters are installed on
// `SVGElement.prototype` only.
//
// Maintenance risk: if a test ever asserts real SVG layout sizes, these zero
// values would mask the measurement; add a dedicated environment override for
// that case instead of changing the default. If happy-dom starts implementing
// SVG layout, the inherited numeric value is preserved.
const SVG_LAYOUT_PROPERTIES = [
    'clientWidth',
    'clientHeight',
    'offsetWidth',
    'offsetHeight',
    'scrollWidth',
    'scrollHeight',
];

if (typeof window !== 'undefined' && typeof window.SVGElement === 'function') {
    const svgPrototype = window.SVGElement.prototype;

    const findInheritedDescriptor = (prototype, property) => {
        let current = Object.getPrototypeOf(prototype);
        while (current) {
            const descriptor = Object.getOwnPropertyDescriptor(current, property);
            if (descriptor) {
                return descriptor;
            }
            current = Object.getPrototypeOf(current);
        }
        return null;
    };

    for (const property of SVG_LAYOUT_PROPERTIES) {
        const inherited = findInheritedDescriptor(svgPrototype, property);
        Object.defineProperty(svgPrototype, property, {
            configurable: true,
            get() {
                let value;
                if (inherited) {
                    try {
                        value =
                            typeof inherited.get === 'function'
                                ? inherited.get.call(this)
                                : inherited.value;
                    } catch {
                        value = undefined;
                    }
                }
                return typeof value === 'number' && Number.isFinite(value) ? value : 0;
            },
        });
    }
}

// ---------------------------------------------------------------------------
// 4. Normalise computed-style hex colours to rgb() / rgba()
// ---------------------------------------------------------------------------
// Tests and colour utilities (contrast calculations, swatch assertions, styled-
// components theme checks) read `getComputedStyle(element).color` /
// `.backgroundColor` and expect the jsdom/Chromium serialisation `rgb(...)` /
// `rgba(...)`. happy-dom computes the same colours but returns the authored hex
// string (`#f2d600`, `#12345680`), so computed styles are wrapped in a Proxy
// that rewrites hex tokens only for the colour-bearing properties jsdom itself
// normalises (colour longhands and the border/background shorthands that carry
// them). Inline `element.style` serialisation is deliberately not covered here
// (that is the separate inline-style ticket).
//
// The wrapper is transparent for every non-matching property and for jsdom,
// whose chosen properties already contain no hex tokens, so existing jsdom
// assertions keep their exact values. It composes with test/jsdom-compat.js
// (loaded right after this file): that file wraps this `getComputedStyle` and
// adds textarea padding/border defaults on top, and the proxy chain preserves
// both behaviours.
//
// Maintenance risk: this depends on happy-dom exposing `getComputedStyle`
// results whose colour properties contain raw hex strings, and on the list of
// properties below matching what jsdom serialises as rgb()/rgba(). If a future
// happy-dom starts returning rgb() itself, the wrapper becomes a pass-through
// (the `#` fast path skips normalisation). Styled-components emits both hex and
// `rgb()`/`var()` values; only hex tokens are rewritten and `url(...)` /
// quoted strings are left untouched.
const COLOR_PROPERTIES = new Set([
    'color',
    'background',
    'background-color',
    'border',
    'border-top',
    'border-right',
    'border-bottom',
    'border-left',
    'border-color',
    'border-top-color',
    'border-right-color',
    'border-bottom-color',
    'border-left-color',
    'border-block',
    'border-block-start',
    'border-block-end',
    'border-block-color',
    'border-block-start-color',
    'border-block-end-color',
    'border-inline',
    'border-inline-start',
    'border-inline-end',
    'border-inline-color',
    'border-inline-start-color',
    'border-inline-end-color',
    'outline-color',
    'caret-color',
    'stop-color',
    'flood-color',
    'lighting-color',
    '-webkit-text-fill-color',
    '-webkit-text-stroke-color',
]);

const HEX_COLOR =
    /^#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9a-zA-Z_-])/;

const toKebabCase = (property) => property.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);

// Mirrors jsdom's cssstyle/@asamuzakjp/css-color hex alpha serialisation:
// percentage-aligned alphas collapse to their two/one-decimal percentage
// (0x80 -> 0.5, 0xe0 -> 0.88), other values round to three decimals.
const formatHexAlpha = (alphaByte) => {
    if (alphaByte <= 0) {
        return '0';
    }
    if (alphaByte >= 255) {
        return '';
    }
    for (let percent = 1; percent < 100; percent += 1) {
        if (Math.round((percent * 255) / 100) === alphaByte) {
            return String(parseFloat((percent / 100).toFixed(3)));
        }
    }
    return String(parseFloat((Math.round((alphaByte / 255) * 1000) / 1000).toFixed(3)));
};

const hexToCssColor = (hex) => {
    let r;
    let g;
    let b;
    let alpha = 255;

    if (hex.length === 3 || hex.length === 4) {
        r = parseInt(hex[0] + hex[0], 16);
        g = parseInt(hex[1] + hex[1], 16);
        b = parseInt(hex[2] + hex[2], 16);
        if (hex.length === 4) {
            alpha = parseInt(hex[3] + hex[3], 16);
        }
    } else {
        r = parseInt(hex.slice(0, 2), 16);
        g = parseInt(hex.slice(2, 4), 16);
        b = parseInt(hex.slice(4, 6), 16);
        if (hex.length === 8) {
            alpha = parseInt(hex.slice(6, 8), 16);
        }
    }

    if (alpha >= 255) {
        return `rgb(${r}, ${g}, ${b})`;
    }
    return `rgba(${r}, ${g}, ${b}, ${formatHexAlpha(alpha)})`;
};

const skipQuotedString = (value, start) => {
    const quote = value[start];
    let index = start + 1;
    while (index < value.length) {
        if (value[index] === '\\') {
            index += 2;
            continue;
        }
        if (value[index] === quote) {
            return index + 1;
        }
        index += 1;
    }
    return value.length;
};

const skipUrl = (value, start) => {
    let index = start + 4;
    let quote = null;
    while (index < value.length) {
        const char = value[index];
        if (quote) {
            if (char === '\\') {
                index += 2;
                continue;
            }
            if (char === quote) {
                quote = null;
            }
        } else if (char === '"' || char === "'") {
            quote = char;
        } else if (char === ')') {
            return index + 1;
        }
        index += 1;
    }
    return value.length;
};

const normalizeHexColors = (value) => {
    if (!value.includes('#')) {
        return value;
    }

    let result = '';
    let index = 0;
    while (index < value.length) {
        const char = value[index];

        if (char === '"' || char === "'") {
            const end = skipQuotedString(value, index);
            result += value.slice(index, end);
            index = end;
            continue;
        }

        if ((char === 'u' || char === 'U') && /^url\(/i.test(value.slice(index, index + 4))) {
            const end = skipUrl(value, index);
            result += value.slice(index, end);
            index = end;
            continue;
        }

        if (char === '#') {
            const previous = index > 0 ? value[index - 1] : '';
            const startsToken = previous === '' || !/[0-9a-zA-Z_-]/.test(previous);
            const match = startsToken ? HEX_COLOR.exec(value.slice(index)) : null;
            if (match) {
                result += hexToCssColor(match[1]);
                index += match[0].length;
                continue;
            }
        }

        result += char;
        index += 1;
    }
    return result;
};

const normalizeComputedStyleValue = (property, value) => {
    if (typeof property !== 'string' || typeof value !== 'string' || !value.includes('#')) {
        return value;
    }
    if (!COLOR_PROPERTIES.has(toKebabCase(property).toLowerCase())) {
        return value;
    }
    return normalizeHexColors(value);
};

// Capture the engine function (jsdom's or happy-dom's) before replacing it so
// the wrapper always forwards to the original implementation.
const engineGetComputedStyle = window.getComputedStyle.bind(window);

const getComputedStyleWithColorNormalisation = (element, pseudoElement) =>
    new Proxy(engineGetComputedStyle(element, pseudoElement), {
        get(target, property, receiver) {
            if (property === 'getPropertyValue') {
                return (name) => normalizeComputedStyleValue(name, target.getPropertyValue(name));
            }
            const value = Reflect.get(target, property, receiver);
            if (typeof value === 'function') {
                return value.bind(target);
            }
            return normalizeComputedStyleValue(property, value);
        },
    });

Object.defineProperty(window, 'getComputedStyle', {
    configurable: true,
    writable: true,
    value: getComputedStyleWithColorNormalisation,
});

// ---------------------------------------------------------------------------
// 5. Invalidate happy-dom's selector-match cache after attribute changes
// ---------------------------------------------------------------------------
// `@testing-library/dom`'s `getByRole` filters candidates through
// `isInaccessible`, which reads `display` / `visibility` from
// `getComputedStyle`. happy-dom caches both the result of
// `QuerySelector.matches` (keyed by selector text on each element) and the
// computed-style property manager. When an ancestor's class (or other
// attribute) changes, `CSSComputedStyle`'s invalidation relies on
// `affectsCache`, but a descendant selector match is only registered with the
// nodes visited before it failed; an ancestor further up the tree (e.g. a
// `display: none` rule on `.collapsed .icon` where the styled root is a
// grandparent) is never notified. The stale `display: none` match then keeps
// descendant buttons/icons out of the accessible role tree after the ancestor
// switches to its expanded class, whereas jsdom / browsers recompute the
// cascade.
//
// The shim bumps a generation counter on attribute mutations and, inside
// `getComputedStyle`, clears the element's own selector-match map and cached
// computed-style result (and those of its ancestors) when the generation
// changed. happy-dom stores these in an internal cache object reached through
// a module-level symbol, so the symbol is located by its description (the
// package is ESM-only and not otherwise importable here). It only runs under
// happy-dom (`window.happyDOM` is absent in jsdom, where this block is skipped
// entirely) and keeps the colour-normalising wrapper from section 4 as the
// inner call.
//
// Maintenance risk: this depends on happy-dom's internal `cache` symbol
// keeping its description and its `matches` map / `computedStyle` cached-result
// shape (`{ result: WeakRef<CSSPropertyManager> | null }`), and on attribute
// mutations going through `Element.prototype` methods (React,
// styled-components and happy-dom's own className / classList / style setters
// all do). If happy-dom fixes the invalidation bug itself, this shim becomes a
// harmless no-op that only wastes the cache clear; if the symbol or cache shape
// disappears, the shim is skipped and the `Search` suite and
// `test/happyDomCompat.test.ts` will fail again.
if (typeof window !== 'undefined' && 'happyDOM' in window) {
    const isCacheMapLike = (value) =>
        Boolean(value) && typeof value.clear === 'function' && typeof value.get === 'function';

    const cacheSymbol = Object.getOwnPropertySymbols(document.createElement('div')).find(
        (symbol) => symbol.description === 'cache'
    );
    const probeCache = cacheSymbol ? document.createElement('div')[cacheSymbol] : null;
    const hasExpectedCacheShape =
        Boolean(probeCache) &&
        isCacheMapLike(probeCache.matches) &&
        probeCache.computedStyle === null;

    if (cacheSymbol && hasExpectedCacheShape) {
        let styleGeneration = 0;
        const clearedGenerationFor = new WeakMap();

        const invalidateElementChain = (element) => {
            let current = element;
            while (current) {
                if (clearedGenerationFor.get(current) === styleGeneration) {
                    // The chain was already refreshed for this generation; all
                    // of its ancestors are current as well.
                    break;
                }
                const cache = current[cacheSymbol];
                if (cache) {
                    if (isCacheMapLike(cache.matches)) {
                        cache.matches.clear();
                    }
                    if (cache.computedStyle) {
                        cache.computedStyle.result = null;
                    }
                }
                clearedGenerationFor.set(current, styleGeneration);
                current = current.parentElement;
            }
        };

        const previousGetComputedStyle = window.getComputedStyle;

        Object.defineProperty(window, 'getComputedStyle', {
            configurable: true,
            writable: true,
            value: (element, pseudoElement) => {
                if (
                    element &&
                    element.nodeType === 1 &&
                    clearedGenerationFor.get(element) !== styleGeneration
                ) {
                    invalidateElementChain(element);
                }
                return previousGetComputedStyle.call(window, element, pseudoElement);
            },
        });

        const attributeMutators = [
            'setAttribute',
            'setAttributeNS',
            'removeAttribute',
            'removeAttributeNS',
            'toggleAttribute',
            'setAttributeNode',
            'setAttributeNodeNS',
        ];

        for (const methodName of attributeMutators) {
            const descriptor = Object.getOwnPropertyDescriptor(
                window.Element.prototype,
                methodName
            );
            if (!descriptor || typeof descriptor.value !== 'function') {
                continue;
            }
            const original = descriptor.value;
            Object.defineProperty(window.Element.prototype, methodName, {
                ...descriptor,
                value: function (...args) {
                    const result = original.apply(this, args);
                    styleGeneration += 1;
                    return result;
                },
            });
        }
    }
}
