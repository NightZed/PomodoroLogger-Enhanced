'use strict';

// jsdom does not implement the pseudo-element form of getComputedStyle:
// `getComputedStyle(element, '::before')` logs "Not implemented" through the
// virtual console and returns the element style anyway. rc-component's
// scrollbar measurement uses it while antd overlays mount, which floods the
// test output without changing what is being asserted. Strip the unsupported
// second argument; every other call keeps the engine's own behaviour. The file
// is loaded after test/happy-dom-compat.js so it wraps the colour-normalising
// proxy, and it stays active under the default happy-dom environment as well as
// jsdom exceptions.
const getComputedStyle = window.getComputedStyle.bind(window);

/**
 * jsdom reports the longhands of a `padding` / `border-width` shorthand set by
 * a CSS class as empty strings; the UA defaults only appear when no rule sets
 * the shorthand. rc-component's textarea autosize reads those longhands by name
 * and adds the parsed values, so an empty string becomes `NaN`, which React then
 * writes into `height` ("`NaN` is an invalid value for the `height` css style
 * property"). A floor of zero keeps the measurement numeric under both jsdom
 * and happy-dom without pretending to know the real box; the textarea is laid
 * out by hand in production, never asserted on.
 */
const TEXTAREA_METRICS = {
    'padding-top': '0px',
    'padding-bottom': '0px',
    'border-top-width': '0px',
    'border-bottom-width': '0px',
};

const computedStyleFor = (element) => {
    const style = getComputedStyle(element);
    if (element.tagName !== 'TEXTAREA') {
        return style;
    }

    return new Proxy(style, {
        get(target, property) {
            if (property === 'getPropertyValue') {
                return (name) => target.getPropertyValue(name) || TEXTAREA_METRICS[name] || '';
            }
            const value = target[property];
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
};

Object.defineProperty(window, 'getComputedStyle', {
    configurable: true,
    writable: true,
    value: (element) => computedStyleFor(element),
});
