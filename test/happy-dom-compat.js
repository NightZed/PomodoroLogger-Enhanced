'use strict';

/**
 * Test-environment shims shared by the jsdom and happy-dom Jest environments.
 *
 * `jest.config.js` loads this file from `setupFilesAfterEnv`, after the test
 * framework is installed and before any test module is evaluated. The shims
 * below align happy-dom with the jsdom behaviour the suite was written
 * against:
 *
 * 1. Hide the `AnimationEvent` / `TransitionEvent` constructors so antd's
 *    `@rc-component/motion` treats CSS transitions as unsupported, exactly as
 *    it does under jsdom.
 * 2. Insert an HTML5 doctype when the document has none, which
 *    `@hello-pangea/dnd` requires.
 * 3. Give `SVGElement` zero-valued layout metrics for the six layout properties
 *    when the environment leaves them undefined (happy-dom only implements them
 *    on `HTMLElement`/`Element`).
 * 4. Normalise hex colours in `getComputedStyle` results to `rgb()` / `rgba()`.
 * 5. Make `Node.prototype.nodeName` report standard node names when read
 *    through the base prototype getter (DOMPurify caches that getter).
 * 6. Keep `document.createNodeIterator` walking after it removes the current
 *    node (DOMPurify sanitises while iterating).
 * 7. Hide the `IntersectionObserver` constructor so lazy viewport rendering
 *    falls back to immediate rendering, as it does under jsdom.
 * 8. Normalise hex colours in inline `element.style` reads to `rgb()` /
 *    `rgba()`.
 * 9. Publish the default theme custom properties on `:root` so `var(--pl-*)`
 *    resolves in stylesheets like it does with the app shell mounted.
 * 10. Drop happy-dom's stale selector-match and computed-style caches after
 *     attribute changes so descendant styles are recomputed like jsdom does.
 * 11. Keep `localStorage` / `sessionStorage` members resolved through
 *     `Storage.prototype`, so `jest.spyOn(Storage.prototype, ...)` observes
 *     calls after the instance was already used.
 *
 * Every shim is behaviour-equivalent and free of side effects under jsdom, but
 * only some are literal no-ops there: shims 1-4 and 8 still patch or wrap the
 * same prototypes under both engines (for example the colour normaliser and the
 * inline-style wrapper run unconditionally, and the SVG getters are defined in
 * both environments), while producing values that match jsdom's own. Shim 5 is
 * behaviour-probed and shim 6 probes its NodeIterator; shim 3 preserves any
 * inherited numeric value; shims 9-11 are gated on `window.happyDOM` and skip
 * jsdom entirely, and shim 11 additionally probes for happy-dom's
 * instance-binding behaviour before patching. This file must not touch product
 * code or test assertions. Every shim depends on a third-party or engine
 * implementation detail noted at the shim itself; when upgrading happy-dom,
 * `@rc-component/motion`, antd, `@hello-pangea/dnd`, `@testing-library/dom`,
 * styled-components or DOMPurify, check the shim list and upgrade regression
 * table in `docs/adr/0002-happy-dom-test-environment.md` and rerun
 * `test/happyDomCompat.test.ts` plus the suites listed there.
 */

const isHappyDom = () => typeof window !== 'undefined' && window.happyDOM != null;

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
// falls back to the height prop. happy-dom leaves all six properties
// (`clientWidth`, `clientHeight`, `offsetWidth`, `offsetHeight`, `scrollWidth`,
// `scrollHeight`) undefined on SVG elements (its getters live on `HTMLElement`,
// which SVG elements do not inherit), and measurements built from undefined
// turn into `NaN` (React then receives invalid `y` / `height` attributes and
// logs warnings that the console gate fails on).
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
// them). Inline `element.style` reads are a separate declaration and are
// covered by shim 8 below, which reuses this same property list and normaliser.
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

const normalizeColorPropertyValue = (property, value) => {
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
                return (name) => normalizeColorPropertyValue(name, target.getPropertyValue(name));
            }
            const value = Reflect.get(target, property, receiver);
            if (typeof value === 'function') {
                return value.bind(target);
            }
            return normalizeColorPropertyValue(property, value);
        },
    });

Object.defineProperty(window, 'getComputedStyle', {
    configurable: true,
    writable: true,
    value: getComputedStyleWithColorNormalisation,
});

