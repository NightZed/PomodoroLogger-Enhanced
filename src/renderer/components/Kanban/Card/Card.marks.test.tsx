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
    const card = view.container.querySelector('.kanban-card') as HTMLElement;
    return { ...view, card };
};

describe('Card marks', () => {
    afterEach(() => {
        cleanup();
        document.body.innerHTML = '';
    });

    it.each(['title', 'preview', 'full'] as const)(
        'shows a decorative icon before the title in %s view',
        (cardView) => {
            const { card } = renderCard({
                cardView,
                icon: 'read',
                color: '#f2d600',
                colorStyle: 'tint',
            });

            const title = within(card).getByRole('heading', { name: 'Test card' });
            const icon = within(card).getByRole('img', { name: 'read', hidden: true });
            expect(
                icon.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING
            ).toBeTruthy();
            // Decorative: the mark's icon is hidden from the accessibility tree.
            expect(within(card).queryByRole('img', { name: 'read' })).toBeNull();

            const shown = getComputedStyle(icon).color;
            expect(contrastRatio(shown, lightTokens.bgElevated)).toBeGreaterThanOrEqual(3);
            expect(contrastRatio(shown, lightTokens.bgElevated)).toBeLessThanOrEqual(7);
        }
    );

    it('paints the tint background and makes the preview fade follow it', () => {
        const { card } = renderCard({ icon: 'read', color: '#f2d600', colorStyle: 'tint' });

        expect(card.style.backgroundColor).not.toBe('');
        expect(card.style.boxShadow).toBe('');
        expect(
            contrastRatio(getComputedStyle(card).backgroundColor, lightTokens.bgElevated)
        ).toBeGreaterThan(1.1);
        const fade = getComputedStyle(card).getPropertyValue('--pl-card-fade').trim().toLowerCase();
        expect(fade).not.toBe('');
        expect(fade).not.toBe('var(--pl-bg-elevated)');
        expect(contrastRatio(fade, getComputedStyle(card).backgroundColor)).toBeCloseTo(1, 5);

        fireEvent.pointerOver(card);
        const hoveredFade = getComputedStyle(card)
            .getPropertyValue('--pl-card-fade')
            .trim()
            .toLowerCase();
        expect(hoveredFade).not.toBe(fade);
        expect(hoveredFade).not.toBe('var(--pl-card-hover-solid)');
        expect(contrastRatio(hoveredFade, fade)).toBeGreaterThan(1);
    });

    it('draws a left stripe or a border on the card surface', () => {
        const stripe = renderCard({ icon: 'read', color: '#f2d600', colorStyle: 'stripe' });
        const stripeShadow = stripe.card.style.boxShadow;
        expect(stripeShadow).not.toBe('');
        expect(stripe.card.style.backgroundColor).toBe('');
        cleanup();

        const border = renderCard({ icon: 'read', color: '#f2d600', colorStyle: 'border' });
        expect(border.card.style.boxShadow).not.toBe('');
        expect(border.card.style.boxShadow).not.toBe(stripeShadow);
    });

    it('keeps the saved style even when no icon is set', () => {
        const { card } = renderCard({ color: '#f2d600', colorStyle: 'tint' });

        expect(within(card).queryByRole('img', { name: 'read', hidden: true })).toBeNull();
        expect(card.style.backgroundColor).not.toBe('');
    });

    // Regression: old cards must stay identical after card marks were added.
    it('leaves a card without mark fields unstyled and icon-free', () => {
        const { card } = renderCard();

        expect(within(card).queryByRole('img', { name: 'read', hidden: true })).toBeNull();
        expect(card.style.backgroundColor).toBe('');
        expect(card.style.boxShadow).toBe('');
    });

    it('ignores an unknown icon and invalid colour or style', () => {
        const { card } = renderCard({
            icon: 'nope',
            color: 'oops',
            colorStyle: 'glow' as any,
        });

        expect(within(card).queryByRole('img', { name: 'nope', hidden: true })).toBeNull();
        expect(card.style.backgroundColor).toBe('');
        expect(card.style.boxShadow).toBe('');
    });
});
