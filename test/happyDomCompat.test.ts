// Guards the observable semantics of the test-environment shims in
// test/happy-dom-compat.js. The shims align happy-dom with the jsdom behaviour
// the suite was written against; under jsdom they are meant to be no-ops, so
// the same assertions pass in both environments and catch a shim regression
// (or a dependency upgrade that breaks the assumption behind it) before the
// rest of the suite fails in confusing ways.
describe('test environment shims (happy-dom-compat.js)', () => {
    it('hides the CSS animation event constructors from window', () => {
        expect('AnimationEvent' in window).toBe(false);
        expect('TransitionEvent' in window).toBe(false);
        expect((window as unknown as Record<string, unknown>).AnimationEvent).toBeUndefined();
        expect((window as unknown as Record<string, unknown>).TransitionEvent).toBeUndefined();
    });

    it('gives the document an HTML5 doctype', () => {
        expect(document.doctype).not.toBeNull();
        expect(document.doctype?.name).toBe('html');
    });

    it('reports zero layout metrics for SVG elements', () => {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        document.body.appendChild(svg);

        const properties = [
            'clientWidth',
            'clientHeight',
            'offsetWidth',
            'offsetHeight',
            'scrollWidth',
            'scrollHeight',
        ];
        for (const property of properties) {
            expect({
                property,
                value: (svg as unknown as Record<string, unknown>)[property],
            }).toEqual({ property, value: 0 });
        }

        svg.remove();
    });

    it('normalises computed colours from inline styles to rgb() / rgba()', () => {
        const element = document.createElement('div');
        element.style.color = '#0a0b0c';
        element.style.backgroundColor = '#12345680';
        document.body.appendChild(element);

        const style = getComputedStyle(element);

        expect(style.color).toBe('rgb(10, 11, 12)');
        expect(style.getPropertyValue('color')).toBe('rgb(10, 11, 12)');
        expect(style.backgroundColor).toBe('rgba(18, 52, 86, 0.5)');

        element.remove();
    });

    it('normalises computed colours coming from stylesheet rules', () => {
        const styleElement = document.createElement('style');
        styleElement.textContent = '.compat-color-probe { color: #112233; }';
        const element = document.createElement('div');
        element.className = 'compat-color-probe';
        document.head.appendChild(styleElement);
        document.body.appendChild(element);

        expect(getComputedStyle(element).color).toBe('rgb(17, 34, 51)');

        element.remove();
        styleElement.remove();
    });

    it('recomputes a descendant style after an ancestor attribute changes', () => {
        const styleElement = document.createElement('style');
        styleElement.textContent =
            '.compat-ancestor-collapsed .compat-ancestor-child { display: none; }';
        const root = document.createElement('div');
        root.className = 'compat-ancestor-collapsed';
        const middle = document.createElement('div');
        const child = document.createElement('div');
        child.className = 'compat-ancestor-child';
        middle.appendChild(child);
        root.appendChild(middle);
        document.head.appendChild(styleElement);
        document.body.appendChild(root);

        // Read while collapsed so both the descendant selector match and the
        // computed style result are cached before the ancestor changes.
        expect(getComputedStyle(child).display).toBe('none');

        root.className = 'compat-ancestor-expanded';

        expect(getComputedStyle(child).display).toBe('block');

        root.remove();
        styleElement.remove();
    });

    it('keeps the jsdom-compat textarea proxy working alongside colour normalisation', () => {
        const textarea = document.createElement('textarea');
        textarea.style.color = '#0a0b0c';
        document.body.appendChild(textarea);

        const style = getComputedStyle(textarea);

        // jsdom-compat supplies a '0px' floor for empty textarea longhands;
        // the exact value depends on the engine, but it must stay a length.
        expect(style.getPropertyValue('padding-top')).toMatch(/^\d+(\.\d+)?px$/);
        expect(style.color).toBe('rgb(10, 11, 12)');
        expect(style.getPropertyValue('color')).toBe('rgb(10, 11, 12)');

        textarea.remove();
    });
});