// ---------------------------------------------------------------------------
// 5. Make `Node.prototype.nodeName` report standard node names
// ---------------------------------------------------------------------------
// DOMPurify 3.5.2 reads node names through the getter it caches from
// `Node.prototype.nodeName` (`lookupGetter(Node.prototype, 'nodeName')`), so a
// subclass's own getter is bypassed. happy-dom's base getter returns `''` for
// every node (`Element.prototype` overrides it with the tag name, but the
// cached base getter does not dispatch), which makes DOMPurify see every
// element as an unknown empty tag name: allowed wrappers such as `<p>` are
// removed and disallowed elements/attributes (`<script>`, `onerror`, ...)
// survive. jsdom's base getter dispatches on the node type and returns the
// same names, so the probe below leaves jsdom untouched.
//
// Maintenance risk: this depends on happy-dom keeping `Element.prototype` as
// the only place that reports the tag name and on `Attr` / `DocumentType`
// exposing `name` (and `ProcessingInstruction` `target`). If a future
// happy-dom fixes the base getter, the probe stops patching and this shim
// becomes a no-op.
if (
    typeof window !== 'undefined' &&
    typeof window.Node === 'function' &&
    typeof window.Element === 'function' &&
    typeof document !== 'undefined'
) {
    const nodePrototype = window.Node.prototype;
    const nodeNameDescriptor = Object.getOwnPropertyDescriptor(nodePrototype, 'nodeName');
    const elementNodeNameDescriptor = Object.getOwnPropertyDescriptor(
        window.Element.prototype,
        'nodeName'
    );
    const nodeNameProbe = document.createElement('div');
    const baseNodeNameNeedsFix =
        Boolean(nodeNameDescriptor) &&
        typeof nodeNameDescriptor.get === 'function' &&
        nodeNameDescriptor.get.call(nodeNameProbe) !== nodeNameProbe.nodeName;

    if (baseNodeNameNeedsFix) {
        const elementNodeNameGet =
            elementNodeNameDescriptor && typeof elementNodeNameDescriptor.get === 'function'
                ? elementNodeNameDescriptor.get
                : null;
        const baseNodeNameGet = nodeNameDescriptor.get;

        Object.defineProperty(nodePrototype, 'nodeName', {
            configurable: true,
            enumerable: nodeNameDescriptor.enumerable,
            get() {
                switch (this.nodeType) {
                    case 1:
                        return elementNodeNameGet
                            ? elementNodeNameGet.call(this)
                            : String(this.tagName);
                    case 2:
                        return String(this.name);
                    case 3:
                        return '#text';
                    case 4:
                        return '#cdata-section';
                    case 7:
                        return String(this.target);
                    case 8:
                        return '#comment';
                    case 9:
                        return '#document';
                    case 10:
                        return String(this.name);
                    case 11:
                        return '#document-fragment';
                    default:
                        return baseNodeNameGet.call(this);
                }
            },
        });
    }
}

// ---------------------------------------------------------------------------
// 6. Keep `createNodeIterator` walking after the current node is removed
// ---------------------------------------------------------------------------
// DOMPurify sanitises a parsed copy of the markup in one
// `document.createNodeIterator(...)` walk and removes disallowed elements
// (`<script>`, `<style>`, ...) as it goes. The DOM NodeIterator pre-removing
// steps move the iterator back to the previous node so the walk resumes at the
// removed node's next sibling. happy-dom's NodeIterator delegates to
// TreeWalker, whose `nextNode()` starts from the current node's `parentNode` /
// `nextSibling`; once that node has been removed both are null, so the walk
// stops at the first removed node and everything after it (an `<img onerror>`,
// a `javascript:` link, ...) is never sanitised.
//
// The replacement walks a document-order snapshot of the subtree taken on
// first use and skips nodes that are no longer attached under the root, so
// removed subtrees are not visited and later siblings still are. It does not
// track nodes added after the snapshot because DOMPurify only reads and
// removes nodes during its walk. The probe below detects the stopping
// behaviour first; jsdom's iterator continues natively, so it is untouched.
//
// Maintenance risk: this depends on happy-dom exposing `createNodeIterator`
// as a writable method on the document's prototype chain and on DOMPurify
// using it for sanitisation. If a future happy-dom fixes its NodeIterator,
// the probe stops replacing it and this shim becomes a no-op.
const findPrototypeMethod = (object, methodName) => {
    let prototype =
        typeof object === 'object' && object !== null ? Object.getPrototypeOf(object) : null;
    while (prototype) {
        const descriptor = Object.getOwnPropertyDescriptor(prototype, methodName);
        if (descriptor && typeof descriptor.value === 'function') {
            return { prototype, descriptor };
        }
        prototype = Object.getPrototypeOf(prototype);
    }
    return null;
};

