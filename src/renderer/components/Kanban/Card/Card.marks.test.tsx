/**
 * Card face marks: the icon is decorative (the title carries the accessible
 * name), it sits before the title in all three card views, and the colour
 * style paints the card surface without changing the stored card shape.
 */
import * as React from 'react';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';

jest.mock('@hello-pangea/dnd', () => ({
    Draggable: (props: any) =>
        props.children(
            {
                innerRef: () => undefined,
                draggableProps: {},
                dragHandleProps: {},
            },
            { isDragging: false }
        ),
}));

import { Card } from './Card';
import { lightTokens } from '../../../theme/tokens';
import { contrastRatio } from '../../../../../test/colorContrast';

const store = createStore(() => ({})) as any;

const renderCard = (extraProps: any = {}) => {
    const props: any = {
        _id: 'card-1',
        cardId: 'card-1',
        title: 'Test card',
        content: 'body text',
        sessionIds: [],
        spentTimeInHour: { estimated: 0, actual: 0 },
        createdTime: 1600000000000,
        index: 0,
        listId: 'list-1',
        boardId: 'board-1',
        isDraggingOver: false,
        setEditCard: jest.fn(),
        setSearchReg: jest.fn(),
        setContent: jest.fn(),
        ...extraProps,
    };
    const view = render(
        <Provider store={store}>
            <Card {...props} />
        </Provider>
    );
    const card = view.container.firstElementChild as HTMLElement;
    const title = within(card).getByRole('heading', { name: props.title });
    const titleRow = title.parentElement as HTMLElement;
    return { ...view, card, title, titleRow };
};

describe('Card marks', () => {
    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    it.each(['title', 'preview', 'full'] as const)(
        'shows a decorative icon before the title in %s view',
        (cardView) => {
            const { title, titleRow } = renderCard({
                cardView,
                icon: 'read',
                color: '#f2d600',
                colorStyle: 'tint',
            });

            const icon = within(titleRow).getByRole('img', { hidden: true });
            expect(
                icon.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING
            ).toBeTruthy();
            // Decorative: the mark's icon is hidden from the accessibility tree.
            expect(within(titleRow).queryByRole('img')).toBeNull();

            const shown = getComputedStyle(icon).color;
            expect(contrastRatio(shown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
            expect(contrastRatio(shown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
        }
    );

    it('paints a tinted background and keeps the hover wash while the tint stays', () => {
        const plain = renderCard();
        const plainBackground = getComputedStyle(plain.card).backgroundColor;
        plain.unmount();

        const { card } = renderCard({ icon: 'read', color: '#f2d600', colorStyle: 'tint' });
        const tintedBackground = getComputedStyle(card).backgroundColor;
        expect(tintedBackground).not.toBe(plainBackground);
        expect(contrastRatio(tintedBackground, lightTokens.bgElevated)).toBeGreaterThan(1.1);

        fireEvent.pointerOver(card);
        expect(getComputedStyle(card).backgroundImage).not.toBe('none');
        expect(getComputedStyle(card).backgroundColor).toBe(tintedBackground);
    });

    it('draws a left stripe or a border on the card surface', () => {
        const plain = renderCard();
        const plainShadow = getComputedStyle(plain.card).boxShadow;
        plain.unmount();

        const stripe = renderCard({ icon: 'read', color: '#f2d600', colorStyle: 'stripe' });
        const stripeShadow = getComputedStyle(stripe.card).boxShadow;
        expect(stripeShadow).not.toBe(plainShadow);
        stripe.unmount();

        const border = renderCard({ icon: 'read', color: '#f2d600', colorStyle: 'border' });
        const borderShadow = getComputedStyle(border.card).boxShadow;
        expect(borderShadow).not.toBe(plainShadow);
        expect(borderShadow).not.toBe(stripeShadow);
    });

    it('keeps the saved style even when no icon is set', () => {
        const plain = renderCard();
        const plainBackground = getComputedStyle(plain.card).backgroundColor;
        plain.unmount();

        const { card, titleRow } = renderCard({ color: '#f2d600', colorStyle: 'tint' });

        expect(within(titleRow).queryByRole('img', { hidden: true })).toBeNull();
        expect(getComputedStyle(card).backgroundColor).not.toBe(plainBackground);
    });

    // Regression: old cards must stay identical after card marks were added.
    it('leaves a card without mark fields unstyled and icon-free', () => {
        const old = renderCard();
        const withPlainIcon = renderCard({ icon: 'read' });
        expect(within(old.titleRow).queryByRole('img', { hidden: true })).toBeNull();
        expect(getComputedStyle(old.card).backgroundColor).toBe(
            getComputedStyle(withPlainIcon.card).backgroundColor
        );
        expect(getComputedStyle(old.card).boxShadow).toBe(
            getComputedStyle(withPlainIcon.card).boxShadow
        );
    });

    it('ignores an unknown icon and invalid colour or style', () => {
        const plain = renderCard();
        const plainBackground = getComputedStyle(plain.card).backgroundColor;
        const plainShadow = getComputedStyle(plain.card).boxShadow;
        plain.unmount();

        const { card, titleRow } = renderCard({
            icon: 'nope',
            color: 'oops',
            colorStyle: 'glow' as any,
        });

        expect(within(titleRow).queryByRole('img', { hidden: true })).toBeNull();
        expect(getComputedStyle(card).backgroundColor).toBe(plainBackground);
        expect(getComputedStyle(card).boxShadow).toBe(plainShadow);
    });
});
