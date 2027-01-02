// Guards the observable semantics of the test-environment shims in
// test/happy-dom-compat.js. The shims align happy-dom with the jsdom behaviour
// the suite was written against; under jsdom they are meant to be no-ops, so
// the same assertions pass in both environments and catch a shim regression
// (or a dependency upgrade that breaks the assumption behind it) before the
// rest of the suite fails in confusing ways.
const isHappyDom = () => {
    const happyDOM = (window as unknown as { happyDOM?: unknown }).happyDOM;
    return typeof happyDOM === 'object' && happyDOM !== null;
};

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

    it('normalises computed colours from element inline styles', () => {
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

    it('normalises direct element.style colour reads to rgb() / rgba()', () => {
        const element = document.createElement('div');
        element.style.color = '#0a0b0c';
        element.style.backgroundColor = '#12345680';
        element.style.setProperty('border-top-color', '#abc');
        // Custom properties keep the authored token instead of a colour.
        element.style.setProperty('--pl-bg', '#010203');

        expect(element.style.color).toBe('rgb(10, 11, 12)');
        expect(element.style.backgroundColor).toBe('rgba(18, 52, 86, 0.5)');
        expect(element.style.getPropertyValue('background-color')).toBe('rgba(18, 52, 86, 0.5)');
        expect(element.style.getPropertyValue('border-top-color')).toBe('rgb(170, 187, 204)');
        expect(element.style.getPropertyValue('--pl-bg')).toBe('#010203');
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

        // jsdom-compat supplies a '0px' floor when the engine leaves the
        // textarea longhand empty (happy-dom), while jsdom's UA stylesheet
        // returns its own default ('2px'); assert the exact expected value in
        // each environment so a broken proxy or a changed default fails.
        const expectedPaddingTop = isHappyDom() ? '0px' : '2px';
        expect(style.getPropertyValue('padding-top')).toBe(expectedPaddingTop);
        expect(style.color).toBe('rgb(10, 11, 12)');
        expect(style.getPropertyValue('color')).toBe('rgb(10, 11, 12)');

        textarea.remove();
    });

    it('reports standard node names through the Node.prototype.nodeName getter', () => {
        const nodeNameGetter = Object.getOwnPropertyDescriptor(Node.prototype, 'nodeName')?.get;
        expect(typeof nodeNameGetter).toBe('function');
        if (!nodeNameGetter) {
            return;
        }

        const element = document.createElement('div');
        const text = document.createTextNode('text');
        const comment = document.createComment('comment');

        expect(nodeNameGetter.call(element)).toBe('DIV');
        expect(nodeNameGetter.call(text)).toBe('#text');
        expect(nodeNameGetter.call(comment)).toBe('#comment');
        expect(nodeNameGetter.call(document)).toBe('#document');
    });

    it('keeps a NodeIterator walking after the current node is removed', () => {
        const root = document.createElement('div');
        const first = document.createElement('span');
        const second = document.createElement('span');
        const nested = document.createElement('em');
        root.append(first, second);
        second.appendChild(nested);

        const iterator = document.createNodeIterator(root, 1, null);
        const visited: string[] = [];
        let node: Node | null;
        while ((node = iterator.nextNode())) {
            const element = node as Element;
            visited.push(element.tagName);
            if (element === first) {
                root.removeChild(first);
            }
            if (element === nested) {
                second.removeChild(nested);
            }
        }

        expect(visited).toEqual(['DIV', 'SPAN', 'SPAN', 'EM']);
        root.remove();
    });

    it('does not expose IntersectionObserver to tests', () => {
        expect(typeof (globalThis as unknown as Record<string, unknown>).IntersectionObserver).toBe(
            'undefined'
        );
        expect('IntersectionObserver' in window).toBe(false);
    });

    it('keeps hover background distinct from idle via theme variables', () => {
        const styleElement = document.createElement('style');
        styleElement.textContent =
            '.compat-theme-probe { background-color: transparent; }' +
            ' .compat-theme-probe.is-active { background-color: var(--pl-bg-hover); }';
        const element = document.createElement('div');
        element.className = 'compat-theme-probe';
        document.head.appendChild(styleElement);
        document.body.appendChild(element);

        const idle = getComputedStyle(element).backgroundColor;
        element.classList.add('is-active');
        const hovered = getComputedStyle(element).backgroundColor;

        // The observable semantics the shim restores are the same in both
        // environments: hover stays a non-empty colour distinct from idle.
        expect(hovered).not.toBe(idle);
        expect(hovered).not.toBe('');

        if (isHappyDom()) {
            // happy-dom resolves the injected :root theme variables to a real colour.
            expect(hovered).toMatch(/^rgba?\(/);
        } else {
            // jsdom's cssstyle does not resolve var() at all; the shim is skipped
            // and must leave the literal token untouched.
            expect(hovered).toBe('var(--pl-bg-hover)');
        }

        element.remove();
        styleElement.remove();
    });

    it('keeps Storage item access, length, key and clear working through the prototype', () => {
        const storage = localStorage;
        try {
            storage.clear();
            storage.setItem('compat-a', '1');
            storage.setItem('compat-b', '2');

            expect(storage.getItem('compat-a')).toBe('1');
            expect(storage.getItem('compat-missing')).toBeNull();
            expect(storage.length).toBe(2);
            expect(storage.key(0)).toBe('compat-a');
            expect(storage.key(1)).toBe('compat-b');
            expect(storage.key(2)).toBeNull();

            storage.removeItem('compat-a');
            expect(storage.getItem('compat-a')).toBeNull();
            expect(storage.length).toBe(1);

            storage.clear();
            expect(storage.length).toBe(0);
            expect(storage.key(0)).toBeNull();
        } finally {
            storage.clear();
        }
    });

    // Regression: happy-dom bound Storage methods onto the instance on first
    // access, so a jest.spyOn(Storage.prototype, 'removeItem') installed after
    // an earlier call observed nothing (UserGuide/actions tour progress test).
    it('resolves Storage methods through Storage.prototype so later spies observe calls', () => {
        localStorage.removeItem('compat-storage-pre');
        sessionStorage.removeItem('compat-storage-pre');

        const removeItem = jest.spyOn(Storage.prototype, 'removeItem');
        try {
            localStorage.removeItem('compat-storage-local');
            sessionStorage.removeItem('compat-storage-session');

            expect(removeItem).toHaveBeenCalledWith('compat-storage-local');
            expect(removeItem).toHaveBeenCalledWith('compat-storage-session');
        } finally {
            removeItem.mockRestore();
        }
    });

    it('lets spies on every Storage method observe calls after earlier use', () => {
        const storage = localStorage;
        try {
            // Warm every member before installing spies, so a binding
            // implementation would already have captured them on the instance.
            storage.clear();
            storage.setItem('compat-warm', '1');
            storage.getItem('compat-warm');
            storage.key(0);
            storage.removeItem('compat-warm');
            storage.clear();

            const spies = [
                jest.spyOn(Storage.prototype, 'setItem'),
                jest.spyOn(Storage.prototype, 'getItem'),
                jest.spyOn(Storage.prototype, 'key'),
                jest.spyOn(Storage.prototype, 'removeItem'),
                jest.spyOn(Storage.prototype, 'clear'),
            ];
            try {
                storage.setItem('compat-spy', '2');
                expect(storage.getItem('compat-spy')).toBe('2');
                expect(storage.key(0)).toBe('compat-spy');
                storage.removeItem('compat-spy');
                storage.clear();

                for (const spy of spies) {
                    expect(spy).toHaveBeenCalled();
                }
            } finally {
                for (const spy of spies) {
                    spy.mockRestore();
                }
            }
        } finally {
            storage.clear();
        }
    });
});