const nodeIteratorOwner =
    typeof document === 'undefined' ? null : findPrototypeMethod(document, 'createNodeIterator');

if (nodeIteratorOwner) {
    const nativeCreateNodeIterator = nodeIteratorOwner.descriptor.value;
    const iteratorProbeRoot = document.createElement('div');
    const iteratorProbeFirst = document.createElement('span');
    const iteratorProbeSecond = document.createElement('span');
    iteratorProbeRoot.appendChild(iteratorProbeFirst);
    iteratorProbeRoot.appendChild(iteratorProbeSecond);

    const iteratorProbe = nativeCreateNodeIterator.call(
        document,
        iteratorProbeRoot,
        0xffffffff,
        null
    );
    let iteratorContinuesAfterRemoval = false;
    let iteratorProbeNode;
    while ((iteratorProbeNode = iteratorProbe.nextNode())) {
        if (iteratorProbeNode === iteratorProbeFirst) {
            iteratorProbeRoot.removeChild(iteratorProbeFirst);
        } else if (iteratorProbeNode === iteratorProbeSecond) {
            iteratorContinuesAfterRemoval = true;
            break;
        }
    }

    if (!iteratorContinuesAfterRemoval) {
        const FILTER_ACCEPT = 1;
        const FILTER_SKIP = 3;
        const SHOW_ALL = 0xffffffff;

        const createSnapshotNodeIterator = (root, whatToShow, filter) => {
            const effectiveWhatToShow =
                whatToShow === undefined || whatToShow === null ? SHOW_ALL : whatToShow >>> 0;
            const runFilter = (node) => {
                const nodeTypeMask = 1 << (node.nodeType - 1);
                if ((effectiveWhatToShow & nodeTypeMask) === 0) {
                    return FILTER_SKIP;
                }
                if (!filter) {
                    return FILTER_ACCEPT;
                }
                if (typeof filter === 'function') {
                    return filter(node);
                }
                if (typeof filter.acceptNode === 'function') {
                    return filter.acceptNode(node);
                }
                return FILTER_ACCEPT;
            };
            const isAttachedToRoot = (node) => {
                let current = node;
                while (current) {
                    if (current === root) {
                        return true;
                    }
                    current = current.parentNode;
                }
                return false;
            };
            const iterator = {
                root,
                whatToShow: effectiveWhatToShow,
                filter: filter ?? null,
                referenceNode: root,
                pointerBeforeReferenceNode: true,
                _nodes: null,
                _nextIndex: 0,
                _ensureSnapshot() {
                    if (iterator._nodes) {
                        return;
                    }
                    const nodes = [];
                    const collect = (node) => {
                        nodes.push(node);
                        const children = node.childNodes;
                        for (let index = 0; index < children.length; index += 1) {
                            collect(children[index]);
                        }
                    };
                    collect(root);
                    iterator._nodes = nodes;
                },
                nextNode() {
                    iterator._ensureSnapshot();
                    while (iterator._nextIndex < iterator._nodes.length) {
                        const node = iterator._nodes[iterator._nextIndex];
                        iterator._nextIndex += 1;
                        if (!isAttachedToRoot(node)) {
                            continue;
                        }
                        if (runFilter(node) === FILTER_ACCEPT) {
                            iterator.referenceNode = node;
                            iterator.pointerBeforeReferenceNode = false;
                            return node;
                        }
                    }
                    return null;
                },
                previousNode() {
                    iterator._ensureSnapshot();
                    while (iterator._nextIndex > 0) {
                        iterator._nextIndex -= 1;
                        const node = iterator._nodes[iterator._nextIndex];
                        if (!isAttachedToRoot(node)) {
                            continue;
                        }
                        if (runFilter(node) === FILTER_ACCEPT) {
                            iterator.referenceNode = node;
                            iterator.pointerBeforeReferenceNode = true;
                            return node;
                        }
                    }
                    return null;
                },
                detach() {},
            };
            return iterator;
        };

        Object.defineProperty(nodeIteratorOwner.prototype, 'createNodeIterator', {
            configurable: true,
            writable: true,
            value: function createNodeIterator(root, whatToShow, filter) {
                return createSnapshotNodeIterator(root, whatToShow, filter);
            },
        });
    }
}

// ---------------------------------------------------------------------------
// 7. Hide `IntersectionObserver` so lazy rendering falls back like jsdom
// ---------------------------------------------------------------------------
// `src/renderer/components/Kanban/Card/Card.tsx` treats an available
// `IntersectionObserver` as "cards render lazily until they intersect the
// viewport". jsdom has no `IntersectionObserver`, so `canObserve()` is false
// and every card renders its markdown immediately. happy-dom ships an
// `IntersectionObserver` that never reports an intersection for the detached
// test layout, so cards stay on the lightweight text preview and the markdown
// (links, #tags, checkboxes) never renders. Hiding the constructor makes
// happy-dom take the same path as jsdom; the "defers markdown" test installs
// its own mock explicitly and keeps working.
//
// Maintenance risk: this hides a real browser API for the whole suite, so a
// test that wants real observer behaviour must install its own stub (as
// Card.test.tsx already does). If happy-dom stops exposing the constructor or
// the lazy-rendering check changes, this shim becomes unnecessary. jsdom has
// no `IntersectionObserver`, so the loop finds nothing and does nothing there.
for (const root of new Set([window, globalThis])) {
    let target = root;
    while (target) {
        const descriptor = Object.getOwnPropertyDescriptor(target, 'IntersectionObserver');
        if (descriptor && descriptor.configurable) {
            delete target['IntersectionObserver'];
        }
        target = Object.getPrototypeOf(target);
    }
}

// ---------------------------------------------------------------------------
// 8. Normalise inline-style hex colours to rgb() / rgba()
// ---------------------------------------------------------------------------
// `element.style.color`, `element.style.backgroundColor` and
// `style.getPropertyValue(...)` under happy-dom return the authored hex string
// (`#efd300`), while jsdom and Chromium serialise colour properties as
// `rgb(...)` / `rgba(...)`. Shim 4 (computed styles) only wraps
// `getComputedStyle`; inline styles are separate per-element
// `CSSStyleDeclaration` instances.
//
// happy-dom implements `CSSStyleDeclaration` as a Proxy whose property reads
// (`style.backgroundColor`, `style['background-color']`) delegate to the
// prototype's `getPropertyValue(name)`. Wrapping that single method normalises
// every inline property read while leaving writes, the `style` attribute,
// cascade parsing and `removeProperty` untouched, so assigning hex still works
// and stylesheet rules keep cascading normally. Only the colour properties from
// shim 4 are rewritten, only when the value contains a hex token: `var(...)`,
// `url(...)`, quoted strings and custom properties (`--pl-bg`) keep their
// authored value, and values already serialised as `rgb()` / `rgba()` pass
// through unchanged (so jsdom is a no-op).
//
// Maintenance risk: this relies on happy-dom routing inline property reads
// through `CSSStyleDeclaration.prototype.getPropertyValue` and on the colour
// property list matching jsdom's serialisation. `cssText` and the serialised
// `style` attribute are deliberately left as happy-dom produces them; extend
// this section if a test starts asserting those. If happy-dom starts
// serialising `rgb()` itself, the `#` check turns this into a pass-through.
if (typeof window !== 'undefined' && typeof window.CSSStyleDeclaration === 'function') {
    const styleDeclarationPrototype = window.CSSStyleDeclaration.prototype;
    const engineGetPropertyValue = styleDeclarationPrototype.getPropertyValue;

    if (typeof engineGetPropertyValue === 'function') {
        styleDeclarationPrototype.getPropertyValue = function getPropertyValue(name) {
            return normalizeColorPropertyValue(name, engineGetPropertyValue.call(this, name));
        };
    }
}

// ---------------------------------------------------------------------------
// 9. Publish the default theme custom properties on the root element
// ---------------------------------------------------------------------------
// Components read their colours through `var(--pl-*)`. The running app defines
// those custom properties on `:root` (GlobalStyle) and overwrites them through
// `applyTheme()`. Component tests render a component without the app shell, so
// the variables are undefined. When a declaration references an undefined
// variable, jsdom keeps the literal `var(--pl-*)` text in the computed value,
// while happy-dom resolves it to an empty string and drops the declaration, so
// the property falls back to the previous rule. A hover rule such as
// `background-color: var(--pl-bg-hover)` then computes to the same idle value
// (`transparent`), which is what makes `WindowControls`' "drops the hover
// highlight before minimizing" test fail under happy-dom.
//
// Publishing `toCssVariables(lightTokens)` — the tokens `useThemeTokens()`
// starts with — as a `:root` rule gives happy-dom real values to resolve, so
// hover and idle states differ as they do in the browser. The shim is installed
// only when happy-dom's `window.happyDOM` exists; jsdom tests are untouched.
//
// Maintenance risk: this relies on `@happy-dom/jest-environment` exposing
// `window.happyDOM`, on happy-dom resolving `var()` from stylesheet custom
// properties on `:root`, and on the default test tokens staying `lightTokens`.
// If any of those changes, update this shim and its guard in
// `test/happyDomCompat.test.ts`.
if (isHappyDom()) {
    // Required lazily so the jsdom environment never loads the theme modules
    // from this setup file.
    const { toCssVariables } = require('../src/renderer/theme/applyTheme');
    const { lightTokens } = require('../src/renderer/theme/tokens');
    const variables = toCssVariables(lightTokens);
    const themeVariablesStyle = document.createElement('style');
    themeVariablesStyle.setAttribute('data-happy-dom-compat', 'theme-variables');
    themeVariablesStyle.textContent = `:root { ${Object.keys(variables)
        .map((name) => `${name}: ${variables[name]};`)
        .join(' ')} }`;
    document.head.appendChild(themeVariablesStyle);
}

// ---------------------------------------------------------------------------
// 10. Invalidate happy-dom's selector-match cache after attribute changes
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
// happy-dom (`isHappyDom()` is false in jsdom, where this block is skipped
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
if (isHappyDom()) {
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

// ---------------------------------------------------------------------------
// 11. Keep Storage methods resolved through Storage.prototype
// ---------------------------------------------------------------------------
// happy-dom's `Storage` constructor returns a Proxy whose `get` trap runs
// `ClassMethodBinder.bind()` for every member it reads. On the first read of
// `localStorage.removeItem` (or any other Storage member) the binder defines a
// bound copy as an own property on the instance, which shadows the prototype
// from then on. jsdom keeps Storage methods on `Storage.prototype` only, so a
// test that calls `localStorage.removeItem(...)` before
// `jest.spyOn(Storage.prototype, 'removeItem')` still observes later calls
// through the spy; under happy-dom the spy on the prototype was bypassed by
// the own bound copy, and UserGuide's "removes the saved tour progress when
// the tour finishes" saw zero calls.
//
// Replacing each instance member with an accessor that reads from the
// prototype on every access makes a spy installed at any time take effect.
// happy-dom's `defineProperty` trap marks the property as not-to-bind, so the
// binder does not reinstall own methods. Every `Storage.prototype` own member
// except `constructor` gets such an accessor, so `length`, `key`, `setItem`,
// `getItem`, `removeItem` and `clear` all resolve to the prototype
// implementation on each read. Named / indexed item access (`localStorage.foo`)
// and key enumeration (`Object.keys(localStorage)`) still go through the
// Storage Proxy's data traps. Only the `Storage` instance members are changed,
// not the window property, so tests replacing `window.localStorage` (see
// updateNotesCache.test.ts) are unaffected.
//
// The probe reads `removeItem` once and compares it with the prototype
// member: happy-dom's binder returns a freshly bound function whose identity
// differs from `Storage.prototype.removeItem`, whereas jsdom and a hypothetical
// fixed happy-dom return the prototype member itself. Only when the identity
// differs are the instance accessors installed (which override the bound
// property the probe just created). If happy-dom stops binding methods to the
// instance, the shim installs nothing and becomes a no-op.
//
// Only happy-dom is touched: `isHappyDom()` is false in jsdom, which already
// resolves Storage methods through the prototype; this block is skipped there.
//
// Maintenance risk: this relies on happy-dom's Storage instances being Proxies
// whose `get` reaches `Storage.prototype` members and whose `defineProperty`
// trap stores own accessors on the wrapped target, plus the `window.happyDOM`
// global. If a future happy-dom changes any of these, rerun
// `test/happyDomCompat.test.ts` and the UserGuide / updateNotes suites.
const alignStorageWithPrototype = (storage) => {
    if (storage == null) {
        return;
    }
    const prototype = Object.getPrototypeOf(storage);
    if (prototype == null || typeof prototype.removeItem !== 'function') {
        return;
    }
    if (storage.removeItem === prototype.removeItem) {
        return;
    }
    for (const property of Object.getOwnPropertyNames(prototype)) {
        if (property === 'constructor') {
            continue;
        }
        Object.defineProperty(storage, property, {
            configurable: true,
            get() {
                return Reflect.get(prototype, property, this);
            },
        });
    }
};

if (isHappyDom() && window.localStorage != null && window.sessionStorage != null) {
    alignStorageWithPrototype(window.localStorage);
    alignStorageWithPrototype(window.sessionStorage);
}
